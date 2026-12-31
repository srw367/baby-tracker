// Entry repository (design 6.2, 6.5). The UI's only door to the entries table.
// Every write is one Dexie rw transaction: validate, then put. It sets
// updatedAt = the later of now() and createdAt, dirty = 1 and the next localSeq (ADR 0009, domain/write-rules.ts),
// never touches `rev`, and never removes a record (D-05).
//
// listByDay and listTimelineDay are reads (design 4.2, timeline.md 3.2): they take the home zone from the
// caller and write nothing. undoLast(token) (#11, ADR 0028) undoes only the write the token names: the slot
// lives in memory, is set inside the write transaction, and is checked against the stored localSeq.
import type { Collection } from 'dexie';
import { checkSides, noLength, setEnd, setStart } from '../domain/feed-sides';
import { findQuestions, looksAlike, readAnswers } from '../domain/same-event';
import type { Question, Shown } from '../domain/same-event';
import { pickRecentFoods } from '../domain/foods';
import { cleanDetails, own } from '../domain/rebuild';
import { normalizeComment as normalizeCommentText, normalizeFoodName, normalizePlaceName } from '../domain/text';
import { resolveDefaultLocation } from './locations';
import { markSearched, searched } from './search-mark';
import type {
  BottleFeed,
  BreastSegment,
  DayKey,
  DiaperEntry,
  Entry,
  EntryKind,
  EntryRecord,
  FeedEntry,
  GrowthDetails,
  GrowthEntry,
  IanaZone,
  OutingDetails,
  LocationRef,
  SleepEntry,
  SolidsDetails,
  TemperatureEntry,
  UtcMs,
  Uuid,
} from '../domain/types';
import { BATCH_MAX, EARLIEST_TIME_MS, LATEST_TIME_MS, MAX_INTERVAL_MS, RECENT_FOODS_MAX, RECENT_FOODS_SCAN } from '../domain/limits';
import { effectiveEnd, overlapsDay } from '../domain/time-rules';
import { PAIR_PREFIX, validateEntry } from '../domain/validate';
import { nextSeq, sameMedicineDose, updatedAtFor } from '../domain/write-rules';
import { dayBounds, dayKeyOf } from '../time/days';
import type { Issue } from '../domain/validate';
import { SCHEMA_VERSION } from '../db/schema';
import type { AppDb } from '../db/schema';
import { addCopy } from './copy-entry';
import { writePairs } from './pair-records';
import { statsRange } from './stats-read';
import type { StatsData } from './stats-read';
import type { Deps } from './deps';
import { isConnected } from './sync-flag';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import { addProduct, checkCareSave, getCare, latestCare, latestUnreadableDose, listProducts, lookUpDose } from './care-history';
import type { CareKind, CareRecord, CareSaveGuard, DoseLookup, Product } from './care-history';
import type { MedicineDetails, TemperatureDetails } from '../domain/types';

// ---- Input and result types (design 6.2) --------------------------------

/** Input form of a segment: zones may be omitted and are filled by the repository. */
export type SegmentInput = Omit<BreastSegment, 'startZone' | 'endZone'> & {
  startZone?: IanaZone;
  endZone?: IanaZone | null;
};
/** Solids input: the fields a parent may leave out are filled by the repository (solids.md 2.2). */
export type SolidsDetailsInput = Pick<SolidsDetails, 'food'> & Partial<Omit<SolidsDetails, 'food'>>;
export type DetailsInput =
  | DiaperEntry['details']
  | SolidsDetailsInput
  | MedicineDetails
  | TemperatureDetails
  | SleepEntry['details']
  | GrowthDetails
  | OutingDetails
  | BottleFeed
  | { method: 'breast'; segments: SegmentInput[] };

export interface NewEntryInput {
  kind: EntryKind;
  details: DetailsInput;
  start?: UtcMs; // default now(); must be omitted for breast feeds
  end?: UtcMs | null; // default null; must be omitted for breast feeds
  location?: LocationRef; // default tempLocation ?? Home
  comment?: string; // default ''
}

export type EntryPatch = Partial<{
  start: UtcMs; // breast feed: moves the first segment's start (ADR 0042)
  end: UtcMs | null; // stopped breast feed: moves the last segment's end (ADR 0042); a running one uses stopTimer
  location: LocationRef;
  comment: string;
  details: DetailsInput; // replaced whole; must match the entry's kind
}>;

type UpdateOptions = { ifStart?: UtcMs; joinUndo?: UndoToken; ifLocalSeq?: number; care?: CareSaveGuard };

export type TimerInput = { start?: UtcMs; location?: LocationRef; comment?: string }; // start default now()
export interface UndoToken {
  id: Uuid;
  before: Entry | null; // null = the action was a create
  /** Set only by createBatch (F-22): every id of the batch; id = batch[0], before = null. Frozen. Undo never reads it from the caller's token. */
  batch?: readonly Uuid[];
}
/** The result of createBatch: the entries in input order and one token that undoes all of them (F-22). */
export interface BatchResult {
  entries: Entry[];
  undo: UndoToken;
}
export interface WriteResult {
  entry: Entry;
  undo: UndoToken;
}

/** A stored record the timeline could not read as an entry (D-05, P-09). Never trusted; shown as text only. */
export interface DamagedRecord {
  id: IDBValidKey; // primary key as stored; shown nowhere; passed back to softDelete / stopTimer
  raw: Readonly<Record<string, unknown>>; // synced fields as stored
  usableStart: UtcMs | null; // a safe integer inside the time bounds, else null
}
export interface TimelineDayData {
  entries: Entry[];
  damaged: DamagedRecord[];
  moreDamaged: boolean; // true when the list was cut at DAMAGED_CAP
}
export const DAMAGED_CAP = 20;

/** The result of one answer about a pair (D-12). `copy`: the entry Bring back added. */
export interface AnswerResult {
  undo: UndoToken;
  copy?: Entry;
}

export interface EntryRepository {
  create(input: NewEntryInput, guard?: CareSaveGuard): Promise<WriteResult>;
  /**
   * `opts.ifStart` makes the write compare-and-set on the stored start (#35, ADR 0026).
   * `opts.joinUndo`: when it is the token of the last write to this entry (and nothing changed since), the write
   * keeps that token, so one Undo reverts both writes (#11, ADR 0028).
   */
  update(id: Uuid, patch: EntryPatch, opts?: UpdateOptions): Promise<WriteResult>;
  /** Patches only the given sleep detail fields, merged with the stored details inside the transaction (#35). */
  updateSleepDetails(
    id: Uuid,
    part: Partial<{ type: SleepEntry['details']['type']; rating: SleepEntry['details']['rating']; settleMinutes: number | null }>,
    opts?: { joinUndo?: UndoToken },
  ): Promise<WriteResult>;
  softDelete(id: Uuid, ifLocalSeq?: number): Promise<WriteResult>;
  restore(id: Uuid): Promise<WriteResult>;
  startSleep(details: SleepEntry['details'], input?: TimerInput): Promise<WriteResult>;
  startBreastFeed(side: 'left' | 'right', input?: TimerInput): Promise<WriteResult>;
  /** Refused (ConflictError 'timer-running') while an outing or walk runs, whatever its type (ADR 0052). */
  startOuting(type: OutingDetails['type'], input?: TimerInput): Promise<WriteResult>;
  switchSide(id: Uuid, at?: UtcMs): Promise<WriteResult>;
  /**
   * Switches to `side` (#137). Already on it: nothing is written, null. No side ends before it started: an `at` before
   * the open side's start (another tab switched since the tap) takes that start.
   */
  switchSideTo(id: Uuid, side: 'left' | 'right', at?: UtcMs): Promise<WriteResult | null>;
  stopTimer(id: Uuid, at?: UtcMs): Promise<WriteResult>;

