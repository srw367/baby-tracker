// #288 piece 3a: the bar chart as drawn, without the route (S-01.13, N-02; design stats-and-charts.md 6; ADR 0083;
// wireframes charts/2-sleep-*.png). ui/charts/bars.ts is bundled here and run on a blank page with the app's
// style sheets: barsChart(vm, widthPx) returns the SVG. Made-up numbers.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { build } from 'vite';

const HOUR = 3_600_000;
let code = '';

test.beforeAll(async () => {
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, minify: false, lib: { entry: resolve('src/ui/charts/bars.ts'), formats: ['iife'], name: 'btBars' } },
  });
  const first = (Array.isArray(out) ? out[0]! : out) as { output: { code: string }[] };
  code = first.output[0]!.code;
});

type Column = { day: string; state: string; parts: number[] | null; text: string };
const chart = (columns: Column[]) => ({
  title: 'Sleep per day',
  unit: 'time',
  columns,
  average: null as { value: number; text: string } | null,
  notes: [],
  table: { head: [], rows: [] },
});
const col = (day: string, state: string, parts: number[] | null): Column => ({ day, state, parts, text: 'made up' });
/** `count` days ending Wed 30 December 2026. */
const days = (count: number) =>
  Array.from({ length: count }, (_, i) => new Date(Date.UTC(2026, 11, 31 - count + i)).toISOString().slice(0, 10));
const week = () => days(7).map((day) => col(day, 'counted', [10 * HOUR, 3 * HOUR]));

async function open(page: Page) {
  const css = ['tokens.css', 'base.css', 'stats.css'].map((f) => readFileSync(resolve('src/ui/styles', f), 'utf8')).join('\n');
  await page.setContent(
    `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style>` +
      '<div id="card" style="background: var(--surface)"></div>',
  );
  await page.addScriptTag({ content: code });
}

/** Draws the chart and returns what is painted, in the colours the tokens name. */
async function draw(page: Page, vm: ReturnType<typeof chart>, width = 309) {
  return page.evaluate(
    ([model, w]) => {
      const card = document.getElementById('card')!;
      const svg = (window as unknown as { btBars: { barsChart(m: unknown, w: number): SVGElement } }).btBars.barsChart(model, w);
      card.replaceChildren(svg);
      const colour = (token: string) => {
        const probe = card.appendChild(document.createElement('i'));
        probe.style.color = `var(${token})`;
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      };
      const box = svg.getBoundingClientRect();
      const shapes = [...svg.querySelectorAll('rect, path, line, polyline, polygon, circle')].map((el) => {
        const style = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return {
          // a <line> has no inside
          fill: el.tagName === 'line' || style.fill === 'none' || style.fillOpacity === '0' ? null : style.fill,
          stroke: style.stroke === 'none' || parseFloat(style.strokeWidth) === 0 ? null : style.stroke,
          dashed: style.strokeDasharray !== 'none',
          width: r.width,
          height: r.height,
          bottom: r.bottom - box.top,
        };
      });
      const texts = [...svg.querySelectorAll('text')].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          text: (el.textContent ?? '').trim(),
          size: parseFloat(getComputedStyle(el).fontSize),
          fill: getComputedStyle(el).fill,
          left: r.left - box.left,
          right: r.right - box.left,
        };
      });
      return {
        shapes,
        texts,
        night: colour('--chart-night'),
        nap: colour('--chart-nap'),
        card: colour('--surface'),
        role: svg.getAttribute('role'),
        name: svg.getAttribute('aria-label') ?? svg.querySelector('title')?.textContent ?? '',
        svgWidth: box.width,
      };
    },
    [vm, width] as const,
  );
}
type Drawn = Awaited<ReturnType<typeof draw>>;

const filled = (d: Drawn, colour: string) => d.shapes.filter((s) => s.fill === colour);
const outlined = (d: Drawn, colour: string) => d.shapes.filter((s) => s.stroke === colour && (s.fill === null || s.fill === d.card));
const dashed = (d: Drawn) => d.shapes.filter((s) => s.dashed && s.stroke !== null);
const one = (state: string, parts: number[] | null) => chart([col('2026-12-30', state, parts)]);

