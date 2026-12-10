// Boot errors: classification, texts and the watchdog (design 9.4, ADR 0017). Pure.
export type BootErrorKind = 'no-indexeddb' | 'no-crypto-uuid' | 'db-too-new' | 'db-timeout' | 'db-blocked' | 'db-upgrade-failed' | 'quota' | 'unknown';

export class BootTimeoutError extends Error {
  constructor(ms: number) {
    super(`Did not finish within ${ms} ms`);
    this.name = 'BootTimeoutError';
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
      return 'db-timeout';
    case 'BlockedError':
      return 'db-blocked';
    case 'UpgradeError':
      return 'db-upgrade-failed';
    default:
      return 'unknown';
  }
}

export const BOOT_ERROR_TEXT: Record<BootErrorKind, { title: string; help: string }> = {
  'no-indexeddb': { title: 'Storage is not available', help: 'Open the app from its home-screen icon, not from a private tab.' },
  'no-crypto-uuid': { title: 'This iPhone is too old', help: 'Update iOS to 15.4 or newer.' },
  'db-too-new': { title: 'This copy of the app is older than your data', help: 'Reload to update. Your entries are safe.' },
  'db-timeout': { title: 'The app is taking too long to open', help: 'Close the app fully and open it again. Your entries are safe.' },
  'db-blocked': { title: 'The app is open in another window', help: 'Close the other window, then try again.' },
  'db-upgrade-failed': { title: 'The app could not update your data', help: 'Try again. If it keeps happening, close the app fully and reopen it. Your entries are safe.' },
  quota: { title: 'The phone is out of storage', help: 'Free some space on the phone, then try again. Your entries are safe.' },
  unknown: { title: 'Something went wrong', help: 'Try again. If it keeps happening, close the app fully and reopen it. Your entries are safe.' },
};

/** Rejects with BootTimeoutError if `p` has not settled after `ms`. */
export function withWatchdog<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new BootTimeoutError(ms)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}
