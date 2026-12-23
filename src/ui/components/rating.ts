// Put-down rating (F-15, design 6.4, decision 100): five buttons in one row, the end labels under 1 and 5.
// Night sleep with no rating shows the prompt card (with Skip); a nap, and a night after Skip, shows one row
// "Rate put-down (optional)" that opens the same five buttons. Text is app text only.
import { h } from '../dom';
import { ratingLabel, ratingView, RATINGS, tapRating } from '../view/sleep-vm';
import type { Rating, SleepType } from '../view/sleep-vm';

export interface RatingField {
  el: HTMLElement;
  rating(): Rating | null;
  setType(type: SleepType | null): void;
  /** Shows a rating that came from the stored entry (another tab, the edit form). Does not call onRate. */
  setRating(rating: Rating | null): void;
  /** Disables every button while a write is in flight (one write per tap). */
  setDisabled(disabled: boolean): void;
}

export const RATING_QUESTION = 'How hard was it to put baby down?';
let fields = 0;

export function createRatingField(o: {
  type: SleepType | null; // null (past form, nothing chosen yet) behaves like a nap
  rating: Rating | null;
  skipped: boolean; // true where a prompt would be out of place (edit form)
  onRate(r: Rating | null): void; // every tap, with the new value
  onSkip?(): void;
  /** A tap is a choice, not a toggle: tapping the selected number selects it again (the second rating ask, F-15.15). */
  choose?: boolean;
}): RatingField {
  let type = o.type;
  let rating = o.rating;
  let skipped = o.skipped;
  let expanded = false;
  let disabled = false;
  const nth = ++fields;
  const el = h('div', { class: 'field rating-field' });

  const group = (): HTMLElement => {
    const buttons = RATINGS.map((n) => {
      const b = h('button', { type: 'button', class: 'rating-btn', 'aria-pressed': String(rating === n) }, String(n));
      b.disabled = disabled;
      b.setAttribute('data-same', `rating-${nth}-${n}`); // redrawn after each tap, still the same button (#143)
      b.addEventListener('click', () => {
        rating = o.choose ? n : tapRating(rating, n);
        o.onRate(rating);
        render();
      });
      return b;
    });
    return h('div', { class: 'rating', role: 'group', 'aria-label': 'Put-down rating' }, ...buttons);
  };
  const ends = (): HTMLElement => h('div', { class: 'rating-ends' }, h('span', {}, ratingLabel(1)), h('span', {}, ratingLabel(5)));

  const render = () => {
    const view = ratingView({ type: type ?? 'nap', rating, skipped });
    if (view === 'collapsed' && !expanded) {
      const row = h('button', { type: 'button', class: 'btn rating-open' }, 'Rate put-down (optional)');
      row.addEventListener('click', () => {
        expanded = true;
        render();
      });
      el.replaceChildren(row);
      return;
    }
    if (view === 'prompt') {
      const skip = h('button', { type: 'button', class: 'btn' }, 'Skip');
      skip.addEventListener('click', () => {
        skipped = true;
        o.onSkip?.();
        render();
      });
      el.replaceChildren(h('div', { class: 'rating-prompt' }, h('p', { class: 'field-label' }, RATING_QUESTION), group(), ends(), h('div', { class: 'row-actions' }, skip)));
      return;
    }
    el.replaceChildren(group(), ends());
  };
  render();

  return {
    el,
    rating: () => rating,
    setType(t) {
      if (t === type) return;
      type = t;
      render();
    },
    setRating(r) {
      if (r === rating) return;
      rating = r;
      render();
    },
    setDisabled(v) {
      disabled = v;
      for (const b of Array.from(el.querySelectorAll('.rating-btn'))) (b as HTMLButtonElement).disabled = v;
    },
  };
}
