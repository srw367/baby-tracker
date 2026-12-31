// sync-and-server.md section 4.5 (ADR 0077) with two phones and the real server (tests/sim/): both phones ask about a
// conflict, and the first answer settles it. Skipped without the server's Python unless BT_SIM_REQUIRE=1. Made-up data only.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { python, startServer, type SimServer } from '../../sim/server';
import { World, type Phone, type Row } from '../../sim/world';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import { createBackupRepository } from '../../../src/repo/backup';
import type { NewEntryInput } from '../../../src/repo/entries';
import type { NoticeAnswer, NoticeUndo, SyncNotice } from '../../../src/repo/sync';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const ORIGINAL = 'as logged';
const ALEX = 'from Alex';
const ROBIN = 'from Robin';

if (!python && process.env.BT_SIM_REQUIRE === '1') throw new Error('BT_SIM_REQUIRE=1 and no Python with the server packages was found');

describe.skipIf(!python)('a conflict question on both phones, with the real server', () => {
  let server: SimServer;
  let world: World;
  let a: Phone;
  let b: Phone;
  let seed = 26_600;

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
    await world.connect(a);
    await world.drain();
    await world.connect(b);
    await world.drain();
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await world.close();
  });

  // ---- What the parents do ----------------------------------------------------------

  async function does(p: Phone, what: string, act: () => Promise<unknown>): Promise<void> {
    world.t += MIN;
    await world.parent(p, what, act);
  }
  async function logs(p: Phone, input: NewEntryInput = { kind: 'diaper', comment: ORIGINAL, details: { type: 'wet' } }): Promise<string> {
    let id = '';
    await does(p, 'log', async () => (id = (await p.entries.create(input)).entry.id));
    return id;
  }
  const notes = (p: Phone, id: string, comment: string) => does(p, 'edit the note', () => p.entries.update(id, { comment }));
  const del = (p: Phone, id: string) => does(p, 'delete', () => p.entries.softDelete(id));
  async function sync(...phones: Phone[]): Promise<void> {
    for (const p of phones) {
      world.t += 1000;
      void p.tabs[0]!.engine.syncNow();
      await world.drain();
    }
  }
  /** Both phones, twice each: whatever one stores, the other has. */
  const syncAll = (first = a, second = b) => sync(first, second, first, second);

  /** Both change the entry unseen; Alex's change arrives later, counts, and replaces Robin's. Both have then heard. */
  async function conflict(id: string, winner = ALEX, replaced = ROBIN): Promise<void> {
    await notes(b, id, replaced);
    await notes(a, id, winner);
    await sync(b, a, b);
  }
  /** An entry both have, with a conflict on it that both ask about. */
  async function conflicted(): Promise<string> {
    const id = await logs(a);
    await syncAll();
    await conflict(id);
    return id;
  }

  const questions = async (p: Phone): Promise<SyncNotice[]> => (await p.sync.notices()).filter((n) => n.type === 'changed');
  const others = async (p: Phone) => (await questions(p)).map((n) => n.other!.comment).sort();
  /** A tap on the question about the version that says `about`. */
  async function answers(p: Phone, answer: NoticeAnswer, about?: string): Promise<NoticeUndo> {
    const shown = (await questions(p)).find((n) => about === undefined || n.other!.comment === about);
    expect(shown, `${p.name} asks about ${about ?? 'it'}`).toBeDefined();
    let undo: NoticeUndo | null = null;
    await does(p, `answer ${answer}`, async () => (undo = await p.sync.answer(shown!.key, answer, shown!.version)));
    expect(undo, `${answer} on ${p.name}`).not.toBeNull();
    return undo!;
  }
  const undoes = (p: Phone, undo: NoticeUndo) => does(p, 'undo the answer', undo);

  // ---- What is there ------------------------------------------------------------

  const row = async (p: Phone, id: string) => (await p.db.entries.get(id)) as unknown as Row;
  const seenAs = async (p: Phone, id: string) => {
    const { comment, deleted, running } = await row(p, id);
    return { comment, deleted, running };
  };
  /** Both phones hold the same entry, and neither has anything waiting. */
  async function same(id: string): Promise<{ comment: unknown; deleted: unknown; running: unknown }> {
    expect(await seenAs(b, id)).toEqual(await seenAs(a, id));
    for (const p of [a, b]) expect((await p.sync.counts()).waiting, p.name).toBe(0);
    return seenAs(a, id);
  }
  async function asked(...expected: [string[], string[]]): Promise<void> {
    expect([await others(a), await others(b)]).toEqual(expected);
  }
  const nothingAsked = () => asked([], []);
  /** The live copies Bring back or Undo made, as both phones hold them. */
  const copies = async (p: Phone, id: string) =>
    ((await p.db.entries.toArray()) as unknown as Row[]).filter((e) => e.id !== id && e.deleted === 0);

  // ---- The cases -------------------------------------------------------------------

  test('D-12.77 D-04 both phones ask about one conflict', async () => {
    const id = await conflicted();
    await asked([ROBIN], [ROBIN]);
    expect(await same(id)).toMatchObject({ comment: ALEX });
    world.verify();
  });

  test.each([
    ['keep', 'a'], ['keep', 'b'], ['use-other', 'a'], ['use-other', 'b'], ['bring-back', 'a'], ['bring-back', 'b'],
  ] as const)('D-12.77 D-04 %s on phone %s: gone on the other after one sync', async (answer, who) => {
    const id = await conflicted();
    if (answer === 'bring-back') {
      await del(a, id);
      await syncAll();
    }
    const [p, q] = who === 'a' ? [a, b] : [b, a];
    await answers(p, answer);
    await sync(p, q);
    await nothingAsked();
    const entry = await same(id);
    expect(entry).toMatchObject({ comment: answer === 'use-other' ? ROBIN : ALEX, deleted: answer === 'bring-back' ? 1 : 0 });
    if (answer === 'bring-back') {
      expect((await copies(a, id)).map((e) => e.comment)).toEqual([ROBIN]);
      expect((await copies(b, id)).map((e) => e.comment)).toEqual([ROBIN]);
    }
    await syncAll();
    await nothingAsked();
    world.verify();
  });

  test.each([
    ['keep', 'keep', 'a'], ['keep', 'keep', 'b'], ['keep', 'use-other', 'a'], ['keep', 'use-other', 'b'],
    ['use-other', 'keep', 'a'], ['use-other', 'keep', 'b'], ['use-other', 'use-other', 'a'], ['use-other', 'use-other', 'b'],
  ] as const)('D-12.78 D-04 apart: %s on Alex\'s phone, %s on Robin\'s, %s syncs first', async (onA, onB, first) => {
    const id = await conflicted();
    await answers(a, onA);
    await answers(b, onB);
    await (first === 'a' ? syncAll(a, b) : syncAll(b, a));
    await nothingAsked();
    expect(await same(id)).toMatchObject({ comment: onA === 'keep' && onB === 'keep' ? ALEX : ROBIN, deleted: 0 });
    world.verify();
  });

  test.each(['a', 'b'] as const)('D-12.79 D-04 a third edit on phone %s, which knows the winner: the one question stays', async (who) => {
    const id = await conflicted();
    const [p, q] = who === 'a' ? [a, b] : [b, a];
    const old = (await questions(q))[0]!;
    await notes(p, id, 'a third');
    await sync(p, q, p);
    await asked([ROBIN], [ROBIN]);
    expect(await same(id)).toMatchObject({ comment: 'a third' });
    // An answer to the old picture is refused: nothing is written.
    await does(q, 'tap the old picture', () => q.sync.answer(old.key, 'use-other', old.version));
    expect(await same(id)).toMatchObject({ comment: 'a third' });
    await asked([ROBIN], [ROBIN]);
    world.verify();
  });

  /** Robin changes it again without having seen Alex's winning version: a second conflict on the one entry. */
  async function twoConflicts(): Promise<string> {
    const id = await logs(a);
    await syncAll();
    await notes(b, id, ROBIN);
    await notes(a, id, ALEX);
    await sync(b, a);
    await notes(b, id, 'from Robin again');
    await sync(b, a, b);
    return id;
  }

  test('D-12.79 D-12.81 a third edit not knowing the winner: two questions, each settled by itself', async () => {
    const id = await twoConflicts();
    await asked([ALEX, ROBIN], [ALEX, ROBIN]);
    await answers(a, 'keep', ROBIN);
    await sync(a, b);
    await asked([ALEX], [ALEX]);
    await answers(b, 'keep', ALEX);
    await sync(b, a);
    await nothingAsked();
    expect(await same(id)).toMatchObject({ comment: 'from Robin again' });
    world.verify();
  });

  test('D-12.79 D-04 Use the other version against an unseen edit: one new question, the first stays settled', async () => {
    const id = await conflicted();
    await answers(a, 'use-other');
    await notes(b, id, 'a third');
    await sync(a, b, a);
    await asked([ROBIN], [ROBIN]); // the version the edit replaced is the one Alex chose
    expect(await same(id)).toMatchObject({ comment: 'a third' });
    for (const p of [a, b]) expect((await p.db.sharedSettings.toArray()).filter((s) => s.key.startsWith('pair:gone:'))).toHaveLength(1);
    await answers(b, 'keep');
    await sync(b, a);
    await nothingAsked();
    world.verify();
  });

  /** Alex deletes, Robin changes unseen: the entry stays deleted, and the deletion's values are the replaced version. */
  async function deletedConflict(): Promise<string> {
    const id = await logs(a);
    await syncAll();
    await del(a, id);
    await notes(b, id, ROBIN);
    await sync(a, b, a);
    return id;
  }

  test.each(['before', 'after'] as const)('D-12.80 D-05 the entry deleted %s the conflict: Bring back on one phone', async (when) => {
    let id: string;
    if (when === 'before') id = await deletedConflict();
    else {
      id = await conflicted();
      await del(b, id);
      await syncAll();
    }
    for (const p of [a, b]) expect((await questions(p)).map((n) => n.answers)).toEqual([['keep', 'bring-back']]);
    await answers(b, 'bring-back');
    await sync(b, a);
    await nothingAsked();
    expect(await same(id)).toMatchObject({ deleted: 1 });
    for (const p of [a, b]) expect((await copies(p, id)).map((e) => e.comment)).toEqual([when === 'before' ? ORIGINAL : ROBIN]);
    world.verify();
  });

  test('D-12.80 D-05 Bring back on both while apart: two copies, and "Logged twice?" asks', async () => {
    const id = await deletedConflict();
    await answers(a, 'bring-back');
    await answers(b, 'bring-back');
    await syncAll();
    await nothingAsked();
    for (const p of [a, b]) {
      expect(await copies(p, id)).toHaveLength(2);
      expect((await p.entries.questions()).map((q) => q.ask)).toEqual(['twice']);
    }
    world.verify();
  });

  // ---- A phone that starts over, or goes back -----------------------------------------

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
  /** Delivers one reply at a time, and notes what the phone asks after each. */
  async function watching(p: Phone): Promise<string[]> {
    const shown: string[] = [];
    await world.settle();
    for (let n = 0; world.flights.length > 0 && n < 50; n++) {
      await world.carry(world.flights[0]!, 0);
      await world.settle();
      shown.push(JSON.stringify(await others(p)));
    }
    return shown;
  }

  /**
   * Two conflicts, on two entries: the first settled by Alex, the second open. More than one page of other entries stands
   * between them and the answer. `before` runs on Robin's phone while it knows the entries and no conflict.
   */
  async function oneSettledOneOpen(before: () => Promise<unknown> = async () => {}): Promise<void> {
    const x = await logs(a);
    const y = await logs(a);
    await syncAll();
    await before();
    await conflict(x, ALEX, 'settled');
    await conflict(y, ALEX, 'open');
    await world.step(['bulk', 0, 0, 7]); // 630 diapers on Alex's phone
    await sync(a);
    await answers(a, 'keep', 'settled');
    await sync(a);
  }
  const ONLY_OPEN = JSON.stringify(['open']);
  const neverButOpen = (shown: string[]) => {
    expect(shown.length).toBeGreaterThan(1); // more than one page
    expect(shown.filter((s) => s !== '[]' && s !== ONLY_OPEN)).toEqual([]);
    expect(shown.at(-1)).toBe(ONLY_OPEN);
  };

  test('D-12.83 D-07 a wiped phone shows nothing before its first sync is finished, then only what is open', async () => {
    await oneSettledOneOpen();
    await world.step(['wipe', 1, 0, 0]);
    await world.connect(b);
    const shown = await watching(b);
    neverButOpen(shown);
    expect(shown.slice(0, -1).every((s) => s === '[]')).toBe(true);
    world.verify();
  }, 60_000);

  test('D-12.83 D-07 a phone restored to an older day shows only what is open, also between two pages', async () => {
    await oneSettledOneOpen(() => world.step(['psnap', 1, 0, 0]));
    await world.step(['prestore', 1, 0, 0]);
    void b.tabs[0]!.engine.syncNow();
    neverButOpen(await watching(b));
    world.verify();
  }, 60_000);

  test('D-12.83 D-12 a new number, and connecting again, change nothing', async () => {
    await oneSettledOneOpen();
    await sync(b);
    await world.step(['bound', 1, 0, 0]); // 500 requests without an answer
    await sync(b);
    await asked(['open'], ['open']);
    await world.connect(b);
    await world.drain();
    await asked(['open'], ['open']);
    world.verify();
  }, 60_000);

  test('D-12.83 D-09 a backup with answers, imported on a new phone: only what is open', async () => {
    const x = await logs(a);
    const y = await logs(a);
    await syncAll();
    await conflict(x, ALEX, 'settled');
    await conflict(y, ALEX, 'open');
    await answers(a, 'keep', 'settled');
    await sync(a);
    const file = await backupFile(a);
    await world.step(['wipe', 1, 0, 0]);
    await imports(b, file);
    await world.connect(b);
    await world.drain();
    await syncAll();
    await asked(['open'], ['open']);
    world.verify();
  });

  // ---- The server is restored -----------------------------------------------------------

  async function nightlyCopy(): Promise<string> {
    const name = `${world.database}-copy${++seed}`;
    await server.control('snapshot', { as: name });
    return name;
  }
  async function restore(copy: string, newServerId?: string): Promise<void> {
    world.t += DAY;
    await server.control('restore', { from: copy, readable: !newServerId, server: newServerId });
    await world.use(world.database);
  }
  /** The other phone connects again if it was told of another server. */
  async function back(...phones: Phone[]): Promise<void> {
    for (const p of phones) {
      await sync(p);
      if ((await p.sync.state())?.stopped) {
        await world.connect(p);
        await world.drain();
      }
    }
    await syncAll(phones[0]!, phones[1]!);
  }

  test.each(['a', 'b'] as const)('D-12.85 BKP-02 restored to between a conflict and its answer, %s syncs first', async (first) => {
    const id = await conflicted();
    const copy = await nightlyCopy();
    await answers(a, 'keep');
    await sync(a, b);
    await restore(copy);
    await (first === 'a' ? back(a, b) : back(b, a));
    await nothingAsked();
    expect(await same(id)).toMatchObject({ comment: ALEX });
    world.verify();
  });

  test('D-12.85 BKP-02 restored to before the conflict: an open question stays listed, a settled one stays settled', async () => {
    const x = await logs(a);
    const y = await logs(a);
    await syncAll();
    const copy = await nightlyCopy();
    await conflict(x, ALEX, 'settled');
    await conflict(y, ALEX, 'open');
    await answers(a, 'keep', 'settled');
    await sync(a, b);
    await restore(copy);
    await back(a, b);
    for (const p of [a, b]) {
      const about = await others(p);
      expect(about, p.name).toContain('open');
      expect(about, p.name).not.toContain('settled');
      // What the offers replaced in the old copy is asked about too (5.3).
      expect(about.filter((c) => c !== 'open'), p.name).toEqual([ORIGINAL, ORIGINAL]);
    }
    world.verify();
  });

  test('D-12.85 BKP-02 restored to before the conflict and the replaced phone offers first: both are asked once more', async () => {
    const id = await logs(a);
    await syncAll();
    const copy = await nightlyCopy();
    await notes(b, id, ROBIN);
    await notes(a, id, ALEX);
    await sync(b, a);
    await answers(a, 'keep');
    await sync(a); // Robin's phone has not heard of any of it
    await restore(copy);
    await back(b, a);
    for (const p of [a, b]) expect(await others(p), p.name).toContain(ROBIN);
    expect(await same(id)).toMatchObject({ comment: ALEX });
    world.verify();
  });

  test('D-12.85 BKP-02 restored with a new server id: what was settled is not asked again, what was open once', async () => {
    const x = await logs(a);
    const y = await logs(a);
    await syncAll();
    await conflict(x, ALEX, 'settled');
    await conflict(y, ALEX, 'open');
    await answers(a, 'keep', 'settled');
    await sync(a, b);
    await restore(await nightlyCopy(), '99999999-9999-4999-8999-999999999999');
    await back(a, b);
    await asked(['open'], ['open']);
    world.verify();
  });

  // ---- Timers ---------------------------------------------------------------------------

  async function startsSleep(p: Phone): Promise<string> {
    let id = '';
    await does(p, 'start a sleep', async () => (id = (await p.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null })).entry.id));
    return id;
  }

  test('D-12.90 F-04 both stop one timer: both ask, and one answer settles it', async () => {
    const id = await startsSleep(a);
    await syncAll();
    await does(a, 'stop', () => a.entries.stopTimer(id));
    world.t += 5 * MIN;
    await does(b, 'stop', () => b.entries.stopTimer(id));
    await sync(a, b, a);
    for (const p of [a, b]) expect(await questions(p), p.name).toHaveLength(1);
    await answers(a, 'keep');
    await sync(a, b);
    await nothingAsked();
    expect(await same(id)).toMatchObject({ running: 0 });
    world.verify();
  });

  test('D-12.90 F-04 a running copy of a stopped timer is not offered', async () => {
    const id = await startsSleep(a);
    await syncAll();
    await notes(b, id, ROBIN);
    await does(a, 'stop', () => a.entries.stopTimer(id));
    await sync(b, a, b);
    for (const p of [a, b]) expect((await questions(p)).map((n) => [n.other!.running, n.answers])).toEqual([[1, ['keep']]]);
    world.verify();
  });

  // ---- Undo ------------------------------------------------------------------------------

  test.each([
    ['keep', 'before'], ['keep', 'after'], ['use-other', 'before'], ['use-other', 'after'], ['bring-back', 'before'], ['bring-back', 'after'],
  ] as const)('N-09.40 Undo of %s, %s the other phone synced: the question is back on both', async (answer, when) => {
    const id = await conflicted();
    if (answer === 'bring-back') {
      await del(b, id);
      await syncAll();
    }
    const before = await seenAs(a, id);
    const undo = await answers(a, answer);
    await sync(a);
    if (when === 'after') await sync(b);
    await undoes(a, undo);
    await syncAll();
    await asked([ROBIN], [ROBIN]);
    expect(await same(id)).toEqual(before);
    if (answer === 'bring-back') for (const p of [a, b]) expect(await copies(p, id)).toEqual([]);
    world.verify();
  });

  test.each([
    ['keep', 'keep', 'a', false], ['keep', 'keep', 'b', false], ['keep', 'keep', 'a', true],
    ['use-other', 'keep', 'a', false], ['use-other', 'keep', 'b', false], ['keep', 'use-other', 'a', false],
  ] as const)('N-09.40 apart, %s and %s, the first takes its own back (%s syncs first, it had synced: %s)', async (onA, onB, first, sent) => {
    await conflicted();
    const undo = await answers(a, onA);
    if (sent) await sync(a);
    await answers(b, onB);
    await undoes(a, undo);
    await (first === 'a' ? syncAll(a, b) : syncAll(b, a));
    // Settled on both, or open only on the phone that pressed Undo.
    expect(await questions(b)).toEqual([]);
    expect((await questions(a)).length).toBeLessThanOrEqual(1);
    world.verify();
  });

  // ---- The same version replaced twice (ADR 0086, #297) ----------------------------------

  /** The private parts of the simulation that the cases below use: its questions, and its check of them (4.5). */
  const simulation = () => world as unknown as { questions(): { names: string[] }[]; checkQuestions(): Promise<void> };

  test.each([
    ['3 hours ahead', 'as it is'],
    ['3 hours ahead', 'wiped and connected again'],
    ['right', 'as it is'],
    ['right', 'wiped and connected again'],
  ] as const)('D-12.100 D-04 #297 one phone\'s clock was %s when it logged, the other phone %s: both ask about the new conflict', async (clock, then) => {
    // While the real time is behind the entry's createdAt, every edit gets it as updatedAt: a version made again is the same.
    a.skew = clock === 'right' ? 0 : 3 * 60 * MIN;
    const id = await logs(a);
    await syncAll();
    a.skew = 0;
    await conflict(id);
    await asked([ROBIN], [ROBIN]);
    await answers(b, 'use-other'); // Robin's version again
    const { createdAt, updatedAt } = await row(b, id);
    expect(updatedAt === createdAt, 'the edit is held at createdAt').toBe(clock !== 'right');
    await notes(a, id, 'unseen'); // Alex has not heard of the answer
    await sync(b, a, b);
    expect(await same(id)).toMatchObject({ comment: 'unseen' });
    if (then === 'wiped and connected again') {
      await world.step(['wipe', 1, 0, 0]);
      await world.connect(b);
      await world.drain();
      await syncAll();
    }
    await asked([ROBIN], [ROBIN]);
    await simulation().checkQuestions(); // it judges by the newest name too
    world.verify();
    await answers(b, 'keep');
    await sync(b, a);
    await nothingAsked();
    await simulation().checkQuestions();
    world.verify();
  });

  test('D-12.104 D-04 #297 a restore loses the newer version a phone knows of: it asks once more, and the simulation\'s check agrees', async () => {
    a.skew = 3 * 60 * MIN;
    const id = await logs(a);
    await syncAll();
    a.skew = 0;
    await conflict(id);
    await asked([ROBIN], [ROBIN]);
    await world.step(['snap', 0, 0, 0]);
    await answers(b, 'use-other'); // Robin's version again, the same JSON
    await notes(a, id, 'unseen');
    await sync(b, a);
    await world.step(['restore', 0, 0, 0]);
    await sync(a, b);
    expect(await others(a)).toContain(ROBIN); // Alex has heard of the lost version, and asks once more
    await simulation().checkQuestions();
    world.verify();
  });

  // The simulation's own rule (tests/sim/world.ts): it accepts a phone that does not ask after an Undo only when this
  // parent's last word is an answer and the other phone asks. A phone that does not ask is made up here.
  test.each([
    ['one phone, whose parent last answered', 'one', 'answered', false],
    ['one phone, whose parent last took an answer back', 'one', 'took back', true],
    ['both phones, though each parent last answered', 'both', 'answered', true],
  ] as const)('D-12.101 #297 the simulation\'s check, after an Undo, with no question on %s', async (_name, hidden, word, reported) => {
    await conflicted();
    const undo = await answers(a, 'keep');
    await sync(a, b);
    await undoes(a, undo);
    await sync(a, b);
    await asked([ROBIN], [ROBIN]);
    const sim = simulation();
    for (const name of sim.questions()[0]!.names) {
      a.did.set(name, word);
      b.did.set(name, 'answered');
    }
    for (const p of hidden === 'both' ? [a, b] : [a]) vi.spyOn(p.sync, 'notices').mockResolvedValue([]);
    await sim.checkQuestions();
    if (reported) expect(() => world.verify()).toThrow(/does not ask .* no answer is on the server/);
    else world.verify();
  });
});
