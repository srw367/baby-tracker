// #33 solids (docs/design/solids.md 5, 13): the repository. F-18.1, .3, .6, .7 (omitted), .9, .10 to .13,
// F-05.4, F-11.5, P-09.S15, F-01.3 (unchanged). Fake IndexedDB, fake now/zone/uuid. Synthetic data only.
// 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027 (NOW).
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { describe, expect, test } from 'vitest';
import type { SolidsDetails } from '../../../src/domain/types';
import { ConflictError, ValidationError } from '../../../src/repo/errors';
import type { NewEntryInput } from '../../../src/repo/entries';
import { buildBottle, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { listDay, openHarness, synced } from '../../fixtures/harness';

const details = (over: Record<string, unknown> = {}) =>
  ({ food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: 'formula', ...over }) as unknown as SolidsDetails;
const solids = (over: Record<string, unknown> = {}, extra: Partial<NewEntryInput> = {}): NewEntryInput =>
  ({ kind: 'solids', details: details(over), ...extra }) as NewEntryInput;
/** Input with `details` replaced by a plain object (omitted or extra keys). */
const raw = (d: Record<string, unknown>): NewEntryInput => ({ kind: 'solids', details: d }) as unknown as NewEntryInput;

describe('F-18.1 create a solids entry', () => {
  test('F-18.1 saves, reads back after a restart field for field; end, endZone null, running 0, schemaVersion 2', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids());
    expect(entry).toMatchObject({ kind: 'solids', end: null, endZone: null, running: 0, schemaVersion: SCHEMA_VERSION, start: NOW, startZone: NY });
    const h2 = await h.reopen();
    const back = await h2.entries.get(entry.id);
    expect(back).toEqual(entry);
    expect(back!.details).toEqual(details());
    expect(synced((await h2.db.entries.get(entry.id))!)).toEqual(entry);
  });
});

describe('F-18.2 each reaction saves', () => {
  test.each(['none', 's', 'm', 'l'])('F-18.2 reaction %s is stored', async (reaction) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids({ reaction }));
    expect((entry.details as SolidsDetails).reaction).toBe(reaction);
  });
  test('F-18.2 an unknown reaction is a ValidationError and nothing is written', async () => {
    const h = await openHarness();
    const err = await h.entries.create(solids({ reaction: 'S' })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).issues).toEqual([{ field: 'details.reaction', code: 'bad-value' }]);
    expect(await h.db.entries.count()).toBe(0);
  });
});

describe('F-18.3 reaction defaults to none in the repository', () => {
  test('F-18.3 create without reaction stores "none"', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(raw({ food: 'Banana', liking: 4, amount: { value: 3, unit: 'scale' }, mixedWith: null }));
    expect((entry.details as SolidsDetails).reaction).toBe('none');
  });
});

describe('F-18.4 / F-18.5 amounts are stored as entered', () => {
  test.each([
    [{ value: 3, unit: 'scale' }],
    [{ value: 1.5, unit: 'oz' }],
    [{ value: 30, unit: 'ml' }],
  ])('F-18.4 amount %j is stored unchanged (no unit conversion)', async (amount) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids({ amount }));
    expect((entry.details as SolidsDetails).amount).toEqual(amount);
  });
});

describe('F-18.6 / F-18.7 / F-18.8 omitted optional fields', () => {
  test('F-18.6 an omitted amount, liking and mixedWith are stored as null', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(raw({ food: 'Banana', reaction: 'none' }));
    expect(entry.details).toEqual({ food: 'Banana', liking: null, reaction: 'none', amount: null, mixedWith: null });
  });
  test('F-18.6 an amount with extra keys is stored as exactly { value, unit }', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids({ amount: { value: 3, unit: 'scale', oz: 2 } }));
    expect((entry.details as SolidsDetails).amount).toEqual({ value: 3, unit: 'scale' });
    expect(Object.keys((await h.db.entries.get(entry.id))!.details as object).sort()).toEqual(['amount', 'food', 'liking', 'mixedWith', 'reaction']);
  });
  test.each(['nothing', 'formula', 'breast_milk', 'other', null])('F-18.7 mixedWith %j is stored', async (mixedWith) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids({ mixedWith }));
    expect((entry.details as SolidsDetails).mixedWith).toBe(mixedWith);
  });
});

