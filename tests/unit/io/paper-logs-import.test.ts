// #246: the backup that tools/paper_logs/convert.py makes from sample.csv is accepted by the app's own check and import.
// The pytest next to the script asserts that it still writes this fixture (ids aside: the fixture's are counted, not
// hashed, so that the fixture guard accepts them).
// paper-logs-corrections.json holds every version of the one backup file of a table that is changed at random and
// undone now and then; the pytest asserts that the script still writes them, and that each one's live entries are the
// table. Here phones import those versions, skip and repeat some, and change entries in the app in between.
import { describe, expect, test } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import { byId, openBackupHarness, rawDump, stripLocal } from '../../fixtures/backup-harness';
import type { BackupHarness } from '../../fixtures/backup-harness';
import type { Rec } from '../../fixtures/export-builders';
import chain from '../../fixtures/exports/paper-logs-corrections.json';
import sample from '../../fixtures/exports/paper-logs-sample.json';

const TEXT = JSON.stringify(sample);

function checked() {
  const res = checkImportText(TEXT);
  if (!res.ok) throw new Error(JSON.stringify(res.refusal));
  return res.checked;
}

describe('D-09 F-01 F-02 F-03 a backup made from paper logs', () => {
  test('D-09 the check accepts every entry as it is', () => {
    expect(checked().entries).toEqual(sample.entries);
  });

  test('D-09 F-01 F-02 F-03 imports with the right counts, and a second import finds everything unchanged', async () => {
    const h = await openBackupHarness({ now: sample.exportedAt });
    const file = checked();
    const first = await h.backup.planImport(file);
    if (!first.ok) throw new Error(first.refusal.reason);
    const none = { updated: 0, unchanged: 0, skipped: 0 };
    expect(first.plan.summary.entries).toMatchObject({
      diaper: { new: 6, ...none },
      feed: { new: 10, ...none },
      sleep: { new: 6, ...none },
    });
    expect(await h.backup.applyImport(file, first.plan, TEXT.length)).toMatchObject({ ok: true });

    const second = await h.backup.planImport(checked());
    if (!second.ok) throw new Error(second.refusal.reason);
    const same = { new: 0, updated: 0, skipped: 0 };
    expect(second.plan.summary.entries).toMatchObject({
      diaper: { unchanged: 6, ...same },
      feed: { unchanged: 10, ...same },
      sleep: { unchanged: 6, ...same },
    });
    expect(second.plan.summary.nothingToDo).toBe(true);
    h.db.close();
  });
});

const PAPER = chain.file.exportedBy;
const all = chain.entries as unknown as Rec[];

/** The one backup file as it was after step n: every entry made so far, the gone ones marked as deleted. */
function version(n: number): Rec[] {
  const { made, live } = chain.steps[n]!;
  return all.slice(0, made).map((e, i) => (live.includes(i + 1) ? e : { ...e, deleted: 1 }));
}
const textOf = (n: number): string => JSON.stringify({ ...chain.file, exportedAt: chain.file.exportedAt + n, entries: version(n) });
const liveIds = (rows: Rec[]): string[] => rows.filter((e) => e.deleted === 0).map((e) => e.id as string).sort();
const stored = async (h: BackupHarness): Promise<Rec[]> => (await rawDump(h.factory, h.name)).entries;

/** Import one version through the app's check, plan and write. True if the app had nothing to do. */
async function importVersion(h: BackupHarness, n: number): Promise<boolean> {
  const text = textOf(n);
  const res = checkImportText(text);
  if (!res.ok) throw new Error(`step ${n}: ${JSON.stringify(res.refusal)}`);
  const planned = await h.backup.planImport(res.checked);
  if (!planned.ok) throw new Error(planned.refusal.reason);
  expect(await h.backup.applyImport(res.checked, planned.plan, text.length)).toMatchObject({ ok: true });
  return planned.plan.summary.nothingToDo;
}

/** A small seeded generator, so that every run does the same. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('D-05 D-09 one backup file of paper logs, changed and undone, against the real import (#246)', () => {
  test('D-09 the check accepts every version as it is', () => {
    for (let n = 0; n < chain.steps.length; n++) {
      const res = checkImportText(textOf(n));
      if (!res.ok) throw new Error(`step ${n}: ${JSON.stringify(res.refusal)}`);
      expect(res.checked.entries, `step ${n}`).toEqual(version(n));
    }
  });

  test('D-05 D-09 after each import the app holds the table, and entries of the app are never touched', async () => {
    const seen = { skipped: 0, repeated: 0, older: 0, edited: 0, deleted: 0, own: 0 };
    for (const seed of [246, 247, 248]) {
      const rng = seeded(seed);
      const h = await openBackupHarness({ now: chain.file.exportedAt });
      const own = new Map<string, Rec>(); // entries logged in the app, as stored
      const edited = new Map<string, string>(); // paper entry: the comment typed in the app
      const deleted = new Set<string>(); // paper entries deleted in the app
      let last = -1; // the latest version that was imported
      for (let n = 0; n < chain.steps.length; n++) {
        const at = `seed ${seed} step ${n} (${chain.steps[n]!.operation})`;
        const here = liveIds((await stored(h)).filter((e) => e.createdBy === PAPER));
        const one = () => here[Math.floor(rng() * here.length)]!;
        if (here.length > 0 && rng() < 0.4) {
          const id = one();
          await h.entries.update(id, { comment: `Example edit ${n}` });
          edited.set(id, `Example edit ${n}`);
          seen.edited++;
        }
        if (here.length > 0 && rng() < 0.3) {
          const id = one();
          await h.entries.softDelete(id);
          deleted.add(id);
          seen.deleted++;
        }
        if (rng() < 0.2) {
          // At the time of a paper entry, so that nothing but the id can tell them apart.
          const start = all[Math.floor(rng() * all.length)]!.start as number;
          const id = (await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start })).entry.id;
          own.set(id, byId(await stored(h)).get(id)!);
          seen.own++;
        }

        // The last version is always imported.
        if (n < chain.steps.length - 1 && rng() < 0.35) seen.skipped++;
        else {
          await importVersion(h, n);
          last = n;
          if (rng() < 0.25) {
            expect(await importVersion(h, n), `${at}: again`).toBe(true);
            seen.repeated++;
          }
        }
        // An older copy imported after a newer one changes nothing.
        if (last > 0 && rng() < 0.25) {
          const older = Math.floor(rng() * last);
          const before = await stored(h);
          expect(await importVersion(h, older), `${at}: older ${older}`).toBe(true);
          expect(await stored(h), `${at}: older ${older}`).toEqual(before);
          seen.older++;
        }

        const rows = await stored(h);
        for (const [id, rec] of own) expect(byId(rows).get(id), `${at}: an entry of the app`).toEqual(rec);
        const paper = byId(rows.filter((e) => e.createdBy === PAPER && e.deleted === 0));
        const file = last < 0 ? [] : version(last);
        const wanted = liveIds(file).filter((id) => !deleted.has(id));
        expect([...paper.keys()].sort(), at).toEqual(wanted);
        for (const id of wanted) {
          const want = byId(file).get(id)!;
          const comment = edited.get(id);
          const have = stripLocal([paper.get(id)!])[0]!;
          if (comment === undefined) expect(have, `${at} ${id}`).toEqual(want);
          else expect(have.comment, `${at} ${id}`).toBe(comment);
        }
      }
      h.db.close();
    }
    for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
  });
});
