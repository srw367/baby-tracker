// #12 (docs/design/export-import.md 3): src/io/export-csv.ts, buildCsv(snapshot, { homeZone, now }) -> { text, counts }
// and csvCell(value). Cases D-09.16, D-09.17, D-09.18, P-09.S18, and the CSV side of D-09.35.
// Hand-calculated references (all UTC):
//   TZ-02 sleep: 2027-01-15T02:00Z (9:00 PM EST on 14 Jan, New York) to 04:00Z (10:00 PM CST on 14 Jan, Chicago): 120 min.
//   TZ-04 spring: 2027-03-14T03:00Z (10 PM EST 13 Mar) to 10:00Z (6 AM EDT 14 Mar) = 420 min.
//   TZ-04 fall:   2027-11-07T02:00Z (10 PM EDT 6 Nov) to 11:00Z (6 AM EST 7 Nov) = 540 min.
import { describe, expect, test } from 'vitest';
import { buildCsv, csvCell } from '../../../src/io/export-csv';
import { isValidZone } from '../../../src/time/zones';
import { CSV_COLUMNS, csvRecords, parseCsv } from '../../fixtures/csv-parse';
import {
  CHI,
  DEVICE_ID,
  EXPORTED_AT,
  HOUR,
  MIN,
  NOW,
  NY,
  PLACE_ID,
  S0,
  eid,
  fBottle,
  fBreast,
  fDiaper,
  fHome,
  fHomeZone,
  fRunningBreast,
  fRunningSleep,
  fSetting,
  fSleep,
  stored,
  tomb,
  type Rec,
} from '../../fixtures/export-builders';

const LA = 'America/Los_Angeles';
const csv = (entries: Rec[], opts: { homeZone?: string; now?: number; settings?: Rec[] } = {}) =>
  buildCsv(
    {
      entries: entries.map((e) => stored(e)),
      places: [stored(fHome())],
      sharedSettings: [stored(fHomeZone()), ...(opts.settings ?? []).map((s) => stored(s))],
    },
    { homeZone: opts.homeZone ?? NY, now: opts.now ?? EXPORTED_AT },
  );
const one = (e: Rec, opts: Parameters<typeof csv>[1] = {}) => {
  const out = csv([e], opts);
  const { rows } = csvRecords(out.text);
  expect(rows).toHaveLength(1);
  return rows[0]!;
};

