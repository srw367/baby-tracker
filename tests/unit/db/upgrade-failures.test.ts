// #112 part 2 (design data-model-and-storage.md 7.4.2, 7.4.4, 7.4.6; ADR 0049): full storage during an upgrade is named as
// such however it shows, any other failed upgrade is db-upgrade-failed, and each time the data stays as it was.
// Synthetic data only.
import Dexie from 'dexie';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { classifyBootError } from '../../../src/ui/boot-error';
import { failure, openApp as open, snapshot } from '../../fixtures/newer-database';
import { diapers, oldDatabase, recordKeys, watchUpgradeWrites } from '../../fixtures/old-database';

const state = vi.hoisted(() => ({ fail: undefined as (() => unknown) | undefined }));
vi.mock('../../../src/db/migrations/v003', () => ({
  migrateV3: (record: Record<string, unknown>) => {
    if (state.fail) throw state.fail();
    return { ...record, schemaVersion: 3 };
  },
}));

afterEach(() => {
  state.fail = undefined;
  vi.restoreAllMocks();
});

const full = () => new DOMException('synthetic', 'QuotaExceededError');

const CASES: { what: string; kind: string; arrange(records: number): void }[] = [
  {
    what: 'storage full as a failed write',
    kind: 'quota',
    arrange: () =>
      void watchUpgradeWrites((n) => {
        if (n === 100) throw full();
      }),
  },
  {
    what: 'storage full as a Dexie ModifyError',
    kind: 'quota',
    arrange: () => (state.fail = () => new Dexie.ModifyError('synthetic', [full()], 0, [])),
  },
  {
    what: 'storage full as an abort at commit',
    kind: 'quota',
    arrange: (records) => void watchUpgradeWrites((n) => (n === records ? (tx) => tx._abort('QuotaExceededError') : undefined)),
  },
  // With writes still queued, what Dexie meets next hides the reason; only the transaction still says it.
  {
    what: 'storage full as an abort while writes are queued',
    kind: 'quota',
    arrange: () => void watchUpgradeWrites((n) => (n === 100 ? (tx) => tx._abort('QuotaExceededError') : undefined)),
  },
  {
    what: 'storage full as an abort while the last writes are queued',
    kind: 'quota',
    arrange: (records) => void watchUpgradeWrites((n) => (n === records - 2 ? (tx) => tx._abort('QuotaExceededError') : undefined)),
  },
  {
    what: 'another reason as an abort while writes are queued',
    kind: 'db-upgrade-failed',
    arrange: () => void watchUpgradeWrites((n) => (n === 100 ? (tx) => tx._abort('UnknownError') : undefined)),
  },
  {
    what: 'an abort with no cause',
    kind: 'db-upgrade-failed',
    arrange: (records) => void watchUpgradeWrites((n) => (n === records ? (tx) => tx.abort() : undefined)),
  },
];

describe('N-07.18 an upgrade that fails', () => {
  test.each(CASES)('N-07.18 $what is $kind, and the version and every raw record are unchanged', async ({ kind, arrange }) => {
    const { factory, name } = await oldDatabase(2, { entries: diapers(250, 2) });
    const before = await snapshot(factory, name);
    arrange(recordKeys(before).length);

    const error = await failure(open(factory, name));

    expect(error, 'openDb rejects').toBeDefined();
    expect(classifyBootError(error)).toBe(kind);
    expect(await snapshot(factory, name)).toEqual(before);
  });
});
