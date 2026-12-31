// The form of a past timer entry (design entry-logging-ui 6.4; outings-and-growth.md 4.1): start, end (default Now), type,
// Save. The start is required: the field stays on "Now" and the form asks for it until a time is set. Past sleep adds its
// rating and time to put down; Past outing puts Location above Save.
import type { EntryKind, UtcMs } from '../../domain/types';
import type { Issue } from '../../domain/validate';
import type { DetailsInput } from '../../repo/entries';
import { ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { holdPress } from '../components/hold-press';
import { createTimeField } from '../components/time-field';
import type { AppContext, Screen } from '../context';
import { offerUndo } from '../undo';
import { h } from '../dom';
import { checkCommon, resolveLocation } from '../view/entry-form-vm';
import { issueText } from '../view/issue-text';
import { buildPastInput, checkPastInterval } from '../view/sleep-vm';
import { resolveTime } from '../view/time-vm';
import type { TimeChoice } from '../view/time-vm';
import { applyMakeDefault, LOAD_FAILED, SAVE_FAILED } from './log-diaper';

/** What one kind adds to the form. */
export interface PastPart<T extends string> {
  /** Between the type and Save. */
  els?: HTMLElement[];
  /** Right below the type chips (the nap warning, F-23). */
  belowType?: HTMLElement;
  /** The start that is set, or undefined: called when it may have changed, or the phone's zone with it. */
  startChanged?(start: UtcMs | undefined): void;
  /** First in the Optional group, above Location (#34). */
  optional?: HTMLElement[];
  typeChosen?(type: T): void;
  /** Issues of the kind's own values. */
  check?(): Issue[];
  /** Shows them under their fields. */
  show?(issues: Issue[]): void;
  details(type: T): DetailsInput;
}

export function pastIntervalScreen<T extends string>(o: {
  kind: Extract<EntryKind, 'sleep' | 'outing'>;
  title: string;
  typeLabel: string;
  types: ReadonlyArray<readonly [T, string]>;
  /** Location is a main field, above Save (F-14). */
  mainLocation?: boolean;
  /** "Sleep", "Walk": the toast says it was logged. */
  noun(type: T): string;
  /** `choose` does what a tap on that type's chip does, and puts the focus on the chip. */
  part(ctx: AppContext, touched: () => void, choose: (type: T) => void): PastPart<T>;
}): Screen {
  return (root, ctx) => {
    let disposed = false;
    let cleanup: () => void = () => {};
    void (async () => {
      const [defaultLocation, homeZone] = await Promise.all([ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone()]);
      if (disposed) return;

      let type: T | null = null;
      let startChoice: TimeChoice = { mode: 'now' };
      let endChoice: TimeChoice = { mode: 'now' };
      let touched = false;
      const choose = (t: T) => {
        const chip = typeButtons.find((x) => x.t === t)?.b;
        chip?.click();
        chip?.focus();
      };
      const part = o.part(ctx, () => (touched = true), choose);

      const fields = createEntryFields(ctx, {
        defaultLocation,
        zone: ctx.zone(),
        homeZone,
        showTime: false,
        ...(part.optional ? { optionalBefore: part.optional } : {}),
        ...(o.mainLocation ? { mainLocation: true } : {}),
      });
      const frame = createFormFrame(ctx, { title: o.title, isDirty: () => touched || fields.isDirty() || start.holdsText() || end.holdsText() });

      const typeError = h('p', { class: 'field-error', role: 'alert' });
      typeError.hidden = true;
      const typeButtons = o.types.map(([t, text]) => ({ t, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, text) }));
      for (const { t, b } of typeButtons) {
        b.addEventListener('click', () => {
          type = t;
          touched = true;
          typeError.hidden = true;
          for (const x of typeButtons) x.b.setAttribute('aria-pressed', String(x.t === type));
          part.typeChosen?.(t);
        });
      }

      const start = createTimeField(ctx, {
        label: 'Start',
        zone: ctx.zone(),
        homeZone,
        initial: startChoice,
        onChange: (c) => {
          startChoice = c;
          touched = true;
          part.startChanged?.(resolveTime(startChoice));
        },
      });
      const end = createTimeField(ctx, {
        label: 'End',
        zone: ctx.zone(),
        homeZone,
        initial: endChoice,
        onChange: (c) => {
          endChoice = c;
          touched = true;
        },
      });

      const save = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Save');
      const actions = h('div', { class: 'actions' }, save);
      frame.body.append(
        start.el,
        end.el,
        h('div', { class: 'field', role: 'group', 'aria-label': o.typeLabel }, h('div', { class: 'chips' }, ...typeButtons.map((x) => x.b)), typeError, ...(part.belowType ? [part.belowType] : [])),
        ...(part.els ?? []),
        ...(fields.locationEl ? [fields.locationEl] : []),
        actions,
        fields.optionalEl,
      );
      root.append(frame.el);
      frame.errorAbove(actions);
      // The entry gets the phone's zone at Save, which can change while the form is open.
      const offTick = ctx.ticker.onTick(() => part.startChanged?.(resolveTime(startChoice)));
      // A box that comes when a typed time is left would move Save from under the tap that left it (#126).
      if (part.belowType) holdPress(frame.body);

      const show = (issues: Issue[]) => {
        const by = (f: string) => issues.find((i) => i.field === f);
        const msg = (f: string) => {
          const i = by(f);
          return i ? issueText(i, { kind: o.kind }) : '';
        };
        typeError.textContent = msg('details.type');
        typeError.hidden = !by('details.type');
        start.showError(msg('start'));
        end.showError(msg('end'));
        part.show?.(issues);
        const rest = fields.showIssues(issues).filter((i) => !['details.type', 'details.settleMinutes', 'end'].includes(i.field));
        if (rest[0]) frame.showError(issueText(rest[0]));
      };

      let busy = false;
      save.addEventListener('click', () => {
        if (busy) return;
        frame.showError('');
        if (start.focusInvalid(true) || end.focusInvalid(true) || fields.blockOnInvalid()) {
          frame.repeatFieldError();
          return;
        }
        busy = true;
        save.disabled = true;
        let saved = false;
        void (async () => {
          try {
            const state = fields.state();
            const now = ctx.now();
            const from: UtcMs | undefined = resolveTime(startChoice);
            const issues = [
              ...checkCommon({ ...state, time: { mode: 'now' } }, now),
              ...checkPastInterval({ hasType: type !== null, start: from, end: resolveTime(endChoice) }, now),
              ...(part.check?.() ?? []),
            ];
            show(issues);
            if (issues.length > 0 || from === undefined || type === null) return;
            const location = await resolveLocation(state.location.choice, ctx.settings);
            const input = buildPastInput(o.kind, part.details(type), { ...state, time: startChoice }, endChoice, now, location);
            const { entry, undo } = await ctx.entries.create(input);
            saved = true;
            frame.release();
            let note = '';
            try {
              await applyMakeDefault(ctx, state, location);
            } catch {
              note = ". Couldn't set the default place.";
            }
            offerUndo(ctx, { entry, undo }, {
              parts: [`${o.noun(type)} logged · ${formatClock(entry.start, ctx.zone())}${note}`],
              action: { label: 'Edit', run: () => ctx.nav.go({ name: 'log', kind: o.kind, id: entry.id }), opensScreen: true },
            });
            ctx.nav.finish({ name: 'home' });
          } catch (e) {
            if (e instanceof ValidationError) show(e.issues);
            else frame.showError(SAVE_FAILED);
          } finally {
            if (!saved) {
              frame.repeatFieldError();
              busy = false;
              save.disabled = false;
            }
          }
        })();
      });

      cleanup = () => {
        offTick();
        start.dispose();
        end.dispose();
        fields.dispose();
        frame.release();
      };
      root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
    })().catch(() => {
      if (!disposed) root.append(h('p', { class: 'field-error', role: 'alert' }, LOAD_FAILED));
    });
    return () => {
      disposed = true;
      cleanup();
    };
  };
}