describe('D-09.16 CSV structure', () => {
  test('D-09.16 the file starts with a byte-order mark (U+FEFF)', () => {
    expect(csv([fDiaper(1)]).text.charCodeAt(0)).toBe(0xfeff);
  });

  test('D-09.16 the header row is exactly the 35 columns of design 3.2, in order (no deleted, rev or schema_version)', () => {
    const { header } = csvRecords(csv([fDiaper(1)]).text);
    expect(header).toEqual([...CSV_COLUMNS]);
    expect(header).toHaveLength(35);
    for (const banned of ['deleted', 'rev', 'schema_version', 'schemaVersion']) expect(header).not.toContain(banned);
  });

  test('D-09.16 an empty database still gives the BOM and the header, and no rows', () => {
    const out = csv([]);
    expect(out.text.charCodeAt(0)).toBe(0xfeff);
    const { header, rows } = csvRecords(out.text);
    expect(header).toHaveLength(35);
    expect(rows).toHaveLength(0);
  });

  test('D-09.16 row ends are CRLF: outside quotes there is no bare LF and no bare CR', () => {
    const text = csv([fDiaper(1), fSleep(2, { comment: 'a\nb' })]).text;
    const outsideQuotes = text.replace(/"(?:[^"]|"")*"/g, '""');
    expect(outsideQuotes).toContain('\r\n');
    expect(outsideQuotes).not.toMatch(/(?<!\r)\n/);
    expect(outsideQuotes).not.toMatch(/\r(?!\n)/);
  });

  test('D-09.16 every data cell is quoted', () => {
    const { cells } = csvRecords(csv([fDiaper(1), fSleep(2), fBottle(3), fBreast(4), fRunningSleep(5)]).text);
    expect(cells).toHaveLength(5);
    for (const row of cells) {
      expect(row).toHaveLength(35);
      for (const c of row) expect(c.quoted).toBe(true);
    }
  });

  test('D-09.16 a comment with quotes and a line break round-trips through an RFC 4180 reader', () => {
    const comment = 'He said "hi"\nsecond line, with a comma';
    expect(one(fDiaper(1, { comment })).comment).toBe(comment);
    // the raw text doubles the quotes
    expect(csv([fDiaper(1, { comment })]).text).toContain('""hi""');
  });

  test('D-09.16 one row per live entry, sorted by start then id', () => {
    const rows = csvRecords(csv([fDiaper(5, { start: NOW - HOUR }), fDiaper(2, { start: NOW - HOUR }), fDiaper(9, { start: NOW - 3 * HOUR })]).text).rows;
    expect(rows.map((r) => r.id)).toEqual([eid(9), eid(2), eid(5)]);
  });

  test('D-09.16 a running sleep is a row with running "true" and empty end columns and duration_min', () => {
    const r = one(fRunningSleep(1));
    expect(r.running).toBe('true');
    for (const c of ['end_home', 'end_utc', 'end_zone', 'end_local', 'duration_min']) expect(r[c], c).toBe('');
    expect(r.kind).toBe('sleep');
    expect(r.subtype).toBe('night');
  });

  test('D-09.16 a tombstone is not a row; unreadable records are not rows and are counted', () => {
    const out = csv([fDiaper(1), tomb(fDiaper(2)), { ...fDiaper(3), details: null }, { ...fDiaper(4), kind: 'x' }]);
    const rows = csvRecords(out.text).rows;
    expect(rows.map((r) => r.id)).toEqual([eid(1)]);
    expect(out.counts.unreadable).toBe(2);
    expect(out.text).not.toContain(eid(2));
  });

  test('D-09.16 places and shared settings are not in the CSV', () => {
    const text = csv([fDiaper(1)], { settings: [fSetting('tempLocation', { placeId: PLACE_ID, name: 'ZZPlaceName' })] }).text;
    expect(text).not.toContain('ZZPlaceName');
    expect(text).not.toContain('tempLocation');
  });

  test('D-09.16 buildCsv never throws on a fuzzed snapshot of raw records', () => {
    // A small deterministic generator (a linear congruential sequence), so a failure is repeatable.
    let seed = 12345;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const deep: unknown[] = [];
    let cur = deep;
    for (let i = 0; i < 5000; i++) {
      const next: unknown[] = [];
      cur.push(next);
      cur = next;
    }
    const cyc: Record<string, unknown> = {};
    cyc.self = cyc;
    const pool: unknown[] = [null, undefined, 0, -1, 5, 1.5, NaN, Infinity, 8.7e15, 'x', '', '=1+1', {}, [], deep, cyc, true, 10n, new Date('nope'), 'a'.repeat(10_000)];
    const pick = () => pool[rnd(pool.length)];
    const goodFields = Object.keys(fSleep(1));
    const raws: unknown[] = [];
    for (let i = 0; i < 400; i++) {
      const rec: Record<string, unknown> = { ...fSleep(i + 1) };
      for (let k = 0; k < 1 + rnd(4); k++) rec[goodFields[rnd(goodFields.length)]!] = pick();
      if (rnd(5) === 0) rec.details = { type: pick(), rating: pick(), settleMinutes: pick() };
      raws.push(rec);
    }
    raws.push(null, 5, 'x', [], undefined);
    let out: ReturnType<typeof buildCsv> | undefined;
    expect(() => {
      out = buildCsv({ entries: raws, places: [null, 5], sharedSettings: [{ key: {} }, null] }, { homeZone: NY, now: EXPORTED_AT });
    }).not.toThrow();
    expect(typeof out!.text).toBe('string');
    expect(out!.counts.unreadable).toBeGreaterThan(0);
  });
});

