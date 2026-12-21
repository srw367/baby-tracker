// #87 part B / F-22 catch-up view model (docs/design/catch-up.md 4.2, 4.3, 5, 10.1; ADR 0044): src/ui/view/catch-up-vm.ts.
// Cases F-22.01 to F-22.18, F-22.50 to F-22.53. Pure functions, no DOM, no Dexie.
//
// Signatures from the design (4.3) that these tests use as written:
//   parseRowTime(text), wallFrom(typed, ampm), commitStart(text, toggle, day, now, zone), commitEnd(text, toggle, start, day, zone),
//   startAt(wall, day, zone), endAt(wall, start, day, zone), checkCatchUp(rows, ctx) -> { issues, warnings, plan }.
// Shapes the design leaves open; THESE TESTS FIX THEM (the sw-engineer implements exactly these, or changes `row()` below once):
//   CatchUpRow = { key: string; kind: 'diaper' | 'bottle' | 'breast' | 'sleep';
//                  startText: string; startToggle: Toggle; endText: string; endToggle: Toggle;      // what the parent typed + the toggles
//                  diaperType: 'wet'|'dirty'|'both'|null; amountText: string; milk: 'breast_milk'|'formula'|null;
//                  sleepType: 'nap'|'night'|null; rating: number|null; side: 'left'|'right'|null }
//   Toggle = { ampm: 'AM'|'PM'; explicit: boolean }
//   ctx = { day: LocalDay, zone, now, unit: 'us'|'metric', existing: Entry[] }
//   RowIssue = { key, field, code } with code as in the design 5.1 table ('start/required', 'end/same-as-start', 'details/diaper-type', ...).
//   RowWarning = { key, code: 'possible-duplicate' | 'long' }
//   sortRows(rows, ctx) -> rows in display order;  saveLabel(entryCount, warned) -> 'Save all (N)' | 'Save anyway (N)';
//   defaultStartToggle(prevStartAmpm: 'AM'|'PM'|null, day, now, zone) -> 'AM'|'PM';  defaultEndToggle(start: Toggle) -> Toggle;
//   rowIssueText(issue, { dayIsToday, endNextDay }) -> the message of design 5.1.
// Hand-calculated clocks (EST = UTC-5): NOW = 2027-01-16T03:00Z = 10:00 PM Fri 15 Jan. NOW_9AM = 2027-01-15T14:00Z = 9:00 AM Fri 15 Jan.
//   NOW_9PM = 2027-01-16T02:00Z = 9:00 PM Fri 15 Jan. Yesterday (from NOW) = 14 Jan: 7:30 PM = 00:30Z 15 Jan; 6:10 AM 15 Jan = 11:10Z.
import { describe, expect, test } from 'vitest';
import type { Entry } from '../../../src/domain/types';
import {
  checkCatchUp,
  commitEnd,
  commitStart,
  defaultEndToggle,
  defaultStartToggle,
  endAt,
  parseRowTime,
  rowIssueText,
  saveLabel,
  sortRows,
  startAt,
  wallFrom,
} from '../../../src/ui/view/catch-up-vm';
import { localDay, parseTyped, previousDay } from '../../../src/ui/view/time-vm';
import { buildBottle, buildBreast, buildDiaper, buildRunningBreast, buildRunningSleep, buildSleep, HOUR, ID1, MIN, NOW, NY } from '../../fixtures/builders';

type Toggle = { ampm: 'AM' | 'PM'; explicit: boolean };
const auto = (ampm: 'AM' | 'PM'): Toggle => ({ ampm, explicit: false });
const expl = (ampm: 'AM' | 'PM'): Toggle => ({ ampm, explicit: true });
const at = (iso: string) => Date.parse(iso);

const NOW_9AM = at('2027-01-15T14:00:00Z');
const NOW_9PM = at('2027-01-16T02:00:00Z');
const TODAY = localDay(NOW, NY); // 15 Jan 2027
const YESTERDAY = previousDay(TODAY); // 14 Jan 2027
const ctxOf = (over: Record<string, unknown> = {}) => ({ day: YESTERDAY, zone: NY, now: NOW, unit: 'us' as const, existing: [] as Entry[], ...over });

