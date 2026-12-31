// Types of the UI frame that the feature screens (#6-#12) plug into (design 10).
import type { Question } from '../domain/same-event';
import type { DayKey, EntryKind, IanaZone, UtcMs, Uuid } from '../domain/types';
import type { BackupRepository } from '../repo/backup';
import type { EntryRepository, UndoToken } from '../repo/entries';
import type { SettingsRepository } from '../repo/settings';
import type { SyncNotice } from '../repo/sync';
import type { FormGuard, UpdateClient } from '../sw/client';
import type { HomeFlags, OlderCounts, Part } from './view/twice-vm';

/** A named form under a log route: the bottle form and the "past" forms (design 8.1). */
export type LogVariant = 'bottle' | 'past';

export type Route =
  | { name: 'home' }
  | { name: 'timeline'; day?: DayKey }
  /** No `tab`: the overview, which shows Sleep until there is one (stats-and-charts.md 5). No `days`: 7. */
  | { name: 'stats'; tab?: 'sleep' | 'feeds' | 'diapers'; days?: 30 }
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
  /** Home build only. */
  server?: ServerParts;
  now(): UtcMs;
  zone(): IanaZone;
}

/** One notice of a sync, under "Events to check" (sync-and-server.md 4.3). */
/** Taken: what to say, and how to take it back; `undo` gives what to say then. Else what to say instead. */
export type CheckAnswer = { failed: string } | { done: string; undo: (() => Promise<string>) | null };

export interface CheckItem {
  key: string;
  medicine: boolean;
  /** Changes when anything shown does. */
  sig: string;
  intro: Part[];
  lines: Part[][];
  choices: { label: string; run(): Promise<CheckAnswer> }[];
}

/** A "Yes" to "Was this backup made on this phone?" (section 9): this phone takes the old id. */
export interface Takeover {
  id: Uuid;
  /** Inside the import's transaction; call what it returns once that has committed. */
  within(): Promise<() => void>;
  /** When there is nothing to import. */
  now(): Promise<void>;
}

/** What the home build adds for the home server (sync-and-server.md). The Pages build has none of it. */
export interface ServerParts {
  /** Home's header line and backup notice: first in `root`, only while there is something to say. */
  homeHead(root: HTMLElement, ctx: AppContext): () => void;
  /** Read inside Home's live query. */
  notices(): Promise<SyncNotice[]>;
  flags(questions: Question[], older: OlderCounts, notices: SyncNotice[]): HomeFlags;
  /** The notices as "Events to check" shows them; read inside its live query. */
  checks(): Promise<CheckItem[]>;
  settingsSection(ctx: AppContext): { el: HTMLElement; dispose(): void };
  /** null: nothing to ask. Else `ask` draws the question into `host` and resolves with the answer; null is No. */
  samePhone(exportedBy: Uuid | null): Promise<{ ask(host: HTMLElement): Promise<Takeover | null> } | null>;
  /** The app is usable: sync may begin. */
  start(): void;
}

/** Renders into `root`; returns an unmount function that cancels every watch and tick. */
export type Screen = (root: HTMLElement, ctx: AppContext, route: Route) => () => void;
