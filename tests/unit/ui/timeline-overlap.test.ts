// #93 (timeline design 5.8): overlappingSleepIds(rows, nowMs) and RowVm.overlapsSleep. Cases F-11.32 to F-11.39.
// Hand-calculated: intervals are [start, end), a running sleep ends at now; touching ends do not overlap.
import { describe, expect, test } from 'vitest';
import { buildTimelineVm, overlappingSleepIds } from '../../../src/ui/view/timeline-vm';
import { buildDiaper, buildRunningSleep, buildSleep, DEVICE_ID, HOUR, NOW, NY } from '../../fixtures/builders';
import { eid } from '../../fixtures/export-builders';

const at = (h: number) => Date.UTC(2027, 0, 15, 12, Math.round(h * 60)); // 12:00Z on 15 Jan + h hours (minutes, so fractions survive)
const sl = (n: number, s: number, e: number, over: Record<string, unknown> = {}) => buildSleep({ id: eid(n), start: at(s), end: at(e), ...over } as never);
const ids = (rows: unknown[], now = NOW) => [...overlappingSleepIds(rows as never, now)].sort();

describe('#93 overlapping sleeps', () => {
  test('F-11.32 two overlapping sleeps (0-2h and 1-3h) are both flagged', () => {
    expect(ids([sl(1, 0, 2), sl(2, 1, 3)])).toEqual([eid(1), eid(2)].sort());
  });

  test('F-11.33 touching ends (0-2h and 2-4h) do not overlap', () => {
    expect(ids([sl(1, 0, 2), sl(2, 2, 4)])).toEqual([]);
  });

  test('F-11.34 three sleeps 0-2h, 1-4h, 3-5h: the middle one overlaps both; the outer two overlap only it; all flagged. 0-1h, 2-3h, 1.5-2.5h flags only the middle-connected', () => {
    expect(ids([sl(1, 0, 2), sl(2, 1, 4), sl(3, 3, 5)])).toEqual([eid(1), eid(2), eid(3)].sort());
    // 0-1h and 3-4h are clear of each other; only 0.5-3.5h touches both
    expect(ids([sl(1, 0, 1), sl(2, 0.5, 3.5), sl(3, 3, 4)])).toEqual([eid(1), eid(2), eid(3)].sort());
    // a sleep clear of the others stays unflagged
    expect(ids([sl(1, 0, 1), sl(2, 0.5, 2), sl(3, 5, 6)])).toEqual([eid(1), eid(2)].sort());
  });

  test('F-11.35 a running sleep ends at now: it overlaps a finished sleep that ends after its start, not one that ended before', () => {
    const running = buildRunningSleep({ id: eid(1), start: NOW - 2 * HOUR }); // [now-2h, now)
    const inside = buildSleep({ id: eid(2), start: NOW - 3 * HOUR, end: NOW - HOUR, details: { type: 'nap', rating: null, settleMinutes: null } });
    const before = buildSleep({ id: eid(3), start: NOW - 6 * HOUR, end: NOW - 4 * HOUR }); // ended before running started and before inside started
    expect(ids([running, inside, before])).toEqual([eid(1), eid(2)].sort());
  });

  test('F-11.36 a deleted sleep never counts, and a sleep is not flagged by it', () => {
    expect(ids([sl(1, 0, 2), sl(2, 1, 3, { deleted: 1 })])).toEqual([]);
  });

  test('F-11.37 non-sleep entries are ignored and never flagged; nap against night counts; identical times overlap', () => {
    const diaper = buildDiaper({ id: eid(9), start: at(1) });
    expect(ids([sl(1, 0, 2), diaper])).toEqual([]);
    const nap = sl(1, 0, 2, { details: { type: 'nap', rating: null, settleMinutes: null } });
    const night = sl(2, 1, 3, { details: { type: 'night', rating: 3, settleMinutes: null } });
    expect(ids([nap, night])).toEqual([eid(1), eid(2)].sort());
    expect(ids([sl(1, 0, 2), sl(2, 0, 2)])).toEqual([eid(1), eid(2)].sort());
  });

  test('F-11.38 TZ: a pair across the 14 Mar 2027 spring-forward night overlaps by real elapsed time', () => {
    // 2:00 AM EST jumps to 3:00 AM EDT at 07:00Z. A = 03:00Z-09:00Z, B = 08:00Z-11:00Z overlap (08:00-09:00Z); C = 09:00Z-12:00Z touches A.
    const z = (h: number) => Date.UTC(2027, 2, 14, h, 0);
    const a = buildSleep({ id: eid(1), start: z(3), end: z(9), startZone: NY, endZone: NY });
    const b = buildSleep({ id: eid(2), start: z(8), end: z(11), startZone: NY, endZone: NY });
    const c = buildSleep({ id: eid(3), start: z(11), end: z(12), startZone: NY, endZone: NY });
    expect(ids([a, b, c], z(20))).toEqual([eid(1), eid(2)].sort());
  });

  test('F-11.39 rowVm: overlapsSleep is true on both overlapping sleep rows and false on a separate sleep and a diaper', () => {
    const day = { day: '2027-01-15', homeZone: NY, now: NOW, deviceId: DEVICE_ID, names: new Map(), filter: 'all' };
    const entries = [
      buildSleep({ id: eid(1), start: Date.UTC(2027, 0, 15, 15), end: Date.UTC(2027, 0, 15, 17) }),
      buildSleep({ id: eid(2), start: Date.UTC(2027, 0, 15, 16), end: Date.UTC(2027, 0, 15, 18) }),
      buildSleep({ id: eid(3), start: Date.UTC(2027, 0, 15, 20), end: Date.UTC(2027, 0, 15, 21) }),
      buildDiaper({ id: eid(4), start: Date.UTC(2027, 0, 15, 16, 30) }),
    ];
    const vm = buildTimelineVm({ ...day, data: { entries, damaged: [], moreDamaged: false } } as never);
    const flag = (n: number) => vm.rows.find((r) => r.id === eid(n))!.overlapsSleep;
    expect([flag(1), flag(2), flag(3), flag(4)]).toEqual([true, true, false, false]);
  });
});
