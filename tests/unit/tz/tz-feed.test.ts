// #7: breast-feed timers across a zone change (TZ-02 variant, D-10) and across a daylight saving change (TZ-04 variant).
// Through the repository with a fake clock and a fake phone zone: start, switch side, stop. These are guards on
// storage that already exists: the UI must not break them (the Playwright cases in tests/integration/feed.spec.ts
// drive the same steps through the screens).
//
// Hand-calculated instants (EST = UTC-5, EDT = UTC-4, CST = UTC-6):
//   Spring forward 2027-03-14: 02:00 EST -> 03:00 EDT at 07:00Z.
//     06:30Z = 1:30 AM EST   07:10Z = 3:10 AM EDT   07:40Z = 3:40 AM EDT
//   Fall back 2027-11-07: 02:00 EDT -> 01:00 EST at 06:00Z.
//     05:30Z = 1:30 AM EDT   06:10Z = 1:10 AM EST   06:40Z = 1:40 AM EST
//   2027-01-16: 02:00Z = 9:00 PM EST = 8:00 PM CST; 03:00Z = 10:00 PM EST = 9:00 PM CST
import { describe, expect, test } from 'vitest';
import { currentSide, durationMs, feedingMs, sideMs } from '../../../src/domain/time-rules';
import type { FeedEntry } from '../../../src/domain/types';
import { CHI, MIN, NY } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

const at = (iso: string): number => Date.parse(iso);

async function runFeed(start: string, switchAt: string, stop: string, zones: { start: string; switch: string; stop: string }) {
  const h = await openHarness({ now: at(start), zone: zones.start });
  const { entry } = await h.entries.startBreastFeed('left');
  h.clock.set(at(switchAt));
  h.zone.current = zones.switch;
  await h.entries.switchSide(entry.id);
  h.clock.set(at(stop));
  h.zone.current = zones.stop;
  await h.entries.stopTimer(entry.id);
  const stored = (await h.entries.get(entry.id)) as FeedEntry;
  return { h, stored, now: at(stop) };
}

describe('D-10.7 TZ-02 breast variant: the phone changes zone during the feed', () => {
  test('D-10.7 start 02:00Z New York, Switch 03:00Z Chicago, Stop 03:30Z Chicago: 90 min total, left 60, right 30; zones kept per segment', async () => {
    const { stored, now } = await runFeed('2027-01-16T02:00:00Z', '2027-01-16T03:00:00Z', '2027-01-16T03:30:00Z', { start: NY, switch: CHI, stop: CHI });
    expect(durationMs(stored, now)).toBe(90 * MIN);
    expect(sideMs(stored, 'left', now)).toBe(60 * MIN);
    expect(sideMs(stored, 'right', now)).toBe(30 * MIN);
    expect(feedingMs(stored, now)).toBe(90 * MIN);
    expect(stored).toMatchObject({ startZone: NY, endZone: CHI, running: 0 });
    const segs = (stored.details as { segments: Array<{ side: string; startZone: string; endZone: string }> }).segments;
    expect(segs.map((s) => [s.side, s.startZone, s.endZone])).toEqual([
      ['left', NY, CHI], // closed by the Switch tap, made in Chicago
      ['right', CHI, CHI],
    ]);
  });
  test('D-10.7 the zone change survives an app restart between Switch and Stop, and the running side is still right', async () => {
    const h = await openHarness({ now: at('2027-01-16T02:00:00Z'), zone: NY });
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.set(at('2027-01-16T03:00:00Z'));
    h.zone.current = CHI;
    await h.entries.switchSide(entry.id);
    const h2 = await h.reopen();
    h2.clock.set(at('2027-01-16T03:20:00Z'));
    const [running] = (await h2.entries.listRunning()) as FeedEntry[];
    expect(currentSide(running!)).toBe('right');
    expect(durationMs(running!, h2.clock.t)).toBe(80 * MIN);
  });
});

describe('TZ-04 breast variant: a daylight saving change during the feed', () => {
  test('TZ-04 / D-10 spring forward: 1:30 AM EST to 3:40 AM EDT is 70 min of real time (wall clock reads 130); left 40, right 30', async () => {
    const { stored, now } = await runFeed('2027-03-14T06:30:00Z', '2027-03-14T07:10:00Z', '2027-03-14T07:40:00Z', { start: NY, switch: NY, stop: NY });
    expect(durationMs(stored, now)).toBe(70 * MIN);
    expect(sideMs(stored, 'left', now)).toBe(40 * MIN);
    expect(sideMs(stored, 'right', now)).toBe(30 * MIN);
    expect(stored.end! - stored.start).toBe(70 * MIN);
  });
  test('TZ-04 / D-10 fall back: 1:30 AM EDT to 1:40 AM EST is 70 min of real time (wall clock reads 10); left 40, right 30', async () => {
    const { stored, now } = await runFeed('2027-11-07T05:30:00Z', '2027-11-07T06:10:00Z', '2027-11-07T06:40:00Z', { start: NY, switch: NY, stop: NY });
    expect(durationMs(stored, now)).toBe(70 * MIN);
    expect(sideMs(stored, 'left', now)).toBe(40 * MIN);
    expect(sideMs(stored, 'right', now)).toBe(30 * MIN);
  });
  test('TZ-04 / D-10 a one-sided feed across the fall-back hour: 1:50 AM EDT to 1:50 AM EST is 60 min, not 0', async () => {
    const h = await openHarness({ now: at('2027-11-07T05:50:00Z'), zone: NY });
    const { entry } = await h.entries.startBreastFeed('right');
    h.clock.set(at('2027-11-07T06:50:00Z'));
    await h.entries.stopTimer(entry.id);
    const stored = (await h.entries.get(entry.id)) as FeedEntry;
    expect(durationMs(stored, h.clock.t)).toBe(60 * MIN);
    expect(sideMs(stored, 'right', h.clock.t)).toBe(60 * MIN);
  });
  test('TZ-04 / D-10 a timer left running across spring forward and read after a restart: elapsed is real time', async () => {
    const h = await openHarness({ now: at('2027-03-14T06:30:00Z'), zone: NY });
    await h.entries.startBreastFeed('left');
    const h2 = await h.reopen();
    h2.clock.set(at('2027-03-14T07:40:00Z'));
    const [running] = await h2.entries.listRunning();
    expect(durationMs(running!, h2.clock.t)).toBe(70 * MIN);
  });
});
