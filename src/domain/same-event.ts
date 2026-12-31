// D-12: when two entries look like one event, and what to ask about them (docs/design/same-event.md 2 and 8). Pure.
import { noLength } from './feed-sides';
import { foodKey } from './foods';
import { CM_PER_IN } from './growth';
import { LATEST_TIME_MS } from './limits';
import { medicineLabelKey } from './medicine-label';
import type { Entry, Uuid } from './types';
import { LB_TO_KG } from './units';
import { validateEntry } from './validate';

const MIN = 60_000;
/** The diaper and bottle window, which Catch up takes too (design 2.1). */
export const SAME_TIME_MS = 10 * MIN;
/** How many entries of its kind each one is compared with (design 8). */
const BEFORE = 20;
/** Look-alikes kept, for medicine and for all the rest (design 8). */
const KEPT_MAX = 2_000;
const NEARBY_MAX = 3;

export interface Shown {
  entry: Entry;
  localSeq: number;
}
/** twice = "Logged twice?"; gone = both gone; two = kept as two; changed = replaced, but changed since (design 2.3). */
export type Ask = 'twice' | 'gone' | 'two' | 'changed';
/** `a` starts first (ties by id). `b` is null when the other entry is not on this phone. `nearby`: at most 3 others. */
export interface Question {
  ask: Ask;
  a: Shown;
  b: Shown | null;
  nearby: Entry[];
  /** Both are copies made by Bring back: of the same deleted entry, or of two. */
  copies?: 'same' | 'two';
}
export interface SearchOptions {
  /** Called once for each comparison of two entries, so that the bound of design 8 can be counted. */
  onCompare?: () => void;
}

/** The kinds with a time window, by how far apart their starts may be. The others are compared by overlap. */
const WINDOW: Partial<Record<string, number>> = {
  diaper: SAME_TIME_MS,
  bottle: SAME_TIME_MS,
  solids: 30 * MIN,
  medicine: 60 * MIN,
  temperature: 30 * MIN,
  growth: 12 * 60 * MIN,
};
const OVERLAP: readonly string[] = ['breast', 'sleep', 'outing'];

/** The kind as compared: breast and bottle are two kinds. null for anything that can't be compared. */
function kindKey(e: Entry): string | null {
  const x = e as unknown as { kind?: unknown; details?: unknown; start?: unknown; id?: unknown };
  if (typeof x.id !== 'string' || !Number.isFinite(x.start) || typeof x.details !== 'object' || x.details === null) return null;
  const kind = x.kind === 'feed' ? (x.details as { method?: unknown }).method : x.kind;
  return typeof kind === 'string' && (WINDOW[kind] !== undefined || OVERLAP.includes(kind)) ? kind : null;
}

const labels = new Map<string, string>();
function labelKey(name: string): string {
  let key = labels.get(name);
  if (key === undefined) {
    if (labels.size > 500) labels.clear();
    labels.set(name, (key = medicineLabelKey(name)));
  }
  return key;
}

type Quantity = { value: number; unit: string } | null;
const degF = (q: { value: number; unit: string }) => (q.unit === 'c' ? q.value * 1.8 + 32 : q.value);
const pounds = (q: { value: number; unit: string }) => (q.unit === 'kg' ? q.value / LB_TO_KG : q.value);
const inches = (q: { value: number; unit: string }) => (q.unit === 'cm' ? q.value / CM_PER_IN : q.value);