  get(id: Uuid, opts?: { includeDeleted?: boolean }): Promise<Entry | undefined>;
  /** The valid, live row of this kind and its localSeq, for edits that check for a newer change (ADR 0038). */
  getForEdit(kind: EntryKind, id: Uuid): Promise<{ entry: Entry; localSeq: number } | undefined>;
  /** The only read of the stats (design stats-and-charts.md 7.1). */
  statsRange(from: DayKey, to: DayKey, homeZone: IanaZone): Promise<StatsData>;
  listByDay(day: DayKey, homeZone: IanaZone): Promise<Entry[]>;
  /** The timeline's day: readable entries (as listByDay) and damaged records (F-11, D-05). */
  listTimelineDay(day: DayKey, homeZone: IanaZone): Promise<TimelineDayData>;
  /**
   * Undoes the write the token names, or refuses (ADR 0028). null = nothing to undo. Throws ConflictError with reason
   * 'undo-stale' (a newer write holds the slot), 'undo-changed' (the entry changed since) or 'timer-running'.
   */
  undoLast(token: UndoToken): Promise<WriteResult | null>;
  /** Empties the undo slot (after an import, and by Phase 2 after a sync pull). */
  forgetUndo(): void;
  latestByKind(kind: EntryKind): Promise<Entry | undefined>;
  /** The newest live, valid growth entry up to `at` that has this measurement (design outings-and-growth.md 3). */
  latestGrowth(measure: 'weight' | 'height', at: UtcMs): Promise<GrowthEntry | undefined>;
  getCare<K extends CareKind>(kind: K, id: Uuid): Promise<CareRecord<K> | undefined>;
  latestCare<K extends CareKind>(kind: K, at: UtcMs, opts?: { after?: UtcMs; productId?: Uuid }): Promise<CareRecord<K> | undefined>;
  /** The start of a medicine record in (after, now] that can't be read and may be later than the last dose (#294). */
  latestUnreadableDose(now: UtcMs, opts: { after: UtcMs; productId?: Uuid }): Promise<UtcMs | undefined>;
  /** The last dose at `at` and the unreadable record that may be later than it, read together (#294). */
  lookUpDose(at: UtcMs, of: { productId?: Uuid } | null): Promise<DoseLookup>;
  listProducts(): Promise<Product[]>;
  addProduct(name: string): Promise<Product>;
  /** The newest non-deleted bottle (design 6.3), for "Repeat last bottle" and the prefill. */
  latestBottle(): Promise<FeedEntry | undefined>;
  /** Food names of the newest solids entries for the form chips (F-18): distinct by foodKey, newest first. */
  recentFoods(limit?: number): Promise<string[]>;
  listRunning(): Promise<Entry[]>;
  countPending(): Promise<number>;
  /**
   * Creates every input in one rw transaction, or none (F-22). Every input carries its own time (nothing defaults to now),
   * is closed (no running timer) and is a diaper, bottle, breast feed or sleep. `expectedZone` is the zone the times were read
   * in: a different `deps.zone()` throws ConflictError 'zone-changed' before any write (D-10). `ids` (UUIDv4, distinct, one per
   * input) are used as the ids; else they are minted. The undo slot is set after the commit.
   */
  createBatch(inputs: readonly NewEntryInput[], opts: { expectedZone: IanaZone; ids?: readonly Uuid[] }): Promise<BatchResult>;
  /** Mints n UUIDv4 with deps.uuid(); the catch-up screen calls it once per save attempt. */
  newBatchIds(n: number): Uuid[];

  // D-12 (docs/design/same-event.md 3, 5 and 8).
  /** The open questions. With `range`, entries starting in [from, to] and the row bounds of design 8; else all. */
  questions(range?: { from: UtcMs; to: UtcMs }): Promise<Question[]>;
  /** The full search: every question, and `olderToCheck` is stored (design 3). */
  searchAll(): Promise<Question[]>;
  /** Open questions with both starts more than 7 days ago, as the last full search counted them. */
  olderToCheck(): Promise<{ medicine: number; other: number }>;
  /** When the last full search ran (null: never) and how many of the older questions were about deleted entries. */
  olderSearch(): Promise<{ at: UtcMs | null; deleted: number }>;
  /** A full search is due: said before an import writes, so that it happens even if the app closes meanwhile. */
  searchDue(): Promise<void>;
  /**
   * What opening Home does: the full search if none has run since the update or the last import; and, so that a question
   * stays on Home as it ages past 7 days, again a day after the last one that stored its numbers.
   */
  keepOlderCurrent(found: boolean): Promise<void>;
  /** Each answer is one rw transaction with one Undo (design 5.1). ConflictError 'entry-changed' when not as shown. */
  keepOne(pair: Question, keepId: Uuid): Promise<AnswerResult>;
  keepBoth(pair: Question): Promise<AnswerResult>;
  bringBack(question: Question, id: Uuid): Promise<AnswerResult>;
  leaveDeleted(question: Question): Promise<AnswerResult>;
  /** The reading a medicine entry links to; a live look-alike or copy when that one is deleted (design 5.6). */
  linkedReading(readingId: Uuid): Promise<TemperatureEntry | undefined>;
}

// ---- Helpers ---------------------------------------------------------------

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The synced shape of a stored record: local-only fields removed (ADR 0009). */
function toEntry(rec: EntryRecord): Entry {
  const { dirty: _dirty, localSeq: _localSeq, doseHistoryConfirmed: _doseHistoryConfirmed, ...entry } = rec;
  return entry as Entry;
}

/** Rebuilds location to exactly { placeId, name } (design 2.2); unknown keys are dropped. */
function normalizeLocation(loc: unknown): unknown {
  if (!isRec(loc)) return loc;
  return { placeId: loc.placeId, name: typeof loc.name === 'string' ? normalizePlaceName(loc.name) : loc.name };
}

/**
 * User writes only (create and update): normalises a solids food name and fills the omitted fields
 * (solids.md 2.2, 5.1). Imports go through cleanDetails alone: nothing is repaired or filled there.
 */
function prepareDetails(kind: unknown, d: unknown): unknown {
  if (kind !== 'solids' || !isRec(d)) return d;
  const food = own(d, 'food');
  const orDefault = (key: string, fallback: unknown): unknown => (Object.hasOwn(d, key) && d[key] !== undefined ? d[key] : fallback);
  return {
    food: typeof food === 'string' ? normalizeFoodName(food) : food,
    liking: orDefault('liking', null),
    reaction: orDefault('reaction', 'none'),
    amount: orDefault('amount', null),
    mixedWith: orDefault('mixedWith', null),
  };
}

function normalizeComment(comment: unknown): unknown {
  return typeof comment === 'string' ? normalizeCommentText(comment) : comment;
}

function fail(field: string, code: string): never {
  throw new ValidationError([{ field, code }]);
}

/** `before`: the stored entry being changed, whose own times may lie ahead of this clock. */
function checkValid(entry: Entry, now: UtcMs, before?: Entry): void {
  const issues: Issue[] = validateEntry(entry, { now, mode: 'user', ...(before ? { before } : {}) });
  if (issues.length > 0) throw new ValidationError(issues);
}

/**
 * Completes segment input: omitted zones come from `zoneFor` (design 3.1 rule 4, 6.2).
 * `existing` is the stored segment at the same index, when there is one.
 */
function completeSegments(
  input: unknown,
  zoneFor: (index: number, which: 'start' | 'end') => IanaZone,
): BreastSegment[] {
  if (!Array.isArray(input)) fail('details.segments', 'not-array');
  return input.map((raw: unknown, i: number) => {
    if (!isRec(raw)) return raw as BreastSegment; // validation reports it
    const end = raw.end === undefined ? null : raw.end;
    return {
      side: raw.side,
      start: raw.start,
      startZone: raw.startZone !== undefined ? raw.startZone : zoneFor(i, 'start'),
      end,
      endZone: raw.endZone !== undefined ? raw.endZone : end === null ? null : zoneFor(i, 'end'),
    } as BreastSegment;
  });
}

/** Copies the first and last segment onto the entry (design 2.4.1 rule 6). */
function mirrorSegments(entry: Rec, segments: BreastSegment[]): void {
  const first = segments[0];
  const last = segments[segments.length - 1];
  if (!first || !last) return; // validation reports "no segments"
  entry.start = first.start;
  entry.startZone = first.startZone;
  entry.end = last.end;
  entry.endZone = last.endZone;
}