let n = 0;
type RowOver = Record<string, unknown>;
const row = (kind: 'diaper' | 'bottle' | 'breast' | 'sleep', startText: string, over: RowOver = {}) => ({
  key: `r${++n}`,
  kind,
  startText,
  startToggle: auto('PM'),
  endText: '',
  endToggle: auto('PM'),
  diaperType: null,
  amountText: '',
  milk: null,
  sleepType: null,
  rating: null,
  side: null,
  ...over,
});
const diaper = (t: string, over: RowOver = {}) => row('diaper', t, { diaperType: 'wet', ...over });
const bottle = (t: string, over: RowOver = {}) => row('bottle', t, { amountText: '4', milk: 'formula', ...over });
const sleepRow = (s: string, e: string, over: RowOver = {}) => row('sleep', s, { endText: e, sleepType: 'nap', ...over });
const breastRow = (s: string, e: string, side: 'left' | 'right', over: RowOver = {}) => row('breast', s, { endText: e, side, ...over });

const check = (rows: ReturnType<typeof row>[], over: RowOver = {}) => checkCatchUp(rows as never, ctxOf(over) as never);
const codesOf = (r: ReturnType<typeof check>, key?: string) => r.issues.filter((i) => key === undefined || i.key === key).map((i) => i.code);
const warnOf = (r: ReturnType<typeof check>, key?: string) => r.warnings.filter((w) => key === undefined || w.key === key).map((w) => w.code);
const MS = (h: number, m: number, base: number) => base + h * HOUR + m * MIN;
const Y14 = at('2027-01-14T05:00:00Z'); // 00:00 EST 14 Jan
const yAt = (h: number, m: number) => MS(h, m, Y14); // wall time on 14 Jan EST
const T15 = at('2027-01-15T05:00:00Z'); // 00:00 EST 15 Jan
const tAt = (h: number, m: number) => MS(h, m, T15);

describe('F-22.01 parseRowTime', () => {
  test.each([
    ['7', 7, 0],
    ['610', 6, 10],
    ['745', 7, 45],
    ['1230', 12, 30],
    ['7:45', 7, 45],
    ['19:45', 19, 45],
    ['1945', 19, 45],
    ['0030', 0, 30],
  ])('F-22.01 %j is readable as %i:%i', (text, hour, minute) => {
    const r = parseRowTime(text);
    expect(r).not.toBeNull();
    expect(r!.typed).toMatchObject({ hour, minute });
  });
  test.each(['', '7:60', '24', '6:10p', '6 pm', '6am', '6:10x', 'abc'])('F-22.01 %j is refused (the a/p suffix is not parsed)', (text) => {
    expect(parseRowTime(text)).toBeNull();
  });
  test('F-22.01 only a 24-hour form carries an AM/PM; the digit forms ADR 0043 reads still agree with parseTyped', () => {
    expect(parseRowTime('745')!.ampm).toBeNull();
    expect(parseRowTime('1945')!.ampm).toBe('PM');
    expect(parseRowTime('0030')!.ampm).toBe('AM');
    expect(parseRowTime('745')!.typed).toEqual(parseTyped('745'));
  });
});

describe('F-22.02 a start resolves on the chosen day in the phone zone', () => {
  test('F-22.02 Today at 9 PM: 745 + PM -> 7:45 PM, toggle PM; 7:45 PM EST 15 Jan = 00:45Z 16 Jan', () => {
    const r = commitStart('745', auto('PM'), TODAY, NOW_9PM, NY)!;
    expect(r).toEqual({ wall: { hour: 19, minute: 45 }, ampm: 'PM' });
    expect(startAt(r.wall, TODAY, NY)).toBe(at('2027-01-16T00:45:00Z'));
  });
  test('F-22.02 Today at 9 AM: the auto toggle starts AM and 745 -> 7:45 AM', () => {
    const t = defaultStartToggle(null, TODAY, NOW_9AM, NY);
    expect(t).toBe('AM');
    expect(commitStart('745', auto(t), TODAY, NOW_9AM, NY)).toEqual({ wall: { hour: 7, minute: 45 }, ampm: 'AM' });
  });
  test('F-22.02 Yesterday: 745 + PM = 7:45 PM (00:45Z 15 Jan); explicit AM = 7:45 AM (12:45Z 14 Jan)', () => {
    const pm = commitStart('745', expl('PM'), YESTERDAY, NOW, NY)!;
    expect(pm).toEqual({ wall: { hour: 19, minute: 45 }, ampm: 'PM' });
    expect(startAt(pm.wall, YESTERDAY, NY)).toBe(at('2027-01-15T00:45:00Z'));
    const am = commitStart('745', expl('AM'), YESTERDAY, NOW, NY)!;
    expect(am).toEqual({ wall: { hour: 7, minute: 45 }, ampm: 'AM' });
    expect(startAt(am.wall, YESTERDAY, NY)).toBe(at('2027-01-14T12:45:00Z'));
  });
  test('F-22.02 an unreadable or empty start commits nothing (null)', () => {
    expect(commitStart('7:6x', auto('PM'), TODAY, NOW, NY)).toBeNull();
    expect(commitStart('', auto('PM'), TODAY, NOW, NY)).toBeNull();
  });
});

