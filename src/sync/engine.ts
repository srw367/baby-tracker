// When to sync and what to do with each answer (sync-and-server.md sections 2 and 3). No Dexie here: the rows are read
// and written through src/repo/sync.ts. No DOM: the caller tells it what happened (piece 6 shows the status).
import type { UtcMs, Uuid } from '../domain/types';
import type { Applied, Mismatch, PreparedRequest, RefusedRecord, SyncRepository } from '../repo/sync';
import type { Send, WireReply } from './http';
import { KEEPALIVE_MAX_BYTES, PROTOCOL, checkPairReply, checkSyncReply } from './protocol';
import type { PairReply, SyncTable } from './protocol';

export interface EngineDeps {
  repo: SyncRepository;
  send: Send;
  now(): UtcMs;
  /** A one-shot timer. Returns what cancels it. */
  after(ms: number, run: () => void): () => void;
  appVersion: string;
  deviceId: Uuid;
  /** `app-older` and `update-app`: look for the app's update. */
  onUpdateNeeded?(): void;
}

/** A fixed word, never data (P-09). `offline`: no answer, 30 s, 5xx. `bad-reply`: a 200 that can't be applied. */
export type SyncProblem =
  | 'offline'
  | 'not-connected'
  | 'server-older'
  | 'app-older'
  | 'update-app'
  | 'other-server'
  | 'too-big'
  | 'bad-request'
  | 'not-found'
  | 'bad-reply';

export interface SyncStatus {
  connected: boolean;
  problem: SyncProblem | null;
  lastSyncAt: UtcMs | null;
  /** Unsent rows; untouched defaults don't count. */
  waiting: number;
  refused: RefusedRecord[];
  damaged: number;
  /** This phone's clock minus the server's; null while the difference is 5 minutes or less. */
  clockFastMs: number | null;
  backupAt: UtcMs | null;
  mismatch: Mismatch[] | null;
}

export type ConnectResult =
  | { result: 'connected' }
  | { result: 'other-server'; join(): Promise<void> }
  | { result: 'bad-code' | 'device-in-use' | 'offline' | 'failed' };

export interface SyncEngine {
  connect(code: string): Promise<ConnectResult>;
  /** The app is usable after opening. */
  open(): void;
  /** The app came to the front, or online. */
  resume(): void;
  /** The app is left: what is unsent is sent at once with keepalive, and the on-screen timer stops. */
  hide(): void;
  /** A change was saved. */
  saved(): void;
  /** Rounds until nothing is left to send or fetch, or one fails. Never rejects. */
  syncNow(): Promise<void>;
  /**
   * A parent's pull (D-13): as `syncNow`, but a failed try leaves the automatic retries as they were. Resolves to whether
   * the sync happened. Never rejects.
   */
  pull(): Promise<boolean>;
  /** Resolves when the rounds started so far have ended. */
  settled(): Promise<void>;
  /**
   * `quick`: for the Home line. Only the unsent rows are counted; `damaged` is then 0. `'state'` counts nothing
   * (`waiting` is 0): what the first screen waits for.
   */
  status(quick?: boolean | 'state'): Promise<SyncStatus>;
  /** Removes the token. Entries, unsent changes and what was fetched stay; nothing is sent until connected again. */
  disconnect(): Promise<void>;
  /** Told when a request was answered or failed: `status()` may say something new. Returns what ends it. */
  onChange(listener: () => void): () => void;
  /** Cancels every timer. */
  stop(): void;
}

const SAVED_MS = 1_000;
const EVERY_MS = 120_000;
/** After failures; then every EVERY_MS. */
const RETRY_MS = [5_000, 15_000, 60_000];
const CLOCK_OFF_MS = 5 * 60_000;
/** Bounds for a server that keeps asking for more. */
const REQUESTS_MAX = 1_000;
const NEW_NUMBERS_MAX = 2;

/** What one answer meant: applied, thrown away (null), or a word. */
type Taken = Applied | SyncProblem | 'new-number' | null;
type Halt = 'not-connected' | 'other-server';

