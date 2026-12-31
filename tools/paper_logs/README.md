# Old paper logs into the app

`convert.py` turns a table you type from the paper logs into a backup file that the app imports.
Nothing goes over the network.

**Keep your table and its backup file outside the repository folder.** The repository is public.

## What you need

- Python 3.13 or newer, from python.org.
- A terminal opened in the folder that holds `convert.py`:
  - Windows: open that folder in File Explorer, right-click an empty spot, **Open in Terminal**.
  - Mac: open **Terminal**, type `cd ` (with the space), drag the folder onto the window, press Return.
- The commands below are for Windows. On a Mac write `python3` instead of `py -3`.

## First run

1. Copy `sample.csv` to a folder outside the repository, for example as `C:\paper logs\logs.csv`, and
   replace its made-up rows with yours (Excel or any editor). Save as **CSV UTF-8**. Never type into
   `sample.csv` itself: it is published with the code.
2. Run this, with the path to your table. Put quote marks around a path that has spaces:

       py -3 convert.py "C:\paper logs\logs.csv"

   It writes `baby-tracker-paper-logs.json` next to the table (the name follows your table's).
3. Move that file to the phone (AirDrop or the Files app).
4. In the app: **Settings > Import a backup**, pick the file. The app shows what it will add and delete
   before it does so.

Before a large import, export a backup from the app (**Settings > Export backup (JSON)**) and keep it.
It is a copy of your data as it was. Importing it does not take paper entries out again; undo does.

## Correct the table and run again

Correct the table, save it, run **the same command**, and import the file again. It does not matter
whether you imported the earlier versions. The script replaces the backup file and says how many entries
are new, unchanged and deleted since the last run.

| In the table, since the last run | In the app after the import |
| --- | --- |
| row unchanged | the entry stays, with your edits in the app. One you deleted in the app stays deleted |
| row changed | the old entry is deleted, **with your edits**, and a new one is added, **also if you had deleted it** |
| row taken out | the entry is deleted |
| row added | a new entry |

A row changed and then changed back counts as changed, also if you did not import in between.
Entries you logged in the app are never touched. A small mistake is easiest to correct in the app.

**If no row is unchanged, the script writes nothing:** it looks like another table under the same name.
Check that you gave the right table. If it is right and every row did change (easy with a table of one or
two rows), run it once with `--undo` and then again without, and import after the second run. Your edits
in the app to the old entries are lost.

## Keep these safe

- The table and `baby-tracker-paper-<table name>.json` belong together. Keep them in one folder and keep
  both names. **Never delete the backup file**: it is how the script knows what to delete. Without it a
  changed row comes in twice and a row you took out stays in the app.
- **If the backup file is lost,** put the copy that was last imported (it is still on the phone) back next to
  the table under its old name, then run again.
- **One row belongs in one table only.** Two tables with the same row share its entry, so taking it out of
  one deletes it for both.
- The script does not replace a file of that name that it can't trust. It says why. If it is an export from
  the app or another file, move it to another folder. If it is damaged, edited, or from an earlier version of
  the script, delete it only if it was never imported; if it was, keep it and correct entries in the app.
- On the phone, pick the newest copy of the file. An older one imported after a newer one changes nothing.

## Undo

    py -3 convert.py "C:\paper logs\logs.csv" --undo

This rewrites the backup file so that it deletes every entry of this table. Import it. Your edits to those
entries go too. The table is not read.

If you run the table again afterwards, **every row comes in anew**, also ones you had deleted in the app.
That is so even if you never imported the undo, so don't run `--undo` just to try it.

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

Leave a cell empty when it does not apply. The Place column can be left out: then everything is at Home.
A place you type is shown in the app as written; it is not added to the app's list of places.

Date is the day it really happened. **After midnight, write the next day's date**, for every row, not
only night sleeps. Type the rows in the order they happened.

## Problems and warnings

The script checks every row first and lists each problem with its line number and what to write instead.
**Nothing is written until there are no problems.** Correct the table, save, and run again.

- A sleep with no End is never guessed: fill it in, or take the row out.
- A bottle needs both Amount and Milk.
- Times need AM or PM, also with a leading zero (`07:30` is refused). If your whole table uses the
  24-hour clock, add `--24h`. Then AM and PM are refused.
- Line numbers count the lines of the file. After a comment with a line break they differ from Excel's.
- On the night the clocks go forward, 2:00 to 2:59 AM did not exist.
- Times are Eastern. For a log written elsewhere add `--zone America/Chicago` (for example), written as
  Area/City, and give the same zone on every run. To change it: run with `--undo`, run again with the new
  zone, then import.
- "Python can't find the time zone": run `py -3 -m pip install tzdata` once.

Warnings don't stop the file; read them before you import. Also read the counts per place (a slip in a
name shows there) and the first and last date. If you take out one of two rows that are exactly the same,
the script can't know which of the two you may have deleted in the app: look there after the import.

## After the import

- Breast feeds have no length on paper, so the app says "no length logged". They still count as feeds.
  Moving the Start of one in the app is fine: it still has no length. Enter an End only to give it one.
- Leave rows out that are already in the app. "Logged twice?" asks about many of them, but not all: a
  breast feed with no length is asked about only when the two starts are at most 10 minutes apart and a
  side is the same. The others would count twice.
