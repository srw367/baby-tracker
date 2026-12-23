// #112 part 1 (design data-model-and-storage.md 7.4.2 "Every write is a counted transaction"): reloads wait for db.writes,
// which counts rw transactions only. The units setting and the last-export time must be among them. Synthetic data only.
import { describe, expect, onTestFinished, test } from 'vitest';
import { createBackupRepository } from '../../../src/repo/backup';
import { rawDump } from '../../fixtures/backup-harness';
import { NOW } from '../../fixtures/builders';
import { openHarness, type Harness } from '../../fixtures/harness';
import { drain, hold, track, until } from '../../fixtures/second-context';

const WRITES = [
  { what: 'setUnits', row: { key: 'units', value: 'metric' }, write: (h: Harness) => h.settings.setUnits('metric') },
  { what: 'setLastExportAt', row: { key: 'lastExportAt', value: NOW }, write: (h: Harness) => createBackupRepository(h.db, h.deps).setLastExportAt(NOW) },
];

describe('N-07.40 every write is a counted transaction', () => {
  test.each(WRITES)('N-07.40 $what counts in db.writes.pending() until it settles, and whenIdle() waits for it', async ({ row, write }) => {
    const h = await openHarness();
    onTestFinished(() => h.db.close());
    const before = await rawDump(h.factory, h.name);
    const lock = await hold(h.factory, h.name, ['deviceMeta'], 'readonly');

    const writing = track(write(h));
    await drain();
    expect(writing.state).toBe('pending');
    expect(h.db.writes.pending()).toBe(1);
    const idle = track(h.db.writes.whenIdle());
    await drain();
    expect(idle.state, 'a reload would still be waiting').toBe('pending');

    await lock.release();
    await until(() => writing.state !== 'pending' && idle.state !== 'pending', 'the write lands');

    expect([writing.state, idle.state]).toEqual(['resolved', 'resolved']);
    expect(h.db.writes.pending()).toBe(0);
    const after = await rawDump(h.factory, h.name);
    expect(after.deviceMeta).toContainEqual(row);
    expect(after.deviceMeta).toEqual(expect.arrayContaining(before.deviceMeta));
    expect([after.entries, after.places, after.sharedSettings]).toEqual([before.entries, before.places, before.sharedSettings]);
  });
});
