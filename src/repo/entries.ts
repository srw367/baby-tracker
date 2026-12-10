// Entry repository (design 6.2, 6.5). The UI's only door to the entries table.
// Every write is one Dexie rw transaction: validate, then put. It sets
// updatedAt = now(), dirty = 1 and localSeq + 1 (ADR 0009), never touches `rev`,
// and never removes a record (D-05).
//
// listByDay is a read (design 4.2): it takes the home zone from the caller and
// writes nothing. Not built here (later issue): undoLast (#11). The write results
// already carry the UndoToken it will use.
import { pickRecentFoods } from '../domain/foods';
import { cleanDetails, own } from '../domain/rebuild';
import { normalizeComment as normalizeCommentText, normalizeFoodName, normalizePlaceName } from '../domain/text';
import { resolveDefaultLocation } from './locations';
import type {
  BottleFeed,
  BreastSegment,
  DayKey,
  DiaperEntry,
  Entry,
  EntryKind,
  EntryRecord,
  FeedEntry,
  IanaZone,
  LocationRef,
  SleepEntry,
  SolidsDetails,
  UtcMs,
  Uuid,
} from '../domain/types';
import { MAX_INTERVAL_MS, RECENT_FOODS_MAX, RECENT_FOODS_SCAN } from '../domain/limits';
import { effectiveEnd, overlapsDay } from '../domain/time-rules';
import { validateEntry } from '../domain/validate';
import { dayBounds } from '../time/days';
import type { Issue } from '../domain/validate';
import { SCHEMA_VERSION } from '../db/schema';
import type { AppDb } from '../db/schema';
import type { Deps } from './deps';
import { ConflictError, NotFoundError, ValidationError } from './errors';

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
  | SleepEntry['details']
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
  start: UtcMs;
  end: UtcMs | null; // not for breast feeds (edit segments instead)
  location: LocationRef;
  comment: string;
  details: DetailsInput; // replaced whole; must match the entry's kind
}>;

export type TimerInput = { start?: UtcMs; location?: LocationRef; comment?: string }; // start default now()
export interface UndoToken {
  id: Uuid;
  before: Entry | null; // null = the action was a create
}
export interface WriteResult {
  entry: Entry;
  undo: UndoToken;
}

export interface EntryRepository {
  create(input: NewEntryInput): Promise<WriteResult>;
  /** `opts.ifStart` makes the write compare-and-set on the stored start (#35, ADR 0026). */
  update(id: Uuid, patch: EntryPatch, opts?: { ifStart?: UtcMs }): Promise<WriteResult>;
  /** Patches only the given sleep detail fields, merged with the stored details inside the transaction (#35). */
  updateSleepDetails(
    id: Uuid,
    part: Partial<{ type: SleepEntry['details']['type']; rating: SleepEntry['details']['rating']; settleMinutes: number | null }>,
  ): Promise<WriteResult>;
  softDelete(id: Uuid): Promise<WriteResult>;
  restore(id: Uuid): Promise<WriteResult>;
  startSleep(details: SleepEntry['details'], input?: TimerInput): Promise<WriteResult>;
  startBreastFeed(side: 'left' | 'right', input?: TimerInput): Promise<WriteResult>;
  switchSide(id: Uuid, at?: UtcMs): Promise<WriteResult>;
  stopTimer(id: Uuid, at?: UtcMs): Promise<WriteResult>;

  get(id: Uuid, opts?: { includeDeleted?: boolean }): Promise<Entry | undefined>;
  listByDay(day: DayKey, homeZone: IanaZone): Promise<Entry[]>;
  latestByKind(kind: EntryKind): Promise<Entry | undefined>;
  /** The newest non-deleted bottle (design 6.3), for "Repeat last bottle" and the prefill. */
  latestBottle(): Promise<FeedEntry | undefined>;
  /** Food names of the newest solids entries for the form chips (F-18): distinct by foodKey, newest first. */
  recentFoods(limit?: number): Promise<string[]>;
  listRunning(): Promise<Entry[]>;
  countPending(): Promise<number>;
}

