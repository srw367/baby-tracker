// Types of the UI frame that the feature screens (#6-#12) plug into (design 10).
import type { DayKey, EntryKind, IanaZone, UtcMs, Uuid } from '../domain/types';
import type { BackupRepository } from '../repo/backup';
import type { EntryRepository } from '../repo/entries';
import type { SettingsRepository } from '../repo/settings';
import type { FormGuard, UpdateClient } from '../sw/client';

/** A named form under a log route: the bottle form and the "past" forms (design 8.1). */
export type LogVariant = 'bottle' | 'past';

export type Route =
  | { name: 'home' }
  | { name: 'timeline'; day?: DayKey }
  | { name: 'log'; kind: EntryKind; id?: Uuid; variant?: LogVariant }
  | { name: 'settings' }
  | { name: 'import' };

export interface ToastInput {
  /** string = app text; { user } = user text, shown in its own bdi element. */
  parts: Array<string | { user: string }>;
  action?: { label: string; run(): void };
}

export interface AppContext {
  entries: EntryRepository;
  settings: SettingsRepository;
  backup: BackupRepository;
  live: { watch<T>(q: () => Promise<T>, onValue: (v: T) => void, onError: (e: unknown) => void): () => void };
  nav: { go(r: Route): void; back(): void; current(): Route };
  ticker: { onTick(cb: (now: UtcMs) => void): () => void };
  toast: { show(t: ToastInput): void };
  /** Decision 100: asks the put-down rating once more for a night sleep that was just stopped without one. */
  askRating(id: Uuid): void;
  forms: FormGuard;
  update: UpdateClient;
  now(): UtcMs;
  zone(): IanaZone;
}

/** Renders into `root`; returns an unmount function that cancels every watch and tick. */
export type Screen = (root: HTMLElement, ctx: AppContext, route: Route) => () => void;
