// Catch-up view model (F-22, docs/design/catch-up.md 4.2, 4.3, 5; ADR 0044). Pure: no DOM, no Dexie, no clock.
// A row is what the parent typed (text + AM/PM toggles) and picked; every instant is resolved from it, so the rules are unit-testable.
import { SAME_TIME_MS } from '../../domain/same-event';
import { FUTURE_TOLERANCE_MS, MAX_INTERVAL_MS, SEGMENTS_MAX } from '../../domain/limits';
import type { BottleFeed, Entry, IanaZone, UtcMs } from '../../domain/types';
import { effectiveEnd } from '../../domain/time-rules';
import type { NewEntryInput } from '../../repo/entries';
import { formatClock } from '../../time/format';
import { fromLocal, toLocalParts } from '../../time/zones';
import { checkBottle, MILK_TEXT, parseAmount } from './bottle-vm';
import type { Milk } from './bottle-vm';
import { issueText } from './issue-text';
import { localDay, parseTyped } from './time-vm';
import type { LocalDay, TypedTime } from './time-vm';

export type RowKind = 'diaper' | 'bottle' | 'breast' | 'sleep';
export type Half = 'AM' | 'PM';
export type Toggle = { ampm: Half; explicit: boolean };
export type Wall = { hour: number; minute: number };
export type RowKey = string;

export interface CatchUpRow {
  key: RowKey;
  kind: RowKind;
  startText: string;
  startToggle: Toggle;
  endText: string;
  endToggle: Toggle;
  diaperType: 'wet' | 'dirty' | 'both' | null;
  amountText: string;
  milk: Milk | null;
  sleepType: 'nap' | 'night' | null;
  rating: number | null;
  side: 'left' | 'right' | null;
}

export interface CatchUpCtx {
  day: LocalDay;
  zone: IanaZone;
  now: UtcMs;
  unit: 'us' | 'metric';
  existing: Entry[];
}

export type RowIssue = { key: RowKey; field: 'start' | 'end' | 'details'; code: string };
export type RowWarning = { key: RowKey; code: 'possible-duplicate' | 'long'; kindWord?: 'diaper' | 'bottle' | 'sleep' | 'feed'; at?: UtcMs };
export type Plan = { inputs: NewEntryInput[]; rowsOf: RowKey[][] };

/** Breast sides join one feed when a row starts 0 to 15 min after the previous one ends (ADR 0044). */
export const FEED_JOIN_GAP_MS = 15 * 60_000;
/** Diapers and bottles within this distance of another of the same kind warn (F-22). */
export const DUPLICATE_WINDOW_MS = SAME_TIME_MS;
export const LONG_SLEEP_MS = 14 * 3_600_000;
export const LONG_SIDE_MS = 60 * 60_000;
const KIND_ORDER: Record<RowKind, number> = { diaper: 0, bottle: 1, breast: 2, sleep: 3 };
const isInterval = (k: RowKind): boolean => k === 'breast' || k === 'sleep';

// ---- Times (design 4.3) ---------------------------------------------------------

/** Digits (ADR 0043 forms) only. `ampm` is set only for a 24-hour form (hour 0 or 13-23). */
export function parseRowTime(text: string): { typed: TypedTime; ampm: Half | null } | null {
  if (!/^[0-9:\s]*$/.test(text)) return null;
  const typed = parseTyped(text);
  if (!typed) return null;
  return { typed, ampm: typed.h24 ? (typed.hour >= 12 ? 'PM' : 'AM') : null };
}

/** Wall time from digits + toggle: 12 AM = 0, 12 PM = 12, 1-11 PM = +12. A 24-hour form ignores the toggle. */
export function wallFrom(typed: TypedTime, ampm: Half): Wall {
  if (typed.h24) return { hour: typed.hour, minute: typed.minute };
  return { hour: (typed.hour % 12) + (ampm === 'PM' ? 12 : 0), minute: typed.minute };
}

