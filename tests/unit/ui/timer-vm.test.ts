// #7 Home timer card view model (design entry-logging-ui 6.5, 10): F-04.12, plus the D-10 / TZ-02 / TZ-04
// breast-feed variants at view-model level: elapsed time and per-side time come from stored UTC only.
// buildTimerCard(e: Entry, now: UtcMs): TimerCardVm is the signature in design 6.5 (src/ui/view/timer-vm.ts).
//
// Hand-calculated fixtures (EST = UTC-5, EDT = UTC-4, CST = UTC-6):
//   S0 = 2027-01-16T02:00Z = 9:00 PM EST.
//   Spring forward 2027-03-14: 02:00 EST -> 03:00 EDT at 07:00Z.
//   Fall back      2027-11-07: 02:00 EDT -> 01:00 EST at 06:00Z.
import { describe, expect, test } from 'vitest';
import { buildTimerCard } from '../../../src/ui/view/timer-vm';
import { buildRunningBreast, buildRunningSleep, CHI, feedFromSegments, HOUR, MIN, NY, S0, seg } from '../../fixtures/builders';

const iso = (s: string) => Date.parse(s);

describe('F-04.12 buildTimerCard for a running breast feed', () => {
  // buildRunningBreast: Left 9:00-9:12 PM closed, Right open since 9:15 PM. Now 9:25 PM.
  //   total elapsed since the first segment = 25 min = 1,500,000 ms
  //   left = 12 min = 720,000; right = 25 - 15 = 10 min = 600,000 (open segment to now)
  const now = S0 + 25 * MIN;
  const e = buildRunningBreast();

  test('F-04.12 title "Breast · Right", total elapsed, per-side ms with the open segment to now, "Switch to Left"', () => {
    const vm = buildTimerCard(e, now);
    expect(vm).toMatchObject({
      id: e.id,
      kind: 'feed',
      title: 'Breast · Right',
      elapsedMs: 1_500_000,
      sides: { left: 720_000, right: 600_000, current: 'right' },
      switchLabel: 'Switch to Left',
      overLimit: false,
    });
  });
  test('F-04.12 the open segment keeps growing with now: 1 minute later right is 11 min and total 26 min', () => {
    const vm = buildTimerCard(e, now + MIN);
    expect(vm.elapsedMs).toBe(1_560_000);
    expect(vm.sides).toEqual({ left: 720_000, right: 660_000, current: 'right' });
  });
  test('F-04.12 a feed that has only one open left segment: "Breast · Left", right 0, "Switch to Right"', () => {
    const left = feedFromSegments([seg('left', S0, null)]);
    const vm = buildTimerCard(left, S0 + 7 * MIN);
    expect(vm).toMatchObject({
      title: 'Breast · Left',
      elapsedMs: 420_000,
      sides: { left: 420_000, right: 0, current: 'left' },
      switchLabel: 'Switch to Right',
    });
  });
  test('F-04.12 two segments on the same side add up (L 5 min, R 3 min, L open 4 min: left 9, right 3)', () => {
    const f = feedFromSegments([seg('left', S0, S0 + 5 * MIN), seg('right', S0 + 5 * MIN, S0 + 8 * MIN), seg('left', S0 + 8 * MIN, null)]);
    expect(buildTimerCard(f, S0 + 12 * MIN).sides).toEqual({ left: 9 * MIN, right: 3 * MIN, current: 'left' });
  });
  test('F-04.12 a clock behind the start never gives a negative time', () => {
    const left = feedFromSegments([seg('left', S0, null)]);
    const vm = buildTimerCard(left, S0 - 5000);
    expect(vm.elapsedMs).toBe(0);
    expect(vm.sides!.left).toBe(0);
  });
  test('F-04.12 overLimit: exactly 24 h is not over, 24 h + 1 ms is', () => {
    const left = feedFromSegments([seg('left', S0, null)]);
    expect(buildTimerCard(left, S0 + 24 * HOUR).overLimit).toBe(false);
    expect(buildTimerCard(left, S0 + 24 * HOUR + 1).overLimit).toBe(true);
  });
  test('F-04.12 a stopped feed handed to the card does not throw (a stale Home list never crashes the screen)', () => {
    expect(() => buildTimerCard(feedFromSegments([seg('left', S0, S0 + 5 * MIN)]), S0 + 10 * MIN)).not.toThrow(); // never crashes the Home screen
  });
});

