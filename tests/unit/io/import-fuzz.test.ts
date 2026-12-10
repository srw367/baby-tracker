// #12 (docs/design/export-import.md 5.2 "Never throws", 10): D-09.39. checkImportText and planMerge always return a
// result object, never throw, and never write to the console, whatever the input. At least 2,000 generated inputs.
// Deterministic: a fixed-seed generator, so a failure can be repeated; the failing case index is in the message.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import { planMerge } from '../../../src/io/merge';
import {
  DEVICE_ID,
  EXPORTED_AT,
  PLACE_ID,
  fBottle,
  fBreast,
  fDiaper,
  fHome,
  fHomeZone,
  fPlace,
  fRunningSleep,
  fSetting,
  fSleep,
  makeFile,
  text,
  type Rec,
} from '../../fixtures/export-builders';

const CONSOLE_METHODS = ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const;
const spies: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  for (const m of CONSOLE_METHODS) spies.push(vi.spyOn(console, m).mockImplementation(() => {}));
});
afterEach(() => {
  spies.splice(0).forEach((s) => s.mockRestore());
});
const consoleCalls = () => spies.reduce((n, s) => n + s.mock.calls.length, 0);

// ---------------------------------------------------------------- generator

function rng(seed: number) {
  let s = seed;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
  return { int: (n: number) => Math.floor(next() * n), pick: <T>(a: readonly T[]): T => a[Math.floor(next() * a.length)]! };
}

const deepArrayText = (n: number) => '['.repeat(n) + ']'.repeat(n);
const deepArray = (n: number): unknown => {
  const root: unknown[] = [];
  let cur = root;
  for (let i = 0; i < n; i++) {
    const nx: unknown[] = [];
    cur.push(nx);
    cur = nx;
  }
  return root;
};
const HOSTILE = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"prototype":1}') as unknown;

const POOL: readonly unknown[] = [
  null, 0, -1, 1, 1.5, 2 ** 53, 8.7e15, 1e308, '', 'x', 'ZZ', '__proto__', 'constructor', true, false,
  {}, [], [[]], [null], { a: 1 }, { __x: [] }, HOSTILE, [HOSTILE], '\u202E', 'a'.repeat(5000), deepArray(500),
];

const BASE_ENTRIES: Rec[] = [fDiaper(1), fSleep(2), fRunningSleep(3), fBottle(4), fBreast(5)];
const ENTRY_PATHS: string[][] = [
  ['id'], ['kind'], ['schemaVersion'], ['createdBy'], ['createdAt'], ['updatedAt'], ['rev'], ['deleted'], ['start'], ['startZone'],
  ['end'], ['endZone'], ['running'], ['location'], ['location', 'placeId'], ['location', 'name'], ['comment'], ['details'],
  ['details', 'type'], ['details', 'rating'], ['details', 'settleMinutes'], ['details', 'method'], ['details', 'milk'],
  ['details', 'amount'], ['details', 'amount', 'value'], ['details', 'amount', 'unit'], ['details', 'segments'],
  ['details', 'segments', '0'], ['details', 'segments', '0', 'side'], ['details', 'segments', '1', 'end'], ['details', 'segments', '1', 'endZone'],
];
const PLACE_PATHS = [['id'], ['name'], ['schemaVersion'], ['createdBy'], ['createdAt'], ['updatedAt'], ['rev'], ['deleted']];
const SETTING_PATHS = [['key'], ['value'], ['value', 'placeId'], ['value', 'name'], ['schemaVersion'], ['updatedAt'], ['rev']];

function setPath(root: Rec, path: string[], value: unknown): Rec {
  const copy = structuredClone(root);
  let cur: any = copy;
  for (const k of path.slice(0, -1)) {
    if (typeof cur[k] !== 'object' || cur[k] === null) cur[k] = {};
    cur = cur[k];
  }
  cur[path[path.length - 1]!] = value;
  return copy;
}

function validFile(): Rec {
  return makeFile({
    entries: BASE_ENTRIES,
    places: [fHome(), fPlace(PLACE_ID, 'Park')],
    sharedSettings: [fHomeZone(), fSetting('tempLocation', { placeId: PLACE_ID, name: 'Park' }), fSetting(`parentName:${DEVICE_ID}`, 'Mom')],
  });
}

