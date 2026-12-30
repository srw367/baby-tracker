// Texts of the questions about two look-alikes (D-12, docs/design/same-event.md 3 and 4). Pure: records in, text out.
// The medicine texts state what was logged and nothing else (F-21). User text always travels as { user } (P-09).
import { doseText } from '../../domain/care-measurements';
import type { Ask, Question } from '../../domain/same-event';
import type { DayKey, Entry, IanaZone, UtcMs, Uuid } from '../../domain/types';
import { dayKeyOf } from '../../time/days';
import { clockLabel, parentLabel, rowVm } from './timeline-vm';

export type Part = string | { user: string };

export interface TwiceInput {
  question: Question;
  homeZone: IanaZone;
  now: UtcMs;
  deviceId: Uuid;
  names: ReadonlyMap<Uuid, string>;
  units: 'us' | 'metric';
}
export interface CardVm {
  n: 1 | 2;
  time: string;
  title: Part[];
  details: Part[];
  comment: string | null;
  deleted: boolean;
}
export type Choice =
  | { do: 'keep'; id: Uuid; label: string; confirm?: Confirm }
  | { do: 'both'; label: string }
  | { do: 'back'; id: Uuid; label: string }
  | { do: 'leave'; label: string; confirm?: Confirm };
export interface Confirm {
  title: string;
  lines: Part[][];
  yes: string;
}
export interface TwiceVm {
  heading: 'Logged twice?' | 'Deleted';
  medicine: boolean;
  intro: Part[][];
  cards: CardVm[];
  beside: Array<{ label: string; items: Part[][] }>;
  choices: Choice[];
}

const DONE: Record<Choice['do'], string> = { keep: '1 entry removed.', both: 'Both kept.', back: 'Entry is back.', leave: 'Left deleted.' };
export const doneText = (c: Choice): string => DONE[c.do];
export const NOTHING_LEFT_TEXT = 'Nothing left to check.';
export const CHANGED_TEXT = 'These entries changed. Look again.';
export const SAVE_FAILED_TEXT = "Couldn't save. Nothing was changed.";

function apart(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min === 0) return 'less than 1 min apart';
  return min < 120 ? `${min} min apart` : `${Math.round(min / 60)} h apart`;
}

function intro(q: Question): Part[][] {
  const a = q.a.entry;
  const b = q.b?.entry;
  const cards = b ? [a, b] : [a];
  const deleted = cards.map((e, i) => (e.deleted === 1 ? i + 1 : 0)).filter((n) => n > 0);
  const all = deleted.length === cards.length;
  if (q.ask === 'two') {
    return [[`These were kept as two events. ${all && b ? 'Both entries are deleted.' : `${deleted[0]} is deleted.`}`]];
  }
  if (q.ask === 'changed' && b) {
    const removed = deleted[0] ?? 1;
    return [[`${removed} was removed because it looked like ${3 - removed}. They differ now.`]];
  }
  if (!b) return [];
  const gap = apart(Math.abs(b.start - a.start));
  const onePhone = a.createdBy === b.createdBy;
  const medicine = a.kind === 'medicine';
  const first: Part[] = q.copies
    ? [q.copies === 'same' ? 'Both were brought back from the same deleted entry.' : 'Both were brought back.']
    : medicine
      ? onePhone ? [`Both were logged on one phone, ${gap}.`] : [{ user: a.details.medicineName }, ` was logged on both phones, ${gap}.`]
      : [q.ask === 'gone' ? `These looked like one event, ${gap}.` : `These were logged on different phones, ${gap}.`];
  if (q.ask === 'gone') return medicine && !q.copies ? [[...first, ' Both entries are deleted.']] : [first, ['Both entries are deleted.']];
  return [first, [medicine ? 'Is this one dose or two?' : 'Totals may count both until you choose.']];
}