const halfOf = (hour: number): Half => (hour >= 12 ? 'PM' : 'AM');
const sameDay = (a: LocalDay, b: LocalDay): boolean => a.year === b.year && a.month === b.month && a.day === b.day;
export function nextDay(d: LocalDay): LocalDay {
  const x = new Date(Date.UTC(d.year, d.month - 1, d.day + 1));
  return { year: x.getUTCFullYear(), month: x.getUTCMonth() + 1, day: x.getUTCDate() };
}

export function startAt(w: Wall, day: LocalDay, zone: IanaZone): UtcMs {
  return fromLocal({ ...day, hour: w.hour, minute: w.minute }, zone);
}

/** The wall time an instant shows in `zone` (a time inside a spring-forward gap moves to the real clock reading). */
function wallOf(at: UtcMs, zone: IanaZone): Wall {
  const p = toLocalParts(at, zone);
  return { hour: p.hour, minute: p.minute };
}

/** A start on the chosen day with the toggle. An auto toggle flips once when the result is > 5 min ahead (Today only). */
export function commitStart(text: string, toggle: Toggle, day: LocalDay, now: UtcMs, zone: IanaZone): { wall: Wall; ampm: Half } | null {
  const parsed = parseRowTime(text);
  if (!parsed) return null;
  const explicit = toggle.explicit || parsed.ampm !== null;
  let ampm: Half = parsed.ampm ?? toggle.ampm;
  let at = startAt(wallFrom(parsed.typed, ampm), day, zone);
  if (!explicit && !parsed.typed.h24 && sameDay(day, localDay(now, zone)) && at > now + FUTURE_TOLERANCE_MS) {
    ampm = ampm === 'AM' ? 'PM' : 'AM';
    at = startAt(wallFrom(parsed.typed, ampm), day, zone);
  }
  const wall = wallOf(at, zone);
  return { wall, ampm: halfOf(wall.hour) };
}

/** End on the chosen day, or the next day when that is not after the start. Equal wall times: 'same-as-start'. */
export function endAt(w: Wall, start: UtcMs, day: LocalDay, zone: IanaZone): { at: UtcMs; nextDay: boolean } | 'same-as-start' {
  const s = wallOf(start, zone);
  if (s.hour === w.hour && s.minute === w.minute) return 'same-as-start';
  const same = startAt(w, day, zone);
  if (same > start) return { at: same, nextDay: false };
  return { at: startAt(w, nextDay(day), zone), nextDay: true };
}

/** An explicit toggle (or a 24-hour form) tries only that half; an auto toggle tries both and the first instant after the start wins. */
export function commitEnd(text: string, toggle: Toggle, start: UtcMs, day: LocalDay, zone: IanaZone): { wall: Wall; ampm: Half } | null {
  const parsed = parseRowTime(text);
  if (!parsed) return null;
  const halves: Half[] = parsed.ampm !== null ? [parsed.ampm] : toggle.explicit ? [toggle.ampm] : ['AM', 'PM'];
  let best: { wall: Wall; at: UtcMs } | null = null;
  let fallback: Wall | null = null;
  for (const half of halves) {
    const w = wallFrom(parsed.typed, half);
    fallback ??= w;
    const e = endAt(w, start, day, zone);
    if (e === 'same-as-start') {
      if (halves.length === 1) return { wall: w, ampm: halfOf(w.hour) };
      continue;
    }
    if (best === null || e.at < best.at) best = { wall: w, at: e.at };
  }
  const wall = best ? wallOf(best.at, zone) : fallback!;
  return { wall, ampm: halfOf(wall.hour) };
}

/** Digits + toggle with no start to compare to (an end typed before its start). */
export function typedWall(text: string, toggle: Toggle): { wall: Wall; ampm: Half } | null {
  const parsed = parseRowTime(text);
  if (!parsed) return null;
  const w = wallFrom(parsed.typed, parsed.ampm ?? toggle.ampm);
  return { wall: w, ampm: halfOf(w.hour) };
}

/** What a box shows after a commit: h:mm on the 12-hour clock; the toggle shows the half. */
export const boxText = (w: Wall): string => `${w.hour % 12 || 12}:${String(w.minute).padStart(2, '0')}`;

