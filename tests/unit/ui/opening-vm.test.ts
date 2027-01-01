// #325, design pwa-shell.md 14.4: the lines of the "Opening times" list, word for word. Made-up rows; every expected
// value is worked out by hand. The clock of the lines is the phone's, not the home zone's.
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { OpeningRow } from '../../../src/ui/opening-log';

const NY = 'America/New_York';
/** Dec 31, 3:12 AM in New York. */
const T = Date.parse('2026-12-31T08:12:00Z');
const AT = 'Dec 31, 3:12 AM';

afterEach(() => {
  vi.unstubAllEnvs();
});

/** The lines for the rows, on a phone in the given zone. Intl may put a narrow space before AM and PM. */
async function lines(rows: OpeningRow[], zone = NY) {
  vi.stubEnv('TZ', zone);
  vi.resetModules();
  const { openingLines } = await import('../../../src/ui/view/opening-vm');
  const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
  return openingLines(rows).map((l) => ({
    first: plain(l.first),
    second: l.second === null ? null : plain(l.second),
    third: l.third.map(plain),
  }));
}
const one = async (row: OpeningRow, zone?: string) => (await lines([row], zone))[0]!;

/** A start that reached the first screen; the four numbers are the ends of the parts. */
const opened = (marks: [number, number, number, number], more: Partial<OpeningRow> = {}): OpeningRow => ({
  t: T,
  marks,
  seen: marks[3],
  ...more,
});
const unfinished = (marks: number[], seen: number, more: Partial<OpeningRow> = {}): OpeningRow => ({ t: T, marks, seen, ...more });
const answer = (wait: number, read: number, server: number) => ({ worker: { wait, read, server } });
/** 5.1 s: parts 4.4, 0.1, 0.4 and 0.2 s. */
const SLOW: [number, number, number, number] = [4400, 4500, 4900, 5100];
const SLOW_PARTS = 'App files 4.4 s · Update check 0.1 s · Saved data 0.4 s · First screen 0.2 s';

const START = 'The phone took 4.0 s to start the app.';
const READ = 'The phone took 4.0 s to read the app.';
const SILENT = 'No details from the phone for this opening.';
const NONE = 'The app was loaded from the server.';
const BLOCKED = 'Another open copy of the app held the data.';
const LEFT = 'The app was left while it opened.';

