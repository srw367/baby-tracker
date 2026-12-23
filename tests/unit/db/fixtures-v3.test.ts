// The frozen v3 fixtures (tests/fixtures/schema/v3.ts and exports/v3-sample.json), made before version 4
// (outings-and-growth.md 2.1 condition 9). When a later schema version ships, these must still pass with that version's
// code: a migration from v3 must keep every field. Only N-07.47 names the current schema. Synthetic data only.
import Dexie from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { ENTRY_KINDS } from '../../../src/domain/types';
import type { Entry } from '../../../src/domain/types';
import { validateEntry, validatePlace, validateSharedSetting } from '../../../src/domain/validate';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import { openBackupHarness, rawDump, stripLocal } from '../../fixtures/backup-harness';
import type { Dump } from '../../fixtures/backup-harness';
import { openHarness } from '../../fixtures/harness';
import {
  V3_CONFIRMED_DOSE_ID, V3_DEVICE_ID, V3_STORES, V3_VERSION, createV3Database, v3Sample,
} from '../../fixtures/schema/v3';

const IMPORT = { now: 0, mode: 'import' } as const;
const AFTER = v3Sample.exportedAt + 60_000;
const entries = v3Sample.entries as unknown as Entry[];
const atCurrentVersion = <T extends object>(record: T) => ({ ...record, schemaVersion: SCHEMA_VERSION });
const byKey = (rows: object[]) => [...rows].sort((a, b) => {
  const key = (r: object) => String((r as { id?: string; key?: string }).id ?? (r as { key?: string }).key);
  return key(a) < key(b) ? -1 : 1;
});
const schemaOf = (db: Dexie) => Object.fromEntries(db.tables.map((t) =>
  [t.name, [t.schema.primKey.src, ...t.schema.indexes.map((i) => i.src)]]));
const detail = (e: Entry, key: string): unknown => (e.details as unknown as Record<string, unknown>)[key];

describe('N-07.47 the current schema equals the frozen v3 snapshot', () => {
  test('N-07.47 version, tables, keys and indexes are those of the snapshot', async () => {
    const h = await openHarness();
    const snapshot = new Dexie('v3-snapshot', { indexedDB: new IDBFactory() as unknown as globalThis.IDBFactory, IDBKeyRange });
    snapshot.version(V3_VERSION).stores(V3_STORES);
    await snapshot.open();
    expect(SCHEMA_VERSION).toBe(V3_VERSION);
    expect(schemaOf(h.db)).toEqual(schemaOf(snapshot));
    snapshot.close();
    h.db.close();
  });
});

describe('N-07.48 the current app opens a stored v3 database unchanged', () => {
  test('N-07.48 every raw record and local-only field is as it was, the dose history flag included', async () => {
    const factory = new IDBFactory();
    const name = 'v3-fixture';
    await createV3Database(factory, name);
    const before = await rawDump(factory, name);

    const h = await openHarness({ factory, name, now: AFTER });
    h.db.close();
    const after = await rawDump(factory, name);

    for (const table of ['entries', 'places', 'sharedSettings'] as const) {
      const expected = before[table].map(atCurrentVersion);
      expect(after[table]).toEqual(expected);
      expect(JSON.stringify(after[table])).toBe(JSON.stringify(expected));
    }
    expect(after.deviceMeta).toEqual(before.deviceMeta);
    expect(after.entries.filter((e) => e.doseHistoryConfirmed === 1).map((e) => e.id)).toEqual([V3_CONFIRMED_DOSE_ID]);
  });

  test('N-07.48 the repository reads it: every entry, the running sleep, the confirmed dose, and an export equal to the sample', async () => {
    const factory = new IDBFactory();
    const name = 'v3-fixture-read';
    await createV3Database(factory, name);
    const h = await openBackupHarness({ factory, name, now: AFTER });

    expect(h.deviceId).toBe(V3_DEVICE_ID);
    for (const e of entries) expect(await h.entries.get(e.id, { includeDeleted: true }), e.id).toEqual(atCurrentVersion(e));
    expect((await h.entries.listRunning()).map((e) => e.kind)).toEqual(['sleep']);
    expect((await h.entries.getCare('medicine', V3_CONFIRMED_DOSE_ID))?.doseHistoryConfirmed).toBe(1);
    expect((await h.entries.listProducts()).map((p) => p.label)).toEqual(['Sample drops 100 mg/5 mL']);
    expect(await h.settings.getTempLocation()).toEqual({ placeId: '00000003-0000-4000-8000-000000000001', name: 'Sample park' });
    const { file, counts } = buildExport(await h.backup.readSnapshot(), {
      now: v3Sample.exportedAt, deviceId: h.deviceId, appVersion: v3Sample.appVersion,
    });
    expect(counts.unreadable).toBe(0);
    expect(file).toEqual({
      ...v3Sample,
      schemaVersion: SCHEMA_VERSION,
      entries: entries.map(atCurrentVersion),
      places: v3Sample.places.map(atCurrentVersion),
      sharedSettings: v3Sample.sharedSettings.map(atCurrentVersion),
    });
    h.db.close();
  });
});

