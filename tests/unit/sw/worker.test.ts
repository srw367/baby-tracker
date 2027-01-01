// #325, design pwa-shell.md 14.5: the worker itself, run in Node with a made-up `self`, cache and network.
// The times it reports for the opening record, and that what it hands to waitUntil always settles. Made-up data only.
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SCOPE = 'https://example.test/baby-tracker/';
const T = Date.parse('2027-01-16T03:00:00Z');
const FILES: Record<string, string> = { 'assets/a.js': 'script', 'index.html': '<html>page</html>' };
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

type Handler = (e: unknown) => void;
let handlers: Record<string, Handler>;
let stored: Map<string, Response>;
let onMatch: () => void;
let network: (url: string) => Promise<Response>;

const basic = (res: Response): Response => {
  Object.defineProperty(res, 'type', { value: 'basic' });
  const clone = res.clone.bind(res);
  res.clone = () => basic(clone());
  return res;
};

beforeEach(async () => {
  handlers = {};
  stored = new Map();
  onMatch = () => {};
  network = async (url) => basic(new Response(FILES[url.slice(SCOPE.length).split('?')[0]!] ?? 'other', { status: 200 }));
  const cache = {
    match: async (url: string) => {
      onMatch();
      return stored.get(url)?.clone();
    },
    put: async (url: string, res: Response) => void stored.set(url, res),
    addAll: async () => {},
  };
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T);
  vi.stubGlobal('__PRECACHE__', { version: 'v1', urls: Object.keys(FILES), hashes: Object.values(FILES).map(sha) });
  vi.stubGlobal('self', {
    registration: { scope: SCOPE },
    addEventListener: (t: string, cb: Handler) => void (handlers[t] = cb),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  });
  vi.stubGlobal('caches', { open: async () => cache, keys: async () => [], delete: async () => true });
  vi.stubGlobal('fetch', (req: { url: string }) => network(req.url));
  vi.resetModules();
  // A variable path: the type check of the app must not pull the worker in (it has its own tsconfig).
  const path = '../../../src/sw/worker';
  await import(/* @vite-ignore */ path);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const cached = (path: string) => stored.set(SCOPE + path, new Response(FILES[path], { status: 200 }));

function request(path: string, mode = 'cors') {
  let answer: Promise<Response> | undefined;
  const waits: Promise<unknown>[] = [];
  handlers['fetch']!({
    request: { method: 'GET', url: SCOPE + path, mode },
    respondWith: (p: Promise<Response>) => void (answer = Promise.resolve(p)),
    waitUntil: (p: Promise<unknown>) => void waits.push(p),
  });
  // `waits` is read at once: waitUntil has to be called in the handler itself (design 14.5).
  return { answer: answer!, waits };
}

const settle = (waits: Promise<unknown>[]) =>
  Promise.race([
    Promise.allSettled(waits).then((r) => r.map((x) => x.status)),
    new Promise<string>((done) => setTimeout(() => done('still waiting'), 1000)),
  ]);

function opening() {
  const post = vi.fn();
  handlers['message']!({ data: { type: 'OPENING' }, ports: [{ postMessage: post }] });
  expect(post).toHaveBeenCalledTimes(1);
  return post.mock.calls[0]![0] as { type: string; shellAt: number | null; handedAt: number | null; server: number };
}

describe('what the worker reports for the opening record', () => {
  it('N-04.32 before any page was asked of it: no times and no files', () => {
    expect(opening()).toEqual({ type: 'OPENING', shellAt: null, handedAt: null, server: 0 });
  });

  it('N-04.32 shellAt is when the page was asked for, handedAt when it was handed over', async () => {
    cached('index.html');
    onMatch = () => vi.setSystemTime(T + 4000); // the phone takes 4 s to read the file
    const { answer } = request('', 'navigate');
    await answer;
    expect(opening()).toEqual({ type: 'OPENING', shellAt: T, handedAt: T + 4000, server: 0 });
  });

  it('N-04.32 handedAt moves on with each file of this start, so a slow read of the script shows; the next page sets it back', async () => {
    cached('index.html');
    cached('assets/a.js');
    await request('', 'navigate').answer;
    onMatch = () => vi.setSystemTime(T + 4000); // the phone takes 4 s to read the script
    await request('assets/a.js').answer;
    expect(opening()).toEqual({ type: 'OPENING', shellAt: T, handedAt: T + 4000, server: 0 });

    onMatch = () => {};
    vi.setSystemTime(T + 60_000);
    await request('', 'navigate').answer;
    expect(opening()).toEqual({ type: 'OPENING', shellAt: T + 60_000, handedAt: T + 60_000, server: 0 });
  });

  it('N-04.32 server counts the files of this start that were not in the cache, and starts again with each page', async () => {
    await request('', 'navigate').answer;
    await request('assets/a.js').answer;
    expect(opening().server).toBe(2);

    stored.clear();
    cached('index.html');
    cached('assets/a.js');
    vi.setSystemTime(T + 60_000);
    await request('', 'navigate').answer;
    await request('assets/a.js').answer;
    expect(opening()).toEqual({ type: 'OPENING', shellAt: T + 60_000, handedAt: T + 60_000, server: 0 });
  });
});

describe('the repair', () => {
  it('N-04.23 a missing file is answered from the network and then stored under its own URL, without the query', async () => {
    const { answer, waits } = request('assets/a.js?v=2');
    expect(await (await answer).text()).toBe('script');
    await settle(waits);
    expect([...stored.keys()]).toEqual([SCOPE + 'assets/a.js']);
  });

  it('N-04.37 waitUntil settles for a cache hit', async () => {
    cached('assets/a.js');
    const { answer, waits } = request('assets/a.js');
    await answer;
    expect(waits.length).toBeGreaterThan(0);
    expect(await settle(waits)).toEqual(waits.map(() => 'fulfilled'));
  });

  it('N-04.37 waitUntil settles for the 503 when there is no network', async () => {
    network = () => Promise.reject(new TypeError('offline'));
    const { answer, waits } = request('assets/a.js');
    expect((await answer).status).toBe(503);
    expect(waits.length).toBeGreaterThan(0);
    expect(await settle(waits)).toEqual(waits.map(() => 'fulfilled'));
    expect(stored.size).toBe(0);
  });

  it('N-04.37 a download that stalls holds the worker for 10 s, no longer', async () => {
    network = async () =>
      basic(
        new Response(
          new ReadableStream({
            start(s) {
              s.enqueue(new TextEncoder().encode('scr'));
            },
          }),
          { status: 200 },
        ),
      );
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const { answer, waits } = request('assets/a.js');
    await answer;
    let settled: string[] | undefined;
    void Promise.allSettled(waits).then((r) => (settled = r.map((x) => x.status)));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled, 'the repair still has its time').toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toEqual(waits.map(() => 'fulfilled'));
    expect(stored.size).toBe(0);
  });

  it('N-04.37 waitUntil settles for a body that breaks off, and nothing is stored', async () => {
    network = async () =>
      basic(
        new Response(
          new ReadableStream({
            start(s) {
              s.enqueue(new TextEncoder().encode('scr'));
              s.error(new Error('broken off'));
            },
          }),
          { status: 200 },
        ),
      );
    const { answer, waits } = request('assets/a.js');
    await answer;
    expect(waits.length).toBeGreaterThan(0);
    expect(await settle(waits)).toEqual(waits.map(() => 'fulfilled'));
    expect(stored.size).toBe(0);
  });
});
