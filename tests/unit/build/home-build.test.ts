// P-01, P-09 (sync-and-server.md section 1): two builds of one commit. The Pages build (and the TEST copy of it) has no
// sync code, no address of the server's calls and no fetch outside the service worker. The home build has them.
// The words searched for are the calls' path, field names of the wire and the token header, which survive minification.
// The service worker may name `/api/` (it leaves those calls alone), so the path is looked for in the page code only.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, mergeConfig, type UserConfigExport } from 'vite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
// @ts-expect-error untyped .mjs script
import { listDist } from '../../../scripts/precache-manifest.mjs';
import { homeConfig } from '../../../vite.home.config';
import homeTrialConfig from '../../../vite.home.trial.config';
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
/** Words of the Connect screens (piece 6): in the home build only. */
const CONNECT_WORDS = ['Setup code', 'Home server', 'Was this backup made on this phone?', 'Not synced since'];
/** D-13 (issue #306), pull to sync: its words and the line's class, in the home build only. */
const PULL_WORDS = ['Pull down to sync', 'Let go to sync', 'pull-line'];
const directives = (html: string) =>
  Object.fromEntries(
    /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i
      .exec(html)![1]!.split(';')
      .map((d) => d.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...values]) => [name, values.join(' ')]),
  );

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

  test("P-09 the policy has connect-src 'none'", () => {
    expect(directives(files.find((f) => f.path === 'index.html')!.text)['connect-src']).toBe("'none'");
  });

  test('P-01 nothing of Connect is in any file', () => {
    for (const f of files) for (const word of CONNECT_WORDS) expect(f.text.includes(word), `${f.path}: ${word}`).toBe(false);
  });

  test('D-13.12 nothing of pull to sync is in any file', () => {
    for (const f of files) for (const word of PULL_WORDS) expect(f.text.includes(word), `${f.path}: ${word}`).toBe(false);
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

  test.each(CONNECT_WORDS)('D-06 the home build has Connect: %s', async (word) => {
    expect(await page()).toContain(word);
  }, 120_000);

  test.each(PULL_WORDS)('D-13.13 the home build has pull to sync: %s', async (word) => {
    expect(await page()).toContain(word);
  }, 120_000);

  test("P-09 P-01 the home policy allows connections to its own origin only, and is otherwise the Pages policy", async () => {
    await page();
    const home = directives(readFileSync(join(root, 'home', 'index.html'), 'utf8'));
    expect(home).toEqual({ ...directives(readFileSync(resolve('index.html'), 'utf8')), 'connect-src': "'self'" });
  }, 120_000);

  // The TEST copy (#260) is built from its own config files, so it gets its own look.
  let trial: Promise<string> | undefined;
  test.each(PULL_WORDS)('D-13.13 the home trial build has pull to sync: %s', async (word) => {
    expect(await (trial ??= buildHomeTrial())).toContain(word);
  }, 120_000);
  async function buildHomeTrial(): Promise<string> {
    const dir = join(root, 'home-trial');
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const config = homeTrialConfig as UserConfigExport;
      const own = await (typeof config === 'function' ? config({ command: 'build', mode: 'production' }) : config);
      await build({ ...mergeConfig(own, { build: { outDir: dir, emptyOutDir: true } }), configFile: false, logLevel: 'error' });
      await build({ ...swConfig(dir), configFile: false, logLevel: 'error' });
    } finally {
      process.env.NODE_ENV = env;
    }
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toContain('<title>Baby TEST</title>'); // the trial, not the home build
    return read(dir).filter((f) => isPageCode(f.path)).map((f) => f.text).join('\n');
  }

  test('P-09 N-04 the built home app passes its bundle check, within 200 kB', async () => {
    await page();
    const r = spawnSync(process.execPath, [resolve('scripts/check-bundle.mjs'), join(root, 'home'), '--home'], { encoding: 'utf8' });
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('budget 200 kB');
  }, 120_000);
});
