// D-12 settling on one phone (docs/design/same-event.md 5 and 8, ADR 0059, ADR 0060).
// D-12.10, D-12.20 to .23, D-12.26, .30 to .32, F-21.65. The answers are given on the pair as it was shown.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ConflictError } from '../../../src/repo/errors';
import { openHarness } from '../../fixtures/harness';
import { fPairs, stored } from '../../fixtures/export-builders';
import { rawPut } from '../../fixtures/backup-harness';
import {
  A, B, DAY, HOUR, MIN, NOW, T0,
  asked, brief, diaper, eid, gone, id, kBack, kGone, kOne, kTwo, med, temp, type Rec,
} from '../../fixtures/twice';
import { backupOf, dump, importFile, pairs, phone, put, row, shownPair, truePairs, type Phone } from './twice-support';

const x = diaper(1, A, T0);
const y = diaper(2, B, T0 + 3 * MIN, 'both', { comment: 'rash cream' });
const xGone = gone(x);
const yGone = gone(y);

type Answer = 'keep one' | 'keep both' | 'bring back' | 'leave deleted';
/** Each answer with the rows it starts from. */
const ANSWERS: Record<Answer, { rows: Rec[]; give: (h: Phone) => Promise<() => ReturnType<Phone['entries']['keepBoth']>> }> = {
  'keep one': { rows: [x, y], give: async (h) => { const q = await shownPair(h, 'twice', x, y); return () => h.entries.keepOne(q, id(x)); } },
  'keep both': { rows: [x, y], give: async (h) => { const q = await shownPair(h, 'twice', x, y); return () => h.entries.keepBoth(q); } },
  'bring back': { rows: [xGone, yGone], give: async (h) => { const q = await shownPair(h, 'gone', x, y); return () => h.entries.bringBack(q, id(x)); } },
  'leave deleted': { rows: [xGone, yGone], give: async (h) => { const q = await shownPair(h, 'gone', x, y); return () => h.entries.leaveDeleted(q); } },
};
const EVERY = Object.keys(ANSWERS) as Answer[];
const entryChanged = async (p: Promise<unknown>) => {
  await expect(p).rejects.toBeInstanceOf(ConflictError);
  await expect(p).rejects.toMatchObject({ reason: 'entry-changed' });
};
const liveIds = async (h: Phone) => (await dump(h)).entries.filter((e) => e.deleted === 0).map((e) => e.id);

describe('D-12.20 keep only one', () => {
  test('D-12.20 D-05 the other entry is deleted, the kept one is untouched, and pair:one names the removed one first', async () => {
    const h = await phone([x, y]);
    const before = await row(h, x);
    await h.entries.keepOne(await shownPair(h, 'twice', x, y), id(x));
    expect(await row(h, x)).toEqual(before);
    expect(await row(h, y)).toEqual({ ...stored(y, 2), deleted: 1, updatedAt: NOW });
    const written = (await dump(h)).sharedSettings.find((s) => s.key === kOne(y, x));
    expect(written).toMatchObject({ value: true, rev: null, dirty: 1, localSeq: 1, updatedAt: NOW });
    expect(await truePairs(h)).toEqual([kOne(y, x)]);
  });

  test('D-12.20 keeping the second removes the first', async () => {
    const h = await phone([x, y]);
    await h.entries.keepOne(await shownPair(h, 'twice', x, y), id(y));
    expect(await liveIds(h)).toEqual([id(y)]);
    expect(await truePairs(h)).toEqual([kOne(x, y)]);
  });

  test('D-12.20 keeping an entry that is not one of the pair writes nothing', async () => {
    const other = diaper(3, A, T0 + DAY);
    const h = await phone([x, y, other]);
    const q = await shownPair(h, 'twice', x, y);
    const before = await dump(h);
    await expect(h.entries.keepOne(q, id(other))).rejects.toThrow();
    expect(await dump(h)).toEqual(before);
  });
});

