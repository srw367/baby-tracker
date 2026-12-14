// Display helpers (design 3.1 rule 7, 3.2; decision 36). Intl only.
import type { IanaZone, UtcMs } from '../domain/types';
import { fixedOffsetMinutes, offsetMinutes } from './zones';

const clockFormatters = new Map<string, Intl.DateTimeFormat>();
const abbrevFormatters = new Map<string, Intl.DateTimeFormat>();

function formatter(
  cache: Map<string, Intl.DateTimeFormat>,
  zone: IanaZone,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  let f = cache.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { ...options, timeZone: zone });
    cache.set(zone, f);
  }
  return f;
}

/** Format wall time without passing raw offsets to Intl. Use zoneAbbrev for a zone label. */
export function formatInZone(instant: UtcMs, zone: IanaZone, options: Intl.DateTimeFormatOptions, locale?: string): string {
  const fixed = fixedOffsetMinutes(zone);
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: fixed === null ? zone : 'UTC' })
    .format(instant + (fixed ?? 0) * 60_000);
}

/** '9:00 PM': hour not padded, minutes padded, a plain space before AM/PM. */
export function formatClock(instant: UtcMs, zone: IanaZone): string {
  const fixed = fixedOffsetMinutes(zone);
  const f = formatter(clockFormatters, fixed === null ? zone : 'UTC', { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' });
  return f.format(instant + (fixed ?? 0) * 60_000).replace(/[  ]/g, ' ');
}

/** Short zone name at that instant ('EST', 'CDT'); a GMT offset such as 'GMT+5:30' when there is none. */
export function zoneAbbrev(instant: UtcMs, zone: IanaZone): string {
  if (fixedOffsetMinutes(zone) === null) {
    const f = formatter(abbrevFormatters, zone, { timeZoneName: 'short' });
    const name = f.formatToParts(instant).find((p) => p.type === 'timeZoneName')?.value;
    if (name) return name;
  }
  const off = offsetMinutes(instant, zone);
  if (off === 0) return 'GMT';
  const abs = Math.abs(off);
  const mins = abs % 60;
  return `GMT${off < 0 ? '-' : '+'}${Math.floor(abs / 60)}${mins ? ':' + String(mins).padStart(2, '0') : ''}`;
}

/** True when the endpoint's zone has a different UTC offset than the home zone at that instant (rule 7). */
export function needsLocalTime(instant: UtcMs, zone: IanaZone, homeZone: IanaZone): boolean {
  if (zone === homeZone) return false;
  return offsetMinutes(instant, zone) !== offsetMinutes(instant, homeZone);
}
