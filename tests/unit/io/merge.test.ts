// #12 (docs/design/export-import.md 5.6, 6): src/io/merge.ts, planMerge(checked, locals, { now, deviceId, limits? }).
// Pure: the local snapshot is built by hand (raw stored records with dirty and localSeq), no database.
// Cases D-09.3 (pure side), D-09.10 (summary), D-09.19 (exportedAt in the summary), D-09.21, D-09.22, D-09.23, D-09.24,
// D-09.25, D-09.36, D-09.38 (plan side), N-10.2 (plan side). Repository-level effects are in tests/unit/repo/backup-*.test.ts.
//
// The merge table (design 6), tried in order: 1 new; 2 equal -> unchanged; 3 local unreadable -> updated (local-unreadable);
// 4 local tombstone vs live file -> skipped (local-deleted); 5 live local vs file tombstone -> updated (tombstone), but a
// temp-default place -> skipped (temp-default); 6 both tombstones -> unchanged; 7 untouched seed (localSeq 1, rev null)
// -> updated (seed); 8 anything else that differs -> skipped (local-differs). Clocks and rev never decide.
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { describe, expect, test } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import { planMerge } from '../../../src/io/merge';
import {
  CHI,
  DAY,
  DEVICE_ID,
  EXPORTED_AT,
  HOUR,
  MIN,
  NY,
  PLACE_ID,
  eid,
  fBottle,
  fBreast,
  fDiaper,
  fHome,
  fHomeZone,
  fPlace,
  fRunningBreast,
  fRunningSleep,
  fSetting,
  fSleep,
  limits,
  makeFile,
  stored,
  text,
  tomb,
  type Rec,
} from '../../fixtures/export-builders';

// ---------------------------------------------------------------- helpers

interface LocalIn {
  entries?: unknown[];
  places?: unknown[];
  settings?: unknown[];
  counts?: { entries?: number; places?: number; sharedSettings?: number };
}
function localsOf(l: LocalIn = {}) {
  const key = (r: unknown) => (r as Rec).id as string;
  const entries = l.entries ?? [];
  const places = l.places ?? [];
  const settings = l.settings ?? [];
  return {
    entries: new Map(entries.map((r) => [key(r), r])),
    places: new Map(places.map((r) => [key(r), r])),
    sharedSettings: new Map(settings.map((r) => [(r as Rec).key as string, r])),
    runningLocal: entries.filter((r) => (r as Rec).running === 1),
    counts: {
      entries: l.counts?.entries ?? entries.length,
      places: l.counts?.places ?? places.length,
      sharedSettings: l.counts?.sharedSettings ?? settings.length,
    },
  };
}
const checkedOf = (file: Rec) => {
  const r = checkImportText(text(file), { limits: 'none' });
  if (!r.ok) throw new Error(`fixture refused: ${r.refusal.reason} ${JSON.stringify(r.refusal.problems)}`);
  return r.checked;
};
type Ctx = { now?: number; deviceId?: string; limits?: ReturnType<typeof limits> };
const run = (file: Rec, l: LocalIn = {}, ctx: Ctx = {}) =>
  planMerge(checkedOf(file), localsOf(l) as never, { now: EXPORTED_AT, deviceId: DEVICE_ID, ...ctx } as never);
function planOf(file: Rec, l: LocalIn = {}, ctx: Ctx = {}) {
  const res = run(file, l, ctx);
  if (!res.ok) throw new Error(`plan refused: ${res.refusal.reason} ${JSON.stringify(res.refusal.problems)}`);
  return res.plan;
}
function refusalOf(file: Rec, l: LocalIn = {}, ctx: Ctx = {}) {
  const res = run(file, l, ctx);
  expect(res.ok).toBe(false);
  if (res.ok) throw new Error('expected a refusal');
  return res.refusal;
}
type Table = 'entries' | 'places' | 'sharedSettings';
const oc = (plan: ReturnType<typeof planOf>, table: Table, id: string) => {
  const found = plan.outcomes.find((o) => o.table === table && o.id === id);
  if (!found) throw new Error(`no outcome for ${table}/${id}`);
  return found;
};
/** The file always carries Home and the home zone so records under test are the only variable. */
const fileOf = (entries: Rec[], extra: Rec = {}) => makeFile({ entries, ...extra });

// ---------------------------------------------------------------- D-09.3

