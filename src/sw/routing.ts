// Routing rules for the service worker (ADR 0013) and the check of the cache repair (ADR 0090). No DOM, no clock.
export const CACHE_PREFIX = 'baby-tracker-shell-';

export function cacheName(version: string): string {
  return CACHE_PREFIX + version;
}

export function isOwnCache(name: string): boolean {
  return name.startsWith(CACHE_PREFIX);
}

export type RouteDecision =
  | { kind: 'shell' }
  | { kind: 'precached'; key: string }
  | { kind: 'passthrough' };

export function decide(
  req: { method: string; url: string; mode: string },
  scope: string,
  precached: ReadonlySet<string>,
): RouteDecision {
  const pass: RouteDecision = { kind: 'passthrough' };
  if (req.method !== 'GET') return pass;
  let u: URL;
  let s: URL;
  try {
    u = new URL(req.url);
    s = new URL(scope);
  } catch {
    return pass;
  }
  if (u.origin !== s.origin || !u.pathname.startsWith(s.pathname)) return pass;
  if (req.mode === 'navigate') return { kind: 'shell' };
  const key = u.pathname.slice(s.pathname.length);
  return precached.has(key) ? { kind: 'precached', key } : pass;
}

/**
 * Puts `copy` into the cache only if it is a plain 200 from our own server with exactly the bytes of this version's
 * file (design pwa-shell.md 14.5). The stored body is decoded, so its encoding and length headers go. Never throws.
 */
export async function keepIfSame(cache: Pick<Cache, 'put'>, url: string, copy: Response, sha256: string): Promise<boolean> {
  try {
    if (copy.status !== 200 || copy.type !== 'basic' || copy.redirected) return false;
    const bytes = await copy.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    if (Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('') !== sha256) return false;
    const headers = new Headers(copy.headers);
    headers.delete('content-encoding');
    headers.delete('content-length');
    await cache.put(url, new Response(bytes, { status: 200, headers }));
    return true;
  } catch {
    return false;
  }
}

/** Settles when `work` does, or after `ms` if that comes first: how long the worker is held for a repair. Never rejects. */
export function atMost(ms: number, work: Promise<unknown>): Promise<void> {
  return new Promise((resolve) => {
    const limit = setTimeout(resolve, ms);
    const done = () => {
      clearTimeout(limit);
      resolve();
    };
    work.then(done, done);
  });
}
