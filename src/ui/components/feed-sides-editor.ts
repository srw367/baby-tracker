// The side totals of a stopped breast feed and "Edit sides" (#57, design outings-and-growth.md 8.1 to 8.3, ADR 0054).
// Holds the working list; nothing is stored until the screen saves it. The rules are in domain/feed-sides.ts and
// view/feed-sides-vm.ts.
import { addSwitch, moveSwitch, noLength, removeSwitch, setEnd, setSide, switchLimits, touches } from '../../domain/feed-sides';
import type { Sides, SidesResult } from '../../domain/feed-sides';
import type { BreastSegment, IanaZone, Side, UtcMs } from '../../domain/types';
import { formatClock } from '../../time/format';
import { instantsAt, toLocalParts } from '../../time/zones';
import type { AppContext } from '../context';
import { h } from '../dom';
import { boxText, parseRowTime } from '../view/catch-up-vm';
import type { Half, Toggle } from '../view/catch-up-vm';
import { fittingTimes, readAdd, readMove, refusalText, sideTimeLabel, tooLong, totalsText } from '../view/feed-sides-vm';
import type { Reading, Refusal } from '../view/feed-sides-vm';
import type { TimeChoice } from '../view/time-vm';
import { sideText } from '../view/timer-vm';
import { createRowTimeBox } from './row-time-box';
import type { RowTimeBox } from './row-time-box';

const TYPE_A_TIME = 'Type a time like 7:45';
const WHICH = 'Which time?';

export interface FeedSidesEditor {
  el: HTMLElement;
  /** The working list, with a Start or End on "Now" at this moment. */
  sides(): Sides;
  setStart(c: TimeChoice): void;
  setEnd(c: TimeChoice): void;
  /** A box is refused, unanswered or unreadable. */
  pending(): boolean;
  /** A box holds text not yet taken, or one that can't be read. */
  holdsText(): boolean;
  /** Focuses the first such box and marks its message; true when there is one. */
  focusPending(): boolean;
  dispose(): void;
}

/** One time box with its message and its "Which time?" buttons: a side's "from", or "New switch time". */
interface Slot {
  time: RowTimeBox;
  message: HTMLElement;
  question: HTMLElement;
  questionText: HTMLElement;
  buttons: HTMLElement;
  /** What the box holds that was not applied; `raw` is read again when the list changes. */
  pending: null | { kind: 'unreadable' } | { kind: 'refused'; raw: string } | { kind: 'asking'; raw: string; times: UtcMs[] };
  /** The text and toggle last written into the box; '' = write it again. */
  written: string;
  offered: string; // the times the buttons are built for
}

interface Row {
  el: HTMLElement;
  label: HTMLElement;
  chips: HTMLElement;
  sideButtons: Array<{ side: Side; b: HTMLElement }>;
  gap: HTMLElement;
  from: HTMLElement; // side 1 only
  zoneName: HTMLElement;
  remove: HTMLElement | null;
  slot: Slot | null; // null for side 1
}

// Written only when it changed: rewriting a button's text can make WebKit drop a tap that is in progress.
const setText = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.textContent = text;
};
const setAttr = (el: Element, name: string, value: string): void => {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
};
const halfOf = (t: UtcMs, zone: IanaZone): Half => (toLocalParts(t, zone).hour >= 12 ? 'PM' : 'AM');

