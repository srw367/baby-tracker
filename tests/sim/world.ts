// The world of the simulation (docs/design/sync-and-server.md section 13): two phones with their own databases, the
// app's own repositories and sync engine, the real server, and a test that decides when anything happens. Nothing runs
// by itself: a request leaves only when the test delivers it, timers fire only when the test fires them, and every
// clock and id comes from the test, so a list of steps repeats a run exactly. Phone rows are written only by the app's
// code (a phone restore puts a copy of the whole database back). Made-up data only.
//
// Checked after every step: no unsent change is lost, revs never fall, `dirty` and `localSeq` are right, every `lost`
// and `beaten` version and every medicine a sync deleted is in a notice, and the server never brings a deleted record
// back or drops a change without listing it. Checked after a quiet end: finish(), among it that a question about a
// replaced version is shown on both phones or on neither (section 4.5).
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb';
import { migrateRecord } from '../../src/db/migrations';
import { openDb } from '../../src/db/open';
import { SCHEMA_VERSION } from '../../src/db/schema';
import type { AppDb } from '../../src/db/schema';
import { checkImportText } from '../../src/io/import-check';
import { buildExport } from '../../src/io/export-json';
import { createBackupRepository } from '../../src/repo/backup';
import type { Deps } from '../../src/repo/deps';
import { createEntryRepository } from '../../src/repo/entries';
import type { EntryRepository, UndoToken, WriteResult } from '../../src/repo/entries';
import { createSettingsRepository } from '../../src/repo/settings';
import type { SettingsRepository } from '../../src/repo/settings';
import { createSyncRepository, onUnsentWrite } from '../../src/repo/sync';
import type { SyncNotice, SyncRepository } from '../../src/repo/sync';
import { createSyncEngine } from '../../src/sync/engine';
import type { SyncEngine } from '../../src/sync/engine';
import { sendHome } from '../../src/sync/http';
import type { WireReply, WireRequest } from '../../src/sync/http';
import { checkSyncReply } from '../../src/sync/protocol';
import type { SyncReply, SyncRequest } from '../../src/sync/protocol';
import { Rng } from './rng';
import type { SimServer, StoredVersion } from './server';

export type Row = Record<string, unknown>;
export type Table = 'sharedSettings' | 'places' | 'entries';
export type Who = 0 | 1;
/** One step, as data: which action, and three numbers that pick among what is there when it runs. */
export type Op = [kind: string, a: number, b: number, c: number];

export const TABLES: readonly Table[] = ['sharedSettings', 'places', 'entries'];
const STORES = ['entries', 'places', 'sharedSettings', 'deviceMeta'] as const;
const MIN = 60_000;
const HOUR = 3_600_000;
/** Four days before a spring-forward night in New York (14 March 2027). */
export const START = Date.UTC(2027, 2, 10, 15, 0);
const ZONES = ['America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Kolkata'];
const PHONE_SKEWS = [-5 * HOUR, -HOUR, -10 * MIN, 0, 0, 0, 10 * MIN, HOUR, 5 * HOUR, 30 * HOUR];
const CODE_LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const PARENTS = ['Alex', 'Robin'];

export class Fault extends Error {
  constructor(
    readonly kind: string,
    message: string,
  ) {
    super(`${kind}: ${message}`);
  }
}

// ---- Comparing records --------------------------------------------------------