describe('D-12.20 each answer is one transaction', () => {
  test.each(EVERY)('D-12.20 D-07 %s: when the pair record cannot be written, nothing is', async (answer) => {
    const h = await phone(ANSWERS[answer].rows);
    const give = await ANSWERS[answer].give(h);
    const before = await dump(h);
    h.db.sharedSettings.hook('creating', () => {
      throw new Error('injected');
    });
    await expect(give()).rejects.toThrow('injected');
    expect(await dump(h)).toEqual(before);
  });

  test('D-12.20 D-07 leave deleted: the second record fails, so the first is not kept either', async () => {
    const h = await phone([xGone, yGone]);
    const q = await shownPair(h, 'gone', x, y);
    let count = 0;
    h.db.sharedSettings.hook('creating', () => {
      if (++count > 1) throw new Error('injected');
    });
    await expect(h.entries.leaveDeleted(q)).rejects.toThrow('injected');
    expect(await pairs(h)).toEqual({});
  });
});

describe('D-12.20 the 5,000 pair records (design 6.4)', () => {
  const full = async (rows: Rec[]) => {
    const h = await phone(rows);
    await h.db.sharedSettings.bulkAdd(fPairs(5000).map((r) => stored(r)) as never[]);
    return h;
  };
  test('D-12.20 N-10 at the limit keep only one still removes the entry, without its record', async () => {
    const h = await full([x, y]);
    await h.entries.keepOne(await shownPair(h, 'twice', x, y), id(x));
    expect(await liveIds(h)).toEqual([id(x)]);
    expect(Object.keys(await pairs(h))).toHaveLength(5000);
  });
  test.each(['keep both', 'bring back', 'leave deleted'] as const)('D-12.20 N-10 at the limit %s is refused and nothing is written', async (answer) => {
    const h = await full(ANSWERS[answer].rows);
    const give = await ANSWERS[answer].give(h);
    const before = await dump(h);
    await expect(give()).rejects.toThrow();
    expect(await dump(h)).toEqual(before);
  });
});

describe('D-12.21 ordinary Delete', () => {
  // Passes before the feature exists: it pins that Delete stays as it is.
  test('D-12.21 F-07 Delete of one of a pair writes no pair record', async () => {
    const h = await phone([x, y]);
    await h.entries.softDelete(id(y));
    expect(await pairs(h)).toEqual({});
  });
  test('D-12.21 F-07 Delete of one of a pair leaves no question', async () => {
    const h = await phone([x, y]);
    await h.entries.softDelete(id(y));
    expect(await h.entries.questions()).toEqual([]);
  });
});