describe('F-22.03 an auto end is the first matching time after the start', () => {
  test('F-22.03 sleep 7:30 PM to 610 (end toggle untouched) = 6:10 AM the next day, nextDay true, toggle shows AM', () => {
    const start = startAt({ hour: 19, minute: 30 }, YESTERDAY, NY);
    expect(start).toBe(at('2027-01-15T00:30:00Z'));
    const e = commitEnd('610', auto('PM'), start, YESTERDAY, NY)!;
    expect(e).toEqual({ wall: { hour: 6, minute: 10 }, ampm: 'AM' });
    expect(endAt(e.wall, start, YESTERDAY, NY)).toEqual({ at: at('2027-01-15T11:10:00Z'), nextDay: true });
  });
  test('F-22.03 breast 6:10 PM to 625 = 6:25 PM the same day (23:25Z 14 Jan), nextDay false', () => {
    const start = startAt({ hour: 18, minute: 10 }, YESTERDAY, NY);
    const e = commitEnd('625', auto('PM'), start, YESTERDAY, NY)!;
    expect(e).toEqual({ wall: { hour: 18, minute: 25 }, ampm: 'PM' });
    expect(endAt(e.wall, start, YESTERDAY, NY)).toEqual({ at: at('2027-01-14T23:25:00Z'), nextDay: false });
  });
});

describe('F-22.04 end equal to start', () => {
  test('F-22.04 endAt gives same-as-start when the wall times are equal', () => {
    const start = startAt({ hour: 19, minute: 30 }, YESTERDAY, NY);
    expect(endAt({ hour: 19, minute: 30 }, start, YESTERDAY, NY)).toBe('same-as-start');
  });
  test('F-22.04 checkCatchUp blocks it with end/same-as-start and builds no input', () => {
    const r = check([sleepRow('730', '730', { endToggle: expl('PM') })]);
    expect(codesOf(r)).toEqual(['end/same-as-start']);
    expect(r.plan.inputs).toHaveLength(0);
    expect(rowIssueText(r.issues[0]!, { dayIsToday: false, endNextDay: false })).toBe('The end must be after the start.');
  });
});

describe('F-22.05 times more than 5 min ahead of now', () => {
  const today = { day: TODAY };
  test('F-22.05 a start 22:30 (explicit PM) when it is 10:00 PM is start/future; 22:05 is allowed', () => {
    expect(codesOf(check([diaper('1030', { startToggle: expl('PM') })], today))).toEqual(['start/future']);
    expect(codesOf(check([diaper('1005', { startToggle: expl('PM') })], today))).toEqual([]);
  });
  test('F-22.05 an end 10:30 PM after a 9:30 PM start (explicit) is end/future', () => {
    const r = check([breastRow('930', '1030', 'left', { startToggle: expl('PM'), endToggle: expl('PM') })], today);
    expect(codesOf(r)).toEqual(['end/future']);
  });
  test('F-22.05 Today, sleep 9p to 6a ends tomorrow: end/future with the "pick Yesterday" text; a plain future start says "in the future"', () => {
    const r = check([sleepRow('9', '6', { startToggle: expl('PM') })], today);
    expect(codesOf(r)).toEqual(['end/future']);
    expect(rowIssueText(r.issues[0]!, { dayIsToday: true, endNextDay: true })).toBe('That end is in the future. For last night, pick Yesterday.');
    const s = check([diaper('1030', { startToggle: expl('PM') })], today);
    expect(rowIssueText(s.issues[0]!, { dayIsToday: true, endNextDay: false })).toBe('That time is in the future.');
  });
});

describe('F-22.06 required times', () => {
  test('F-22.06 an empty start is start/required; unreadable start/end are start/unreadable and end/unreadable', () => {
    expect(codesOf(check([diaper('')]))).toEqual(['start/required']);
    expect(codesOf(check([diaper('7:6x')]))).toEqual(['start/unreadable']);
    expect(codesOf(check([sleepRow('730', '6:1x')]))).toEqual(['end/unreadable']);
  });
  test('F-22.06 a sleep or a breast row with no end is end/required', () => {
    expect(codesOf(check([sleepRow('730', '')]))).toEqual(['end/required']);
    expect(codesOf(check([breastRow('610', '', 'left')]))).toEqual(['end/required']);
  });
  test('F-22.06 an issue is tied to its row key and field', () => {
    const r = check([diaper('630'), diaper('')]);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]).toMatchObject({ field: 'start', code: 'start/required' });
  });
});

