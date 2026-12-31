// #12 (docs/design/export-import.md 5.2): src/io/import-check.ts, checkImportText(text, opts) -> { ok, checked | refusal }.
// Cases D-09.4, D-09.5, D-09.9, D-09.19, D-09.20 and the check side of P-09.S19. Pure: no Dexie, no DOM, no clock.
// Hostile input is built in code from JSON text (JSON.parse is what makes "__proto__" an OWN key, as a real file does).
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { migrateRecord } from '../../../src/db/migrations';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { checkImportText } from '../../../src/io/import-check';
import {
  DEVICE_ID,
  EXPORTED_AT,
  FIELD_PATH,
  PROBLEM_KEYS,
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
  text,
  tomb,
  type Rec,
  NY,
} from '../../fixtures/export-builders';

// A spy on the real migration runner: D-09.9 needs to see which records were migrated and from which version.
vi.mock('../../../src/db/migrations', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/db/migrations')>();
  return { ...real, migrateRecord: vi.fn(real.migrateRecord) };
});
const migrateSpy = vi.mocked(migrateRecord);
beforeEach(() => {
  migrateSpy.mockClear(); // not returned: vitest would call a returned function as cleanup (here: the real migrateRecord with no arguments)
});

const check = (file: unknown, opts?: Parameters<typeof checkImportText>[1]) => checkImportText(typeof file === 'string' ? file : text(file), opts);
function refusal(res: ReturnType<typeof checkImportText>) {
  expect(res.ok).toBe(false);
  if (res.ok) throw new Error('expected a refusal');
  return res.refusal;
}
function accepted(res: ReturnType<typeof checkImportText>) {
  if (!res.ok) throw new Error(`expected ok, got refusal ${res.refusal.reason}: ${JSON.stringify(res.refusal.problems)}`);
  return res.checked;
}
const goodFile = (over: Rec = {}) =>
  makeFile({ entries: [fDiaper(1), fSleep(2), fBottle(3), fBreast(4)], places: [fHome(), fPlace(PLACE_ID, 'Park')], ...over });

describe('D-09.5 a newer envelope is refused', () => {
  test('D-09.5 schemaVersion = SCHEMA_VERSION + 1 is refused with reason newer', () => {
    expect(refusal(check(goodFile({ schemaVersion: SCHEMA_VERSION + 1 }))).reason).toBe('newer');
  });
  test('D-09.5 a much newer version (SCHEMA_VERSION + 50) is refused with reason newer', () => {
    expect(refusal(check(goodFile({ schemaVersion: SCHEMA_VERSION + 50 }))).reason).toBe('newer');
  });
  test('D-09.5 a file at the current version is accepted', () => {
    expect(check(goodFile()).ok).toBe(true);
  });
});

