// Dexie schema (design 4.1, 7). SCHEMA_VERSION is the Dexie version, the
// `schemaVersion` on every record and on every export (ADR 0010).
// Every released version stays declared here. A change to tables, indexes or
// record shape bumps SCHEMA_VERSION, adds a db.version(N).stores(...).upgrade(...)
// that maps records through migrations/vNNN.ts (a failure is rethrown as Dexie.UpgradeError, N-07.8), and adds the frozen schema
// snapshot under tests/fixtures/schema/.
import Dexie from 'dexie';
import type { DexieOptions, Table } from 'dexie';
import type { DeviceMeta, EntryRecord, PlaceRecord, SharedSettingRecord } from '../domain/types';

import { SCHEMA_VERSION } from '../domain/schema-version';
import { migrateRecord } from './migrations';
import { createPendingWrites } from './pending-writes';
import type { PendingWrites } from './pending-writes';

export { SCHEMA_VERSION };

export class AppDb extends Dexie {
  entries!: Table<EntryRecord, string>;
  places!: Table<PlaceRecord, string>;
  sharedSettings!: Table<SharedSettingRecord, string>;
  deviceMeta!: Table<DeviceMeta, string>;
  /** The rw transactions still running (#75, design pwa-shell.md 9.5); whenIdle() waits for reads and opens too (#153). */
  readonly writes: PendingWrites;
  /** Set by openDb once the database is open. Called once, at the first open after that which fails. */
  onReopenFailed?: (error: unknown) => void;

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

    // Version 2 (#33): solids is a new entry kind; tables and indexes are unchanged. The upgrade stamps schemaVersion 2 on every
    // record through the migration chain. Dexie ignores the return value of modify's callback, so the result is assigned to
    // ctx.value. The upgrade is not a user edit: updatedAt, dirty and localSeq are left as they were.
    this.version(2)
      .stores({
        entries: 'id, start, [kind+start], running, dirty',
        places: 'id, dirty',
        sharedSettings: 'key, dirty',
        deviceMeta: 'key',
      })
      .upgrade(async (tx) => {
        try {
          for (const table of ['entries', 'places', 'sharedSettings'] as const) {
            await tx.table(table).toCollection().modify((record: unknown, ctx: { value: unknown }) => {
              ctx.value = migrateRecord(record, table, 1, 2);
            });
          }
        } catch (e) {
          // Dexie rejects open() with whatever was thrown, which a plain Error would hide from the boot error screen.
          // Rethrown as Dexie's UpgradeError (fixed text: no record content), the transaction aborts and the data stays at v1.
          throw new Dexie.UpgradeError('The data upgrade to version 2 failed', e as Error);
        }
      });

    this.version(3)
      .stores({
        entries: 'id, start, [kind+start], running, dirty',
        places: 'id, dirty',
        sharedSettings: 'key, dirty',
        deviceMeta: 'key',
      })
      .upgrade(async (tx) => {
        try {
          for (const table of ['entries', 'places', 'sharedSettings'] as const) {
            await tx.table(table).toCollection().modify((record: unknown, ctx: { value: unknown }) => {
              ctx.value = migrateRecord(record, table, 2, 3);
            });
          }
        } catch (e) {
          throw new Dexie.UpgradeError('The data upgrade to version 3 failed', e as Error);
        }
      });
  }
}
