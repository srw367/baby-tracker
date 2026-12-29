// #156b, N-07.52: a build at version 3 (what the phones run until the update) refuses a version 4 backup and a version 4
// database and changes nothing. The schema version is mocked, so this stays a version 3 build after version 4 ships.
// Both pass today: controls. Synthetic data only.
import { describe, expect, test, vi } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import { classifyBootError } from '../../../src/ui/boot-error';
import { makeFile, text } from '../../fixtures/export-builders';
import { database, failure, openApp, snapshot } from '../../fixtures/newer-database';
import { fBaby, fGrowth, fOuting } from '../../fixtures/growth-outing';

vi.mock('../../../src/domain/schema-version', () => ({ SCHEMA_VERSION: 3 }));

const at4 = <T extends object>(r: T) => ({ ...r, schemaVersion: 4 });

describe('N-07.52 a version 3 build refuses version 4', () => {
  test('N-07.52 control: a version 4 backup is refused as newer, before any record is read', () => {
    const file = makeFile({ schemaVersion: 4, entries: [at4(fGrowth(1)), at4(fOuting(2))], sharedSettings: [at4(fBaby())] });
    const result = checkImportText(text(file));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.refusal).toMatchObject({ reason: 'newer', problems: [] });
  });

  test('N-07.52 control: a version 4 database is refused as too new and nothing in it changes', async () => {
    const { factory, name } = await database(40);
    const before = await snapshot(factory, name);
    const error = await failure(openApp(factory, name));
    expect(classifyBootError(error)).toBe('db-too-new');
    expect(await snapshot(factory, name)).toStrictEqual(before);
  });
});