function ratio(a: string, b: string) {
  const lum = (rgb: string) => {
    const [r, g, bl] = rgb.match(/[\d.]+/g)!.slice(0, 3).map((v) => {
      const c = Number(v) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`S-01.13 ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test(`S-01.13 ${scheme}: solid, hollow, zero and gap differ in shape, not only in colour (N-02)`, async ({ page }) => {
      await open(page);

      const solid = await draw(page, one('counted', [10 * HOUR, 3 * HOUR]));
      expect(filled(solid, solid.night).length).toBeGreaterThan(0);
      expect(filled(solid, solid.nap).length).toBeGreaterThan(0);
      expect(dashed(solid)).toHaveLength(0);
      const tall = Math.max(...filled(solid, solid.night).map((s) => s.height));
      expect(tall).toBeGreaterThan(20);

      for (const state of ['today', 'first', 'partial']) {
        const hollow = await draw(page, one(state, [10 * HOUR, 3 * HOUR]));
        expect([...filled(hollow, hollow.night), ...filled(hollow, hollow.nap)], state).toHaveLength(0);
        expect(outlined(hollow, hollow.night).length, state).toBeGreaterThan(0);
        expect(outlined(hollow, hollow.nap).length, state).toBeGreaterThan(0);
        expect(dashed(hollow), state).toHaveLength(0);
      }

      const zero = await draw(page, one('counted', [0]));
      const marks = filled(zero, zero.night);
      expect(marks).toHaveLength(1);
      expect(marks[0]!.height).toBeGreaterThan(0);
      expect(marks[0]!.height).toBeLessThanOrEqual(6);
      expect(dashed(zero)).toHaveLength(0);
      expect(zero.texts.map((t) => t.text)).toContain('0');

      const gap = await draw(page, one('none', null));
      expect([...filled(gap, gap.night), ...filled(gap, gap.nap)]).toHaveLength(0);
      expect(dashed(gap)).toHaveLength(1);
      expect(dashed(gap)[0]!.height).toBeGreaterThanOrEqual(tall); // full height
      expect(gap.texts.map((t) => t.text)).not.toContain('0');
    });

    test(`S-01.13 S-21 ${scheme}: a real zero on a hollow day is a thin outlined box, not a solid mark (S-02, S-03)`, async ({ page }) => {
      await open(page);
      for (const state of ['today', 'first', 'partial']) {
        for (const parts of [[0], [0, 0]]) {
          const d = await draw(page, one(state, parts));
          expect(filled(d, d.night), state).toHaveLength(0);
          expect(outlined(d, d.night), state).toHaveLength(1);
          expect(outlined(d, d.nap), state).toHaveLength(0);
          // What is painted: the shape and half the line on each side; the hole is what the line leaves of the shape.
          const line = await page.locator('#card path').evaluate((el) => parseFloat(getComputedStyle(el).strokeWidth));
          const { height } = outlined(d, d.night)[0]!;
          expect(height + line, `${state}: height`).toBeGreaterThanOrEqual(3.5);
          expect(height + line, `${state}: height`).toBeLessThanOrEqual(5);
          expect(height - line, `${state}: hole`).toBeGreaterThanOrEqual(1.5);
          expect(d.texts.map((t) => t.text)).toContain('0');
        }
      }
    });

    test(`S-01.13 ${scheme}: marks are at least 3:1 and text 4.5:1 with the card`, async ({ page }) => {
      await open(page);
      const d = await draw(page, chart([col('2026-12-29', 'counted', [10 * HOUR, 3 * HOUR]), col('2026-12-30', 'none', null)]));
      expect(ratio(d.night, d.card)).toBeGreaterThanOrEqual(3);
      expect(ratio(d.nap, d.card)).toBeGreaterThanOrEqual(3);
      expect(dashed(d)).toHaveLength(1);
      expect(ratio(dashed(d)[0]!.stroke!, d.card)).toBeGreaterThanOrEqual(3);
      expect(d.texts.length).toBeGreaterThan(0);
      for (const t of d.texts) expect(ratio(t.fill, d.card), t.text).toBeGreaterThanOrEqual(4.5);
    });
  });
}

test.describe('S-01.13 the chart at the real width', () => {
  // West of UTC: a day key read as an instant would give the day before.
  test.use({ timezoneId: 'Pacific/Honolulu' });

  for (const [screen, width] of [[320, 254], [375, 309], [412, 346]] as const) {
    test(`S-01.13 at ${screen} px: 7 and 30 days fit, text is at least 12 px`, async ({ page }) => {
      await page.setViewportSize({ width: screen, height: 700 });
      await open(page);
      for (const count of [7, 30]) {
        const d = await draw(page, chart(days(count).map((day) => col(day, 'counted', [10 * HOUR, 3 * HOUR]))), width);
        expect(Math.abs(d.svgWidth - width)).toBeLessThanOrEqual(1);
        expect(filled(d, d.night)).toHaveLength(count);
        for (const t of d.texts) {
          expect(t.size, t.text).toBeGreaterThanOrEqual(12);
          expect(t.left, t.text).toBeGreaterThanOrEqual(-1);
          expect(t.right, t.text).toBeLessThanOrEqual(width + 1);
        }
      }
    });
  }

  test('S-01.13 7 days are labelled by weekday and the axis in hours', async ({ page }) => {
    await open(page);
    const texts = (await draw(page, chart(week()))).texts.map((t) => t.text);
    for (const label of ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', '0h', '5h', '10h', '15h']) expect(texts).toContain(label);
  });

  test('S-01.13 30 days label the Mondays only', async ({ page }) => {
    await open(page);
    const d = await draw(page, chart(days(30).map((day) => col(day, 'counted', [10 * HOUR, 3 * HOUR]))), 254);
    // Mondays from 1 to 30 December 2026: 7, 14, 21, 28
    expect(d.texts.filter((t) => !/^\d+h$/.test(t.text))).toHaveLength(4);
  });

  test('S-01.13 the drawing is one image named by the title and the average', async ({ page }) => {
    await open(page);
    const vm = chart(week());
    vm.average = { value: 13 * HOUR, text: 'Average 13 h 0 min · 7 full days' };
    const d = await draw(page, vm);
    expect(d.role).toBe('img');
    expect(d.name).toContain('Sleep per day');
    expect(d.name).toContain('Average 13 h 0 min');
  });
});

test.describe('S-01.13 runs of days without a bar', () => {
  /** The dashed boxes and the bars of a chart, left to right, as [left, right] in chart px. */
  async function boxes(page: Page, pattern: string) {
    const columns = days(pattern.length).map((day, i) =>
      pattern[i] === 'g' ? col(day, 'none', null) : col(day, 'counted', [10 * HOUR]),
    );
    await draw(page, chart(columns));
    return page.evaluate(() => {
      const edges = (selector: string) =>
        [...document.querySelectorAll(`#card svg ${selector}`)].map((el) => {
          const b = (el as SVGGraphicsElement).getBBox();
          return [b.x, b.x + b.width] as const;
        });
      return { gaps: edges('rect.gap'), bars: edges('path.bar') };
    });
  }

  for (const [name, pattern, runs] of [
    ['7 days', 'ggxgxgg', [[0, 1], [3, 3], [5, 6]]],
    ['30 days', `x${'g'.repeat(8)}xx${'g'.repeat(11)}xxxgxxxx`, [[1, 8], [11, 21], [25, 25]]],
  ] as const) {
    test(`S-01.13 ${name}: one box from the first to the last day of each run, a single day as before`, async ({ page }) => {
      await open(page);
      const full = await boxes(page, 'x'.repeat(pattern.length)); // where each column is
      const { gaps } = await boxes(page, pattern);
      expect(gaps).toHaveLength(runs.length);
      runs.forEach(([from, to], i) => {
        expect(gaps[i]![0]).toBeCloseTo(full.bars[from]![0], 1);
        expect(gaps[i]![1]).toBeCloseTo(full.bars[to]![1], 1);
      });
    });
  }
});