export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (typeof v !== 'object' || v === null) return JSON.stringify(v) ?? 'null';
  const rec = v as Row;
  return `{${Object.keys(rec)
    .filter((k) => rec[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(rec[k])}`)
    .join(',')}}`;
}

const omit = (r: Row, names: readonly string[]): Row => Object.fromEntries(Object.entries(r).filter(([k]) => !names.includes(k)));
const NOT_VALUES = ['rev', 'dirty', 'localSeq', 'doseHistoryConfirmed', 'schemaVersion', 'updatedAt', 'deleted'];
/** As a phone tells two listed versions apart: everything but what only the phone or the server keeps. */
const listedAs = (r: Row): string => stable(omit(asRead('entries', r), ['rev', 'dirty', 'localSeq', 'doseHistoryConfirmed', 'schemaVersion']));
/** What a parent sees of a record: without what only the phone or the server keeps, and without the deleted flag. */
export const vals = (r: Row): string => stable(omit(r, NOT_VALUES));
const isDel = (r: Row | undefined): boolean => r?.deleted === 1;
/** The id of the `pair:gone:` record about the version `rev` of entry `id` (4.5), as the design says. */
const nameOf = (id: string, rev: number): string => id.slice(0, 24) + rev.toString(16).padStart(12, '0');
export const idOf = (table: Table, r: Row): string => String(table === 'sharedSettings' ? r.key : r.id);
export const keyOf = (table: Table, r: Row): string => `${table}|${idOf(table, r)}`;
const untouched = (key: string, r: Row): boolean => (key === 'places|home' || key === 'sharedSettings|homeZone') && r.rev === null && r.localSeq === 1;

/** A stored server record as this app reads it (an older version is migrated first). */
function asRead(table: Table, record: Row): Row {
  const version = record.schemaVersion;
  if (typeof version !== 'number' || version >= SCHEMA_VERSION) return record;
  return migrateRecord(omit(record, ['rev', 'dirty', 'localSeq', 'doseHistoryConfirmed']), table, version) as Row;
}

/** A row as joining another server leaves it (section 5.3): a rev above 1,500,000,000,000 has that much taken off. */
const moved = (r: Row): Row => (typeof r.rev === 'number' && r.rev > 1_500_000_000_000 ? { ...r, rev: r.rev - 1_500_000_000_000 } : r);

// ---- A disk that fills up -----------------------------------------------------

const disk = { failAt: 0 };
for (const method of ['put', 'add'] as const) {
  const proto = IDBObjectStore.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  const real = proto[method]!;
  proto[method] = function (this: unknown, ...args: unknown[]) {
    if (disk.failAt > 0 && --disk.failAt === 0) throw new DOMException('made-up: storage full', 'QuotaExceededError');
    return real.apply(this, args);
  };
}

// ---- Shapes -------------------------------------------------------------------

/** One parent's write of one record. `parents` are the writes its content was made from. */
export interface Edit {
  /** Made on a phone that was wiped afterwards. */
  orphanable?: boolean;
  n: number;
  /** How much the servers had taken when the parent made it. */
  at: number;
  by: string;
  key: string;
  vals: string;
  deleted: boolean;
  parents: Edit[];
  children: Edit[];
  excused?: string;
  what: string;
}

interface Timer {
  ms: number;
  run: () => void;
  done: boolean;
}

interface Tab {
  engine: SyncEngine;
  timers: Timer[];
}

export interface Phone {
  name: string;
  factory: IDBFactory;
  db: AppDb;
  deps: Deps;
  entries: EntryRepository;
  settings: SettingsRepository;
  sync: SyncRepository;
  tabs: Tab[];
  offline: boolean;
  skew: number;
  zone: string;
  undo?: UndoToken;
  /** The Undo of this phone's last answer to a notice, and the questions that answer was about (4.5). */
  answerUndo?: { run: () => Promise<void>; about: string[] };
  /** What this phone's parent did last with each question, as far as what is on the phone goes: gone with a wipe. */
  did: Map<string, 'answered' | 'took back'>;
  /** `did` as it was when the snapshot was made. */
  snapshotDid?: Map<string, 'answered' | 'took back'>;
  /** Its list of notices was full at some time, so a question may have been pushed out (4.3). */
  listWasFull: boolean;
  /** The last reply it applied stopped with `update-app`. */
  updateStop: boolean;
  snapshot?: Record<string, Row[]>;
  /** How often this phone's parent has taken back an answer to each question. */
  takenBack: Map<string, number>;
  /** The questions the snapshot holds as answered, each with `takenBack` as it then was. */
  snapshotAnswered?: [string, number][];
  /** Questions its storage holds as answered although its parent has taken the answer back since (4.5). */
  answeredStill: Set<string>;
  /** Rows the phone still has to offer before it may fetch, after `lost-changes` or a new server (section 5.3). */
  owed: Set<string>;
  /** Every phone number this phone has sent under. */
  numbers: Set<string>;
  /** It has a real reason for a new number (3.3): restored, connected again, a restored server, 500 request ids. */
  real: boolean;
  /** What this phone's parent was ever told, as values. Survives a wipe: it was told. */
  told: Set<string>;
  settingsTold: Set<string>;
}

export interface Flight {
  id: number;
  phone: Phone;
  wire: WireRequest;
  /** The reply, when the server has answered and the phone has not heard yet. */
  reply?: WireReply;
  resolve: (r: WireReply) => void;
  reject: (e: Error) => void;
}

interface Model {
  server: string;
  byKey: Map<string, StoredVersion[]>;
  last: number;
  count: number;
}

export interface Stats {
  steps: number;
  requests: number;
  versions: number;
  refusedByApp: number;
  did: Record<string, number>;
  reached: Record<string, number>;
}

export class World {
  readonly rng: Rng;
  t = START;
  serverSkew = 0;
  readonly phones: Phone[] = [];
  flights: Flight[] = [];
  private late: WireRequest[] = [];
  private nextFlight = 0;
  private busy = 0;
  private model: Model = { server: '', byKey: new Map(), last: 0, count: 0 };
  private dbName = '';
  private dbNo = 0;
  /** Every version any server ever held, by rev; and every `key + values`, with when a server last took them. */
  private readonly revs = new Map<number, { key: string; record: Row }[]>();
  private readonly history = new Map<string, number>();
  private taken = 0;
  readonly edits: Edit[] = [];
  private readonly byKey = new Map<string, Edit[]>();
  /** Settings and places a first sync or an offer did not take (row 7 of section 4.1): their notice names no values. */
  private readonly keptSilently = new Set<string>();
  private snapshots: { name: string; db: string }[] = [];
  private readonly files: string[] = [];
  private readonly labels = new Map<string, string>();
  readonly trace: string[] = [];
  private fault: Fault | null = null;
  private written = new Map<Phone, Set<string>>();
  /** Keys written while a reply was being applied: what is read before and after it does not tell what it did. */
  private raced = new Set<string>();
  private lost = new Set<Phone>();
  /** Phones that joined another server in this step: their revs were moved down (5.3). */
  private joined = new Set<Phone>();
  private full = false;
  /** Set when something happened that only the daily check of 3.4 puts right: a row refused for lack of room, or lost. */
  private needsDailyCheck = false;
  /** Per phone number, the last request the server accepted (3.3); forgotten when the database changes. */
  private readonly accepted = new Map<string, string>();
  private crashArmed = false;
  /** A record of a newer app is on the server: the phones can't become equal until they update. */
  private newerKeys = new Set<string>();
  /** Records a phone can only keep as they came. */
  private asCame = new Set<string>();
  private token = 0;
  private expectFailure = false;
  readonly stats: Stats = { steps: 0, requests: 0, versions: 0, refusedByApp: 0, did: {}, reached: {} };
  private readonly uuidSpy: () => void;

  constructor(
    readonly server: SimServer,
    readonly seed: number,
  ) {
    this.rng = new Rng(seed ^ 0x5eed);
    // The app's seeded rows (openDb) use these two directly.
    const uuid = crypto.randomUUID.bind(crypto);
    const now = Date.now;
    crypto.randomUUID = () => this.rng.uuid() as `${string}-${string}-${string}-${string}-${string}`;
    Date.now = () => this.t;
    this.uuidSpy = () => {
      crypto.randomUUID = uuid;
      Date.now = now;
    };
  }

  // ---- Start and end ----------------------------------------------------------

  async setup(): Promise<void> {
    await this.newDatabase();
    for (const name of ['iphone', 'android']) {
      const p = this.blankPhone(name);
      this.phones.push(p);
      await this.boot(p);
    }
  }

  async close(): Promise<void> {
    for (const p of this.phones) this.shut(p);
    this.flights = [];
    disk.failAt = 0;
    this.uuidSpy();
    if (this.crashArmed && (await this.server.dead())) await this.server.respawn();
    await this.server.control('limits', {});
    for (let i = 1; i <= this.dbNo; i++) await this.server.control('drop', { name: `w${this.seed}-${i}` }).catch(() => {});
  }

  private blankPhone(name: string): Phone {
    return {
      name,
      factory: new IDBFactory(),
      tabs: [],
      offline: false,
      skew: 0,
      zone: ZONES[0]!,
      owed: new Set(),
      numbers: new Set(),
      real: false,
      told: new Set(),
      settingsTold: new Set(),
      did: new Map(),
      takenBack: new Map(),
      answeredStill: new Set(),
      listWasFull: false,
      updateStop: false,
    } as unknown as Phone;
  }

  /** The app opened: database, repositories, two tabs' engines, wired as src/home.ts does. */
  async boot(p: Phone): Promise<void> {
    p.db = await openDb({ name: 'sim', indexedDB: p.factory, IDBKeyRange });
    const deviceId = (await p.db.deviceMeta.get('deviceId'))!.value as string;
    p.deps = { now: () => this.t + p.skew, zone: () => p.zone, uuid: () => this.rng.uuid(), deviceId };
    p.entries = createEntryRepository(p.db, p.deps);
    p.settings = createSettingsRepository(p.db, p.deps);
    p.sync = this.watched(p, createSyncRepository(p.db, p.deps));
    p.undo = undefined;
    p.answerUndo = undefined;
    p.tabs = [this.tab(p), this.tab(p)];
    const tabs = p.tabs;
    onUnsentWrite(p.db, () => tabs.forEach((t) => t.engine.saved()));
  }

  private tab(p: Phone): Tab {
    const timers: Timer[] = [];
    const engine = createSyncEngine({
      repo: p.sync,
      send: (wire) => {
        if (p.offline) return Promise.reject(new Error('offline'));
        if (wire.call === 'pair') return this.deliver(wire);
        return new Promise((resolve, reject) => this.flights.push({ id: ++this.nextFlight, phone: p, wire, resolve, reject }));
      },
      now: () => this.t + p.skew,
      after: (ms, run) => {
        const timer: Timer = { ms, run, done: false };
        timers.push(timer);
        return () => {
          timer.done = true;
        };
      },
      appVersion: '0.3.0',
      deviceId: p.deps.deviceId,
    });
    return { engine, timers };
  }

  /** The app closed. Requests under way are never heard of again; some still reach the server. */
  private shut(p: Phone): void {
    for (const t of p.tabs) t.engine.stop();
    for (const f of this.flights.filter((x) => x.phone === p)) if (!f.reply && this.rng.chance(0.5)) this.late.push(f.wire);
    this.flights = this.flights.filter((x) => x.phone !== p);
    p.db?.close();
  }

  private watched(p: Phone, repo: SyncRepository): SyncRepository {
    const guard = <T>(what: string, run: () => Promise<T>): Promise<T> => {
      this.busy++;
      return run()
        .catch((e: unknown) => {
          if (e instanceof Fault) this.note(e);
          else if (!this.expectFailure) this.note(new Fault('repo-throws', `${p.name}: ${what} threw ${String(e)}`));
          throw e;
        })
        .finally(() => this.busy--);
    };
    return {
      state: () => guard('state', () => repo.state()),
      connect: (pair, opts) => guard('connect', () => repo.connect(pair, opts)),
      prepare: (o) => guard('prepare', () => this.checkedPrepare(p, repo, o)),
      apply: (sent, reply) => guard('apply', () => this.checkedApply(p, repo, sent, reply)),
      newNumber: (sent) => guard('newNumber', () => repo.newNumber(sent)),
      halt: (sent, reason) => guard('halt', () => repo.halt(sent, reason)),
      counts: () => guard('counts', () => repo.counts()),
      waiting: () => guard('waiting', () => repo.waiting()),
      disconnect: () => guard('disconnect', () => repo.disconnect()),
      samePhoneFacts: () => repo.samePhoneFacts(),
      takeDeviceId: (id) => repo.takeDeviceId(id),
      takeDeviceIdWithin: (id) => repo.takeDeviceIdWithin(id),
      notices: () => guard('notices', () => repo.notices()),
      newDeviceId: () => repo.newDeviceId(),
      answer: (k, a, v) => repo.answer(k, a, v),
    };
  }

  /** Every row the server has had is offered before anything is fetched from it (5.3, step 4). */
  private async checkedPrepare(p: Phone, repo: SyncRepository, o: Parameters<SyncRepository['prepare']>[0]) {
    const sent = await repo.prepare(o);
    if (sent) p.numbers.add(sent.request.phoneNo);
    if (!sent || p.owed.size === 0) return sent;
    for (const i of sent.request.push) p.owed.delete(keyOf(i.table, i.record));
    if (sent.request.pull) {
      const rows = await this.rows(p);
      const skipped = new Set((o.skip ?? []).map((k) => `${k.table}|${k.id}`));
      const missed = [...p.owed].filter((k) => rows.get(k)?.dirty === 0 && !skipped.has(k));
      if (missed.length)
        this.note(new Fault('offers', `${p.name} fetches from a server that may lack ${missed.length} of its rows before offering them`));
      p.owed.clear();
    }
    return sent;
  }

  /** As after `lost-changes`: everything the phone has from a server is to be offered. */
  private async owe(p: Phone): Promise<void> {
    p.owed = new Set([...(await this.rows(p))].filter(([k, r]) => typeof r.rev === 'number' && !this.asCame.has(k)).map(([k]) => k));
  }

  /** Check 4 of section 13, at the moment a reply is applied. */
  private async checkedApply(p: Phone, repo: SyncRepository, sent: Parameters<SyncRepository['apply']>[0], reply: SyncReply) {
    const before = await this.rows(p);
    const applied = await repo.apply(sent, reply);
    if (applied) p.updateStop = applied.stop === 'update-app';
    if (applied?.stop === 'lost-changes') await this.owe(p);
    if (!applied || applied.stop === 'lost-changes') return applied;
    // The rows first: the other tab may be applying its own reply, and a deletion it stores is named in the same write.
    const after = await this.rows(p);
    const notices = await repo.notices();
    for (const n of notices) {
      if (n.other) p.told.add(vals(n.other));
      if (n.type === 'setting') p.settingsTold.add(n.id);
    }
    // A question about a replaced version is listed and may be hidden (4.5): "in a notice" goes by the stored list.
    const kept = ((await p.db.deviceMeta.get('syncNotices'))?.value as { list: { other: Row | null }[] } | undefined)?.list ?? [];
    const listed = new Set(kept.flatMap((n) => (n.other ? [vals(asRead('entries', n.other))] : [])));
    const inNotice = (r: Row) => p.told.has(vals(asRead('entries', r))) || listed.has(vals(asRead('entries', r)));
    const listFull = kept.length >= 50;
    p.listWasFull ||= listFull;
    for (const r of reply.results) {
      const row = after.get(`${r.table}|${r.id}`);
      // A row that was gone when the reply came (lost by something that is not the app) got no result applied to it.
      if (row && before.has(`${r.table}|${r.id}`) && (row.localSeq as number) < r.seq)
        this.note(new Fault('localSeq', `${p.name}: the edit number of ${this.label(r.id)} is below one the server already has`));
    }
    const differs = (row: Row | undefined, other: Row) => !row || vals(asRead('entries', row)) !== vals(asRead('entries', other));
    for (const b of reply.beaten) {
      if (b.table !== 'entries') continue;
      const row = after.get(`entries|${b.id}`);
      if (this.raced.has(`entries|${b.id}`)) continue;
      if (differs(row, b.record) && !inNotice(b.record) && !listFull)
        this.note(new Fault('notice', `${p.name}: a beaten version of ${this.label(b.id)} is in no notice`));
    }
    reply.results.forEach((r, i) => {
      if (!r.lost || r.table !== 'entries' || this.raced.has(`entries|${r.id}`)) return;
      const item = sent.request.push[i]!;
      if (item.offer && item.base === 1) return; // a deletion alone (3.2): the row's values are no one's edit
      const was = before.get(`entries|${r.id}`);
      if (was?.localSeq !== item.seq) return; // changed meanwhile: it is sent again and decided again
      if (differs(after.get(`entries|${r.id}`), r.lost) && !inNotice(r.lost) && !listFull)
        this.note(new Fault('notice', `${p.name}: a change of ${this.label(r.id)} that was not taken is in no notice`));
    });
    reply.results.forEach((r, i) => {
      if (r.table !== 'entries') return;
      const key = `entries|${r.id}`;
      const was = before.get(key);
      const is = after.get(key);
      const server = this.current(key);
      if (!was || !is || !server || was.dirty !== 1 || was.localSeq !== sent.request.push[i]!.seq) return;
      if (!differs(is, was) && isDel(is) === isDel(was)) return;
      // "The one made last wins" (D-04): a phone's later change never gives way to an earlier one of its own.
      if (!p.numbers.has(server.phoneNo) || server.seq >= (was.localSeq as number)) return;
      if (this.raced.has(key)) return;
      // Allowed only after a real new number, or where the entry is deleted anyway, and then it is listed (3.3, 13).
      const listed = p.told.has(vals(asRead('entries', was)));
      if (listed && ((p.real && server.phoneNo !== sent.request.phoneNo) || isDel(server.record))) return;
      const how = server.phoneNo === sent.request.phoneNo ? 'under the same phone number' : 'sent under its number before this one';
      const said = listed ? 'listed' : 'in no notice';
      this.note(new Fault('own-older', `${p.name}: a later change of ${this.label(r.id)} (${said}) gave way to an earlier one of the same phone, ${how}`));
    });
    for (const [key, row] of before) {
      if (!key.startsWith('entries|') || row.kind !== 'medicine' || isDel(row) || !isDel(after.get(key))) continue;
      if (this.written.get(p)?.has(key)) continue;
      if (!notices.some((n) => n.type === 'deleted' && n.id === row.id) && !p.told.has(vals(row)))
        this.note(new Fault('notice', `${p.name}: a sync deleted medicine ${this.label(String(row.id))} and did not name it`));
    }
    return applied;
  }

  // ---- Reading, and telling what happened -------------------------------------

  note(f: Fault): void {
    this.fault ??= f;
  }

  /** Throws what the checks on the way have found. */
  verify(): void {
    this.throwFault();
  }

  private throwFault(): void {
    if (this.fault) throw this.fault;
  }

  async rows(p: Phone): Promise<Map<string, Row>> {
    const out = new Map<string, Row>();
    for (const table of TABLES) for (const r of (await p.db.table(table).toArray()) as Row[]) out.set(keyOf(table, r), r);
    return out;
  }

  label(id: string): string {
    let l = this.labels.get(id);
    if (!l) this.labels.set(id, (l = `#${this.labels.size + 1}`));
    return l;
  }

  private log(text: string): void {
    this.trace.push(`${String(this.stats.steps).padStart(3)} ${text}`);
  }

  async settle(): Promise<void> {
    for (let quiet = 0; quiet < 2; ) {
      await new Promise((r) => setImmediate(r));
      quiet = this.busy === 0 ? quiet + 1 : 0;
    }
  }

  // ---- The server -------------------------------------------------------------

  private serverNow(): number {
    return this.t + this.serverSkew;
  }

  /** Another database answers at the same address. */
  async use(name: string): Promise<void> {
    this.dbName = name;
    await this.server.control('use', { name });
    await this.reload();
  }

  get database(): string {
    return this.dbName;
  }

  async newDatabase(): Promise<string> {
    this.dbName = `w${this.seed}-${++this.dbNo}`;
    await this.server.control('new', { name: this.dbName, server: this.rng.uuid() });
    await this.reload();
    return this.dbName;
  }

  /** A new process serves the same database again. */
  private async restartServer(): Promise<void> {
    await this.server.respawn();
    await this.server.control('use', { name: this.dbName });
  }

  private dump(after: number) {
    return this.server.control<{ server: string; counter: number; versions: StoredVersion[] }>('dump', { after });
  }

  private async reload(): Promise<void> {
    this.accepted.clear();
    this.model = { server: '', byKey: new Map(), last: 0, count: 0 };
    await this.readNew(true);
  }

  private async readNew(fresh = false): Promise<StoredVersion[]> {
    const d = await this.dump(this.model.last);
    this.model.server = d.server;
    for (const v of d.versions) {
      const key = `${v.table}|${v.id}`;
      const list = this.model.byKey.get(key) ?? [];
      const prior = list.at(-1);
      if (prior && isDel(prior.record) && !isDel(v.record))
        this.note(new Fault('brought-back', `the server stored ${this.label(v.id)} live after it was deleted`));
      list.push(v);
      this.model.byKey.set(key, list);
      this.model.last = v.rev;
      this.model.count++;
      if (!fresh) this.stats.versions++;
      const read = asRead(v.table, v.record);
      const at = this.revs.get(v.rev) ?? [];
      at.push({ key, record: read });
      this.revs.set(v.rev, at);
      for (const said of [`${key}\n${vals(read)}`, ...(isDel(read) ? [`${key}\ndeleted`] : [])])
        if (!fresh || !this.history.has(said)) this.history.set(said, ++this.taken);
    }
    return d.versions;
  }

  current(key: string): StoredVersion | undefined {
    return this.model.byKey.get(key)?.at(-1);
  }

  private serverHas(key: string, values: string): boolean {
    return (this.model.byKey.get(key) ?? []).some((v) => vals(asRead(v.table, v.record)) === values);
  }

  /** A request reaches the server, over HTTP through the app's own `sendHome`. */
  async deliver(wire: WireRequest): Promise<WireReply> {
    this.server.clock.now = this.serverNow();
    const last = this.model.last;
    const before = new Map<string, StoredVersion[]>();
    const request = wire.call === 'sync' ? (JSON.parse(wire.body) as SyncRequest) : null;
    for (const i of request?.push ?? []) {
      const key = keyOf(i.table, i.record);
      before.set(key, [...(this.model.byKey.get(key) ?? [])]);
    }
    this.stats.requests++;
    let reply: WireReply;
    try {
      reply = await sendHome(wire);
    } catch (e) {
      if (!this.crashArmed || !(await this.server.dead())) throw this.fault ?? new Fault('server', 'no answer from a running server');
      await this.restartServer();
      this.crashArmed = false;
      await this.server.control('limits', {});
      this.full = false;
      await this.reload();
      this.log('      the server died before its commit and was started again');
      if (this.model.last > last) this.note(new Fault('atomic', 'part of a request was stored although the server died before its commit'));
      throw e;
    }
    await this.readNew();
    if (request) this.checkReply(request, reply, before);
    return reply;
  }

  /** What the server did with each sent record (section 4.1), seen from outside. */
  private checkReply(request: SyncRequest, wire: WireReply, before: Map<string, StoredVersion[]>): void {
    const code = (wire.body as { code?: string } | null)?.code;
    if (wire.status === 200) {
      const last = this.accepted.get(request.phoneNo);
      if (last !== undefined && !request.requestIds.includes(last))
        this.note(new Fault('late', 'the server accepted a request that was made before the last one it had accepted'));
      this.accepted.set(request.phoneNo, request.requestIds.at(-1)!);
    }
    // What the run reached, printed by the long mode.
    const reached = (what: string, n = 1) => n > 0 && (this.stats.reached[what] = (this.stats.reached[what] ?? 0) + n);
    if (request.requestIds.length >= 499) reached('500 request ids');
    reached('200 items in a request', request.push.length === 200 ? 1 : 0);
    reached('offers', request.push.filter((i) => i.offer).length);
    if (wire.status !== 200) reached(`${wire.status} ${code}`);
    else {
      const body = wire.body as SyncReply;
      if (body.stop) reached(body.stop);
      reached('a page with more to fetch', body.more ? 1 : 0);
      reached('beaten', body.beaten.length);
      for (const r of body.results) reached(r.outcome === 'refused' ? `refused ${r.code}` : r.outcome);
      reached('lost', body.results.filter((r) => r.lost).length);
    }
    if (wire.status !== 200) {
      const expected = ['401 not-connected', '409 other-server', '409 new-number'];
      if (!expected.includes(`${wire.status} ${code}`)) this.note(new Fault('server', `a request of the app was answered ${wire.status} ${code}`));
      return;
    }
    const reply = checkSyncReply(wire.body, request);
    if (!reply) {
      return void this.note(new Fault('bad-reply', 'the app cannot apply what the server answered'));
    }
    if (reply.stop === 'lost-changes') return;
    request.push.forEach((item, i) => {
      const r = reply.results[i]!;
      const key = keyOf(item.table, item.record);
      const name = `${item.table} ${this.label(r.id)}`;
      if (r.outcome === 'refused') {
        if (r.code === 'full' && this.full) return void (this.needsDailyCheck = true);
        if (r.code === 'newer-stored' && this.newerKeys.has(key)) return;
        return this.note(new Fault('refused', `the server refused ${name} of this app with "${r.code}"`));
      }
      const now = this.current(key);
      const sent = vals(asRead(item.table, item.record as Row));
      if (!now) return this.note(new Fault('server', `${name} was answered "${r.outcome}" and the server has no version of it`));
      const prior = before.get(key) ?? [];
      // As in 4.1: a `base` the server has no version for proves nothing.
      const baseKnown = prior.some((v) => v.rev === item.base);
      const unseen = prior.filter((v) => !baseKnown || v.rev > item.base!);
      if (r.outcome === 'stored' && !item.offer) {
        // "A repeat can't duplicate or undo anything" (3.3).
        if (unseen.some((v) => v.phoneNo === request.phoneNo && v.seq >= item.seq))
          this.note(new Fault('repeat', `an edit of ${name} that the server had was stored again`));
        // An old copy doesn't restart a stopped timer (4.1, row 10; F-04). The phone's own Stop it may undo (row 6).
        const stop = prior.at(-1);
        const runs = now.record.running === 1 && now.record.deleted !== 1;
        if (stop && stop.record.running === 0 && stop.phoneNo !== request.phoneNo && runs && unseen.some((v) => v.phoneNo !== request.phoneNo))
          this.note(new Fault('restarted', `a phone that had not seen the Stop made ${name} run again`));
      }
      if (item.record.deleted === 1 && now.record.deleted !== 1)
        this.note(new Fault('deletion', `a deletion of ${name} did not delete it (${r.outcome})`));
      if ((r.outcome === 'stored' || r.outcome === 'same') && vals(asRead(item.table, now.record)) !== sent)
        this.note(new Fault('server', `${name} was answered "${r.outcome}" and the current version differs`));
      if (r.outcome === 'kept' || r.outcome === 'merged') {
        if (!r.lost && !this.serverHas(key, sent))
          this.note(new Fault('dropped', `the server did not take a change of ${name}, has no version with it and did not list it`));
        if (r.lost && item.table !== 'entries' && (item.base === null || item.offer)) this.keptSilently.add(`${key}\n${sent}`);
      }
    });
  }

  // ---- Edits ------------------------------------------------------------------

  private record(by: string, key: string, after: Row, before: Row | undefined, what: string): void {
    const list = this.byKey.get(key) ?? [];
    let parents: Edit[] = [];
    if (before) {
      const v = vals(before);
      parents = list.filter((e) => e.vals === v && e.deleted === isDel(before));
      if (parents.length === 0) parents = list.filter((e) => e.vals === v);
    }
    const edit: Edit = { n: this.edits.length, at: this.taken, by, key, vals: vals(after), deleted: isDel(after), parents, children: [], what };
    for (const p of parents) p.children.push(edit);
    list.push(edit);
    this.byKey.set(key, list);
    this.edits.push(edit);
  }

  /** A parent's action on a phone: what it changed becomes edits. A refusal by the app is a fine answer. */
  async parent(p: Phone, what: string, act: () => Promise<unknown>, imported = false): Promise<void> {
    const before = await this.rows(p);
    let refused = '';
    try {
      await act();
    } catch (e) {
      const name = (e as Error).name;
      if (!['ConflictError', 'ValidationError', 'NotFoundError', 'ConstraintError'].includes(name))
        this.note(new Fault('repo-throws', `${p.name}: ${what} threw ${String(e)}`));
      refused = ` -> refused: ${(e as Error).message.slice(0, 80)}`;
      this.stats.refusedByApp++;
    }
    const after = await this.rows(p);
    const written = this.written.get(p) ?? new Set<string>();
    this.written.set(p, written);
    const changed: string[] = [];
    for (const [key, row] of after) {
      const was = before.get(key);
      if (was && stable(was) === stable(row)) continue;
      written.add(key);
      changed.push(this.label(idOf(key.split('|')[0] as Table, row)));
      if (row.dirty !== 1) this.note(new Fault('dirty', `${p.name}: after "${what}" ${key} is not marked unsent`));
      if (was && vals(was) === vals(row) && isDel(was) === isDel(row)) continue;
      // An import of content that some edit already holds is that edit again, not a new one. Another phone's Home and
      // home zone as seeded are no parent's edit either: no phone sends them.
      const known = (this.byKey.get(key) ?? []).some((e) => e.vals === vals(row) && e.deleted === isDel(row));
      if (imported && !known && (key === 'places|home' || key === 'sharedSettings|homeZone')) continue;
      if (imported && !was && known) continue;
      this.record(p.name, key, row, was, what);
    }
    for (const key of before.keys()) if (!after.has(key)) this.note(new Fault('removed', `${p.name}: "${what}" removed ${key}`));
    this.log(`${p.name}: ${what}${changed.length ? ` (${changed.slice(0, 5).join(' ')}${changed.length > 5 ? ' ...' : ''})` : ''}${refused}`);
  }

  private heldBy(p: Phone, rows: Map<string, Row>, e: Edit): boolean {
    const row = rows.get(e.key);
    return !!row && (e.deleted ? isDel(row) : vals(row) === e.vals && !isDel(row));
  }

  /** After something was lost for good (section 13, check 2): the edits that no phone, server or notice holds. */
  /** What a phone holds that no server has: lost with the phone, even if the server once held the same values. */
  private async unsent(p: Phone): Promise<Set<string>> {
    return new Set([...(await this.rows(p))].filter(([, r]) => r.dirty === 1).map(([k, r]) => `${k}\n${isDel(r)}\n${vals(r)}`));
  }

  async excuse(reason: string, of?: Phone, unsent = new Set<string>()): Promise<void> {
    // Everything a wiped phone had done may be gone with it, also later, when the last other holder is wiped too.
    if (of) for (const e of this.edits) if (e.by === of.name) e.orphanable = true;
    const rows = await Promise.all(this.phones.map((p) => this.rows(p)));
    const waits = new Set([...unsent].map((u) => u.slice(0, u.indexOf('\n'))));
    for (const e of this.edits) {
      if (e.excused || (of && !e.orphanable)) continue;
      // A default as seeded holds nobody's choice.
      const held = this.phones.some((p, i) => this.heldBy(p, rows[i]!, e) && !untouched(e.key, rows[i]!.get(e.key)!));
      // A server restore loses what is only in its newer versions; a lost phone loses what no server ever had.
      // Never sent: the row still waited when the phone was lost, and no server has taken these values since the edit
      // was made. (An Undo has the values of an older version, which says nothing about whether it was sent.)
      const said = e.deleted ? `${e.key}\ndeleted` : `${e.key}\n${e.vals}`;
      const neverSent = waits.has(e.key) && (this.history.get(said) ?? 0) <= e.at;
      // Only the server as it is now: versions of an abandoned one (restored over, replaced) are not held anywhere.
      const onServer = (this.model.byKey.get(e.key) ?? []).some((v) => (e.deleted ? isDel(v.record) : vals(asRead(v.table, v.record)) === e.vals));
      const stored = onServer && (!of || (!unsent.has(`${e.key}\n${e.deleted}\n${e.vals}`) && !neverSent));
      // A notice shows values, not a deletion, which changes none.
      const told = !e.deleted && this.phones.some((p) => p.told.has(e.vals));
      if (!held && !stored && !told) e.excused = reason;
    }
  }

  // ---- One step ---------------------------------------------------------------

  async step(op: Op): Promise<void> {
    const [kind, a, b, c] = op;
    this.stats.steps++;
    this.stats.did[kind] = (this.stats.did[kind] ?? 0) + 1;
    this.t += 1 + ((a * 31 + b) % (4 * MIN));
    const before = [] as Map<string, Row>[];
    for (const p of this.phones) before.push(await this.rows(p));
    this.written = new Map();
    this.raced = new Set();
    this.lost = new Set();
    this.joined = new Set();
    await this.act(kind, a, b, c);
    await this.settle();
    await this.checkStep(before);
    this.throwFault();
  }

  private async checkStep(before: Map<string, Row>[]): Promise<void> {
    for (const [i, p] of this.phones.entries()) {
      if (this.lost.has(p)) continue;
      const after = await this.rows(p);
      const written = this.written.get(p);
      for (const [key, old] of before[i]!) {
        const row = after.get(key);
        // Joining moved the old server's revs; connect() has checked that it did that and nothing else.
        const was = this.joined.has(p) ? moved(old) : old;
        if (!row) {
          this.note(new Fault('removed', `${p.name}: ${key} is gone from the phone`));
          continue;
        }
        if (written?.has(key)) continue;
        const name = `${key.split('|')[0]} ${this.label(idOf(key.split('|')[0] as Table, row))}`;
        const same = vals(row) === vals(was) && isDel(row) === isDel(was);
        if (was.dirty === 1 && !untouched(key, was) && !same) {
          if (isDel(was) && !isDel(row)) this.note(new Fault('brought-back', `${p.name}: an unsent deletion of ${name} is live again`));
          const kept =
            vals(row) === vals(was) ||
            this.history.has(`${key}\n${vals(was)}`) ||
            p.told.has(vals(was)) ||
            this.keptSilently.has(`${key}\n${vals(was)}`);
          if (!kept) this.note(new Fault('unsent-lost', `${p.name}: an unsent change of ${name} is gone: no server has it and no notice lists it`));
        }
        const rev = was.rev as number | null;
        if (rev !== null && rev !== undefined && (row.rev === null || (row.rev as number) < rev)) {
          const held = this.model.byKey.get(key) ?? [];
          if (held.some((v) => v.rev === rev))
            this.note(new Fault('rev-fell', `${p.name}: the rev of ${name} fell from ${rev} to ${String(row.rev)}`));
        }
        if ((row.localSeq as number) < (was.localSeq as number))
          this.note(new Fault('localSeq', `${p.name}: the edit number of ${name} fell`));
      }
      for (const [key, row] of after) {
        const old = before[i]!.get(key);
        const was = old && this.joined.has(p) ? moved(old) : old;
        if (row.dirty !== 0 || (was && stable(was) === stable(row))) continue;
        const name = `${key.split('|')[0]} ${this.label(idOf(key.split('|')[0] as Table, row))}`;
        const at = typeof row.rev === 'number' ? (this.revs.get(row.rev) ?? []) : [];
        const matches = at.some(
          (v) => v.key === key && (this.asCame.has(key) || (vals(v.record) === vals(row) && isDel(v.record) === isDel(row) && v.record.updatedAt === row.updatedAt)),
        );
        if (!matches) this.note(new Fault('dirty', `${p.name}: ${name} is marked sent, and no server ever held it with rev ${String(row.rev)}`));
      }
    }
  }

  private async act(kind: string, a: number, b: number, c: number): Promise<void> {
    const p = this.phones[a % 2]!;
    const now = p.deps.now();
    const tok = () => `note ${++this.token}`;
    const pick = <T>(list: T[]): T | undefined => list[b % Math.max(1, list.length)];
    const entries = async (filter: (r: Row) => boolean = () => true): Promise<Row[]> => {
      const all = ((await p.db.entries.toArray()) as unknown as Row[]).filter((r) => !isDel(r) && filter(r));
      // Half of the time, one that is in a request under way (edited, stopped or deleted while it is).
      const hot = new Set(this.hotIds(p));
      const some = all.filter((r) => hot.has(String(r.id)));
      return c % 2 === 0 && some.length ? some : all;
    };
    const write = async (what: string, run: () => Promise<WriteResult | { undo: UndoToken } | null>) =>
      this.parent(p, what, async () => {
        const done = await run();
        if (done) p.undo = done.undo;
      });
    const flight = () => pick(this.flights);

    switch (kind) {
      // ---- logging -------------------------------------------------------------
      case 'new': {
        const variants = [
          () => ({ kind: 'diaper' as const, details: { type: (['wet', 'dirty', 'both'] as const)[c % 3]! } }),
          () => ({ kind: 'feed' as const, details: { method: 'bottle' as const, milk: 'formula' as const, amount: { value: 1 + (c % 8), unit: 'oz' as const } } }),
          () => ({ kind: 'sleep' as const, start: now - 90 * MIN, end: now - 30 * MIN, details: { type: 'nap' as const, rating: null, settleMinutes: null } }),
          () => ({ kind: 'solids' as const, details: { food: 'Banana' } }),
          () => ({ kind: 'medicine' as const, details: { medicineName: 'Tylenol', medicineProductId: null, dose: { value: 1 + (c % 4), unit: 'ml' as const }, temperatureEntryId: null } }),
          () => ({ kind: 'temperature' as const, details: { reading: { value: 98 + (c % 5), unit: 'f' as const }, method: null } }),
        ];
        const input = variants[b % variants.length]!();
        return write(`log ${input.kind}`, () => p.entries.create({ comment: tok(), ...input }));
      }
      case 'timer': {
        const kinds = [
          () => p.entries.startSleep({ type: c % 2 ? 'night' : 'nap', rating: null, settleMinutes: null }, { comment: tok() }),
          () => p.entries.startBreastFeed(c % 2 ? 'left' : 'right', { comment: tok() }),
          () => p.entries.startOuting('walk', { comment: tok() }),
        ];
        return write(`start timer ${b % 3}`, kinds[b % 3]!);
      }
      case 'side':
      case 'stop': {
        const e = pick(await entries((r) => r.running === 1 && (kind === 'stop' || r.kind === 'feed')));
        if (!e) return;
        const id = String(e.id);
        return write(`${kind === 'stop' ? 'stop' : 'switch sides of'} ${this.label(id)}`, () =>
          kind === 'stop' ? p.entries.stopTimer(id) : p.entries.switchSide(id),
        );
      }
      case 'edit': {
        const e = pick(await entries());
        if (!e) return;
        return write(`edit the note of ${this.label(String(e.id))}`, () => p.entries.update(String(e.id), { comment: tok() }));
      }
      case 'detail': {
        const e = pick(await entries());
        if (!e) return;
        const id = String(e.id);
        const d = e.details as Row;
        return write(`change details of ${this.label(id)}`, () => {
          if (e.kind === 'sleep') return p.entries.updateSleepDetails(id, { rating: 1 + (c % 5) });
          if (e.kind === 'diaper') return p.entries.update(id, { details: { type: (['wet', 'dirty', 'both'] as const)[c % 3]! } });
          if (e.kind === 'feed' && d.method === 'bottle')
            return p.entries.update(id, { details: { method: 'bottle', milk: 'formula', amount: { value: 1 + (c % 8), unit: 'oz' } } });
          return p.entries.update(id, { location: { placeId: null, name: `Park ${c % 9}` } });
        });
      }
      case 'move': {
        const e = pick(await entries());
        if (!e) return;
        const start = (e.start as number) - (1 + (c % 20)) * MIN;
        return write(`move the start of ${this.label(String(e.id))}`, () => p.entries.update(String(e.id), { start }));
      }
      case 'del': {
        const e = pick(await entries());
        if (!e) return;
        await write(`delete ${this.label(String(e.id))}`, () => p.entries.softDelete(String(e.id)));
        // The app offers no Undo for a record it can't read (the Timeline's damaged row).
        if (this.asCame.has(`entries|${String(e.id)}`)) p.undo = undefined;
        return;
      }
      case 'undo':
        if (!p.undo) return;
        return this.parent(p, 'undo', async () => {
          await p.entries.undoLast(p.undo!);
          p.undo = undefined;
        });
      case 'batch':
      case 'bulk': {
        const count = kind === 'batch' ? 2 + (c % 4) : 210 + (c % 8) * 60;
        return write(`catch up ${count} diapers`, async () => {
          let done = null;
          for (let n = 0; n < count; n += 50) {
            const rows = Array.from({ length: Math.min(50, count - n) }, (_, i) => ({
              kind: 'diaper' as const,
              details: { type: 'wet' as const },
              start: now - (n + i + 1) * MIN,
              comment: tok(),
            }));
            done = await p.entries.createBatch(rows, { expectedZone: p.zone });
          }
          return done;
        });
      }
      // ---- settings ------------------------------------------------------------
      case 'zone':
        return this.parent(p, 'set the home zone', () => p.settings.setHomeZone(ZONES[c % ZONES.length]!));
      case 'temploc':
        return this.parent(p, 'set the temporary place', () =>
          p.settings.setTempLocation(c % 3 === 0 ? null : c % 3 === 1 ? { placeId: 'home', name: 'Home' } : { placeId: null, name: 'Park' }),
        );
      case 'parent':
        return this.parent(p, 'set a parent name', () => p.settings.setParentName(p.deps.deviceId, `${PARENTS[b % 2]} ${c % 5}`));
      case 'baby':
        return this.parent(p, 'set the baby', () =>
          p.settings.setBaby(c % 4 === 0 ? null : { birthDate: `2027-01-0${1 + (c % 9)}`, sex: b % 2 ? 'female' : 'male' }),
        );
      case 'place-add':
        return this.parent(p, 'add a place', () => p.settings.addPlace(`Place ${++this.token}`));
      case 'place-rename':
      case 'place-remove': {
        const place = pick((await p.settings.listPlaces()).filter((x) => kind === 'place-rename' || x.id !== 'home'));
        if (!place) return;
        return this.parent(p, `${kind === 'place-rename' ? 'rename' : 'remove'} a place`, () =>
          kind === 'place-rename' ? p.settings.renamePlace(place.id, `Place ${++this.token}`) : p.settings.removePlace(place.id),
        );
      }
      // ---- notices and files ----------------------------------------------------
      case 'answer': {
        // Mostly a question about replaced versions, if there is one: the other kinds would use up the answers.
        const all = await p.sync.notices();
        const questions = all.filter((n) => n.type === 'changed');
        const notice = pick(c % 4 && questions.length ? questions : all);
        if (!notice) return;
        const answer = notice.answers[c % notice.answers.length]!;
        const about = notice.type === 'changed' ? this.questionsShown(notice.id, notice.other as unknown as Row) : [];
        return this.parent(p, `answer "${notice.type}" about ${this.label(notice.id)} with ${answer}`, async () => {
          const run = await p.sync.answer(notice.key, answer);
          if (!run) return;
          // Who answered has seen the version the question showed, so it counts as told.
          if (notice.other) p.told.add(vals(notice.other));
          p.answerUndo = { run, about };
          for (const q of about) p.did.set(q, 'answered');
          this.count(`answered ${answer}`);
        });
      }
      case 'unanswer': {
        const last = p.answerUndo;
        if (!last) return;
        p.answerUndo = undefined;
        for (const q of last.about) {
          p.did.set(q, 'took back');
          p.takenBack.set(q, (p.takenBack.get(q) ?? 0) + 1);
        }
        this.count('answer taken back');
        return this.parent(p, 'undo of an answer', last.run);
      }
      case 'export': {
        const snapshot = await createBackupRepository(p.db, p.deps).readSnapshot();
        this.files.push(JSON.stringify(buildExport(snapshot, { now, deviceId: p.deps.deviceId, appVersion: '0.3.0' }).file));
        if (this.files.length > 6) this.files.shift();
        return this.log(`${p.name}: export a backup (file ${this.files.length})`);
      }
      case 'import': {
        const text = pick(this.files);
        if (!text) return;
        return this.parent(p, 'import a backup', () => this.importFile(p, text), true);
      }
      // ---- when to sync ----------------------------------------------------------
      case 'open':
      case 'resume':
        p.tabs[c % 2]!.engine[kind]();
        return this.log(`${p.name}: the app comes to the front (tab ${c % 2})`);
      case 'hide':
        p.tabs[c % 2]!.engine.hide();
        return this.log(`${p.name}: the app is left (tab ${c % 2})`);
      case 'sync':
        void p.tabs[c % 2]!.engine.syncNow();
        return this.log(`${p.name}: sync (tab ${c % 2})`);
      case 'fire': {
        const timers = p.tabs.flatMap((t) => t.timers).filter((t) => !t.done);
        const timer = pick(timers);
        if (!timer) return;
        timer.done = true;
        timer.run();
        return this.log(`${p.name}: a ${timer.ms / 1000} s timer fires`);
      }
      // ---- the network -------------------------------------------------------------
      case 'net': {
        const f = flight();
        if (f) await this.carry(f, c % 100);
        return;
      }
      case 'late': {
        const wire = this.late[b % Math.max(1, this.late.length)];
        if (!wire) return;
        if (c % 3 !== 0) this.late.splice(this.late.indexOf(wire), 1);
        this.log('an old request arrives (again); nobody hears the answer');
        await this.deliver(wire).catch(() => {});
        return;
      }
      case 'offline':
        p.offline = !p.offline;
        return this.log(`${p.name}: ${p.offline ? 'offline' : 'online'}`);
      case 'race': {
        // The reply is being applied while the parent writes the same entry.
        const f = flight();
        if (!f) return;
        const q = f.phone;
        const ids = this.hotIds(q);
        const id = ids[b % Math.max(1, ids.length)];
        if (id === undefined) return;
        const reply = await this.answerTo(f);
        if (!reply) return;
        const row = (await q.db.entries.get(id)) as unknown as Row | undefined;
        this.flights = this.flights.filter((x) => x !== f);
        this.raced.add(`entries|${id}`);
        f.resolve(reply);
        for (let i = c % 12; i > 0; i--) await new Promise((r) => setImmediate(r));
        if (!row) return;
        const written = this.written.get(q) ?? new Set<string>();
        this.written.set(q, written);
        try {
          const done = await (c % 3 === 0 ? q.entries.softDelete(id) : c % 3 === 1 && row.running === 1 ? q.entries.stopTimer(id) : q.entries.update(id, { comment: tok() }));
          written.add(`entries|${id}`);
          q.undo = this.asCame.has(`entries|${id}`) ? undefined : done.undo; // as in `del`
          this.record(q.name, `entries|${id}`, done.entry as unknown as Row, (done.undo.before ?? undefined) as Row | undefined, 'write during a reply');
          this.log(`${q.name}: the reply arrives while the parent writes ${this.label(id)}`);
        } catch (e) {
          this.log(`${q.name}: the reply arrives while the parent writes ${this.label(id)} -> refused: ${(e as Error).message.slice(0, 60)}`);
        }
        return;
      }
      case 'diskfull': {
        const f = flight();
        if (!f) return;
        const reply = await this.answerTo(f);
        if (!reply) return;
        this.flights = this.flights.filter((x) => x !== f);
        this.expectFailure = true;
        disk.failAt = 1 + (c % 6);
        f.resolve(reply);
        await this.settle();
        disk.failAt = 0;
        this.expectFailure = false;
        return this.log(`${f.phone.name}: the storage is full while a reply is applied`);
      }
      case 'bound': {
        // Some 16 hours on screen with no answer (3.3): 500 request ids, then a new number.
        for (let i = 0; i < 495 + (c % 12); i++) await p.sync.prepare({ appVersion: '0.3.0' });
        p.real = true;
        return this.log(`${p.name}: hundreds of requests that get no answer`);
      }
      // ---- the phones ----------------------------------------------------------------
      case 'restart': {
        this.shut(p);
        await this.boot(p);
        if (c % 3) p.tabs[0]!.engine.open();
        return this.log(`${p.name}: the app is closed and opened again`);
      }
      case 'phone-zone':
        p.zone = ZONES[c % ZONES.length]!;
        return this.log(`${p.name}: the phone is now in ${p.zone}`);
      case 'phone-clock':
        p.skew = PHONE_SKEWS[c % PHONE_SKEWS.length]!;
        return this.log(`${p.name}: the phone's clock is off by ${p.skew / MIN} min`);
      case 'psnap': {
        const copy: Record<string, Row[]> = {};
        for (const s of STORES) copy[s] = (await p.db.table(s).toArray()) as Row[];
        p.snapshot = copy;
        p.snapshotDid = new Map(p.did);
        p.snapshotAnswered = [
          ...[...p.did].filter(([, what]) => what === 'answered').map(([name]): [string, number] => [name, p.takenBack.get(name) ?? 0]),
          ...[...p.answeredStill].map((name): [string, number] => [name, -1]), // taken back already
        ];
        return this.log(`${p.name}: the phone is backed up (whole phone)`);
      }
      case 'prestore': {
        const copy = p.snapshot;
        if (!copy) return;
        const unsent = await this.unsent(p);
        this.shut(p);
        p.owed.clear();
        p.factory = new IDBFactory();
        const db = await openDb({ name: 'sim', indexedDB: p.factory, IDBKeyRange });
        await db.transaction('rw', STORES.map((s) => db.table(s)), async () => {
          for (const s of STORES) {
            await db.table(s).clear();
            await db.table(s).bulkPut(structuredClone(copy[s]!));
          }
        });
        db.close();
        await this.boot(p);
        this.lost.add(p);
        p.real = true;
        p.did = new Map(p.snapshotDid);
        p.answeredStill = new Set(p.snapshotAnswered!.filter(([name, then]) => (p.takenBack.get(name) ?? 0) > then).map(([name]) => name));
        await this.excuse(`${p.name} restored to an older day`, p, unsent);
        return this.log(`${p.name}: the whole phone is restored to that older day`);
      }
      case 'wipe': {
        const unsent = await this.unsent(p);
        this.shut(p);
        p.owed.clear();
        p.factory = new IDBFactory();
        p.snapshot = undefined;
        p.did = new Map();
        p.answeredStill = new Set();
        await this.boot(p);
        this.lost.add(p);
        p.real = true;
        await this.excuse(`${p.name} wiped`, p, unsent);
        return this.log(`${p.name}: the app and its data are removed, then installed again`);
      }
      case 'evict': {
        // A row is lost by something that is not the app; the check of 3.4 is to bring it back. Often an entry that was
        // edited many times, and edited again once it is back: its edit numbers start anew.
        const clean = (await entries((r) => r.dirty === 0)).sort((x, y) => (y.localSeq as number) - (x.localSeq as number));
        const e = c % 2 ? clean[0] : pick(clean);
        if (!e) return;
        const id = String(e.id);
        const editAndSync = async (what: string) => {
          await this.parent(p, what, () => p.entries.update(id, { comment: `note ${++this.token}` }));
          void p.tabs[0]!.engine.syncNow();
          await this.drain();
        };
        if (c % 4) for (let n = 0; n < 2; n++) await editAndSync(`edit the note of ${this.label(id)}`);
        if (((await p.db.entries.get(id)) as unknown as Row | undefined)?.dirty !== 0) return; // only what the server has
        await p.db.entries.delete(id);
        this.lost.add(p);
        this.needsDailyCheck = true;
        this.log(`${p.name}: the row of ${this.label(id)} is lost`);
        if (c % 4 === 0) return;
        this.t += 49 * HOUR;
        void p.tabs[0]!.engine.syncNow();
        await this.drain();
        if (!(await p.db.entries.get(id))) return;
        return editAndSync(`edit the note of ${this.label(id)}, which is back`);
      }
      case 'connect':
        return this.connect(p);
      // ---- the server -------------------------------------------------------------------
      case 'snap': {
        const name = `${this.dbName}-s${this.snapshots.length}`;
        await this.server.control('snapshot', { as: name });
        this.snapshots.push({ name, db: this.dbName });
        return this.log('server: the nightly copy is made');
      }
      case 'restore':
      case 'newid': {
        const copies = this.snapshots.filter((s) => s.db === this.dbName);
        const from = copies[b % Math.max(1, copies.length)];
        if (!from) return;
        const newId = kind === 'newid';
        // The new id is used if the old file can't be read, or if the copy has another id than the file it replaces (an
        // older copy put back after a `newid`). Its own numbers, so that a plain restore takes none from the run's.
        const fresh = newId ? this.rng.uuid() : new Rng(this.seed * 4096 + this.stats.steps).uuid();
        const was = this.model.server;
        await this.server.control('restore', { from: from.name, readable: !newId, server: fresh });
        await this.reload();
        for (const q of this.phones) q.real = true;
        await this.excuse('server restored from an older copy');
        return this.log(`server: restored from copy ${from.name.split('-s')[1]}${this.model.server === was ? ', keeping the larger rev counter' : ' with a new server id'}`);
      }
      case 'unrelated':
        return this.unrelatedServer(p, async (third) => {
          const some = ((await third.db.entries.toArray()) as unknown as Row[]).filter((r) => !isDel(r)).slice(0, 1 + (c % 3));
          for (const e of some)
            await this.parent(third, 'edit a note on the other server', () => third.entries.update(String(e.id), { comment: `note ${++this.token}` }));
        });
      case 'chain': {
        // Fixed histories that random steps almost never make, on whatever is there.
        const q = this.phones[1 - (a % 2)]!;
        if (this.crashArmed || this.full) return;
        const go = async (x: Phone) => { x.offline = false; void x.tabs[0]!.engine.syncNow(); await this.drain(); };
        const note = async (x: Phone, id: string) => { const row = (await x.db.entries.get(id)) as unknown as Row | undefined; if (!row || isDel(row)) return; await this.parent(x, `chain: edit the note of ${this.label(id)}`, () => x.entries.update(id, { comment: tok() })); };
        const roll = async (name: string) => { await this.server.control('restore', { from: name, readable: true, server: new Rng(this.seed * 4096 + this.stats.steps).uuid() }); await this.reload(); for (const x of this.phones) x.real = true; await this.excuse('server restored from an older copy'); };
        for (const x of [p, q]) { const st = await x.sync.state(); if (!st || st.stopped || st.server !== this.model.server) return; }
        let id = '';
        if (b % 2 === 0) {
          await this.parent(p, 'chain: start a walk', async () => { id = (await p.entries.startOuting('walk', { comment: tok() })).entry.id; });
          if (!id) return;
          await go(p); await go(q);
          await note(q, id); if (c % 2) await go(q);
          let undo: UndoToken | undefined;
          await this.parent(p, 'chain: stop', async () => { undo = (await p.entries.stopTimer(id)).undo; });
          void p.tabs[0]!.engine.syncNow(); await this.settle();
          const f = this.flights.find((x) => x.phone === p); if (f) { await this.carry(f, 80); await this.settle(); }
          if (undo) await this.parent(p, 'undo', () => p.entries.undoLast(undo!));
          if (c % 3 === 0) await this.connect(p);
          await go(p); await go(q); await go(p);
          return;
        }
        await this.parent(p, 'chain: log', async () => { id = (await p.entries.create({ kind: 'diaper', details: { type: 'wet' }, comment: tok() })).entry.id; });
        await go(p); await go(q);
        const s0 = `${this.dbName}-c${this.stats.steps}a`, s1 = `${this.dbName}-c${this.stats.steps}b`;
        await this.server.control('snapshot', { as: s0 });
        await note(q, id); await go(q);
        await this.server.control('snapshot', { as: s1 });
        await roll(s0);
        await note(p, id); await go(p);
        if (c % 2) await note(p, id);
        await roll(c % 3 ? s1 : s0);
        for (const x of c % 5 < 3 ? [p, q, p, q] : [q, p, q, p]) await go(x);
        return;
      }
      case 'crash':
        if (this.crashArmed) return;
        this.crashArmed = true;
        await this.server.control('crash', { after: 1 + (c % 4) });
        return this.log('server: will die inside a coming transaction');
      case 'kill': {
        const had = this.model.count;
        await this.restartServer();
        this.crashArmed = false;
        this.full = false;
        await this.reload();
        if (this.model.count !== had) this.note(new Fault('atomic', `the server had ${had} versions, ${this.model.count} after it was killed`));
        return this.log('server: killed and started again');
      }
      case 'full': {
        const ids = new Set([...this.model.byKey.keys()].filter((k) => k.startsWith('entries|'))).size;
        await this.server.control('limits', c % 2 ? { bytes: 0 } : { ids: { entries: ids }, schema: this.newerKeys.size ? 5 : SCHEMA_VERSION });
        this.full = true;
        return this.log(`server: full (${c % 2 ? 'no more bytes' : 'no new entry ids'})`);
      }
      case 'notfull':
        await this.server.control('limits', { schema: this.newerKeys.size ? 5 : SCHEMA_VERSION });
        this.full = false;
        return this.log('server: there is room again');
      case 'sclock':
        this.serverSkew = c % 3 === 0 ? 3 * HOUR : 0;
        return this.log(`server: clock is off by ${this.serverSkew / MIN} min`);
      case 'revoke':
        await this.server.control('revoke', { phone: p.name });
        return this.log(`server: ${p.name} is revoked`);
      case 'oldrec':
        return this.foreign(c % 2 ? 'old' : 'odd', b);
      case 'newer':
        return this.foreign('newer', b);
      case 'day':
        this.t += 49 * HOUR;
        return this.log('a day passes');
      default:
        throw new Error(`unknown step ${kind}`);
    }
  }

  private count(what: string): void {
    this.stats.reached[what] = (this.stats.reached[what] ?? 0) + 1;
  }

  private hotIds(p: Phone): string[] {
    return this.flights
      .filter((f) => f.phone === p)
      .flatMap((f) => (JSON.parse(f.wire.body) as SyncRequest).push)
      .filter((i) => i.table === 'entries')
      .map((i) => String(i.record.id));
  }

  /** The server's answer to a request under way; null after a server that died (the phone then hears nothing). */
  private async answerTo(f: Flight): Promise<WireReply | null> {
    try {
      return f.reply ?? (await this.deliver(f.wire));
    } catch (e) {
      if (e instanceof Fault) throw e;
      this.flights = this.flights.filter((x) => x !== f);
      f.reject(new Error('no answer'));
      return null;
    }
  }

  /** What becomes of one request that is under way. */
  async carry(f: Flight, fate: number): Promise<void> {
    const gone = () => (this.flights = this.flights.filter((x) => x !== f));
    const who = `${f.phone.name} request ${f.id}`;
    const arrive = async (): Promise<WireReply> => (f.reply ??= await this.deliver(f.wire));
    try {
      if (fate < 58) {
        const reply = await arrive();
        gone();
        f.resolve(reply);
        this.log(`${who}: answered (${reply.status}${describe(reply)})`);
      } else if (fate < 70) {
        if (!f.reply) {
          await arrive();
          this.log(`${who}: reaches the server; the answer is under way`);
        } else {
          gone();
          f.resolve(f.reply);
          this.log(`${who}: the answer arrives`);
        }
      } else if (fate < 77) {
        gone();
        f.reject(new Error('lost'));
        this.log(`${who}: ${f.reply ? 'the answer is lost' : 'never arrives'}`);
      } else if (fate < 85) {
        await arrive();
        gone();
        f.reject(new Error('lost'));
        this.log(`${who}: stored, the answer is lost`);
      } else if (fate < 92) {
        gone();
        if (!f.reply) this.late.push(f.wire);
        f.reject(new Error('timeout'));
        this.log(`${who}: the phone gives up; the request is still on its way`);
      } else {
        const reply = await arrive();
        gone();
        this.late.push(f.wire);
        f.resolve(reply);
        this.log(`${who}: answered, and the request arrives a second time later`);
      }
    } catch (e) {
      if (e instanceof Fault) throw e;
      gone();
      f.reject(new Error('no answer'));
      this.log(`${who}: no answer`);
    }
  }

  private async importFile(p: Phone, text: string): Promise<void> {
    const backup = createBackupRepository(p.db, p.deps);
    const checked = checkImportText(text);
    if (!checked.ok) {
      throw new Fault('import', `the app cannot read its own export (${checked.refusal.reason})`);
    }
    const planned = await backup.planImport(checked.checked);
    if (!planned.ok) return;
    await backup.applyImport(checked.checked, planned.plan, text.length);
  }

  /** `phones add` on the server, then Settings on the phone; joins another server when asked. */
  async connect(p: Phone, tab = 0): Promise<void> {
    if (p.offline) return;
    const code = Array.from({ length: 10 }, () => CODE_LETTERS[this.rng.int(CODE_LETTERS.length)]).join('');
    await this.server.control('code', { phone: p.name, code, now: this.serverNow() });
    const was = await p.sync.state();
    if (was) p.real = true;
    let r = await p.tabs[tab]!.engine.connect(code);
    await this.settle();
    if (r.result === 'other-server') {
      await this.owe(p);
      const before = await this.rows(p);
      await r.join();
      await this.settle();
      // No reply has been applied yet: only the move of the revs has changed a row.
      const after = await this.rows(p);
      for (const [key, row] of before)
        if (stable(after.get(key)) !== stable(moved(row)))
          this.note(new Fault('join', `${p.name}: joining another server left ${key.split('|')[0]} ${this.label(idOf(key.split('|')[0] as Table, row))} with rev ${String(after.get(key)?.rev)}, was ${String(row.rev)}`));
      this.joined.add(p);
      this.log(`${p.name}: connects, is told it is another server, and joins it`);
    } else {
      this.log(`${p.name}: connects (${r.result})`);
      const is = await p.sync.state();
      // What a new request may change after connecting is only ever forward: `seen` and `since` never go back.
      if (r.result === 'connected' && was && is && was.server === is.server && this.flights.every((f) => f.phone !== p || !f.reply)) {
        if (is.seen < was.seen || (is.since < was.since && is.offerFrom === null) || (was.offerFrom !== null && is.offerFrom === null && is.seen === 0))
          this.note(new Fault('connect', `${p.name}: connecting again to the same server forgot what the phone had been given`));
      }
      if (r.result !== 'connected' && r.result !== 'device-in-use') this.note(new Fault('connect', `${p.name}: connecting answered ${r.result}`));
    }
  }

  /** Delivers everything under way until both phones are still. */
  async drain(): Promise<void> {
    await this.settle();
    for (let n = 0; this.flights.length > 0; n++) {
      if (n > 3000) throw new Fault('never-quiet', 'the phones go on sending without end');
      await this.carry(this.flights[0]!, 0);
      await this.settle();
      this.throwFault();
    }
  }

  /**
   * Another server at the same address that shares ids with this phone: a third phone imported this phone's backup,
   * synced it to an empty server, and changed some of it there.
   */
  async unrelatedServer(source: Phone, onThere: (third: Phone) => Promise<void>): Promise<void> {
    const snapshot = await createBackupRepository(source.db, source.deps).readSnapshot();
    const file = JSON.stringify(buildExport(snapshot, { now: source.deps.now(), deviceId: source.deps.deviceId, appVersion: '0.3.0' }).file);
    await this.drain();
    await this.newDatabase();
    const third = this.blankPhone('third');
    await this.boot(third);
    await this.importFile(third, file);
    await this.connect(third);
    await this.drain();
    this.t += HOUR;
    await onThere(third);
    void third.tabs[0]!.engine.syncNow();
    await this.drain();
    this.shut(third);
    // Nothing of the old server is kept by it; what only the old server had is judged as after a restore.
    await this.excuse('moved to another server');
    this.log('server: another, unrelated database now answers at the address');
  }

  /** A record that another version of the app sends: an older one, one this app cannot read, or a newer one. */
  async foreign(what: 'old' | 'odd' | 'newer', b: number): Promise<void> {
    const keys = [...this.model.byKey.keys()].filter((k) => k.startsWith('entries|') && !this.newerKeys.has(k));
    const at = this.serverNow();
    let record: Row;
    let base: number | null = null;
    if (what === 'newer') {
      const key = keys[b % Math.max(1, keys.length)];
      if (!key || this.newerKeys.size > 0) return;
      const v = this.current(key)!;
      if (v.record.deleted === 1) return;
      base = v.rev;
      record = { ...v.record, schemaVersion: 5, comment: `note ${++this.token} from a newer app`, extra: 'a new field' };
    } else {
      record = {
        id: this.rng.uuid(),
        kind: 'diaper',
        schemaVersion: what === 'old' ? 1 : SCHEMA_VERSION,
        createdBy: this.rng.uuid(),
        createdAt: at - HOUR,
        updatedAt: at - HOUR,
        deleted: 0,
        location: { placeId: 'home', name: 'Home' },
        comment: `note ${++this.token}`,
        start: at - HOUR,
        startZone: ZONES[0],
        end: null,
        endZone: null,
        running: 0,
        details: { type: what === 'old' ? 'wet' : 'a kind of diaper this app does not know' },
        // A record's own word on the phone's and the server's fields is never taken.
        ...(what === 'odd' ? { rev: 7, dirty: 1, localSeq: 99 } : {}),
      };
    }
    const key = `entries|${String(record.id)}`;
    await this.server.control('limits', { schema: what === 'newer' || this.newerKeys.size ? 5 : SCHEMA_VERSION });
    this.full = false;
    const code = 'ABCDEFGHJK';
    await this.server.control('code', { phone: 'third', code, now: at });
    this.server.clock.now = at;
    const pair = await sendHome({ call: 'pair', body: JSON.stringify({ protocol: 1, code, deviceId: this.rng.uuid() }) });
    const { token, server } = pair.body as { token: string; server: string };
    const id = this.rng.uuid();
    const request = { protocol: 1, schemaVersion: what === 'newer' ? 5 : SCHEMA_VERSION, appVersion: '9.0.0', server, phoneNo: this.rng.uuid(), requestIds: [id], since: 0, seen: 0, pull: false, push: [{ table: 'entries', base, seq: 1, record }] };
    const reply = await sendHome({ call: 'sync', body: JSON.stringify(request), token });
    if (reply.status !== 200) return this.note(new Fault('server', `another app's record was answered ${reply.status}`));
    if (what === 'newer') this.newerKeys.add(key);
    if (what === 'odd') this.asCame.add(key);
    await this.readNew();
    const stored = this.current(key);
    if (!stored) return;
    this.record('third', key, asRead('entries', stored.record), this.model.byKey.get(key)!.at(-2)?.record, `${what} app`);
    this.log(`another phone with ${what === 'odd' ? 'a record this app cannot read' : `an ${what} app`} stores ${this.label(String(record.id))}`);
  }

  // ---- The quiet end and its four checks ------------------------------------------

  async finish(): Promise<void> {
    this.log('--- quiet end');
    for (const p of this.phones) p.offline = false;
    if (this.crashArmed) {
      await this.restartServer();
      this.crashArmed = false;
      await this.reload();
    }
    await this.server.control('limits', { schema: this.newerKeys.size ? 5 : SCHEMA_VERSION });
    this.full = false;
    this.written = new Map();
    for (const f of [...this.flights]) await this.carry(f, this.rng.int(100));
    await this.settle();
    for (const wire of this.late.splice(0)) await this.deliver(wire).catch(() => {});
    this.throwFault();
    for (const p of this.phones) {
      this.shut(p);
      await this.boot(p);
    }
    // Whoever is not connected, or connected to what is no longer there, is connected again.
    for (let i = 0; i < 2; i++) {
      for (const p of this.phones) {
        const state = await p.sync.state();
        if (!state || state.stopped || state.server !== this.model.server) await this.connect(p);
        await this.drain();
      }
    }
    const rounds = async (n: number) => {
      for (let i = 0; i < n; i++) {
        for (const p of this.phones) {
          this.t += 1000;
          void p.tabs[0]!.engine.syncNow();
          await this.drain();
          const state = await p.sync.state();
          if (state?.stopped || state?.server !== this.model.server) await this.connect(p);
          await this.drain();
        }
      }
    };
    await rounds(3);
    // A restored server is repaired at once, not only by the next day's check (5.3).
    if (!this.needsDailyCheck && this.newerKeys.size === 0) await this.sameEverywhere('before the daily check of 3.4');
    this.t += 49 * HOUR; // the daily check of 3.4
    await rounds(3);
    this.throwFault();
    await this.checkEnd();
    this.throwFault();
  }

  private async checkEnd(): Promise<void> {
    const rows = await Promise.all(this.phones.map((p) => this.rows(p)));
    const newer = this.newerKeys.size > 0;
    // A record the app can only keep as it came is never offered (3.2): lost by a restore, it stays on that phone alone.
    const onlyHere = (key: string) => this.asCame.has(key) && !this.model.byKey.has(key);
    const kept = rows.some((r) => [...r.keys()].some(onlyHere));
    for (const p of this.phones) {
      const s = await p.tabs[0]!.engine.status();
      if (!s.connected) this.note(new Fault('stuck', `${p.name} is not connected after the quiet end (${s.problem})`));
      if (!newer && s.problem) this.note(new Fault('stuck', `${p.name} still has the problem "${s.problem}"`));
      if (!newer && s.waiting > 0) this.note(new Fault('stuck', `${p.name} still has ${s.waiting} unsent changes after the quiet end`));
      if (!newer && !kept && s.mismatch) this.note(new Fault('mismatch', `${p.name} says ${JSON.stringify(s.mismatch)}`));
    }
    // 1. Both phones and the server hold the same records.
    if (!newer) await this.sameEverywhere('at the end');
    // A stored version also counts on a server that was moved away from, once no phone and no server holds the entry:
    // the phone that had it was wiped or restored since (section 13, check 2).
    const leftBehind = (e: Edit): boolean =>
      !this.current(e.key) && !rows.some((r) => r.has(e.key)) && this.history.has(e.deleted ? `${e.key}\ndeleted` : `${e.key}\n${e.vals}`);
    // 3. Nothing deleted is live, except copies made by Bring back or Undo (which have new ids).
    for (const e of this.edits) {
      // Undo on a phone that was not connected yet brings the entry itself back.
      if (!e.deleted || e.excused || e.children.some((x) => x.what === 'undo' && x.by === e.by && !x.deleted)) continue;
      const v = this.current(e.key);
      // A newer app's record can't be changed by this app, so the deletion waits on the phone until it updates (row 5).
      if (this.newerKeys.has(e.key)) continue;
      if (v && !isDel(v.record)) this.note(new Fault('brought-back', `${this.label(e.key.split('|')[1]!)}, deleted on ${e.by}, is live at the end`));
      // A record the app can only keep as it came is never offered (3.2): a server that lacks it doesn't get its deletion.
      if (!newer && !v && !e.key.startsWith('sharedSettings|') && !this.asCame.has(e.key) && !leftBehind(e))
        this.note(new Fault('lost-edit', `the deletion of ${this.label(e.key.split('|')[1]!)} by ${e.by} is nowhere`));
    }
    // 2. Every edit a parent saved is current, part of what is current, or was told to a parent.
    const later = new Set((await Promise.all(this.phones.map((p) => this.shownAfterUpdate(p)))).flat());
    const memo = new Map<Edit, boolean>();
    const good = (e: Edit): boolean => {
      const known = memo.get(e);
      if (known !== undefined) return known;
      memo.set(e, false);
      const v = this.current(e.key);
      const listed = this.phones.some((p) => p.told.has(e.vals) || p.settingsTold.has(e.key.split('|')[1]!)) || this.keptSilently.has(`${e.key}\n${e.vals}`)
        || later.has(e.vals);
      let ok =
        (this.asCame.has(e.key) && !this.model.byKey.has(e.key)) ||
        (!!v && (e.deleted ? isDel(v.record) : vals(asRead(v.table, v.record)) === e.vals)) ||
        listed ||
        // Of settings and places the later arrival wins without a word (4.1): a stored version is enough.
        (!e.key.startsWith('entries|') && this.history.has(`${e.key}\n${e.vals}`));
      // Newer app: what the old phone cannot send stays on it.
      ok ||= newer && this.phones.some((p, i) => this.heldBy(p, rows[i]!, e));
      ok ||= e.children.some(good);
      // Undone before the other phone's change was known: the other change stands (row 9).
      ok ||= this.isRevert(e) && this.history.has(`${e.key}\n${e.vals}`) && (this.byKey.get(e.key) ?? []).some((o) => o.by !== e.by);
      memo.set(e, ok);
      return ok;
    };
    await this.checkQuestions();
    for (const e of this.edits) {
      if (e.excused || good(e) || leftBehind(e)) continue;
      const stored = this.history.has(`${e.key}\n${e.vals}`);
      this.note(
        new Fault(
          stored ? 'silently-replaced' : 'lost-edit',
          `the ${e.what} of ${e.by} on ${this.label(e.key.split('|')[1]!)} is ${stored ? 'replaced by another and no parent was told' : 'in no version and no notice'}`
            + (process.env.BT_SIM_VERBOSE ? `\nEDIT ${e.vals}\nHELD ${JSON.stringify((this.model.byKey.get(e.key) ?? []).map((v) => [v.rev, v.phoneNo.slice(0, 4), v.seq, v.dropped, vals(v.record), v.record.deleted]))}\nTOLD ${JSON.stringify(this.phones.map((p) => [...p.told].filter((t) => t.includes(e.key.split('|')[1]!))))}` : ''),
        ),
      );
    }
  }

  /**
   * The one case where a question that no parent has seen yet counts as told (4.5, accepted): the phone's first sync is
   * stopped with `update-app`, which the phones here never get past. The question has to be stored, and to show once the
   * app is updated and that sync is finished: played by taking `first` off for one read. Returns the values of the
   * questions that only `first` hides.
   */
  private async shownAfterUpdate(p: Phone): Promise<string[]> {
    const saved = await p.db.deviceMeta.get('sync');
    const state = saved?.value as { first?: string[] } | undefined;
    if (!p.updateStop || !saved || !state?.first) return [];
    const now = new Set((await p.sync.notices()).map((n) => n.key));
    const { first: _first, ...done } = state;
    await p.db.deviceMeta.put({ key: 'sync', value: done });
    const then = await p.sync.notices();
    await p.db.deviceMeta.put(saved);
    const only = then.filter((n) => n.type === 'changed' && !now.has(n.key));
    if (only.length > 0) this.count('question hidden until the update');
    return only.map((n) => vals(n.other as unknown as Row));
  }

  /**
   * The questions the server's versions ask (4.5): one for each version that an edit which had not seen it replaced with
   * other values. Versions of one entry that are equal but for their rev are one question, since a phone lists them as
   * one. Its names are the ids of its `pair:gone:` records, worked out here as the design says, not with the app's function.
   */
  private questions(): { id: string; same: string; values: string; names: string[] }[] {
    const out = new Map<string, { id: string; same: string; values: string; names: string[] }>();
    for (const [key, versions] of this.model.byKey) {
      if (!key.startsWith('entries|') || this.asCame.has(key)) continue;
      for (const v of versions) {
        const old = v.beat === null ? undefined : versions.find((x) => x.rev === v.beat);
        if (!old) continue;
        const values = vals(asRead('entries', old.record));
        if (values === vals(asRead('entries', v.record))) continue;
        const same = listedAs(old.record);
        const q = out.get(`${v.id}\n${same}`) ?? { id: v.id, same, values, names: [] };
        q.names.push(nameOf(v.id, old.rev));
        out.set(`${v.id}\n${same}`, q);
      }
    }
    return [...out.values()];
  }

  private questionsShown(id: string, other: Row): string[] {
    const same = listedAs(other);
    return this.questions().filter((q) => q.id === id && q.same === same).flatMap((q) => q.names);
  }

  /**
   * Section 4.5, after the quiet end, by what each parent sees (`notices()`, not the stored list): an open question is
   * on both phones, a settled one on neither. For each phone it is settled by an answer the server holds about the newest
   * version it stands for that the phone has heard of or the server holds (ADR 0086), a restore may have lost that one
   * from the server; or while the entry has the other version's values. The exceptions the design names: a list was full; a version that was also `lost` is still
   * shown where it was lost; a phone
   * restored to a day when it held the question as answered, its parent having taken the answer back since, does not ask.
   * So does a phone whose parent's last word is an answer while the server holds an Undo, but only if the other phone
   * asks (#297). With a newer app's record on the server an old phone does not get all of it, so nothing is judged.
   */
  private async checkQuestions(): Promise<void> {
    if (this.newerKeys.size > 0 || this.phones.some((p) => p.listWasFull)) return;
    const seen = await Promise.all(this.phones.map(async (p) => ({ p, notices: await p.sync.notices() })));
    const lists = await Promise.all(
      this.phones.map(async (p) => {
        type Listed = { id: string; other: Row | null; lost?: true; keys: string[] };
        return (((await p.db.deviceMeta.get('syncNotices'))?.value as { list: Listed[] } | undefined)?.list ?? []).filter((n) => n.other);
      }),
    );
    const lost = lists.map((list) => new Set(list.filter((n) => n.lost).map((n) => `${n.id}\n${listedAs(n.other!)}`)));
    for (const q of this.questions()) {
      const now = this.current(`entries|${q.id}`)!;
      const equal = vals(asRead('entries', now.record)) === q.values;
      const wordAbout = (name: string) => this.current(`sharedSettings|pair:gone:${name}`)?.record.value;
      // The names differ only in the rev, in hexadecimal of one length: the last one sorted is the newest.
      const held = wordAbout([...q.names].sort().at(-1)!) === true;
      this.count(held ? 'question settled by an answer' : equal ? 'question settled by equal values' : 'question open');
      const asks = (notices: SyncNotice[]) =>
        notices.some((n) => n.type === 'changed' && n.id === q.id && listedAs(n.other as unknown as Row) === q.same);
      for (const [i, { p, notices }] of seen.entries()) {
        const shown = asks(notices);
        const known = lists[i]!
          .filter((n) => n.id === q.id && listedAs(n.other!) === q.same)
          .flatMap((n) => n.keys.filter((k) => k.startsWith('beaten:')).map((k) => nameOf(q.id, Number(k.split(':')[2]))));
        const newest = [...q.names, ...known].sort().at(-1)!;
        const word = wordAbout(newest);
        const answered = word === true;
        const open = !answered && !equal;
        if (shown === open) continue;
        if (shown && !answered && lost[i]!.has(`${q.id}\n${q.same}`)) continue;
        // Its storage holds an answer that its parent has taken back since.
        if (!shown && p.answeredStill.has(newest)) continue;
        // Its parent answered, and the server holds an Undo: the other parent took an answer back, answered again and was
        // restored to a day before that, so only that phone asks. A question that neither phone asks is lost.
        if (!shown && word === null && p.did.get(newest) === 'answered' && seen.some((o) => o.p !== p && asks(o.notices))) continue;
        this.note(
          new Fault(
            shown ? 'question-shown' : 'question-hidden',
            `${p.name} ${shown ? 'still asks' : 'does not ask'} about ${this.label(q.id)} {${String((JSON.parse(q.values) as Row).comment ?? '')}}: ` +
              (answered ? 'the server holds an answer' : equal ? 'the entry has those values' : 'no answer is on the server'),
          ),
        );
      }
    }
  }

  /** Check 1 of section 13. */
  private async sameEverywhere(when: string): Promise<void> {
    for (const p of this.phones) {
      const rows = await this.rows(p);
      for (const [key, versions] of this.model.byKey) {
        const v = versions.at(-1)!;
        const row = rows.get(key);
        const name = `${v.table} ${this.label(v.id)}`;
        if (!row) this.note(new Fault('differ', `${when}, ${p.name} lacks ${name}, which the server has`));
        else if (row.rev !== v.rev || (!this.asCame.has(key) && (vals(row) !== vals(asRead(v.table, v.record)) || isDel(row) !== isDel(v.record))))
          this.note(new Fault('differ', `${when}, ${p.name} and the server differ in ${name}: phone ${short(row)} rev ${String(row.rev)}, server ${short(v.record)} rev ${v.rev}`));
      }
      for (const [key, row] of rows) {
        // A record the app can only keep as it came is never offered (3.2): lost by a restore, it stays on that phone alone.
        const onlyHere = this.asCame.has(key);
        if (!this.model.byKey.has(key) && !untouched(key, row) && !onlyHere)
          this.note(new Fault('differ', `${when}, ${p.name} holds ${key.split('|')[0]} ${this.label(idOf(key.split('|')[0] as Table, row))}, which the server lacks`));
      }
    }
  }

  private isRevert(e: Edit): boolean {
    const seen = new Set<Edit>();
    const up = (x: Edit): boolean => x.parents.some((p) => !seen.has(p) && (seen.add(p), p.vals === e.vals || up(p)));
    return up(e);
  }

  /** For the determinism check: what both phones and the server hold. */
  async fingerprint(): Promise<string> {
    const parts: string[] = [];
    for (const p of this.phones) parts.push(stable([...(await this.rows(p))].sort(([a], [b]) => (a < b ? -1 : 1))));
    for (const [key, list] of [...this.model.byKey].sort(([a], [b]) => (a < b ? -1 : 1))) parts.push(key, ...list.map((v) => `${v.rev}:${stable(v.record)}`));
    return parts.join('\n');
  }
}

const short = (r: Row): string => `{${[r.deleted === 1 ? 'deleted' : '', String(r.comment ?? r.value ?? r.name ?? '')].filter(Boolean).join(' ')}}`;

function describe(reply: WireReply): string {
  const body = reply.body as Partial<SyncReply> & { code?: string };
  if (reply.status !== 200) return ` ${body.code}`;
  const out = (body.results ?? []).reduce<Record<string, number>>((m, r) => ((m[r.outcome] = (m[r.outcome] ?? 0) + 1), m), {});
  const words = Object.entries(out).map(([k, n]) => `${n} ${k}`);
  if (body.stop) words.push(body.stop);
  if (body.records?.length) words.push(`${body.records.length} fetched${body.more ? ', more' : ''}`);
  return words.length ? `: ${words.join(', ')}` : '';
}
