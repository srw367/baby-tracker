// D-12: the rule (docs/design/same-event.md 2 and 8, ADR 0058). Cases D-12.1 to D-12.9 and D-12.11.
// findQuestions gets the entries, deleted ones too, and the keys of the `pair:` records that are true.
import { describe, expect, test } from 'vitest';
import { findQuestions, looksAlike, SAME_TIME_MS } from '../../../src/domain/same-event';
import {
  A, B, C, CHI, DAY, HOUR, MIN, NY, T0,
  answers, asEntry, asked, bottle, breast, brief, diaper, eid, gone, growth, id, kBack, kGone, kOne, kTwo,
  med, outing, shown, sleep, solids, temp, type Rec,
} from '../../fixtures/twice';

/** Both ways round: the rule is symmetric. */
const alike = (x: Rec, y: Rec): boolean => {
  const one = looksAlike(asEntry(x), asEntry(y));
  expect(looksAlike(asEntry(y), asEntry(x))).toBe(one);
  return one;
};
const find = (entries: Rec[], keys: ReadonlySet<string> = answers()) => findQuestions(entries.map((e) => shown(e)), keys);
const briefs = (entries: Rec[], keys?: ReadonlySet<string>) => find(entries, keys).map(brief);

describe('D-12.1 the limit of each kind', () => {
  test('D-12.1 the diaper and bottle window is 10 minutes', () => {
    expect(SAME_TIME_MS).toBe(10 * MIN);
  });

  const windows: Array<[string, number, (n: number, by: string, start: number) => Rec]> = [
    ['diaper', 10 * MIN, (n, by, s) => diaper(n, by, s)],
    ['bottle', 10 * MIN, (n, by, s) => bottle(n, by, s)],
    ['solids', 30 * MIN, (n, by, s) => solids(n, by, s)],
    ['medicine', 60 * MIN, (n, by, s) => med(n, by, s)],
    ['temperature', 30 * MIN, (n, by, s) => temp(n, by, s)],
    ['weight and height', 12 * HOUR, (n, by, s) => growth(n, by, s, { value: 12.5, unit: 'lb' }, null)],
  ];
  test.each(windows)('D-12.1 %s: starts at the limit are alike', (_k, limit, make) => {
    expect(alike(make(1, A, T0), make(2, B, T0 + limit))).toBe(true);
  });
  test.each(windows)('D-12.1 %s: starts 1 ms over the limit are not', (_k, limit, make) => {
    expect(alike(make(1, A, T0), make(2, B, T0 + limit + 1))).toBe(false);
  });

  // The shorter entry lasts 20 minutes, so half of it is 10.
  const overlaps: Array<[string, (n: number, by: string, s: number, e: number) => Rec]> = [
    ['breast feed', (n, by, s, e) => breast(n, by, s, e)],
    ['sleep', (n, by, s, e) => sleep(n, by, s, e)],
    ['outing', (n, by, s, e) => outing(n, by, s, e)],
  ];
  test.each(overlaps)('D-12.1 %s: shared time of exactly half the shorter entry is alike', (_k, make) => {
    expect(alike(make(1, A, T0, T0 + HOUR), make(2, B, T0 + 50 * MIN, T0 + 70 * MIN))).toBe(true);
  });
  test.each(overlaps)('D-12.1 %s: 1 ms under half is not', (_k, make) => {
    expect(alike(make(1, A, T0, T0 + HOUR), make(2, B, T0 + 50 * MIN + 1, T0 + 70 * MIN + 1))).toBe(false);
  });
  test.each(overlaps)('D-12.1 %s: one inside the other is alike, however far apart they start', (_k, make) => {
    expect(alike(make(1, A, T0, T0 + 3 * HOUR), make(2, B, T0 + 2 * HOUR, T0 + 2 * HOUR + 10 * MIN))).toBe(true);
  });
  test.each(overlaps)('D-12.1 %s: entries that only touch are not', (_k, make) => {
    expect(alike(make(1, A, T0, T0 + HOUR), make(2, B, T0 + HOUR, T0 + 2 * HOUR))).toBe(false);
  });
});

