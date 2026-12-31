// D-13 (issue #306): pulling down at the top of Home, Timeline or Stats syncs with the home server. The gesture's pure
// part and the words. The browser side is in tests/home-app/pull-to-sync.spec.ts.
//
// INTERFACE the engineer follows:
//  src/ui/components/pull-to-sync.ts (importable without a DOM: nothing touches window or document at import)
//    export const PULL_MARK_PX = 72;
//    export type PullPhase = 'idle' | 'pull' | 'ready' | 'go';
//    export interface PullTouch { identifier: number; clientX: number; clientY: number }   // a DOM Touch fits
//    export function createPullGesture(): {
//      start(touches: readonly PullTouch[], atTop: boolean): PullPhase;  // every finger now down (e.touches)
//      move(touches: readonly PullTouch[]): PullPhase;
//      end(): PullPhase;     // 'go' once when let go while 'ready', else 'idle'; the gesture is then over
//      cancel(): PullPhase;  // 'idle'
//    }
//    'idle': no line. 'pull': "Pull down to sync". 'ready': "Let go to sync". 'go': call syncNow once.
//    The thin part for the page (suggested: mountPullToSync(...): () => void, in the same file) is reached only from
//    src/ui/server/parts.ts, so that the Pages build has none of it. It listens to touchstart, touchmove, touchend and
//    touchcancel, all passive, and draws the line as an element with class "pull-line".
//  src/ui/view/sync-vm.ts
//    export const PULL_TEXT = { pull: 'Pull down to sync', ready: 'Let go to sync', syncing: 'Syncing\u2026' };
//    The result's words are headerLine(status, clock), as on Home.
//
// The mark: 72 px of finger travel downwards counts as reached. 71 does not.
import { describe, expect, test } from 'vitest';
import { createPullGesture, PULL_MARK_PX } from '../../../src/ui/components/pull-to-sync';
import * as syncVm from '../../../src/ui/view/sync-vm';
import type { SyncStatus } from '../../../src/sync/engine';

const at = (x: number, y: number, identifier = 1) => ({ identifier, clientX: x, clientY: y });
/** A finger put down at (100, 200) on a page at its top. */
function pulled() {
  const g = createPullGesture();
  expect(g.start([at(100, 200)], true)).toBe('idle'); // nothing to say before it moves
  return g;
}
const move = (g: ReturnType<typeof createPullGesture>, dy: number, dx = 0) => g.move([at(100 + dx, 200 + dy)]);

