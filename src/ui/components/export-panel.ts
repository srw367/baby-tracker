// The export panel (design export-import 8.1), shared by Settings and the import screen. Two taps by design: the first
// prepares the file, the second saves it (share sheet on Apple devices, download elsewhere, ADR 0063), because both need
// to start straight from a tap.
// The panel reads the database; it writes only deviceMeta.lastExportAt, and only after a JSON save.
import type { AppContext } from '../context';
import { h } from '../dom';
import { downloadFile, saveFile, sharePlatform } from '../files';
import { TEXT, detailLine, downloadFailedText, hintText, jsonNoteText, savedText, shareFailedText, prepareExport, unreadableWarnings } from '../view/export-vm';
import type { ExportKind, PreparedExport } from '../view/export-vm';

type PanelState =
  | { s: 'idle' }
  | { s: 'preparing' }
  | { s: 'ready'; p: PreparedExport; note: 'none' | 'not-saved' | 'unavailable' | { failed: string } | { unavailable: string } }
  | { s: 'saving'; p: PreparedExport }
  | { s: 'saved'; kind: ExportKind }
  | { s: 'failed'; reason: string };

export interface ExportPanel {
  el: HTMLElement;
  open(kind: ExportKind): void;
  /** True while the panel is preparing, asking to save or showing a failure: the screen hides its own buttons then. */
  busy(): boolean;
  /** True only while the file is being made (the export buttons are disabled then). */
  preparing(): boolean;
  close(): void;
  destroy(): void;
}

declare const __APP_VERSION__: string;
const appVersion = (): string => (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0');

export function createExportPanel(ctx: AppContext, onChange: () => void): ExportPanel {
  const el = h('section', { class: 'export-panel', 'aria-live': 'polite' });
  let state: PanelState = { s: 'idle' };
  let token = 0; // a newer open() or a close() makes an older answer stale
  let destroyed = false;
  const platform = sharePlatform(navigator.userAgent); // picks the file ending, the texts and the save route (ADR 0055, 0063)
  // An upgrade elsewhere must not reload under a share. Only once stopped: a share that never settles would otherwise
  // make the update banner's Reload do nothing (design data-model-and-storage.md 7.4.8).
  const unregister = ctx.forms.register(() => ctx.stopped() && state.s === 'saving', undefined, () => false);

  // The panel is the last thing on the page, so it would open below the screen or behind the nav (#111). "nearest" leaves
  // the view alone when it is already visible; the scroll is instant (no motion). The second call is for a panel taller
  // than the space: its buttons must still be on screen.
  const reveal = () => {
    el.scrollIntoView({ block: 'nearest' });
    el.lastElementChild?.scrollIntoView({ block: 'nearest' });
  };

  const set = (next: PanelState) => {
    if (destroyed) return;
    state = next;
    paint();
    onChange(); // the import screen puts the panel on the page here
    // Only for a state with something new to read: not while the file is being made or shared.
    if (next.s === 'ready' || next.s === 'saved' || next.s === 'failed') reveal();
  };

  const button = (label: string, onClick: () => void, primary = false, disabled = false) => {
    const b = h('button', { type: 'button', class: primary ? 'btn btn-primary' : 'btn' }, label);
    b.disabled = disabled;
    b.addEventListener('click', onClick);
    return b;
  };

  const close = () => {
    token += 1;
    set({ s: 'idle' });
  };

  const record = async (p: PreparedExport) => {
    // A CSV is not a backup: only a JSON save counts (D-09.15).
    if (p.kind !== 'json') return;
    try {
      await ctx.backup.setLastExportAt(p.madeAt);
    } catch {
      // the file is saved either way; the "last exported" line just does not move
    }
  };

  const save = async (p: PreparedExport) => {
    const mine = token;
    set({ s: 'saving', p });
    // No await before the download: it has to start inside the tap.
    const result = platform === 'apple' ? await saveFile(p.blob, p.name) : downloadFile(p.blob, p.name);
    if (mine !== token || destroyed) return;
    if (result === 'cancelled') return set({ s: 'ready', p, note: 'not-saved' });
    if (result === 'unavailable') return set({ s: 'ready', p, note: 'unavailable' });
    // A file type the browser will not share reads as "unavailable" (as before) and now also names its code.
    if (typeof result === 'object' && result.failed === 'cannot-share-file-type') return set({ s: 'ready', p, note: { unavailable: result.failed } });
    if (typeof result === 'object') return set({ s: 'ready', p, note: { failed: result.failed } });
    await record(p);
    if (mine !== token || destroyed) return;
    set({ s: 'saved', kind: p.kind });
  };

  function paint() {
    el.replaceChildren();
    const add = (...n: Array<Node | null>) => n.forEach((x) => x && el.append(x));
    const line = (text: string, cls = '') => h('p', cls ? { class: cls } : {}, text);
    switch (state.s) {
      case 'idle':
        break;
      case 'preparing':
        add(line(TEXT.preparing));
        break;
      case 'failed':
        add(line(TEXT.makeFailed, 'field-error'), h('p', { class: 'muted reason-code' }, `Code: ${state.reason}`), h('div', { class: 'row-actions' }, button('Close', close)));
        break;
      case 'saved':
        add(line(savedText(platform, state.kind)), h('div', { class: 'row-actions' }, button('Close', close)));
        break;
      case 'saving':
      case 'ready': {
        const p = state.p;
        const ready = state.s === 'ready' ? state : null;
        add(h('p', { class: 'file-name' }, p.name), line(detailLine(p)));
        for (const w of unreadableWarnings(p.counts)) add(line(w, 'warn'));
        add(line(hintText(platform)));
        add(line(p.kind === 'json' ? jsonNoteText(platform) : TEXT.csvNote));
        if (ready?.note === 'not-saved') add(line(TEXT.notSaved));
        if (typeof ready?.note === 'object' && 'failed' in ready.note) {
          add(line((platform === 'apple' ? shareFailedText : downloadFailedText)(ready.note.failed), 'field-error'));
        }
        if (ready?.note === 'unavailable') add(line(TEXT.shareUnavailable, 'field-error'));
        if (typeof ready?.note === 'object' && 'unavailable' in ready.note) add(line(`${TEXT.shareUnavailable} (${ready.note.unavailable})`, 'field-error'));
        const busy = state.s === 'saving';
        add(
          h(
            'div',
            { class: 'btn-pair' },
            button('Save file', () => void save(p), true, busy),
            button('Cancel', close, false, busy),
          ),
        );
        break;
      }
    }
  }

  return {
    el,
    open(kind) {
      token += 1;
      const mine = token;
      set({ s: 'preparing' });
      void (async () => {
        try {
          const [snapshot, homeZone, deviceId] = await Promise.all([ctx.backup.readSnapshot(), ctx.settings.getHomeZone(), ctx.settings.getDeviceId()]);
          if (mine !== token) return;
          const res = prepareExport(kind, snapshot, { now: ctx.now(), deviceId, homeZone, appVersion: appVersion(), platform });
          set(res.ok ? { s: 'ready', p: res.prepared, note: 'none' } : { s: 'failed', reason: res.reason });
        } catch {
          if (mine === token) set({ s: 'failed', reason: 'read-failed' });
        }
      })();
    },
    busy: () => state.s === 'preparing' || state.s === 'ready' || state.s === 'saving' || state.s === 'failed',
    preparing: () => state.s === 'preparing',
    close,
    destroy() {
      destroyed = true;
      token += 1;
      unregister();
    },
  };
}
