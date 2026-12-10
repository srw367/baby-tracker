// #12 (docs/design/export-import.md 2, 4): src/io/export-json.ts, buildExport(snapshot, meta) -> { file, counts }.
// Cases D-09.1, D-09.11, D-09.12, D-09.13 (the pure self-check), D-09.35 (export side).
// The snapshot holds RAW stored records (with dirty and localSeq), as backupRepo.readSnapshot() returns them.
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import {
  DAY,
  DEVICE_ID,
  EXPORTED_AT,
  PLACE_ID,
  eid,
  fBottle,
  fBreast,
  fDiaper,
  fHome,
  fHomeZone,
  fPlace,
  fRunningSleep,
  fSetting,
  fSleep,
  stored,
  tomb,
  type Rec,
  NY,
  CHI,
} from '../../fixtures/export-builders';

const meta = { now: EXPORTED_AT, deviceId: DEVICE_ID, appVersion: '0.4.0' };
const ENTRY_KEYS = [
  'id', 'kind', 'schemaVersion', 'createdBy', 'createdAt', 'updatedAt', 'rev', 'deleted',
  'start', 'startZone', 'end', 'endZone', 'running', 'location', 'comment', 'details',
];
const exp = (entries: unknown[], places: unknown[] = [], sharedSettings: unknown[] = [], m = meta) =>
  buildExport({ entries, places, sharedSettings }, m);
const asRec = (v: unknown) => v as Record<string, any>;

/** Every key anywhere in a JSON value. */
function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
  else if (typeof v === 'object' && v !== null) {
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      allKeys(x, out);
    }
  }
  return out;
}

describe('D-09.1 the export has the envelope and every readable record', () => {
  const live = fSleep(2);
  const entries = [fDiaper(1), live, tomb(fSleep(3)), fRunningSleep(4), fBottle(5), fBreast(6)].map((r) => stored(r, 3));
  const places = [stored(fHome()), stored(fPlace(PLACE_ID, 'Park', { deleted: 1 }))];
  const settings = [stored(fHomeZone(CHI)), stored(fSetting('tempLocation', null))];
  const run = () => exp(entries, places, settings);

  test('D-09.1 format, schemaVersion, exportedAt, exportedBy and appVersion', () => {
    const { file, counts } = run();
    expect(file.format).toBe('baby-tracker-export');
    expect(file.schemaVersion).toBe(SCHEMA_VERSION);
    expect(file.exportedAt).toBe(EXPORTED_AT); // deps.now() at export
    expect(file.exportedBy).toBe(DEVICE_ID);
    expect(file.appVersion).toBe('0.4.0');
  });

  test('D-09.1 all 6 entries are there, including the tombstone and the running timer', () => {
    const { file, counts } = run();
    expect(file.entries).toHaveLength(6);
    expect(file.entries.filter((e) => e.deleted === 1).map((e) => e.id)).toEqual([eid(3)]);
    expect(file.entries.filter((e) => e.running === 1).map((e) => e.id)).toEqual([eid(4)]);
  });

  test('D-09.1 both places (including the removed one) and both settings are there', () => {
    const { file, counts } = run();
    expect(file.places.map((p) => p.id).sort()).toEqual(['home', PLACE_ID].sort());
    expect(file.places.find((p) => p.id === PLACE_ID)!.deleted).toBe(1);
    expect(file.sharedSettings.map((s) => s.key).sort()).toEqual(['homeZone', 'tempLocation']);
    expect(file.sharedSettings.find((s) => s.key === 'homeZone')!.value).toBe(CHI);
  });

  test('D-09.1 no dirty or localSeq anywhere in the file', () => {
    const { file, counts } = run();
    const keys = allKeys(JSON.parse(JSON.stringify(file)));
    expect(keys.has('dirty')).toBe(false);
    expect(keys.has('localSeq')).toBe(false);
  });

  test('D-09.1 no deviceMeta value: the deviceId appears only as exportedBy and createdBy', () => {
    const { file, counts } = run();
    const keys = allKeys(JSON.parse(JSON.stringify(file)));
    for (const k of ['units', 'persisted', 'ratingSkipped', 'lastExportAt', 'deviceId']) expect(keys.has(k), k).toBe(false);
    const holders: string[] = [];
    const walk = (v: unknown, key = ''): void => {
      if (v === DEVICE_ID) holders.push(key);
      else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (typeof v === 'object' && v !== null) Object.entries(v).forEach(([k, x]) => walk(x, k));
    };
    walk(JSON.parse(JSON.stringify(file)));
    expect(new Set(holders)).toEqual(new Set(['exportedBy', 'createdBy']));
  });

  test('D-09.1 counts: 1 diaper, 3 sleeps, 2 feeds, 1 deleted, 1 running, 2 places, 2 settings, 0 unreadable', () => {
    const { file, counts } = run();
    // Hand count: diaper(1); sleep(2), tombstone sleep(3), running sleep(4); bottle(5), breast(6).
    expect(counts.entries).toEqual({ diaper: 1, sleep: 3, feed: 2, solids: 0 });
    expect(counts.deleted).toBe(1);
    expect(counts.running).toBe(1);
    expect(counts.places).toBe(2);
    expect(counts.settings).toBe(2);
    expect(counts.unreadable).toBe(0);
  });

  test('D-09.1 with no bad records the unreadable key is absent', () => {
    const { file, counts } = run();
    expect('unreadable' in file).toBe(false);
  });

  test('D-09.1 an empty database still gives a valid envelope', () => {
    const { file, counts } = run();
    const empty = exp([], [], []);
    expect(empty.file.entries).toEqual([]);
    expect(empty.file.places).toEqual([]);
    expect(empty.counts.entries).toEqual({ diaper: 0, sleep: 0, feed: 0, solids: 0 });
  });

  test('D-09.1 the stored records are not changed by the export', () => {
    const { file, counts } = run();
    const rec = stored(fDiaper(1), 4);
    const before = JSON.stringify(rec);
    exp([rec]);
    expect(JSON.stringify(rec)).toBe(before);
  });
});

