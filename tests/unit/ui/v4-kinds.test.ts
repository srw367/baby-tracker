// #156b, outings-and-growth.md 7.4: every place in the UI's pure code that names kinds by hand. Forgetting the new kinds
// there is silent (the compiler says nothing), so each place has its own test here. Row and card texts are those of
// 7.1, 9.1 and 9.2. The forms and the Home buttons are #156c and #157. Synthetic data only.
import { describe, expect, test } from 'vitest';
import type { Entry } from '../../../src/domain/types';
import type { Route } from '../../../src/ui/context';
import { formatRoute, parseRoute } from '../../../src/ui/router';
import { editBlock } from '../../../src/ui/view/entry-form-vm';
import { issueText } from '../../../src/ui/view/issue-text';
import { buildTimelineVm, damagedRowVm, rowVm } from '../../../src/ui/view/timeline-vm';
import { buildTimerCard, isUsableTimer } from '../../../src/ui/view/timer-vm';
import { DEVICE_ID, HOUR, MIN, NOW, NY, eid, fDiaper, fSleep, type Rec } from '../../fixtures/export-builders';
import { fGrowth, fOuting, fRunningOuting } from '../../fixtures/growth-outing';

const entry = (r: Rec) => r as unknown as Entry;
const ctx = { day: '2027-01-15', homeZone: NY, now: NOW, deviceId: DEVICE_ID, names: new Map<string, string>(), units: 'us' as const };
const row = (r: Rec, units: 'us' | 'metric' = 'us') => rowVm(entry(r), { ...ctx, units });
const ID = eid(1);
const lb = (value: number) => ({ weight: { value, unit: 'lb' }, height: null });

describe('F-11 the router knows the new kinds', () => {
  test.each([
    ['#/log/growth', { name: 'log', kind: 'growth' }],
    [`#/log/growth/${ID}`, { name: 'log', kind: 'growth', id: ID }],
    ['#/log/outing', { name: 'log', kind: 'outing' }],
    [`#/log/outing/${ID}`, { name: 'log', kind: 'outing', id: ID }],
    ['#/log/outing/past', { name: 'log', kind: 'outing', variant: 'past' }],
  ])('F-11 %s opens its own route, and formats back', (hash, route) => {
    expect(parseRoute(hash)).toEqual(route);
    expect(formatRoute(route as unknown as Route)).toBe(hash);
  });

  test('F-11 control: a variant the new kinds do not have opens Home', () => {
    for (const hash of ['#/log/growth/past', '#/log/growth/bottle', '#/log/outing/bottle']) {
      expect(parseRoute(hash)).toEqual({ name: 'home' });
    }
  });
});

describe('F-07 an edit screen accepts its own kind', () => {
  test.each([
    ['growth', fGrowth(1), 'outing'],
    ['outing', fOuting(1), 'sleep'],
  ] as const)('F-07 a %s entry can be edited on its own route and no other', (kind, rec, other) => {
    expect(editBlock(entry(rec), kind as never)).toBe('ok');
    expect(editBlock(entry(rec), other as never)).toBe('wrong-kind');
    expect(editBlock(entry({ ...rec, details: {} }), kind as never)).toBe('unreadable');
  });
});

describe('F-14.7 the running timer card', () => {
  test.each([
    ['walk', 'Walk'],
    ['outing', 'Outing'],
  ])('F-14.7 a running outing of type %s is titled %s, not a feed', (type, title) => {
    const e = entry(fRunningOuting(1, type));
    expect(isUsableTimer(e)).toBe(true);
    expect(buildTimerCard(e, NOW)).toStrictEqual({ id: ID, kind: 'outing', title, elapsedMs: 30 * MIN, overLimit: false });
  });

  test('F-14.7 after 24 h the card asks for the end time', () => {
    const e = entry(fRunningOuting(1, 'walk', { start: NOW - 24 * HOUR - 1 }));
    expect(buildTimerCard(e, NOW)).toMatchObject({ title: 'Walk', overLimit: true });
  });
});