// ---- Helpers ---------------------------------------------------------------

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The synced shape of a stored record: local-only fields removed (ADR 0009). */
function toEntry(rec: EntryRecord): Entry {
  const { dirty: _dirty, localSeq: _localSeq, ...entry } = rec;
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

function checkValid(entry: Entry, now: UtcMs): void {
  const issues: Issue[] = validateEntry(entry, { now, mode: 'user' });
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

// ---- Repository -------------------------------------------------------------

export function createEntryRepository(db: AppDb, deps: Deps): EntryRepository {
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

  /** Saves `next` (already validated) as the next local write of `rec`. */
  async function commit(rec: EntryRecord | null, next: Entry): Promise<WriteResult> {
    const stored: EntryRecord = { ...next, dirty: 1, localSeq: (rec?.localSeq ?? 0) + 1 };
    // Brand-new records use add so a repeated id fails loudly (D-03, D-05).
    if (rec) await db.entries.put(stored);
    else await db.entries.add(stored);
    return { entry: next, undo: { id: next.id, before: rec ? toEntry(rec) : null } };
  }

  /** Fields every new entry gets (design 6.2 "create"). */
  function fresh(t: UtcMs, kind: EntryKind, location: unknown, comment: unknown): Rec {
    return {
      id: deps.uuid(),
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
    kind: 'sleep' | 'feed',
    makeDetails: (t: UtcMs, z: IanaZone) => unknown,
    input: TimerInput | undefined,
  ): Promise<WriteResult> {
    const t = deps.now();
    const z = deps.zone();
    const begin = input?.start === undefined ? t : input.start; // may be in the past (the "-15 min" chip)
    return tx(async () => {
      if (await hasRunning(kind)) throw new ConflictError(`A ${kind} timer is already running`);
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

  return {
    async create(input) {
      const t = deps.now();
      const z = deps.zone();
      return tx(async () => {
        if (!isRec(input)) fail('entry', 'not-object');
        const location =
          input.location !== undefined ? normalizeLocation(input.location) : await defaultLocation();
        const entry: Rec = {
          ...fresh(t, input.kind, location, input.comment),
          details: cleanDetails(input.kind, prepareDetails(input.kind, structuredClone(input.details))),
          running: 0,
        };

        if (input.kind === 'feed' && isBreastDetails(input.details)) {
          // A past breast feed: times come from the segments, so start/end are not accepted.
          if (input.start !== undefined) fail('start', 'derived-from-segments');
          if (input.end !== undefined) fail('end', 'derived-from-segments');
          const segments = completeSegments(input.details.segments, () => z);
          entry.details = { method: 'breast', segments };
          entry.start = t;
          entry.startZone = z;
          entry.end = null;
          entry.endZone = null;
          mirrorSegments(entry, segments);
        } else {
          const end = input.end === undefined ? null : input.end;
          entry.start = input.start === undefined ? t : input.start;
          entry.startZone = z;
          entry.end = end;
          entry.endZone = end === null ? null : z;
        }

        checkValid(entry as unknown as Entry, t);
        return commit(null, entry as unknown as Entry);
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
          if (has('start')) {
            // Only a running feed's first segment may move (the "Change" on the running screen, F-02.10); the entry
            // start is derived from it. A stopped feed keeps its times in its segments.
            const segs = (rec.details as { segments?: unknown }).segments;
            if (rec.running !== 1 || !wasBreast || has('details') || !Array.isArray(segs) || segs.length === 0) {
              fail('start', 'derived-from-segments');
            }
            const moved = segs.map((x: BreastSegment, i: number) => (i === 0 ? { ...x, start: patch.start } : x)) as BreastSegment[];
            next.details = { method: 'breast', segments: moved };
            mirrorSegments(next, moved);
          }
          if (has('end')) fail('end', 'derived-from-segments');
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

        next.updatedAt = t;
        checkValid(next as unknown as Entry, t);
        return commit(rec, next as unknown as Entry);
      });
    },

    async updateSleepDetails(id, part) {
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
        next.updatedAt = t;
        checkValid(next as unknown as Entry, t);
        return commit(rec, next as unknown as Entry);
      });
    },

    async softDelete(id) {
      const t = deps.now();
      return tx(async () => {
        const rec = await load(id);
        const before = toEntry(rec);
        if (rec.deleted === 1) return { entry: before, undo: { id, before } };
        const next = { ...before, deleted: 1 as const, updatedAt: t };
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
        const next = { ...before, deleted: 0 as const, updatedAt: t };
        return commit(rec, next);
      });
    },

    startSleep(details, input) {
      return startTimer('sleep', () => cleanDetails('sleep', structuredClone(details)), input);
    },

    startBreastFeed(side, input) {
      return startTimer(
        'feed',
        (t, z) => ({ method: 'breast', segments: [{ side, start: t, startZone: z, end: null, endZone: null }] }),
        input,
      );
    },

    async switchSide(id, at) {
      const t = deps.now();
      const z = deps.zone();
      const when = at ?? t;
      return tx(async () => {
        const rec = await load(id);
        if (rec.deleted === 1 || rec.running !== 1 || rec.kind !== 'feed' || rec.details.method !== 'breast') {
          throw new ConflictError('Only a running breast feed can switch sides');
        }
        const segs = rec.details.segments;
        const open = segs[segs.length - 1];
        if (!open || open.end !== null) throw new ConflictError('The feed has no open segment');
        const other = open.side === 'left' ? 'right' : 'left';
        const segments: BreastSegment[] = [
          ...segs.slice(0, -1),
          { ...open, end: when, endZone: z },
          { side: other, start: when, startZone: z, end: null, endZone: null },
        ];
        const next = { ...toEntry(rec), details: { method: 'breast', segments }, updatedAt: t } as Entry;
        checkValid(next, t);
        return commit(rec, next);
      });
    },

    async stopTimer(id, at) {
      const t = deps.now();
      const z = deps.zone();
      const when = at ?? t;
      return tx(async () => {
        const rec = await load(id);
        if (rec.deleted === 1 || rec.running !== 1) throw new ConflictError('The entry is not a running timer');
        const next: Rec = { ...toEntry(rec) } as unknown as Rec;
        next.end = when;
        next.endZone = z;
        next.running = 0;
        next.updatedAt = t;
        if (rec.kind === 'feed' && rec.details.method === 'breast') {
          const segs = rec.details.segments;
          const last = segs[segs.length - 1];
          if (last && last.end === null) {
            next.details = { method: 'breast', segments: [...segs.slice(0, -1), { ...last, end: when, endZone: z }] };
          }
        }
        checkValid(next as unknown as Entry, t);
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

    async latestBottle() {
      const rec = await db.entries
        .where('[kind+start]')
        .between(['feed', -Infinity], ['feed', Infinity], true, true)
        .reverse()
        .filter((r) => r.deleted === 0 && r.kind === 'feed' && r.details.method === 'bottle')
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
      return pickRecentFoods(recs, limit);
    },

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
