// Saving and picking files on the iPhone (design export-import 7). DOM glue: touches navigator and document only
// inside functions, so the module loads under Node. No fetch, no URL literal, no logging.

export type SaveResult = 'shared' | 'unavailable' | 'cancelled' | 'failed';

interface ShareNavigator {
  canShare?: (data: { files: File[] }) => boolean;
  share?: (data: { files: File[] }) => Promise<void>;
}

const isAbort = (e: unknown): boolean => typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError';

/**
 * Hands the file to the system chooser. Call straight from a tap to keep user activation.
 * A browser download cannot confirm a local destination, so it is not a fallback.
 */
export async function saveFile(blob: Blob, name: string): Promise<SaveResult> {
  let file: File;
  try {
    file = new File([blob], name, { type: blob.type });
  } catch {
    return 'failed';
  }
  const nav = (globalThis as { navigator?: ShareNavigator }).navigator;
  if (typeof nav?.share !== 'function') return 'unavailable';
  try {
    if (nav.canShare?.({ files: [file] }) !== true) return 'unavailable';
  } catch {
    return 'unavailable';
  }
  try {
    await nav.share({ files: [file] });
    return 'shared';
  } catch (e) {
    return isAbort(e) ? 'cancelled' : 'failed';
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
