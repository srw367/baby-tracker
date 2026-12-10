// #51 (D-09.40): the JSON backup of a phone that holds a solids entry must pass the export self-check.
// Snapshot = an upgraded v1 phone (records migrated to schema 2, dirty/localSeq kept) plus v2-only records. Synthetic data.
import { describe, expect, test } from 'vitest';
import { migrateRecord } from '../../../src/db/migrations';
import { detailLine, prepareExport } from '../../../src/ui/view/export-vm';
import {
  DEVICE_ID, EXPORTED_AT, NY, eid, fBottle, fBreast, fDiaper, fHome, fHomeZone, fPlace, fRunningBreast, fRunningSleep, fSetting, fSleep,
  fSolids, stored, tomb, PLACE_ID, type Rec,
} from '../../fixtures/export-builders';

const env = { now: EXPORTED_AT, deviceId: DEVICE_ID, homeZone: NY, appVersion: '0.4.0' };
/** A v1 record as an old phone held it, then run through the v1 -> v2 upgrade (what Dexie's upgrade does). */
const upgraded = (table: 'entries' | 'places' | 'sharedSettings', rec: Rec, localSeq = 1): Rec =>
  migrateRecord({ ...rec, schemaVersion: 1, dirty: 1, localSeq }, table, 1) as Rec;

function phone() {
  return {
    entries: [
      upgraded('entries', fDiaper(1)),
      upgraded('entries', fSleep(2)),
      upgraded('entries', fBottle(3)),
      upgraded('entries', fBreast(4)),
      upgraded('entries', tomb(fDiaper(5))),
      stored(fRunningSleep(6), 3), // v2-only, running
      stored(fRunningBreast(7), 2),
      stored(fSolids(8, { comment: 'liked it' }), 1),
      stored(fSolids(9, { details: { food: 'Pear', liking: null, reaction: 'none', amount: { value: 1.5, unit: 'oz' }, mixedWith: null } }), 1),
      stored(fSolids(10, { details: { food: 'Oats', liking: 2, reaction: 's', amount: null, mixedWith: 'other' } }), 1),
    ],
    places: [upgraded('places', fHome()), upgraded('places', fPlace(PLACE_ID, 'Grandma')), stored(fPlace(eid(40), 'Park'), 2)],
    sharedSettings: [
      upgraded('sharedSettings', fHomeZone()),
      stored(fSetting('tempLocation', { placeId: PLACE_ID, name: 'Grandma' }), 2),
    ],
  };
}

describe('D-09.40 export self-check counts solids (#51)', () => {
  test('D-09.40 a JSON export of an upgraded phone with solids entries is made, and its text imports with the same counts', () => {
    const r = prepareExport('json', phone(), env);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.prepared.counts.entries.solids).toBe(3);
    expect(r.prepared.size).toBeGreaterThan(0);
  });

  test('D-09.40 the export of only one solids entry is made (nothing else in the file)', () => {
    const r = prepareExport('json', { entries: [stored(fSolids(1))], places: [stored(fHome())], sharedSettings: [stored(fHomeZone())] }, env);
    expect(r.ok).toBe(true);
  });

  test('D-09.40 the detail lines count solids entries in the JSON and the CSV (live only in the CSV)', () => {
    const snap = phone();
    const json = prepareExport('json', snap, env);
    const csv = prepareExport('csv', snap, env);
    if (!json.ok || !csv.ok) throw new Error('export failed');
    expect(detailLine(json.prepared)).toContain('10 entries (1 deleted)');
    expect(detailLine(csv.prepared)).toContain('9 entries');
  });

  test('D-09.40 the self-check still refuses a file whose counts differ: a record the importer rejects is not offered', () => {
    // A live duplicate timer passes the export split but fails the importer's check, so no file is offered and the reason is a code.
    const snap = { entries: [stored(fRunningSleep(1)), stored(fRunningSleep(2))], places: [stored(fHome())], sharedSettings: [stored(fHomeZone())] };
    const r = prepareExport('json', snap, env);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('self-check:refused:bad-records');
  });
});
