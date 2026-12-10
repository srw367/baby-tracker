// #12 (docs/design/export-import.md 5.7): applyImport is all or nothing, re-plans inside the write transaction, maps every
// failure to a Refusal outside the transaction and never rejects. Cases D-09.26, D-09.27 (a to c), N-10.3.
// The failures are produced with small stubs on the Dexie database object (documented per test): the design names
// bulkGet for the re-plan read and db.transaction for the one write transaction, so those are the seams used here.
import { describe, expect, test } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import {
  CHI,
  NOW,

  eid,
  fDiaper,
  fHome,
  fHomeZone,
  fRunningSleep,
  fSleep,
  makeFile,
  stored,
  text,
  type Rec,
} from '../../fixtures/export-builders';
import { openBackupHarness, rawDump, rawPut } from '../../fixtures/backup-harness';
import type { BackupHarness } from '../../fixtures/backup-harness';

const MB = 1_000_000; // N-10: 100 MB budget, STORAGE_BUDGET_BYTES = 100 * 1000 * 1000

function checkedOf(file: Rec) {
  const res = checkImportText(text(file), { limits: 'none' });
  if (!res.ok) throw new Error(`fixture refused: ${res.refusal.reason} ${JSON.stringify(res.refusal.problems)}`);
  return res.checked;
}
async function planned(h: BackupHarness, file: Rec) {
  const checked = checkedOf(file);
  const res = await h.backup.planImport(checked);
  if (!res.ok) throw new Error(`plan refused: ${res.refusal.reason}`);
  return { checked, plan: res.plan };
}
/** The shape of an applyImport failure, whatever the reason. */
function failed(res: Awaited<ReturnType<BackupHarness['backup']['applyImport']>>) {
  expect(res.ok).toBe(false);
  if (res.ok) throw new Error('expected a refusal');
  return res.refusal;
}
type TxFn = (...args: unknown[]) => Promise<unknown>;
/** Replaces h.db.transaction until restore() is called; `wrap` receives the original and its arguments. */
function stubTransaction(h: BackupHarness, wrap: (orig: TxFn, args: unknown[]) => Promise<unknown>) {
  const db = h.db as unknown as { transaction: TxFn };
  const orig = db.transaction.bind(h.db) as TxFn;
  db.transaction = (...args: unknown[]) => wrap(orig, args);
  return () => {
    db.transaction = orig;
  };
}

