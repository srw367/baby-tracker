// Time field (design 4.1, ADR 0019, ADR 0043): "Now", one-tap past offsets, day chips and a typed time with AM/PM.
import type { IanaZone, UtcMs } from '../../domain/types';
import type { AppContext } from '../context';
import { h } from '../dom';
import { toLocalParts } from '../../time/zones';
import { OFFSETS_MIN, chooseOffset, localDay, offsetText, parseTyped, previousDay, resolveTyped, timeLabel } from '../view/time-vm';
import type { LocalDay, OffsetMin, TimeChoice } from '../view/time-vm';

export interface TimeField {
  el: HTMLElement;
  choice(): TimeChoice;
  showError(message: string): void;
  dispose(): void;
}

const TYPED_ERROR = 'Type a time like 7:45';
const FAR_FUTURE_MS = 10 * 365 * 86_400_000; // an unreadable typed time becomes a "future" instant, so no form saves it
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const isoDay = (d: LocalDay) => `${pad(d.year, 4)}-${pad(d.month)}-${pad(d.day)}`;
const sameDay = (a: LocalDay, b: LocalDay) => a.year === b.year && a.month === b.month && a.day === b.day;

export function createTimeField(
  ctx: Pick<AppContext, 'ticker' | 'now'>,
  o: { label: string; zone: IanaZone; homeZone: IanaZone; initial: TimeChoice; onChange(c: TimeChoice): void },
): TimeField {
  let choice = o.initial;
  let ampm: 'AM' | 'PM' | null = null;
  let invalid = false;
  let otherOpen = false;
  let plainError = '';
  const chip = (): HTMLButtonElement => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' });
  const nowChip = chip();
  const offsetChips = OFFSETS_MIN.map((m) => ({ m, b: chip() }));
  const todayChip = chip();
  todayChip.textContent = 'Today';
  const yesterdayChip = chip();
  yesterdayChip.textContent = 'Yesterday';
  const otherChip = chip();
  otherChip.textContent = 'Other day…';
  const amChip = chip();
  amChip.textContent = 'AM';
  const pmChip = chip();
  pmChip.textContent = 'PM';
  const date = h('input', { type: 'date', class: 'input', 'aria-label': 'Day' });
  date.hidden = true;
  const typed = h('input', { type: 'text', inputmode: 'numeric', class: 'input', 'aria-label': 'Type the time', placeholder: '7:45', autocomplete: 'off' });
  const resolved = h('p', { class: 'field-hint' });
  resolved.hidden = true;
  const error = h('p', { class: 'field-error', role: 'alert', id: `err-time-${o.label}` });
  error.hidden = true;

  const instant = (now: UtcMs): UtcMs => (choice.mode === 'now' ? now : choice.at);
  const dayOfChoice = (): LocalDay => localDay(instant(ctx.now()), o.zone);
  const todayNow = (): LocalDay => localDay(ctx.now(), o.zone);
  const syncDate = () => {
    date.max = isoDay(todayNow());
    date.value = isoDay(dayOfChoice());
  };
  syncDate();

  // Written only when it changed: replacing a button's text node every tick can make WebKit drop a tap that is in progress
  // (the mousedown target is gone at mouseup), which showed as a rare lost chip tap.
  const setText = (b: HTMLElement, text: string) => {
    if (b.textContent !== text) b.textContent = text;
  };
  const showErr = () => {
    const msg = invalid ? TYPED_ERROR : plainError;
    error.textContent = msg;
    error.hidden = msg === '';
    if (msg) typed.setAttribute('aria-invalid', 'true');
    else typed.removeAttribute('aria-invalid');
  };
  const paint = (now: UtcMs) => {
    const selNow = choice.mode === 'now';
    setText(nowChip, selNow ? timeLabel(choice, now, o.zone, o.homeZone) : 'Now');
    nowChip.setAttribute('aria-pressed', String(selNow));
    for (const { m, b } of offsetChips) {
      const sel = choice.mode === 'at' && choice.via === 'offset' && choice.offsetMin === m;
      setText(b, sel ? timeLabel(choice, now, o.zone, o.homeZone) : `−${offsetText(m)}`);
      b.setAttribute('aria-pressed', String(sel));
    }
    const dayed = choice.mode === 'at' && (choice.via === 'typed' || choice.via === 'picker');
    const d = dayOfChoice();
    const isToday = dayed && sameDay(d, localDay(now, o.zone));
    const isYesterday = dayed && sameDay(d, previousDay(localDay(now, o.zone)));
    const isOther = otherOpen || (dayed && !isToday && !isYesterday);
    todayChip.setAttribute('aria-pressed', String(isToday && !otherOpen));
    yesterdayChip.setAttribute('aria-pressed', String(isYesterday && !otherOpen));
    otherChip.setAttribute('aria-pressed', String(isOther));
    date.hidden = !isOther;
    amChip.setAttribute('aria-pressed', String(ampm === 'AM'));
    pmChip.setAttribute('aria-pressed', String(ampm === 'PM'));
    const showResolved = choice.mode === 'at' && (choice.via === 'typed' || choice.via === 'picker') && !invalid;
    resolved.hidden = !showResolved;
    if (showResolved && choice.mode === 'at') setText(resolved, timeLabel({ ...choice, via: 'typed' }, now, o.zone, o.homeZone));
  };
  const emit = (c: TimeChoice) => {
    choice = c;
    paint(ctx.now());
    o.onChange(c);
  };
  const clearTyped = () => {
    typed.value = '';
    ampm = null;
    invalid = false;
    otherOpen = false;
    showErr();
  };
  const set = (c: TimeChoice) => {
    clearTyped();
    choice = c;
    syncDate();
    paint(ctx.now());
    o.onChange(c);
  };
  nowChip.addEventListener('click', () => set({ mode: 'now' }));
  for (const { m, b } of offsetChips) b.addEventListener('click', () => set(chooseOffset(m as OffsetMin, ctx.now())));

  // The typed state (day + text + AM/PM) to a choice. Empty text keeps the current time of day.
  const apply = (day: LocalDay) => {
    const now = ctx.now();
    let parsed = parseTyped(typed.value);
    if (typed.value.trim() !== '' && !parsed) {
      invalid = true;
      showErr();
      emit({ mode: 'at', at: now + FAR_FUTURE_MS, via: 'typed' });
      return;
    }
    invalid = false;
    if (!parsed) {
      const p = toLocalParts(instant(now), o.zone);
      parsed = ampm === null ? { hour: p.hour, minute: p.minute, h24: true } : { hour: p.hour % 12 || 12, minute: p.minute, h24: false };
    }
    plainError = '';
    showErr();
    emit({ mode: 'at', at: resolveTyped(day, parsed, ampm, now, o.zone), via: 'typed' });
  };
  const currentDay = (): LocalDay => (choice.mode === 'at' && choice.via === 'typed' && invalid ? savedDay : dayOfChoice());
  let savedDay = dayOfChoice();
  const setDay = (d: LocalDay) => {
    savedDay = d;
    date.value = isoDay(d);
    apply(d);
  };
  todayChip.addEventListener('click', () => {
    otherOpen = false;
    setDay(todayNow());
  });
  yesterdayChip.addEventListener('click', () => {
    otherOpen = false;
    setDay(previousDay(todayNow()));
  });
  otherChip.addEventListener('click', () => {
    otherOpen = true; // only opens the date picker: the time itself does not change until a date is chosen
    date.max = isoDay(todayNow());
    paint(ctx.now());
  });
  const fromDate = () => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.value);
    if (!m) return; // an empty value (iOS "Clear") is ignored: keep the previous choice
    otherOpen = true;
    setDay({ year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) });
  };
  date.addEventListener('input', fromDate);
  date.addEventListener('change', fromDate);
  for (const [b, v] of [[amChip, 'AM'], [pmChip, 'PM']] as const) {
    b.addEventListener('click', () => {
      ampm = ampm === v ? null : v;
      apply(currentDay());
    });
  }
  typed.addEventListener('input', () => {
    if (typed.value.trim() === '') {
      invalid = false;
      showErr();
      return; // cleared: keep the previous choice
    }
    apply(currentDay());
    if (!invalid) showErr();
    else error.hidden = true; // while typing, the message waits for blur or a save tap
  });
  typed.addEventListener('change', showErr);

  paint(ctx.now());
  const off = ctx.ticker.onTick((n) => paint(n));

  const el = h(
    'div',
    { class: 'field time-field', role: 'group', 'aria-label': o.label },
    h('div', { class: 'field-label' }, o.label),
    h('div', { class: 'chips chips-scroll' }, nowChip, ...offsetChips.map((c) => c.b)),
    h('div', { class: 'chips' }, todayChip, yesterdayChip, otherChip),
    date,
    h('div', { class: 'time-typed' }, typed, amChip, pmChip),
    resolved,
    error,
  );
  return {
    el,
    choice: () => choice,
    showError(message) {
      plainError = message;
      showErr();
    },
    dispose: off,
  };
}