describe('D-09.11 canonical shape and order', () => {
  test('D-09.11 each entry has exactly the 16 canonical keys in order, whatever order the stored keys had', () => {
    const scrambled = Object.fromEntries(Object.entries(stored(fSleep(1))).reverse());
    const { file } = exp([scrambled]);
    expect(Object.keys(file.entries[0]!)).toEqual(ENTRY_KEYS);
  });

  test('D-09.11 stray stored keys at the top level, in details, location and segments are not exported', () => {
    const feed = fBreast(1) as Rec;
    const messy = stored({
      ...feed,
      stray: 1,
      location: { ...(feed.location as object), strayLoc: 1 },
      details: {
        ...(feed.details as Rec),
        strayDetails: 1,
        segments: ((asRec(feed.details).segments as object[]) ?? []).map((s) => ({ ...s, straySeg: 1 })),
      },
    });
    const { file, counts } = exp([messy]);
    expect(counts.unreadable).toBe(0);
    expect(file.entries[0]).toEqual(feed);
    const json = JSON.stringify(file);
    for (const stray of ['stray', 'strayLoc', 'strayDetails', 'straySeg']) expect(json).not.toContain(`"${stray}"`);
  });

  test('D-09.11 entries are sorted by start then id; places home first then by id; settings by key', () => {
    const early = fDiaper(9, { start: EXPORTED_AT - 2 * DAY });
    const lateB = fDiaper(5, { start: EXPORTED_AT - DAY });
    const lateA = fDiaper(2, { start: EXPORTED_AT - DAY });
    const { file } = exp(
      [lateB, lateA, early].map((r) => stored(r)),
      [stored(fPlace(PLACE_ID, 'Park')), stored(fPlace(eid(1), 'Zoo')), stored(fHome())],
      [stored(fSetting('tempLocation', null)), stored(fHomeZone()), stored(fSetting(`parentName:${eid(7)}`, 'Mom'))],
    );
    expect(file.entries.map((e) => e.id)).toEqual([eid(9), eid(2), eid(5)]);
    expect(file.places.map((p) => p.id)).toEqual(['home', eid(1), PLACE_ID]);
    expect(file.sharedSettings.map((s) => s.key)).toEqual(['homeZone', `parentName:${eid(7)}`, 'tempLocation']);
  });

  test('D-09.11 two exports of the same data are identical apart from exportedAt', () => {
    const data: [unknown[], unknown[], unknown[]] = [
      [stored(fDiaper(1)), stored(fSleep(2))],
      [stored(fHome())],
      [stored(fHomeZone())],
    ];
    const a = exp(...data, meta).file;
    const b = exp(...data, { ...meta, now: EXPORTED_AT + 60_000 }).file;
    expect(b.exportedAt).toBe(EXPORTED_AT + 60_000);
    expect(JSON.stringify({ ...b, exportedAt: a.exportedAt })).toBe(JSON.stringify(a));
  });
});

