// #12 (docs/design/export-import.md 5.3): the default limits are pinned so a change is a deliberate decision.
// Case N-10.2 (default constants). Why these numbers: data-model-and-storage.md 4.4 budgets about 1 KB per stored entry,
// so 60,000 entries is about 60 MB, inside N-10's 100 MB with room for places, settings and the app shell cache; two
// years of data (S-08, about 15,000 entries) is about 7 MB as JSON, so the 25 MiB file cap is far above real use.
import { describe, expect, test } from 'vitest';
import * as L from '../../../src/io/limits';

// D-12 reservation (same-event.md 6.2). Read through a record until PAIR_SETTINGS_MAX exists, so the type check still
// runs. ENGINEER: once it is exported, remove this cast and use L.PAIR_SETTINGS_MAX.
const pairMax = () => (L as unknown as Record<string, unknown>)['PAIR_SETTINGS_MAX'];

describe('N-10.2 the default constants (design 5.3; data-model 4.4 for the sizes)', () => {
  test('N-10.2 IMPORT_MAX_BYTES is 25 MiB', () => {
    expect(L.IMPORT_MAX_BYTES).toBe(25 * 1024 * 1024);
    expect(L.IMPORT_MAX_BYTES).toBe(26_214_400);
  });

  test('N-10.2 record caps in a file: 60,000 entries, 1,000 places, 6,000 settings, 10,000 unreadable', () => {
    expect(L.IMPORT_MAX_ENTRIES).toBe(60_000);
    expect(L.IMPORT_MAX_PLACES).toBe(1_000);
    expect(L.IMPORT_MAX_SETTINGS).toBe(6_000);
    expect(L.IMPORT_MAX_UNREADABLE).toBe(10_000);
  });

  test('N-10.2 totals on the phone after the merge: 60,000 entries, 1,000 places, 1,000 settings other than pair records, 5,000 pair records', () => {
    expect(L.TOTAL_ENTRIES_MAX).toBe(60_000);
    expect(L.TOTAL_PLACES_MAX).toBe(1_000);
    expect(L.TOTAL_SETTINGS_MAX).toBe(1_000);
    expect(pairMax()).toBe(5_000);
    expect((L.DEFAULT_LIMITS as unknown as Record<string, unknown>)['PAIR_SETTINGS_MAX']).toBe(5_000);
  });

  test('N-10.2 a phone at both setting limits still fits the file cap: 1,000 + 5,000 = IMPORT_MAX_SETTINGS', () => {
    expect(L.TOTAL_SETTINGS_MAX + (pairMax() as number)).toBe(L.IMPORT_MAX_SETTINGS);
  });

  test('N-10.2 the storage budget is N-10\'s 100 MB (decimal: 100 * 1000 * 1000)', () => {
    expect(L.STORAGE_BUDGET_BYTES).toBe(100_000_000);
  });

  test('N-10.2 the plan-time future allowance is exactly one day', () => {
    expect(L.IMPORT_FUTURE_MAX_MS).toBe(24 * 3_600_000);
    expect(L.IMPORT_FUTURE_MAX_MS).toBe(86_400_000);
  });

  test('N-10.2 at most 50 problems are listed', () => {
    expect(L.PROBLEMS_SHOWN_MAX).toBe(50);
  });

  test('N-10.2 the largest import (60,000 entries at about 1 KB each) fits N-10\'s budget with room to spare', () => {
    expect(L.TOTAL_ENTRIES_MAX * 1_000).toBeLessThan(L.STORAGE_BUDGET_BYTES);
    expect(L.IMPORT_MAX_BYTES).toBeLessThan(L.STORAGE_BUDGET_BYTES);
  });
});
