import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { expect, test } from 'vitest';
import v1 from '../../fixtures/exports/v1-sample.json';
import v2 from '../../fixtures/exports/v2-sample.json';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import { createBackupRepository } from '../../../src/repo/backup';
import { byId, openBackupHarness, rawDump, rawPut, stripLocal } from '../../fixtures/backup-harness';
import { eid, fDiaper, makeFile, NOW, stored, tomb } from '../../fixtures/export-builders';
import { medicine, phase1bFile, product, READING_ID, stampCurrent, temperature } from '../../fixtures/phase-1b';

function checkedFile(file: unknown) {
  const checked = checkImportText(JSON.stringify(file));
  expect(checked.ok, checked.ok ? undefined : JSON.stringify(checked.refusal)).toBe(true);
  if (!checked.ok) throw new Error('Expected a valid synthetic backup');
  return checked.checked;
}

async function restore(h: Awaited<ReturnType<typeof openBackupHarness>>, file: unknown) {
  const checked = checkedFile(file);
  const preview = await h.backup.planImport(checked);
  expect(preview.ok, preview.ok ? undefined : JSON.stringify(preview.refusal)).toBe(true);
  if (!preview.ok) throw new Error('Expected an import preview');
  expect(await h.backup.applyImport(checked, preview.plan, JSON.stringify(file).length)).toMatchObject({ ok: true });
}

test.each([v1, v2])('D-09 N-07 restores a released v$schemaVersion backup with a v3 version stamp and exact data', async (file) => {
  const h = await openBackupHarness({ now: NOW });
  await restore(h, file);
  const restored = await rawDump(h.factory, h.name);
  for (const table of ['entries', 'places', 'sharedSettings'] as const) {
    expect(byId(stripLocal(restored[table]))).toEqual(byId(file[table].map(stampCurrent)));
  }
});

test('D-09 F-20 F-21 JSON round trip preserves exact v3 pairs, weak links, tombstones and unused products', async () => {
  const entries = [
    medicine(711, { temperatureEntryId: READING_ID }),
    temperature(),
    medicine(713, { temperatureEntryId: eid(799), dose: { value: 7.125, unit: 'mg' } }),
    tomb(temperature(714, { method: null }), NOW),
  ];
  const unused = product(eid(715), 'Unused synthetic formulation');
  const ambiguous = product(eid(716), 'Sample\u200D infant 160 mg/5 mL');
  const source = await openBackupHarness({ now: NOW });
  await restore(source, phase1bFile({ entries, sharedSettings: [product(), unused, ambiguous] }));
  const { file } = buildExport(await source.backup.readSnapshot(), { now: NOW, deviceId: source.deviceId, appVersion: '0.4.0' });
  expect(file.schemaVersion).toBe(SCHEMA_VERSION);
  expect(byId(file.entries.map((entry) => ({ ...entry })))).toEqual(byId(entries));
  expect(file.sharedSettings).toEqual(expect.arrayContaining([product(), unused, ambiguous]));
  expect(JSON.stringify(file)).not.toMatch(/"dirty"|"localSeq"|"deviceMeta"/);

  const destination = await openBackupHarness({ now: NOW });
  await restore(destination, file);
  expect(byId(stripLocal((await rawDump(destination.factory, destination.name)).entries))).toEqual(byId(entries));
  const preview = await destination.backup.planImport(checkedFile(file));
  expect(preview).toMatchObject({ ok: true, plan: { summary: { nothingToDo: true } } });
});

test.each([false, true])('D-09 D-05 refuses a readable same-UUID kind conflict even for a tombstone=%s', async (deleted) => {
  // Legacy kinds isolate the new merge guard from v3 kind support and migration.
  const h = await openBackupHarness({ now: NOW });
  const incoming = fDiaper(711, { deleted: deleted ? 1 : 0 });
  const otherKind = { ...incoming, kind: 'feed', deleted: 0, details: { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } } };
  await rawPut(h.factory, h.name, 'entries', stored(otherKind));
  const before = await rawDump(h.factory, h.name);
  const preview = await h.backup.planImport(checkedFile(makeFile({ entries: [incoming] })));
  expect(preview).toMatchObject({ ok: false, refusal: { reason: expect.any(String) } });
  expect(await rawDump(h.factory, h.name)).toEqual(before);
});

test('D-09 F-21 refuses an incoming product UUID with a different exact display label', async () => {
  const h = await openBackupHarness({ now: NOW });
  const existing = product();
  await restore(h, phase1bFile({ sharedSettings: [existing] }));
  const before = await rawDump(h.factory, h.name);
  const incoming = { ...existing, value: 'Different synthetic formulation' };
  const preview = await h.backup.planImport(checkedFile(phase1bFile({ sharedSettings: [incoming] })));
  expect(preview).toMatchObject({ ok: false, refusal: { reason: expect.any(String) } });
  expect(await rawDump(h.factory, h.name)).toEqual(before);
});

test.each(['localSeq', 'content', 'damaged content'] as const)('D-09 N-09 invalidates a replacement preview after a concurrent change to %s', async (change) => {
  const h = await openBackupHarness({ now: NOW });
  let imports = 0;
  const repo = createBackupRepository(h.db, h.deps, { onImported: () => { imports += 1; } });
  const original = stored(fDiaper(711));
  const local = change === 'damaged content' ? { ...original, details: null, localSeq: 'unreliable' } : original;
  await rawPut(h.factory, h.name, 'entries', local);
  const file = makeFile({ entries: [tomb(fDiaper(711), NOW), fDiaper(712)] });
  const checked = checkedFile(file);
  const preview = await repo.planImport(checked);
  if (change === 'damaged content' && !preview.ok) {
    // ADR 0039 allows refusing a damaged replacement when equality cannot be established.
    expect(await rawDump(h.factory, h.name)).toMatchObject({ entries: [local] });
    return;
  }
  expect(preview).toMatchObject({ ok: true, plan: { summary: { willDelete: { total: 1 } } } });
  if (!preview.ok) return;
  const concurrent = { ...local, ...(change === 'localSeq' ? { localSeq: 2 } : { comment: 'Concurrent correction' }) };
  await rawPut(h.factory, h.name, 'entries', concurrent);
  const before = await rawDump(h.factory, h.name);
  expect(await repo.applyImport(checked, preview.plan, JSON.stringify(file).length)).toMatchObject({
    ok: false,
    refusal: { reason: 'changed' },
  });
  expect(await rawDump(h.factory, h.name)).toEqual(before);
  expect(imports).toBe(0);
});
