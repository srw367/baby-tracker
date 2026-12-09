// Home (#4, #7): date, running timer cards (Stop and Switch) and the three quick-log buttons.
import type { Entry, Uuid } from '../../domain/types';
import { createTimerCard } from '../components/timer-card';
import type { TimerCard } from '../components/timer-card';
import { buildHomeVm } from '../view/home-vm';
import type { Screen } from '../context';
import { h } from '../dom';

export const home: Screen = (root, ctx) => {
  let running: Entry[] = [];
  let first = true;
  const date = h('p', { class: 'muted date' });
  const timers = h('section', { class: 'timers', 'aria-label': 'Running timers' });
  const quick = h('section', { class: 'quick', 'aria-label': 'Quick log' });
  root.append(date, timers, quick);

  const vm0 = buildHomeVm({ now: ctx.now(), zone: ctx.zone(), running });
  for (const q of vm0.quick) {
    const b = h('button', { type: 'button', class: 'btn btn-quick' }, q.label);
    b.addEventListener('click', () => ctx.nav.go({ name: 'log', kind: q.kind }));
    quick.append(b);
  }

  // One card per running entry, kept between ticks so a tap is never lost to a repaint.
  const cards = new Map<Uuid, TimerCard>();
  const paint = (now: number) => {
    date.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: ctx.zone() }).format(now);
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

  const stopWatch = ctx.live.watch(
    () => ctx.entries.listRunning(),
    (v) => {
      running = v;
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
  const stopTick = ctx.ticker.onTick((n) => paint(n));
  return () => {
    stopWatch();
    stopTick();
  };
};
