// F-02.18 (#40, decision 135 item 5, ADR 0026 J; design entry-logging-ui 10 "Decisions for #40"): createStartedChange after the
// screen was left, and Undo as one write per tap.
//
// The unit-test environment is Node (no DOM library), so a tiny stand-in for `document` is installed for each test (as in
// rating-ask.test.ts). The time control (components/time-field) is replaced by a stub that only hands back the `onChange` the
// component gave it, so a test can "pick" a Started time. `writes` is a fake RunningWrites whose queue is HELD: a queued write
// runs only when the test calls release(), so "the tap happened, then the screen was left, then the queue ran" can be staged
// exactly. Like the real one it calls `onSettled` for every write and returns { ok, retryable } outcomes, and routes a
// 'start-changed' conflict to `onStartChanged`; other failures go to a recorded screen handler.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ConflictError } from '../../../src/repo/errors';

const stub = vi.hoisted(() => ({ opts: [] as Array<{ onChange(c: unknown): void }> }));
vi.mock('../../../src/ui/components/time-field', () => ({
  createTimeField: (_ctx: unknown, o: { onChange(c: unknown): void }) => {
    stub.opts.push(o);
    return { el: document.createElement('div'), choice: () => ({ mode: 'now' }), showError: () => {}, dispose: () => {} };
  },
}));
import { createStartedChange } from '../../../src/ui/components/started-change';

type Kid = FakeEl | string;
class FakeEl {
  className = '';
  hidden = false;
  disabled = false;
  attrs: Record<string, string> = {};
  kids: Kid[] = [];
  listeners: Record<string, Array<() => void>> = {};
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string) {
    this.attrs[k] = v;
  }
  append(...c: Kid[]) {
    this.kids.push(...c);
  }
  replaceChildren(...c: Kid[]) {
    this.kids = [...c];
  }
  addEventListener(type: string, fn: () => void) {
    (this.listeners[type] ??= []).push(fn);
  }
  get textContent(): string {
    return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join('');
  }
  set textContent(v: string) {
    this.kids = [v];
  }
  all(): FakeEl[] {
    return this.kids.flatMap((k) => (typeof k === 'string' ? [] : [k, ...k.all()]));
  }
  /** Dispatches to the listeners whatever `disabled` says: the component's own guard against a second tap is under test. */
  click() {
    for (const fn of this.listeners['click'] ?? []) fn();
  }
}

const g = globalThis as unknown as { document?: unknown };
let savedDocument: unknown;
beforeEach(() => {
  savedDocument = g.document;
  g.document = { createElement: (tag: string) => new FakeEl(tag) };
  stub.opts.length = 0;
});
afterEach(() => {
  if (savedDocument === undefined) delete g.document;
  else g.document = savedDocument;
});

