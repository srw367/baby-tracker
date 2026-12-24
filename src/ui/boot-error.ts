// Boot errors: classification, texts and the watchdog (design 9.4, ADR 0017). Pure.
import type { OpenStep } from '../db/open';

export type BootErrorKind = 'no-indexeddb' | 'no-crypto-uuid' | 'db-too-new' | 'db-timeout' | 'db-blocked' | 'db-upgrade-failed' | 'quota' | 'unknown';

export class BootTimeoutError extends Error {
  /** The last step openDb reported (#75). */
  readonly step?: OpenStep;
  constructor(ms: number, step?: OpenStep) {
    super(`Did not finish within ${ms} ms`);
    this.name = 'BootTimeoutError';
    this.step = step;
  }
}

export function classifyBootError(e: unknown): BootErrorKind {
  const name = typeof e === 'object' && e !== null ? (e as { name?: unknown }).name : undefined;
  switch (name) {
    case 'MissingAPIError':
      return 'no-indexeddb';
    case 'VersionError':
      return 'db-too-new';
    case 'NoCryptoUuidError':
      return 'no-crypto-uuid';
    case 'QuotaExceededError':
      return 'quota';
    case 'BootTimeoutError':
      return (e as { step?: unknown }).step === 'blocked' ? 'db-blocked' : 'db-timeout';
    case 'BlockedError':
      return 'db-blocked';
    case 'UpgradeError':
      return 'db-upgrade-failed';
    default:
      return 'unknown';
  }
}

/** On every screen and notice that can appear over a database on the phone (design data-model-and-storage.md 7.4.3). */
export const KEEP_LINE = "Your entries are stored inside this app, so don't delete it or clear website data.";

export const BOOT_ERROR_TEXT: Record<BootErrorKind, { title: string; help: string }> = {
  'no-indexeddb': { title: 'Storage is not available', help: 'Open the app from its home-screen icon, not from a private tab.' },
  'no-crypto-uuid': { title: 'This iPhone is too old', help: 'Update iOS to 15.4 or newer.' },
  'db-too-new': {
    title: 'This copy of the app is older than your data',
    help: `Reload to update. Your entries are safe. Nothing already saved is lost. To get the newer app, connect to the internet and tap Try again. If this screen comes back, wait a minute and tap Try again once more. ${KEEP_LINE}`,
  },
  'db-timeout': {
    title: 'The app is taking too long to open',
    help: 'It may also be open in a browser tab. If so, open that tab, let any saving finish, close it, then tap Try again. If not, close the app fully and open it again. ' + KEEP_LINE,
  },
  'db-blocked': {
    title: 'The app is open in another tab',
    help: 'Open the app in that tab or window and let any saving finish. Then close it, come back and tap Try again. ' + KEEP_LINE,
  },
  'db-upgrade-failed': { title: 'The app could not update your data', help: `Try again. If it keeps happening, close the app fully and reopen it. Your entries are safe. ${KEEP_LINE}` },
  quota: { title: 'The phone is out of storage', help: `Free some space on the phone, then try again. Your entries are safe. ${KEEP_LINE}` },
  unknown: { title: 'Something went wrong', help: `Try again. If it keeps happening, close the app fully and reopen it. ${KEEP_LINE}` },
};

/** The texts of the updating screen (design data-model-and-storage.md 7.4.3); it ends with KEEP_LINE. */
export const UPDATING_TEXT = {
  title: 'Updating your data',
  body: 'The app is changing how your entries are stored. This can take a few minutes. Keep the app open and the phone unlocked.',
  advice: 'This is taking longer than expected. Close the app fully and open it again. The update starts over, and your entries stay as they are.',
};

/** Calls `onTimeout` once, `ms` after the last start(), unless stopped before. */
export function createWatchdog(ms: number, onTimeout: () => void): { start(): void; stop(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => clearTimeout(timer);
  return {
    start() {
      stop();
      timer = setTimeout(onTimeout, ms);
    },
    stop,
  };
}

/** Rejects with BootTimeoutError if `p` has not settled after `ms`; `step` is read then. */
export function withWatchdog<T>(p: Promise<T>, ms: number, step?: () => OpenStep): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const watchdog = createWatchdog(ms, () => reject(new BootTimeoutError(ms, step?.())));
    watchdog.start();
    p.then(
      (v) => {
        watchdog.stop();
        resolve(v);
      },
      (e: unknown) => {
        watchdog.stop();
        reject(e);
      },
    );
  });
}
