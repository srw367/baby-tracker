// Pure view-model of the import screen (design export-import 8.2, 8.3): the states and every text the screen shows.
// Only app text and numbers come out of here. A value from a file (a zone, a place name) is returned as data for the
// screen to put in a <bdi> text node; nothing from a record that failed a check is ever returned.
import { doseText } from '../../domain/care-measurements';
import type { IanaZone, UtcMs, Uuid } from '../../domain/types';
import type { CheckedFile, RecordProblem, Refusal, RefusalReason } from '../../io/envelope';
import type { ImportPlan, ImportSummary, SettingChange } from '../../io/merge';
import { careDateTimeText } from './care-time-vm';
import { parentLabel } from './timeline-vm';

export type ImportState =
  | { kind: 'pick' }
  | { kind: 'checking' }
  | { kind: 'refused'; refusal: Refusal; failedWrite: boolean }
  | { kind: 'phone-read-failed' } // the file is fine: this phone's own names or zone could not be read
  | { kind: 'summary'; checked: CheckedFile; plan: ImportPlan; size: number }
  | { kind: 'confirm-delete'; checked: CheckedFile; plan: ImportPlan; size: number }
  | { kind: 'importing' }
  | { kind: 'done'; summary: ImportSummary; updated: number };

export const TEXT = {
  intro: 'Pick a backup file made by this app. Its name ends in .json or .txt. Nothing changes until you confirm.',
  checking: 'Checking the file… Nothing is changed yet.',
  importing: 'Importing…',
  cantImport: "This file can't be imported.",
  nothingChanged: 'Nothing was changed.',
  nothingImported: 'Nothing was imported.',
  already: 'Everything in this file is already on this phone.',
  cantUndo: "This can't be undone.",
  phoneReadFailed: "Couldn't read this phone's data. Nothing was changed. Try again.",
  fromThisPhone: 'Backup from this phone',
  fromOtherPhone: 'Backup from another phone',
  settingsWillChange: 'Settings that will change:',
} as const;

/** Reason texts of design 8.2. The future-time wording depends on the problems (decision 144, PM). */
export function reasonText(reason: RefusalReason, problems: RecordProblem[] = []): string {
  switch (reason) {
    case 'empty':
      return 'The file is empty.';
    case 'too-big':
      return "The file is larger than 25 MB. This app can't import it.";
    case 'not-json':
    case 'not-export':
      return "This isn't a backup file from this app.";
    case 'test-file':
      return 'This file is from the test copy of the app.';
    case 'newer':
      return 'This file was made by a newer version of the app. Update the app (close and reopen it), then try again.';
    case 'read-failed':
    case 'bad-version':
    case 'bad-envelope':
      return 'The file is damaged.';
    case 'too-many-records':
    case 'storage-limit':
      return 'The file has more records than this app can keep on the phone.';
    case 'over-budget':
      return 'This would use more storage than the app allows on the phone.';
    case 'bad-records':
      if (problems.some((p) => p.code === 'identity-conflict')) return 'A record in this backup conflicts with an existing record. Nothing was imported.';
      // A time later than the latest the app accepts is a clock or date problem, not a damaged record.
      return problems.some((p) => p.code === 'too-late')
        ? "Some entries have times in the future. Check the phone's date and time."
        : "Some records in the file can't be read.";
    case 'future-time':
      return 'Some times in the file are too far in the future.';
    case 'running-conflict':
      return 'A timer is running. Stop it on this phone, then check the file again.';
    case 'changed':
      return 'Your data changed while you were looking. Nothing was imported. Check the file again.';
    case 'write-failed':
      return "Couldn't save the import. Nothing was imported. Try again.";
  }
}

