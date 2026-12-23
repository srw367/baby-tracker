import { readingText, readingValue } from '../../domain/care-measurements';
import { normalizeComment } from '../../domain/text';
import { TEMPERATURE_METHODS } from '../../domain/types';
import type { Dose, MedicineDetails, TemperatureDetails, TemperatureReading, Uuid } from '../../domain/types';
import { eligibleDose, needsConfirmation, PRESETS } from '../../repo/care-history';
import type { CareRecord, CareSaveGuard, Product } from '../../repo/care-history';
import type { EntryPatch, WriteResult } from '../../repo/entries';
import { ConflictError, ValidationError } from '../../repo/errors';
import { addDays, dayKeyOf } from '../../time/days';
import { createDeleteControl } from '../components/delete-button';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import type { Screen } from '../context';
import { h } from '../dom';
import { returnRoute } from '../return-route';
import { offerUndo } from '../undo';
import { checkCommon, choiceFromRef, resolveLocation } from '../view/entry-form-vm';
import type { FormState } from '../view/entry-form-vm';
import { issueText } from '../view/issue-text';
import { readingRefusal } from '../view/reading-check';
import { careAgedTimeText, careDayTitle, careNewestText, careRefusedText, careRowTimeText, careSourceLines, isNewerCare } from '../view/care-time-vm';
import { resolveTime } from '../view/time-vm';
import { applyMakeDefault, SAVE_FAILED } from './log-diaper';

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
// Only changed text is written: the age is repainted by the ticker while the form is open (#116).
const setText = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
const decimal = (text: string): number => /^-?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(text) ? Number(text) : NaN;
// Why a typed number is refused. A comma is never guessed to be a decimal point (#123).
const numberHint = (text: string): string =>
  text.includes(',') ? 'Use a point for decimals, not a comma.'
    : /\d\.$/u.test(text) ? 'Add a digit after the point, or remove the point.'
      : 'Enter a number using digits, with a point for decimals.';
const UNAVAILABLE = 'Medicine history unavailable for this product.';
const action = (name: string, run: () => void, cls = 'btn') => {
  const b = h('button', { type: 'button', class: cls }, name);
  b.addEventListener('click', run);
  return b;
};

