// "Logged twice?" and "Deleted" (#/twice, #/twice/<id>; D-12, docs/design/same-event.md 4): one question at a time.
// Each question is drawn with new elements and no data-same, so the later taps of a burst answer nothing (ADR 0050).
// User text (name, food, comment, place, parent) is a text node in its own <bdi> (P-09).
import type { Question } from '../../domain/same-event';
import type { IanaZone, Uuid } from '../../domain/types';
import { ConflictError } from '../../repo/errors';
import type { AnswerResult, WriteResult } from '../../repo/entries';
import { dayKeyOf } from '../../time/days';
import { READ_WAIT_MS, waitToBeRead } from '../components/wait-to-read';
import type { Wait } from '../components/wait-to-read';
import type { CheckItem, Screen } from '../context';
import { h } from '../dom';
import { offerUndo } from '../undo';
import { buildTwiceVm, CHANGED_TEXT, doneText, NOTHING_LEFT_TEXT, SAVE_FAILED_TEXT } from '../view/twice-vm';
import type { Choice, Part, TwiceVm } from '../view/twice-vm';

interface Data {
  questions: Question[];
  homeZone: IanaZone;
  deviceId: Uuid;
  units: 'us' | 'metric';
  names: Map<Uuid, string>;
  notices: CheckItem[];
}

const nodes = (parts: Part[]): Array<Node | string> => parts.map((p) => (typeof p === 'string' ? p : h('bdi', {}, p.user)));
const joined = (parts: Part[]): Array<Node | string> => parts.flatMap((p, i) => [...(i > 0 ? [' \u00b7 '] : []), ...nodes([p])]);
const keyOf = (q: Question): string => `${q.ask}:${q.a.entry.id}:${q.b?.entry.id ?? ''}`;

