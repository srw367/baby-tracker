// #12 (docs/design/export-import.md 4.2): src/io/file-names.ts, exportFileName(now, homeZone, ext). Case D-09.14.
// Hand-calculated: New York is UTC-5 (EST) in winter and UTC-4 (EDT) in summer; the name uses the HOME zone, never
// the host's (this suite runs under TZ=UTC and TZ=Asia/Kolkata too).
import { describe, expect, test } from 'vitest';
import { exportFileName, isForeignTestFile } from '../../../src/io/file-names';

const NAME = /^baby-tracker-\d{4}-\d{2}-\d{2}-\d{4}\.(json|txt|csv)$/;
const NY = 'America/New_York';

describe('D-09.14 exportFileName', () => {
  test('D-09.14 2026-12-10T14:30Z with home zone New York is baby-tracker-2026-12-10-0930.json', () => {
    expect(exportFileName(Date.UTC(2026, 11, 10, 14, 30), NY, 'json')).toBe('baby-tracker-2026-12-10-0930.json');
  });

  test('D-09.14 the csv extension gives baby-tracker-2026-12-10-0930.csv', () => {
    expect(exportFileName(Date.UTC(2026, 11, 10, 14, 30), NY, 'csv')).toBe('baby-tracker-2026-12-10-0930.csv');
  });

  test('D-09.14 the txt extension gives baby-tracker-2026-12-10-0930.txt', () => {
    expect(exportFileName(Date.UTC(2026, 11, 10, 14, 30), NY, 'txt')).toBe('baby-tracker-2026-12-10-0930.txt');
  });

  test.each([
    ['Los Angeles (UTC-8)', 'America/Los_Angeles', 'baby-tracker-2026-12-10-0630.json'],
    ['Kolkata (UTC+5:30, the day moves on)', 'Asia/Kolkata', 'baby-tracker-2026-12-10-2000.json'],
    ['Chicago (UTC-6)', 'America/Chicago', 'baby-tracker-2026-12-10-0830.json'],
  ])('D-09.14 it uses the home zone, not the host zone: %s', (_n, zone, expected) => {
    expect(exportFileName(Date.UTC(2026, 11, 10, 14, 30), zone, 'json')).toBe(expected);
  });

  test('D-09.14 the day changes with the home zone: 2027-01-16T03:00Z is 10:00 PM on 15 Jan in New York', () => {
    expect(exportFileName(Date.UTC(2027, 0, 16, 3, 0), NY, 'json')).toBe('baby-tracker-2027-01-15-2200.json');
  });

  test('D-09.14 midnight is 0000 (not 2400): 2027-01-16T05:00Z is 00:00 EST on 16 Jan', () => {
    expect(exportFileName(Date.UTC(2027, 0, 16, 5, 0), NY, 'json')).toBe('baby-tracker-2027-01-16-0000.json');
  });

  test('D-09.14 daylight saving: 2027-03-14T07:30Z is 3:30 AM EDT (02:00 EST was skipped); 06:59Z is 1:59 AM EST', () => {
    expect(exportFileName(Date.UTC(2027, 2, 14, 7, 30), NY, 'json')).toBe('baby-tracker-2027-03-14-0330.json');
    expect(exportFileName(Date.UTC(2027, 2, 14, 6, 59), NY, 'json')).toBe('baby-tracker-2027-03-14-0159.json');
  });

  test('D-09.14 fall back: 2027-11-07T05:30Z is 1:30 AM EDT; 06:30Z is 1:30 AM EST (the repeated hour)', () => {
    expect(exportFileName(Date.UTC(2027, 10, 7, 5, 30), NY, 'json')).toBe('baby-tracker-2027-11-07-0130.json');
    expect(exportFileName(Date.UTC(2027, 10, 7, 6, 30), NY, 'json')).toBe('baby-tracker-2027-11-07-0130.json');
  });

  test.each([
    [Date.UTC(2026, 11, 10, 14, 30), NY, 'json'],
    [Date.UTC(2027, 0, 16, 5, 0), 'Asia/Kolkata', 'csv'],
    [Date.UTC(2099, 11, 31, 23, 59), 'Pacific/Auckland', 'json'],
    [Date.UTC(2027, 2, 14, 7, 30), NY, 'txt'],
  ] as const)('D-09.14 %s %s .%s matches the name pattern and nothing else', (now, zone, ext) => {
    const name = exportFileName(now, zone, ext);
    expect(name).toMatch(NAME);
    expect(name.endsWith(`.${ext}`)).toBe(true);
  });
});

// #216: the release build. The test build's own answer is in tests/trial/ (its file name template is rewritten).
describe('D-09.103 isForeignTestFile', () => {
  test.each(['TEST-baby-tracker-2026-12-10-0930.json', 'test-baby-tracker-2026-12-10-0930.txt', 'Test-renamed.json'])(
    'D-09.103 %s is a file of the test build',
    (name) => expect(isForeignTestFile(name)).toBe(true),
  );

  test.each(['baby-tracker-2026-12-10-0930.json', 'baby-tracker-TEST-2026.json', 'Copy of TEST-backup.json', 'testing.json', 'TEST.json', ''])(
    'D-09.103 "%s" is not',
    (name) => expect(isForeignTestFile(name)).toBe(false),
  );
});
