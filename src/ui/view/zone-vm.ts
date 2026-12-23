// Home time zone control (D-11, #133; design data-model-and-storage 6.3). Pure: every zone is an argument.
import type { IanaZone, UtcMs } from '../../domain/types';
import { formatClock } from '../../time/format';
import { isNamedZone } from '../../time/zones';

export const ZONE_NOTE = "Days and totals use this time zone. Your entries don't change.";

export interface ZoneOption {
  zone: IanaZone;
  name: string;
}

export const US_ZONES: readonly ZoneOption[] = [
  { zone: 'America/New_York', name: 'Eastern' },
  { zone: 'America/Chicago', name: 'Central' },
  { zone: 'America/Denver', name: 'Mountain' },
  { zone: 'America/Phoenix', name: 'Arizona' },
  { zone: 'America/Los_Angeles', name: 'Pacific' },
  { zone: 'America/Anchorage', name: 'Alaska' },
  { zone: 'Pacific/Honolulu', name: 'Hawaii' },
];

/** Offered only when the runtime cannot list its zones. */
const FALLBACK_ZONES: readonly IanaZone[] = [
  'Africa/Cairo', 'Africa/Johannesburg', 'Africa/Lagos', 'America/Argentina/Buenos_Aires', 'America/Halifax',
  'America/Mexico_City', 'America/Puerto_Rico', 'America/Sao_Paulo', 'America/Toronto', 'America/Vancouver',
  'Asia/Bangkok', 'Asia/Dubai', 'Asia/Hong_Kong', 'Asia/Jerusalem', 'Asia/Karachi', 'Asia/Kolkata', 'Asia/Seoul',
  'Asia/Shanghai', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Perth', 'Australia/Sydney', 'Europe/Athens',
  'Europe/Berlin', 'Europe/Dublin', 'Europe/London', 'Europe/Madrid', 'Europe/Moscow', 'Europe/Paris', 'Europe/Rome',
  'Pacific/Auckland',
];

export function zoneName(zone: IanaZone): string {
  return US_ZONES.find((z) => z.zone === zone)?.name ?? zone.replace(/_/g, ' ');
}

/** "Eastern · 11:05 PM" */
export const zoneNowText = (zone: IanaZone, now: UtcMs): string => `${zoneName(zone)} · ${formatClock(now, zone)}`;

/**
 * Every zone the runtime knows but the US ones above. `supported` is Intl.supportedValuesOf('timeZone'); without it
 * (or when it fails) a short built-in list and the phone's zone are offered.
 */
export function otherZones(supported: (() => string[]) | undefined, phoneZone: IanaZone): IanaZone[] {
  let all: IanaZone[] = [];
  try {
    all = supported?.() ?? [];
  } catch {
    // the fallback below
  }
  if (all.length === 0) all = [...new Set([...FALLBACK_ZONES, phoneZone])].filter(isNamedZone).sort();
  const us = new Set(US_ZONES.map((z) => z.zone));
  return all.filter((z) => !us.has(z));
}

/** The two groups of the list. A stored zone outside them (an import, ADR 0041) leads the second, so it stays. */
export function zoneChoices(current: IanaZone, others: readonly IanaZone[]): { us: readonly ZoneOption[]; other: ZoneOption[] } {
  const listed = others.includes(current) || US_ZONES.some((z) => z.zone === current);
  return { us: US_ZONES, other: (listed ? others : [current, ...others]).map((zone) => ({ zone, name: zoneName(zone) })) };
}
