// Two running timers of one kind (ADR 0076, sync-and-server.md section 4.2): each phone started one while apart, and a
// sync or an import brought the other. The parent can switch, stop and undo each; starting one more stays refused.
import { describe, expect, test } from 'vitest';
import type { Entry } from '../../../src/domain/types';
import { MIN, NOW, OTHER_DEVICE_ID } from '../../fixtures/builders';
import { openHarness, type Harness } from '../../fixtures/harness';

const OTHER = '33333333-3333-4333-8333-333333333333';
/** The other phone's copy of this running timer, as a sync writes it. */
async function fromOtherPhone(h: Harness, e: Entry): Promise<void> {
  const row = (await h.db.entries.get(e.id))!;
  await h.db.entries.add({ ...row, id: OTHER, createdBy: OTHER_DEVICE_ID });
}
const running = async (h: Harness) => (await h.entries.listRunning()).map((e) => e.id).sort();

describe('F-04 two running timers of one kind', () => {
  test('F-04 N-09 one is switched and stopped, and each Undo works while the other runs', async () => {
    const h = await openHarness({ now: NOW });
    const mine = (await h.entries.startBreastFeed('left')).entry;
    await fromOtherPhone(h, mine);
    h.clock.advance(MIN);
    const switched = await h.entries.switchSide(mine.id);
    await h.entries.undoLast(switched.undo);
    h.clock.advance(MIN);
    const stopped = await h.entries.stopTimer(mine.id);
    expect(await running(h)).toEqual([OTHER]);
    await h.entries.undoLast(stopped.undo);
    expect(await running(h)).toEqual([mine.id, OTHER].sort());
    await expect(h.entries.startBreastFeed('right')).rejects.toMatchObject({ reason: 'timer-running' });
  });

  test('F-04 N-09 a timer started after the Stop still refuses its Undo, also beside an older one', async () => {
    const h = await openHarness({ now: NOW });
    const mine = (await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null })).entry;
    await fromOtherPhone(h, mine);
    const stopped = await h.entries.stopTimer(mine.id);
    const row = (await h.db.entries.get(OTHER))!;
    await h.db.entries.add({ ...row, id: '44444444-4444-4444-8444-444444444444' }); // arrives by a sync afterwards
    await expect(h.entries.undoLast(stopped.undo)).rejects.toMatchObject({ reason: 'timer-running' });
  });
});