describe('F-11.50 growth rows on the Timeline', () => {
  test('F-11.50 weight and height: its own group and route, and no sleep wording', () => {
    expect(row(fGrowth(1))).toStrictEqual({
      id: ID,
      route: { name: 'log', kind: 'growth', id: ID },
      group: 'growth',
      time: '9:50 PM',
      title: 'Growth \u00b7 12 lb 8 oz \u00b7 23.5 in',
      details: ['This phone'],
      comment: null,
      running: false,
      overlapsSleep: false,
    });
  });

  test('F-11.50 only what was measured is shown', () => {
    expect(row(fGrowth(1, { height: null })).title).toBe('Growth \u00b7 12 lb 8 oz');
    expect(row(fGrowth(1, { weight: null })).title).toBe('Growth \u00b7 23.5 in');
  });

  test('F-11.50 tenths of an ounce are shown, and there is never "16 oz"', () => {
    // 12.53125 lb = 12 lb 8.5 oz. 12.999 lb * 160 = 2079.84, which rounds to 2080 tenths = 13 lb.
    expect(row(fGrowth(1, lb(12.53125))).title).toBe('Growth \u00b7 12 lb 8.5 oz');
    const title = row(fGrowth(1, lb(12.999))).title;
    expect(title).toContain('13 lb');
    expect(title).not.toContain('16 oz');
  });

  test('F-11.50 the place and the comment are shown as on other rows', () => {
    const r = row(fGrowth(1, {}, { location: { placeId: null, name: 'Sample clinic' }, comment: 'at the visit' }));
    expect(r.details).toEqual([{ user: 'Sample clinic' }, 'This phone']);
    expect(r.comment).toBe('at the visit');
  });
});

describe('F-13.20 weight and height follow the Settings unit', () => {
  const METRIC = { weight: { value: 5.5, unit: 'kg' }, height: { value: 63.5, unit: 'cm' } };

  test('F-13.20 a kg and cm entry: as stored in metric, and converted in US units, with the record unchanged', () => {
    const rec = fGrowth(1, METRIC);
    const metric = row(rec, 'metric').title;
    expect(metric).toContain('5.5 kg');
    expect(metric).toContain('63.5 cm');
    // 5.5 / 0.45359237 = 12.1254 lb = 1940 tenths of an ounce = 12 lb 2 oz. 63.5 cm / 2.54 = 25 in.
    expect(row(rec, 'us').title).toBe('Growth \u00b7 12 lb 2 oz \u00b7 25 in');
    expect(rec.details).toStrictEqual(METRIC);
  });

  test('F-13.20 an lb and in entry shows kg and cm in metric', () => {
    const title = row(fGrowth(1), 'metric').title;
    expect(title).toMatch(/^Growth \u00b7 [\d.]+ kg \u00b7 [\d.]+ cm$/);
  });
});

describe('F-10.11 no screen text shows NaN or Infinity', () => {
  test.each([
    ['1.7e308 lb', { value: 1.7e308, unit: 'lb' }],
    ['5e307 kg', { value: 5e307, unit: 'kg' }],
    ['NaN', { value: Number.NaN, unit: 'lb' }],
    ['Infinity', { value: Number.POSITIVE_INFINITY, unit: 'kg' }],
    ['-Infinity', { value: Number.NEGATIVE_INFINITY, unit: 'lb' }],
  ])('F-10.11 a weight of %s is left out, and the height still shows', (_label, weight) => {
    for (const units of ['us', 'metric'] as const) {
      const title = row(fGrowth(1, { weight }), units).title;
      expect(title).not.toMatch(/NaN|Infinity/);
      expect(title).not.toMatch(/\b(lb|oz|kg)\b/);
      expect(title).toMatch(units === 'us' ? /^Growth \u00b7 23\.5 in$/ : /^Growth \u00b7 [\d.]+ cm$/);
    }
  });

  test.each([
    ['1.7e308 in', { value: 1.7e308, unit: 'in' }],
    ['NaN', { value: Number.NaN, unit: 'cm' }],
    ['Infinity', { value: Number.POSITIVE_INFINITY, unit: 'in' }],
  ])('F-10.11 a height of %s is left out, and the weight still shows', (_label, height) => {
    for (const units of ['us', 'metric'] as const) {
      const title = row(fGrowth(1, { height }), units).title;
      expect(title).not.toMatch(/NaN|Infinity/);
      expect(title).not.toMatch(/\b(in|cm)\b/);
      expect(title).toMatch(units === 'us' ? /^Growth \u00b7 12 lb 8 oz$/ : /^Growth \u00b7 [\d.]+ kg$/);
    }
  });
});

describe('F-14 outing rows on the Timeline', () => {
  test.each([
    ['walk', 45, 'Walk \u00b7 45m'],
    ['outing', 65, 'Outing \u00b7 1h 5m'],
  ])('F-11 a stopped %s of %i minutes is its own row, not a nap', (type, minutes, title) => {
    const start = NOW - 2 * HOUR;
    const r = row(fOuting(1, type, { start, end: start + minutes * MIN }));
    expect(r).toMatchObject({ group: 'outing', title, route: { name: 'log', kind: 'outing', id: ID }, details: ['This phone'] });
    expect(r.time).toBe(minutes === 45 ? '8:00 PM \u2013 8:45 PM' : '8:00 PM \u2013 9:05 PM');
  });

  test('F-11 a running walk says so and how long', () => {
    const r = row(fRunningOuting(1, 'walk', { location: { placeId: null, name: 'Sample park' } }));
    expect(r).toMatchObject({ group: 'outing', title: 'Walk \u00b7 running', running: true });
    expect(r.details).toEqual(['30m so far', { user: 'Sample park' }, 'This phone']);
  });
});

