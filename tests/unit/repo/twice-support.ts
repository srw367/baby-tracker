// Helpers for the D-12 repository tests (not a test file). Synthetic data only.
import { IDBFactory } from 'fake-indexeddb';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import type { Ask, Question } from '../../../src/domain/same-event';
import { openBackupHarness, rawDump, rawGet, rawPut, type BackupHarness } from '../../fixtures/backup-harness';
import { makeFile, stored, text } from '../../fixtures/export-builders';
import { randomUuids } from '../../fixtures/harness';
import { product } from '../../fixtures/phase-1b';
import { asEntry, id, NOW, pairSetting, type Rec } from '../../fixtures/twice';

let phones = 0;
export type Phone = BackupHarness;

/** One phone, its own database. `rows` are stored as records of this phone, `keys` as true `pair:` records. */
export async function phone(rows: Rec[] = [], keys: string[] = [], now = NOW): Promise<Phone> {
  const h = await openBackupHarness({ now, name: `twice-${++phones}`, factory: new IDBFactory(), uuids: randomUuids() });
  await rawPut(h.factory, h.name, 'sharedSettings', stored(product()));
  for (const r of rows) await put(h, r);
  for (const k of keys) await rawPut(h.factory, h.name, 'sharedSettings', stored(pairSetting(k)));
  return h;
}
export const put = (h: Phone, rec: Rec, localSeq = 1) => rawPut(h.factory, h.name, 'entries', stored(rec, localSeq));
export const row = async (h: Phone, x: Rec | string): Promise<Rec | undefined> =>
  rawGet(h.factory, h.name, 'entries', typeof x === 'string' ? x : id(x));
export const dump = (h: Phone) => rawDump(h.factory, h.name);

/** The pair as the screen would hold it: the stored records as they are now. */
export async function shownPair(h: Phone, ask: Ask, x: Rec, y: Rec | null): Promise<Question> {
  const one = async (r: Rec) => {
    const { dirty: _d, localSeq, doseHistoryConfirmed: _c, ...rest } = (await row(h, r))!;
    return { entry: asEntry(rest), localSeq: localSeq as number };
  };
  return { ask, a: await one(x), b: y ? await one(y) : null, nearby: [] };
}

/** The `pair:` records: key to value. */
export async function pairs(h: Phone): Promise<Record<string, unknown>> {
  const rows = (await dump(h)).sharedSettings.filter((s) => String(s.key).startsWith('pair:'));
  return Object.fromEntries(rows.map((s) => [s.key, s.value]));
}
export const truePairs = async (h: Phone): Promise<string[]> =>
  Object.entries(await pairs(h)).filter(([, v]) => v === true).map(([k]) => k).sort();

export async function backupOf(h: Phone): Promise<Rec> {
  const snapshot = await h.backup.readSnapshot();
  return buildExport(snapshot, { now: h.deps.now(), deviceId: h.deviceId, appVersion: '0.4.0' }).file as unknown as Rec;
}
/** The real import: check, preview, apply. Returns the preview summary. */
export async function importFile(h: Phone, file: Rec) {
  const res = checkImportText(text(file), { limits: 'none' });
  if (!res.ok) throw new Error(`refused: ${res.refusal.reason} ${JSON.stringify(res.refusal.problems)}`);
  const plan = await h.backup.planImport(res.checked);
  if (!plan.ok) throw new Error(`plan refused: ${plan.refusal.reason}`);
  const done = await h.backup.applyImport(res.checked, plan.plan, text(file).length);
  if (!done.ok) throw new Error(`apply refused: ${done.refusal.reason}`);
  h.entries.forgetUndo(); // the app does this after an import (ADR 0028)
  return plan.plan.summary;
}
/** Each backup is made before the other is imported. */
export async function bothWays(x: Phone, y: Phone) {
  const [fromX, fromY] = [await backupOf(x), await backupOf(y)];
  const atX = await importFile(x, fromY);
  const atY = await importFile(y, fromX);
  return { atX, atY };
}
export { makeFile };
