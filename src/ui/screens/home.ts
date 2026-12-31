// Home (#4, #7, #10, #23): date, running timer cards, time since last, today's totals and the quick-log buttons.
// "Today" is the day in the home zone from settings, not the phone's zone (D-11).
import type { Entry, IanaZone, MedicineEntry, TemperatureEntry, Uuid } from '../../domain/types';
import { readingText } from '../../domain/care-measurements';
import { LATEST_TIME_MS, MAX_INTERVAL_MS } from '../../domain/limits';
import type { Question } from '../../domain/same-event';
import { addDays, dayKeyOf } from '../../time/days';
import { SHOW_LIMIT_MS } from '../components/late-list';
import { createTimerCard } from '../components/timer-card';
import type { TimerCard } from '../components/timer-card';
import { unreadableDoseLine } from '../components/unreadable-dose-line';
import { keepingPlaces } from '../components/wait-to-read';
import { breastText, buildHomeVm, clockText, shortDurationText, sinceText, sleepText, volumeText } from '../view/home-vm';
import { homeFlags } from '../view/twice-vm';
import type { OlderCounts } from '../view/twice-vm';
import { CARE_WINDOW_MS as CARE_WINDOW } from '../../repo/care-history';
import type { SyncNotice } from '../../repo/sync';
import type { Screen } from '../context';
import { h } from '../dom';

interface HomeData {
  homeZone: IanaZone;
  unit: 'us' | 'metric';
  dayKey: string;
  running: Entry[];
  dayEntries: Entry[];
  nightEntries: Entry[];
  latest: { feed?: Entry; solids?: Entry; sleep?: Entry; diaper?: Entry };
  medicine: MedicineEntry | undefined;
  temperature: TemperatureEntry | undefined;
  unreadableDose: number | undefined;
  twice: { recent: Question[]; older: OlderCounts };
  notices: SyncNotice[];
}

/** A label and a value; only changed text is repainted. */
function makeCell(attr: string, key: string, label: string, cls: string) {
  const lab = h('span', { class: 'stat-label' }, label);
  const value = h('span', { class: 'stat-value' });
  const el = h('div', { class: cls, [attr]: key }, lab, value);
  return {
    el,
    set: (t: string) => value.textContent !== t && (value.textContent = t),
    setLabel: (t: string) => lab.textContent !== t && (lab.textContent = t),
  };
}
const setText = (el: HTMLElement, t: string) => el.textContent !== t && (el.textContent = t);