export const logCare: Screen = (root, ctx, route) => {
  if (route.name !== 'log' || (route.kind !== 'medicine' && route.kind !== 'temperature')) return () => {};
  const { kind, id } = route;
  let disposed = false;
  let cleanup: () => void = () => {};

  void (async () => {
    const [editing, place, homeZone, units, catalog] = await Promise.all([
      id ? ctx.entries.getCare(kind, id) : undefined,
      ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone(), ctx.settings.getUnits(),
      kind === 'medicine' ? ctx.entries.listProducts() : [],
    ]);
    if (disposed) return;
    if (id && !editing) {
      root.append(h('p', {}, 'This entry is no longer available.'), action('Home', () => ctx.nav.go({ name: 'home' })));
      return;
    }

    const med = editing?.kind === 'medicine' ? editing : undefined;
    const temp = editing?.kind === 'temperature' ? editing : undefined;
    const initial: FormState | undefined = editing ? {
      time: { mode: 'at', at: editing.start, via: 'picker' },
      location: { choice: choiceFromRef(editing.location), makeDefault: false }, comment: editing.comment,
    } : undefined;

    let products = catalog;
    let product: Product | undefined = med && { id: med.details.medicineProductId, label: med.details.medicineName };
    let doseUnit: Dose['unit'] | undefined = med?.details.dose.unit;
    let method: TemperatureDetails['method'] = temp?.details.method ?? null;
    let linkId = med?.details.temperatureEntryId ?? null;
    let linked = linkId ? await ctx.entries.getCare('temperature', linkId) : undefined;
    if (disposed) return;
    let checkedLink: CareRecord<'temperature'> | undefined;
    let medSource: CareRecord<'medicine'> | undefined;
    let tempSource: CareRecord<'temperature'> | undefined;
    let newest: CareRecord | undefined; // of the source's medicine, or of all readings, up to now (#116)
    let allMedicine = true;
    let numericIsManual = false;
    let unitPicked = false;
    let methodIsManual = false;
    let unit = temp?.details.reading.unit ?? (units === 'metric' ? 'c' : 'f');
    let dirty = false;
    let busy = false;
    let requiresReopen = false;
    let held = false; // after a refused save that left a saveable form: Save waits for a tap on a field (#116)
    let generation = 0;
    let refusal = ''; // why the history check refused, until the parent acts on a field
    let actions = 0; // counts those acts, so that a refusal loaded after one is dropped (#123)

    const title = kind === 'medicine' ? 'Medicine' : 'Temperature';
    const frame = createFormFrame(ctx, { title: editing ? `Edit ${title.toLowerCase()}` : title, isDirty: () => fields.isDirty() || dirty });
    let lastAt: number | undefined;
    const fields = createEntryFields(ctx, {
      defaultLocation: place, zone: editing?.startZone ?? ctx.zone(), homeZone,
      ...(initial && { initial }),
      onChange() {
        const at = resolveTime(fields.state().time);
        if (!editing && at !== lastAt) {
          lastAt = at;
          allMedicine = false;
          dropError();
          release();
          void refresh(false);
        }
      },
    });
    const eventTime = () => resolveTime(fields.state().time) ?? ctx.now();
    const numeric = h('input', { type: 'text', inputmode: 'decimal', class: 'input', 'aria-label': kind === 'medicine' ? 'Dose' : 'Reading' });
    numeric.value = med ? String(med.details.dose.value) : temp ? String(temp.details.reading.value) : '';
    const sourceText = h('p', { class: 'muted' });
    const newestText = h('p', { class: 'muted' });
    newestText.hidden = true;
    // Every refusal is said right above Save (frame.errorAbove, #116, #123). The reopen message stays.
    const dropError = () => { if (!requiresReopen) frame.showError(''); };
    const productChoices = h('div', { class: 'chips', role: 'group', 'aria-label': 'Medicine' });
    const selectedLabel = h('p', { class: 'muted' });
    const doseUnits = h('div', { class: 'chips', role: 'group', 'aria-label': 'Dose unit' });
    const methods = h('div', { class: 'chips', role: 'group', 'aria-labelledby': 'temperature-method-label' });
    const methodField = h('div', { class: 'field' },
      h('p', { class: 'field-label', id: 'temperature-method-label' }, 'Method (optional)'), methods);
    const unitLabel = h('span', {}, `°${unit.toUpperCase()}`);
    let unavailable = '';
    let adding = false;
    // The parent has acted on a field since the refusal.
    const release = () => {
      actions += 1;
      refusal = '';
      save.style.marginTop = '';
      if (!held) return;
      held = false;
      save.disabled = busy || requiresReopen;
    };
    const methodChoices = kind === 'temperature' ? TEMPERATURE_METHODS.map((value) => {
      const button = action(value[0]!.toUpperCase() + value.slice(1), () => {
        method = method === value ? null : value;
        methodIsManual = true;
        release();
        dirty = true;
        generation += 1;
        paint();
      }, 'chip');
      methods.append(button);
      return { value, button };
    }) : [];
    const paint = () => {
      if (disposed) return;
      if (kind === 'medicine') {
        selectedLabel.textContent = product?.label ?? '';
        productChoices.replaceChildren(...[...PRESETS, ...products].map((p) => {
          const b = action(p.label, () => {
            const same = p.id === product?.id && p.label === product.label;
            // The saved dose of an edit, or one typed or picked for this medicine or for none yet, stays (#123).
            const keep = editing ? same : (same || !product) && hasOwnDose();
            dropError();
            release();
            if (editing && !same) dirty = true;
            product = p;
            allMedicine = false;
            if (keep) {
              if (!same) { unavailable = ''; newest = undefined; void recheck(); }
              paint();
              return;
            }
            numericIsManual = false;
            clearDose();
            paint();
            if (!editing) void refresh(false);
          }, 'chip');
          b.setAttribute('aria-pressed', String(p.id === product?.id && p.label === product.label));
          return b;
        }));
        doseUnits.replaceChildren(...(['ml', 'mg'] as const).map((curr) => {
          const b = action(curr === 'ml' ? 'mL' : 'mg', () => {
            dirty = true;
            release();
            generation += 1;
            if (medSource && doseUnit !== curr) { medSource = undefined; numeric.value = ''; }
            if (!medSource) numericIsManual = unitPicked = true;
            doseUnit = curr;
            paint();
          }, 'chip');
          b.setAttribute('aria-pressed', String(doseUnit === curr));
          return b;
        }));
        addButton.hidden = adding;
      } else {
        unitLabel.textContent = `°${unit.toUpperCase()}`;
        for (const { value, button } of methodChoices) button.setAttribute('aria-pressed', String(method === value));
      }
      paintSource();
    };
    const aged = (row: CareRecord) => careAgedTimeText(row, homeZone, ctx.now(), ctx.zone());
    function paintSource() {
      const when = { newest, at: eventTime(), homeZone, now: ctx.now(), phoneZone: ctx.zone() };
      let lines = { source: kind === 'medicine' ? unavailable : '', newest: '' };
      if (kind === 'medicine' && medSource) {
        lines = careSourceLines({ ...when, what: 'dose', noun: 'dose', source: medSource, name: medSource.details.medicineName });
      } else if (kind === 'temperature' && tempSource && (!numericIsManual || !methodIsManual)) {
        lines = careSourceLines({
          ...when, what: numericIsManual ? 'method' : methodIsManual ? 'reading' : 'reading and method', noun: 'reading',
          source: tempSource, ...(!numericIsManual && { detail: readingText(tempSource.details.reading) }),
        });
      }
      // Nothing copied, or everything typed over: the newest recorded entry is still stated as a fact (#116).
      if (!lines.newest && newest && (kind === 'medicine' ? !medSource : numericIsManual && methodIsManual || !tempSource)) {
        lines.newest = careNewestText(kind === 'medicine' ? 'dose' : 'reading',
          newest.kind === 'medicine' ? newest.details.medicineName : undefined, newest, homeZone, ctx.now(), ctx.zone());
      }
      setText(sourceText, lines.source);
      setText(newestText, lines.newest);
      newestText.hidden = !lines.newest;
    }
    function hasOwnDose() {
      return unitPicked || numericIsManual && numeric.value !== '';
    }
    function clearDose() {
      medSource = undefined;
      unitPicked = false;
      unavailable = '';
      newest = undefined;
      numeric.value = '';
      doseUnit = undefined;
    }

    async function refresh(choose: boolean): Promise<void> {
      const gen = ++generation;
      const at = eventTime();
      try {
        if (kind === 'medicine') {
          if (numericIsManual) return;
          const id = product?.id;
          const [latest, choices] = await Promise.all([
            allMedicine ? ctx.entries.latestCare('medicine', at) : id ? ctx.entries.latestCare('medicine', at, { productId: id }) : undefined,
            ctx.entries.listProducts(),
          ]);
          if (disposed || gen !== generation) return;
          const usable = !!latest && eligibleDose(latest, choices) && (choose || latest.details.medicineProductId === id);
          const upToNow = usable ? await ctx.entries.latestCare('medicine', ctx.now(), { productId: latest!.details.medicineProductId! }) : undefined;
          if (disposed || gen !== generation) return;
          products = choices;
          clearDose();
          newest = upToNow;
          if (latest && usable) {
            product = { id: latest.details.medicineProductId, label: latest.details.medicineName };
            medSource = latest;
            doseUnit = latest.details.dose.unit;
            numeric.value = String(latest.details.dose.value);
          } else if (latest) {
            unavailable = needsConfirmation(latest, choices)
              ? `${UNAVAILABLE} After a restore, enter the dose given and save it once; it can be filled in after that.` : UNAVAILABLE;
          }
        } else {
          const [latest, upToNow] = await Promise.all([ctx.entries.latestCare('temperature', at), ctx.entries.latestCare('temperature', ctx.now())]);
          if (disposed || gen !== generation) return;
          newest = upToNow;
          tempSource = latest;
          if (!numericIsManual) numeric.value = latest ? String(readingValue(latest.details.reading, unit)) : '';
          if (!methodIsManual) method = latest?.details.method ?? null;
        }
        paint();
      } catch {
        if (!disposed && gen === generation) frame.showError('Could not load the previous entry.');
      }
    }
    // Time passes and other tabs write while the form is open (#116). This rereads for the text only: a value
    // on screen changes by the parent's own action alone, and the save-time check refuses a stale copy.
    let rechecking = false;
    async function recheck(): Promise<void> {
      if (editing || rechecking) return;
      rechecking = true;
      const gen = generation;
      const productId = medSource?.details.medicineProductId ?? product?.id;
      try {
        const latest = await ctx.entries.latestCare(kind, ctx.now(), productId ? { productId } : {});
        if (disposed || gen !== generation) return;
        newest = latest;
        paintSource();
      } catch { /* The next tick tries again. */ } finally { rechecking = false; }
    }
    // A save refused because the history changed takes the copied values off the form and never refills them: a
    // second tap finds nothing unseen to store (ADR 0033). Only the parent's own action fills them again.
    async function clearRefused(source: CareRecord, checked: { productId?: Uuid }, tapped: number): Promise<void> {
      generation += 1;
      allMedicine = false;
      const cleared: string[] = [];
      if (kind === 'medicine') {
        if (!numericIsManual) { clearDose(); cleared.push('dose'); }
      } else {
        tempSource = undefined;
        if (!numericIsManual) { numeric.value = ''; cleared.push('reading'); }
        if (!methodIsManual && method !== null) { method = null; cleared.push('method'); }
      }
      held = Number.isFinite(decimal(numeric.value)) && (kind === 'temperature' || !!doseUnit);
      paint();
      keepSave(tapped);
      const acted = actions;
      let newer = false;
      let other: string | undefined;
      let fill = false;
      try {
        const at = eventTime();
        const of = source.kind === 'medicine' ? { productId: source.details.medicineProductId! } : {};
        const [current, same, latest, choices] = await Promise.all([
          ctx.entries.latestCare(source.kind, at, checked), ctx.entries.latestCare(source.kind, at, of),
          ctx.entries.latestCare(source.kind, ctx.now(), of), source.kind === 'medicine' ? ctx.entries.listProducts() : [],
        ]);
        newer = !!current && isNewerCare(current, source);
        if (newer && current!.kind === 'medicine' && source.kind === 'medicine' &&
          current!.details.medicineProductId !== source.details.medicineProductId) other = current!.details.medicineName;
        fill = same?.kind === 'medicine' && eligibleDose(same, choices);
        newest = latest;
      } catch { /* The message below is still true without the detail. */ }
      if (actions !== acted) { paintSource(); return; } // the parent has moved on: nothing to say, nothing to hold Save for
      paintSource();
      refusal = careRefusedText({ kind, newer, ...(other && { other }), cleared, held, fill });
      frame.showError(refusal);
      keepSave(tapped);
      save.previousElementSibling?.scrollIntoView({ block: 'nearest' }); // the message, just above
    }
    // #121: a refusal changes the height above Save. It is put back at `top`, where the finger still is, so further taps
    // reach nothing else. At the top of the page, where scrolling cannot do it, space above Save does.
    function keepSave(top: number) {
      save.style.marginTop = '';
      window.scrollBy(0, save.getBoundingClientRect().top - top);
      const short = top - save.getBoundingClientRect().top;
      if (short > 0.5) save.style.marginTop = `${parseFloat(getComputedStyle(save).marginTop) + short}px`;
    }
    numeric.addEventListener('focus', release);
    numeric.addEventListener('click', release);
    numeric.addEventListener('input', release);
    numeric.addEventListener('input', () => {
      generation += 1;
      numericIsManual = true;
      medSource = undefined;
      dirty = true;
      paint();
    });

    const addPanel = h('div', { class: 'card' });
    addPanel.hidden = true;
    const productLabel = h('input', { type: 'text', class: 'input', maxlength: '80', 'aria-label': 'Product name' });
    const productConfirm = h('input', { type: 'checkbox' });
    const productError = h('p', { class: 'field-error', role: 'alert' });
    const stopAdd = () => { adding = false; addPanel.hidden = true; paint(); };
    const startAdd = () => {
      adding = true;
      addPanel.hidden = false;
      productLabel.value = '';
      productConfirm.checked = false;
      productError.textContent = '';
      paint();
      productLabel.focus();
    };
    const addButton = action('Add medicine', startAdd);
    const submitProduct = action('Add product', () => void (async () => {
      if (!productConfirm.checked) { productError.textContent = 'Confirm that the label identifies this product and formulation.'; return; }
      submitProduct.disabled = true;
      release();
      try {
        const previous = product;
        product = await ctx.entries.addProduct(productLabel.value);
        products = await ctx.entries.listProducts();
        generation += 1;
        allMedicine = false;
        // A first choice keeps what was typed; a change of medicine does not carry it over.
        if (previous || !hasOwnDose()) { numericIsManual = false; clearDose(); }
        stopAdd();
      } catch (error) {
        productError.textContent = error instanceof ValidationError ? 'Use a visible, distinguishable product label. This label may already be used or reserved.' : 'Could not save the product.';
      } finally { submitProduct.disabled = false; }
    })());
    addPanel.append(productLabel, h('label', {}, productConfirm, ' I confirm this label identifies the exact product and formulation'), submitProduct, action('Cancel', stopAdd), productError);

    const linkedUnit = units === 'metric' ? 'c' : 'f';
    const readingMeta = (row: CareRecord<'temperature'>) =>
      [careRowTimeText(row, homeZone, ctx.zone()), row.details.method].filter(Boolean).join(' · ');
    const linkTitle = h('h3', { id: 'temperature-picker-title' }, 'Choose a temperature');
    const linkPanel = h('section', {
      class: 'temperature-picker', id: 'temperature-picker', 'aria-labelledby': 'temperature-picker-title',
    });
    linkPanel.hidden = true;
    const linkSummary = h('p', { class: 'muted' });
    const clearLink = action('Clear linked reading', () => {
      linkId = null; checkedLink = linked = undefined; dirty = true; paintLink();
    });
    function paintLink() {
      setText(linkSummary, linked ? `Linked: ${readingText(linked.details.reading, linkedUnit)} · ${aged(linked)}${linked.details.method ? ` · ${linked.details.method}` : ''}`
        : linkId ? 'Linked reading unavailable' : '');
      linkSummary.hidden = !linkId;
      clearLink.hidden = !linkId;
    }
    const pick = action('Link a temperature', () => {
      if (linkPanel.hidden) void linkOnDay(dayKeyOf(eventTime(), homeZone));
      else closePicker();
    });
    pick.setAttribute('aria-controls', linkPanel.id);
    pick.setAttribute('aria-expanded', 'false');
    const linkDay = h('time', { class: 'day-label', 'aria-live': 'polite' });
    const linkStatus = h('p', { class: 'muted', role: 'status' });
    const linkChoices = h('ul', { class: 'temperature-picker-readings' });
    let pickerDay = dayKeyOf(eventTime(), homeZone);
    const prev = action('‹', () => void linkOnDay(addDays(pickerDay, -1)), 'btn day-arrow');
    prev.setAttribute('aria-label', 'Previous day');
    const next = action('›', () => void linkOnDay(addDays(pickerDay, 1)), 'btn day-arrow');
    next.setAttribute('aria-label', 'Next day');
    const cancel = action('Cancel', closePicker);
    linkPanel.append(h('div', { class: 'temperature-picker-header' }, linkTitle, cancel),
      h('div', { class: 'day-head' }, prev, linkDay, next), linkStatus, linkChoices);
    let pickerGeneration = 0;
    // Repainted by the ticker too: left open past midnight, "Today" is yesterday (#116).
    function paintPickerDay() {
      const today = dayKeyOf(ctx.now(), homeZone);
      setText(linkDay, careDayTitle(pickerDay, today));
      next.disabled = pickerDay >= today;
    }
    function closePicker() {
      pickerGeneration += 1;
      linkPanel.hidden = true;
      pick.setAttribute('aria-expanded', 'false');
      pick.focus();
    }
    async function linkOnDay(day: string) {
      const gen = ++pickerGeneration;
      pickerDay = day;
      linkPanel.hidden = false;
      pick.setAttribute('aria-expanded', 'true');
      linkDay.dateTime = day;
      paintPickerDay();
      linkChoices.replaceChildren();
      linkStatus.hidden = false;
      linkStatus.textContent = 'Loading readings…';
      try {
        const rows = await ctx.entries.listByDay(day, homeZone);
        const live = await Promise.all(rows.filter((r) => r.kind === 'temperature').map((r) => ctx.entries.getCare('temperature', r.id)));
        if (disposed || gen !== pickerGeneration) return;
        for (const row of live) {
          // A concurrent edit can move the record after listByDay finds its ID.
          if (!row || dayKeyOf(row.start, homeZone) !== day) continue;
          const choice = h('button', { type: 'button', class: 'btn temperature-picker-reading' },
            h('strong', {}, readingText(row.details.reading, linkedUnit)), h('span', { class: 'muted' }, readingMeta(row)));
          choice.addEventListener('click', () => {
            linkId = row.id;
            checkedLink = linked = row;
            dirty = true;
            paintLink();
            closePicker();
          });
          linkChoices.append(h('li', {}, choice));
        }
        linkStatus.textContent = linkChoices.childElementCount ? '' : 'No temperature readings on this day.';
        linkStatus.hidden = !linkStatus.textContent;
      } catch {
        if (!disposed && gen === pickerGeneration) linkStatus.textContent = 'Could not load readings.';
      }
    }
    paintLink();

    // A write can land after the form was left (#75): the toast still shows; nav.finish then does nothing (design 9.5).
    const done = (result: WriteResult, text: string) => {
      frame.release();
      ctx.nav.finish(returnRoute(ctx));
      offerUndo(ctx, result, { parts: [text] });
    };
    const reportStale = () => {
      requiresReopen = true;
      frame.release();
      frame.showError('The entry changed. Your draft was not saved. Reopen the entry to review the current values.');
    };
    // The form is gone: say it on whatever screen is open. A write that was slow has said it already (#75, #116).
    const sayIfSilent = (slowBefore: number, text: string) => {
      if (ctx.slowFailures() === slowBefore) ctx.toast.show({ parts: [text] });
    };
    const remove = editing ? createDeleteControl({ running: false, onDelete: async () => {
      if (busy || requiresReopen) return false;
      busy = true;
      save.disabled = true;
      const slowBefore = ctx.slowFailures();
      try {
        done(await ctx.entries.softDelete(editing.id, editing.localSeq), 'Deleted');
        return true;
      } catch (error) {
        if (disposed) {
          // Another tab may have deleted it first: then "not deleted" would be untrue (#116).
          const gone = await ctx.entries.get(editing.id, { includeDeleted: true }).then((e) => e?.deleted === 1, () => false);
          if (gone) ctx.toast.show({ parts: [`The ${title.toLowerCase()} entry was already deleted.`] });
          else sayIfSilent(slowBefore, `The ${title.toLowerCase()} entry was not deleted.`);
        } else if (error instanceof ConflictError && error.reason === 'entry-changed') {
          reportStale();
          remove?.setDisabled(true);
        } else frame.showError('Could not delete the entry.');
        return false;
      } finally { busy = false; save.disabled = requiresReopen; }
    } }) : undefined;

    const save = action(kind === 'medicine' ? 'Save dose given' : 'Save reading taken', () => void write(), 'btn btn-primary btn-action');
    async function write() {
      if (busy || held || requiresReopen) return;
      const tapped = save.getBoundingClientRect().top;
      // A second tap on the cleared form keeps the reason on screen; there is nothing it could store.
      if (refusal) { frame.showError(refusal); return; }
      frame.showError('');
      if (fields.blockOnInvalid()) {
        frame.repeatFieldError();
        return;
      }
      const state = fields.state();
      const issues = checkCommon(state, ctx.now());
      const rest = fields.showIssues(issues);
      if (issues.length > 0) {
        // The field's own message may be off screen: it is said by Save too.
        frame.showError(issueText(rest[0] ?? issues[0]!));
        return;
      }
      // An untouched value keeps its stored number, however it prints.
      const source = tempSource ?? temp;
      const number = medSource?.details.dose.value ?? (!numericIsManual && source
        ? source.details.reading.value : decimal(numeric.value));
      let details: MedicineDetails | TemperatureDetails;
      const guard: CareSaveGuard = {};
      if (!Number.isFinite(number) && numeric.value !== '' && !Number.isFinite(decimal(numeric.value))) {
        frame.showError(numberHint(numeric.value));
        return;
      }
      if (kind === 'medicine') {
        if (!product || !doseUnit || !Number.isFinite(number) || number <= 0) {
          frame.showError('Choose the medicine and enter the dose given and its unit.');
          return;
        }
        details = { medicineName: product.label, medicineProductId: product.id, dose: { value: number, unit: doseUnit }, temperatureEntryId: linkId };
        if (medSource) guard.history = allMedicine ? { source: medSource } : { source: medSource, productId: product.id! };
        if (checkedLink) guard.link = checkedLink;
        if (med && ((!fields.isDirty() && !dirty) || !same(details.dose, med.details.dose) || details.medicineProductId !== med.details.medicineProductId)) guard.confirmDose = true;
      } else {
        if (!Number.isFinite(number)) { frame.showError('Enter the temperature reading taken.'); return; }
        const reading: TemperatureReading = !numericIsManual && tempSource ? tempSource.details.reading : { value: number, unit };
        details = { reading, method };
        // A stored reading left as it is may be edited around; a new or changed one is checked.
        const problem = same(reading, temp?.details.reading) ? '' : readingRefusal(reading, unit);
        if (problem) { frame.showError(problem); return; }
        if (tempSource && (!numericIsManual || !methodIsManual)) guard.history = { source: tempSource };
      }
      busy = true;
      save.disabled = true;
      remove?.setDisabled(true);
      const slowBefore = ctx.slowFailures();
      try {
        const patch: EntryPatch = {};
        const at = resolveTime(state.time);
        if (at !== undefined && at !== editing?.start) patch.start = at;
        if (!editing || !same(state.location.choice, initial?.location.choice)) patch.location = await resolveLocation(state.location.choice, ctx.settings);
        const comment = normalizeComment(state.comment);
        if (!editing || comment !== editing.comment) patch.comment = comment;
        if (!editing || !same(details, editing.details)) patch.details = details;
        const result = editing
          ? await ctx.entries.update(editing.id, patch, { ifLocalSeq: editing.localSeq, care: guard })
          : await ctx.entries.create({ kind, details, ...patch }, guard);
        if (state.location.makeDefault) {
          try { await applyMakeDefault(ctx, state, result.entry.location); } catch { /* The entry already saved. */ }
        }
        done(result, editing ? 'Updated' : `${title} logged`);
      } catch (error) {
        if (disposed) {
          sayIfSilent(slowBefore, editing ? `Changes to the ${title.toLowerCase()} entry were not saved.` : `${title} entry was not saved.`);
          return;
        }
        if (error instanceof ConflictError) {
          if (error.reason === 'entry-changed') reportStale();
          else if (guard.history && /history changed/u.test(error.message)) {
            await clearRefused(guard.history.source, guard.history.productId ? { productId: guard.history.productId } : {}, tapped);
          } else frame.showError(error.message);
        } else frame.showError(SAVE_FAILED);
      } finally { busy = false; save.disabled = requiresReopen || held; remove?.setDisabled(requiresReopen); }
    }
    if (!editing) await refresh(true);
    if (disposed) { fields.dispose(); frame.release(); return; }
    paint();
    const stopTick = ctx.ticker.onTick(() => {
      paintSource();
      paintLink();
      if (!linkPanel.hidden) paintPickerDay();
      void recheck();
    });
    // "Dose given" has its own line: "Add medicine" is beside it otherwise (#121).
    const numericField = kind === 'medicine'
      ? h('label', { class: 'dose-field' }, h('span', { class: 'field-label' }, 'Dose given'), numeric)
      : h('label', {}, 'Reading', numeric, unitLabel);
    frame.body.append(...(fields.timeEl ? [fields.timeEl] : []), ...(kind === 'medicine'
      ? [productChoices, selectedLabel, addButton, addPanel, numericField, doseUnits, sourceText, newestText, linkSummary, pick, clearLink, linkPanel]
      : [numericField, sourceText, newestText, methodField]), save, fields.optionalEl, ...(remove ? [remove.el] : []));
    root.append(frame.el);
    frame.errorAbove(save);
    cleanup = () => { stopTick(); fields.dispose(); frame.release(); };
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  })().catch(() => {
    if (!disposed) root.append(h('p', { role: 'alert' }, 'Could not open this form.'));
  });
  return () => { disposed = true; cleanup(); };
};
