// #87 part B / F-22 catch-up across time zones and daylight saving (docs/design/catch-up.md 4.1, 4.3, 10.3). Cases F-22.31 to F-22.33.
// (F-22.34, the zone change at Save, is in tests/unit/ui/catch-up-flow.test.ts because it needs the flow.)
// Uses the view-model signatures pinned in tests/unit/ui/catch-up-vm.test.ts. Runs under any host TZ (npm run test:tz).
// Hand-calculated (UTC offsets): New York EST -5 / EDT -4; Chicago CST -6.
import { describe, expect, test } from 'vitest';
import type { Entry } from '../../../src/domain/types';
import { dayKeyOf } from '../../../src/time/days';
import { needsLocalTime } from '../../../src/time/format';
import { checkCatchUp, commitStart, endAt, startAt } from '../../../src/ui/view/catch-up-vm';
import { localDay, previousDay } from '../../../src/ui/view/time-vm';
import { CHI, HOUR, NOW, NY } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

const at = (iso: string) => Date.parse(iso);
const row = (kind: string, startText: string, over: Record<string, unknown> = {}) => ({
  key: `k${startText}${kind}`,
  kind,
  startText,
  startToggle: { ampm: 'PM', explicit: false },
  endText: '',
  endToggle: { ampm: 'PM', explicit: false },
  diaperType: 'wet',
  amountText: '',
  milk: null,
  sleepType: null,
  rating: null,
  side: null,
  ...over,
});
const check = (rows: unknown[], ctx: Record<string, unknown>) => checkCatchUp(rows as never, { unit: 'us', existing: [] as Entry[], ...ctx } as never);

describe('F-22.31 a phone in Chicago with the home zone in New York', () => {
  // now = 2027-01-16T03:00Z = 9:00 PM CST Fri 15 Jan (10 PM EST). Yesterday (Chicago) = 14 Jan.
  const today = localDay(NOW, CHI);
  const yesterday = previousDay(today);
  test('F-22.31 Yesterday 11:30p resolves in Chicago: 11:30 PM CST 14 Jan = 05:30Z 15 Jan = 12:30 AM EST on the NEXT Eastern day (15 Jan)', () => {
    const r = check([row('diaper', '1130')], { day: yesterday, zone: CHI, now: NOW });
    expect(r.issues).toEqual([]);
    const start = r.plan.inputs[0]!.start!;
    expect(start).toBe(at('2027-01-15T05:30:00Z'));
    expect(dayKeyOf(start, NY)).toBe('2027-01-15');
    expect(dayKeyOf(start, CHI)).toBe('2027-01-14');
  });
  test('F-22.31 the zone note flag is true when the phone offset differs from home', () => {
    expect(needsLocalTime(NOW, CHI, NY)).toBe(true);
    expect(needsLocalTime(NOW, NY, NY)).toBe(false);
  });
  test('F-22.31 the stored startZone is Chicago (the repository stamps deps.zone())', async () => {
    const h = await openHarness({ now: NOW, zone: CHI });
    const plan = check([row('diaper', '1130')], { day: yesterday, zone: CHI, now: NOW }).plan;
    const repo = h.entries as unknown as { createBatch(i: unknown, o: unknown): Promise<unknown> };
    await repo.createBatch(plan.inputs, { expectedZone: CHI });
    const [e] = await h.db.entries.toArray();
    expect(e).toMatchObject({ startZone: CHI, start: at('2027-01-15T05:30:00Z') });
    h.db.close();
  });
});

describe('F-22.32 fall-back (Sun 1 Nov 2026, New York, 2:00 EDT -> 1:00 EST)', () => {
  const now = at('2026-11-01T17:00:00Z'); // noon EST 1 Nov
  const today = localDay(now, NY);
  const yesterday = previousDay(today);
  test('F-22.32 Yesterday sleep 9p to 6a: 9 PM EDT 31 Oct (01:00Z 1 Nov) to 6 AM EST 1 Nov (11:00Z) = 10 h by UTC', () => {
    const r = check([row('sleep', '9', { endText: '6', sleepType: 'night' })], { day: yesterday, zone: NY, now });
    expect(r.issues).toEqual([]);
    const i = r.plan.inputs[0]!;
    expect(i.start).toBe(at('2026-11-01T01:00:00Z'));
    expect(i.end).toBe(at('2026-11-01T11:00:00Z'));
    expect(i.end! - i.start!).toBe(10 * HOUR);
  });
  test('F-22.32 Today 1:30a (the overlap) takes the earlier, EDT, instant: 05:30Z', () => {
    const c = commitStart('130', { ampm: 'PM', explicit: false }, today, now, NY)!; // 1:30 PM is in the future, so the auto toggle flips to AM
    expect(c).toEqual({ wall: { hour: 1, minute: 30 }, ampm: 'AM' });
    expect(startAt(c.wall, today, NY)).toBe(at('2026-11-01T05:30:00Z'));
  });
});

describe('F-22.33 spring-forward (Sun 14 Mar 2027, New York, 2:00 EST -> 3:00 EDT)', () => {
  const now = at('2027-03-14T16:00:00Z'); // noon EDT
  const today = localDay(now, NY);
  const yesterday = previousDay(today);
  test('F-22.33 Today 2:30a is in the gap: it moves to 3:30 AM EDT (07:30Z) and the box shows 3:30 AM', () => {
    const c = commitStart('230', { ampm: 'PM', explicit: false }, today, now, NY)!; // 2:30 PM is in the future, so AM
    expect(c).toEqual({ wall: { hour: 3, minute: 30 }, ampm: 'AM' });
    expect(startAt(c.wall, today, NY)).toBe(at('2027-03-14T07:30:00Z'));
  });
  test('F-22.33 Yesterday sleep 10p to 6a: 10 PM EST 13 Mar (03:00Z) to 6 AM EDT 14 Mar (10:00Z) = 7 h by UTC', () => {
    const r = check([row('sleep', '10', { endText: '6', sleepType: 'night' })], { day: yesterday, zone: NY, now });
    expect(r.issues).toEqual([]);
    const i = r.plan.inputs[0]!;
    expect(i.start).toBe(at('2027-03-14T03:00:00Z'));
    expect(i.end).toBe(at('2027-03-14T10:00:00Z'));
    expect(i.end! - i.start!).toBe(7 * HOUR);
  });
  test('F-22.33 endAt is UTC subtraction across the gap: 10 PM start, 6 AM end', () => {
    const s = startAt({ hour: 22, minute: 0 }, yesterday, NY);
    expect(endAt({ hour: 6, minute: 0 }, s, yesterday, NY)).toEqual({ at: at('2027-03-14T10:00:00Z'), nextDay: true });
  });
});