describe('D-13 the pull gesture', () => {
  test('D-13.1 past the mark, letting go says go exactly once', () => {
    const g = pulled();
    expect(move(g, 20)).toBe('pull');
    expect(move(g, 50)).toBe('pull');
    expect(move(g, 90)).toBe('ready');
    expect(move(g, 200)).toBe('ready');
    expect(g.end()).toBe('go');
    expect(g.end()).toBe('idle');
  });

  test('D-13.2 let go before the mark: nothing', () => {
    const g = pulled();
    expect(move(g, 60)).toBe('pull');
    expect(g.end()).toBe('idle');
  });

  test('D-13.3 the mark is 72 px of finger travel: 71 is not there, 72 is', () => {
    expect(PULL_MARK_PX).toBe(72);
    const g = pulled();
    expect(move(g, 71)).toBe('pull');
    expect(move(g, 72)).toBe('ready');
  });

  test('D-13.4 moving back up past the mark takes it back; to the start, the line goes', () => {
    const g = pulled();
    expect(move(g, 100)).toBe('ready');
    expect(move(g, 40)).toBe('pull');
    expect(g.end()).toBe('idle');

    const h = pulled();
    move(h, 100);
    expect(move(h, 0)).toBe('idle');
    expect(move(h, -30)).toBe('idle');
    expect(h.end()).toBe('idle');
  });

  test('D-13.5 a second finger ends it, also when it is lifted again', () => {
    const g = pulled();
    expect(move(g, 100)).toBe('ready');
    expect(g.start([at(100, 300), at(200, 300, 2)], true)).toBe('idle');
    expect(move(g, 150)).toBe('idle');
    expect(g.end()).toBe('idle');

    const h = pulled();
    move(h, 100);
    expect(h.move([at(100, 300), at(200, 300, 2)])).toBe('idle');
    expect(move(h, 120)).toBe('idle');
    expect(h.end()).toBe('idle');
  });

  test('D-13.5 two fingers from the start are no pull', () => {
    const g = createPullGesture();
    expect(g.start([at(100, 200), at(200, 200, 2)], true)).toBe('idle');
    expect(g.move([at(100, 300), at(200, 300, 2)])).toBe('idle');
    expect(g.end()).toBe('idle');
  });

  test('D-13.6 touchcancel ends it', () => {
    const g = pulled();
    expect(move(g, 100)).toBe('ready');
    expect(g.cancel()).toBe('idle');
    expect(move(g, 150)).toBe('idle');
    expect(g.end()).toBe('idle');
  });

  test('D-13.7 a pull that starts further down the page never counts', () => {
    const g = createPullGesture();
    g.start([at(100, 200)], false);
    for (const dy of [20, 100, 600]) expect(move(g, dy)).toBe('idle');
    expect(g.end()).toBe('idle');
  });

  test('D-13.8 more down than sideways: a sideways swipe is no pull', () => {
    for (const dx of [80, -80]) {
      const g = pulled();
      expect(move(g, 75, dx)).toBe('idle');
      expect(g.end()).toBe('idle');
    }
    const g = pulled();
    expect(move(g, 100, 30)).toBe('ready');
    expect(g.end()).toBe('go');
  });

  test('D-13.9 a finger that goes up, or does not move, is no pull', () => {
    const up = pulled();
    expect(move(up, -90)).toBe('idle');
    expect(up.end()).toBe('idle');
    expect(pulled().end()).toBe('idle'); // a tap
  });

  test('D-13.10 moves and ends without a start are nothing, and the next pull starts fresh', () => {
    const g = createPullGesture();
    expect(move(g, 100)).toBe('idle');
    expect(g.end()).toBe('idle');
    expect(g.cancel()).toBe('idle');
    g.start([at(100, 200)], false);
    g.end();
    g.start([at(100, 500)], true); // measured from its own start
    expect(g.move([at(100, 560)])).toBe('pull');
    expect(g.move([at(100, 580)])).toBe('ready');
    expect(g.end()).toBe('go');
  });
});

describe('D-13 the words', () => {
  test('D-13.11 pull, let go, syncing', () => {
    expect((syncVm as { PULL_TEXT?: unknown }).PULL_TEXT).toEqual({
      pull: 'Pull down to sync',
      ready: 'Let go to sync',
      syncing: 'Syncing\u2026',
    });
  });
});

describe('D-13 the result of a pull', () => {
  const NOW_T = Date.UTC(2026, 0, 16, 3, 0); // 10:00 PM on Jan 15 in Eastern time
  const clock = { now: NOW_T, homeZone: 'America/New_York' };
  const status = (over: Partial<SyncStatus> = {}): SyncStatus => ({
    connected: true,
    problem: null,
    lastSyncAt: NOW_T,
    waiting: 0,
    refused: [],
    damaged: 0,
    clockFastMs: null,
    backupAt: null,
    mismatch: null,
    ...over,
  });
  const text = (s: SyncStatus, through: boolean) =>
    (syncVm as unknown as { pullResultText(s: SyncStatus, through: boolean, c: typeof clock): string | null }).pullResultText(s, through, clock);

  test("D-13.46 a sync that happened has the header line's words", () => {
    expect(text(status(), true)).toBe('Synced just now');
  });

  test('D-13.47 a sync that did not happen never reads as the one before it', () => {
    expect(text(status(), false)).toBe('Not synced since 10:00 PM');
    expect(text(status({ waiting: 2 }), false)).toBe('Not synced since 10:00 PM \u00b7 2 waiting');
    expect(text(status({ lastSyncAt: null }), false)).toBe('Not synced yet');
  });

  test('D-13.48 a problem keeps its own words, and a phone that is not connected says nothing new', () => {
    expect(text(status({ problem: 'bad-reply' }), false)).toBe('Sync problem (bad-reply)');
    expect(text(status({ connected: false, problem: 'not-connected' }), false)).toBe('This phone is not connected to the home server.');
    expect(text(status({ connected: false }), false)).toBeNull();
  });
});
