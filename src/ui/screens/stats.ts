// Stats (design stats-and-charts.md 5, 7.2; ADR 0082): the tab, the range, the one read and when to draw again. A tab
// draws from what was read here. The row has the tabs that are built.
import { statsDays } from '../../domain/stats/days';
import type { StatsData } from '../../domain/stats/days';
import type { DayKey, IanaZone, UtcMs } from '../../domain/types';
import { addDays, dayKeyOf } from '../../time/days';
import { dayText } from '../charts/bars';
import type { Screen } from '../context';
import { h } from '../dom';
import { homeZoneLabel } from '../view/timeline-vm';
import { diapersTab } from './stats/diapers';
import { feedsTab } from './stats/feeds';
import { overviewTab } from './stats/overview';
import { sleepTab } from './stats/sleep';
import type { DayChoice, Read } from './stats/tab';

const TABS = [
  ['overview', 'Overview', overviewTab],
  ['sleep', 'Sleep', sleepTab],
  ['feeds', 'Feeds', feedsTab],
  ['diapers', 'Diapers', diapersTab],
] as const;
type TabName = (typeof TABS)[number][0];

const FAILED_TEXT = "Stats couldn't be loaded";
/** A change of the store is drawn after this much quiet, and at the latest after the longer time (design 7.2). */
const PAUSE_MS = 500;
const LONGEST_WAIT_MS = 2000;

/** A new tab or range mounts the screen again; this puts the focus back on the button that was pressed. */
let pressed: { row: 'tab' | 'range'; tab: TabName; days: 7 | 30 } | null = null;

/**
 * The chosen day, handed to the next mount after a change of tab or range and after Open day, and forgotten when Stats
 * is left another way (S-20, ADR 0088). Never stored.
 */
let kept: DayKey | null = null;
/** Nights or Naps on the Sleep tab, handed on and forgotten with the chosen day. */
let keptNaps = false;

const monthDay = (day: DayKey): string => dayText(day).slice(5); // 'Dec 29'
/** 'Dec 24 to 30 · Times in ET' */
function periodText({ from, to, homeZone, data }: Read): string {
  const end = from.slice(0, 7) === to.slice(0, 7) ? String(Number(to.slice(8))) : monthDay(to);
  return `${monthDay(from)} to ${end} · Times in ${homeZoneLabel(homeZone, data.now)}`;
}

const minuteOf = (t: UtcMs): number => Math.floor(t / 60_000);
/** The figures change with the clock alone: a timer runs, or an entry is still a few minutes ahead. */
const moves = (data: StatsData): boolean => data.entries.some((e) => e.running === 1 || e.start > data.now);

export const stats: Screen = (root, ctx, route) => {
  const days = route.name === 'stats' && route.days === 30 ? 30 : 7;
  const name: TabName = (route.name === 'stats' && route.tab) || 'overview';
  const chosen: DayChoice = {
    picked: kept,
    naps: keptNaps,
    open(day) {
      keep();
      ctx.nav.go({ name: 'timeline', day });
    },
  };
  kept = null;
  keptNaps = false;
  const keep = () => {
    kept = chosen.picked;
    keptNaps = chosen.naps;
  };
  const tab = TABS.find(([t]) => t === name)![2](chosen);

  const choice = (row: 'tab' | 'range', to: TabName, n: 7 | 30, on: boolean, text: string) => {
    const b = h('button', { type: 'button', class: 'btn', 'aria-pressed': String(on), 'data-nav': '' }, text);
    b.addEventListener('click', () => {
      if (on) return;
      pressed = { row, tab: to, days: n };
      keep();
      ctx.nav.finish(n === 30 ? { name: 'stats', tab: to, days: n } : { name: 'stats', tab: to });
    });
    return b;
  };
  const tabButtons = TABS.map(([t, label]) => choice('tab', t, days, t === name, label));
  const rangeButtons = ([7, 30] as const).map((n) => choice('range', name, n, n === days, `${n} days`));
  const period = h('p', { class: 'muted stats-period' });
  const body = h('div');
  // Focusable from the code only: a read that works after Try again puts the focus here.
  const heading = h('h1', { class: 'stats-title', tabindex: '-1' }, 'Stats');
  root.append(
    heading,
    h('div', { class: 'stats-tabs', role: 'group', 'aria-label': 'Figures' }, ...tabButtons),
    h('div', { class: 'stats-range', role: 'group', 'aria-label': 'Range' }, ...rangeButtons),
    period,
    body,
  );
  if (pressed?.tab === name && pressed.days === days) {
    const on = pressed.row === 'tab' ? tabButtons[TABS.findIndex(([t]) => t === name)]! : rangeButtons[days === 7 ? 0 : 1]!;
    on.focus({ preventScroll: true });
  }
  pressed = null;

  let shown: Read | null = null;
  let waiting: Read | null = null; // read, and held back until the store is quiet
  /**
   * On the Sleep tab, today's noon in the home zone: last night's length counts from then, with nothing saved (design
   * 4.7). No other time of day changes a figure: 4 PM and 6 AM test the entries, and midnight moves the range.
   */
  let noon = Infinity;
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
  const draw = (l: Read) => {
    const toHeading = answersPress();
    shown = l;
    if (name === 'sleep') noon = statsDays(l.to, l.to, l.homeZone)[0]!.at12;
    const text = periodText(l);
    if (period.textContent !== text) period.textContent = text;
    // On the page before it is filled, so that the charts have their width.
    if (body.firstChild !== tab.cards[0]) body.replaceChildren(...tab.cards);
    tab.show(l);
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

  const load = async (): Promise<Read> => {
    const [homeZone, units, places] = await Promise.all([ctx.settings.getHomeZone(), ctx.settings.getUnits(), ctx.settings.listPlaces()]);
    const to = dayKeyOf(ctx.now(), homeZone);
    const from = addDays(to, 1 - days);
    return { homeZone, units, places, from, to, data: await ctx.entries.statsRange(from, to, homeZone) };
  };

  /** The first answer is drawn at once; later ones wait for the pause. */
  function subscribe(): void {
    stopWatch();
    stopWaiting();
    let first = true;
    stopWatch = ctx.live.watch<Read>(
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

  // Midnight changes no stored data, so the new range is read on the first tick after it. The Overview draws "now", so
  // it follows the clock each minute; the other tabs only while their figures move, and Sleep once at noon. The ticker
  // stops while hidden.
  const stopTick = ctx.ticker.onTick((now) => {
    if (!shown) return;
    const today = dayKeyOf(now, shown.homeZone);
    if (today !== watchedDay) {
      watchedDay = today;
      shown = null;
      subscribe();
    } else if (!waiting && minuteOf(now) !== minuteOf(shown.data.now) && (name === 'overview' || moves(shown.data) || (shown.data.now < noon && now >= noon))) {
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
