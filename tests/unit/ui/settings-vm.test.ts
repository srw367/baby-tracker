import { describe, expect, test, vi } from 'vitest';
import { createFormGuard } from '../../../src/ui/form-guard';
import { createReloadRule } from '../../../src/ui/reload-rule';
import { guardSettingsText, renameChanged } from '../../../src/ui/view/settings-vm';
import type { Sending, SettingsText } from '../../../src/ui/view/settings-vm';

// Settings' typed text (#177, #199): when leaving asks, and when an app update's reload waits (#153).
const IDLE: SettingsText = { rename: null, add: '', name: '', nameDirty: false, storedName: '', places: [] };
const NOTHING: Sending = { rename: null, add: null, name: null };

function screen(text: Partial<SettingsText>, sending: Partial<Sending> = {}) {
  const forms = createFormGuard();
  const reload = vi.fn();
  const rule = createReloadRule({ reload, app: () => undefined, forms, onKept: () => {} });
  guardSettingsText(forms, () => ({ ...IDLE, ...text }), { ...NOTHING, ...sending }, () => {});
  return { forms, rule, reload };
}

const UNDER_WAY = [
  ['F-16.61 a rename', { rename: { original: 'Home', text: 'Test home' } }, { rename: 'Test home' }],
  ['F-16.62 a new place', { add: 'Test room' }, { add: 'Test room' }],
  ["F-09.19 this phone's name", { name: 'Test phone', nameDirty: true }, { name: 'Test phone' }],
] as const;

describe('text whose write is under way', () => {
  test.each(UNDER_WAY)('%s: leaving asks nothing, and an app update does not reload', (_, text, sending) => {
    const s = screen(text, sending);
    expect(s.forms.anyDirty()).toBe(false);
    s.rule.autoReload();
    expect(s.reload).not.toHaveBeenCalled();
  });

  test('F-09.20 control: nothing typed: an app update reloads', () => {
    const s = screen({});
    s.rule.autoReload();
    expect(s.reload).toHaveBeenCalledOnce();
  });
});

describe('text that holds nothing (#199)', () => {
  test.each([
    ['F-16.63 blanks in Add place', { add: '  ' }],
    ["F-09.21 blanks as this phone's name, with none stored", { name: '  ', nameDirty: true }],
    ['F-16.64 a trailing space in a rename', { rename: { original: 'Home', text: 'Home ' } }],
    ['F-16.65 an emptied rename', { rename: { original: 'Home', text: ' ' } }],
  ])('%s: nothing is asked', (_, text) => {
    expect(screen(text).forms.anyDirty()).toBe(false);
  });

  test("F-09.22 a stored name cleared is a change", () => {
    expect(screen({ name: '', nameDirty: true, storedName: 'Test phone' }).forms.anyDirty()).toBe(true);
  });

  test('F-16.66 a rename changed by more than blanks is a change; the same text being saved is not', () => {
    const r = { original: 'Home', text: 'Test home' };
    expect(renameChanged(r, null)).toBe(true);
    expect(renameChanged(r, 'Test home ')).toBe(false);
  });
});
