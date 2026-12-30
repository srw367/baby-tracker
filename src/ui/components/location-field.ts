// Location field (design 3.4, 8.2): saved places as one-tap chips, "+ New", and "until I clear it".
// Place names reach the DOM only inside bdi elements or an input's value (ADR 0012, design 9).
import { PLACE_NAME_MAX } from '../../domain/limits';
import type { LocationRef } from '../../domain/types';
import { normalizePlaceName } from '../../domain/text';
import type { AppContext } from '../context';
import { clear, h } from '../dom';
import { choiceFromRef } from '../view/entry-form-vm';
import type { LocationFieldState } from '../view/entry-form-vm';
import { buildPlaceChips, matchPlace } from '../view/places-vm';
import { watchLateList } from './late-list';

export interface LocationField {
  el: HTMLElement;
  state(): LocationFieldState;
  /** Shows `next` without calling onChange (a change elsewhere, or a failed write: the field shows what is stored). */
  setState(next: LocationFieldState): void;
  showError(message: string): void;
  /** True while "+ New" holds a name that "Use" has not taken (#129). */
  pending(): boolean;
  /** When a name is pending: says so under the field, focuses its box and returns true (the form must not save). */
  blockOnPending(): boolean;
  dispose(): void;
}

export const PENDING_PLACE_TEXT = 'Tap Use to add this place, or clear the name.';