describe('D-12.2 the details that must fit', () => {
  test.each([
    ['wet and both', diaper(1, A, T0, 'wet'), diaper(2, B, T0, 'both'), true],
    ['dirty and both', diaper(1, A, T0, 'dirty'), diaper(2, B, T0, 'both'), true],
    ['wet and dirty', diaper(1, A, T0, 'wet'), diaper(2, B, T0, 'dirty'), false],
    ['breast milk and formula', bottle(1, A, T0, 'breast_milk'), bottle(2, B, T0, 'formula'), false],
    ['the same milk, another amount', bottle(1, A, T0, 'formula', 2), bottle(2, B, T0, 'formula', 5), true],
    ['the same food in other letters', solids(1, A, T0, 'Banana'), solids(2, B, T0, ' banana '), true],
    ['another food', solids(1, A, T0, 'Banana'), solids(2, B, T0, 'Pear'), false],
    ['nap and night', sleep(1, A, T0, T0 + HOUR, 'nap'), sleep(2, B, T0, T0 + HOUR, 'night'), true],
    ['left and right side', breast(1, A, T0, T0 + HOUR, 'left'), breast(2, B, T0, T0 + HOUR, 'right'), true],
    ['outing and walk', outing(1, A, T0, T0 + HOUR, 'outing'), outing(2, B, T0, T0 + HOUR, 'walk'), false],
    ['breast feed and bottle', breast(1, A, T0, T0 + HOUR), bottle(2, B, T0), false],
    ['sleep and outing', sleep(1, A, T0, T0 + HOUR), outing(2, B, T0, T0 + HOUR), false],
    ['place and comment', diaper(1, A, T0), diaper(2, B, T0, 'wet', { comment: 'rash cream', location: { placeId: null, name: 'Park' } }), true],
    ['one deleted', diaper(1, A, T0), gone(diaper(2, B, T0)), true],
  ])('D-12.2 %s', (_n, x, y, expected) => {
    expect(alike(x, y)).toBe(expected);
  });
});

describe('D-12.3 medicine compares names', () => {
  test('D-12.3 F-21 the same name with two product ids is alike', () => {
    const x = med(1, A, T0, 2.5, 'Sample drops', {});
    const y = med(2, B, T0, 2.5, 'sample  Drops', {});
    (x.details as Rec).medicineProductId = eid(801);
    (y.details as Rec).medicineProductId = eid(802);
    expect(alike(x, y)).toBe(true);
  });
  test('D-12.3 F-21 another dose is alike', () => {
    expect(alike(med(1, A, T0, 2.5), med(2, B, T0, 5))).toBe(true);
  });
  test('D-12.3 F-21 another name is not', () => {
    expect(alike(med(1, A, T0, 2.5, 'Tylenol'), med(2, B, T0, 2.5, 'Motrin'))).toBe(false);
  });
});

describe('D-12.4 temperature and growth compare values in one unit', () => {
  const t = (value: number, unit: string, method: string | null = null) => (n: number) => temp(n, n === 1 ? A : B, T0, value, unit, method);
  test.each([
    ['38 C and 100.4 F', t(38, 'c'), t(100.4, 'f'), true],
    ['0.05 F apart', t(100.4, 'f'), t(100.45, 'f'), true],
    ['0.1 F apart', t(100.4, 'f'), t(100.5, 'f'), false],
    ['ear and rectal', t(100.4, 'f', 'ear'), t(100.4, 'f', 'rectal'), false],
    ['ear and no method', t(100.4, 'f', 'ear'), t(100.4, 'f'), true],
  ])('D-12.4 temperature %s', (_n, x, y, expected) => {
    expect(alike(x(1), y(2))).toBe(expected);
  });

  const lb = (value: number) => ({ value, unit: 'lb' });
  const inch = (value: number) => ({ value, unit: 'in' });
  const g = (n: number, w: Rec | null, h: Rec | null) => growth(n, n === 1 ? A : B, T0, w, h);
  test.each([
    ['12.5 lb and 5.67 kg', lb(12.5), null, { value: 5.67, unit: 'kg' }, null, true],
    ['weights 0.02 lb apart', lb(12.5), null, lb(12.52), null, true],
    ['weights 0.04 lb apart', lb(12.5), null, lb(12.54), null, false],
    ['23.5 in and 59.7 cm', null, inch(23.5), null, { value: 59.7, unit: 'cm' }, true],
    ['heights 0.3 in apart', null, inch(23.5), null, inch(23.8), false],
    ['one shared measure, equal', lb(12.5), inch(23.5), lb(12.5), null, true],
    ['one of two measures differs', lb(12.5), inch(23.5), lb(12.5), inch(24.5), false],
    ['weight only and height only', lb(12.5), null, null, inch(23.5), false],
  ])('D-12.4 F-10 %s', (_n, w1, h1, w2, h2, expected) => {
    expect(alike(g(1, w1, h1), g(2, w2, h2))).toBe(expected);
  });
});

