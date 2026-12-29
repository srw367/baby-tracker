// The weight and height boxes of the new and the edit form (design outings-and-growth.md 3).
import { h } from '../dom';
import type { GrowthBoxes, GrowthUnits } from '../view/growth-vm';

export function createGrowthBoxes(units: GrowthUnits, initial: GrowthBoxes = { weight: '', ounces: '', height: '' }) {
  const box = (label: string, unit: string, value: string) => {
    const input = h('input', { type: 'text', inputmode: 'decimal', class: 'input', 'aria-label': `${label} (${unit})` });
    input.value = value;
    return { input, el: h('label', { class: 'growth-box' }, input, h('span', {}, unit)) };
  };
  const field = (label: string, ...boxes: HTMLElement[]) =>
    h('div', { class: 'field', role: 'group', 'aria-label': label }, h('div', { class: 'field-label' }, label), h('div', { class: 'growth-boxes' }, ...boxes));
  const weight = box('Weight', units.weight, initial.weight);
  const ounces = units.weight === 'lb' ? box('Weight', 'oz', initial.ounces) : undefined;
  const height = box('Height (length)', units.height, initial.height);
  return {
    els: [field('Weight', weight.el, ...(ounces ? [ounces.el] : [])), field('Height (length)', height.el)],
    values: (): GrowthBoxes => ({ weight: weight.input.value, ounces: ounces?.input.value ?? '', height: height.input.value }),
  };
}
