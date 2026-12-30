// Timeline (#11, docs/design/timeline.md 5): any home-zone day, filter chips, rows, and the records that cannot be read.
// The view model (ui/view/timeline-vm.ts) makes all the text; this file draws it with h() and text nodes only. User text
// (food, comment, place, parent name) is always a text node in its own <bdi> (P-09). Nothing here writes except the two
// buttons of a damaged row (Delete, Stop), which have no Undo (design 4.1, 5.5).
import type { DayKey, IanaZone, Uuid } from '../../domain/types';
import { dayBounds, dayKeyOf } from '../../time/days';
import type { TimelineDayData } from '../../repo/entries';
import type { AppContext, Route, Screen } from '../context';
import { clear, h } from '../dom';
import { formatRoute } from '../router';
import { buildTimelineVm, DAMAGED_TEXT, MORE_DAMAGED_TEXT } from '../view/timeline-vm';
import type { DamagedRowVm, Filter, RowVm, TimelineVm } from '../view/timeline-vm';

export const STOP_FAILED_TEXT = "Couldn't stop this timer. You can delete it.";

interface Loaded {
  day: DayKey;
  homeZone: IanaZone;
  deviceId: Uuid;
  data: TimelineDayData;
  names: Map<Uuid, string>;
  units: 'us' | 'metric';
  twice: Set<Uuid>;
}

/** The filter outlives a day change (the screen is mounted again for each day), not a visit from another screen. */
let keptFilter: Filter = 'all';

type Part = string | { user: string };
const partsToNodes = (parts: Part[]): Array<Node | string> =>
  parts.flatMap((p, i) => [...(i > 0 ? [' · '] : []), typeof p === 'string' ? p : h('bdi', {}, p.user)]);

