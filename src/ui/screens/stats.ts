// Stats (design stats-and-charts.md 5, 7.2; ADR 0082): the range, the one read and when to draw again. A tab draws from
// what was read here. Only the Sleep tab exists so far, so there is no tab row.
import type { StatsData } from '../../domain/stats/days';
import type { DayKey, IanaZone, UtcMs } from '../../domain/types';
import { addDays, dayKeyOf } from '../../time/days';
import { dayText } from '../charts/bars';
import type { Screen } from '../context';
import { h } from '../dom';
import { homeZoneLabel } from '../view/timeline-vm';
import { sleepTab } from './stats/sleep';

const FAILED_TEXT = "Stats couldn't be loaded";
/** A change of the store is drawn after this much quiet, and at the latest after the longer time (design 7.2). */
const PAUSE_MS = 500;
const LONGEST_WAIT_MS = 2000;

interface Loaded {
  homeZone: IanaZone;
  from: DayKey;
  to: DayKey;
  data: StatsData;
}

/** A new range mounts the screen again; this puts the focus back on the button that was pressed. */
let pressed: 7 | 30 | null = null;

const monthDay = (day: DayKey): string => dayText(day).slice(5); // 'Dec 29'
/** 'Dec 24 to 30 · Times in ET' */
function periodText({ from, to, homeZone, data }: Loaded): string {
  const end = from.slice(0, 7) === to.slice(0, 7) ? String(Number(to.slice(8))) : monthDay(to);
  return `${monthDay(from)} to ${end} · Times in ${homeZoneLabel(homeZone, data.now)}`;
}

const minuteOf = (t: UtcMs): number => Math.floor(t / 60_000);
/** The figures change with the clock alone: a timer runs, or an entry is still a few minutes ahead. */
const moves = (data: StatsData): boolean => data.entries.some((e) => e.running === 1 || e.start > data.now);

export const stats: Screen = (root, ctx, route) => {
  const days = route.name === 'stats' && route.days === 30 ? 30 : 7;
  const tab = sleepTab((day) => ctx.nav.go({ name: 'timeline', day }));

  const rangeButtons = ([7, 30] as const).map((n) => {
    const b = h('button', { type: 'button', class: 'btn', 'aria-pressed': String(n === days), 'data-nav': '' }, `${n} days`);
    b.addEventListener('click', () => {
      if (n === days) return;
      pressed = n;
      ctx.nav.finish(n === 30 ? { name: 'stats', tab: 'sleep', days: n } : { name: 'stats', tab: 'sleep' });
    });
    return b;
  });
  const period = h('p', { class: 'muted stats-period' });
  const body = h('div');
  // Focusable from the code only: a read that works after Try again puts the focus here.
  const heading = h('h1', { class: 'stats-title', tabindex: '-1' }, 'Stats');
  root.append(heading, h('div', { class: 'stats-range', role: 'group', 'aria-label': 'Range' }, ...rangeButtons), period, body);
  if (pressed === days) rangeButtons[days === 7 ? 0 : 1]!.focus({ preventScroll: true });
  pressed = null;

  let shown: Loaded | null = null;
  let waiting: Loaded | null = null; // read, and held back until the store is quiet
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let longest: ReturnType<typeof setTimeout> | undefined;
  let watchedDay = '';
  let ready = false;
  let stopWatch: () => void = () => {};
  // One Try again for the life of the screen. `asked`: it was pressed and its read has not answered.
  const again = h('button', { type: 'button', class: 'btn' }, 'Try again');
  let asked = false;
  again.addEventListener('click', () => {
    asked = true;
    subscribe();
  });
  /**
   * True once for the answer to a press of Try again, if the focus is still on it, or nowhere (WebKit does not focus a
   * tapped button). A read the parent did not ask for never moves the focus.
   */
  const answersPress = (): boolean => {
    const here = asked && (document.activeElement === again || document.activeElement === document.body);
    asked = false;
    return here;
  };

  const announceReady = () => {
    if (ready) return;
    ready = true;
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  };
  const stopWaiting = () => {
    clearTimeout(quiet);
    clearTimeout(longest);
    longest = undefined;
    waiting = null;
  };
  const draw = (l: Loaded) => {
    const toHeading = answersPress();
    shown = l;
    const text = periodText(l);
    if (period.textContent !== text) period.textContent = text;
    // On the page before it is filled, so that the charts have their width.
    if (body.firstChild !== tab.cards[0]) body.replaceChildren(...tab.cards);
    tab.show(l.data, l.from, l.to, l.homeZone);
    if (toHeading) heading.focus({ preventScroll: true });
    announceReady();
  };
  const drawWaiting = () => {
    const l = waiting;
    stopWaiting();
    if (l) draw(l);
  };

  const fail = () => {
    stopWaiting();
    shown = null;
    // Putting the button back takes its focus away, so it is given back.
    const stays = document.activeElement === again;
    const retried = answersPress();
    period.textContent = '';
    body.replaceChildren(h('p', { role: 'alert' }, FAILED_TEXT), again);
    if (stays || retried) again.focus({ preventScroll: true });
    announceReady();
  };

  const load = async (): Promise<Loaded> => {
    const homeZone = await ctx.settings.getHomeZone();
    const to = dayKeyOf(ctx.now(), homeZone);
    const from = addDays(to, 1 - days);
    return { homeZone, from, to, data: await ctx.entries.statsRange(from, to, homeZone) };
  };

  /** The first answer is drawn at once; later ones wait for the pause. */
  function subscribe(): void {
    stopWatch();
    stopWaiting();
    let first = true;
    stopWatch = ctx.live.watch<Loaded>(
      load,
      (l) => {
        watchedDay = l.to;
        if (first) {
          first = false;
          draw(l);
          return;
        }
        waiting = l;
        clearTimeout(quiet);
        quiet = setTimeout(drawWaiting, PAUSE_MS);
        longest ??= setTimeout(drawWaiting, LONGEST_WAIT_MS);
      },
      fail,
    );
  }
  subscribe();

  // Midnight changes no stored data, so the new range is read on the first tick after it.
  const stopTick = ctx.ticker.onTick((now) => {
    if (!shown) return;
    const today = dayKeyOf(now, shown.homeZone);
    if (today !== watchedDay) {
      watchedDay = today;
      shown = null;
      subscribe();
    } else if (!waiting && minuteOf(now) !== minuteOf(shown.data.now) && moves(shown.data)) {
      draw({ ...shown, data: { ...shown.data, now } });
    }
  });
  const onResume = () => {
    if (document.visibilityState === 'visible') subscribe();
  };
  document.addEventListener('visibilitychange', onResume);

  return () => {
    document.removeEventListener('visibilitychange', onResume);
    stopWatch();
    stopTick();
    stopWaiting();
    tab.dispose();
  };
};