describe('F-11.51 filter chips and rows for the new kinds', () => {
  const vm = (entries: Rec[], filter = 'all') =>
    buildTimelineVm({
      day: '2027-01-15', homeZone: NY, now: NOW, deviceId: DEVICE_ID, names: new Map(),
      data: { entries: entries.map(entry), damaged: [], moreDamaged: false }, filter: filter as never,
    });
  const chips = (entries: Rec[], filter?: string) => vm(entries, filter).chips.map((c) => `${c.filter}:${c.label}${c.pressed ? '*' : ''}`);
  const BASE = ['all:All*', 'feeds:Feeds', 'sleep:Sleep', 'diapers:Diapers'];

  test('F-11.51 control: a day with only sleep and diapers has no Outings or Growth chip', () => {
    expect(chips([fSleep(1), fDiaper(2)])).toEqual(BASE);
    expect(chips([])).toEqual(BASE);
  });

  test('F-11.51 a day with growth or an outing has its chip, and only that one', () => {
    expect(chips([fGrowth(1)])).toEqual([...BASE, 'growth:Growth']);
    expect(chips([fOuting(1)])).toEqual([...BASE, 'outing:Outings']);
  });

  test.each([
    ['outing', 'Outings'],
    ['growth', 'Growth'],
  ])('F-11.51 a chosen %s chip stays on a day without that kind', (filter, label) => {
    expect(chips([fDiaper(1)], filter)).toContain(`${filter}:${label}*`);
  });

  test('F-11.51 each filter shows only its own rows', () => {
    const all = [fSleep(1), fDiaper(2), fGrowth(3), fOuting(4)];
    expect(vm(all, 'growth').rows.map((r) => r.id)).toEqual([eid(3)]);
    expect(vm(all, 'outing').rows.map((r) => r.id)).toEqual([eid(4)]);
    expect(vm(all, 'sleep').rows.map((r) => r.id)).toEqual([eid(1)]);
  });

  test('F-14.6 control: an outing over a nap flags neither as overlapping', () => {
    const rows = vm([fSleep(1), fOuting(2, 'walk', { start: Date.UTC(2027, 0, 16, 0, 30) })]).rows;
    expect(rows.map((r) => r.overlapsSleep)).toEqual([false, false]);
  });
});

describe('F-14.8 damaged rows of the new kinds', () => {
  const damaged = (rec: Rec) => damagedRowVm({ id: String(rec.id), raw: rec, usableStart: rec.start as number }, NY, NOW, NY);

  test('F-14.8 a damaged running outing has its kind word and can be stopped or deleted', () => {
    // Running with an end: Stop writes a new end and makes it readable.
    const vm = damaged(fRunningOuting(1, 'outing', { end: NOW - MIN, endZone: NY }));
    expect(vm).toMatchObject({ kindWord: 'Outing', canStop: true, canDelete: true });
  });

  test('F-14.8 a damaged outing that a stop cannot mend offers only Delete', () => {
    expect(damaged(fRunningOuting(1, 'outing', { details: { type: 'x' } }))).toMatchObject({ kindWord: 'Outing', canStop: false, canDelete: true });
  });

  test('F-14.8 a damaged growth entry has its kind word and no Stop', () => {
    expect(damaged(fGrowth(1, { weight: null, height: null }))).toMatchObject({ kindWord: 'Growth', canStop: false, canDelete: true });
  });
});

describe('F-14.10 refusal texts name the outing', () => {
  const t = (field: string, code: string, kind?: string) => issueText({ field, code }, { kind: kind as never });

  test('F-14.10 a missing start and a missing type on an outing', () => {
    expect(t('start', 'required', 'outing')).toBe('Set when the outing started.');
    expect(t('details.type', 'bad-value', 'outing')).toBe('Choose outing or walk.');
  });

  test('F-14.10 control: the sleep texts do not change', () => {
    for (const kind of [undefined, 'sleep']) {
      expect(t('start', 'required', kind)).toBe('Set when the sleep started.');
      expect(t('details.type', 'bad-value', kind)).toBe('Choose nap or night.');
    }
  });
});
