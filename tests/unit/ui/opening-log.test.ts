// #325, design pwa-shell.md 14.2 and 14.3: the record of the last openings. Storage, clocks, page events and the worker
// are all made up and handed in. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'baby-tracker:openings';
const T = Date.parse('2027-01-16T03:00:00Z'); // when the made-up page began
const BEGIN = 100; // ms after T at which boot() begins

interface Row {
  t: number;
  marks: number[];
  seen: number;
  why?: string;
  blocked?: number;
  worker?: unknown;
}
interface Log {
  mark(): void;
  blocked(): void;
  failed(): void;
  ready(): void;
}
interface Module {
  startOpeningLog(env: unknown): Log;
  readOpenings(storage: () => unknown): Row[];
  clearOpenings(storage: () => unknown): void;
}

// A variable path, so that each test fails by name while the module does not exist.
const PATH = '../../../src/ui/opening-log';
let lib: Module;

function world() {
  const data = new Map<string, string>();
  const store = {
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => void data.set(k, v)),
    removeItem: vi.fn((k: string) => void data.delete(k)),
  };
  const listeners: Record<string, Array<() => void>> = { visibilitychange: [], pagehide: [] };
  const on = (t: string, cb: () => void) => void listeners[t]!.push(cb);
  const w = {
    data,
    store,
    visibility: 'visible',
    applying: false,
    /** What the worker answers; undefined: nothing. */
    reply: undefined as unknown,
    asked: [] as unknown[],
    controller: true,
    env: {
      storage: vi.fn(() => store),
      now: () => Date.now(),
      elapsed: () => Date.now() - T,
      doc: {
        get visibilityState() {
          return w.visibility;
        },
        addEventListener: on,
      },
      win: { addEventListener: on },
      worker: () =>
        w.controller
          ? {
              postMessage(m: unknown, ports: MessagePort[]) {
                w.asked.push(m);
                if (w.reply !== undefined) ports[0]!.postMessage(w.reply);
              },
            }
          : null,
      applying: () => w.applying,
    },
    fire: (t: string) => listeners[t]!.forEach((cb) => cb()),
    rows: (): Row[] => JSON.parse(data.get(KEY) ?? '[]'),
  };
  return w;
}
type World = ReturnType<typeof world>;

/** Real turns of the event loop, for the message ports; the fake clock does not move. */
const deliver = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};
const at = async (ms: number) => vi.advanceTimersByTimeAsync(T + ms - Date.now());
const start = (w: World) => lib.startOpeningLog(w.env);
/** A quick start: parts end at 400, 410, 600 and 700 ms. */
async function quick(w: World) {
  const log = start(w);
  for (const ms of [400, 410, 600]) {
    await at(ms);
    log.mark();
  }
  await at(700);
  log.ready();
  return log;
}
const reply = (over: object = {}) => ({ type: 'OPENING', shellAt: T + 20, handedAt: T + 60, server: 0, ...over });
const row = (over: Partial<Row> = {}): Row => ({ t: T - 60_000, marks: [10, 20, 30, 40], seen: 40, ...over });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(T + BEGIN);
  lib = await import(/* @vite-ignore */ PATH);
});
afterEach(() => void vi.useRealTimers());

