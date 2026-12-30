// Shapes of the two calls and the checks of a reply (docs/design/sync-and-server.md sections 2 and 6). Pure: no I/O,
// no Dexie, no DOM. The other end of the wire is server/baby_server/api.py.
import { EARLIEST_TIME_MS, LATEST_TIME_MS } from '../domain/limits';
import type { IanaZone, UtcMs, Uuid } from '../domain/types';

export const PROTOCOL = 1;
export const PUSH_MAX = 200; // items in one request
export const BODY_MAX_BYTES = 1_000_000;
export const REQUEST_IDS_MAX = 500;
export const KEEPALIVE_MAX_BYTES = 60_000;
export const RECORDS_MAX = 500; // `records` of one reply
export const RECORD_MAX_BYTES = 16_000; // one record, as compact JSON in UTF-8
/** A reply's body: 500 fetched records, 200 results with `record` and `lost`, and 1,600,000 for the rest (section 2). */
export const REPLY_MAX_BYTES = (RECORDS_MAX + 2 * PUSH_MAX) * RECORD_MAX_BYTES + 1_600_000;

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
 * The reply as the phone may apply it (a `backupAt` outside 2020 to 2100 counts as unknown, null), or null: not an object, another `server`, a list or number of the wrong shape, or
 * `results` that don't answer `push` item for item (with `lost-changes` they are empty). Unknown fields are ignored. The
 * records are not checked here, only that each one is the record it is said to be.
 */
export function checkSyncReply(body: unknown, request: SyncRequest): SyncReply | null {
  if (!isObject(body) || body.server !== request.server) return null;
  const { now, appVersion, backupAt, results, beaten, records, since, more, stop, totals } = body;
  if (!isCount(now) || typeof appVersion !== 'string' || !(backupAt === null || typeof backupAt === 'number')) return null;
  if (!isNumber(since) || typeof more !== 'boolean') return null;
  if (!(stop === undefined || stop === 'update-app' || stop === 'lost-changes')) return null;
  if (!Array.isArray(results) || !Array.isArray(beaten) || !Array.isArray(records) || records.length > RECORDS_MAX) return null;
  if (!isObject(totals) || !TABLES.every((t) => isTotal(totals[t]))) return null;
  if (results.length !== (stop === 'lost-changes' ? 0 : request.push.length)) return null;
  const answers = results.every((r: unknown, i) => isResult(r, request.push[i] as PushItem));
  const replaced = beaten.every(
    (b: unknown) => isObject(b) && isTable(b.table) && typeof b.id === 'string' && isRev(b.rev) && isRecordOf(b.table, b.record, b.id),
  );
  const fetched = records.every((r: unknown) => isObject(r) && isTable(r.table) && isRev(r.rev) && isRecordOf(r.table, r.record));
  if (!(answers && replaced && fetched)) return null;
  // Only the backup line hangs on it: a wrong one must not stop syncing.
  const known = isCount(backupAt) && backupAt >= EARLIEST_TIME_MS && backupAt <= LATEST_TIME_MS;
  return { ...(body as unknown as SyncReply), backupAt: known ? backupAt : null };
}

/** A pair reply with a token and two ids, or null. */
export function checkPairReply(body: unknown): PairReply | null {
  if (!isObject(body)) return null;
  const { token, server, deviceId } = body;
  if (typeof token !== 'string' || token === '' || !isUuid(server) || !isUuid(deviceId)) return null;
  return { token, server, deviceId };
}

/** The id of a record in its table; for a setting its key. */
export const recordId = (table: SyncTable, record: WireRecord): unknown => (table === 'sharedSettings' ? record.key : record.id);

const TABLES: readonly SyncTable[] = ['entries', 'places', 'sharedSettings'];
const OUTCOMES: readonly unknown[] = ['stored', 'same', 'merged', 'kept', 'refused'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTable = (v: unknown): v is SyncTable => TABLES.includes(v as SyncTable);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
/** A `rev`, `since` or `seq`: the server's clock gives the first two until 2100, and edit numbers count from 1. */
const isNumber = (v: unknown): v is number => isCount(v) && v <= LATEST_TIME_MS;
const isRev = (v: unknown): v is number => isNumber(v) && v > 0;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
const isTotal = (v: unknown): boolean => isObject(v) && isCount(v.count) && isCount(v.sum);

function isRecordOf(table: SyncTable, record: unknown, id?: unknown): boolean {
  if (!isObject(record)) return false;
  if (new TextEncoder().encode(JSON.stringify(record)).length > RECORD_MAX_BYTES) return false;
  const own = recordId(table, record);
  return typeof own === 'string' && own !== '' && (id === undefined || own === id);
}

function isResult(r: unknown, item: PushItem): boolean {
  if (!isObject(r) || r.table !== item.table || r.id !== recordId(item.table, item.record)) return false;
  if (!OUTCOMES.includes(r.outcome) || !isNumber(r.seq)) return false;
  if (r.outcome === 'refused' ? r.rev !== null : !isRev(r.rev)) return false;
  // What the server didn't take comes back with the record it kept. Only a deletion can be `merged` into a version that
  // equals what was sent, and that one is left out (section 2).
  if (r.record === undefined && (r.outcome === 'kept' || (r.outcome === 'merged' && item.record.deleted !== 1))) return false;
  if (r.code !== undefined && typeof r.code !== 'string') return false;
  return [r.record, r.lost].every((v) => v === undefined || isRecordOf(item.table, v, r.id));
}
