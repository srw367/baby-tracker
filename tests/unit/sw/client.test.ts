import { describe, it, expect, vi, afterEach } from 'vitest';
import { createUpdateClient } from '../../../src/sw/client';
import { createFormGuard } from '../../../src/ui/form-guard';

// Fakes follow the ServiceWorkerContainerLike shape of design 6.1 (minimal: controller,
// getRegistration, addEventListener('controllerchange')). The exact shape is an open point.
function setup(o: { controller?: boolean; waiting?: boolean; updateRejects?: boolean; screen?: 'main' | 'form'; dirty?: boolean } = {}) {
  const posted: unknown[] = [];
  const listeners: Array<() => void> = [];
  const regListeners: Record<string, Array<() => void>> = {};
  const reg = {
    waiting: o.waiting === false ? null : { postMessage: (m: unknown) => void posted.push(m) },
    update: vi.fn(() => (o.updateRejects ? Promise.reject(new Error('offline')) : Promise.resolve())),
    addEventListener: vi.fn((t: string, cb: () => void) => void (regListeners[t] ??= []).push(cb)),
    installing: { addEventListener: vi.fn(), postMessage: () => {} },
  };
  const container = {
    controller: o.controller === false ? null : {},
    getRegistration: () => Promise.resolve(reg),
    addEventListener: (t: string, cb: () => void) => void (t === 'controllerchange' && listeners.push(cb)),
    removeEventListener: () => {},
  };
  const store: Record<string, string> = {};
  const reload = vi.fn();
  let t = 1_000_000;
  const client = createUpdateClient({
    container: container as never,
    session: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) },
    reload,
    now: () => t,
    forms: { register: () => () => {}, anyDirty: () => !!o.dirty },
    screen: () => o.screen ?? 'main',
  } as never);
  return { client, reg, regListeners, store, posted, reload, fire: () => listeners.forEach((l) => l()), advance: (ms: number) => (t += ms) };
}

describe('F-04.U2 update client', () => {
  it('F-04.U2 apply() posts SKIP_WAITING to the waiting worker', async () => {
    const s = setup();
    await s.client.check();
    await s.client.apply();
    expect(s.posted).toEqual([{ type: 'SKIP_WAITING' }]);
  });
  it('F-04.U2 reloads on controllerchange after apply() when there was a controller', async () => {
    const s = setup();
    await s.client.check();
    await s.client.apply();
    s.fire();
    expect(s.reload).toHaveBeenCalledTimes(1);
  });
  it('F-04.U2 a controllerchange without apply() does not reload', async () => {
    const s = setup();
    await s.client.check();
    s.fire();
    expect(s.reload).not.toHaveBeenCalled();
  });
  it('F-04.U2 first install (no controller at load): no reload on controllerchange, no SKIP_WAITING', async () => {
    const s = setup({ controller: false });
    await s.client.check();
    await s.client.apply();
    s.fire();
    expect(s.posted).toEqual([]);
    expect(s.reload).not.toHaveBeenCalled();
  });
  it('F-04.U2 nothing waiting: apply() posts nothing', async () => {
    const s = setup({ waiting: false });
    await s.client.apply();
    expect(s.posted).toEqual([]);
  });
});

describe('F-04.U3 update check', () => {
  it('F-04.U3 is throttled to once per 30 minutes', async () => {
    const s = setup({ waiting: false });
    await s.client.check();
    s.advance(29 * 60_000);
    await s.client.check();
    expect(s.reg.update).toHaveBeenCalledTimes(1);
    s.advance(60_000);
    await s.client.check();
    expect(s.reg.update).toHaveBeenCalledTimes(2);
  });
  it('F-04.U3 never throws when update() rejects (offline)', async () => {
    const s = setup({ updateRejects: true, waiting: false });
    await expect(s.client.check()).resolves.toBeUndefined();
  });
  it('F-04.U3 an unsupported browser (no container) is a quiet no-op', async () => {
    const c = createUpdateClient({
      container: undefined,
      session: { getItem: () => null, setItem: () => {} },
      reload: () => {},
      now: () => 0,
      forms: { register: () => () => {}, anyDirty: () => false },
      screen: () => 'main',
    } as never);
    expect(c.state()).toBe('unsupported');
    await expect(c.check()).resolves.toBeUndefined();
  });
});

afterEach(() => vi.useRealTimers());