describe('when the record is saved', () => {
  it('N-04.29 a quick start touches no storage before ready, then leaves one row with four rising marks', async () => {
    const w = world();
    w.reply = reply();
    const log = start(w);
    for (const ms of [400, 410, 600]) {
      await at(ms);
      log.mark();
    }
    await at(700);
    expect(w.env.storage).not.toHaveBeenCalled();
    log.ready();
    expect(w.env.storage, 'saved after ready, not in it').not.toHaveBeenCalled();
    await at(701);
    await deliver();
    await at(5000); // past the 1 s timer and the reply limit: still the one row
    expect(w.rows()).toHaveLength(1);
    expect(w.rows()[0]).toMatchObject({ t: T, marks: [400, 410, 600, 700] });
    expect(w.rows()[0]!.why).toBeUndefined();
  });

  it.each([
    ['app files', 0],
    ['the update check', 1],
    ['saved data', 2],
    ['the first screen', 3],
  ])('N-04.30 a start stuck in %s is on record after 1 s with the finished parts', async (_part, done) => {
    const w = world();
    const log = start(w);
    const marks: number[] = [];
    for (let i = 0; i < done; i++) {
      await at(200 + i * 100);
      log.mark();
      marks.push(200 + i * 100);
    }
    await at(999);
    expect(w.env.storage).not.toHaveBeenCalled();
    await at(1000); // 1 s after t, not after boot began
    expect(w.rows()).toEqual([expect.objectContaining({ t: T, marks, seen: 1000 })]);
  });

  it('N-04.30 after 1 s each further mark is saved at once, in the same row', async () => {
    const w = world();
    w.data.set(KEY, JSON.stringify([row()]));
    const log = start(w);
    await at(1500);
    log.mark();
    expect(w.rows().map((r) => r.marks)).toEqual([[1500], [10, 20, 30, 40]]);
    await at(2500);
    log.mark();
    expect(w.rows().map((r) => r.marks)).toEqual([[1500, 2500], [10, 20, 30, 40]]);
  });

  it('N-04.30 the error screen gives why "error", also before 1 s', async () => {
    const w = world();
    const log = start(w);
    await at(300);
    log.mark();
    log.failed();
    expect(w.rows()).toEqual([expect.objectContaining({ marks: [300], why: 'error' })]);
  });

  it('N-04.30 pagehide while a new version is being applied gives "update"', async () => {
    const w = world();
    start(w);
    w.applying = true;
    await at(300);
    w.fire('pagehide');
    expect(w.rows()).toEqual([expect.objectContaining({ why: 'update' })]);
  });

  it.each(['pagehide', 'visibilitychange'])('N-04.30 %s to hidden before usable gives "left"', async (event) => {
    const w = world();
    start(w);
    w.visibility = 'hidden';
    await at(300);
    w.fire(event);
    expect(w.rows()).toEqual([expect.objectContaining({ marks: [], seen: 300, why: 'left' })]);
  });

  it('N-04.30 becoming visible is not leaving', async () => {
    const w = world();
    start(w);
    w.fire('visibilitychange');
    expect(w.env.storage).not.toHaveBeenCalled();
  });

  it('N-04.30 a start that recovers behind the timeout screen gets four marks and loses "error"', async () => {
    const w = world();
    const log = start(w);
    await at(200);
    log.mark();
    await at(300);
    log.mark();
    await at(4300);
    log.failed();
    await at(5000);
    log.mark();
    await at(5100);
    log.ready();
    await at(5101);
    expect(w.rows()).toEqual([expect.objectContaining({ marks: [200, 300, 5000, 5100] })]);
    expect(w.rows()[0]!.why).toBeUndefined();
  });

  it('N-04.30 "left" stays on a start that then gets its four marks', async () => {
    const w = world();
    const log = start(w);
    w.visibility = 'hidden';
    w.fire('visibilitychange');
    w.visibility = 'visible';
    for (const ms of [8000, 8100, 8200]) {
      await at(ms);
      log.mark();
    }
    await at(8300);
    log.ready();
    await at(8301);
    expect(w.rows()).toEqual([expect.objectContaining({ marks: [8000, 8100, 8200, 8300], why: 'left' })]);
  });

  it('N-04.30 leaving after ready changes nothing', async () => {
    const w = world();
    await quick(w);
    await at(701);
    w.visibility = 'hidden';
    await at(900);
    w.fire('visibilitychange');
    w.fire('pagehide');
    expect(w.rows()[0]!.why).toBeUndefined();
  });

  it('N-04.30 ready while the update\u2019s reload is under way: why "update" stays, saved at once, the worker is not asked', async () => {
    const w = world();
    const log = start(w);
    await at(300);
    log.mark();
    w.applying = true;
    for (const ms of [1400, 1500]) {
      await at(ms);
      log.mark();
    }
    await at(1600);
    log.ready();
    expect(w.rows()[0], 'at once: the page may be gone before a later save').toMatchObject({ marks: [300, 1400, 1500, 1600], why: 'update' });
    w.fire('pagehide');
    await at(5000);
    expect(w.rows()).toHaveLength(1);
    expect(w.rows()[0]!.why).toBe('update');
    expect(w.asked, 'the worker of the new version knows nothing of this start').toEqual([]);
  });

  it.each(['pagehide', 'visibilitychange'])('N-04.30 "Try again" after the error screen, seen as %s: the row stays an error', async (event) => {
    const w = world();
    const log = start(w);
    await at(400);
    log.failed();
    w.visibility = 'hidden';
    w.fire(event);
    expect(w.rows()[0]!.why).toBe('error');
  });

  it('N-04.31 a start under way when the list is cleared is not written again', async () => {
    const w = world();
    const log = start(w);
    await at(1500); // late: on record already
    expect(w.rows()).toHaveLength(1);
    lib.clearOpenings(w.env.storage);
    log.mark();
    log.blocked();
    w.fire('pagehide');
    log.ready();
    await at(5000);
    expect(w.rows()).toEqual([]);
  });

  it('N-04.30 a blocked database is marked on the row', async () => {
    const w = world();
    const log = start(w);
    log.blocked();
    await at(1000);
    expect(w.rows()[0]!.blocked).toBe(1);
  });
});

