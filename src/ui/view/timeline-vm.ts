// Pure view model of the timeline (docs/design/timeline.md 5, 6): records in, text out. No DOM, no Dexie, no Date.now(),
// no host zone: everything comes from the input (D-11, D-10). The screen renders this with h() and text nodes only;
// user text (food, comment, place, parent name) always travels as { user } so it can be put in a <bdi> (P-09).
import { currentSide, durationMs, sideMs } from '../../domain/time-rules';
import { doseText, readingText } from '../../domain/care-measurements';
import { noLength } from '../../domain/feed-sides';
import { heightText, weightText } from '../../domain/growth';
import { ENTRY_KINDS } from '../../domain/types';
import type { DayKey, Entry, EntryKind, FeedEntry, IanaZone, SleepEntry, UtcMs, Uuid } from '../../domain/types';
import { validateEntry } from '../../domain/validate';
import type { DamagedRecord, TimelineDayData } from '../../repo/entries';
import { addDays, dayKeyOf } from '../../time/days';
import { formatClock, needsLocalTime, zoneAbbrev } from '../../time/format';
import { fixedOffsetMinutes, offsetMinutes } from '../../time/zones';
import type { Route } from '../context';
import { MILK_TEXT } from './bottle-vm';
import { solidsSummary } from './solids-vm';
import { outingWord } from './timer-vm';

export type Filter = 'all' | 'feeds' | 'sleep' | 'diapers' | 'medicine' | 'temperature' | 'outing' | 'growth' | 'other';
type Part = string | { user: string };

export interface TimelineInput {
  day: DayKey;
  homeZone: IanaZone;
  now: UtcMs;
  deviceId: Uuid;
  data: TimelineDayData;
  names: ReadonlyMap<Uuid, string>;
  filter: Filter;
  units?: 'us' | 'metric';
  /** The phone's zone, used to judge whether a stop of a damaged timer would be valid. Defaults to the home zone. */
  deviceZone?: IanaZone;
  /** Entries that are part of a "Logged twice?" question (D-12). */
  twice?: ReadonlySet<Uuid>;
}
export interface RowVm {
  id: Uuid;
  route: Route;
  group: Exclude<Filter, 'all'>;
  time: string;
  title: string;
  titleUser?: string; // user text shown after the title in its own <bdi> (solids food)
  details: Part[];
  comment: string | null;
  running: boolean;
  overlapsSleep: boolean;
  flag?: string;
}
export interface DamagedRowVm {
  key: string;
  id: IDBValidKey; // as stored; used only to call the repository, never shown
  time: string;
  kindWord: string | null;
  texts: Array<{ user: string }>;
  canDelete: boolean;
  canStop: boolean;
}
export interface TimelineVm {
  title: string;
  zoneLabel: string;
  prev: DayKey;
  next: DayKey | null;
  chips: Array<{ filter: Filter; label: string; pressed: boolean }>;
  damaged: DamagedRowVm[];
  moreDamaged: boolean;
  rows: RowVm[];
  empty: string | null;
}

export const NOTHING_LOGGED_TEXT = 'Nothing logged on this day.';
export const MORE_DAMAGED_TEXT = "and more that can't be read";
export const DAMAGED_TEXT = "Can't be read";
export const NO_LENGTH_TEXT = 'no length logged';

const KIND_WORD: Record<EntryKind, string> = { diaper: 'Diaper', feed: 'Feed', sleep: 'Sleep', solids: 'Solids', medicine: 'Meds', temperature: 'Temp', growth: 'Growth', outing: 'Outing' };
const CHIPS: Array<{ filter: Exclude<Filter, 'other'>; label: string }> = [
  { filter: 'all', label: 'All' },
  { filter: 'feeds', label: 'Feeds' },
  { filter: 'sleep', label: 'Sleep' },
  { filter: 'diapers', label: 'Diapers' },
  { filter: 'medicine', label: KIND_WORD.medicine },
  { filter: 'temperature', label: KIND_WORD.temperature },
  { filter: 'outing', label: 'Outings' },
  { filter: 'growth', label: KIND_WORD.growth },
];
/** These chips show only on a day that has the kind (or while chosen). Their filter value is the kind's name. */
const ONLY_WHEN_PRESENT: readonly Filter[] = ['medicine', 'temperature', 'outing', 'growth'];
const DIAPER_TITLE = { wet: 'Wet diaper', dirty: 'Dirty diaper', both: 'Wet + dirty diaper' } as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAMAGED_TEXT_MAX = 300; // a stored string is cut before it is drawn; it is only ever a text node
const DOT = ' · ';
const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

// ---- Zone labels (design 5.4) -----------------------------------------------

