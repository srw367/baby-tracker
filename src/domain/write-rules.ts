// What every local write stamps on a record (ADR 0009; design sync-and-server.md 4.2, 5.2).
import { own } from './rebuild';
import type { UtcMs } from './types';

/** The localSeq of the next write: one more than a stored whole number, else 1 (#192, #46). */
export function nextSeq(stored: unknown): number {
  return typeof stored === 'number' && Number.isSafeInteger(stored) && stored >= 0 && Number.isSafeInteger(stored + 1) ? stored + 1 : 1;
}

/** updatedAt of a write: now, but never before createdAt, which another phone's clock may have put ahead (#230). */
export function updatedAtFor(createdAt: unknown, now: UtcMs): UtcMs {
  return typeof createdAt === 'number' && Number.isSafeInteger(createdAt) && createdAt > now ? createdAt : now;
}

/** Home and the home time zone as seeded and never changed: not sent, and a fetched record replaces them (#230, 5.1). */
export function isUntouchedDefault(table: string, id: unknown, stored: unknown): boolean {
  const seeded = (table === 'places' && id === 'home') || (table === 'sharedSettings' && id === 'homeZone');
  return seeded && own(stored, 'localSeq') === 1 && own(stored, 'rev') === null;
}

/** Whether two medicine details name the same product, name and dose, so that a confirmed dose stays confirmed (ADR 0033). */
export function sameMedicineDose(a: unknown, b: unknown): boolean {
  const dose = own(a, 'dose');
  const other = own(b, 'dose');
  return (
    dose !== undefined &&
    other !== undefined &&
    own(a, 'medicineProductId') === own(b, 'medicineProductId') &&
    own(a, 'medicineName') === own(b, 'medicineName') &&
    own(dose, 'value') === own(other, 'value') &&
    own(dose, 'unit') === own(other, 'unit')
  );
}