describe('the stored list', () => {
  it('N-04.31 keeps at most 20 rows, newest first', async () => {
    const w = world();
    const old = Array.from({ length: 20 }, (_, i) => row({ t: T - (i + 1) * 60_000 }));
    w.data.set(KEY, JSON.stringify(old));
    await quick(w);
    await at(701);
    expect(w.rows().map((r) => r.t)).toEqual([T, ...old.slice(0, 19).map((r) => r.t)]);
    expect(lib.readOpenings(w.env.storage)).toHaveLength(20);
  });

  it('N-04.31 reads at most 20 rows', () => {
    const w = world();
    w.data.set(KEY, JSON.stringify(Array.from({ length: 25 }, (_, i) => row({ t: T - i * 1000 }))));
    expect(lib.readOpenings(w.env.storage)).toHaveLength(20);
  });

  it.each(['not json', '{"a":1}', '7', 'null', '"rows"'])('N-04.31 a stored %s is dropped, and the next start is recorded', async (text) => {
    const w = world();
    w.data.set(KEY, text);
    expect(lib.readOpenings(w.env.storage)).toEqual([]);
    await quick(w);
    await at(701);
    expect(w.rows()).toHaveLength(1);
  });

  const good = JSON.stringify(row());
  const bad: [string, string][] = [
    ['null', 'null'],
    ['a number', '7'],
    ['no t', JSON.stringify({ marks: [1], seen: 1 })],
    ['a text t', JSON.stringify({ ...row(), t: '1' })],
    ['an infinite t', good.replace(/"t":\d+/, '"t":1e999')],
    ['a t in 1970', JSON.stringify(row({ t: 0 }))],
    ['a t in 2128', JSON.stringify(row({ t: 5e12 }))],
    ['marks that are not a list', JSON.stringify({ ...row(), marks: '10' })],
    ['five marks', JSON.stringify(row({ marks: [1, 2, 3, 4, 5] }))],
    ['falling marks', JSON.stringify(row({ marks: [20, 10] }))],
    ['a negative mark', JSON.stringify(row({ marks: [-1] }))],
    ['a text mark', JSON.stringify({ ...row(), marks: ['10'] })],
    ['an infinite mark', good.replace('[10,20,30,40]', '[1e999]')],
    ['no seen', JSON.stringify({ t: T, marks: [] })],
    ['an unknown why', JSON.stringify(row({ why: 'crash' }))],
    ['an unknown blocked', JSON.stringify(row({ blocked: 2 }))],
    ['an unknown worker word', JSON.stringify(row({ worker: 'yes' }))],
    ['a worker with a text', JSON.stringify(row({ worker: { wait: '1', read: 0, server: 0 } }))],
    ['a worker without read', JSON.stringify(row({ worker: { wait: 1, server: 0 } }))],
    ['a worker with an infinite number', JSON.stringify(row({ worker: { wait: 1, read: 2, server: 0 } })).replace('"read":2', '"read":1e999')],
  ];
  it.each(bad)('N-04.31 a row with %s is dropped, the good one stays', (_name, text) => {
    const w = world();
    w.data.set(KEY, `[${text},${good}]`);
    expect(lib.readOpenings(w.env.storage)).toEqual([row()]);
  });

  it('N-04.31 equal marks and every known word and shape are accepted', () => {
    const w = world();
    const rows = [
      row({ marks: [10, 10, 10, 10] }),
      row({ marks: [], why: 'left' }),
      row({ why: 'error', blocked: 1 }),
      row({ why: 'update', worker: 'none' }),
      row({ worker: 'silent' }),
      row({ worker: { wait: 0, read: 4000, server: 2 } }),
    ];
    w.data.set(KEY, JSON.stringify(rows));
    expect(lib.readOpenings(w.env.storage)).toEqual(rows);
  });

  it('N-04.31 clearOpenings empties the list', () => {
    const w = world();
    w.data.set(KEY, JSON.stringify([row()]));
    lib.clearOpenings(w.env.storage);
    expect(lib.readOpenings(w.env.storage)).toEqual([]);
  });

  const boom = () => {
    throw new Error('SecurityError');
  };
  const breaks: [string, (w: World) => void][] = [
    ['access', (w) => w.env.storage.mockImplementation(boom)],
    ['getItem', (w) => w.store.getItem.mockImplementation(boom)],
    ['setItem', (w) => w.store.setItem.mockImplementation(boom)],
    ['removeItem', (w) => w.store.removeItem.mockImplementation(boom)],
  ];
  it.each(breaks)('N-04.31 localStorage that throws on %s: no error gets out, at any call', async (_name, broken) => {
    const w = world();
    broken(w);
    const log = start(w);
    await at(1500); // the 1 s timer: an error in it would be thrown here
    log.mark();
    log.blocked();
    log.failed();
    w.visibility = 'hidden';
    w.fire('visibilitychange');
    w.fire('pagehide');
    log.ready();
    await at(5000);
    expect(() => lib.readOpenings(w.env.storage)).not.toThrow();
    expect(() => lib.clearOpenings(w.env.storage)).not.toThrow();
  });

  it('N-04.31 an error in a page event listener does not get out', () => {
    const w = world();
    Object.defineProperty(w.env, 'applying', { value: boom });
    Object.defineProperty(w.env.doc, 'visibilityState', { get: boom });
    expect(() => {
      start(w);
      w.fire('visibilitychange');
      w.fire('pagehide');
    }).not.toThrow();
  });

  it.each([
    ['no worker to be had', (w: World) => void (w.env.worker = boom)],
    ['a worker that cannot be asked', (w: World) => void (w.env.worker = () => ({ postMessage: boom }))],
    ['an answer of null', (w: World) => void (w.reply = null)],
    ['an answer of another shape', (w: World) => void (w.reply = 'yes')],
  ])('N-04.31 %s: the start is still recorded and no error gets out', async (_name, broken) => {
    const w = world();
    broken(w);
    await quick(w);
    await at(701);
    await deliver(); // an error in the reply's listener would fail the run as uncaught
    await at(5000);
    expect(w.rows()).toHaveLength(1);
  });
});

