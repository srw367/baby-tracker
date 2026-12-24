// #153 (design data-model-and-storage.md 7.4.8, ADR 0056): the real stop/reload rule with the real form guard, wired to
// openDb as boot wires it (reload: rule.closedForUpgrade, onReopenFailed calls rule.reopenFailed). No DOM. Synthetic data only.
import { describe, expect, test, vi } from 'vitest';
import { createFormGuard } from '../../../src/ui/form-guard';
import { createReloadRule } from '../../../src/ui/reload-rule';
import { CURRENT, NEWER, rawUpgrade } from '../../fixtures/newer-database';
import { drain, openRaw, track, until } from '../../fixtures/second-context';
import { TAP, heldUpgrade, runningApp, stopAsTheScreenDoes, timers, type RunningApp } from '../../fixtures/upgrade-tab';

/** The rule over a real form guard. `onScreen: false`: the app is still starting, so there is no screen to keep. */
function setup({ onScreen = true } = {}) {
  const forms = createFormGuard();
  const reload = vi.fn();
  const showStopped = vi.fn();
  const onKept = vi.fn();
  const rule = createReloadRule({ reload, app: () => (onScreen ? { showStopped } : undefined), forms, onKept });
  return { forms, reload, showStopped, onKept, rule };
}

function trackedWrite(app: RunningApp): () => void {
  let settle = () => {};
  (app.db.writes as unknown as { track(p: Promise<void>): void }).track(new Promise<void>((resolve) => (settle = resolve)));
  return () => settle();
}

const broken = () => {
  throw new Error('synthetic predicate failure');
};

// ---------------------------------------------------------------- N-07.55

