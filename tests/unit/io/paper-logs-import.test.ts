// #246: the backup that tools/paper_logs/convert.py makes from sample.csv is accepted by the app's own check and import.
// The pytest next to the script asserts that it still writes this fixture (ids aside: the fixture's are counted, not
// hashed, so that the fixture guard accepts them).
import { describe, expect, test } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import { openBackupHarness } from '../../fixtures/backup-harness';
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