describe('D-09.3 an id that already exists: identical -> unchanged; differing -> this phone\'s copy is kept', () => {
  test('D-09.3 an identical record is unchanged (the stored dirty and localSeq do not matter)', () => {
    const e = fDiaper(1);
    const p = planOf(fileOf([e]), { entries: [stored(e, 7)] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'unchanged' });
  });

  test('D-09.3 a record whose comment differs is skipped (local-differs)', () => {
    const p = planOf(fileOf([fDiaper(1, { comment: 'from the file' })]), { entries: [stored(fDiaper(1, { comment: 'on this phone' }))] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'skipped', reason: 'local-differs' });
  });

  test('D-09.3 clocks are not used: the file\'s updatedAt a year later, or a year earlier, changes nothing', () => {
    const local = stored(fDiaper(1, { comment: 'on this phone', updatedAt: EXPORTED_AT - HOUR, createdAt: EXPORTED_AT - HOUR }));
    for (const updatedAt of [EXPORTED_AT + 300 * DAY, EXPORTED_AT - 300 * DAY]) {
      // keep updatedAt >= createdAt for a valid file record
      const file = fDiaper(1, { comment: 'from the file', createdAt: EXPORTED_AT - 400 * DAY, updatedAt });
      const res = run(fileOf([file]), { entries: [local] }, { now: EXPORTED_AT + 400 * DAY });
      expect(res.ok).toBe(true);
      if (res.ok) expect(oc(res.plan, 'entries', eid(1))).toMatchObject({ outcome: 'skipped', reason: 'local-differs' });
    }
  });

  test.each([
    ['start', { start: EXPORTED_AT - 20 * MIN }],
    ['details', { details: { type: 'dirty' } }],
    ['location', { location: { placeId: null, name: 'Park' } }],
    ['startZone', { startZone: CHI }],
  ])('D-09.3 a difference in %s is local-differs', (_n, over) => {
    const p = planOf(fileOf([fDiaper(1, over as never)]), { entries: [stored(fDiaper(1))] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'skipped', reason: 'local-differs' });
  });

  test('D-09.3 the same holds for a place and a setting that differ (not seeds: localSeq 2)', () => {
    const p = planOf(
      fileOf([], { places: [fHome(), fPlace(PLACE_ID, 'Park File')], sharedSettings: [fHomeZone(), fSetting('tempLocation', null)] }),
      {
        places: [stored(fHome()), stored(fPlace(PLACE_ID, 'Park Phone'), 2)],
        settings: [stored(fHomeZone()), stored(fSetting('tempLocation', { placeId: null, name: 'Beach' }), 2)],
      },
    );
    expect(oc(p, 'places', PLACE_ID)).toMatchObject({ outcome: 'skipped', reason: 'local-differs' });
    expect(oc(p, 'sharedSettings', 'tempLocation')).toMatchObject({ outcome: 'skipped', reason: 'local-differs' });
  });
});

// ---------------------------------------------------------------- D-09.21

describe('D-09.21 tombstones [D-05]', () => {
  test('D-09.21 a file tombstone over a live local entry is updated (tombstone)', () => {
    const live = fSleep(1);
    const p = planOf(fileOf([tomb(live)]), { entries: [stored(live)] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'updated', reason: 'tombstone' });
  });

  test('D-09.21 a local tombstone against a live file copy is skipped (local-deleted)', () => {
    const live = fSleep(1);
    const p = planOf(fileOf([live]), { entries: [stored(tomb(live))] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'skipped', reason: 'local-deleted' });
  });

  test('D-09.21 both deleted, other fields differ: unchanged (local bytes stay)', () => {
    const p = planOf(fileOf([tomb(fDiaper(1, { comment: 'file' }))]), { entries: [stored(tomb(fDiaper(1, { comment: 'phone' })))] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'unchanged' });
  });

  test('D-09.21 both deleted and identical: unchanged', () => {
    const t = tomb(fDiaper(1));
    expect(oc(planOf(fileOf([t]), { entries: [stored(t)] }), 'entries', eid(1))).toMatchObject({ outcome: 'unchanged' });
  });

  test('D-09.21 a tombstone for an id this phone has never seen is new, and counts in newDeleted', () => {
    const p = planOf(fileOf([tomb(fDiaper(1)), fDiaper(2)]));
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'new' });
    expect(p.summary.newDeleted).toBe(1);
    expect(p.summary.willDelete.total).toBe(0);
  });

  test('D-09.21 a place tombstone over a live place is updated (tombstone)', () => {
    const p = planOf(fileOf([], { places: [fHome(), fPlace(PLACE_ID, 'Park', { deleted: 1 })] }), { places: [stored(fHome()), stored(fPlace(PLACE_ID, 'Park'))] });
    expect(oc(p, 'places', PLACE_ID)).toMatchObject({ outcome: 'updated', reason: 'tombstone' });
    expect(p.summary.willDelete.places).toBe(1);
  });

  test('D-09.21 a file tombstone for the place that is this phone\'s temporary default is skipped (temp-default)', () => {
    const temp = stored(fSetting('tempLocation', { placeId: PLACE_ID, name: 'Park' }));
    const p = planOf(fileOf([], { places: [fHome(), fPlace(PLACE_ID, 'Park', { deleted: 1 })] }), {
      places: [stored(fHome()), stored(fPlace(PLACE_ID, 'Park'))],
      settings: [stored(fHomeZone()), temp],
    });
    expect(oc(p, 'places', PLACE_ID)).toMatchObject({ outcome: 'skipped', reason: 'temp-default' });
    expect(p.summary.willDelete.places).toBe(0);
  });

  test('D-09.21 willDelete counts live local records the file marks deleted: per kind, places and total', () => {
    // Local live: diaper 1, sleep 2, sleep 3, bottle 4, breast 5, place Park. The file deletes 1, 2, 3, 5 and Park.
    const local = [fDiaper(1), fSleep(2), fSleep(3), fBottle(4), fBreast(5)];
    const p = planOf(fileOf([tomb(local[0]!), tomb(local[1]!), tomb(local[2]!), local[3]!, tomb(local[4]!)], { places: [fHome(), fPlace(PLACE_ID, 'Park', { deleted: 1 })] }), {
      entries: local.map((r) => stored(r)),
      places: [stored(fHome()), stored(fPlace(PLACE_ID, 'Park'))],
    });
    expect(p.summary.willDelete).toEqual({ entries: { diaper: 1, sleep: 2, feed: 1, solids: 0 }, places: 1, total: 5 });
    expect(p.summary.changesExisting).toBe(true);
    expect(p.summary.nothingToDo).toBe(false);
  });
});