const isBreastDetails = (d: unknown): d is { method: 'breast'; segments: unknown } => isRec(d) && d.method === 'breast';

/** A start that is a safe integer inside the time bounds, else null (timeline.md 3.1). */
function usableStartOf(v: unknown): UtcMs | null {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= EARLIEST_TIME_MS && v <= LATEST_TIME_MS ? v : null;
}

const idText = (id: unknown): string => (typeof id === 'string' ? id : String(id));

/** The undo slot: the token of the last write and the record's localSeq right after it (ADR 0028). */
interface UndoSlot {
  beforeDoseConfirmed: boolean;
  /** The other timers that ran beside this one when it was written. */
  beside?: Uuid[];
  token: UndoToken;
  afterSeq: number;
  /** A batch's ids: the slot's private frozen copy, the only list an Undo reads (F-22.54). */
  batchIds?: readonly Uuid[];
  /** An answer about a pair (D-12): what its Undo checks and takes back. */
  answer?: AnswerSlot;
}
interface AnswerSlot {
  /** Every entry of the answer, as it was left. `revert`: what Undo does to it. */
  rows: Array<{ id: Uuid; seq: number; revert?: 'live' | 'delete' }>;
  /** The `pair:` records Undo sets to null. */
  keys: Array<{ key: string; seq: number }>;
}
const DAY_MS = 86_400_000;
const OLDER_MS = 7 * DAY_MS;
/** Rows read for Home and the Timeline, of medicine and of everything else (design 8). */
const RANGE_ROWS = 1_000;

const shownOf = (r: EntryRecord): Shown => ({ entry: toEntry(r), localSeq: r.localSeq });
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BATCH_KINDS: readonly string[] = ['diaper', 'feed', 'sleep'];

// ---- Repository -------------------------------------------------------------