/** "ET", "PT": the zone's generic short name; the abbreviation when Intl has none. */
export function homeZoneLabel(zone: IanaZone, at: UtcMs): string {
  if (fixedOffsetMinutes(zone) !== null) return zoneAbbrev(at, zone);
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortGeneric' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value;
    if (name) return name;
  } catch {
    // fall through to the abbreviation
  }
  return zoneAbbrev(at, zone);
}

/** True when this wall-clock face also happens at another instant of the same zone (a fall-back overlap). */
function isAmbiguous(t: UtcMs, zone: IanaZone): boolean {
  const off = offsetMinutes(t, zone);
  const wall = t + off * MIN_MS;
  for (const other of new Set([offsetMinutes(t - DAY_MS, zone), offsetMinutes(t + DAY_MS, zone)])) {
    if (other === off) continue;
    const u = wall - other * MIN_MS;
    if (offsetMinutes(u, zone) === other) return true;
  }
  return false;
}

/** "9:41 PM" in the home zone; "1:30 AM EDT" when that clock face occurs twice that day. */
export function clockLabel(t: UtcMs, homeZone: IanaZone): string {
  const clock = formatClock(t, homeZone);
  return isAmbiguous(t, homeZone) ? `${clock} ${zoneAbbrev(t, homeZone)}` : clock;
}

// ---- Small formatters -----------------------------------------------------------

function shortDate(day: DayKey): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  return `${MONTHS[Number(m[2]) - 1] ?? ''} ${Number(m[3])}`;
}

export function dayTitle(day: DayKey, today: DayKey): string {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  const weekday = WEEKDAYS[new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()] ?? '';
  return `${weekday}, ${shortDate(day)}`;
}

/** "1h 35m", "12m". */
function durationText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / MIN_MS));
  const hh = Math.floor(total / 60);
  return hh > 0 ? `${hh}h ${total % 60}m` : `${total}m`;
}

function sideMinutes(ms: number): string {
  return `${ms > 0 ? Math.max(1, Math.round(ms / MIN_MS)) : 0}m`;
}

export function parentLabel(createdBy: Uuid, deviceId: Uuid, names: ReadonlyMap<Uuid, string>): Part {
  const name: unknown = names.get(createdBy);
  if (typeof name === 'string' && name !== '') return { user: name };
  return createdBy === deviceId ? 'This phone' : 'Other phone';
}

// ---- Rows (design 5.3) ----------------------------------------------------------------

interface RowCtx {
  day: DayKey;
  homeZone: IanaZone;
  now: UtcMs;
  deviceId: Uuid;
  names: ReadonlyMap<Uuid, string>;
  units?: 'us' | 'metric';
}

/** The clock of one endpoint, prefixed with its short date when it is not on the day shown. */
function endpointText(t: UtcMs, c: RowCtx): string {
  const clock = clockLabel(t, c.homeZone);
  const key = dayKeyOf(t, c.homeZone);
  return key === c.day ? clock : `${shortDate(key)} ${clock}`;
}

/** "(10:00 PM CST)" for the endpoints logged in a zone with another offset than the home zone (D-11, D-10). */
export function localTimeText(e: Pick<Entry, 'start' | 'startZone' | 'end' | 'endZone' | 'running'>, c: Pick<RowCtx, 'homeZone'>): string | null {
  const parts: string[] = [];
  const at = (t: UtcMs, zone: IanaZone | null): void => {
    if (zone !== null && needsLocalTime(t, zone, c.homeZone)) parts.push(`${formatClock(t, zone)} ${zoneAbbrev(t, zone)}`);
  };
  at(e.start, e.startZone);
  if (e.running !== 1 && e.end !== null && e.end > e.start) at(e.end, e.endZone);
  return parts.length > 0 ? `(${parts.join(' – ')})` : null;
}