describe('F-18.9 the food name is stored normalised', () => {
  test.each([
    ['surrounding and repeated spaces', '  Ripe   banana ', 'Ripe banana'],
    ['a line break', 'Ban\nana', 'Ban ana'],
    ['a bidi control', 'Ban\u202Eana', 'Banana'],
    ['a zero-width space', 'Ban\u200Bana', 'Banana'],
  ])('F-18.9 %s is cleaned by create', async (_l, typed, stored) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids({ food: typed }));
    expect((entry.details as SolidsDetails).food).toBe(stored);
  });
  test.each([
    ['empty', '', 'length'],
    ['spaces only', '   ', 'length'],
    ['only a blank braille character', '\u2800', 'no-visible'],
  ])('F-18.9 a %s food is details.food/%s and nothing is written', async (_l, food, code) => {
    const h = await openHarness();
    const err = await h.entries.create(solids({ food })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).issues).toEqual([{ field: 'details.food', code }]);
    expect(await h.db.entries.count()).toBe(0);
  });
  test('F-18.9 80 characters are accepted and 81 are refused', async () => {
    const h = await openHarness();
    await h.entries.create(solids({ food: 'a'.repeat(80) }));
    await expect(h.entries.create(solids({ food: 'a'.repeat(81) }))).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('F-18.10 solids has no timer', () => {
  test('F-18.10 stopTimer and switchSide on a solids entry are ConflictError', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids());
    await expect(h.entries.stopTimer(entry.id)).rejects.toBeInstanceOf(ConflictError);
    await expect(h.entries.switchSide(entry.id)).rejects.toBeInstanceOf(ConflictError);
  });
  test('F-18.10 create with an end time is refused (end/must-be-null)', async () => {
    const h = await openHarness();
    const err = await h.entries.create(solids({}, { start: NOW - HOUR, end: NOW - 30 * MIN })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).issues.map((i) => `${i.field}/${i.code}`)).toContain('end/must-be-null');
  });
});

describe('F-18.11 unknown keys are dropped', () => {
  test('F-18.11 stored details keys are exactly food, liking, reaction, amount, mixedWith', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids({ extra: 'x', notes: 'y' }));
    expect(Object.keys(entry.details).sort()).toEqual(['amount', 'food', 'liking', 'mixedWith', 'reaction']);
  });
});

describe('F-18.12 update', () => {
  test('F-18.12 details are replaced whole and persist after a restart; start, location, comment update', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids());
    h.clock.advance(MIN);
    const patch = { start: NOW - 20 * MIN, location: { placeId: null, name: 'Park' }, comment: 'messy', details: details({ food: 'Pear', liking: 2, amount: { value: 1.5, unit: 'oz' }, mixedWith: null }) };
    const { entry: after } = await h.entries.update(entry.id, patch as never);
    expect(after).toMatchObject({ id: entry.id, start: NOW - 20 * MIN, comment: 'messy', updatedAt: NOW + MIN });
    expect(after.location.name).toBe('Park');
    const h2 = await h.reopen();
    expect((await h2.entries.get(entry.id))!.details).toEqual(patch.details);
  });
  test('F-18.12 diaper details on a solids entry and solids details on a feed are ValidationError', async () => {
    const h = await openHarness();
    const s = await h.entries.create(solids());
    const f = await h.entries.create({ kind: 'feed', details: buildBottle().details });
    await expect(h.entries.update(s.entry.id, { details: { type: 'wet' } })).rejects.toBeInstanceOf(ValidationError);
    await expect(h.entries.update(f.entry.id, { details: details() as never })).rejects.toBeInstanceOf(ValidationError);
  });
  test('F-18.12 a deleted solids entry cannot be updated', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids());
    await h.entries.softDelete(entry.id);
    await expect(h.entries.update(entry.id, { comment: 'x' })).rejects.toThrow();
  });
});

describe('F-18.13 recentFoods', () => {
  const log = async (h: Awaited<ReturnType<typeof openHarness>>, food: string) => {
    h.clock.advance(MIN);
    return h.entries.create(solids({ food }));
  };
  test('F-18.13 Banana, Oatmeal, "banana " in that order give [banana, Oatmeal]; [] with no solids', async () => {
    const h = await openHarness();
    expect(await h.entries.recentFoods()).toEqual([]);
    await log(h, 'Banana');
    await log(h, 'Oatmeal');
    await log(h, 'banana ');
    expect(await h.entries.recentFoods()).toEqual(['banana', 'Oatmeal']);
  });
  test('F-18.13 a deleted entry and a damaged record are skipped, not thrown on', async () => {
    const h = await openHarness();
    const a = await log(h, 'Pear');
    await log(h, 'Apple');
    await h.entries.softDelete(a.entry.id);
    const good = await log(h, 'Plum');
    await h.db.entries.put({ ...(await h.db.entries.get(good.entry.id))!, id: '99999999-9999-4999-8999-999999999999', start: NOW + 10 * MIN, details: null as never });
    expect(await h.entries.recentFoods()).toEqual(['Plum', 'Apple']);
  });
  test('F-18.13 at most 8 names by default and at most `limit` when given', async () => {
    const h = await openHarness();
    for (let i = 1; i <= 10; i += 1) await log(h, `Food ${i}`);
    expect(await h.entries.recentFoods()).toHaveLength(8);
    expect(await h.entries.recentFoods(3)).toEqual(['Food 10', 'Food 9', 'Food 8']);
  });
  test('F-18.13 reads at most 200 records: under 200 newer "Food A" entries an older "Food B" is not returned', async () => {
    const h = await openHarness();
    await log(h, 'Food B');
    const proto = (await h.db.entries.toArray())[0]!;
    const rows = Array.from({ length: 200 }, (_, i) => ({
      ...proto,
      id: `00000000-0000-4000-8000-${String(1000 + i).padStart(12, '0')}`,
      start: NOW + (i + 1) * MIN,
      localSeq: 2 + i,
      details: { ...(proto.details as object), food: 'Food A' },
    }));
    await h.db.entries.bulkPut(rows as never);
    expect(await h.entries.recentFoods()).toEqual(['Food A']);
  });
});

