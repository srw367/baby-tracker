// Boot sequence (design 9, ADR 0017): skeleton -> checks -> update at cold start -> openDb -> render.
import { openDb } from '../db/open';
import type { OpenStep } from '../db/open';
import type { AppDb } from '../db/schema';
import { createBackupRepository } from '../repo/backup';
import { createEntryRepository } from '../repo/entries';
import { defaultDeps } from '../repo/deps';
import { createSettingsRepository } from '../repo/settings';
import { createUpdateClient } from '../sw/client';
import type { ServiceWorkerContainerLike, UpdateClient } from '../sw/client';
import { createApp } from './app';
import { BootTimeoutError, classifyBootError, withWatchdog } from './boot-error';
import type { BootErrorKind } from './boot-error';
import { createFormGuard } from './form-guard';
import { watch } from './live';
import { createReloadRule } from './reload-rule';
import { parseRoute } from './router';
import { renderError } from './screens/error';
import { createTicker } from './ticker';

export interface BootEnv {
  root: HTMLElement;
  container: ServiceWorkerContainerLike | undefined;
  session: Pick<Storage, 'getItem' | 'setItem'>;
  reload(): void;
  now(): number;
  hasIndexedDb(): boolean;
  hasRandomUuid(): boolean;
  registerSw: (() => void) | undefined;
}

export function defaultBootEnv(): BootEnv {
  const base = import.meta.env.BASE_URL;
  return {
    root: document.getElementById('app') as HTMLElement,
    container: 'serviceWorker' in navigator ? (navigator.serviceWorker as unknown as ServiceWorkerContainerLike) : undefined,
    session: sessionStorage,
    reload: () => location.reload(),
    now: () => Date.now(),
    hasIndexedDb: () => !!globalThis.indexedDB,
    hasRandomUuid: () => typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function',
    registerSw:
      import.meta.env.PROD && 'serviceWorker' in navigator
        ? () => void navigator.serviceWorker.register(base + 'sw.js', { scope: base, updateViaCache: 'none' }).catch(() => {})
        : undefined,
  };
}

const named = (name: string, msg: string) => Object.assign(new Error(msg), { name });

export async function boot(env: BootEnv): Promise<void> {
  const { root } = env;
  let update: UpdateClient | undefined;
  let done = false;
  let app: ReturnType<typeof createApp> | undefined;
  let running = false; // the app is on screen and ready
  const forms = createFormGuard();
  // Design data-model-and-storage.md 7.4.2 and 7.4.8: once nothing can be saved, a screen with something to keep reloads
  // only on a tap.
  const rule = createReloadRule({
    reload: () => env.reload(),
    app: () => (running ? app : undefined),
    forms,
    onKept: () => void update?.check(),
  });

  const fail = (e: unknown) => {
    if (done) return;
    done = true;
    const kind: BootErrorKind = classifyBootError(e);
    renderError(root, kind, () => env.reload(), e instanceof BootTimeoutError ? e.step : undefined);
    if (kind === 'db-too-new') void update?.check();
  };
  const onReopenFailed = (error: unknown) => {
    rule.reopenFailed();
    if (!running) return fail(error); // still starting: the error screen for this kind
    app?.showStopped();
    void update?.check();
  };
  const onRejection = (ev: PromiseRejectionEvent) => fail(ev.reason);
  const onError = (ev: ErrorEvent) => fail(ev.error);
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('error', onError);

  try {
    if (!env.hasIndexedDb()) throw named('MissingAPIError', 'indexedDB is missing');
    if (!env.hasRandomUuid()) throw named('NoCryptoUuidError', 'crypto.randomUUID is missing');

    // The update client is created before the database opens, so it reaches the pending-write counter through this.
    let db: AppDb | undefined;
    const writes = {
      pending: () => db?.writes.pending() ?? 0,
      whenIdle: () => db?.writes.whenIdle() ?? Promise.resolve(),
    };
    update = createUpdateClient({
      container: env.container,
      session: env.session,
      reload: rule.autoReload,
      now: env.now,
      forms,
      writes,
      screen: () => (['log', 'catch-up'].includes(parseRoute(location.hash).name) ? 'form' : 'main'),
    });
    await update.applyAtBoot();

    let step: OpenStep = 'open';
    const opening = openDb({ awaitPersistence: false, onStep: (s) => (step = s), onReopenFailed, reload: rule.closedForUpgrade });
    db = await withWatchdog(opening, 4000, () => step);
    // The device id is stored by openDb's seeding; the dependency here is never used for writes.
    const deviceId = await createSettingsRepository(db, defaultDeps('00000000-0000-4000-8000-000000000000')).getDeviceId();
    const deps = defaultDeps(deviceId);
    const settings = createSettingsRepository(db, deps);
    const entries = createEntryRepository(db, deps);
    // A committed import empties the undo slot: an Undo must never write over imported data (N-09, D-05).
    const backup = createBackupRepository(db, deps, { onImported: () => entries.forgetUndo() });

    app = createApp(root, { entries, settings, backup, live: { watch }, ticker: createTicker(), forms, stopped: rule.stopped, update, now: deps.now, zone: deps.zone }, db.writes, env.reload);
    await app.ready;
    if (done) return;
    root.dataset.state = 'ready';
    performance.mark('bt:usable');
    done = true;
    running = true;
    window.removeEventListener('unhandledrejection', onRejection);
    window.removeEventListener('error', onError);

    const u = update;
    setTimeout(() => {
      env.registerSw?.();
      void u.check();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void u.check();
      });
    }, 0);
  } catch (e) {
    fail(e);
  }
}
