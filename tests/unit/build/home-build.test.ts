// P-01, P-09 (sync-and-server.md section 1): two builds of one commit. The Pages build (and the TEST copy of it) has no
// sync code, no address of the server's calls and no fetch outside the service worker. The home build has them.
// The words searched for are the calls' path, field names of the wire and the token header, which survive minification.
// The service worker may name `/api/` (it leaves those calls alone), so the path is looked for in the page code only.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, mergeConfig } from 'vite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
// @ts-expect-error untyped .mjs script
import { listDist } from '../../../scripts/precache-manifest.mjs';
import { homeConfig } from '../../../vite.home.config';
import { swConfig } from '../../../vite.sw.config';
import { buildApp } from '../../support/build-app';

const root = mkdtempSync(join(tmpdir(), 'bt-home-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const read = (dir: string) =>
  (listDist(dir) as { path: string; bytes: Buffer }[])
    .filter((f) => !f.path.endsWith('.png'))
    .map((f) => ({ path: f.path, text: f.bytes.toString('utf8') }));
const SYNC_WORDS = ['phoneNo', 'requestIds', 'Bearer '];
const CALLS_PATH = 'api/';
const isPageCode = (path: string) => path.endsWith('.js') && path !== 'sw.js';
const FETCH = /\bfetch\s*\(/;

describe.each(['release', 'trial'] as const)('P-01 the %s build for GitHub Pages has no sync', (kind) => {
  let files: { path: string; text: string }[];
  beforeAll(async () => {
    const dir = join(root, kind);
    await buildApp(kind, dir);
    files = read(dir);
  }, 120_000);

  test('P-01 no field of the wire or token header in any file, and no server call path in the page code', () => {
    expect(files.filter((f) => isPageCode(f.path)).length).toBeGreaterThan(0);
    for (const f of files) for (const word of SYNC_WORDS) expect(f.text.includes(word), `${f.path}: ${word}`).toBe(false);
    for (const f of files.filter((x) => isPageCode(x.path))) expect(f.text.includes(CALLS_PATH), f.path).toBe(false);
  });

  test('P-09 only the service worker has a fetch', () => {
    expect(files.filter((f) => isPageCode(f.path) && FETCH.test(f.text)).map((f) => f.path)).toEqual([]);
  });
});

describe('D-02 the home build has the sync code', () => {
  // Built once, at the first test that needs it: a failed build then fails each test.
  let built: Promise<string> | undefined;
  const page = () => (built ??= buildHome());
  async function buildHome(): Promise<string> {
    const dir = join(root, 'home');
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await build({ ...mergeConfig(homeConfig(dir), {}), configFile: false, logLevel: 'error' });
      await build({ ...swConfig(dir), configFile: false, logLevel: 'error' });
    } finally {
      process.env.NODE_ENV = env;
    }
    return read(dir).filter((f) => isPageCode(f.path)).map((f) => f.text).join('\n');
  }

  test.each([...SYNC_WORDS, CALLS_PATH])('D-02 the page code has %s', async (word) => {
    expect(await page()).toContain(word);
  }, 120_000);

  test('D-02 the page code has its one fetch', async () => {
    expect(await page()).toMatch(FETCH);
  }, 120_000);
});