/** First row, Start: Today = the current half of the day, Yesterday = PM; a later row copies the previous row's Start toggle. */
export function defaultStartToggle(prevStartAmpm: Half | null, day: LocalDay, now: UtcMs, zone: IanaZone): Half {
  if (prevStartAmpm !== null) return prevStartAmpm;
  if (sameDay(day, localDay(now, zone))) return halfOf(toLocalParts(now, zone).hour);
  return 'PM';
}
export const defaultEndToggle = (start: Toggle): Toggle => ({ ampm: start.ampm, explicit: false });

// ---- Resolving a row ---------------------------------------------------------------

export interface ResolvedRow {
  start: UtcMs | null;
  startWall: Wall | null;
  startAmpm: Half | null;
  startIssue: 'start/required' | 'start/unreadable' | null;
  end: UtcMs | null;
  endWall: Wall | null;
  endAmpm: Half | null;
  endNextDay: boolean;
  endIssue: 'end/required' | 'end/unreadable' | 'end/same-as-start' | null;
}

export function resolveRow(row: CatchUpRow, ctx: Pick<CatchUpCtx, 'day' | 'zone' | 'now'>): ResolvedRow {
  const r: ResolvedRow = { start: null, startWall: null, startAmpm: null, startIssue: null, end: null, endWall: null, endAmpm: null, endNextDay: false, endIssue: null };
  const st = row.startText.trim();
  if (st === '') r.startIssue = 'start/required';
  else {
    const c = commitStart(st, row.startToggle, ctx.day, ctx.now, ctx.zone);
    if (!c) r.startIssue = 'start/unreadable';
    else {
      r.startWall = c.wall;
      r.startAmpm = c.ampm;
      r.start = startAt(c.wall, ctx.day, ctx.zone);
    }
  }
  if (!isInterval(row.kind)) return r;
  const et = row.endText.trim();
  if (et === '') {
    r.endIssue = 'end/required';
    return r;
  }
  if (!parseRowTime(et)) {
    r.endIssue = 'end/unreadable';
    return r;
  }
  if (r.start === null) return r;
  const c = commitEnd(et, row.endToggle, r.start, ctx.day, ctx.zone)!;
  const e = endAt(c.wall, r.start, ctx.day, ctx.zone);
  r.endWall = c.wall;
  r.endAmpm = c.ampm;
  if (e === 'same-as-start') r.endIssue = 'end/same-as-start';
  else {
    r.end = e.at;
    r.endNextDay = e.nextDay;
  }
  return r;
}

/** Rows in display order: start instant, then kind, then the order added; a row without a valid start last, in add order. */
export function sortRows(rows: readonly CatchUpRow[], ctx: Pick<CatchUpCtx, 'day' | 'zone' | 'now'>): CatchUpRow[] {
  const keyed = rows.map((row, i) => ({ row, i, start: resolveRow(row, ctx).start }));
  keyed.sort((a, b) => {
    if (a.start === null || b.start === null) return a.start === b.start ? a.i - b.i : a.start === null ? 1 : -1;
    return a.start - b.start || KIND_ORDER[a.row.kind] - KIND_ORDER[b.row.kind] || a.i - b.i;
  });
  return keyed.map((k) => k.row);
}

export const saveLabel = (entryCount: number, warned: boolean): string => `${warned ? 'Save anyway' : 'Save all'} (${entryCount})`;

// ---- Checks (design 5) ---------------------------------------------------------------

const unitOf = (u: 'us' | 'metric'): 'oz' | 'ml' => (u === 'metric' ? 'ml' : 'oz');

function detailIssues(row: CatchUpRow, unit: 'us' | 'metric'): Array<{ code: string }> {
  switch (row.kind) {
    case 'diaper':
      return row.diaperType === null ? [{ code: 'details/diaper-type' }] : [];
    case 'sleep':
      return row.sleepType === null ? [{ code: 'details/sleep-type' }] : [];
    case 'breast':
      return row.side === null ? [{ code: 'details/breast-side' }] : [];
    case 'bottle':
      return checkBottle({ milk: row.milk, amountText: row.amountText }, unitOf(unit)).map((i) => ({ code: `${i.field}/${i.code}` }));
  }
}