export function createEntryRepository(db: AppDb, deps: Deps): EntryRepository {
  let slot: UndoSlot | null = null;

  /** Runs `fn` in one rw transaction over everything a write may read or write. */
  const tx = <T>(fn: () => Promise<T>): Promise<T> =>
    db.transaction('rw', db.entries, db.places, db.sharedSettings, fn);

  const defaultLocation = (): Promise<LocationRef> => resolveDefaultLocation(db);

  async function load(id: Uuid): Promise<EntryRecord> {
    const rec = await db.entries.get(id);
    if (!rec) throw new NotFoundError(`entry ${id}`);
    return rec;
  }

  /** Running records that are valid timers. A record that fails validateEntry (tampered or damaged)
   *  is treated as not running: it blocks nothing and is not listed, and it stays stored (#30, D-05).
   *  Structure only: import mode skips the "not in the future" checks. */
  async function validRunning(): Promise<EntryRecord[]> {
    const t = deps.now();
    const running = await db.entries.where('running').equals(1).toArray();
    return running.filter(
      (r) => r.deleted === 0 && validateEntry(toEntry(r), { now: t, mode: 'import' }).length === 0,
    );
  }

  async function hasRunning(kind: EntryKind, exceptId?: Uuid): Promise<boolean> {
    return (await validRunning()).some((r) => r.kind === kind && r.id !== exceptId);
  }

  /**
   * Saves `next` (already validated) as the next local write of `rec`, and sets the undo slot inside the same transaction.
   * `join`: the token of the previous write of the same action; kept when it still owns the slot (ADR 0028).
   */
  async function commit(rec: EntryRecord | null, next: Entry, join?: UndoToken, confirmDose = false): Promise<WriteResult> {
    // Timers of this kind that already ran beside a running one: an Undo may run it beside them again (F-04).
    const beside =
      rec?.running === 1 ? (await validRunning()).filter((r) => r.kind === rec.kind && r.id !== rec.id).map((r) => r.id) : [];
    const seq = nextSeq(rec?.localSeq);
    const stored: EntryRecord = { ...next, dirty: 1, localSeq: seq };
    if (next.kind === 'medicine' && isRec(next.details) && next.details.medicineProductId != null && isRec(next.details.dose) && (confirmDose || (
      rec?.kind === 'medicine' && rec.doseHistoryConfirmed === 1 && sameMedicineDose(rec.details, next.details)
    ))) stored.doseHistoryConfirmed = 1;
    // Brand-new records use add so a repeated id fails loudly (D-03, D-05).
    if (rec) await db.entries.put(stored);
    else await db.entries.add(stored);
    const joined =
      join !== undefined && join.batch === undefined && rec !== null && slot !== null && slot.answer === undefined && slot.token === join && join.id === next.id && rec.localSeq === slot.afterSeq;
    const undo: UndoToken = joined ? slot!.token : { id: next.id, before: rec ? toEntry(rec) : null };
    slot = {
      token: undo,
      afterSeq: seq,
      beforeDoseConfirmed: joined ? slot!.beforeDoseConfirmed : rec?.doseHistoryConfirmed === 1,
      beside: joined ? [...(slot!.beside ?? []), ...beside] : beside,
    };
    return { entry: next, undo };
  }

  async function switchOpenSide(id: Uuid, at: UtcMs | undefined, to?: 'left' | 'right'): Promise<WriteResult | null> {
    const t = deps.now();
    const z = deps.zone();
    return tx(async () => {
      const rec = await load(id);
      if (rec.deleted === 1 || rec.running !== 1 || rec.kind !== 'feed' || !isBreastDetails(rec.details)) {
        throw new ConflictError('Only a running breast feed can switch sides');
      }
      const segs = rec.details.segments;
      if (!Array.isArray(segs)) throw new ConflictError('The feed segments are damaged');
      const open = segs[segs.length - 1];
      if (!open || open.end !== null) throw new ConflictError('The feed has no open segment');
      if (open.side === to) return null;
      const other = open.side === 'left' ? 'right' : 'left';
      let when = at ?? t;
      // No side ends before it started: another tab switched since the tap (#137), or the side starts ahead of this clock.
      if (open.start > when && (open.start > t || (to !== undefined && segs.length > 1))) when = open.start;
      const segments: BreastSegment[] = [
        ...segs.slice(0, -1),
        { ...open, end: when, endZone: z },
        { side: other, start: when, startZone: z, end: null, endZone: null },
      ];
      const next = { ...toEntry(rec), details: { method: 'breast', segments }, updatedAt: updatedAtFor(rec.createdAt, t) } as Entry;
      checkValid(next, t, toEntry(rec));
      return commit(rec, next);
    });
  }

  /** Does a valid running timer of this kind exist (another entry than `exceptId`)? */
  const refuseSecondTimer = async (next: Entry, beside: readonly Uuid[] = []): Promise<void> => {
    if (next.running === 1 && (await validRunning()).some((r) => r.kind === next.kind && r.id !== next.id && !beside.includes(r.id))) {
      throw new ConflictError(`A ${next.kind} timer is already running`, 'timer-running');
    }
  };

  /** Fields every new entry gets (design 6.2 "create"). */
  function fresh(t: UtcMs, kind: EntryKind, location: unknown, comment: unknown, id: Uuid = deps.uuid()): Rec {
    return {
      id,
      kind,
      schemaVersion: SCHEMA_VERSION,
      createdBy: deps.deviceId,
      createdAt: t,
      updatedAt: t,
      rev: null,
      deleted: 0,
      location,
      comment: comment === undefined ? '' : normalizeComment(comment),
    };
  }

  async function startTimer(
    kind: 'sleep' | 'feed' | 'outing',
    makeDetails: (t: UtcMs, z: IanaZone) => unknown,
    input: TimerInput | undefined,
  ): Promise<WriteResult> {
    const t = deps.now();
    const z = deps.zone();
    const begin = input?.start === undefined ? t : input.start; // may be in the past (the "-15 min" chip)
    return tx(async () => {
      if (await hasRunning(kind)) throw new ConflictError(`A ${kind} timer is already running`, 'timer-running');
      const location =
        input?.location !== undefined ? normalizeLocation(input.location) : await defaultLocation();
      const entry: Rec = {
        ...fresh(t, kind, location, input?.comment),
        details: makeDetails(begin, z),
        start: begin,
        startZone: z,
        end: null,
        endZone: null,
        running: 1,
      };
      checkValid(entry as unknown as Entry, t);
      return commit(null, entry as unknown as Entry);
    });
  }

  /**
   * The one entry builder shared by create and createBatch. `report` throws in create (first problem) and
   * collects in createBatch (all problems, per row). Batch rows need an explicit start (no default now), a
   * sleep end, and take every zone from the batch zone `z`, ignoring any caller-supplied zone (F-22 design 6.1).
   */
  function buildEntry(
    input: NewEntryInput & Rec,
    o: { t: UtcMs; z: IanaZone; location: unknown; id?: Uuid; batch: boolean; report: (field: string, code: string) => void },
  ): Rec {
    const { t, z, report } = o;
    const entry: Rec = {
      ...fresh(t, input.kind, o.location, input.comment, o.id),
      details: cleanDetails(input.kind, prepareDetails(input.kind, structuredClone(input.details))),
      running: 0,
    };
    if (input.kind === 'feed' && isBreastDetails(input.details)) {
      // A past breast feed: times come from the segments, so start/end are not accepted.
      let bad = false;
      const no = (field: string, code: string) => {
        bad = true;
        report(field, code);
      };
      if (input.start !== undefined) no('start', 'derived-from-segments');
      if (input.end !== undefined) no('end', 'derived-from-segments');
      const given = (input.details as { segments?: unknown }).segments;
      if (o.batch && Array.isArray(given) && given.some((x) => !isRec(x) || x.end === null || x.end === undefined)) no('end', 'required');
      if (!bad) {
        const base = o.batch && Array.isArray(given) ? given.map((x) => (isRec(x) ? { ...x, startZone: undefined, endZone: undefined } : x)) : given;
        const segments = completeSegments(base, () => z);
        entry.details = { method: 'breast', segments };
        entry.start = t;
        entry.startZone = z;
        entry.end = null;
        entry.endZone = null;
        mirrorSegments(entry, segments);
      }
    } else {
      if (o.batch) {
        if (input.start === undefined) report('start', 'required');
        if (input.kind === 'sleep' && (input.end === undefined || input.end === null)) report('end', 'required');
      }
      const end = input.end === undefined ? null : input.end;
      entry.start = input.start === undefined ? (o.batch ? input.start : t) : input.start;
      entry.startZone = z;
      entry.end = end;
      entry.endZone = end === null ? null : z;
    }
    return entry;
  }

  // ---- D-12: questions about two look-alikes (same-event.md) ----------------

  /** The keys of the `pair:` records that are true. */
  async function answerKeys(): Promise<Set<string>> {
    const rows = await db.sharedSettings.where('key').startsWith(PAIR_PREFIX).toArray();
    return new Set(rows.filter((r) => r.value === true).map((r) => r.key));
  }

  /**
   * At most RANGE_ROWS of a range, the newest. A range within the bound is read in one request: a cursor, which newest-first
   * needs, costs a round trip for every row and was too slow for Home (design 8).
   */
  async function newestRows(range: () => Collection<EntryRecord, string>, keep: (r: EntryRecord) => boolean = () => true): Promise<EntryRecord[]> {
    if ((await range().count()) <= RANGE_ROWS) return (await range().toArray()).filter(keep);
    return range().reverse().filter(keep).limit(RANGE_ROWS).toArray();
  }

  function findIn(range?: { from: UtcMs; to: UtcMs }): Promise<Question[]> {
    return db.transaction('r', db.entries, db.sharedSettings, async () => {
      const keys = await answerKeys();
      if (!range) return findQuestions((await db.entries.toArray()).map(shownOf), keys);
      const [medicine, rest] = await Promise.all([
        newestRows(() => db.entries.where('[kind+start]').between(['medicine', range.from], ['medicine', range.to], true, true)),
        newestRows(() => db.entries.where('start').between(range.from, range.to, true, true), (r) => r.kind !== 'medicine'),
      ]);
      const rows = new Map<Uuid, EntryRecord>([...medicine, ...rest].map((r) => [r.id, r]));
      const inRange = new Set(rows.keys());
      // An entry that a record names outside the range is fetched by id.
      const linked = new Map<Uuid, Uuid[]>();
      for (const key of keys) {
        const [, what, x, y] = key.split(':') as [string, string, Uuid, Uuid | undefined];
        if (what === 'gone' || y === undefined) continue;
        for (const [a, b] of [[x, y], [y, x]] as const) linked.set(a, [...(linked.get(a) ?? []), b]);
      }
      const asked = new Set<Uuid>(inRange);
      for (let from = [...inRange]; from.length > 0; ) {
        const need = [...new Set(from.flatMap((id) => linked.get(id) ?? []))].filter((id) => !asked.has(id));
        for (const id of need) asked.add(id);
        for (const r of await db.entries.bulkGet(need)) if (r) rows.set(r.id, r);
        from = need;
      }
      return findQuestions([...rows.values()].map(shownOf), keys).filter((q) => inRange.has(q.a.entry.id) || (q.b !== null && inRange.has(q.b.entry.id)));
    });
  }

  async function searchAll(): Promise<Question[]> {
    const found = await findIn();
    const now = deps.now();
    const older = found.filter((q) => Math.max(q.a.entry.start, q.b?.entry.start ?? 0) < now - OLDER_MS);
    const medicine = older.filter((q) => q.a.entry.kind === 'medicine').length;
    // With no question and no number stored there is nothing to keep. Asked before a write is opened: one that waits
    // behind another tab's transaction holds up every later read of the store (D-07).
    const keeps = async () => found.length > 0 || !!(await db.deviceMeta.get('olderToCheck')) || !!(await db.deviceMeta.get('olderSearch'));
    if (await keeps()) {
      await db.transaction('rw', db.deviceMeta, async () => {
        if (!(await keeps())) return;
        await db.deviceMeta.put({ key: 'olderToCheck', value: { medicine, other: older.length - medicine } });
        await db.deviceMeta.put({ key: 'olderSearch', value: { at: now, deleted: older.filter((q) => q.ask !== 'twice').length } });
      });
    }
    markSearched(db.name, true);
    return found;
  }

  const count = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : 0);

  async function olderSearch(): Promise<{ at: UtcMs | null; deleted: number }> {
    const value: unknown = (await db.deviceMeta.get('olderSearch'))?.value;
    const at = isRec(value) && Number.isSafeInteger(value.at) ? (value.at as UtcMs) : null;
    return { at, deleted: isRec(value) ? count(value.deleted) : 0 };
  }

  const changed = (): never => {
    throw new ConflictError('These entries changed. Look again.', 'entry-changed');
  };

  /** The stored record of a shown entry, only while it is as it was shown. */
  async function asShown(s: Shown): Promise<EntryRecord> {
    const rec = await db.entries.get(s.entry.id);
    if (!rec || rec.localSeq !== s.localSeq || rec.rev !== s.entry.rev || rec.deleted !== s.entry.deleted || rec.running === 1) return changed();
    return rec;
  }

  const noRoom = (): never => fail('pair', 'limit');

  /** One transaction for one answer; its Undo takes the slot once it has committed. */
  async function answer(write: (t: UtcMs) => Promise<{ slot: AnswerSlot; copy?: Entry }>): Promise<AnswerResult> {
    // An async scope, or Dexie loses the transaction at the first await of a helper.
    const done = await tx(async () => await write(deps.now()));
    const undo: UndoToken = { id: done.slot.rows[0]!.id, before: null };
    slot = { token: undo, afterSeq: 0, beforeDoseConfirmed: false, answer: done.slot };
    return done.copy ? { undo, copy: done.copy } : { undo };
  }

  const liveCards = async (pair: Question): Promise<[EntryRecord, EntryRecord]> => {
    if (!pair.b) return changed();
    const a = await asShown(pair.a);
    const b = await asShown(pair.b);
    return a.deleted === 0 && b.deleted === 0 ? [a, b] : changed();
  };

  const twoKey = (x: Uuid, y: Uuid): string => `${PAIR_PREFIX}two:${x < y ? `${x}:${y}` : `${y}:${x}`}`;

  async function undoAnswer(a: AnswerSlot, t: UtcMs): Promise<WriteResult> {
    const rows = await db.entries.bulkGet(a.rows.map((r) => r.id));
    const settings = await db.sharedSettings.bulkGet(a.keys.map((k) => k.key));
    if (rows.some((r, i) => !r || r.localSeq !== a.rows[i]!.seq) || settings.some((s, i) => !s || s.localSeq !== a.keys[i]!.seq)) {
      slot = null;
      throw new ConflictError('The entry changed since', 'undo-changed');
    }
    const connected = await isConnected(db);
    let copy: Entry | undefined;
    for (const [i, { revert }] of a.rows.entries()) {
      if (revert === undefined) continue;
      const rec = rows[i]!;
      const updatedAt = updatedAtFor(rec.createdAt, t);
      // Once connected, the removal is final (sync-and-server.md 4.4): the entry comes back as a copy (D-05).
      if (revert === 'live' && connected) {
        copy = await addCopy(db, deps, rec.id, { ...toEntry(rec), deleted: 0, updatedAt }, rec.doseHistoryConfirmed === 1);
        continue;
      }
      if (revert === 'live' && rec.rev !== null) throw new ConflictError('A synced deletion cannot be restored');
      await db.entries.put({ ...rec, deleted: revert === 'live' ? 0 : 1, updatedAt, dirty: 1, localSeq: nextSeq(rec.localSeq) });
    }
    for (const s of settings) await db.sharedSettings.put({ ...s!, value: null, updatedAt: t, dirty: 1, localSeq: nextSeq(s!.localSeq) });
    const entry = copy ?? toEntry(rows[0]!);
    slot = null; // no redo
    return { entry, undo: { id: entry.id, before: entry } };
  }

  return {
    questions: findIn,
    searchAll,
    olderSearch,

    async olderToCheck() {
      const value: unknown = (await db.deviceMeta.get('olderToCheck'))?.value;
      return { medicine: isRec(value) ? count(value.medicine) : 0, other: isRec(value) ? count(value.other) : 0 };
    },

    async searchDue() {
      markSearched(db.name, false);
    },

    async keepOlderCurrent(found) {
      // Not since this version came, or since an import: pairs of any age may be waiting.
      if (!searched(db.name)) return void (await searchAll());
      const { at } = await olderSearch();
      const now = deps.now();
      if (at !== null) {
        if (now - at > DAY_MS) await searchAll();
      } else if (found) {
        // Never searched: from here on Home looks back from this moment until the first full search.
        await db.transaction('rw', db.deviceMeta, () => db.deviceMeta.put({ key: 'olderSearch', value: { at: now, deleted: 0 } }));
      }
    },

    keepOne(pair, keepId) {
      return answer(async (t) => {
        const cards = await liveCards(pair);
        const kept = cards.find((r) => r.id === keepId);
        const removed = cards.find((r) => r.id !== keepId);
        if (!kept || !removed) return changed();
        const seq = nextSeq(removed.localSeq);
        await db.entries.put({ ...removed, deleted: 1, updatedAt: updatedAtFor(removed.createdAt, t), dirty: 1, localSeq: seq });
        // With no room for the record the entry is still removed (design 6.4).
        const keys = (await writePairs(db, [`${PAIR_PREFIX}one:${removed.id}:${kept.id}`], t)) ?? [];
        return { slot: { rows: [{ id: removed.id, seq, revert: 'live' }, { id: kept.id, seq: kept.localSeq }], keys } };
      });
    },

    keepBoth(pair) {
      return answer(async (t) => {
        const cards = await liveCards(pair);
        const keys = (await writePairs(db, [twoKey(cards[0].id, cards[1].id)], t)) ?? noRoom();
        if (keys.length === 0) return changed(); // answered already, in another tab
        return { slot: { rows: cards.map((r) => ({ id: r.id, seq: r.localSeq })), keys } };
      });
    },

    bringBack(question, id) {
      return answer(async (t) => {
        const card = [question.a, question.b].find((s) => s?.entry.id === id);
        if (!card || card.entry.deleted !== 1) return changed();
        const rec = await asShown(card);
        const copies = readAnswers(await answerKeys()).copies(id);
        if ((await db.entries.bulkGet(copies)).some((r) => r?.deleted === 0)) return changed();
        const copy: Entry = { ...toEntry(rec), id: deps.uuid(), deleted: 0, rev: null };
        await db.entries.add({ ...copy, dirty: 1, localSeq: 1 });
        const back = `${PAIR_PREFIX}back:${id}:${copy.id}`;
        const other = question.ask === 'two' ? [question.a, question.b].find((s) => s !== null && s.entry.id !== id) : undefined;
        const two = other ? twoKey(copy.id, other.entry.id) : null;
        const keys = (await writePairs(db, two ? [back, two] : [back], t)) ?? noRoom();
        // `pair:back` stays after an Undo: it is still true.
        return { slot: { rows: [{ id: copy.id, seq: 1, revert: 'delete' }], keys: keys.filter((k) => k.key !== back) }, copy };
      });
    },

    leaveDeleted(question) {
      return answer(async (t) => {
        const rows: AnswerSlot['rows'] = [];
        const marked: Uuid[] = [];
        for (const s of [question.a, question.b]) {
          if (!s) continue;
          const rec = await asShown(s);
          rows.push({ id: rec.id, seq: rec.localSeq });
          if (rec.deleted === 1) marked.push(rec.id);
        }
        const said = readAnswers(await answerKeys());
        const copies = await db.entries.bulkGet(marked.flatMap((id) => said.copies(id)));
        for (const c of copies) if (c?.deleted === 1) marked.push(c.id);
        const keys = (await writePairs(db, [...new Set(marked)].map((id) => `${PAIR_PREFIX}gone:${id}`), t)) ?? noRoom();
        if (keys.length === 0) return changed(); // nothing left to mark
        return { slot: { rows, keys } };
      });
    },

    linkedReading(readingId) {
      return db.transaction('r', db.entries, db.sharedSettings, async () => {
        const good = (r: EntryRecord | undefined): r is EntryRecord & TemperatureEntry => {
          try {
            return r?.kind === 'temperature' && validateEntry(toEntry(r), { now: deps.now(), mode: 'import' }).length === 0;
          } catch {
            return false;
          }
        };
        const linked = await db.entries.get(readingId);
        if (!good(linked)) return undefined;
        if (linked.deleted === 0) return toEntry(linked) as TemperatureEntry;
        const copy = (await db.entries.bulkGet(readAnswers(await answerKeys()).copies(readingId))).find((r) => good(r) && r.deleted === 0);
        const near = copy ? [copy] : (await db.entries
          .where('[kind+start]')
          .between(['temperature', linked.start - DAY_MS], ['temperature', linked.start + DAY_MS], true, true)
          .toArray())
          .filter((r) => good(r) && r.deleted === 0 && looksAlike(toEntry(r), toEntry(linked)))
          .sort((x, y) => Math.abs(x.start - linked.start) - Math.abs(y.start - linked.start) || (x.id < y.id ? -1 : 1));
        return near[0] ? (toEntry(near[0]) as TemperatureEntry) : undefined;
      });
    },

    async create(input, guard) {
      const t = deps.now();
      const z = deps.zone();
      return tx(async () => {
        if (!isRec(input)) fail('entry', 'not-object');
        const location =
          input.location !== undefined ? normalizeLocation(input.location) : await defaultLocation();
        const entry = buildEntry(input, { t, z, location, batch: false, report: fail }) as Rec;

        const next = entry as unknown as Entry;
        checkValid(next, t);
        const confirmed = next.kind === 'medicine' || next.kind === 'temperature' ? await checkCareSave(db, next, null, guard, t) : false;
        return commit(null, next, undefined, confirmed);
      });
    },

    async update(id, patch, opts) {
      const t = deps.now();
      return tx(async () => {
        // Rule 1 (#35): an own `ifStart` key is tested with `in`, never for truthiness.
        const guarded = isRec(opts) && 'ifStart' in opts;
        const ifStart = guarded ? (opts as Rec).ifStart : undefined;
        if (guarded && !Number.isSafeInteger(ifStart)) fail('ifStart', 'bad-value');
        const rec = await load(id);
        if (opts?.ifLocalSeq !== undefined && (rec.localSeq !== opts.ifLocalSeq || rec.deleted !== 0)) {
          throw new ConflictError('The entry changed. Reopen it to review the current values.', 'entry-changed');
        }
        if (rec.deleted === 1) throw new ConflictError('Entry is deleted; restore it first');
        if (guarded && rec.start !== ifStart) {
          throw new ConflictError('The start was changed since it was read', 'start-changed');
        }
        if (!isRec(patch)) fail('patch', 'not-object');

        const allowed = ['start', 'end', 'location', 'comment', 'details'];
        for (const [key, value] of Object.entries(patch)) {
          if (value !== undefined && !allowed.includes(key)) fail(key, 'not-editable');
        }
        const has = (key: string) => patch[key as keyof typeof patch] !== undefined;

        if (rec.running === 1) {
          if (has('end') && patch.end !== null) fail('end', 'use-stopTimer');
        }

        const next: Rec = { ...toEntry(rec) } as unknown as Rec;
        const wasBreast = rec.kind === 'feed' && isBreastDetails(rec.details);
        const nowBreast = rec.kind === 'feed' && (has('details') ? isBreastDetails(patch.details) : wasBreast);

        if (has('location')) next.location = normalizeLocation(patch.location);
        if (has('comment')) next.comment = normalizeComment(patch.comment);

        if (has('details')) {
          if (rec.running === 1 && rec.kind === 'feed') fail('details', 'use-switchSide-or-stopTimer');
          next.details = cleanDetails(rec.kind, prepareDetails(rec.kind, structuredClone(patch.details)));
        }

        if (nowBreast) {
          if (has('start') || (has('end') && rec.running !== 1)) {
            // A running feed's first segment may move (the "Change" on the running screen, F-02.10). A stopped feed
            // (ADR 0042, #83) may also move its last segment's end; the entry start/end mirror the outer segments and
            // every zone stays. Inner segments are untouched.
            const segs = (rec.details as { segments?: unknown }).segments;
            if (!wasBreast || has('details') || !Array.isArray(segs) || segs.length === 0) {
              fail(has('start') ? 'start' : 'end', 'derived-from-segments');
            }
            if (rec.running !== 1 || has('start')) {
              let moved = segs as BreastSegment[];
              // With no length logged every side moves with the start (#318); only a different end gives a length.
              const empty = rec.running !== 1 && noLength(moved);
              if (has('start')) moved = setStart(moved, patch.start as UtcMs);
              if (has('end') && rec.running !== 1) moved = setEnd(moved, patch.end as UtcMs);
              if (rec.running !== 1) {
                const first = moved[0]!;
                const tail = moved[moved.length - 1]!;
                if (!empty && has('start') && first.end !== null && (patch.start as number) >= first.end) fail('start', 'after-first-switch');
                const stays = empty && noLength(moved);
                if (!stays && has('end') && (patch.end === null || (patch.end as number) <= tail.start)) fail('end', 'before-start');
                if (has('end') && patch.end !== rec.end && (patch.end as number) > t) fail('end', 'future');
              }
              next.details = { method: 'breast', segments: moved };
              mirrorSegments(next, moved);
            }
          }
          if (has('end') && rec.running === 1) fail('end', 'derived-from-segments');
          if (has('details')) {
            // Omitted zones: the existing segment at the same index, else the entry's startZone.
            const old = wasBreast ? (rec.details as { segments: BreastSegment[] }).segments : [];
            const segments = completeSegments(
              (patch.details as { segments?: unknown }).segments,
              (i, which) => {
                const existing = old[i];
                if (which === 'start') return existing?.startZone ?? rec.startZone;
                return existing?.endZone ?? rec.startZone;
              },
            );
            next.details = { method: 'breast', segments };
            mirrorSegments(next, segments);
          }
        } else {
          if (has('start')) next.start = patch.start;
          if (has('end')) {
            next.end = patch.end;
            // Editing keeps the endpoint's zone; an end added where there was none takes startZone.
            next.endZone = patch.end === null ? null : (rec.endZone ?? rec.startZone);
          }
        }

        next.updatedAt = updatedAtFor(rec.createdAt, t);
        const candidate = next as unknown as Entry;
        checkValid(candidate, t, toEntry(rec));
        // No edit of a stopped feed's sides may make a new side of zero length (ADR 0054).
        if (has('details') && wasBreast && nowBreast && rec.running !== 1) {
          const stored: unknown = (rec.details as { segments?: unknown }).segments;
          const sides = (candidate.details as { segments: BreastSegment[] }).segments;
          const issues = checkSides(sides, Array.isArray(stored) ? (stored as BreastSegment[]) : [], t);
          if (issues.length > 0) throw new ValidationError(issues);
        }
        const confirmed = (candidate.kind === 'medicine' || candidate.kind === 'temperature') && (rec.kind === 'medicine' || rec.kind === 'temperature')
          ? await checkCareSave(db, candidate, rec, opts?.care, t) : false;
        return commit(rec, candidate, isRec(opts) ? opts.joinUndo : undefined, confirmed);
      });
    },

    async getForEdit(kind, id) {
      const rec = await db.entries.get(id);
      if (!rec || rec.deleted !== 0 || rec.kind !== kind) return undefined;
      if (!Number.isSafeInteger(rec.localSeq)) return undefined; // nothing a later write could be checked against
      const entry = toEntry(rec);
      try {
        if (validateEntry(entry, { now: deps.now(), mode: 'import' }).length > 0) return undefined;
      } catch {
        return undefined; // a record that cannot even be read is not editable
      }
      return { entry, localSeq: rec.localSeq };
    },

    async updateSleepDetails(id, part, opts) {
      const t = deps.now();
      return tx(async () => {
        if (!isRec(part)) fail('details', 'not-object');
        const picked: Rec = {};
        for (const key of Object.keys(part)) {
          if (key !== 'type' && key !== 'rating' && key !== 'settleMinutes') fail('details', 'not-editable');
          const value = part[key];
          if (value !== undefined) picked[key] = value;
        }
        const rec = await load(id);
        if (rec.deleted === 1 || rec.kind !== 'sleep') throw new ConflictError('Only a sleep can be patched');
        const stored: unknown = rec.details;
        if (!isRec(stored)) throw new ConflictError('The sleep details are damaged');
        const keys = Object.keys(picked);
        if (keys.length === 0 || keys.every((k) => stored[k] === picked[k])) {
          const entry = toEntry(rec);
          return { entry, undo: { id, before: entry } };
        }
        const next: Rec = { ...toEntry(rec) } as unknown as Rec;
        next.details = cleanDetails('sleep', { ...stored, ...picked });
        next.updatedAt = updatedAtFor(rec.createdAt, t);
        checkValid(next as unknown as Entry, t, toEntry(rec));
        return commit(rec, next as unknown as Entry, isRec(opts) ? opts.joinUndo : undefined);
      });
    },

    async softDelete(id, ifLocalSeq) {
      const t = deps.now();
      return tx(async () => {
        const rec = await load(id);
        if (ifLocalSeq !== undefined && (rec.localSeq !== ifLocalSeq || rec.deleted !== 0)) {
          throw new ConflictError('The entry changed. Reopen it to review the current values.', 'entry-changed');
        }
        const before = toEntry(rec);
        if (rec.deleted === 1) return { entry: before, undo: { id, before } };
        const next = { ...before, deleted: 1 as const, updatedAt: updatedAtFor(rec.createdAt, t) };
        return commit(rec, next);
      });
    },

    async restore(id) {
      const t = deps.now();
      return tx(async () => {
        const rec = await load(id);
        const before = toEntry(rec);
        if (rec.deleted === 0) return { entry: before, undo: { id, before } };
        // Design 6.2: allowed while rev is null. Synced tombstones are final (Phase 2 decides).
        if (rec.rev !== null) throw new ConflictError('A synced deletion cannot be restored');
        if (rec.running === 1 && (await hasRunning(rec.kind, id))) {
          throw new ConflictError(`A ${rec.kind} timer is already running`);
        }
        const next = { ...before, deleted: 0 as const, updatedAt: updatedAtFor(rec.createdAt, t) };
        return commit(rec, next);
      });
    },

    startSleep(details, input) {
      return startTimer('sleep', () => cleanDetails('sleep', structuredClone(details)), input);
    },

    startOuting(type, input) {
      return startTimer('outing', () => ({ type }), input);
    },

    startBreastFeed(side, input) {
      return startTimer(
        'feed',
        (t, z) => ({ method: 'breast', segments: [{ side, start: t, startZone: z, end: null, endZone: null }] }),
        input,
      );
    },

    async switchSide(id, at) {
      return (await switchOpenSide(id, at))!; // with no side named it always writes
    },

    switchSideTo(id, side, at) {
      return switchOpenSide(id, at, side);
    },

    async stopTimer(id, at) {
      const t = deps.now();
      const z = deps.zone();
      return tx(async () => {
        const rec = await load(id);
        if (rec.deleted === 1 || rec.running !== 1) throw new ConflictError('The entry is not a running timer');
        const next: Rec = { ...toEntry(rec) } as unknown as Rec;
        const segs = rec.kind === 'feed' && isBreastDetails(rec.details) ? (rec.details.segments as BreastSegment[] | null) : undefined;
        if (segs !== undefined && !Array.isArray(segs)) throw new ConflictError('The feed segments are damaged');
        const last = segs?.[segs.length - 1];
        // A timer (or its open side) that starts ahead of this clock ends at that start, never before it (#230).
        const from = last?.end === null ? last.start : rec.start;
        const when = from > t && (at ?? t) < from ? from : (at ?? t);
        next.end = when;
        next.endZone = z;
        next.running = 0;
        next.updatedAt = updatedAtFor(rec.createdAt, t);
        if (segs && last && last.end === null) {
          next.details = { method: 'breast', segments: [...segs.slice(0, -1), { ...last, end: when, endZone: z }] };
        }
        checkValid(next as unknown as Entry, t, toEntry(rec));
        return commit(rec, next as unknown as Entry);
      });
    },

    async get(id, opts) {
      const rec = await db.entries.get(id);
      if (!rec) return undefined;
      if (rec.deleted === 1 && !opts?.includeDeleted) return undefined;
      return toEntry(rec);
    },

    async latestByKind(kind) {
      const rec = await db.entries
        .where('[kind+start]')
        .between([kind, -Infinity], [kind, Infinity], true, true)
        .reverse()
        .filter((r) => r.deleted === 0)
        .first();
      return rec ? toEntry(rec) : undefined;
    },

    async latestGrowth(measure, at) {
      const match = (r: EntryRecord) => r.deleted === 0 && r.kind === 'growth' &&
        validateEntry(toEntry(r), { now: at, mode: 'import' }).length === 0 && (r.details as GrowthDetails)[measure] !== null;
      const index = () => db.entries.where('[kind+start]');
      return db.transaction('r', db.entries, async () => {
        const newest = await index().between(['growth', -Infinity], ['growth', at], true, true).reverse().filter(match).first();
        if (!newest) return undefined;
        // A start tie is broken by createdAt then id, as in latestCare.
        const ties = (await index().equals(['growth', newest.start]).toArray()).filter(match);
        ties.sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
        return toEntry(ties[0]!) as GrowthEntry;
      });
    },

    getCare: (kind, id) => getCare(db, kind, id),
    latestCare: (kind, at, opts) => db.transaction('r', db.entries, () => latestCare(db, kind, at, opts)),
    latestUnreadableDose: (now, opts) => db.transaction('r', db.entries, () => latestUnreadableDose(db, now, opts)),
    lookUpDose: (at, of) => db.transaction('r', db.entries, () => lookUpDose(db, at, deps.now(), of)),
    listProducts: () => listProducts(db),
    addProduct: (name) => addProduct(db, name, deps.uuid(), deps.now()),

    async latestBottle() {
      const rec = await db.entries
        .where('[kind+start]')
        .between(['feed', -Infinity], ['feed', Infinity], true, true)
        .reverse()
        .filter((r) => r.deleted === 0 && r.kind === 'feed' && isRec(r.details) && r.details.method === 'bottle')
        .first();
      return rec ? (toEntry(rec) as FeedEntry) : undefined;
    },

    async recentFoods(limit = RECENT_FOODS_MAX) {
      const recs = await db.entries
        .where('[kind+start]')
        .between(['solids', -Infinity], ['solids', Infinity], true, true)
        .reverse()
        .limit(RECENT_FOODS_SCAN)
        .toArray();
      // The foods of one meal share their start (#323): of those, the one saved last comes first.
      recs.sort((a, b) => b.start - a.start || b.createdAt - a.createdAt);
      return pickRecentFoods(recs, limit);
    },

    statsRange: (from, to, homeZone) => statsRange(db, from, to, homeZone, deps.now()),

    async listByDay(day, homeZone) {
      const now = deps.now();
      const b = dayBounds(day, homeZone);
      // Design 4.2: completed intervals start at most MAX_INTERVAL_MS before the day;
      // running timers are found by the `running` index whatever their age.
      const [inRange, running] = await Promise.all([
        db.entries.where('start').between(b.start - MAX_INTERVAL_MS, b.end, true, false).toArray(),
        db.entries.where('running').equals(1).toArray(),
      ]);
      const byId = new Map<Uuid, EntryRecord>();
      for (const r of [...inRange, ...running]) byId.set(r.id, r);
      return [...byId.values()]
        .filter((r) => r.deleted === 0 && overlapsDay(r, b, now))
        .sort((a, c) => a.start - c.start || a.createdAt - c.createdAt || (a.id < c.id ? -1 : a.id > c.id ? 1 : 0))
        .map(toEntry);
    },

    async listTimelineDay(day, homeZone) {
      const now = deps.now();
      const b = dayBounds(day, homeZone);
      const isToday = dayKeyOf(now, homeZone) === day;
      const [inRange, running] = await Promise.all([
        db.entries.where('start').between(b.start - MAX_INTERVAL_MS, b.end, true, false).toArray(),
        db.entries.where('running').equals(1).toArray(),
      ]);
      const byId = new Map<unknown, EntryRecord>();
      for (const r of [...inRange, ...running]) byId.set(r.id, r);

      const entries: Entry[] = [];
      const damaged = new Map<unknown, DamagedRecord>();
      const addDamaged = (r: EntryRecord): void => {
        const raw = r as unknown as Rec;
        damaged.set(r.id, { id: r.id, raw, usableStart: usableStartOf(raw.start) });
      };
      for (const r of byId.values()) {
        if ((r.deleted as unknown) === 1) continue; // only deleted === 1 is a tombstone
        let clean = false;
        try {
          clean = validateEntry(toEntry(r), { now, mode: 'import' }).length === 0;
        } catch {
          clean = false;
        }
        if (clean) {
          if (overlapsDay(r, b, now)) entries.push(toEntry(r));
          continue;
        }
        const raw = r as unknown as Rec;
        const us = usableStartOf(raw.start);
        const startsToday = typeof raw.start === 'number' && raw.start >= b.start && raw.start < b.end; // also a non-integer start
        if ((us !== null && us >= b.start && us < b.end) || startsToday || (raw.running === 1 && isToday)) addDamaged(r);
      }

      let more = false;
      if (isToday) {
        // Records with no usable start. Index range reads first; a table scan only when an unindexed record exists.
        const cap = DAMAGED_CAP + 1;
        const live = (r: EntryRecord): boolean => (r.deleted as unknown) !== 1;
        const found = await Promise.all([
          db.entries.where('start').above(Infinity).filter(live).limit(cap).toArray(),
          db.entries.where('start').below(EARLIEST_TIME_MS).filter(live).limit(cap).toArray(),
          db.entries.where('start').above(LATEST_TIME_MS).filter(live).limit(cap).toArray(),
        ]);
        for (const r of found.flat()) addDamaged(r);
        const [total, indexed] = await Promise.all([db.entries.count(), db.entries.orderBy('start').count()]);
        if (total !== indexed) {
          const scanned = await db.entries
            .filter((r) => live(r) && usableStartOf((r as unknown as Rec).start) === null)
            .limit(cap)
            .toArray();
          for (const r of scanned) addDamaged(r);
        }
      }

      const list = [...damaged.values()].sort(
        (a, c) =>
          (a.usableStart ?? Infinity) - (c.usableStart ?? Infinity) || (idText(a.id) < idText(c.id) ? -1 : idText(a.id) > idText(c.id) ? 1 : 0),
      );
      if (list.length > DAMAGED_CAP) more = true;
      entries.sort((a, c) => a.start - c.start || a.createdAt - c.createdAt || (a.id < c.id ? -1 : a.id > c.id ? 1 : 0));
      return { entries, damaged: list.slice(0, DAMAGED_CAP), moreDamaged: more };
    },

    newBatchIds(n) {
      return Array.from({ length: n }, () => deps.uuid());
    },

    async createBatch(inputs, opts) {
      const t = deps.now();
      const z = deps.zone();
      if (z !== opts.expectedZone) throw new ConflictError('The phone time zone changed', 'zone-changed');
      if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > BATCH_MAX) fail('batch', 'count');
      let ids: Uuid[];
      if (opts.ids !== undefined) {
        const given = opts.ids;
        if (!Array.isArray(given) || given.length !== inputs.length || given.some((x) => typeof x !== 'string' || !UUID_V4.test(x)) || new Set(given).size !== given.length) {
          fail('batch', 'ids');
        }
        ids = [...given];
      } else {
        ids = Array.from({ length: inputs.length }, () => deps.uuid()); // minted before the transaction
      }
      const entries = await tx(async () => {
        const issues: Issue[] = [];
        const location = await defaultLocation(); // read once for the whole batch (F-16, F-19)
        const built: Entry[] = [];
        inputs.forEach((raw, i) => {
          const input = raw as NewEntryInput & Rec;
          const pre = `batch[${i}]`;
          if (!isRec(raw)) return void issues.push({ field: pre, code: 'not-object' });
          if (!BATCH_KINDS.includes(input.kind)) return void issues.push({ field: `${pre}.kind`, code: 'not-in-batch' });
          const found: Issue[] = [];
          const location_ = input.location !== undefined ? normalizeLocation(input.location) : location;
          const entry = buildEntry(input, {
            t,
            z,
            location: location_,
            id: ids[i],
            batch: true,
            report: (field, code) => void found.push({ field, code }),
          }) as Rec;
          if (found.length === 0) found.push(...validateEntry(entry as unknown as Entry, { now: t, mode: 'user' }));
          issues.push(...found.map((x) => ({ field: x.field === '' ? pre : `${pre}.${x.field}`, code: x.code })));
          built.push(entry as unknown as Entry);
        });
        if (issues.length > 0) throw new ValidationError(issues);
        for (const e of built) await db.entries.add({ ...e, dirty: 1, localSeq: 1 }); // a repeated id aborts the whole transaction
        return built;
      });
      // After the commit, with no other await in between: the slot names records that exist (F-22 design 6.1 rule 3).
      const batchIds: readonly Uuid[] = Object.freeze(entries.map((e) => e.id));
      const token: UndoToken = { id: entries[0]!.id, before: null, batch: Object.freeze([...batchIds]) };
      slot = { token, afterSeq: 1, beforeDoseConfirmed: false, batchIds };
      return { entries, undo: token };
    },

    async undoLast(token) {
      const t = deps.now();
      // deviceMeta too: a connected phone undoes a delete with a copy (sync-and-server.md 4.4).
      return db.transaction('rw', db.entries, db.places, db.sharedSettings, db.deviceMeta, async () => {
        const s = slot;
        if (!s) return null;
        if (token !== s.token) throw new ConflictError('Something else was saved since', 'undo-stale');
        if (s.answer !== undefined) return undoAnswer(s.answer, t);
        if (s.batchIds !== undefined) {
          // A batch (F-22): all or nothing. The ids are the slot's own copy, never the caller's token.
          const recs = await Promise.all(s.batchIds.map((id) => db.entries.get(id)));
          if (recs.some((r) => !r || r.localSeq !== s.afterSeq)) {
            slot = null;
            throw new ConflictError('One of the entries changed since', 'undo-changed');
          }
          const written: Entry[] = [];
          for (const r of recs as EntryRecord[]) {
            const next: Entry = { ...toEntry(r), deleted: 1, updatedAt: updatedAtFor(r.createdAt, t) };
            await db.entries.put({ ...next, dirty: 1, localSeq: nextSeq(r.localSeq) });
            written.push(next);
          }
          slot = null; // no redo
          return { entry: written[0]!, undo: { id: written[0]!.id, before: toEntry(recs[0] as EntryRecord) } };
        }
        const rec = await db.entries.get(s.token.id);
        if (!rec || rec.localSeq !== s.afterSeq) {
          slot = null;
          throw new ConflictError('The entry changed since', 'undo-changed');
        }
        const before = s.token.before;
        const updatedAt = updatedAtFor(rec.createdAt, t);
        // Once connected, the deletion may have reached the server although it looks unsent, and would win over an Undo.
        if (before !== null && before.deleted === 0 && rec.deleted === 1 && (await isConnected(db))) {
          const values = { ...toEntry(rec), deleted: 0 as const, updatedAt };
          await refuseSecondTimer(values, s.beside);
          const copy = await addCopy(db, deps, rec.id, values, rec.kind === 'medicine' && s.beforeDoseConfirmed);
          slot = null; // no redo
          return { entry: copy, undo: { id: copy.id, before: toEntry(rec) } };
        }
        let next: Entry;
        if (before === null) {
          next = { ...toEntry(rec), deleted: 1, updatedAt }; // undo of a create: soft delete
        } else if (before.deleted === 0 && rec.deleted === 1) {
          // undo of a delete: the restore rules (a synced tombstone is final in Phase 1; Phase 2 decides)
          if (rec.rev !== null) throw new ConflictError('A synced deletion cannot be restored');
          next = { ...toEntry(rec), deleted: 0, updatedAt };
        } else {
          next = { ...before, rev: rec.rev, updatedAt } as Entry;
          const issues = validateEntry(next, { now: t, mode: 'import' }); // structure only
          if (issues.length > 0) throw new ValidationError(issues);
        }
        // Only when the Undo sets a timer going again: changing one that runs starts nothing (ADR 0076).
        if (next.deleted === 0 && (rec.running !== 1 || rec.deleted === 1)) await refuseSecondTimer(next, s.beside);
        const stored: EntryRecord = { ...next, dirty: 1, localSeq: nextSeq(rec.localSeq) };
        if (next.kind === 'medicine' && s.beforeDoseConfirmed) stored.doseHistoryConfirmed = 1;
        await db.entries.put(stored);
        slot = null; // no redo
        return { entry: next, undo: { id: next.id, before: toEntry(rec) } };
      });
    },

    forgetUndo() {
      slot = null;
    },

    async listRunning() {
      const recs = await validRunning();
      return recs.sort((a, b) => a.start - b.start || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)).map(toEntry);
    },

    async countPending() {
      const counts = await Promise.all([
        db.entries.where('dirty').equals(1).count(),
        db.places.where('dirty').equals(1).count(),
        db.sharedSettings.where('dirty').equals(1).count(),
      ]);
      return counts[0] + counts[1] + counts[2];
    },
  };
}