// The TZ-04 nights are after EXPORTED_AT; export "now" must be later or rule 2 (over a day after now) quarantines them.
const LATER = Date.UTC(2027, 11, 31);

describe('D-09.17 times: UTC, the zone each endpoint was logged in, and the home zone', () => {
  const tz02 = fSleep(1, {
    start: Date.UTC(2027, 0, 15, 2, 0),
    startZone: NY,
    end: Date.UTC(2027, 0, 15, 4, 0),
    endZone: CHI,
    createdAt: Date.UTC(2027, 0, 15, 2, 0),
    updatedAt: Date.UTC(2027, 0, 15, 4, 5),
  });

  test('D-09.17 TZ-02 sleep with home New York: day 2027-01-14, 21:00 to 23:00 home, 22:00 Chicago local, 120 min', () => {
    const r = one(tz02, { homeZone: NY });
    expect(r.day_home).toBe('2027-01-14');
    expect(r.start_home).toBe('2027-01-14 21:00');
    expect(r.end_home).toBe('2027-01-14 23:00');
    expect(r.home_zone).toBe(NY);
    expect(r.start_utc).toBe('2027-01-15T02:00:00.000Z');
    expect(r.start_zone).toBe(NY);
    expect(r.start_local).toBe('2027-01-14 21:00');
    expect(r.end_utc).toBe('2027-01-15T04:00:00.000Z');
    expect(r.end_zone).toBe(CHI);
    expect(r.end_local).toBe('2027-01-14 22:00');
    expect(r.duration_min).toBe('120');
    expect(r.created_at_utc).toBe('2027-01-15T02:00:00.000Z');
    expect(r.updated_at_utc).toBe('2027-01-15T04:05:00.000Z');
  });

  test('D-09.17 with home zone Los Angeles the home columns change (18:00 to 20:00 PST) and the UTC and local columns do not', () => {
    const ny = one(tz02, { homeZone: NY });
    const la = one(tz02, { homeZone: LA });
    expect(la.home_zone).toBe(LA);
    expect(la.day_home).toBe('2027-01-14');
    expect(la.start_home).toBe('2027-01-14 18:00');
    expect(la.end_home).toBe('2027-01-14 20:00');
    for (const c of ['start_utc', 'start_zone', 'start_local', 'end_utc', 'end_zone', 'end_local', 'duration_min']) {
      expect(la[c], c).toBe(ny[c]);
    }
  });

  test('D-09.17 the home day can differ from the UTC day: 2027-01-15T02:00Z is still 14 Jan in New York', () => {
    expect(one(fDiaper(1, { start: Date.UTC(2027, 0, 15, 2, 0) }), { homeZone: NY }).day_home).toBe('2027-01-14');
  });

  test('D-09.17 TZ-04 spring forward night: 10 PM EST 13 Mar to 6 AM EDT 14 Mar is 420 min', () => {
    const r = one(fSleep(1, { start: Date.UTC(2027, 2, 14, 3, 0), end: Date.UTC(2027, 2, 14, 10, 0), endZone: NY }), { homeZone: NY, now: LATER });
    expect(r.start_home).toBe('2027-03-13 22:00');
    expect(r.end_home).toBe('2027-03-14 06:00');
    expect(r.day_home).toBe('2027-03-13');
    expect(r.duration_min).toBe('420');
  });

  test('D-09.17 TZ-04 fall back night: 10 PM EDT 6 Nov to 6 AM EST 7 Nov is 540 min', () => {
    const r = one(fSleep(1, { start: Date.UTC(2027, 10, 7, 2, 0), end: Date.UTC(2027, 10, 7, 11, 0), endZone: NY }), { homeZone: NY, now: LATER });
    expect(r.start_home).toBe('2027-11-06 22:00');
    expect(r.end_home).toBe('2027-11-07 06:00');
    expect(r.duration_min).toBe('540');
  });

  test('D-09.17 minute values are rounded to 2 decimals with no trailing zeros: 7.5 min and 12m20s = 12.33', () => {
    const base = Date.UTC(2027, 0, 16, 0, 0);
    expect(one(fSleep(1, { start: base, end: base + 450_000, endZone: NY })).duration_min).toBe('7.5');
    expect(one(fSleep(1, { start: base, end: base + 740_000, endZone: NY })).duration_min).toBe('12.33');
  });

  test('D-09.17 the CSV output does not depend on the host time zone: a diaper at 02:50Z shows 21:50 on 15 Jan in New York', () => {
    const r = one(fDiaper(1), { homeZone: NY });
    expect(r.start_utc).toBe('2027-01-16T02:50:00.000Z');
    expect(r.start_home).toBe('2027-01-15 21:50');
    expect(r.day_home).toBe('2027-01-15');
    expect(r.end_utc).toBe('');
    expect(r.duration_min).toBe('');
  });
});

