// #123 (PO 2026-12-23): the temperature form refuses a reading that looks like a typing or unit mistake.
import { describe, expect, test } from 'vitest';
import { validateEntry } from '../../../src/domain/validate';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import { readingRefusal } from '../../../src/ui/view/reading-check';
import { eid, NOW, stored } from '../../fixtures/export-builders';
import { phase1bFile, temperature } from '../../fixtures/phase-1b';

const F = 'Check the reading. It must be between 86 and 113 °F.';
const C = 'Check the reading. It must be between 30 and 45 °C.';
const UNIT = ' Is the unit right?';

describe('F-10 F-20 reasonable temperatures on the form', () => {
  test.each([
    ['f', 86], ['f', 86.0001], ['f', 98.6], ['f', 113], ['c', 30], ['c', 37], ['c', 45],
  ] as const)('F-10 accepts %s %s (limits included)', (unit, value) => {
    expect(readingRefusal({ value, unit }, unit)).toBe('');
  });

  test.each([
    ['f', 85.9, F], ['f', 85.999, F], ['f', 113.001, F], ['f', 113.1, F], ['f', 986, F], ['f', 0, F], ['f', -98.6, F],
    ['c', 29.9, C], ['c', 29.999, C], ['c', 45.001, C], ['c', 45.1, C], ['c', 986, C],
    ['f', 37, F + UNIT], ['f', 30, F + UNIT], ['f', 45, F + UNIT],
    ['c', 98.6, C + UNIT], ['c', 86, C + UNIT], ['c', 113, C + UNIT],
  ] as const)('F-10 refuses %s %s, without rounding it into range', (unit, value, text) => {
    expect(readingRefusal({ value, unit }, unit)).toBe(text);
  });

  test('F-13 F-10 a copied pair is judged in its own unit and worded in the form unit', () => {
    expect(readingRefusal({ value: 30, unit: 'c' }, 'f')).toBe('');
    expect(readingRefusal({ value: 86, unit: 'f' }, 'c')).toBe('');
    expect(readingRefusal({ value: 113, unit: 'f' }, 'c')).toBe('');
    expect(readingRefusal({ value: 986, unit: 'f' }, 'f')).toBe(F);
    expect(readingRefusal({ value: 29.9, unit: 'c' }, 'f')).toBe(F);
    // 98.6 stored as °C shows as 209.48 °F, which fits neither unit.
    expect(readingRefusal({ value: 98.6, unit: 'c' }, 'f')).toBe(F);
  });

  test('D-09 an out-of-range reading stays valid for shared validation, import and export', () => {
    const rec = temperature(712, { reading: { value: 986, unit: 'f' } });
    expect(validateEntry(stored(rec) as never, { now: 0, mode: 'import' })).toEqual([]);
    const checked = checkImportText(JSON.stringify(phase1bFile({ entries: [rec], sharedSettings: [] })));
    expect(checked.ok).toBe(true);
    const out = buildExport({ entries: [stored(rec)], places: [], sharedSettings: [] } as never, { now: NOW, deviceId: eid(1), appVersion: '0' });
    expect(out.counts.unreadable).toBe(0);
    expect(out.file.entries).toHaveLength(1);
  });
});
