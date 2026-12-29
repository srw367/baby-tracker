// The entry of the home build (vite.home.config.ts): the app of main.ts, and sync with the home server once it is ready.
// Nothing is sent before the phone is connected (D-02); the screens that connect it are piece 6, as are this build's
// content security policy and its bundle check.
import './ui/styles/tokens.css';
import './ui/styles/base.css';
import './ui/styles/components.css';
import type { AppDb } from './db/schema';
import type { Deps } from './repo/deps';
import { createSyncRepository, onUnsentWrite } from './repo/sync';
import { createSyncEngine } from './sync/engine';
import { sendHome } from './sync/http';
import { boot, defaultBootEnv } from './ui/boot';

function startSync(db: AppDb, deps: Deps, checkUpdate: () => void): void {
  const engine = createSyncEngine({
    repo: createSyncRepository(db, deps),
    send: sendHome,
    now: deps.now,
    after: (ms, run) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
    appVersion: __APP_VERSION__,
    deviceId: deps.deviceId,
    onUpdateNeeded: checkUpdate,
  });
  onUnsentWrite(db, () => engine.saved());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') engine.resume();
    else engine.hide();
  });
  window.addEventListener('online', () => {
    if (document.visibilityState === 'visible') engine.resume();
  });
  engine.open();
}

void boot({ ...defaultBootEnv(), onReady: startSync });
