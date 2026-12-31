// The texts of sync (sync-and-server.md sections 2, 3.1, 3.4, 4.3 and 9). Pure: values in, text out; home build only.
// They say what the app knows and no more. A notice states what was logged and gives no advice about a dose (F-21).
// User text (medicine, food, comment, place) travels as { user } so it can be put in a <bdi> (P-09).
import { doseText } from '../../domain/care-measurements';
import { rebuildRecord, recordIssues } from '../../domain/read-record';
import type { Question } from '../../domain/same-event';
import type { DayKey, Entry, IanaZone, UtcMs, Uuid } from '../../domain/types';
import type { NoticeAnswer, SyncNotice } from '../../repo/sync';
import type { SyncProblem, SyncStatus } from '../../sync/engine';
import { dayKeyOf } from '../../time/days';
import { formatInZone } from '../../time/format';
import { sleepText } from './home-vm';
import { settingChangeParts } from './import-vm';
import { clockLabel, parentLabel, rowVm } from './timeline-vm';
import { deletedText, homeFlags } from './twice-vm';
import type { HomeFlags, OlderCounts, Part } from './twice-vm';

interface Clock {
  now: UtcMs;
  homeZone: IanaZone;
}

const MIN = 60_000;
const BACKUP_OLD_MS = 48 * 60 * MIN;

/** Problems whose words stand alone; `offline` has a line of its own. */
const PROBLEM_TEXT: Partial<Record<SyncProblem, string>> = {
  'not-connected': 'This phone is not connected to the home server.',
  'other-server': 'This is not the server this phone was connected to.',
  'server-older': 'The home server needs an update. Your entries are kept here.',
  'app-older': 'Update the app to sync. Your entries are kept here.',
  'update-app': "Update the app to see the other phone's entries.",
};

const dayText = (t: UtcMs, zone: IanaZone): string => formatInZone(t, zone, { month: 'short', day: 'numeric' }, 'en-US');

/** "2:10 PM" today, else "Jan 14, 11:58 PM", in the home zone (D-11). */
function whenText(t: UtcMs, c: Clock): string {
  const clock = clockLabel(t, c.homeZone);
  return dayKeyOf(t, c.homeZone) === dayKeyOf(c.now, c.homeZone) ? clock : `${dayText(t, c.homeZone)}, ${clock}`;
}

/** Pull down to sync (D-13). The result's words are headerLine's. */
export const PULL_TEXT = { pull: 'Pull down to sync', ready: 'Let go to sync', syncing: 'Syncing\u2026' };

/** The line at the top of Home; null on a phone that was never connected, or that a parent disconnected. */
export function headerLine(s: SyncStatus, c: Clock): string | null {
  const waiting = s.waiting > 0 ? ` \u00b7 ${s.waiting} waiting` : '';
  if (s.problem === 'offline') {
    return `${s.lastSyncAt === null ? 'Not synced yet' : `Not synced since ${whenText(s.lastSyncAt, c)}`}${waiting}`;
  }
  if (s.problem !== null) return PROBLEM_TEXT[s.problem] ?? `Sync problem (${s.problem})`;
  if (!s.connected) return null;
  if (s.lastSyncAt === null) return `Not synced yet${waiting}`;
  const ago = Math.max(0, c.now - s.lastSyncAt);
  return `Synced ${ago < MIN ? 'just now' : `${sleepText(ago)} ago`}${waiting}`;
}

/**
 * What a pull says once it has ended (D-13). `through`: the sync happened. One that did not, with no problem named (the
 * phone's storage refused the write), reads as not synced: never as the success before it.
 */
export function pullResultText(s: SyncStatus, through: boolean, c: Clock): string | null {
  return headerLine(through || !s.connected || s.problem !== null ? s : { ...s, problem: 'offline' }, c);
}

const NO_BACKUP_TEXT = 'The server has no backup yet.';

/**
 * For a connected phone the server has answered: 'No backup since Dec 27' once the last one is more than 2 days older than
 * `now`, and that there is none when the server names none (none reached the drive, or its note of it can't be true).
 */
export function backupNotice(backupAt: UtcMs | null, now: UtcMs, homeZone: IanaZone): string | null {
  if (backupAt === null) return NO_BACKUP_TEXT;
  return now - backupAt > BACKUP_OLD_MS ? `No backup since ${dayText(backupAt, homeZone)}` : null;
}

export const CONNECTED_TEXT = 'Connected to the home server.';
/** The words a refusal may carry (section 2): no other is ever shown. */
const REFUSED_CODES: readonly string[] = ['bad-record', 'too-big', 'full', 'newer-stored'];
const TABLE_WORD = { entries: ['entry', 'entries'], places: ['place', 'places'], sharedSettings: ['setting', 'settings'] } as const;
const count = (n: number): string => n.toLocaleString('en-US');

