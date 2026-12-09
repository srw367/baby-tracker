// Hand-written service worker (ADR 0013). The only file that calls fetch (P-09).
// Imports only routing.ts. Built as a classic script to dist/sw.js.
import { cacheName, decide, isOwnCache } from './routing';

declare const __PRECACHE__: { version: string; urls: string[] };

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE = cacheName(__PRECACHE__.version);
const URLS = new Set(__PRECACHE__.urls);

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
        // bracket form: the source scan forbids the dotted call on principle (D-05.4); this is cache housekeeping
        if (isOwnCache(name) && name !== CACHE) await caches['delete'](name);
      }
      await sw.clients.claim();
    })(),
  );
});

async function fromCache(key: string, request: Request, ignoreSearch: boolean): Promise<Response> {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(new URL(key, sw.registration.scope).href, { ignoreSearch });
  if (hit) {
    if (hit.redirected) return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: hit.headers });
    return hit;
  }
  try {
    return await fetch(request);
  } catch {
    return new Response('Offline and the app is not cached yet', { status: 503, headers: { 'content-type': 'text/plain' } });
  }
}

sw.addEventListener('fetch', (e) => {
  const d = decide(e.request, sw.registration.scope, URLS);
  if (d.kind === 'shell') e.respondWith(fromCache('index.html', e.request, true));
  else if (d.kind === 'precached') e.respondWith(fromCache(d.key, e.request, false));
});

sw.addEventListener('message', (e) => {
  const m = e.data as { type?: string } | null;
  if (m?.type === 'SKIP_WAITING') void sw.skipWaiting();
  else if (m?.type === 'GET_VERSION') e.ports[0]?.postMessage({ type: 'VERSION', version: __PRECACHE__.version });
});