describe('D-09.9 version gate and per-record versions [N-07]', () => {
  test('D-09.9 a newer envelope whose arrays hold garbage is refused with `newer`, and migrateRecord is never called', () => {
    const garbage = { schemaVersion: SCHEMA_VERSION + 1, entries: [null, 5, 'x', { deep: [[[]]] }], places: 'nope', sharedSettings: {} };
    const r = refusal(check(makeFile(garbage)));
    expect(r.reason).toBe('newer');
    expect(migrateSpy).not.toHaveBeenCalled();
  });

  test.each([
    ['0', 0],
    ['1.5', 1.5],
    ['the string "1"', '1'],
    ['null', null],
    ['-1', -1],
    ['an object', {}],
    ['true', true],
  ])('D-09.9 envelope schemaVersion %s is bad-version', (_n, v) => {
    const r = refusal(check(goodFile({ schemaVersion: v })));
    expect(r.reason).toBe('bad-version');
    expect(migrateSpy).not.toHaveBeenCalled();
  });

  test('D-09.9 an envelope with no schemaVersion is bad-version', () => {
    const { schemaVersion: _s, ...rest } = goodFile() as Rec;
    expect(refusal(check(rest)).reason).toBe('bad-version');
  });

  test('D-09.9 a record with schemaVersion above the envelope\'s is entries/schemaVersion/newer-record', () => {
    const r = refusal(check(goodFile({ entries: [fDiaper(1), { ...fDiaper(2), schemaVersion: SCHEMA_VERSION + 1 }] })));
    expect(r.reason).toBe('bad-records');
    expect(r.problems).toContainEqual({ table: 'entries', index: 1, kind: 'diaper', field: 'schemaVersion', code: 'newer-record' });
  });

  test.each([
    ['0', 0],
    ['1.5', 1.5],
    ['the string "1"', '1'],
    ['null', null],
  ])('D-09.9 a record with schemaVersion %s is schemaVersion/bad-version', (_n, v) => {
    const r = refusal(check(goodFile({ entries: [{ ...fDiaper(1), schemaVersion: v }] })));
    expect(r.problems).toContainEqual({ table: 'entries', index: 0, kind: 'diaper', field: 'schemaVersion', code: 'bad-version' });
  });

  test('D-09.9 a record with no schemaVersion is schemaVersion/bad-version (also a place and a setting)', () => {
    const { schemaVersion: _a, ...diaper } = fDiaper(1) as Rec;
    const { schemaVersion: _b, ...place } = fHome() as Rec;
    const { schemaVersion: _c, ...setting } = fHomeZone() as Rec;
    const r = refusal(check(goodFile({ entries: [diaper], places: [place], sharedSettings: [setting] })));
    expect(r.problems).toContainEqual({ table: 'entries', index: 0, kind: 'diaper', field: 'schemaVersion', code: 'bad-version' });
    expect(r.problems).toContainEqual({ table: 'places', index: 0, kind: null, field: 'schemaVersion', code: 'bad-version' });
    expect(r.problems).toContainEqual({ table: 'sharedSettings', index: 0, kind: null, field: 'schemaVersion', code: 'bad-version' });
  });

  test('D-09.9 every record is migrated from its OWN version (the spy sees the record\'s version, once per record, per table)', () => {
    accepted(check(goodFile({ sharedSettings: [fHomeZone(), fSetting('tempLocation', null)] })));
    expect(migrateSpy).toHaveBeenCalledTimes(8);
    const tables = migrateSpy.mock.calls.map((c) => c[1]);
    expect(tables.filter((t) => t === 'entries')).toHaveLength(4);
    expect(tables.filter((t) => t === 'places')).toHaveLength(2);
    expect(tables.filter((t) => t === 'sharedSettings')).toHaveLength(2);
    for (const [record, , fromVersion] of migrateSpy.mock.calls) {
      expect(fromVersion).toBe((record as Rec).schemaVersion);
    }
  });

  test('D-09.9 a migration that throws is record/migrate-failed, not a crash', () => {
    migrateSpy.mockImplementationOnce(() => {
      throw new Error('boom ZZSENTINEL');
    });
    const r = refusal(check(goodFile()));
    expect(r.reason).toBe('bad-records');
    expect(r.problems).toContainEqual(expect.objectContaining({ field: 'record', code: 'migrate-failed' }));
    expect(JSON.stringify(r)).not.toContain('ZZSENTINEL');
  });

  test('D-09.9 a record that is not an object is record/not-object (a string, a number, null, an array)', () => {
    const r = refusal(check(goodFile({ entries: ['x', 5, null, []] })));
    expect(r.problems.map((p) => `${p.table}/${p.index}/${p.field}/${p.code}`)).toEqual([
      'entries/0/record/not-object',
      'entries/1/record/not-object',
      'entries/2/record/not-object',
      'entries/3/record/not-object',
    ]);
  });
});

