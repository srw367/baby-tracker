# 0055. The JSON backup is shared as .txt except on Apple devices

- Date: 2026-12-23
- Status: accepted
- Requirements: D-09, D-07, P-01, P-09
- Amended by 0063: off Apple devices the file is downloaded, not shared

## Context

On the Android phone, sharing the JSON backup fails with `NotAllowedError`, so
its entries have no backup that can be restored (#85, Sev 2).

Chrome for Android's share service allows only listed file types. `.json` and
`application/json` are not on the list; `.txt` with `text/plain` and `.csv`
with `text/csv` are. `navigator.canShare()` returns true anyway, so the app
cannot ask first. On the phone the CSV export shares normally, and the share
sheet offers saving on the phone itself.

There is no download fallback (decision 248, ADR 0040).

## Options

1. **`.txt` on Android only, found by "Android" in the user agent.** iPhone
   unchanged. Fails in Chrome's desktop-site mode, where the user agent says
   Linux and not Android.
2. **`.txt` everywhere except Apple devices.** iPhone unchanged. Desktop-site
   mode on Android and unknown browsers also get the file type that works. Still
   reads the user agent, but a wrong guess towards `.txt` does no harm.
3. **`.txt` everywhere.** No platform check for the file. But it changes the
   iPhone backup that already works and has been checked on the phone, for no
   gain there, and the wording still needs a platform check.
4. **Try `.json`, then `.txt` after `NotAllowedError`.** No platform check. But
   Chromium uses up the tap on every `share()` call, failed ones included, so a
   second call needs a second tap. The parent would see a failure on every
   backup. `NotAllowedError` also has other causes, so it is not a clear signal.
5. **Download the file.** Works for any type, but the app cannot tell where a
   download lands. The PO removed it (decision 248).

## Decision

Option 2. The content is byte-for-byte the same JSON; only the name's ending
and the type change. `sharePlatform(userAgent)` returns `apple` for a user agent
with `iPhone`, `iPad`, `iPod` or `Macintosh` (an iPad and an iPhone in desktop
mode say Macintosh), and `other` for everything else, an empty one included.

The same value picks the wording: On My iPhone for `apple`; for `other`, words
that hold for a share sheet that differs by phone. Import accepts both endings
on every phone and judges a file by its content only.

A failed share gets no automatic retry. The message stays as it is.

## Consequences

- The Android phone gets a restorable backup, and each phone can import the
  other's file.
- The app reads the user agent for the first time. It is used only for this
  file ending and these texts, and is never stored, shown or sent.
- An Android browser whose desktop mode claims to be a Mac still gets `.json`
  and today's failure message. Turning desktop mode off fixes it.
- `baby-tracker-*.txt` must be ignored by git, like the `.json` name.
- After a share on Android the app knows only that an app took the file. The
  text says so and asks the parent to check the file.
- If Chrome drops `.txt` from its list, or adds `.json`, revisit this. A safer
  transfer route is still #76.
