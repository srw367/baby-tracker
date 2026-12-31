// Read what to send; apply one reply in one transaction (sync-and-server.md sections 3 to 5). No other sync code touches
// Dexie. Every method that writes is one rw transaction, so the app may be closed between any two calls; inside one,
// only Dexie is awaited. The state is deviceMeta 'sync' (section 3.5) and the notices deviceMeta 'syncNotices' (4.3):
// no new table or version. Which version wins is never decided by a clock: only `rev`, `localSeq` and the server.
import { migrateRecord } from '../db/migrations';
import { SCHEMA_VERSION } from '../db/schema';
import type { AppDb } from '../db/schema';
import { isBaby } from '../domain/baby';
import { own } from '../domain/rebuild';
import { rebuildRecord, recordIssues } from '../domain/read-record';
import type { Entry, EntryRecord, UtcMs, Uuid } from '../domain/types';
import { conflictKey, PAIR_PREFIX, UUID_V4 } from '../domain/validate';
import { isUntouchedDefault, nextSeq, sameMedicineDose, updatedAtFor } from '../domain/write-rules';
import type { SettingChange } from '../io/merge';
import { BODY_MAX_BYTES, PROTOCOL, PUSH_MAX, REQUEST_IDS_MAX, recordId } from '../sync/protocol';
import type { PairReply, PushItem, SyncReply, SyncRequest, SyncResult, SyncTable, Totals, WireRecord } from '../sync/protocol';
import { addCopy } from './copy-entry';
import type { Deps } from './deps';
import { ConflictError } from './errors';
import { writePairs } from './pair-records';
import { OFFER_START, SYNC_KEY, TAKEN_KEY } from './sync-flag';
import type { Taken } from './sync-flag';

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
  /** Nothing is sent until the phone is connected again. `disconnected`: a parent's own doing. */
  stopped?: StopReason | 'disconnected';
  /** A check of section 3.4 has started its full round: the next check only reports. */
  fullRound?: boolean;
  /** What that next check still found; cleared by a check that agrees. */
  mismatch?: Mismatch[] | null;
  /** While the first sync is under way: the settings it has changed (5.1). */
  first?: string[];
  /** The server has more to send than this phone has fetched: no question about a replaced version is shown (4.5). */
  paging?: true;
}

interface OfferPosition {
  table: number;
  after: string | null;
}

export interface PreparedRequest {
  token: string;
  request: SyncRequest;
  /** The `skip` it was prepared with, so that `apply` can leave those out of `unsent`. */
  skip?: PrepareOptions['skip'];
  /** Where the offers stood, and where they stand once this request is answered. */
  offerFrom?: unknown;
  offerTo?: OfferPosition;
}

export interface PrepareOptions {
  appVersion: string;
  /** Refused records, left out until the next start. */
  skip?: readonly { table: SyncTable; id: string }[];
  /** At most this many items (after a 413); default 200. */
  limit?: number;
  /** The body, as UTF-8 JSON, stays within this (keepalive: 60,000); default 1,000,000. */
  maxBytes?: number;
  /** Only a request that carries a change: else null, and nothing is stored. */
  unsentOnly?: boolean;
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
  /** Rows whose newer version this app can't read: they stay unsent and are not sent again before the next start. */
  held: { table: SyncTable; id: string }[];
  stop: 'update-app' | 'lost-changes' | null;
  /** The check of 3.4 still differs after its full round. */
  mismatch: Mismatch[] | null;
}

export type NoticeAnswer = 'ok' | 'keep' | 'use-other' | 'bring-back';
/**
 * Takes one answer back, in one transaction (N-09): the notice is listed again, and what the answer wrote is taken back.
 * 'undo-changed': the entry has changed since and was left as it is; the notice is listed all the same.
 */
export type NoticeUndo = () => Promise<void>;

export interface SyncNotice {
  key: string;
  type: 'deleted' | 'changed' | 'repaired' | 'setting';
  table: SyncTable;
  id: string;
  medicine: boolean;
  /** `changed`: the other version. `deleted`: the values as they were here. Else null. */
  other: WireRecord | null;
  /** `setting`: what the first sync changed, as the import words it. */
  change?: SettingChange;
  answers: NoticeAnswer[];
  /** The entry as it is now, or null. */
  current?: Entry | null;
  /** Names what is shown here: an answer that carries it is refused once that has changed. */
  version?: string;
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
  /** Applies one reply. null: thrown away, because phoneNo has changed since or a later request has been answered. */
  apply(sent: PreparedRequest, reply: SyncReply): Promise<Applied | null>;
  /** 409 new-number. Obeyed only for the newest request. */
  newNumber(sent: PreparedRequest): Promise<void>;
  /** 401 and 409 other-server. */
  halt(sent: PreparedRequest, reason: StopReason): Promise<void>;
  counts(): Promise<{ waiting: number; damaged: number }>;
  /** As `counts().waiting`. Above 500 unsent rows it is the index's count, damaged rows among them: reading them is slow. */
  waiting(): Promise<number>;
  /** Removes the token; every row, `since` and `seen` stay. A reply still under way is then thrown away. */
  disconnect(): Promise<void>;
  /** What the "same phone" question of section 9 depends on. */
  samePhoneFacts(): Promise<{ connected: boolean; ownEntries: number; deviceId: Uuid }>;
  /** Makes this phone the author `id`. Refused once it was connected or has an entry of its own. */
  takeDeviceId(id: Uuid): Promise<void>;
  /** The same inside a transaction over entries and deviceMeta. Call what it returns once that has committed. */
  takeDeviceIdWithin(id: Uuid): Promise<() => void>;
  /** A new author id of this phone's own, after a wrong "same phone" answer. No entry changes. Refused once connected. */
  newDeviceId(): Promise<void>;
  /** Unanswered, medicine first. */
  notices(): Promise<SyncNotice[]>;
  /** null: it was answered already. */
  answer(key: string, answer: NoticeAnswer, version?: string): Promise<NoticeUndo | null>;
}

/** Tells `changed` whenever a row is written as unsent, for the engine's `saved()`. */
export function onUnsentWrite(db: AppDb, changed: () => void): void {
  for (const name of TABLES) {
    const table = db.table<Row, string>(name);
    table.hook('creating', (_key, row) => {
      if (row.dirty === 1) changed();
    });
    table.hook('updating', (changes, _key, row) => {
      if ({ ...row, ...(changes as Row) }.dirty === 1) changed();
    });
  }
}

type Row = Record<string, unknown>;

