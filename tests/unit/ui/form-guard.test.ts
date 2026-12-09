// #6 form guard (design 4.7): F-06.15. FormGuard gains confirmLeave and guardLeave (additive).
import { describe, expect, test, vi } from 'vitest';
import { createFormGuard } from '../../../src/ui/form-guard';

describe('F-06.15 FormGuard.guardLeave', () => {
  test('F-06.15 with no dirty form it returns true and asks nobody', () => {
    const g = createFormGuard();
    const confirmLeave = vi.fn();
    g.register(() => false, confirmLeave);
    expect(g.guardLeave(() => {})).toBe(true);
    expect(confirmLeave).not.toHaveBeenCalled();
  });
  test('F-06.15 with no form at all it returns true', () => {
    expect(createFormGuard().guardLeave(() => {})).toBe(true);
  });
  test('F-06.15 with a dirty form it returns false and calls its confirmLeave once; its proceed runs the leave', () => {
    const g = createFormGuard();
    const confirmLeave = vi.fn();
    g.register(() => true, confirmLeave);
    const proceed = vi.fn();
    expect(g.guardLeave(proceed)).toBe(false);
    expect(confirmLeave).toHaveBeenCalledTimes(1);
    expect(proceed).not.toHaveBeenCalled();
    const given = confirmLeave.mock.calls[0]![0] as () => void;
    given();
    expect(proceed).toHaveBeenCalledTimes(1);
  });
  test('F-06.15 after the form unregisters, guardLeave returns true again and anyDirty is false', () => {
    const g = createFormGuard();
    const confirmLeave = vi.fn();
    const off = g.register(() => true, confirmLeave);
    expect(g.anyDirty()).toBe(true);
    off();
    expect(g.anyDirty()).toBe(false);
    expect(g.guardLeave(() => {})).toBe(true);
    expect(confirmLeave).not.toHaveBeenCalled();
  });
  test('F-06.15 isDirty is read at the time of the leave, not at registration', () => {
    const g = createFormGuard();
    let dirty = false;
    const confirmLeave = vi.fn();
    g.register(() => dirty, confirmLeave);
    expect(g.guardLeave(() => {})).toBe(true);
    dirty = true;
    expect(g.guardLeave(() => {})).toBe(false);
    expect(confirmLeave).toHaveBeenCalledTimes(1);
  });
});