interface Item {
  rows: CatchUpRow[];
  start: UtcMs;
  end: UtcMs | null;
  order: number;
  build(): NewEntryInput;
  kindWord: 'diaper' | 'bottle' | 'sleep' | 'feed';
  longWhen: boolean;
}

export function checkCatchUp(rows: readonly CatchUpRow[], ctx: CatchUpCtx): { issues: RowIssue[]; warnings: RowWarning[]; plan: Plan } {
  const issues: RowIssue[] = [];
  const bad = new Set<RowKey>();
  const flag = (key: RowKey, field: RowIssue['field'], code: string): void => {
    issues.push({ key, field, code });
    bad.add(key);
  };
  const res = new Map<RowKey, ResolvedRow>();
  rows.forEach((row) => {
    const r = resolveRow(row, ctx);
    res.set(row.key, r);
    if (r.startIssue) flag(row.key, 'start', r.startIssue);
    else if (r.start! > ctx.now + FUTURE_TOLERANCE_MS) flag(row.key, 'start', 'start/future');
    if (isInterval(row.kind)) {
      if (r.endIssue) flag(row.key, 'end', r.endIssue);
      else if (r.end !== null && r.start !== null) {
        if (r.end > ctx.now + FUTURE_TOLERANCE_MS) flag(row.key, 'end', 'end/future');
        else if (r.end - r.start > MAX_INTERVAL_MS) flag(row.key, 'end', 'end/too-long');
      }
    }
    for (const d of detailIssues(row, ctx.unit)) flag(row.key, 'details', d.code);
  });

  const order = new Map(rows.map((row, i) => [row.key, i]));
  const good = (kind: RowKind) => rows.filter((row) => row.kind === kind && !bad.has(row.key));
  const byStart = (a: CatchUpRow, b: CatchUpRow) => res.get(a.key)!.start! - res.get(b.key)!.start! || order.get(a.key)! - order.get(b.key)!;

  // Two sleep rows may not overlap.
  let maxEnd = -Infinity;
  for (const row of good('sleep').sort(byStart)) {
    const r = res.get(row.key)!;
    if (r.start! < maxEnd) flag(row.key, 'start', 'start/overlaps-sleep');
    maxEnd = Math.max(maxEnd, r.end!);
  }

  // Breast sides: group in start order (design 5.3).
  type Group = { rows: CatchUpRow[]; bad: boolean };
  const groups: Group[] = [];
  let cur: Group | null = null;
  let lastEnd = -Infinity;
  let allEnd = -Infinity;
  for (const row of good('breast').sort(byStart)) {
    const r = res.get(row.key)!;
    if (r.start! < allEnd) {
      flag(row.key, 'start', 'start/overlaps-side');
      if (cur) cur.bad = true;
      else groups.push((cur = { rows: [], bad: true }));
      cur.rows.push(row);
    } else if (cur && r.start! - lastEnd <= FEED_JOIN_GAP_MS) {
      cur.rows.push(row);
      if (cur.rows.length > SEGMENTS_MAX) {
        flag(row.key, 'details', 'details/too-many-sides');
        cur.bad = true;
      }
    } else groups.push((cur = { rows: [row], bad: false }));
    lastEnd = r.end!;
    allEnd = Math.max(allEnd, r.end!);
  }

  // Plan: one input per good row, one per good breast group.
  const items: Item[] = [];
  for (const row of rows) {
    if (bad.has(row.key) || row.kind === 'breast') continue;
    const r = res.get(row.key)!;
    items.push({
      rows: [row],
      start: r.start!,
      end: r.end,
      order: order.get(row.key)!,
      kindWord: row.kind === 'sleep' ? 'sleep' : row.kind === 'bottle' ? 'bottle' : 'diaper',
      longWhen: row.kind === 'sleep' && r.end! - r.start! > LONG_SLEEP_MS,
      build: () => buildInput(row, r, ctx),
    });
  }
  for (const g of groups) {
    if (g.bad) continue;
    const first = res.get(g.rows[0]!.key)!;
    const last = res.get(g.rows[g.rows.length - 1]!.key)!;
    items.push({
      rows: g.rows,
      start: first.start!,
      end: last.end,
      order: order.get(g.rows[0]!.key)!,
      kindWord: 'feed',
      longWhen: g.rows.some((row) => res.get(row.key)!.end! - res.get(row.key)!.start! > LONG_SIDE_MS),
      build: () => ({
        kind: 'feed',
        details: { method: 'breast', segments: g.rows.map((row) => ({ side: row.side!, start: res.get(row.key)!.start!, end: res.get(row.key)!.end! })) },
      }),
    });
  }
  const rank = (it: Item) => (it.rows[0]!.kind === 'breast' ? KIND_ORDER.breast : KIND_ORDER[it.rows[0]!.kind]);
  items.sort((a, b) => a.start - b.start || rank(a) - rank(b) || a.order - b.order);

  // Warnings (design 5.2).
  const warnings: RowWarning[] = [];
  const warn = (w: RowWarning): void => void warnings.push(w);
  const existing = ctx.existing;
  const isBottle = (e: Entry) => e.kind === 'feed' && (e.details as { method?: string }).method === 'bottle';
  const isBreast = (e: Entry) => e.kind === 'feed' && (e.details as { method?: string }).method === 'breast';
  items.forEach((it, i) => {
    const key = it.rows[0]!.key;
    const row = it.rows[0]!;
    if (row.kind === 'diaper' || row.kind === 'bottle') {
      const same = existing.find((e) => (row.kind === 'diaper' ? e.kind === 'diaper' : isBottle(e)) && Math.abs(e.start - it.start) <= DUPLICATE_WINDOW_MS);
      const other = same ? undefined : items.find((o, j) => j !== i && o.rows[0]!.kind === row.kind && Math.abs(o.start - it.start) <= DUPLICATE_WINDOW_MS);
      const at = same?.start ?? other?.start;
      if (at !== undefined) warn({ key, code: 'possible-duplicate', kindWord: it.kindWord, at });
    } else {
      const overlap = existing.some((e) => (row.kind === 'sleep' ? e.kind === 'sleep' : isBreast(e)) && it.start < effectiveEnd(e, ctx.now) && it.end! > e.start);
      if (overlap) warn({ key, code: 'possible-duplicate', kindWord: it.kindWord });
    }
    if (it.longWhen) warn({ key, code: 'long' });
  });

  return { issues, warnings, plan: { inputs: items.map((it) => it.build()), rowsOf: items.map((it) => it.rows.map((row) => row.key)) } };
}

