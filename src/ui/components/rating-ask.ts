// The second ask of decision 100 (F-15): a night sleep stopped with no rating gets the rating question once more.
// The stop is already saved. The card sits under the header on whatever Home or log screen is showing; a rating tap
// saves it, Skip leaves null; either way the question is gone and never comes back. Leaving Home for another screen
// also drops it (the edit form has the rating).
import type { Uuid } from '../../domain/types';
import type { AppContext } from '../context';
import { h } from '../dom';
import { createRatingField } from './rating';

export interface RatingAsk {
  el: HTMLElement;
  ask(id: Uuid): void;
  dismiss(): void;
}

export function createRatingAsk(ctx: Pick<AppContext, 'entries'>): RatingAsk {
  const el = h('section', { class: 'rating-ask', 'aria-label': 'Put-down question' });
  el.hidden = true;
  let token = 0;
  const dismiss = () => {
    token += 1;
    el.hidden = true;
    el.replaceChildren();
  };
  const error = h('p', { class: 'field-error', role: 'alert' });
  error.hidden = true;

  return {
    el,
    dismiss,
    ask(id) {
      dismiss();
      const mine = token;
      const field = createRatingField({
        type: 'night',
        rating: null,
        skipped: false,
        onSkip: dismiss,
        onRate: (r) => {
          void (async () => {
            try {
              const e = await ctx.entries.get(id);
              if (e && e.kind === 'sleep') {
                await ctx.entries.update(id, { details: { type: e.details.type, rating: r, settleMinutes: e.details.settleMinutes } });
              }
              if (mine === token) dismiss();
            } catch {
              if (mine !== token) return;
              error.textContent = "Couldn't save the rating. Try again.";
              error.hidden = false;
            }
          })();
        },
      });
      error.hidden = true;
      el.append(field.el, error);
      el.hidden = false;
    },
  };
}
