// The "Home server" part of Settings (sync-and-server.md sections 2, 3 and 6). The setup code goes to the engine and
// nowhere else. Each question waits until it can have been read before it takes a tap (ADR 0050).
import type { SyncRepository } from '../../repo/sync';
import type { SyncEngine } from '../../sync/engine';
import { READ_WAIT_MS, waitToBeRead } from '../components/wait-to-read';
import type { Wait } from '../components/wait-to-read';
import type { AppContext } from '../context';
import { h } from '../dom';
import { connectResultText, NEW_ID_DONE_TEXT, NEW_ID_TEXT, syncSettingsVm } from '../view/sync-vm';
import { SAVE_FAILED_TEXT } from '../view/twice-vm';
import type { ServerView } from './parts';

export function serverSettings(
  ctx: AppContext,
  engine: SyncEngine,
  repo: SyncRepository,
  view: () => ServerView | null,
  subscribe: (listener: () => void) => () => void,
): { el: HTMLElement; dispose(): void } {
  let asking = false;
  let busy = false;
  let left = false;
  let damaged = 0;
  let waits: Wait[] = [];

  const state = h('p', { role: 'status' });
  const input = h('input', {
    type: 'text',
    class: 'input',
    'aria-label': 'Setup code',
    placeholder: 'Setup code',
    maxlength: '20',
    autocomplete: 'off',
    autocapitalize: 'characters',
    autocorrect: 'off',
    spellcheck: 'false',
    enterkeyhint: 'go',
  });
  const submit = h('button', { type: 'submit', class: 'btn' }, 'Connect');
  const form = h('form', { class: 'add-place', novalidate: '' }, input, submit);
  const formBox = h('div', {}, form);
  const message = h('p', { class: 'field-error', role: 'alert' });
  const ask = h('div', { class: 'server-ask' });
  const cut = h('button', { type: 'button', class: 'btn' }, 'Disconnect');
  const lines = h('div', { class: 'server-lines' });
  const el = h(
    'section',
    { 'aria-labelledby': 'server-h', class: 'data-section server-part' },
    h('h2', { id: 'server-h' }, 'Home server'),
    state,
    formBox,
    message,
    ask,
    cut,
    lines,
  );

  const say = (text: string) => {
    message.textContent = text;
    message.hidden = text === '';
    if (left && text !== '') ctx.toast.show({ parts: [text] });
  };

  function paint(): void {
    const v = view();
    const vm = v ? syncSettingsVm({ ...v.status, damaged }, { now: ctx.now(), homeZone: v.homeZone }) : null;
    const [first = '', ...rest] = vm?.lines ?? [];
    if (state.textContent !== first) state.textContent = first;
    state.hidden = first === '';
    if (lines.textContent !== rest.join('')) lines.replaceChildren(...rest.map((t) => h('p', { class: 'muted' }, t)));
    formBox.hidden = asking || !vm?.canConnect;
    cut.hidden = asking || !vm?.canDisconnect;
    ask.hidden = !asking;
  }

  /** Damaged rows mean reading every row: once, and again after connecting. Nothing on a phone never connected. */
  const countDamaged = () => {
    const s = view()?.status;
    if (s && !s.connected && s.problem === null) return;
    void repo.counts().then(
      (c) => {
        damaged = c.damaged;
        paint();
      },
      () => {},
    );
  };

  const close = () => {
    for (const w of waits) w.dispose();
    waits = [];
    ask.replaceChildren();
    asking = false;
    paint();
  };
  /** `from`: what Cancel puts the focus back on. */
  function question(title: string, text: string, yes: string, run: () => Promise<void>, failed: string, from: HTMLElement): void {
    close();
    const head = h('p', { tabindex: '-1' }, title);
    const ok = h('button', { type: 'button', class: 'btn btn-wait' }, yes);
    waits.push(waitToBeRead(ok, READ_WAIT_MS)); // before the listener that acts
    ok.addEventListener('click', () => {
      close();
      void run().catch(() => say(failed));
    });
    const cancel = h('button', { type: 'button', class: 'btn' }, 'Cancel');
    cancel.addEventListener('click', () => {
      close();
      from.focus({ preventScroll: true });
    });
    ask.append(head, h('p', { class: 'muted' }, text), ok, cancel);
    asking = true;
    paint();
    head.focus({ preventScroll: true });
  }

  const connected = () => {
    input.value = '';
    input.blur();
    countDamaged();
  };
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const code = input.value.replace(/\s+/g, '');
    if (code === '' || busy) return;
    busy = true;
    submit.disabled = true;
    say('');
    void (async () => {
      const done = await engine.connect(code);
      if (done.result === 'connected') connected();
      else if (done.result === 'other-server') {
        input.value = ''; // the code has been used
        if (!left) {
          question(
            'This is not the server this phone was connected to before.',
            "Connecting sends this phone's entries to it. They stay on this phone too.",
            'Connect to this server',
            () => done.join().then(connected),
            connectResultText('failed'),
            input,
          );
        }
      } else if (done.result === 'device-in-use' && !left && (await repo.state()) === null) {
        question(
          connectResultText(done.result),
          NEW_ID_TEXT,
          'Give this phone a new ID',
          () =>
            repo.newDeviceId().then(() => {
              input.value = '';
              ctx.toast.show({ parts: [NEW_ID_DONE_TEXT] });
              input.focus({ preventScroll: true });
            }),
          SAVE_FAILED_TEXT,
          input,
        );
      } else say(connectResultText(done.result));
    })()
      .catch(() => say(connectResultText('failed')))
      .finally(() => {
        busy = false;
        submit.disabled = false;
      });
  });
  input.addEventListener('input', () => say(''));
  cut.addEventListener('click', () => {
    say('');
    question(
      'Disconnect this phone from the home server?',
      'Entries stay on this phone. To connect again you need a new setup code.',
      'Disconnect',
      () => engine.disconnect(),
      SAVE_FAILED_TEXT,
      cut,
    );
  });

  message.hidden = true;
  const off = subscribe(paint);
  paint();
  countDamaged();
  return {
    el,
    dispose() {
      left = true;
      off();
      for (const w of waits) w.dispose();
    },
  };
}