export function createFeedSidesEditor(o: {
  stored: BreastSegment[];
  homeZone: IanaZone;
  ctx: Pick<AppContext, 'now' | 'ticker'>;
  /** The end moved without the End field: a side after a break was removed, or a feed with no length moved (#318). */
  endMoved(end: TimeChoice, zone: IanaZone): void;
}): FeedSidesEditor {
  let list: Sides = o.stored.map((s) => ({ ...s }));
  let startNow = false;
  let endNow = false;
  let lastStart = '';
  let lastEnd = '';
  let endEntered = false;
  // A feed stored with no length (#318): until the parent enters an End, the End follows the Start.
  const unmeasured = noLength(o.stored);
  let followed: UtcMs | null = o.stored[o.stored.length - 1]!.end; // the End the field shows while it follows; null = "Now"
  /** How many leading sides have no time of their own. Only a switch edit changes it, and it is 0 for a feed with a length. */
  const untimed = (s: Sides): number => {
    const i = s.findIndex((x) => x.end !== x.start);
    return !unmeasured ? 0 : i < 0 ? s.length : i;
  };
  let lead = untimed(o.stored);
  let open = false;
  let rows: Row[] = [];
  let add: Slot | null = null;

  // The first side starts at `at`. The sides with no time of their own move with it (#318), up to the start of the first
  // side that has one. An entered End stays. With a length stored, only that first start moves (lead = 0).
  const moveStart = (s: Sides, at: UtcMs): Sides => {
    const by = at - s[0]!.start;
    return s.map((x, i) => (i > lead ? x : { ...x, start: x.start + by, end: i === lead || (endEntered && i === s.length - 1) ? x.end : x.end! + by }));
  };

  const current = (): Sides => {
    const now = o.ctx.now();
    let s = list;
    if (startNow) s = moveStart(s, now);
    if (endNow) s = setEnd(s, now);
    return s;
  };

  const totals = h('p', {});
  const editBtn = h('button', { type: 'button', class: 'btn' }, 'Edit sides');
  const rowList = h('div', {});
  const addBtn = h('button', { type: 'button', class: 'btn', 'aria-label': 'Add switch' }, '+ Add switch');
  const ends = h('span', {});
  const addHolder = h('div', {});
  const panel = h('div', {}, rowList, h('div', { class: 'side-foot' }, addBtn, ends), addHolder);
  panel.hidden = true;
  const el = h('section', { class: 'card segments' }, totals, editBtn, panel);

  // ---- time boxes -------------------------------------------------------------------

  const slots = (): Slot[] => [...rows.flatMap((r) => (r.slot ? [r.slot] : [])), ...(add ? [add] : [])];
  const indexOf = (slot: Slot): number => rows.findIndex((r) => r.slot === slot);
  const read = (slot: Slot, sides: Sides, raw: string): Reading => {
    const typed = parseRowTime(raw)!.typed;
    const toggle = slot.time.toggleState();
    const half = toggle.explicit ? toggle.ampm : null;
    return slot === add ? readAdd(sides, typed, half) : readMove(sides, indexOf(slot), typed, half);
  };

  const say = (slot: Slot, text: string): void => {
    setText(slot.message, text);
    slot.message.hidden = text === '';
    if (text === '') slot.message.removeAttribute('data-blocking');
  };

  /** "Must be between 9:00 PM and 9:20 PM.": the limits in the zones of the sides they belong to. */
  const refusal = (slot: Slot, sides: Sides, r: Refusal): string => {
    const i = slot === add ? -1 : indexOf(slot);
    const afterZone = (i < 0 ? sides[0]! : sides[i]!).startZone;
    const beforeZone = (i < 0 ? sides[sides.length - 1]! : sides[i]!).startZone;
    return refusalText(r, { after: (t) => sideTimeLabel(t, afterZone, o.homeZone), before: (t) => sideTimeLabel(t, beforeZone, o.homeZone) });
  };

  const closeAdd = (): void => {
    add = null;
    addHolder.replaceChildren();
  };

  /** Puts the switch of `slot` at `at`: moves it, or adds it. */
  const apply = (slot: Slot, at: UtcMs): boolean => {
    const sides = current();
    const adding = slot === add;
    // The new side comes right after the one that is split. Its start alone may be another side's start too.
    const split = adding ? sides.findIndex((s) => at > s.start && at < s.end!) : -1;
    const result: SidesResult = adding ? addSwitch(sides, at) : moveSwitch(sides, indexOf(slot), at);
    if (!result.ok) return false;
    list = result.sides;
    lead = untimed(list);
    slot.pending = null;
    slot.written = '';
    say(slot, '');
    if (adding) {
      closeAdd();
      rows.splice(split + 1, 0, makeRow(true));
      rowList.insertBefore(rows[split + 1]!.el, rows[split + 2]?.el ?? null);
    }
    return true;
  };

  /** Reads what the box holds: one fit is applied, none says why, more are asked. True when the list changed. */
  const evaluate = (slot: Slot, raw: string): boolean => {
    const sides = current();
    const r = read(slot, sides, raw);
    if ('times' in r) {
      // With one reading on a switch already, the others are offered and none is taken.
      if (!r.onSwitch && r.times.length === 1 && apply(slot, r.times[0]!)) return true;
      slot.pending = { kind: 'asking', raw, times: r.times };
      say(slot, r.onSwitch ? refusal(slot, sides, { reason: 'on-switch' }) : '');
      return false;
    }
    slot.pending = { kind: 'refused', raw };
    say(slot, refusal(slot, sides, r));
    return false;
  };

  /** Start, End or a side changed: a refused or unanswered box is read again. */
  const reread = (): void => {
    for (let again = true; again; ) {
      again = false;
      for (const slot of slots()) {
        const p = slot.pending;
        if (p && p.kind !== 'unreadable' && evaluate(slot, p.raw)) {
          again = true; // the list changed: start over
          break;
        }
      }
    }
  };
  const changed = (): void => {
    reread();
    paint();
  };

  const makeSlot = (label: string, toggle: Toggle, emptied: (slot: Slot) => void): Slot => {
    const message = h('p', { class: 'field-error', role: 'alert' });
    message.hidden = true;
    const questionText = h('p', { class: 'field-hint' }, WHICH);
    const buttons = h('div', { class: 'chips' });
    const question = h('div', {}, questionText, buttons);
    question.hidden = true;
    const time = createRowTimeBox({
      label,
      text: '',
      toggle,
      resolve: (raw, tg) => {
        const parsed = parseRowTime(raw);
        return parsed ? { text: raw, toggle: { ampm: parsed.ampm ?? tg.ampm, explicit: tg.explicit } } : null;
      },
      changed: (text) => {
        // Leaving the box can add the switch and close it before its own AM/PM is pressed (with a keyboard).
        if (slot !== add && indexOf(slot) < 0) return;
        if (text === '') emptied(slot);
        else evaluate(slot, text);
        changed();
      },
      rejected: () => {
        slot.pending = { kind: 'unreadable' };
        say(slot, TYPE_A_TIME);
        paint();
      },
    });
    const slot: Slot = { time, message, question, questionText, buttons, pending: null, written: '', offered: '' };
    return slot;
  };

  /** The times a side or an open question offers, each in the zone of its side, with the side's own time pressed. */
  const paintQuestion = (slot: Slot, times: UtcMs[], pressed: UtcMs | null, zoneOf: (t: UtcMs) => IanaZone): void => {
    const key = times.map((t) => `${t} ${zoneOf(t)}`).join(' ');
    if (slot.offered !== key) {
      slot.offered = key;
      slot.buttons.replaceChildren(
        ...times.map((t) => {
          const b = h('button', { type: 'button', class: 'chip', 'data-at': String(t) }, sideTimeLabel(t, zoneOf(t), o.homeZone));
          b.addEventListener('click', () => {
            // Leaving the box applies newer text inside this same click and takes this button away: the newer text wins.
            if (b.isConnected && apply(slot, t)) changed();
          });
          return b;
        }),
      );
    }
    for (const b of Array.from(slot.buttons.children)) setAttr(b, 'aria-pressed', String(b.getAttribute('data-at') === String(pressed)));
    slot.question.hidden = times.length === 0;
    if (pressed !== null || times.length === 0) {
      slot.questionText.className = 'field-hint';
      slot.questionText.removeAttribute('data-blocking');
    }
  };

  // ---- rows ------------------------------------------------------------------------

  const makeRow = (movable: boolean): Row => {
    const label = h('span', { class: 'side-label' });
    const sideButtons = (['left', 'right'] as const).map((side) => ({ side, b: h('button', { type: 'button', class: 'chip' }, sideText(side)) }));
    const chips = h('div', { class: 'chips', role: 'group' }, ...sideButtons.map((x) => x.b));
    const gap = h('p', { class: 'muted' }, 'break before this');
    const from = h('span', {});
    const zoneName = h('span', {});
    const slot = movable
      ? makeSlot('', { ampm: 'AM', explicit: false }, (s) => {
          s.pending = { kind: 'unreadable' };
          say(s, TYPE_A_TIME);
        })
      : null;
    const remove = movable ? h('button', { type: 'button', class: 'btn' }, 'Remove') : null;
    const line = h('div', { class: 'side-line' }, label, chips, from, ...(slot ? [slot.time.el, zoneName] : []), remove);
    const row: Row = {
      el: h('div', { class: 'side-row' }, gap, line, ...(slot ? [slot.message, slot.question] : [])),
      label,
      chips,
      sideButtons,
      gap,
      from,
      zoneName,
      remove,
      slot,
    };
    for (const { side, b } of sideButtons) {
      b.addEventListener('click', () => {
        list = setSide(current(), rows.indexOf(row), side);
        changed();
      });
    }
    remove?.addEventListener('click', () => {
      const before = current();
      const i = rows.indexOf(row);
      list = removeSwitch(before, i);
      lead = untimed(list);
      rows.splice(i, 1);
      row.el.remove();
      const end = list[list.length - 1]!;
      if (end.end !== before[before.length - 1]!.end) {
        endNow = false;
        lastEnd = '';
        o.endMoved({ mode: 'at', at: end.end!, via: 'picker' }, end.endZone!);
      }
      changed();
    });
    return row;
  };

  const paintRow = (row: Row, sides: Sides, i: number): void => {
    const s = sides[i]!;
    const name = `Side ${i + 1}`;
    setText(row.label, name);
    setAttr(row.chips, 'aria-label', name);
    for (const { side, b } of row.sideButtons) setAttr(b, 'aria-pressed', String(s.side === side));
    row.gap.hidden = i === 0 || touches(sides, i);
    const slot = row.slot;
    if (!slot) {
      setText(row.from, `from ${sideTimeLabel(s.start, s.startZone, o.homeZone)}`);
      return;
    }
    setText(row.from, 'from');
    setAttr(slot.time.input, 'aria-label', `${name} from`);
    setAttr(row.remove!, 'aria-label', `Remove side ${i + 1}`);
    // The abbreviation, when a Timeline time would carry one.
    const clock = formatClock(s.start, s.startZone);
    setText(row.zoneName, sideTimeLabel(s.start, s.startZone, o.homeZone).slice(clock.length).trim());

    // A box that was not applied keeps what was typed.
    if (!slot.pending) {
      const p = toLocalParts(s.start, s.startZone);
      const text = boxText(p);
      const toggle = { ampm: halfOf(s.start, s.startZone), explicit: slot.time.toggleState().explicit };
      const next = `${text} ${toggle.ampm}`;
      if (slot.written !== next) {
        slot.written = next;
        slot.time.set(text, toggle);
      }
    }

    if (slot.pending?.kind === 'asking') paintQuestion(slot, slot.pending.times, null, () => s.startZone);
    else paintQuestion(slot, slot.pending ? [] : repeated(sides, i), s.start, () => s.startZone);
  };

  /** Both instants of a side that starts in a repeated hour, when both fit: typing the same digits changes nothing. */
  const repeated = (sides: Sides, i: number): UtcMs[] => {
    const s = sides[i]!;
    const p = toLocalParts(s.start, s.startZone);
    if (instantsAt(p, s.startZone).length < 2 || tooLong(sides)) return [];
    const { after, before } = switchLimits(sides, i);
    const times = fittingTimes({ hour: p.hour, minute: p.minute, h24: true }, null, after, before, s.startZone, s.start);
    return times.length > 1 ? times : [];
  };

  function paint(): void {
    const sides = current();
    // "No length logged" is for a feed stored that way; one with a length reads 0:00 on its way to another time.
    const none = unmeasured && noLength(sides);
    setText(totals, totalsText(sides, open, none));
    if (!open) return;
    rows.forEach((row, i) => paintRow(row, sides, i));
    const last = sides[sides.length - 1]!;
    // With no length logged no end is named: "ends 9:00 PM" under "from 9:00 PM" would read as a length of nothing (#318).
    setText(ends, none ? '' : `ends ${sideTimeLabel(last.end!, last.startZone, o.homeZone)}`);
    // A new switch is read in the zone of the side it would split.
    const zoneAt = (t: UtcMs) => (sides.find((s) => t > s.start && t < s.end!) ?? sides[0]!).startZone;
    if (add) paintQuestion(add, add.pending?.kind === 'asking' ? add.pending.times : [], null, zoneAt);
  }

  // ---- controls ---------------------------------------------------------------------

  editBtn.addEventListener('click', () => {
    open = true;
    editBtn.hidden = true;
    panel.hidden = false;
    rows = list.map((_, i) => makeRow(i > 0));
    rowList.replaceChildren(...rows.map((r) => r.el));
    paint();
  });

  addBtn.addEventListener('click', () => {
    if (add) {
      add.time.input.focus();
      return;
    }
    const first = current()[0]!;
    // Emptied: nothing is waiting any more. It closes on Enter or when it is left.
    const slot = makeSlot('New switch time', { ampm: halfOf(first.start, first.startZone), explicit: false }, (s) => {
      s.pending = null;
      say(s, '');
    });
    const isEmpty = (): boolean => add === slot && slot.time.input.value.trim() === '';
    slot.time.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && isEmpty()) closeAdd();
    });
    // Deferred: the box is not removed inside its own blur. Its AM/PM does not leave it (holdPress).
    slot.time.input.addEventListener('blur', () => {
      setTimeout(() => {
        if (isEmpty() && document.activeElement !== slot.time.input) closeAdd();
      }, 0);
    });
    add = slot;
    addHolder.replaceChildren(h('div', { class: 'side-row' }, h('div', { class: 'side-line' }, h('span', { class: 'side-label' }, 'New switch'), slot.time.el), slot.message, slot.question));
    slot.time.input.focus();
  });

  paint();
  const off = o.ctx.ticker.onTick(() => {
    if (startNow || endNow) paint();
  });

  return {
    el,
    sides: current,
    setStart(c) {
      const key = JSON.stringify(c);
      if (key === lastStart) return; // the form also reports place and comment changes
      lastStart = key;
      startNow = c.mode === 'now';
      if (c.mode === 'at') list = moveStart(list, c.at);
      if (unmeasured && !endEntered) {
        const last = current()[list.length - 1]!;
        const end = startNow ? null : last.end;
        if (end !== followed) {
          followed = end;
          o.endMoved(end === null ? { mode: 'now' } : { mode: 'at', at: end, via: 'picker' }, last.endZone!);
        }
      }
      changed();
    },
    setEnd(c) {
      const key = JSON.stringify(c);
      if (key === lastEnd) return;
      lastEnd = key;
      endEntered = true;
      endNow = c.mode === 'now';
      if (c.mode === 'at') list = setEnd(list, c.at);
      changed();
    },
    pending: () => slots().some((s) => s.pending !== null),
    holdsText: () => slots().some((s) => s.time.holdsText()),
    focusPending() {
      const slot = slots().find((s) => s.pending !== null);
      if (!slot) return false;
      if (slot.pending!.kind === 'asking') {
        slot.questionText.className = 'field-error';
        slot.questionText.setAttribute('data-blocking', '');
      } else slot.message.setAttribute('data-blocking', '');
      slot.time.input.focus({ preventScroll: true }); // the line by Save does the scrolling
      return true;
    },
    dispose: off,
  };
}