describe('D-09.18 kind columns', () => {
  test('D-09.18 a 4 oz bottle and a 120 ml bottle keep value and unit as entered (no conversion)', () => {
    const oz = one(fBottle(1));
    expect(oz.kind).toBe('feed');
    expect(oz.subtype).toBe('bottle');
    expect(oz.milk).toBe('formula');
    expect(oz.amount_value).toBe('4');
    expect(oz.amount_unit).toBe('oz');
    expect(oz.duration_min).toBe('');
    const ml = one(fBottle(2, { details: { method: 'bottle', milk: 'breast_milk', amount: { value: 120, unit: 'ml' } } }));
    expect(ml.milk).toBe('breast_milk');
    expect(ml.amount_value).toBe('120');
    expect(ml.amount_unit).toBe('ml');
  });

  test('D-09.18 the data-model 2.4.1 breast feed: left 12, right 10, feeding 22, duration 25 and the segments cell', () => {
    const r = one(fBreast(1));
    expect(r.subtype).toBe('breast');
    expect(r.left_min).toBe('12');
    expect(r.right_min).toBe('10');
    expect(r.feeding_min).toBe('22');
    expect(r.duration_min).toBe('25');
    expect(r.running).toBe('false');
    expect(r.segments).toBe(
      'left 2027-01-16T02:00:00.000Z America/New_York 2027-01-16T02:12:00.000Z America/New_York; ' +
        'right 2027-01-16T02:15:00.000Z America/New_York 2027-01-16T02:25:00.000Z America/New_York',
    );
    expect(r.milk).toBe('');
    expect(r.amount_value).toBe('');
  });

  test('D-09.18 a running breast feed has "-" for the open end and empty minute columns', () => {
    const r = one(fRunningBreast(1));
    expect(r.running).toBe('true');
    expect(r.segments).toBe(
      'left 2027-01-16T02:00:00.000Z America/New_York 2027-01-16T02:12:00.000Z America/New_York; ' +
        'right 2027-01-16T02:15:00.000Z America/New_York - -',
    );
    for (const c of ['left_min', 'right_min', 'feeding_min', 'duration_min', 'end_utc']) expect(r[c], c).toBe('');
  });

  test('D-09.18 a segment whose zones differ keeps each zone in the segments cell (a Chicago stop)', () => {
    const feed = fBreast(1, {
      endZone: CHI,
      details: {
        method: 'breast',
        segments: [
          { side: 'left', start: S0, startZone: NY, end: S0 + 10 * MIN, endZone: CHI },
          { side: 'right', start: S0 + 10 * MIN, startZone: CHI, end: S0 + 25 * MIN, endZone: CHI },
        ],
      },
    });
    const r = one(feed);
    expect(r.segments).toBe(
      'left 2027-01-16T02:00:00.000Z America/New_York 2027-01-16T02:10:00.000Z America/Chicago; ' +
        'right 2027-01-16T02:10:00.000Z America/Chicago 2027-01-16T02:25:00.000Z America/Chicago',
    );
    expect(r.left_min).toBe('10');
    expect(r.right_min).toBe('15');
    expect(r.feeding_min).toBe('25');
  });

  test('D-09.18 sleep rating and settle_min: nap rating 3 settled in 10 min; unrated night has both empty', () => {
    const nap = one(fSleep(1));
    expect(nap.subtype).toBe('nap');
    expect(nap.rating).toBe('3');
    expect(nap.settle_min).toBe('10');
    const night = one(fSleep(2, { details: { type: 'night', rating: null, settleMinutes: null } }));
    expect(night.subtype).toBe('night');
    expect(night.rating).toBe('');
    expect(night.settle_min).toBe('');
  });

  test('D-09.18 diaper subtype is wet, dirty or both; solids columns stay empty', () => {
    const r = one(fDiaper(1, { details: { type: 'both' } }));
    expect(r.kind).toBe('diaper');
    expect(r.subtype).toBe('both');
    for (const c of ['food', 'liking', 'reaction', 'mixed_with', 'milk', 'rating', 'settle_min', 'left_min']) expect(r[c], c).toBe('');
  });

  test('D-09.18 location: Home gives name Home and place id home; a saved place gives its id; a typed place has an empty id', () => {
    expect(one(fDiaper(1))).toMatchObject({ location_name: 'Home', location_place_id: 'home' });
    expect(one(fDiaper(1, { location: { placeId: PLACE_ID, name: 'Park' } }))).toMatchObject({ location_name: 'Park', location_place_id: PLACE_ID });
    expect(one(fDiaper(1, { location: { placeId: null, name: 'Beach' } }))).toMatchObject({ location_name: 'Beach', location_place_id: '' });
  });

  test('D-09.18 created_by is the device UUID; created_by_name comes from a valid parentName setting, empty otherwise', () => {
    const settings = [fSetting(`parentName:${DEVICE_ID}`, 'Mom')];
    expect(one(fDiaper(1), { settings })).toMatchObject({ created_by: DEVICE_ID, created_by_name: 'Mom' });
    expect(one(fDiaper(1))).toMatchObject({ created_by: DEVICE_ID, created_by_name: '' });
    // another device's name does not apply
    expect(one(fDiaper(1), { settings: [fSetting(`parentName:${eid(5)}`, 'Dad')] }).created_by_name).toBe('');
    // an invalid stored name (un-normalised, or too long) is not used
    expect(one(fDiaper(1), { settings: [fSetting(`parentName:${DEVICE_ID}`, ' Mom ')] }).created_by_name).toBe('');
    expect(one(fDiaper(1), { settings: [fSetting(`parentName:${DEVICE_ID}`, 'x'.repeat(81))] }).created_by_name).toBe('');
  });

  test('D-09.18 the CSV never converts units: oz and ml rows sit side by side and no converted column exists', () => {
    const { header, rows } = csvRecords(csv([fBottle(1), fBottle(2, { details: { method: 'bottle', milk: 'formula', amount: { value: 120, unit: 'ml' } } })]).text);
    expect(header.filter((h) => /amount|oz|ml/.test(h))).toEqual(['amount_value', 'amount_unit']);
    expect(rows.map((r) => `${r.amount_value} ${r.amount_unit}`).sort()).toEqual(['120 ml', '4 oz']);
  });
});

