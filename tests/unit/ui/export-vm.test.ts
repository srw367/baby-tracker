// #51 (D-09.40): the JSON backup of a phone that holds a solids entry must pass the export self-check.
// #85 (design 7.1, ADR 0055): D-09.56 the file per platform, D-09.57 the texts.
// #222 (ADR 0063): off Apple devices the file is downloaded; D-09.57 other texts changed, D-09.98 the failure line.
// Snapshot = an upgraded v1 phone (records migrated to schema 2, dirty/localSeq kept) plus v2-only records. Synthetic data.
import { describe, expect, test } from 'vitest';
import { migrateRecord } from '../../../src/db/migrations';
import { ENTRY_KINDS, type EntryKind } from '../../../src/domain/types';
import { checkImportText } from '../../../src/io/import-check';
import { TEXT, detailLine, downloadFailedText, hintText, jsonNoteText, prepareExport, savedText } from '../../../src/ui/view/export-vm';
import {
  DEVICE_ID, EXPORTED_AT, NY, eid, fBottle, fBreast, fDiaper, fHome, fHomeZone, fPlace, fRunningBreast, fRunningSleep, fSetting, fSleep,
  fSolids, stored, tomb, PLACE_ID, type Rec,
} from '../../fixtures/export-builders';
import { medicine, temperature } from '../../fixtures/phase-1b';
import { fGrowth, fOuting } from '../../fixtures/growth-outing';

const env = { now: EXPORTED_AT, deviceId: DEVICE_ID, homeZone: NY, appVersion: '0.4.0', platform: 'apple' as const };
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
    // Six live running sleeps, one over the limit (ADR 0078), pass the export split but fail the importer's check, so no file is offered and the reason is a code.
    const snap = { entries: [1, 2, 3, 4, 5, 6].map((n) => stored(fRunningSleep(n))), places: [stored(fHome())], sharedSettings: [stored(fHomeZone())] };
    const r = prepareExport('json', snap, env);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('self-check:refused:bad-records');
  });
});

/** prepareExport for one platform; fails the test if no file is made. */
function made(kind: 'json' | 'csv', platform: 'apple' | 'other') {
  const r = prepareExport(kind, phone(), { ...env, platform });
  if (!r.ok) throw new Error(`export failed: ${r.reason}`);
  return r.prepared;
}
const bytes = async (blob: Blob) => Array.from(new Uint8Array(await blob.arrayBuffer()));
// EXPORTED_AT = 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027, the home zone.
const STEM = 'baby-tracker-2027-01-15-2200';

describe('D-09.56 the JSON backup is .txt except on Apple devices; the CSV is the same everywhere (#85)', () => {
  test('D-09.56 apple: .json, application/json', () => {
    const p = made('json', 'apple');
    expect(p.name).toBe(`${STEM}.json`);
    expect(p.blob.type).toBe('application/json');
  });

  test('D-09.56 other: .txt, type exactly text/plain, kind still json', () => {
    const p = made('json', 'other');
    expect(p.name).toBe(`${STEM}.txt`);
    expect(p.blob.type).toBe('text/plain');
    expect(p.kind).toBe('json');
    expect(p.madeAt).toBe(EXPORTED_AT);
  });

  test('D-09.56 the two JSON files are byte for byte equal and the .txt text passes checkImportText with the same counts', async () => {
    const apple = made('json', 'apple');
    const other = made('json', 'other');
    expect(other.name.endsWith('.txt')).toBe(true);
    expect(await bytes(other.blob)).toEqual(await bytes(apple.blob));
    expect(other.size).toBe(apple.size);
    expect(other.counts).toEqual(apple.counts);
    const check = checkImportText(await other.blob.text(), { limits: 'none' });
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    // phone(): 10 entries (1 deleted), 3 places, 2 settings, nothing unreadable
    expect(check.checked.entries).toHaveLength(10);
    expect(check.checked.places).toHaveLength(3);
    expect(check.checked.sharedSettings).toHaveLength(2);
    expect(check.checked.unreadableInFile).toBe(0);
  });

  test('D-09.56 the CSV has the same name, type and bytes on both platforms', async () => {
    const apple = made('csv', 'apple');
    const other = made('csv', 'other');
    expect(other.name).toBe(`${STEM}.csv`);
    expect(apple.name).toBe(`${STEM}.csv`);
    expect(other.blob.type).toBe('text/csv');
    expect(apple.blob.type).toBe('text/csv');
    expect(await bytes(other.blob)).toEqual(await bytes(apple.blob));
  });
});

