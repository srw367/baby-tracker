// Home (#4): date, running timers (read only) and the three quick-log buttons.
// The buttons route to the placeholder until #6-#8 replace it.
import type { Entry } from '../../domain/types';
import { buildHomeVm } from '../view/home-vm';
import type { Screen } from '../context';
import { formatRoute } from '../router';
import { clear, formatElapsed, h } from '../dom';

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

  const paint = (now: number) => {
    const vm = buildHomeVm({ now, zone: ctx.zone(), running });
    date.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: ctx.zone() }).format(now);
    clear(timers);
    for (const t of vm.timers) {
      timers.append(
        h(
          'a',
          { class: 'card timer', href: formatRoute({ name: 'log', kind: t.kind, id: t.id }) },
          h('span', {}, `${t.label} running`),
          h('span', { class: 'elapsed' }, formatElapsed(t.elapsedMs)),
        ),
      );
    }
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