describe('D-09.12 unreadable stored records are quarantined, never exported as entries', () => {
  const cyc: Record<string, unknown> = { method: 'breast' };
  cyc.self = cyc;
  const base = (n: number, over: Rec) => stored({ ...fDiaper(n), ...over });
  const bad: Rec[] = [
    base(11, { details: null }),
    base(12, { kind: 'x' }),
    base(13, { comment: 'a\u202Eb' }), // bidi override: not normalised
    base(14, { start: 10n }),
    base(15, { start: new Date(1_800_000_000_000) }),
    base(16, { end: new Date('nope'), endZone: NY }),
    base(17, { details: cyc }),
    base(18, { details: { method: 'breast', segments: Array.from({ length: 5000 }, () => ({ side: 'left' })) } }),
  ];
  const goodEntries = [stored(fDiaper(1)), stored(fSleep(2))];
  const badPlace = stored(fPlace(eid(21), ''));
  const badSetting = stored(fSetting('bogus', 1));
  let result: ReturnType<typeof exp>;
  const run = () => (result = exp([...goodEntries, ...bad], [stored(fHome()), badPlace], [stored(fHomeZone()), badSetting]));

  test('D-09.12 the export does not throw and the readable records are unaffected', () => {
    expect(run).not.toThrow();
    expect(result.file.entries.map((e) => e.id)).toEqual([eid(2), eid(1)]); // by start: sleep 00:00Z, diaper 02:50Z
    expect(result.file.places.map((p) => p.id)).toEqual(['home']);
    expect(result.file.sharedSettings.map((s) => s.key)).toEqual(['homeZone']);
  });

  test('D-09.12 every bad record is in `unreadable` with its table, none is in `entries`', () => {
    run();
    const un = result.file.unreadable!;
    expect(un).toHaveLength(10);
    expect(un.filter((u) => u.table === 'entries')).toHaveLength(8);
    expect(un.filter((u) => u.table === 'places')).toHaveLength(1);
    expect(un.filter((u) => u.table === 'sharedSettings')).toHaveLength(1);
    expect(result.counts.unreadable).toBe(10);
    expect(result.file.entries.map((e) => e.id)).not.toContain(eid(11));
  });

  test('D-09.12 the unreadable copies are JSON-safe: [unsupported], epoch ms, null, [cycle], [truncated]', () => {
    run();
    const rec = (n: number) => asRec(result.file.unreadable!.find((u) => asRec(u.record).id === eid(n))!.record);
    expect(rec(11).details).toBeNull();
    expect(rec(12).kind).toBe('x');
    expect(rec(13).comment).toBe('a\u202Eb');
    expect(rec(14).start).toBe('[unsupported]'); // a BigInt
    expect(rec(15).start).toBe(1_800_000_000_000); // a Date becomes its epoch ms
    expect(rec(16).end).toBeNull(); // an invalid Date becomes null
    expect(rec(17).details.self).toBe('[cycle]');
    expect(rec(18).details.segments).toBe('[truncated]'); // 5,000 items
  });

  test('D-09.12 an unreadable record carries no dirty or localSeq', () => {
    run();
    for (const u of result.file.unreadable!) {
      expect(Object.keys(asRec(u.record))).not.toContain('dirty');
      expect(Object.keys(asRec(u.record))).not.toContain('localSeq');
    }
  });

  test('D-09.12 the whole file still serialises to JSON', () => {
    run();
    expect(() => JSON.stringify(result.file)).not.toThrow();
  });

  test('D-09.12 an unreadable record is not imported later: the check counts it and refuses nothing', () => {
    run();
    const checked = checkImportText(JSON.stringify(result.file), { limits: 'none' });
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(checked.checked.unreadableInFile).toBe(10);
      expect(checked.checked.entries).toHaveLength(2);
    }
  });
});

