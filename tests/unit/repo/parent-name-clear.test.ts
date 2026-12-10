// #11 (docs/design/timeline.md 3.4, 5.6, 9): clearing a parent name. F-09.6 and F-09.10 (D-05, D-09).
// A cleared name is a normal synced write with value null (never a hard delete). It must survive an export and an
// import: validateSharedSetting accepts null for parentName:* keys, so no export lists it as unreadable and no import
// brings the old name back. Names in fixtures: "Parent A" only.
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { validateSharedSetting } from '../../../src/domain/validate';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import { NOW } from '../../fixtures/builders';
import { openBackupHarness, rawGet } from '../../fixtures/backup-harness';
import { text } from '../../fixtures/export-builders';

const DEVICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const key = `parentName:${DEVICE}`;
const setting = (value: unknown) => ({ key, value, schemaVersion: SCHEMA_VERSION, updatedAt: NOW, rev: null });
const ctx = { now: 0, mode: 'import' } as const;
const setName = (h: { settings: unknown }, id: string, name: string | null) =>
  (h.settings as { setParentName(id: string, n: string | null): Promise<void> }).setParentName(id, name);

describe('F-09.6 setParentName(id, null) clears the name softly', () => {
  test('F-09.6 getParentName is null afterwards; the record is still stored with value null, dirty 1, localSeq + 1', async () => {
    const h = await openBackupHarness({ now: NOW });
    await setName(h, h.deviceId, 'Parent A');
    const named = (await rawGet(h.factory, h.name, 'sharedSettings', `parentName:${h.deviceId}`))!;
    await setName(h, h.deviceId, null);
    expect(await h.settings.getParentName(h.deviceId)).toBeNull();
    const cleared = (await rawGet(h.factory, h.name, 'sharedSettings', `parentName:${h.deviceId}`))!;
    expect(cleared.value).toBeNull();
    expect(cleared.dirty).toBe(1);
    expect(cleared.localSeq).toBe((named.localSeq as number) + 1);
  });

  test('F-09.6 clearing a name that was never set writes a null record without throwing; the name is still null', async () => {
    const h = await openBackupHarness({ now: NOW });
    await expect(setName(h, h.deviceId, null)).resolves.toBeUndefined();
    expect(await h.settings.getParentName(h.deviceId)).toBeNull();
  });

  test('F-09.6 a set after a clear works again; the name of another phone is untouched', async () => {
    const h = await openBackupHarness({ now: NOW });
    const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    await setName(h, other, 'Parent B');
    await setName(h, h.deviceId, 'Parent A');
    await setName(h, h.deviceId, null);
    expect(await h.settings.getParentName(other)).toBe('Parent B');
    await setName(h, h.deviceId, 'Parent A');
    expect(await h.settings.getParentName(h.deviceId)).toBe('Parent A');
  });
});

describe('F-09.10 validateSharedSetting and the export/import round trip of a cleared name', () => {
  test('F-09.10 validateSharedSetting accepts null for a parentName:* key and still rejects a number, an object, an array, a boolean', () => {
    expect(validateSharedSetting(setting(null) as never, ctx)).toEqual([]);
    expect(validateSharedSetting(setting('Parent A') as never, ctx)).toEqual([]);
    for (const bad of [5, {}, [], true]) expect(validateSharedSetting(setting(bad) as never, ctx).length, JSON.stringify(bad)).toBeGreaterThan(0);
  });

  test('F-09.10 null is not accepted for a key that never allowed it (homeZone)', () => {
    const bad = { key: 'homeZone', value: null, schemaVersion: SCHEMA_VERSION, updatedAt: NOW, rev: null };
    expect(validateSharedSetting(bad as never, ctx).length).toBeGreaterThan(0);
  });

  test('F-09.10 set a name, clear it, export: no unreadable record, the null setting is in the file; import it again: still cleared', async () => {
    const T = Math.max(NOW, Date.now());
    const h = await openBackupHarness({ now: T });
    await setName(h, h.deviceId, 'Parent A');
    await setName(h, h.deviceId, null);
    const { file, counts } = buildExport(await h.backup.readSnapshot(), { now: T, deviceId: h.deviceId, appVersion: '0.4.0' });
    expect(counts.unreadable).toBe(0);
    expect(file.unreadable).toBeUndefined();
    const inFile = file.sharedSettings.find((s) => s.key === `parentName:${h.deviceId}`);
    expect(inFile?.value).toBeNull();

    const body = text(file);
    const checked = checkImportText(body);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const planned = await h.backup.planImport(checked.checked);
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    const done = await h.backup.applyImport(checked.checked, planned.plan, body.length);
    expect(done.ok).toBe(true);
    expect(await h.settings.getParentName(h.deviceId)).toBeNull();
  });

  test('F-09.10 onto a fresh phone the cleared name stays cleared (not "Parent A" from an older copy)', async () => {
    const T = Math.max(NOW, Date.now());
    const a = await openBackupHarness({ now: T });
    await setName(a, a.deviceId, 'Parent A');
    await setName(a, a.deviceId, null);
    const { file } = buildExport(await a.backup.readSnapshot(), { now: T, deviceId: a.deviceId, appVersion: '0.4.0' });
    const body = text(file);
    const b = await openBackupHarness({ now: T });
    const checked = checkImportText(body);
    if (!checked.ok) throw new Error('file refused');
    const planned = await b.backup.planImport(checked.checked);
    if (!planned.ok) throw new Error('plan refused');
    expect((await b.backup.applyImport(checked.checked, planned.plan, body.length)).ok).toBe(true);
    expect(await b.settings.getParentName(a.deviceId)).toBeNull();
  });
});