describe('N-04.33 first and second line of an opening', () => {
  test('N-04.33 an empty list gives no lines', async () => {
    expect(await lines([])).toEqual([]);
  });

  test('N-04.33 a quick opening: the time only', async () => {
    expect(await one(opened([300, 350, 500, 600]))).toEqual({ first: `${AT} · 0.6 s`, second: null, third: [] });
  });

  test('N-04.33 a slow opening: "slow", and the four parts', async () => {
    expect(await one(opened(SLOW))).toEqual({ first: `${AT} · 5.1 s, slow`, second: SLOW_PARTS, third: [] });
  });

  test.each([
    ['under 1 s', [600, 700, 800, 949], '0.9 s', null],
    ['1 s', [700, 800, 900, 1000], '1.0 s', 'App files 0.7 s · Update check 0.1 s · Saved data 0.1 s · First screen 0.1 s'],
    ['under 2 s', [1600, 1700, 1800, 1949], '1.9 s', 'App files 1.6 s · Update check 0.1 s · Saved data 0.1 s · First screen 0.1 s'],
    ['2 s', [1700, 1800, 1900, 2000], '2.0 s, slow', 'App files 1.7 s · Update check 0.1 s · Saved data 0.1 s · First screen 0.1 s'],
    ['under 100 s', [99600, 99700, 99800, 99900], '99.9 s, slow', 'App files 99.6 s · Update check 0.1 s · Saved data 0.1 s · First screen 0.1 s'],
    ['100 s', [99700, 99800, 99900, 100000], '100 s, slow', 'App files 99.7 s · Update check 0.1 s · Saved data 0.1 s · First screen 0.1 s'],
    ['a part of over 100 s', [123000, 123100, 123200, 123400], '123 s, slow', 'App files 123 s · Update check 0.1 s · Saved data 0.1 s · First screen 0.2 s'],
  ])('N-04.33 the limits of 1, 2 and 100 s: %s', async (_name, marks, total, second) => {
    expect(await one(opened(marks as [number, number, number, number]))).toEqual({ first: `${AT} · ${total}`, second, third: [] });
  });

  test.each([
    ['999 ms shows 1.0 s and has its parts', [700, 800, 900, 999], '1.0 s', 'App files 0.7 s · Update check 0.1 s · Saved data 0.1 s · First screen 0.1 s'],
    ['1,949 ms is not slow', [1600, 1700, 1800, 1949], '1.9 s', 'App files 1.6 s · Update check 0.1 s · Saved data 0.1 s · First screen 0.1 s'],
    ['1,999 ms shows 2.0 s and is slow', [1700, 1800, 1900, 1999], '2.0 s, slow', 'App files 1.7 s · Update check 0.1 s · Saved data 0.1 s · First screen 0.1 s'],
  ])('N-04.33 "slow" and the parts go by the tenth that is shown: %s', async (_name, marks, total, second) => {
    expect(await one(opened(marks as [number, number, number, number]))).toEqual({ first: `${AT} · ${total}`, second, third: [] });
  });

  test('N-04.33 a number never wraps away from its "s": a non-breaking space in every line', async () => {
    vi.resetModules();
    const { openingLines } = await import('../../../src/ui/view/opening-vm');
    const all = openingLines([
      opened(SLOW, { ...answer(4000, 4000, 0) }),
      opened([99700, 99800, 99900, 130000]),
      unfinished([300], 400, { why: 'update' }),
      unfinished([400, 500], 1800, { why: 'left' }),
      unfinished([300, 400], 4000, { why: 'error' }),
      unfinished([], 1000),
    ])
      .flatMap((l) => [l.first, l.second ?? '', ...l.third])
      .join('\n');
    expect(all.match(/\d s\b/g)).toBeNull();
    expect(all.match(/\d\u00a0s\b/g)).toHaveLength(20);
  });

  test('N-04.33 a new version after the first screen was drawn: the same words, with the parts from 1 s', async () => {
    expect(await one(opened([300, 1400, 1500, 1600], { why: 'update' }))).toEqual({
      first: `${AT} · 1.6 s, then started again for a new version`,
      second: 'App files 0.3 s · Update check 1.1 s · Saved data 0.1 s · First screen 0.1 s',
      third: [],
    });
  });

  test('N-04.33 a new version: started again, and under 1 s no second line', async () => {
    expect(await one(unfinished([300], 400, { why: 'update' }))).toEqual({
      first: `${AT} · 0.4 s, then started again for a new version`,
      second: null,
      third: [],
    });
  });

  test('N-04.33 left while opening, with the finished parts and the one not finished', async () => {
    expect(await one(unfinished([400, 500], 1800, { why: 'left' }))).toEqual({
      first: `${AT} · left while opening, after 1.8 s`,
      second: 'App files 0.4 s · Update check 0.1 s · Saved data not finished',
      third: [],
    });
  });

  test('N-04.33 the error screen', async () => {
    expect(await one(unfinished([300, 400], 4000, { why: 'error' }))).toEqual({
      first: `${AT} · did not open, 4.0 s or more`,
      second: 'App files 0.3 s · Update check 0.1 s · Saved data not finished',
      third: [],
    });
  });

  test.each([
    ['no part', [], 'App files not finished'],
    ['one part', [200], 'App files 0.2 s · Update check not finished'],
    ['two parts', [200, 300], 'App files 0.2 s · Update check 0.1 s · Saved data not finished'],
    ['three parts', [200, 300, 800], 'App files 0.2 s · Update check 0.1 s · Saved data 0.5 s · First screen not finished'],
  ])('N-04.33 did not finish, %s finished', async (_name, marks, second) => {
    expect(await one(unfinished(marks, 1000))).toEqual({ first: `${AT} · did not finish, 1.0 s or more`, second, third: [] });
  });

  test('N-04.33 an unfinished start of 100 s or more has whole seconds', async () => {
    expect((await one(unfinished([200, 300], 130000))).first).toBe(`${AT} · did not finish, 130 s or more`);
  });
});

