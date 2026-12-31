import type { AppDb } from '../db/schema';
import { isDistinctMedicineLabel, medicineLabelKey, MEDICINE_PRODUCT_PREFIX, PRESET_MEDICINE_LABELS } from '../domain/medicine-label';
import { SCHEMA_VERSION } from '../domain/schema-version';
import { normalizePlaceName } from '../domain/text';
import type { EntryRecord, MedicineEntry, TemperatureEntry, UtcMs, Uuid } from '../domain/types';
import { PAIR_PREFIX, validateEntry, validateSharedSetting } from '../domain/validate';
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
    const count = (await db.sharedSettings.count()) - (await db.sharedSettings.where('key').startsWith(PAIR_PREFIX).count());
    if (count >= MAX_PRODUCT_SETTINGS) throw new ValidationError([{ field: 'medicineName', code: 'storage-limit' }]);
    await db.sharedSettings.add(record);
    return { id, label };
  });
}

// Room is left below the limit for the settings written without a check (a parent name, the temporary place, the baby), so
// this phone's own backup can always be imported (same-event.md 6.2).
const MAX_PRODUCT_SETTINGS = DEFAULT_LIMITS.TOTAL_SETTINGS_MAX - 50;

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
    validCare(r, kind) && (opts.productId === undefined || r.kind === 'medicine' && (r as MedicineEntry).details.medicineProductId === opts.productId);
  const index = () => db.entries.where('[kind+start]');
  const newest = await index().between([kind, opts.after ?? -Infinity], [kind, at], false, true).reverse().filter(match).first();
  if (!newest) return undefined;
  // The compound index orders by start. Explicitly break a start tie by createdAt then ID.
  const ties = await index().equals([kind, newest.start]).toArray();
  return ties.filter(match).sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))[0];
}

/** The elapsed hours of Home's care tiles, and how long an unreadable record can bring up the line (#294). */
export const CARE_WINDOW_MS = 86_400_000;

/**
 * The start of the newest medicine record in (after, now] that can't be read and is not older than `shown`, the dose on
 * screen, if there is one (#294): a later dose may be missing. `deleted` counts unless it is 1.
 */
async function unreadableSince(db: AppDb, now: UtcMs, after: UtcMs, shown: CareRecord<'medicine'> | undefined): Promise<UtcMs | undefined> {
  const from = shown && shown.start > after;
  if (from && shown.start > now) return undefined; // a key range can't run backwards
  const row = await db.entries.where('[kind+start]')
    .between(['medicine', from ? shown.start : after], ['medicine', now], !!from, true).reverse()
    .filter((r) => r.deleted !== 1 && !validCare(r, 'medicine')).first();
  return row?.start;
}

/** Home's question, and the save check's: `now` bounds the unreadable record, `shownAt` the dose it is compared with. */
export async function latestUnreadableDose(
  db: AppDb, now: UtcMs, opts: { after: UtcMs; shownAt?: UtcMs; productId?: Uuid },
): Promise<UtcMs | undefined> {
  const of = opts.productId === undefined ? {} : { productId: opts.productId };
  return unreadableSince(db, now, opts.after, await latestCare(db, 'medicine', opts.shownAt ?? now, of));
}

export type DoseLookup = { latest: CareRecord<'medicine'> | undefined; unreadable: UtcMs | undefined };

/**
 * The medicine form's question, to be asked in one transaction: the last dose at `at` (`of` {}: of any medicine, null: no
 * medicine is chosen that has a history) and the unreadable record that may be later than it.
 */
export async function lookUpDose(db: AppDb, at: UtcMs, now: UtcMs, of: { productId?: Uuid } | null): Promise<DoseLookup> {
  const latest = of ? await latestCare(db, 'medicine', at, of) : undefined;
  return { latest, unreadable: await unreadableSince(db, now, now - CARE_WINDOW_MS, latest) };
}

export interface CareSaveGuard {
  history?: { source: CareRecord<'medicine'>; productId?: Uuid };
  link?: CareRecord<'temperature'>;
  confirmDose?: boolean;
}

const doseSource = (r: MedicineEntry) => [r.id, r.start, r.details.medicineProductId, r.details.dose.value, r.details.dose.unit];
const readingSource = (r: TemperatureEntry) => [r.id, r.start, r.startZone, r.details.reading.value, r.details.reading.unit, r.details.method];

export async function checkCareSave(db: AppDb, next: MedicineEntry | TemperatureEntry, before: CareRecord | null, guard: CareSaveGuard | undefined, now: UtcMs): Promise<boolean> {
  const changed = (message: string): never => { throw new ConflictError(message); };
  if (next.kind === 'medicine') {
    const products = await listProducts(db);
    const m = before?.kind === 'medicine' ? before : undefined;
    const productChanged = !m || m.details.medicineProductId !== next.details.medicineProductId || m.details.medicineName !== next.details.medicineName;
    if (productChanged && !matchesProduct(next, products)) changed('The medicine choice changed. Review it again.');
    const history = guard?.history;
    if (history) {
      const current = await latestCare(db, 'medicine', next.start, history.productId ? { productId: history.productId } : {});
      if (!current || !eligibleDose(current, products) || next.details.medicineProductId !== current.details.medicineProductId ||
        next.details.dose.value !== current.details.dose.value || next.details.dose.unit !== current.details.dose.unit ||
        JSON.stringify(doseSource(current)) !== JSON.stringify(doseSource(history.source)) ||
        // #294: a filled-in dose may no longer be the last one. `confirmDose` does not pass this.
        await latestUnreadableDose(db, now, { after: now - CARE_WINDOW_MS, shownAt: next.start, ...(history.productId && { productId: history.productId }) }) !== undefined) {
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
  }
  return false;
}