function buildInput(row: CatchUpRow, r: ResolvedRow, ctx: CatchUpCtx): NewEntryInput {
  switch (row.kind) {
    case 'diaper':
      return { kind: 'diaper', details: { type: row.diaperType! }, start: r.start! };
    case 'bottle': {
      const unit = unitOf(ctx.unit);
      const parsed = parseAmount(row.amountText, unit) as { value: number };
      const details: BottleFeed = { method: 'bottle', milk: row.milk!, amount: { value: parsed.value, unit } };
      return { kind: 'feed', details, start: r.start! };
    }
    case 'sleep':
      return { kind: 'sleep', details: { type: row.sleepType!, rating: row.sleepType === 'night' ? (row.rating as 1 | 2 | 3 | 4 | 5 | null) : null, settleMinutes: null }, start: r.start!, end: r.end! };
    case 'breast':
      throw new Error('breast rows are built by group');
  }
}

/** The number in "Save all (N)": a joined feed counts once; a row that cannot be saved yet counts as one. */
export function entryCount(rows: readonly CatchUpRow[], ctx: CatchUpCtx): number {
  if (rows.length === 0) return 0;
  const { plan } = checkCatchUp(rows, { ...ctx, existing: [] });
  const inPlan = new Set(plan.rowsOf.flat());
  return plan.inputs.length + rows.filter((r) => !inPlan.has(r.key)).length;
}

// ---- Texts -------------------------------------------------------------------------------