describe('F-22.07 missing details block', () => {
  test('F-22.07 a diaper without type is details/diaper-type; a sleep without type is details/sleep-type', () => {
    expect(codesOf(check([diaper('630', { diaperType: null })]))).toEqual(['details/diaper-type']);
    expect(codesOf(check([sleepRow('730', '610', { sleepType: null })]))).toEqual(['details/sleep-type']);
  });
  test.each([
    ['missing amount', { amountText: '' }],
    ['0.4 oz', { amountText: '0.4' }],
    ['33 oz', { amountText: '33' }],
    ['no milk', { milk: null }],
  ])('F-22.07 bottle: %s blocks on the details field and builds no input', (_n, over) => {
    const r = check([bottle('905', over)]);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]!.field).toBe('details');
    expect(r.plan.inputs).toHaveLength(0);
  });
  test('F-22.07 a valid bottle (0.5 oz and 32 oz are the limits) has no issue', () => {
    expect(check([bottle('905', { amountText: '0.5' })]).issues).toEqual([]);
    expect(check([bottle('905', { amountText: '32' })]).issues).toEqual([]);
  });
});

describe('F-22.08 row order', () => {
  const keys = (rows: unknown[]) => (rows as Array<{ key: string }>).map((r) => r.key);
  test('F-22.08 by start instant, then kind (diaper, bottle, breast, sleep), then the order added', () => {
    const sl = sleepRow('600', '700', { key: 'sleep' });
    const br = breastRow('600', '610', 'left', { key: 'breast' });
    const bo = bottle('600', { key: 'bottle' });
    const d1 = diaper('600', { key: 'diaper1' });
    const d2 = diaper('600', { key: 'diaper2' });
    const early = diaper('545', { key: 'early' });
    const sorted = sortRows([sl, br, bo, d1, d2, early] as never, ctxOf() as never);
    expect(keys(sorted)).toEqual(['early', 'diaper1', 'diaper2', 'bottle', 'breast', 'sleep']);
  });
  test('F-22.08 a row without a valid start stays last, in add order', () => {
    const empty = diaper('', { key: 'empty' });
    const bad = diaper('7:6x', { key: 'bad' });
    const ok = diaper('900', { key: 'ok' });
    expect(keys(sortRows([empty, ok, bad] as never, ctxOf() as never))).toEqual(['ok', 'empty', 'bad']);
  });
  test('F-22.08 sorting is a pure function of committed rows: the same input twice gives the same order and does not mutate the input', () => {
    const a = diaper('900', { key: 'a' });
    const b = diaper('800', { key: 'b' });
    const input = [a, b];
    const out = sortRows(input as never, ctxOf() as never);
    expect(keys(input)).toEqual(['a', 'b']);
    expect(keys(out)).toEqual(['b', 'a']);
  });
});

describe('F-22.09 breast grouping (gap 15 min)', () => {
  // Left 6:10-6:22 PM on 14 Jan, then a right side starting `gap` minutes after the end.
  const pair = (gap: number, sideB: 'left' | 'right' = 'right') => {
    const startB = 18 * 60 + 22 + gap;
    const hhmm = (m: number) => `${Math.floor(m / 60) % 12 || 12}${String(m % 60).padStart(2, '0')}`;
    return [breastRow('610', '622', 'left'), breastRow(hhmm(startB), hhmm(startB + 10), sideB)];
  };
  const feeds = (r: ReturnType<typeof check>) => r.plan.inputs.filter((i) => i.kind === 'feed');
  test.each([0, 3, 15])('F-22.09 a gap of %i min joins: one feed with 2 segments', (gap) => {
    const r = check(pair(gap));
    expect(r.issues).toEqual([]);
    expect(feeds(r)).toHaveLength(1);
    expect((feeds(r)[0]!.details as { segments: unknown[] }).segments).toHaveLength(2);
  });
  test('F-22.09 a gap of 16 min splits: two feeds', () => {
    const r = check(pair(16));
    expect(feeds(r)).toHaveLength(2);
  });
  test('F-22.09 a diaper row between two sides does not split the feed', () => {
    const r = check([breastRow('610', '622', 'left'), diaper('625'), breastRow('625', '635', 'right')]);
    expect(feeds(r)).toHaveLength(1);
    expect(r.plan.inputs).toHaveLength(2);
  });
  test('F-22.09 the same side twice in a row joins', () => {
    const r = check(pair(3, 'left'));
    expect((feeds(r)[0]!.details as { segments: Array<{ side: string }> }).segments.map((s) => s.side)).toEqual(['left', 'left']);
  });
  test('F-22.09 three sides each within 15 min of the previous one end are one feed; a long chain is not cut', () => {
    const r = check([breastRow('610', '620', 'left'), breastRow('630', '640', 'right'), breastRow('650', '700', 'left')]);
    expect(feeds(r)).toHaveLength(1);
    expect((feeds(r)[0]!.details as { segments: unknown[] }).segments).toHaveLength(3);
  });
  test('F-22.09 rows typed out of order are grouped in start order', () => {
    const [a, b] = pair(3);
    expect(feeds(check([b!, a!]))).toHaveLength(1);
  });
});

