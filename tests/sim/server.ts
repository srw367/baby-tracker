// The real home server as a child process (tests/sim/sim_server.py), and the `fetch` that the app's own `sendHome`
// uses to reach it. 127.0.0.1 only. Made-up data only.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { vi } from 'vitest';

export const python = [
  process.env.BT_SERVER_PYTHON,
  join(resolve('server'), '.venv', 'Scripts', 'python.exe'),
  join(resolve('server'), '.venv', 'bin', 'python'),
].find((p): p is string => !!p && existsSync(p));

export interface StoredVersion {
  rev: number;
  table: 'entries' | 'places' | 'sharedSettings';
  id: string;
  record: Record<string, unknown>;
  phoneNo: string;
  seq: number;
  dropped: number;
  /** The rev of the version this one replaced, when a parent must be told. */
  beat: number | null;
}

export interface Dumped {
  server: string;
  counter: number;
  versions: StoredVersion[];
}

export interface SimServer {
  control<T = { ok: true }>(op: string, body?: Record<string, unknown>): Promise<T>;
  /** The server's clock for the next requests. */
  clock: { now: number };
  /** The process has ended (killed, or it crashed where the test asked it to). Waits for one that is just dying. */
  dead(): Promise<boolean>;
  kill(): Promise<void>;
  respawn(): Promise<void>;
  stop(): Promise<void>;
}

const portFree = (port: number) =>
  new Promise<boolean>((done) => {
    const probe = createServer()
      .once('error', () => done(false))
      .listen(port, '127.0.0.1', () => probe.close(() => done(true)));
  });

async function choosePort(first: number): Promise<number> {
  for (let port = first; port < first + 40; port++) if (await portFree(port)) return port;
  throw new Error(`no free port from ${first}`);
}

export async function startServer(): Promise<SimServer> {
  const folder = mkdtempSync(join(tmpdir(), 'bt-sim-'));
  let port = await choosePort(Number(process.env.BT_SERVER_PORT) || 8240);
  const nonce = randomUUID();
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  const clock = { now: 0 };
  let child: ChildProcess;
  let gone = false;

  async function launch(): Promise<void> {
    gone = false;
    child = spawn(python!, ['-B', resolve('tests/sim/sim_server.py'), folder, String(port), nonce], { stdio: ['pipe', 'pipe', 'inherit'] });
    const me = child;
    me.once('exit', () => {
      if (child === me) gone = true;
    });
    await once(me.stdout!, 'data'); // "ready"
    for (let i = 0; ; i++) {
      try {
        const { text } = await send('POST', '/__sim/who', {}, '{}');
        if ((JSON.parse(text) as { nonce?: string }).nonce !== nonce) throw new Error(`another server holds port ${port}`);
        return;
      } catch (e) {
        if (i > 600 || gone) throw e;
        await new Promise((r) => setTimeout(r, 25));
      }
    }
  }

  function send(
    method: string,
    path: string,
    headers: Record<string, string>,
    body: string | undefined,
    retry = true,
  ): Promise<{ status: number; text: string }> {
    return new Promise((done, fail) => {
      const req = http.request({ host: '127.0.0.1', port, method, path, headers, agent }, (res) => {
        const parts: Buffer[] = [];
        res.on('data', (c: Buffer) => parts.push(c));
        res.on('end', () => done({ status: res.statusCode!, text: Buffer.concat(parts).toString('utf8') }));
        res.on('error', fail);
      });
      req.on('error', (e: NodeJS.ErrnoException) => {
        // The server had closed an idle connection before this request left (Node's documented case).
        if (retry && req.reusedSocket && !gone && (e.code === 'ECONNRESET' || e.code === 'EPIPE')) {
          send(method, path, headers, body, false).then(done, fail);
        } else fail(e);
      });
      req.end(body);
    });
  }

  // Another test process may take the port between the look and the start: then the next one.
  for (let tries = 0; ; tries++) {
    try {
      await launch();
      break;
    } catch (e) {
      child!.kill('SIGKILL');
      agent.destroy();
      if (tries >= 5) throw e;
      port = await choosePort(port + 1);
    }
  }

  // The app's `sendHome` calls fetch with a path only, as when the home server serves the app.
  vi.stubEnv('BASE_URL', '/baby-tracker/');
  vi.stubGlobal('fetch', async (path: string, init: { method: string; body: string; headers: Record<string, string> }) => {
    const { status, text } = await send(init.method, path, { ...init.headers, 'x-sim-now': String(clock.now) }, init.body);
    return new Response(text, { status });
  });

  async function end(): Promise<void> {
    if (!gone && child.exitCode === null) {
      const exit = once(child, 'exit');
      child.kill('SIGKILL');
      await exit;
    }
    gone = true;
  }

  return {
    clock,
    async control<T>(op: string, body: Record<string, unknown> = {}) {
      const { status, text } = await send('POST', `/__sim/${op}`, { 'content-type': 'application/json' }, JSON.stringify(body));
      if (status !== 200) throw new Error(`control ${op}: ${status} ${text}`);
      return JSON.parse(text) as T;
    },
    async dead() {
      // A broken connection is often seen before the process is reported as ended.
      for (let i = 0; i < 200 && !gone && child.exitCode === null; i++) await new Promise((r) => setTimeout(r, 10));
      return gone || child.exitCode !== null;
    },
    kill: end,
    async respawn() {
      await end();
      await launch();
    },
    async stop() {
      await end();
      agent.destroy();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}
