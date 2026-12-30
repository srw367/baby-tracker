// The sync cases of docs/design/sync-and-server.md section 13 that need no screen (SYNC-08 to SYNC-18, vv-plan.md),
// and one test for each fault the simulation found (#242), with two phones and the real server (tests/sim/). Skipped
// without the server's Python unless BT_SIM_REQUIRE=1. Made-up data only.
import { IDBFactory } from 'fake-indexeddb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { python, startServer, type SimServer } from '../../sim/server';
import { World, type Phone, type Row } from '../../sim/world';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import { createBackupRepository } from '../../../src/repo/backup';
import type { NewEntryInput } from '../../../src/repo/entries';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

if (!python && process.env.BT_SIM_REQUIRE === '1') throw new Error('BT_SIM_REQUIRE=1 and no Python with the server packages was found');

describe.skipIf(!python)('sync cases with two phones and the real server', () => {
  let server: SimServer;
  let world: World;
  let a: Phone;
  let b: Phone;
  let seed = 9000;

  beforeAll(async () => {
    server = await startServer();
  }, 60_000);
  afterAll(async () => {
    await server?.stop();
  });
  beforeEach(async () => {
    world = new World(server, ++seed);
    await world.setup();
    [a, b] = world.phones as [Phone, Phone];
  });
  afterEach(async () => {
    await world.close();
  });

  // ---- What the parents and the network do ----------------------------------------

  /** A minute passes, then a parent does something on a phone. */
  async function does(p: Phone, what: string, act: () => Promise<unknown>): Promise<void> {
    world.t += MIN;
    await world.parent(p, what, act);
  }
  async function logs(p: Phone, input: NewEntryInput = { kind: 'diaper', details: { type: 'wet' } }): Promise<string> {
    let id = '';
    await does(p, 'log', async () => (id = (await p.entries.create(input)).entry.id));
    return id;
  }
  const notes = (p: Phone, id: string, comment: string) => does(p, 'edit the note', () => p.entries.update(id, { comment }));
  const connectBoth = async () => {
    await world.connect(a);
    await world.drain();
    await world.connect(b);
    await world.drain();
  };
  async function sync(...phones: Phone[]): Promise<void> {
    for (const p of phones) {
      world.t += 1000;
      void p.tabs[0]!.engine.syncNow();
      await world.drain();
    }
  }
  /** Both phones, twice each: whatever one stores, the other has. */
  const syncAll = (first = a, second = b) => sync(first, second, first, second);
  /** The request reaches the server and is stored; the answer never arrives. */
  async function syncAndLoseTheAnswer(p: Phone): Promise<void> {
    world.t += 1000;
    void p.tabs[0]!.engine.syncNow();
    await world.settle();
    await world.carry(world.flights.find((f) => f.phone === p)!, 80);
    await world.settle();
  }
  const connectAgain = async (p: Phone) => {
    await world.connect(p);
    await world.drain();
  };

  async function nightlyCopy(): Promise<string> {
    const name = `${world.database}-copy${++seed}`;
    await server.control('snapshot', { as: name });
    return name;
  }
  async function restore(copy: string, newServerId?: string, after = DAY): Promise<void> {
    world.t += after;
    await server.control('restore', { from: copy, keepCounter: !newServerId, ...(newServerId ? { server: newServerId } : {}) });
    await world.use(world.database);
  }

  async function backupFile(p: Phone): Promise<string> {
    const snapshot = await createBackupRepository(p.db, p.deps).readSnapshot();
    return JSON.stringify(buildExport(snapshot, { now: p.deps.now(), deviceId: p.deps.deviceId, appVersion: '0.3.0' }).file);
  }
  async function imports(p: Phone, text: string): Promise<void> {
    await does(p, 'import a backup', async () => {
      const repo = createBackupRepository(p.db, p.deps);
      const checked = checkImportText(text);
      if (!checked.ok) throw new Error(checked.refusal.reason);
      const planned = await repo.planImport(checked.checked);
      if (!planned.ok) throw new Error(planned.refusal.reason);
      await repo.applyImport(checked.checked, planned.plan, text.length);
    });
  }

  // ---- What is there ------------------------------------------------------------

  const row = async (p: Phone, id: string) => (await p.db.entries.get(id)) as unknown as Row | undefined;
  const onServer = (id: string) => world.current(`entries|${id}`)!.record;
  /** Both phones and the server hold the same note and deletion for this entry, and nothing of it waits. */
  async function same(id: string): Promise<Row> {
    const server = onServer(id);
    for (const p of [a, b]) {
      expect(await row(p, id), p.name).toMatchObject({ comment: server.comment, deleted: server.deleted, dirty: 0 });
    }
    return server;
  }
  /** The notes of the versions a parent was told about, on either phone. */
  async function told(id: string): Promise<unknown[]> {
    const lists = [...(await a.sync.notices()), ...(await b.sync.notices())];
    return lists.filter((n) => n.type === 'changed' && n.id === id).map((n) => n.other!.comment);
  }

  // ---- The cases -------------------------------------------------------------------

  test('SYNC-08 D-04 D-07 a lost answer, then an edit on the other phone', async () => {
    await connectBoth();
    const id = await logs(a);
    await syncAll();
    await notes(a, id, 'from Alex');
    await syncAndLoseTheAnswer(a);
    await sync(b);
    await notes(b, id, 'from Robin, who read it');
    await sync(b, a);
    expect((await same(id)).comment).toBe('from Robin, who read it');
    expect(await told(id)).toEqual([]);
    world.verify();
  });

  test('SYNC-09 D-09 D-12 first sync with a shared id that differs: the first one stays, the other is listed', async () => {
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'as logged' });
    await imports(b, await backupFile(a));
    await notes(b, id, 'changed on the second phone');
    await connectBoth();
    await syncAll();
    expect((await same(id)).comment).toBe('as logged');
    expect(await told(id)).toEqual(['changed on the second phone']);
    world.verify();
  });

  test.each([
    ['the fast phone starts it', 10, 0],
    ['the fast phone stops it', 0, 10],
  ])('SYNC-10 F-04 D-04 one timer, started and stopped on different phones: %s', async (_case, skewA, skewB) => {
    a.skew = skewA * MIN;
    b.skew = skewB * MIN;
    await connectBoth();
    let id = '';
    await does(a, 'start a nap', async () => (id = (await a.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null })).entry.id));
    await sync(a, b);
    await does(b, 'stop it', () => b.entries.stopTimer(id));
    await syncAll(b, a);
    const stopped = await same(id);
    expect(stopped.running).toBe(0);
    expect(stopped.end as number).toBeGreaterThanOrEqual(stopped.start as number);
    expect(await told(id)).toEqual([]);
    world.verify();
  });

  test.each(['the phone that changed it first', 'the other phone first'])(
    'SYNC-11 D-04 P-07 the server is restored from yesterday: %s',
    async (order) => {
      await connectBoth();
      const id = await logs(a);
      const gone = await logs(a);
      await syncAll();
      const yesterday = await nightlyCopy();
      await notes(a, id, 'today');
      const added = await logs(b, { kind: 'diaper', details: { type: 'dirty' }, comment: 'new today' });
      await does(a, 'delete', () => a.entries.softDelete(gone));
      await syncAll();
      await restore(yesterday);
      if (order.startsWith('the phone')) await syncAll(a, b);
      else await syncAll(b, a);
      expect((await same(id)).comment).toBe('today');
      expect((await same(added)).comment).toBe('new today');
      expect((await same(gone)).deleted).toBe(1);
      world.verify();
    },
  );

  test('SYNC-12 D-07 D-10 N-07 an old app against a new server: its entries are taken, newer records are left alone', async () => {
    await connectBoth();
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'before' });
    await syncAll();
    const earlier = await logs(b);
    await sync(b);
    await world.foreign('newer', 0); // a newer app changes one of the two entries
    const newerKey = [`entries|${id}`, `entries|${earlier}`].find((k) => world.current(k)!.record.schemaVersion === 5)!;
    const newerId = newerKey.split('|')[1]!;
    const newerNote = onServer(newerId).comment;
    const later = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'logged with the old app' });
    await notes(a, newerId, 'old app edits the newer entry');
    await sync(a);
    expect(onServer(later).comment).toBe('logged with the old app');
    expect(onServer(newerId).comment).toBe(newerNote);
    expect(await row(a, newerId)).toMatchObject({ comment: 'old app edits the newer entry', dirty: 1 });
    expect((await a.tabs[0]!.engine.status()).problem).toBe('update-app');
    world.verify();
  });

  test.each(['before it connects', 'after it has synced'])(
    'SYNC-13 D-09 D-05 an old backup imported on a reinstalled phone %s replaces nothing newer',
    async (when) => {
      await connectBoth();
      const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'old' });
      const gone = await logs(a);
      await syncAll();
      const file = await backupFile(a);
      await notes(a, id, 'newer');
      await does(a, 'delete', () => a.entries.softDelete(gone));
      await syncAll();
      a.factory = new IDBFactory();
      a.db.close();
      await world.boot(a);
      if (when === 'before it connects') await imports(a, file);
      await connectAgain(a);
      if (when !== 'before it connects') await imports(a, file);
      await syncAll();
      expect((await same(id)).comment).toBe('newer');
      expect((await same(gone)).deleted).toBe(1);
      world.verify();
    },
  );

  test('SYNC-14 D-07 the daily check finds a row that is missing on a phone', async () => {
    await connectBoth();
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'kept' });
    await syncAll();
    await b.db.entries.delete(id); // lost by something that is not the app
    await sync(b);
    expect(await row(b, id)).toBeUndefined();
    world.t += DAY + MIN;
    await sync(b, b);
    expect((await same(id)).comment).toBe('kept');
    expect((await b.tabs[0]!.engine.status()).mismatch).toBeNull();
    world.verify();
  });

  test('SYNC-15 D-04 a phone restored to an older day, edited twice and tried offline before it syncs', async () => {
    await connectBoth();
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'first' });
    await syncAll();
    const stores = ['entries', 'places', 'sharedSettings', 'deviceMeta'] as const;
    const olderDay = await Promise.all(stores.map((s) => a.db.table(s).toArray()));
    await notes(a, id, 'second');
    await syncAll();
    await a.db.transaction('rw', stores.map((s) => a.db.table(s)), async () => {
      for (const [i, s] of stores.entries()) {
        await a.db.table(s).clear();
        await a.db.table(s).bulkPut(olderDay[i]!);
      }
    });
    a.offline = true;
    await notes(a, id, 'on the old copy');
    await sync(a, a, a);
    await notes(a, id, 'on the old copy, again');
    await sync(a, a);
    a.offline = false;
    await syncAll();
    const now = (await same(id)).comment;
    expect([now, ...(await told(id))].sort()).toEqual(['on the old copy, again', 'second']);
    world.verify();
  });

  test('SYNC-16 D-11 a home time zone chosen on one phone reaches the other', async () => {
    await does(a, 'set the home zone', () => a.settings.setHomeZone('America/Chicago'));
    await connectBoth();
    await syncAll();
    expect(await b.settings.getHomeZone()).toBe('America/Chicago');
    await does(b, 'set the home zone', () => b.settings.setHomeZone('America/Los_Angeles'));
    await syncAll(b, a);
    expect(await a.settings.getHomeZone()).toBe('America/Los_Angeles');
    world.verify();
  });

  test('SYNC-17 D-04 P-07 the server is restored twice in a row', async () => {
    await connectBoth();
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'one' });
    await syncAll();
    const first = await nightlyCopy();
    await notes(a, id, 'two');
    await syncAll();
    await restore(first);
    await sync(a); // notices, and begins to bring it back
    await notes(b, id, 'three');
    await restore(first);
    await syncAll();
    const now = (await same(id)).comment;
    expect([now, ...(await told(id))]).toContain('three');
    expect([now, ...(await told(id))]).toContain('two');
    world.verify();
  });

  test('SYNC-18 D-04 P-07 the server is restored and a phone is connected again before it syncs', async () => {
    await connectBoth();
    const id = await logs(a);
    await syncAll();
    const yesterday = await nightlyCopy();
    await does(a, 'delete', () => a.entries.softDelete(id));
    await syncAll();
    await restore(yesterday);
    await connectAgain(a);
    await syncAll();
    expect((await same(id)).deleted).toBe(1);
    world.verify();
  });

  // ---- Joining another server (section 5.3, last paragraph) --------------------------

  test('SYNC-11 D-09 D-04 a restored copy with a new server id: nothing is lost after both phones join it', async () => {
    await connectBoth();
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'in the copy' });
    await syncAll();
    const copy = await nightlyCopy();
    await notes(b, id, 'from Robin, lost with the server');
    await syncAll(b, a);
    await restore(copy, a.deps.uuid());
    // Unsent, and made on a rev that only the old server gave: stored as an ordinary edit, and this phone is told nothing.
    await notes(a, id, 'from Alex, unsent');
    await connectAgain(a);
    expect(onServer(id).comment).toBe('from Alex, unsent');
    expect((await a.sync.notices()).filter((n) => n.id === id)).toEqual([]);
    // The other phone offers its copy of the lost version when it joins, and is told that it was not taken.
    await connectAgain(b);
    await syncAll();
    expect((await same(id)).comment).toBe('from Alex, unsent');
    expect(await told(id)).toContain('from Robin, lost with the server');
    world.verify();
  });

  /**
   * Another, unrelated database that holds the same entry under the same id, because a third phone imported a backup
   * and changed it there. It was filled before this phone's last sync with its own server.
   */
  async function elsewhere(id: string): Promise<{ home: string; other: string }> {
    const home = world.database;
    await world.unrelatedServer(a, async (third) => {
      await does(third, 'edit', () => third.entries.update(id, { comment: 'written on the other server' }));
    });
    const other = world.database;
    await world.use(home);
    return { home, other };
  }

  // FAULT, high. No seed: the random runs excuse whatever was on another server, so these two tests are the history.
  // A parent sees: after "join", the other database's entry holds this phone's text; no notice on either phone.
  // Suspect: section 5.3, last paragraph (joining keeps each row's `rev`): a rev of one server means nothing on another.
  // A restored copy with a new id loses nothing here (the SYNC-11 test above), but the phone with the unsent edit is told
  // nothing.
  test('SYNC D-09 D-04 FAULT joining an unrelated server: a synced entry replaces a different one without a word', async () => {
    await world.connect(a);
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'first' });
    await sync(a);
    const { other } = await elsewhere(id);
    await notes(a, id, 'synced to the first server');
    await sync(a);
    await world.use(other);
    await connectAgain(a);
    await sync(a, a);
    const kept = [onServer(id).comment, ...(await told(id))];
    expect(kept).toContain('written on the other server');
  });

  test('SYNC D-09 D-04 FAULT joining an unrelated server: an unsent edit replaces a different entry without a word', async () => {
    await world.connect(a);
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'first' });
    await sync(a);
    const { other } = await elsewhere(id);
    await notes(a, id, 'synced to the first server');
    await sync(a);
    await notes(a, id, 'not sent yet');
    await world.use(other);
    await connectAgain(a);
    await sync(a, a);
    const kept = [onServer(id).comment, ...(await told(id))];
    expect(kept).toContain('written on the other server');
  });

  // ---- Faults found by the simulation (#242) ------------------------------------------

  // FAULT, medium. Seed 3032 (BT_SIM_KNOWN=1 BT_SIM_SEED=3032): restore, one parent saves and syncs, restore again, the
  // other phone offers its copy first, then this one. A parent sees: their edit is gone from both phones, no notice.
  // Suspect: `_decide_offer` in server/baby_server/decide.py (section 5.3, rule 3a): a higher `rev` does not mean the phone
  // had seen the other edit, and an offer records no `beat`.
  test('D-04 D-07 FAULT server restored twice: one parent\'s edit replaces the other\'s and nobody is told', async () => {
    await connectBoth();
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'first' });
    await syncAll();
    const yesterday = await nightlyCopy();
    await notes(b, id, 'from Robin');
    await sync(b); // Alex's phone has not fetched it
    await restore(yesterday);
    await notes(a, id, 'from Alex');
    await sync(a);
    await restore(yesterday);
    await syncAll(b, a);
    const kept = [(await same(id)).comment, ...(await told(id))];
    expect(kept).toContain('from Alex');
    expect(kept).toContain('from Robin');
  });

  // FAULT, medium. Seed 1450: the same rule when the restored database could not take over the rev counter and the old
  // server's clock had run ahead. A parent sees: the other phone's older copy replaces their unsent edit, no notice.
  test('D-04 D-07 FAULT a new server id after the server clock ran ahead: an old copy replaces an unsent edit', async () => {
    await connectBoth();
    const yesterday = await nightlyCopy();
    world.serverSkew = 3 * 60 * MIN;
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'first' });
    await syncAll();
    world.serverSkew = 0;
    await notes(a, id, 'corrected, not sent yet');
    await restore(yesterday, a.deps.uuid(), MIN); // the old database could not be read, so revs start anew
    await connectAgain(a);
    await connectAgain(b);
    await syncAll();
    const kept = [(await same(id)).comment, ...(await told(id))];
    expect(kept).toContain('corrected, not sent yet');
  });

  // Fixed (ADR 0075). Seed 2536, 10 steps: each phone starts a timer, both connect, export. No phone could import the file.
  test('D-09 F-04 FAULT a backup made while each phone\'s nap timer runs cannot be imported', async () => {
    await connectBoth();
    const nap = (p: Phone) => does(p, 'start a nap', () => p.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null }));
    await nap(a);
    await nap(b); // before either has the other's
    await syncAll();
    const running = ((await a.db.entries.toArray()) as unknown as Row[]).filter((r) => r.running === 1);
    expect(running).toHaveLength(2); // both run and both show (section 4.2)
    const checked = checkImportText(await backupFile(a));
    expect(checked.ok ? 'readable' : checked.refusal.reason).toBe('readable');
  });

  test('D-09 F-04 a phone with its own running nap imports a backup with another phone\'s: both run, each can be stopped', async () => {
    const nap = (p: Phone) => does(p, 'start a nap', () => p.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null }));
    await nap(a);
    await nap(b);
    await imports(b, await backupFile(a));
    const both = await b.entries.listRunning();
    expect(both).toHaveLength(2);
    for (const e of both) await does(b, 'stop it', () => b.entries.stopTimer(e.id));
    expect(await b.entries.listRunning()).toEqual([]);
  });

  // Fixed. Seed 2330, 7 steps: both hold an entry from one backup, one deletes it before connecting. One sync
  // failed ("bad reply"): the server leaves `record` out of `merged` when it equals what was sent, as section 2 says.
  test('D-07 D-05 FAULT a deletion that matches the server\'s entry: the app rejects the whole reply', async () => {
    a.skew = 10 * MIN; // so a delete on the other phone, whose clock is right, leaves updatedAt at createdAt
    const id = await logs(a);
    await imports(b, await backupFile(a));
    await world.connect(a);
    await world.drain();
    await does(b, 'delete it', () => b.entries.softDelete(id));
    await connectAgain(b);
    expect(onServer(id).deleted).toBe(1);
    expect(await row(b, id)).toMatchObject({ deleted: 1, dirty: 0 });
  });

  // Fixed. Seed 4133, 15 steps: a reply is still under way, the server is restored, another tab syncs, then the old
  // reply arrives. The row took a `rev` no server has, until the daily check.
  test('D-04 D-07 FAULT a reply from before a server restore arrives late and puts an old rev back', async () => {
    await world.connect(a);
    await world.drain();
    const empty = await nightlyCopy();
    const id = await logs(a);
    world.t += 1000;
    void a.tabs[0]!.engine.syncNow();
    await world.settle();
    const first = world.flights[0]!;
    await world.carry(first, 65); // the server stored it; the answer is still under way
    await restore(empty);
    world.t += 1000;
    void a.tabs[1]!.engine.syncNow();
    await world.settle();
    await world.carry(world.flights.find((f) => f !== first)!, 0);
    await world.settle();
    const rev = world.current(`entries|${id}`)!.rev;
    expect((await row(a, id))!.rev).toBe(rev);
    await world.carry(first, 65);
    await world.drain();
    expect((await row(a, id))!.rev).toBe(rev);
  });

  test('D-04 D-07 a lower rev in a reply that is not late is taken: a new server after a clock that ran ahead', async () => {
    await connectBoth();
    const empty = await nightlyCopy();
    world.serverSkew = 3 * 60 * MIN;
    const id = await logs(a);
    await syncAll();
    const ahead = (await row(a, id))!.rev as number;
    world.serverSkew = 0;
    await restore(empty, a.deps.uuid(), MIN);
    await connectAgain(a);
    await connectAgain(b);
    await syncAll();
    const rev = world.current(`entries|${id}`)!.rev;
    expect(rev).toBeLessThan(ahead);
    for (const p of [a, b]) expect((await row(p, id))!.rev, p.name).toBe(rev);
  });

  /**
   * A slow network and nothing else: the phone sends, the app is left and sends again, the second request arrives
   * first and its answer is lost, then the first arrives. The server answers `new-number`, the phone takes a new phone
   * number and sends what is unsent once more. `meanwhile` is what the parent does before that.
   */
  async function overtaken(p: Phone, meanwhile: () => Promise<void>): Promise<void> {
    world.t += 1000;
    void p.tabs[0]!.engine.syncNow();
    await world.settle();
    p.tabs[0]!.engine.hide();
    await world.settle();
    await meanwhile();
    const [first, second] = world.flights.filter((f) => f.phone === p);
    await world.carry(second!, 80); // stored, the answer is lost
    await world.settle();
    await world.carry(first!, 0);
    await world.drain();
    p.tabs[0]!.engine.open();
    await world.drain();
  }

  // FAULT, high. Seed 1248, 11 steps. A parent sees: Undo works, and a moment later the undone change is back on both
  // phones; no notice. Suspect: section 3.3 gives a new phone number, so the phone's own stored version counts as another
  // phone's and row 9 of decide() (decide.py line 199) takes the Undo for "changed nothing". The same number change comes
  // from connecting again and from the 500 id bound.
  test('D-04 N-09 FAULT an Undo while the change is on its way is dropped without a word, and the change comes back', async () => {
    await connectBoth();
    const id = await logs(a); // a wet diaper
    await syncAll();
    let undo!: Awaited<ReturnType<typeof a.entries.update>>['undo'];
    await does(a, 'change it to dirty', async () => (undo = (await a.entries.update(id, { details: { type: 'dirty' } })).undo));
    await overtaken(a, () => does(a, 'Undo', () => a.entries.undoLast(undo)));
    await syncAll();
    expect(onServer(id).details).toEqual({ type: 'wet' });
    expect((await row(a, id))!.details).toEqual({ type: 'wet' });
  });

  // FAULT, medium. Seed 12, 6 steps (there with a changed detail). A parent sees: the timer they stopped runs again; the
  // stopped version is only in the "Changed on both" list. Suspect: the same new number; row 7 (decide.py line 183) then
  // keeps the running version, since the phone knows no `rev`.
  test('D-04 F-04 FAULT a Stop is undone by sync when the start was still on its way: the timer runs again', async () => {
    await connectBoth();
    let id = '';
    await does(a, 'start a nap', async () => (id = (await a.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null })).entry.id));
    await overtaken(a, () => does(a, 'stop it', () => a.entries.stopTimer(id)));
    await syncAll();
    expect(onServer(id).running).toBe(0);
    expect((await row(a, id))!.running).toBe(0);
  });

  // Fixed. Seed 54, 4 steps (needs an unreadable record): deleted here and "synced"; the other phone and the server kept it.
  test('D-05 F-07 FAULT deleting an entry this app cannot read never reaches the other phone', async () => {
    await connectBoth();
    await world.foreign('odd', 0);
    await syncAll();
    const id = ((await a.db.entries.toArray()) as unknown as Row[])[0]!.id as string;
    await does(a, 'delete the unreadable entry', () => a.entries.softDelete(id));
    await syncAll();
    world.t += DAY + MIN;
    await syncAll();
    expect(onServer(id).deleted).toBe(1);
    expect((await row(b, id))!.deleted).toBe(1);
  });

  test('D-05 D-04 deleting a row that is damaged on this phone only: the server deletes its own version and keeps the values', async () => {
    await connectBoth();
    const id = await logs(a, { kind: 'diaper', details: { type: 'wet' }, comment: 'kept' });
    await syncAll();
    await a.db.entries.update(id, { details: { type: 'damaged' } } as never); // by something that is not the app
    await does(a, 'delete it', () => a.entries.softDelete(id));
    await syncAll();
    expect(onServer(id)).toMatchObject({ deleted: 1, comment: 'kept', details: { type: 'wet' } });
    for (const p of [a, b]) expect(await row(p, id), p.name).toMatchObject({ deleted: 1, dirty: 0, details: { type: 'wet' } });
    expect(await a.sync.notices()).toEqual([]);
  });
});