export function createLocationField(
  ctx: Pick<AppContext, 'live' | 'settings'>,
  o: { defaultLocation: LocationRef; initial: LocationFieldState; onChange(s: LocationFieldState): void; around?: HTMLElement },
): LocationField {
  let state = o.initial;
  let places: unknown[] = []; // the list the chips are painted from
  let known: unknown[] = []; // the newest list read; differs only when it came too late to be painted
  let adding = false;
  const chips = h('div', { class: 'chips' });
  // The typed-name input exists only while "+ New" is open, so a stopped breast feed's edit screen has no text input.
  const addRow = h('div', { class: 'chips add-place-row' });
  addRow.hidden = true;
  let addInput: HTMLInputElement | undefined;
  const openAddRow = (): void => {
    const input = h('input', {
      type: 'text',
      class: 'input',
      'aria-label': 'New place',
      maxlength: String(PLACE_NAME_MAX),
      autocomplete: 'off',
      enterkeyhint: 'done',
    });
    input.addEventListener('input', () => {
      if (input.value.trim() === '') clearPending();
    });
    const use = h('button', { type: 'button', class: 'btn' }, 'Use');
    use.addEventListener('click', useTyped);
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        useTyped();
      }
    });
    addInput = input;
    addRow.replaceChildren(input, use);
  };
  const defaultRow = h('label', { class: 'check-row' });
  defaultRow.hidden = true;
  const box = h('input', { type: 'checkbox' });
  const boxText = h('span', {});
  defaultRow.append(box, boxText);
  const error = h('p', { class: 'field-error', role: 'alert' });
  error.hidden = true;

  const showError = (message: string, blocking = false): void => {
    error.textContent = message;
    error.hidden = message === '';
    error.toggleAttribute('data-blocking', blocking);
    if (blocking) addInput?.setAttribute('aria-invalid', 'true');
    else addInput?.removeAttribute('aria-invalid');
  };
  const clearPending = (): void => {
    if (error.hasAttribute('data-blocking')) showError('');
  };
  const pending = (): boolean => adding && (addInput?.value.trim() ?? '') !== '';

  const defaultRef = o.defaultLocation;
  const sameAsDefault = (): boolean => {
    const c = state.choice;
    return c.kind === 'saved' && c.placeId === defaultRef.placeId;
  };
  const choiceRef = (): LocationRef | null => {
    const c = state.choice;
    if (c.kind === 'saved') return { placeId: c.placeId, name: c.name };
    if (c.kind === 'snapshot') return c.ref;
    return null;
  };

  const set = (next: LocationFieldState) => {
    // The parent has changed the place: a list that came too late to be painted is shown now, so the place just left
    // is one tap away. Chips are new elements, so a quick second tap is ignored on all of them (ADR 0050).
    if (next.choice !== state.choice) places = known;
    state = next;
    paint();
    o.onChange(state);
  };
  const choose = (ref: LocationRef) => {
    adding = false;
    set({ choice: choiceFromRef(ref), makeDefault: false });
  };

  const makeChip = (selected: boolean, ...kids: Array<Node | string>) => {
    return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(selected) }, ...kids);
  };

  function paint(): void {
    clear(chips);
    const sel = choiceRef();
    if (state.choice.kind === 'new') {
      chips.append(makeChip(true, h('bdi', {}, normalizePlaceName(state.choice.name)), ' (new)'));
    }
    // A running screen stores a typed name and stays: its "(new)" chip is that place's only chip, so nothing moves (#196).
    const typed = state.choice.kind === 'new' ? matchPlace(places, state.choice.name)?.id : undefined;
    const list = buildPlaceChips({ places, selected: sel ?? defaultRef, defaultLocation: defaultRef });
    for (const c of list.filter((x) => x.placeId !== typed)) {
      const selected = sel !== null && c.selected;
      const b = makeChip(selected, h('bdi', {}, c.name));
      b.addEventListener('click', () => choose({ placeId: c.placeId, name: c.name }));
      chips.append(b);
    }
    const plus = h('button', { type: 'button', class: 'chip' }, '+ New'); // an action, not a toggle
    plus.addEventListener('click', () => {
      adding = true;
      paint();
      addInput?.focus();
    });
    chips.append(plus);
    if (adding && !addInput) openAddRow();
    if (!adding) {
      clearPending();
      addInput = undefined;
      addRow.replaceChildren();
    }
    addRow.hidden = !adding;

    // A saved place that no longer exists can never become the temporary default (F-19.13).
    const c = state.choice;
    const removed =
      c.kind === 'saved' && c.placeId !== 'home' && !known.some((p) => (p as { id?: unknown } | null)?.id === c.placeId);
    const differs = !sameAsDefault() && !removed;
    defaultRow.hidden = !differs;
    if (differs) {
      const toHome = state.choice.kind === 'saved' && state.choice.placeId === 'home';
      boxText.textContent = toHome ? 'Go back to Home for new entries' : 'Use for all new entries until I clear it';
      box.checked = state.makeDefault;
    }
  }

  function useTyped(): void {
    const name = addInput?.value ?? '';
    adding = false;
    if (name.trim() === '') {
      paint();
      return;
    }
    const match = matchPlace(known, name);
    if (match) choose({ placeId: match.id, name: match.name });
    else set({ choice: { kind: 'new', name }, makeDefault: false });
  }
  box.addEventListener('change', () => set({ ...state, makeDefault: box.checked }));

  const el = h('div', { class: 'field', role: 'group', 'aria-label': 'Location' }, h('div', { class: 'field-label' }, 'Location'), chips, addRow, defaultRow, error);
  // The chips and what is below them stay hidden until the places are read (#189).
  const stop = watchLateList(
    ctx.live,
    el,
    () => ctx.settings.listPlaces(),
    (v) => {
      places = known = v;
      paint();
    },
    (v) => (known = v),
    o.around,
  );
  paint();

  return {
    el,
    state: () => state,
    setState(next) {
      // An open "+ New" box stays, with its focus and text: this is never the parent's own tap (#236).
      state = next;
      paint();
    },
    showError: (message) => showError(message),
    pending,
    blockOnPending() {
      if (!pending()) return false;
      showError(PENDING_PLACE_TEXT, true);
      addInput?.focus({ preventScroll: true }); // the line by Save does the scrolling
      return true;
    },
    dispose: stop,
  };
}
