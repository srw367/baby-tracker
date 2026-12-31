// #288 piece 3b: S-08.1 (design stats-and-charts.md 7.3). Every figure built so far for 92 days of made-up data takes
// under 200 ms in Node: a guard against a slow method, not against a slow phone. The best of 5 runs is held to it, so
// that a busy CI machine does not fail the run.
import { describe, expect, test } from 'vitest';
import { careFigures } from '../../../src/domain/stats/care';
import { statsDays } from '../../../src/domain/stats/days';
import { diaperFigures } from '../../../src/domain/stats/diapers';
import { feedFigures } from '../../../src/domain/stats/feeds';
import { patternFigures } from '../../../src/domain/stats/pattern';
import { settlingFigures } from '../../../src/domain/stats/settling';
import type { StatsData } from '../../../src/domain/stats/days';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { Entry } from '../../../src/domain/types';
import { addDays } from '../../../src/time/days';
import { sleepVm } from '../../../src/ui/view/stats/sleep-vm';
import { generateSynthetic } from '../../support/synthetic-data';

const NY = 'America/New_York';
const END = Date.UTC(2027, 0, 16, 3, 0); // Fri 15 Jan 2027, 10:00 PM EST
const DAY = 86_400_000;
const LIMIT_MS = 200;

const synthetic = generateSynthetic(END);
const all = synthetic.entries as Entry[];

describe('S-08.1 the figures for 92 days', () => {
  test('S-08.1 the made-up 2 years have about one outing a day, under 17,000 entries in all', () => {
    const outings = all.filter((e) => e.kind === 'outing');
    expect(outings.length).toBeGreaterThan(600);
    expect(outings.length).toBeLessThan(800);
    expect(all.length).toBeLessThan(17_000);
    expect(all.length).toBeGreaterThan(14_000);
  });

  test(`S-08.1 take under ${LIMIT_MS} ms`, () => {
    const to = '2027-01-15';
    const from = addDays(to, -91);
    const window = all.filter((e) => e.start >= END - 94 * DAY && e.start <= END).sort((a, b) => a.start - b.start);
    const data: StatsData = {
      now: END,
      entries: window,
      unreadable: 0,
      first: { sleep: END - 730 * DAY, feeds: END - 730 * DAY, diapers: END - 730 * DAY, outings: END - 730 * DAY, medicine: END - 730 * DAY, temperature: END - 730 * DAY },
    };
    expect(window.length).toBeGreaterThan(1900);
    let best = Infinity;
    let columns = 0;
    let counted = [0, 0];
    let drawn = [0, 0, 0];
    let settled = [0, 0];
    let cared = [0, 0];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      const days = statsDays(from, to, NY);
      const vm = sleepVm(sleepFigures(data, days, NY), 0);
      const feeds = feedFigures(data, days, NY, 'us');
      const diapers = diaperFigures(data, days);
      const pattern = patternFigures(data, days, NY);
      const settling = settlingFigures(data, days, NY, synthetic.places);
      const care = careFigures(data, days, 'us', { value: 100.4, unit: 'f' });
      best = Math.min(best, performance.now() - t0);
      columns = vm.perDay.columns.length + vm.longest.columns.length;
      counted = [feeds.averages.feeds.days, diapers.averages.wet.days];
      drawn = [pattern.days.length, pattern.days.flatMap((d) => d.bars).length, pattern.days.flatMap((d) => d.feeds).length];
      settled = [settling.averages.night.days, settling.averages.nap.days];
      cared = [care.medicines.length, care.temperature.flatMap((d) => d.readings).length];
    }
    expect(columns).toBe(184);
    expect(Math.min(...counted)).toBeGreaterThan(0); // the made-up days have feeds and diapers to work on
    expect(drawn[0]).toBe(92);
    expect(Math.min(...drawn)).toBeGreaterThan(0); // and sleep and feeds to draw
    expect(Math.min(...settled)).toBeGreaterThan(0); // and ratings to average
    expect(Math.min(...cared)).toBeGreaterThan(0); // and doses and temperatures
    expect(best).toBeLessThan(LIMIT_MS);
  });
});
