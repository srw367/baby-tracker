// D-12 with two phones and the real import code (docs/design/same-event.md 5.2 to 5.4).
// D-12.24 (every row of 5.3), .25 (generated), .27 to .29. A logged a (2.5 mL), B logged b (5 mL).
import { describe, expect, test } from 'vitest';
import { prng } from '../../support/synthetic-data';
import { A, B, C, DAY, HOUR, MIN, NOW, T0, asked, brief, diaper, gone, id, kBack, med, type Rec } from '../../fixtures/twice';
import { backupOf, bothWays, dump, importFile, phone, row, shownPair, type Phone } from './twice-support';

const a = med(1, A, T0, 2.5);
const b = med(2, B, T0 + 12 * MIN, 5);

/** Live entries with their dose, and the ids of the deleted ones. */
async function state(h: Phone) {
  const rows = (await dump(h)).entries;
  const dose = (e: Rec) => (e.details as { dose: { value: number } }).dose.value;
  return {
    live: rows.filter((e) => e.deleted === 0).map((e) => [e.id, dose(e)]).sort(),
    deleted: rows.filter((e) => e.deleted === 1).map((e) => e.id).sort(),
  };
}
const questionsOf = async (h: Phone) => (await h.entries.questions()).map(brief);
const two = async (rows: Rec[] = [a, b]) => [await phone(rows), await phone(rows)] as const;
const keep = async (h: Phone, x: Rec, y: Rec) => h.entries.keepOne(await shownPair(h, 'twice', x, y), id(x));
const keepBoth = async (h: Phone, x: Rec, y: Rec) => h.entries.keepBoth(await shownPair(h, 'twice', x, y));
const bringBack = async (h: Phone, x: Rec, y: Rec) => (await h.entries.bringBack(await shownPair(h, 'gone', x, y), id(x))).copy!;
const leave = async (h: Phone, x: Rec, y: Rec) => h.entries.leaveDeleted(await shownPair(h, 'gone', x, y));
const del = (h: Phone, x: Rec) => h.entries.softDelete(id(x));
const fix = (h: Phone, entry: Rec | { id: string }, ml: number) =>
  h.entries.update(entry.id as string, { details: { medicineName: 'Tylenol', medicineProductId: null, dose: { value: ml, unit: 'ml' }, temperatureEntryId: null } });
const named = (s: { deletedMedicine: { id: string }[] }) => s.deletedMedicine.map((e) => e.id).sort();
const KEPT_B = { live: [[id(b), 5]], deleted: [id(a)] };
const ALL_GONE = { live: [], deleted: [id(a), id(b)] };
/** After row 6: both phones have a and b deleted. */
async function rowSix() {
  const [pa, pb] = await two();
  await del(pa, a);
  await del(pb, b);
  await bothWays(pa, pb);
  return [pa, pb] as const;
}
const both = async (pa: Phone, pb: Phone, st: unknown, q: unknown) => {
  for (const h of [pa, pb]) {
    expect(await state(h)).toEqual(st);
    expect(await questionsOf(h)).toEqual(q);
  }
};

