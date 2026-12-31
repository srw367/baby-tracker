// The "Opening times" section of Settings (#325, design pwa-shell.md 14.4). The record is read only when the list is
// asked for, and it reaches the page as text only.
import { clear, h } from '../dom';
import { clearOpenings, readOpenings } from '../opening-log';
import { openingLines, type OpeningLine } from '../view/opening-vm';

const storage = () => localStorage;

function row({ first, second, third }: OpeningLine): HTMLElement {
  const top = h('p', {}, first);
  if (first.endsWith(', slow')) {
    const at = first.indexOf(' · ') + 3;
    top.textContent = first.slice(0, at);
    top.append(h('span', { class: 'slow' }, first.slice(at)));
  }
  const li = h('li', {}, top);
  if (second !== null) li.append(h('p', {}, second));
  if (third.length > 0) li.append(h('p', {}, third.join(' ')));
  return li;
}

export function createOpeningTimes(): HTMLElement {
  const toggle = h('button', { type: 'button', class: 'btn btn-action', 'aria-expanded': 'false' }, 'Show opening times');
  const status = h('p', { role: 'status' });
  const content = h('div', { class: 'openings-content' });
  const body = h('div', { class: 'openings-content' }, status, content);
  body.hidden = true;

  const empty = () => h('p', {}, 'No openings recorded yet.');

  const fill = () => {
    clear(content);
    status.textContent = '';
    const lines = openingLines(readOpenings(storage));
    if (lines.length === 0) {
      content.append(empty());
      return;
    }
    const clearButton = h('button', { type: 'button', class: 'btn btn-action' }, 'Clear opening times');
    clearButton.addEventListener('click', () => {
      clearOpenings(storage);
      clear(content);
      content.append(empty());
      status.textContent = 'Cleared.';
      toggle.focus();
    });
    content.append(
      h('p', {}, 'After a slow opening, take a screenshot of this list.'),
      // role: WebKit drops the list and its count when the markers are styled away.
      h('ol', { class: 'openings', role: 'list' }, ...lines.map(row)),
      h('p', { class: 'muted' }, 'Felt slow, but the time is short? The wait was in the phone, before the app started.'),
      h('p', { class: 'muted' }, 'No line for that time? The app was still open and only came back. That is not measured.'),
      clearButton,
    );
  };

  toggle.addEventListener('click', () => {
    const open = body.hidden;
    if (open) fill();
    body.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Hide opening times' : 'Show opening times';
  });

  return h(
    'section',
    { 'aria-labelledby': 'openings-h', class: 'data-section' },
    h('h2', { id: 'openings-h' }, 'Opening times'),
    h('p', { class: 'muted' }, 'How long the app took to open. Kept on this phone only.'),
    toggle,
    body,
  );
}
