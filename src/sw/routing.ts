// Pure routing rules for the service worker (ADR 0013). No DOM, no clock.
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
