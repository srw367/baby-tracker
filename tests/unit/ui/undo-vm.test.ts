// #11 (docs/design/timeline.md 4.1, 4.2; ADR 0028): src/ui/view/undo-vm.ts (undoFailureText, CONFIRM_DELETE) and
// src/ui/undo.ts (offerUndo). Cases N-09.20, N-09.25 (offerUndo with a stub context), F-07.20 (the confirm switch). F-11.29 (no Undo after a damaged Delete or Stop) lives in the screen: see F-11.27 in timeline.spec.ts.
// No DOM: the toast is a stub that records what it was shown. The toast's Undo button itself (shown only with an undo,
// hides on tap, 8 s, pauses while focused: N-09.21) needs a DOM and is covered in Playwright (see timeline.spec.ts).
//
// DESIGN CALL: ToastInput.undo is not spelled out in the design. These tests accept either a function or { run() }
// (and an optional label), so the sw-engineer can choose; they only require that it exists when Undo is offered.
import { describe, expect, test } from 'vitest';
import { ConflictError, NotFoundError, ValidationError } from '../../../src/repo/errors';
import type { UndoToken } from '../../../src/repo/entries';
import { offerUndo } from '../../../src/ui/undo';
import { CONFIRM_DELETE, UNDO_BATCH_CHANGED_TEXT, undoFailureText } from '../../../src/ui/view/undo-vm';

type Toast = { parts: Array<string | { user: string }>; undo?: unknown };
const textOf = (t: Toast): string => t.parts.map((p) => (typeof p === 'string' ? p : p.user)).join('');
const runUndo = async (t: Toast): Promise<void> => {
  const u = t.undo as (() => unknown) | { run(): unknown };
  await (typeof u === 'function' ? u() : u.run());
};
const settle = () => new Promise((r) => setTimeout(r, 0));

const token: UndoToken = { id: '11111111-1111-4111-8111-111111111111', before: null };
const result = { entry: { id: token.id }, undo: token };
function stubCtx(undoLast: (t: UndoToken) => Promise<unknown>) {
  const shown: Toast[] = [];
  const calls: UndoToken[] = [];
  const ctx = {
    entries: { undoLast: async (t: UndoToken) => (calls.push(t), undoLast(t)) },
    toast: { show: (t: Toast) => void shown.push(t) },
  };
  return { ctx, shown, calls };
}
const conflict = (reason: string, message = 'x') => new ConflictError(message, reason as never);

describe('N-09.20 undoFailureText', () => {
  test('N-09.20 each reason maps to its design text', () => {
    expect(undoFailureText(conflict('undo-stale'))).toBe('Something else was saved since, so Undo was not applied.');
    expect(undoFailureText(conflict('undo-changed'))).toBe('This entry was changed since, so Undo was not applied.');
    expect(undoFailureText(conflict('timer-running', 'A sleep timer is already running'))).toBe('Another sleep timer is running, so Undo was not applied.');
  });

  test('F-22.64 a batch undo-changed gives UNDO_BATCH_CHANGED_TEXT; without batch it keeps the single-entry text', () => {
    expect(UNDO_BATCH_CHANGED_TEXT).toBe('One of these entries was changed since, so Undo was not applied.');
    expect(undoFailureText(conflict('undo-changed'), { batch: true })).toBe(UNDO_BATCH_CHANGED_TEXT);
    expect(undoFailureText(conflict('undo-changed'), { batch: false })).toBe('This entry was changed since, so Undo was not applied.');
    expect(undoFailureText(conflict('undo-stale'), { batch: true })).toBe('Something else was saved since, so Undo was not applied.');
    expect(undoFailureText(new Error('boom'), { batch: true })).toBe("Undo didn't work. Try again.");
  });

  test('N-09.20 timer-running for a feed names the feed timer', () => {
    expect(undoFailureText(conflict('timer-running', 'A feed timer is already running'))).toBe('Another feed timer is running, so Undo was not applied.');
  });

  test('N-09.20 an unknown error, a ConflictError with another reason, a plain Error and a non-error all give the generic text', () => {
    const generic = "Undo didn't work. Try again.";
    expect(undoFailureText(new NotFoundError('entry'))).toBe(generic);
    expect(undoFailureText(new ConflictError('The entry is not a running timer'))).toBe(generic);
    expect(undoFailureText(new ValidationError([{ field: 'start', code: 'too-late' }]))).toBe(generic);
    expect(undoFailureText(new Error('boom'))).toBe(generic);
    expect(undoFailureText('boom')).toBe(generic);
    expect(undoFailureText(undefined)).toBe(generic);
  });

  test('N-09.20 no record value or error message ever reaches the text (P-09)', () => {
    const secret = 'SECRET-COMMENT-TEXT';
    for (const e of [new Error(secret), new ValidationError([{ field: secret, code: secret }]), conflict('undo-stale', secret), conflict('undo-changed', secret), conflict('timer-running', secret), new NotFoundError(secret)]) {
      expect(undoFailureText(e)).not.toContain(secret);
    }
  });
});

