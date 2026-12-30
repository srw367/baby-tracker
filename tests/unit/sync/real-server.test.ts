// One round of the app's sync against the real home server on this computer: two phones (fake IndexedDB), pair, log,
// edit on both, delete, sync until quiet. Skipped unless a Python with the server's packages is there: server/.venv
// (server/README.md) or BT_SERVER_PYTHON. BT_SERVER_PORT picks the port, else a free one. Made-up data only.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { createSyncEngine } from '../../../src/sync/engine';
import { sendHome } from '../../../src/sync/http';
import { MIN } from '../../fixtures/builders';
import { openPhone, type Phone } from '../../fixtures/sync';
import type { Rec } from '../../fixtures/export-builders';

const SERVER_DIR = resolve('server');
const python = [process.env.BT_SERVER_PYTHON, join(SERVER_DIR, '.venv', 'Scripts', 'python.exe'), join(SERVER_DIR, '.venv', 'bin', 'python')]
  .find((p): p is string => !!p && existsSync(p));
const SERVE = [
  'import sys',
  'from pathlib import Path',
  'from baby_server.api import HomeServer',
  "HomeServer(Path(sys.argv[1]), Path(sys.argv[2]), version='0.3.0').serve(port=int(sys.argv[3]))",
].join('\n');
const TABLES = ['entries', 'places', 'sharedSettings'] as const;

const freePort = () =>
  new Promise<number>((done) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => done(port));
    });
  });

describe.skipIf(!python)('D-02 D-04 D-05 two phones and the real server', () => {
  let dir: string;
  let database: string;
  let server: ChildProcess | undefined;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'bt-real-'));
    database = join(dir, 'baby.sqlite');
    mkdirSync(join(dir, 'app'));
    const port = Number(process.env.BT_SERVER_PORT) || (await freePort());
    const origin = `http://127.0.0.1:${port}`;
    const realFetch = globalThis.fetch;
    // As the app is served: its own path, no host.
    vi.stubEnv('BASE_URL', '/baby-tracker/');
    vi.stubGlobal('fetch', (path: string, init?: RequestInit) => realFetch(origin + path, init));
    server = spawn(python!, ['-c', SERVE, database, join(dir, 'app'), String(port)], { cwd: SERVER_DIR, stdio: 'inherit' });
  });

  afterAll(async () => {
    if (server && server.exitCode === null) {
      const gone = once(server, 'exit');
      server.kill();
      await gone;
    }
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  const setupCode = (name: 'iphone' | 'android') => {
    const out = execFileSync(python!, ['-m', 'baby_server.cli', '--db', database, 'phones', 'add', name], { cwd: SERVER_DIR, encoding: 'utf8' });
    return /^Setup code for \w+: (\S+)/.exec(out)![1]!;
  };

  async function phone(name: 'iphone' | 'android') {
    const h = await openPhone({ now: Date.now() });
    h.deps.uuid = () => randomUUID(); // two phones must not make the same ids
    const engine = createSyncEngine({
      repo: h.sync,
      send: sendHome,
      now: () => h.clock.t,
      after: () => () => {}, // every round is asked for here
      appVersion: '0.3.0',
      deviceId: h.deviceId,
    });
    const code = setupCode(name);
    await vi.waitFor(async () => expect(await engine.connect(code)).toEqual({ result: 'connected' }), { timeout: 15_000, interval: 200 });
    await engine.settled();
    return { h, engine };
  }
  type Side = Awaited<ReturnType<typeof phone>>;

  async function quiet(...sides: Side[]): Promise<void> {
    for (let i = 0; i < 3; i++) {
      for (const s of sides) {
        await s.engine.syncNow();
        expect((await s.engine.status()).problem).toBeNull();
      }
    }
    for (const s of sides) {
      expect(await s.engine.status()).toMatchObject({ waiting: 0, refused: [], damaged: 0, mismatch: null });
    }
  }

  /** Every record of a phone as `table:id -> record`, without what only the phone keeps; Home as seeded is not shared. */
  async function records(h: Phone): Promise<Record<string, Rec>> {
    const all: Record<string, Rec> = {};
    for (const table of TABLES) {
      for (const row of (await h.db.table(table).toArray()) as Rec[]) {
        if (row.rev === null && (row.id === 'home' || row.key === 'homeZone')) continue;
        const { dirty, localSeq: _seq, doseHistoryConfirmed: _confirmed, ...rec } = row;
        expect(dirty).toBe(0);
        all[`${table}:${String(rec.id ?? rec.key)}`] = rec;
      }
    }
    return all;
  }

  /** The newest version of every record on the server, with its rev. */
  function onServer(): Record<string, Rec> {
    const db = new DatabaseSync(database, { readOnly: true });
    try {
      const rows = db
        .prepare('SELECT tbl, id, rev, body FROM versions AS v WHERE rev = (SELECT MAX(rev) FROM versions WHERE tbl = v.tbl AND id = v.id)')
        .all() as { tbl: string; id: string; rev: number; body: string }[];
      return Object.fromEntries(rows.map((r) => [`${r.tbl}:${r.id}`, { ...(JSON.parse(r.body) as Rec), rev: r.rev }]));
    } finally {
      db.close();
    }
  }

  test('D-04 D-05 log, edit on both, delete: the same records on both phones and on the server', async () => {
    const a = await phone('iphone');
    const b = await phone('android');

    const diaper = (await a.h.entries.create({ kind: 'diaper', details: { type: 'wet' } })).entry;
    const sleep = (await a.h.entries.create({ kind: 'sleep', start: a.h.clock.t - 90 * MIN, end: a.h.clock.t - 30 * MIN, details: { type: 'nap', rating: null, settleMinutes: null } })).entry;
    const other = (await b.h.entries.create({ kind: 'diaper', details: { type: 'dirty' } })).entry;
    await quiet(a, b);
    expect(Object.keys(await records(b.h)).sort()).toEqual([diaper, sleep, other].map((e) => `entries:${e.id}`).sort());

    // Both change the same entry before either has heard of the other's change, and one entry each.
    for (const s of [a, b]) s.h.clock.advance(MIN);
    await a.h.entries.update(diaper.id, { comment: 'note from the first phone' });
    await b.h.entries.update(diaper.id, { comment: 'note from the second phone' });
    await a.h.entries.update(other.id, { details: { type: 'both' } });
    await b.h.entries.update(sleep.id, { comment: 'made-up nap note' });
    await quiet(a, b);

    await b.h.entries.softDelete(sleep.id);
    await quiet(a, b);

    const first = await records(a.h);
    expect(await records(b.h)).toEqual(first);
    expect(onServer()).toEqual(first);
    expect(Object.keys(first)).toHaveLength(3);
    expect(first[`entries:${sleep.id}`]).toMatchObject({ deleted: 1, comment: 'made-up nap note' });
    expect(first[`entries:${other.id}`]).toMatchObject({ details: { type: 'both' }, deleted: 0 });
    // Of the two notes one is the entry's, and the other is told to a parent: neither is lost silently.
    const told = [...(await a.h.sync.notices()), ...(await b.h.sync.notices())].filter((n) => n.type === 'changed');
    const notes = [first[`entries:${diaper.id}`]!.comment, ...told.filter((n) => n.id === diaper.id).map((n) => n.other!.comment)];
    expect(new Set(notes)).toEqual(new Set(['note from the first phone', 'note from the second phone']));
  }, 60_000);
});
