// #13 N-10.3 (analysis): two years of synthetic data stays far under the 100 MB budget (N-10) and its JSON backup can
// still be imported (IMPORT_MAX_BYTES). Synthetic data only; deterministic (seeded).
import { describe, expect, test } from 'vitest';
import { buildExport } from '../../../src/io/export-json';
import { IMPORT_MAX_BYTES, STORAGE_BUDGET_BYTES } from '../../../src/io/limits';
import { generateSynthetic } from '../../support/synthetic-data';

const END = Date.UTC(2027, 0, 16, 3, 0); // 10:00 PM EST, 15 Jan 2027
// IndexedDB overhead factor 3x: WebKit stores each record structured-cloned (about the JSON size or a little more), plus
// four indexes (id, start, [kind+start], running, dirty) of 16-36 bytes per key and SQLite page/B-tree slack. Real
// overhead is about 1.5-2x; 3x is a deliberately pessimistic allowance.
const OVERHEAD = 3;

describe('N-10.3 two years of data against the storage budget (analysis)', () => {
  const data = generateSynthetic(END);
  const { file, counts } = buildExport({ entries: data.entries, places: data.places, sharedSettings: data.sharedSettings }, { now: END, deviceId: data.entries[0]!.createdBy, appVersion: '0.0.0' });
  const json = JSON.stringify(file);
  const bytes = Buffer.byteLength(json, 'utf8');

  test('N-10.3 the generator makes about 15,000 valid entries (none unreadable in the export)', () => {
    expect(data.entries.length).toBeGreaterThan(14_000);
    expect(data.entries.length).toBeLessThan(17_000);
    expect(counts.unreadable).toBe(0);
    for (const kind of ['medicine', 'temperature']) expect(data.entries.filter((e) => e.kind === kind).length, kind).toBeGreaterThan(200);
    expect(file.entries.length).toBe(data.entries.length);
  });

  test('N-10.3 the JSON of 2 years is well under the budget even at 3x IndexedDB overhead', () => {
    // Measured: see the run log in the PR (about 8 MB for about 15,700 entries, roughly 500 B per entry).
    console.log(`N-10.3 entries=${data.entries.length} json_bytes=${bytes} x${OVERHEAD}=${bytes * OVERHEAD}`);
    expect(bytes * OVERHEAD).toBeLessThan(STORAGE_BUDGET_BYTES / 2);
  });

  test('N-10.3 the JSON backup of 2 years is under IMPORT_MAX_BYTES (25 MiB), so it can be imported', () => {
    expect(bytes).toBeLessThan(IMPORT_MAX_BYTES);
  });
});