describe('F-22.10 overlapping breast rows', () => {
  test('F-22.10 two sides that overlap are start/overlaps-side; no feed input is built for them', () => {
    const r = check([breastRow('610', '630', 'left'), breastRow('620', '640', 'right')]);
    expect(codesOf(r)).toContain('start/overlaps-side');
    expect(r.plan.inputs.filter((i) => i.kind === 'feed')).toHaveLength(0);
    expect(rowIssueText(r.issues.find((i) => i.code === 'start/overlaps-side')!, { dayIsToday: false, endNextDay: false })).toBe('This overlaps another breast side in the list.');
  });
});

describe('F-22.11 the input of a joined feed', () => {
  test('F-22.11 segments in start order with each row side, no start/end on the input, no zones, no comment or location', () => {
    const r = check([breastRow('625', '635', 'right'), breastRow('610', '622', 'left')]);
    expect(r.plan.inputs).toHaveLength(1);
    const input = r.plan.inputs[0]!;
    expect(input.kind).toBe('feed');
    expect(input).not.toHaveProperty('start');
    expect(input).not.toHaveProperty('end');
    expect(input.comment).toBeUndefined();
    expect(input.location).toBeUndefined();
    expect(input.details).toEqual({
      method: 'breast',
      segments: [
        { side: 'left', start: at('2027-01-14T23:10:00Z'), end: at('2027-01-14T23:22:00Z') },
        { side: 'right', start: at('2027-01-14T23:25:00Z'), end: at('2027-01-14T23:35:00Z') },
      ],
    });
  });
});

describe('F-22.12 overlapping sleep rows', () => {
  test('F-22.12 two sleeps that overlap are start/overlaps-sleep; sleeps that touch end to start are fine', () => {
    const bad = check([sleepRow('1000', '1130', { startToggle: expl('AM'), endToggle: expl('AM') }), sleepRow('1100', '1200', { startToggle: expl('AM'), endToggle: expl('PM') })]);
    expect(codesOf(bad)).toContain('start/overlaps-sleep');
    expect(rowIssueText(bad.issues.find((i) => i.code === 'start/overlaps-sleep')!, { dayIsToday: false, endNextDay: false })).toBe('This overlaps another sleep in the list.');
    const ok = check([sleepRow('1000', '1100', { startToggle: expl('AM') }), sleepRow('1100', '1200', { startToggle: expl('AM') })]);
    expect(codesOf(ok)).toEqual([]);
  });
});

describe('F-22.13 possible-duplicate and overlap warnings', () => {
  // an existing diaper at 6:12 PM EST 14 Jan = 23:12Z
  const exDiaper = buildDiaper({ id: ID1, start: yAt(18, 12), startZone: NY });
  test('F-22.13 a diaper 10 min from an existing diaper warns; 11 min does not', () => {
    expect(warnOf(check([diaper('622')], { existing: [exDiaper] }))).toEqual(['possible-duplicate']);
    expect(warnOf(check([diaper('602')], { existing: [exDiaper] }))).toEqual(['possible-duplicate']);
    expect(warnOf(check([diaper('623')], { existing: [exDiaper] }))).toEqual([]);
    expect(warnOf(check([diaper('601')], { existing: [exDiaper] }))).toEqual([]);
  });
  test('F-22.13 a different kind at the same time does not warn', () => {
    expect(warnOf(check([bottle('612')], { existing: [exDiaper] }))).toEqual([]);
  });
  test('F-22.13 a bottle within 10 min of an existing bottle warns', () => {
    const ex = buildBottle({ id: ID1, start: yAt(9, 5) });
    expect(warnOf(check([bottle('900', { startToggle: expl('AM') })], { existing: [ex] }))).toEqual(['possible-duplicate']);
  });
  test('F-22.13 two diaper rows at the same time warn (the same-kind rows of the list count)', () => {
    const r = check([diaper('630', { key: 'a' }), diaper('630', { key: 'b' })]);
    expect(warnOf(r).length).toBeGreaterThanOrEqual(1);
    expect(r.issues).toEqual([]);
    expect(r.plan.inputs).toHaveLength(2); // a warning never removes a row
  });
  test('F-22.13 a sleep overlapping an existing sleep warns; so does one overlapping a running sleep timer [start, now]', () => {
    const ex = buildSleep({ id: ID1, start: yAt(19, 0), end: yAt(21, 0) });
    expect(warnOf(check([sleepRow('730', '830')], { existing: [ex] }))).toEqual(['possible-duplicate']);
    const running = buildRunningSleep({ id: ID1, start: yAt(22, 0) });
    expect(warnOf(check([sleepRow('1030', '1130')], { existing: [running], now: at('2027-01-15T06:00:00Z') }))).toEqual(['possible-duplicate']);
  });
  test('F-22.13 a breast feed overlapping a running breast feed warns', () => {
    const running = buildRunningBreast({ id: ID1 }); // 9:00 PM EST 15 Jan, now = 10 PM on 15 Jan
    const r = check([breastRow('905', '915', 'left', { startToggle: expl('PM') })], { day: TODAY, existing: [running] });
    expect(warnOf(r)).toEqual(['possible-duplicate']);
  });
  test('F-22.13 an existing breast feed overlapping a joined group warns once for the group', () => {
    const ex = buildBreast({ id: ID1, start: yAt(18, 15), end: yAt(18, 30) });
    const r = check([breastRow('610', '620', 'left'), breastRow('625', '635', 'right')], { existing: [ex] });
    expect(r.plan.inputs).toHaveLength(1);
    expect(warnOf(r).length).toBeGreaterThanOrEqual(1);
  });
});

