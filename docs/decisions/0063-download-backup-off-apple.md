# 0063. Off Apple devices the backup is downloaded, not shared

- Date: 2026-12-28
- Status: accepted (PO decision of 2026-12-28, #222)
- Requirements: D-09, D-07, P-01, P-09

## Context

On the Android phone the share sheet offers no way to save a backup on the phone
itself (#222). ADR 0055 rested on the sheet offering one. Without it the only
choices send the file to another app.

Decision 248 removed the download because the app cannot tell where a download
lands. ADR 0040 and 0055 kept it that way.

## Options

1. **Download the file.** It stays on the phone, in the Download folder, for any
   file type. The app cannot tell whether it was saved, and a cloud app that
   backs up that folder may upload it.
2. **Share it as another type.** The share sheet lists the apps that take a
   type. No type makes it offer saving on the phone, and Chrome for Android
   shares only listed types (ADR 0055).
3. **Transfer to a server**, the home Pi. No server exists until Phase 2 (#76).

## Decision

Option 1, approved by the PO. This reverses decision 248 and amends ADR 0040 and
0055 for non-Apple devices only. Apple devices are unchanged: share sheet, no
download.

`sharePlatform` stays the only platform check. For `other`, "Save file" makes an
object URL for the prepared blob, clicks a temporary link with `download` inside
the tap, removes the link and releases the URL 5 minutes later. JSON and CSV
alike. There is no share sheet and no second route. The names, the `.txt`
ending, the content and the import are unchanged.

The texts say before saving that the file goes to the Download folder and that a
cloud app which backs up that folder may upload it, and after saving that the
app cannot tell whether it was saved. A download that cannot be started shows a
failure with a safe code. `lastExportAt` moves for a JSON download that was
started, as after a share.

## Consequences

- The Android phone can keep a backup on itself with no network.
- The file stays in the Download folder until a parent deletes it. Other apps
  with file access can read it.
- A download the browser refuses or drops after the click cannot be seen. The
  parent checks the folder, and for JSON uses Import a backup.
- Every device that is not Apple downloads, desktop browsers included.
- An Android browser whose desktop mode claims to be a Mac still gets the share
  sheet and `.json` (ADR 0055).