/** The order of a request and of the offers. */
const TABLES: readonly SyncTable[] = ['sharedSettings', 'places', 'entries'];
const NOTICES_KEY = 'syncNotices';
/** The records that name the copies "Bring back" made (same-event.md 5.2). */
const BACK_PREFIX = `${PAIR_PREFIX}back:`;
const NOTICES_MAX = 50;
const ANSWERED_MAX = 500;
const CHECK_EVERY_MS = 24 * 3_600_000;
/** Older than this, what a sync brought needs a full search (same-event.md 3). */
const RECENT_MS = 7 * 86_400_000;
const CHUNK = 200;
/** The words a refusal may carry (section 2). Another one is not kept: an error is never free text. */
const REFUSED_CODES: readonly string[] = ['bad-record', 'too-big', 'full', 'newer-stored'];
/** A record's own word on these is never taken: they are the phone's and the server's. */
const COUNT_EXACTLY = 500;
const LOCAL = ['rev', 'dirty', 'localSeq', 'doseHistoryConfirmed'];
/** "Equal" and "same values" of section 4.1. */
const NOT_COMPARED = ['rev', 'schemaVersion'];
const NOT_VALUES = ['rev', 'schemaVersion', 'updatedAt', 'deleted'];

const without = (rec: Row, names: readonly string[]): Row => Object.fromEntries(Object.entries(rec).filter(([k]) => !names.includes(k)));
const isRev = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const keyOf = (table: SyncTable, row: Row): string => String(recordId(table, row));
const isNewer = (rec: Row): boolean => typeof rec.schemaVersion === 'number' && rec.schemaVersion > SCHEMA_VERSION;
const bytes = (v: unknown): number => new TextEncoder().encode(JSON.stringify(v)).length;

/** Canonical JSON, keys sorted. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (typeof v !== 'object' || v === null) return JSON.stringify(v) ?? 'null';
  const rec = v as Row;
  const keys = Object.keys(rec).filter((k) => rec[k] !== undefined);
  return `{${keys.sort().map((k) => `${JSON.stringify(k)}:${stable(rec[k])}`).join(',')}}`;
}

/** The row rebuilt, or null when it is damaged: not sent, not offered. */
function readable(table: SyncTable, row: unknown): Row | null {
  try {
    const rebuilt = rebuildRecord(table, row);
    return rebuilt !== row && recordIssues(table, rebuilt).length === 0 ? (rebuilt as Row) : null;
  } catch {
    return null;
  }
}

// The server numbers each saved version (its `rev`) with its clock in milliseconds, so every server's numbers are above
// this one (a moment in 2017). A phone that joins another server takes this much off the old server's numbers. They are
// then below all the new server gives out, so an old number is never mistaken for one of the new server's. It is added
// back only when the phone offers its copy to the new server, to say which copy is older (sync-and-server.md 5.3).
const OLD_SERVER_SHIFT = 1_500_000_000_000;

/** The `base` of a deletion of a row this app can't read. It is below every rev (those are times in ms). */
const DELETION_ONLY = 1;

/**
 * An unsent deletion of a row this app can't read, or null. It is sent as an offer with `base` 1: whatever the row holds,
 * the server then only deletes its own version and takes no values (4.1, 5.3 rule 3b).
 */
function unreadDeletion(table: SyncTable, row: Row): Row | null {
  if (table === 'sharedSettings' || row.deleted !== 1 || row.dirty !== 1 || !isRev(row.rev)) return null;
  try {
    return JSON.parse(JSON.stringify(without(row, LOCAL))) as Row;
  } catch {
    return null;
  }
}

/** A record from the server through the import's steps. One that fails them is taken as it came, so nothing is lost. */
function incoming(table: SyncTable, raw: WireRecord): { record: Row; ok: boolean } {
  const clean = without(raw, LOCAL);
  try {
    const migrated = migrateRecord(clean, table, clean.schemaVersion as number) as Row;
    const record = readable(table, { ...migrated, rev: null });
    if (record) return { record, ok: true };
  } catch {
    // Kept as it came.
  }
  return { record: clean, ok: false };
}

const comparable = (table: SyncTable, raw: WireRecord, ignored: readonly string[]): string =>
  stable(without(incoming(table, raw).record, ignored));

/** The row as the server's record replaces it. A confirmed dose stays only with the same product, name and dose. */
function replaced(table: SyncTable, row: Row | undefined, raw: WireRecord, rev: number): Row {
  const next: Row = { ...incoming(table, raw).record, rev, dirty: 0, localSeq: row ? nextSeq(row.localSeq) : 1 };
  if (row?.doseHistoryConfirmed === 1 && sameMedicineDose(row.details, next.details)) next.doseHistoryConfirmed = 1;
  return next;
}

// ---- Notices (section 4.3) --------------------------------------------------

interface StoredNotice extends Omit<SyncNotice, 'answers' | 'current' | 'version'> {
  /** Every name this notice goes by, so that an answer covers each of them. */
  keys: string[];
  /** `changed`: the other version as text, for "equal to one already listed". */
  same?: string;
  /** Holds a version no server stores: like medicine, never pushed out. */
  lost?: true;
}
interface NoticeData {
  list: StoredNotice[];
  answered: string[];
}

async function readNotices(db: AppDb): Promise<NoticeData> {
  const value = (await db.deviceMeta.get(NOTICES_KEY))?.value as NoticeData | undefined;
  return { list: [...(value?.list ?? [])], answered: [...(value?.answered ?? [])] };
}

/** The names of those records that are `true`. */
const trueKeys = (records: readonly ({ key: string; value: unknown } | undefined)[]): Set<string> =>
  new Set(records.flatMap((r) => (r?.value === true ? [r.key] : [])));

/** The list inside one transaction: `add` what happened, then `save`. */
async function openNotices(db: AppDb) {
  const data = await readNotices(db);
  let changed = false;
  return {
    add(n: Omit<StoredNotice, 'keys'>): void {
      if (data.answered.includes(n.key)) return;
      const old = data.list.findIndex(
        (o) => o.type === n.type && o.id === n.id && (o.keys.includes(n.key) || (n.same !== undefined && o.same === n.same)),
      );
      if (old >= 0 && n.type !== 'setting') {
        if (n.lost && !data.list[old]!.lost) {
          data.list[old]!.lost = true;
          changed = true;
        }
        const keys = data.list[old]!.keys;
        if (!keys.includes(n.key)) {
          keys.push(n.key);
          changed = true;
        }
        return;
      }
      if (old >= 0) data.list.splice(old, 1);
      data.list.push({ ...n, keys: [n.key] });
      changed = true;
    },
    /**
     * Cuts a full list: answered questions go first, whatever their kind, then the oldest. Unanswered medicine and lost
     * versions never do, so a list of those alone grows. Only once a fetch has finished: an answer can come on a later page than its question.
     */
    async cut(): Promise<void> {
      const over = data.list.length - NOTICES_MAX;
      if (over <= 0) return;
      const yes = trueKeys(await db.sharedSettings.bulkGet(data.list.flatMap(conflictKeys)));
      const settled = data.list.map((o) => isSettled(yes, o));
      const order = [...data.list.filter((_, i) => settled[i]), ...data.list.filter((o, i) => !settled[i] && !o.medicine && !o.lost)];
      const go = new Set(order.slice(0, over));
      data.list = data.list.filter((o) => !go.has(o));
      changed ||= go.size > 0;
    },
    async save(): Promise<void> {
      if (changed) await db.deviceMeta.put({ key: NOTICES_KEY, value: data });
    },
  };
}
type Notices = Awaited<ReturnType<typeof openNotices>>;