const TABLE_LABEL = { entries: 'Entry', places: 'Place', sharedSettings: 'Setting' } as const;
const KIND_LABEL = { diaper: 'Diaper', feed: 'Feed', sleep: 'Sleep', solids: 'Solids', medicine: 'Medicine', temperature: 'Temperature', growth: 'Growth', outing: 'Outing' } as const;
const SUMMARY_KINDS = [ ['feed', 'Feeds'], ['sleep', 'Sleep'], ['diaper', 'Diapers'], ['solids', 'Solids'], ['medicine', 'Medicine'], ['temperature', 'Temperature'], ['outing', 'Outings'], ['growth', 'Growth'] ] as const;
/** Fixed field labels (letters and spaces only). A field that is not here gets no label. */
const FIELD_LABEL: Record<string, string> = {
  start: 'start time',
  end: 'end time',
  createdAt: 'created time',
  updatedAt: 'changed time',
  startZone: 'time zone',
  endZone: 'time zone',
  kind: 'kind',
  details: 'details',
  'details.segments': 'sides',
  location: 'location',
  comment: 'comment',
  name: 'name',
  value: 'value',
  key: 'setting',
  deleted: 'deleted flag',
  running: 'timer',
  id: 'id',
  rev: 'revision',
  schemaVersion: 'version',
};

export interface ProblemParts {
  table: string;
  number: string;
  kind: string | null;
  field: string | null;
}

/** The parts of one problem row, from the problem's app values only. */
export function problemParts(p: RecordProblem): ProblemParts {
  const base = p.field.replace(/\[\d+\]/g, '');
  const label = FIELD_LABEL[base] ?? (base.startsWith('details.segments') ? 'sides' : base.startsWith('details') ? 'details' : base.startsWith('location') ? 'location' : null);
  return {
    table: TABLE_LABEL[p.table],
    number: String(p.index + 1),
    kind: p.kind === null ? null : KIND_LABEL[p.kind],
    field: label,
  };
}

/** 'Problems (first 50 of 73):' or 'Problems:'. */
export function problemsHeading(shown: number, total: number): string {
  return total > shown ? `Problems (first ${shown} of ${total}):` : 'Problems:';
}

export interface SummaryRow {
  label: string;
  cells: [number, number, number, number]; // new, updated, here (unchanged), kept (skipped)
}

export function summaryRows(s: ImportSummary): SummaryRow[] {
  const row = (label: string, c: { new: number; updated: number; unchanged: number; skipped: number }): SummaryRow => ({
    label,
    cells: [c.new, c.updated, c.unchanged, c.skipped],
  });
  return [...SUMMARY_KINDS.flatMap(([kind, label]) => {
    const counts = s.entries[kind];
    return counts ? [row(label, counts)] : [];
  }), row('Places', s.places), row('Settings', s.settings)];
}

/** Updates that are neither a seeded default replaced nor a deletion: repairs of damaged records on this phone. */
export function otherUpdates(plan: ImportPlan): number {
  return plan.outcomes.filter((o) => o.outcome === 'updated' && o.reason !== 'seed' && o.reason !== 'tombstone').length;
}

/** Whether the phone's own records (other than untouched defaults) are changed: then "Export this phone first" shows. */
export function offerExportFirst(plan: ImportPlan): boolean {
  return plan.outcomes.some((o) => o.outcome === 'updated' && o.reason !== 'seed');
}

export function totalNew(s: ImportSummary): number {
  const k = Object.values(s.entries).reduce((n, c) => n + c.new, 0);
  return k + s.places.new + s.settings.new;
}

/** 'Import 1 new, delete 2': says what the button does. */
export function importLabel(plan: ImportPlan): string {
  const s = plan.summary;
  const parts: string[] = [];
  const n = totalNew(s);
  const upd = otherUpdates(plan);
  if (n === 0 && s.willDelete.total === 0 && upd === 0) return 'Import settings'; // only defaults change
  parts.push(`${n} new`); // said even when 0, as the result line does
  if (s.willDelete.total > 0) parts.push(`delete ${s.willDelete.total}`);
  if (upd > 0) parts.push(`update ${upd}`);
  return `Import ${parts.join(', ')}`;
}

