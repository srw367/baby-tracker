// Types of the UI frame that the feature screens (#6-#12) plug into (design 10).
import type { DayKey, EntryKind, IanaZone, UtcMs, Uuid } from '../domain/types';
import type { BackupRepository } from '../repo/backup';
import type { EntryRepository, UndoToken } from '../repo/entries';
import type { SettingsRepository } from '../repo/settings';
import type { FormGuard, UpdateClient } from '../sw/client';

/** A named form under a log route: the bottle form and the "past" forms (design 8.1). */
export type LogVariant = 'bottle' | 'past';

export type Route =
  | { name: 'home' }
  | { name: 'timeline'; day?: DayKey }
  | { name: 'log'; kind: EntryKind; id?: Uuid; variant?: LogVariant }
  | { name: 'settings' }
  | { name: 'import' }
  | { name: 'catch-up' }
  | { name: 'twice'; id?: Uuid };

export interface ToastInput {
  /** string = app text; { user } = user text, shown in its own bdi element. */
  parts: Array<string | { user: string }>;
  /** `opensScreen`: the button only opens a screen, so a burst of taps is not held back from it (ADR 0050). */
  action?: { label: string; run(): void; opensScreen?: boolean };
  /** Adds an Undo button (8 s lifetime). Set by offerUndo only; it is bound to the token of the write (ADR 0028). */
  undo?: () => void;
}

export interface AppContext {
  entries: EntryRepository;
  settings: SettingsRepository;
  backup: BackupRepository;
  live: { watch<T>(q: () => Promise<T>, onValue: (v: T) => void, onError: (e: unknown) => void): () => void };
  /** `previous()` is the route shown before this one (null at the start); edit screens return there (#11). */
  nav: { go(r: Route): void; /** Leave a finished form (Save, Delete): Back never reopens it (#99). */ finish(r: Route): void; back(): void; current(): Route; previous(): Route | null };
  ticker: { onTick(cb: (now: UtcMs) => void): () => void };
  toast: { show(t: ToastInput): void };
  /** How many slow writes have failed. Each one already got the "was not saved" toast, so a screen says no more (#75, #116). */
  slowFailures(): number;
  /** Decision 100: asks the put-down rating once more for a night sleep that was just stopped without one. */
  askRating(id: Uuid, joinUndo?: UndoToken): void;
  forms: FormGuard;
  /** Nothing can be saved any more: the database is closed for good (design data-model-and-storage.md 7.4.8). */
  stopped(): boolean;
  update: UpdateClient;
  now(): UtcMs;
  zone(): IanaZone;
}

/** Renders into `root`; returns an unmount function that cancels every watch and tick. */
export type Screen = (root: HTMLElement, ctx: AppContext, route: Route) => () => void;
