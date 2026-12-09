// Edit a stopped diaper (design 4.8): the same fields with the entry's values; Save sends only what changed.
// #7 and #8 add their kinds; #11 adds Delete and Undo. Times are read and written in the entry's own zone (Q6).
import type { DiaperEntry, Entry } from '../../domain/types';
import { normalizeComment } from '../../domain/text';
import type { EntryPatch } from '../../repo/entries';
import { ValidationError } from '../../repo/errors';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import type { Screen } from '../context';
import { h } from '../dom';
import { checkCommon, choiceFromRef, resolveLocation } from '../view/entry-form-vm';
import type { DiaperType, FormState } from '../view/entry-form-vm';
import { ENTRY_GONE_TEXT, issueText } from '../view/issue-text';
import { resolveTime } from '../view/time-vm';
import { applyMakeDefault, DIAPER_LABEL, SAVE_FAILED } from './log-diaper';

export const logEdit: Screen = (root, ctx, route) => {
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
    const entry: Entry | undefined = id ? await ctx.entries.get(id) : undefined;
    if (disposed) return;
    if (!entry) return missing('deleted');
    if (entry.kind !== 'diaper') return missing('wrong-kind');
    const e: DiaperEntry = entry;
    const [fallback, homeZone] = await Promise.all([ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone()]);
    if (disposed) return;

    const initial: FormState = {
      time: { mode: 'at', at: e.start, via: 'picker' },
      location: { choice: choiceFromRef(e.location), makeDefault: false },
      comment: e.comment,
    };
    let type: DiaperType = e.details.type;
    const fields = createEntryFields(ctx, { defaultLocation: fallback, zone: e.startZone, homeZone, initial });
    const frame = createFormFrame(ctx, { title: 'Edit diaper', isDirty: () => fields.isDirty() || type !== e.details.type });

    const toggles = (['wet', 'dirty', 'both'] as const).map((t) => ({ t, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(t === type) }, DIAPER_LABEL[t]) }));
    for (const { t, b } of toggles) {
      b.addEventListener('click', () => {
        type = t;
        for (const x of toggles) x.b.setAttribute('aria-pressed', String(x.t === type));
      });
    }
    const saveBtn = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Save');
    frame.body.append(h('div', { class: 'field', role: 'group', 'aria-label': 'Type' }, h('div', { class: 'field-label' }, 'Type'), h('div', { class: 'chips' }, ...toggles.map((x) => x.b))), fields.el, h('div', { class: 'actions' }, saveBtn));
    root.append(frame.el);

    let busy = false;
    saveBtn.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      saveBtn.disabled = true;
      frame.showError('');
      let saved = false;
      void (async () => {
        try {
          const state = fields.state();
          const issues = checkCommon(state, ctx.now());
          if (issues.length > 0) {
            fields.showIssues(issues);
            return;
          }
          fields.showIssues([]);
          const patch: EntryPatch = {};
          if (type !== e.details.type) patch.details = { type };
          if (JSON.stringify(state.time) !== JSON.stringify(initial.time)) patch.start = resolveTime(state.time) ?? ctx.now();
          const loc = await resolveLocation(state.location.choice, ctx.settings);
          if (loc.placeId !== e.location.placeId || loc.name !== e.location.name) patch.location = loc;
          const comment = normalizeComment(state.comment);
          if (comment !== e.comment) patch.comment = comment;
          if (Object.keys(patch).length > 0) await ctx.entries.update(e.id, patch);
          saved = true;
          frame.release();
          try {
            await applyMakeDefault(ctx, state, loc);
          } catch {
            // the entry is saved; the default stays as it was
          }
          ctx.toast.show({ parts: ['Diaper updated'] });
          ctx.nav.go({ name: 'home' });
        } catch (err) {
          if (err instanceof ValidationError) {
            const rest = fields.showIssues(err.issues);
            if (rest[0]) frame.showError(issueText(rest[0]));
          } else frame.showError(SAVE_FAILED);
        } finally {
          if (!saved) {
            busy = false;
            saveBtn.disabled = false;
          }
        }
      })();
    });

    cleanup = () => {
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
