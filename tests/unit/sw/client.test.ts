import { describe, it, expect, vi } from 'vitest';
import { createUpdateClient } from '../../../src/sw/client';

// Fakes follow the ServiceWorkerContainerLike shape of design 6.1 (minimal: controller,
// getRegistration, addEventListener('controllerchange')). The exact shape is an open point.
function setup(o: { controller?: boolean; waiting?: boolean; updateRejects?: boolean } = {}) {
  const posted: unknown[] = [];
  const listeners: Array<() => void> = [];
  const reg = {
    waiting: o.waiting === false ? null : { postMessage: (m: unknown) => void posted.push(m) },
    update: vi.fn(() => (o.updateRejects ? Promise.reject(new Error('offline')) : Promise.resolve())),
    addEventListener: () => {},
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
    forms: { register: () => () => {}, anyDirty: () => false },
    screen: () => 'main',
  } as never);
  return { client, reg, posted, reload, fire: () => listeners.forEach((l) => l()), advance: (ms: number) => (t += ms) };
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
