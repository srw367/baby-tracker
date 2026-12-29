// Dexie schema (design 4.1, 7). SCHEMA_VERSION is the Dexie version, the
// `schemaVersion` on every record and on every export (ADR 0010).
// Every released version stays declared here. A change to tables, indexes or
// record shape bumps SCHEMA_VERSION, adds a db.version(N).stores(...).upgrade(upgradeTo(N)) with a pure step in
// migrations/vNNN.ts, and adds the frozen schema snapshot under tests/fixtures/schema/. Every version from 2 on declares the
// upgrade, even one that only adds a store (design data-model-and-storage.md 7.4.5 rule 4).
import Dexie from 'dexie';
import type { DexieOptions, Table, Transaction } from 'dexie';
import type { DeviceMeta, EntryRecord, PlaceRecord, SharedSettingRecord } from '../domain/types';

import { SCHEMA_VERSION } from '../domain/schema-version';
import { migrateRecord } from './migrations';
import { createPendingWrites } from './pending-writes';
import type { PendingWrites } from './pending-writes';

export { SCHEMA_VERSION };

/** Who is told how an upgrade is going; set by openDb while it opens (design 7.4.2). */
export interface UpgradeReport {
  /** Called once per upgrade transaction, before any record is read. */
  upgrading(): void;
  /** Records written so far. */
  progress(recordsDone: number): void;
}

const VERSIONED_TABLES = ['entries', 'places', 'sharedSettings'] as const;

/** A failing screen must not abort the upgrade. */
function report(call: () => void): void {
  try {
    call();
  } catch {
    // Only the display is lost.
  }
}

export class AppDb extends Dexie {
  entries!: Table<EntryRecord, string>;
  places!: Table<PlaceRecord, string>;
  sharedSettings!: Table<SharedSettingRecord, string>;
  deviceMeta!: Table<DeviceMeta, string>;
  /** The rw transactions still running (#75, design pwa-shell.md 9.5); whenIdle() waits for reads and opens too (#153). */
  readonly writes: PendingWrites;
  /** Set by openDb once the database is open. Called once, at the first open after that which fails. */
  onReopenFailed?: (error: unknown) => void;
  /** Set by openDb until the database is open. */
  upgradeReport?: UpgradeReport;

