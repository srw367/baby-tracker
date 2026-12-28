// #202 (docs/design/export-import.md 8.2): the line that names each medicine entry an import will delete. Pure text:
// name, dose, date and time in the home zone (the local time too when logged in another zone), and whose phone.
import { describe, expect, test } from 'vitest';
import type { MedicineEntry } from '../../../src/domain/types';
import type { ImportSummary } from '../../../src/io/merge';
import { deletedMedicineLines, moreDeletedMedicineText } from '../../../src/ui/view/import-vm';
import { CHI, DEVICE_ID, MIN, NY, OTHER_DEVICE, eid } from '../../fixtures/export-builders';
import { PRODUCT_LABEL, medicine } from '../../fixtures/phase-1b';

const LA = 'America/Los_Angeles';
const AT = Date.UTC(2026, 11, 28, 8, 2); // 3:02 AM EST on 28 Dec 2026
const dose = (n: number, details: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  medicine(n, details, { start: AT, createdBy: DEVICE_ID, ...over }) as unknown as MedicineEntry;
const summaryOf = (...deletedMedicine: MedicineEntry[]) => ({ deletedMedicine }) as unknown as ImportSummary;
const ctx = (over: { homeZone?: string; names?: Map<string, string> } = {}) => ({ homeZone: NY, deviceId: DEVICE_ID, names: new Map<string, string>(), ...over });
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
    expect(line(other, ctx({ names: new Map([[OTHER_DEVICE, 'Sam <b>']]) })).who).toEqual({ user: 'Sam <b>' });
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
