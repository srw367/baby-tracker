// #12 (docs/design/export-import.md 5.2 step 1, 7): src/ui/files.ts, readPickedFile(file, maxBytes) and saveFile.
// Cases D-09.19 (size checks before reading) and the Node side of D-09.30 (saveFile with stubbed navigator.share).
// D-09.55 (#85, design 7.1): sharePlatform(userAgent). The user-agent strings are generic, made up in the browsers' format.
// The module is DOM glue but must load under Node: it touches navigator and document only inside functions.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { readPickedFile, saveFile, sharePlatform } from '../../../src/ui/files';

/** A File-like object whose text() is a spy, so "not read" can be asserted. */
function fakeFile(size: number, body = '') {
  const text = vi.fn(async () => body);
  return { file: { size, text, name: 'ZZSENTINEL-<img src=x>.json', type: 'application/json' } as unknown as File, text };
}
const MAX = 25 * 1024 * 1024;

describe('D-09.19 readPickedFile checks the size first and never reads a refused file', () => {
  test('D-09.19 size 0 is empty and file.text is not called', async () => {
    const { file, text } = fakeFile(0);
    expect(await readPickedFile(file, MAX)).toEqual({ ok: false, reason: 'empty' });
    expect(text).not.toHaveBeenCalled();
  });

  test('D-09.19 size above the maximum is too-big and file.text is not called', async () => {
    const { file, text } = fakeFile(MAX + 1);
    expect(await readPickedFile(file, MAX)).toEqual({ ok: false, reason: 'too-big' });
    expect(text).not.toHaveBeenCalled();
  });

  test('D-09.19 exactly the maximum is read', async () => {
    const { file, text } = fakeFile(MAX, '{}');
    const res = await readPickedFile(file, MAX);
    expect(res).toEqual({ ok: true, text: '{}', size: MAX });
    expect(text).toHaveBeenCalledTimes(1);
  });

  test('D-09.19 a normal file gives its text and size', async () => {
    const { file } = fakeFile(1234, '{"a":1}');
    expect(await readPickedFile(file, MAX)).toEqual({ ok: true, text: '{"a":1}', size: 1234 });
  });

  test('D-09.19 a read that fails is read-failed (a value, not a rejection) and the picked file name is nowhere in it', async () => {
    const file = { size: 10, text: async () => Promise.reject(new Error('ZZSENTINEL disk gone')), name: 'ZZSENTINEL.json' } as unknown as File;
    const res = await readPickedFile(file, MAX);
    expect(res).toEqual({ ok: false, reason: 'read-failed' });
    expect(JSON.stringify(res)).not.toContain('ZZSENTINEL');
  });

  test('D-09.19 the injected maximum is used (a 3-byte limit refuses a 4-byte file)', async () => {
    expect(await readPickedFile(fakeFile(4).file, 3)).toEqual({ ok: false, reason: 'too-big' });
    expect((await readPickedFile(fakeFile(3, 'abc').file, 3)).ok).toBe(true);
  });
});

