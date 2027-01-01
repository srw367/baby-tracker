// Hand-written service worker (ADR 0013). The only file that calls fetch (P-09).
// Imports only routing.ts. Built as a classic script to dist/sw.js.
import { atMost, cacheName, decide, isOwnCache, keepIfSame } from './routing';

// hashes[i] is the SHA-256 of the file urls[i]
declare const __PRECACHE__: { version: string; urls: string[]; hashes: string[] };

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE = cacheName(__PRECACHE__.version);
const URLS = new Set(__PRECACHE__.urls);
// A download that stalls must not hold back a waiting new version (design pwa-shell.md 14.5).
const REPAIR_MS = 10_000;

// For the opening record (design pwa-shell.md 14.5), in memory only and set back with each page asked for: when it was
// asked for, when the last file since then was handed over, and how many were not in the cache.
let shellAt: number | null = null;
let handedAt: number | null = null;
let server = 0;

sw.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(__PRECACHE__.urls.map((u) => new Request(new URL(u, sw.registration.scope).href, { cache: 'reload' })));
    })(),
  );
});

sw.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        // remove caches left by older app versions (cache housekeeping, not user data)
        if (isOwnCache(name) && name !== CACHE) await caches.delete(name);
      }
      await sw.clients.claim();
    })(),
  );
});

/** `done` is called on every path: at once, or with the repair that runs beside the reply. */
async function fromCache(key: string, request: Request, ignoreSearch: boolean, done: (repair?: Promise<unknown>) => void): Promise<Response> {
  try {
    const url = new URL(key, sw.registration.scope).href;
    const cache = await caches.open(CACHE);
    const hit = await cache.match(url, { ignoreSearch });
    if (hit) {
      if (hit.redirected) return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: hit.headers });
      return hit;
    }
    server += 1;
    let reply: Response;
    try {
      reply = await fetch(request);
    } catch {
      return new Response('Offline and the app is not cached yet', { status: 503, headers: { 'content-type': 'text/plain' } });
    }
    // Put a missing file back (ADR 0090), in the cache opened above: opening it by name again could bring back a
    // deleted version's cache.
    const hash = __PRECACHE__.hashes[__PRECACHE__.urls.indexOf(key)];
    try {
      if (hash) done(atMost(REPAIR_MS, keepIfSame(cache, url, reply.clone(), hash)));
    } catch {
      // no repair; the reply goes to the page as it is
    }
    return reply;
  } finally {
    handedAt = Date.now();
    done(); // does nothing if a repair was given above
  }
}

function answer(e: FetchEvent, key: string, ignoreSearch: boolean): void {
  let done: (repair?: Promise<unknown>) => void = () => {};
  e.waitUntil(new Promise<unknown>((resolve) => (done = resolve)));
  e.respondWith(fromCache(key, e.request, ignoreSearch, done));
}

sw.addEventListener('fetch', (e) => {
  const d = decide(e.request, sw.registration.scope, URLS);
  if (d.kind === 'shell') {
    shellAt = Date.now();
    handedAt = null;
    server = 0;
    answer(e, 'index.html', true);
  } else if (d.kind === 'precached') answer(e, d.key, false);
});

sw.addEventListener('message', (e) => {
  const m = e.data as { type?: string } | null;
  if (m?.type === 'SKIP_WAITING') void sw.skipWaiting();
  else if (m?.type === 'GET_VERSION') e.ports[0]?.postMessage({ type: 'VERSION', version: __PRECACHE__.version });
  else if (m?.type === 'OPENING') e.ports[0]?.postMessage({ type: 'OPENING', shellAt, handedAt, server });
});
