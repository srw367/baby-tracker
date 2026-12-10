// #12 (docs/design/export-import.md 5.2 step 7, data-model 7.1 rule 3): each record is migrated from ITS OWN
// schemaVersion, not from the envelope's. Case D-09.9, the "v2 envelope holding a v1 and a v2 record" half.
// The real SCHEMA_VERSION is 2 (#33), so this file runs the checker in a small pretend world where the app is at
// version 2: SCHEMA_VERSION is mocked to 2 and the migration runner is a recording stand-in that stamps version 2
// (the real v1 -> v2 step is #33's; it changes no shape the checker looks at). The real chain is covered by
// tests/unit/db/migrations.test.ts.
import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../../../src/domain/schema-version', () => ({ SCHEMA_VERSION: 2 }));
vi.mock('../../../src/db/migrations', () => ({
  migrateRecord: vi.fn((record: Record<string, unknown>) => ({ ...record, schemaVersion: 2 })),
}));

import { migrateRecord } from '../../../src/db/migrations';
import { checkImportText } from '../../../src/io/import-check';
import { fDiaper, fHome, fHomeZone, fSleep, makeFile, text, eid } from '../../fixtures/export-builders';

const spy = vi.mocked(migrateRecord);
beforeEach(() => {
  spy.mockClear(); // not returned: vitest would call a returned function as cleanup
});

const at = (rec: Record<string, unknown>, v: number) => ({ ...rec, schemaVersion: v });

describe('D-09.9 per-record versions in a v2 envelope', () => {
  test('D-09.9 a v2 envelope holding a v1 entry and a v2 entry imports both, each migrated from its own version', () => {
    const file = makeFile({ schemaVersion: 2, entries: [at(fDiaper(1), 1), at(fSleep(2), 2)], places: [at(fHome(), 1)], sharedSettings: [at(fHomeZone(), 2)] });
    const res = checkImportText(text(file));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.checked.entries.map((e) => e.schemaVersion)).toEqual([2, 2]);
    expect(res.checked.places[0]!.schemaVersion).toBe(2);
    expect(res.checked.sharedSettings[0]!.schemaVersion).toBe(2);
    // migrateRecord(record, table, ownVersion): the third argument is each record's own version, in file order.
    const calls = spy.mock.calls.map((c) => [(c[0] as { id?: string; key?: string }).id ?? (c[0] as { key?: string }).key, c[2]]);
    expect(calls).toEqual([
      [eid(1), 1],
      [eid(2), 2],
      ['home', 1],
      ['homeZone', 2],
    ]);
  });

  test('D-09.9 an envelope at version 3 (newer than this pretend app) is refused before any record is migrated', () => {
    const res = checkImportText(text(makeFile({ schemaVersion: 3, entries: [fDiaper(1)] })));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.refusal.reason).toBe('newer');
    expect(spy).not.toHaveBeenCalled();
  });

  test('D-09.9 in a v1 envelope a record claiming version 2 is schemaVersion/newer-record (a record cannot be newer than its file)', () => {
    const res = checkImportText(text(makeFile({ schemaVersion: 1, entries: [at(fDiaper(1), 1), at(fSleep(2), 2)] })));
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.refusal.problems).toContainEqual({ table: 'entries', index: 1, kind: 'sleep', field: 'schemaVersion', code: 'newer-record' });
  });

  test('D-09.9 a v1 envelope with only v1 records is migrated up from version 1 and accepted', () => {
    const res = checkImportText(text(makeFile({ schemaVersion: 1, entries: [at(fDiaper(1), 1)], places: [at(fHome(), 1)], sharedSettings: [at(fHomeZone(), 1)] })));
    expect(res.ok).toBe(true);
    expect(spy.mock.calls.every((c) => c[2] === 1)).toBe(true);
  });
});
