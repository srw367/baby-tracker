// Synthetic medicine and temperature records (Phase 1b, first stored at v3), stamped with the current version so that they
// can be put into the current database as they are.
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { eid, fDiaper, fHome, fHomeZone, fSetting, makeFile, NOW, type Rec } from './export-builders';

export const PRODUCT = eid(710);
export const PRODUCT_LABEL = 'Sample infant 160 mg/5 mL';
export const READING_ID = eid(712);
export const stampCurrent = (record: Rec): Rec => ({ ...record, schemaVersion: SCHEMA_VERSION });

export function medicine(n = 711, details: Rec = {}, over: Rec = {}): Rec {
  return stampCurrent(fDiaper(n, {
    kind: 'medicine',
    details: {
      medicineName: PRODUCT_LABEL,
      medicineProductId: PRODUCT,
      dose: { value: 1.375, unit: 'ml' },
      temperatureEntryId: null,
      ...details,
    },
    ...over,
  }));
}

export function temperature(n = 712, details: Rec = {}, over: Rec = {}): Rec {
  return stampCurrent(fDiaper(n, {
    kind: 'temperature',
    details: { reading: { value: 37.0625, unit: 'c' }, method: 'ear', ...details },
    ...over,
  }));
}

export const product = (id = PRODUCT, label = PRODUCT_LABEL) =>
  stampCurrent(fSetting(`medicineProduct:${id}`, label));

export const phase1bFile = (over: Rec = {}) => makeFile({
  schemaVersion: SCHEMA_VERSION,
  places: [stampCurrent(fHome())],
  sharedSettings: [stampCurrent(fHomeZone()), product()],
  ...over,
});

// UTC 03:00 on Jan 16 is 08:45 at home (+05:45). UTC 18:15 is home midnight.
export const OFFSET = '+05:45';
export const LOCAL_OFFSET = '\u22120330';
export const BEFORE_HOME_MIDNIGHT = Date.UTC(2027, 0, 15, 18, 14);
export const AFTER_HOME_MIDNIGHT = Date.UTC(2027, 0, 15, 18, 16);
export const offsetBackup = () => {
  const v2 = (record: Rec) => ({ ...record, schemaVersion: 2 });
  return makeFile({
    schemaVersion: 2,
    entries: [
      v2(fDiaper(718, { start: BEFORE_HOME_MIDNIGHT, startZone: LOCAL_OFFSET, comment: 'Before home midnight' })),
      v2(fDiaper(719, { start: AFTER_HOME_MIDNIGHT, startZone: LOCAL_OFFSET, comment: 'After home midnight' })),
    ],
    places: [v2(fHome())],
    sharedSettings: [v2(fHomeZone(OFFSET, { updatedAt: NOW }))],
  });
};
