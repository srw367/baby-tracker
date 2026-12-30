// The texts of sync, pure (sync-and-server.md sections 2, 3.1, 3.4, 4.3, 5.1, 8 and 9). The module under test is
// src/ui/view/sync-vm.ts:
//   headerLine(status, {now, homeZone}): string | null        Home header; null on a phone that was never connected
//   syncSettingsVm(status, {now, homeZone}): {canConnect, canDisconnect, lines: string[]}
//   backupNotice(backupAt, now, homeZone): string | null      Home
//   connectResultText('bad-code' | 'device-in-use' | 'offline' | 'failed'): string
//   samePhoneQuestion({connected, ownEntries, exportedBy, deviceId}): string | null
//   noticeVm(notice, {homeZone, now, deviceId, names, units}, current): {text: Part[], lines: Part[][], buttons: {answer, label}[]}
//   checkFlags(questions, older, notices): {all: {title, second} | null, medicine: string | null}
// Made-up data only. Times by hand: America/New_York is UTC-5 in January, UTC-4 until 1 Nov 2026 06:00Z.
import { describe, expect, test } from 'vitest';
import type { SyncNotice } from '../../../src/repo/sync';
import type { SyncStatus } from '../../../src/sync/engine';
import { backupNotice, checkFlags, connectResultText, headerLine, noticeVm, samePhoneQuestion, syncSettingsVm } from '../../../src/ui/view/sync-vm';
import { homeFlags, type Part } from '../../../src/ui/view/twice-vm';
import type { Entry } from '../../../src/domain/types';
import { DEVICE_ID, eid, fDiaper, OTHER_DEVICE, type Rec } from '../../fixtures/export-builders';

const NY = 'America/New_York';
const at = (iso: string) => Date.parse(iso);
const MIN = 60_000;
/** 2:12 PM EST, Friday 15 Jan 2027. */
const NOW = at('2027-01-15T19:12:00Z');
const ctx = { now: NOW, homeZone: NY };

const status = (over: Partial<SyncStatus> = {}): SyncStatus => ({
  connected: true,
  problem: null,
  lastSyncAt: NOW - 2 * MIN,
  waiting: 0,
  refused: [],
  damaged: 0,
  clockFastMs: null,
  backupAt: null,
  mismatch: null,
  ...over,
});
const header = (over: Partial<SyncStatus> = {}, c = ctx) => headerLine(status(over), c);
const lines = (over: Partial<SyncStatus> = {}) => syncSettingsVm(status(over), ctx).lines;

describe('D-06 the Home header line', () => {
  test('D-06 a phone that was never connected, or was disconnected by a parent, has no line', () => {
    expect(header({ connected: false, lastSyncAt: null, waiting: 12 })).toBeNull();
  });

  test('D-06 connected: Synced 2 min ago, and nothing about waiting when nothing waits', () => {
    expect(header()).toBe('Synced 2 min ago');
  });

  test('D-06 connected with unsent changes: the number waiting', () => {
    expect(header({ waiting: 3 })).toBe('Synced 2 min ago · 3 waiting');
  });

  test('D-06 just now, and connected before the first reply', () => {
    expect(header({ lastSyncAt: NOW })).toMatch(/^Synced (just now|0 min ago)$/);
    expect(header({ lastSyncAt: null, waiting: 1 })).toMatch(/^Not synced yet · 1 waiting$/);
  });

  test('D-06 offline: the time of the last sync in the home zone, and what waits', () => {
    // 19:10Z = 2:10 PM EST.
    expect(header({ problem: 'offline', waiting: 3 })).toBe('Not synced since 2:10 PM · 3 waiting');
    expect(header({ problem: 'offline' })).toBe('Not synced since 2:10 PM');
    expect(header({ problem: 'offline', lastSyncAt: null, waiting: 2 })).toBe('Not synced yet · 2 waiting');
  });

  test('D-06 D-11 offline since before midnight: the day is said', () => {
    // 04:58Z = 11:58 PM EST on 14 Jan.
    const line = header({ problem: 'offline', lastSyncAt: at('2027-01-15T04:58:00Z') })!;
    expect(line).toContain('Jan 14');
    expect(line).toContain('11:58 PM');
  });

  test('D-06 minutes are counted across midnight', () => {
    expect(header({ lastSyncAt: at('2027-01-15T04:58:00Z') }, { now: at('2027-01-15T05:01:00Z'), homeZone: NY })).toBe('Synced 3 min ago');
  });

  test('D-06 D-10 the fall-back night: elapsed time, not the clock faces (1:30 EDT to 1:32 EST is 1 h 2 min)', () => {
    const line = header({ lastSyncAt: at('2026-11-01T05:30:00Z') }, { now: at('2026-11-01T06:32:00Z'), homeZone: NY });
    expect(line).toBe('Synced 1 h 2 min ago');
  });

  test.each([
    ['not-connected', false, 'This phone is not connected to the home server.'],
    ['other-server', false, 'This is not the server this phone was connected to.'],
    ['server-older', true, 'The home server needs an update. Your entries are kept here.'],
    ['app-older', true, 'Update the app to sync. Your entries are kept here.'],
    ['update-app', true, "Update the app to see the other phone's entries."],
    ['too-big', true, 'Sync problem (too-big)'],
    ['bad-request', true, 'Sync problem (bad-request)'],
    ['not-found', true, 'Sync problem (not-found)'],
    ['bad-reply', true, 'Sync problem (bad-reply)'],
  ] as const)('D-06 %s: the words of section 2', (problem, connected, text) => {
    expect(header({ problem, connected, waiting: 3 })).toBe(text);
  });
});