export function rowVm(e: Entry, c: RowCtx): RowVm {
  const running = e.running === 1;
  const interval = !running && e.end !== null && e.end > e.start;
  const time = interval ? `${endpointText(e.start, c)} – ${endpointText(e.end as UtcMs, c)}` : endpointText(e.start, c);
  const lead: Part[] = []; // the kind's own parts, before location / parent / local time
  let title: string;
  let titleUser: string | undefined;
  let group: RowVm['group'];

  if (e.kind === 'diaper') {
    group = 'diapers';
    title = DIAPER_TITLE[e.details.type];
  } else if (e.kind === 'solids') {
    group = 'feeds';
    title = 'Solids';
    titleUser = e.details.food;
    lead.push(...solidsSummary(e.details));
  } else if (e.kind === 'feed') {
    group = 'feeds';
    const f: FeedEntry = e;
    if (f.details.method === 'bottle') {
      title = `Bottle${DOT}${f.details.amount.value} ${f.details.amount.unit} ${MILK_TEXT[f.details.milk]}`;
    } else if (running) {
      const side = currentSide(f);
      title = `Breast feed${DOT}running${side ? `${DOT}${side === 'left' ? 'Left' : 'Right'}` : ''}`;
      lead.push(`${durationText(durationMs(f, c.now))} so far`);
    } else {
      const { segments } = f.details;
      const used = (['left', 'right'] as const).filter((s) => segments.some((x) => x.side === s));
      const sides = used.map((s) => `${s === 'left' ? 'L' : 'R'} ${noLength(segments.filter((x) => x.side === s)) ? NO_LENGTH_TEXT : sideMinutes(sideMs(f, s, c.now))}`);
      title = noLength(segments) ? `Breast, ${used.join(' and ')}, ${NO_LENGTH_TEXT}` : ['Breast feed', ...sides].join(DOT);
    }
  } else if (e.kind === 'medicine') {
    group = 'medicine';
    title = KIND_WORD.medicine;
    titleUser = e.details.medicineName;
    lead.push(doseText(e.details.dose));
  } else if (e.kind === 'temperature') {
    group = 'temperature';
    title = `${KIND_WORD.temperature}${DOT}${readingText(e.details.reading, c.units === 'metric' ? 'c' : 'f')}`;
    if (e.details.method) lead.push(e.details.method);
  } else if (e.kind === 'growth') {
    group = 'growth';
    const units = c.units ?? 'us';
    // Only what was measured; a value that can't be shown is left out (F-10.11).
    title = [KIND_WORD.growth, weightText(e.details.weight, units), heightText(e.details.height, units)].filter((x) => x !== null).join(DOT);
  } else if (e.kind === 'outing') {
    group = 'outing';
    const word = outingWord(e.details.type);
    if (running) {
      title = `${word}${DOT}running`;
      lead.push(`${durationText(durationMs(e, c.now))} so far`);
    } else {
      title = `${word}${DOT}${durationText(durationMs(e, c.now))}`;
    }
  } else {
    group = 'sleep';
    const s: SleepEntry = e;
    const word = s.details.type === 'night' ? 'Night sleep' : 'Nap';
    if (running) {
      title = `${word}${DOT}running`;
      lead.push(`${durationText(durationMs(s, c.now))} so far`);
    } else {
      title = `${word}${DOT}${durationText(durationMs(s, c.now))}`;
    }
    if (s.details.rating !== null) lead.push(`Put-down ${s.details.rating}/5`);
    if (s.details.settleMinutes !== null) lead.push(`Settled in ${s.details.settleMinutes} min`);
  }

  const details: Part[] = [...lead];
  if (e.location.placeId !== 'home') details.push({ user: e.location.name });
  details.push(parentLabel(e.createdBy, c.deviceId, c.names));
  const local = localTimeText(e, c);
  if (local !== null) details.push(local);

  const row: RowVm = {
    id: e.id,
    route: { name: 'log', kind: e.kind, id: e.id },
    group,
    time,
    title,
    details,
    comment: e.comment === '' ? null : e.comment,
    running,
    overlapsSleep: false,
  };
  if (titleUser !== undefined) row.titleUser = titleUser;
  return row;
}

// ---- Damaged rows (design 5.5) --------------------------------------------------------------

/** Could a stop (end = now, open segment closed) make this record valid? Never throws. */
export function canStopDamaged(raw: unknown, now: UtcMs, zone: IanaZone): boolean {
  try {
    if (!isRec(raw) || raw.running !== 1 || (raw.kind !== 'sleep' && raw.kind !== 'feed' && raw.kind !== 'outing')) return false;
    if (raw.deleted === 1) return false;
    const next: Rec = { ...raw, end: now, endZone: zone, running: 0 };
    const d = raw.details;
    if (raw.kind === 'feed' && isRec(d) && d.method === 'breast' && Array.isArray(d.segments) && d.segments.length > 0) {
      const last = d.segments[d.segments.length - 1];
      if (isRec(last) && last.end === null) {
        next.details = { method: 'breast', segments: [...d.segments.slice(0, -1), { ...last, end: now, endZone: zone }] };
      }
    }
    return validateEntry(next as unknown as Entry, { now, mode: 'import' }).length === 0;
  } catch {
    return false;
  }
}

const userText = (v: unknown): Array<{ user: string }> =>
  typeof v === 'string' && v !== '' ? [{ user: v.length > DAMAGED_TEXT_MAX ? v.slice(0, DAMAGED_TEXT_MAX) : v }] : [];

