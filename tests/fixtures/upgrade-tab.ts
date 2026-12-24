// Fixtures for #153 (design data-model-and-storage.md 7.4.8): the app running on a fresh database with a fixed clock, and
// another tab's upgrade that is held open until the test says how it ends. Synthetic data only.
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { onTestFinished } from 'vitest';
import { createEntryRepository } from '../../src/repo/entries';
import type { EntryRepository } from '../../src/repo/entries';
import { openApp, spy } from './newer-database';
import { until } from './second-context';

export const DEVICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const DIAPER = { kind: 'diaper', details: { type: 'wet' } } as const;

/** The timer starts at 9:00 p.m. in New York, Stop is tapped 25 minutes later, and the clock reads 9:30. */
export const START = Date.UTC(2027, 0, 16, 2, 0);
export const TAP = START + 25 * 60_000;
const NOW_AT = START + 30 * 60_000;

let n = 0;

export async function runningApp(extra: Record<string, unknown> = {}) {
  const factory = new IDBFactory();
  const name = `upgrade-tab-${++n}`;
  const s = spy(factory);
  const db = await openApp(s.factory, name, extra);
  const entries = createEntryRepository(db, { now: () => NOW_AT, zone: () => 'America/New_York', uuid: () => crypto.randomUUID(), deviceId: DEVICE });
  /** Connections the app's side has closed so far. */
  const closes = () => s.log.filter((e) => e.what === 'closed').length;
  /** The browser closes the connection, as it may for a page in the background. */
  const closedByBrowser = async () => {
    forceCloseDatabase(db.backendDB() as never);
    await until(() => !db.isOpen(), 'the app learns that the connection closed');
  };
  return { factory, name, s, db, entries, closes, closedByBrowser };
}

export type RunningApp = Awaited<ReturnType<typeof runningApp>>;

export const timers = {
  sleep: (entries: EntryRepository) => entries.startSleep({ type: 'nap', rating: null, settleMinutes: null }, { start: START }),
  'breast feed': (entries: EntryRepository) => entries.startBreastFeed('left', { start: START }),
};

/** Stop as both running screens do it: read the entry again, then stop it at the tapped time. */
export async function stopAsTheScreenDoes(entries: EntryRepository, id: string, at: number) {
  if (!(await entries.get(id))) throw new Error('no running entry');
  return entries.stopTimer(id, at);
}

/** Another tab asks for `version`; its upgrade stays running, once it can start, until `finish` says how it ends. */
export function heldUpgrade(factory: IDBFactory, name: string, version: number) {
  let end: 'commit' | 'abort' | undefined;
  let running = false;
  const req = factory.open(name, version);
  req.onupgradeneeded = () => {
    const tx = req.transaction as unknown as IDBTransaction;
    const spin = () => {
      const count = tx.objectStore('entries').count();
      count.onsuccess = () => {
        running = true;
        if (end === undefined) spin();
        else if (end === 'abort') tx.abort();
      };
    };
    spin();
  };
  const done = new Promise<'committed' | 'failed'>((resolve) => {
    req.onsuccess = () => {
      req.result.close();
      resolve('committed');
    };
    req.onerror = (event) => {
      (event as unknown as Event).preventDefault();
      resolve('failed');
    };
  });
  onTestFinished(() => void (end ??= 'abort'));
  return {
    running: () => running,
    finish(how: 'commit' | 'abort') {
      end = how;
      return done;
    },
  };
}