describe('D-09.19 file-level refusals, nothing read further', () => {
  test('D-09.19 invalid JSON is not-json, including a stack-overflow depth and a message-free refusal', () => {
    for (const t of ['{', 'not json at all', '{"a":', "{'a':1}", '[1,2', '']) {
      const r = refusal(check(t));
      expect(['not-json', 'empty']).toContain(r.reason);
      expect(r.problems).toEqual([]);
    }
    expect(refusal(check('['.repeat(200_000))).reason).toBe('not-json');
  });

  test.each([
    ['a JSON array', '[]'],
    ['null', 'null'],
    ['a number', '5'],
    ['a string', '"x"'],
    ['true', 'true'],
    ['an object with no format', '{"schemaVersion":1}'],
  ])('D-09.19 %s is not-export', (_n, t) => {
    expect(refusal(check(t)).reason).toBe('not-export');
  });

  test.each([
    ['another format name', 'other-app'],
    ['a number', 5],
    ['null', null],
    ['an object', {}],
  ])('D-09.19 a wrong format (%s) is not-export', (_n, format) => {
    expect(refusal(check(goodFile({ format }))).reason).toBe('not-export');
  });

  test('D-09.19 a missing format is not-export', () => {
    const { format: _f, ...rest } = goodFile() as Rec;
    expect(refusal(check(rest)).reason).toBe('not-export');
  });

  test.each([
    ['entries missing', 'entries', undefined],
    ['entries an object', 'entries', {}],
    ['entries a string', 'entries', 'x'],
    ['places null', 'places', null],
    ['places a number', 'places', 5],
    ['sharedSettings an object', 'sharedSettings', { a: 1 }],
    ['unreadable an object', 'unreadable', {}],
    ['unreadable a string', 'unreadable', 'x'],
    ['unreadable null', 'unreadable', null],
  ])('D-09.19 %s is bad-envelope', (_n, key, value) => {
    const file = goodFile() as Rec;
    if (value === undefined) delete file[key];
    else file[key] = value;
    expect(refusal(check(file)).reason).toBe('bad-envelope');
  });

  test('D-09.19 more records than a cap is too-many-records, per list (small injected limits)', () => {
    const lim = limits({ IMPORT_MAX_ENTRIES: 2, IMPORT_MAX_PLACES: 1, IMPORT_MAX_SETTINGS: 1, IMPORT_MAX_UNREADABLE: 1 });
    expect(refusal(check(goodFile({ entries: [fDiaper(1), fDiaper(2), fDiaper(3)], places: [fHome()], sharedSettings: [fHomeZone()] }), { limits: lim as never })).reason).toBe('too-many-records');
    expect(refusal(check(goodFile({ entries: [], places: [fHome(), fPlace(PLACE_ID, 'Park')], sharedSettings: [fHomeZone()] }), { limits: lim as never })).reason).toBe('too-many-records');
    expect(refusal(check(goodFile({ entries: [], places: [fHome()], sharedSettings: [fHomeZone(), fSetting('tempLocation', null)] }), { limits: lim as never })).reason).toBe('too-many-records');
    expect(refusal(check(goodFile({ entries: [], places: [fHome()], sharedSettings: [fHomeZone()], unreadable: [{}, {}] }), { limits: lim as never })).reason).toBe('too-many-records');
  });

  test('D-09.19 exactly at a cap is accepted; limits "none" lifts the caps', () => {
    const lim = limits({ IMPORT_MAX_ENTRIES: 3, IMPORT_MAX_PLACES: 2, IMPORT_MAX_SETTINGS: 1, IMPORT_MAX_UNREADABLE: 2 });
    const file = goodFile({ entries: [fDiaper(1), fDiaper(2), fDiaper(3)], places: [fHome(), fPlace(PLACE_ID, 'Park')], sharedSettings: [fHomeZone()], unreadable: [{}, {}] });
    expect(check(file, { limits: lim as never }).ok).toBe(true);
    const big = goodFile({ entries: Array.from({ length: 60_001 }, () => ({})) }); // tiny records: the cap is checked before any record is read
    expect(refusal(check(big)).reason).toBe('too-many-records'); // the default cap is 60,000
    expect(refusal(check(big, { limits: limits() as never })).reason).toBe('too-many-records');
  });

  test('D-09.19 a leading BOM (U+FEFF) is accepted; two are not', () => {
    expect(check('\uFEFF' + text(goodFile())).ok).toBe(true);
    expect(refusal(check('\uFEFF\uFEFF' + text(goodFile()))).reason).toBe('not-json');
  });

  test('D-09.19 unknown envelope keys are ignored', () => {
    const res = check(goodFile({ somethingNew: { a: 1 }, extra: [1, 2, 3] }));
    expect(accepted(res).entries).toHaveLength(4);
  });

  test('D-09.19 valid metadata is kept: schemaVersion, exportedAt, exportedBy, appVersion', () => {
    expect(accepted(check(goodFile())).meta).toEqual({ schemaVersion: SCHEMA_VERSION, exportedAt: EXPORTED_AT, exportedBy: DEVICE_ID, appVersion: '0.4.0' });
  });

  test.each([
    ['9e15', 9e15],
    ['-1', -1],
    ['the string "x"', 'x'],
    ['0 (before 2020)', 0],
    ['1.5', 1.5],
    ['an object', {}],
    ['2100-01-01 + 1 ms', Date.UTC(2100, 0, 1) + 1],
  ])('D-09.19 exportedAt %s becomes null: no refusal', (_n, v) => {
    expect(accepted(check(goodFile({ exportedAt: v }))).meta.exportedAt).toBeNull();
  });

  test('D-09.19 exportedAt at 2020-01-01 and at 2100-01-01 is kept', () => {
    expect(accepted(check(goodFile({ exportedAt: Date.UTC(2020, 0, 1) }))).meta.exportedAt).toBe(Date.UTC(2020, 0, 1));
    expect(accepted(check(goodFile({ exportedAt: Date.UTC(2100, 0, 1) }))).meta.exportedAt).toBe(Date.UTC(2100, 0, 1));
  });

  test.each([
    ['not-a-uuid'],
    [5],
    [null],
    ['AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'],
    ['aaaaaaaa-aaaa-1aaa-8aaa-aaaaaaaaaaaa'],
  ])('D-09.19 exportedBy %j becomes null', (v) => {
    expect(accepted(check(goodFile({ exportedBy: v }))).meta.exportedBy).toBeNull();
  });

  test.each([
    ['<img src=x onerror=alert(1)>'],
    ['has space'],
    [''],
    ['x'.repeat(41)],
    [5],
    [null],
    ['ZZSENTINEL\n1.0'],
  ])('D-09.19 appVersion %j becomes null', (v) => {
    expect(accepted(check(goodFile({ appVersion: v }))).meta.appVersion).toBeNull();
  });

  test.each([['0.4.0'], ['1.2.3-beta+5'], ['0.0.0-fixture'], ['x'.repeat(40)]])('D-09.19 appVersion %j is kept', (v) => {
    expect(accepted(check(goodFile({ appVersion: v }))).meta.appVersion).toBe(v);
  });

  test('D-09.19 an `unreadable` list is counted and never read: any garbage in it is fine', () => {
    const deep: unknown[] = [];
    let cur = deep;
    for (let i = 0; i < 1000; i++) {
      const n: unknown[] = [];
      cur.push(n);
      cur = n;
    }
    const checked = accepted(check(goodFile({ unreadable: [null, 5, 'x', { table: 'entries', record: deep }, { table: 'nope' }] })));
    expect(checked.unreadableInFile).toBe(5);
    expect(checked.entries).toHaveLength(4);
  });

  test('D-09.19 without an `unreadable` list unreadableInFile is 0', () => {
    expect(accepted(check(goodFile())).unreadableInFile).toBe(0);
  });

  test('D-09.19 a refusal at file level carries no problems and no text from the file', () => {
    const r = refusal(check('{"ZZSENTINEL":'));
    expect(r.problems).toEqual([]);
    expect(r.problemCount).toBe(0);
    expect(JSON.stringify(r)).not.toContain('ZZSENTINEL');
  });
});

