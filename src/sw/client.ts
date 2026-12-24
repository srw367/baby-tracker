// Page side of the update flow (ADR 0014, design 6). Browser objects are injected.
import { decideUpdate } from './update-policy';

export type UpdateState = 'unsupported' | 'none' | 'ready' | 'applying';

export interface FormGuard {
  /** `unsaved` is asked by an app update's reload; default isDirty (#153). */
  register(isDirty: () => boolean, confirmLeave?: (proceed: () => void) => void, unsaved?: () => boolean): () => void;
  anyDirty(): boolean;
  anyUnsaved(): boolean;
  /** Called before leaving a form route. A dirty form with confirmLeave is asked; false means "wait". */
  guardLeave(proceed: () => void): boolean;
}

interface WorkerLike {
  postMessage(m: unknown): void;
  state?: string;
  addEventListener?(t: string, cb: () => void): void;
}
export interface RegistrationLike {
  waiting: WorkerLike | null;
  installing?: WorkerLike | null;
  update(): Promise<unknown>;
  addEventListener(t: string, cb: () => void): void;
}
export interface ServiceWorkerContainerLike {
  controller: unknown;
  getRegistration(): Promise<RegistrationLike | undefined>;
  addEventListener(t: 'controllerchange', cb: () => void): void;
  removeEventListener(t: 'controllerchange', cb: () => void): void;
}

export interface UpdateClient {
  state(): UpdateState;
  onChange(cb: (s: UpdateState) => void): () => void;
  /** Re-reads the registration (no network). */
  refresh(): Promise<void>;
  /** registration.update(), throttled to 30 min, never throws. */
  check(): Promise<void>;
  /** Parent tapped "Reload": posts SKIP_WAITING if the policy says apply. */
  apply(): Promise<void>;
  /** Cold start: apply a waiting worker before any screen exists. True when a reload is under way. */
  applyAtBoot(): Promise<boolean>;
}

export interface UpdateClientEnv {
  container: ServiceWorkerContainerLike | undefined;
  session: Pick<Storage, 'getItem' | 'setItem'>;
  reload(): void;
  now(): number;
  forms: FormGuard;
  screen(): 'main' | 'form';
  /** The database's pending-write counter: no reload while a save is waiting (#75, design pwa-shell.md 9.5). */
  writes?: { pending(): number; whenIdle(): Promise<void> };
}

const THROTTLE_MS = 30 * 60_000;
const LOOP_GUARD_MS = 10_000;
const GUARD_KEY = 'bt:autoApplyAt';

export function createUpdateClient(env: UpdateClientEnv): UpdateClient {
  const c = env.container;
  const hadController = !!c?.controller;
  let state: UpdateState = c ? 'none' : 'unsupported';
  let reg: RegistrationLike | undefined;
  let applyRequested = false;
  let lastCheck: number | undefined;
  let listeners: Array<(s: UpdateState) => void> = [];

  const set = (s: UpdateState) => {
    if (s === state) return;
    state = s;
    listeners.forEach((l) => l(s));
  };
  const recentAutoApply = () => {
    const t = Number(env.session.getItem(GUARD_KEY));
    return Number.isFinite(t) && t > 0 && env.now() - t < LOOP_GUARD_MS;
  };

  c?.addEventListener('controllerchange', () => {
    if (!hadController || !applyRequested) return;
    // A save may have started since SKIP_WAITING: reload only once every step of it is stored.
    if (env.writes) void env.writes.whenIdle().then(() => env.reload());
    else env.reload();
  });

  let listenedReg: unknown;
  async function refresh(): Promise<void> {
    if (!c) return;
    try {
      reg = await c.getRegistration();
    } catch {
      return;
    }
    if (!reg) return;
    if (state !== 'applying') set(reg.waiting && hadController ? 'ready' : 'none');
    if (listenedReg !== reg) {
      listenedReg = reg;
      reg.addEventListener('updatefound', () => {
        const w = reg?.installing;
        w?.addEventListener?.('statechange', () => void refresh());
      });
    }
  }

  async function check(): Promise<void> {
    if (!c) return;
    const t = env.now();
    if (lastCheck !== undefined && t - lastCheck < THROTTLE_MS) return;
    lastCheck = t;
    try {
      await refresh();
      await reg?.update();
      await refresh();
    } catch {
      // offline: try again later
    }
  }

  async function apply(): Promise<void> {
    if (!c) return;
    if (!reg) await refresh();
    const action = decideUpdate({
      phase: 'running',
      waiting: !!reg?.waiting,
      hadController,
      screen: env.screen(),
      formDirty: env.forms.anyDirty(),
      writePending: (env.writes?.pending() ?? 0) > 0,
      userAsked: true,
      recentAutoApply: recentAutoApply(),
    });
    if (action !== 'apply' || !reg?.waiting) return;
    applyRequested = true;
    set('applying');
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
  }

  async function applyAtBoot(): Promise<boolean> {
    if (!c) return false;
    await refresh();
    const action = decideUpdate({
      phase: 'boot',
      waiting: !!reg?.waiting,
      hadController,
      screen: 'main',
      formDirty: false,
      writePending: false,
      userAsked: false,
      recentAutoApply: recentAutoApply(),
    });
    if (action !== 'apply' || !reg?.waiting) return false;
    env.session.setItem(GUARD_KEY, String(env.now()));
    applyRequested = true;
    set('applying');
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    // controllerchange reloads; if it never comes, give up after 1 s and carry on.
    await new Promise<void>((r) => setTimeout(r, 1000));
    applyRequested = false;
    set('ready');
    return false;
  }

  return {
    state: () => state,
    onChange(cb) {
      listeners = [...listeners, cb];
      return () => void (listeners = listeners.filter((l) => l !== cb));
    },
    refresh,
    check,
    apply,
    applyAtBoot,
  };
}
