// #153 (design data-model-and-storage.md 7.4.8 "Interfaces"): the form guard's `unsaved` and anyUnsaved(), and a predicate
// that throws counting as true. The reload rule on top of it is in reload-rule.test.ts.
import { describe, expect, test, vi } from 'vitest';
import { createFormGuard } from '../../../src/ui/form-guard';

const broken = () => {
  throw new Error('synthetic predicate failure');
};

describe('N-07.71 FormGuard.anyUnsaved()', () => {
  test('N-07.71 with no form it is false', () => {
    expect(createFormGuard().anyUnsaved()).toBe(false);
  });

  test('N-07.71 a registration that is unsaved but not dirty counts for anyUnsaved() only, until it is released', () => {
    const forms = createFormGuard();
    const off = forms.register(() => false, undefined, () => true);
    expect(forms.anyUnsaved()).toBe(true);
    expect(forms.anyDirty()).toBe(false);
    off();
    expect(forms.anyUnsaved()).toBe(false);
  });

  test('N-07.71 without `unsaved` it asks isDirty; with one, a dirty registration can have nothing unsaved', () => {
    const plain = createFormGuard();
    plain.register(() => true);
    expect(plain.anyUnsaved()).toBe(true);

    const saving = createFormGuard();
    saving.register(() => true, undefined, () => false);
    expect(saving.anyUnsaved()).toBe(false);
    expect(saving.anyDirty()).toBe(true);
  });
});

describe('N-07.80 a predicate that throws counts as true', () => {
  test('N-07.80 D-07 an isDirty() that throws: anyDirty() is true and guardLeave asks instead of letting the screen go', () => {
    const forms = createFormGuard();
    const confirmLeave = vi.fn();
    const proceed = vi.fn();
    forms.register(broken, confirmLeave);

    expect(forms.anyDirty()).toBe(true);
    expect(forms.guardLeave(proceed)).toBe(false);
    expect(confirmLeave).toHaveBeenCalledTimes(1);
    expect(proceed).not.toHaveBeenCalled();
  });

  test('N-07.80 D-07 an unsaved() that throws, or an isDirty() that throws with no unsaved(): anyUnsaved() is true', () => {
    const forms = createFormGuard();
    forms.register(() => false, undefined, broken);
    expect(forms.anyUnsaved()).toBe(true);

    const plain = createFormGuard();
    plain.register(broken);
    expect(plain.anyUnsaved()).toBe(true);
  });
});
