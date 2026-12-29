// When to sync and what to do with each answer (sync-and-server.md sections 2 and 3). No Dexie here: the rows are read
// and written through src/repo/sync.ts. No DOM: the caller tells it what happened (piece 6 shows the status).
import type { UtcMs, Uuid } from '../domain/types';
import type { Mismatch, RefusedRecord, SyncRepository } from '../repo/sync';
import type { Send } from './http';

export interface EngineDeps {
  repo: SyncRepository;
  send: Send;
  now(): UtcMs;
  /** A one-shot timer. Returns what cancels it. */
  after(ms: number, run: () => void): () => void;
  appVersion: string;
  deviceId: Uuid;
  /** `app-older` and `update-app`: look for the app's update. */
  onUpdateNeeded?(): void;
}

/** A fixed word, never data (P-09). `offline`: no answer, 30 s, 5xx. `bad-reply`: a 200 that can't be applied. */
export type SyncProblem =
  | 'offline'
  | 'not-connected'
  | 'server-older'
  | 'app-older'
  | 'update-app'
  | 'other-server'
  | 'too-big'
  | 'bad-request'
  | 'not-found'
  | 'bad-reply';

export interface SyncStatus {
  connected: boolean;
  problem: SyncProblem | null;
  lastSyncAt: UtcMs | null;
  /** Unsent rows; untouched defaults don't count. */
  waiting: number;
  refused: RefusedRecord[];
  damaged: number;
  /** This phone's clock minus the server's; null while the difference is 5 minutes or less. */
  clockFastMs: number | null;
  backupAt: UtcMs | null;
  mismatch: Mismatch[] | null;
}

export type ConnectResult =
  | { result: 'connected' }
  | { result: 'other-server'; join(): Promise<void> }
  | { result: 'bad-code' | 'device-in-use' | 'offline' | 'failed' };

export interface SyncEngine {
  connect(code: string): Promise<ConnectResult>;
  /** The app is usable after opening. */
  open(): void;
  /** The app came to the front, or online. */
  resume(): void;
  /** The app is left: what is unsent is sent at once with keepalive, and the on-screen timer stops. */
  hide(): void;
  /** A change was saved. */
  saved(): void;
  /** Rounds until nothing is left to send or fetch, or one fails. Never rejects. */
  syncNow(): Promise<void>;
  /** Resolves when the rounds started so far have ended. */
  settled(): Promise<void>;
  status(): Promise<SyncStatus>;
  /** Cancels every timer. */
  stop(): void;
}

export function createSyncEngine(_deps: EngineDeps): SyncEngine {
  const todo = (): never => {
    throw new Error('not implemented');
  };
  return {
    connect: async () => todo(),
    open: todo,
    resume: todo,
    hide: todo,
    saved: todo,
    syncNow: async () => todo(),
    settled: async () => todo(),
    status: async () => todo(),
    stop: todo,
  };
}
