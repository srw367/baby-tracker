// Home (#4, #7, #10, #23): date, running timer cards, time since last, today's totals and the quick-log buttons.
// "Today" is the day in the home zone from settings, not the phone's zone (D-11).
import type { Entry, IanaZone, Uuid } from '../../domain/types';
import { dayKeyOf } from '../../time/days';
import { createTimerCard } from '../components/timer-card';
import type { TimerCard } from '../components/timer-card';
import { buildHomeVm, sinceText, sleepText, volumeText } from '../view/home-vm';
import type { Screen } from '../context';
import { h } from '../dom';

interface HomeData {
  homeZone: IanaZone;
  unit: 'us' | 'metric';
  dayKey: string;
  running: Entry[];
  dayEntries: Entry[];
  latest: { feed?: Entry; sleep?: Entry; diaper?: Entry };
}

/** A label and a value; the value text is the only thing repainted. */
function makeCell(attr: string, key: string, label: string, cls: string) {
  const value = h('span', { class: 'stat-value' });
  const el = h('div', { class: cls, [attr]: key }, h('span', { class: 'stat-label muted' }, label), value);
  return { el, set: (t: string) => value.textContent !== t && (value.textContent = t) };
}

export const home: Screen = (root, ctx) => {
  let data: HomeData | null = null;
  let first = true;
  const date = h('p', { class: 'muted date' });
  const timers = h('section', { class: 'timers', 'aria-label': 'Running timers' });
  const quick = h('section', { class: 'quick', 'aria-label': 'Quick log' });
  const sinceCells = {
    feed: makeCell('data-since', 'feed', 'Last feed', 'stat'),
    sleep: makeCell('data-since', 'sleep', 'Last sleep', 'stat'),
    diaper: makeCell('data-since', 'diaper', 'Last diaper', 'stat'),
  };
  const sinceBox = h('section', { class: 'stats', 'aria-label': 'Time since last' }, sinceCells.feed.el, sinceCells.sleep.el, sinceCells.diaper.el);
  const totalCells = {
    sleep: makeCell('data-stat', 'sleep', 'Sleep', 'stat'),
    feeds: makeCell('data-stat', 'feeds', 'Feeds', 'stat'),
    bottle: makeCell('data-stat', 'bottle', 'Bottle', 'stat'),
    diapers: makeCell('data-stat', 'diapers', 'Diapers', 'stat'),
  };
  // No time-outside card: outings arrive in Phase 3.
  const totalsBox = h('section', { class: 'stats', 'aria-label': "Today's totals" }, totalCells.sleep.el, totalCells.feeds.el, totalCells.bottle.el, totalCells.diapers.el);
  root.append(date, timers, sinceBox, totalsBox, quick);

  const vm0 = buildHomeVm({ now: ctx.now(), homeZone: ctx.zone(), running: [] });
  for (const q of vm0.quick) {
    const b = h('button', { type: 'button', class: 'btn btn-quick' }, q.label);
    b.addEventListener('click', () => ctx.nav.go({ name: 'log', kind: q.kind }));
    quick.append(b);
  }

  // One card per running entry, kept between ticks so a tap is never lost to a repaint.
  const cards = new Map<Uuid, TimerCard>();
  const paint = (now: number) => {
    if (!data) return;
    const running = data.running;
    const vm = buildHomeVm({ now, homeZone: data.homeZone, unit: data.unit, running, dayEntries: data.dayEntries, latest: data.latest });
    date.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: data.homeZone }).format(now);
    for (const k of ['feed', 'sleep', 'diaper'] as const) sinceCells[k].set(sinceText(vm.since[k]));
    totalCells.sleep.set(sleepText(vm.totals.sleepMs));
    totalCells.feeds.set(String(vm.totals.feedCount));
    totalCells.bottle.set(volumeText(vm.totals.bottleVolume));
    totalCells.diapers.set(String(vm.totals.diapers.total));
    const live = new Set(running.map((e) => e.id));
    for (const [id, c] of cards) {
      if (!live.has(id)) {
        c.el.remove();
        cards.delete(id);
      }
    }
    running.forEach((e, i) => {
      let card = cards.get(e.id);
      if (card && !card.update(e, now)) {
        card.el.remove();
        card = undefined;
      }
      if (!card) {
        card = createTimerCard(ctx, e, now);
        cards.set(e.id, card);
      }
      if (timers.children[i] !== card.el) timers.insertBefore(card.el, timers.children[i] ?? null); // moves nothing when in place
    });
  };

  // One live query for everything Home reads. It is re-subscribed when the home day rolls over,
  // because midnight changes no stored data.
  let stopWatch: () => void = () => {};
  let watchedDay = '';
  const subscribe = (dayKey: string) => {
    stopWatch();
    watchedDay = dayKey;
    stopWatch = ctx.live.watch<HomeData>(
      async () => {
        const [homeZone, unit] = await Promise.all([ctx.settings.getHomeZone(), ctx.settings.getUnits()]);
        const key = dayKeyOf(ctx.now(), homeZone);
        const [running, dayEntries, feed, sleep, diaper] = await Promise.all([
          ctx.entries.listRunning(),
          ctx.entries.listByDay(key, homeZone),
          ctx.entries.latestByKind('feed'),
          ctx.entries.latestByKind('sleep'),
          ctx.entries.latestByKind('diaper'),
        ]);
        return { homeZone, unit, dayKey: key, running, dayEntries, latest: { feed, sleep, diaper } };
      },
      (v) => {
        data = v;
        watchedDay = v.dayKey;
        paint(ctx.now());
        if (first) {
          first = false;
          root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
        }
      },
      (e) => {
        throw e;
      },
    );
  };
  subscribe(dayKeyOf(ctx.now(), ctx.zone()));
  const stopTick = ctx.ticker.onTick((n) => {
    const key = data ? dayKeyOf(n, data.homeZone) : watchedDay;
    if (key !== watchedDay) subscribe(key);
    paint(n);
  });
  return () => {
    stopWatch();
    stopTick();
  };
};