describe('D-12.5 who is asked about', () => {
  test('D-12.5 two live look-alikes from two phones: asked', () => {
    const [x, y] = [diaper(1, A, T0), diaper(2, B, T0 + 3 * MIN, 'both')];
    expect(briefs([x, y])).toEqual([asked('twice', x, y)]);
  });
  test('D-12.5 the card that starts first is `a`, and each keeps its localSeq', () => {
    const [late, early] = [diaper(1, B, T0 + 3 * MIN), diaper(2, A, T0)];
    const [q] = findQuestions([shown(late, 4), shown(early, 7)], answers());
    expect([q!.a.entry.id, q!.a.localSeq, q!.b!.entry.id, q!.b!.localSeq]).toEqual([id(early), 7, id(late), 4]);
  });
  test('D-12.5 entries of one phone are not asked about', () => {
    expect(briefs([diaper(1, A, T0), diaper(2, A, T0)])).toEqual([]);
  });
  test('D-12.5 F-04 a running entry is not asked about', () => {
    const running = (n: number, by: string) => ({ ...sleep(n, by, T0, T0 + HOUR), end: null, endZone: null, running: 1 });
    expect(briefs([running(1, A), sleep(2, B, T0, T0 + HOUR)])).toEqual([]);
    expect(briefs([running(1, A), running(2, B)])).toEqual([]);
  });
  test.each([
    ['no details', { details: null }],
    ['a text for a start', { start: 'yesterday' }],
    ['an unknown kind', { kind: 'bath' }],
  ])('D-12.5 D-05 a damaged entry (%s) is skipped and nothing throws', (_n, damage) => {
    const [x, y] = [diaper(1, A, T0), diaper(2, B, T0)];
    const bad = { ...diaper(3, B, T0), ...damage };
    expect(briefs([x, bad, y])).toEqual([asked('twice', x, y)]);
  });
  test('D-12.5 two live copies made by Bring back are asked about, also from one author', () => {
    const [o, x, y] = [gone(diaper(1, A, T0)), diaper(2, A, T0), diaper(3, A, T0)];
    expect(briefs([o, x, y], answers(kBack(o, x), kBack(o, y)))).toEqual([asked('twice', x, y)]);
  });
  test('D-12.5 one copy and one other entry of the same author are not', () => {
    const [o, x] = [gone(diaper(1, A, T0)), diaper(2, A, T0)];
    expect(briefs([o, x, diaper(3, A, T0)], answers(kBack(o, x)))).toEqual([]);
  });
  test('D-12.5 kept as two: not asked again', () => {
    const [x, y] = [diaper(1, A, T0), diaper(2, B, T0)];
    expect(briefs([x, y], answers(kTwo(x, y)))).toEqual([]);
  });
});

