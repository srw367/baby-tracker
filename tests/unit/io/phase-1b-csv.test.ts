import { expect, test } from 'vitest';
import { buildCsv } from '../../../src/io/export-csv';
import { checkImportText } from '../../../src/io/import-check';
import { csvRecords, LEGACY_CSV_COLUMNS, PHASE_1B_CSV_COLUMNS } from '../../fixtures/csv-parse';
import { eid, NOW, NY, tomb } from '../../fixtures/export-builders';
import { medicine, product, READING_ID, temperature } from '../../fixtures/phase-1b';

test('D-09 P-09 F-13 CSV appends the v3 columns and preserves signed numbers and formula-safe text', () => {
  const dangerous = '=1+1';
  const { text } = buildCsv({
    entries: [
      medicine(711, { medicineName: dangerous, temperatureEntryId: READING_ID }, { comment: '-2+3' }),
      temperature(712, { reading: { value: -12.375, unit: 'c' }, method: null }),
      temperature(713, { reading: { value: 98.625, unit: 'f' }, method: 'forehead' }),
      tomb(temperature(714), NOW),
    ],
    places: [],
    sharedSettings: [product(undefined, dangerous)],
  }, { homeZone: NY, now: NOW });
  expect(text.startsWith('\uFEFF')).toBe(true);
  expect(text.split('\r\n')).toHaveLength(5);
  const { header, rows } = csvRecords(text);
  expect(header).toEqual([...LEGACY_CSV_COLUMNS, ...PHASE_1B_CSV_COLUMNS]);
  expect(rows).toHaveLength(3);
  expect(rows.find((row) => row.id === eid(711))).toMatchObject({
    medicine_name: "'=1+1", comment: "'-2+3", dose_value: '1.375', dose_unit: 'mL',
    temperature_entry_id: READING_ID, temperature_value: '', duration_min: '', end_utc: '',
  });
  expect(rows.find((row) => row.id === READING_ID)).toMatchObject({
    temperature_value: '-12.375', temperature_unit: '°C', temperature_method: '',
    medicine_name: '', dose_value: '', duration_min: '', end_utc: '',
  });
  expect(rows.find((row) => row.id === eid(713))).toMatchObject({
    temperature_value: '98.625', temperature_unit: '°F', temperature_method: 'forehead',
  });
  expect(text).toContain('"-12.375"');
});

test('D-09 CSV remains export-only even when submitted to the JSON checker', () => {
  expect(checkImportText('\uFEFF"id","kind"\r\n"1","medicine"\r\n')).toMatchObject({
    ok: false, refusal: { reason: 'not-json' },
  });
});