describe('D-10.7 elapsed and side times come from UTC, not wall-clock readings', () => {
  test('TZ-02 breast variant: Left starts in New York (02:00Z), the phone moves to Chicago, Right starts 03:00Z; at 03:30Z total 90 min, left 60, right 30', () => {
    const f = feedFromSegments([
      seg('left', iso('2027-01-16T02:00:00Z'), iso('2027-01-16T03:00:00Z'), NY, CHI),
      seg('right', iso('2027-01-16T03:00:00Z'), null, CHI, null),
    ]);
    const vm = buildTimerCard(f, iso('2027-01-16T03:30:00Z'));
    expect(vm.elapsedMs).toBe(90 * MIN);
    expect(vm.sides).toEqual({ left: 60 * MIN, right: 30 * MIN, current: 'right' });
  });

  test('TZ-04 spring forward mid-feed: start 06:30Z (1:30 AM EST), Switch 07:10Z (3:10 AM EDT), now 07:40Z (3:40 AM EDT): total 70 min, left 40, right 30 (wall clock would say 130)', () => {
    const f = feedFromSegments([
      seg('left', iso('2027-03-14T06:30:00Z'), iso('2027-03-14T07:10:00Z')),
      seg('right', iso('2027-03-14T07:10:00Z'), null),
    ]);
    const vm = buildTimerCard(f, iso('2027-03-14T07:40:00Z'));
    expect(vm.elapsedMs).toBe(70 * MIN);
    expect(vm.sides).toEqual({ left: 40 * MIN, right: 30 * MIN, current: 'right' });
  });

  test('TZ-04 fall back mid-feed: start 05:30Z (1:30 AM EDT), Switch 06:10Z (1:10 AM EST), now 06:40Z (1:40 AM EST): total 70 min, left 40, right 30 (wall clock would say 10)', () => {
    const f = feedFromSegments([
      seg('left', iso('2027-11-07T05:30:00Z'), iso('2027-11-07T06:10:00Z')),
      seg('right', iso('2027-11-07T06:10:00Z'), null),
    ]);
    const vm = buildTimerCard(f, iso('2027-11-07T06:40:00Z'));
    expect(vm.elapsedMs).toBe(70 * MIN);
    expect(vm.sides).toEqual({ left: 40 * MIN, right: 30 * MIN, current: 'right' });
  });

  test('TZ-04 a night feed that straddles the fall-back hour and never switches: 05:50Z to 06:50Z is 60 min, not 0', () => {
    const f = feedFromSegments([seg('left', iso('2027-11-07T05:50:00Z'), null)]); // 1:50 AM EDT
    const vm = buildTimerCard(f, iso('2027-11-07T06:50:00Z')); // 1:50 AM EST, same wall clock reading
    expect(vm.elapsedMs).toBe(60 * MIN);
    expect(vm.sides!.left).toBe(60 * MIN);
  });
});

describe('F-04.12 a running sleep still builds a card (shared Home card)', () => {
  test('F-04.12 kind sleep: elapsed from start, no sides, no switch label', () => {
    const s = buildRunningSleep({ start: S0 });
    const vm = buildTimerCard(s, S0 + HOUR);
    expect(vm).toMatchObject({ id: s.id, kind: 'sleep', elapsedMs: HOUR, overLimit: false });
    expect(vm.sides).toBeUndefined();
    expect(vm.switchLabel).toBeUndefined();
  });
});
