// The home build's parts for the home server (sync-and-server.md sections 3.1, 4.3 and 9): the engine and when it runs,
// pull to sync, Home's header line, the notices and the "same phone" question. Only src/home.ts imports this, so the Pages build has none
// of it.
import type { AppDb } from '../../db/schema';
import type { IanaZone, Uuid } from '../../domain/types';
import type { Deps } from '../../repo/deps';
import { ConflictError } from '../../repo/errors';
import { createSyncRepository, onUnsentWrite } from '../../repo/sync';
import type { NoticeAnswer, SyncNotice } from '../../repo/sync';
import { createSyncEngine } from '../../sync/engine';
import type { SyncStatus } from '../../sync/engine';
import { sendHome } from '../../sync/http';
import type { ServerApp } from '../boot';
import { mountPullToSync } from '../components/pull-to-sync';
import { keepingPlaces, READ_WAIT_MS, waitToBeRead } from '../components/wait-to-read';
import type { Wait } from '../components/wait-to-read';
import type { AppContext, CheckItem, ServerParts, Takeover } from '../context';
import { h } from '../dom';
import { watch } from '../live';
import { parseRoute } from '../router';
import { ANSWER_DONE, backupNotice, checkFlags, headerLine, NOTICE_LEFT_TEXT, noticeVm, pullResultText, samePhoneQuestion } from '../view/sync-vm';
import { UNDO_DONE_TEXT, undoFailureText } from '../view/undo-vm';
import { CHANGED_TEXT, SAVE_FAILED_TEXT } from '../view/twice-vm';
import { serverSettings } from './settings-section';

/** What the screens read of the server, kept here so that they can draw it at once. */
export interface ServerView {
  status: SyncStatus;
  homeZone: IanaZone;
}

/** The screens with pull to sync (D-13). */
const PULL_SCREENS: readonly string[] = ['home', 'timeline', 'stats'];

const TIMER_TEXT = 'A timer of this kind is running. Stop it first.';

function failureText(e: unknown): string {
  if (!(e instanceof ConflictError)) return SAVE_FAILED_TEXT;
  if (e.reason === 'timer-running') return TIMER_TEXT;
  return e.reason === 'entry-changed' ? CHANGED_TEXT : SAVE_FAILED_TEXT;
}

const undoText = (e: unknown): string =>
  e instanceof ConflictError && e.reason === 'undo-changed' ? NOTICE_LEFT_TEXT : undoFailureText(e);