describe('D-12.22 Undo', () => {
  test('D-12.22 N-09 keep only one: the entry is live again, pair:one is null and the question is back', async () => {
    const h = await phone([x, y]);
    const { undo } = await h.entries.keepOne(await shownPair(h, 'twice', x, y), id(x));
    await h.entries.undoLast(undo);
    expect((await row(h, y))!.deleted).toBe(0);
    expect(await pairs(h)).toEqual({ [kOne(y, x)]: null });
    expect((await h.entries.questions()).map(brief)).toEqual([asked('twice', x, y)]);
  });
  test('D-12.22 N-09 keep both: pair:two is null and the question is back', async () => {
    const h = await phone([x, y]);
    const { undo } = await h.entries.keepBoth(await shownPair(h, 'twice', x, y));
    expect(await pairs(h)).toEqual({ [kTwo(x, y)]: true });
    await h.entries.undoLast(undo);
    expect(await pairs(h)).toEqual({ [kTwo(x, y)]: null });
    expect((await h.entries.questions()).map(brief)).toEqual([asked('twice', x, y)]);
  });
  test('D-12.22 N-09 leave deleted: both records are null and the question is back', async () => {
    const h = await phone([xGone, yGone]);
    const { undo } = await h.entries.leaveDeleted(await shownPair(h, 'gone', x, y));
    expect(await truePairs(h)).toEqual([kGone(x), kGone(y)].sort());
    await h.entries.undoLast(undo);
    expect(await pairs(h)).toEqual({ [kGone(x)]: null, [kGone(y)]: null });
    expect((await h.entries.questions()).map(brief)).toEqual([asked('gone', x, y)]);
  });
  test('D-12.22 N-09 bring back: the copy is deleted, pair:back stays, and the first question comes back once', async () => {
    const h = await phone([xGone, yGone]);
    const { undo, copy } = await h.entries.bringBack(await shownPair(h, 'gone', x, y), id(x));
    await h.entries.undoLast(undo);
    expect((await row(h, copy!.id))!.deleted).toBe(1);
    expect((await row(h, x))!.deleted).toBe(1);
    expect(await truePairs(h)).toEqual([`pair:back:${id(x)}:${copy!.id}`]);
    expect((await h.entries.questions()).map(brief)).toEqual([asked('gone', x, y)]);
  });
  test('D-12.22 N-09 bring back of "kept as two": Undo also takes back the pair:two of the copy', async () => {
    const h = await phone([xGone, y], [kTwo(x, y)]);
    const { undo, copy } = await h.entries.bringBack(await shownPair(h, 'two', x, y), id(x));
    const written = kTwo(copy as unknown as Rec, y);
    expect(await truePairs(h)).toContain(written);
    await h.entries.undoLast(undo);
    expect((await pairs(h))[written]).toBeNull();
    expect((await h.entries.questions()).map(brief)).toEqual([asked('two', x, y)]);
  });
  test.each(EVERY)('D-12.22 N-09 %s: Undo is refused, with nothing changed, when an entry changed since', async (answer) => {
    const h = await phone(ANSWERS[answer].rows);
    const res = await (await ANSWERS[answer].give(h))();
    const changed = res.copy ? res.copy.id : id(answer === 'keep one' ? y : x);
    const now = (await row(h, changed))!;
    await rawPut(h.factory, h.name, 'entries', { ...now, comment: 'changed since', localSeq: (now.localSeq as number) + 1 });
    const before = await dump(h);
    await expect(h.entries.undoLast(res.undo)).rejects.toMatchObject({ reason: 'undo-changed' });
    expect(await dump(h)).toEqual(before);
  });
  test('D-12.22 N-09 after a later save, the Undo of an answer is refused', async () => {
    const h = await phone([x, y]);
    const { undo } = await h.entries.keepBoth(await shownPair(h, 'twice', x, y));
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    await expect(h.entries.undoLast(undo)).rejects.toMatchObject({ reason: 'undo-stale' });
    expect(await truePairs(h)).toEqual([kTwo(x, y)]);
  });
});