describe('D-06 the Settings part', () => {
  test('D-06 P-05 not connected offers Connect; connected offers Disconnect', () => {
    expect(syncSettingsVm(status({ connected: false, lastSyncAt: null }), ctx)).toMatchObject({ canConnect: true, canDisconnect: false });
    expect(syncSettingsVm(status(), ctx)).toMatchObject({ canConnect: false, canDisconnect: true });
    expect(lines()).toContain('Connected to the home server.');
  });

  test.each(['not-connected', 'other-server'] as const)('P-05 %s offers Connect again, with the words of section 2', (problem) => {
    const vm = syncSettingsVm(status({ connected: false, problem }), ctx);
    expect(vm.canConnect).toBe(true);
    expect(vm.lines).toContain(headerLine(status({ connected: false, problem }), ctx));
    expect(vm.lines).not.toContain('Connected to the home server.');
  });

  test('D-07 server full and other refused records: how many and the code', () => {
    expect(lines({ refused: [{ table: 'entries', id: eid(1), code: 'full' }] })).toContain("1 entry can't be sent (full)");
    expect(
      lines({ refused: [{ table: 'entries', id: eid(1), code: 'full' }, { table: 'entries', id: eid(2), code: 'full' }] }),
    ).toContain("2 entries can't be sent (full)");
  });

  test('P-09 a code that is not a known word is never shown', () => {
    const text = lines({ refused: [{ table: 'entries', id: eid(1), code: 'Robin had 4 oz' }] }).join('\n');
    expect(text).toContain("can't be sent");
    expect(text).not.toContain('Robin');
  });

  test('D-07 damaged rows are counted', () => {
    expect(lines({ damaged: 2 }).join('\n')).toMatch(/2 damaged/i);
  });

  test('D-04 the clock line, fast and slow; none while the clocks agree', () => {
    expect(lines({ clockFastMs: 12 * MIN })).toContain("This phone's clock is 12 min fast.");
    expect(lines({ clockFastMs: -7 * MIN })).toContain("This phone's clock is 7 min slow.");
    expect(lines().join('\n')).not.toMatch(/clock/);
  });

  test('D-07 the check of 3.4: both counts, with a thousands separator', () => {
    expect(lines({ mismatch: [{ table: 'entries', here: 1203, server: 1204 }] })).toContain('This phone has 1,203 entries, the server 1,204.');
  });

  test('P-06 the last backup', () => {
    // 07:00Z = 2:00 AM EST on 14 Jan.
    expect(lines({ backupAt: at('2027-01-14T07:00:00Z') }).find((l) => /backup/i.test(l))).toContain('Jan 14');
  });

  test('P-06 connected, told by the server, and no backup yet', () => {
    expect(lines()).toContain('The server has no backup yet.');
    // Before the first reply the phone has not been told.
    expect(lines({ lastSyncAt: null }).join('\n')).not.toMatch(/backup/i);
    expect(lines({ connected: false, problem: 'not-connected' }).join('\n')).not.toMatch(/backup/i);
  });

  test('F-09 a phone id the server has under the other name: only what is known, and when to stop', () => {
    expect(connectResultText('device-in-use')).toBe(
      "The server already knows this phone's ID under the other name. If that is the other parent's phone, stop.",
    );
  });

  test('P-06 No backup since: only when the last one is more than 2 days old', () => {
    // NOW - 48 h is 13 Jan 19:12Z.
    expect(backupNotice(NOW - 48 * 60 * MIN, NOW, NY)).toBeNull();
    expect(backupNotice(NOW - 48 * 60 * MIN - 1, NOW, NY)).toBe('No backup since Jan 13');
    expect(backupNotice(at('2026-12-27T07:00:00Z'), NOW, NY)).toBe('No backup since Dec 27');
    expect(backupNotice(null, NOW, NY)).toBe('The server has no backup yet.');
    expect(backupNotice(NOW + 60 * MIN, NOW, NY)).toBeNull();
  });

  test('P-05 each way a setup code can fail has its own words', () => {
    expect(connectResultText('bad-code')).toBe("That code didn't work.");
    const all = (['bad-code', 'device-in-use', 'offline', 'failed'] as const).map(connectResultText);
    expect(new Set(all).size).toBe(4);
    for (const t of all) expect(t.length).toBeGreaterThan(5);
  });
});