// The exact texts of design 7.1 (the apple ones are unchanged).
const APPLE_HINT = 'In the share sheet choose Save to Files, then On My iPhone. Avoid iCloud Drive, Mail and Messages.';
const APPLE_NOTE = 'This private backup contains the full care records.';
const APPLE_SAVED = 'Saved. Verify the file under On My iPhone. Check the file with Import a backup.';
const OTHER_HINT = "Save file puts the file in this phone's Download folder. A cloud app that backs up that folder may upload it.";
const OTHER_NOTE = 'This private backup contains the full care records. On this phone the file name ends in .txt.';
const OTHER_SAVED_JSON = "The app can't tell whether the file was saved. Look in the Download folder (My Files or Files), then check it with Import a backup.";
const OTHER_SAVED_CSV = "The app can't tell whether the file was saved. Look in the Download folder (My Files or Files).";

describe('D-09.57 the export texts per platform (#85)', () => {
  test('D-09.57 apple hint, JSON note and after-sharing text are unchanged', () => {
    expect(hintText('apple')).toBe(APPLE_HINT);
    expect(jsonNoteText('apple')).toBe(APPLE_NOTE);
    expect(savedText('apple', 'json')).toBe(APPLE_SAVED);
    expect(savedText('apple', 'csv')).toBe(APPLE_SAVED);
  });

  test('D-09.57 other hint', () => {
    expect(hintText('other')).toBe(OTHER_HINT);
  });

  test('D-09.57 other JSON note', () => {
    expect(jsonNoteText('other')).toBe(OTHER_NOTE);
  });

  test('D-09.57 other after sharing, JSON and CSV', () => {
    expect(savedText('other', 'json')).toBe(OTHER_SAVED_JSON);
    expect(savedText('other', 'csv')).toBe(OTHER_SAVED_CSV);
  });

  test('D-09.57 no other text says "iPhone", "iCloud" or "Saved"', () => {
    const texts = [hintText('other'), jsonNoteText('other'), savedText('other', 'json'), savedText('other', 'csv')];
    for (const t of texts) expect(t).not.toMatch(/iPhone|iCloud|Saved/);
  });

  test('D-09.57 the CSV note about deleted entries is unchanged', () => {
    expect(TEXT.csvNote).toBe('Deleted entries are only in the JSON backup.');
  });
});

describe('D-09.98 the download failure line (#222)', () => {
  test('D-09.98 it names a safe code and nothing else', () => {
    expect(downloadFailedText('SecurityError')).toBe("Couldn't start the download (SecurityError). Nothing was saved.");
    expect(downloadFailedText('ZZ /private/path')).toBe("Couldn't start the download (unknown). Nothing was saved.");
  });
});

// #55: the kinds come from ENTRY_KINDS. A new kind fails the typecheck here until it has a sample, and fails these tests
// until it is counted and summed.
const SAMPLE: Record<EntryKind, (n: number) => Rec> = {
  diaper: fDiaper,
  feed: fBottle,
  sleep: fSleep,
  solids: fSolids,
  medicine: (n) => medicine(n),
  temperature: (n) => temperature(n),
  growth: (n) => fGrowth(n),
  outing: (n) => fOuting(n),
};
const oneOf = (kinds: readonly EntryKind[]) => ({
  entries: kinds.map((k, i) => stored(SAMPLE[k](i + 1))),
  places: [stored(fHome())],
  sharedSettings: [stored(fHomeZone())],
});

describe('D-09.96 every entry kind is in the export counts and in their sum (#55)', () => {
  test.each(ENTRY_KINDS)('D-09.96 %s alone: counted once, and the JSON and CSV are made saying 1 entry', (kind) => {
    for (const format of ['json', 'csv'] as const) {
      const r = prepareExport(format, oneOf([kind]), env);
      if (!r.ok) throw new Error(`${format} export failed: ${r.reason}`);
      expect(r.prepared.counts.entries[kind]).toBe(1);
      expect(detailLine(r.prepared)).toMatch(/ 1 entry( |$)/);
    }
  });

  test('D-09.96 one of each kind: the sum is the number of kinds', () => {
    for (const format of ['json', 'csv'] as const) {
      const r = prepareExport(format, oneOf(ENTRY_KINDS), env);
      if (!r.ok) throw new Error(`${format} export failed: ${r.reason}`);
      for (const kind of ENTRY_KINDS) expect(r.prepared.counts.entries[kind], kind).toBe(1);
      expect(detailLine(r.prepared)).toContain(`${ENTRY_KINDS.length} entries`);
    }
  });
});