describe('D-09.30 saveFile (Node side: the share sheet is stubbed on navigator)', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  afterEach(() => {
    vi.unstubAllGlobals();
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete (globalThis as { navigator?: unknown }).navigator;
  });
  const setNavigator = (nav: unknown) => Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
  const blob = () => new Blob(['{"x":1}'], { type: 'application/json' });

  test('D-09.30 canShare + share resolved: "shared", with a File of the right name and type', async () => {
    const share = vi.fn(async (_data: { files: File[] }) => {});
    setNavigator({ canShare: () => true, share });
    expect(await saveFile(blob(), 'baby-tracker-2026-12-10-0930.json')).toBe('shared');
    const files = share.mock.calls[0]![0].files;
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe('baby-tracker-2026-12-10-0930.json');
    expect(files[0]!.type).toBe('application/json');
    expect(await files[0]!.text()).toBe('{"x":1}');
  });

  test('D-09.30 share rejecting with AbortError (the parent closed the sheet): "cancelled"', async () => {
    setNavigator({ canShare: () => true, share: async () => Promise.reject(new DOMException('x', 'AbortError')) });
    expect(await saveFile(blob(), 'a.json')).toBe('cancelled');
  });

  test('D-09.42 share rejecting with NotAllowedError: failed with that error name', async () => {
    setNavigator({ canShare: () => true, share: async () => Promise.reject(new DOMException('x', 'NotAllowedError')) });
    expect(await saveFile(blob(), 'a.json')).toEqual({ failed: 'NotAllowedError' });
  });

  test.each(['InvalidStateError', 'DataError'])('D-09.42 share rejecting with %s: failed with that name', async (name) => {
    setNavigator({ canShare: () => true, share: async () => Promise.reject(new DOMException('x', name)) });
    expect(await saveFile(blob(), 'a.json')).toEqual({ failed: name });
  });

  test('D-09.42 a TypeError from share is named TypeError', async () => {
    setNavigator({ canShare: () => true, share: async () => Promise.reject(new TypeError('x')) });
    expect(await saveFile(blob(), 'a.json')).toEqual({ failed: 'TypeError' });
  });

  test('D-09.42 canShare false: failed with cannot-share-file-type and share is never called', async () => {
    const share = vi.fn();
    setNavigator({ canShare: () => false, share });
    expect(await saveFile(blob(), 'a.json')).toEqual({ failed: 'cannot-share-file-type' });
    expect(share).not.toHaveBeenCalled();
  });

  test.each([
    ['odd characters', 'Bad<img src=x>\n/C:/Users/me'],
    ['too long', 'A'.repeat(41)],
    ['empty', ''],
  ])('D-09.42 P-09 an error name with %s becomes unknown and the message is never in the result', async (_l, name) => {
    const err = Object.assign(new Error('ZZSENTINEL /private/path'), { name });
    setNavigator({ canShare: () => true, share: async () => Promise.reject(err) });
    const res = await saveFile(blob(), 'a.json');
    expect(res).toEqual({ failed: 'unknown' });
    expect(JSON.stringify(res)).not.toContain('ZZSENTINEL');
  });

  test('D-09.42 a rejection that is not an object is unknown', async () => {
    setNavigator({ canShare: () => true, share: async () => Promise.reject('ZZSENTINEL') });
    expect(await saveFile(blob(), 'a.json')).toEqual({ failed: 'unknown' });
  });

  test.each(['application/json', 'text/csv'])('D-09 P-09 canShare false for %s never attempts a browser download', async (type) => {
    const share = vi.fn();
    const createElement = vi.fn(() => { throw new Error('Unexpected browser download attempt'); });
    vi.stubGlobal('document', { createElement });
    setNavigator({ canShare: () => false, share });
    const result = await saveFile(new Blob(['synthetic file'], { type }), type === 'text/csv' ? 'a.csv' : 'a.json');
    expect(result).toEqual({ failed: 'cannot-share-file-type' });
    expect(share).not.toHaveBeenCalled();
    expect(createElement).not.toHaveBeenCalled();
  });
});

describe('D-09.55 sharePlatform: only Apple devices are "apple" (#85)', () => {
  const WEBKIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const BLINK = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0';
  test.each([
    ['iPhone Safari', `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${WEBKIT} Version/18.0 Mobile/15E148 Safari/604.1`],
    ['iPhone Chrome (CriOS)', `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${WEBKIT} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`],
    ['iPad', `Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) ${WEBKIT} Version/18.0 Mobile/15E148 Safari/604.1`],
    ['iPod', `Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X) ${WEBKIT} Version/15.0 Mobile/15E148 Safari/604.1`],
    ['Safari in desktop mode (Macintosh)', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/18.0 Safari/605.1.15`],
  ])('D-09.55 %s is apple', (_n, ua) => {
    expect(sharePlatform(ua)).toBe('apple');
  });

  test.each([
    ['Chrome on Android', `Mozilla/5.0 (Linux; Android 10; K) ${BLINK} Mobile Safari/537.36`],
    ['Android desktop-site mode', `Mozilla/5.0 (X11; Linux x86_64) ${BLINK} Safari/537.36`],
    ['Windows', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${BLINK} Safari/537.36`],
    ['an unknown string', 'SomethingElse/1.0'],
    ['an empty string', ''],
  ])('D-09.55 %s is other', (_n, ua) => {
    expect(sharePlatform(ua)).toBe('other');
  });
});
