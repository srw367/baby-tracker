// #226, N-07.124: a build at version 4 (0.3.0, on the phones until the update) refuses a version 5 backup before reading
// any entry, and a version 5 database, and changes nothing. The schema version is mocked, so this stays a version 4 build
// after version 5 ships. Controls: both pass before the feature. Synthetic data only.
import { describe, expect, test, vi } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import { classifyBootError } from '../../../src/ui/boot-error';
import { fSolids, makeFile, text } from '../../fixtures/export-builders';
import { database, failure, openApp, snapshot } from '../../fixtures/newer-database';

vi.mock('../../../src/domain/schema-version', () => ({ SCHEMA_VERSION: 4 }));

describe('N-07.124 a version 4 build refuses version 5', () => {
  test('N-07.124 control: a version 5 backup with a list is refused as newer, with no record problems', () => {
    const rec = fSolids(1, {
      details: { food: 'Banana', liking: 4, reaction: 'none', amount: null, mixedWith: ['formula', 'cereal'] },
    });
    const file = makeFile({ schemaVersion: 5, entries: [{ ...rec, schemaVersion: 5 }] });
    const result = checkImportText(text(file));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.refusal).toMatchObject({ reason: 'newer', problems: [] });
  });

  test('N-07.124 control: a version 5 database is refused as too new and nothing in it changes', async () => {
    const { factory, name } = await database(50);
    const before = await snapshot(factory, name);
    const error = await failure(openApp(factory, name));
    expect(classifyBootError(error)).toBe('db-too-new');
    expect(await snapshot(factory, name)).toStrictEqual(before);
  });
});