/** Every measure both have is equal, and they share at least one. */
function sameGrowth(x: { weight: Quantity; height: Quantity }, y: { weight: Quantity; height: Quantity }): boolean {
  let shared = 0;
  const measures = [
    [x.weight, y.weight, pounds, 0.03],
    [x.height, y.height, inches, 0.2],
  ] as const;
  for (const [a, b, to, within] of measures) {
    if (!a || !b) continue;
    if (Math.abs(to(a) - to(b)) > within) return false;
    shared += 1;
  }
  return shared > 0;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function detailsFit(kind: string, x: any, y: any): boolean {
  switch (kind) {
    case 'diaper':
      return x.type === y.type || x.type === 'both' || y.type === 'both';
    case 'bottle':
      return x.milk === y.milk;
    case 'solids':
      return foodKey(x.food) === foodKey(y.food);
    case 'medicine':
      return labelKey(x.medicineName) === labelKey(y.medicineName);
    case 'temperature':
      return Math.abs(degF(x.reading) - degF(y.reading)) <= 0.06 && (x.method === null || y.method === null || x.method === y.method);
    case 'growth':
      return sameGrowth(x, y);
    case 'outing':
      return x.type === y.type;
    default:
      return true; // breast feed and sleep: the times say it
  }
}

/** Do these two look like one event (design 2.1)? `deleted` is no part of it. Callers check that both are valid. */
export function looksAlike(x: Entry, y: Entry): boolean {
  try {
    const kind = kindKey(x);
    if (kind === null || kindKey(y) !== kind || x.running === 1 || y.running === 1) return false;
    const limit = WINDOW[kind];
    if (limit !== undefined) {
      if (Math.abs(x.start - y.start) > limit) return false;
    } else {
      if (x.end === null || y.end === null) return false;
      // With no length logged, overlap can't say it: close starts and a side in common do (#318, design 2.1).
      if (x.kind === 'feed' && y.kind === 'feed' && x.details.method === 'breast' && y.details.method === 'breast') {
        const [p, q] = [x.details.segments, y.details.segments];
        if (noLength(p) || noLength(q)) return Math.abs(x.start - y.start) <= SAME_TIME_MS && p.some((a) => q.some((b) => a.side === b.side));
      }
      const shared = Math.min(x.end, y.end) - Math.max(x.start, y.start);
      if (!(shared > 0 && shared * 2 >= Math.min(x.end - x.start, y.end - y.start))) return false;
    }
    return detailsFit(kind, x.details, y.details);
  } catch {
    return false; // a damaged record
  }
}

const byStart = (x: Entry, y: Entry): number => x.start - y.start || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
const lowHigh = (x: Uuid, y: Uuid): [Uuid, Uuid] => (x < y ? [x, y] : [y, x]);

function add<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** The `pair:` records that are true, by what they say (design 5.1). */
export function readAnswers(keys: Iterable<string>) {
  const two = new Set<string>(); // "lower:higher"
  const twoPairs: Array<[Uuid, Uuid]> = [];
  const gone = new Set<Uuid>();
  const keptFor = new Map<Uuid, Uuid[]>(); // removed -> kept
  const removedFor = new Map<Uuid, Uuid[]>(); // kept -> removed
  const originalOf = new Map<Uuid, Uuid>(); // copy -> original
  const copiesOf = new Map<Uuid, Uuid[]>();
  for (const key of keys) {
    const [, what, x, y] = key.split(':') as [string, string, Uuid, Uuid];
    if (what === 'gone') gone.add(x);
    else if (what === 'two') {
      two.add(`${x}:${y}`);
      twoPairs.push([x, y]);
    } else if (what === 'one') {
      add(keptFor, x, y);
      add(removedFor, y, x);
    } else if (what === 'back') {
      originalOf.set(y, x);
      add(copiesOf, x, y);
    }
  }
  /** The entry and what it was copied from, nearest first. */
  const roots = (id: Uuid): Uuid[] => {
    const out = [id];
    for (let next = originalOf.get(id); next !== undefined && !out.includes(next); next = originalOf.get(next)) out.push(next);
    return out;
  };
  /** Every copy of the entry, copies of copies included. */
  const copies = (id: Uuid): Uuid[] => {
    const out = new Set<Uuid>(copiesOf.get(id));
    for (const c of out) for (const d of copiesOf.get(c) ?? []) out.add(d);
    out.delete(id);
    return [...out];
  };
  return { two, twoPairs, gone, keptFor, removedFor, originalOf, roots, copies };
}

interface Candidate {
  ask: Ask;
  x: Shown;
  y: Shown | null;
  diff: number;
  key: string;
}
const candidate = (ask: Ask, x: Shown, y: Shown | null): Candidate => ({
  ask,
  x,
  y,
  diff: y ? Math.abs(x.entry.start - y.entry.start) : Number.MAX_SAFE_INTEGER,
  key: y ? lowHigh(x.entry.id, y.entry.id).join(':') : x.entry.id,
});

/** At most KEPT_MAX, taken in turn from each list. */
function takeInTurn(lists: Candidate[][]): Candidate[] {
  const out: Candidate[] = [];
  for (let i = 0; out.length < KEPT_MAX; i++) {
    let any = false;
    for (const list of lists) {
      const c = list[i];
      if (c === undefined) continue;
      any = true;
      if (out.length < KEPT_MAX) out.push(c);
    }
    if (!any) break;
  }
  return out;
}

/**
 * `entries`: deleted ones too. `answers`: the keys of the `pair:` records whose value is true.
 * Medicine first, then newest first.
 */
export function findQuestions(entries: readonly Shown[], answers: ReadonlySet<string>, opts: SearchOptions = {}): Question[] {
  const said = readAnswers(answers);
  const byId = new Map<Uuid, Shown>();
  const groups = new Map<string, Entry[]>();
  for (const s of entries) {
    const e = s.entry;
    const kind = kindKey(e);
    if (kind === null || e.running === 1) continue;
    byId.set(e.id, s);
    let group = kind;
    if (kind === 'medicine') {
      const name = (e.details as { medicineName?: unknown }).medicineName;
      if (typeof name !== 'string') continue;
      group = `medicine:${labelKey(name)}`;
    }
    add(groups, group, e);
  }

  // Only the entries of a question are validated in full (design 8).
  const checked = new Map<Uuid, boolean>();
  const valid = (e: Entry): boolean => {
    let ok = checked.get(e.id);
    if (ok === undefined) {
      try {
        ok = validateEntry(e, { now: LATEST_TIME_MS, mode: 'import' }).length === 0;
      } catch {
        ok = false;
      }
      checked.set(e.id, ok);
    }
    return ok;
  };
  const usable = (id: Uuid): Shown | null => {
    const s = byId.get(id);
    return s && valid(s.entry) ? s : null;
  };

  const covered = (x: Uuid, y: Uuid): boolean =>
    said.two.size > 0 && said.roots(x).some((a) => said.roots(y).some((b) => a !== b && said.two.has(lowHigh(a, b).join(':'))));
  const liveCopy = (id: Uuid): boolean => said.copies(id).some((c) => byId.get(c)?.entry.deleted === 0);
  /** A deleted copy: the question about its original stands for it. */
  const standsBack = (id: Uuid): boolean => {
    const original = said.originalOf.get(id);
    return original !== undefined && !said.gone.has(original);
  };
  /** `x` replaced an entry of the phone that logged `y` (design 2.4). */
  const matched = (x: Entry, y: Entry): boolean =>
    said.roots(x.id).some((r) => (said.removedFor.get(r) ?? []).some((id) => byId.get(id)?.entry.createdBy === y.createdBy));
  /** A live entry that a parent chose stands for both, and nobody disagreed. */
  const accounted = (x: Entry, y: Entry): boolean =>
    [x.id, y.id]
      .flatMap((id) => said.keptFor.get(id) ?? [])
      .flatMap((id) => [id, ...said.copies(id)])
      .some((id) => {
        const z = byId.get(id)?.entry;
        return z !== undefined && z.deleted === 0 && looksAlike(z, x) && looksAlike(z, y) && !covered(z.id, x.id) && !covered(z.id, y.id);
      });

  /** What to ask about two look-alikes, or nothing. */
  const askOf = (x: Entry, y: Entry): Ask | null => {
    if (x.deleted !== y.deleted) return null;
    const copies = said.originalOf.has(x.id) && said.originalOf.has(y.id);
    const otherPhone = x.createdBy !== y.createdBy;
    if (x.deleted === 0) {
      if (!(otherPhone || copies) || covered(x.id, y.id)) return null;
      if (WINDOW[kindKey(x)!] !== undefined && !copies && (matched(x, y) || matched(y, x))) return null;
      return 'twice';
    }
    if (!(otherPhone || copies || x.kind === 'medicine') || covered(x.id, y.id)) return null;
    if (said.gone.has(x.id) && said.gone.has(y.id)) return null;
    if (said.roots(x.id).includes(y.id) || said.roots(y.id).includes(x.id)) return null; // one entry and its copy
    if (liveCopy(x.id) || liveCopy(y.id) || standsBack(x.id) || standsBack(y.id) || accounted(x, y)) return null;
    return 'gone';
  };

  // Search: each entry against the 20 before it, newest first, so that what is kept past the bound is the newest.
  const medicine: Candidate[][] = [];
  const others: Candidate[][] = [];
  const near = new Map<Uuid, Uuid[]>();
  const remember = (x: Uuid, y: Uuid): void => {
    const list = near.get(x);
    if (!list) near.set(x, [y]);
    else if (list.length <= NEARBY_MAX + 2) list.push(y);
  };
  for (const [name, list] of groups) {
    list.sort(byStart);
    const limit = WINDOW[name.split(':')[0]!];
    const found: Candidate[] = [];
    (name.startsWith('medicine') ? medicine : others).push(found);
    for (let i = list.length - 1; i > 0; i--) {
      const x = list[i]!;
      for (let j = i - 1; j >= 0 && j >= i - BEFORE; j--) {
        const y = list[j]!;
        if (limit !== undefined && x.start - y.start > limit) break;
        opts.onCompare?.();
        if (!looksAlike(x, y)) continue;
        remember(x.id, y.id);
        remember(y.id, x.id);
        if (found.length >= KEPT_MAX) continue;
        const ask = askOf(x, y);
        if (ask !== null && valid(x) && valid(y)) found.push(candidate(ask, byId.get(x.id)!, byId.get(y.id)!));
      }
    }
  }
  const all = [...takeInTurn(medicine), ...takeInTurn(others)];

  // "Kept as two" and "replaced, but changed since" start from the records, alike or not.
  const deletedAsk = (id: Uuid): Shown | null => {
    const s = usable(id);
    return s && s.entry.deleted === 1 && !said.gone.has(id) && !liveCopy(id) && !standsBack(id) ? s : null;
  };
  for (const [p, q] of said.twoPairs) {
    for (const [id, other] of [[p, q], [q, p]] as const) {
      const x = deletedAsk(id);
      if (x) all.push(candidate('two', x, usable(other)));
    }
  }
  for (const [removed, kept] of said.keptFor) {
    const x = deletedAsk(removed);
    if (!x) continue;
    for (const id of kept) {
      const y = usable(id);
      if (y && !looksAlike(x.entry, y.entry)) all.push(candidate('changed', x, y));
    }
  }

  // One shown pair for each entry, the nearest first (design 2.3). "Kept as two" goes before "changed" for one pair.
  all.sort((p, q) => p.diff - q.diff || (p.key < q.key ? -1 : p.key > q.key ? 1 : 0) || (p.ask === 'two' ? -1 : q.ask === 'two' ? 1 : 0));
  const taken = new Set<Uuid>();
  const out: Question[] = [];
  for (const c of all) {
    if (taken.has(c.x.entry.id) || (c.y && taken.has(c.y.entry.id))) continue;
    const [a, b] = c.y && byStart(c.y.entry, c.x.entry) < 0 ? [c.y, c.x] : [c.x, c.y];
    taken.add(a.entry.id);
    if (b) taken.add(b.entry.id);
    const ids = b ? [a.entry.id, b.entry.id] : [a.entry.id];
    const own = new Set(ids.flatMap((id) => [...said.roots(id), ...said.copies(id)]));
    const nearby = [...new Set(ids.flatMap((id) => near.get(id) ?? []))]
      .filter((id) => !own.has(id))
      .flatMap((id) => usable(id)?.entry ?? [])
      .sort(byStart)
      .slice(0, NEARBY_MAX);
    const q: Question = { ask: c.ask, a, b, nearby };
    if (b && said.originalOf.has(a.entry.id) && said.originalOf.has(b.entry.id)) {
      q.copies = said.originalOf.get(a.entry.id) === said.originalOf.get(b.entry.id) ? 'same' : 'two';
    }
    out.push(q);
  }
  const newest = (q: Question) => Math.max(q.a.entry.start, q.b?.entry.start ?? 0);
  const rank = (q: Question) => (q.a.entry.kind === 'medicine' ? 0 : 1);
  return out.sort((p, q) => rank(p) - rank(q) || newest(q) - newest(p) || (p.a.entry.id < q.a.entry.id ? -1 : 1));
}
