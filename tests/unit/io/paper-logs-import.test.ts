// #246: the backup that tools/paper_logs/convert.py makes from sample.csv is accepted by the app's own check and import.
// The pytest next to the script asserts that it still writes this fixture (ids aside: the fixture's are counted, not
// hashed, so that the fixture guard accepts them).
// paper-logs-corrections.json holds one backup per step of a table that is imported, corrected with --corrects, undone
// with --undo and imported again; the pytest asserts that the script still writes those too.
// Each step corrects the newest file: the script refuses an older one (its pytest), by what the files hold.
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

type Step = keyof typeof chain;
const file = (step: Step): Rec[] => chain[step].entries as unknown as Rec[];
const liveOf = (rows: Rec[]): Rec[] => rows.filter((e) => e.deleted === 0);
const PAPER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

/** Import one step through the app's check, plan and write. Returns what the screen would show. */
async function importStep(h: BackupHarness, step: Step) {
  const text = JSON.stringify(chain[step]);
  const res = checkImportText(text);
  if (!res.ok) throw new Error(JSON.stringify(res.refusal));
  const planned = await h.backup.planImport(res.checked);
  if (!planned.ok) throw new Error(planned.refusal.reason);
  expect(await h.backup.applyImport(res.checked, planned.plan, text.length)).toMatchObject({ ok: true });
  const { summary } = planned.plan;
  return {
    added: Object.values(summary.entries).reduce((n, c) => n + c.new, 0) - summary.newDeleted,
    deleted: summary.willDelete.total,
    nothingToDo: summary.nothingToDo,
  };
}

const stored = async (h: BackupHarness): Promise<Rec[]> => (await rawDump(h.factory, h.name)).entries;

/** The paper entry of a step's file that was made from the row with this start. */
const rowAt = (step: Step, type: string): Rec => {
  const found = liveOf(file(step)).filter((e) => (e.details as { type?: string }).type === type);
  expect(found).toHaveLength(1);
  return found[0]!;
};

describe('D-05 D-09 F-16 correcting and undoing an import of paper logs (#246)', () => {
  test('D-09 F-16 the check accepts every file as it is', () => {
    for (const step of Object.keys(chain) as Step[]) {
      const res = checkImportText(JSON.stringify(chain[step]));
      if (!res.ok) throw new Error(`${step}: ${JSON.stringify(res.refusal)}`);
      expect(res.checked.entries, step).toEqual(chain[step].entries);
    }
  });

  test('D-05 each file holds all of the one before, so the script can tell an older one and refuse it', () => {
    const steps = Object.keys(chain) as Step[];
    steps.slice(1).forEach((step, i) => {
      const now = byId(file(step));
      for (const before of file(steps[i]!)) {
        const after = now.get(before.id as string);
        expect(after, `${step} ${String(before.id)}`).toBeDefined();
        if (before.deleted === 1) expect(after!.deleted, `${step} ${String(before.id)}`).toBe(1);
      }
    });
  });

  test('D-05 D-09 each step imported twice leaves the phone as the table is, and nothing else is touched', async () => {
    const h = await openBackupHarness({ now: chain.first.exportedAt });
    expect(await importStep(h, 'first')).toEqual({ added: 9, deleted: 0, nothingToDo: false });
    expect(await importStep(h, 'first')).toEqual({ added: 0, deleted: 0, nothingToDo: true });

    // In the app: two entries of its own (one at the same moment as a paper row), one paper entry edited, one deleted.
    const night = rowAt('first', 'night');
    const dirty = rowAt('first', 'dirty');
    const own = [
      await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: liveOf(file('first'))[0]!.start as number }),
      await h.entries.create({ kind: 'feed', details: { method: 'bottle', milk: 'formula', amount: { value: 2, unit: 'oz' } } }),
    ].map((r) => r.entry.id);
    await h.entries.update(night.id as string, { comment: 'Example edit in the app' });
    await h.entries.softDelete(dirty.id as string);
    const mine = byId((await stored(h)).filter((e) => own.includes(e.id as string)));
    expect(mine.size).toBe(2);

    const check = async (step: Step, edited: boolean, deletedInApp: boolean) => {
      const rows = await stored(h);
      for (const [id, rec] of mine) expect(byId(rows).get(id), `${step}: an entry of the app`).toEqual(rec);
      const paper = liveOf(rows.filter((e) => e.createdBy === PAPER));
      const wanted = liveOf(file(step)).filter((e) => !(deletedInApp && e.id === dirty.id));
      expect(paper.map((e) => e.id).sort(), step).toEqual(wanted.map((e) => e.id).sort());
      for (const want of wanted) {
        const have = stripLocal([byId(paper).get(want.id as string)!])[0]!;
        if (edited && want.id === night.id) expect(have.comment, step).toBe('Example edit in the app');
        else expect(have, `${step} ${String(want.id)}`).toEqual(want);
      }
    };

    const twice = async (step: Step, added: number, deleted: number, edited = true, deletedInApp = true) => {
      expect(await importStep(h, step), step).toEqual({ added, deleted, nothingToDo: false });
      await check(step, edited, deletedInApp);
      expect(await importStep(h, step), `${step} again`).toEqual({ added: 0, deleted: 0, nothingToDo: true });
      await check(step, edited, deletedInApp);
    };

    await twice('amount', 1, 1);
    await twice('time', 1, 1);
    await twice('comment', 1, 1);
    await twice('removed', 0, 2);
    // Back to the first form: the rows that changed or were gone come with new ids.
    await twice('back', 5, 3);
    // The one deleted in the app is already deleted, so the app counts one fewer than the file.
    await twice('undo', 0, 8);
    expect(liveOf(await stored(h)).map((e) => e.id).sort()).toEqual([...own].sort());
    // After an undo every row is new again, also the edited and the deleted one, with the table's values.
    await twice('again', 9, 0, false, false);
    expect(byId(await stored(h)).get(dirty.id as string)).toMatchObject({ deleted: 1 });
    expect(byId(await stored(h)).get(night.id as string)).toMatchObject({ deleted: 1, comment: 'Example edit in the app' });
    h.db.close();
  });
});
