// Injected dependencies (design 6.1): the repositories never read the clock,
// the phone's time zone or a random source directly, so tests can fake them.
import type { IanaZone, UtcMs, Uuid } from '../domain/types';
import { deviceZone } from '../time/zones';

export interface Deps {
  now(): UtcMs;
  zone(): IanaZone;
  uuid(): Uuid;
  deviceId: Uuid;
  /** Storage usage in bytes, for the import's N-10 budget check. null or no `usage`: the check is skipped. Optional so older test deps still fit. */
  estimate?(): Promise<{ usage?: number } | null>;
}

export function defaultDeps(deviceId: Uuid): Deps {
  return {
    now: () => Date.now(),
    zone: () => deviceZone(),
    uuid: () => crypto.randomUUID(),
    deviceId,
    estimate: async () => {
      const storage = (globalThis as { navigator?: { storage?: { estimate?: () => Promise<{ usage?: number }> } } }).navigator?.storage;
      return storage?.estimate ? storage.estimate() : null;
    },
  };
}