describe('N-07.55 nothing typed, another connection asks for the newer version', () => {
  test('N-07.55 one close and one reload, and the app is not put into its stopped state', async () => {
    const { forms, reload, showStopped, onKept, rule } = setup();
    forms.register(() => false, vi.fn()); // an untouched form
    const app = await runningApp({ reload: rule.closedForUpgrade, onReopenFailed: rule.reopenFailed });
    const closed = app.closes();

    const newer = track(openRaw(app.factory, app.name, NEWER));
    await until(() => newer.state === 'resolved' && reload.mock.calls.length > 0, 'the newer version opens');
    await drain();

    expect(app.closes() - closed).toBe(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(showStopped).not.toHaveBeenCalled();
    expect(onKept).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- N-07.62

describe('N-07.62 the reopen under way when the newer version is asked for is refused', () => {
  test('N-07.62 F-04 the rule drops the reload: onReopenFailed once, no reload', async () => {
    const { reload, showStopped, rule } = setup();
    const onReopenFailed = vi.fn(() => rule.reopenFailed());
    const app = await runningApp({ reload: rule.closedForUpgrade, onReopenFailed });
    const { entry } = await timers.sleep(app.entries);
    const settle = trackedWrite(app);
    const upgrade = heldUpgrade(app.factory, app.name, NEWER);
    await drain();
    await app.closedByBrowser();
    await until(upgrade.running, "the other tab's upgrade runs");
    const opens = app.s.opens().length;

    const stop = track(stopAsTheScreenDoes(app.entries, entry.id, TAP));
    await until(() => app.s.opens().length > opens, "Stop's read starts reopening");
    settle();
    await drain();
    expect(rule.stopped(), 'the reopen is still pending').toBe(false);
    await upgrade.finish('commit');
    await until(() => stop.state === 'rejected' && rule.stopped(), 'the reopen is refused');
    await drain();

    expect(onReopenFailed).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    expect(showStopped, 'boot shows the notice for a failed reopen, not the rule').not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- N-07.63

describe('N-07.63 the rule with no app on screen', () => {
  test('N-07.63 two upgrades asked for and a second event during the wait: one close, one reload, no showStopped', async () => {
    const { reload, showStopped, onKept, rule } = setup({ onScreen: false });
    const app = await runningApp({ reload: rule.closedForUpgrade, onReopenFailed: rule.reopenFailed });
    const connection = app.db.backendDB() as unknown as IDBDatabase;
    const closed = app.closes();
    const settle = trackedWrite(app);

    const first = track(rawUpgrade(app.factory, app.name, NEWER));
    const second = track(rawUpgrade(app.factory, app.name, NEWER + 10));
    await drain();
    connection.onversionchange!(Object.assign(new Event('versionchange'), { oldVersion: CURRENT, newVersion: NEWER + 10 }) as IDBVersionChangeEvent);
    await drain();
    settle();
    await until(() => first.state !== 'pending' && second.state !== 'pending', 'both upgrades run');
    await drain();

    expect(app.closes() - closed).toBe(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(showStopped).not.toHaveBeenCalled();
    expect(onKept).not.toHaveBeenCalled();
  });

  test('N-07.63 closedForUpgrade() twice reloads once', () => {
    const { reload, showStopped, rule } = setup({ onScreen: false });
    rule.closedForUpgrade();
    rule.closedForUpgrade();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(showStopped).not.toHaveBeenCalled();
    expect(rule.stopped()).toBe(true);
  });
});

// ---------------------------------------------------------------- N-07.71

describe("N-07.71 autoReload(), an app update's reload", () => {
  test('N-07.71 D-07 a registration that is unsaved but not dirty: no reload; once it is gone, one', () => {
    const { forms, reload, rule } = setup();
    const off = forms.register(() => false, undefined, () => true);
    rule.autoReload();
    expect(reload).not.toHaveBeenCalled();
    off();
    rule.autoReload();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('N-07.71 a dirty registration with nothing unsaved (a file being shared) does not hold back the update', () => {
    const { forms, reload, rule } = setup();
    forms.register(() => true, undefined, () => false);
    rule.autoReload();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(rule.stopped()).toBe(false);
  });

  test.each([
    { stoppedBy: 'a failed reopen', stop: (s: ReturnType<typeof setup>) => s.rule.reopenFailed(), reloads: 0 },
    {
      stoppedBy: 'an upgrade with something typed',
      stop: (s: ReturnType<typeof setup>) => {
        const off = s.forms.register(() => true, vi.fn());
        s.rule.closedForUpgrade();
        off(); // the typed text is gone; still nothing may reload on its own
      },
      reloads: 0,
    },
    { stoppedBy: 'an upgrade with nothing typed', stop: (s: ReturnType<typeof setup>) => s.rule.closedForUpgrade(), reloads: 1 },
  ])('N-07.71 once stopped by $stoppedBy, autoReload() never reloads', ({ stop, reloads }) => {
    const s = setup();
    stop(s);
    expect(s.rule.stopped()).toBe(true);
    s.rule.autoReload();
    s.rule.autoReload();
    expect(s.reload).toHaveBeenCalledTimes(reloads);
  });

  test('N-07.71 a failed reopen first: a later closedForUpgrade() does nothing at all', () => {
    const { forms, reload, showStopped, onKept, rule } = setup();
    forms.register(() => true, vi.fn());
    rule.reopenFailed();
    rule.closedForUpgrade();
    expect(reload).not.toHaveBeenCalled();
    expect(showStopped).not.toHaveBeenCalled();
    expect(onKept).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- N-07.80

describe('N-07.80 an isDirty() that throws', () => {
  test('N-07.80 D-07 closedForUpgrade() keeps the screen: the notice once, no reload', () => {
    const { forms, reload, showStopped, onKept, rule } = setup();
    forms.register(broken, vi.fn());

    expect(() => rule.closedForUpgrade()).not.toThrow();

    expect(showStopped).toHaveBeenCalledTimes(1);
    expect(onKept).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    expect(rule.stopped()).toBe(true);
  });

  test('N-07.80 D-07 with no app on screen it reloads', () => {
    const { forms, reload, onKept, rule } = setup({ onScreen: false });
    forms.register(broken, vi.fn());

    rule.closedForUpgrade();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(onKept).not.toHaveBeenCalled();
  });
});