export const home: Screen = (root, ctx) => {
  let data: HomeData | null = null;
  let first = true;
  const timers = h('section', { class: 'timers', 'aria-label': 'Running timers' });
  const quick = h('section', { class: 'quick', 'aria-label': 'Quick log' });
  const nowCells = {
    sleep: makeCell('data-now', 'sleep', 'Awake', 'tile'),
    feed: makeCell('data-now', 'feed', 'Last feed', 'tile'),
    diaper: makeCell('data-now', 'diaper', 'Last diaper', 'tile'),
  };
  const nowBox = h('section', { class: 'now-strip', 'aria-label': 'Right now' }, nowCells.sleep.el, nowCells.feed.el, nowCells.diaper.el);
  const name = h('bdi', { class: 'stat-value' });
  const medicineAge = h('span'); // the tile's own text colour: .muted is unreadable on it (#123)
  const temperatureValue = h('span', { class: 'stat-value' });
  const temperatureAge = h('span');
  const medicineTile = h('div', { class: 'tile' }, h('span', { class: 'stat-label' }, 'Last medicine'), name, medicineAge);
  const temperatureTile = h('div', { class: 'tile' }, h('span', { class: 'stat-label' }, 'Last temperature'), temperatureValue, temperatureAge);
  const careTiles = h('section', { class: 'now-strip care-tiles', 'aria-label': 'Recent care' }, medicineTile, temperatureTile);
  careTiles.hidden = true;
  // #294: an older dose on the tile, or none, must not pass for the last one. Nothing of the record itself is shown.
  const unreadable = unreadableDoseLine();
  let expiry: ReturnType<typeof setTimeout> | undefined;
  const clearExpiry = () => { if (expiry !== undefined) clearTimeout(expiry); expiry = undefined; };

  // Night card: heading, summary line, bar, facts row; naps divider always shown.
  const nightTitle = h('h2', { class: 'card-title' });
  const nightMain = h('p', { class: 'night-main' });
  const nightWoke = h('span', { class: 'night-woke muted' });
  const nightBar = h('div', { class: 'night-bar', role: 'img', 'data-chart': 'night-bar' });
  const nightFacts = h('p', { class: 'night-facts muted' });
  const nightEmpty = h('p', { class: 'muted' }, 'No night sleep logged');
  const nightBody = h('div', { class: 'night-body' }, h('p', { class: 'night-line' }, nightMain, nightWoke), nightBar, nightFacts);
  const napsLabel = h('span', {});
  const napsTime = h('span', { class: 'stat-value' });
  const napsRow = h('p', { class: 'naps-row' }, napsLabel, napsTime);
  const nightCard = h('section', { class: 'stats-card night-card', 'aria-label': 'Last night' }, nightTitle, nightBody, nightEmpty, napsRow);
  let barKey = '';
  // Unseen until the data is read: a screen that can't read must not say there is none (design 7.4.3). Invisible, not
  // hidden, so that it keeps its room and nothing below moves under a finger (#141).
  nightEmpty.style.visibility = 'hidden';

  const feedsTitle = h('h2', { class: 'card-title' });
  const feedCells = {
    breast: makeCell('data-feed', 'breast', 'Breast', 'tile tile-plain'),
    bottle: makeCell('data-feed', 'bottle', 'Bottle', 'tile tile-plain'),
    solids: makeCell('data-feed', 'solids', 'Solids', 'tile tile-plain'),
  };
  const feedSub = {
    breast: h('span', { class: 'muted' }),
    bottle: h('span', { class: 'muted' }),
    solids: h('span', { class: 'muted' }),
  };
  feedCells.breast.el.append(feedSub.breast);
  feedCells.bottle.el.append(feedSub.bottle);
  feedCells.solids.el.append(feedSub.solids);
  const feedsCard = h('section', { class: 'stats-card', 'aria-label': 'Feeds' }, feedsTitle, h('div', { class: 'tiles3' }, feedCells.breast.el, feedCells.bottle.el, feedCells.solids.el));

  const diapersTitle = h('h2', { class: 'card-title' });
  const wetPill = h('span', { class: 'pill pill-wet' });
  const dirtyPill = h('span', { class: 'pill pill-dirty' });
  const diapersCard = h('section', { class: 'stats-card', 'aria-label': 'Diapers' }, diapersTitle, h('div', { class: 'pills' }, wetPill, dirtyPill));
  // The last card, below the buttons, so that it moves none of them (N-01); the value is blank until the day is read.
  const outside = h('span', { class: 'card-title' });
  const outsideCard = h('section', { class: 'stats-card outside-card', 'aria-label': 'Outside today' }, h('h2', { class: 'card-title' }, 'Outside today'), outside);
  // Direct Catch up button (F-22, #87, #104).
  const catchUpBtn = h('button', { type: 'button', class: 'btn btn-catch-up', 'data-nav': '' }, 'Catch up');
  catchUpBtn.addEventListener('click', () => ctx.nav.go({ name: 'catch-up' }));
  const more = h('section', { class: 'more', 'aria-label': 'Catch up' }, catchUpBtn);
  // D-12 (same-event.md 3): shown only while there is a question. Medicine sits near the top, the other below the log
  // buttons, so that it moves none of them.
  const flagButton = (cls: string) => {
    const b = h('button', { type: 'button', class: cls, 'data-nav': '' }, h('span', {}), h('span', { class: 'muted' }));
    b.hidden = true;
    b.addEventListener('click', () => ctx.nav.go({ name: 'twice' }));
    return b;
  };
  const medicineFlag = flagButton('btn twice-flag twice-medicine');
  const allFlag = flagButton('btn twice-flag');
  const setFlag = (b: HTMLButtonElement, title: string | null, second: string | null) => {
    b.hidden = title === null;
    setText(b.children[0] as HTMLElement, title ?? '');
    setText(b.children[1] as HTMLElement, second ?? '');
  };
  root.append(nowBox, careTiles, unreadable, medicineFlag, nightCard, feedsCard, diapersCard, quick, more, allFlag, outsideCard, timers);
  const stopHead = ctx.server?.homeHead(root, ctx); // above everything, on a connected phone

  // #189: the first read brings the timer cards and care tiles, which push the buttons down. Until it has, has failed or
  // SHOW_LIMIT_MS has passed, the buttons keep their room but are not there. After that Home is in use (ADR 0050).
  let inUse = false;
  const show = () => {
    quick.style.visibility = more.style.visibility = '';
  };
  quick.style.visibility = more.style.visibility = 'hidden';
  // In the query, not the error callback: liveQuery never calls that for AbortError or DatabaseClosedError.
  const shownOnFailure = (query: () => Promise<HomeData>) => () =>
    query().catch((e: unknown) => {
      show();
      throw e;
    });
  const showLimit = setTimeout(() => {
    inUse = true;
    show();
  }, SHOW_LIMIT_MS);

  const vm0 = buildHomeVm({ now: ctx.now(), homeZone: ctx.zone(), running: [] });
  for (const q of [...vm0.quick, { kind: 'medicine', label: 'Meds' } as const, { kind: 'temperature', label: 'Temp' } as const, { kind: 'outing', label: 'Outing' } as const, { kind: 'growth', label: 'Growth' } as const]) {
    const b = h('button', { type: 'button', class: 'btn btn-quick', 'data-log-kind': q.kind, 'data-nav': '' }, q.label);
    b.addEventListener('click', () => ctx.nav.go({ name: 'log', kind: q.kind }));
    quick.append(b);
  }

  // One card per running entry, kept between ticks so a tap is never lost to a repaint.
  const cards = new Map<Uuid, TimerCard>();
  const paint = (now: number) => {
    if (!data) return;
    const running = data.running;
    const vm = buildHomeVm({ now, homeZone: data.homeZone, unit: data.unit, running, dayEntries: data.dayEntries, nightEntries: data.nightEntries, latest: data.latest });
    const zone = data.homeZone;

    const sl = vm.since.sleep;
    nowCells.sleep.setLabel(sl?.state === 'running' ? 'Asleep' : 'Awake');
    nowCells.sleep.set(sl?.state === 'running' ? sleepText(Math.max(0, now - sl.since)) : sinceText(sl));
    nowCells.feed.set(sinceText(vm.since.feed));
    nowCells.diaper.set(sinceText(vm.since.diaper));
    // Once nothing can be saved nothing is refreshed either, so no care tile keeps counting an age (design 7.4.8).
    const inWindow = (start: number | undefined): boolean => !ctx.stopped() && start !== undefined && start <= now && start > now - CARE_WINDOW;
    const visible = (e: Entry | undefined): boolean => inWindow(e?.start);
    const unreadableStart = inWindow(data.unreadableDose) ? data.unreadableDose : undefined;
    unreadable.hidden = unreadableStart === undefined;
    const medicine = visible(data.medicine) ? data.medicine : undefined;
    const temperature = visible(data.temperature) ? data.temperature : undefined;
    medicineTile.hidden = !medicine;
    temperatureTile.hidden = !temperature;
    careTiles.hidden = !medicine && !temperature;
    const age = (start: number) => sinceText({ state: 'ago', since: start, ms: now - start });
    if (medicine) { setText(name, medicine.details.medicineName); setText(medicineAge, age(medicine.start)); }
    if (temperature) {
      setText(temperatureValue, readingText(temperature.details.reading, data.unit === 'metric' ? 'c' : 'f'));
      setText(temperatureAge, age(temperature.start));
    }
    clearExpiry();
    const earliest = Math.min(medicine?.start ?? Infinity, temperature?.start ?? Infinity, unreadableStart ?? Infinity);
    if (Number.isFinite(earliest)) expiry = setTimeout(() => paint(ctx.now()), earliest + CARE_WINDOW - now);

    const t = vm.totals;
    const n = vm.night;
    const nightName = n?.label === 'tonight' ? 'Tonight' : 'Last night';
    setText(nightTitle, nightName);
    if (nightCard.getAttribute('aria-label') !== nightName) nightCard.setAttribute('aria-label', nightName);
    nightBody.hidden = n === null;
    nightEmpty.hidden = n !== null;
    nightEmpty.style.visibility = '';
    if (n) {
      setText(nightMain, `${shortDurationText(n.asleepMs)} asleep`);
      setText(nightWoke, `woke ${n.wakeCount}×`);
      const end = n.lastEnd ?? now;
      const parts = n.segments.map((x) => `${clockText(x.start, zone)} to ${x.running ? 'now' : clockText(x.end, zone)}`);
      const key = `${parts.join(', ')}|${n.lastEnd === null ? now : ''}`;
      if (key !== barKey) {
        barKey = key;
        nightBar.setAttribute('aria-label', `Asleep ${parts.join(', ')}`);
        const span = Math.max(1, end - n.firstStart);
        nightBar.replaceChildren(
          ...n.segments.map((x) => {
            const seg = h('span', { class: 'night-seg' });
            seg.style.left = `${((x.start - n.firstStart) / span) * 100}%`;
            seg.style.width = `${(Math.max(0, x.end - x.start) / span) * 100}%`;
            return seg;
          }),
        );
      }
      setText(nightFacts, `${clockText(n.firstStart, zone)} · longest ${shortDurationText(n.longestMs)} · ${n.lastEnd === null ? 'now' : clockText(n.lastEnd, zone)}`);
    }
    setText(napsLabel, `Naps today · ${t.naps.count}`);
    setText(napsTime, sleepText(t.naps.ms));

    setText(feedsTitle, `Feeds · ${t.feedCount}`);
    feedCells.breast.set(String(t.breastCount));
    setText(feedSub.breast, breastText(t.breastMs.left + t.breastMs.right));
    feedCells.bottle.set(String(t.bottleCount));
    setText(feedSub.bottle, volumeText(t.bottleVolume));
    feedCells.solids.set(String(t.solids.count));
    setText(feedSub.solids, t.solids.lastStart === null ? 'None yet' : clockText(t.solids.lastStart, zone));

    setText(diapersTitle, `Diapers · ${t.diapers.total}`);
    setText(wetPill, `Wet ${t.diapers.wet}`);
    setText(dirtyPill, `Dirty ${t.diapers.dirty}`);
    setText(outside, t.outsideMs > 0 ? sleepText(t.outsideMs) : 'None yet');
    const { recent, older } = data.twice;
    const flags = ctx.server?.flags(recent, older, data.notices) ?? homeFlags(recent, older);
    keepingPlaces(() => {
      setFlag(medicineFlag, flags.medicine, null);
      setFlag(allFlag, flags.all?.title ?? null, flags.all?.second ?? null);
    });
    keepingPlaces(() => paintCards(running, now)); // a card that another one's going or coming moves waits (#141)
  };
  const paintCards = (running: Entry[], now: number) => {
    const live = new Set(running.map((e) => e.id));
    for (const [id, c] of cards) {
      if (!live.has(id)) {
        c.el.remove();
        c.dispose();
        cards.delete(id);
      }
    }
    running.forEach((e, i) => {
      let card = cards.get(e.id);
      // A card that comes up after the first paint waits to be read (#137), as does the rebuild of one still waiting.
      let arrived = inUse && !card;
      if (card && !card.update(e, now)) {
        arrived = card.waiting();
        card.el.remove();
        card.dispose();
        card = undefined;
      }
      if (!card) {
        card = createTimerCard(ctx, e, now, arrived);
        cards.set(e.id, card);
      }
      if (timers.children[i] !== card.el) timers.insertBefore(card.el, timers.children[i] ?? null); // moves nothing when in place
    });
    // The section leads the page only while a timer runs, so the strip is the first element otherwise (S-13.15).
    // Empty, it stays in the page (tests and assistive tech find the region) but at the end, out of the way.
    const top = root.firstElementChild?.classList.contains('server-head') ? root.firstElementChild.nextElementSibling : root.firstElementChild;
    if (running.length > 0 && top !== timers) root.insertBefore(timers, top);
    else if (running.length === 0 && root.lastElementChild !== timers) root.append(timers);
  };

  // The last 7 days are read; older questions come as the numbers of the last full search, whose own 7 days this continues.
  const readTwice = async (now: number): Promise<HomeData['twice']> => {
    try {
      const [counts, search] = await Promise.all([ctx.entries.olderToCheck(), ctx.entries.olderSearch()]);
      const cut = Math.min(now, search.at ?? now) - 7 * 86_400_000;
      const found = await ctx.entries.questions({ from: cut - MAX_INTERVAL_MS, to: LATEST_TIME_MS });
      const recent = found.filter((q) => Math.max(q.a.entry.start, q.b?.entry.start ?? 0) >= cut);
      return { recent, older: { ...counts, deleted: search.deleted } };
    } catch {
      return { recent: [], older: { medicine: 0, other: 0, deleted: 0 } }; // the rest of Home still shows
    }
  };

  // The rest of Home still shows if this read fails. A parent may then not be asked about a medicine, so the failure is
  // written to the console, by its name alone, and the browser tests fail on it. An aborted or closed read is the live
  // query's own doing.
  const readNotices = async (): Promise<SyncNotice[]> => {
    try {
      return (await ctx.server?.notices()) ?? [];
    } catch (e) {
      const name = (e as Error | undefined)?.name ?? 'Error';
      if (name !== 'AbortError' && name !== 'DatabaseClosedError') console.error(`bt: notices not read (${name})`);
      return [];
    }
  };

  // One live query for everything Home reads. It is re-subscribed when the home day rolls over,
  // because midnight changes no stored data.
  let stopWatch: () => void = () => {};
  let watchedDay = '';
  const subscribe = (dayKey: string) => {
    stopWatch();
    watchedDay = dayKey;
    stopWatch = ctx.live.watch<HomeData>(
      shownOnFailure(async () => {
        const [homeZone, unit] = await Promise.all([ctx.settings.getHomeZone(), ctx.settings.getUnits()]);
        const now = ctx.now();
        const key = dayKeyOf(now, homeZone);
        const [running, dayEntries, prevEntries, feed, solids, sleep, diaper, medicine, temperature, unreadableDose, twice, notices] = await Promise.all([
          ctx.entries.listRunning(),
          ctx.entries.listByDay(key, homeZone),
          ctx.entries.listByDay(addDays(key, -1), homeZone),
          ctx.entries.latestByKind('feed'),
          ctx.entries.latestByKind('solids'),
          ctx.entries.latestByKind('sleep'),
          ctx.entries.latestByKind('diaper'),
          ctx.entries.latestCare('medicine', now, { after: now - CARE_WINDOW }),
          ctx.entries.latestCare('temperature', now, { after: now - CARE_WINDOW }),
          ctx.entries.latestUnreadableDose(now, { after: now - CARE_WINDOW }),
          readTwice(now),
          readNotices(),
        ]);
        const seen = new Set(dayEntries.map((e) => e.id));
        const nightEntries = [...prevEntries.filter((e) => !seen.has(e.id)), ...dayEntries];
        return { homeZone, unit, dayKey: key, running, dayEntries, nightEntries, latest: { feed, solids, sleep, diaper }, medicine, temperature, unreadableDose, twice, notices };
      }),
      (v) => {
        data = v;
        watchedDay = v.dayKey;
        paint(ctx.now());
        if (first) {
          first = false;
          inUse = true;
          clearTimeout(showLimit);
          show();
          for (const c of cards.values()) c.opened();
          // After the first frame: the search that is due after an update or an import reads the whole history.
          const found = v.twice.recent.length > 0;
          requestAnimationFrame(() => setTimeout(() => void ctx.entries.keepOlderCurrent(found).catch(() => {})));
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
  const onResume = () => {
    if (document.visibilityState === 'visible') subscribe(data ? dayKeyOf(ctx.now(), data.homeZone) : watchedDay);
  };
  document.addEventListener('visibilitychange', onResume);
  return () => {
    document.removeEventListener('visibilitychange', onResume);
    clearTimeout(showLimit);
    clearExpiry();
    stopWatch();
    stopTick();
    stopHead?.();
    for (const c of cards.values()) c.dispose();
  };
};
