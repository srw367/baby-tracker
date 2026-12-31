import { h } from '../dom';

/**
 * #294, on Home and the medicine form: an older dose on screen, or none, must not pass for the last one. Nothing of the
 * record itself is shown. Returned hidden.
 */
export function unreadableDoseLine(): HTMLElement {
  const line = h('p', { class: 'warn care-unreadable' }, "A medicine entry can't be read. A later dose may be missing.");
  line.hidden = true;
  return line;
}