// ---------------------------------------------------------------- D-09.22

describe('D-09.22 rev is never used to decide [D-04]', () => {
  test('D-09.22 a crafted file tombstone with rev 5 over a live local entry is still updated (tombstone)', () => {
    const live = fSleep(1);
    const p = planOf(fileOf([{ ...tomb(live), rev: 5 }]), { entries: [stored(live)] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'updated', reason: 'tombstone' });
  });

  test('D-09.22 a file copy that differs from the local one only in rev is unchanged (either direction)', () => {
    const e = fDiaper(1);
    expect(oc(planOf(fileOf([{ ...e, rev: 5 }]), { entries: [stored(e)] }), 'entries', eid(1))).toMatchObject({ outcome: 'unchanged' });
    expect(oc(planOf(fileOf([e]), { entries: [stored({ ...e, rev: 9 })] }), 'entries', eid(1))).toMatchObject({ outcome: 'unchanged' });
  });

  test('D-09.22 rev never changes an outcome: file rev 5 vs local rev null with a different comment is skipped (local-differs)', () => {
    const p = planOf(fileOf([{ ...fDiaper(1, { comment: 'file' }), rev: 5 }]), { entries: [stored(fDiaper(1, { comment: 'phone' }))] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'skipped', reason: 'local-differs' });
  });

  test('D-09.22 a new record with rev 7 is new (the rev is dropped when it is written, see backup tests)', () => {
    expect(oc(planOf(fileOf([{ ...fDiaper(1), rev: 7 }])), 'entries', eid(1))).toMatchObject({ outcome: 'new' });
  });
});

// ---------------------------------------------------------------- D-09.23

describe('D-09.23 seeds: an untouched Home and home zone take the file\'s values', () => {
  const seedHome = () => stored(fHome({ createdAt: EXPORTED_AT - 10 * DAY, updatedAt: EXPORTED_AT - 10 * DAY }), 1);
  const seedZone = () => stored(fHomeZone(NY, { updatedAt: EXPORTED_AT - 10 * DAY }), 1);
  const casaFile = () => fileOf([], { places: [fHome({ name: 'Casa' })], sharedSettings: [fHomeZone(CHI)] });

  test('D-09.23 a fresh phone (Home "Home", New York, both localSeq 1, rev null) and a file with Casa and Chicago: both updated (seed)', () => {
    const p = planOf(casaFile(), { places: [seedHome()], settings: [seedZone()] });
    expect(oc(p, 'places', 'home')).toMatchObject({ outcome: 'updated', reason: 'seed' });
    expect(oc(p, 'sharedSettings', 'homeZone')).toMatchObject({ outcome: 'updated', reason: 'seed' });
    expect(p.summary.changesExisting).toBe(true);
  });

  test('D-09.23 settingChanges lists "homeZone -> America/Chicago" and "homeName -> Casa"', () => {
    const p = planOf(casaFile(), { places: [seedHome()], settings: [seedZone()] });
    expect(p.summary.settingChanges).toContainEqual({ what: 'homeZone', to: CHI });
    expect(p.summary.settingChanges).toContainEqual({ what: 'homeName', to: 'Casa' });
  });

  test('D-09.23 after the parent renamed Home on the phone (localSeq 2) the file\'s Home is skipped and the name stays', () => {
    const p = planOf(casaFile(), { places: [stored(fHome({ name: 'Nest' }), 2)], settings: [stored(fHomeZone(CHI), 2)] });
    expect(oc(p, 'places', 'home')).toMatchObject({ outcome: 'skipped', reason: 'local-differs' });
    expect(p.summary.settingChanges.find((c) => c.what === 'homeName')).toBeUndefined();
  });

  test('D-09.23 a seed that has a server rev (not null) is not an untouched seed: skipped', () => {
    const p = planOf(casaFile(), { places: [stored({ ...fHome(), rev: 3 }, 1)], settings: [seedZone()] });
    expect(oc(p, 'places', 'home')).toMatchObject({ outcome: 'skipped', reason: 'local-differs' });
  });

  test('D-09.23 an equal file (same name and zone as the seed) is unchanged, not updated', () => {
    const p = planOf(fileOf([]), { places: [stored(fHome(), 1)], settings: [stored(fHomeZone(), 1)] });
    expect(oc(p, 'places', 'home')).toMatchObject({ outcome: 'unchanged' });
    expect(oc(p, 'sharedSettings', 'homeZone')).toMatchObject({ outcome: 'unchanged' });
    expect(p.summary.settingChanges).toEqual([]);
  });

  test('D-09.23 the seed rule is only for Home and homeZone: a place with localSeq 1 and another id is local-differs', () => {
    const p = planOf(fileOf([], { places: [fHome(), fPlace(PLACE_ID, 'Park File')] }), { places: [stored(fHome()), stored(fPlace(PLACE_ID, 'Park Phone'), 1)] });
    expect(oc(p, 'places', PLACE_ID)).toMatchObject({ outcome: 'skipped', reason: 'local-differs' });
  });

  test('D-09.23 a tempLocation and parent names that are new on this phone are new; settingChanges names them', () => {
    const p = planOf(
      fileOf([], { sharedSettings: [fHomeZone(), fSetting('tempLocation', { placeId: PLACE_ID, name: 'Park' }), fSetting(`parentName:${DEVICE_ID}`, 'Mom')], places: [fHome(), fPlace(PLACE_ID, 'Park')] }),
      { places: [stored(fHome())], settings: [stored(fHomeZone())] },
    );
    expect(oc(p, 'sharedSettings', 'tempLocation')).toMatchObject({ outcome: 'new' });
    expect(p.summary.settingChanges).toContainEqual({ what: 'tempLocation', to: 'Park' });
    expect(p.summary.settingChanges).toContainEqual({ what: 'parentNames', count: 1 });
  });
});

