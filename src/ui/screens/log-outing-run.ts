// The running outing or walk (design outings-and-growth.md 4, F-14): the screen behind `#/log/outing/<id>` while the timer
// runs. It follows the running sleep (log-sleep-run.ts): every control saves at once through one write queue, Stop is queued
// last, and none of the writes checks `localSeq` (4.2). Any other state of that entry shows the edit screen.
import type { OutingEntry, OutingType } from '../../domain/types';
import { createFormFrame } from '../components/form-frame';
import { createRunningDelete } from '../components/running-delete';
import { createRunningFields } from '../components/running-fields';
import type { FlushMode } from '../components/running-fields';
import { createRunningStop } from '../components/running-stop';
import { createRunningType } from '../components/running-type';
import { createRunningWrites } from '../components/running-writes';
import type { WriteOutcome } from '../components/running-writes';
import { createStartedChange } from '../components/started-change';
import type { AppContext, Screen } from '../context';
import { formatElapsed, h } from '../dom';
import { OUTING_TYPES, runningOuting } from '../view/outing-vm';
import { buildTimerCard, outingWord } from '../view/timer-vm';
import { SAVE_FAILED } from './log-diaper';
import { runningOrEdit, watchRunning } from './running-entry';

const runningTitle = (type: OutingType): string => `${outingWord(type)} · running`;

export const logOutingEntry: Screen = runningOrEdit(runningOuting, runOuting);

function runOuting(root: HTMLElement, ctx: AppContext, first: OutingEntry, toEdit: () => void): () => void {
  let disposed = false;
  let leaving = false;
  let entry = first;
  const id = first.id;
  const stops: Array<() => void> = [];
  let flushAll: (mode?: FlushMode) => Array<Promise<WriteOutcome<unknown>>> = () => [];
  let leaveWrites: () => void = () => {};

  void (async () => {
    const [defaultLocation, homeZone] = await Promise.all([ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone()]);
    if (disposed) return;

    // Once nothing can be saved, Back asks only for what was typed and not stored (design data-model-and-storage.md 7.4.8).
    let unsaved = (): boolean => false;
    const frame = createFormFrame(ctx, {
      title: runningTitle(entry.details.type),
      isDirty: () => ctx.stopped() && unsaved(),
      unsaved: () => unsaved(),
      discardText: 'Discard what you typed?',
    });
    const sink: { fail(e: unknown): void } = { fail: () => {} };

    // The entry is gone, deleted or stopped elsewhere: save what the parent typed (queued first), then show the edit form.
    let switching = false;
    const switchToEdit = () => {
      if (switching || !writes.mounted()) return;
      switching = true;
      flushAll();
      void writes.queue.idle().then(() => toEdit());
    };
    // One queue for every write on this screen, in tap order. Stop is queued last.
    const writes = createRunningWrites(ctx, {
      kind: 'outing',
      id,
      onConflict: switchToEdit,
      onValidation: (e) => sink.fail(e),
      onOther: (e) => sink.fail(e),
    });
    leaveWrites = () => writes.leave();

    const running = createRunningFields(ctx, {
      id,
      location: entry.location,
      comment: entry.comment,
      defaultLocation,
      zone: ctx.zone(),
      homeZone,
      frame,
      writes,
      mainLocation: true,
    });
    const { fields } = running;
    sink.fail = running.fail;
    flushAll = (mode = 'leave') => {
      const p = running.flush(mode);
      return p ? [p] : [];
    };

    const typeChips = createRunningType<OutingType>({
      label: 'Type',
      options: OUTING_TYPES,
      initial: entry.details.type,
      writes,
      write: (type) => ctx.entries.update(id, { details: { type } }),
      onShow: (type) => frame.setTitle(runningTitle(type)),
    });
    const elapsedEl = h('p', { class: 'timer-big' });
    const started = createStartedChange(ctx, { id, start: entry.start, zone: entry.startZone, homeZone, writes });
    const stop = createRunningStop(ctx, {
      kind: 'outing',
      id,
      start: () => entry.start,
      homeZone,
      frame,
      writes,
      started,
      fields,
      flush: () => flushAll('retry'),
      fail: (e) => sink.fail(e),
      setLeaving: () => (leaving = true),
      noun: (done) => outingWord((done as OutingEntry).details.type),
    });

    frame.body.append(
      typeChips.el,
      elapsedEl,
      started.el,
      fields.locationEl!,
      ...stop.els,
      createRunningDelete(ctx, {
        id,
        deleted: (gone) => `${outingWord((gone as OutingEntry).details.type)} deleted`, // the type as stored now
        writes,
        flush: () => flushAll('retry'),
        frame,
        setLeaving: (v) => (leaving = v),
      }).el,
      fields.optionalEl,
    );
    root.append(frame.el);
    frame.errorByTap();

    // Display, from the stored UTC time only.
    const paint = (now: number) => {
      const vm = buildTimerCard(entry, now);
      elapsedEl.textContent = formatElapsed(vm.elapsedMs);
      started.paint(entry.start, entry.startZone);
      stop.paint(vm.overLimit);
    };
    paint(ctx.now());
    if (buildTimerCard(entry, ctx.now()).overLimit) stop.focusEnd();

    unsaved = () => running.unsaved() || stop.unsaved() || started.unsaved();

    stops.push(
      ...watchRunning(ctx, {
        id,
        pick: runningOuting,
        ignore: () => disposed || leaving,
        gone: switchToEdit,
        changed: (next) => {
          entry = next;
          paint(ctx.now());
          typeChips.repaint(next.details.type);
          running.refresh(next);
        },
        tick: paint,
        flush: () => flushAll(),
      }),
      () => stop.dispose(),
      () => started.dispose(),
      () => fields.dispose(),
      () => frame.release(),
    );
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  })().catch(() => {
    if (!disposed) root.append(h('p', { class: 'field-error', role: 'alert' }, SAVE_FAILED));
  });

  return () => {
    disposed = true;
    // `mounted` goes false BEFORE the final flush: a failure after this becomes the one late toast, never a screen change.
    leaveWrites();
    flushAll();
    for (const s of stops) s();
  };
}
