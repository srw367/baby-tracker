// #156b, the settings repository for the reserved `baby` setting (outings-and-growth.md 2.3, S-07 storage only). The
// birth date and sex are made up.
//
// INTERFACE (design 2.3): SettingsRepository.getBaby(): Promise<Baby | null>, setBaby(value: Baby | null): Promise<void>.
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { ValidationError } from '../../../src/repo/errors';
import { NOW } from '../../fixtures/builders';
import { fSetting } from '../../fixtures/export-builders';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';
import { BABY, fBaby } from '../../fixtures/growth-outing';

interface BabyRepo {
  getBaby(): Promise<unknown>;
  setBaby(value: unknown): Promise<void>;
}
const repo = (h: Harness) => h.settings as unknown as BabyRepo;
const row = async (h: Harness) => (await h.db.sharedSettings.get('baby')) as unknown;

describe('S-07.4 the baby setting in the repository', () => {
  test('S-07.4 it is not seeded: a new phone has no record and reads null', async () => {
    const h = await openHarness({ now: NOW });
    expect(await repo(h).getBaby()).toBeNull();
    expect(await row(h)).toBeUndefined();
  });

  test('S-07.4 setBaby writes like the other settings, and getBaby reads it back', async () => {
    const h = await openHarness({ now: NOW });
    await repo(h).setBaby({ ...BABY });
    expect(await row(h)).toStrictEqual({
      key: 'baby', value: { birthDate: '2026-03-04', sex: 'female' }, schemaVersion: SCHEMA_VERSION,
      updatedAt: NOW, rev: null, dirty: 1, localSeq: 1,
    });
    expect(await repo(h).getBaby()).toEqual(BABY);
  });

  test('S-07.4 null clears it and keeps the record (D-05), with rev as it was', async () => {
    const h = await openHarness({ now: NOW });
    await h.db.sharedSettings.put({ ...fBaby(), rev: 7, dirty: 0, localSeq: 4 } as never);
    h.clock.advance(60_000);
    await repo(h).setBaby(null);
    expect(await row(h)).toStrictEqual({
      key: 'baby', value: null, schemaVersion: SCHEMA_VERSION, updatedAt: NOW + 60_000, rev: 7, dirty: 1, localSeq: 5,
    });
    expect(await repo(h).getBaby()).toBeNull();
  });

  test.each([
    ['30 February', { birthDate: '2026-02-30', sex: 'female' }],
    ['another sex', { birthDate: '2026-03-04', sex: 'other' }],
    ['a missing sex', { birthDate: '2026-03-04' }],
    ['a third key', { birthDate: '2026-03-04', sex: 'female', name: 'x' }],
    ['a string', '2026-03-04'],
    ['undefined', undefined],
  ])('S-07.4 P-09 setBaby with %s writes nothing and its error holds no date or sex', async (_label, value) => {
    const h = await openHarness({ now: NOW });
    await repo(h).setBaby({ ...BABY });
    const before = await row(h);
    const error = await repo(h).setBaby(value).then(() => undefined, (e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    const said = `${(error as Error).message} ${JSON.stringify((error as ValidationError).issues)}`;
    expect(said).not.toMatch(/2026|female|other/);
    expect(await row(h)).toStrictEqual(before);
  });

  test.each([
    ['30 February', { birthDate: '2026-02-30', sex: 'female' }],
    ['another sex', { birthDate: '2026-03-04', sex: 'x' }],
    ['a string', 'female'],
    ['an empty object', {}],
  ])('S-07.4 getBaby gives null for a stored value with %s, and leaves the record', async (_label, value) => {
    const h = await openHarness({ now: NOW });
    await h.db.sharedSettings.put({ ...fBaby(value), dirty: 0, localSeq: 1 } as never);
    const before = await row(h);
    expect(await repo(h).getBaby()).toBeNull();
    expect(await row(h)).toStrictEqual(before);
  });
});

// PM decision on #156b: a stored value that can't be read must still be removable, so Settings has to know that one is
// there. getBabyState() tells it that much and never hands out the value: getBaby() stays null for an unreadable one.
describe('S-07.4 whether a birth date and sex are stored, without the values', () => {
  const state = (h: Harness) => (h.settings as unknown as { getBabyState(): Promise<unknown> }).getBabyState();
  const putBaby = (h: Harness, value: unknown) =>
    h.db.sharedSettings.put({ ...fBaby(value), dirty: 0, localSeq: 1 } as never);

  test('S-07.4 none without a record and after clearing, saved for a readable value', async () => {
    const h = await openHarness({ now: NOW });
    expect(await state(h)).toBe('none');
    await repo(h).setBaby({ ...BABY });
    expect(await state(h)).toBe('saved');
    await repo(h).setBaby(null);
    expect(await state(h)).toBe('none');
  });

  test.each([
    ['30 February', { birthDate: '2026-02-30', sex: 'female' }],
    ['another sex', { birthDate: '2026-03-04', sex: 'x' }],
    ['a string', 'female'],
    ['an empty object', {}],
    ['no value at all', undefined],
  ])('S-07.4 unreadable for a stored value with %s, and setBaby(null) removes it', async (_label, value) => {
    const h = await openHarness({ now: NOW });
    // fSetting, not fBaby: fBaby's default would replace an `undefined` value.
    await h.db.sharedSettings.put({ ...fSetting('baby', value), dirty: 0, localSeq: 1 } as never);
    expect(await state(h)).toBe('unreadable');
    await repo(h).setBaby(null);
    expect(await row(h)).toMatchObject({ value: null, dirty: 1, localSeq: 2 });
    expect(await state(h)).toBe('none');
  });

  // Security review of #156b: the whole record is checked, as export and import check it, not only the value.
  test.each([
    ['another schema version', { schemaVersion: 3 }],
    ['a changed time that is no time', { updatedAt: 'yesterday' }],
    ['a rev that is no server revision', { rev: 'x' }],
  ])('S-07.4 unreadable for a damaged record with %s; getBaby gives null and setBaby(null) removes it', async (_label, damage) => {
    const h = await openHarness({ now: NOW });
    await h.db.sharedSettings.put({ ...fBaby(), ...damage, dirty: 0, localSeq: 1 } as never);
    expect(await state(h)).toBe('unreadable');
    expect(await repo(h).getBaby()).toBeNull();
    await repo(h).setBaby(null);
    expect(await row(h)).toMatchObject({ value: null, schemaVersion: SCHEMA_VERSION, updatedAt: NOW, rev: null, dirty: 1, localSeq: 2 });
    expect(await state(h)).toBe('none');
  });

  test('S-07.4 an extra key that the export drops does not make a value unreadable', async () => {
    const h = await openHarness({ now: NOW });
    await putBaby(h, { ...BABY, name: 'x' });
    expect(await state(h)).toBe('saved');
    expect(await repo(h).getBaby()).toStrictEqual({ birthDate: '2026-03-04', sex: 'female' });
  });
});
