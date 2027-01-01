// Settings: Location (#5), Units (#9, saved on change), Home time zone (#133), Data (#12).
// Place names reach the DOM only as bdi text nodes or an input's value (ADR 0012, design 9).
import type { LocationRef, PlaceRecord } from '../../domain/types';
import { ConflictError, ValidationError } from '../../repo/errors';
import { PLACE_NAME_MAX } from '../../domain/limits';
import type { BabyState } from '../../repo/settings';
import { createConfirmBar } from '../components/confirm-bar';
import { createExportPanel } from '../components/export-panel';
import { createHomeZoneField } from '../components/home-zone-field';
import { createOpeningTimes } from '../components/opening-times';
import { SHOW_LIMIT_MS } from '../components/late-list';
import { renderTempStatus } from '../components/temp-location-banner';
import type { Screen } from '../context';
import { clear, h } from '../dom';
import { clearTempDefault } from '../temp-default';
import { lastExportedText } from '../view/export-vm';
import { guardSettingsText, renameChanged, sameName } from '../view/settings-vm';
import type { Sending } from '../view/settings-vm';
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

const BABY_LINE: Record<Exclude<BabyState, 'none'>, string> = {
  saved: "Baby's birth date and sex are saved.",
  unreadable: "A birth date and sex are stored but can't be read.",
};
const BABY_QUESTION = "Clear the baby's birth date and sex?";

