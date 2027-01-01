// The record of the last openings (#325, design pwa-shell.md 14.2 and 14.3): times, counts and fixed words, kept in
// localStorage on this phone only [P-09]. It must never slow or stop an opening: a quick start touches no storage before
// it is ready, and every entry point and callback swallows its own errors. To take it out: design 14.8.

export const OPENINGS_KEY = 'baby-tracker:openings';

export type OpeningWorker = 'none' | 'silent' | { wait: number; read: number; server: number };

export interface OpeningRow {
  t: number;
  marks: number[];
  seen: number;
  why?: 'update' | 'error' | 'left';
  blocked?: 1;
  worker?: OpeningWorker;
}

export interface OpeningEnv {
  storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  now(): number;
  elapsed(): number;
  doc: { readonly visibilityState: string; addEventListener(t: 'visibilitychange', cb: () => void): void };
  win: { addEventListener(t: 'pagehide', cb: () => void): void };
  worker(): { postMessage(m: unknown, ports: MessagePort[]): void } | null;
  applying(): boolean;
}

const MAX_ROWS = 20;
const SLOW_MS = 1000;
const REPLY_MS = 2000;
const T_FROM = Date.UTC(2026, 0, 1);
const T_BEFORE = Date.UTC(2100, 0, 1);

let clears = 0; // a start that was under way at a clear is not written again

const num = (v: unknown): v is number => Number.isFinite(v);

const quietly = (f: () => void) => (): void => {
  try {
    f();
  } catch {
    // no record, and the app opens as before
  }
};

/** A stored row is untrusted (the Pages origin is shared): only the known keys, numbers and words come back. */
function toRow(v: unknown): OpeningRow | null {
  if (!v || typeof v !== 'object') return null;
  const { t, marks, seen, why, blocked, worker } = v as Record<string, unknown>;
  if (!num(t) || t < T_FROM || t >= T_BEFORE || !num(seen)) return null;
  if (!Array.isArray(marks) || marks.length > 4) return null;
  if (!marks.every((m, i) => num(m) && m >= (i ? (marks[i - 1] as number) : 0))) return null;
  const row: OpeningRow = { t, marks: marks as number[], seen };
  if (why !== undefined) {
    if (why !== 'update' && why !== 'error' && why !== 'left') return null;
    row.why = why;
  }
  if (blocked !== undefined) {
    if (blocked !== 1) return null;
    row.blocked = 1;
  }
  if (worker === 'none' || worker === 'silent') row.worker = worker;
  else if (worker !== undefined) {
    const { wait, read, server } = (worker ?? {}) as Record<string, unknown>;
    if (!num(wait) || !num(read) || !num(server)) return null;
    row.worker = { wait, read, server };
  }
  return row;
}

function parse(text: string | null): OpeningRow[] {
  try {
    const list: unknown = JSON.parse(text ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.slice(0, MAX_ROWS).map(toRow).filter((r) => r !== null);
  } catch {
    return [];
  }
}

export function readOpenings(storage: OpeningEnv['storage']): OpeningRow[] {
  try {
    return parse(storage().getItem(OPENINGS_KEY));
  } catch {
    return [];
  }
}

export function clearOpenings(storage: OpeningEnv['storage']): void {
  clears += 1;
  quietly(() => storage().removeItem(OPENINGS_KEY))();
}

/** What the worker answered, or null if it says nothing about this start. */
function fromReply(data: unknown, t: number, begun: number): OpeningWorker | null {
  const r = data as { type?: unknown; shellAt?: unknown; handedAt?: unknown; server?: unknown } | null;
  // Asked for before boot() began and no more than 1 s before the page: anything else is another start's page.
  if (r?.type !== 'OPENING' || !num(r.shellAt) || r.shellAt < t - 1000 || r.shellAt > t + begun || !num(r.server)) return null;
  const read = num(r.handedAt) ? r.handedAt - r.shellAt : 0;
  return { wait: Math.max(0, Math.round(r.shellAt - t)), read: Math.max(0, Math.round(read)), server: r.server };
}

/** Called as boot() begins. mark(): end of parts 1, 2 and 3. ready(): end of part 4. failed(): the error screen. */
export function startOpeningLog(env: OpeningEnv) {
  const since = clears;
  const row: OpeningRow = { t: Math.round(env.now() - env.elapsed()), marks: [], seen: 0 };
  const ms = () => Math.round(env.elapsed());
  let saving = false; // slow or failed: each further step is saved
  let usable = false;
  let left = false;

  const save = () => {
    if (since !== clears) return;
    row.seen = ms();
    const store = env.storage();
    const others = parse(store.getItem(OPENINGS_KEY)).filter((r) => r.t !== row.t);
    store.setItem(OPENINGS_KEY, JSON.stringify([row, ...others].slice(0, MAX_ROWS)));
  };
  const step = () => {
    if (saving) save();
  };

  const timer = setTimeout(
    quietly(() => {
      saving = true;
      save();
    }),
    Math.max(0, SLOW_MS - env.elapsed()),
  );

  const leave = quietly(() => {
    if (usable) return;
    const how = env.applying() ? 'update' : 'left';
    left ||= how === 'left';
    if (row.why !== 'error') row.why = how; // "Try again" leaves the page too: the row stays an error
    save();
  });
  quietly(() => {
    env.doc.addEventListener('visibilitychange', quietly(() => {
      if (env.doc.visibilityState === 'hidden') leave();
    }));
    env.win.addEventListener('pagehide', leave);
  })();

  const ask = () => {
    const controller = env.worker();
    if (!controller) {
      row.worker = 'none';
      return save();
    }
    const { port1, port2 } = new MessageChannel();
    const answer = (worker: OpeningWorker) => {
      clearTimeout(limit);
      port1.close();
      row.worker = worker;
      save();
    };
    const limit = setTimeout(quietly(() => answer('silent')), REPLY_MS);
    port1.onmessage = (ev) => quietly(() => answer(fromReply(ev.data, row.t, row.marks[0] ?? 0) ?? 'silent'))();
    controller.postMessage({ type: 'OPENING' }, [port2]);
  };

  return {
    mark: quietly(() => {
      row.marks.push(ms());
      step();
    }),
    blocked: quietly(() => {
      row.blocked = 1;
      step();
    }),
    failed: quietly(() => {
      clearTimeout(timer);
      saving = true;
      row.why = 'error';
      save();
    }),
    ready: quietly(() => {
      clearTimeout(timer);
      usable = true;
      row.marks.push(ms());
      if (env.applying()) {
        // The update's reload is under way: this page goes soon, and the worker now in charge knows nothing of its start.
        row.why = 'update';
        return save();
      }
      if (left) row.why = 'left';
      else delete row.why;
      setTimeout(
        quietly(() => {
          save();
          ask();
        }),
        0,
      );
    }),
  };
}