describe('D-12.24 the end states of design 5.3', () => {
  test('D-12.24 row 1: B keeps b, A imports: b and a deleted, and the import names a', async () => {
    const pa = await phone([a]);
    const pb = await phone([a, b]);
    await keep(pb, b, a);
    const told = await importFile(pa, await backupOf(pb));
    expect(named(told)).toEqual([id(a)]);
    await both(pa, pb, KEPT_B, []);
  });
  test('D-12.24 row 2: B deletes a with an ordinary Delete, A imports', async () => {
    const pa = await phone([a]);
    const pb = await phone([a, b]);
    await del(pb, a);
    expect(named(await importFile(pa, await backupOf(pb)))).toEqual([id(a)]);
    await both(pa, pb, KEPT_B, []);
  });
  test.each([
    ['row 3: the older backup first', false],
    ['row 4: the newer one first', true],
  ])('D-12.24 %s', async (_n, newerFirst) => {
    const pb = await phone([a, b]);
    const older = await backupOf(pb);
    await keep(pb, b, a);
    const newer = await backupOf(pb);
    const pa = await phone([]);
    for (const f of newerFirst ? [newer, older] : [older, newer]) await importFile(pa, f);
    await both(pa, pb, KEPT_B, []);
  });
  test('D-12.24 row 5: A deletes a, B removes b, one import into A: A is asked', async () => {
    const [pa, pb] = await two();
    await del(pa, a);
    await del(pb, b);
    await importFile(pa, await backupOf(pb));
    expect(await state(pa)).toEqual(ALL_GONE);
    expect(await questionsOf(pa)).toEqual([asked('gone', a, b)]);
    expect(await questionsOf(pb)).toEqual([]);
  });
  test('D-12.24 row 6: as 5, both ways: both are asked', async () => {
    const [pa, pb] = await rowSix();
    await both(pa, pb, ALL_GONE, [asked('gone', a, b)]);
  });
  test('D-12.24 row 7: A keeps a, B keeps b, both ways: both are asked', async () => {
    const [pa, pb] = await two();
    await keep(pa, a, b);
    await keep(pb, b, a);
    await bothWays(pa, pb);
    await both(pa, pb, ALL_GONE, [asked('gone', a, b)]);
  });
  test('D-12.24 row 8: after 6, A brings back a: the question of B goes away', async () => {
    const [pa, pb] = await rowSix();
    const copy = await bringBack(pa, a, b);
    await importFile(pb, await backupOf(pa));
    await importFile(pa, await backupOf(pb));
    await both(pa, pb, { live: [[copy.id, 2.5]], deleted: [id(a), id(b)] }, []);
  });
  test('D-12.24 row 9 and D-12.27: both bring back a: two copies, and one question about them', async () => {
    const [pa, pb] = await rowSix();
    const c1 = await bringBack(pa, a, b);
    const c2 = await bringBack(pb, a, b);
    await bothWays(pa, pb);
    await both(pa, pb, { live: [[c1.id, 2.5], [c2.id, 2.5]].sort(), deleted: [id(a), id(b)] }, [['twice', [c1.id, c2.id].sort()]]);
  });
  test('D-12.24 row 10: A brings back a and B brings back b: the two are asked about', async () => {
    const [pa, pb] = await rowSix();
    const c1 = await bringBack(pa, a, b);
    const c2 = await bringBack(pb, b, a);
    await bothWays(pa, pb);
    await both(pa, pb, { live: [[c1.id, 2.5], [c2.id, 5]].sort(), deleted: [id(a), id(b)] }, [['twice', [c1.id, c2.id].sort()]]);
  });
  test('D-12.24 row 11: A keeps both, B keeps b: both phones say kept as two', async () => {
    const [pa, pb] = await two();
    await keepBoth(pa, a, b);
    await keep(pb, b, a);
    await bothWays(pa, pb);
    await both(pa, pb, KEPT_B, [asked('two', a, b)]);
  });
  test('D-12.24 row 12: A keeps both then deletes a, B keeps a: both are asked', async () => {
    const [pa, pb] = await two();
    await keepBoth(pa, a, b);
    await del(pa, a);
    await keep(pb, a, b);
    await bothWays(pa, pb);
    await both(pa, pb, ALL_GONE, [asked('two', a, b)]);
  });
  test('D-12.24 row 13: three alike, all removed: asked, the third on the "Also deleted" line', async () => {
    const c = med(3, C, T0 + 30 * MIN, 1);
    const [pa, pb] = await two([a, b, c]);
    await del(pa, a);
    await keep(pb, b, c);
    await keep(pb, a, b);
    await bothWays(pa, pb);
    for (const h of [pa, pb]) {
      expect((await state(h)).live).toEqual([]);
      const found = await h.entries.questions();
      expect(found.map(brief)).toEqual([asked('gone', a, b)]);
      expect(found[0]!.nearby.map((e) => e.id)).toEqual([id(c)]);
    }
  });
  test.each([
    ['looks like both: not asked', 30, []],
    ['looks like b only: asked', 66, [asked('gone', a, b)]],
  ])('D-12.24 row 14: b over a, then c over b, c %s', async (_n, minutes, expected) => {
    const c = med(3, C, T0 + (minutes as number) * MIN, 1);
    const pb = await phone([a, b, c]);
    await keep(pb, b, a);
    await keep(pb, c, b);
    const pa = await phone([]);
    await importFile(pa, await backupOf(pb));
    await both(pa, pb, { live: [[id(c), 1]], deleted: [id(a), id(b)] }, expected);
  });
  test('D-12.24 row 15: a1, a2 and b: A keeps a1, B keeps b: asked, a2 beside them', async () => {
    const a1 = med(1, A, T0, 2.5);
    const a2 = med(3, A, T0 + 8 * MIN, 2.5);
    const bb = med(2, B, T0 + MIN, 5);
    const [pa, pb] = await two([a1, a2, bb]);
    await keep(pa, a1, bb);
    await keep(pb, bb, a1);
    await bothWays(pa, pb);
    for (const h of [pa, pb]) {
      expect(await state(h)).toEqual({ live: [[id(a2), 2.5]], deleted: [id(a1), id(bb)] });
      const found = await h.entries.questions();
      expect(found.map(brief)).toEqual([asked('gone', a1, bb)]);
      expect(found[0]!.nearby.map((e) => e.id)).toEqual([id(a2)]);
    }
  });
  test('D-12.24 row 16: A keeps a then undoes, B keeps b', async () => {
    const [pa, pb] = await two();
    const { undo } = await keep(pa, a, b);
    await pa.entries.undoLast(undo);
    await keep(pb, b, a);
    await bothWays(pa, pb);
    await both(pa, pb, KEPT_B, []);
  });
  test('D-12.24 row 17: as 16, with the backup of A made before the Undo: B is asked', async () => {
    const [pa, pb] = await two();
    const { undo } = await keep(pa, a, b);
    const early = await backupOf(pa);
    await pa.entries.undoLast(undo);
    await keep(pb, b, a);
    const fromB = await backupOf(pb);
    await importFile(pb, early);
    await importFile(pa, fromB);
    expect(await state(pa)).toEqual(KEPT_B);
    expect(await questionsOf(pa)).toEqual([]);
    expect(await state(pb)).toEqual(ALL_GONE);
    expect(await questionsOf(pb)).toEqual([asked('gone', a, b)]);
  });
  test('D-12.24 row 18: both undo: asked again on both', async () => {
    const [pa, pb] = await two();
    const ua = (await keep(pa, a, b)).undo;
    const ub = (await keep(pb, b, a)).undo;
    await pa.entries.undoLast(ua);
    await pb.entries.undoLast(ub);
    await bothWays(pa, pb);
    await both(pa, pb, { live: [[id(a), 2.5], [id(b), 5]], deleted: [] }, [asked('twice', a, b)]);
  });
  test('D-12.24 row 19: A moves a by 3 hours, B keeps b: A is named the move and asked; Bring back keeps it', async () => {
    const [pa, pb] = await two();
    await pa.entries.update(id(a), { start: T0 - 3 * HOUR });
    await keep(pb, b, a);
    const { atX } = await bothWays(pa, pb);
    expect(atX.deletedMedicine).toMatchObject([{ id: id(a), start: T0 - 3 * HOUR }]);
    await both(pa, pa, KEPT_B, [asked('changed', a, b)]);
    expect(await state(pb)).toEqual(KEPT_B);
    expect(await questionsOf(pb)).toEqual([]);
    const q = (await pa.entries.questions())[0]!;
    const { copy } = await pa.entries.bringBack(q, id(a));
    expect(copy!.start).toBe(T0 - 3 * HOUR);
  });
  test('D-12.24 row 20: A corrects b, B keeps b: each keeps its own b', async () => {
    const [pa, pb] = await two();
    await fix(pa, b, 4);
    await keep(pb, b, a);
    await bothWays(pa, pb);
    expect(await state(pa)).toEqual({ live: [[id(b), 4]], deleted: [id(a)] });
    expect(await state(pb)).toEqual(KEPT_B);
    expect(await questionsOf(pa)).toEqual([]);
    expect(await questionsOf(pb)).toEqual([]);
  });
  test('D-12.24 row 21: A brings back, undoes, leaves deleted; B brings back: the copy of B stays', async () => {
    const [pa, pb] = await rowSix();
    const { undo } = await pa.entries.bringBack(await shownPair(pa, 'gone', a, b), id(a));
    await pa.entries.undoLast(undo);
    await leave(pa, a, b);
    const theirs = await bringBack(pb, a, b);
    await bothWays(pa, pb);
    for (const h of [pa, pb]) {
      expect((await state(h)).live).toEqual([[theirs.id, 2.5]]);
      expect(await questionsOf(h)).toEqual([]);
    }
  });
  test('D-12.24 row 22: one phone logged a dose twice, each parent deletes a different one: both asked', async () => {
    const a2 = med(3, A, T0 + 4 * MIN, 2.5);
    const [pa, pb] = await two([a, a2]);
    await del(pa, a2);
    await del(pb, a);
    await bothWays(pa, pb);
    await both(pa, pb, { live: [], deleted: [id(a), id(a2)] }, [asked('gone', a, a2)]);
  });
  test('D-12.24 row 23: A answers two doses, B deletes a: A is named a and both say kept as two', async () => {
    const [pa, pb] = await two();
    await keepBoth(pa, a, b);
    await del(pb, a);
    const { atX } = await bothWays(pa, pb);
    expect(named(atX)).toEqual([id(a)]);
    await both(pa, pb, KEPT_B, [asked('two', a, b)]);
  });
  test('D-12.24 row 24: a chosen entry that was also kept as two with b does not account for b', async () => {
    const z = med(3, C, T0 + 20 * MIN, 1);
    const [pa, pb] = await two([a, b, z]);
    await keep(pa, z, a);
    await keepBoth(pb, b, z);
    await keep(pb, a, b);
    await bothWays(pa, pb);
    for (const h of [pa, pb]) {
      expect(await state(h)).toEqual({ live: [[id(z), 1]], deleted: [id(a), id(b)] });
      expect((await questionsOf(h)).flatMap((q) => q[1])).toContain(id(b));
    }
  });
  test('D-12.24 row 25: two copies with different doses are asked about', async () => {
    const [pa, pb] = await rowSix();
    const c1 = await bringBack(pa, a, b);
    await fix(pa, c1, 3);
    const c2 = await bringBack(pb, a, b);
    await bothWays(pa, pb);
    await both(pa, pb, { live: [[c1.id, 3], [c2.id, 2.5]].sort(), deleted: [id(a), id(b)] }, [['twice', [c1.id, c2.id].sort()]]);
  });
  test('D-12.24 row 26: each removes the copy of the other: asked again about a and b', async () => {
    const [pa, pb] = await rowSix();
    const c1 = await bringBack(pa, a, b);
    const c2 = await bringBack(pb, a, b);
    await bothWays(pa, pb);
    await keep(pa, c1 as unknown as Rec, c2 as unknown as Rec);
    await keep(pb, c2 as unknown as Rec, c1 as unknown as Rec);
    await bothWays(pa, pb);
    await both(pa, pb, { live: [], deleted: [id(a), id(b), c1.id, c2.id].sort() }, [asked('gone', a, b)]);
  });
  test('D-12.24 row 27: two names for one medicine: each import names what it deletes, no question', async () => {
    const other = med(2, B, T0 + 12 * MIN, 5, 'Infant Tylenol');
    const [pa, pb] = await two([a, other]);
    await del(pa, a);
    await del(pb, other);
    const { atX, atY } = await bothWays(pa, pb);
    expect(named(atX)).toEqual([id(other)]);
    expect(named(atY)).toEqual([id(a)]);
    await both(pa, pb, { live: [], deleted: [id(a), id(other)] }, []);
  });
  test('D-12.24 row 28: diapers 16 days old, both removed: asked, and counted for Home', async () => {
    const x = diaper(1, A, NOW - 16 * DAY);
    const y = diaper(2, B, NOW - 16 * DAY);
    const [pa, pb] = await two([x, y]);
    await keep(pa, x, y);
    await keep(pb, y, x);
    await bothWays(pa, pb);
    for (const h of [pa, pb]) {
      expect((await h.entries.searchAll()).map(brief)).toEqual([asked('gone', x, y)]);
      expect(await h.entries.olderToCheck()).toEqual({ medicine: 0, other: 1 });
    }
  });
});