describe('F-22.14 long times warn', () => {
  test('F-22.14 a sleep of exactly 14 h has no warning; 14 h 01 min warns', () => {
    const e = (end: string) => check([sleepRow('700', end, { startToggle: expl('PM'), endToggle: expl('AM') })]);
    expect(warnOf(e('900'))).toEqual([]);
    expect(warnOf(e('901'))).toEqual(['long']);
  });
  test('F-22.14 one breast side of exactly 60 min has no warning; 61 min warns', () => {
    expect(warnOf(check([breastRow('610', '710', 'left')]))).toEqual([]);
    expect(warnOf(check([breastRow('610', '711', 'left')]))).toEqual(['long']);
  });
});

describe('F-22.15 the Save count N', () => {
  test('F-22.15 a joined feed counts once: 2 sides + diaper + bottle = 3 inputs; labels', () => {
    const r = check([breastRow('610', '622', 'left'), breastRow('625', '635', 'right'), diaper('640'), bottle('905')]);
    expect(r.plan.inputs).toHaveLength(3);
    expect(saveLabel(r.plan.inputs.length, false)).toBe('Save all (3)');
    expect(saveLabel(r.plan.inputs.length, true)).toBe('Save anyway (3)');
    expect(saveLabel(0, false)).toBe('Save all (0)');
  });
});

describe('F-22.16 Today / Yesterday keeps wall times', () => {
  test('F-22.16 the same rows on Yesterday and on Today give instants exactly one day apart (no DST in between), same wall times', () => {
    const rows = [diaper('640', { startToggle: expl('AM') }), sleepRow('1000', '1130', { startToggle: expl('AM'), endToggle: expl('AM') })];
    const y = check(rows, { day: YESTERDAY });
    const t = check(rows, { day: TODAY });
    expect(y.plan.inputs).toHaveLength(2);
    expect(t.plan.inputs).toHaveLength(2);
    expect(y.plan.inputs[0]!.start).toBe(at('2027-01-14T11:40:00Z'));
    expect(t.plan.inputs[0]!.start).toBe(at('2027-01-15T11:40:00Z'));
    expect(t.plan.inputs[1]!.start! - y.plan.inputs[1]!.start!).toBe(24 * HOUR);
    expect(t.plan.inputs[1]!.end! - y.plan.inputs[1]!.end!).toBe(24 * HOUR);
  });
});

