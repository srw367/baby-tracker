// #12 (docs/design/export-import.md 5.4): src/domain/rebuild.ts, the pure module shared by the repository and the
// importer. Cases D-09.29 (rebuild move) and P-09.S19 (unknown keys dropped, no prototype pollution, own properties only).
import { describe, expect, test } from 'vitest';
import { cleanDetails, own, rebuildEntry, rebuildPlace, rebuildSetting } from '../../../src/domain/rebuild';
import { eid, fBottle, fBreast, fDiaper, fHome, fSetting, fSleep, NY, S0, MIN, CHI } from '../../fixtures/export-builders';

const ENTRY_KEYS = [
  'id', 'kind', 'schemaVersion', 'createdBy', 'createdAt', 'updatedAt', 'rev', 'deleted',
  'start', 'startZone', 'end', 'endZone', 'running', 'location', 'comment', 'details',
];
const asRec = (v: unknown) => v as Record<string, unknown>;
/** JSON.parse makes "__proto__" an OWN property, as a hostile file would. */
const hostile = (json: string) => JSON.parse(json) as Record<string, unknown>;

describe('P-09.S19 own() reads own properties only', () => {
  test('P-09.S19 own returns an own property and undefined for an inherited one', () => {
    expect(own({ a: 1 }, 'a')).toBe(1);
    expect(own(Object.create({ a: 1 }), 'a')).toBeUndefined();
    expect(own({}, 'toString')).toBeUndefined();
    expect(own({}, 'constructor')).toBeUndefined();
  });
  test.each([null, undefined, 5, 'abc', true])('P-09.S19 own of %j (not an object) is undefined', (v) => {
    expect(own(v, 'length')).toBeUndefined();
    expect(own(v, 'a')).toBeUndefined();
  });
});

describe('D-09.29 rebuildEntry: the fixed field list, in canonical order', () => {
  test.each([
    ['diaper', fDiaper(1)],
    ['sleep', fSleep(2)],
    ['bottle', fBottle(3)],
    ['breast feed', fBreast(4)],
  ])('D-09.29 a valid %s rebuilds to an equal object with exactly the 16 keys in canonical order', (_n, rec) => {
    const out = asRec(rebuildEntry({ ...rec, dirty: 1, localSeq: 9 }));
    expect(Object.keys(out)).toEqual(ENTRY_KEYS);
    expect(out).toEqual(rec);
  });

  test('D-09.29 unknown keys at the top level, in details, location, amount and segments are dropped', () => {
    const rec = fBreast(1) as Record<string, any>;
    const dirty = {
      ...rec,
      extraTop: 1,
      location: { ...rec.location, extraLoc: 1 },
      details: {
        ...rec.details,
        extraDetails: 1,
        segments: rec.details.segments.map((s: object) => ({ ...s, extraSeg: 1 })),
      },
    };
    const out = asRec(rebuildEntry(dirty));
    expect(out).toEqual(rec);
    expect(Object.keys(out)).not.toContain('extraTop');
    expect(Object.keys(asRec(out.location))).toEqual(['placeId', 'name']);
    expect(Object.keys(asRec(out.details))).toEqual(['method', 'segments']);
    for (const s of asRec(out.details).segments as object[]) {
      expect(Object.keys(s)).toEqual(['side', 'start', 'startZone', 'end', 'endZone']);
    }

    const bottle = fBottle(2) as Record<string, any>;
    const b = asRec(rebuildEntry({ ...bottle, details: { ...bottle.details, extra: 1, amount: { value: 4, unit: 'oz', extra: 1 } } }));
    expect(asRec(asRec(b.details).amount)).toEqual({ value: 4, unit: 'oz' });
    expect(Object.keys(asRec(b.details))).toEqual(['method', 'milk', 'amount']);
  });

  test('D-09.29 a missing field stays undefined: no defaults are filled (sleep rating, segment endZone, comment)', () => {
    const { rating: _r, ...noRating } = asRec(asRec(fSleep(1)).details);
    expect(asRec(asRec(rebuildEntry({ ...fSleep(1), details: noRating })).details).rating).toBeUndefined();

    const feed = fBreast(2) as Record<string, any>;
    const segs = feed.details.segments.map((s: Record<string, unknown>, i: number) => {
      if (i !== 1) return s;
      const { endZone: _z, ...rest } = s;
      return rest;
    });
    const out = asRec(rebuildEntry({ ...feed, details: { method: 'breast', segments: segs } }));
    expect(asRec((asRec(out.details).segments as unknown[])[1]).endZone).toBeUndefined();

    const { comment: _c, ...noComment } = fDiaper(3) as Record<string, unknown>;
    expect(asRec(rebuildEntry(noComment)).comment).toBeUndefined();
  });

  test('D-09.29 nothing is normalised: an un-normalised comment and name are passed on as they are', () => {
    const out = asRec(rebuildEntry({ ...fDiaper(1), comment: '  hi  ', location: { placeId: null, name: ' Park ' } }));
    expect(out.comment).toBe('  hi  ');
    expect(asRec(out.location).name).toBe(' Park ');
  });

  test('D-09.29 a value that is not an object where one is expected is passed through for validation', () => {
    expect(asRec(rebuildEntry({ ...fDiaper(1), details: 'x' })).details).toBe('x');
    expect(asRec(rebuildEntry({ ...fDiaper(1), location: null })).location).toBeNull();
    expect(asRec(rebuildEntry({ ...fBottle(1), details: { method: 'bottle', milk: 'formula', amount: 7 } })).details).toEqual({
      method: 'bottle',
      milk: 'formula',
      amount: 7,
    });
  });

  test('D-09.29 breast segments that are not an array are passed through; a segment that is not an object is passed through', () => {
    const notArray = asRec(rebuildEntry({ ...fBreast(1), details: { method: 'breast', segments: { 0: 'x' } } }));
    expect(asRec(notArray.details).segments).toEqual({ 0: 'x' });
    const str = asRec(rebuildEntry({ ...fBreast(1), details: { method: 'breast', segments: ['left'] } }));
    expect(asRec(str.details).segments).toEqual(['left']);
  });

  test.each([null, undefined, 5, 'x', true, []])('D-09.29 rebuildEntry(%j) does not throw', (raw) => {
    expect(() => rebuildEntry(raw)).not.toThrow();
  });
});

