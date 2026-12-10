import { describe, it, expect } from 'vitest';
import { buildHomeVm } from '../../../src/ui/view/home-vm';
import { buildRunningSleep, NOW, S0, HOUR, NY } from '../../fixtures/builders';

// buildHomeVm's exact shape is not in the design; these tests fix a minimal one (see report).
describe('N-04.5 / F-04 home view model', () => {
  it('N-04.5 empty state: four quick-log buttons in Feed, Solids, Sleep, Diaper order and no timers', () => {
    const vm = buildHomeVm({ now: NOW, homeZone: NY, running: [] });
    expect(vm.quick.map((q: { kind: string }) => q.kind)).toEqual(['feed', 'solids', 'sleep', 'diaper']);
    expect(vm.timers).toEqual([]);
  });
  it('F-04 a running sleep started 1 h before now shows 3,600,000 ms elapsed', () => {
    const s = buildRunningSleep({ start: S0 });
    const vm = buildHomeVm({ now: S0 + HOUR, homeZone: NY, running: [s] });
    expect(vm.timers).toHaveLength(1);
    expect(vm.timers[0]).toMatchObject({ id: s.id, kind: 'sleep', elapsedMs: 3_600_000 });
  });
  it('F-04 elapsed grows with now and is never negative (clock behind start)', () => {
    const s = buildRunningSleep({ start: S0 });
    expect(buildHomeVm({ now: S0 + 2 * HOUR, homeZone: NY, running: [s] }).timers[0]!.elapsedMs).toBe(7_200_000);
    expect(buildHomeVm({ now: S0 - 5000, homeZone: NY, running: [s] }).timers[0]!.elapsedMs).toBe(0);
  });
  it('N-04.5 the day is the local calendar day in the zone (2027-01-16 03:00Z is Jan 15 in New York)', () => {
    expect(buildHomeVm({ now: NOW, homeZone: NY, running: [] }).dayKey).toBe('2027-01-15');
  });
});
