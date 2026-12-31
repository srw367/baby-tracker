# Old paper logs into the app

`convert.py` turns a table you type from the paper logs into a backup file that the app imports.
It needs Python 3.13 and nothing goes over the network.

**Keep your real table and the file made from it outside the repository folder.** The repository is public.

## Steps

1. Copy `sample.csv` to a folder outside the repository and type your table into the copy, in Excel
   or any editor. Never type into `sample.csv` itself: it is published with the code. Replace its
   made-up rows with yours and save as **CSV UTF-8**.
2. Run it, with the path to your table:

       py -3 convert.py C:\somewhere\else\logs.csv

   The backup is written next to the table as `baby-tracker-paper-logs.json`. Use `-o` for another
   place. An existing file is only replaced with `--force`.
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
| Comment | anything |

Leave a cell empty when it does not apply.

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
a nap over 5 hours, repeated rows, a row over several lines, future dates, the hour that happens
twice in fall) don't stop the file. Read them before you import. Check the printed first and last date for a wrong year.

## After the import

- Breast feeds have no length on paper, so the app shows them as `0m`. They still count as feeds.
  Don't change the Start or End time of one in the app: the difference would be counted as feeding time.
- Correct mistakes **in the app**. Importing the same table again adds nothing. A row whose other
  cells you changed is skipped, and a row whose date, time or What you changed is added as a second
  entry. Adding new rows to the table and importing again is fine.
- The exception is the time of an imported breast feed: delete it in the app, correct the time in the
  table, and import again. To correct only the side, edit it in the app.
- "Logged twice?" never asks about breast feeds without a length, so leave rows out that are already
  in the app. It can ask about diapers, bottles and sleeps.
