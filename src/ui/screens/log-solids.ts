// Log and edit solids (#33, solids.md 6): food, how much baby liked it, how much baby ate (a 1-5 scale or a volume),
// reaction and what it was mixed with. A point in time with a Save button, no timer. New: #/log/solids; edit: #/log/solids/<id>.
// The food name is user text: it reaches the DOM only as a text node or an input value, never as HTML.
import { foodKey } from '../../domain/foods';
import type { SolidsEntry } from '../../domain/types';
import type { Issue } from '../../domain/validate';
import { ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createDeleteControl } from '../components/delete-button';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { createStepper } from '../components/stepper';
import type { Screen } from '../context';
import { returnRoute } from '../return-route';
import { offerUndo } from '../undo';
import { h } from '../dom';
import { checkCommon, choiceFromRef, editBlock, resolveLocation } from '../view/entry-form-vm';
import type { FormState } from '../view/entry-form-vm';
import { ENTRY_GONE_TEXT, issueText } from '../view/issue-text';
import {
  AMOUNT_LABELS,
  AMOUNT_QUESTION,
  LIKING_LABELS,
  LIKING_QUESTION,
  MIXED_LABEL,
  MIXED_WITH,
  REACTIONS,
  REACTION_LABEL,
  SCALE_VALUES,
  buildSolidsInput,
  buildSolidsPatch,
  checkSolids,
  initialSolidsState,
  isSolidsDirty,
  isUsableSolids,
  solidsVolumeInput,
  stepSolidsVolume,
} from '../view/solids-vm';
import type { SolidsFormState } from '../view/solids-vm';
import { applyMakeDefault, SAVE_FAILED } from './log-diaper';

let nextId = 0;

/** Five buttons 1-5 in one row with the end labels under 1 and 5. `onPick` gets the new value. */
function scaleRow(label: string, labels: { 1: string; 5: string }, value: () => number | null, onPick: (n: number) => void) {
  const buttons = SCALE_VALUES.map((n) => {
    const b = h('button', { type: 'button', class: 'rating-btn', 'aria-pressed': String(value() === n) }, String(n));
    b.addEventListener('click', () => {
      onPick(n);
      paint();
    });
    return { n, b };
  });
  const paint = () => {
    for (const x of buttons) x.b.setAttribute('aria-pressed', String(value() === x.n));
  };
  const row = h('div', { class: 'rating', role: 'group', 'aria-label': label }, ...buttons.map((x) => x.b));
  const ends = h('div', { class: 'rating-ends' }, h('span', {}, labels[1]), h('span', {}, labels[5]));
  return { row, ends, paint, first: buttons[0]!.b };
}