export function createSyncEngine(deps: EngineDeps): SyncEngine {
  const { repo, send, appVersion } = deps;
  let paired: Uuid | null = null; // the author the server gave; until then `deps.deviceId`, as it is now
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((l) => l());
  let problem: SyncProblem | null = null;
  let clockFastMs: number | null = null;
  let failures = 0;
  let onScreen = true;
  let halted = false;
  let cancelNext: (() => void) | null = null;
  let cancelSaved: (() => void) | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  let automatic = false; // a trigger of section 3.1 asks for the next round, not only a pull
  let through = false; // whether the last round ran through
  const underWay = new Set<Promise<void>>();
  // Both until the next start: records the server refused, and rows whose newer version this app can't read.
  const refused = new Map<string, RefusedRecord>();
  const held = new Map<string, { table: SyncTable; id: string }>();
  const skip = () => [...refused.values(), ...held.values()];

  function track(work: Promise<void>): void {
    underWay.add(work);
    void work.finally(() => underWay.delete(work));
  }

  function cancelTimers(): void {
    cancelNext?.();
    cancelSaved?.();
    cancelNext = cancelSaved = null;
  }

  function schedule(ms: number): void {
    cancelNext?.();
    cancelNext = null;
    if (!onScreen || halted) return;
    cancelNext = deps.after(ms, () => {
      cancelNext = null;
      void syncNow();
    });
  }

  /** `quiet`: only a pull asked for the try, so the retries stay as they were (D-13). */
  function fail(word: SyncProblem | null, quiet = false): false {
    if (word) problem = word;
    if (word === 'not-connected' || word === 'other-server') {
      halted = true;
      cancelTimers();
    } else if (!quiet) {
      failures += 1;
      schedule(RETRY_MS[failures - 1] ?? EVERY_MS);
    }
    tell();
    return false;
  }

  async function halt(sent: PreparedRequest, reason: Halt): Promise<Halt> {
    try {
      await repo.halt(sent, reason);
    } catch {
      // Not stored: the server says the same next time.
    }
    return reason;
  }

  async function take(sent: PreparedRequest, wire: WireReply): Promise<Taken> {
    const { status, body } = wire;
    if (status === 200) {
      const reply = checkSyncReply(body, sent.request);
      if (!reply) return 'bad-reply';
      let applied: Applied | null;
      try {
        applied = await repo.apply(sent, reply);
      } catch {
        return 'bad-reply';
      }
      if (!applied) return null;
      const ahead = deps.now() - reply.now;
      clockFastMs = Math.abs(ahead) > CLOCK_OFF_MS ? ahead : null;
      for (const r of applied.refused) refused.set(`${r.table}:${r.id}`, r);
      for (const h of applied.held) held.set(`${h.table}:${h.id}`, h);
      if (applied.stop === 'update-app') deps.onUpdateNeeded?.();
      return applied;
    }
    const code = codeOf(body);
    if (status === 401 && code === 'not-connected') return halt(sent, code);
    if (status === 409 && code === 'other-server') return halt(sent, code);
    if (status === 409 && code === 'new-number') {
      try {
        await repo.newNumber(sent);
      } catch {
        return 'bad-reply';
      }
      return code;
    }
    if (status === 409 && code === 'server-older') return code;
    if (status === 409 && code === 'app-older') {
      deps.onUpdateNeeded?.();
      return code;
    }
    if (status === 413) return 'too-big';
    if (status === 404) return 'not-found';
    if (status === 400 || status === 405) return 'bad-request';
    return status >= 500 ? 'offline' : 'bad-reply';
  }

  /** One request after another until nothing is left to send or fetch, or one fails (3.2). */
  async function round(quiet: boolean): Promise<boolean> {
    let limit: number | undefined;
    let tooBig = Infinity;
    let newNumbers = 0;
    let idleSince: number | null = null;
    for (let n = 0; n < REQUESTS_MAX; n++) {
      let sent: PreparedRequest | null;
      try {
        sent = await repo.prepare({ appVersion, skip: skip(), limit });
      } catch {
        return fail(null, quiet); // the request id could not be saved: nothing is sent
      }
      if (!sent) {
        cancelTimers();
        return false;
      }
      halted = false;
      let wire: WireReply;
      try {
        wire = await send({ call: 'sync', body: JSON.stringify(sent.request), token: sent.token });
      } catch {
        return fail('offline', quiet);
      }
      const taken = await take(sent, wire);
      const size = sent.request.push.length;
      if (taken === null) continue;
      if (taken === 'new-number') {
        if (++newNumbers > NEW_NUMBERS_MAX) return fail('bad-reply', quiet);
        continue;
      }
      if (taken === 'too-big') {
        // Half as many, as long as that still makes the request smaller.
        if (size <= 1 || size >= tooBig) return fail(taken, quiet);
        tooBig = size;
        limit = Math.floor(size / 2);
        continue;
      }
      if (typeof taken === 'string') return fail(taken, quiet);
      failures = 0;
      problem = taken.stop === 'update-app' ? 'update-app' : null;
      tell();
      if (taken.stop === 'update-app') break;
      if (taken.stop === 'lost-changes') {
        idleSince = null;
        continue;
      }
      if (!taken.more && !taken.unsent) break;
      // Nothing sent and nothing further fetched twice running: stop, rather than ask for ever.
      if (size === 0 && sent.request.since === idleSince) break;
      idleSince = size === 0 ? sent.request.since : null;
    }
    schedule(EVERY_MS);
    return true;
  }

  /** One run at a time: a call during one makes it go round once more. */
  function run(): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    const work = (async () => {
      do {
        again = false;
        const quiet = !automatic;
        automatic = false;
        try {
          through = await round(quiet);
        } catch {
          through = fail(null, quiet);
        }
      } while (again);
      running = null;
    })();
    running = work;
    track(work);
    return work;
  }

  function syncNow(): Promise<void> {
    automatic = true;
    return run();
  }

  /** What is unsent, once, with keepalive: the app is being left. */
  async function leave(): Promise<void> {
    try {
      const sent = await repo.prepare({ appVersion, skip: skip(), unsentOnly: true, maxBytes: KEEPALIVE_MAX_BYTES });
      if (!sent) return;
      let wire: WireReply;
      try {
        wire = await send({ call: 'sync', body: JSON.stringify(sent.request), token: sent.token, keepalive: true });
      } catch {
        problem = 'offline';
        return;
      }
      const taken = await take(sent, wire);
      if (typeof taken === 'string' && taken !== 'new-number') problem = taken;
    } catch {
      // Nothing was sent: the next start sends it.
    } finally {
      tell();
    }
  }

  /** What this engine remembers of one connection. */
  function forget(): void {
    problem = null;
    clockFastMs = null;
    failures = 0;
    refused.clear();
    held.clear();
  }

  function connected(pair: PairReply): void {
    paired = pair.deviceId;
    halted = false;
    forget();
    tell();
    void syncNow();
  }

  function show(): void {
    onScreen = true;
    void syncNow();
  }

  return {
    async connect(setupCode) {
      let wire: WireReply;
      try {
        const deviceId = paired ?? deps.deviceId;
        wire = await send({ call: 'pair', body: JSON.stringify({ protocol: PROTOCOL, code: setupCode, deviceId }) });
      } catch {
        return { result: 'offline' };
      }
      if (wire.status === 403) return { result: 'bad-code' };
      if (wire.status === 409 && codeOf(wire.body) === 'device-in-use') return { result: 'device-in-use' };
      if (wire.status >= 500) return { result: 'offline' };
      const pair = wire.status === 200 ? checkPairReply(wire.body) : null;
      if (!pair) return { result: 'failed' };
      try {
        if ((await repo.connect(pair)) === 'other-server') {
          return {
            result: 'other-server',
            join: async () => {
              await repo.connect(pair, { joinOther: true });
              connected(pair);
            },
          };
        }
      } catch {
        return { result: 'failed' };
      }
      connected(pair);
      return { result: 'connected' };
    },

    open: show,
    resume: show,

    hide() {
      onScreen = false;
      cancelTimers();
      track(leave());
    },

    saved() {
      if (cancelSaved || halted || !onScreen) return;
      cancelSaved = deps.after(SAVED_MS, () => {
        cancelSaved = null;
        void syncNow();
      });
    },

    syncNow,

    pull: () => run().then(() => through),

    async settled() {
      while (underWay.size > 0) await Promise.all([...underWay]);
    },

    async disconnect() {
      await repo.disconnect();
      halted = true;
      cancelTimers();
      forget();
      tell();
    },

    onChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    async status(quick) {
      const unsent = async () => ({ waiting: quick !== 'state' && (await repo.state()) ? await repo.waiting() : 0, damaged: 0 });
      const [state, counts] = await Promise.all([repo.state(), quick ? unsent() : repo.counts()]);
      // Never connected, or disconnected by a parent: there is nothing to say about the server.
      const off = state === null || state.stopped === 'disconnected';
      return {
        connected: state !== null && !state.stopped,
        problem: off ? null : ((state.stopped as SyncProblem | undefined) ?? problem),
        lastSyncAt: state?.lastSyncAt ?? null,
        waiting: counts.waiting,
        refused: [...refused.values()],
        damaged: counts.damaged,
        clockFastMs,
        backupAt: state?.backupAt ?? null,
        mismatch: state?.mismatch ?? null,
      };
    },

    stop() {
      onScreen = false;
      cancelTimers();
    },
  };
}

const codeOf = (body: unknown): unknown => (typeof body === 'object' && body !== null ? (body as { code?: unknown }).code : undefined);