export interface SyncSettingsVm {
  canConnect: boolean;
  canDisconnect: boolean;
  /** The first one, when there is any, says how the phone stands with the server. */
  lines: string[];
}

export function syncSettingsVm(s: SyncStatus, c: Clock): SyncSettingsVm {
  const canConnect = !s.connected;
  const canDisconnect = s.connected || s.problem === 'other-server';
  if (!s.connected && s.problem === null) return { canConnect, canDisconnect, lines: [] };
  const lines: string[] = s.connected ? [CONNECTED_TEXT] : [];
  if (s.problem !== null) lines.push(headerLine(s, c)!);
  if (s.backupAt !== null) lines.push(`Last backup: ${dayText(s.backupAt, c.homeZone)}, ${clockLabel(s.backupAt, c.homeZone)}`);
  else if (s.connected && s.lastSyncAt !== null) lines.push(NO_BACKUP_TEXT); // said once the server has answered
  if (s.clockFastMs !== null) {
    lines.push(`This phone's clock is ${Math.round(Math.abs(s.clockFastMs) / MIN)} min ${s.clockFastMs > 0 ? 'fast' : 'slow'}.`);
  }
  const byCode = new Map<string, SyncStatus['refused']>();
  for (const r of s.refused) {
    const code = REFUSED_CODES.includes(r.code) ? r.code : '';
    byCode.set(code, [...(byCode.get(code) ?? []), r]);
  }
  for (const [code, list] of byCode) {
    const noun = list.every((r) => r.table === 'entries') ? TABLE_WORD.entries : (['record', 'records'] as const);
    lines.push(`${count(list.length)} ${noun[list.length === 1 ? 0 : 1]} can't be sent${code === '' ? '' : ` (${code})`}`);
  }
  if (s.damaged > 0) lines.push(`${count(s.damaged)} damaged ${s.damaged === 1 ? "record can't" : "records can't"} be read.`);
  for (const m of s.mismatch ?? []) {
    lines.push(`This phone has ${count(m.here)} ${TABLE_WORD[m.table][m.here === 1 ? 0 : 1]}, the server ${count(m.server)}.`);
  }
  return { canConnect, canDisconnect, lines };
}

export function connectResultText(result: 'bad-code' | 'device-in-use' | 'offline' | 'failed'): string {
  switch (result) {
    case 'bad-code':
      return "That code didn't work.";
    case 'device-in-use':
      return "The server already knows this phone's ID under the other name. If that is the other parent's phone, stop.";
    case 'offline':
      return "Couldn't reach the home server. Check the connection, then try again.";
    case 'failed':
      return "Connecting didn't work. Try again; a new code may be needed.";
  }
}

/** The way back from a wrong "Yes" below, offered to a phone that was never connected. */
export const NEW_ID_TEXT =
  'This phone can take a new ID instead. Every entry stays, and unsent ones are still sent. Then use a new code.';
export const NEW_ID_DONE_TEXT = 'This phone has a new ID. Enter a code to connect.';

export const SAME_PHONE_QUESTION = 'Was this backup made on this phone?';

/** Section 9, step 3: asked only before the phone was connected and while it has no entries of its own. */
export function samePhoneQuestion(f: { connected: boolean; ownEntries: number; exportedBy: Uuid | null; deviceId: Uuid }): string | null {
  return !f.connected && f.ownEntries === 0 && f.exportedBy !== null && f.exportedBy !== f.deviceId ? SAME_PHONE_QUESTION : null;
}

// ---- Notices (section 4.3) ----------------------------------------------------------------------

export interface NoticeContext extends Clock {
  deviceId: Uuid;
  names: ReadonlyMap<Uuid, string>;
  units: 'us' | 'metric';
}
export interface NoticeVm {
  text: Part[];
  lines: Part[][];
  buttons: { answer: NoticeAnswer; label: string }[];
}

/** Said with the Undo button after an answer. */
export const ANSWER_DONE: Record<NoticeAnswer, string> = {
  ok: 'Taken off the list.',
  keep: 'Kept as it is.',
  'use-other': 'Used the other version.',
  'bring-back': 'Brought back.',
};

/** After an Undo that found the entry changed: it was left, and the notice is listed again. */
export const NOTICE_LEFT_TEXT = 'The entry changed meanwhile and was left as it is. The notice is listed again.';

