// #112 part 2 (design data-model-and-storage.md 7.4.2 "Where a record starts", 7.4.5 rule 6, 7.4.6): in one pass each record
// starts at its own version or the database's, whichever is lower, and a step that fails can be corrected without loss.
// Steps 2 and 3 are replaced by ones that note on the record that they ran. Synthetic data only.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { failure, openApp as open, snapshot } from '../../fixtures/newer-database';
import { VERSIONED, diapers, oldDatabase, recordKeys } from '../../fixtures/old-database';

const state = vi.hoisted(() => ({ failId: undefined as string | undefined }));
type Noted = Record<string, unknown> & { id?: string; via?: number[] };
vi.mock('../../../src/db/migrations/v002', () => ({
  migrateV2: (r: Noted) => ({ ...r, schemaVersion: 2, via: [...(r.via ?? []), 2] }),
}));
vi.mock('../../../src/db/migrations/v003', () => ({
  migrateV3: (r: Noted) => {
    if (state.failId !== undefined && r.id === state.failId) throw new Error('synthetic failure on one record');
    return { ...r, schemaVersion: 3, via: [...(r.via ?? []), 3] };
  },
}));

beforeEach(() => (state.failId = undefined));

/** One diaper, marked as the case says; `drop` removes schemaVersion. */
function marked(i: number, mark: unknown, drop = false) {
  const record: Record<string, unknown> = { ...diapers(i + 1, 2)[i]!, schemaVersion: mark, unknownField: 'kept' };
  if (drop) delete record.schemaVersion;
  return record;
}

async function upgradedRecord(from: 1 | 2, record: Record<string, unknown>) {
  const { factory, name } = await oldDatabase(from, { entries: [record] });
  (await open(factory, name)).close();
  return (await snapshot(factory, name)).stores.entries!.rows.find((r) => (r as Noted).id === record.id) as Noted;
}

describe('N-07.37 where a record starts', () => {
  test('N-07.37 in a version 2 database a record left at version 1 gets every step from its own version', async () => {
    const record = marked(0, 1);
    expect(await upgradedRecord(2, record)).toEqual({ ...record, schemaVersion: SCHEMA_VERSION, via: [2, 3] });
  });

  test('N-07.37 a place and a setting left at version 1 get every step too', async () => {
    const place = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Park', schemaVersion: 1, deleted: 0, dirty: 1, localSeq: 9 };
    const setting = { key: 'temporaryLocation', value: null, schemaVersion: 1, dirty: 1, localSeq: 9 };
    const { factory, name } = await oldDatabase(2, { places: [place], sharedSettings: [setting] });
    (await open(factory, name)).close();
    const after = await snapshot(factory, name);
    expect(after.stores.places!.rows).toContainEqual({ ...place, schemaVersion: SCHEMA_VERSION, via: [2, 3] });
    expect(after.stores.sharedSettings!.rows).toContainEqual({ ...setting, schemaVersion: SCHEMA_VERSION, via: [2, 3] });
  });

  test.each([
    { what: 'the database version', mark: 2 },
    { what: 'no schemaVersion', mark: undefined, drop: true },
    { what: 'null', mark: null },
    { what: 'the text "1"', mark: '1' },
    { what: '0', mark: 0 },
    { what: '-1', mark: -1 },
    { what: '1.5', mark: 1.5 },
    { what: 'a higher version, 9', mark: 9 },
  ])('N-07.37 control: in a version 2 database a record with $what gets the database steps and ends current', async ({ mark, drop }) => {
    const record = marked(0, mark, drop);
    expect(await upgradedRecord(2, record)).toEqual({ ...record, schemaVersion: SCHEMA_VERSION, via: [3] });
  });

  test('N-07.37 control: in a version 1 database a record already marked 2 gets the database steps', async () => {
    const record = marked(0, 2);
    expect(await upgradedRecord(1, record)).toEqual({ ...record, schemaVersion: SCHEMA_VERSION, via: [2, 3] });
  });
});

describe('N-07.28 a failing step is corrected', () => {
  test('N-07.28 control: with a step that throws on one record nothing changes; corrected, phones one and two versions behind upgrade and the other records come out as before', async () => {
    const extra = diapers(250, 2);
    const bad = extra[240]!.id;
    const phones = [
      { from: 1 as const, via: [2, 3], db: await oldDatabase(1, { entries: diapers(250, 1) }) },
      { from: 2 as const, via: [3], db: await oldDatabase(2, { entries: extra }) },
    ];
    for (const { from, via, db } of phones) {
      const before = await snapshot(db.factory, db.name);
      state.failId = bad;
      expect(await failure(open(db.factory, db.name)), `from ${from}: the upgrade fails`).toBeDefined();
      expect(await snapshot(db.factory, db.name), `from ${from}: nothing changed`).toEqual(before);

      state.failId = undefined; // the corrected step
      (await open(db.factory, db.name)).close();

      const after = await snapshot(db.factory, db.name);
      expect(recordKeys(after)).toEqual(recordKeys(before));
      for (const table of VERSIONED) {
        expect(after.stores[table]!.rows).toEqual(before.stores[table]!.rows.map((r) => ({ ...(r as object), schemaVersion: SCHEMA_VERSION, via })));
      }
    }
  });
});