describe('F-22.17 what a row sends', () => {
  test('F-22.17 a night row carries its rating 1-5 or null; a nap has rating null even if one was set; settleMinutes null; no comment or location', () => {
    const r = check([
      sleepRow('730', '610', { sleepType: 'night', rating: 4, key: 'n1' }),
      sleepRow('800', '830', { sleepType: 'night', rating: null, key: 'n2', startToggle: expl('AM'), endToggle: expl('AM') }),
      sleepRow('100', '130', { sleepType: 'nap', rating: 5, key: 'nap', startToggle: expl('PM'), endToggle: expl('PM') }),
    ], { day: YESTERDAY });
    const details = r.plan.inputs.map((i) => i.details as { type: string; rating: number | null; settleMinutes: number | null });
    expect(details.find((d) => d.type === 'night' && d.rating === 4)).toBeTruthy();
    expect(details.find((d) => d.type === 'night' && d.rating === null)).toBeTruthy();
    expect(details.find((d) => d.type === 'nap')).toEqual({ type: 'nap', rating: null, settleMinutes: null });
    for (const i of r.plan.inputs) {
      expect(i.comment).toBeUndefined();
      expect(i.location).toBeUndefined();
      expect((i.details as { settleMinutes: unknown }).settleMinutes).toBeNull();
    }
  });
  test('F-22.17 diaper and bottle inputs: kind, details and start only; the bottle amount is in the unit setting', () => {
    const us = check([diaper('630', { diaperType: 'both' }), bottle('905', { amountText: '4.5', milk: 'breast_milk' })]);
    expect(us.plan.inputs[0]).toEqual({ kind: 'diaper', details: { type: 'both' }, start: at('2027-01-14T23:30:00Z') });
    expect(us.plan.inputs[1]).toEqual({ kind: 'feed', details: { method: 'bottle', milk: 'breast_milk', amount: { value: 4.5, unit: 'oz' } }, start: at('2027-01-15T02:05:00Z') });
    const ml = check([bottle('905', { amountText: '120' })], { unit: 'metric' });
    expect((ml.plan.inputs[0]!.details as { amount: unknown }).amount).toEqual({ value: 120, unit: 'ml' });
  });
});

describe('F-22.18 plan.rowsOf', () => {
  test('F-22.18 rowsOf[i] lists the row keys behind inputs[i]; a joined feed lists both sides', () => {
    const a = breastRow('610', '622', 'left', { key: 'L' });
    const b = breastRow('625', '635', 'right', { key: 'R' });
    const d = diaper('640', { key: 'D' });
    const r = check([d, b, a]);
    expect(r.plan.rowsOf).toHaveLength(r.plan.inputs.length);
    const feedIdx = r.plan.inputs.findIndex((i) => i.kind === 'feed');
    const diaperIdx = r.plan.inputs.findIndex((i) => i.kind === 'diaper');
    expect([...r.plan.rowsOf[feedIdx]!].sort()).toEqual(['L', 'R']);
    expect(r.plan.rowsOf[diaperIdx]).toEqual(['D']);
  });
});

describe('F-22.50 AM/PM toggle edges', () => {
  test.each([
    ['1200', 'AM', 0, 0],
    ['1200', 'PM', 12, 0],
    ['1230', 'AM', 0, 30],
    ['1205', 'AM', 0, 5],
    ['1205', 'PM', 12, 5],
    ['100', 'PM', 13, 0],
    ['1159', 'AM', 11, 59],
    ['1159', 'PM', 23, 59],
    ['100', 'AM', 1, 0],
  ] as const)('F-22.50 wallFrom(%s, %s) = %i:%i', (text, ampm, hour, minute) => {
    expect(wallFrom(parseRowTime(text)!.typed, ampm)).toEqual({ hour, minute });
  });
  test('F-22.50 commitStart keeps the toggle half: 12:05 AM -> 0:05 AM, 12:05 PM -> 12:05 PM', () => {
    expect(commitStart('1205', expl('AM'), YESTERDAY, NOW, NY)).toEqual({ wall: { hour: 0, minute: 5 }, ampm: 'AM' });
    expect(commitStart('1205', expl('PM'), YESTERDAY, NOW, NY)).toEqual({ wall: { hour: 12, minute: 5 }, ampm: 'PM' });
  });
});

describe('F-22.51 toggle defaults', () => {
  test('F-22.51 first row Today: 9 AM -> AM, 3 PM -> PM; Yesterday -> PM', () => {
    expect(defaultStartToggle(null, TODAY, NOW_9AM, NY)).toBe('AM');
    expect(defaultStartToggle(null, TODAY, at('2027-01-15T20:00:00Z'), NY)).toBe('PM'); // 3 PM EST
    expect(defaultStartToggle(null, YESTERDAY, NOW_9AM, NY)).toBe('PM');
  });
  test('F-22.51 a later Start copies the previous row Start toggle', () => {
    expect(defaultStartToggle('AM', TODAY, NOW, NY)).toBe('AM');
    expect(defaultStartToggle('PM', YESTERDAY, NOW, NY)).toBe('PM');
    expect(defaultStartToggle('AM', YESTERDAY, NOW, NY)).toBe('AM');
  });
  test('F-22.51 an auto toggle flips once when the chosen half is > 5 min ahead: 9 AM, 745 PM -> 7:45 AM', () => {
    expect(commitStart('745', auto('PM'), TODAY, NOW_9AM, NY)).toEqual({ wall: { hour: 7, minute: 45 }, ampm: 'AM' });
  });
  test('F-22.51 an auto toggle does not flip when the half is within 5 min ahead (9:05 AM when it is 9:00 AM)', () => {
    expect(commitStart('905', auto('AM'), TODAY, NOW_9AM, NY)).toEqual({ wall: { hour: 9, minute: 5 }, ampm: 'AM' });
  });
  test('F-22.51 an explicit toggle never flips: it commits PM and checkCatchUp gives start/future', () => {
    expect(commitStart('745', expl('PM'), TODAY, NOW_9AM, NY)).toEqual({ wall: { hour: 19, minute: 45 }, ampm: 'PM' });
    expect(codesOf(check([diaper('745', { startToggle: expl('PM') })], { day: TODAY, now: NOW_9AM }))).toEqual(['start/future']);
  });
});