describe('F-09 D-09 the "same phone" question (section 9, step 3)', () => {
  const base = { connected: false, ownEntries: 0, exportedBy: OTHER_DEVICE as string | null, deviceId: DEVICE_ID };
  test('F-09 D-09 asked for a backup of another id, before connecting, on a phone with no entries of its own', () => {
    expect(samePhoneQuestion(base)).toBe('Was this backup made on this phone?');
  });
  test.each([
    ['the phone is connected', { connected: true }],
    ['the phone has an entry of its own', { ownEntries: 1 }],
    ['the file does not say who made it', { exportedBy: null }],
    ['the file is from this phone already', { exportedBy: DEVICE_ID }],
  ])('F-09 D-09 not asked when %s', (_n, over) => {
    expect(samePhoneQuestion({ ...base, ...over })).toBeNull();
  });
});

// ---- Notices (section 4.3) --------------------------------------------------

const flat = (parts: Part[]) => parts.map((p) => (typeof p === 'string' ? p : p.user)).join('');
const who = { homeZone: NY, now: NOW, deviceId: DEVICE_ID, names: new Map([[OTHER_DEVICE, 'Alex']]), units: 'us' as const };
/** 3:02 AM EST on 15 Jan. */
const DOSE_AT = at('2027-01-15T08:02:00Z');
const dose = (over: Rec = {}): Rec => ({
  ...fDiaper(1, { start: DOSE_AT, createdBy: OTHER_DEVICE }),
  kind: 'medicine',
  details: { medicineName: 'Tylenol', medicineProductId: null, dose: { value: 2.5, unit: 'ml' }, temperatureEntryId: null },
  ...over,
});
const notice = (over: Partial<SyncNotice>): SyncNotice => ({
  key: 'k',
  type: 'deleted',
  table: 'entries',
  id: eid(1),
  medicine: false,
  other: null,
  answers: ['ok'],
  ...over,
});
const render = (n: SyncNotice, current: Rec | null = null) => noticeVm(n, who, current as unknown as Entry | null);
const everything = (vm: ReturnType<typeof render>) => [flat(vm.text), ...vm.lines.map(flat)].join('\n');