export function damagedRowVm(d: DamagedRecord, homeZone: IanaZone, now: UtcMs, deviceZone: IanaZone): DamagedRowVm {
  const raw: unknown = d.raw;
  const rec: Rec = isRec(raw) ? raw : {};
  const kind = rec.kind;
  const known = ENTRY_KINDS.find((k) => k === kind);
  const location = rec.location;
  let time = '—';
  try {
    if (d.usableStart !== null) time = clockLabel(d.usableStart, homeZone);
  } catch {
    time = '—';
  }
  return {
    key: `${typeof d.id}:${String(d.id)}`,
    id: d.id,
    time,
    kindWord: known ? KIND_WORD[known] : null,
    texts: [...userText(rec.comment), ...userText(isRec(location) ? location.name : undefined)],
    canDelete: true,
    canStop: canStopDamaged(raw, now, deviceZone),
  };
}

// ---- The whole day -----------------------------------------------------------------------------

const byOrder = (a: Entry, b: Entry): number =>
  b.start - a.start || b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

/** Ids of non-deleted sleeps that overlap another one: [start, end), a running sleep ends at now (design 5.8). */
export function overlappingSleepIds(rows: readonly Entry[], nowMs: UtcMs): Set<Uuid> {
  const out = new Set<Uuid>();
  const sl: Array<{ id: Uuid; s: number; e: number }> = [];
  for (const r of rows) {
    if (r.kind !== 'sleep' || r.deleted === 1) continue;
    sl.push({ id: r.id, s: r.start, e: r.running === 1 || r.end === null ? nowMs : r.end });
  }
  sl.sort((a, b) => a.s - b.s);
  for (let i = 0; i < sl.length; i++) {
    const a = sl[i] as { id: Uuid; s: number; e: number };
    for (let j = i + 1; j < sl.length; j++) {
      const b = sl[j] as { id: Uuid; s: number; e: number };
      if (b.s >= a.e) break; // sorted by start: nothing later can overlap a
      out.add(a.id);
      out.add(b.id);
    }
  }
  return out;
}

export function buildTimelineVm(i: TimelineInput): TimelineVm {
  const today = dayKeyOf(i.now, i.homeZone);
  const damaged: DamagedRowVm[] = i.data.damaged.map((d) => damagedRowVm(d, i.homeZone, i.now, i.deviceZone ?? i.homeZone));
  const rows: RowVm[] = [];
  const c: RowCtx = { day: i.day, homeZone: i.homeZone, now: i.now, deviceId: i.deviceId, names: i.names, units: i.units ?? 'us' };

  let entries: Entry[];
  try {
    entries = [...i.data.entries].sort(byOrder);
  } catch {
    entries = [...i.data.entries];
  }
  let overlaps = new Set<Uuid>();
  try {
    overlaps = overlappingSleepIds(entries, i.now);
  } catch {
    // display only: a record it cannot read just gets no flag
  }
  for (const e of entries) {
    try {
      const row = rowVm(e, c);
      row.overlapsSleep = overlaps.has(e.id);
      if (i.twice?.has(e.id)) row.flag = e.kind === 'medicine' ? 'One dose or two?' : 'May be logged twice';
      if (i.filter === 'all' || row.group === i.filter) rows.push(row);
    } catch {
      // A record the row builder cannot read is a damaged row with no texts (never dropped, D-05).
      const start = (e as { start?: unknown }).start;
      damaged.push({
        key: `row:${String((e as { id?: unknown }).id)}`,
        id: (e as { id: IDBValidKey }).id,
        time: typeof start === 'number' && Number.isFinite(start) ? safeClock(start, i.homeZone) : '—',
        kindWord: null,
        texts: [],
        canDelete: true,
        canStop: false,
      });
    }
  }

  let empty: string | null = null;
  if (rows.length === 0) {
    if (i.filter === 'all') empty = damaged.length === 0 ? NOTHING_LOGGED_TEXT : null;
    else empty = `No ${(CHIPS.find((x) => x.filter === i.filter)?.label ?? 'entries').toLowerCase()} on this day.`;
  }

  return {
    title: dayTitle(i.day, today),
    zoneLabel: homeZoneLabel(i.homeZone, i.now),
    prev: addDays(i.day, -1),
    next: i.day >= today ? null : addDays(i.day, 1),
    chips: CHIPS.filter(({ filter }) => !ONLY_WHEN_PRESENT.includes(filter) || filter === i.filter || entries.some((e) => e.kind === filter))
      .map((x) => ({ ...x, pressed: x.filter === i.filter })),
    damaged,
    moreDamaged: i.data.moreDamaged,
    rows,
    empty,
  };
}

function safeClock(t: UtcMs, zone: IanaZone): string {
  try {
    return clockLabel(t, zone);
  } catch {
    return '—';
  }
}