function emptyLocals() {
  return { entries: new Map(), places: new Map(), sharedSettings: new Map(), runningLocal: [] as unknown[], counts: { entries: 0, places: 0, sharedSettings: 0 } };
}
const CTX = { now: EXPORTED_AT, deviceId: DEVICE_ID };

/** Runs the check, and when it is ok, the plan against empty and against garbage locals. Returns a one-line failure or ''. */
function exercise(input: string, r: ReturnType<typeof rng>): string {
  let res: ReturnType<typeof checkImportText>;
  try {
    res = checkImportText(input);
  } catch (e) {
    return `checkImportText threw ${(e as Error)?.constructor?.name}`;
  }
  if (typeof res !== 'object' || res === null || typeof res.ok !== 'boolean') return 'checkImportText did not return a CheckResult';
  if (!res.ok) {
    if (typeof res.refusal?.reason !== 'string' || !Array.isArray(res.refusal.problems)) return 'refusal has the wrong shape';
    return '';
  }
  try {
    const plan = planMerge(res.checked, emptyLocals(), CTX);
    if (typeof plan !== 'object' || plan === null || typeof plan.ok !== 'boolean') return 'planMerge did not return a PlanResult';
    const garbage = emptyLocals();
    for (const e of res.checked.entries) garbage.entries.set(e.id, r.pick(POOL));
    for (const p of res.checked.places) garbage.places.set(p.id, r.pick(POOL));
    for (const s of res.checked.sharedSettings) garbage.sharedSettings.set(s.key, r.pick(POOL));
    garbage.runningLocal = [r.pick(POOL), r.pick(POOL), { running: 1, deleted: 0, kind: 'sleep' }];
    const plan2 = planMerge(res.checked, garbage, CTX);
    if (typeof plan2 !== 'object' || plan2 === null || typeof plan2.ok !== 'boolean') return 'planMerge (garbage locals) did not return a PlanResult';
  } catch (e) {
    return `planMerge threw ${(e as Error)?.constructor?.name}`;
  }
  return '';
}

