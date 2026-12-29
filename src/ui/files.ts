// Saving and picking files on the phone (design export-import 7, 7.1). DOM glue: touches navigator and document only
// inside functions, so the module loads under Node. No fetch, no URL literal, no logging.

/** A failure carries only a whitelisted error name or our own code, never an error message (P-09, D-09.42). */
export type SaveResult = 'shared' | 'unavailable' | 'cancelled' | { failed: string };

export type SharePlatform = 'apple' | 'other';

/**
 * Chrome for Android refuses to share .json, so off Apple devices the backup is .txt (design 7.1, ADR 0055). There the
 * file is also downloaded instead of shared (ADR 0063).
 */
export const sharePlatform = (userAgent: string): SharePlatform => (/iPhone|iPad|iPod|Macintosh/.test(userAgent) ? 'apple' : 'other');

const SAFE_REASON = /^[A-Za-z-]{1,40}$/;
export const safeReason = (r: unknown): string => (typeof r === 'string' && SAFE_REASON.test(r) ? r : 'unknown');

interface ShareNavigator {
  canShare?: (data: { files: File[] }) => boolean;
  share?: (data: { files: File[] }) => Promise<void>;
}

const errorName = (e: unknown): string => safeReason(typeof e === 'object' && e !== null ? (e as { name?: unknown }).name : undefined);

const isAbort = (e: unknown): boolean => typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError';

/**
 * Apple devices: hands the file to the system chooser. Call straight from a tap to keep user activation.
 * A browser download cannot confirm a local destination, so it is not a fallback here.
 */
export async function saveFile(blob: Blob, name: string): Promise<SaveResult> {
  let file: File;
  try {
    file = new File([blob], name, { type: blob.type });
  } catch {
    return { failed: 'file-create-failed' };
  }
  const nav = (globalThis as { navigator?: ShareNavigator }).navigator;
  if (typeof nav?.share !== 'function') return 'unavailable';
  try {
    const can = nav.canShare?.({ files: [file] });
    if (can === false) return { failed: 'cannot-share-file-type' };
    if (can !== true) return 'unavailable';
  } catch {
    return 'unavailable';
  }
  try {
    await nav.share({ files: [file] });
    return 'shared';
  } catch (e) {
    return isAbort(e) ? 'cancelled' : { failed: errorName(e) };
  }
}

// A slow phone may still be reading the blob after the click, or asking the parent about the download.
const RELEASE_AFTER_MS = 5 * 60_000;

/**
 * Off Apple devices: a browser download under `name` (ADR 0063). Call straight from a tap. 'downloaded' means only that
 * it was started: no browser says whether the file was saved.
 */
export function downloadFile(blob: Blob, name: string): 'downloaded' | { failed: string } {
  try {
    const url = URL.createObjectURL(blob);
    setTimeout(() => URL.revokeObjectURL(url), RELEASE_AFTER_MS);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
    return 'downloaded';
  } catch (e) {
    return { failed: errorName(e) };
  }
}

/** Checks the size first and never reads a file that is empty or too big. Never rejects; no file text in a failure. */
export async function readPickedFile(
  file: File,
  maxBytes: number,
): Promise<{ ok: true; text: string; size: number } | { ok: false; reason: 'empty' | 'too-big' | 'read-failed' }> {
  try {
    const size = file.size;
    if (size === 0) return { ok: false, reason: 'empty' };
    if (size > maxBytes) return { ok: false, reason: 'too-big' };
    return { ok: true, text: await file.text(), size };
  } catch {
    return { ok: false, reason: 'read-failed' };
  }
}
