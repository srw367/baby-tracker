// D-09.37 "Export this phone first" (decision 158): shown whenever the import changes existing data other than
// untouched seed defaults. Plans are built by hand: only `outcomes` matters to the rule.
import { describe, expect, test } from 'vitest';
import type { ImportPlan, PlannedOutcome } from '../../../src/io/merge';
import { offerExportFirst } from '../../../src/ui/view/import-vm';

const planOf = (...outcomes: PlannedOutcome[]) => ({ outcomes }) as unknown as ImportPlan;

describe('D-09.37 offer to export the phone first', () => {
  test('D-09.37 updates that are only untouched seed settings (localSeq 1, rev null): the offer is hidden', () => {
    const plan = planOf(
      { table: 'sharedSettings', id: 'homeZone', outcome: 'updated', reason: 'seed' },
      { table: 'places', id: 'home', outcome: 'updated', reason: 'seed' },
      { table: 'entries', id: 'e1', outcome: 'new' },
    );
    expect(offerExportFirst(plan)).toBe(false);
  });

  test('D-09.37 a repair of a damaged local record (local-unreadable): the offer is shown', () => {
    const plan = planOf({ table: 'entries', id: 'e1', outcome: 'updated', reason: 'local-unreadable' });
    expect(offerExportFirst(plan)).toBe(true);
  });

  test('D-09.37 a seed update together with a repair: the offer is shown', () => {
    const plan = planOf(
      { table: 'places', id: 'home', outcome: 'updated', reason: 'seed' },
      { table: 'entries', id: 'e1', outcome: 'updated', reason: 'local-unreadable' },
    );
    expect(offerExportFirst(plan)).toBe(true);
  });
});
