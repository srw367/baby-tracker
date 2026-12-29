// Read what to send; apply one reply in one transaction (sync-and-server.md sections 3 to 5). No other sync code touches
// Dexie. Every method that writes is one rw transaction, so the app may be closed between any two calls.
// The state is deviceMeta 'sync' (section 3.5) and the notices deviceMeta 'syncNotices' (4.3): no new table or version.
import type { AppDb } from '../db/schema';
import type { UtcMs, Uuid } from '../domain/types';
import type { PairReply, SyncReply, SyncRequest, SyncTable, WireRecord } from '../sync/protocol';
import type { Deps } from './deps';

export type StopReason = 'not-connected' | 'other-server';

export interface SyncState {
  token: string;
  server: Uuid;
  phoneNo: Uuid;
  requestIds: Uuid[];
  since: number;
  seen: number;
  /** null: no offers to make. */
  offerFrom: unknown;
  lastSyncAt: UtcMs | null;
  backupAt: UtcMs | null;
  checkedAt: UtcMs | null;
  /** Nothing is sent until the phone is connected again. */
  stopped?: StopReason;
}

export interface PreparedRequest {
  token: string;
  request: SyncRequest;
  /** The `skip` it was prepared with, so that `apply` can leave those out of `unsent`. */
  skip?: PrepareOptions['skip'];
}

export interface PrepareOptions {
  appVersion: string;
  /** Refused records, left out until the next start. */
  skip?: readonly { table: SyncTable; id: string }[];
  /** At most this many items (after a 413); default 200. */
  limit?: number;
  /** The body, as UTF-8 JSON, stays within this (keepalive: 60,000); default 1,000,000. */
  maxBytes?: number;
}

export interface RefusedRecord {
  table: SyncTable;
  id: string;
  code: string;
}

export interface Mismatch {
  table: SyncTable;
  here: number;
  server: number;
}

export interface Applied {
  more: boolean;
  /** Something is still unsent (refused ones aside) or to be offered. */
  unsent: boolean;
  refused: RefusedRecord[];
  stop: 'update-app' | 'lost-changes' | null;
  /** The check of 3.4 still differs after its full round. */
  mismatch: Mismatch[] | null;
}

export type NoticeAnswer = 'ok' | 'keep' | 'use-other' | 'bring-back';

export interface SyncNotice {
  key: string;
  type: 'deleted' | 'changed' | 'repaired';
  table: SyncTable;
  id: string;
  medicine: boolean;
  /** `changed`: the other version. `deleted`: the values as they were here. `repaired`: null. */
  other: WireRecord | null;
  answers: NoticeAnswer[];
}

export interface SyncRepository {
  state(): Promise<SyncState | null>;
  /**
   * Stores what pairing gave: token, server, a new phoneNo, an empty id list, the server's deviceId. The same server
   * again keeps since, seen and offerFrom. Another server: nothing is written unless `joinOther`, which starts as after
   * `lost-changes`.
   */
  connect(pair: PairReply, opts?: { joinOther?: boolean }): Promise<'connected' | 'other-server'>;
  /** Saves a new request id and reads what to send. null: not connected, or stopped. */
  prepare(opts: PrepareOptions): Promise<PreparedRequest | null>;
  /** Applies one reply. null: thrown away, because phoneNo has changed since. */
  apply(sent: PreparedRequest, reply: SyncReply): Promise<Applied | null>;
  /** 409 new-number. */
  newNumber(sent: PreparedRequest): Promise<void>;
  /** 401 and 409 other-server. */
  halt(sent: PreparedRequest, reason: StopReason): Promise<void>;
  counts(): Promise<{ waiting: number; damaged: number }>;
  /** Unanswered, medicine first. */
  notices(): Promise<SyncNotice[]>;
  answer(key: string, answer: NoticeAnswer): Promise<void>;
}

export function createSyncRepository(_db: AppDb, _deps: Deps): SyncRepository {
  const todo = async (): Promise<never> => {
    throw new Error('not implemented');
  };
  return {
    state: todo,
    connect: todo,
    prepare: todo,
    apply: todo,
    newNumber: todo,
    halt: todo,
    counts: todo,
    notices: todo,
    answer: todo,
  };
}