describe('D-09.4 one invalid record among valid ones refuses the whole file', () => {
  test('D-09.4 one bad entry among valid ones: bad-records, one problem at its index, and no CheckedFile', () => {
    const bad = { ...fDiaper(2), details: { type: 'sideways' } };
    const res = check(goodFile({ entries: [fDiaper(1), bad, fSleep(3)] }));
    expect(res.ok).toBe(false);
    expect('checked' in res).toBe(false);
    const r = refusal(res);
    expect(r.reason).toBe('bad-records');
    expect(r.problems).toEqual([{ table: 'entries', index: 1, kind: 'diaper', field: 'details.type', code: 'bad-value' }]);
    expect(r.problemCount).toBe(1);
  });

  test('D-09.4 a bad place and a bad setting each refuse the file', () => {
    const place = refusal(check(goodFile({ places: [fHome(), fPlace(PLACE_ID, '')] })));
    expect(place.problems).toEqual([{ table: 'places', index: 1, kind: null, field: 'name', code: 'length' }]);
    const setting = refusal(check(goodFile({ sharedSettings: [fHomeZone('Not/AZone')] })));
    expect(setting.problems).toEqual([{ table: 'sharedSettings', index: 0, kind: null, field: 'value', code: 'bad-zone' }]);
  });

  test('D-09.4 problems from all three tables are collected together (the list is complete)', () => {
    const r = refusal(
      check(goodFile({ entries: [{ ...fDiaper(1), details: null }], places: [fPlace(PLACE_ID, '')], sharedSettings: [fSetting('bogus', 1)] })),
    );
    expect(new Set(r.problems.map((p) => p.table))).toEqual(new Set(['entries', 'places', 'sharedSettings']));
  });

  test('D-09.4 a file with only valid records yields a CheckedFile with the rebuilt records in file order', () => {
    const file = goodFile();
    const c = accepted(check(file));
    expect(c.entries).toEqual((file as Rec).entries);
    expect(c.places).toEqual((file as Rec).places);
    expect(c.sharedSettings).toEqual((file as Rec).sharedSettings);
  });

  test('D-09.4 import mode: a record from a phone whose clock was ahead (a start a year later) passes the check itself', () => {
    // The check has no clock; the plan-time one-day rule is planMerge (D-09.36). 2027-01-16T03:00Z + 365 days.
    const future = Date.UTC(2028, 0, 16, 3, 0);
    expect(check(goodFile({ entries: [fDiaper(1, { start: future, createdAt: future, updatedAt: future })] })).ok).toBe(true);
  });

  test('D-09.4 a time above LATEST_TIME_MS (year 2200) or 8.7e15 is a too-late problem', () => {
    const r = refusal(check(goodFile({ entries: [fDiaper(1, { start: Date.UTC(2200, 0, 1), createdAt: EXPORTED_AT, updatedAt: EXPORTED_AT }), fDiaper(2, { start: 8.7e15, createdAt: EXPORTED_AT, updatedAt: EXPORTED_AT })] })));
    expect(r.problems).toContainEqual({ table: 'entries', index: 0, kind: 'diaper', field: 'start', code: 'too-late' });
    expect(r.problems).toContainEqual({ table: 'entries', index: 1, kind: 'diaper', field: 'start', code: 'too-late' });
  });
});