describe('D-12.6 midnight, time zones and daylight saving', () => {
  const pair = (x: string, y: string, zx = NY, zy = NY) =>
    alike(diaper(1, A, Date.parse(x), 'wet', { startZone: zx }), diaper(2, B, Date.parse(y), 'wet', { startZone: zy }));
  test('D-12.6 D-11 11:58 PM and 12:03 AM are alike', () => {
    expect(pair('2027-01-15T04:58:00Z', '2027-01-15T05:03:00Z')).toBe(true);
  });
  test('D-12.6 D-10 one instant logged in two zones is alike', () => {
    expect(pair('2027-01-15T07:20:00Z', '2027-01-15T07:20:00Z', NY, CHI)).toBe(true);
  });
  test('D-12.6 D-10 the same clock face in two zones, an hour apart, is not', () => {
    expect(pair('2027-01-15T07:20:00Z', '2027-01-15T08:20:00Z', NY, CHI)).toBe(false);
  });
  test('D-12.6 spring forward: 1:55 EST and 3:03 EDT are 8 minutes apart, alike', () => {
    expect(pair('2027-03-14T06:55:00Z', '2027-03-14T07:03:00Z')).toBe(true);
  });
  test('D-12.6 fall back: 1:30 EDT and 1:30 EST are an hour apart, not alike', () => {
    expect(pair('2027-11-07T05:30:00Z', '2027-11-07T06:30:00Z')).toBe(false);
  });
  test('D-12.6 fall back: 1:55 EDT and 1:03 EST are 8 minutes apart, alike', () => {
    expect(pair('2027-11-07T05:55:00Z', '2027-11-07T06:03:00Z')).toBe(true);
  });
  test.each([
    // 1:30 EST to 3:10 EDT is 40 minutes; the second starts 20 minutes before the first ends.
    ['spring forward', '2027-03-14T06:30:00Z', '2027-03-14T07:10:00Z', '2027-03-14T06:50:00Z', '2027-03-14T07:30:00Z'],
    // 1:30 EDT to 1:10 EST is 40 minutes.
    ['fall back', '2027-11-07T05:30:00Z', '2027-11-07T06:10:00Z', '2027-11-07T05:50:00Z', '2027-11-07T06:30:00Z'],
  ])('D-12.6 %s: overlap of sleeps is measured in real time', (_n, s1, e1, s2, e2) => {
    expect(alike(sleep(1, A, Date.parse(s1), Date.parse(e1)), sleep(2, B, Date.parse(s2), Date.parse(e2)))).toBe(true);
  });
});

describe('D-12.7 one shown pair for each entry', () => {
  // a 0, b +4, c +5, d +9 minutes: (b, c) is nearest, then (a, d) are both still free.
  const [a, b, c, d] = [diaper(1, A, T0), diaper(2, B, T0 + 4 * MIN), diaper(3, A, T0 + 5 * MIN), diaper(4, B, T0 + 9 * MIN)];
  const expected = [asked('twice', b, c), asked('twice', a, d)];
  test.each([
    ['as logged', [a, b, c, d]],
    ['reversed', [d, c, b, a]],
    ['mixed', [c, a, d, b]],
  ])('D-12.7 the nearest pairs are taken first, whatever the order of the input (%s)', (_n, list) => {
    expect(briefs(list).sort()).toEqual([...expected].sort());
  });
  test('D-12.7 three alike: one question, the third is named beside it', () => {
    const [x, y, z] = [diaper(1, A, T0), diaper(2, B, T0 + MIN), diaper(3, C, T0 + 5 * MIN)];
    const found = find([x, y, z]);
    expect(found.map(brief)).toEqual([asked('twice', x, y)]);
    expect(found[0]!.nearby.map((e) => e.id)).toEqual([id(z)]);
  });
  test('D-12.7 at most three others are named, live or deleted', () => {
    const list = [diaper(1, A, T0), diaper(2, B, T0), ...[3, 4, 5, 6, 7].map((n) => gone(diaper(n, C, T0 + n * MIN)))];
    const twice = find(list).find((q) => q.ask === 'twice')!;
    expect(twice.nearby).toHaveLength(3);
  });
  test('D-12.7 equal differences are settled by id, the same on both phones', () => {
    const [x, y, z] = [diaper(1, A, T0), diaper(2, B, T0 + 2 * MIN), diaper(3, A, T0 + 4 * MIN)];
    expect(briefs([x, y, z])).toEqual([asked('twice', x, y)]);
    expect(briefs([z, y, x])).toEqual([asked('twice', x, y)]);
  });
  test('D-12.7 F-21 medicine comes first, then the newest', () => {
    const old = [diaper(1, A, T0 - 5 * DAY), diaper(2, B, T0 - 5 * DAY)];
    const recent = [diaper(3, A, T0), diaper(4, B, T0)];
    const dose = [med(5, A, T0 - 9 * DAY), med(6, B, T0 - 9 * DAY)];
    expect(briefs([...old, ...recent, ...dose])).toEqual([asked('twice', ...dose), asked('twice', ...recent), asked('twice', ...old)]);
  });
});