export async function createServerParts(db: AppDb, deps: Deps, app: ServerApp): Promise<ServerParts> {
  let wanted = false;
  let searching = false;
  const repo = createSyncRepository(db, deps, { onOlderPulled: () => void searchLater() });
  const engine = createSyncEngine({
    repo,
    send: sendHome,
    now: deps.now,
    after: (ms, run) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
    appVersion: __APP_VERSION__,
    // As it is now: a "same phone" answer changes it.
    get deviceId() {
      return deps.deviceId;
    },
    onUpdateNeeded: app.checkUpdate,
  });
  onUnsentWrite(db, () => engine.saved());

  /** same-event.md 3: the full search after a sync that brought something old, once the round has ended. */
  async function searchLater(): Promise<void> {
    wanted = true;
    if (searching) return;
    searching = true;
    try {
      while (wanted) {
        wanted = false;
        await app.entries.searchDue(); // if the app is closed first, Home runs it
        await engine.settled();
        await app.entries.searchAll();
      }
    } catch {
      // Home runs it again.
    }
    searching = false;
  }

  let view: ServerView | null = null;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const read = async (quick: true | 'state' = true): Promise<ServerView> => ({
    status: await engine.status(quick),
    homeZone: await app.settings.getHomeZone(),
  });
  const publish = (next: ServerView | null) => {
    view = next;
    for (const l of listeners) l();
  };
  // Before the first screen, so that the header line does not come in late. Without the number waiting: counting
  // thousands of rows takes seconds, and Home does not wait for it (N-04). The watch brings it.
  publish(await read('state').catch(() => null));
  watch(() => read(), publish, () => {});
  engine.onChange(() => void read().then(publish, () => {}));

  function homeHead(root: HTMLElement, ctx: AppContext): () => void {
    const line = h('p', {});
    const backup = h('p', {});
    const el = h('div', { class: 'server-head' }, line, backup);
    const paint = () => {
      const s = view?.status;
      const text = view && s ? headerLine(s, { now: ctx.now(), homeZone: view.homeZone }) : null;
      // Judged at the last reply: what has happened on the server since then, the phone does not know.
      const old = view && s?.connected && s.lastSyncAt !== null ? backupNotice(s.backupAt, s.lastSyncAt, view.homeZone) : null;
      const shown = el.parentNode === root;
      if (text === null ? !shown : shown && line.textContent === text && backup.textContent === (old ?? '')) return;
      keepingPlaces(() => {
        if (text === null) return el.remove();
        line.textContent = text;
        backup.textContent = old ?? '';
        backup.hidden = old === null;
        if (!shown) root.prepend(el);
      });
    };
    const off = subscribe(paint);
    const stopTick = ctx.ticker.onTick(paint);
    paint();
    return () => {
      off();
      stopTick();
    };
  }

  async function checks(): Promise<CheckItem[]> {
    const [notices, homeZone, units, deviceId] = await Promise.all([
      repo.notices(), app.settings.getHomeZone(), app.settings.getUnits(), app.settings.getDeviceId(),
    ]);
    return notices.map((n: SyncNotice) => {
      const vm = noticeVm(n, { homeZone, now: deps.now(), deviceId, names: new Map<Uuid, string>(), units }, n.current ?? null);
      const run = (answer: NoticeAnswer) => () =>
        repo.answer(n.key, answer, n.version).then(
          (undo) => ({ done: ANSWER_DONE[answer], undo: undo && (() => undo().then(() => UNDO_DONE_TEXT, undoText)) }),
          (e: unknown) => ({ failed: failureText(e) }),
        );
      return {
        key: n.key,
        medicine: n.medicine,
        sig: JSON.stringify([vm, n.version]),
        intro: vm.text,
        lines: vm.lines,
        choices: vm.buttons.map((b) => ({ label: b.label, run: run(b.answer) })),
      };
    });
  }

  async function samePhone(exportedBy: Uuid | null) {
    const question = samePhoneQuestion({ ...(await repo.samePhoneFacts()), exportedBy });
    if (question === null || exportedBy === null) return null;
    const yes: Takeover = {
      id: exportedBy,
      within: () => repo.takeDeviceIdWithin(exportedBy),
      now: () => repo.takeDeviceId(exportedBy),
    };
    const ask = (host: HTMLElement) =>
      new Promise<Takeover | null>((resolve) => {
        const waits: Wait[] = [];
        const answer = (label: string, value: Takeover | null) => {
          const b = h('button', { type: 'button', class: 'btn btn-action btn-wait' }, label);
          waits.push(waitToBeRead(b, READ_WAIT_MS)); // before the listener that acts
          b.addEventListener('click', () => {
            for (const w of waits) w.dispose();
            resolve(value);
          });
          return b;
        };
        const title = h('p', { class: 'status-title', tabindex: '-1' }, question);
        host.replaceChildren(
          h(
            'div',
            { class: 'server-ask' },
            title,
            h('p', {}, 'Answer No for a backup from the other phone.'),
            h('p', {}, 'With Yes, what this phone logged in it counts as logged on this phone.'),
            answer('Yes', yes),
            answer('No', null),
          ),
        );
        title.focus({ preventScroll: true });
      });
    return { ask };
  }

  function pullToSync(): void {
    const onScreen = () => PULL_SCREENS.includes(parseRoute(location.hash).name);
    mountPullToSync({
      onScreen,
      allowed: () => onScreen() && view?.status.connected === true,
      async sync() {
        const through = await engine.pull();
        const { status, homeZone } = await read();
        return pullResultText(status, through, { now: deps.now(), homeZone });
      },
    });
  }

  return {
    homeHead,
    notices: () => repo.notices(),
    flags: checkFlags,
    checks,
    settingsSection: (ctx) => serverSettings(ctx, engine, repo, () => view, subscribe),
    samePhone,
    start() {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') engine.resume();
        else engine.hide();
      });
      window.addEventListener('online', () => {
        if (document.visibilityState === 'visible') engine.resume();
      });
      pullToSync();
      engine.open();
    },
  };
}