describe('D-12.28 a copy stays live', () => {
  test('D-12.28 D-05 older and newer backups from the other phone leave the copy live', async () => {
    const [pa, pb] = await rowSix();
    const older = await backupOf(pb);
    const copy = await bringBack(pa, a, b);
    await importFile(pa, older);
    await leave(pb, a, b);
    await importFile(pa, await backupOf(pb));
    expect((await state(pa)).live).toEqual([[copy.id, 2.5]]);
    expect(await questionsOf(pa)).toEqual([]);
  });
});

describe('D-12.29 kept as two', () => {
  test.each([
    ['after an ordinary Delete', async (h: Phone) => void (await del(h, a))],
    ['after keep only one on the other phone', async (h: Phone) => {
      const other = await phone([a, b]);
      await keep(other, b, a);
      await importFile(h, await backupOf(other));
    }],
  ])('D-12.29 %s: asked, and Bring back does not lead to "Logged twice?"', async (_n, remove) => {
    const h = await phone([a, b]);
    await keepBoth(h, a, b);
    await remove(h);
    const found = await h.entries.questions();
    expect(found.map(brief)).toEqual([asked('two', a, b)]);
    await h.entries.bringBack(found[0]!, id(a));
    expect(await questionsOf(h)).toEqual([]);
  });
  test('D-12.29 with the other entry deleted too: bring both back, one at a time, without "Logged twice?"', async () => {
    const h = await phone([a, b]);
    await keepBoth(h, a, b);
    await del(h, a);
    await del(h, b);
    for (const target of [a, b]) {
      const q = (await h.entries.questions())[0]!;
      expect(q.ask).toBe('two');
      await h.entries.bringBack(q, id(target));
    }
    expect(await questionsOf(h)).toEqual([]);
    expect((await state(h)).live).toHaveLength(2);
  });
});