  constructor(name: string, options?: DexieOptions) {
    super(name, options);

    // Every rw transaction is counted until it settles. The caller gets Dexie's own promise back.
    const writes = createPendingWrites();
    this.writes = writes;
    const run = this.transaction as unknown as (...args: unknown[]) => PromiseLike<unknown>;
    this.transaction = function (this: Dexie, ...args: unknown[]) {
      const result = run.apply(this, args);
      if (/^(rw|readwrite)/.test(String(args[0]))) writes.track(result);
      return result;
    } as never; // Dexie's overloaded signature, unchanged

    // Every transaction, reads and live queries included, holds whenIdle() until it ends: a read may be the first half of a
    // tap, and closing under it would lose the write that follows (design data-model-and-storage.md 7.4.8, #153).
    this.use({
      stack: 'dbcore',
      name: 'open-transactions',
      create: (core) => ({
        ...core,
        transaction(stores, mode, options) {
          const tx = core.transaction(stores, mode, options);
          const done = writes.hold(); // only once it exists: a throw leaves no hold
          const events = tx as unknown as EventTarget;
          events.addEventListener('complete', done);
          events.addEventListener('abort', done);
          return tx;
        },
      }),
    });

    // Dexie calls open() again after the browser closed the connection, and stays closed if that fails (design 7.4.2).
    // A waiting reload runs a macrotask after the last write (writes.whenIdle), so a failure is told before it.
    const failed = (error: unknown) => {
      const tell = this.onReopenFailed;
      this.onReopenFailed = undefined;
      tell?.(error);
    };
    const open = this.open;
    this.open = function (this: Dexie) {
      const done = writes.hold(); // an open in flight at the final close would keep its connection (#153)
      const result = open.apply(this);
      // Followed by a native promise: if the listener throws, a Dexie promise would swallow the error.
      void (async () => {
        try {
          const failure = await result.then(
            (db) => (db.backendDB() ? undefined : { error: new Dexie.DatabaseClosedError('The database closed while it was opening') }),
            (error: unknown) => ({ error }),
          );
          if (failure) failed(failure.error);
        } finally {
          done();
        }
      })();
      return result;
    };

    this.version(1).stores({
      entries: 'id, start, [kind+start], running, dirty',
      places: 'id, dirty',
      sharedSettings: 'key, dirty',
      deviceMeta: 'key',
    });

    // One pass (design 7.4.2): Dexie calls the pending versions' upgrades oldest first, all with the same transaction. The
    // first call says where the database started; only the newest version's call touches records, and writes each once
    // through the whole step chain. The callback stays a native async function: Dexie looks for that.
    const upgrades = new WeakMap<Transaction, { from: number; done: number }>();
    const upgradeTo = (version: number) => async (tx: Transaction) => {
      let run = upgrades.get(tx);
      if (!run) {
        run = { from: version - 1, done: 0 };
        upgrades.set(tx, run);
        // Outside the transaction's zone, so that the screen's own promises aren't part of the upgrade.
        report(() => Dexie.ignoreTransaction(() => this.upgradeReport?.upgrading()));
      }
      if (version < SCHEMA_VERSION) return; // schema changes only
      const { from } = run;
      try {
        for (const table of VERSIONED_TABLES) {
          // Dexie ignores the return value of modify's callback, so the result is assigned to ctx.value. An upgrade is not a
          // user edit: updatedAt, rev, dirty, localSeq and deleted are left as they were.
          await tx.table(table).toCollection().modify((record: unknown, ctx: { value: unknown }) => {
            // A record older than the database (written there by an old build) starts at its own version, so it skips no step.
            const own = (record as { schemaVersion?: unknown }).schemaVersion;
            const start = typeof own === 'number' && Number.isInteger(own) && own >= 1 ? Math.min(own, from) : from;
            ctx.value = migrateRecord(record, table, start, SCHEMA_VERSION);
            const done = (run.done += 1);
            report(() => this.upgradeReport?.progress(done));
          });
        }
      } catch (e) {
        // Dexie rejects open() with whatever was thrown, which a plain Error would hide from the boot error screen.
        // Rethrown as Dexie's UpgradeError (fixed text: no record content), the transaction aborts and the data stays as it was.
        // A browser that aborts with writes still queued leaves Dexie to fail on something else, and only the transaction says
        // why. Nothing but storage full is taken from it, so no other failure is ever named that.
        const abort = tx.idbtrans.error;
        const cause = abort?.name === 'QuotaExceededError' ? abort : e;
        throw new Dexie.UpgradeError(`The data upgrade to version ${SCHEMA_VERSION} failed`, cause as Error);
      }
    };

    // Version 2 (#33): solids is a new entry kind; tables and indexes are unchanged.
    this.version(2)
      .stores({
        entries: 'id, start, [kind+start], running, dirty',
        places: 'id, dirty',
        sharedSettings: 'key, dirty',
        deviceMeta: 'key',
      })
      .upgrade(upgradeTo(2));

    // Version 3 (#71): medicine and temperature entry kinds; tables and indexes are unchanged.
    this.version(3)
      .stores({
        entries: 'id, start, [kind+start], running, dirty',
        places: 'id, dirty',
        sharedSettings: 'key, dirty',
        deviceMeta: 'key',
      })
      .upgrade(upgradeTo(3));

    // Version 4 (#156b): growth and outing entry kinds and the 'baby' setting; tables and indexes are unchanged.
    this.version(4)
      .stores({
        entries: 'id, start, [kind+start], running, dirty',
        places: 'id, dirty',
        sharedSettings: 'key, dirty',
        deviceMeta: 'key',
      })
      .upgrade(upgradeTo(4));
  }
}