describe('what the worker says', () => {
  async function answered(answer: unknown) {
    const w = world();
    w.reply = answer;
    await quick(w);
    await at(701);
    await deliver();
    return w;
  }

  it('N-04.32 wait, read and server are stored: asked at 200 ms, handed over 4,000 ms later, 2 files', async () => {
    const w = await answered(reply({ shellAt: T + 200, handedAt: T + 4200, server: 2 }));
    expect(w.rows()[0]!.worker).toEqual({ wait: 200, read: 4000, server: 2 });
    expect(w.asked).toEqual([{ type: 'OPENING' }]);
  });

  it('N-04.32 a page asked for up to 1 s before t is this start, with wait 0', async () => {
    const w = await answered(reply({ shellAt: T - 1000, handedAt: T - 500 }));
    expect(w.rows()[0]!.worker).toEqual({ wait: 0, read: 500, server: 0 });
  });

  it('N-04.32 a page asked for after boot() began is another window\u2019s: "silent"', async () => {
    const w = await answered(reply({ shellAt: T + 401, handedAt: T + 450 })); // the first mark is at 400 ms
    expect(w.rows()[0]!.worker).toBe('silent');
  });

  it('N-04.32 a page asked for as boot() began is this start', async () => {
    const w = await answered(reply({ shellAt: T + 400, handedAt: T + 400 }));
    expect(w.rows()[0]!.worker).toEqual({ wait: 400, read: 0, server: 0 });
  });

  it('N-04.32 no handedAt gives read 0', async () => {
    const w = await answered(reply({ handedAt: null }));
    expect(w.rows()[0]!.worker).toEqual({ wait: 20, read: 0, server: 0 });
  });

  it.each([
    ['from an earlier start', reply({ shellAt: T - 1001 })],
    ['with no page asked (the worker was restarted)', reply({ shellAt: null, handedAt: null })],
    ['that never comes', undefined],
  ])('N-04.32 an answer %s gives "silent" 2 s after ready', async (_name, answer) => {
    const w = await answered(answer);
    await at(2700);
    expect(w.rows()[0]!.worker).toBe('silent');
  });

  it('N-04.32 "silent" is not written before the 2 s are over', async () => {
    const w = await answered(undefined);
    await at(2699);
    expect(w.rows()[0]!.worker).toBeUndefined();
  });

  it('N-04.32 no controller gives "none"', async () => {
    const w = world();
    w.controller = false;
    await quick(w);
    await at(701);
    expect(w.rows()[0]!.worker).toBe('none');
  });
});