export const logSolids: Screen = (root, ctx, route) => {
  let disposed = false;
  let cleanup: () => void = () => {};
  const id = route.name === 'log' ? route.id : undefined;

  const missing = (why: keyof typeof ENTRY_GONE_TEXT) => {
    const go = h('button', { type: 'button', class: 'btn' }, 'Home');
    go.addEventListener('click', () => ctx.nav.go({ name: 'home' }));
    root.append(h('section', { class: 'card' }, h('p', {}, ENTRY_GONE_TEXT[why]), go));
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  };

  void (async () => {
    const stored = id ? await ctx.entries.get(id) : undefined;
    if (disposed) return;
    if (id) {
      if (!stored) return missing('deleted');
      const block = editBlock(stored, 'solids');
      if (block === 'wrong-kind') return missing('wrong-kind');
      // Structure only: a damaged record never reaches the form (solids.md 6.7).
      if (block === 'unreadable' || !isUsableSolids(stored)) return missing('load-error');
    }
    const editing: SolidsEntry | undefined = stored && isUsableSolids(stored) ? stored : undefined;

    const [fallback, homeZone, units, last] = await Promise.all([
      ctx.settings.getDefaultLocation(),
      ctx.settings.getHomeZone(),
      ctx.settings.getUnits(),
      editing ? Promise.resolve(undefined) : ctx.entries.latestByKind('solids'),
    ]);
    if (disposed) return;

    const initialState = initialSolidsState({ units, editing, last: last?.kind === 'solids' ? last : undefined });
    let s: SolidsFormState = { ...initialState };
    const initialForm: FormState | undefined = editing
      ? { time: { mode: 'at', at: editing.start, via: 'picker' }, location: { choice: choiceFromRef(editing.location), makeDefault: false }, comment: editing.comment }
      : undefined;

    const fields = createEntryFields(ctx, {
      defaultLocation: fallback,
      zone: editing ? editing.startZone : ctx.zone(),
      homeZone,
      ...(initialForm ? { initial: initialForm } : {}),
    });
    const frame = createFormFrame(ctx, { title: editing ? 'Edit solids' : 'Solids', isDirty: () => fields.isDirty() || isSolidsDirty(s, initialState) });
    const errorP = () => {
      const p = h('p', { class: 'field-error', role: 'alert' });
      p.hidden = true;
      return p;
    };
    const showErr = (p: HTMLElement, text: string) => {
      p.textContent = text;
      p.hidden = text === '';
    };

    // Food: a text input and the recent foods as chips (newest first).
    const foodId = `solids-food-${nextId++}`;
    const foodInput = h('input', { type: 'text', class: 'input', id: foodId, maxlength: '80', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done' });
    foodInput.value = s.food;
    const foodError = errorP();
    const chipsEl = h('div', { class: 'chips', role: 'group', 'aria-label': 'Recent foods' });
    chipsEl.hidden = true;
    let foods: string[] = [];
    const paintChips = () => {
      const key = foodKey(foodInput.value);
      for (const b of Array.from(chipsEl.querySelectorAll('button'))) b.setAttribute('aria-pressed', String(b.dataset.key === key));
    };
    const renderChips = (names: string[]) => {
      foods = names;
      chipsEl.replaceChildren(
        ...foods.map((name) => {
          const b = h('button', { type: 'button', class: 'chip' }, h('bdi', {}, name));
          b.dataset.key = foodKey(name);
          b.addEventListener('click', () => {
            foodInput.value = name;
            s = { ...s, food: name };
            showErr(foodError, '');
            paintChips();
          });
          return b;
        }),
      );
      chipsEl.hidden = foods.length === 0;
      paintChips();
      trimChips(); // new buttons: nothing to hold back
      if (!awaitingFonts && document.fonts?.status === 'loading') {
        awaitingFonts = true;
        void document.fonts.ready.then(retrim); // a font swap reflows the chips without changing the width
      }
    };
    // F-18.35: show at most 2 rows; hide chips below the 2nd row (the oldest, as the list is newest first).
    const trimChips = () => {
      const btns = Array.from(chipsEl.querySelectorAll('button'));
      for (const b of btns) b.hidden = false;
      if (chipsEl.hidden) return;
      const tops: number[] = [];
      for (const b of btns) {
        if (!tops.includes(b.offsetTop)) tops.push(b.offsetTop);
        if (tops.length > 2) b.hidden = true;
      }
    };
    // A later re-trim hides chips and moves the fields below them, so it waits while a finger or mouse is down (#113).
    let awaitingFonts = false;
    let trimWaiting = false;
    let releaseTimer: ReturnType<typeof setTimeout> | undefined;
    const pointers = new Set<number>();
    const retrim = () => {
      trimWaiting = pointers.size > 0 || releaseTimer !== undefined;
      if (!trimWaiting && !disposed) trimChips();
    };
    const release = () => {
      clearTimeout(releaseTimer);
      releaseTimer = undefined;
      if (trimWaiting) retrim();
    };
    const releaseIn = (ms: number) => {
      clearTimeout(releaseTimer);
      releaseTimer = setTimeout(release, ms);
    };
    const press: [string, (e: Event) => void][] = [
      ['pointerdown', (e) => {
        if ((e as PointerEvent).isPrimary) pointers.clear(); // anything still listed had its release lost
        pointers.add((e as PointerEvent).pointerId);
      }],
      ['pointerup', (e) => {
        if (pointers.delete((e as PointerEvent).pointerId)) releaseIn(400); // a drag or long press sends no click
      }],
      ['pointercancel', (e) => {
        if (pointers.delete((e as PointerEvent).pointerId)) release();
      }],
      ['click', () => {
        if (releaseTimer !== undefined) releaseIn(0); // after the click's own handlers
      }],
    ];
    for (const [type, fn] of press) window.addEventListener(type, fn, { capture: true, passive: true });
    let chipsWidth = -1;
    const chipsObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      const w = chipsEl.clientWidth; // width only, so hiding chips (a height change) does not re-trigger
      if (w === chipsWidth) return;
      chipsWidth = w;
      retrim();
    });
    chipsObserver?.observe(chipsEl);
    window.addEventListener('resize', retrim);
    window.addEventListener('orientationchange', retrim);
    const stopChipTrim = () => {
      chipsObserver?.disconnect();
      window.removeEventListener('resize', retrim);
      window.removeEventListener('orientationchange', retrim);
      for (const [type, fn] of press) window.removeEventListener(type, fn, { capture: true });
      clearTimeout(releaseTimer);
    };
    foodInput.addEventListener('input', () => {
      s = { ...s, food: foodInput.value };
      showErr(foodError, '');
      paintChips();
    });
    const unwatch = ctx.live.watch(() => ctx.entries.recentFoods(), renderChips, () => {});

    // Liking: five buttons, required, a tap selects (no toggle off).
    const likingError = errorP();
    const liking = scaleRow(LIKING_QUESTION, LIKING_LABELS, () => s.liking, (n) => {
      s = { ...s, liking: n };
      showErr(likingError, '');
    });

    // Amount: a toggle (1-5 | oz), the scale row or the volume stepper. Both values stay in the form; only the shown one is saved.
    const vol = solidsVolumeInput(s.volumeUnit === 'ml' ? 'metric' : 'us');
    const amountError = errorP();
    const scale = scaleRow(AMOUNT_QUESTION, AMOUNT_LABELS, () => s.scale, (n) => {
      s = { ...s, scale: n };
      showErr(amountError, '');
    });
    const volume = createStepper({
      label: `Amount (${vol.unit})`,
      inputmode: 'decimal',
      unit: vol.unit,
      initial: s.volumeText,
      step: (text, dir) => stepSolidsVolume(text, dir, vol.unit),
      onChange: (text) => {
        s = { ...s, volumeText: text };
        volume.showError('');
      },
    });
    const typeBtns = (['scale', 'volume'] as const).map((t) => ({ t, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(s.amountType === t) }, t === 'scale' ? '1–5' : vol.unit) }));
    const paintAmount = () => {
      for (const x of typeBtns) x.b.setAttribute('aria-pressed', String(s.amountType === x.t));
      scale.row.hidden = scale.ends.hidden = s.amountType !== 'scale';
      volume.el.hidden = s.amountType !== 'volume';
    };
    for (const { t, b } of typeBtns) {
      b.addEventListener('click', () => {
        s = { ...s, amountType: t };
        showErr(amountError, '');
        volume.showError('');
        paintAmount();
      });
    }
    paintAmount();

    // Reaction: always exactly one selected. Mixed with: optional, a tap on the selected one clears it.
    const reactionBtns = REACTIONS.map((r) => ({ r, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(s.reaction === r) }, REACTION_LABEL[r]) }));
    for (const { r, b } of reactionBtns) {
      b.addEventListener('click', () => {
        s = { ...s, reaction: r };
        for (const x of reactionBtns) x.b.setAttribute('aria-pressed', String(s.reaction === x.r));
      });
    }
    const mixedBtns = MIXED_WITH.map((m) => ({ m, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(s.mixedWith === m) }, MIXED_LABEL[m]) }));
    for (const { m, b } of mixedBtns) {
      b.addEventListener('click', () => {
        s = { ...s, mixedWith: s.mixedWith === m ? null : m };
        for (const x of mixedBtns) x.b.setAttribute('aria-pressed', String(s.mixedWith === x.m));
      });
    }

    const save = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Save');
    frame.body.append(
      ...(fields.timeEl ? [fields.timeEl] : []),
      h('div', { class: 'field' }, h('label', { class: 'field-label', for: foodId }, 'Food'), foodInput, foodError, chipsEl),
      h('div', { class: 'field' }, h('div', { class: 'field-label' }, LIKING_QUESTION), liking.row, liking.ends, likingError),
      h(
        'div',
        { class: 'field' },
        h('div', { class: 'field-label' }, AMOUNT_QUESTION),
        h('div', { class: 'chips' }, ...typeBtns.map((x) => x.b)),
        h('div', { role: 'group', 'aria-label': AMOUNT_QUESTION }, scale.row, scale.ends, volume.el),
        amountError,
      ),
      h('div', { class: 'field', role: 'group', 'aria-label': 'Reaction' }, h('div', { class: 'field-label' }, 'Reaction'), h('div', { class: 'chips' }, ...reactionBtns.map((x) => x.b))),
      h('div', { class: 'field', role: 'group', 'aria-label': 'Mixed with (optional)' }, h('div', { class: 'field-label' }, 'Mixed with (optional)'), h('div', { class: 'chips' }, ...mixedBtns.map((x) => x.b))),
      h('div', { class: 'actions' }, save),
      ...(editing
        ? [
            createDeleteControl({
              running: false,
              onDelete: async () => {
                try {
                  const r = await ctx.entries.softDelete(editing.id);
                  frame.release();
                  offerUndo(ctx, r, { parts: ['Solids deleted'] });
                  ctx.nav.finish(returnRoute(ctx));
                  return true;
                } catch {
                  frame.showError("Couldn't delete this entry. Try again.");
                  return false;
                }
              },
            }).el,
          ]
        : []),
      fields.optionalEl, // Delete sits above the Optional group: Comment stays the last field on the screen (N-01.5)
    );
    root.append(frame.el);

    /** Shows each solids issue under its field; returns what belongs to no solids field. */
    const showSolidsIssues = (issues: Issue[]): Issue[] => {
      const food = issues.find((i) => i.field === 'details.food');
      const like = issues.find((i) => i.field === 'details.liking');
      const amount = issues.find((i) => i.field.startsWith('details.amount'));
      showErr(foodError, food ? issueText(food) : '');
      showErr(likingError, like ? issueText(like) : '');
      const amountText = amount ? issueText(amount, { unit: vol.unit, kind: 'solids' }) : '';
      if (s.amountType === 'volume') {
        volume.showError(amountText);
        showErr(amountError, '');
      } else {
        showErr(amountError, amountText);
        volume.showError('');
      }
      const first = food ? foodInput : like ? liking.first : amount ? (s.amountType === 'scale' ? scale.first : null) : null;
      first?.focus();
      return issues.filter((i) => !i.field.startsWith('details.'));
    };

    let busy = false;
    save.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      save.disabled = true;
      frame.showError('');
      let saved = false;
      void (async () => {
        try {
          if (fields.blockOnInvalid()) return;
          const form = fields.state();
          const issues = [...checkSolids(s), ...checkCommon(form, ctx.now())];
          const rest = fields.showIssues(showSolidsIssues(issues));
          if (issues.length > 0) {
            if (rest[0]) frame.showError(issueText(rest[0]));
            return;
          }
          const loc = await resolveLocation(form.location.choice, ctx.settings);
          let note = '';
          if (editing) {
            const patch = buildSolidsPatch(s, editing, form, initialForm!, loc, ctx.now());
            const result = Object.keys(patch).length > 0 ? await ctx.entries.update(editing.id, patch) : undefined;
            saved = true;
            frame.release();
            try {
              await applyMakeDefault(ctx, form, loc);
            } catch {
              // the entry is saved; the default stays as it was
            }
            if (result) offerUndo(ctx, result, { parts: ['Solids updated'] });
            else ctx.toast.show({ parts: ['Solids updated'] });
          } else {
            const { entry, undo } = await ctx.entries.create(buildSolidsInput(s, form, loc));
            saved = true;
            frame.release();
            try {
              await applyMakeDefault(ctx, form, loc);
            } catch {
              note = ". Couldn't set the default place.";
            }
            const food = entry.kind === 'solids' ? entry.details.food : '';
            offerUndo(ctx, { entry, undo }, {
              parts: ['Solids logged · ', { user: food }, ` · ${formatClock(entry.start, ctx.zone())}${note}`],
              action: { label: 'Edit', run: () => ctx.nav.go({ name: 'log', kind: 'solids', id: entry.id }) },
            });
          }
          ctx.nav.finish(editing ? returnRoute(ctx) : { name: 'home' });
        } catch (e) {
          if (e instanceof ValidationError) {
            const rest = fields.showIssues(showSolidsIssues(e.issues));
            if (rest[0]) frame.showError(issueText(rest[0]));
          } else frame.showError(SAVE_FAILED);
        } finally {
          if (!saved) {
            busy = false;
            save.disabled = false;
          }
        }
      })();
    });

    cleanup = () => {
      unwatch();
      stopChipTrim();
      fields.dispose();
      frame.release();
    };
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  })().catch(() => {
    if (!disposed) missing('load-error');
  });
  return () => {
    disposed = true;
    cleanup();
  };
};