describe('D-12.8 no second question after a removal (design 2.4)', () => {
  const a1 = diaper(1, A, T0);
  const a2 = diaper(2, A, T0 + 8 * MIN);
  const b = diaper(3, B, T0 + MIN);
  test('D-12.8 before any answer a1 and b are asked about', () => {
    expect(briefs([a1, a2, b])).toEqual([asked('twice', a1, b)]);
  });
  test('D-12.8 keep a1: no question left', () => {
    expect(briefs([a1, a2, gone(b)], answers(kOne(b, a1)))).toEqual([]);
  });
  test('D-12.8 keep b: no question, b is matched with that phone', () => {
    expect(briefs([gone(a1), a2, b], answers(kOne(a1, b)))).toEqual([]);
  });
  test('D-12.8 keep both: b and a2 are asked about next', () => {
    expect(briefs([a1, a2, b], answers(kTwo(a1, b)))).toEqual([asked('twice', a2, b)]);
  });
  test('D-12.8 one long sleep against pieces of another phone still asks', () => {
    const long = sleep(1, B, T0, T0 + 3 * HOUR);
    const pieces = [0, 1, 2].map((i) => sleep(2 + i, A, T0 + i * HOUR, T0 + i * HOUR + 40 * MIN));
    const got = briefs([long, gone(pieces[0]!), pieces[1]!, pieces[2]!], answers(kOne(pieces[0]!, long)));
    expect(got).toHaveLength(1);
    expect(got[0]![0]).toBe('twice');
    expect(got[0]![1]).toContain(id(long));
  });
});

describe('D-12.9 cost (design 8)', () => {
  test('D-12.9 N-10 60,000 equal starts: at most 20 comparisons for each entry', () => {
    const list = Array.from({ length: 60_000 }, (_, i) => shown(diaper(i + 1, i % 2 ? A : B, T0)));
    let compared = 0;
    const found = findQuestions(list, answers(), { onCompare: () => void (compared += 1) });
    expect(found.length).toBeGreaterThan(0);
    expect(compared).toBeGreaterThan(0);
    expect(compared).toBeLessThanOrEqual(20 * 60_000);
  }, 60_000);

  test('D-12.9 N-10 15,000 entries with 200 pairs: all 200 are found within 2 s', () => {
    // One diaper each 70 minutes (about two years), so only the twins 2 minutes after every 74th look alike.
    const list = Array.from({ length: 14_800 }, (_, i) => diaper(i + 1, A, T0 - i * 70 * MIN));
    const twins = Array.from({ length: 200 }, (_, i) => diaper(100_000 + i, B, T0 - i * 74 * 70 * MIN + 2 * MIN));
    const input = [...list, ...twins].map((e) => shown(e));
    const from = performance.now();
    const found = findQuestions(input, answers());
    const took = performance.now() - from;
    expect(found).toHaveLength(200);
    expect(took).toBeLessThan(2000);
  });
});