describe('D-12.23 an entry that changed or vanished since it was shown', () => {
  const CHANGES: Array<[string, (h: Phone, target: Rec) => Promise<unknown>]> = [
    ['edited here', async (h, t) => {
      const now = (await row(h, t))!;
      await rawPut(h.factory, h.name, 'entries', { ...now, comment: 'edited', localSeq: (now.localSeq as number) + 1 });
    }],
    ['deleted or brought to life meanwhile', async (h, t) => {
      const now = (await row(h, t))!;
      await rawPut(h.factory, h.name, 'entries', { ...now, deleted: now.deleted === 1 ? 0 : 1, localSeq: (now.localSeq as number) + 1 });
    }],
    ['given another rev', async (h, t) => {
      await rawPut(h.factory, h.name, 'entries', { ...(await row(h, t))!, rev: 5 });
    }],
    ['gone from the phone', async (h, t) => {
      await h.db.entries.delete(id(t)); // the test removes it; the app never does
    }],
  ];
  const cases = EVERY.flatMap((answer) =>
    CHANGES.flatMap(([name, change]) => [0, 1].map((which) => [answer, name, which, change] as const)),
  );
  test.each(cases)('D-12.23 %s: entry %s (card %#) is refused with nothing written', async (answer, _n, which, change) => {
    const h = await phone(ANSWERS[answer].rows);
    const give = await ANSWERS[answer].give(h);
    // For "bring back" only the entry that is brought back has to be as shown.
    await change(h, answer === 'bring back' ? x : which === 0 ? x : y);
    const before = await dump(h);
    await entryChanged(give());
    expect(await dump(h)).toEqual(before);
  });

  test('D-12.23 bring back is refused when a live copy is there by now', async () => {
    const copy = diaper(9, A, T0);
    const h = await phone([xGone, yGone]);
    const q = await shownPair(h, 'gone', x, y);
    await put(h, copy);
    await rawPut(h.factory, h.name, 'sharedSettings', stored({ key: kBack(x, copy), value: true, schemaVersion: 4, updatedAt: T0, rev: null }));
    const before = await dump(h);
    await entryChanged(h.entries.bringBack(q, id(x)));
    expect(await dump(h)).toEqual(before);
  });

  test('D-12.23 edited in a second tab: refused there, and the edit stays', async () => {
    const h = await phone([x, y]);
    const q = await shownPair(h, 'twice', x, y);
    const tab = await openHarness({ factory: h.factory, name: h.name, clock: h.clock });
    await tab.entries.update(id(y), { comment: 'typed in the other tab' });
    await entryChanged(h.entries.keepOne(q, id(x)));
    expect(await row(h, y)).toMatchObject({ deleted: 0, comment: 'typed in the other tab' });
    expect(await pairs(h)).toEqual({});
  });

  test('D-12.23 two tabs keep different entries at the same moment: one wins and one entry is left', async () => {
    const h = await phone([x, y]);
    const tab = await openHarness({ factory: h.factory, name: h.name, clock: h.clock });
    const q = await shownPair(h, 'twice', x, y);
    const done = await Promise.allSettled([h.entries.keepOne(q, id(x)), tab.entries.keepOne(q, id(y))]);
    expect(done.map((d) => d.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await liveIds(h)).toHaveLength(1);
    expect(await truePairs(h)).toHaveLength(1);
  });

  test('D-12.23 N-09 the same keep only one twice in a row (a quick second tap): the second is refused', async () => {
    const h = await phone([x, y]);
    const q = await shownPair(h, 'twice', x, y);
    const done = await Promise.allSettled([h.entries.keepOne(q, id(x)), h.entries.keepOne(q, id(x))]);
    expect(done.map((d) => d.status)).toEqual(['fulfilled', 'rejected']);
    expect((await row(h, y))!.localSeq).toBe(2);
  });

  test('D-12.23 two bring backs of one question in a row make one copy', async () => {
    const h = await phone([xGone, yGone]);
    const q = await shownPair(h, 'gone', x, y);
    const done = await Promise.allSettled([h.entries.bringBack(q, id(x)), h.entries.bringBack(q, id(x))]);
    expect(done.map((d) => d.status)).toEqual(['fulfilled', 'rejected']);
    expect(await liveIds(h)).toHaveLength(1);
  });
});

describe('D-12.20 leave deleted (design 5.1)', () => {
  test('D-12.20 only the cards are marked: an entry on the "Also deleted" line is asked about next', async () => {
    const z = gone(diaper(3, A, T0 + 6 * MIN));
    const h = await phone([xGone, yGone, z]);
    await h.entries.leaveDeleted(await shownPair(h, 'gone', x, y));
    expect(await truePairs(h)).toEqual([kGone(x), kGone(y)].sort());
    expect((await h.entries.questions()).flatMap((q) => [q.a.entry.id, q.b?.entry.id])).not.toContain(undefined);
  });
  test('D-12.20 deleted copies of the marked entries are marked too', async () => {
    const copy = gone(diaper(9, A, T0));
    const h = await phone([xGone, yGone, copy], [kBack(x, copy)]);
    await h.entries.leaveDeleted(await shownPair(h, 'gone', x, y));
    expect(await truePairs(h)).toContain(kGone(copy));
    expect(await h.entries.questions()).toEqual([]);
  });
  test('D-12.20 the other entry of a "kept as two" stays live and unmarked', async () => {
    const h = await phone([xGone, y], [kTwo(x, y)]);
    await h.entries.leaveDeleted(await shownPair(h, 'two', x, y));
    expect(await truePairs(h)).toEqual([kGone(x), kTwo(x, y)].sort());
    expect(await liveIds(h)).toEqual([id(y)]);
  });
});

describe('D-12.26 the copy of Bring back (design 5.2)', () => {
  test('D-12.26 F-09 the copy equals the original except id, deleted and rev', async () => {
    const full = diaper(1, B, T0, 'both', { comment: 'rash cream', location: { placeId: null, name: 'Park' }, startZone: 'America/Chicago', createdAt: T0 - 5, updatedAt: T0 + 5, rev: 7 });
    const h = await phone([gone(full), yGone]);
    const before = await row(h, full);
    const { copy } = await h.entries.bringBack(await shownPair(h, 'gone', full, y), id(full));
    expect(copy!.id).not.toBe(id(full));
    expect(copy!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await row(h, copy!.id)).toEqual({ ...full, id: copy!.id, deleted: 0, rev: null, dirty: 1, localSeq: 1 });
    expect(await row(h, full)).toEqual(before);
    expect(await truePairs(h)).toEqual([`pair:back:${id(full)}:${copy!.id}`]);
  });
  test('D-12.26 F-21 a copied dose is not a prefill until it is confirmed again', async () => {
    const [m, n] = [gone(med(1, A, T0, 2.5)), gone(med(2, B, T0 + 12 * MIN, 5))];
    const h = await phone([m, n]);
    await rawPut(h.factory, h.name, 'entries', { ...(await row(h, m))!, doseHistoryConfirmed: 1 });
    const { copy } = await h.entries.bringBack(await shownPair(h, 'gone', m, n), id(m));
    expect((await row(h, copy!.id))!.doseHistoryConfirmed).toBeUndefined();
  });
});

describe('D-12.30 Undo and log again', () => {
  test('D-12.30 the new entry stands for the event, so no "Deleted" question after its twin is removed', async () => {
    const h = await phone([y]);
    const first = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: T0 });
    await h.entries.undoLast(first.undo);
    const again = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: T0 });
    await h.entries.keepOne(await shownPair(h, 'twice', again.entry as unknown as Rec, y), again.entry.id);
    expect(await h.entries.questions()).toEqual([]);
  });
});