describe('D-12.24 the answers travel in a backup', () => {
  test.each([
    ['keep both', async (h: Phone) => void (await keepBoth(h, a, b))],
    ['keep only one', async (h: Phone) => void (await keep(h, b, a))],
  ])('D-12.24 D-09 %s is still answered after export and import, on an empty phone and on one with both entries', async (_n, answer) => {
    const [pa, pb] = await two();
    const empty = await phone([]);
    await answer(pa);
    const file = await backupOf(pa);
    for (const h of [empty, pb]) {
      await importFile(h, file);
      expect(await questionsOf(h)).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------- D-12.25 generated

type Kind = 'medicine' | 'diaper';
async function generate(kind: Kind, seed: number) {
  const rnd = prng(seed);
  const int = (n: number) => Math.floor(rnd() * n);
  const count = 2 + int(3);
  // Diapers: one phone for each entry (an event logged twice on one phone is a stated gap, design 5.5).
  const authors = kind === 'diaper' ? [A, B, C, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'] : [A, B, C].slice(0, 1 + int(3));
  const rows = Array.from({ length: count }, (_, i) => {
    const by = kind === 'diaper' ? authors[i]! : authors[int(authors.length)]!;
    return kind === 'medicine' ? med(i + 1, by, T0 + i * 3 * MIN, 1 + i) : diaper(i + 1, by, T0 + i * MIN);
  });
  const sides = await two(rows);
  const doses = new Map(rows.map((r) => [id(r), new Set<number>([(r.details as { dose?: { value: number } }).dose?.value ?? 0])]));
  const deletedByParent = [new Set<string>(), new Set<string>()];
  const namedByImport = [new Set<string>(), new Set<string>()];
  const live = async (h: Phone) => (await dump(h)).entries.filter((e) => e.deleted === 0);
  const liveIds = async (h: Phone) => new Set((await live(h)).map((e) => e.id as string));
  const imports = async (to: number, file: Rec) => {
    const s = await importFile(sides[to]!, file);
    for (const e of s.deletedMedicine) namedByImport[to]!.add(e.id);
  };
  const undos: Array<Awaited<ReturnType<Phone['entries']['keepBoth']>>['undo'] | undefined> = [];

  for (let step = 0; step < 10; step++) {
    const i = int(2);
    const h = sides[i]!;
    const before = await liveIds(h);
    const what = int(6);
    if (what <= 1) {
      const found = await h.entries.questions();
      if (found.length === 0) continue;
      const q = found[int(found.length)]!;
      const cards = [q.a, q.b].filter((s) => s !== null);
      const dead = cards.filter((s) => s!.entry.deleted === 1);
      const res = q.ask === 'twice'
        ? int(3) === 0 ? await h.entries.keepBoth(q) : await h.entries.keepOne(q, cards[int(cards.length)]!.entry.id)
        : int(2) === 0 ? await h.entries.leaveDeleted(q) : await h.entries.bringBack(q, dead[int(dead.length)]!.entry.id);
      if (res.copy) doses.set(res.copy.id, new Set([(res.copy.details as { dose?: { value: number } }).dose?.value ?? 0]));
      undos[i] = res.undo;
    } else if (what === 2) {
      const rowsNow = await live(h);
      if (rowsNow.length === 0) continue;
      await h.entries.softDelete(rowsNow[int(rowsNow.length)]!.id as string);
      undos[i] = undefined;
    } else if (what === 3) {
      const rowsNow = await live(h);
      if (kind !== 'medicine' || rowsNow.length === 0) continue;
      const target = rowsNow[int(rowsNow.length)]!;
      const ml = 10 + int(10);
      await fix(h, target as { id: string }, ml);
      doses.get(target.id as string)!.add(ml);
      undos[i] = undefined;
    } else if (what === 4) {
      if (undos[i]) await h.entries.undoLast(undos[i]!);
      undos[i] = undefined;
    } else {
      await imports(i, await backupOf(sides[1 - i]!));
      undos[i] = undefined;
    }
    const after = await liveIds(h);
    if (what !== 5) for (const x of before) if (!after.has(x)) deletedByParent[i]!.add(x);
  }
  for (let round = 0; round < 2; round++) {
    const files = [await backupOf(sides[0]), await backupOf(sides[1])];
    await imports(0, files[1]!);
    await imports(1, files[0]!);
  }
  return { sides, rows, doses, deletedByParent, namedByImport };
}

describe('D-12.25 generated histories of two phones', () => {
  const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
  test.each(seeds)('D-12.25 medicine, seed %i: no value is copied and no dose disappears unseen', async (seed) => {
    const { sides, doses, deletedByParent, namedByImport } = await generate('medicine', seed);
    for (const [i, h] of sides.entries()) {
      for (const e of (await dump(h)).entries) {
        const value = (e.details as { dose: { value: number } }).dose.value;
        // an answer never writes one entry's dose into another
        expect(doses.get(e.id as string), `entry ${String(e.id)}`).toContain(value);
        if (e.deleted === 1 && !deletedByParent[i]!.has(e.id as string)) {
          // deleted by an import on this phone, or it arrived deleted: then the other parent deleted it and saw it
          expect(namedByImport[i]!.has(e.id as string) || deletedByParent[1 - i]!.has(e.id as string), `unseen ${String(e.id)}`).toBe(true);
        }
      }
    }
    for (const h of sides) await oneOfThree(h);
  }, 30_000);
  test.each(seeds)('D-12.25 diapers, seed %i: every event has a live entry, a question or an answer', async (seed) => {
    const { sides } = await generate('diaper', seed);
    for (const h of sides) await oneOfThree(h);
  }, 30_000);
  async function oneOfThree(h: Phone) {
    const d = await dump(h);
    const alive = d.entries.some((e) => e.deleted === 0);
    const questions = await h.entries.questions();
    const answered = d.sharedSettings.some((s) => String(s.key).startsWith('pair:gone:') && s.value === true);
    expect(alive || questions.length > 0 || answered).toBe(true);
  }
});
