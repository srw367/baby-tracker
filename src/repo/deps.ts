// Injected dependencies (design 6.1): the repositories never read the clock,
// the phone's time zone or a random source directly, so tests can fake them.
import type { IanaZone, UtcMs, Uuid } from '../domain/types';
import { deviceZone } from '../time/zones';

export interface Deps {
  now(): UtcMs;
  zone(): IanaZone;
  uuid(): Uuid;
  deviceId: Uuid;
}

export function defaultDeps(deviceId: Uuid): Deps {
  return {
    now: () => Date.now(),
    zone: () => deviceZone(),
    uuid: () => crypto.randomUUID(),
    deviceId,
  };
}