/** A version of an entry that this phone or the other one made and that isn't the entry's (4.3). */
function noteOtherVersion(
  notices: Notices,
  row: Row | undefined,
  reference: Row | null,
  other: WireRecord,
  name: string,
  lost?: true,
): void {
  // The entry's own values are not listed; what can't be compared is.
  if (reference && comparable('entries', reference, NOT_VALUES) === comparable('entries', other, NOT_VALUES)) return;
  const id = String(other.id);
  const same = comparable('entries', other, NOT_COMPARED);
  notices.add({
    key: name || `lost:${id}:${same}`,
    type: 'changed',
    table: 'entries',
    id,
    medicine: row?.kind === 'medicine' || other.kind === 'medicine',
    other,
    same,
    lost,
  });
}

/** A row as a parent knows it: what a sync alone changes is left out. */
const contentOf = (row: Row | undefined): string => (row ? stable(without(row, LOCAL)) : '');

const changedSince = () => new ConflictError('The entry changed since', 'undo-changed');

async function refuseSecondTimer(db: AppDb, id: string, kind: unknown): Promise<void> {
  const running = await db.entries.where('running').equals(1).toArray();
  const second = running.some((r) => r.id !== id && r.deleted === 0 && r.kind === kind && readable('entries', r) !== null);
  if (second) throw new ConflictError(`A ${String(kind)} timer is already running`, 'timer-running');
}

/** What a notice shows: its own values and the entry's edit number. A later answer must still name it. */
const versionOf = (n: StoredNotice, row: Row | undefined): string => stable([n.other, n.change ?? null, row?.localSeq ?? null]);

/** The `rev` of each replaced version a question stands for. Another kind of notice has none. */
const beatenRevs = (n: StoredNotice): number[] =>
  n.keys.filter((k) => k.startsWith('beaten:')).map((k) => Number(k.split(':')[2]));

/** The `pair:` records of a question about replaced versions, one for each it stands for (4.5). Else none. */
const conflictKeys = (n: StoredNotice): string[] => beatenRevs(n).map((rev) => conflictKey(n.id, rev));

/**
 * Whether the answer about the newest version the question stands for is `true`, given on either phone. One about an
 * older version does not settle it: that parent may not have seen the later change (4.5, ADR 0086).
 */
const isSettled = (yes: Set<string>, n: StoredNotice): boolean => {
  const revs = beatenRevs(n);
  return revs.length > 0 && yes.has(conflictKey(n.id, revs.reduce((a, b) => Math.max(a, b))));
};

const lookAgain = () => new ConflictError('These entries changed. Look again.', 'entry-changed');

/** What can be answered now, from the row as it is. `copied`: a live copy of the entry is there already. */
function answersFor(n: StoredNotice, row: Row | undefined, copied: boolean): NoticeAnswer[] {
  if (n.type === 'repaired' || n.type === 'setting') return ['ok'];
  const other = n.other && !isNewer(n.other) ? incoming('entries', n.other) : null;
  if (n.type === 'deleted') return other?.ok && row?.deleted === 1 && !copied ? ['ok', 'bring-back'] : ['ok'];
  const current = row && readable('entries', row);
  // Not offered: a version this app can't read, and a running copy of a stopped timer (F-04).
  if (!other?.ok || !current || (other.record.running === 1 && current.running === 0)) return ['keep'];
  if (current.deleted !== 1) return ['keep', 'use-other'];
  return copied ? ['keep'] : ['keep', 'bring-back'];
}

// ---- The repository ---------------------------------------------------------

