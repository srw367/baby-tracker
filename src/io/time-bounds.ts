// "Is any time of this record later than a limit?" Used by the export (a record the plan would refuse is not readable,
// design 2.2 rule 2) and by the plan (design 5.6 check 1). Pure; reads own properties only.
import { own } from '../domain/rebuild';
import type { Table } from './envelope';

const later = (v: unknown, limit: number): boolean => typeof v === 'number' && v > limit;

/** The field path of the first time later than `limit`, or null. Field names are fixed validator paths. */
export function firstTimeAfter(table: Table, rec: unknown, limit: number): string | null {
  if (table === 'entries') {
    if (later(own(rec, 'start'), limit)) return 'start';
    if (later(own(rec, 'end'), limit)) return 'end';
    const segs = own(own(rec, 'details'), 'segments');
    if (Array.isArray(segs)) {
      for (let i = 0; i < segs.length && i < 100; i++) {
        if (later(own(segs[i], 'start'), limit)) return `details.segments[${i}].start`;
        if (later(own(segs[i], 'end'), limit)) return `details.segments[${i}].end`;
      }
    }
    if (later(own(rec, 'createdAt'), limit)) return 'createdAt';
    if (later(own(rec, 'updatedAt'), limit)) return 'updatedAt';
    return null;
  }
  if (table === 'places') {
    if (later(own(rec, 'createdAt'), limit)) return 'createdAt';
  }
  if (later(own(rec, 'updatedAt'), limit)) return 'updatedAt';
  return null;
}
