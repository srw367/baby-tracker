// Time field (design 4.1, ADR 0019): "Now", one-tap past offsets and a native datetime-local picker.
import type { IanaZone, UtcMs } from '../../domain/types';
import type { AppContext } from '../context';
import { h } from '../dom';
import { OFFSETS_MIN, chooseOffset, fromPickerValue, offsetText, timeLabel, toPickerValue } from '../view/time-vm';
import type { OffsetMin, TimeChoice } from '../view/time-vm';

export interface TimeField {
  el: HTMLElement;
  choice(): TimeChoice;
  showError(message: string): void;
  dispose(): void;
}

export function createTimeField(
  ctx: Pick<AppContext, 'ticker' | 'now'>,
  o: { label: string; zone: IanaZone; homeZone: IanaZone; initial: TimeChoice; onChange(c: TimeChoice): void },
): TimeField {
  let choice = o.initial;
  const chip = (): HTMLButtonElement => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' });
  const nowChip = chip();
  const offsetChips = OFFSETS_MIN.map((m) => ({ m, b: chip() }));
  const input = h('input', { type: 'datetime-local', class: 'input', 'aria-label': 'Other time' });
  const error = h('p', { class: 'field-error', role: 'alert', id: `err-time-${o.label}` });
  error.hidden = true;

  const instant = (now: UtcMs): UtcMs => (choice.mode === 'now' ? now : choice.at);
  const syncInput = (now: UtcMs) => {
    input.value = toPickerValue(instant(now), o.zone);
  };
  syncInput(ctx.now());
  input.max = toPickerValue(ctx.now(), o.zone);

  // Written only when it changed: replacing a button's text node every tick can make WebKit drop a tap that is in progress
  // (the mousedown target is gone at mouseup), which showed as a rare lost chip tap.
  const setText = (b: HTMLElement, text: string) => {
    if (b.textContent !== text) b.textContent = text;
  };
  const paint = (now: UtcMs) => {
    const selNow = choice.mode === 'now';
    setText(nowChip, selNow ? timeLabel(choice, now, o.zone, o.homeZone) : 'Now');
    nowChip.setAttribute('aria-pressed', String(selNow));
    for (const { m, b } of offsetChips) {
      const sel = choice.mode === 'at' && choice.via === 'offset' && choice.offsetMin === m;
      setText(b, sel ? timeLabel(choice, now, o.zone, o.homeZone) : `−${offsetText(m)}`);
      b.setAttribute('aria-pressed', String(sel));
    }
  };
  const set = (c: TimeChoice) => {
    choice = c;
    syncInput(ctx.now());
    paint(ctx.now());
    o.onChange(c);
  };
  nowChip.addEventListener('click', () => set({ mode: 'now' }));
  for (const { m, b } of offsetChips) b.addEventListener('click', () => set(chooseOffset(m as OffsetMin, ctx.now())));
  const fromInput = () => {
    const at = fromPickerValue(input.value, o.zone);
    if (at === null) return; // an empty value (iOS "Clear") is ignored: keep the previous choice
    choice = { mode: 'at', at, via: 'picker' };
    paint(ctx.now());
    o.onChange(choice);
  };
  input.addEventListener('input', fromInput);
  input.addEventListener('change', fromInput);

  paint(ctx.now());
  const off = ctx.ticker.onTick((n) => paint(n));

  const el = h(
    'div',
    { class: 'field', role: 'group', 'aria-label': o.label },
    h('div', { class: 'field-label' }, o.label),
    h('div', { class: 'chips' }, nowChip, ...offsetChips.map((c) => c.b)),
    input,
    error,
  );
  return {
    el,
    choice: () => choice,
    showError(message) {
      error.textContent = message;
      error.hidden = message === '';
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    },
    dispose: off,
  };
}
