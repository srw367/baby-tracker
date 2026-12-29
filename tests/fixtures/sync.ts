// Helpers for the sync tests (sync-and-server.md sections 2 to 5): a connected phone, hand-made replies, raw rows and a
// write that fails on demand. Made-up data only. The server's answers are written by hand in each test: these helpers
// decide nothing.
import { IDBObjectStore } from 'fake-indexeddb';
import { vi } from 'vitest';
import { createBackupRepository } from '../../src/repo/backup';
import { createSyncRepository } from '../../src/repo/sync';
import type { Applied, PrepareOptions, PreparedRequest, SyncNotice, SyncRepository } from '../../src/repo/sync';
import type { PushItem, SyncReply, SyncResult, SyncTable, Totals } from '../../src/sync/protocol';
import { rawDump, rawGet, rawPut } from './backup-harness';
import type { Dump } from './backup-harness';
import { NOW } from './builders';
import type { Rec } from './export-builders';
import { openHarness } from './harness';
import type { Harness, HarnessOptions } from './harness';

export const SERVER = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
export const OTHER_SERVER = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
export const TOKEN = 'made-up-token-for-tests-0123456789abcdef';
export const APP = '0.4.0';

/** Server revisions, as the server makes them: ms of its clock. R(1) = 1,800,000,000,001. */
export const R = (n: number): number => 1_800_000_000_000 + n;

export interface Phone extends Harness {
  sync: SyncRepository;
}

export const withSync = (h: Harness): Phone => Object.assign(h, { sync: createSyncRepository(h.db, h.deps) });

/** A phone that was never connected. */
export async function openPhone(opts: HarnessOptions = {}): Promise<Phone> {
  return withSync(await openHarness(opts));
}

/** A connected phone that synced and checked just now, so no check of section 3.4 is due. */
export async function connectedPhone(opts: HarnessOptions = {}): Promise<Phone> {
  const h = await openPhone(opts);
  await h.sync.connect({ token: TOKEN, deviceId: h.deviceId, server: SERVER });
  await setState(h, { lastSyncAt: NOW, checkedAt: NOW });
  return h;
}

/** The app closed and opened again. */
export const restart = async (h: Phone): Promise<Phone> => withSync(await h.reopen());

/** deviceMeta 'sync' as stored (section 3.5). */
export const stored = async (h: Harness): Promise<Rec> =>
  ((await rawGet(h.factory, h.name, 'deviceMeta', 'sync'))?.value ?? {}) as Rec;

export async function setState(h: Harness, patch: Rec): Promise<void> {
  await rawPut(h.factory, h.name, 'deviceMeta', { key: 'sync', value: { ...(await stored(h)), ...patch } });
}

export const row = async (h: Harness, id: string, table: SyncTable = 'entries'): Promise<Rec> =>
  (await rawGet(h.factory, h.name, table, id)) as Rec;

/** Puts a stored row: a synced record plus local state. Default: unsent, never synced, localSeq 1. */
export async function put(h: Harness, rec: Rec, local: Rec = {}, table: SyncTable = 'entries'): Promise<void> {
  await rawPut(h.factory, h.name, table, { ...rec, dirty: 1, localSeq: 1, ...local });
}

/** A row the server has: rev set, nothing unsent. */
export const putSynced = (h: Harness, rec: Rec, rev: number, local: Rec = {}, table: SyncTable = 'entries') =>
  put(h, { ...rec, rev }, { dirty: 0, localSeq: 2, ...local }, table);

export const dump = (h: Harness): Promise<Dump> => rawDump(h.factory, h.name);

export async function prepare(h: Phone, opts: Partial<PrepareOptions> = {}): Promise<PreparedRequest> {
  const sent = await h.sync.prepare({ appVersion: APP, ...opts });
  if (!sent) throw new Error('nothing was prepared');
  return sent;
}

export const itemId = (i: PushItem): string => String(i.table === 'sharedSettings' ? i.record.key : i.record.id);
export const ids = (sent: PreparedRequest): string[] => sent.request.push.map(itemId);
export const item = (sent: PreparedRequest, id: string): PushItem | undefined => sent.request.push.find((i) => itemId(i) === id);

export const ZERO_TOTALS: Totals = {
  entries: { count: 0, sum: 0 },
  places: { count: 0, sum: 0 },
  sharedSettings: { count: 0, sum: 0 },
};

/** `stored`, with rev R(1000 + position) and the sent seq, unless the test says otherwise. */
export function result(i: PushItem, n: number, over: Partial<SyncResult> = {}): SyncResult {
  return { table: i.table, id: itemId(i), outcome: 'stored', rev: R(1000 + n), seq: i.seq, ...over };
}

/** A reply to `sent`: by default every item is stored and there is nothing else. */
export function reply(sent: PreparedRequest, over: Partial<SyncReply> = {}): SyncReply {
  return {
    server: sent.request.server,
    now: NOW,
    appVersion: APP,
    backupAt: null,
    results: sent.request.push.map((i, n) => result(i, n)),
    beaten: [],
    records: [],
    since: sent.request.since,
    more: false,
    totals: ZERO_TOTALS,
    ...over,
  };
}

/** A reply that only brings records (`table` entries unless given), with `since` at the last one. */
export function fetched(
  sent: PreparedRequest,
  records: { rev: number; record: Rec; table?: SyncTable }[],
  over: Partial<SyncReply> = {},
): SyncReply {
  return reply(sent, {
    records: records.map((r) => ({ table: r.table ?? 'entries', rev: r.rev, record: r.record })),
    since: records.at(-1)?.rev ?? sent.request.since,
    ...over,
  });
}

/** Fetches `records` in one round. */
export async function pull(h: Phone, records: { rev: number; record: Rec; table?: SyncTable }[]): Promise<Applied | null> {
  const sent = await prepare(h);
  return h.sync.apply(sent, fetched(sent, records));
}

export const noticesOf = async (h: Phone, type: SyncNotice['type']): Promise<SyncNotice[]> =>
  (await h.sync.notices()).filter((n) => n.type === type);

export const exportSnapshot = (h: Harness) => createBackupRepository(h.db, h.deps).readSnapshot();

/**
 * Makes the `n`th write (put or add, any table) from now on fail, as a full disk or a killed app would. Returns a count of
 * the writes tried. vi.restoreAllMocks() takes it away.
 */
export function failWrite(n: number): { writes: number } {
  const seen = { writes: 0 };
  for (const method of ['put', 'add'] as const) {
    const real = IDBObjectStore.prototype[method] as (...args: unknown[]) => unknown;
    vi.spyOn(IDBObjectStore.prototype, method).mockImplementation(function (this: IDBObjectStore, ...args: unknown[]) {
      seen.writes += 1;
      if (seen.writes === n) throw new DOMException('made-up failure', 'QuotaExceededError');
      return real.apply(this, args) as never;
    });
  }
  return seen;
}