describe('what a row may hold', () => {
  it('P-09.S50 a stored row has only the listed keys, with numbers and the fixed words, whatever the worker sends', async () => {
    const w = world();
    w.reply = { ...reply(), url: 'https://example.test/x', error: 'made-up error text', device: 'made-up id' };
    const log = start(w);
    log.blocked();
    w.visibility = 'hidden';
    w.fire('visibilitychange');
    for (const ms of [400, 410, 600]) {
      await at(ms);
      log.mark();
    }
    await at(700);
    log.ready();
    await at(701);
    await deliver();
    const [saved] = w.rows();
    expect(Object.keys(saved!).sort()).toEqual(['blocked', 'marks', 'seen', 't', 'why', 'worker']);
    expect(saved).toMatchObject({ t: T, marks: [400, 410, 600, 700], why: 'left', blocked: 1 });
    expect(Number.isFinite(saved!.seen)).toBe(true);
    expect(saved!.worker).toEqual({ wait: 20, read: 40, server: 0 });
    expect([...w.data.keys()]).toEqual([KEY]);
  });

  it('P-09.S50 other keys in a stored row are not read back or written again', async () => {
    const w = world();
    w.data.set(KEY, JSON.stringify([{ ...row(), name: 'made-up name' }]));
    await quick(w);
    await at(701);
    expect(w.data.get(KEY)).not.toContain('made-up name');
    expect(JSON.stringify(lib.readOpenings(w.env.storage))).not.toContain('made-up name');
  });
});