describe('F-04.U2 applyAtBoot (cold start, ADR 0014)', () => {
  const boot = async (s: ReturnType<typeof setup>) => {
    vi.useFakeTimers();
    const p = s.client.applyAtBoot();
    await vi.advanceTimersByTimeAsync(1000);
    return p;
  };
  it('F-04.U2 cold start with a waiting worker posts SKIP_WAITING and records the loop-guard time', async () => {
    const s = setup();
    await boot(s);
    expect(s.posted).toEqual([{ type: 'SKIP_WAITING' }]);
    expect(s.store['bt:autoApplyAt']).toBe('1000000');
  });
  it('F-04.U2 cold start: the controllerchange that follows reloads once', async () => {
    const s = setup();
    const p = (vi.useFakeTimers(), s.client.applyAtBoot());
    await vi.advanceTimersByTimeAsync(10);
    s.fire();
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(s.reload).toHaveBeenCalledTimes(1);
  });
  it('F-04.U2 cold start: if controllerchange never comes it gives up after 1 s, resolves false, banner state is ready', async () => {
    const s = setup();
    expect(await boot(s)).toBe(false);
    expect(s.client.state()).toBe('ready');
    s.fire();
    expect(s.reload).not.toHaveBeenCalled();
  });
  it('F-04.U2 loop guard: a second cold start within 10 s applies nothing and offers the banner', async () => {
    const s = setup();
    await boot(s);
    s.advance(9_999);
    await boot(s);
    expect(s.posted).toHaveLength(1);
    expect(s.client.state()).toBe('ready');
  });
  it('F-04.U2 loop guard: a cold start 10 s after the last auto-apply applies again', async () => {
    const s = setup();
    await boot(s);
    s.advance(10_000);
    await boot(s);
    expect(s.posted).toHaveLength(2);
  });
  it('F-04.U2 cold start with nothing waiting applies nothing and sets no guard', async () => {
    const s = setup({ waiting: false });
    expect(await boot(s)).toBe(false);
    expect(s.posted).toEqual([]);
    expect(s.store['bt:autoApplyAt']).toBeUndefined();
  });
  it('F-04.U2 cold start on first install (no controller) applies nothing', async () => {
    const s = setup({ controller: false });
    await boot(s);
    expect(s.posted).toEqual([]);
  });
  it('F-04.U2 cold start in an unsupported browser resolves false', async () => {
    const client = createUpdateClient({
      container: undefined,
      session: { getItem: () => null, setItem: () => {} },
      reload: () => {},
      now: () => 0,
      forms: createFormGuard(),
      screen: () => 'main',
    });
    expect(await client.applyAtBoot()).toBe(false);
  });
});

describe('F-04.U5 update never interrupts an entry form (unit level)', () => {
  it('F-04.U5 on an entry form with a waiting worker, apply() posts nothing even when the parent asked', async () => {
    const s = setup({ screen: 'form' });
    await s.client.check();
    expect(s.client.state()).toBe('ready');
    await s.client.apply();
    expect(s.posted).toEqual([]);
    expect(s.client.state()).toBe('ready');
  });
  it('F-04.U5 a dirty form blocks apply() on the main screen too', async () => {
    const s = setup({ dirty: true });
    await s.client.check();
    await s.client.apply();
    expect(s.posted).toEqual([]);
  });
  it('F-04.U5 the real form guard reports dirty only while a registered form is dirty, and forgets it on unregister', () => {
    const g = createFormGuard();
    expect(g.anyDirty()).toBe(false);
    let dirty = false;
    const off = g.register(() => dirty);
    expect(g.anyDirty()).toBe(false);
    dirty = true;
    expect(g.anyDirty()).toBe(true);
    off();
    expect(g.anyDirty()).toBe(false);
  });
  it('F-04.U5 apply() with the real form guard: dirty form blocks, clean form allows', async () => {
    const guard = createFormGuard();
    let dirty = true;
    guard.register(() => dirty);
    const posted: unknown[] = [];
    const reg = { waiting: { postMessage: (m: unknown) => void posted.push(m) }, update: async () => {}, addEventListener: () => {} };
    const client = createUpdateClient({
      container: { controller: {}, getRegistration: async () => reg, addEventListener: () => {}, removeEventListener: () => {} } as never,
      session: { getItem: () => null, setItem: () => {} },
      reload: () => {},
      now: () => 1,
      forms: guard,
      screen: () => 'main',
    });
    await client.refresh();
    await client.apply();
    expect(posted).toEqual([]);
    dirty = false;
    await client.apply();
    expect(posted).toEqual([{ type: 'SKIP_WAITING' }]);
  });
});

describe('F-04.U2 refresh() listener hygiene', () => {
  it('F-04.U2 calling refresh() several times leaves at most one updatefound listener', async () => {
    const s = setup({ waiting: false });
    await s.client.refresh();
    await s.client.refresh();
    await s.client.refresh();
    await s.client.check();
    expect((s.regListeners['updatefound'] ?? []).length).toBeLessThanOrEqual(1);
  });
  it('F-04.U2 one updatefound event adds at most one statechange watcher', async () => {
    const s = setup({ waiting: false });
    await s.client.refresh();
    await s.client.refresh();
    await s.client.refresh();
    (s.regListeners['updatefound'] ?? []).forEach((cb) => cb());
    expect((s.reg.installing.addEventListener as ReturnType<typeof vi.fn>).mock.calls.length).toBeLessThanOrEqual(1);
  });
});
