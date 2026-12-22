// Boot error screen. Imports dom.ts only, so it works when everything else failed.
import { BOOT_ERROR_TEXT } from '../boot-error';
import type { BootErrorKind } from '../boot-error';
import { clear, h } from '../dom';

export function renderError(root: HTMLElement, kind: BootErrorKind, retry: () => void, step?: string): void {
  const t = BOOT_ERROR_TEXT[kind];
  const btn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Try again');
  btn.addEventListener('click', retry);
  clear(root);
  root.dataset.state = 'error';
  root.append(h('main', { class: 'error-screen' }, h('h1', {}, t.title), h('p', {}, t.help), btn, h('p', { class: 'muted code' }, step ? `${kind} (${step})` : kind)));
}
