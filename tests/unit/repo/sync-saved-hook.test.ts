// sync-and-server.md section 3.1: a saved change is what makes the engine send. onUnsentWrite tells it, for every
// write of a row as unsent, whoever wrote it, and not for what a sync stores as sent. Made-up data only.
import { describe, expect, test, vi } from 'vitest';
import { onUnsentWrite } from '../../../src/repo/sync';
import { fDiaper } from '../../fixtures/export-builders';
import { R, connectedPhone, prepare, pull, reply } from '../../fixtures/sync';

async function hooked() {
  const h = await connectedPhone();
  const changed = vi.fn();
  onUnsentWrite(h.db, changed);
  return { h, changed };
}

describe('D-02 SYNC-01 the app hears of each unsent write', () => {
  test('D-02 logging, editing, deleting and saving a setting', async () => {
    const { h, changed } = await hooked();
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    expect(changed).toHaveBeenCalled();
    for (const write of [
      () => h.entries.update(entry.id, { comment: 'x' }),
      () => h.entries.softDelete(entry.id),
      () => h.settings.setHomeZone('America/Chicago'),
    ]) {
      changed.mockClear();
      await write();
      expect(changed).toHaveBeenCalled();
    }
  });

  test('D-02 the entry is stored as ever', async () => {
    const { h } = await hooked();
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    expect(await h.db.entries.get(entry.id)).toMatchObject({ dirty: 1, localSeq: 1 });
  });

  test('D-02 what a sync stores as sent or fetched is not one', async () => {
    const { h, changed } = await hooked();
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    const sent = await prepare(h);
    changed.mockClear();
    await h.sync.apply(sent, reply(sent));
    await pull(h, [{ rev: R(2), record: fDiaper(1) }]);
    expect(changed).not.toHaveBeenCalled();
  });
});
