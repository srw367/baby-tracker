// A made-up web server for the built app (dist/, port of the system's choosing), so that a test can change, hold or
// stall what it answers: a browser test can't reach the worker's requests in WebKit otherwise. Not a spec file.
import { readFileSync, readdirSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { extname, join, relative } from 'node:path';
import { test as base } from '@playwright/test';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

export const FILES = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => relative('dist', join(f.parentPath, f.name)).replaceAll('\\', '/'));
export const PRECACHED = FILES.filter((f) => f !== 'sw.js').sort();
export const SCRIPT = PRECACHED.find((f) => f.startsWith('assets/') && f.endsWith('.js'))!;

export interface Site {
  url: string;
  /** Answered instead of the built file, by path under the app. */
  other: Map<string, string>;
  /** The next request for this path is not answered until the returned function is called. */
  holdOnce(path: string): { asked: Promise<void>; release(): void };
  /** The next request for this path gets its headers and the start of the file, and never the rest. */
  stallOnce(path: string): { asked: Promise<void> };
}

export const test = base.extend<{ site: Site }>({
  site: async ({}, use) => {
    const other = new Map<string, string>();
    const holds = new Map<string, (res: ServerResponse, send: () => void) => void>();
    const server: Server = createServer((req, res) => {
      const path = new URL(req.url!, 'http://x').pathname.replace(/^\/baby-tracker\//, '') || 'index.html';
      const send = () => {
        const body = other.get(path) ?? (FILES.includes(path) ? readFileSync(join('dist', path)) : undefined);
        res.writeHead(body === undefined ? 404 : 200, { 'content-type': TYPES[extname(path)] ?? 'text/plain', 'cache-control': 'no-store' });
        res.end(body ?? 'not found');
      };
      const hold = holds.get(path);
      if (!hold) return send();
      holds.delete(path);
      hold(res, send);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    await use({
      url: `http://127.0.0.1:${(server.address() as { port: number }).port}/baby-tracker/`,
      other,
      holdOnce(path) {
        let release = () => {};
        const asked = new Promise<void>((done) => void holds.set(path, (_res, send) => ((release = send), done())));
        return { asked, release: () => release() };
      },
      stallOnce(path) {
        const asked = new Promise<void>(
          (done) =>
            void holds.set(path, (res) => {
              res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain', 'cache-control': 'no-store' });
              res.write(readFileSync(join('dist', path)).subarray(0, 100));
              done();
            }),
        );
        return { asked };
      },
    });
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  },
});

export const fileText = (path: string) => readFileSync(join('dist', path), 'utf8');