describe('N-09.25 offerUndo hands the toast the token of THAT write', () => {
  test('N-09.25 it shows the toast text once, with an undo attached, and does not call undoLast until Undo is tapped', () => {
    const { ctx, shown, calls } = stubCtx(async () => ({ entry: {}, undo: token }));
    offerUndo(ctx as never, result as never, { parts: ['Diaper logged'] } as never);
    expect(shown).toHaveLength(1);
    expect(textOf(shown[0]!)).toBe('Diaper logged');
    expect(shown[0]!.undo).toBeDefined();
    expect(calls).toEqual([]);
  });

  test('N-09.25 tapping Undo calls undoLast with the very token object of the write, then shows "Undone."', async () => {
    const { ctx, shown, calls } = stubCtx(async () => ({ entry: {}, undo: token }));
    offerUndo(ctx as never, result as never, { parts: ['Diaper logged'] } as never);
    await runUndo(shown[0]!);
    await settle();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toBe(token);
    expect(textOf(shown[shown.length - 1]!)).toBe('Undone.');
    expect(shown[shown.length - 1]!.undo).toBeUndefined(); // the confirmation offers no second Undo (no redo)
  });

  test('N-09.25 null from undoLast says there is nothing to undo', async () => {
    const { ctx, shown } = stubCtx(async () => null);
    offerUndo(ctx as never, result as never, { parts: ['x'] } as never);
    await runUndo(shown[0]!);
    await settle();
    expect(textOf(shown[shown.length - 1]!)).toBe("There's nothing to undo.");
  });

  test('N-09.25 a refusal shows its text (stale, changed) and a failure shows the generic text; nothing is thrown to the caller', async () => {
    const cases: Array<[unknown, string]> = [
      [conflict('undo-stale'), 'Something else was saved since, so Undo was not applied.'],
      [conflict('undo-changed'), 'This entry was changed since, so Undo was not applied.'],
      [new Error('disk'), "Undo didn't work. Try again."],
    ];
    for (const [err, expected] of cases) {
      const { ctx, shown } = stubCtx(async () => {
        throw err;
      });
      offerUndo(ctx as never, result as never, { parts: ['x'] } as never);
      await expect(runUndo(shown[0]!)).resolves.toBeUndefined();
      await settle();
      expect(textOf(shown[shown.length - 1]!)).toBe(expected);
    }
  });

  test('N-09.25 the toast keeps its other parts: user text stays a { user } part and an Edit action is not lost', () => {
    const { ctx, shown } = stubCtx(async () => null);
    const action = { label: 'Edit', run: () => undefined };
    offerUndo(ctx as never, result as never, { parts: ['Logged ', { user: 'Banana' }], action } as never);
    expect(shown[0]!.parts).toEqual(['Logged ', { user: 'Banana' }]);
    expect((shown[0] as { action?: unknown }).action).toBe(action);
  });
});

describe('F-07.20 delete asks only for a running timer (the one switch, default)', () => {
  test('F-07.20 CONFIRM_DELETE is "running" (the PO may change it to "all"; change this one expectation then)', () => {
    expect(CONFIRM_DELETE).toBe('running');
  });
});