describe('D-12.31 "Changed since"', () => {
  const settled = () => phone([x, gone(y)], [kOne(y, x)]);
  test('D-12.31 the kept one was moved: asked', async () => {
    const h = await settled();
    await h.entries.update(id(x), { start: T0 - 3 * HOUR });
    expect((await h.entries.questions()).map(brief)).toEqual([asked('changed', x, y)]);
  });
  test('D-12.31 the removed one was moved: asked', async () => {
    const h = await settled();
    await put(h, { ...gone(y), start: T0 - 3 * HOUR }, 2);
    expect((await h.entries.questions()).map(brief)).toEqual([asked('changed', x, y)]);
  });
  test.each([
    ['only the comment', { comment: 'new words' }],
    ['only the place', { location: { placeId: null, name: 'Park' } }],
  ])('D-12.31 %s changed: not asked', async (_n, patch) => {
    const h = await settled();
    await h.entries.update(id(x), patch);
    expect(await h.entries.questions()).toEqual([]);
  });
  test('D-12.31 only the dose changed: not asked', async () => {
    const [m, n] = [med(1, A, T0, 2.5), med(2, B, T0 + 12 * MIN, 5)];
    const h = await phone([m, gone(n)], [kOne(n, m)]);
    await put(h, med(1, A, T0, 3), 2);
    expect(await h.entries.questions()).toEqual([]);
  });
});

describe('F-21.65 a link to a removed reading (design 5.6)', () => {
  const link = temp(1, A, T0, 38, 'c', 'ear');
  const twin = temp(2, B, T0 + 5 * MIN, 100.4, 'f');
  const dose = med(3, A, T0, 2.5);
  (dose.details as Rec).temperatureEntryId = id(link);

  test('F-21.65 F-21 a live reading is the one linked', async () => {
    const h = await phone([link, twin, dose]);
    expect((await h.entries.linkedReading(id(link)))!.id).toBe(id(link));
  });
  test('F-21.65 D-12 the removed reading shows its look-alike, and the medicine entry is byte-equal', async () => {
    const h = await phone([link, twin, dose]);
    const before = await row(h, dose);
    await h.entries.keepOne(await shownPair(h, 'twice', link, twin), id(twin));
    expect((await h.entries.linkedReading(id(link)))!.id).toBe(id(twin));
    expect(await row(h, dose)).toEqual(before);
  });
  test('F-21.65 D-12 a brought-back copy is found', async () => {
    const h = await phone([gone(link), dose, gone(twin)]);
    const { copy } = await h.entries.bringBack(await shownPair(h, 'gone', link, twin), id(link));
    expect((await h.entries.linkedReading(id(link)))!.id).toBe(copy!.id);
  });
  test('F-21.65 F-21 no live look-alike: none', async () => {
    const h = await phone([gone(link), dose, temp(4, B, T0, 39, 'c')]);
    expect(await h.entries.linkedReading(id(link))).toBeUndefined();
  });
});

