// The second ask of decision 100 (F-15): a night sleep stopped with no rating gets the rating question once more.
// The stop is already saved. The card sits under the header on whatever Home or log screen is showing; a rating tap
// saves it, Skip leaves null; either way the question is gone and never comes back. Leaving Home for another screen
// also drops it (the edit form has the rating).
import type { Uuid } from '../../domain/types';
import type { UndoToken } from '../../repo/entries';
import { ConflictError, NotFoundError } from '../../repo/errors';
import type { AppContext } from '../context';
import { h } from '../dom';
import { createRatingField } from './rating';
import { keepingPlaces } from './wait-to-read';

export interface RatingAsk {
  el: HTMLElement;
  /** `joinUndo`: the token of the stop that caused the ask, so one Undo reverts the stop and the rating (ADR 0028). */
  ask(id: Uuid, joinUndo?: UndoToken): void;
  dismiss(): void;
}

export function createRatingAsk(ctx: Pick<AppContext, 'entries' | 'toast'>): RatingAsk {
  const el = h('section', { class: 'rating-ask', 'aria-label': 'Put-down question' });
  el.hidden = true;
  let token = 0;
  // The question sits above the screen: its coming and going move what is below it (#141).
  const dismiss = () => {
    token += 1;
    keepingPlaces(() => {
      el.hidden = true;
      el.replaceChildren();
    });
  };
  const error = h('p', { class: 'field-error', role: 'alert' });
  error.hidden = true;

  return {
    el,
    dismiss,
    ask(id, joinUndo) {
      dismiss();
      const mine = token;
      let inFlight = false;
      const field = createRatingField({
        type: 'night',
        rating: null,
        skipped: false,
        choose: true, // after a failed write the same number is tapped again to retry it, never to clear it
        onSkip: dismiss,
        onRate: (r) => {
          // One field, one call (#35 item 2): type and settle minutes are taken from the record inside the
          // transaction, so anything saved in the meantime (another tab, the edit form) is kept.
          if (inFlight) return;
          inFlight = true;
          field.setDisabled(true);
          error.hidden = true;
          void (async () => {
            try {
              if (joinUndo) await ctx.entries.updateSleepDetails(id, { rating: r }, { joinUndo });
              else await ctx.entries.updateSleepDetails(id, { rating: r });
              if (mine === token) dismiss();
            } catch (e) {
              if (e instanceof NotFoundError || e instanceof ConflictError) {
                if (mine === token) dismiss();
                ctx.toast.show({ parts: ['This sleep was deleted.'] });
                return;
              }
              if (mine !== token) return;
              inFlight = false;
              field.setDisabled(false);
              keepingPlaces(() => {
                error.textContent = "Couldn't save the rating. Try again.";
                error.hidden = false;
              });
            }
          })();
        },
      });
      keepingPlaces(() => {
        error.hidden = true;
        el.append(field.el, error);
        el.hidden = false;
      });
    },
  };
}