describe('P-09.S18 formula neutralising: csvCell', () => {
  const starts: [string, string][] = [
    ['=', '='],
    ['+', '+'],
    ['-', '-'],
    ['@', '@'],
    ['TAB', '\t'],
    ['LF', '\n'],
    ['CR', '\r'],
    ['U+FF1D full-width =', '\uFF1D'],
    ['U+FF0B full-width +', '\uFF0B'],
    ['U+FF0D full-width -', '\uFF0D'],
    ['U+FF20 full-width @', '\uFF20'],
    ['U+FE66 small =', '\uFE66'],
    ['U+FE62 small +', '\uFE62'],
    ['U+FE63 small -', '\uFE63'],
  ];

  test.each(starts)('P-09.S18 a value starting with %s gets a leading apostrophe and is quoted', (_n, c) => {
    expect(csvCell(`${c}1+1`)).toBe(`"'${c}1+1"`);
  });

  test('P-09.S18 a value that is only a trigger character is neutralised too', () => {
    expect(csvCell('=')).toBe(`"'="`);
    expect(csvCell('-')).toBe(`"'-"`);
  });

  test.each(['a=b', 'Mom', '1-2', 'x+y', 'name@host', '0', ' =x'])('P-09.S18 %j is only quoted, not changed', (v) => {
    // A leading space is not a trigger: the first character is what a spreadsheet looks at.
    expect(csvCell(v)).toBe(`"${v}"`);
  });

  test('P-09.S18 inner quotes are doubled and the cell is wrapped in quotes; an empty value is ""', () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('')).toBe('""');
    expect(csvCell('=a"b')).toBe(`"'=a""b"`);
  });

  test('P-09.S18 a value that already starts with an apostrophe is not touched again', () => {
    expect(csvCell("'=x")).toBe(`"'=x"`);
  });

  test('P-09.S18 end to end: location_name, comment and created_by_name starting with = are neutralised in the file', () => {
    const r = one(fDiaper(1, { comment: '=1+1', location: { placeId: null, name: '=HYPERLINK("x")' } }), {
      settings: [fSetting(`parentName:${DEVICE_ID}`, '=Mom')],
    });
    expect(r.comment).toBe("'=1+1");
    expect(r.location_name).toBe(`'=HYPERLINK("x")`);
    expect(r.created_by_name).toBe("'=Mom");
  });

  test('P-09.S18 end to end: every cell of every row that starts with a trigger character starts with an apostrophe', () => {
    const text = csv([
      fDiaper(1, { comment: '@cmd', location: { placeId: null, name: '+1' } }),
      fDiaper(2, { comment: '\uFF1Dfull-width' }),
      fDiaper(3, { comment: '-5' }),
    ]).text;
    for (const row of parseCsv(text).slice(1)) {
      for (const c of row) expect(c.value, c.value).not.toMatch(/^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20\uFE66\uFE62\uFE63]/);
    }
  });

  test.skipIf(!isValidZone('+01:00'))('P-09.S18 an entry stored with startZone +01:00 gives the start_zone cell \'+01:00 (the engine accepts the offset zone)', () => {
    const r = one(fDiaper(1, { startZone: '+01:00' }));
    expect(r.start_zone).toBe("'+01:00");
  });
});

describe('D-09.35 (CSV side) times a Date or Intl cannot format never reach the formatter', () => {
  test('D-09.35 a stored entry with start = 8.7e15 does not throw, is not a row and is counted unreadable', () => {
    const bad = { ...fDiaper(1), start: 8.7e15, createdAt: EXPORTED_AT, updatedAt: EXPORTED_AT };
    let out: ReturnType<typeof csv> | undefined;
    expect(() => (out = csv([fDiaper(2), bad]))).not.toThrow();
    expect(out!.counts.unreadable).toBe(1);
    expect(csvRecords(out!.text).rows.map((r) => r.id)).toEqual([eid(2)]);
  });

  test('D-09.35 a stored entry with start 2 days after now is left out of the CSV and counted unreadable', () => {
    const bad = { ...fDiaper(1), start: EXPORTED_AT + 48 * HOUR, createdAt: EXPORTED_AT, updatedAt: EXPORTED_AT };
    const out = csv([bad]);
    expect(out.counts.unreadable).toBe(1);
    expect(csvRecords(out.text).rows).toHaveLength(0);
  });
});