describe('D-12.32 older questions on Home (design 3)', () => {
  const old = [diaper(11, A, NOW - 16 * DAY), diaper(12, B, NOW - 16 * DAY)];
  const oldDose = [med(13, A, NOW - 20 * DAY), med(14, B, NOW - 20 * DAY)];
  const recent = [diaper(15, A, NOW - DAY), diaper(16, B, NOW - DAY)];

  test('D-12.32 before any full search the numbers are 0', async () => {
    const h = await phone([...old, ...oldDose]);
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 0 });
  });
  test('D-12.32 a full search counts the questions with both starts more than 7 days ago, medicine apart', async () => {
    const h = await phone([...old, ...oldDose, ...recent]);
    expect(await h.entries.searchAll()).toHaveLength(3);
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 1, other: 1 });
    expect((await h.db.deviceMeta.get('olderToCheck' as never))?.value).toEqual({ medicine: 1, other: 1 });
  });
  test('D-12.32 one start within 7 days does not count as older', async () => {
    const h = await phone([diaper(1, A, NOW - 7 * DAY - MIN), diaper(2, B, NOW - 7 * DAY + MIN)]);
    await h.entries.searchAll();
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 0 });
  });
  test('D-12.32 0 after the answers', async () => {
    const h = await phone(old);
    await h.entries.searchAll();
    await h.entries.keepBoth(await shownPair(h, 'twice', old[0]!, old[1]!));
    await h.entries.searchAll();
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 0 });
  });
  test('D-12.32 a number that is too high after an ordinary Delete is corrected by the next full search', async () => {
    const h = await phone(old);
    await h.entries.searchAll();
    await h.entries.softDelete(id(old[1]!));
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 1 });
    await h.entries.searchAll();
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 0 });
  });
  test('D-12.32 the number is not in a backup', async () => {
    const h = await phone(old);
    await h.entries.searchAll();
    const snapshot = JSON.stringify(await h.backup.readSnapshot());
    expect(snapshot).not.toContain('olderToCheck');
  });
});

describe('D-12.10 the bounds of the search (design 8)', () => {
  const filler = (from: number, count: number, start: number): Rec[] =>
    Array.from({ length: count }, (_, i) => diaper(from + i, A, start + i * 30_000));
  const twins = (count: number, start: number): Rec[] =>
    Array.from({ length: count }, (_, i) => [diaper(10_000 + 2 * i, A, start + i * 30_000), diaper(10_001 + 2 * i, B, start + i * 30_000)]).flat();
  const dose = [med(1, A, NOW - 6 * DAY, 2.5), med(2, B, NOW - 6 * DAY + 50 * MIN, 5)];

  test.each([
    ['nothing between the two', [] as Rec[]],
    ['30 other medicines between the two', Array.from({ length: 30 }, (_, i) => med(100 + i, A, NOW - 6 * DAY + (i + 1) * MIN, 1, `Sample ${i}`))],
  ])('D-12.10 F-21 the medicine pair is found behind 5,000 diaper pairs and 1,000 newer diapers, %s', async (_n, between) => {
    const h = await phone();
    const rows = [...twins(5000, NOW - 5 * DAY), ...filler(30_000, 1000, NOW - DAY), ...dose, ...between];
    await h.db.entries.bulkAdd(rows.map((r) => stored(r)) as never[]);
    for (const found of [await h.entries.questions({ from: NOW - 7 * DAY, to: NOW + HOUR }), await h.entries.questions()]) {
      expect(brief(found[0]!)).toEqual(asked('twice', ...dose));
    }
  }, 120_000);

  test('D-12.10 a range holds the entries that start in it', async () => {
    const h = await phone([diaper(1, A, T0 - 3 * DAY), diaper(2, B, T0 - 3 * DAY), x, y]);
    expect((await h.entries.questions({ from: T0 - HOUR, to: T0 + HOUR })).map(brief)).toEqual([asked('twice', x, y)]);
  });
  test('D-12.10 an entry that a pair record names outside the range is fetched by id', async () => {
    const far = diaper(2, B, T0 - 30 * DAY);
    const h = await phone([xGone, far], [kTwo(x, far)]);
    expect((await h.entries.questions({ from: T0 - HOUR, to: T0 + HOUR })).map(brief)).toEqual([asked('two', x, far)]);
  });
  test('D-12.10 D-05 a damaged stored row is skipped and nothing throws', async () => {
    const h = await phone([x, y, { ...diaper(3, B, T0), details: null }]);
    expect((await h.entries.questions()).map(brief)).toEqual([asked('twice', x, y)]);
  });
  test('D-12.10 no entries: no question', async () => {
    const h = await phone();
    expect(await h.entries.questions()).toEqual([]);
    expect(await h.entries.searchAll()).toEqual([]);
  });
});

