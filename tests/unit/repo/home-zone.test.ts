// #133 changing the home zone (D-11): it persists and re-reads every day, and no stored record changes.
import { describe, expect, test } from 'vitest';
import { summarizeNight } from '../../../src/domain/summary';
import { dayBounds, splitByDay } from '../../../src/time/days';
import { durationMs } from '../../../src/domain/time-rules';
import { listDay, openHarness } from '../../fixtures/harness';
import { HOUR, MIN, NY } from '../../fixtures/builders';

const at = (iso: string): number => Date.parse(iso);
const CHI = 'America/Chicago';
const LA = 'America/Los_Angeles';

describe('D-11 the chosen home zone', () => {
  test('D-11.11 the choice persists after a restart, whatever zone the phone is in', async () => {
    const h = await openHarness({ zone: 'Asia/Kolkata' });
    await h.settings.setHomeZone(CHI);
    const again = await h.reopen();
    expect(await again.settings.getHomeZone()).toBe(CHI);
    again.zone.current = LA; // the phone travels
    expect(await (await again.reopen()).settings.getHomeZone()).toBe(CHI);
  });

  test('D-11.2 an entry near midnight moves to the other day and back, and no stored record changes', async () => {
    const h = await openHarness({ now: at('2027-01-16T12:00:00Z') });
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: at('2027-01-16T05:30:00Z') }); // 00:30 Eastern, 11:30 PM Central
    const before = await h.db.entries.toArray();
    const ids = async (day: string) => (await listDay(h, day)).length;
    expect([await ids('2027-01-15'), await ids('2027-01-16')]).toEqual([0, 1]);
    await h.settings.setHomeZone(CHI);
    expect([await ids('2027-01-15'), await ids('2027-01-16')]).toEqual([1, 0]);
    await h.settings.setHomeZone(NY);
    expect([await ids('2027-01-15'), await ids('2027-01-16')]).toEqual([0, 1]);
    expect(await h.db.entries.toArray()).toEqual(before);
  });

  test('D-11.12 a running sleep keeps its start and duration across a change', async () => {
    const h = await openHarness({ now: at('2027-01-16T03:00:00Z') });
    await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    const before = await h.db.entries.toArray();
    h.clock.advance(90 * MIN);
    await h.settings.setHomeZone(LA);
    const [running] = await h.entries.listRunning();
    expect(h.clock.t - running!.start).toBe(90 * MIN);
    await h.entries.stopTimer(running!.id);
    const stopped = (await h.db.entries.toArray())[0]!;
    expect(stopped.start).toBe(before[0]!.start);
    expect(durationMs(stopped as never, h.clock.t)).toBe(90 * MIN);
  });

  test('D-11.13 a spring-forward night after a change is still 7 h, split without gap in the new zone', async () => {
    const h = await openHarness({ now: at('2027-03-14T14:00:00Z') });
    const start = at('2027-03-14T03:00:00Z'); // 9:00 PM CST 13 Mar
    const end = at('2027-03-14T10:00:00Z'); // 5:00 AM CDT 14 Mar
    await h.entries.create({ kind: 'sleep', details: { type: 'night', rating: null, settleMinutes: null }, start, end });
    await h.settings.setHomeZone(CHI);
    const zone = await h.settings.getHomeZone();
    const rows = await h.db.entries.toArray();
    expect(summarizeNight(rows, h.clock.t, zone)!.asleepMs).toBe(7 * HOUR);
    const parts = splitByDay({ start, end }, zone);
    expect(parts.map((p) => p.day)).toEqual(['2027-03-13', '2027-03-14']);
    expect(parts.map((p) => p.end - p.start)).toEqual([3 * HOUR, 4 * HOUR]);
    expect(dayBounds('2027-03-14', zone).end - dayBounds('2027-03-14', zone).start).toBe(23 * HOUR);
  });
});

describe('D-11 a stored home zone this phone does not know', () => {
  test('D-11 the default is used, and the stored value stays', async () => {
    const h = await openHarness();
    await h.settings.setHomeZone(CHI);
    await h.db.sharedSettings.update('homeZone', { value: 'Nowhere/Made_Up' });
    expect(await h.settings.getHomeZone()).toBe(NY);
    expect((await h.db.sharedSettings.get('homeZone'))?.value).toBe('Nowhere/Made_Up');
  });
});
