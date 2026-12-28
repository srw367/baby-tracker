// #202 (docs/design/export-import.md 8.2): the line that names each medicine entry an import will delete. Pure text:
// name, dose, date and time in the home zone (the local time too when logged in another zone), and whose phone.
import { describe, expect, test } from 'vitest';
import type { MedicineEntry } from '../../../src/domain/types';
import type { ImportSummary } from '../../../src/io/merge';
import { deletedMedicineLines, importLabel, moreDeletedMedicineText } from '../../../src/ui/view/import-vm';
import type { ImportPlan } from '../../../src/io/merge';
import { CHI, DEVICE_ID, MIN, NY, OTHER_DEVICE, eid } from '../../fixtures/export-builders';
import { PRODUCT_LABEL, medicine } from '../../fixtures/phase-1b';

const LA = 'America/Los_Angeles';
const AT = Date.UTC(2026, 11, 28, 8, 2); // 3:02 AM EST on 28 Dec 2026
const dose = (n: number, details: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  medicine(n, details, { start: AT, createdBy: DEVICE_ID, ...over }) as unknown as MedicineEntry;
const summaryOf = (...deletedMedicine: MedicineEntry[]) => ({ deletedMedicine }) as unknown as ImportSummary;
const NOW = Date.UTC(2026, 11, 29, 12, 0);
const ctx = (over: { homeZone?: string; phoneZone?: string; now?: number; names?: Map<string, string> } = {}) =>
  ({ homeZone: NY, phoneZone: over.homeZone ?? NY, now: NOW, deviceId: DEVICE_ID, names: new Map<string, string>(), ...over });
const line = (entry: MedicineEntry, c = ctx()) => deletedMedicineLines(summaryOf(entry), c)[0]!;

describe('D-09.95 F-21 the text of a deleted medicine entry', () => {
  test('D-09.95 name, dose, date and time in the home zone, and this phone', () => {
    expect(line(dose(1, { medicineName: 'Tylenol', dose: { value: 2.5, unit: 'ml' } }))).toEqual({
      id: eid(1), name: 'Tylenol', dose: '2.5 mL', when: 'Dec 28, 3:02 AM', who: 'This phone',
    });
  });

  test('D-09.95 the other phone, and a parent name as user text', () => {
    const other = dose(1, { dose: { value: 80, unit: 'mg' } }, { createdBy: OTHER_DEVICE });
    expect(line(other)).toMatchObject({ name: PRODUCT_LABEL, dose: '80 mg', who: 'Other phone' });
    expect(line(other, ctx({ names: new Map([[OTHER_DEVICE, 'Parent B <b>']]) })).who).toEqual({ user: 'Parent B <b>' });
  });

  test('D-09.95 D-11 the date and time follow the home zone, and an entry logged in another zone shows its local time too', () => {
    expect(line(dose(1), ctx({ homeZone: CHI })).when).toBe('Dec 28, 2:02 AM (3:02 AM EST)');
    // Home date and local date differ: the date is the home zone's.
    expect(line(dose(1, {}, { startZone: LA })).when).toBe('Dec 28, 3:02 AM (12:02 AM PST)');
    expect(line(dose(1, {}, { startZone: CHI }), ctx({ homeZone: CHI })).when).toBe('Dec 28, 2:02 AM');
  });

  test('D-09.95 D-10 a clock time that happens twice says which', () => {
    const first = Date.UTC(2026, 10, 1, 5, 30);
    expect(line(dose(1, {}, { start: first })).when).toBe('Nov 1, 1:30 AM EDT');
    expect(line(dose(1, {}, { start: first + 60 * MIN })).when).toBe('Nov 1, 1:30 AM EST');
  });

  test('D-09.95 the year shows when the date is not in the current year, by the home zone', () => {
    expect(line(dose(1), ctx({ now: Date.UTC(2027, 0, 2) })).when).toBe('Dec 28, 2026, 3:02 AM');
    // 11 PM on 31 Dec at home is already 2027 in UTC: at home it is last year.
    const eve = dose(1, {}, { start: Date.UTC(2027, 0, 1, 4, 0) });
    expect(line(eve, ctx({ now: Date.UTC(2027, 0, 1, 6, 0) })).when).toBe('Dec 31, 2026, 11:00 PM');
    expect(line(eve, ctx({ now: Date.UTC(2027, 0, 1, 4, 30) })).when).toBe('Dec 31, 11:00 PM');
  });

  test('D-09.95 D-11 with the phone outside the home zone, the home time names its zone', () => {
    expect(line(dose(1), ctx({ phoneZone: LA })).when).toBe('Dec 28, 3:02 AM ET');
    expect(line(dose(1, {}, { startZone: LA }), ctx({ phoneZone: LA })).when).toBe('Dec 28, 3:02 AM ET (12:02 AM PST)');
    expect(line(dose(1), ctx({ phoneZone: 'America/Detroit' })).when).toBe('Dec 28, 3:02 AM');
  });

  test('D-09.95 N-10 at most 50 lines, then how many more; the newest 50 are the ones shown', () => {
    const many = (n: number) => summaryOf(...Array.from({ length: n }, (_, i) => dose(i + 1, {}, { start: AT - i * MIN })));
    for (const n of [0, 1, 50]) expect(moreDeletedMedicineText(many(n))).toBeNull();
    expect(deletedMedicineLines(many(0), ctx())).toEqual([]);
    expect(deletedMedicineLines(many(51), ctx())).toHaveLength(50);
    expect(deletedMedicineLines(many(51), ctx()).map((l) => l.id)).toEqual(Array.from({ length: 50 }, (_, i) => eid(i + 1)));
    expect(moreDeletedMedicineText(many(51))).toBe('and 1 more medicine entry');
    expect(moreDeletedMedicineText(many(53))).toBe('and 3 more medicine entries');
  });
});

describe('D-09.37 the Import button reads as the result line does (#202)', () => {
  const plan = (o: { added?: number; deleted?: number; updated?: number }) => ({
    outcomes: Array.from({ length: o.updated ?? 0 }, () => ({ outcome: 'updated', reason: 'local-unreadable' })),
    summary: {
      entries: { diaper: { new: o.added ?? 0 } }, places: { new: 0 }, settings: { new: 0 },
      willDelete: { total: o.deleted ?? 0 },
    },
  }) as unknown as ImportPlan;

  test('D-09.37 with nothing new it still says 0 new before deletions and updates', () => {
    expect(importLabel(plan({ deleted: 2 }))).toBe('Import 0 new, delete 2');
    expect(importLabel(plan({ updated: 1 }))).toBe('Import 0 new, update 1');
    expect(importLabel(plan({ deleted: 2, updated: 1 }))).toBe('Import 0 new, delete 2, update 1');
    expect(importLabel(plan({ added: 3, deleted: 2 }))).toBe('Import 3 new, delete 2');
    expect(importLabel(plan({ added: 3 }))).toBe('Import 3 new');
    expect(importLabel(plan({}))).toBe('Import settings');
  });
});