describe('D-12.42 the full search that Home starts', () => {
  const OLD = [diaper(1, A, T0 - 16 * DAY), diaper(2, B, T0 - 16 * DAY)];
  let marks: Map<string, string>;
  beforeEach(() => {
    marks = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => marks.get(k) ?? null,
      setItem: (k: string, v: string) => void marks.set(k, v),
      removeItem: (k: string) => void marks.delete(k),
    });
  });
  afterEach(() => void vi.unstubAllGlobals());
  const searched = async (h: Phone, at: number) => {
    marks.set(`${h.db.name}:full-search`, '1');
    await h.db.transaction('rw', h.db.deviceMeta, () => h.db.deviceMeta.put({ key: 'olderSearch', value: { at, deleted: 0 } }));
  };

  test('D-12.42 the first time after the update it runs, whatever Home found; then not again', async () => {
    const h = await phone(OLD);
    await h.entries.keepOlderCurrent(false);
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 1 });
    await put(h, med(3, A, T0 - 16 * DAY));
    await put(h, med(4, B, T0 - 16 * DAY));
    await h.entries.keepOlderCurrent(false);
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 1 });
  });

  test('D-12.42 D-09 it runs again after an import that no search followed', async () => {
    const from = await phone(OLD);
    const h = await phone();
    await h.entries.keepOlderCurrent(false);
    await h.entries.searchDue(); // as the import screen does before it writes
    await importFile(h, await backupOf(from));
    await h.entries.keepOlderCurrent(false);
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 1 });
  });

  test('D-12.42 the first search writes no row where it finds nothing, and is not repeated', async () => {
    const h = await phone();
    const before = await dump(h);
    await h.entries.keepOlderCurrent(false);
    expect(await dump(h)).toEqual(before);
    for (const r of OLD) await put(h, r);
    await h.entries.keepOlderCurrent(false);
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 0 });
  });

  test('D-12.42 after a search it runs again only when more than a day has passed', async () => {
    const h = await phone(OLD);
    await searched(h, NOW - DAY);
    await h.entries.keepOlderCurrent(true);
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 0 });
    expect(await h.entries.olderSearch()).toEqual({ at: NOW - DAY, deleted: 0 });
    await searched(h, NOW - DAY - 1);
    await h.entries.keepOlderCurrent(false);
    expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 1 });
    expect(await h.entries.olderSearch()).toEqual({ at: NOW, deleted: 0 });
  });

  test('D-12.42 D-07 a search with no question and no stored number opens no write transaction', async () => {
    const h = await phone();
    const opened = vi.spyOn(h.db, 'transaction');
    await h.entries.keepOlderCurrent(false); // the first search after the update
    await h.entries.searchAll();
    expect(opened.mock.calls.map((c) => String(c[0])).filter((mode) => mode.startsWith('rw'))).toEqual([]);
  });

  test('D-12.42 with nothing stored, only a question that Home found sets the day to look back from', async () => {
    const h = await phone();
    await h.entries.keepOlderCurrent(false);
    await h.entries.keepOlderCurrent(false);
    expect(await h.entries.olderSearch()).toEqual({ at: null, deleted: 0 });
    await h.entries.keepOlderCurrent(true);
    expect(await h.entries.olderSearch()).toEqual({ at: NOW, deleted: 0 });
  });
});