export function buildTwiceVm(i: TwiceInput): TwiceVm {
  const q = i.question;
  const shown = [q.a, ...(q.b ? [q.b] : [])].map((s) => s.entry);
  const medicine = q.a.entry.kind === 'medicine';
  const days = new Set(shown.map((e) => dayKeyOf(e.start, i.homeZone)));
  const today = dayKeyOf(i.now, i.homeZone);
  // A date shows when the two are on different days, or not on today: the row text adds it to a time of another day.
  const day: DayKey = days.size === 1 && days.has(today) ? today : ('' as DayKey);
  const row = (e: Entry) => rowVm(e, { day, homeZone: i.homeZone, now: i.now, deviceId: i.deviceId, names: i.names, units: i.units });
  const clock = (e: Entry) => clockLabel(e.start, i.homeZone);
  const titleOf = (e: Entry): Part[] => {
    const r = row(e);
    return r.titleUser === undefined ? [r.title] : [r.title, ' \u00b7 ', { user: r.titleUser }];
  };

  const cards: CardVm[] = shown.map((e, n) => {
    const r = row(e);
    return { n: (n + 1) as 1 | 2, time: r.time, title: titleOf(e), details: r.details, comment: r.comment, deleted: e.deleted === 1 };
  });

  const besideItem = (e: Entry): Part[] => [
    `${row(e).time} `,
    ...titleOf(e),
    ...(e.kind === 'medicine' ? [` \u00b7 ${doseText(e.details.dose)}`] : []),
  ];
  const beside = ([['Also logged then:', 0], ['Also deleted:', 1]] as const)
    .map(([label, deleted]) => ({ label, items: q.nearby.filter((e) => e.deleted === deleted).map(besideItem) }))
    .filter((x) => x.items.length > 0);

  /** "Tylenol · 5 mL · 3:14 AM · Other phone" */
  const named = (e: Entry): Part[] =>
    e.kind === 'medicine'
      ? [{ user: e.details.medicineName }, ` \u00b7 ${doseText(e.details.dose)} \u00b7 ${row(e).time} \u00b7 `, parentLabel(e.createdBy, i.deviceId, i.names)]
      : [];

  const choices: Choice[] = [];
  const label = (n: number, e: Entry) => `${n + 1} \u00b7 ${clock(e)}`;
  if (q.ask === 'twice') {
    shown.forEach((e, n) => {
      const other = shown[1 - n]!;
      const keep: Choice = { do: 'keep', id: e.id, label: `${medicine ? 'One dose: keep only' : 'Keep only'} ${label(n, e)}` };
      if (medicine) keep.confirm = { title: 'Remove this entry?', lines: [named(other)], yes: 'Remove' };
      choices.push(keep);
    });
    choices.push({ do: 'both', label: medicine ? 'Two doses: keep both' : 'Keep both' });
  } else {
    const deleted = shown.filter((e) => e.deleted === 1);
    shown.forEach((e, n) => {
      if (e.deleted === 1) choices.push({ do: 'back', id: e.id, label: `Bring back ${label(n, e)}` });
    });
    const leave: Choice = { do: 'leave', label: deleted.length > 1 ? 'Leave both deleted' : 'Leave deleted' };
    if (medicine) leave.confirm = { title: deleted.length > 1 ? 'Leave these deleted?' : 'Leave this deleted?', lines: deleted.map(named), yes: 'Leave deleted' };
    choices.push(leave);
  }

  return { heading: q.ask === 'twice' ? 'Logged twice?' : 'Deleted', medicine, intro: intro(q), cards, beside, choices };
}

// ---- Home and the import result (design 3) ----------------------------------------------------

export interface OlderCounts {
  medicine: number;
  other: number;
  /** How many of them are about deleted entries. */
  deleted: number;
}
export interface HomeFlags {
  all: { title: string; second: string | null } | null;
  medicine: string | null;
}

const events = (n: number) => (n === 1 ? 'event' : 'events');
export const loggedTwiceText = (n: number): string => `${n} ${events(n)} may be logged twice`;
export const deletedText = (n: number): string => `${n} deleted ${events(n)} to check`;

/** `recent`: the open questions of the last 7 days. `older`: what the last full search counted. */
export function homeFlags(recent: ReadonlyArray<{ ask: Ask; a: { entry: Entry } }>, older: OlderCounts): HomeFlags {
  const olderAll = older.medicine + older.other;
  const total = recent.length + olderAll;
  const deleted = recent.filter((q) => q.ask !== 'twice').length + Math.min(older.deleted, olderAll);
  const all =
    total === 0
      ? null
      : deleted === 0
        ? { title: loggedTwiceText(total), second: 'Totals may count both.' }
        : { title: deleted === total ? deletedText(total) : `${total} events to check`, second: null };
  const med = recent.filter((q) => q.a.entry.kind === 'medicine');
  const medicine =
    med.length > 0
      ? med.some((q) => q.ask === 'twice') ? 'Medicine: one dose or two?' : 'Medicine: deleted entry to check'
      : older.medicine > 0 ? 'Medicine: older entry to check' : null;
  return { all, medicine };
}
