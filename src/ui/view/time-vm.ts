// Time field view model (design entry-logging-ui 4.1, ADR 0019). Pure.
import { FUTURE_TOLERANCE_MS } from '../../domain/limits';
import type { IanaZone, UtcMs } from '../../domain/types';
import type { Issue } from '../../domain/validate';
import { formatClock, needsLocalTime, zoneAbbrev } from '../../time/format';
import { fromLocal, toLocalParts } from '../../time/zones';

export const OFFSETS_MIN = [5, 15, 30, 60] as const;
export type OffsetMin = (typeof OFFSETS_MIN)[number];

export type TimeChoice =
  | { mode: 'now' } // resolved at the save tap
  | { mode: 'at'; at: UtcMs; via: 'offset'; offsetMin: OffsetMin }
  | { mode: 'at'; at: UtcMs; via: 'picker' };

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
  return clockZ;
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
