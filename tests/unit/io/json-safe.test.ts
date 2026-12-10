// #12 (docs/design/export-import.md 2.3): toJsonSafe makes a JSON-safe copy of a stored record that the phone cannot
// read, for the `unreadable` list of an export. Part of D-09.12. It never throws.
import { describe, expect, test } from 'vitest';
import { toJsonSafe } from '../../../src/io/json-safe';

const safe = (v: unknown) => toJsonSafe(v) as any;

describe('D-09.12 toJsonSafe copies what JSON can hold', () => {
  test('D-09.12 plain objects, arrays, strings, booleans, null and finite numbers are copied as they are', () => {
    const v = { a: 1, b: 'x', c: true, d: null, e: [1, 'y', { f: 2 }], g: { h: { i: 0.5 } } };
    expect(safe(v)).toEqual(v);
    expect(safe(v)).not.toBe(v); // a copy, not the same object
  });

  test('D-09.12 a number that is not finite becomes null', () => {
    expect(safe({ a: NaN, b: Infinity, c: -Infinity })).toEqual({ a: null, b: null, c: null });
  });

  test('D-09.12 a Date becomes its epoch ms; an invalid Date becomes null', () => {
    expect(safe({ d: new Date(1_800_000_000_000) })).toEqual({ d: 1_800_000_000_000 });
    expect(safe({ d: new Date('nope') })).toEqual({ d: null });
  });

  test.each([
    ['a BigInt', () => 10n],
    ['a Map', () => new Map([[1, 2]])],
    ['a Set', () => new Set([1])],
    ['a Blob', () => new Blob(['x'])],
    ['an ArrayBuffer', () => new ArrayBuffer(4)],
    ['a Uint8Array', () => new Uint8Array(4)],
    ['a Float64Array', () => new Float64Array(2)],
  ])('D-09.12 %s becomes "[unsupported]"', (_n, make) => {
    expect(safe({ v: make() })).toEqual({ v: '[unsupported]' });
  });

  test('D-09.12 a cycle becomes "[cycle]" and the rest of the object is kept', () => {
    const a: Record<string, unknown> = { keep: 1 };
    a.self = a;
    expect(safe(a)).toEqual({ keep: 1, self: '[cycle]' });
    const arr: unknown[] = [1];
    arr.push(arr);
    expect(safe(arr)).toEqual([1, '[cycle]']);
  });

  test('D-09.12 the same object used twice (not a cycle) is copied both times', () => {
    const shared = { x: 1 };
    expect(safe({ a: shared, b: shared })).toEqual({ a: { x: 1 }, b: { x: 1 } });
  });

  test('D-09.12 only own enumerable properties are copied', () => {
    const o = Object.create({ inherited: 1 });
    o.own = 2;
    Object.defineProperty(o, 'hidden', { value: 3, enumerable: false });
    expect(safe(o)).toEqual({ own: 2 });
  });
});

describe('D-09.12 toJsonSafe limits: depth 16, 200 keys per object, 1,000 items per array', () => {
  const nest = (depth: number): unknown => {
    let v: unknown = 'leaf';
    for (let i = 0; i < depth; i++) v = { v };
    return v;
  };
  const depthOf = (v: any): number => (typeof v === 'object' && v !== null ? 1 + depthOf(v.v) : 0);

  test('D-09.12 nesting beyond depth 16 becomes "[truncated]"; shallow nesting is kept whole', () => {
    expect(JSON.stringify(safe(nest(10)))).toContain('leaf');
    const out = safe(nest(40));
    expect(JSON.stringify(out)).toContain('[truncated]');
    expect(JSON.stringify(out)).not.toContain('leaf');
    expect(depthOf(out)).toBeLessThanOrEqual(17);
  });

  test('D-09.12 a 200,000-deep array does not overflow the stack and ends in "[truncated]"', () => {
    let v: unknown[] = [];
    const root = v;
    for (let i = 0; i < 200_000; i++) {
      const next: unknown[] = [];
      v.push(next);
      v = next;
    }
    expect(() => toJsonSafe(root)).not.toThrow();
    expect(JSON.stringify(safe(root))).toContain('[truncated]');
  });

  test('D-09.12 an array of 1,000 items is kept; 1,001 items becomes "[truncated]"', () => {
    expect(safe(Array.from({ length: 1000 }, (_, i) => i))).toHaveLength(1000);
    expect(safe({ a: Array.from({ length: 1001 }, (_, i) => i) })).toEqual({ a: '[truncated]' });
  });

  test('D-09.12 an array of 5,000 items becomes "[truncated]"', () => {
    expect(safe({ items: Array.from({ length: 5000 }, () => 0) })).toEqual({ items: '[truncated]' });
  });

  test('D-09.12 an object with 200 keys is kept; 201 keys becomes "[truncated]"', () => {
    const make = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(safe(make(200)))).toHaveLength(200);
    expect(safe({ o: make(201) })).toEqual({ o: '[truncated]' });
  });
});

describe('D-09.12 toJsonSafe never throws and its output survives JSON', () => {
  test('D-09.12 a throwing getter, a revoked proxy and a symbol do not throw', () => {
    const getter = {
      get boom(): number {
        throw new Error('boom');
      },
      ok: 1,
    };
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(() => toJsonSafe(getter)).not.toThrow();
    expect(() => toJsonSafe(proxy)).not.toThrow();
    expect(() => toJsonSafe({ s: Symbol('x') })).not.toThrow();
    expect(() => toJsonSafe(undefined)).not.toThrow();
    expect(() => toJsonSafe(() => 1)).not.toThrow();
  });

  test('D-09.12 the result of a mixed record is stable through JSON.stringify and JSON.parse', () => {
    const a: Record<string, unknown> = { n: NaN, d: new Date(1_800_000_000_000), big: 5n, m: new Map(), deep: [[[[1]]]] };
    a.self = a;
    const out = toJsonSafe(a);
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
  });

  test('P-09.S19 a record with an own "__proto__" key does not pollute and the copy keeps the Object prototype', () => {
    const rec = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"polluted":true},"a":1}') as unknown;
    const out = toJsonSafe(rec) as Record<string, unknown>;
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(out.a).toBe(1);
  });
});