export function rowIssueText(issue: RowIssue, o: { dayIsToday: boolean; endNextDay: boolean; unit?: 'oz' | 'ml' }): string {
  switch (issue.code) {
    case 'start/required':
      return 'Type a time.';
    case 'start/unreadable':
    case 'end/unreadable':
      return 'Type a time like 7:45';
    case 'end/required':
      return 'Type the end time.';
    case 'end/same-as-start':
      return 'The end must be after the start.';
    case 'start/future':
      return 'That time is in the future.';
    case 'end/future':
      return o.dayIsToday && o.endNextDay ? 'That end is in the future. For last night, pick Yesterday.' : 'That time is in the future.';
    case 'details/diaper-type':
      return 'Choose wet, dirty or both.';
    case 'details/sleep-type':
      return 'Choose nap or night.';
    case 'details/breast-side':
      return 'Choose left or right.';
    case 'start/overlaps-sleep':
      return 'This overlaps another sleep in the list.';
    case 'start/overlaps-side':
      return 'This overlaps another breast side in the list.';
    case 'details/too-many-sides':
      return 'One feed can have up to 20 sides.';
  }
  const i = issue.code.indexOf('/');
  return issueText({ field: issue.code.slice(0, i), code: issue.code.slice(i + 1) }, o.unit ? { unit: o.unit } : {});
}

export function warningText(w: RowWarning, zone: IanaZone): string {
  if (w.code === 'long') return "That's a long time. Check the start and end.";
  if (w.kindWord === 'diaper' || w.kindWord === 'bottle') return `There's already a ${w.kindWord} at ${formatClock(w.at!, zone)}. Save anyway?`;
  return w.kindWord === 'sleep' ? 'This overlaps a sleep already logged.' : 'This overlaps a feed already logged.';
}

const MIN = 60_000;
function durationText(ms: number): string {
  const m = Math.round(ms / MIN);
  if (m < 60) return `${m} min`;
  return m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** The one line of a row: "Diaper · Wet", "Bottle · 4 oz formula", "Breast · Left · 12 min · same feed", "Sleep · Night · 3 · 10 h 40 min (next day)". */
export function rowSummary(row: CatchUpRow, r: ResolvedRow, o: { unit: 'us' | 'metric'; sameFeed: boolean }): string {
  const parts: string[] = [];
  const span = r.start !== null && r.end !== null ? durationText(r.end - r.start) : null;
  switch (row.kind) {
    case 'diaper':
      parts.push('Diaper', row.diaperType ? { wet: 'Wet', dirty: 'Dirty', both: 'Both' }[row.diaperType] : 'choose type');
      break;
    case 'bottle': {
      const a = parseAmount(row.amountText, unitOf(o.unit));
      parts.push('Bottle', 'value' in a && row.milk ? `${a.value} ${unitOf(o.unit)} ${MILK_TEXT[row.milk]}` : 'add amount and milk');
      break;
    }
    case 'breast':
      parts.push('Breast', row.side ? (row.side === 'left' ? 'Left' : 'Right') : 'choose side');
      if (span) parts.push(span);
      if (o.sameFeed) parts.push('same feed');
      break;
    case 'sleep':
      parts.push('Sleep', row.sleepType ? (row.sleepType === 'nap' ? 'Nap' : 'Night') : 'choose type');
      if (row.sleepType === 'night' && row.rating !== null) parts.push(String(row.rating));
      if (span) parts.push(span);
      break;
  }
  return parts.join(' · ') + (r.endNextDay ? ' (next day)' : '');
}

/** Which rows are shown as "same feed" (a breast row that starts 0 to 15 min after the previous breast row ends). */
export function sameFeedKeys(rows: readonly CatchUpRow[], ctx: CatchUpCtx): Set<RowKey> {
  const out = new Set<RowKey>();
  const withTimes = rows
    .filter((r) => r.kind === 'breast')
    .map((row) => ({ row, r: resolveRow(row, ctx) }))
    .filter((x) => x.r.start !== null && x.r.end !== null)
    .sort((a, b) => a.r.start! - b.r.start!);
  for (let i = 1; i < withTimes.length; i++) {
    const gap = withTimes[i]!.r.start! - withTimes[i - 1]!.r.end!;
    if (gap >= 0 && gap <= FEED_JOIN_GAP_MS) out.add(withTimes[i]!.row.key);
  }
  return out;
}
