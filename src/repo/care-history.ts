import type { AppDb } from '../db/schema';
import { isDistinctMedicineLabel, medicineLabelKey, MEDICINE_PRODUCT_PREFIX, PRESET_MEDICINE_LABELS } from '../domain/medicine-label';
import { SCHEMA_VERSION } from '../domain/schema-version';
import { normalizePlaceName } from '../domain/text';
import type { EntryRecord, MedicineEntry, TemperatureEntry, UtcMs, Uuid } from '../domain/types';
import { validateEntry, validateSharedSetting } from '../domain/validate';
import { DEFAULT_LIMITS } from '../io/limits';
import { ConflictError, ValidationError } from './errors';

export type CareKind = 'medicine' | 'temperature';
export type CareRecord<K extends CareKind = CareKind> = Extract<EntryRecord, { kind: CareKind }> & { kind: K };
export type Product = { id: Uuid | null; label: string };
export const PRESETS: readonly Product[] = PRESET_MEDICINE_LABELS.map((label) => ({ id: null, label }));
const validation = { now: 0, mode: 'import' } as const;

export async function listProducts(db: AppDb): Promise<Product[]> {
  return (await db.sharedSettings.where('key').startsWith(MEDICINE_PRODUCT_PREFIX).toArray())
    .filter((s): s is typeof s & { value: string } => typeof s.value === 'string' && validateSharedSetting(s, validation).length === 0)
    .map((s) => ({ id: s.key.slice(MEDICINE_PRODUCT_PREFIX.length), label: s.value }));
}

export async function addProduct(db: AppDb, name: string, id: Uuid, now: UtcMs): Promise<Product> {
  const label = normalizePlaceName(name);
  const labelKey = medicineLabelKey(label);
  const record = { key: `${MEDICINE_PRODUCT_PREFIX}${id}`, value: label, schemaVersion: SCHEMA_VERSION, updatedAt: now, rev: null, dirty: 1 as const, localSeq: 1 };
  const issues = validateSharedSetting(record, validation);
  if (issues.length || !isDistinctMedicineLabel(labelKey)) {
    throw new ValidationError([{ field: 'medicineName', code: 'invalid-product-label' }]);
  }
  return db.transaction('rw', db.sharedSettings, async () => {
    if ((await listProducts(db)).some((p) => medicineLabelKey(p.label) === labelKey)) {
      throw new ValidationError([{ field: 'medicineName', code: 'duplicate-product-label' }]);
    }
    const count = await db.sharedSettings.count();
    if (count >= MAX_PRODUCT_SETTINGS) throw new ValidationError([{ field: 'medicineName', code: 'storage-limit' }]);
    await db.sharedSettings.add(record);
    return { id, label };
  });
}

const MAX_PRODUCT_SETTINGS = Math.min(DEFAULT_LIMITS.IMPORT_MAX_SETTINGS, DEFAULT_LIMITS.TOTAL_SETTINGS_MAX);

export function matchesProduct(entry: MedicineEntry, products: readonly Product[]): boolean {
  const { medicineProductId, medicineName } = entry.details;
  return medicineProductId === null
    ? PRESETS.some((p) => p.label === medicineName)
    : products.some((p) => p.id === medicineProductId && p.label === medicineName);
}

export function eligibleDose(entry: CareRecord<'medicine'>, products: readonly Product[]): boolean {
  return entry.doseHistoryConfirmed === 1 && unambiguousProduct(entry, products);
}

/** A usable product whose dose was never saved on this phone (restored from a backup): one save makes it copyable. */
export function needsConfirmation(entry: CareRecord<'medicine'>, products: readonly Product[]): boolean {
  return entry.doseHistoryConfirmed !== 1 && unambiguousProduct(entry, products);
}

function unambiguousProduct(entry: MedicineEntry, products: readonly Product[]): boolean {
  const label = medicineLabelKey(entry.details.medicineName);
  return entry.details.medicineProductId !== null && isDistinctMedicineLabel(label) &&
    matchesProduct(entry, products) && products.filter((p) => medicineLabelKey(p.label) === label).length === 1;
}

