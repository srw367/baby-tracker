// Time field view model (design entry-logging-ui 4.1, ADR 0019). Pure.
import { FUTURE_TOLERANCE_MS } from '../../domain/limits';
import type { IanaZone, UtcMs } from '../../domain/types';
import type { Issue } from '../../domain/validate';
import { formatClock, needsLocalTime, zoneAbbrev } from '../../time/format';
import { fromLocal, toLocalParts } from '../../time/zones';

export const OFFSETS_MIN = [5, 10, 15, 30, 60] as const;
export type OffsetMin = (typeof OFFSETS_MIN)[number];

export type TimeChoice =
  | { mode: 'now' } // resolved at the save tap
  | { mode: 'at'; at: UtcMs; via: 'offset'; offsetMin: OffsetMin }
  | { mode: 'at'; at: UtcMs; via: 'picker' }
  | { mode: 'at'; at: UtcMs; via: 'typed' };

/** An offset chip tapped at `nowAtTap`: the instant is fixed at the tap. */
export function chooseOffset(offsetMin: OffsetMin, nowAtTap: UtcMs): TimeChoice {
  return { mode: 'at', at: nowAtTap - offsetMin * 60_000, via: 'offset', offsetMin };
}

/** undefined means "now": the repository stamps its own now(). */
export function resolveTime(c: TimeChoice): UtcMs | undefined {
  return c.mode === 'now' ? undefined : c.at;
}

export const offsetText = (m: OffsetMin): string => (m === 60 ? '1 h' : `${m} min`);

export function timeLabel(c: TimeChoice, now: UtcMs, zone: IanaZone, homeZone: IanaZone): string {
  const at = c.mode === 'now' ? now : c.at;
  const clock = formatClock(at, zone);
  const clockZ = needsLocalTime(at, zone, homeZone) ? `${clock} ${zoneAbbrev(at, zone)}` : clock;
  if (c.mode === 'now') return `Now · ${clockZ}`;
  if (c.via === 'offset') return `${clockZ} · ${offsetText(c.offsetMin)} ago`;
  if (c.via === 'typed') return typedLabel(c.at, now, zone, clockZ);
  return clockZ;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayNumber = (p: { year: number; month: number; day: number }) => Date.UTC(p.year, p.month - 1, p.day) / 86_400_000;

/** The calendar day of `instant` in `zone`. */
export function localDay(instant: UtcMs, zone: IanaZone): LocalDay {
  const p = toLocalParts(instant, zone);
  return { year: p.year, month: p.month, day: p.day };
}

/** The day before `d`. */
export function previousDay(d: LocalDay): LocalDay {
  const x = new Date(Date.UTC(d.year, d.month - 1, d.day - 1));
  return { year: x.getUTCFullYear(), month: x.getUTCMonth() + 1, day: x.getUTCDate() };
}

/** 'Yesterday 7:45 PM · 22 h ago'. */
function typedLabel(at: UtcMs, now: UtcMs, zone: IanaZone, clockZ: string): string {
  const a = localDay(at, zone);
  const diff = dayNumber(localDay(now, zone)) - dayNumber(a);
  const day = diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : `${a.day} ${MONTHS[a.month - 1]}${diff > 300 ? ` ${a.year}` : ''}`;
  const mins = Math.round((now - at) / 60_000);
  let ago = '';
  if (mins >= 0) ago = mins < 60 ? `${mins} min ago` : mins < 2880 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} d ago`;
  return `${day} ${clockZ}${ago ? ` · ${ago}` : ''}`;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** 'YYYY-MM-DDTHH:mm' in the zone. */
export function toPickerValue(instant: UtcMs, zone: IanaZone): string {
  const p = toLocalParts(instant, zone);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Wall time typed in `zone` to an instant; null for '' or anything malformed. */
export function fromPickerValue(v: string, zone: IanaZone): UtcMs | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number) as [number, number, number, number, number];
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    return null;
  }
  return fromLocal({ year, month, day, hour, minute }, zone);
}

export function checkTime(field: string, at: UtcMs | undefined, now: UtcMs): Issue[] {
  return at !== undefined && at > now + FUTURE_TOLERANCE_MS ? [{ field, code: 'future' }] : [];
}

export interface TypedTime {
  hour: number;
  minute: number;
  /** True for hour 0 and 13..23: the AM/PM toggle is ignored. */
  h24: boolean;
}

/** ADR 0043: H, HMM, HHMM, H:MM, HH:MM. Null for anything else. */
export function parseTyped(text: string): TypedTime | null {
  const t = text.trim();
  let m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) m = /^(\d{1,2})(\d{2})$/.exec(t);
  if (!m) m = /^(\d{1,2})()$/.exec(t);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = m[2] === '' ? 0 : Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute, h24: hour === 0 || hour >= 13 };
}

export interface LocalDay {
  year: number;
  month: number;
  day: number;
}

/** The wall clock `day` + typed time in `zone`. ampm null: the later of AM/PM not after `now`, else the AM instant. */
export function resolveTyped(day: LocalDay, parsed: TypedTime, ampm: 'AM' | 'PM' | null, now: UtcMs, zone: IanaZone): UtcMs {
  const at = (hour: number): UtcMs => fromLocal({ ...day, hour, minute: parsed.minute }, zone);
  if (parsed.h24) return at(parsed.hour);
  const am = at(parsed.hour % 12);
  const pm = at((parsed.hour % 12) + 12);
  if (ampm === 'AM') return am;
  if (ampm === 'PM') return pm;
  return pm <= now ? pm : am;
}