export const twice: Screen = (root, ctx, route) => {
  const only = route.name === 'twice' ? route.id : undefined;
  const answered = new Set<string>();
  let data: Data | null = null;
  let signature = '';
  let shownKey = '';
  let busy = false;
  let locked = ''; // the signature of the question just answered: it takes no second answer
  let focusNext = false;
  let left = false;
  let first = true;
  let waits: Wait[] = [];
  let stopWatch: () => void = () => {};

  const back = h('button', { type: 'button', class: 'btn btn-back', 'data-nav': '' }, '\u2039 Back');
  const title = h('h2', { tabindex: '-1' }, 'Events to check');
  const counter = h('span', { class: 'muted twice-count' });
  const message = h('p', { class: 'field-error', role: 'alert' });
  const body = h('div', { class: 'twice-body' });
  message.hidden = true;
  root.append(h('div', { class: 'form-head twice-head' }, back, title, counter), message, body);

  const say = (text: string) => {
    message.textContent = text;
    message.hidden = text === '';
  };
  const goBack = () => (ctx.nav.previous() !== null ? ctx.nav.back() : ctx.nav.finish({ name: 'home' }));
  back.addEventListener('click', goBack);

  const dropWaits = () => {
    for (const w of waits) w.dispose();
    waits = [];
  };
  const button = (label: string, read: boolean, run: () => void): HTMLButtonElement => {
    const b = h('button', { type: 'button', class: read ? 'btn twice-btn btn-wait' : 'btn twice-btn' }, label);
    if (read) waits.push(waitToBeRead(b, READ_WAIT_MS)); // before the listener that acts
    b.addEventListener('click', run);
    return b;
  };

  /** A full search, so that the number of older questions on Home stays right (design 3). */
  const recount = () => void ctx.entries.searchAll().catch(() => {});

  const write = (q: Question, c: Choice): Promise<AnswerResult> => {
    if (c.do === 'keep') return ctx.entries.keepOne(q, c.id);
    if (c.do === 'both') return ctx.entries.keepBoth(q);
    if (c.do === 'back') return ctx.entries.bringBack(q, c.id);
    return ctx.entries.leaveDeleted(q);
  };

  /** An answer to a sync's notice (home build). One transaction, refused when what it named has changed. */
  async function tell(item: CheckItem, run: CheckItem['choices'][number]['run'], sig: string): Promise<void> {
    if (busy || locked === sig) return;
    busy = true;
    say('');
    const result = await run().catch(() => ({ failed: SAVE_FAILED_TEXT }));
    busy = false;
    if (!('failed' in result)) {
      locked = sig;
      answered.add(item.key);
      focusNext = true;
      offerBack(item.key, result);
    } else if (left) ctx.toast.show({ parts: [result.failed] });
    else {
      say(result.failed);
      subscribe(); // read again: the change may not have been announced
    }
  }

  /** The same Undo as after a "Logged twice?" answer (N-09). */
  function offerBack(id: string, { done, undo }: { done: string; undo: (() => Promise<void>) | null }): void {
    if (!undo) return ctx.toast.show({ parts: [done] });
    const undoLast = async (): Promise<WriteResult> => {
      await undo();
      recount();
      return {} as WriteResult; // offerUndo only asks whether there was something to undo
    };
    offerUndo({ entries: { ...ctx.entries, undoLast }, toast: ctx.toast }, { undo: { id, before: null } }, { parts: [done] });
  }

  async function answer(q: Question, c: Choice, sig: string): Promise<void> {
    if (busy || locked === sig) return;
    busy = true;
    say('');
    const slowBefore = ctx.slowFailures();
    try {
      const done = await write(q, c);
      locked = sig;
      answered.add(keyOf(q));
      const entries = {
        ...ctx.entries,
        undoLast: async (token: AnswerResult['undo']) => {
          const undone = await ctx.entries.undoLast(token);
          recount();
          return undone;
        },
      };
      offerUndo({ entries, toast: ctx.toast }, done, { parts: [doneText(c)] });
      if (left) return recount();
      if (only !== undefined && data) {
        // Back to the Timeline it came from, else to the day of the entry.
        if (ctx.nav.previous()?.name === 'timeline') ctx.nav.back();
        else ctx.nav.finish({ name: 'timeline', day: dayKeyOf(q.a.entry.start, data.homeZone) });
        return;
      }
      focusNext = true;
    } catch (err) {
      const changed = err instanceof ConflictError && err.reason === 'entry-changed';
      const text = changed ? CHANGED_TEXT : SAVE_FAILED_TEXT;
      if (left) {
        if (ctx.slowFailures() === slowBefore) ctx.toast.show({ parts: [text] });
        return;
      }
      say(text);
      if (changed) subscribe(); // read again: the change may not have been announced
    } finally {
      busy = false;
    }
  }

  function answers(q: Question, vm: TwiceVm, sig: string): HTMLElement {
    const box = h('div', { class: 'twice-answers' });
    const offer = () => {
      dropWaits();
      box.replaceChildren(
        ...vm.choices.map((c) =>
          button(c.label, true, () => {
            if ('confirm' in c && c.confirm) return ask(c, c.confirm);
            void answer(q, c, sig);
          }),
        ),
      );
    };
    // Removing a dose, or leaving one deleted, is asked once more in place of the buttons (design 4.1).
    const ask = (c: Choice, confirm: NonNullable<Extract<Choice, { do: 'keep' }>['confirm']>) => {
      dropWaits();
      const question = h('div', { class: 'twice-confirm', tabindex: '-1' }, h('p', {}, confirm.title, ' ', ...(confirm.lines.length === 1 ? nodes(confirm.lines[0]!) : [])),
        ...(confirm.lines.length > 1 ? confirm.lines.map((l) => h('p', {}, ...nodes(l))) : []));
      box.replaceChildren(
        question,
        button(confirm.yes, true, () => void answer(q, c, sig)),
        button('Cancel', false, () => {
          offer();
          title.focus({ preventScroll: true });
        }),
      );
      question.focus({ preventScroll: true });
    };
    offer();
    return box;
  }

  /** Questions and notices in one list, medicine first (sync-and-server.md 4.3). */
  function listOf(d: Data): Array<Question | CheckItem> {
    if (only !== undefined) return d.questions.filter((q) => q.a.entry.id === only || q.b?.entry.id === only);
    const medicine = (x: Question | CheckItem) => ('ask' in x ? x.a.entry.kind === 'medicine' : x.medicine);
    const all = [...d.notices, ...d.questions];
    return [...all.filter(medicine), ...all.filter((x) => !medicine(x))];
  }
  const idOf = (x: Question | CheckItem): string => ('ask' in x ? keyOf(x) : x.key);

  function noticeNodes(item: CheckItem, sig: string): Node[] {
    return [
      h('p', { class: 'twice-intro' }, ...nodes(item.intro)),
      h('ol', { class: 'twice-cards' }, ...item.lines.map((line) => h('li', { class: 'twice-card' }, h('span', {}, ...nodes(line))))),
      h('div', { class: 'twice-answers' }, ...item.choices.map((c) => button(c.label, true, () => void tell(item, c.run, sig)))),
    ];
  }

  function paint(): void {
    if (!data) return;
    const d = data;
    const list = listOf(d);
    const first = list[0];
    const q = first && 'ask' in first ? first : undefined;
    const item = first && !('ask' in first) ? first : undefined;
    const vm = q ? buildTwiceVm({ question: q, homeZone: d.homeZone, now: ctx.now(), deviceId: d.deviceId, names: d.names, units: d.units }) : null;
    // "2 of 3": the answers of this visit that are still answered come before the open ones.
    const before = [...answered].filter((k) => !list.some((x) => idOf(x) === k)).length;
    const position = first ? `${before + 1} of ${before + list.length}` : '';
    const sig = JSON.stringify([vm, item?.sig, position, q && [q.a.localSeq, q.a.entry.rev, q.b?.localSeq, q.b?.entry.rev]]);
    if (sig === signature) return;
    signature = sig;
    locked = '';
    const key = first ? idOf(first) : '';
    if (key !== shownKey) say('');
    shownKey = key;
    dropWaits();
    counter.textContent = position;
    title.textContent = vm ? vm.heading : 'Events to check';
    if (item) {
      body.replaceChildren(...noticeNodes(item, sig));
    } else if (!q || !vm) {
      body.replaceChildren(h('p', {}, NOTHING_LEFT_TEXT));
    } else {
      body.replaceChildren(
        ...vm.intro.map((line) => h('p', { class: 'twice-intro' }, ...nodes(line))),
        h(
          'ol',
          { class: 'twice-cards' },
          ...vm.cards.map((c) =>
            h(
              'li',
              { class: 'twice-card' },
              h('span', { class: 'twice-n' }, String(c.n)),
              h(
                'div',
                { class: 'row-main' },
                h('span', { class: 'row-time' }, c.time),
                h('span', { class: 'row-title' }, ...nodes(c.title)),
                h('span', { class: 'row-details' }, ...joined(c.details)),
                c.comment === null ? null : h('span', { class: 'row-comment' }, '\u201c', h('bdi', {}, c.comment), '\u201d'),
                c.deleted ? h('span', { class: 'twice-deleted' }, 'Deleted') : null,
              ),
            ),
          ),
        ),
        ...vm.beside.map((x) => h('p', { class: 'muted twice-beside' }, `${x.label} `, ...x.items.flatMap((item, i) => [...(i > 0 ? ['; '] : []), ...nodes(item)]))),
        answers(q, vm, sig),
      );
    }
    if (first) {
      // The wait is counted from when the question is on screen (D-12): showing it, on a slow phone, comes first.
      const drawn = waits;
      requestAnimationFrame(() =>
        setTimeout(() => {
          if (drawn === waits) for (const w of drawn) w.again();
        }),
      );
    }
    if (focusNext) {
      focusNext = false;
      title.focus({ preventScroll: true });
    }
  }

  const load = async (): Promise<Data> => {
    const [homeZone, deviceId, units, questions, notices] = await Promise.all([
      ctx.settings.getHomeZone(), ctx.settings.getDeviceId(), ctx.settings.getUnits(), ctx.entries.questions(),
      only === undefined ? (ctx.server?.checks() ?? []) : [],
    ]);
    const names = new Map<Uuid, string>();
    const q = only === undefined ? questions[0] : questions.find((x) => x.a.entry.id === only || x.b?.entry.id === only);
    for (const id of new Set([q?.a.entry.createdBy, q?.b?.entry.createdBy])) {
      const name = typeof id === 'string' ? await ctx.settings.getParentName(id) : null;
      if (name !== null) names.set(id as Uuid, name);
    }
    return { questions, homeZone, deviceId, units, names, notices };
  };
  function subscribe(): void {
    stopWatch();
    stopWatch = ctx.live.watch<Data>(
      load,
      (v) => {
        data = v;
        paint();
        if (first) {
          first = false;
          root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
        }
      },
      (e) => {
        throw e;
      },
    );
  }
  subscribe();

  return () => {
    left = true;
    stopWatch();
    dropWaits();
    if (!ctx.stopped()) recount();
  };
};