const ANSWER_LABEL: Record<NoticeAnswer, string> = { ok: 'OK', keep: 'Keep as it is', 'use-other': 'Use the other version', 'bring-back': 'Bring back' };
export const UNREADABLE_VERSION = "This version can't be read here.";
export const HIDDEN_DIFFERENCE = 'They differ in a detail that is not shown here.';

/** The entry as the app reads it, or null: a damaged one, or one of a newer app, is never worded from its values. */
function read(record: unknown): Entry | null {
  try {
    const rebuilt = rebuildRecord('entries', record);
    if (rebuilt === record) return null;
    // A version as it came over the wire, and the row here without its sync fields, have no `rev`.
    const entry = rebuilt as Entry;
    const whole = { ...entry, rev: entry.rev ?? null };
    return recordIssues('entries', whole).length === 0 ? whole : null;
  } catch {
    return null;
  }
}

/** One version of an entry: when, what, place and comment. Who logged it is the same for both, so it is left out. */
function versionParts(record: unknown, c: NoticeContext): Part[] {
  const e = read(record);
  if (!e) return [UNREADABLE_VERSION];
  const day: DayKey = dayKeyOf(c.now, c.homeZone);
  const row = rowVm(e, { day, homeZone: c.homeZone, now: c.now, deviceId: c.deviceId, names: c.names, units: c.units });
  const author = JSON.stringify(parentLabel(e.createdBy, c.deviceId, c.names));
  const parts: Part[] = [`${row.time} \u00b7 ${row.title}`];
  if (row.titleUser !== undefined) parts.push(' \u00b7 ', { user: row.titleUser });
  for (const d of row.details) if (JSON.stringify(d) !== author) parts.push(' \u00b7 ', d);
  if (row.comment !== null) parts.push(' \u00b7 \u201c', { user: row.comment }, '\u201d');
  if (e.deleted === 1) parts.push(' \u00b7 Deleted');
  return parts;
}

function textOf(n: SyncNotice, c: NoticeContext): Part[] {
  // A version the server did not take may come from one change only: the app does not know who changed what.
  if (n.type === 'changed') return ['The phones had different versions of this entry.'];
  if (n.type === 'repaired') return ["A damaged entry was replaced by the home server's copy."];
  if (n.type === 'setting') {
    if (!n.change) return ['A setting was changed by the first sync.'];
    const parts = settingChangeParts(n.change);
    // The import says what will happen; here it has happened.
    const label = parts.label.replace('will be added', 'were added').replace('will be removed', 'were removed');
    return ['Changed by the first sync: ', label, ...(parts.value === null ? [] : [{ user: parts.value }])];
  }
  const e = read(n.other);
  const lead = 'Deleted: '; // this phone may have deleted it itself
  if (e?.kind !== 'medicine') return [`${lead}a medicine entry that can't be read here`];
  return [lead, { user: e.details.medicineName }, ` \u00b7 ${doseText(e.details.dose)} \u00b7 ${whenText(e.start, c)}`];
}

export function noticeVm(n: SyncNotice, c: NoticeContext, current: Entry | null): NoticeVm {
  let lines: Part[][] = [];
  if (n.type === 'changed') {
    const here = versionParts(current, c);
    const other = versionParts(n.other, c);
    lines = [
      ['Here now: ', ...here],
      ['Other version: ', ...other],
      ...(JSON.stringify(here) === JSON.stringify(other) ? [[HIDDEN_DIFFERENCE]] : []),
    ];
  }
  return { text: textOf(n, c), lines, buttons: n.answers.map((answer) => ({ answer, label: ANSWER_LABEL[answer] })) };
}

/** Home's buttons with the notices counted beside D-12's questions (section 4.3). */
export function checkFlags(
  questions: Parameters<typeof homeFlags>[0] | Question[],
  older: OlderCounts,
  notices: readonly SyncNotice[],
): HomeFlags {
  const base = homeFlags(questions, older);
  if (notices.length === 0) return base;
  const olderAll = older.medicine + older.other;
  const total = questions.length + olderAll + notices.length;
  const deleted =
    questions.filter((q) => q.ask !== 'twice').length + Math.min(older.deleted, olderAll) + notices.filter((n) => n.type === 'deleted').length;
  const title = deleted === total ? deletedText(total) : `${total} ${total === 1 ? 'event' : 'events'} to check`;
  const asked = questions.filter((q) => q.a.entry.kind === 'medicine');
  const told = notices.filter((n) => n.medicine);
  const medicine = asked.some((q) => q.ask === 'twice')
    ? base.medicine
    : told.some((n) => n.type === 'deleted')
      ? 'Medicine: deleted entry to check'
      : asked.length > 0 || told.length === 0
        ? base.medicine
        : 'Medicine: entry to check';
  return { all: { title, second: null }, medicine };
}
