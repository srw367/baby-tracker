// Synthetic version 4 records (outings-and-growth.md 2, ADR 0051, ADR 0052), in the synced shape of an export file.
// All made up, the birth date and sex included. Times are around NOW = 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027.
//
// Today (SCHEMA_VERSION 3) every one of these is refused as an unknown kind or setting key: the app must learn them.
import { fDiaper, fSetting, HOUR, MIN, NOW, NY, type Rec } from './export-builders';

export const BABY = { birthDate: '2026-03-04', sex: 'female' } as const;

/** 12 lb 8 oz (12 + 8/16 = 12.5) and 23.5 in. */
export const GROWTH = { weight: { value: 12.5, unit: 'lb' }, height: { value: 23.5, unit: 'in' } } as const;

/** A growth entry at NOW - 10 min (9:50 PM EST). */
export function fGrowth(n: number, details: Rec = {}, over: Rec = {}): Rec {
  return fDiaper(n, { kind: 'growth', details: { ...GROWTH, ...details }, ...over });
}

/** A stopped outing, 8:00 PM to 8:45 PM EST (45 min). */
export function fOuting(n: number, type: string = 'walk', over: Rec = {}): Rec {
  const start = (over.start ?? NOW - 2 * HOUR) as number;
  return fDiaper(n, { kind: 'outing', details: { type }, start, end: start + 45 * MIN, endZone: NY, ...over });
}

/** A running outing that started at NOW - 30 min (9:30 PM EST). */
export function fRunningOuting(n: number, type: string = 'walk', over: Rec = {}): Rec {
  return fDiaper(n, { kind: 'outing', details: { type }, start: NOW - 30 * MIN, running: 1, ...over });
}

export const fBaby = (value: unknown = BABY, over: Rec = {}): Rec => fSetting('baby', value, over);