// ---------------------------------------------------------------- D-09.24, D-09.38

describe('D-09.24 a local record that cannot be read takes the file\'s copy', () => {
  test('D-09.24 a stored entry with the file\'s id but details null is updated (local-unreadable)', () => {
    const p = planOf(fileOf([fDiaper(1)]), { entries: [stored({ ...fDiaper(1), details: null })] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'updated', reason: 'local-unreadable' });
  });

  test.each([
    ['a stored record that is not an object', 'junk'],
    ['a stored record with a bad kind', { ...fDiaper(1), kind: 'x' }],
    ['a stored record with start 8.7e15', { ...fDiaper(1), start: 8.7e15 }],
    ['a stored record with a bigint start', { ...fDiaper(1), start: 10n }],
  ])('D-09.24 %s is local-unreadable', (_n, rec) => {
    const local = typeof rec === 'string' ? rec : stored(rec as Rec);
    const res = planMerge(checkedOf(fileOf([fDiaper(1)])), { ...localsOf({ entries: [] }), entries: new Map([[eid(1), local]]) } as never, { now: EXPORTED_AT, deviceId: DEVICE_ID } as never);
    expect(res.ok).toBe(true);
    if (res.ok) expect(oc(res.plan, 'entries', eid(1))).toMatchObject({ outcome: 'updated', reason: 'local-unreadable' });
  });

  test('D-09.24 a damaged local place and a damaged local setting are repaired the same way', () => {
    const p = planOf(fileOf([], { places: [fHome(), fPlace(PLACE_ID, 'Park')], sharedSettings: [fHomeZone(), fSetting('tempLocation', null)] }), {
      places: [stored(fHome()), stored(fPlace(PLACE_ID, ''))],
      settings: [stored(fHomeZone()), stored(fSetting('tempLocation', 'garbage'))],
    });
    expect(oc(p, 'places', PLACE_ID)).toMatchObject({ outcome: 'updated', reason: 'local-unreadable' });
    expect(oc(p, 'sharedSettings', 'tempLocation')).toMatchObject({ outcome: 'updated', reason: 'local-unreadable' });
  });
});

describe('D-09.38 a damaged local tombstone stays deleted [D-05] (plan side)', () => {
  test('D-09.38 a damaged local entry with own deleted 1 against a valid live file copy is updated (local-unreadable)', () => {
    const p = planOf(fileOf([fDiaper(1)]), { entries: [stored({ ...fDiaper(1), details: null, deleted: 1 })] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'updated', reason: 'local-unreadable' });
  });

  test('D-09.38 a damaged `home` place with own deleted 1 is skipped (local-deleted): the result would be an invalid home tombstone', () => {
    const p = planOf(fileOf([], { places: [fHome({ name: 'Casa' })] }), { places: [stored({ ...fHome(), name: '', deleted: 1 })] });
    expect(oc(p, 'places', 'home')).toMatchObject({ outcome: 'skipped', reason: 'local-deleted' });
  });

  test('D-09.38 a damaged `home` place that is not deleted is updated (local-unreadable)', () => {
    const p = planOf(fileOf([], { places: [fHome({ name: 'Casa' })] }), { places: [stored({ ...fHome(), name: '' })] });
    expect(oc(p, 'places', 'home')).toMatchObject({ outcome: 'updated', reason: 'local-unreadable' });
  });
});