describe('D-12.11 deleted entries (design 2.3)', () => {
  const x = gone(diaper(1, A, T0));
  const y = gone(diaper(2, B, T0 + 3 * MIN));

  test('D-12.11 both gone, from two phones: asked', () => {
    expect(briefs([x, y])).toEqual([asked('gone', x, y)]);
  });
  test('D-12.11 one deleted and one live: nothing is asked', () => {
    expect(briefs([x, diaper(2, B, T0)])).toEqual([]);
  });
  test('D-12.11 F-21 both gone from one phone: asked for medicine', () => {
    const [m, n] = [gone(med(1, A, T0)), gone(med(2, A, T0 + 4 * MIN))];
    expect(briefs([m, n])).toEqual([asked('gone', m, n)]);
  });
  test('D-12.11 both gone from one phone: not asked for a diaper', () => {
    expect(briefs([x, gone(diaper(2, A, T0))])).toEqual([]);
  });
  test('D-12.11 both gone, both copies of one author: asked', () => {
    const o = gone(diaper(3, A, T0));
    const [c1, c2] = [gone(diaper(4, A, T0)), gone(diaper(5, A, T0))];
    // the original is marked, so its deleted copies are asked about
    expect(briefs([o, c1, c2], answers(kBack(o, c1), kBack(o, c2), kGone(o)))).toEqual([asked('gone', c1, c2)]);
  });
  test('D-12.11 both have pair:two: asked as kept as two, not as both gone', () => {
    expect(briefs([x, y], answers(kTwo(x, y)))).toEqual([asked('two', x, y)]);
  });
  test('D-12.11 both have pair:gone: not asked', () => {
    expect(briefs([x, y], answers(kGone(x), kGone(y)))).toEqual([]);
  });
  test('D-12.11 only one has pair:gone: still asked', () => {
    expect(briefs([x, y], answers(kGone(x)))).toEqual([asked('gone', x, y)]);
  });
  test('D-12.11 a live entry that replaced one of them accounts for both', () => {
    const z = diaper(3, C, T0 + MIN);
    expect(briefs([x, y, z], answers(kOne(x, z)))).toEqual([]);
  });
  test('D-12.11 a live look-alike that no parent chose does not account for them', () => {
    const z = diaper(3, C, T0 + MIN);
    expect(briefs([x, y, z])).toEqual([asked('gone', x, y)]);
  });
  test('D-12.11 a live entry with pair:two with one of them does not account for them', () => {
    const z = diaper(3, C, T0 + MIN);
    const got = briefs([x, y, z], answers(kOne(x, z), kTwo(y, z)));
    expect(got.length).toBeGreaterThan(0);
    expect(got.flatMap((q) => q[1])).toContain(id(y));
  });
  test.each([
    ['the first', x],
    ['the second', y],
  ])('D-12.11 a live copy of %s answers the question', (_n, original) => {
    const copy = diaper(9, original.createdBy as string, original.start as number);
    expect(briefs([x, y, copy], answers(kBack(original, copy)))).toEqual([]);
  });
  test('D-12.11 a deleted copy is not asked about while its original has no pair:gone', () => {
    const copy = gone(diaper(9, A, T0));
    const got = briefs([x, y, copy], answers(kBack(x, copy)));
    expect(got).toEqual([asked('gone', x, y)]);
  });
  test('D-12.11 F-04 running entries are never asked about', () => {
    const running = gone({ ...sleep(3, A, T0, T0 + HOUR), end: null, endZone: null, running: 1 });
    expect(briefs([running, gone(sleep(4, B, T0, T0 + HOUR))])).toEqual([]);
  });

  test('D-12.11 kept as two, one deleted: asked', () => {
    const live = diaper(2, B, T0);
    expect(briefs([x, live], answers(kTwo(x, live)))).toEqual([asked('two', x, live)]);
  });
  test('D-12.11 kept as two, the deleted one has pair:gone: not asked', () => {
    const live = diaper(2, B, T0);
    expect(briefs([x, live], answers(kTwo(x, live), kGone(x)))).toEqual([]);
  });
  test('D-12.11 kept as two, the other entry is not on this phone: the deleted one is shown alone', () => {
    const got = find([x], answers(kTwo(x, y)));
    expect(got.map((q) => [q.ask, q.a.entry.id, q.b])).toEqual([['two', id(x), null]]);
  });
  test('D-12.11 kept as two is found when the two no longer look alike', () => {
    const moved = diaper(2, B, T0 + 5 * HOUR);
    expect(briefs([x, moved], answers(kTwo(x, moved)))).toEqual([asked('two', x, moved)]);
  });

  const kept = diaper(2, B, T0 + 3 * HOUR);
  test('D-12.11 replaced, but the two differ now: asked', () => {
    expect(briefs([x, kept], answers(kOne(x, kept)))).toEqual([asked('changed', x, kept)]);
  });
  test('D-12.11 replaced, changed, and pair:gone: not asked', () => {
    expect(briefs([x, kept], answers(kOne(x, kept), kGone(x)))).toEqual([]);
  });
  test('D-12.11 replaced and still alike: not asked', () => {
    const same = diaper(2, B, T0);
    expect(briefs([x, same], answers(kOne(x, same)))).toEqual([]);
  });
  test('D-12.11 replaced, changed, but a live copy answers it', () => {
    const copy = diaper(9, A, T0);
    expect(briefs([x, kept, copy], answers(kOne(x, kept), kBack(x, copy)))).toEqual([]);
  });
});