describe('N-04.33 third line of an opening', () => {
  const third = async (more: Partial<OpeningRow>) => (await one(opened(SLOW, more))).third;

  test.each([
    ['one file', answer(0, 0, 1), ['1 file came from the server.']],
    ['two files', answer(0, 0, 2), ['2 files came from the server.']],
    ['wait under 0.5 s', answer(449, 0, 0), []],
    ['wait of 0.5 s', answer(500, 0, 0), ['The phone took 0.5 s to start the app.']],
    ['wait of 4 s', answer(4000, 0, 0), [START]],
    ['read under 0.5 s', answer(0, 449, 0), []],
    ['read of 0.5 s', answer(0, 500, 0), ['The phone took 0.5 s to read the app.']],
    ['read of 4 s', answer(0, 4000, 0), [READ]],
    ['wait and read of 100 s', answer(100000, 0, 0), ['The phone took 100 s to start the app.']],
    ['read with a file from the server', answer(0, 4000, 1), ['1 file came from the server.']],
    ['a worker with nothing to say', answer(0, 0, 0), []],
    ['silent', { worker: 'silent' as const }, [SILENT]],
    ['no worker', { worker: 'none' as const }, [NONE]],
    ['blocked', { blocked: 1 as const }, [BLOCKED]],
    ['left, then opened', { why: 'left' as const }, [LEFT]],
  ])('N-04.33 %s', async (_name, more, expected) => {
    expect(await third(more)).toEqual(expected);
  });

  test('N-04.33 several sentences, each its own', async () => {
    const got = await third({ ...answer(4000, 4000, 2), blocked: 1, why: 'left' });
    expect([...got].sort()).toEqual(['2 files came from the server.', START, BLOCKED, LEFT].sort());
    expect([...(await third(answer(4000, 4000, 0)))].sort()).toEqual([START, READ].sort());
  });

  test('N-04.33 a left start with four marks keeps its total, "slow" and parts', async () => {
    expect(await one(opened(SLOW, { why: 'left' }))).toEqual({ first: `${AT} · 5.1 s, slow`, second: SLOW_PARTS, third: [LEFT] });
  });

  test('N-04.33 no third line where there is no second line', async () => {
    const got = await one(opened([300, 400, 500, 949], { ...answer(600, 0, 1), blocked: 1 }));
    expect(got).toEqual({ first: `${AT} · 0.9 s`, second: null, third: [] });
  });

  test('N-04.33 an unfinished start with a second line says that another copy held the data', async () => {
    expect((await one(unfinished([200, 300], 4000, { why: 'error', blocked: 1 }))).third).toEqual([BLOCKED]);
  });
});

describe('N-04.33 dates by the phone’s clock', () => {
  const at = async (iso: string, zone?: string) =>
    (await one({ ...opened([300, 350, 500, 600]), t: Date.parse(iso) }, zone)).first;

  test.each([
    ['just before midnight', '2026-12-31T04:59:00Z', 'Dec 30, 11:59 PM'],
    ['midnight', '2026-12-31T05:00:00Z', 'Dec 31, 12:00 AM'],
    ['noon', '2026-12-31T17:00:00Z', 'Dec 31, 12:00 PM'],
    ['the new year, without the year', '2027-01-01T05:00:00Z', 'Jan 1, 12:00 AM'],
    ['before the spring change', '2027-03-14T06:59:00Z', 'Mar 14, 1:59 AM'],
    ['after the spring change', '2027-03-14T07:05:00Z', 'Mar 14, 3:05 AM'],
    ['the first 1:30 of the fall night', '2026-11-01T05:30:00Z', 'Nov 1, 1:30 AM'],
    ['the second 1:30 of the fall night', '2026-11-01T06:30:00Z', 'Nov 1, 1:30 AM'],
  ])('N-04.33 %s', async (_name, iso, date) => {
    expect(await at(iso)).toBe(`${date} · 0.6 s`);
  });

  test('N-04.33 a phone in another zone shows its own clock and day, not Eastern', async () => {
    expect(await at('2026-12-31T06:00:00Z', 'America/Los_Angeles')).toBe('Dec 30, 10:00 PM · 0.6 s');
    expect(await at('2026-12-31T06:00:00Z', 'Europe/Paris')).toBe('Dec 31, 7:00 AM · 0.6 s');
  });

  test('N-04.33 the rows keep their order, newest first', async () => {
    const got = await lines([
      { ...opened([300, 350, 500, 600]), t: T },
      { ...opened([300, 350, 500, 700]), t: T - 5_520_000 },
    ]);
    expect(got.map((l) => l.first)).toEqual([`${AT} · 0.6 s`, 'Dec 31, 1:40 AM · 0.7 s']);
  });
});
