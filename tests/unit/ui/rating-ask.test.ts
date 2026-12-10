// F-15.14 (#40 item 5): the second rating ask (decision 100, design entry-logging-ui 6.6 "The second rating ask writes one
// field too") makes exactly ONE repository call per rating tap, `updateSleepDetails(id, { rating })`, and never reads the entry
// first, so nothing saved in the meantime (another tab, the edit form) can be overwritten by a stale copy.
//
// The unit-test environment is Node (no DOM library in the project), so a tiny stand-in for `document` is installed for the
// duration of each test. It only supports what `h()`, `rating.ts` and `rating-ask.ts` use. The repository is a Proxy that
// records EVERY method called on it; anything other than updateSleepDetails rejects, so a read-then-write is caught either way.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { ConflictError, NotFoundError } from '../../../src/repo/errors';
import { createRatingAsk } from '../../../src/ui/components/rating-ask';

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
  querySelectorAll(sel: string): FakeEl[] {
    const cls = sel.replace(/^\./, '');
    return this.all().filter((e) => e.className.split(' ').includes(cls));
  }
  click() {
    for (const fn of this.listeners['click'] ?? []) fn();
  }
}

const g = globalThis as unknown as { document?: unknown };
let savedDocument: unknown;
beforeEach(() => {
  savedDocument = g.document;
  g.document = { createElement: (tag: string) => new FakeEl(tag) };
});
afterEach(() => {
  if (savedDocument === undefined) delete g.document;
  else g.document = savedDocument;
});

const ID = '99999999-9999-4999-8999-999999999999';
/** Lets every already-resolved promise callback run. */
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

type Call = [method: string, ...args: unknown[]];
function setup(update: (id: unknown, part: unknown) => Promise<unknown>) {
  const calls: Call[] = [];
  const entries = new Proxy(
    {},
    {
      get:
        (_t, name) =>
        (...args: unknown[]) => {
          calls.push([String(name), ...args]);
          if (name === 'updateSleepDetails') return update(args[0], args[1]);
          return Promise.reject(new Error(`unexpected repository call: ${String(name)}`));
        },
    },
  );
  const toasts: Array<{ parts: string[] }> = [];
  const ask = createRatingAsk({ entries, toast: { show: (t: { parts: string[] }) => toasts.push(t) } } as unknown as Parameters<typeof createRatingAsk>[0]);
  const card = ask.el as unknown as FakeEl;
  const rate = (n: number) => {
    const b = card.querySelectorAll('rating-btn').find((x) => x.textContent === String(n));
    if (!b) throw new Error(`no rating button ${n}`);
    b.click();
  };
  const errorLine = () => card.all().find((e) => e.attrs['role'] === 'alert');
  return { ask, card, calls, toasts, rate, errorLine };
}
const writes = (calls: Call[]) => calls.filter((c) => c[0] === 'updateSleepDetails');

describe('F-15.14 the second rating ask patches one field with one call', () => {
  test('F-15.14 a tap on 4 makes exactly one repository call, updateSleepDetails(id, { rating: 4 }), and no get, update or any other call', async () => {
    const t = setup(async () => ({ entry: {} }));
    t.ask.ask(ID);
    expect(t.card.hidden).toBe(false);
    expect(t.calls, 'asking reads nothing').toEqual([]);
    t.rate(4);
    await flush();
    expect(t.calls).toEqual([['updateSleepDetails', ID, { rating: 4 }]]);
    expect(Object.keys(t.calls[0]![2] as object)).toEqual(['rating']); // no type, no settleMinutes
    expect(t.card.hidden, 'success closes the card').toBe(true);
    expect(t.toasts).toEqual([]);
  });

  test('F-15.14 a second tap while the first write is still in flight adds no call', async () => {
    let finish!: (v: unknown) => void;
    const t = setup(() => new Promise((res) => (finish = res)));
    t.ask.ask(ID);
    t.rate(4);
    t.rate(5); // the card's buttons are disabled in a browser; the guard must hold even if a tap gets through
    t.rate(4);
    await flush();
    expect(writes(t.calls)).toHaveLength(1);
    expect(t.calls).toHaveLength(1);
    finish({ entry: {} });
    await flush();
    expect(t.calls).toHaveLength(1);
    expect(t.card.hidden).toBe(true);
  });

  test('F-15.14 ConflictError (deleted or no longer a sleep) and RecordNotFoundError (gone) each close the card, toast "This sleep was deleted.", and make no second call', async () => {
    for (const make of [() => new ConflictError('x'), () => new NotFoundError('entry')]) {
      const t = setup(async () => {
        throw make();
      });
      t.ask.ask(ID);
      t.rate(4);
      await flush();
      expect(t.calls).toEqual([['updateSleepDetails', ID, { rating: 4 }]]);
      expect(t.card.hidden).toBe(true);
      expect(t.toasts.map((x) => x.parts)).toEqual([['This sleep was deleted.']]);
    }
  });

  test("F-15.14 any other error keeps the card with \"Couldn't save the rating. Try again.\"; tapping 5 makes exactly one more call, updateSleepDetails(id, { rating: 5 })", async () => {
    let n = 0;
    const t = setup(async () => {
      n += 1;
      if (n === 1) throw new Error('disk full');
      return { entry: {} };
    });
    t.ask.ask(ID);
    t.rate(4);
    await flush();
    expect(t.card.hidden, 'the card stays').toBe(false);
    expect(t.errorLine()?.hidden).toBe(false);
    expect(t.errorLine()?.textContent).toBe("Couldn't save the rating. Try again.");
    expect(t.toasts).toEqual([]);
    t.rate(5);
    await flush();
    expect(t.calls).toEqual([
      ['updateSleepDetails', ID, { rating: 4 }],
      ['updateSleepDetails', ID, { rating: 5 }],
    ]);
    expect(t.card.hidden).toBe(true);
  });

  test('F-15.14 Skip makes no repository call and closes the card', async () => {
    const t = setup(async () => ({ entry: {} }));
    t.ask.ask(ID);
    const skip = t.card.all().find((e) => e.tag === 'button' && e.textContent === 'Skip');
    expect(skip, 'the card has a Skip button').toBeDefined();
    skip!.click();
    await flush();
    expect(t.calls).toEqual([]);
    expect(t.card.hidden).toBe(true);
  });
});

describe('F-15.15 after a failed rating write, tapping the same number again retries it (#40)', () => {
  test('F-15.15 a failed write of 4 leaves 4 shown as selected; tapping 4 again sends rating 4 (not null), the card closes, and the stored rating ends as 4', async () => {
    let stored: number | null = null;
    let n = 0;
    const t = setup(async (_id, part) => {
      n += 1;
      if (n === 1) throw new Error('disk full');
      stored = (part as { rating: number | null }).rating;
      return { entry: {} };
    });
    t.ask.ask(ID);
    t.rate(4);
    await flush();
    expect(t.card.hidden, 'the card stays after the failure').toBe(false);
    expect(t.errorLine()?.textContent).toBe("Couldn't save the rating. Try again.");
    const four = t.card.querySelectorAll('rating-btn').find((x) => x.textContent === '4');
    expect(four?.attrs['aria-pressed'], '4 is still shown as selected').toBe('true');
    t.rate(4); // the same number again: "Try again"
    await flush();
    expect(t.calls).toEqual([
      ['updateSleepDetails', ID, { rating: 4 }],
      ['updateSleepDetails', ID, { rating: 4 }], // a retry of 4, never { rating: null }
    ]);
    expect(stored).toBe(4);
    expect(t.card.hidden, 'success closes the card').toBe(true);
  });
});