/** 'Imported: 1 new, 2 deleted.' */
export function doneText(plan: ImportSummary, updated: number): string {
  const parts = [`${totalNew(plan)} new`];
  if (plan.willDelete.total > 0) parts.push(`${plan.willDelete.total} deleted`);
  if (updated > 0) parts.push(`${updated} updated`);
  return `Imported: ${parts.join(', ')}.`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** 'Feeds 1 · Sleep 1' for the records that will be deleted. */
export function deletionBreakdown(s: ImportSummary): string {
  const w = s.willDelete;
  const parts: string[] = [];
  for (const [kind, label] of SUMMARY_KINDS) {
    const count = w.entries[kind] ?? 0;
    if (count > 0) parts.push(`${label} ${count}`);
  }
  if (w.places > 0) parts.push(`Places ${w.places}`);
  return parts.join(' · ');
}

const noun = (s: ImportSummary) => (s.willDelete.places === 0 ? (s.willDelete.total === 1 ? 'entry' : 'entries') : s.willDelete.total === 1 ? 'record' : 'records');

export const deletionWarning = (s: ImportSummary): string =>
  `${s.willDelete.total} ${noun(s)} on this phone will be deleted, as in the file:`;
export const deletionQuestion = (s: ImportSummary): string => `Delete ${s.willDelete.total} ${noun(s)} on this phone?`;

/** What this phone knows, for the lines that name a medicine entry. */
export interface PhoneContext {
  homeZone: IanaZone;
  phoneZone: IanaZone;
  now: UtcMs;
  deviceId: Uuid;
  names: ReadonlyMap<Uuid, string>;
}

export const DELETED_MEDICINE_SHOWN_MAX = 50;

export interface DeletedMedicineLine {
  id: Uuid;
  name: string; // user text: a <bdi>
  dose: string;
  when: string;
  who: string | { user: string }; // { user } = a parent name: a <bdi>
}

/** One line for each medicine entry the import deletes, at most 50, in the summary's order (newest first). */
export function deletedMedicineLines(s: ImportSummary, c: PhoneContext): DeletedMedicineLine[] {
  return s.deletedMedicine.slice(0, DELETED_MEDICINE_SHOWN_MAX).map((e) => ({
    id: e.id,
    name: e.details.medicineName,
    dose: doseText(e.details.dose),
    // As on the medicine form: the year when not this one, zone labels, and the local time for another zone (D-11).
    when: careDateTimeText(e, c.homeZone, c.now, c.phoneZone),
    who: parentLabel(e.createdBy, c.deviceId, c.names),
  }));
}

export function moreDeletedMedicineText(s: ImportSummary): string | null {
  const more = s.deletedMedicine.length - DELETED_MEDICINE_SHOWN_MAX;
  return more > 0 ? `and ${plural(more, 'more medicine entry', 'more medicine entries')}` : null;
}

export const deletedInFileText = (s: ImportSummary): string | null =>
  s.newDeleted > 0 ? `The file has ${plural(s.newDeleted, 'deleted entry', 'deleted entries')}; they stay deleted.` : null;

export const keptLocalText = (s: ImportSummary): string | null =>
  s.keptLocal > 0 ? `${plural(s.keptLocal, 'record differs', 'records differ')} on this phone; this phone's copy is kept.` : null;

export const unreadableInFileText = (s: ImportSummary): string | null =>
  s.unreadableInFile > 0 ? `${plural(s.unreadableInFile, 'record in the file was', 'records in the file were')} marked unreadable by the phone that made it. ${s.unreadableInFile === 1 ? 'It is' : 'They are'} not imported.` : null;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'Mar 4, 2026' from a checked 'YYYY-MM-DD', read as text: a time zone must never move a birth date. */
function dateText(day: string): string {
  const [year, month, date] = day.split('-');
  return `${MONTHS[Number(month) - 1]} ${Number(date)}, ${year}`;
}

/** One line of "Settings that will change": the app label and the validated value (shown in a <bdi>), or text only. */
export function settingChangeParts(c: SettingChange): { label: string; value: string | null } {
  switch (c.what) {
    case 'homeZone':
      return { label: 'Home time zone → ', value: c.to };
    case 'homeName':
      return { label: 'Home is renamed → ', value: c.to };
    case 'tempLocation':
      return c.to === null ? { label: 'Temporary default place → none', value: null } : { label: 'Temporary default place → ', value: c.to };
    case 'baby':
      if (c.to === null) return { label: "Baby's birth date and sex that can't be read will be removed", value: null };
      return { label: "Baby's birth date and sex will be added: ", value: `${dateText(c.to.birthDate)}, ${c.to.sex}` };
    case 'parentNames':
      return { label: `${plural(c.count, 'parent name is', 'parent names are')} added`, value: null };
    case 'pairAnswers':
      return { label: `${plural(c.count, 'answer about an event logged twice is', 'answers about events logged twice are')} added`, value: null };
  }
}