// ---------------------------------------------------------------- D-09.25

describe('D-09.25 running timers are never changed by an import [F-04]', () => {
  const A = () => fRunningSleep(1);

  const sleeps = (...ns: number[]) => ns.map((n) => fRunningSleep(n));
  const here = (...ns: number[]) => ({ entries: sleeps(...ns).map((r) => stored(r)) });

  test("D-09.25 F-04 this phone runs sleep A, the file has the same phone's running sleep B: B comes in beside it (ADR 0078)", () => {
    expect(oc(planOf(fileOf(sleeps(2)), here(1)), 'entries', eid(2))).toMatchObject({ outcome: 'new' });
  });

  test('D-09.25 F-04 5 running sleeps of one phone, counted here and in the file together, are accepted (ADR 0078)', () => {
    const p = planOf(fileOf(sleeps(3, 4, 5)), here(1, 2));
    for (const n of [3, 4, 5]) expect(oc(p, 'entries', eid(n))).toMatchObject({ outcome: 'new' });
  });

  test.each([
    [[1], [2, 3, 4, 5, 6]],
    [[1, 2, 3], [4, 5, 6]],
    [[1, 2, 3, 4, 5], [6]],
  ])('D-09.25 F-04 running here %j and in the file %j is a 6th of one phone: refused (running-conflict) (ADR 0078)', (local, file) => {
    expect(refusalOf(fileOf(sleeps(...file)), here(...local)).reason).toBe('running-conflict');
  });

  test('D-09.25 F-04 a timer on both sides counts once: 4 shared and 1 new is 5 (ADR 0078)', () => {
    const p = planOf(fileOf(sleeps(1, 2, 3, 4, 5)), here(1, 2, 3, 4));
    expect(oc(p, 'entries', eid(5))).toMatchObject({ outcome: 'new' });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'unchanged' });
  });

  test('D-09.25 F-04 the 5 are counted per kind and phone, and a deleted timer here is not counted (ADR 0078)', () => {
    const other = fRunningSleep(20, { createdBy: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
    const local = { entries: [...here(1, 2, 3, 4).entries, stored(tomb(fRunningSleep(9))), stored(fRunningBreast(10))] };
    const p = planOf(fileOf([fRunningSleep(5), other, fRunningBreast(11)]), local);
    for (const n of [5, 20, 11]) expect(oc(p, 'entries', eid(n))).toMatchObject({ outcome: 'new' });
  });

  test('D-09.25 F-04 this phone runs sleep A, the file has another phone\'s running sleep B: B comes in beside it (ADR 0076)', () => {
    const theirs = fRunningSleep(2, { createdBy: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
    expect(oc(planOf(fileOf([theirs]), { entries: [stored(A())] }), 'entries', eid(2))).toMatchObject({ outcome: 'new' });
    // With both on the phone, a file that brings no timer is read as usual.
    const both = { entries: [stored(A()), stored(theirs)] };
    expect(oc(planOf(fileOf([fDiaper(3)]), both), 'entries', eid(3))).toMatchObject({ outcome: 'new' });
  });

  test('D-09.25 a file tombstone for running sleep A: refused (running-conflict)', () => {
    expect(refusalOf(fileOf([tomb(A())]), { entries: [stored(A())] }).reason).toBe('running-conflict');
  });

  test('D-09.25 a file copy of A with another comment: skipped (local-differs), no refusal', () => {
    const p = planOf(fileOf([{ ...A(), comment: 'from the file' }]), { entries: [stored(A())] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'skipped', reason: 'local-differs' });
  });

  test('D-09.25 the same running sleep on both sides is unchanged', () => {
    const p = planOf(fileOf([A()]), { entries: [stored(A())] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'unchanged' });
  });

  test('D-09.25 a file copy of running A that is unreadable locally is handled by row 3 (a damaged record is not a running timer)', () => {
    const p = planOf(fileOf([A()]), { entries: [stored({ ...A(), details: null })] });
    expect(oc(p, 'entries', eid(1))).toMatchObject({ outcome: 'updated', reason: 'local-unreadable' });
  });

  test('D-09.25 a running feed in the file while a sleep runs here is imported', () => {
    const p = planOf(fileOf([fRunningBreast(2)]), { entries: [stored(A())] });
    expect(oc(p, 'entries', eid(2))).toMatchObject({ outcome: 'new' });
  });

  test('D-09.25 a running sleep in the file while this phone runs a DELETED sleep (a tombstone that still says running) is imported', () => {
    const p = planOf(fileOf([fRunningSleep(2)]), { entries: [stored(tomb(A()))] });
    expect(oc(p, 'entries', eid(2))).toMatchObject({ outcome: 'new' });
  });

  test('D-09.25 a running sleep in the file and no timer here is imported (restore onto a new phone)', () => {
    expect(oc(planOf(fileOf([fRunningSleep(2)])), 'entries', eid(2))).toMatchObject({ outcome: 'new' });
  });

  test('D-09.25 a file tombstone over a stopped local sleep is fine while another sleep runs here', () => {
    const stopped = fSleep(3);
    const p = planOf(fileOf([tomb(stopped)]), { entries: [stored(A()), stored(stopped)] });
    expect(oc(p, 'entries', eid(3))).toMatchObject({ outcome: 'updated', reason: 'tombstone' });
  });
});

// ---------------------------------------------------------------- D-09.36

describe('D-09.36 future times at plan time (more than one day after now)', () => {
  const NOW = EXPORTED_AT;
  const ONE_DAY_PLUS = NOW + DAY + 1;

  test('D-09.36 start = now + 1 day + 1 ms is refused (future-time) with a problem for that record', () => {
    const r = refusalOf(fileOf([fDiaper(1), fDiaper(2, { start: ONE_DAY_PLUS, createdAt: NOW, updatedAt: NOW })]), {}, { now: NOW });
    expect(r.reason).toBe('future-time');
    expect(r.problems).toContainEqual({ table: 'entries', index: 1, kind: 'diaper', field: 'start', code: 'too-far-future' });
    expect(r.problemCount).toBe(1);
  });

  test('D-09.36 start = now + 1 day exactly is accepted', () => {
    const res = run(fileOf([fDiaper(1, { start: NOW + DAY, createdAt: NOW, updatedAt: NOW })]), {}, { now: NOW });
    expect(res.ok).toBe(true);
  });

  test('D-09.36 an end, a segment time, createdAt and updatedAt at now + 1 day + 1 ms are each refused', () => {
    const sleepEnd = fSleep(1, { start: ONE_DAY_PLUS - HOUR, end: ONE_DAY_PLUS, createdAt: NOW, updatedAt: NOW });
    // One closed segment that starts just inside the limit and ends 1 ms past it (10 minutes long).
    const segStart = ONE_DAY_PLUS - 10 * MIN;
    const segFeed = fBreast(2, {
      createdAt: NOW,
      updatedAt: NOW,
      start: segStart,
      end: ONE_DAY_PLUS,
      details: { method: 'breast', segments: [{ side: 'left', start: segStart, startZone: NY, end: ONE_DAY_PLUS, endZone: NY }] },
    });
    const created = fDiaper(3, { createdAt: ONE_DAY_PLUS, updatedAt: ONE_DAY_PLUS });
    const updated = fDiaper(4, { updatedAt: ONE_DAY_PLUS });
    for (const [label, rec] of [['end', sleepEnd], ['segment end', segFeed], ['createdAt', created], ['updatedAt', updated]] as const) {
      const r = refusalOf(fileOf([rec as Rec]), {}, { now: NOW });
      expect(r.reason, label).toBe('future-time');
      expect(r.problems, label).toContainEqual(expect.objectContaining({ table: 'entries', index: 0, code: 'too-far-future' }));
    }
  });

  test('D-09.36 one problem per record even when several of its times are too far ahead', () => {
    const rec = fSleep(1, { start: ONE_DAY_PLUS, end: ONE_DAY_PLUS + HOUR, createdAt: ONE_DAY_PLUS, updatedAt: ONE_DAY_PLUS + HOUR });
    const r = refusalOf(fileOf([rec]), {}, { now: NOW });
    expect(r.problems).toHaveLength(1);
  });

  test('D-09.36 a place or a setting stamped too far ahead is refused the same way', () => {
    expect(refusalOf(fileOf([], { places: [fHome(), fPlace(PLACE_ID, 'Park', { createdAt: ONE_DAY_PLUS, updatedAt: ONE_DAY_PLUS })] }), {}, { now: NOW }).reason).toBe('future-time');
    expect(refusalOf(fileOf([], { sharedSettings: [fHomeZone(NY, { updatedAt: ONE_DAY_PLUS })] }), {}, { now: NOW }).reason).toBe('future-time');
  });

  test('D-09.36 the rule uses the injected now: the same file is fine when now is a day later', () => {
    const rec = fDiaper(1, { start: ONE_DAY_PLUS, createdAt: NOW, updatedAt: NOW });
    expect(run(fileOf([rec]), {}, { now: NOW }).ok).toBe(false);
    expect(run(fileOf([rec]), {}, { now: NOW + HOUR }).ok).toBe(true);
  });

  test('D-09.19 (summary) an exportedAt later than now + 1 day becomes null in the summary; an earlier one is kept', () => {
    const late = planOf(makeFile({ exportedAt: NOW + 2 * DAY }), {}, { now: NOW });
    expect(late.summary.file.exportedAt).toBeNull();
    const ok = planOf(makeFile({ exportedAt: NOW - DAY }), {}, { now: NOW });
    expect(ok.summary.file.exportedAt).toBe(NOW - DAY);
  });
});

// ---------------------------------------------------------------- N-10.2

describe('N-10.2 totals after the merge', () => {
  const three = () => [fDiaper(1), fDiaper(2), fDiaper(3)];

  test('N-10.2 TOTAL_ENTRIES_MAX 10: 8 stored + 3 new is storage-limit; 7 + 3 is accepted', () => {
    const lim = limits({ TOTAL_ENTRIES_MAX: 10 });
    expect(refusalOf(fileOf(three()), { counts: { entries: 8 } }, { limits: lim }).reason).toBe('storage-limit');
    expect(run(fileOf(three()), { counts: { entries: 7 } }, { limits: lim }).ok).toBe(true);
  });

  test('N-10.2 only NEW records count: 9 stored + 3 in the file of which 2 already exist is 10 and accepted', () => {
    const lim = limits({ TOTAL_ENTRIES_MAX: 10 });
    const existing = [stored(fDiaper(1)), stored(fDiaper(2))];
    expect(run(fileOf(three()), { entries: existing, counts: { entries: 9 } }, { limits: lim }).ok).toBe(true);
  });

  test('N-10.2 TOTAL_PLACES_MAX 3: 2 stored + 2 new places is refused; 1 + 2 is accepted', () => {
    const lim = limits({ TOTAL_PLACES_MAX: 3 });
    const file = fileOf([], { places: [fHome(), fPlace(PLACE_ID, 'Park'), fPlace(eid(2), 'Zoo')] });
    // Home exists locally, Park and Zoo are new.
    const homeLocal = [stored(fHome())];
    expect(refusalOf(file, { places: homeLocal, counts: { places: 2 } }, { limits: lim }).reason).toBe('storage-limit');
    expect(run(file, { places: homeLocal, counts: { places: 1 } }, { limits: lim }).ok).toBe(true);
  });

  test('N-10.2 TOTAL_SETTINGS_MAX 3: 2 stored + 2 new settings is refused; 1 + 2 is accepted', () => {
    const lim = limits({ TOTAL_SETTINGS_MAX: 3 });
    const file = fileOf([], { sharedSettings: [fHomeZone(), fSetting('tempLocation', null), fSetting(`parentName:${DEVICE_ID}`, 'Mom')] });
    const zoneLocal = [stored(fHomeZone())];
    expect(refusalOf(file, { settings: zoneLocal, counts: { sharedSettings: 2 } }, { limits: lim }).reason).toBe('storage-limit');
    expect(run(file, { settings: zoneLocal, counts: { sharedSettings: 1 } }, { limits: lim }).ok).toBe(true);
  });

  test('N-10.2 a storage-limit refusal carries no problems that echo anything from the file', () => {
    const r = refusalOf(fileOf(three()), { counts: { entries: 60_000 } }, { limits: limits({ TOTAL_ENTRIES_MAX: 60_000 }) });
    expect(r.reason).toBe('storage-limit');
    expect(JSON.stringify(r)).not.toContain(eid(1));
  });
});

// ---------------------------------------------------------------- D-09.10

describe('D-09.10 the summary for a mixed fixture (hand-calculated)', () => {
  // This phone (a fresh install that has since logged): Home and New York are untouched seeds (localSeq 1).
  //   L1 diaper 1 (live)          L2 sleep 2 (live)        L3 bottle 3 "phone" comment (live)
  // The file (taken on THIS phone, so fromThisPhone is true):
  //   1  diaper, identical to L1                       -> diaper  unchanged
  //   2  sleep tombstone of L2                         -> sleep   updated (tombstone), willDelete.sleep 1
  //   3  bottle, comment "file" (differs from L3)      -> feed    skipped (local-differs), keptLocal 1
  //   4  diaper, new                                   -> diaper  new
  //   5  sleep, new                                    -> sleep   new
  //   6  bottle tombstone, new                         -> feed    new, newDeleted 1
  //   places: Home "Casa" (seed) -> updated; Park (new) -> new
  //   settings: homeZone Chicago (seed) -> updated; tempLocation Park -> new; one parentName -> new
  //   unreadable list: 2 items
  // So: diaper {new 1, updated 0, unchanged 1, skipped 0}; sleep {1, 1, 0, 0}; feed {1, 0, 0, 1};
  //     places {1, 1, 0, 0}; settings {2, 1, 0, 0}.
  const L = [fDiaper(1), fSleep(2), fBottle(3, { comment: 'phone' })];
  const file = () =>
    makeFile({
      unreadable: [{ table: 'entries', record: { a: 1 } }, { table: 'places', record: 5 }],
      entries: [fDiaper(1), tomb(fSleep(2)), fBottle(3, { comment: 'file' }), fDiaper(4), fSleep(5), tomb(fBottle(6))],
      places: [fHome({ name: 'Casa' }), fPlace(PLACE_ID, 'Park')],
      sharedSettings: [fHomeZone(CHI), fSetting('tempLocation', { placeId: PLACE_ID, name: 'Park' }), fSetting(`parentName:${DEVICE_ID}`, 'Mom')],
    });
  const locals = (): LocalIn => ({
    entries: L.map((r) => stored(r)),
    places: [stored(fHome(), 1)],
    settings: [stored(fHomeZone(NY), 1)],
  });

  test('D-09.10 counts by kind: new / updated / unchanged / skipped', () => {
    const s = planOf(file(), locals()).summary;
    expect(s.entries.diaper).toEqual({ new: 1, updated: 0, unchanged: 1, skipped: 0 });
    expect(s.entries.sleep).toEqual({ new: 1, updated: 1, unchanged: 0, skipped: 0 });
    expect(s.entries.feed).toEqual({ new: 1, updated: 0, unchanged: 0, skipped: 1 });
    expect(Object.keys(s.entries).sort()).toEqual(['diaper', 'feed', 'sleep', 'solids']);
    expect(s.places).toEqual({ new: 1, updated: 1, unchanged: 0, skipped: 0 });
    expect(s.settings).toEqual({ new: 2, updated: 1, unchanged: 0, skipped: 0 });
  });

  test('D-09.10 newDeleted 1, willDelete (1 sleep, total 1), keptLocal 1, unreadableInFile 2', () => {
    const s = planOf(file(), locals()).summary;
    expect(s.newDeleted).toBe(1);
    expect(s.willDelete).toEqual({ entries: { diaper: 0, sleep: 1, feed: 0, solids: 0 }, places: 0, total: 1 });
    expect(s.keptLocal).toBe(1);
    expect(s.unreadableInFile).toBe(2);
  });

  test('D-09.10 settingChanges: home zone Chicago, Home renamed Casa, temporary default Park, 1 parent name', () => {
    const s = planOf(file(), locals()).summary;
    expect(s.settingChanges).toHaveLength(4);
    expect(s.settingChanges).toContainEqual({ what: 'homeZone', to: CHI });
    expect(s.settingChanges).toContainEqual({ what: 'homeName', to: 'Casa' });
    expect(s.settingChanges).toContainEqual({ what: 'tempLocation', to: 'Park' });
    expect(s.settingChanges).toContainEqual({ what: 'parentNames', count: 1 });
  });

  test('D-09.10 changesExisting is true and nothingToDo is false', () => {
    const s = planOf(file(), locals()).summary;
    expect(s.changesExisting).toBe(true);
    expect(s.nothingToDo).toBe(false);
  });

  test('D-09.10 fromThisPhone is true when exportedBy is this phone\'s deviceId, false for another phone; meta is carried', () => {
    expect(planOf(file(), locals(), { deviceId: DEVICE_ID }).summary.file.fromThisPhone).toBe(true);
    const other = planOf(file(), locals(), { deviceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }).summary.file;
    expect(other.fromThisPhone).toBe(false);
    expect(other).toMatchObject({ schemaVersion: SCHEMA_VERSION, exportedAt: EXPORTED_AT, exportedBy: DEVICE_ID, appVersion: '0.4.0' });
  });

  test('D-09.10 outcomes are in file order and one per record', () => {
    const p = planOf(file(), locals());
    expect(p.outcomes.filter((o) => o.table === 'entries').map((o) => o.id)).toEqual([eid(1), eid(2), eid(3), eid(4), eid(5), eid(6)]);
    expect(p.outcomes.filter((o) => o.table === 'places').map((o) => o.id)).toEqual(['home', PLACE_ID]);
    expect(p.outcomes).toHaveLength(6 + 2 + 3);
  });

  test('D-09.10 a file that only adds: changesExisting false, nothingToDo false', () => {
    const s = planOf(fileOf([fDiaper(1)]), { places: [stored(fHome())], settings: [stored(fHomeZone())] }).summary;
    expect(s.changesExisting).toBe(false);
    expect(s.nothingToDo).toBe(false);
    expect(s.willDelete.total).toBe(0);
  });

  test('D-09.10 a file identical to this phone: nothingToDo true, changesExisting false (the backup check)', () => {
    const all = [fDiaper(1), fSleep(2), fRunningSleep(3), tomb(fBottle(4))];
    const s = planOf(fileOf(all), { entries: all.map((r) => stored(r, 3)), places: [stored(fHome(), 2)], settings: [stored(fHomeZone(), 2)] }).summary;
    expect(s.nothingToDo).toBe(true);
    expect(s.changesExisting).toBe(false);
    expect(s.entries.diaper.unchanged).toBe(1);
    expect(s.entries.sleep.unchanged).toBe(2);
    expect(s.entries.feed.unchanged).toBe(1);
  });

  test('D-09.10 a file where every difference is kept local (skipped) is nothingToDo true', () => {
    const s = planOf(fileOf([fDiaper(1, { comment: 'file' })]), { entries: [stored(fDiaper(1, { comment: 'phone' }))], places: [stored(fHome())], settings: [stored(fHomeZone())] }).summary;
    expect(s.nothingToDo).toBe(true);
    expect(s.keptLocal).toBe(1);
  });

  test('D-09.10 an empty file (envelope only) plans to nothing', () => {
    const p = planOf(makeFile({ places: [], sharedSettings: [] }));
    expect(p.outcomes).toEqual([]);
    expect(p.summary.nothingToDo).toBe(true);
  });
});