describe('D-12 breast feeds with no length logged (#318)', () => {
  const empty = (n: number, by: string, at: number, side = 'left') => breast(n, by, at, at, side);
  const bothSides = (n: number, by: string, at: number) =>
    breast(n, by, at, at, 'left', {
      details: { method: 'breast', segments: ['left', 'right'].map((side) => ({ side, start: at, startZone: NY, end: at, endZone: NY })) },
    });

  test('D-12 F-03 two without a length: starts 10 minutes apart are alike, 1 ms more is not', () => {
    expect(alike(empty(1, A, T0), empty(2, B, T0))).toBe(true);
    expect(alike(empty(1, A, T0), empty(2, B, T0 + SAME_TIME_MS))).toBe(true);
    expect(alike(empty(1, A, T0), empty(2, B, T0 + SAME_TIME_MS + 1))).toBe(false);
  });
  test('D-12 F-03 one without a length: the starts decide, not the overlap', () => {
    const long = breast(1, A, T0, T0 + HOUR);
    expect(alike(long, empty(2, B, T0 - SAME_TIME_MS))).toBe(true);
    expect(alike(long, empty(2, B, T0 + SAME_TIME_MS))).toBe(true);
    expect(alike(long, empty(2, B, T0 + SAME_TIME_MS + 1))).toBe(false); // inside the long feed, but 10 min late
  });
  test('D-12 F-03 one side in common is needed', () => {
    expect(alike(empty(1, A, T0, 'left'), empty(2, B, T0 + 3 * MIN, 'right'))).toBe(false);
    expect(alike(breast(1, A, T0, T0 + HOUR, 'left'), empty(2, B, T0, 'right'))).toBe(false);
    expect(alike(bothSides(1, A, T0), empty(2, B, T0 + 3 * MIN, 'right'))).toBe(true);
    expect(alike(bothSides(1, A, T0), bothSides(2, B, T0 + 3 * MIN))).toBe(true);
  });
  // Holds before the feature.
  test('D-12 two feeds with a length are still compared by overlap, not by their starts', () => {
    expect(alike(breast(1, A, T0, T0 + 3 * MIN), breast(2, B, T0 + 5 * MIN, T0 + 8 * MIN))).toBe(false);
  });
  test('D-12 D-10 across home midnight and two zones only the instants count', () => {
    const late = Date.parse('2027-01-15T04:55:00Z'); // 11:55 PM in New York
    const chicago = breast(2, B, late + 10 * MIN, late + 10 * MIN, 'left', {
      startZone: CHI,
      endZone: CHI,
      details: { method: 'breast', segments: [{ side: 'left', start: late + 10 * MIN, startZone: CHI, end: late + 10 * MIN, endZone: CHI }] },
    });
    expect(alike(empty(1, A, late), chicago)).toBe(true);
  });
  test('D-12 F-03 the same feed from two phones is asked about as "Logged twice?"; left then right is no question', () => {
    expect(briefs([empty(1, A, T0), empty(2, B, T0 + 2 * MIN)])).toHaveLength(1);
    expect(find([empty(1, A, T0), empty(2, B, T0 + 2 * MIN)])[0]!.ask).toBe('twice');
    expect(find([empty(1, A, T0, 'left'), empty(2, B, T0 + 4 * MIN, 'right')])).toEqual([]);
  });
  test('D-12 N-10 5,000 feeds without a length at one time: still at most 20 comparisons for each', () => {
    const list = Array.from({ length: 5_000 }, (_, i) => shown(empty(i + 1, i % 2 ? A : B, T0)));
    let compared = 0;
    const found = findQuestions(list, answers(), { onCompare: () => void (compared += 1) });
    expect(found.length).toBeGreaterThan(0);
    expect(compared).toBeLessThanOrEqual(20 * 5_000);
  }, 60_000);
});