function validCare<K extends CareKind>(entry: EntryRecord, kind: K): entry is CareRecord<K> {
  return entry.kind === kind && entry.deleted === 0 && validateEntry(entry, validation).length === 0;
}

export async function getCare<K extends CareKind>(db: AppDb, kind: K, id: Uuid): Promise<CareRecord<K> | undefined> {
  const row = await db.entries.get(id);
  return row && validCare(row, kind) ? row : undefined;
}

export async function latestCare<K extends CareKind>(
  db: AppDb, kind: K, at: UtcMs, opts: { after?: UtcMs; productId?: Uuid } = {},
): Promise<CareRecord<K> | undefined> {
  const match = (r: EntryRecord): r is CareRecord<K> =>
    (opts.productId === undefined || r.kind === 'medicine' && r.details.medicineProductId === opts.productId) && validCare(r, kind);
  const index = () => db.entries.where('[kind+start]');
  const newest = await index().between([kind, opts.after ?? -Infinity], [kind, at], false, true).reverse().filter(match).first();
  if (!newest) return undefined;
  // The compound index orders by start. Explicitly break a start tie by createdAt then ID.
  const ties = await index().equals([kind, newest.start]).toArray();
  return ties.filter(match).sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))[0];
}

export interface CareSaveGuard {
  history?: { source: CareRecord; productId?: Uuid };
  link?: CareRecord<'temperature'>;
  confirmDose?: boolean;
}

const doseSource = (r: MedicineEntry) => [r.id, r.start, r.details.medicineProductId, r.details.dose.value, r.details.dose.unit];
const readingSource = (r: TemperatureEntry) => [r.id, r.start, r.startZone, r.details.reading.value, r.details.reading.unit, r.details.method];

export async function checkCareSave(db: AppDb, next: MedicineEntry | TemperatureEntry, before: CareRecord | null, guard: CareSaveGuard | undefined): Promise<boolean> {
  const changed = (message: string): never => { throw new ConflictError(message); };
  if (next.kind === 'medicine') {
    const products = await listProducts(db);
    const m = before?.kind === 'medicine' ? before : undefined;
    const productChanged = !m || m.details.medicineProductId !== next.details.medicineProductId || m.details.medicineName !== next.details.medicineName;
    if (productChanged && !matchesProduct(next, products)) changed('The medicine choice changed. Review it again.');
    const history = guard?.history;
    if (history?.source.kind === 'medicine') {
      const current = await latestCare(db, 'medicine', next.start, history.productId ? { productId: history.productId } : {});
      if (!current || !eligibleDose(current, products) || next.details.medicineProductId !== current.details.medicineProductId ||
        next.details.dose.value !== current.details.dose.value || next.details.dose.unit !== current.details.dose.unit ||
        JSON.stringify(doseSource(current)) !== JSON.stringify(doseSource(history.source))) {
        changed('Medicine history changed. Review the dose again.');
      }
    }
    const id = next.details.temperatureEntryId;
    if (id !== null && id !== m?.details.temperatureEntryId) {
      const stored = await getCare(db, 'temperature', id);
      const shown = guard?.link;
      if (stored?.kind !== 'temperature' || !shown || stored.localSeq !== shown.localSeq || JSON.stringify(readingSource(stored)) !== JSON.stringify(readingSource(shown))) {
        changed('The linked reading changed. Reselect it.');
      }
    }
    return (!before || guard?.confirmDose === true) && unambiguousProduct(next, products);
  } else if (guard?.history?.source.kind === 'temperature') {
    const current = await latestCare(db, 'temperature', next.start);
    if (!current || JSON.stringify(readingSource(current)) !== JSON.stringify(readingSource(guard.history.source))) {
      changed('Temperature history changed. Review the reading again.');
    }
  }
  return false;
}
