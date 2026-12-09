// Test harness for repository tests (design section 8 test hints):
// a fresh IDBFactory and unique db name per test, fake now()/zone()/uuid(),
// and a restart helper that closes the db and opens it again on the same
// factory.
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { openDb } from '../../src/db/open';
import type { AppDb } from '../../src/db/schema';
import type { Entry } from '../../src/domain/types';
import type { Deps } from '../../src/repo/deps';
import { createEntryRepository } from '../../src/repo/entries';
import type { EntryRepository } from '../../src/repo/entries';
import { createSettingsRepository } from '../../src/repo/settings';
import type { SettingsRepository } from '../../src/repo/settings';
import { NOW, NY } from './builders';

export interface Clock {
  t: number;
  set(t: number): void;
  advance(ms: number): void;
}

export interface ZoneRef {
  current: string;
}

export interface UuidSource {
  issued: string[];
  next(): string;
}

/** Deterministic, valid lowercase v4 ids: 00000000-0000-4000-8000-000000000001, ... */
export function sequentialUuids(): UuidSource {
  let n = 0;
  const issued: string[] = [];
  return {
    issued,
    next() {
      n += 1;
      const id = `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
      issued.push(id);
      return id;
    },
  };
}

/** Real crypto.randomUUID() ids (ADR 0005), still recorded. */
export function randomUuids(): UuidSource {
  const issued: string[] = [];
  return {
    issued,
    next() {
      const id = crypto.randomUUID();
      issued.push(id);
      return id;
    },
  };
}

export interface Harness {
  factory: IDBFactory;
  name: string;
  db: AppDb;
  clock: Clock;
  zone: ZoneRef;
  uuids: UuidSource;
  deps: Deps;
  deviceId: string;
  entries: EntryRepository;
  settings: SettingsRepository;
  /** Simulates an app restart: close the db, open it again on the same factory. */
  reopen(): Promise<Harness>;
}

export interface HarnessOptions {
  factory?: IDBFactory;
  name?: string;
  now?: number;
  zone?: string;
  clock?: Clock;
  zoneRef?: ZoneRef;
  uuids?: UuidSource;
}

let dbCounter = 0;

export async function openHarness(opts: HarnessOptions = {}): Promise<Harness> {
  const factory = opts.factory ?? new IDBFactory();
  const name = opts.name ?? `test-db-${++dbCounter}`;
  const clock: Clock =
    opts.clock ??
    ({
      t: opts.now ?? NOW,
      set(t: number) {
        this.t = t;
      },
      advance(ms: number) {
        this.t += ms;
      },
    } satisfies Clock);
  const zone: ZoneRef = opts.zoneRef ?? { current: opts.zone ?? NY };
  const uuids = opts.uuids ?? sequentialUuids();

  const db = await openDb({ name, indexedDB: factory, IDBKeyRange });
  const meta = await db.deviceMeta.get('deviceId');
  const deviceId = meta!.value as string;

  const deps: Deps = {
    now: () => clock.t,
    zone: () => zone.current,
    uuid: () => uuids.next(),
    deviceId,
  };

  const harness: Harness = {
    factory,
    name,
    db,
    clock,
    zone,
    uuids,
    deps,
    deviceId,
    entries: createEntryRepository(db, deps),
    settings: createSettingsRepository(db, deps),
    async reopen() {
      db.close();
      return openHarness({ factory, name, clock, zoneRef: zone, uuids });
    },
  };
  return harness;
}

/** Strips the local-only fields so results and stored records compare on synced fields. */
export function synced<T extends object>(rec: T): Omit<T, 'dirty' | 'localSeq'> {
  const { dirty: _d, localSeq: _l, ...rest } = rec as T & { dirty?: unknown; localSeq?: unknown };
  return rest as Omit<T, 'dirty' | 'localSeq'>;
}

/** Counts dirty records across entries, places and sharedSettings straight from the tables. */
export async function countDirtyInTables(db: AppDb): Promise<number> {
  const rows = [
    ...(await db.entries.toArray()),
    ...(await db.places.toArray()),
    ...(await db.sharedSettings.toArray()),
  ];
  return rows.filter((r) => r.dirty === 1).length;
}

export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * listByDay for tests, written so it works whether the repository takes the home
 * zone as a second argument (design 4.2, 6.2) or reads it from settings: it
 * passes the CURRENT homeZone setting both ways.
 */
export async function listDay(h: Harness, day: string): Promise<Entry[]> {
  const repo = h.entries as unknown as { listByDay(day: string, homeZone?: string): Promise<Entry[]> };
  return repo.listByDay(day, await h.settings.getHomeZone());
}