describe('D-09.13 self-check: the text of a normal export passes checkImportText with equal counts', () => {
  test('D-09.13 a mixed export is accepted and every count matches', () => {
    const { file, counts } = exp(
      [stored(fDiaper(1)), stored(tomb(fSleep(2))), stored(fRunningSleep(3)), stored(fBottle(4)), stored(fBreast(5))],
      [stored(fHome()), stored(fPlace(PLACE_ID, 'Park'))],
      [stored(fHomeZone(CHI)), stored(fSetting('tempLocation', { placeId: PLACE_ID, name: 'Park' }))],
    );
    const res = checkImportText(JSON.stringify(file), { limits: 'none' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.checked.entries).toHaveLength(5);
    expect(res.checked.entries.length).toBe(Object.values(counts.entries).reduce((a, b) => a + b, 0));
    expect(res.checked.places).toHaveLength(counts.places);
    expect(res.checked.sharedSettings).toHaveLength(counts.settings);
    expect(res.checked.unreadableInFile).toBe(counts.unreadable);
    expect(res.checked.entries).toEqual(file.entries); // nothing changed by the round through the checker
  });
});

describe('D-09.35 (export side) times a Date or Intl cannot handle make a record unreadable', () => {
  const run = (rec: Rec) => exp([stored(rec)]);

  test('D-09.35 a stored entry with start = 8.7e15 goes to unreadable, not to entries', () => {
    const r = run(fDiaper(1, { start: 8.7e15, createdAt: EXPORTED_AT, updatedAt: EXPORTED_AT }));
    expect(r.file.entries).toHaveLength(0);
    expect(r.file.unreadable).toHaveLength(1);
    expect(r.counts.unreadable).toBe(1);
  });

  test('D-09.35 a stored entry with start 2 days after now (exportedAt) is unreadable (rule 2)', () => {
    const r = run(fDiaper(1, { start: EXPORTED_AT + 2 * DAY, createdAt: EXPORTED_AT, updatedAt: EXPORTED_AT }));
    expect(r.file.entries).toHaveLength(0);
    expect(r.counts.unreadable).toBe(1);
  });

  test('D-09.35 a start exactly 1 day after now is readable; 1 day + 1 ms is not', () => {
    expect(run(fDiaper(1, { start: EXPORTED_AT + DAY, createdAt: EXPORTED_AT, updatedAt: EXPORTED_AT })).file.entries).toHaveLength(1);
    expect(run(fDiaper(1, { start: EXPORTED_AT + DAY + 1, createdAt: EXPORTED_AT, updatedAt: EXPORTED_AT })).file.entries).toHaveLength(0);
  });

  test('D-09.35 createdAt or updatedAt more than 1 day after now also makes the record unreadable', () => {
    expect(run(fDiaper(1, { createdAt: EXPORTED_AT + 2 * DAY, updatedAt: EXPORTED_AT + 2 * DAY })).counts.unreadable).toBe(1);
    expect(run(fDiaper(1, { updatedAt: EXPORTED_AT + 2 * DAY })).counts.unreadable).toBe(1);
  });

  test('D-09.35 a breast-segment time 2 days after now makes the feed unreadable', () => {
    const feed = fBreast(1) as Rec;
    const segs = (asRec(feed.details).segments as Rec[]).map((s, i) => (i === 1 ? { ...s, end: EXPORTED_AT + 2 * DAY } : s));
    const r = run({ ...feed, end: EXPORTED_AT + 2 * DAY, details: { method: 'breast', segments: segs } });
    expect(r.counts.unreadable).toBe(1);
  });
});
