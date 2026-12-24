// Whether a reload may run on its own, or the screen is kept (design data-model-and-storage.md 7.4.8, ADR 0056).
// The whole stop/reload decision, so the unit tests run the real one. No DOM, no Dexie.
import type { FormGuard } from '../sw/client';

export interface ReloadRule {
  /** Nothing can be saved any more: the database is closed for good. */
  stopped(): boolean;
  /** Dexie couldn't open the database again. Boot shows what the parent sees. */
  reopenFailed(): void;
  /** The database was closed for a newer version: reload, unless a screen has something to keep. */
  closedForUpgrade(): void;
  /** An app update's reload. Dropped once stopped, or if something is typed that could still be saved. */
  autoReload(): void;
}

export function createReloadRule(o: {
  reload(): void;
  /** Undefined: nothing on screen yet, so nothing to keep. */
  app(): { showStopped(): void } | undefined;
  forms: Pick<FormGuard, 'anyDirty' | 'anyUnsaved'>;
  onKept(): void;
}): ReloadRule {
  let stopped = false;
  return {
    stopped: () => stopped,
    reopenFailed() {
      stopped = true;
    },
    closedForUpgrade() {
      if (stopped) return; // a reopen failed: the notice already shows
      stopped = true; // before anyDirty(): some forms are dirty only once stopped
      const app = o.app();
      if (app && o.forms.anyDirty()) {
        app.showStopped();
        o.onKept();
      } else o.reload();
    },
    autoReload() {
      if (!stopped && !o.forms.anyUnsaved()) o.reload();
    },
  };
}
