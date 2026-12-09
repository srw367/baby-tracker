// #24 item 6 (ADR 0022, design 3.6): Clear -> Remove that place -> Undo within 6 s must keep Home,
// and a failed Undo must show an error toast instead of being swallowed.
// clearTempDefault(ctx, previous) is the existing entry point in src/ui/temp-default.ts; the test drives the
// Undo action it hands to the toast. Real repositories (fake-indexeddb); only the toast is a stub.
import { describe, expect, test, vi } from 'vitest';
import type { ToastInput } from '../../../src/ui/context';
import { clearTempDefault } from '../../../src/ui/temp-default';
import { openHarness } from '../../fixtures/harness';

function stubToast() {
  const shown: ToastInput[] = [];
  return { shown, toast: { show: (t: ToastInput) => void shown.push(t) } };
}
const text = (t: ToastInput) => t.parts.map((p) => (typeof p === 'string' ? p : p.user)).join('');
const undoOf = (t: ToastInput) => t.action!;
const settle = () => new Promise((r) => setTimeout(r, 20));

describe('F-19.10 Undo of Clear re-checks the place (ADR 0022)', () => {
  test('F-19.10 Clear then Undo restores the temporary default (place still exists)', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('Grandma');
    const prev = { placeId: p.id, name: 'Grandma' };
    await h.settings.setTempLocation(prev);
    const { shown, toast } = stubToast();
    await clearTempDefault({ settings: h.settings, toast }, prev);
    expect(await h.settings.getTempLocation()).toBeNull();
    expect(undoOf(shown[0]!).label).toBe('Undo');
    undoOf(shown[0]!).run();
    await vi.waitFor(async () => expect(await h.settings.getTempLocation()).toEqual(prev));
  });

  test('F-19.10 Clear, remove the place, then Undo keeps Home (no default pointing at a removed place)', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('Grandma');
    const prev = { placeId: p.id, name: 'Grandma' };
    await h.settings.setTempLocation(prev);
    const { shown, toast } = stubToast();
    await clearTempDefault({ settings: h.settings, toast }, prev);
    await h.settings.removePlace(p.id); // allowed once cleared
    undoOf(shown[0]!).run();
    await settle();
    expect(await h.settings.getTempLocation()).toBeNull();
    expect(await h.settings.getDefaultLocation()).toEqual({ placeId: 'home', name: 'Home' });
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    expect(entry.location).toEqual({ placeId: 'home', name: 'Home' });
  });

  test('F-19.10 Undo after the place was removed leaves the stored setting as the cleared null, not the removed place', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('Grandma');
    const prev = { placeId: p.id, name: 'Grandma' };
    await h.settings.setTempLocation(prev);
    const { shown, toast } = stubToast();
    await clearTempDefault({ settings: h.settings, toast }, prev);
    await h.settings.removePlace(p.id);
    undoOf(shown[0]!).run();
    await settle();
    expect((await h.db.sharedSettings.get('tempLocation'))?.value).toBeNull();
  });
});

describe('F-19.10 a failed Undo shows an error toast', () => {
  test('F-19.10 when the Undo write fails, a second toast with app text only (no place name) is shown', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('ZZSENTINEL');
    const prev = { placeId: p.id, name: 'ZZSENTINEL' };
    await h.settings.setTempLocation(prev);
    let calls = 0;
    const failing = {
      ...h.settings,
      setTempLocation: vi.fn(async (loc: typeof prev | null) => {
        calls += 1;
        if (calls >= 2) throw new Error('disk full');
        return h.settings.setTempLocation(loc);
      }),
    };
    const { shown, toast } = stubToast();
    await clearTempDefault({ settings: failing, toast }, prev);
    expect(shown).toHaveLength(1);
    undoOf(shown[0]!).run();
    await vi.waitFor(() => expect(shown.length).toBeGreaterThanOrEqual(2));
    const err = shown[1]!;
    expect(text(err).length).toBeGreaterThan(0);
    expect(text(err)).not.toContain('ZZSENTINEL');
    expect(text(err)).not.toContain('disk full');
    expect(err.parts.every((x) => typeof x === 'string')).toBe(true);
    expect(await h.settings.getTempLocation()).toBeNull(); // the failed Undo changed nothing
  });

  test('F-19.10 the failed Undo does not leave an unhandled rejection', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('Grandma');
    const prev = { placeId: p.id, name: 'Grandma' };
    await h.settings.setTempLocation(prev);
    let calls = 0;
    const failing = {
      ...h.settings,
      setTempLocation: async (loc: typeof prev | null) => {
        calls += 1;
        if (calls >= 2) throw new Error('boom');
        return h.settings.setTempLocation(loc);
      },
    };
    const unhandled: unknown[] = [];
    const on = (e: unknown) => void unhandled.push(e);
    process.on('unhandledRejection', on);
    try {
      const { shown, toast } = stubToast();
      await clearTempDefault({ settings: failing, toast }, prev);
      await undoOf(shown[0]!).run();
      await settle();
      expect(shown.length).toBeGreaterThanOrEqual(2);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', on);
    }
  });
});
