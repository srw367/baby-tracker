// Shapes of the two calls and the checks of a reply (docs/design/sync-and-server.md sections 2 and 6). Pure: no I/O,
// no Dexie, no DOM. The other end of the wire is server/baby_server/api.py.
import type { IanaZone, UtcMs, Uuid } from '../domain/types';

export const PROTOCOL = 1;
export const PUSH_MAX = 200; // items in one request
export const BODY_MAX_BYTES = 1_000_000;
export const REQUEST_IDS_MAX = 500;
export const KEEPALIVE_MAX_BYTES = 60_000;

export type SyncTable = 'entries' | 'places' | 'sharedSettings';
export type Outcome = 'stored' | 'same' | 'merged' | 'kept' | 'refused';
/** A record in the export shape: without rev, dirty and localSeq. */
export type WireRecord = Record<string, unknown>;
export type { IanaZone };

export interface PairRequest {
  protocol: 1;
  code: string;
  deviceId: Uuid;
}
export interface PairReply {
  token: string;
  deviceId: Uuid;
  server: Uuid;
}

export interface PushItem {
  table: SyncTable;
  base: number | null; // the row's rev
  seq: number; // the row's localSeq
  offer?: true;
  record: WireRecord;
}

export interface SyncRequest {
  protocol: 1;
  schemaVersion: number;
  appVersion: string;
  server: Uuid;
  phoneNo: Uuid;
  requestIds: Uuid[]; // the last one is this request's
  since: number;
  seen: number;
  pull: boolean;
  push: PushItem[];
}

export interface SyncResult {
  table: SyncTable;
  id: string; // for a setting: its key
  outcome: Outcome;
  rev: number | null;
  seq: number;
  code?: string;
  record?: WireRecord;
  lost?: WireRecord;
}

export type Totals = Record<SyncTable, { count: number; sum: number }>;

export interface SyncReply {
  server: Uuid;
  now: UtcMs;
  appVersion: string;
  backupAt: UtcMs | null;
  results: SyncResult[];
  beaten: { table: SyncTable; id: string; rev: number; record: WireRecord }[];
  records: { table: SyncTable; rev: number; record: WireRecord }[];
  since: number;
  more: boolean;
  stop?: 'update-app' | 'lost-changes';
  totals: Totals;
}

/**
 * The reply as the phone may apply it, or null: not an object, another `server`, a list or number of the wrong shape, or
 * `results` that don't answer `push` item for item (with `lost-changes` they are empty). Unknown fields are ignored. The
 * records are not checked here.
 */
export function checkSyncReply(_body: unknown, _request: SyncRequest): SyncReply | null {
  throw new Error('not implemented');
}