describe('D-09.26 the plan is made again when you confirm', () => {
  const fileWithNew = () => makeFile({ entries: [fDiaper(1), fSleep(2)], places: [], sharedSettings: [] });

  test('D-09.26 an entry added with one of the file\'s ids between the check and Import: refused (changed), nothing written', async () => {
    const h = await openBackupHarness({ now: NOW });
    const p = await planned(h, fileWithNew());
    await rawPut(h.factory, h.name, 'entries', stored(fDiaper(1, { comment: 'logged meanwhile' })));
    const before = await rawDump(h.factory, h.name);
    const r = failed(await h.backup.applyImport(p.checked, p.plan, 1000));
    expect(r.reason).toBe('changed');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('D-09.26 a timer started that conflicts with a running sleep in the file: refused (changed or running-conflict), nothing written', async () => {
    const h = await openBackupHarness({ now: NOW });
    const p = await planned(h, makeFile({ entries: [fRunningSleep(2)], places: [], sharedSettings: [] }));
    await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    const before = await rawDump(h.factory, h.name);
    const r = failed(await h.backup.applyImport(p.checked, p.plan, 1000));
    expect(['changed', 'running-conflict']).toContain(r.reason);
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('D-09.26 a setting changed meanwhile (the parent chose a home zone): refused (changed), nothing written', async () => {
    const h = await openBackupHarness({ now: NOW });
    const p = await planned(h, makeFile({ entries: [fDiaper(1)], places: [fHome()], sharedSettings: [fHomeZone(CHI)] }));
    await h.settings.setHomeZone('America/Denver'); // localSeq 2: no longer an untouched seed
    const before = await rawDump(h.factory, h.name);
    const r = failed(await h.backup.applyImport(p.checked, p.plan, 1000));
    expect(r.reason).toBe('changed');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('D-09.26 when nothing changed meanwhile the same plan applies', async () => {
    const h = await openBackupHarness({ now: NOW });
    const p = await planned(h, fileWithNew());
    expect((await h.backup.applyImport(p.checked, p.plan, 1000)).ok).toBe(true);
    expect((await rawDump(h.factory, h.name)).entries).toHaveLength(2);
  });

  test('D-09.26 applying the same checked file twice: the second time every record exists, so the plan has changed (changed) and nothing more is written', async () => {
    const h = await openBackupHarness({ now: NOW });
    const p = await planned(h, fileWithNew());
    expect((await h.backup.applyImport(p.checked, p.plan, 1000)).ok).toBe(true);
    const before = await rawDump(h.factory, h.name);
    const r = failed(await h.backup.applyImport(p.checked, p.plan, 1000));
    expect(r.reason).toBe('changed');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('D-09.26 applyImport accepts only a CheckedFile made by checkImportText: a hand-built or copied object is refused at run time', async () => {
    const h = await openBackupHarness({ now: NOW });
    const real = await planned(h, fileWithNew());
    const before = await rawDump(h.factory, h.name);
    const lookalikes: unknown[] = [
      { ...real.checked }, // a shallow copy of a real one
      JSON.parse(JSON.stringify(real.checked)),
      structuredClone(real.checked),
      { meta: {}, entries: real.checked.entries, places: [], sharedSettings: [], unreadableInFile: 0 },
      {},
      null,
      undefined,
      'x',
    ];
    for (const fake of lookalikes) {
      let res: Awaited<ReturnType<typeof h.backup.applyImport>> | undefined;
      await expect((async () => (res = await h.backup.applyImport(fake as never, real.plan, 1000)))()).resolves.toBeDefined();
      expect(res!.ok).toBe(false);
    }
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('D-09.26 a hand-built plan is not trusted either: garbage as the plan is refused, nothing written', async () => {
    const h = await openBackupHarness({ now: NOW });
    const real = await planned(h, fileWithNew());
    const before = await rawDump(h.factory, h.name);
    for (const fake of [null, undefined, {}, { outcomes: [], summary: {} }, 'x']) {
      expect((await h.backup.applyImport(real.checked, fake as never, 1000)).ok).toBe(false);
    }
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });
});

describe('D-09.27 all or nothing, and every failure becomes a refusal', () => {
  const two = () => makeFile({ entries: [fDiaper(1), fDiaper(2)], places: [], sharedSettings: [] });

  test('D-09.27 (a) one bulkAdd item hits a ConstraintError: write-failed, nothing committed (not even the item that would have succeeded)', async () => {
    // The re-plan read is stubbed to hide a record that is really there, so the plan still says "new" for id 2 and the
    // insert (add, not put) then fails on the existing key. This is the only way to reach the constraint check from a test.
    const h = await openBackupHarness({ now: NOW });
    const p = await planned(h, two());
    await rawPut(h.factory, h.name, 'entries', stored(fDiaper(2, { comment: 'appeared after the re-plan read' })));
    const before = await rawDump(h.factory, h.name);
    const table = h.db.entries as unknown as { bulkGet: (keys: string[]) => Promise<unknown[]> };
    const real = table.bulkGet.bind(h.db.entries);
    table.bulkGet = async (keys: string[]) => (await real(keys)).map((r, i) => (keys[i] === eid(2) ? undefined : r));
    let res: Awaited<ReturnType<typeof h.backup.applyImport>>;
    try {
      res = await h.backup.applyImport(p.checked, p.plan, 1000);
    } finally {
      table.bulkGet = real;
    }
    expect(failed(res).reason).toBe('write-failed');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
    expect(before.entries.map((e) => e.id)).toEqual([eid(2)]); // id 1 was not left behind
  });

  test('D-09.27 (b) QuotaExceededError when the transaction ends: write-failed, all tables unchanged', async () => {
    // The callback runs to the end, then throws what a full disk throws, so Dexie aborts and IndexedDB rolls back.
    const h = await openBackupHarness({ now: NOW });
    const p = await planned(h, makeFile({ entries: [fDiaper(1), fSleep(2)], places: [fHome({ name: 'Casa' })], sharedSettings: [fHomeZone(CHI)] }));
    const before = await rawDump(h.factory, h.name);
    const restore = stubTransaction(h, (orig, args) => {
      const fn = args[args.length - 1] as TxFn;
      const wrapped: TxFn = async (...a) => {
        await fn(...a);
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      };
      return orig(...args.slice(0, -1), wrapped);
    });
    let res: Awaited<ReturnType<typeof h.backup.applyImport>>;
    try {
      res = await h.backup.applyImport(p.checked, p.plan, 1000);
    } finally {
      restore();
    }
    expect(failed(res).reason).toBe('write-failed');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('D-09.27 (b) the refusal carries no message text from the thrown error', async () => {
    const h = await openBackupHarness({ now: NOW });
    const p = await planned(h, two());
    const restore = stubTransaction(h, (orig, args) => {
      const fn = args[args.length - 1] as TxFn;
      return orig(...args.slice(0, -1), async (...a: unknown[]) => {
        await fn(...a);
        throw new DOMException('ZZSENTINEL', 'QuotaExceededError');
      });
    });
    let res: Awaited<ReturnType<typeof h.backup.applyImport>>;
    try {
      res = await h.backup.applyImport(p.checked, p.plan, 1000);
    } finally {
      restore();
    }
    expect(JSON.stringify(failed(res))).not.toContain('ZZSENTINEL');
  });

  test('D-09.27 (c) a versionchange (a second connection opens a higher version) during applyImport: write-failed, nothing written', async () => {
    // deps.estimate is awaited before the write transaction opens; the stub uses that moment to open the database at a higher
    // version from a second connection. openDb's versionchange handler closes the first connection, so the write that follows
    // meets a closed database (DatabaseClosedError), as it would after a real update in another tab.
    const h = await openBackupHarness({ now: NOW });
    const p = await planned(h, two());
    const before = await rawDump(h.factory, h.name);
    h.setEstimate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = h.factory.open(h.name, 9999);
        req.onupgradeneeded = () => {};
        req.onsuccess = () => {
          req.result.close();
          resolve();
        };
        req.onerror = () => reject(new Error('second connection failed'));
      });
      return { usage: 1000 };
    });
    const res = await h.backup.applyImport(p.checked, p.plan, 1000);
    expect(failed(res).reason).toBe('write-failed');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('D-09.27 applyImport never rejects: every failure above came back as a value', async () => {
    const h = await openBackupHarness({ now: NOW });
    const p = await planned(h, two());
    const restore = stubTransaction(h, () => Promise.reject(new Error('boom')));
    try {
      await expect(h.backup.applyImport(p.checked, p.plan, 1000)).resolves.toMatchObject({ ok: false });
    } finally {
      restore();
    }
  });
});

describe('N-10.3 storage estimate before the write', () => {
  const file = () => makeFile({ entries: [fDiaper(1)], places: [], sharedSettings: [] });
  const SIZE = 2 * 1024 * 1024; // a 2 MB file

  async function attempt(estimate: () => Promise<{ usage?: number } | null>, size = SIZE) {
    const h = await openBackupHarness({ now: NOW });
    h.setEstimate(estimate);
    const p = await planned(h, file());
    const before = await rawDump(h.factory, h.name);
    const res = await h.backup.applyImport(p.checked, p.plan, size);
    return { h, res, before };
  }

  test('N-10.3 usage 99 MB and a 2 MB file is over-budget, and nothing is written', async () => {
    const { h, res, before } = await attempt(async () => ({ usage: 99 * MB }));
    expect(failed(res).reason).toBe('over-budget');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('N-10.3 usage 50 MB and a 2 MB file is imported', async () => {
    const { h, res } = await attempt(async () => ({ usage: 50 * MB }));
    expect(res.ok).toBe(true);
    expect((await rawDump(h.factory, h.name)).entries).toHaveLength(1);
  });

  test('N-10.3 the boundary: usage + file size = 100 MB exactly is allowed; one byte more is over-budget', async () => {
    const exactly = await attempt(async () => ({ usage: 100 * MB - SIZE }));
    expect(exactly.res.ok).toBe(true);
    const over = await attempt(async () => ({ usage: 100 * MB - SIZE + 1 }));
    expect(failed(over.res).reason).toBe('over-budget');
  });

  test.each([
    ['estimate returns null (no storage API)', async () => null],
    ['estimate returns no usage', async () => ({})],
    ['estimate throws', async () => {
      throw new Error('no estimate here');
    }],
    ['estimate rejects with a DOMException', async () => Promise.reject(new DOMException('x', 'SecurityError'))],
  ])('N-10.3 %s: the check is skipped and the import proceeds', async (_n, estimate) => {
    const { h, res } = await attempt(estimate as never);
    expect(res.ok).toBe(true);
    expect((await rawDump(h.factory, h.name)).entries).toHaveLength(1);
  });

  test('N-10.3 estimate is called once, before any transaction opens in applyImport (and never by the dry run)', async () => {
    const h = await openBackupHarness({ now: NOW });
    const events: string[] = [];
    h.setEstimate(async () => {
      events.push('estimate');
      return { usage: 1 * MB };
    });
    const p = await planned(h, file());
    expect(h.estimateCalls).toBe(0);
    const restore = stubTransaction(h, (orig, args) => {
      events.push('transaction');
      return orig(...args);
    });
    try {
      expect((await h.backup.applyImport(p.checked, p.plan, SIZE)).ok).toBe(true);
    } finally {
      restore();
    }
    expect(h.estimateCalls).toBe(1);
    expect(events[0]).toBe('estimate');
    expect(events.indexOf('transaction')).toBeGreaterThan(0);
  });

});
