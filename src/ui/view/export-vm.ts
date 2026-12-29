// Pure view-model of the export panel (design export-import 8.1): builds the file, checks it, words the lines.
// No DOM here. The screen only shows what these functions return.
import type { IanaZone, UtcMs, Uuid } from '../../domain/types';
import type { ExportCounts, Snapshot } from '../../io/envelope';
import { buildCsv } from '../../io/export-csv';
import { buildExport } from '../../io/export-json';
import { exportFileName } from '../../io/file-names';
import { checkImportText } from '../../io/import-check';
import { formatClock, formatInZone } from '../../time/format';
import { safeReason } from '../files';
import type { SharePlatform } from '../files';

export type ExportKind = 'json' | 'csv';

export interface PreparedExport {
  kind: ExportKind;
  name: string;
  blob: Blob;
  size: number;
  counts: ExportCounts;
  /** The time the file was made: stored as lastExportAt when a JSON save succeeds. */
  madeAt: UtcMs;
}

export const TEXT = {
  preparing: 'Preparing the file…',
  csvNote: 'Deleted entries are only in the JSON backup.',
  notSaved: 'Not saved.',
  makeFailed: "Couldn't make the file. Nothing was saved.",
  shareUnavailable: 'Local file sharing is unavailable on this device. Nothing was saved.',
  futureEntries: "Some entries have times in the future. Check the phone's date and time.",
  notExported: 'Not exported yet',
} as const;

/** "Couldn't open the share sheet (NotAllowedError)." Only an error name or our own code is shown, never a message (D-09.42). */
export const shareFailedText = (reason: string): string => `Couldn't open the share sheet (${safeReason(reason)}).`;

/** "Couldn't start the download (SecurityError). Nothing was saved." The same rule for the code as above. */
export const downloadFailedText = (reason: string): string => `Couldn't start the download (${safeReason(reason)}). Nothing was saved.`;

// Off Apple devices the file is downloaded, and nothing says where it ended up (design 7.1, ADR 0063).
export const hintText = (platform: SharePlatform): string =>
  platform === 'apple'
    ? 'In the share sheet choose Save to Files, then On My iPhone. Avoid iCloud Drive, Mail and Messages.'
    : "Save file puts the file in this phone's Download folder. A cloud app that backs up that folder may upload it.";

export const jsonNoteText = (platform: SharePlatform): string =>
  platform === 'apple'
    ? 'This private backup contains the full care records.'
    : 'This private backup contains the full care records. On this phone the file name ends in .txt.';

export function savedText(platform: SharePlatform, kind: ExportKind): string {
  if (platform === 'apple') return 'Saved. Verify the file under On My iPhone. Check the file with Import a backup.';
  return kind === 'json'
    ? "The app can't tell whether the file was saved. Look in the Download folder (My Files or Files), then check it with Import a backup."
    : "The app can't tell whether the file was saved. Look in the Download folder (My Files or Files).";
}

/** Every entry kind. A kind missing here makes the self-check refuse a good file (#51: solids was left out). */
const sum = (c: ExportCounts) => Object.values(c.entries).reduce((total, count) => total + count, 0);

/** '812 bytes', '1.3 KB', '2.1 MB'. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** 'Jan 15, 10:00 PM' in the given zone. */
export function formatDateTime(at: UtcMs, zone: IanaZone): string {
  const day = formatInZone(at, zone, { month: 'short', day: 'numeric' }, 'en-US');
  return `${day}, ${formatClock(at, zone)}`;
}

export const lastExportedText = (at: UtcMs | null, zone: IanaZone): string =>
  at === null ? TEXT.notExported : `Last exported: ${formatDateTime(at, zone)}`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** '1.3 KB · 2 entries (1 deleted) · 1 place · 2 settings'. The CSV has live entries only. */
export function detailLine(p: PreparedExport): string {
  const c = p.counts;
  if (p.kind === 'csv') return `${formatSize(p.size)} · ${plural(sum(c) - c.deleted, 'entry', 'entries')}`;
  const entries = plural(sum(c), 'entry', 'entries') + (c.deleted > 0 ? ` (${c.deleted} deleted)` : '');
  return [formatSize(p.size), entries, plural(c.places, 'place', 'places'), plural(c.settings, 'setting', 'settings')].join(' · ');
}

/** Warnings about records kept out of the readable part. A clock problem is named as one, not as a read error. */
export function unreadableWarnings(c: ExportCounts): string[] {
  const out: string[] = [];
  if (c.futureTime > 0) out.push(TEXT.futureEntries);
  const other = c.unreadable - c.futureTime;
  if (other > 0) {
    out.push(
      `${plural(other, 'record', 'records')} couldn't be read. ${other === 1 ? 'It is' : 'They are'} kept in the JSON backup under "unreadable" and not in the spreadsheet.`,
    );
  }
  return out;
}

/**
 * Builds and checks the file. `ok: false` when it cannot be made or fails its own check: nothing is offered then.
 * `reason` is a fixed code made of app words only (never text from a record), e.g. 'self-check:count-mismatch:entries'.
 */
export function prepareExport(
  kind: ExportKind,
  snapshot: Snapshot,
  env: { now: UtcMs; deviceId: Uuid; homeZone: IanaZone; appVersion: string; platform: SharePlatform },
): { ok: true; prepared: PreparedExport } | { ok: false; reason: string } {
  try {
    // The JSON backup is the same text everywhere; only its ending and type differ by platform (design 7.1).
    const asText = kind === 'json' && env.platform === 'other';
    const name = exportFileName(env.now, env.homeZone, asText ? 'txt' : kind);
    if (kind === 'csv') {
      const { text, counts } = buildCsv(snapshot, { homeZone: env.homeZone, now: env.now });
      const blob = new Blob([text], { type: 'text/csv' });
      return { ok: true, prepared: { kind, name, blob, size: blob.size, counts, madeAt: env.now } };
    }
    const { file, counts } = buildExport(snapshot, { now: env.now, deviceId: env.deviceId, appVersion: env.appVersion });
    const text = JSON.stringify(file);
    // The self-check: the text must pass the importer's own check with the same counts (D-09.13).
    const check = checkImportText(text, { limits: 'none' });
    if (!check.ok) return { ok: false, reason: `self-check:refused:${check.refusal.reason}` };
    const c = check.checked;
    if (c.entries.length !== sum(counts)) return { ok: false, reason: 'self-check:count-mismatch:entries' };
    if (c.places.length !== counts.places) return { ok: false, reason: 'self-check:count-mismatch:places' };
    if (c.sharedSettings.length !== counts.settings) return { ok: false, reason: 'self-check:count-mismatch:settings' };
    if (c.unreadableInFile !== counts.unreadable) return { ok: false, reason: 'self-check:count-mismatch:unreadable' };
    const blob = new Blob([text], { type: asText ? 'text/plain' : 'application/json' });
    return { ok: true, prepared: { kind, name, blob, size: blob.size, counts, madeAt: env.now } };
  } catch {
    return { ok: false, reason: 'build-threw' };
  }
}
