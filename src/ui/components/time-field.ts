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
  /** True while the typed text is not a time (the form must not save). */
  invalid(): boolean;
  /** The typed box is not empty, and its text is not yet taken or can't be read: it counts as typed (#153). */
  holdsText(): boolean;
  /**
   * When the typed text is unreadable: shows its error, focuses the box and returns true (the form must not save).
   * `keepPlace` does not scroll to the box: the form says the reason by its button (#126).
   */
  focusInvalid(keepPlace?: boolean): boolean;
  showError(message: string): void;
  /** Sets the shown time and the zone it is read in, without calling onChange. */
  show(c: TimeChoice, zone: IanaZone): void;
  /** The last chosen time was not stored (#128): the same time typed again is a change. */
  notSaved(): void;
  dispose(): void;
  /** Locks every control of the field while the screen saves what it showed (#132). */
  setDisabled(disabled: boolean): void;
}

const TYPED_ERROR = 'Type a time like 7:45';
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const isoDay = (d: LocalDay) => `${pad(d.year, 4)}-${pad(d.month)}-${pad(d.day)}`;
const sameDay = (a: LocalDay, b: LocalDay) => a.year === b.year && a.month === b.month && a.day === b.day;

export function createTimeField(
  ctx: Pick<AppContext, 'ticker' | 'now'>,
  o: { label: string; zone: IanaZone; homeZone: IanaZone; initial: TimeChoice; onChange(c: TimeChoice): void },
): TimeField {
  let choice = o.initial;
  let zone = o.zone;
  let ampm: 'AM' | 'PM' | null = null;
  let invalid = false;
  let otherOpen = false;
  let plainError = '';
  let unsaved = false;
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
  const dayOfChoice = (): LocalDay => localDay(instant(ctx.now()), zone);
  const todayNow = (): LocalDay => localDay(ctx.now(), zone);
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
    setText(nowChip, selNow ? timeLabel(choice, now, zone, o.homeZone) : 'Now');
    nowChip.setAttribute('aria-pressed', String(selNow));
    for (const { m, b } of offsetChips) {
      const sel = choice.mode === 'at' && choice.via === 'offset' && choice.offsetMin === m;
      setText(b, sel ? timeLabel(choice, now, zone, o.homeZone) : `−${offsetText(m)}`);
      b.setAttribute('aria-pressed', String(sel));
    }
    const dayed = choice.mode === 'at' && (choice.via === 'typed' || choice.via === 'picker');
    const d = dayOfChoice();
    const isToday = dayed && sameDay(d, localDay(now, zone));
    const isYesterday = dayed && sameDay(d, previousDay(localDay(now, zone)));
    const isOther = otherOpen || (dayed && !isToday && !isYesterday);
    todayChip.setAttribute('aria-pressed', String(isToday && !otherOpen));
    yesterdayChip.setAttribute('aria-pressed', String(isYesterday && !otherOpen));
    otherChip.setAttribute('aria-pressed', String(isOther));
    date.hidden = !isOther;
    amChip.setAttribute('aria-pressed', String(ampm === 'AM'));
    pmChip.setAttribute('aria-pressed', String(ampm === 'PM'));
    const showResolved = choice.mode === 'at' && (choice.via === 'typed' || choice.via === 'picker') && !invalid;
    resolved.hidden = !(showResolved || previewLabel !== '');
    if (previewLabel !== '') setText(resolved, previewLabel);
    else if (showResolved && choice.mode === 'at') setText(resolved, timeLabel({ ...choice, via: 'typed' }, now, zone, o.homeZone));
  };
  // The field's current day (ADR 0043 amendment 1): set by the day chips, the date and by Now / offset chips (the day of that instant).
  let dayState: LocalDay = dayOfChoice();
  let previewLabel = '';
  let typedDirty = false;
  const isChoice = (at: UtcMs) => !unsaved && choice.mode === 'at' && choice.via === 'typed' && choice.at === at;
  const emit = (c: TimeChoice) => {
    if (c.mode === 'at' && c.via === 'typed' && isChoice(c.at)) return; // nothing changed: no write
    unsaved = false;
    choice = c;
    paint(ctx.now());
    o.onChange(c);
  };
  const clearTyped = () => {
    typed.value = '';
    ampm = null;
    invalid = false;
    otherOpen = false;
    previewLabel = '';
    showErr();
  };
  const place = (c: TimeChoice) => {
    clearTyped();
    unsaved = false;
    choice = c;
    dayState = dayOfChoice();
    syncDate();
    paint(ctx.now());
  };
  const set = (c: TimeChoice) => {
    place(c);
    o.onChange(c);
  };
  nowChip.addEventListener('click', () => set({ mode: 'now' }));
  for (const { m, b } of offsetChips) b.addEventListener('click', () => set(chooseOffset(m as OffsetMin, ctx.now())));

  // The typed state (day + text + AM/PM) to an instant. Empty text keeps the current time of day. Null when the text is not a time.
  const resolveState = (): UtcMs | null => {
    const now = ctx.now();
    let parsed = parseTyped(typed.value);
    if (!parsed) {
      if (typed.value.trim() !== '') return null;
      const p = toLocalParts(instant(now), zone);
      parsed = ampm === null ? { hour: p.hour, minute: p.minute, h24: true } : { hour: p.hour % 12 || 12, minute: p.minute, h24: false };
    }
    return resolveTyped(dayState, parsed, ampm, now, zone);
  };
  // Commits the typed state as the choice (change / Enter / a chip tap). An unreadable or empty box keeps the previous choice.
  const commit = (needText = false) => {
    previewLabel = '';
    typedDirty = false;
    const at = needText && typed.value.trim() === '' ? null : resolveState();
    if (at === null) {
      invalid = true;
      showErr();
      paint(ctx.now());
      return;
    }
    invalid = false;
    if (isChoice(at)) {
      showErr();
      return; // nothing changed (Enter then blur): no second write, and a refusal message stays
    }
    plainError = '';
    showErr();
    emit({ mode: 'at', at, via: 'typed' });
  };
  const setDay = (d: LocalDay) => {
    dayState = d;
    date.value = isoDay(d);
    commit();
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
      commit();
    });
  }
  // While typing only the result line previews; the choice (and so any write) changes on change / Enter.
  typed.addEventListener('input', () => {
    typedDirty = true;
    invalid = false;
    showErr();
    const at = typed.value.trim() === '' ? null : resolveState();
    previewLabel = at === null ? '' : timeLabel({ mode: 'at', at, via: 'typed' }, ctx.now(), zone, o.homeZone);
    paint(ctx.now());
  });
  typed.addEventListener('change', () => commit(true));
  typed.addEventListener('blur', () => {
    if (typedDirty) commit(true);
  });
  typed.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commit(true);
  });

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
    invalid: () => invalid,
    holdsText: () => typed.value.trim() !== '' && (typedDirty || invalid),
    focusInvalid(keepPlace = false) {
      if (!invalid) return false;
      showErr();
      typed.focus({ preventScroll: keepPlace });
      return true;
    },
    showError(message) {
      plainError = message;
      showErr();
    },
    show(c, z) {
      zone = z;
      plainError = '';
      place(c);
    },
    notSaved() {
      unsaved = true;
    },
    setDisabled(disabled) {
      for (const c of el.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')) c.disabled = disabled;
    },
    dispose: off,
  };
}