const ID = '99999999-9999-4999-8999-999999999999';
const MIN = 60_000;
const NOW = Date.parse('2027-01-16T03:00:00Z'); // 10:00 PM EST, 15 Jan 2027
const START = NOW - 180 * MIN; // 7:00 PM
const CHANGED = NOW - 15 * MIN; // after Change -15 min
const CHANGED_2 = NOW - 30 * MIN;
/** Lets every already-resolved promise callback run. */
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
interface Deferred<T> {
  promise: Promise<T>;
  resolve(v: T): void;
  reject(e: unknown): void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type Opts = {
  onValidation?(e: unknown): void;
  onStartChanged?(): void;
  onSettled?(r: { ok: true } | { ok: false; retryable: boolean }): void;
};
/** A RunningWrites whose queue is held until release(). */
function fakeWrites() {
  let mounted = true;
  const held: Array<() => Promise<void>> = [];
  const shown: unknown[] = [];
  return {
    shown,
    mounted: () => mounted,
    leave: () => {
      mounted = false;
    },
    queue: { run: () => Promise.reject(new Error('the component must use writes.run')), idle: () => Promise.resolve(), close: () => {} },
    takeInputFailure: () => false,
    clearFailure: () => {},
    /** Runs everything queued so far, one at a time, in order. */
    async release() {
      while (held.length > 0) await held.shift()!();
    },
    run<T>(write: () => Promise<T>, o: Opts = {}) {
      return new Promise((resolve) => {
        held.push(async () => {
          try {
            const value = await write();
            o.onSettled?.({ ok: true });
            resolve({ ok: true, value });
          } catch (e) {
            const retryable = !(e instanceof ConflictError);
            o.onSettled?.({ ok: false, retryable });
            if (!mounted) {
              // the real one shows the late toast; nothing here touches the old screen
            } else if (e instanceof ConflictError && e.reason === 'start-changed' && o.onStartChanged) o.onStartChanged();
            else shown.push(e);
            resolve({ ok: false, retryable });
          }
        });
      });
    },
  };
}

type Update = [id: unknown, patch: { start: number }, opts?: { ifStart: number }];
function setup(update?: (call: Update) => Promise<{ entry: { start: number } }>) {
  const calls: Update[] = [];
  const store = { start: START };
  const ctx = {
    entries: {
      update: (...call: Update) => {
        calls.push(call);
        if (update) return update(call);
        store.start = call[1].start;
        return Promise.resolve({ entry: { start: store.start } });
      },
      get: () => Promise.resolve(undefined),
    },
    ticker: { onTick: () => () => {} },
    now: () => NOW,
  };
  const writes = fakeWrites();
  const sc = createStartedChange(ctx as unknown as Parameters<typeof createStartedChange>[0], {
    id: ID,
    start: START,
    zone: 'America/New_York',
    homeZone: 'America/New_York',
    writes: writes as unknown as Parameters<typeof createStartedChange>[1]['writes'],
  });
  const el = sc.el as unknown as FakeEl;
  const button = (name: string) => {
    const b = el.all().find((x) => x.tag === 'button' && x.textContent === name);
    if (!b) throw new Error(`no ${name} button`);
    return b;
  };
  const change = button('Change');
  const undo = button('Undo');
  const slot = el.kids[2] as FakeEl; // the time-control slot: the last child of the component
  /** Taps Change (opens the control) if it is closed, then "picks" the start `at`. */
  const pick = (at: number) => {
    if (change.attrs['aria-expanded'] !== 'true') change.click();
    stub.opts.at(-1)!.onChange({ mode: 'at', at, via: 'picker' });
  };
  const view = () => ({
    text: el.textContent,
    undoHidden: undo.hidden,
    undoDisabled: undo.disabled,
    slot: slot.kids.length,
    expanded: change.attrs['aria-expanded'],
  });
  return { sc, el, calls, store, writes, change, undo, pick, view };
}
/** A Change to CHANGED, saved: Undo is shown. */
async function savedChange(t: ReturnType<typeof setup>) {
  t.pick(CHANGED);
  await t.writes.release();
  expect(t.calls).toEqual([[ID, { start: CHANGED }]]); // a Change sends no ifStart
  expect(t.undo.hidden, 'Undo is shown after this visit\'s own Change').toBe(false);
}

describe('F-02.18 createStartedChange after dispose (the screen was left)', () => {
  test('F-02.18 (a) Change saved, Undo tapped, dispose(), then the queue runs: update(id, { start: baseline }, { ifStart: lastWritten }) with the values captured at the tap, and the old screen is not touched', async () => {
    const t = setup();
    await savedChange(t);
    t.undo.click(); // queued, held
    t.writes.leave(); // mounted = false, as unmount does before the final flush
    t.sc.dispose();
    const atDispose = t.view();
    expect(t.calls, 'the Undo has not run yet').toHaveLength(1);

    await t.writes.release();
    expect(t.calls[1], 'the Undo used the values captured at the tap').toEqual([ID, { start: START }, { ifStart: CHANGED }]);
    expect(t.view(), 'Started text, time-control slot and Undo are exactly as at dispose').toEqual(atDispose);
  });

  test('F-02.18 (b) a Change queued, dispose(), then it lands: the old screen is not touched', async () => {
    const t = setup();
    t.pick(CHANGED);
    t.writes.leave();
    t.sc.dispose();
    const atDispose = t.view();

    await t.writes.release();
    expect(t.calls).toEqual([[ID, { start: CHANGED }]]);
    expect(t.view(), 'the landed Change did not paint or close anything').toEqual(atDispose);
  });

  test('F-02.18 (a) a newer Change that lands after dispose does not give an Undo tapped before it a newer ifStart than the one captured at its tap', async () => {
    const t = setup();
    await savedChange(t);
    t.pick(CHANGED_2); // a newer Change, queued first
    t.undo.click(); // the Undo tap captured ifStart = CHANGED
    t.writes.leave();
    t.sc.dispose();
    await t.writes.release();
    expect(t.calls.map((c) => c[2])).toEqual([undefined, undefined, { ifStart: CHANGED }]);
    expect(t.calls[1]![1]).toEqual({ start: CHANGED_2 });
  });
});

describe('F-02.18 Undo is one write per tap while mounted', () => {
  test('F-02.18 (c) two Undo clicks before the queue runs make one update call, and Undo is disabled from the first click until that call settles', async () => {
    const gate = deferred<{ entry: { start: number } }>();
    let n = 0;
    const t = setup((call) => (++n === 1 ? Promise.resolve({ entry: { start: call[1].start } }) : gate.promise));
    await savedChange(t);

    t.undo.click();
    expect(t.undo.disabled, 'disabled in the same task as the first click').toBe(true);
    t.undo.click(); // a second tap in the same task
    const done = t.writes.release();
    await flush();
    expect(t.calls, 'one Undo write').toHaveLength(2);
    expect(t.calls[1]).toEqual([ID, { start: START }, { ifStart: CHANGED }]);
    expect(t.undo.disabled, 'still disabled while the write is in flight').toBe(true);

    gate.resolve({ entry: { start: START } });
    await done;
    await flush();
    expect(t.calls, 'the second click never sent a write').toHaveLength(2);
    expect(t.undo.hidden, 'a successful Undo hides it').toBe(true);
    expect(t.writes.shown, 'no refused line, no error').toEqual([]);
    expect(t.el.textContent).not.toContain('changed on another screen');
  });

  test('F-02.18 (c) after a successful Undo, a new Change shows Undo again and enabled', async () => {
    const t = setup();
    await savedChange(t);
    t.undo.click();
    await t.writes.release();
    expect(t.undo.hidden).toBe(true);

    t.pick(CHANGED_2);
    await t.writes.release();
    expect(t.undo.hidden, 'shown again after a new Change').toBe(false);
    expect(t.undo.disabled, 'enabled, not left disabled by the earlier tap').toBe(false);
    t.undo.click();
    await t.writes.release();
    expect(t.calls.at(-1)).toEqual([ID, { start: START }, { ifStart: CHANGED_2 }]);
  });

  test('F-02.18 (d) an Undo whose update rejects with a plain Error: Undo is enabled again and still shown; a second tap sends the same compare-and-set', async () => {
    let n = 0;
    const t = setup((call) => (++n === 2 ? Promise.reject(new Error('quota')) : Promise.resolve({ entry: { start: call[1].start } })));
    await savedChange(t);

    t.undo.click();
    expect(t.undo.disabled).toBe(true);
    await t.writes.release();
    expect(t.writes.shown, 'the screen\'s handler got the failure').toHaveLength(1);
    expect(t.undo.disabled, 'enabled again so the parent can retry').toBe(false);
    expect(t.undo.hidden, 'still shown').toBe(false);

    t.undo.click();
    await t.writes.release();
    expect(t.calls, 'baseline and lastWritten were kept').toHaveLength(3);
    expect(t.calls[2]).toEqual(t.calls[1]);
    expect(t.undo.hidden, 'the retry succeeded').toBe(true);
  });

  test('F-02.18 (d) an Undo refused by ifStart (start-changed) hides Undo and shows the refused line; it is not enabled again', async () => {
    const t = setup((call) => (call[2] ? Promise.reject(new ConflictError('start changed', 'start-changed')) : Promise.resolve({ entry: { start: call[1].start } })));
    await savedChange(t);
    t.undo.click();
    await t.writes.release();
    expect(t.undo.hidden).toBe(true);
    expect(t.el.textContent).toContain('The start was changed on another screen, so Undo was not applied.');
  });
});