describe('D-12 F-21 what a parent is told', () => {
  const deleted = notice({ medicine: true, other: dose(), answers: ['ok', 'bring-back'] });

  test('D-12.63 F-21 a deleted medicine entry is named: medicine, dose, time', () => {
    const vm = render(deleted, dose({ deleted: 1 }));
    expect(flat(vm.text)).toBe('Deleted: Tylenol · 2.5 mL · 3:02 AM');
    expect(vm.buttons).toEqual([
      { answer: 'ok', label: 'OK' },
      { answer: 'bring-back', label: 'Bring back' },
    ]);
  });

  test('D-12.63 P-09 the medicine name is user text', () => {
    expect(render(deleted, null).text).toContainEqual({ user: 'Tylenol' });
  });

  test('D-12.63 an older dose says its day', () => {
    // 04:58Z = 11:58 PM EST on 14 Jan.
    const vm = render(notice({ medicine: true, other: dose({ start: at('2027-01-15T04:58:00Z') }) }));
    expect(flat(vm.text)).toContain('Jan 14');
    expect(flat(vm.text)).toContain('11:58 PM');
  });

  test('D-12 F-21 facts only: no advice about the dose', () => {
    expect(everything(render(deleted))).not.toMatch(/duplicate|too much|too soon|safe|limit|interval|should/i);
  });

  const mine = fDiaper(1, { start: DOSE_AT, comment: 'mine' });
  const theirs = fDiaper(1, { start: DOSE_AT, details: { type: 'both' }, comment: 'rash cream' });
  const changed = notice({ type: 'changed', other: theirs, answers: ['keep', 'use-other'] });

  test('D-04 D-12 changed on both: both versions and the two answers', () => {
    const vm = render(changed, mine);
    expect(flat(vm.text)).toBe('The phones had different versions of this entry.');
    const both = vm.lines.map(flat).join('\n');
    for (const part of ['Wet diaper', 'Wet + dirty diaper', 'mine', 'rash cream']) expect(both).toContain(part);
    expect(vm.buttons.map((b) => b.label)).toEqual(['Keep as it is', 'Use the other version']);
  });

  test('D-05 changed on both, entry deleted: the second answer is Bring back', () => {
    const vm = render(notice({ type: 'changed', other: theirs, answers: ['keep', 'bring-back'] }), { ...mine, deleted: 1 });
    expect(vm.buttons.map((b) => b.label)).toEqual(['Keep as it is', 'Bring back']);
  });

  test('D-04 only the answers the notice has are offered', () => {
    expect(render(notice({ type: 'changed', other: theirs, answers: ['keep'] }), mine).buttons).toEqual([{ answer: 'keep', label: 'Keep as it is' }]);
  });

  test('D-07 a repaired entry', () => {
    const vm = render(notice({ type: 'repaired' }), mine);
    expect(flat(vm.text)).toBe("A damaged entry was replaced by the home server's copy.");
    expect(vm.buttons).toEqual([{ answer: 'ok', label: 'OK' }]);
  });

  test.each([
    [{ what: 'homeZone', to: 'America/Chicago' }, 'Home time zone → America/Chicago'],
    [{ what: 'homeName', to: 'Flat' }, 'Home is renamed → Flat'],
    [{ what: 'parentNames', count: 2 }, '2 parent names are added'],
  ] as const)("D-11 a setting changed by the first sync, in the import's words: %o", (change, text) => {
    const vm = render(notice({ type: 'setting', table: 'sharedSettings', change }));
    expect(everything(vm)).toContain(text);
    expect(vm.buttons).toEqual([{ answer: 'ok', label: 'OK' }]);
  });
});

describe('D-12 Home shows its button until each notice is answered', () => {
  const none = { medicine: 0, other: 0, deleted: 0 };
  const medicine = notice({ medicine: true, other: dose() });
  const changed = notice({ key: 'c', type: 'changed', id: eid(2) });
  const question = { ask: 'twice' as const, a: { entry: fDiaper(3) as unknown as Entry } };

  test('D-12 nothing to check, no button', () => {
    expect(checkFlags([], none, [])).toEqual({ all: null, medicine: null });
  });
  test('D-12.63 F-21 a deleted medicine entry has the medicine button', () => {
    const f = checkFlags([], none, [medicine]);
    expect(f.medicine).toBe('Medicine: deleted entry to check');
    expect(f.all?.title).toBe('1 deleted event to check');
  });
  test('D-12 questions and notices are counted together', () => {
    const f = checkFlags([question], none, [changed]);
    expect(f.all?.title).toBe('2 events to check');
    expect(f.medicine).toBeNull();
  });
  test('D-12 without notices it says what it said before', () => {
    expect(checkFlags([question], none, [])).toEqual(homeFlags([question], none));
  });
});