describe('D-09.63 the frozen v3 export is what it claims to be', () => {
  test('D-09.63 every entry kind, a linked medicine, a tombstone, a running timer, places and settings', () => {
    expect(v3Sample.schemaVersion).toBe(3);
    expect(new Set(entries.map((e) => e.kind))).toEqual(new Set(['diaper', 'feed', 'sleep', 'solids', 'medicine', 'temperature']));
    for (const kind of new Set(entries.map((e) => e.kind))) expect(ENTRY_KINDS).toContain(kind);
    const linked = entries.filter((e) => e.kind === 'medicine' && detail(e, 'temperatureEntryId') !== null);
    expect(linked).toHaveLength(1);
    expect(entries.find((e) => e.id === detail(linked[0]!, 'temperatureEntryId'))?.kind).toBe('temperature');
    expect(entries.filter((e) => e.deleted === 1)).toHaveLength(1);
    expect(entries.filter((e) => e.running === 1).map((e) => e.kind)).toEqual(['sleep']);
    expect(v3Sample.places.map((p) => p.deleted)).toEqual([0, 0, 1]);
    expect(new Set(v3Sample.sharedSettings.map((s) => s.key.split(':')[0])))
      .toEqual(new Set(['homeZone', 'medicineProduct', 'parentName', 'tempLocation']));
    expect(JSON.stringify(v3Sample)).not.toMatch(/"(doseHistoryConfirmed|dirty|localSeq|unreadable)":/);
    for (const r of [...v3Sample.entries, ...v3Sample.places, ...v3Sample.sharedSettings]) expect(r.schemaVersion).toBe(3);
  });

  test('D-09.63 every record passes validation with the current version stamp', () => {
    for (const e of entries) expect(validateEntry(atCurrentVersion(e), IMPORT), e.id).toEqual([]);
    for (const p of v3Sample.places) expect(validatePlace(atCurrentVersion(p) as never, IMPORT)).toEqual([]);
    for (const s of v3Sample.sharedSettings) expect(validateSharedSetting(atCurrentVersion(s) as never, IMPORT)).toEqual([]);
  });
});

describe('D-09.64 the frozen v3 export imports with nothing lost or refused', () => {
  test('D-09.64 the check accepts every record unchanged', () => {
    const res = checkImportText(JSON.stringify(v3Sample));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.checked.entries).toEqual(entries.map(atCurrentVersion));
    expect(res.checked.places).toEqual(v3Sample.places.map(atCurrentVersion));
    expect(res.checked.sharedSettings).toEqual(v3Sample.sharedSettings.map(atCurrentVersion));
    expect(res.checked.unreadableInFile).toBe(0);
  });

  test('D-09.64 on a new phone every record is stored as in the file', async () => {
    const h = await openBackupHarness({ now: AFTER });
    const text = JSON.stringify(v3Sample);
    const res = checkImportText(text);
    if (!res.ok) throw new Error('refused');
    const preview = await h.backup.planImport(res.checked);
    if (!preview.ok) throw new Error(preview.refusal.reason);
    expect(await h.backup.applyImport(res.checked, preview.plan, text.length)).toMatchObject({ ok: true });
    const stored: Dump = await rawDump(h.factory, h.name);
    for (const table of ['entries', 'places', 'sharedSettings'] as const) {
      // The history flag is local to the phone that saved the dose: a restore does not bring it (ADR 0033).
      expect(byKey(stripLocal(stored[table]))).toEqual(byKey(v3Sample[table].map(atCurrentVersion)));
    }
    expect(stored.entries.filter((e) => 'doseHistoryConfirmed' in e)).toEqual([]);
    h.db.close();
  });
});