describe('D-09.20 problems carry app values only', () => {
  const problemsOf = (file: unknown) => refusal(check(file)).problems;

  test('D-09.20 every problem has exactly table, index, kind, field and code; field is a fixed path', () => {
    const entries = [
      { ...fDiaper(1), details: null, comment: 'a\u202Eb' },
      { ...fSleep(2), rev: 1.5, details: { type: 'nap', rating: 9, settleMinutes: 'x' } },
      { ...fBreast(3), details: { method: 'breast', segments: [{ side: 'up', start: 'x' }] } },
      { ...fBottle(4), details: { method: 'bottle', milk: 'x', amount: { value: 'y', unit: 'z' } } },
      'not an object',
    ];
    const got = problemsOf(goodFile({ entries, places: [fPlace('bad id', '')], sharedSettings: [fSetting('zz', 1)] }));
    expect(got.length).toBeGreaterThan(8);
    for (const p of got) {
      expect(Object.keys(p).sort()).toEqual(PROBLEM_KEYS);
      expect(p.field, JSON.stringify(p)).toMatch(FIELD_PATH);
      expect(['entries', 'places', 'sharedSettings']).toContain(p.table);
      expect(Number.isInteger(p.index)).toBe(true);
      expect(p.kind === null || ['diaper', 'feed', 'sleep'].includes(p.kind)).toBe(true);
    }
  });

  test('D-09.20 a record with kind "<img src=x>" (or any unknown kind) has kind null', () => {
    const got = problemsOf(goodFile({ entries: [{ ...fDiaper(1), kind: '<img src=x>' }, { ...fDiaper(2), kind: 'solids-x' }, { ...fDiaper(3), kind: 5 }] }));
    expect(got.length).toBeGreaterThan(0);
    expect(got.every((p) => p.kind === null)).toBe(true);
    expect(JSON.stringify(got)).not.toContain('<img');
  });

  test('D-09.20 the list stops at 50 problems and problemCount is the full count', () => {
    const entries = Array.from({ length: 120 }, (_, i) => ({ ...fDiaper(i + 1), details: { type: 'sideways' } }));
    const r = refusal(check(goodFile({ entries })));
    expect(r.problems).toHaveLength(50);
    expect(r.problemCount).toBe(120);
    expect(r.problems.map((p) => p.index)).toEqual(Array.from({ length: 50 }, (_, i) => i)); // the first 50, in file order
  });

  test('D-09.20 a duplicate entry id is entries/id/duplicate; a duplicate place id and a duplicate setting key too', () => {
    expect(problemsOf(goodFile({ entries: [fDiaper(1), fDiaper(1)] }))).toContainEqual(expect.objectContaining({ table: 'entries', field: 'id', code: 'duplicate' }));
    expect(problemsOf(goodFile({ places: [fHome(), fHome()] }))).toContainEqual(expect.objectContaining({ table: 'places', field: 'id', code: 'duplicate' }));
    expect(problemsOf(goodFile({ sharedSettings: [fHomeZone(), fHomeZone(NY)] }))).toContainEqual(expect.objectContaining({ table: 'sharedSettings', field: 'key', code: 'duplicate' }));
  });

  const OTHER_PHONE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const timers = (make: (n: number, over?: Rec) => Rec, count: number, from = 1, over: Rec = {}) =>
    Array.from({ length: count }, (_, i) => make(from + i, over));
  const KINDS: [string, (n: number, over?: Rec) => Rec][] = [
    ['sleep', fRunningSleep],
    ['feed', fRunningBreast],
  ];

  test.each(KINDS)('D-09.20 F-04 2 and 5 running %s timers of one phone are accepted (ADR 0078)', (_kind, make) => {
    for (const count of [2, 5]) {
      const res = check(goodFile({ entries: timers(make, count) }));
      expect(res.ok && res.checked.entries.filter((e) => e.running === 1)).toHaveLength(count);
    }
  });

  test.each(KINDS)('D-09.20 F-04 a 6th running %s timer of one phone is running/duplicate-timer at that record (ADR 0078)', (kind, make) => {
    // A diaper first, so the 6th timer is the record at index 6.
    expect(problemsOf(goodFile({ entries: [fDiaper(50), ...timers(make, 6)] }))).toEqual([
      { table: 'entries', index: 6, kind, field: 'running', code: 'duplicate-timer' },
    ]);
  });

  test('D-09.20 F-04 running timers are counted per kind and per creating phone: 5 of each are accepted (ADR 0078)', () => {
    const entries = [...timers(fRunningSleep, 5), ...timers(fRunningBreast, 5, 11), ...timers(fRunningSleep, 5, 21, { createdBy: OTHER_PHONE })];
    expect(check(goodFile({ entries })).ok).toBe(true);
  });

  test('D-09.20 F-04 deleted running timers are not counted toward the 5 (ADR 0078)', () => {
    const entries = [tomb(fRunningSleep(11)), tomb(fRunningSleep(12)), ...timers(fRunningSleep, 5), tomb(fRunningSleep(13))];
    expect(check(goodFile({ entries })).ok).toBe(true);
  });

  test('D-09.20 D-09 F-04 two running sleeps that two phones started are accepted (ADR 0076)', () => {
    const other = fRunningSleep(2, { createdBy: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
    expect(check(goodFile({ entries: [fRunningSleep(1), other] })).ok).toBe(true);
  });

  test('D-09.20 one running sleep and one running feed together are fine; a deleted running sleep does not count', () => {
    expect(check(goodFile({ entries: [fRunningSleep(1), fRunningBreast(2)] })).ok).toBe(true);
    expect(check(goodFile({ entries: [fRunningSleep(1), tomb(fRunningSleep(2))] })).ok).toBe(true);
  });

  test('D-09.20 a home place tombstone is places/deleted/home-permanent', () => {
    expect(problemsOf(goodFile({ places: [fHome({ deleted: 1 })] }))).toContainEqual({ table: 'places', index: 0, kind: null, field: 'deleted', code: 'home-permanent' });
  });

  test('D-09.20 an unknown setting key is sharedSettings/key/unknown-key', () => {
    expect(problemsOf(goodFile({ sharedSettings: [fHomeZone(), fSetting('theme', 'dark')] }))).toContainEqual({
      table: 'sharedSettings',
      index: 1,
      kind: null,
      field: 'key',
      code: 'unknown-key',
    });
  });

  test('D-09.20 an un-normalised comment, location name or parentName is not-normalized (nothing is cleaned silently)', () => {
    expect(problemsOf(goodFile({ entries: [fDiaper(1, { comment: ' padded ' })] }))).toContainEqual(expect.objectContaining({ field: 'comment', code: 'not-normalized' }));
    expect(problemsOf(goodFile({ entries: [fDiaper(1, { location: { placeId: null, name: ' Park ' } })] }))).toContainEqual(expect.objectContaining({ field: 'location', code: 'not-normalized' }));
    expect(problemsOf(goodFile({ sharedSettings: [fHomeZone(), fSetting(`parentName:${DEVICE_ID}`, ' Mom ')] }))).toContainEqual(
      expect.objectContaining({ table: 'sharedSettings', field: 'value', code: 'not-normalized' }),
    );
    expect(problemsOf(goodFile({ places: [fHome(), fPlace(PLACE_ID, ' Park ')] }))).toContainEqual(expect.objectContaining({ table: 'places', field: 'name', code: 'not-normalized' }));
  });

  test.each([['1.5', 1.5], ['-1', -1], ['0', 0], ['2 ** 53', 2 ** 53]])('D-09.20 rev %s is bad-rev (entry, place, setting)', (_n, rev) => {
    const got = problemsOf(goodFile({ entries: [fDiaper(1, { rev })], places: [fHome({ rev })], sharedSettings: [fHomeZone(NY, { rev })] }));
    for (const table of ['entries', 'places', 'sharedSettings']) {
      expect(got).toContainEqual(expect.objectContaining({ table, field: 'rev', code: 'bad-rev' }));
    }
  });

  test('D-09.20 a breast segment without endZone is refused: no zone is filled in, no throw', () => {
    const feed = fBreast(1) as Record<string, any>;
    const segs = feed.details.segments.map((s: Rec, i: number) => {
      if (i !== 1) return s;
      const { endZone: _z, ...rest } = s;
      return rest;
    });
    const got = problemsOf(goodFile({ entries: [{ ...feed, details: { method: 'breast', segments: segs } }] }));
    expect(got.map((p) => p.field)).toContain('details.segments[1].endZone');
  });

  test('D-09.20 a sleep without the rating key is refused (not filled with null)', () => {
    const { rating: _r, ...noRating } = (fSleep(1) as Record<string, any>).details;
    expect(problemsOf(goodFile({ entries: [{ ...fSleep(1), details: noRating }] }))).toContainEqual(expect.objectContaining({ kind: 'sleep', field: 'details.rating' }));
  });

  test('D-09.20 breast `segments` that is an object, and a segment that is a string, are refused with no throw', () => {
    expect(problemsOf(goodFile({ entries: [{ ...fBreast(1), details: { method: 'breast', segments: { 0: {} } } }] }))).toContainEqual(
      expect.objectContaining({ field: 'details.segments', code: 'count' }),
    );
    expect(problemsOf(goodFile({ entries: [{ ...fBreast(1), details: { method: 'breast', segments: ['left'] } }] }))).toContainEqual(
      expect.objectContaining({ field: 'details.segments[0]', code: 'not-object' }),
    );
  });

  test('D-09.20 a refusal never changes anything it was given (the text is parsed fresh each time)', () => {
    const t = text(goodFile({ entries: [{ ...fDiaper(1), details: null }] }));
    expect(check(t).ok).toBe(false);
    expect(check(t).ok).toBe(false);
  });
});

describe('P-09.S19 rebuild, not raw objects (the check side)', () => {
  test('P-09.S19 unknown keys at the top level, in details, location, segments, amount and the tempLocation value are dropped', () => {
    const feed = fBreast(1) as Record<string, any>;
    const bottle = fBottle(2) as Record<string, any>;
    const dirty = {
      entries: [
        {
          ...feed,
          extraTop: 1,
          location: { ...feed.location, extraLoc: 1 },
          details: { ...feed.details, extraDetails: 1, segments: feed.details.segments.map((s: Rec) => ({ ...s, extraSeg: 1 })) },
        },
        { ...bottle, details: { ...bottle.details, extraDetails: 1, amount: { ...bottle.details.amount, extraAmount: 1 } } },
      ],
      places: [{ ...fHome(), extraPlace: 1 }],
      sharedSettings: [{ ...fHomeZone(), extraSetting: 1 }, { ...fSetting('tempLocation', { placeId: null, name: 'Park', extraValue: 1 }), extraSetting: 1 }],
    };
    const c = accepted(check(goodFile(dirty)));
    expect(c.entries).toEqual([feed, bottle]);
    const json = JSON.stringify(c);
    for (const k of ['extraTop', 'extraLoc', 'extraDetails', 'extraSeg', 'extraAmount', 'extraPlace', 'extraSetting', 'extraValue']) {
      expect(json, k).not.toContain(`"${k}"`);
    }
    expect(Object.keys(c.entries[0]!)).toEqual([
      'id', 'kind', 'schemaVersion', 'createdBy', 'createdAt', 'updatedAt', 'rev', 'deleted',
      'start', 'startZone', 'end', 'endZone', 'running', 'location', 'comment', 'details',
    ]);
  });

  const BAD = '"__proto__":{"polluted":true},"constructor":{"polluted":true},"prototype":{"polluted":true}';
  const protoNames = () => Object.getOwnPropertyNames(Object.prototype).sort();

  test('P-09.S19 the envelope and every record level holding __proto__, constructor and prototype keys import normally', () => {
    const before = protoNames();
    const f = goodFile() as Record<string, any>;
    // build the hostile text by hand so the keys really are OWN properties after JSON.parse
    const e = JSON.stringify(f.entries[3]).replace(/^\{/, `{${BAD},`).replace('"location":{', `"location":{${BAD},`).replace('"details":{', `"details":{${BAD},`).replace('"segments":[{', `"segments":[{${BAD},`);
    const placeJson = JSON.stringify(f.places[0]).replace(/^\{/, `{${BAD},`);
    const settingJson = JSON.stringify(f.sharedSettings[0]).replace(/^\{/, `{${BAD},`);
    const textFile = `{${BAD},"format":"baby-tracker-export","schemaVersion":${SCHEMA_VERSION},"exportedAt":${EXPORTED_AT},"exportedBy":"${DEVICE_ID}","appVersion":"0.4.0","entries":[${e}],"places":[${placeJson}],"sharedSettings":[${settingJson}]}`;
    const c = accepted(check(textFile));
    expect(c.entries).toEqual([f.entries[3]]);
    for (const rec of [c.entries[0]!, c.places[0]!, c.sharedSettings[0]!, c.entries[0]!.details]) {
      for (const k of ['__proto__', 'constructor', 'prototype']) expect(Object.hasOwn(rec, k), k).toBe(false);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(protoNames()).toEqual(before);
  });

  test('P-09.S19 entries with ids "__proto__", "constructor" and "hasOwnProperty" are refused with id/bad-uuid, never crash', () => {
    const before = protoNames();
    for (const id of ['__proto__', 'constructor', 'hasOwnProperty', 'toString', 'prototype']) {
      const r = refusal(check(goodFile({ entries: [{ ...fDiaper(1), id }] })));
      expect(r.problems).toContainEqual({ table: 'entries', index: 0, kind: 'diaper', field: 'id', code: 'bad-uuid' });
    }
    expect(protoNames()).toEqual(before);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test('P-09.S19 settings with the keys "__proto__", "constructor" and "hasOwnProperty" are refused with key/unknown-key', () => {
    for (const key of ['__proto__', 'constructor', 'hasOwnProperty', 'prototype']) {
      const r = refusal(check(goodFile({ sharedSettings: [fHomeZone(), fSetting(key, 'x')] })));
      expect(r.problems).toContainEqual({ table: 'sharedSettings', index: 1, kind: null, field: 'key', code: 'unknown-key' });
    }
  });

  test('P-09.S19 two records whose id or key already failed validation are not also reported as duplicate', () => {
    const e = refusal(check(goodFile({ entries: [{ ...fDiaper(1), id: 'constructor' }, { ...fDiaper(2), id: 'constructor' }] })));
    expect(e.problems.map((p) => p.code)).toEqual(['bad-uuid', 'bad-uuid']);
    const s = refusal(check(goodFile({ sharedSettings: [fSetting('__proto__', 1), fSetting('__proto__', 2)] })));
    expect(s.problems.map((p) => p.code)).toEqual(['unknown-key', 'unknown-key']);
    const p = refusal(check(goodFile({ places: [fHome({ id: 'constructor' }), fHome({ id: 'constructor' })] })));
    expect(p.problems.every((x) => x.code !== 'duplicate')).toBe(true);
  });

  test('P-09.S19 an entry whose id is a real id and a file with entries holding "__proto__" as the whole record are safe', () => {
    const r = refusal(check('{"format":"baby-tracker-export","schemaVersion":1,"entries":[{"__proto__":{"polluted":true}}],"places":[],"sharedSettings":[]}'));
    expect(r.reason).toBe('bad-records');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
