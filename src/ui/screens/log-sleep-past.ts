// Log a past sleep (#8, design 6.4): the past form (past-interval.ts) with put-down rating and time to put down.
import { createNapWarning } from '../components/nap-warning';
import { createRatingField } from '../components/rating';
import { createStepper } from '../components/stepper';
import type { Screen } from '../context';
import { h } from '../dom';
import { issueText } from '../view/issue-text';
import { parseSettle, stepSettle } from '../view/sleep-vm';
import type { Rating, SleepType } from '../view/sleep-vm';
import { sleepTypeText } from './log-sleep';
import { pastIntervalScreen } from './past-interval';

export const logSleepPast: Screen = (root, ctx, route) =>
  pastIntervalScreen<SleepType>({
    kind: 'sleep',
    title: 'Past sleep',
    typeLabel: 'Sleep type',
    types: (['nap', 'night'] as const).map((t) => [t, sleepTypeText(t)] as const),
    noun: () => 'Sleep',
    part(ctx, touched, choose) {
      let type: SleepType | null = null;
      let start: number | undefined;
      const napWarning = createNapWarning(() => choose('nap'));
      const warn = () => napWarning.update(type, start ?? null, ctx.zone());
      let rating: Rating | null = null;
      let settleMinutes: number | null = null;
      let settleText = '';
      const settleBox = createStepper({
        label: 'Time to put down',
        inputmode: 'numeric',
        unit: 'min',
        initial: '',
        step: stepSettle,
        onChange: (t) => {
          settleText = t;
          touched();
          const r = parseSettle(t);
          settleBox.showError('issue' in r ? issueText(r.issue) : '');
          if ('minutes' in r) settleMinutes = r.minutes;
        },
      });
      const ratingField = createRatingField({
        type: null,
        rating: null,
        skipped: false,
        onRate: (r) => {
          rating = r;
          touched();
        },
      });
      return {
        els: [ratingField.el],
        // Time to put down is optional (F-17), so it sits in the Optional group, above Location (#34).
        optional: [h('div', { class: 'field', role: 'group', 'aria-label': 'Time to put down (optional)' }, h('div', { class: 'field-label' }, 'Time to put down (optional)'), settleBox.el)],
        belowType: napWarning.el,
        typeChosen(t) {
          type = t;
          ratingField.setType(t);
          warn();
        },
        startChanged(s) {
          start = s;
          warn();
        },
        check() {
          const r = parseSettle(settleText);
          return 'issue' in r ? [r.issue] : [];
        },
        show(issues) {
          const s = issues.find((i) => i.field === 'details.settleMinutes');
          settleBox.showError(s ? issueText(s) : '');
        },
        details: (type) => ({ type, rating, settleMinutes }),
      };
    },
  })(root, ctx, route);
