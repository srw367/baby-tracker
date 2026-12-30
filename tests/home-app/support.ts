// The home build against the real home server (tests/sim/sim_server.py: baby_server's own app, store and `serve`, with
// controls for setup codes and revoking). One server per worker, a new database per test, 127.0.0.1 only, ports from
// 8320, the database in a temporary folder. The server ends when its standard input closes. Made-up data only.
//
// SELECTOR ASSUMPTIONS (the design gives no markup):
//  - Settings has a heading "Home server", a textbox "Setup code" and a button "Connect"; once connected it says
//    "Connected to the home server."
//  - The header line and the answers are plain text and <button>s in <main>.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { btn, fixClock, getAll, main, open, STORE_DB, T } from '../integration/twice-support';

export * from '../integration/twice-support';

export { expect };

export const CODE_A = 'ABCDEFGH23';
export const CODE_B = 'MNPQRSTV45';
export const WRONG = 'ZZZZZZZZZZ';

const python = [
  process.env.BT_SERVER_PYTHON,
  join(resolve('server'), '.venv', 'Scripts', 'python.exe'),
  join(resolve('server'), '.venv', 'bin', 'python'),
].find((p): p is string => !!p && existsSync(p));

export interface Version {
  table: string;
  id: string;
  record: Record<string, unknown>;
}

export interface Server {
  url: string;
  control<R = unknown>(op: string, body?: Record<string, unknown>): Promise<R>;
  code(phone: 'iphone' | 'android', code: string): Promise<unknown>;
  versions(): Promise<Version[]>;
  /** The newest version of one entry, or undefined. */
  newest(id: string): Promise<Record<string, unknown> | undefined>;
}

const portFree = (port: number) =>
  new Promise<boolean>((done) => {
    const probe = createServer()
      .once('error', () => done(false))
      .listen(port, '127.0.0.1', () => probe.close(() => done(true)));
  });

async function launch(first: number) {
  if (!python) throw new Error('no Python for the home server: make server/.venv or set BT_SERVER_PYTHON');
  const folder = mkdtempSync(join(tmpdir(), 'bt-home-e2e-'));
  cpSync(resolve('dist-home'), join(folder, 'app'), { recursive: true });
  let child: ChildProcess | undefined;
  const stop = async () => {
    if (child && child.exitCode === null) {
      const exit = once(child, 'exit');
      child.kill('SIGKILL');
      await exit;
    }
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  for (let port = first; port < first + 40; port++) {
    if (!(await portFree(port))) continue;
    const nonce = randomUUID();
    child = spawn(python, ['-B', resolve('tests/sim/sim_server.py'), folder, String(port), nonce], { stdio: ['pipe', 'pipe', 'inherit'] });
    const root = `http://127.0.0.1:${port}`;
    const control = async <R>(op: string, body: Record<string, unknown> = {}): Promise<R> => {
      const res = await fetch(`${root}/__sim/${op}`, { method: 'POST', body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`control ${op}: ${res.status} ${await res.text()}`);
      return (await res.json()) as R;
    };
    await Promise.race([once(child.stdout!, 'data'), once(child, 'exit')]);
    for (let i = 0; i < 400 && child.exitCode === null; i++) {
      // Another process's server on this port would answer with another nonce.
      if ((await control<{ nonce: string }>('who').catch(() => null))?.nonce === nonce) return { port, control, stop };
      await new Promise((r) => setTimeout(r, 25));
    }
    child.kill('SIGKILL');
  }
  await stop();
  throw new Error(`no home server from port ${first}`);
}

type Phone = { context: BrowserContext; page: Page };

export const test = base.extend<{ server: Server; newPhone: () => Promise<Phone> }, { launched: Awaited<ReturnType<typeof launch>> }>({
  launched: [
    async ({}, use, info) => {
      const server = await launch(8320 + info.parallelIndex);
      await use(server);
      await server.stop();
    },
    { scope: 'worker' },
  ],
  server: async ({ launched }, use) => {
    const name = `t${randomUUID().slice(0, 8)}`;
    const { control } = launched;
    await control('new', { name, server: randomUUID() });
    const versions = async () => (await control<{ versions: Version[] }>('dump', { after: 0 })).versions;
    await use({
      url: `http://127.0.0.1:${launched.port}/baby-tracker/`,
      control,
      code: (phone, code) => control('code', { phone, code, now: T }),
      versions,
      newest: async (id) => (await versions()).filter((v) => v.id === id).at(-1)?.record,
    });
  },
  baseURL: async ({ server }, use) => {
    await use(server.url);
  },
  /** Each call is another phone: its own storage, the clock fixed at T on the phone and on the server. */
  newPhone: async ({ browser, baseURL, contextOptions }, use, info) => {
    const made: BrowserContext[] = [];
    // What the app reports of itself and carries on (a read Home can do without): no test may pass over one.
    const failures: string[] = [];
    await use(async () => {
      const context = await browser.newContext({
        ...contextOptions,
        ...info.project.use,
        baseURL,
        timezoneId: 'America/New_York',
        extraHTTPHeaders: { 'x-sim-now': String(T) },
      });
      made.push(context);
      context.on('console', (m) => {
        if (m.type() === 'error' && m.text().startsWith('bt: ')) failures.push(m.text());
      });
      await fixClock(context);
      const page = await context.newPage();
      await open(page, baseURL, '#/');
      return { context, page };
    });
    for (const context of made) await context.close();
    expect(failures).toEqual([]);
  },
});

export const setupCode = (page: Page) => main(page).getByRole('textbox', { name: 'Setup code' });
export const connected = (page: Page) => main(page).getByText('Connected to the home server.', { exact: true });
export const synced = (page: Page) => page.getByText(/^Synced (just now|\d+ min ago)/);
export const NOT_CONNECTED = 'This phone is not connected to the home server.';

export async function typeCode(page: Page, baseURL: string, code: string) {
  await open(page, baseURL, '#/settings');
  await setupCode(page).fill(code);
  await btn(page, 'Connect').click();
}

export async function connect(server: Server, page: Page, phone: 'iphone' | 'android', code: string) {
  await server.code(phone, code.toUpperCase()); // as `phones add` stores it: capitals
  await typeCode(page, server.url, code);
  await expect(connected(page)).toBeVisible();
}

/** What a phone does when it comes back online: one of the triggers of section 3.1. */
export const syncNow = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')));

export async function stored(page: Page, id: string) {
  return (await getAll<Record<string, unknown>>(page, 'entries')).find((e) => e.id === id);
}

/** Waits until the phone holds the entry and `check` is true of it. */
export async function arrives(page: Page, id: string, check: (e: Record<string, unknown>) => boolean = () => true) {
  await expect
    .poll(
      async () => {
        const e = await stored(page, id);
        return !!e && check(e);
      },
      { message: `entry ${id} arrives` },
    )
    .toBe(true);
}

/** The phone's author id, written as an import's "Yes" leaves it. */
export async function putDeviceId(page: Page, id: string) {
  await page.evaluate(
    ([db, value]) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(db!);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const tx = req.result.transaction('deviceMeta', 'readwrite');
          tx.objectStore('deviceMeta').put({ key: 'deviceId', value });
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('write failed'));
        };
      }),
    [STORE_DB, id] as const,
  );
}