describe('P-09.S19 rebuild reads own properties at every level and never touches prototypes', () => {
  test('P-09.S19 an inherited property is not read as data (top level, details, location, segment)', () => {
    const proto = { id: eid(1), kind: 'diaper', start: 1, comment: 'inherited' };
    const out = asRec(rebuildEntry(Object.create(proto)));
    expect(out.id).toBeUndefined();
    expect(out.kind).toBeUndefined();
    expect(out.comment).toBeUndefined();

    const inheritedDetails = Object.create({ type: 'wet' });
    expect(asRec(asRec(rebuildEntry({ ...fDiaper(1), details: inheritedDetails })).details).type).toBeUndefined();

    const inheritedLoc = Object.create({ placeId: 'home', name: 'Home' });
    expect(asRec(asRec(rebuildEntry({ ...fDiaper(1), location: inheritedLoc })).location).name).toBeUndefined();

    const inheritedSeg = Object.create({ side: 'left', start: S0, startZone: NY, end: S0 + MIN, endZone: NY });
    const out2 = asRec(rebuildEntry({ ...fBreast(1), details: { method: 'breast', segments: [inheritedSeg] } }));
    expect(asRec((asRec(out2.details).segments as unknown[])[0]).side).toBeUndefined();
  });

  test('P-09.S19 __proto__, constructor and prototype keys are never copied (entry, details, location, segment, amount)', () => {
    const base = fBreast(1) as Record<string, any>;
    const bad = '"__proto__":{"polluted":true},"constructor":{"polluted":true},"prototype":{"polluted":true}';
    const seg = hostile(`{"side":"left","start":${S0},"startZone":"${NY}","end":${S0 + MIN},"endZone":"${NY}",${bad}}`);
    const rec = hostile(
      `{${bad},"id":"${eid(1)}"}`,
    );
    const details = hostile(`{"method":"breast",${bad}}`);
    details.segments = [seg];
    const location = hostile(`{"placeId":"home","name":"Home",${bad}}`);
    const out = asRec(rebuildEntry({ ...base, ...rec, details, location }));
    const everyLevel = [out, asRec(out.details), asRec(out.location), (asRec(out.details).segments as object[])[0]!];
    for (const o of everyLevel) {
      for (const k of ['__proto__', 'constructor', 'prototype']) {
        expect(Object.hasOwn(o, k), k).toBe(false);
      }
      expect(Object.getPrototypeOf(o)).toBe(Object.prototype);
    }
    const bottle = hostile(`{"method":"bottle","milk":"formula","amount":{"value":4,"unit":"oz",${bad}}}`);
    const b = asRec(rebuildEntry({ ...fBottle(2), details: bottle }));
    expect(Object.hasOwn(asRec(asRec(b.details).amount), '__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  test('P-09.S19 place and setting rebuilds also ignore __proto__, constructor and prototype and inherited values', () => {
    const bad = '"__proto__":{"polluted":true},"constructor":1,"prototype":2';
    const p = asRec(rebuildPlace({ ...fHome(), ...hostile(`{${bad}}`) }));
    for (const k of ['__proto__', 'constructor', 'prototype']) expect(Object.hasOwn(p, k)).toBe(false);
    const s = asRec(rebuildSetting({ ...fSetting('homeZone', NY), ...hostile(`{${bad}}`) }));
    for (const k of ['__proto__', 'constructor', 'prototype']) expect(Object.hasOwn(s, k)).toBe(false);
    expect(asRec(rebuildPlace(Object.create({ id: 'home', name: 'Home' }))).id).toBeUndefined();
    expect(asRec(rebuildSetting(Object.create({ key: 'homeZone', value: NY }))).key).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('D-09.29 rebuildPlace and rebuildSetting', () => {
  test('D-09.29 a place rebuilds to id, name, schemaVersion, createdBy, createdAt, updatedAt, rev, deleted; dirty, localSeq and extras are dropped', () => {
    const out = asRec(rebuildPlace({ ...fHome(), dirty: 1, localSeq: 3, extra: 'x' }));
    expect(Object.keys(out)).toEqual(['id', 'name', 'schemaVersion', 'createdBy', 'createdAt', 'updatedAt', 'rev', 'deleted']);
    expect(out).toEqual(fHome());
  });

  test('D-09.29 a setting rebuilds to key, value, schemaVersion, updatedAt, rev', () => {
    const out = asRec(rebuildSetting({ ...fSetting('homeZone', CHI), dirty: 1, localSeq: 3, extra: 'x' }));
    expect(Object.keys(out)).toEqual(['key', 'value', 'schemaVersion', 'updatedAt', 'rev']);
    expect(out).toEqual(fSetting('homeZone', CHI));
  });

  test('D-09.29 a tempLocation value is rebuilt to { placeId, name }; null stays null; a parent name stays as is', () => {
    const t = asRec(rebuildSetting(fSetting('tempLocation', { placeId: null, name: 'Park', extra: 1 })));
    expect(t.value).toEqual({ placeId: null, name: 'Park' });
    expect(Object.keys(asRec(t.value))).toEqual(['placeId', 'name']);
    expect(asRec(rebuildSetting(fSetting('tempLocation', null))).value).toBeNull();
    expect(asRec(rebuildSetting(fSetting(`parentName:${eid(5)}`, 'Mom'))).value).toBe('Mom');
    const inherited = asRec(rebuildSetting(fSetting('tempLocation', Object.create({ placeId: null, name: 'Park' }))));
    expect(asRec(inherited.value).name).toBeUndefined();
  });
});

describe('D-09.29 cleanDetails (moved from repo/entries.ts and extended)', () => {
  test('D-09.29 diaper, sleep and bottle keep the per-kind keys and drop the rest', () => {
    expect(cleanDetails('diaper', { type: 'wet', x: 1 })).toEqual({ type: 'wet' });
    expect(cleanDetails('sleep', { type: 'nap', rating: 3, settleMinutes: 10, x: 1 })).toEqual({ type: 'nap', rating: 3, settleMinutes: 10 });
    expect(cleanDetails('feed', { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz', x: 1 }, x: 1 })).toEqual({
      method: 'bottle',
      milk: 'formula',
      amount: { value: 4, unit: 'oz' },
    });
  });

  test('D-09.29 the new breast branch rebuilds { method, segments } and drops an unknown key in details and in a segment', () => {
    const out = cleanDetails('feed', {
      method: 'breast',
      extra: 1,
      segments: [{ side: 'left', start: S0, startZone: NY, end: S0 + MIN, endZone: NY, extra: 1 }],
    });
    expect(out).toEqual({ method: 'breast', segments: [{ side: 'left', start: S0, startZone: NY, end: S0 + MIN, endZone: NY }] });
    expect(Object.keys(asRec(out))).toEqual(['method', 'segments']);
  });

  test('D-09.29 the new breast branch does not fill a missing zone (that stays completeSegments in the repository)', () => {
    const out = asRec(cleanDetails('feed', { method: 'breast', segments: [{ side: 'left', start: S0, end: S0 + MIN }] }));
    const seg = (out.segments as Record<string, unknown>[])[0]!;
    expect(seg.startZone).toBeUndefined();
    expect(seg.endZone).toBeUndefined();
  });

  test('D-09.29 unrecognised shapes pass through for validation: a string, null, an unknown method, an unknown kind', () => {
    expect(cleanDetails('diaper', 'x')).toBe('x');
    expect(cleanDetails('diaper', null)).toBeNull();
    const odd = { method: 'pump', x: 1 };
    expect(cleanDetails('feed', odd)).toEqual(odd);
    const other = { a: 1 };
    expect(cleanDetails('bath', other)).toEqual(other);
  });

  test('P-09.S19 cleanDetails reads own properties only', () => {
    expect(asRec(cleanDetails('diaper', Object.create({ type: 'wet' }))).type).toBeUndefined();
    expect(asRec(cleanDetails('sleep', Object.create({ type: 'nap' }))).type).toBeUndefined();
  });
});