describe('D-09.39 checkImportText and planMerge never throw', () => {
  test('D-09.39 the valid base file is accepted and plans (sanity for the generator)', () => {
    const res = checkImportText(text(validFile()));
    expect(res.ok).toBe(true);
    if (res.ok) expect(planMerge(res.checked, emptyLocals(), CTX).ok).toBe(true);
  });

  test('D-09.39 2,000+ generated inputs: a result every time, nothing thrown, nothing written to the console', () => {
    const r = rng(20261210);
    const failures: string[] = [];
    let cases = 0;
    const run = (label: string, input: string) => {
      cases += 1;
      const f = exercise(input, r);
      if (f) failures.push(`#${cases} ${label}: ${f}`);
    };

    // 1. A random value in a random field position of every table (1,200 cases).
    for (let i = 0; i < 1200; i++) {
      const file = validFile() as Record<string, any>;
      const table = r.pick(['entries', 'places', 'sharedSettings'] as const);
      const paths = table === 'entries' ? ENTRY_PATHS : table === 'places' ? PLACE_PATHS : SETTING_PATHS;
      const list = file[table] as Rec[];
      const idx = r.int(list.length);
      list[idx] = setPath(list[idx]!, r.pick(paths), r.pick(POOL));
      let t: string;
      try {
        t = JSON.stringify(file);
      } catch {
        continue; // the generator made something JSON cannot hold; not an input
      }
      run(`${table}[${idx}]`, t);
    }

    // 2. A random value in each envelope key, and in the lists themselves (400 cases).
    for (let i = 0; i < 400; i++) {
      const key = r.pick(['format', 'schemaVersion', 'exportedAt', 'exportedBy', 'appVersion', 'entries', 'places', 'sharedSettings', 'unreadable']);
      run(`envelope.${key}`, JSON.stringify({ ...validFile(), [key]: r.pick(POOL) }));
    }

    // 3. Valid text cut at a random place (400 cases): not JSON.
    const base = text(validFile());
    for (let i = 0; i < 400; i++) run('truncated', base.slice(0, r.int(base.length)));

    // 4. Random printable and control text, and bare JSON values (100 cases).
    const bare = ['null', '5', '"x"', 'true', '[]', '{}', '[[[]]]', '{"format":"baby-tracker-export"}', '\uFEFF', '\u0000', '{"__proto__":1}'];
    for (let i = 0; i < 100; i++) {
      run('random', i < bare.length ? bare[i]! : Array.from({ length: 1 + r.int(80) }, () => String.fromCharCode(r.int(0x250))).join(''));
    }

    expect(cases).toBeGreaterThanOrEqual(2000);
    expect(failures.slice(0, 5)).toEqual([]);
    expect(consoleCalls()).toBe(0);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test.each([
    ['the whole file is a 200,000-deep array', () => deepArrayText(200_000)],
    ['`entries` is a 200,000-deep array', () => `{"format":"baby-tracker-export","schemaVersion":1,"entries":${deepArrayText(200_000)},"places":[],"sharedSettings":[]}`],
    ['a record is a 200,000-deep array', () => `{"format":"baby-tracker-export","schemaVersion":1,"entries":[${deepArrayText(200_000)}],"places":[],"sharedSettings":[]}`],
    ['`details` is a 200,000-deep array', () => JSON.stringify({ ...validFile(), entries: [{ ...fDiaper(1), details: '@@' }] }).replace('"@@"', deepArrayText(200_000))],
    ['a segment is a 200,000-deep array', () => JSON.stringify({ ...validFile(), entries: [{ ...fBreast(1), details: { method: 'breast', segments: ['@@'] } }] }).replace('"@@"', deepArrayText(200_000))],
    ['a comment holds a 200,000-deep array', () => JSON.stringify({ ...validFile(), entries: [{ ...fDiaper(1), comment: '@@' }] }).replace('"@@"', deepArrayText(200_000))],
  ])('D-09.39 %s: a refusal (not-json, not-export, bad-envelope or bad-records), no throw', (_n, make) => {
    const t = make();
    let res: ReturnType<typeof checkImportText> | undefined;
    expect(() => (res = checkImportText(t))).not.toThrow();
    expect(res!.ok).toBe(false);
    if (!res!.ok) expect(['not-json', 'not-export', 'bad-envelope', 'bad-records']).toContain(res!.refusal.reason);
    expect(consoleCalls()).toBe(0);
  });

  test('D-09.39 a 200,000-deep array inside `unreadable` is counted and never read: no throw', () => {
    const t = `{"format":"baby-tracker-export","schemaVersion":1,"entries":[],"places":[],"sharedSettings":[],"unreadable":[{"table":"entries","record":${deepArrayText(200_000)}}]}`;
    let res: ReturnType<typeof checkImportText> | undefined;
    expect(() => (res = checkImportText(t))).not.toThrow();
    expect(typeof res!.ok).toBe('boolean');
    expect(consoleCalls()).toBe(0);
  });

  test('D-09.39 5 MB strings in a comment, a place name and a setting key and value are refused without a throw', () => {
    const big = 'q'.repeat(5 * 1024 * 1024);
    for (const file of [
      { ...validFile(), entries: [{ ...fDiaper(1), comment: big }] },
      { ...validFile(), places: [fHome(), fPlace(PLACE_ID, big)] },
      { ...validFile(), sharedSettings: [fHomeZone(), fSetting(big, 1)] },
      { ...validFile(), sharedSettings: [fHomeZone(), fSetting(`parentName:${DEVICE_ID}`, big)] },
    ]) {
      let res: ReturnType<typeof checkImportText> | undefined;
      expect(() => (res = checkImportText(JSON.stringify(file)))).not.toThrow();
      expect(res!.ok).toBe(false);
    }
    expect(consoleCalls()).toBe(0);
  }, 30_000);

  test('D-09.39 planMerge on garbage instead of a CheckedFile, and on garbage locals, returns a PlanResult and does not throw', () => {
    for (const checked of [null, undefined, 5, 'x', [], {}, { entries: 5, places: null, sharedSettings: 'x' }, { entries: [null, 5, {}], places: [{}], sharedSettings: [{}] }]) {
      for (const locals of [null, undefined, {}, emptyLocals(), { entries: 5, places: 'x', sharedSettings: null, runningLocal: 7, counts: null }]) {
        let res: ReturnType<typeof planMerge> | undefined;
        expect(() => (res = planMerge(checked as never, locals as never, CTX))).not.toThrow();
        expect(typeof res!.ok).toBe('boolean');
      }
    }
    expect(() => planMerge(emptyLocals() as never, emptyLocals() as never, null as never)).not.toThrow();
    expect(consoleCalls()).toBe(0);
  });
});
