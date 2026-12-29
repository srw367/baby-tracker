// What every local write stamps on a record (ADR 0009; design sync-and-server.md 4.2, 5.2).
import type { UtcMs } from './types';

/** The localSeq of the next write: one more than a stored whole number, else 1 (#192, #46). */
export function nextSeq(stored: unknown): number {
  return typeof stored === 'number' && Number.isSafeInteger(stored) && stored >= 0 && Number.isSafeInteger(stored + 1) ? stored + 1 : 1;
}

/** updatedAt of a write: now, but never before createdAt, which another phone's clock may have put ahead (#230). */
export function updatedAtFor(createdAt: unknown, now: UtcMs): UtcMs {
  return typeof createdAt === 'number' && Number.isSafeInteger(createdAt) && createdAt > now ? createdAt : now;
}
