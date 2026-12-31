# Old paper logs into the app

`convert.py` turns a table you type from the paper logs into a backup file that the app imports.
It needs Python 3.13 and nothing goes over the network.

**Keep your real table and every file the script makes, outside the repository folder.** The repository is
public. You need the last file you imported to correct or undo an import.

## Steps

1. Copy `sample.csv` to a folder outside the repository and type your table into the copy, in Excel
   or any editor. Never type into `sample.csv` itself: it is published with the code. Replace its
   made-up rows with yours and save as **CSV UTF-8**.
2. Run it, with the path to your table:

       py -3 convert.py C:\somewhere\else\logs.csv

   The backup is written next to the table as `baby-tracker-paper-logs.json` (the name follows your
   table's). Use `-o` for another place. An existing file is only replaced with `--force`.
3. Move that file to the phone (AirDrop or the Files app).
4. In the app: **Settings > Import a backup**, pick the file, check the counts, then import.

## The table

The first line names the columns, in any order.

| Column | What to write |
| --- | --- |
| Date | `12/3/2026`, `12/3/26` or `2026-12-03` (month first) |
| Time | `1:05 PM`, `1:05pm` or `13:05` |
| End | when the sleep ended (nap and night only). Earlier than Time means the next day |
| What | `wet`, `dirty`, `both` (diapers), `bottle`, `breast`, `nap`, `night` |
| Side | breast only: `left`, `right` or `both` (`L`, `R`, `B`) |
| Amount (oz) | bottle only: 0.5 to 32 |
| Milk | bottle only: `breast milk` or `formula` |
| Place | where it was. Empty means Home, and so does `home` in any capitals. 1 to 80 characters |
| Comment | anything |

Leave a cell empty when it does not apply. The Place column can be left out altogether: then everything is
at Home. A place you type is shown in the app as written; it is not added to the app's list of places.

The script prints how many entries it has for each place. Read that list: a slip in a name shows there.
Capitals or spaces that differ also give a warning.

Date is the day it really happened. **After midnight, write the next day's date**, for every row, not
only night sleeps. Type the rows in the order they happened: a row that starts earlier than the row
above it gets a warning.

## Problems and warnings

The script checks every row first and lists each problem with its line number and what to write
instead. **Nothing is written until there are no problems.** Correct the table, save, and run again.

- A sleep with no End is never guessed: fill it in, or take the row out.
- A bottle needs both Amount and Milk.
- Times need AM or PM, also with a leading zero (`07:30` is refused). If your whole table uses the
  24-hour clock, add `--24h`. Then AM and PM are refused.
- Line numbers count the lines of the file. After a comment with a line break they differ from
  Excel's row numbers.
- On the night the clocks go forward, 2:00 to 2:59 AM did not exist.
- Times are Eastern. Use `--zone America/Chicago` (for example) if the log was written elsewhere.
  The zone is written as Area/City; `EST` or `UTC` are refused. The summary shows the zone used.
- "Python can't find the time zone": run `py -3 -m pip install tzdata` once (Windows).

Warnings (a row earlier than the row above, overlapping sleeps, a night sleep of 12 hours or more,
a nap over 5 hours, repeated rows, a row over several lines, a place written two ways, future dates, the
hour that happens twice in fall) don't stop the file. Read them before you import. Check the printed first
and last date for a wrong year.

## After the import

- Breast feeds have no length on paper, so the app shows them as `0m`. They still count as feeds.
  Don't change the Start or End time of one in the app: the difference would be counted as feeding time.
  To change its time, correct the table (below).
- Importing the same file again adds nothing.
- "Logged twice?" never asks about breast feeds without a length, so leave rows out that are already
  in the app. It can ask about diapers, bottles and sleeps.
- A small mistake in one entry is easiest to correct in the app.

## Correct the table after importing it

Use this to change, add or take out rows.

1. Correct your copy of the table and save it as **CSV UTF-8**.
2. Run the script with `--corrects` and **the file you imported last**:

       py -3 convert.py C:\somewhere\else\logs.csv --corrects C:\somewhere\else\baby-tracker-paper-logs.json

   Give the same `--zone` as the first time, if you used one. With an older file than the last one
   imported, rows can be missing or come in twice.
3. Read the counts: how many entries are new, unchanged and to be deleted. A row you changed counts as
   one new and one to be deleted.
4. The new file is `baby-tracker-paper-logs-correction-1.json`, then `-2` and so on. Nothing is replaced.
   Move it to the phone and import it, on the same phone as before. The app shows how many entries it
   will delete before you confirm.

What happens in the app:

| In the table | In the app |
| --- | --- |
| row unchanged | the entry stays, with anything you changed on it in the app. One you deleted stays deleted |
| row changed | the old entry is deleted, also what you changed on it in the app, and a new one is added |
| row taken out | the entry is deleted |
| row added | a new entry |

Entries you logged in the app are never touched.

Without `--corrects` the script does not replace an earlier file. `--force` replaces it, but then rows you
changed come in a second time, next to the old ones.

## Undo an import

1. Run the script with `--undo` and the file you imported last. No table is needed:

       py -3 convert.py --undo C:\somewhere\else\baby-tracker-paper-logs.json

2. It writes `baby-tracker-undo-paper-logs.json` next to that file. Move it to the phone and import it.
   The app shows how many entries it will delete.

Undo deletes every entry that came from your table, **also the changes you made to those entries in the
app**. Entries you logged in the app are not touched.

To bring the rows in again, run your table with `--corrects` and the undo file. They come in as new
entries, also the ones you had deleted in the app.
