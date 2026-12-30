// D-12.61 (docs/design/same-event.md 9.4): rows 6, 7, 11, 12, 19 and 21 to 28 of the table in 5.3, with two phones and the
// real server (tests/sim/), reconnecting in both orders; row 19 also with the correction sent before the deletion. Each
// row's parents act while neither phone syncs. Both phones must then hold the "both ways" state and ask the same.
// Skipped without the server's Python unless BT_SIM_REQUIRE=1. A logged a (2.5 mL), B logged b (5 mL). Made-up data only.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { Ask, Question } from '../../../src/domain/same-event';
import type { NewEntryInput } from '../../../src/repo/entries';
import { brief } from '../../fixtures/twice';
import { python, startServer, type SimServer } from '../../sim/server';
import { World, type Phone, type Row } from '../../sim/world';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** A third author, as of an entry that came from a third phone's backup. */
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

if (!python && process.env.BT_SIM_REQUIRE === '1') throw new Error('BT_SIM_REQUIRE=1 and no Python with the server packages was found');

describe.skipIf(!python)('D-12.61 the rows of 5.3 with two phones and the real server', () => {
  let server: SimServer;
  let world: World;
  let a: Phone;
  let b: Phone;
  let seed = 12_610;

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
    await world.close();
  });

  // ---- What the parents do -----------------------------------------------------------

  async function does<T>(p: Phone, what: string, act: () => Promise<T>): Promise<T> {
    world.t += MIN;
    let done!: T;
    let failed: unknown;
    await world.parent(p, what, () =>
      act().then(
        (v) => void (done = v),
        (e: unknown) => {
          failed = e;
          throw e;
        },
      ),
    );
    if (failed) throw failed;
    return done;
  }
  async function sync(...phones: Phone[]): Promise<void> {
    for (const p of phones) {
      world.t += 1000;
      void p.tabs[0]!.engine.syncNow();
      await world.drain();
    }
  }

  const medicine = (start: number, ml: number, name = 'Tylenol'): NewEntryInput => ({
    kind: 'medicine',
    start,
    details: { medicineName: name, medicineProductId: null, dose: { value: ml, unit: 'ml' }, temperatureEntryId: null },
  });
  const diaper = (start: number): NewEntryInput => ({ kind: 'diaper', start, details: { type: 'wet' } });
  const logs = (p: Phone, input: NewEntryInput) => does(p, 'log', async () => (await p.entries.create(input)).entry.id);
  /** Each phone logs its own entry, then both have both. */
  async function two(x?: NewEntryInput, y?: NewEntryInput) {
    const t = world.t - HOUR;
    const ids = [await logs(a, x ?? medicine(t, 2.5)), await logs(b, y ?? medicine(t + 12 * MIN, 5))] as const;
    await sync(a, b, a);
    return ids;
  }

  /** The pair as the screen would hold it: the stored rows as they are now. */
  async function question(p: Phone, ask: Ask, first: string, second: string): Promise<Question> {
    const shown = async (id: string) => {
      const { dirty: _d, localSeq, doseHistoryConfirmed: _c, ...entry } = (await p.db.entries.get(id))!;
      return { entry: entry as Question['a']['entry'], localSeq };
    };
    return { ask, a: await shown(first), b: await shown(second), nearby: [] };
  }
  const keep = (p: Phone, kept: string, other: string) =>
    does(p, 'keep one', async () => p.entries.keepOne(await question(p, 'twice', kept, other), kept));
  const keepBoth = (p: Phone, x: string, y: string) =>
    does(p, 'keep both', async () => p.entries.keepBoth(await question(p, 'twice', x, y)));
  const bringBack = async (p: Phone, x: string, y: string) =>
    (await does(p, 'bring back', async () => p.entries.bringBack(await question(p, 'gone', x, y), x)));
  const leave = (p: Phone, x: string, y: string) =>
    does(p, 'leave deleted', async () => p.entries.leaveDeleted(await question(p, 'gone', x, y)));
  const del = (p: Phone, id: string) => does(p, 'delete', () => p.entries.softDelete(id));

  // ---- What each phone then holds and asks -------------------------------------------

  async function state(p: Phone) {
    const rows = (await p.db.entries.toArray()) as unknown as Row[];
    const value = (e: Row) => (e.details as { dose?: { value: number } }).dose?.value ?? null;
    return {
      live: rows.filter((e) => e.deleted === 0).map((e) => [e.id as string, value(e)]).sort(),
      deleted: rows.filter((e) => e.deleted === 1).map((e) => e.id as string).sort(),
    };
  }
  const asked = async (p: Phone) => (await p.entries.questions()).map(brief);
  const q = (ask: string, ...ids: string[]): [string, string[]] => [ask, [...ids].sort()];
  const live = (...rows: [string, number | null][]) => rows.sort();

  async function both(st: { live: unknown[]; deleted: string[] }, questions?: [string, string[]][]) {
    for (const p of [a, b]) {
      expect(await state(p), p.name).toEqual({ live: st.live, deleted: [...st.deleted].sort() });
      if (questions) expect(await asked(p), p.name).toEqual(questions);
    }
    world.verify();
  }
  const named = async (p: Phone) => (await p.sync.notices()).filter((n) => n.type === 'deleted').map((n) => n.id).sort();

  // ---- The rows ----------------------------------------------------------------------

  describe.each([
    ['A reconnects first', false],
    ['B reconnects first', true],
  ])('%s', (_order, bFirst) => {
    const reconnect = () => (bFirst ? sync(b, a, b, a) : sync(a, b, a, b));
    async function rowSix() {
      const [x, y] = await two();
      await del(a, x);
      await del(b, y);
      await reconnect();
      return [x, y] as const;
    }

    test('D-12.61 row 6: A deletes a, B removes b: both deleted, both asked', async () => {
      const [x, y] = await two();
      await del(a, x);
      await keep(b, x, y);
      await reconnect();
      await both({ live: [], deleted: [x, y] }, [q('gone', x, y)]);
    });

    test('D-12.61 row 7: A keeps a, B keeps b: both deleted, both asked, each dose named', async () => {
      const [x, y] = await two();
      await keep(a, x, y);
      await keep(b, y, x);
      await reconnect();
      await both({ live: [], deleted: [x, y] }, [q('gone', x, y)]);
      expect(await named(a)).toEqual([x]);
      expect(await named(b)).toEqual([y]);
    });

    test('D-12.61 row 11: A keeps both, B keeps b: kept as two', async () => {
      const [x, y] = await two();
      await keepBoth(a, x, y);
      await keep(b, y, x);
      await reconnect();
      await both({ live: live([y, 5]), deleted: [x] }, [q('two', x, y)]);
    });

    test('D-12.61 row 12: A keeps both then deletes a, B keeps a: both asked', async () => {
      const [x, y] = await two();
      await keepBoth(a, x, y);
      await del(a, x);
      await keep(b, x, y);
      await reconnect();
      await both({ live: [], deleted: [x, y] }, [q('two', x, y)]);
    });

    test.each([
      ['', false],
      [', the correction sent before the deletion', true],
    ])("D-12.61 row 19%s: A moves a by 3 hours, B keeps b: both have A's values and ask", async (_n, sentFirst) => {
      const [x, y] = await two();
      const moved = world.t - 4 * HOUR;
      await does(a, 'move', () => a.entries.update(x, { start: moved }));
      if (sentFirst) await sync(a);
      await keep(b, y, x);
      await reconnect();
      await both({ live: live([y, 5]), deleted: [x] }, [q('changed', x, y)]);
      for (const p of [a, b]) expect((await p.db.entries.get(x))!.start).toBe(moved);
    });

    test('D-12.61 row 21: A brings back, undoes, leaves deleted; B brings back: the copy of B stays', async () => {
      const [x, y] = await rowSix();
      const mine = await bringBack(a, x, y);
      await does(a, 'undo', () => a.entries.undoLast(mine.undo));
      await leave(a, x, y);
      const theirs = (await bringBack(b, x, y)).copy!.id;
      await reconnect();
      await both({ live: live([theirs, 2.5]), deleted: [x, y, mine.copy!.id] }, []);
    });

    test('D-12.61 row 22: one phone logged a dose twice, each parent deletes a different one: both asked', async () => {
      const t = world.t - HOUR;
      const x = await logs(a, medicine(t, 2.5));
      const y = await logs(a, medicine(t + 4 * MIN, 2.5));
      await sync(a, b);
      await del(a, y);
      await del(b, x);
      await reconnect();
      await both({ live: [], deleted: [x, y] }, [q('gone', x, y)]);
    });

    test('D-12.61 row 23: A answers two doses, B deletes a: A is told a and both say kept as two', async () => {
      const [x, y] = await two();
      await keepBoth(a, x, y);
      await del(b, x);
      await reconnect();
      await both({ live: live([y, 5]), deleted: [x] }, [q('two', x, y)]);
      expect(await named(a)).toEqual([x]);
    });

    test('D-12.61 row 24: a chosen entry that was also kept as two with b does not account for b', async () => {
      const [x, y] = await two();
      const z = await does(a, 'take from a third phone', async () => {
        const { id } = (await a.entries.create(medicine(world.t - HOUR + 20 * MIN, 1))).entry;
        await a.db.entries.update(id, { createdBy: C });
        return id;
      });
      await sync(a, b);
      await keep(a, z, x);
      await keepBoth(b, y, z);
      await keep(b, x, y);
      await reconnect();
      await both({ live: live([z, 1]), deleted: [x, y] });
      for (const p of [a, b]) expect((await asked(p)).flatMap(([, ids]) => ids), p.name).toContain(y);
      expect(await asked(a)).toEqual(await asked(b));
    });

    test('D-12.61 row 25: two copies with different doses are asked about', async () => {
      const [x, y] = await rowSix();
      const one = (await bringBack(a, x, y)).copy!;
      await does(a, 'correct the dose', () => a.entries.update(one.id, { details: { ...(one.details as object), dose: { value: 3, unit: 'ml' } } as never }));
      const other = (await bringBack(b, x, y)).copy!.id;
      await reconnect();
      await both({ live: live([one.id, 3], [other, 2.5]), deleted: [x, y] }, [q('twice', one.id, other)]);
    });

    test('D-12.61 row 26: each removes the copy of the other: asked again about a and b', async () => {
      const [x, y] = await rowSix();
      const one = (await bringBack(a, x, y)).copy!.id;
      const other = (await bringBack(b, x, y)).copy!.id;
      await reconnect();
      await keep(a, one, other);
      await keep(b, other, one);
      await reconnect();
      await both({ live: [], deleted: [x, y, one, other] }, [q('gone', x, y)]);
    });

    test('D-12.61 row 27: two names for one medicine: each phone is told what was deleted, no question', async () => {
      const t = world.t - HOUR;
      const x = await logs(a, medicine(t, 2.5));
      // The other phone's own name for it: written as such, since the form offers the names it knows.
      const y = await does(b, 'log', async () => {
        const { id, details } = (await b.entries.create(medicine(t + 12 * MIN, 5))).entry;
        await b.db.entries.update(id, { details: { ...details, medicineName: 'Infant Tylenol' } as never });
        return id;
      });
      await sync(a, b, a);
      await del(a, x);
      await del(b, y);
      await reconnect();
      await both({ live: [], deleted: [x, y] }, []);
      expect(await named(a)).toEqual([y]);
      expect(await named(b)).toEqual([x]);
    });

    test('D-12.61 row 28: diapers 16 days old, both removed: asked, and counted for Home', async () => {
      const t = world.t - 16 * DAY;
      const [x, y] = await two(diaper(t), diaper(t + 3 * MIN));
      await keep(a, x, y);
      await keep(b, y, x);
      await reconnect();
      await both({ live: [], deleted: [x, y] }, [q('gone', x, y)]);
      for (const p of [a, b]) {
        await p.entries.searchAll();
        expect(await p.entries.olderToCheck()).toEqual({ medicine: 0, other: 1 });
      }
    });
  });
});
