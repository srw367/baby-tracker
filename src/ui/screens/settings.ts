// Settings (#5): the Location section. #9 (units) and #12 (export) add their sections later.
// Place names reach the DOM only as bdi text nodes or an input's value (ADR 0012, design 9).
import type { LocationRef, PlaceRecord } from '../../domain/types';
import { ConflictError, ValidationError } from '../../repo/errors';
import { PLACE_NAME_MAX } from '../../domain/limits';
import { createExportPanel } from '../components/export-panel';
import { renderTempStatus } from '../components/temp-location-banner';
import type { Screen } from '../context';
import { clear, h } from '../dom';
import { clearTempDefault } from '../temp-default';
import { lastExportedText } from '../view/export-vm';
import { issueText, TEMP_DEFAULT_TEXT } from '../view/issue-text';

interface Data {
  places: PlaceRecord[];
  temp: LocationRef | null;
}

/** App text for a failed write. Never includes the user's text. */
function errorText(e: unknown): string {
  if (e instanceof ValidationError) return issueText(e.issues[0] ?? { field: '', code: '' });
  if (e instanceof ConflictError && e.message === 'temp-default') return TEMP_DEFAULT_TEXT;
  return "Couldn't save. Try again.";
}

export const settings: Screen = (root, ctx) => {
  let data: Data | null = null;
  let renaming: { id: string; original: string; text: string; error: string } | null = null;
  let confirming: string | null = null;
  let rowError: { id: string; text: string } | null = null;

  const status = h('div', { class: 'status' });
  const list = h('ul', { class: 'places' });
  const addInput = h('input', {
    type: 'text',
    class: 'input',
    'aria-label': 'Add place',
    maxlength: String(PLACE_NAME_MAX),
    autocomplete: 'off',
    enterkeyhint: 'done',
  });
  const addError = h('p', { class: 'field-error', role: 'alert' });
  addError.hidden = true;
  const addForm = h('form', { class: 'add-place', novalidate: '' }, addInput, h('button', { type: 'submit', class: 'btn' }, 'Add'));
  root.append(h('section', { 'aria-labelledby': 'loc-h' }, h('h2', { id: 'loc-h' }, 'Location'), status, list, addForm, addError));

  // Data: export and import (#12). The panel shows the file before anything is shared.
  const lastExported = h('p', { class: 'last-exported' }, '');
  const exportButtons: HTMLButtonElement[] = [];
  const panel = createExportPanel(ctx, () => {
    for (const b of exportButtons) b.disabled = panel.preparing();
  });
  const exportButton = (label: string, kind: 'json' | 'csv') => {
    const b = h('button', { type: 'button', class: 'btn btn-action' }, label);
    b.addEventListener('click', () => panel.open(kind));
    exportButtons.push(b);
    return b;
  };
  root.append(
    h(
      'section',
      { 'aria-labelledby': 'data-h', class: 'data-section' },
      h('h2', { id: 'data-h' }, 'Data'),
      lastExported,
      exportButton('Export backup (JSON)', 'json'),
      exportButton('Export spreadsheet (CSV)', 'csv'),
      h('a', { class: 'btn btn-action btn-link', href: '#/settings/import' }, 'Import a backup…'),
      panel.el,
    ),
  );
  const stopLast = ctx.live.watch(
    async () => ({ at: await ctx.backup.getLastExportAt(), zone: await ctx.settings.getHomeZone() }),
    (v) => {
      lastExported.textContent = lastExportedText(v.at, v.zone);
    },
    () => {},
  );

  const setAddError = (text: string) => {
    addError.textContent = text;
    addError.hidden = text === '';
  };
  addForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void (async () => {
      try {
        await ctx.settings.addPlace(addInput.value);
        addInput.value = '';
        setAddError('');
      } catch (e) {
        setAddError(errorText(e));
      }
    })();
  });
  addInput.addEventListener('input', () => setAddError(''));

  const unregister = ctx.forms.register(() => renaming !== null && renaming.text !== renaming.original);

  const run = async (fn: () => Promise<void>, onError: (t: string) => void) => {
    try {
      await fn();
    } catch (e) {
      onError(errorText(e));
      paint();
    }
  };

  const button = (label: string, onClick: () => void) => {
    const b = h('button', { type: 'button', class: 'btn' }, label);
    b.addEventListener('click', onClick);
    return b;
  };

  const rowFor = (p: PlaceRecord, temp: LocationRef | null): HTMLElement => {
    const isHome = p.id === 'home';
    const isTemp = temp?.placeId === p.id;
    const label = h('div', { class: 'place-name' }, h('bdi', {}, p.name), isHome ? ' (permanent default)' : isTemp ? ' ✓ default' : '');
    const li = h('li', { class: 'place' }, label);

    if (renaming?.id === p.id) {
      const r = renaming;
      const input = h('input', { type: 'text', class: 'input', 'aria-label': 'New name', maxlength: String(PLACE_NAME_MAX), autocomplete: 'off', enterkeyhint: 'done' });
      input.value = r.text;
      input.addEventListener('input', () => (r.text = input.value));
      const save = () =>
        void run(
          async () => {
            await ctx.settings.renamePlace(p.id, r.text);
            renaming = null;
            paint();
          },
          (t) => (r.error = t),
        );
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          save();
        }
      });
      const err = h('p', { class: 'field-error', role: 'alert' }, r.error);
      err.hidden = r.error === '';
      li.append(
        input,
        h(
          'div',
          { class: 'row-actions' },
          button('Save', save),
          button('Cancel', () => {
            renaming = null;
            paint();
          }),
        ),
        err,
      );
      return li;
    }

    if (confirming === p.id) {
      li.append(
        h('p', {}, 'Remove ', h('bdi', {}, p.name), '? Old entries keep the name.'),
        h(
          'div',
          { class: 'row-actions' },
          button('Remove', () =>
            void run(
              async () => {
                await ctx.settings.removePlace(p.id);
                confirming = null;
                paint();
              },
              (t) => {
                confirming = null;
                rowError = { id: p.id, text: t };
              },
            ),
          ),
          button('Cancel', () => {
            confirming = null;
            paint();
          }),
        ),
      );
      return li;
    }

    const actions = h('div', { class: 'row-actions' });
    if (!isHome && !isTemp) {
      actions.append(
        button('Use as default', () =>
          void run(
            () => ctx.settings.setTempLocation({ placeId: p.id, name: p.name }),
            (t) => (rowError = { id: p.id, text: t }),
          ),
        ),
      );
    }
    actions.append(
      button('Rename', () => {
        renaming = { id: p.id, original: p.name, text: p.name, error: '' };
        confirming = null;
        paint();
      }),
    );
    if (!isHome) {
      if (isTemp) actions.append(h('span', { class: 'muted' }, 'Clear the default first'));
      else {
        actions.append(
          button('Remove', () => {
            confirming = p.id;
            renaming = null;
            paint();
          }),
        );
      }
    }
    li.append(actions);
    if (rowError?.id === p.id) li.append(h('p', { class: 'field-error', role: 'alert' }, rowError.text));
    return li;
  };

  function paint(): void {
    if (!data) return;
    const { places, temp } = data;
    clear(status);
    if (temp) status.append(renderTempStatus(temp, () => void clearTempDefault(ctx, temp), 'banner-inline'));
    clear(list);
    for (const p of places) list.append(rowFor(p, temp));
  }

  let first = true;
  const stopWatch = ctx.live.watch(
    async (): Promise<Data> => ({ places: await ctx.settings.listPlaces(), temp: await ctx.settings.getTempLocation() }),
    (v) => {
      data = v;
      rowError = null;
      // A place removed elsewhere must not leave a stale rename or confirm open.
      if (renaming && !v.places.some((p) => p.id === renaming!.id)) renaming = null;
      if (confirming && !v.places.some((p) => p.id === confirming)) confirming = null;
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

  return () => {
    stopWatch();
    stopLast();
    panel.destroy();
    unregister();
  };
};