/** `onOlderPulled`: a sync has written what the older "Logged twice?" counts may depend on (same-event.md 3). */
export function createSyncRepository(db: AppDb, deps: Deps, hooks: { onOlderPulled?: () => void } = {}): SyncRepository {
  const table = (name: SyncTable) => db.table<Row, string>(name);
  const all = <T>(fn: () => Promise<T>): Promise<T> =>
    db.transaction('rw', db.deviceMeta, db.entries, db.places, db.sharedSettings, fn);
  const load = async (): Promise<SyncState | null> => ((await db.deviceMeta.get(SYNC_KEY))?.value as SyncState | undefined) ?? null;
  const save = async (state: SyncState): Promise<void> => {
    await db.deviceMeta.put({ key: SYNC_KEY, value: state });
  };

  /**
   * What a list of notices is judged by. A `then` chain, and not `async`: what a transaction awaits must be Dexie's own
   * promise. Inside a live query, such as Home's, the transaction was lost on the way back through `async` helpers of
   * ours, one awaiting another, and the question was never shown.
   */
  const factsFor = (list: readonly StoredNotice[]) =>
    db.sharedSettings
      .where('key')
      .startsWith(BACK_PREFIX)
      .toArray()
      .then((records) => {
        const back = [...trueKeys(records)];
        const ids = [...list.filter((n) => n.table === 'entries').map((n) => n.id), ...back.map((k) => k.slice(k.lastIndexOf(':') + 1))];
        return db.sharedSettings.bulkGet(list.flatMap(conflictKeys)).then((pairs) =>
          table('entries')
            .bulkGet(ids)
            .then((rows) => ({ yes: trueKeys(pairs), back, rows: new Map(ids.map((id, i) => [id, rows[i]])) })),
        );
      });
  type Facts = Awaited<ReturnType<typeof factsFor>>;

  const rowOf = (n: StoredNotice, facts: Facts): Row | undefined => (n.table === 'entries' ? facts.rows.get(n.id) : undefined);

  /** Whether a live copy of the entry, or of a copy of it, exists (same-event.md 5.2). */
  function liveCopy(id: string, { back, rows }: Facts): boolean {
    const seen = new Set([id]);
    for (const of of seen) {
      const prefix = `${BACK_PREFIX}${of}:`;
      for (const key of back) {
        if (!key.startsWith(prefix)) continue;
        const copy = key.slice(prefix.length);
        seen.add(copy);
        if (rows.get(copy)?.deleted === 0) return true;
      }
    }
    return false;
  }

  /**
   * Whether a question about replaced versions is not to be shown now (4.5): it is answered, or this phone does not yet
   * have all that could settle it, or the entry has the other version's values (not for a version that was also lost).
   * A phone that has stopped syncing gets no more, so it does not wait for the rest.
   */
  function hidden(n: StoredNotice, state: SyncState | null, facts: Facts): boolean {
    const keys = conflictKeys(n);
    if (keys.length === 0) return false;
    const waiting = !state?.stopped && (state?.first || state?.paging);
    const row = rowOf(n, facts);
    if (waiting || !row || isSettled(facts.yes, n)) return true;
    const current = readable('entries', row);
    return !n.lost && current !== null && comparable('entries', current, NOT_VALUES) === comparable('entries', n.other!, NOT_VALUES);
  }

  /** One answer, as it left things. */
  interface Answered {
    notice: StoredNotice;
    /** The names the answer added to `answered`. */
    keys: string[];
    /** The entry as the answer left it. */
    row: string;
    /** "Use the other version": the row it wrote over. */
    before?: Row;
    /** "Bring back": the copy, as it was made. */
    copy?: { id: string; row: string };
    /** The `pair:` records it set, for the other phone. */
    pairs: string[];
  }

  /**
   * Inside a transaction over everything. The notice is listed again whatever has happened since. What the answer wrote is
   * taken back only while the entry, and the copy, are as it left them. True: they are not, and were left.
   */
  async function takeBack({ notice, keys, row: left, before, copy, pairs }: Answered): Promise<boolean> {
    const data = await readNotices(db);
    if (data.list.some((n) => n.key === notice.key)) return false; // back already
    const row = notice.table === 'entries' ? await table('entries').get(notice.id) : undefined;
    const made = copy && (await table('entries').get(copy.id));
    const back = copy && (await db.sharedSettings.get(`${PAIR_PREFIX}back:${notice.id}:${copy.id}`));
    // "Keep as it is" and "OK" wrote no entry: nothing of theirs can be in the way.
    const changed =
      (before !== undefined || copy !== undefined) &&
      (contentOf(row) !== left || (copy !== undefined && (contentOf(made) !== copy.row || back?.value !== true)));
    const t = deps.now();
    const written = (rec: Row) => ({ dirty: 1 as const, localSeq: nextSeq(rec.localSeq as number) });
    if (before && !changed) {
      if (before.running === 1 && row!.running !== 1 && before.deleted === 0) await refuseSecondTimer(db, notice.id, before.kind);
      const updatedAt = updatedAtFor(before.createdAt as number, t);
      await table('entries').put({ ...before, rev: row!.rev, updatedAt, ...written(row!) });
    }
    if (made && back && !changed) {
      await table('entries').put({ ...made, deleted: 1, updatedAt: updatedAtFor(made.createdAt as number, t), ...written(made) });
      await db.sharedSettings.put({ ...back, value: null, updatedAt: t, dirty: 1, localSeq: nextSeq(back.localSeq) });
    }
    // The question is open again, on the other phone too (4.5).
    for (const pair of await db.sharedSettings.bulkGet(pairs)) {
      if (pair) await db.sharedSettings.put({ ...pair, value: null, updatedAt: t, dirty: 1, localSeq: nextSeq(pair.localSeq) });
    }
    // The same version may have been listed anew, or a later first sync have said the same setting: that notice stands.
    const stands = data.list.some(
      (n) => n.type === notice.type && n.id === notice.id && (n.type === 'setting' || (n.same !== undefined && n.same === notice.same)),
    );
    const list = stands ? data.list : [...data.list, notice];
    await db.deviceMeta.put({ key: NOTICES_KEY, value: { list, answered: data.answered.filter((k) => !keys.includes(k)) } });
    // The version "Use the other version" wrote over is not put back: it is listed, so that it is not lost.
    if (before && changed) {
      const notices = await openNotices(db);
      noteOtherVersion(notices, before, row ?? null, without(before, LOCAL), '', true);
      await notices.save();
    }
    return changed;
  }

  async function countWaiting(): Promise<number> {
    let waiting = 0;
    for (const name of TABLES) {
      for (const row of await table(name).where('dirty').equals(1).toArray()) {
        if (isUntouchedDefault(name, keyOf(name, row), row)) continue;
        if (readable(name, row) || unreadDeletion(name, row)) waiting += 1;
      }
    }
    return waiting;
  }

  async function takeWithin(id: Uuid): Promise<() => void> {
    if (!UUID_V4.test(id)) throw new ConflictError('That is not a phone id', 'entry-changed');
    if (await load()) throw new ConflictError('This phone has been connected', 'entry-changed');
    const own = await db.entries.filter((e) => e.createdBy === deps.deviceId).count();
    if (own > 0) throw new ConflictError('This phone has entries of its own', 'entry-changed');
    await db.deviceMeta.put({ key: 'deviceId', value: id });
    const others = (await db.entries.toCollection().primaryKeys()) as string[];
    await db.deviceMeta.put({ key: TAKEN_KEY, value: { id, others } });
    return () => {
      deps.deviceId = id;
    };
  }

  /** An item of `push`, or null for a row that is not sent. Not async: inside a transaction only Dexie is awaited. */
  function itemOf(name: SyncTable, row: Row, skip: Set<string>, repairs: [SyncTable, Row][]): PushItem | null {
    const id = keyOf(name, row);
    if (skip.has(`${name}:${id}`) || isUntouchedDefault(name, id, row)) return null;
    const record = readable(name, row);
    const deletion = record ? null : unreadDeletion(name, row);
    if (!record && !deletion) return null;
    // The reply is matched by the edit number, so a row without a usable one gets one first.
    const seq = isRev(row.localSeq) ? row.localSeq : 1;
    if (seq !== row.localSeq) repairs.push([name, { ...row, localSeq: seq }]);
    if (deletion) return { table: name, base: DELETION_ONLY, seq, offer: true, record: deletion };
    return { table: name, base: record!.rev as number | null, seq, record: without(record!, ['rev']) };
  }

  /** One request's items, within its count and its bytes. */
  function batch(limit: number, room: number) {
    const items: Record<SyncTable, PushItem[]> = { sharedSettings: [], places: [], entries: [] };
    let count = 0;
    let used = 0;
    return {
      /** All of `group` or none. An empty batch takes a group over the count, or it could never be sent. */
      add(group: PushItem[]): boolean {
        const size = group.reduce((sum, i) => sum + bytes(i) + 1, 0);
        if (used + size > room || (count > 0 && count + group.length > limit)) return false;
        for (const i of group) items[i.table].push(i);
        count += group.length;
        used += size;
        return true;
      },
      size: () => count,
      full: () => count >= limit,
      list: () => TABLES.flatMap((t) => items[t]),
    };
  }
  type Batch = ReturnType<typeof batch>;

  /** Settings, places, then entries; a `pair:` record in one request with the unsent entries it names. */
  async function addUnsent(to: Batch, skip: Set<string>, repairs: [SyncTable, Row][]): Promise<void> {
    const named = new Set<string>(); // entries that only go with their pair record
    const taken = new Set<string>();
    for (const row of await table('sharedSettings').where('dirty').equals(1).toArray()) {
      const item = itemOf('sharedSettings', row, skip, repairs);
      if (!item) continue;
      const key = keyOf('sharedSettings', row);
      const group = [item];
      const entries: string[] = [];
      const names = key.startsWith(PAIR_PREFIX) ? key.split(':').slice(2) : [];
      // The answer about a replaced version names no entry: its entry's id starts as it does (4.5).
      if (key.startsWith(`${PAIR_PREFIX}gone:`)) {
        names.push(...(await table('entries').where(':id').startsWith(names[0]!.slice(0, 24)).primaryKeys()));
      }
      for (const id of new Set(names)) {
        named.add(id);
        const entry = await table('entries').get(id);
        if (entry?.dirty !== 1 || taken.has(id)) continue;
        const other = itemOf('entries', entry, skip, repairs);
        if (other) {
          group.push(other);
          entries.push(id);
        }
      }
      if (to.add(group)) for (const id of entries) taken.add(id);
    }
    for (const row of await table('places').where('dirty').equals(1).toArray()) {
      const item = itemOf('places', row, skip, repairs);
      if (item) to.add([item]);
    }
    // A chunk with one request: one for each row is slow on a phone.
    const unsent = () => table('entries').where('dirty').equals(1);
    for (let i = 0, more = true; more && !to.full(); i += CHUNK) {
      const rows = await unsent().offset(i).limit(CHUNK).toArray();
      more = rows.length === CHUNK;
      for (const row of rows) {
        if (named.has(keyOf('entries', row))) continue;
        const item = itemOf('entries', row, skip, repairs);
        if (item && !to.add([item]) && to.size() > 0) return;
      }
    }
  }

  /** Every clean, readable row after `from`, in a fixed order (section 5.3). Returns how far it got. */
  async function addOffers(to: Batch, from: OfferPosition, skip: Set<string>, repairs: [SyncTable, Row][]): Promise<OfferPosition> {
    let at = from;
    for (let t = from.table; t < TABLES.length; t++) {
      const name = TABLES[t]!;
      let after = t === from.table ? from.after : null;
      for (;;) {
        const range = after === null ? table(name).toCollection() : table(name).where(':id').above(after);
        const rows = await range.limit(CHUNK).toArray();
        for (const row of rows) {
          const item = row.dirty !== 1 && isRev(row.rev) ? itemOf(name, row, skip, repairs) : null;
          // A number of an earlier server is made whole again (OLD_SERVER_SHIFT).
          const base = item && item.base! < OLD_SERVER_SHIFT ? item.base! + OLD_SERVER_SHIFT : item?.base;
          if (item && !to.add([{ ...item, base: base!, offer: true }]) && to.size() > 0) return at;
          after = keyOf(name, row);
          at = { table: t, after };
        }
        if (rows.length < CHUNK) break;
      }
    }
    return at;
  }

  /** Whether a row that could be sent is still unsent, `aside` not counted. */
  async function hasUnsent(aside: (name: SyncTable, id: string, row: Row) => boolean): Promise<boolean> {
    for (const name of TABLES) {
      for (const key of await table(name).where('dirty').equals(1).primaryKeys()) {
        const row = await table(name).get(key);
        if (!row || isUntouchedDefault(name, key, row) || aside(name, String(key), row)) continue;
        if (readable(name, row) || unreadDeletion(name, row)) return true;
      }
    }
    return false;
  }

  /** On joining another server: every old number goes below the new server's, once (OLD_SERVER_SHIFT). */
  async function shiftOldRevs(): Promise<void> {
    for (const name of TABLES) {
      await table(name)
        .toCollection()
        .modify((row) => {
          if (isRev(row.rev) && row.rev > OLD_SERVER_SHIFT) row.rev -= OLD_SERVER_SHIFT;
        });
    }
  }

  /** The check that nothing is missing (3.4): counts and sums of the rows that have a `rev`. Changes nothing. */
  async function compare(totals: Totals): Promise<{ differ: Mismatch[]; damaged: boolean }> {
    const differ: Mismatch[] = [];
    let damaged = false;
    for (const name of TABLES) {
      let count = 0;
      let sum = 0;
      for (const row of await table(name).toArray()) {
        if (row.rev !== null && row.rev !== undefined && !readable(name, row)) damaged = true;
        if (!isRev(row.rev)) continue;
        count += 1;
        sum += row.rev % 2 ** 31;
      }
      if (count !== totals[name].count || sum !== totals[name].sum) differ.push({ table: name, here: count, server: totals[name].count });
    }
    return { differ, damaged };
  }

  /** What one write by a sync means for a parent: a medicine entry deleted, a setting changed by the first sync. */
  function noteWrite(notices: Notices, first: string[] | undefined, name: SyncTable, before: Row | undefined, after: Row): void {
    if (name === 'entries') {
      if (before && before.kind === 'medicine' && before.deleted !== 1 && after.deleted === 1) {
        const rebuilt = readable('entries', before);
        const id = keyOf('entries', before);
        const other = rebuilt ? { ...rebuilt, rev: null } : without(before, LOCAL);
        notices.add({ key: `deleted:${id}`, type: 'deleted', table: name, id, medicine: true, other });
      }
      return;
    }
    if (!first) return;
    const key = name === 'places' ? 'home' : keyOf(name, after);
    const changed =
      name === 'places'
        ? after.id === 'home' && before !== undefined && before.name !== after.name
        : stable(before?.value ?? null) !== stable(after.value ?? null);
    if (changed && !first.includes(key)) first.push(key);
  }

  /** The settings the first sync changed, one notice for each of the import's texts (5.1). */
  async function noteSettings(notices: Notices, keys: string[]): Promise<void> {
    const value = async (key: string) => (await db.sharedSettings.get(key))?.value;
    const changes: [string, SettingChange][] = [];
    if (keys.includes('homeZone')) changes.push(['homeZone', { what: 'homeZone', to: String(await value('homeZone')) }]);
    if (keys.includes('home')) changes.push(['home', { what: 'homeName', to: String((await db.places.get('home'))?.name) }]);
    if (keys.includes('tempLocation')) {
      const temp = await value('tempLocation');
      changes.push(['tempLocation', { what: 'tempLocation', to: temp === null ? null : String(own(temp, 'name')) }]);
    }
    if (keys.includes('baby')) {
      const baby = await value('baby');
      changes.push(['baby', { what: 'baby', to: isBaby(baby) ? baby : null }]);
    }
    const parents = keys.filter((k) => k.startsWith('parentName:')).length;
    if (parents > 0) changes.push(['parentNames', { what: 'parentNames', count: parents }]);
    let pairs = 0;
    for (const key of keys.filter((k) => k.startsWith(PAIR_PREFIX))) if ((await value(key)) === true) pairs += 1;
    if (pairs > 0) changes.push(['pairAnswers', { what: 'pairAnswers', count: pairs }]);
    for (const [id, change] of changes) {
      const name: SyncTable = id === 'home' ? 'places' : 'sharedSettings';
      notices.add({ key: `setting:${change.what}`, type: 'setting', table: name, id, medicine: false, other: null, change });
    }
  }

  /** Step 2 of "applying a reply": one result, for the row it answers. */
  async function applyResult(
    item: PushItem,
    result: SyncResult,
    out: Pick<Applied, 'refused' | 'held'>,
    wrote: (name: SyncTable, before: Row | undefined, after: Row) => void,
  ): Promise<{ lost: WireRecord; newer: WireRecord | null } | null> {
    const { id, outcome, record } = result;
    const name = result.table;
    const row = await table(name).get(id);
    if (!row) return null;
    const same = row.localSeq === item.seq; // unchanged since it was sent
    // A late reply from before a server restore: the clean row has had a higher rev since the request left, so nothing of
    // this result goes into it. With the sent rev still there, the lower one is right, as after two restores (3.2).
    const late = row.dirty !== 1 && isRev(row.rev) && isRev(result.rev) && row.rev > result.rev && row.rev !== item.base;
    const newer = !late && record !== undefined && isNewer(record) ? record : null;
    let next: Row | null = null;
    if (outcome === 'refused') {
      const code = REFUSED_CODES.includes(result.code!) ? result.code! : 'bad-record';
      if (same) out.refused.push({ table: name, id, code });
      // The server lacks the offered row: unsent, or the next fetch would replace it.
      if (item.offer) next = { ...row, dirty: 1 };
    } else if (late) {
      // The row stays. A `lost` version below is still listed, judged against the row as it is.
    } else if (newer && same) {
      out.held.push({ table: name, id });
    } else if (outcome === 'stored' || outcome === 'same' || record === undefined) {
      // `merged` without a record: the server's newest version equals what was sent.
      if (same) next = record ? replaced(name, row, record, result.rev!) : { ...row, rev: result.rev, dirty: 0 };
      else if (row.dirty === 1 && result.rev! > (isRev(row.rev) ? row.rev : 0)) next = { ...row, rev: result.rev };
    } else if (same) {
      next = replaced(name, row, record!, result.rev!);
    }
    // The server already has this edit number for this record: the next edit must count on from it.
    const current = next ?? row;
    const seq = current.localSeq as number;
    if (result.seq > 0 && (seq < result.seq || (seq === result.seq && !same))) next = { ...current, localSeq: result.seq + 1 };
    if (next) {
      await table(name).put(next);
      wrote(name, row, next);
    }
    // Of a deletion that only deletes, the values are not a version anyone made.
    return same && result.lost && name === 'entries' && item.base !== DELETION_ONLY ? { lost: result.lost, newer } : null;
  }

  /** Step 3: one fetched record. The first case that matches wins. */
  async function applyRecord(
    name: SyncTable,
    rev: number,
    raw: WireRecord,
    notices: Notices,
    wrote: (name: SyncTable, before: Row | undefined, after: Row) => void,
  ): Promise<void> {
    const id = keyOf(name, raw);
    const row = await table(name).get(id);
    let next: Row;
    if (!row) {
      next = replaced(name, undefined, raw, rev);
    } else {
      const current = readable(name, row);
      const unchangedDefault = isUntouchedDefault(name, id, row);
      if (!current) {
        next = replaced(name, row, raw, rev);
        // A deletion stays, and the server has yet to hear of it (D-05).
        if (name !== 'sharedSettings' && id !== 'home' && row.deleted === 1 && next.deleted !== 1) next = { ...next, deleted: 1, dirty: 1 };
        if (row.dirty === 1 && !unchangedDefault) {
          const medicine = row.kind === 'medicine' || next.kind === 'medicine';
          notices.add({ key: `repaired:${id}:${rev}`, type: 'repaired', table: name, id, medicine, other: null });
        }
      } else if (unchangedDefault) {
        next = replaced(name, row, raw, rev);
      } else if (row.dirty === 1 || (isRev(row.rev) && row.rev >= rev)) {
        return;
      } else {
        const equal = stable(without(current, NOT_COMPARED)) === comparable(name, raw, NOT_COMPARED);
        next = equal ? { ...row, rev } : replaced(name, row, raw, rev);
      }
    }
    await table(name).put(next);
    wrote(name, row, next);
  }

  return {
    state: load,

    async connect(pair, opts) {
      const done = await all(async () => {
        const state = await load();
        if (state && state.server !== pair.server && !opts?.joinOther) return 'other-server';
        const fresh = { token: pair.token, server: pair.server, phoneNo: deps.uuid(), requestIds: [] };
        let next: SyncState;
        if (state?.server === pair.server) {
          const { stopped: _stopped, ...kept } = state;
          next = { ...kept, ...fresh };
        } else {
          if (state) await shiftOldRevs(); // in the transaction that saves the new `server`
          const offerFrom = state ? OFFER_START : null; // another server: as after lost-changes
          next = { ...fresh, since: 0, seen: 0, offerFrom, lastSyncAt: null, backupAt: null, checkedAt: null };
        }
        await db.deviceMeta.put({ key: 'deviceId', value: pair.deviceId });
        await save(next);
        return 'connected';
      });
      // Entries logged from now on are the author the server knows this phone as (F-09).
      if (done === 'connected') deps.deviceId = pair.deviceId;
      return done;
    },

    async prepare(opts) {
      return all(async () => {
        const state = await load();
        if (!state || state.stopped) return null;
        let { phoneNo, requestIds } = state;
        // Section 3.3: the list is never shortened otherwise, so at its bound the phone takes a new number.
        if (requestIds.length >= REQUEST_IDS_MAX) {
          phoneNo = deps.uuid();
          requestIds = [];
        }
        requestIds = [...requestIds, deps.uuid()];
        const request: SyncRequest = {
          protocol: PROTOCOL,
          schemaVersion: SCHEMA_VERSION,
          appVersion: opts.appVersion,
          server: state.server,
          phoneNo,
          requestIds,
          since: state.since,
          seen: state.seen,
          pull: false, // the longer word, for the size
          push: [],
        };
        const skip = new Set((opts.skip ?? []).map((k) => `${k.table}:${k.id}`));
        const to = batch(Math.min(opts.limit ?? PUSH_MAX, PUSH_MAX), (opts.maxBytes ?? BODY_MAX_BYTES) - bytes(request));
        const repairs: [SyncTable, Row][] = [];
        await addUnsent(to, skip, repairs);
        if (opts.unsentOnly && to.size() === 0) return null;
        let offerFrom = state.offerFrom as OfferPosition | null;
        let offerTo: OfferPosition | undefined;
        if (offerFrom && to.size() === 0) {
          offerTo = await addOffers(to, offerFrom, skip, repairs);
          if (to.size() === 0) offerFrom = null;
        }
        for (const [name, row] of repairs) await table(name).put(row);
        request.pull = offerFrom === null;
        request.push = to.list();
        await save({ ...state, phoneNo, requestIds, offerFrom });
        return { token: state.token, request, skip: opts.skip, offerFrom, offerTo };
      });
    },

    async apply(sent, reply) {
      let older = false; // said once the reply is committed
      const applied = await all(async (): Promise<Applied | null> => {
        const state = await load();
        const { request } = sent;
        if (!state || state.phoneNo !== request.phoneNo) return null;
        // Gone from the list: a later request has been answered, perhaps by a restored server. Nothing of this one is taken.
        const answered = state.requestIds.indexOf(request.requestIds.at(-1)!);
        if (answered < 0) return null;
        const next: SyncState = {
          ...state,
          requestIds: state.requestIds.slice(answered),
          lastSyncAt: deps.now(),
          backupAt: reply.backupAt,
        };
        if (state.lastSyncAt === null) next.first = [...(state.first ?? [])];
        const out: Pick<Applied, 'refused' | 'held'> = { refused: [], held: [] };

        if (reply.stop === 'lost-changes') {
          // Offers before the next fetch, which would replace the very rows the server lacks (5.3).
          await save({ ...next, since: 0, seen: 0, offerFrom: OFFER_START, checkedAt: null, fullRound: false });
          return { more: false, unsent: true, ...out, stop: 'lost-changes', mismatch: next.mismatch ?? null };
        }

        const notices = await openNotices(db);
        let searched = false; // an entry or an answer about a pair was written
        const wrote = (name: SyncTable, before: Row | undefined, after: Row) => {
          noteWrite(notices, next.first, name, before, after);
          if (name === 'entries') {
            searched = true;
            const starts = [before?.start, after.start].filter((t): t is number => typeof t === 'number');
            older ||= starts.some((t) => t < deps.now() - RECENT_MS);
          } else if (keyOf(name, after).startsWith(PAIR_PREFIX)) searched = true;
        };

        const lost: { lost: WireRecord; newer: WireRecord | null }[] = [];
        const stored = new Map<string, number>(); // the rows step 2 left clean, and their rev
        let seen = next.seen;
        for (const [i, result] of reply.results.entries()) {
          seen = Math.max(seen, result.rev ?? 0);
          const notTaken = await applyResult(request.push[i]!, result, out, (name, before, after) => {
            if (after.dirty === 0 && after.rev !== null) stored.set(`${name}:${keyOf(name, after)}`, after.rev as number);
            wrote(name, before, after);
          });
          if (notTaken) lost.push(notTaken);
        }

        let newerFrom = false; // a record this app is too old for: nothing from it on is applied
        let last = state.since;
        if (request.pull) {
          for (const r of reply.records) {
            seen = Math.max(seen, r.rev);
            newerFrom ||= isNewer(r.record);
            if (newerFrom) continue;
            // What step 2 has just stored under this rev comes back among the records: nothing to read or compare again.
            // Passed by here, not inside: a long run of calls that read nothing lets the browser commit the transaction.
            if (stored.get(`${r.table}:${keyOf(r.table, r.record)}`) !== r.rev) await applyRecord(r.table, r.rev, r.record, notices, wrote);
            last = r.rev;
          }
          // Not moved if another reply has moved it since, nor past a full round started meanwhile.
          if (state.since === request.since && state.offerFrom === null) next.since = newerFrom ? last : reply.since;
        }
        next.seen = seen;
        if (sent.offerTo && state.offerFrom !== null && stable(state.offerFrom) === stable(sent.offerFrom)) next.offerFrom = sent.offerTo;
        const stop = reply.stop ?? (newerFrom || out.held.length > 0 ? 'update-app' : null);
        const more = stop === null && reply.more;

        // Every replaced version is listed, also one the entry here still equals: the entry's newest version may come on a
        // later page. Whether it is shown is judged when the list is read (4.5).
        for (const b of reply.beaten) {
          if (b.table !== 'entries') continue;
          const row = await table('entries').get(b.id);
          noteOtherVersion(notices, row, null, b.record, `beaten:${b.id}:${b.rev}`);
        }
        // With `stop` the fetch goes no further, so `paging` hides nothing until an update. `first` still does when the first
        // sync stops with `update-app`: accepted (4.5).
        if (request.pull) {
          if (more) next.paging = true;
          else delete next.paging;
        }
        // Judged against the entries as they are after the whole reply.
        for (const l of lost) {
          const row = await table('entries').get(String(l.lost.id));
          const reference = l.newer ?? (row ? readable('entries', row) : null);
          // A newer version that stays unapplied is told again once the app can read what replaced it.
          const name = l.newer ? `held:${String(l.lost.id)}:${comparable('entries', l.lost, NOT_COMPARED)}` : '';
          noteOtherVersion(notices, row, reference, l.lost, name, true);
        }

        const skipped = new Set([...(sent.skip ?? []), ...out.refused, ...out.held].map((k) => `${k.table}:${k.id}`));
        const unsent = (await hasUnsent((name, id) => skipped.has(`${name}:${id}`))) || next.offerFrom !== null;
        const complete = request.pull && stop === null && !more && next.offerFrom === null;

        if (complete && next.first && !unsent) {
          await noteSettings(notices, next.first);
          delete next.first;
        }
        if (complete) await notices.cut();

        // Once a day, and after the first sync and a restore (checkedAt null). A refused new record is not on the server
        // and has no rev, so it does not stand in the way.
        const due = next.checkedAt === null || Math.abs(deps.now() - next.checkedAt) >= CHECK_EVERY_MS;
        if (complete && due && !(await hasUnsent((name, id, row) => row.rev === null && skipped.has(`${name}:${id}`)))) {
          const { differ, damaged } = await compare(reply.totals);
          if ((differ.length > 0 || damaged) && !next.fullRound) {
            Object.assign(next, { since: 0, offerFrom: OFFER_START, checkedAt: null, fullRound: true });
          } else {
            Object.assign(next, { checkedAt: deps.now(), fullRound: false, mismatch: differ.length > 0 ? differ : null });
          }
        }

        if (searched && !older) {
          const counts = (await db.deviceMeta.get('olderToCheck'))?.value as { medicine?: number; other?: number } | undefined;
          older = (counts?.medicine ?? 0) + (counts?.other ?? 0) > 0;
        }
        await notices.save();
        await save(next);
        return { more, unsent: unsent || next.offerFrom !== null, ...out, stop, mismatch: next.mismatch ?? null };
      });
      if (applied && older) hooks.onOlderPulled?.();
      return applied;
    },

    async newNumber(sent) {
      await db.transaction('rw', db.deviceMeta, async () => {
        const state = await load();
        if (state?.phoneNo !== sent.request.phoneNo) return;
        // Only as the answer to the newest request (3.3). Else a later one overtook it: the phone just sends again.
        if (state.requestIds.at(-1) !== sent.request.requestIds.at(-1)) return;
        await save({ ...state, phoneNo: deps.uuid(), requestIds: [] });
      });
    },

    async halt(sent, reason) {
      await db.transaction('rw', db.deviceMeta, async () => {
        const state = await load();
        // Not after the phone was connected again, or disconnected.
        if (state?.phoneNo !== sent.request.phoneNo) return;
        // A token the server no longer takes is not kept (P-05).
        await save({ ...state, stopped: reason, token: reason === 'not-connected' ? '' : state.token });
      });
    },

    async counts() {
      return db.transaction('r', db.entries, db.places, db.sharedSettings, async () => {
        let damaged = 0;
        for (const name of TABLES) {
          for (const row of await table(name).toArray()) if (!readable(name, row)) damaged += 1;
        }
        return { waiting: await countWaiting(), damaged };
      });
    },

    async waiting() {
      return db.transaction('r', db.entries, db.places, db.sharedSettings, async () => {
        let unsent = 0;
        for (const name of TABLES) unsent += await table(name).where('dirty').equals(1).count();
        if (unsent <= COUNT_EXACTLY) return countWaiting();
        // The app's own defaults are never sent.
        for (const [name, id] of [['places', 'home'], ['sharedSettings', 'homeZone']] as const) {
          const row = await table(name).get(id);
          if (row?.dirty === 1 && isUntouchedDefault(name, id, row)) unsent -= 1;
        }
        return unsent;
      });
    },

    async disconnect() {
      await db.transaction('rw', db.deviceMeta, async () => {
        const state = await load();
        // A new phone number: whatever answers a request still under way is thrown away.
        if (state) await save({ ...state, token: '', phoneNo: deps.uuid(), requestIds: [], stopped: 'disconnected' });
      });
    },

    async samePhoneFacts() {
      return db.transaction('r', db.deviceMeta, db.entries, async () => {
        const connected = (await load()) !== null;
        const ownEntries = await db.entries.filter((e) => e.createdBy === deps.deviceId).count();
        return { connected, ownEntries, deviceId: deps.deviceId };
      });
    },

    async takeDeviceId(id) {
      const done = await db.transaction('rw', db.deviceMeta, db.entries, () => takeWithin(id));
      done();
    },

    takeDeviceIdWithin: takeWithin,

    async newDeviceId() {
      const id = deps.uuid();
      await db.transaction('rw', db.deviceMeta, db.entries, async () => {
        if (await load()) throw new ConflictError('This phone has been connected', 'entry-changed');
        const taken = (await db.deviceMeta.get(TAKEN_KEY))?.value as Taken | null | undefined; // null: emptied by a new id
        // What was logged here under the taken id is this phone's, or the other phone's record of the same event would
        // never be asked about (D-12). An ordinary change, still unsent.
        if (taken && taken.id === deps.deviceId) {
          const others = new Set(taken.others);
          const t = deps.now();
          const here = await db.entries.filter((e) => e.createdBy === taken.id && e.rev === null && !others.has(e.id)).toArray();
          await db.entries.bulkPut(
            here.map((e) => ({ ...e, createdBy: id, updatedAt: updatedAtFor(e.createdAt, t), dirty: 1 as const, localSeq: nextSeq(e.localSeq) })),
          );
          await db.deviceMeta.put({ key: TAKEN_KEY, value: null }); // emptied, not deleted (D-05)
        }
        await db.deviceMeta.put({ key: 'deviceId', value: id });
      });
      deps.deviceId = id;
    },

    async notices() {
      // One read of the state, the notices, the entries and the answers. Only Dexie is awaited in it (see `factsFor`).
      const { state, list, facts } = await db.transaction('r', db.deviceMeta, db.entries, db.sharedSettings, async () => {
        const [sync, kept] = await db.deviceMeta.bulkGet([SYNC_KEY, NOTICES_KEY]);
        const list = (kept?.value as NoticeData | undefined)?.list ?? [];
        return { state: (sync?.value as SyncState | undefined) ?? null, list, facts: await factsFor(list) };
      });
      const shown: SyncNotice[] = [];
      for (const n of list) {
        if (hidden(n, state, facts)) continue;
        const { keys: _keys, same: _same, lost: _lost, ...notice } = n;
        const row = rowOf(n, facts);
        const answers = answersFor(n, row, n.table === 'entries' && liveCopy(n.id, facts));
        const current = row ? (without(row, LOCAL) as unknown as Entry) : null;
        shown.push({ ...notice, answers, current, version: versionOf(n, row) });
      }
      return shown.sort((a, b) => Number(b.medicine) - Number(a.medicine));
    },

    async answer(key, answer, version) {
      return all(async (): Promise<NoticeUndo | null> => {
        const data = await readNotices(db);
        const notice = data.list.find((n) => n.key === key);
        if (!notice) return null; // answered already
        const facts = await factsFor([notice]);
        const row = rowOf(notice, facts);
        // Settled meanwhile, or not known to be open: nothing is written.
        if (hidden(notice, await load(), facts)) throw lookAgain();
        const copied = notice.table === 'entries' && liveCopy(notice.id, facts);
        const stale = version !== undefined && version !== versionOf(notice, row);
        if (stale || !answersFor(notice, row, copied).includes(answer)) {
          throw new ConflictError('The entry changed. Reopen it to review the current values.', 'entry-changed');
        }
        const did: Answered = { notice, keys: [], row: '', pairs: [] };
        if (answer === 'use-other' || answer === 'bring-back') {
          const values = incoming('entries', notice.other!).record as unknown as Entry;
          const current = answer === 'use-other' ? readable('entries', row!) : null;
          // "Use the other version" is an ordinary edit of this entry: its values, on this row's rev.
          const next = current
            ? ({
                ...current,
                start: values.start,
                startZone: values.startZone,
                end: values.end,
                endZone: values.endZone,
                running: values.running,
                location: values.location,
                comment: values.comment,
                details: values.details,
                updatedAt: updatedAtFor(current.createdAt, deps.now()),
              } as unknown as Entry)
            : values;
          // This row's own fields with the other's: never store a mix that could not be read back.
          if (current && !readable('entries', next)) {
            throw new ConflictError('The entry changed. Reopen it to review the current values.', 'entry-changed');
          }
          // "Use the other version" of a timer that runs starts nothing.
          if (next.running === 1 && current?.running !== 1) await refuseSecondTimer(db, notice.id, next.kind);
          if (current) {
            did.before = row;
            const stored = { ...next, dirty: 1, localSeq: nextSeq(row!.localSeq) } as EntryRecord;
            if (row!.doseHistoryConfirmed === 1 && sameMedicineDose(row!.details, next.details)) stored.doseHistoryConfirmed = 1;
            await db.entries.put(stored);
          } else {
            const copy = await addCopy(db, deps, notice.id, next);
            did.copy = { id: copy.id, row: contentOf(await table('entries').get(copy.id)) };
          }
        }
        // The answer goes to the other phone too. With no room for the record it counts on this phone only.
        did.pairs = ((await writePairs(db, conflictKeys(notice), deps.now())) ?? []).map((p) => p.key);
        const list = data.list.filter((n) => n !== notice);
        // A setting's notice can come again with another first sync; the others never.
        const done = notice.type === 'setting' ? data.answered : [...data.answered, ...notice.keys].slice(-ANSWERED_MAX);
        await db.deviceMeta.put({ key: NOTICES_KEY, value: { list, answered: done } });
        did.keys = notice.keys.filter((k) => done.includes(k) && !data.answered.includes(k));
        if (notice.table === 'entries') did.row = contentOf(await table('entries').get(notice.id));
        return async () => {
          // Thrown once the transaction has committed: the notice it listed again stays.
          // An async scope, or Dexie loses the transaction at the first await of a helper.
          if (await all(async () => await takeBack(did))) throw changedSince();
        };
      });
    },
  };
}
