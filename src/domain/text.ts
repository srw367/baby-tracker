// Text normalisation for place names and comments (design entry-logging-ui 3.2). Pure.
// Names are one visible line; comments keep LF and tab. Both are stored NFC with no
// control, bidi or lone-surrogate characters, so they are safe in the UI and in a CSV.
// No literal invisible characters in the source: classes and \u escapes only.

const ZWJ = 0x200d; // zero-width joiner, kept in names (emoji sequences)

// Bidi controls: ALM (U+061C), LRM, RLM, LRE..RLO (U+202A-U+202E), LRI..PDI (U+2066-U+2069).
const BIDI_CODES = new Set([0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]);

/** Lone UTF-16 surrogates become U+FFFD. Hand-written: no reliance on String.prototype.toWellFormed. */
export function wellFormed(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += s[i]! + s[i + 1]!;
        i++;
      } else {
        out += String.fromCharCode(0xfffd);
      }
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      out += String.fromCharCode(0xfffd);
    } else {
      out += s[i]!;
    }
  }
  return out;
}

/** What is stored as a place name (also LocationRef.name). */
export function normalizePlaceName(raw: string): string {
  const s = wellFormed(raw)
    .normalize('NFC')
    // controls and line/paragraph separators become a space; format characters go (except ZWJ)
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\p{Cf}/gu, (c) => (c.codePointAt(0) === ZWJ ? c : ''))
    .replace(/\s+/gu, ' ')
    .trim();
  // Removing characters can leave a sequence that is no longer NFC; compose again so the result is stable.
  return s.normalize('NFC');
}

/** The stored form of a solids food name: the same rules as a place name (#33). */
export const normalizeFoodName = normalizePlaceName;

/** True when `s` has at least one character a person can see. */
export function hasVisibleChar(s: string): boolean {
  // Blank-looking characters, written as escapes: U+3164, U+115F, U+1160 and U+FFA0 (Hangul fillers) and U+2800 (blank braille).
  return /[^\p{White_Space}\p{Cc}\p{Cf}\p{M}\u3164\u115F\u1160\uFFA0\u2800]/u.test(s);
}

/** What is stored as a comment. */
export function normalizeComment(raw: string): string {
  const s = wellFormed(raw)
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, (c) => (c === '\n' || c === '\t' ? c : ''))
    .replace(/\p{Cf}/gu, (c) => {
      const code = c.codePointAt(0)!;
      // tag characters (U+E0000 block) can hide text, so they go too
      return BIDI_CODES.has(code) || (code >= 0xe0000 && code <= 0xe007f) ? '' : c;
    })
    .trim();
  return s.normalize('NFC');
}