export const timeline: Screen = (root, ctx, route) => {
  const prev: Route | null = ctx.nav.previous();
  if (prev === null || (prev.name !== 'timeline' && prev.name !== 'log' && prev.name !== 'twice')) keptFilter = 'all';
  const wanted = route.name === 'timeline' ? route.day : undefined;
  let filter: Filter = keptFilter;
  let loaded: Loaded | null = null;
  let now = ctx.now();
  let signature = '';
  const expanded = new Set<string>();
  let first = true;
  let stopWatch: () => void = () => {};
  let watchedDay = '';

  const prevBtn = h('button', { type: 'button', class: 'btn day-arrow', 'aria-label': 'Previous day', 'data-nav': '' }, '‹');
  const nextBtn = h('button', { type: 'button', class: 'btn day-arrow', 'aria-label': 'Next day', 'data-nav': '' }, '›');
  const title = h('h2', { class: 'day-title' });
  const zone = h('span', { class: 'muted day-zone' });
  const chipBox = h('div', { class: 'chips filter-chips', role: 'group', 'aria-label': 'Filter' });
  const damagedList = h('ul', { class: 'timeline-list damaged-list' });
  const moreText = h('p', { class: 'muted' }, MORE_DAMAGED_TEXT);
  const list = h('ul', { class: 'timeline-list' });
  const empty = h('p', { class: 'muted timeline-empty', 'aria-live': 'polite' });
  const message = h('p', { class: 'field-error', role: 'alert' });
  moreText.hidden = true;
  empty.hidden = true;
  message.hidden = true;
  root.append(h('div', { class: 'day-head' }, prevBtn, h('div', { class: 'day-label' }, title, zone), nextBtn), chipBox, message, damagedList, moreText, list, empty);

  const goDay = (day: DayKey | null) => {
    if (day !== null) ctx.nav.go({ name: 'timeline', day });
  };
  let vm: TimelineVm | null = null;
  prevBtn.addEventListener('click', () => vm && goDay(vm.prev));
  nextBtn.addEventListener('click', () => vm && goDay(vm.next));

  const say = (text: string) => {
    message.textContent = text;
    message.hidden = text === '';
  };

  const damagedRow = (d: DamagedRowVm): HTMLElement => {
    const open = expanded.has(d.key);
    const texts = d.texts.flatMap((t, i) => [...(i > 0 ? [' · '] : []), h('bdi', { class: 'clamp' }, t.user)]);
    const head = h(
      'button',
      { type: 'button', class: 'row-btn', 'aria-expanded': String(open) },
      h('span', { class: 'row-time' }, d.time),
      h(
        'span',
        { class: 'row-main' },
        h('span', { class: 'row-title' }, DAMAGED_TEXT),
        d.kindWord !== null || texts.length > 0 ? h('span', { class: 'row-details' }, ...(d.kindWord !== null ? [d.kindWord, ...(texts.length > 0 ? [' · '] : [])] : []), ...texts) : null,
      ),
    );
    head.addEventListener('click', () => {
      if (expanded.has(d.key)) expanded.delete(d.key);
      else expanded.add(d.key);
      signature = '';
      paint();
    });
    const li = h('li', { class: 'timeline-row row-damaged' }, head);
    if (open) {
      const actions = h('div', { class: 'row-actions' });
      const del = h('button', { type: 'button', class: 'btn' }, 'Delete');
      let busy = false;
      del.addEventListener('click', () => {
        if (busy) return;
        busy = true;
        void (async () => {
          try {
            await ctx.entries.softDelete(d.id as string); // the key as stored; no validation on delete (D-05)
            expanded.delete(d.key);
            ctx.toast.show({ parts: ['Entry deleted'] }); // no Undo: a restore would write the damaged copy back
          } catch {
            say("Couldn't delete this entry. Try again.");
          } finally {
            busy = false;
          }
        })();
      });
      actions.append(del);
      if (d.canStop) {
        const stop = h('button', { type: 'button', class: 'btn' }, 'Stop');
        stop.addEventListener('click', () => {
          if (busy) return;
          busy = true;
          void (async () => {
            try {
              await ctx.entries.stopTimer(d.id as string);
              expanded.delete(d.key);
              ctx.toast.show({ parts: ['Timer stopped'] });
            } catch {
              say(STOP_FAILED_TEXT);
            } finally {
              busy = false;
            }
          })();
        });
        actions.append(stop);
      }
      li.append(actions);
    }
    return li;
  };

  const readableRow = (r: RowVm): HTMLElement => {
    const titleNodes: Array<Node | string> = [r.title, ...(r.titleUser !== undefined ? [' · ', h('bdi', {}, r.titleUser)] : [])];
    const main = h(
      'span',
      { class: 'row-main' },
      h('span', { class: 'row-title' }, ...titleNodes),
      r.details.length > 0 ? h('span', { class: 'row-details' }, ...partsToNodes(r.details)) : null,
      r.overlapsSleep ? h('span', { class: 'row-details row-overlap' }, 'Overlaps another sleep') : null,
      r.comment !== null ? h('span', { class: 'row-comment' }, h('bdi', {}, r.comment)) : null,
    );
    const btn = h('button', { type: 'button', class: 'row-btn', 'data-nav': '' }, h('span', { class: 'row-time' }, r.time), main);
    btn.addEventListener('click', () => ctx.nav.go(r.route));
    const li = h('li', { class: r.running ? 'timeline-row row-running' : 'timeline-row' }, btn);
    if (r.flag !== undefined) {
      const check = h('button', { type: 'button', class: 'btn', 'data-nav': '' }, 'Check');
      check.addEventListener('click', () => ctx.nav.go({ name: 'twice', id: r.id }));
      li.append(h('div', { class: 'row-flag' }, h('span', {}, r.flag), check));
    }
    return li;
  };

  function paint(): void {
    if (!loaded) return;
    const l = loaded;
    const next = buildTimelineVm({ day: l.day, homeZone: l.homeZone, now, deviceId: l.deviceId, data: l.data, names: l.names, filter, deviceZone: ctx.zone(), units: l.units, twice: l.twice });
    const sig = JSON.stringify([next, [...expanded]]);
    if (sig === signature) return;
    signature = sig;
    vm = next;
    title.textContent = next.title;
    zone.textContent = next.zoneLabel;
    nextBtn.disabled = next.next === null;
    clear(chipBox);
    for (const c of next.chips) {
      const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(c.pressed) }, c.label);
      b.addEventListener('click', () => {
        filter = c.filter;
        keptFilter = c.filter;
        paint();
      });
      chipBox.append(b);
    }
    clear(damagedList);
    for (const d of next.damaged) damagedList.append(damagedRow(d));
    damagedList.hidden = next.damaged.length === 0;
    moreText.hidden = !next.moreDamaged;
    clear(list);
    for (const r of next.rows) list.append(readableRow(r));
    list.hidden = next.rows.length === 0;
    empty.textContent = next.empty ?? '';
    empty.hidden = next.empty === null;
  }

  const load = async (c: AppContext, key: DayKey | undefined): Promise<Loaded> => {
    const [homeZone, deviceId, units] = await Promise.all([c.settings.getHomeZone(), c.settings.getDeviceId(), c.settings.getUnits()]);
    const today = dayKeyOf(c.now(), homeZone);
    const day = key === undefined || key > today ? today : key;
    const data = await c.entries.listTimelineDay(day, homeZone);
    const names = new Map<Uuid, string>();
    for (const id of new Set([deviceId, ...data.entries.map((e) => e.createdBy)])) {
      const name = typeof id === 'string' ? await c.settings.getParentName(id) : null;
      if (name !== null) names.set(id, name);
    }
    // D-12 (same-event.md 3): the day, plus 36 h before and 12 h after. A failed search only loses the flags.
    const b = dayBounds(day, homeZone);
    const questions = await c.entries.questions({ from: b.start - 36 * 3_600_000, to: b.end + 12 * 3_600_000 }).catch(() => []);
    const twice = new Set(questions.filter((q) => q.ask === 'twice').flatMap((q) => [q.a.entry.id, ...(q.b ? [q.b.entry.id] : [])]));
    return { day, homeZone, deviceId, data, names, units, twice };
  };

  const subscribe = (key: DayKey | undefined) => {
    stopWatch();
    stopWatch = ctx.live.watch<Loaded>(
      () => load(ctx, key),
      (v) => {
        loaded = v;
        watchedDay = v.day;
        if (wanted !== undefined && wanted > v.day) history.replaceState(null, '', formatRoute({ name: 'timeline' })); // a future day is today
        paint();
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
  subscribe(wanted);

  const stopTick = ctx.ticker.onTick((n) => {
    now = n;
    // A plain #/timeline follows today: at home midnight the view moves to the new day.
    if (wanted === undefined && loaded && dayKeyOf(n, loaded.homeZone) !== watchedDay) {
      signature = '';
      subscribe(undefined);
      return;
    }
    paint();
  });
  return () => {
    stopWatch();
    stopTick();
  };
};