export const settings: Screen = (root, ctx) => {
  let data: Data | null = null;
  let renaming: { id: string; original: string; text: string; error: string } | null = null;
  let confirming: string | null = null;
  let rowError: { id: string; text: string } | null = null;
  // Text whose write is under way: leaving then asks nothing (#177). A failed write puts it back to null.
  const sending: Sending = { rename: null, add: null, name: null };

  // Leaving asks nothing while a write is under way, so a write that fails after that is said where the parent now is (#177).
  let left = false;
  const sayIfLeft = (what: string, e: unknown) => {
    if (left) ctx.toast.show({ parts: [e instanceof ValidationError ? `${what} ${errorText(e)}` : what] });
  };

  const discardBar = createConfirmBar('Discard what you typed?');
  root.append(discardBar.el); // at the top of the screen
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

  // Units (#9, F-13): a radio group that saves on change.
  const unitsError = h('p', { class: 'field-error', role: 'alert' });
  unitsError.hidden = true;
  const unitRadios: Record<'us' | 'metric', HTMLInputElement> = {
    us: h('input', { type: 'radio', name: 'units', value: 'us' }),
    metric: h('input', { type: 'radio', name: 'units', value: 'metric' }),
  };
  const unitRow = (u: 'us' | 'metric', label: string) => h('label', { class: 'check-row' }, unitRadios[u], label);
  const unitsGroup = h(
    'div',
    { role: 'radiogroup', 'aria-labelledby': 'units-h', class: 'units-group' },
    unitRow('us', 'US (oz, lb, °F)'),
    unitRow('metric', 'Metric (ml, kg, °C)'),
  );
  root.append(h('section', { 'aria-labelledby': 'units-h', class: 'data-section' }, h('h2', { id: 'units-h' }, 'Units'), unitsGroup, unitsError));
  // Disabled until the stored value is read, so an early tap cannot be lost or undone by the read arriving (#56, F-13).
  unitRadios.us.disabled = true;
  unitRadios.metric.disabled = true;
  const showUnits = (u: 'us' | 'metric') => {
    unitRadios.us.checked = u === 'us';
    unitRadios.metric.checked = u === 'metric';
    unitRadios.us.disabled = false;
    unitRadios.metric.disabled = false;
    unitsGroup.dataset.ready = 'true';
  };
  for (const u of ['us', 'metric'] as const) {
    unitRadios[u].addEventListener('change', () => {
      void (async () => {
        try {
          await ctx.settings.setUnits(u);
          unitsError.hidden = true;
        } catch (e) {
          unitsError.textContent = errorText(e);
          unitsError.hidden = false;
          showUnits(await ctx.settings.getUnits().catch(() => 'us' as const));
        }
      })();
    });
  }
  const stopUnits = ctx.live.watch(
    () => ctx.settings.getUnits(),
    showUnits,
    () => {
      if (unitsGroup.dataset.ready !== 'true') showUnits('us');
    }, // the read failed: US, and the radios work (a save reports its own error)
  );

  // Home time zone (#133, D-11). A prepared export holds the old zone's days, so a change drops it.
  const zoneField = createHomeZoneField(ctx, { onChange: () => panel.close() });
  root.append(zoneField.el);

  // This phone's name (#11, F-09): shown on every timeline row this phone logged. Empty clears it. It is user text: an input
  // value only. It is also written into backups (see the README warning).
  const nameInput = h('input', {
    type: 'text',
    class: 'input',
    'aria-label': "This phone's name",
    placeholder: 'This phone',
    maxlength: String(PLACE_NAME_MAX),
    autocomplete: 'off',
    enterkeyhint: 'done',
  });
  const nameStatus = h('p', { class: 'muted', role: 'status' });
  const nameError = h('p', { class: 'field-error', role: 'alert' });
  nameError.hidden = true;
  const nameForm = h(
    'form',
    { class: 'add-place', novalidate: '' },
    nameInput,
    h('button', { type: 'submit', class: 'btn' }, 'Save'),
  );
  root.append(h('section', { 'aria-labelledby': 'name-h', class: 'data-section' }, h('h2', { id: 'name-h' }, "This phone's name"), nameForm, nameError, nameStatus));
  let nameDirty = false;
  let storedName = ''; // the last name the live query gave
  nameInput.addEventListener('input', () => {
    nameDirty = true;
    nameError.hidden = true;
    nameStatus.textContent = '';
  });
  nameForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void (async () => {
      const text = nameInput.value.trim();
      sending.name = text;
      try {
        await ctx.settings.setParentName(await ctx.settings.getDeviceId(), text === '' ? null : text);
        nameError.hidden = true;
        // Typed again while it was saved: that stays in the box, unsaved (#199).
        if (nameInput.value.trim() === text) {
          nameDirty = false;
          nameStatus.textContent = text === '' ? 'Name cleared.' : 'Saved.';
        }
      } catch (e) {
        nameError.textContent = errorText(e);
        nameError.hidden = false;
        sayIfLeft("This phone's name was not saved.", e);
      }
      sending.name = null;
    })();
  });
  const stopName = ctx.live.watch(
    async () => ctx.settings.getParentName(await ctx.settings.getDeviceId()),
    (name) => {
      storedName = name ?? '';
      // Never overwrite a field the parent is in (typed or focused): the stored name only fills an untouched field.
      if (!nameDirty && document.activeElement !== nameInput) nameInput.value = storedName;
    },
    () => {},
  );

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
      h('a', { class: 'btn btn-action btn-link', href: '#/twice' }, 'Events to check'),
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
      const text = (sending.add = addInput.value);
      try {
        await ctx.settings.addPlace(text);
        if (sameName(addInput.value, text)) addInput.value = ''; // another name typed meanwhile stays (#199)
        setAddError('');
      } catch (e) {
        setAddError(errorText(e));
        sayIfLeft('The new place was not added.', e);
      }
      sending.add = null;
    })();
  });
  addInput.addEventListener('input', () => setAddError(''));

  // Discard clears at once and reads nothing: the database may be closed (design data-model-and-storage.md 7.4.8).
  const discard = () => {
    renaming = null;
    addInput.value = '';
    setAddError('');
    nameInput.value = storedName;
    nameDirty = false;
    nameError.hidden = true;
    paint();
  };
  // Keep editing gives the focus back to the text field that last had it (#177).
  let lastField: HTMLInputElement | undefined;
  const noteField = (ev: Event) => {
    if (ev.target instanceof HTMLInputElement && ev.target.type === 'text') lastField = ev.target;
  };
  root.addEventListener('focusin', noteField); // `root` outlives the screen: taken off on leaving (#199)
  const refocus = () => {
    // The rename box is a new element after a repaint of the list.
    (lastField?.isConnected ? lastField : list.querySelector('input'))?.focus();
  };

  const unregister = guardSettingsText(
    ctx.forms,
    () => ({ rename: renaming, add: addInput.value, name: nameInput.value, nameDirty, storedName, places: data?.places ?? [] }),
    sending,
    (proceed) =>
      discardBar.ask(() => {
        discard();
        proceed();
      }, refocus),
  );

  // Another row's Rename or Remove closes the open rename: a changed name is asked about first, as on leaving (#199).
  const leaveRename = (then: () => void) => {
    const go = () => {
      then();
      paint();
    };
    if (renaming && renameChanged(renaming, sending.rename)) discardBar.ask(go, () => list.querySelector('input')?.focus());
    else go();
  };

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

  // The home server (home build only). Above Baby's box, so it is shown with the other sections.
  const server = ctx.server?.settingsSection(ctx);
  if (server) root.append(server.el);

  root.append(createOpeningTimes()); // how long the app took to open (#325)

  // Birth date and sex (design outings-and-growth.md 2.3): shown only when something is stored, so that it can be cleared.
  // The screen is told that it is there and never what it says.
  const babyBox = h('div');
  root.append(babyBox);
  let baby: BabyState = 'none';
  let clearingBaby = false;
  let babyError = '';
  function paintBaby(): void {
    clear(babyBox);
    if (baby === 'none') return;
    const ask = (asking: boolean) => {
      clearingBaby = asking;
      babyError = '';
      paintBaby();
      babyBox.lastElementChild?.scrollIntoView({ block: 'nearest' });
    };
    const section = h('section', { 'aria-labelledby': 'baby-h', class: 'data-section' }, h('h2', { id: 'baby-h' }, 'Baby'), h('p', {}, BABY_LINE[baby]));
    if (clearingBaby) {
      // The answers sit on the right: the scroll that shows the question can put their row level with the first Clear,
      // and neither may come up under a finger that is still there (ADR 0050).
      section.append(
        h('p', {}, BABY_QUESTION),
        h(
          'div',
          { class: 'row-actions row-end' },
          button('Clear', () => {
            ask(false);
            void (async () => {
              try {
                await ctx.settings.setBaby(null);
              } catch (e) {
                babyError = errorText(e);
                paintBaby();
              }
            })();
          }),
          button('Cancel', () => ask(false)),
        ),
      );
    } else {
      section.append(h('div', { class: 'row-actions' }, button('Clear', () => ask(true))));
    }
    if (babyError !== '') section.append(h('p', { class: 'field-error', role: 'alert' }, babyError));
    babyBox.append(section);
  }
  const stopBaby = ctx.live.watch(
    () => ctx.settings.getBabyState(),
    (v) => {
      if (v !== baby) {
        clearingBaby = false;
        babyError = '';
      }
      baby = v;
      paintBaby();
    },
    () => {},
  );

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
      const save = () => {
        const text = (sending.rename = r.text);
        void run(
          async () => {
            await ctx.settings.renamePlace(p.id, text).catch((e: unknown) => {
              sayIfLeft('The new place name was not saved.', e);
              throw e;
            });
            sending.rename = null;
            // Typed again while it was saved: the box stays open with it (#199).
            if (sameName(r.text, text)) {
              if (renaming === r) renaming = null;
            } else r.original = text;
            paint();
          },
          (t) => {
            sending.rename = null;
            r.error = t;
          },
        );
      };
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
      button('Rename', () =>
        leaveRename(() => {
          renaming = { id: p.id, original: p.name, text: p.name, error: '' };
          confirming = null;
        }),
      ),
    );
    if (!isHome) {
      if (isTemp) actions.append(h('span', { class: 'muted' }, 'Clear the default first'));
      else {
        actions.append(
          button('Remove', () =>
            leaveRename(() => {
              confirming = p.id;
              renaming = null;
            }),
          ),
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
    const typing = list.querySelector('input') === document.activeElement;
    clear(list);
    for (const p of places) list.append(rowFor(p, temp));
    if (typing) list.querySelector('input')?.focus(); // the rename box is a new element: the keyboard stays (#199)
  }

  // The places list paints above most controls, and only after a read. No section is shown until then, or a control would
  // move under the finger and lose the tap (#186, F-13). A read that fails or takes too long shows them all the same.
  const sections = [...root.querySelectorAll<HTMLElement>(':scope > section'), babyBox]; // Baby's section is in its box
  const showSections = () => sections.forEach((s) => (s.hidden = false));
  sections.forEach((s) => (s.hidden = true));
  const showLimit = setTimeout(showSections, SHOW_LIMIT_MS);

  let first = true;
  const stopWatch = ctx.live.watch(
    async (): Promise<Data> => {
      try {
        return { places: await ctx.settings.listPlaces(), temp: await ctx.settings.getTempLocation() };
      } catch (e) {
        showSections(); // here, not in the error callback: liveQuery never calls that for AbortError or DatabaseClosedError
        throw e;
      }
    },
    (v) => {
      data = v;
      rowError = null;
      // A place removed elsewhere must not leave a stale rename or confirm open.
      if (renaming && !v.places.some((p) => p.id === renaming!.id)) renaming = null;
      if (confirming && !v.places.some((p) => p.id === confirming)) confirming = null;
      paint();
      showSections();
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
    left = true;
    root.removeEventListener('focusin', noteField);
    clearTimeout(showLimit);
    stopWatch();
    stopLast();
    server?.dispose();
    stopUnits();
    stopName();
    stopBaby();
    zoneField.dispose();
    panel.destroy();
    unregister();
  };
};
