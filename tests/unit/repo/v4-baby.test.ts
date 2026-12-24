// #156b, the settings repository for the reserved `baby` setting (outings-and-growth.md 2.3, S-07 storage only). The
// birth date and sex are made up.
//
// INTERFACE (design 2.3): SettingsRepository.getBaby(): Promise<Baby | null>, setBaby(value: Baby | null): Promise<void>.
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { ValidationError } from '../../../src/repo/errors';
import { NOW } from '../../fixtures/builders';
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