describe('F-22.52 the end toggle', () => {
  const start = startAt({ hour: 19, minute: 30 }, YESTERDAY, NY); // 00:30Z 15 Jan
  test('F-22.52 the end toggle starts as the start toggle and is auto', () => {
    expect(defaultEndToggle(expl('PM'))).toEqual({ ampm: 'PM', explicit: false });
    expect(defaultEndToggle(auto('AM'))).toEqual({ ampm: 'AM', explicit: false });
  });
  test('F-22.52 auto follows first-match: 730 PM start, 610 -> AM next day', () => {
    expect(commitEnd('610', auto('PM'), start, YESTERDAY, NY)!.ampm).toBe('AM');
  });
  test('F-22.52 explicit PM: 610 PM the next day (18:10 EST 15 Jan = 23:10Z), 22 h 40 min, and a long warning', () => {
    const e = commitEnd('610', expl('PM'), start, YESTERDAY, NY)!;
    expect(e).toEqual({ wall: { hour: 18, minute: 10 }, ampm: 'PM' });
    const end = endAt(e.wall, start, YESTERDAY, NY) as { at: number; nextDay: boolean };
    expect(end).toEqual({ at: at('2027-01-15T23:10:00Z'), nextDay: true });
    expect(end.at - start).toBe(22 * HOUR + 40 * MIN);
    const r = check([sleepRow('730', '610', { startToggle: expl('PM'), endToggle: expl('PM') })]);
    expect(r.issues).toEqual([]);
    expect(warnOf(r)).toEqual(['long']);
  });
  test('F-22.52 changing the start toggle re-resolves an auto end: 730 PM -> 7:30 AM start, end 610 becomes 6:10 PM the same day (10 h 40 min)', () => {
    const before = check([sleepRow('730', '610', { startToggle: expl('PM') })]);
    const after = check([sleepRow('730', '610', { startToggle: expl('AM') })]);
    expect(before.plan.inputs[0]!.end).toBe(at('2027-01-15T11:10:00Z'));
    expect(after.plan.inputs[0]!.start).toBe(at('2027-01-14T12:30:00Z'));
    expect(after.plan.inputs[0]!.end).toBe(at('2027-01-14T23:10:00Z'));
  });
});

describe('F-22.53 a 24-hour form overrides the toggle', () => {
  test('F-22.53 1945 with the toggle AM -> 7:45 PM, toggle PM (explicit)', () => {
    expect(commitStart('1945', auto('AM'), YESTERDAY, NOW, NY)).toEqual({ wall: { hour: 19, minute: 45 }, ampm: 'PM' });
    expect(commitStart('1945', expl('AM'), YESTERDAY, NOW, NY)).toEqual({ wall: { hour: 19, minute: 45 }, ampm: 'PM' });
  });
  test('F-22.53 0030 -> 12:30 AM (0:30), toggle AM, whatever the toggle was', () => {
    expect(commitStart('0030', expl('PM'), YESTERDAY, NOW, NY)).toEqual({ wall: { hour: 0, minute: 30 }, ampm: 'AM' });
  });
  test('F-22.53 hour 12 follows the toggle: 1230 AM = 0:30, 1230 PM = 12:30', () => {
    expect(commitStart('1230', expl('AM'), YESTERDAY, NOW, NY)!.wall).toEqual({ hour: 0, minute: 30 });
    expect(commitStart('1230', expl('PM'), YESTERDAY, NOW, NY)!.wall).toEqual({ hour: 12, minute: 30 });
  });
  test('F-22.53 a 24-hour form in a row marks its toggle explicit, so it is not flipped by the future rule', () => {
    expect(codesOf(check([diaper('2230')], { day: TODAY }))).toEqual(['start/future']);
  });
});
