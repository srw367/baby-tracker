// Saving and picking files on the iPhone (design export-import 7). DOM glue: touches navigator and document only
// inside functions, so the module loads under Node. No fetch, no URL literal, no logging.

export type SaveResult = 'shared' | 'downloaded' | 'cancelled' | 'failed';

interface ShareNavigator {
  canShare?: (data: { files: File[] }) => boolean;
  share?: (data: { files: File[] }) => Promise<void>;
}

const isAbort = (e: unknown): boolean => typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError';

function download(file: File, name: string): SaveResult {
  try {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}

/**
 * Hands the file to the iPhone's share sheet, or downloads it. Must be called straight from a tap (iOS refuses the
 * share sheet after other async work). Never rejects.
 */
export async function saveFile(blob: Blob, name: string, opts: { preferDownload?: boolean } = {}): Promise<SaveResult> {
  let file: File;
  try {
    file = new File([blob], name, { type: blob.type });
  } catch {
    return 'failed';
  }
  const nav = (globalThis as { navigator?: ShareNavigator }).navigator;
  let canShare = false;
  try {
    canShare = opts.preferDownload !== true && typeof nav?.share === 'function' && nav.canShare?.({ files: [file] }) === true;
  } catch {
    canShare = false;
  }
  if (canShare) {
    try {
      await nav!.share!({ files: [file] });
      return 'shared';
    } catch (e) {
      return isAbort(e) ? 'cancelled' : 'failed';
    }
  }
  return download(file, name);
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