describe('F-05.4 solids never count as a feed', () => {
  test('F-05.4 with a bottle at 9:00 PM and solids at 10:00 PM, latestByKind(feed) is the bottle; latestByKind(solids) is the solids', async () => {
    const h = await openHarness();
    h.clock.set(NOW - HOUR);
    const bottle = await h.entries.create({ kind: 'feed', details: buildBottle().details });
    h.clock.set(NOW);
    const s = await h.entries.create(solids());
    expect((await h.entries.latestByKind('feed'))!.id).toBe(bottle.entry.id);
    expect((await h.entries.latestByKind('solids'))!.id).toBe(s.entry.id);
  });
});

describe('F-11.5 timeline day of a solids entry', () => {
  test('F-11.5 listByDay returns it on the home day of its start, among other entries; a deleted one is not returned', async () => {
    const h = await openHarness();
    const d = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: NOW - 3 * HOUR }); // 7:00 PM EST
    const s = await h.entries.create(solids({}, { start: NOW - 2 * HOUR })); // 8:00 PM EST
    const gone = await h.entries.create(solids({ food: 'Pear' }, { start: NOW - HOUR }));
    await h.entries.softDelete(gone.entry.id);
    expect((await listDay(h, '2027-01-15')).map((e) => e.id)).toEqual([d.entry.id, s.entry.id]);
  });
  test('F-11.5 a solids entry at 11:30 PM CST (05:30Z on 16 Jan) is on the next Eastern day, 16 Jan', async () => {
    const h = await openHarness({ zone: 'America/Chicago' });
    h.clock.set(Date.UTC(2027, 0, 16, 6, 0));
    const s = await h.entries.create(solids({}, { start: Date.UTC(2027, 0, 16, 5, 30) }));
    expect(s.entry.startZone).toBe('America/Chicago');
    expect((await listDay(h, '2027-01-16')).map((e) => e.id)).toEqual([s.entry.id]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });
});

describe('P-09.S15 errors never carry the food name', () => {
  test('P-09.S15 a ValidationError from a solids write has field and code only, not the typed food', async () => {
    const h = await openHarness();
    const secret = 'SecretFoodName-' + 'x'.repeat(80);
    const err = (await h.entries.create(solids({ food: secret })).catch((e: unknown) => e)) as ValidationError;
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.message).not.toContain('SecretFoodName');
    expect(JSON.stringify(err.issues)).not.toContain('SecretFoodName');
  });
});

describe('F-01.3 (unchanged) a feed with method solids is still rejected', () => {
  test('F-01.3 kind feed with details.method "solids" is details.method/bad-value', async () => {
    const h = await openHarness();
    const err = await h.entries.create({ kind: 'feed', details: { method: 'solids' } as never }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).issues).toContainEqual({ field: 'details.method', code: 'bad-value' });
  });
});

describe('F-18.46 recentFoods with equal start times (#323, F-06)', () => {
  /** Rows with one start. The ids run against the order of saving, so an order by id gives the wrong answer. */
  const seed = async (foods: string[], start = NOW) => {
    const h = await openHarness();
    await h.entries.create(solids({ food: 'Seed' }, { start: NOW - HOUR }));
    const proto = (await h.db.entries.toArray())[0]!;
    const rows = foods.map((food, i) => ({
      ...proto,
      id: `00000000-0000-4000-8000-${String(900 - i).padStart(12, '0')}`,
      start,
      createdAt: NOW + i * MIN,
      updatedAt: NOW + i * MIN,
      localSeq: 10 + i,
      details: { ...(proto.details as object), food },
    }));
    await h.db.entries.bulkPut(rows as never);
    return h;
  };

  test('F-18.46 F-06 foods of one time come newest saved first', async () => {
    const h = await seed(['Avocado', 'Applesauce', 'Pear']);
    expect(await h.entries.recentFoods()).toEqual(['Pear', 'Applesauce', 'Avocado', 'Seed']);
  });

  test('F-18.46 one food saved twice with one time keeps the spelling saved last', async () => {
    const h = await seed(['avocado', 'Avocado']);
    expect(await h.entries.recentFoods()).toEqual(['Avocado', 'Seed']);
  });

  test('F-18.46 a later start still comes before a later save', async () => {
    const h = await seed(['Plum'], NOW - 2 * HOUR); // saved after "Seed", for an earlier time
    expect(await h.entries.recentFoods()).toEqual(['Seed', 'Plum']);
  });
});
