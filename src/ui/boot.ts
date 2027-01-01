// Boot sequence (design 9, ADR 0017): skeleton -> checks -> update at cold start -> openDb -> render.
import { openDb } from '../db/open';
import type { OpenStep } from '../db/open';
import type { AppDb } from '../db/schema';
import { createBackupRepository } from '../repo/backup';
import { createEntryRepository } from '../repo/entries';
import { defaultDeps } from '../repo/deps';
import type { Deps } from '../repo/deps';
import { createSettingsRepository } from '../repo/settings';
import { createUpdateClient } from '../sw/client';
import type { ServiceWorkerContainerLike, UpdateClient } from '../sw/client';
import { createApp } from './app';
import type { ServerParts } from './context';
import { BootTimeoutError, classifyBootError, createWatchdog } from './boot-error';
import type { BootErrorKind } from './boot-error';
import { createFormGuard } from './form-guard';
import { startOpeningLog } from './opening-log';
import type { OpeningEnv } from './opening-log';
import { watch } from './live';
import { createReloadRule } from './reload-rule';
import { parseRoute } from './router';
import { renderError } from './screens/error';
import { createUpdatingScreen } from './screens/updating';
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
  /** The home build's parts for the home server, made before the first screen. The Pages build has none. */
  server?: (db: AppDb, deps: Deps, app: ServerApp) => Promise<ServerParts>;
}

export interface ServerApp {
  entries: ReturnType<typeof createEntryRepository>;
  settings: ReturnType<typeof createSettingsRepository>;
  checkUpdate(): void;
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

  // The record of this opening (#325, design pwa-shell.md 14.3). Its calls never throw and, when the start is quick,
  // touch no storage before ready.
  let restarting = false; // the update client has asked for its reload: it may have stopped waiting for it since
  const openings = startOpeningLog({
    storage: () => localStorage,
    now: env.now,
    elapsed: () => performance.now(),
    doc: document,
    win: window,
    worker: () => (env.container?.controller ?? null) as ReturnType<OpeningEnv['worker']>,
    applying: () => restarting || update?.state() === 'applying',
  });
  openings.mark(); // app files: the page, style and script are here

  // Design 7.4.2: until openDb settles no screen is final, and while an upgrade runs nothing may reload.
  let step: OpenStep = 'open';
  let opening = false; // openDb has not settled
  let upgrading = false; // 'upgrade' was reported; neither has 'check' nor has openDb settled
  const updating = createUpdatingScreen(root);
  const showError = (e: unknown): BootErrorKind => {
    updating.end();
    const kind = classifyBootError(e);
    const retry = () => {
      if (!upgrading) env.reload(); // a tap already on its way to a screen the upgrade has replaced
    };
    renderError(root, kind, retry, e instanceof BootTimeoutError ? e.step : undefined);
    openings.failed();
    return kind;
  };
  // Shows the timeout screen and goes on waiting for the same openDb.
  const watchdog = createWatchdog(4000, () => {
    if (!done) showError(new BootTimeoutError(4000, step));
  });
  const onStep = (s: OpenStep) => {
    step = s;
    if (s === 'blocked') openings.blocked();
    if (s === 'upgrade') {
      upgrading = true;
      watchdog.stop(); // a running upgrade is not timed
      updating.show();
    } else if (s === 'check' && upgrading) {
      upgrading = false;
      updating.end();
      watchdog.start();
    }
  };

  const fail = (e: unknown) => {
    if (done) return;
    done = true;
    const kind = showError(e);
    // Either may need a newer or a fixed build; the next start applies it.
    if (kind === 'db-too-new' || kind === 'db-upgrade-failed') void update?.check();
  };
  const onReopenFailed = (error: unknown) => {
    rule.reopenFailed();
    if (!running) return fail(error); // still starting: the error screen for this kind
    app?.showStopped();
    void update?.check();
  };
  // While openDb is unsettled its own result decides: a stray page error ends nothing.
  const onRejection = (ev: PromiseRejectionEvent) => {
    if (!opening) fail(ev.reason);
  };
  const onError = (ev: ErrorEvent) => {
    if (!opening) fail(ev.error);
  };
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
      reload: () => {
        restarting = true;
        rule.autoReload();
      },
      now: env.now,
      forms,
      writes,
      screen: () => (['log', 'catch-up'].includes(parseRoute(location.hash).name) ? 'form' : 'main'),
    });
    await update.applyAtBoot();
    openings.mark(); // update check

    opening = true;
    watchdog.start();
    try {
      db = await openDb({ awaitPersistence: false, onStep, onProgress: updating.progress, onReopenFailed, reload: rule.closedForUpgrade });
    } finally {
      opening = false;
      upgrading = false;
      watchdog.stop();
      updating.end();
    }
    openings.mark(); // saved data
    // The device id is stored by openDb's seeding; the dependency here is never used for writes.
    const deviceId = await createSettingsRepository(db, defaultDeps('00000000-0000-4000-8000-000000000000')).getDeviceId();
    const deps = defaultDeps(deviceId);
    const settings = createSettingsRepository(db, deps);
    const entries = createEntryRepository(db, deps);
    // A committed import empties the undo slot: an Undo must never write over imported data (N-09, D-05).
    const backup = createBackupRepository(db, deps, { onImported: () => entries.forgetUndo() });

    const client = update;
    const server = await env.server?.(db, deps, { entries, settings, checkUpdate: () => void client.check() });
    if (done) return;

    root.dataset.state = 'loading'; // the app replaces whatever is shown: the updating or a timeout screen
    app = createApp(root, { entries, settings, backup, server, live: { watch }, ticker: createTicker(), forms, stopped: rule.stopped, update, now: deps.now, zone: deps.zone }, db.writes, env.reload);
    await app.ready;
    if (done) return;
    root.dataset.state = 'ready';
    performance.mark('bt:usable');
    openings.ready(); // first screen; saved after this, not in it
    done = true;
    running = true;
    window.removeEventListener('unhandledrejection', onRejection);
    window.removeEventListener('error', onError);

    const u = update;
    setTimeout(() => {
      server?.start();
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
