# Home server

The server that the two phones sync with. The design is `docs/design/sync-and-server.md`. **Nothing runs on the Pi
yet:** the steps below are tried there with TEST data first (piece 8).
It needs Python 3.13. `requirements.txt` is for the server, `requirements-dev.txt` for the tests.

- [Restore a backup](#restore-a-backup), [a lost phone](#a-lost-phone-or-after-disconnect)
- [Set up the Pi](#set-up-the-pi), [update it](#update), [backups](#backups)
- [A TEST copy beside the real one](#a-test-copy-beside-the-real-one)

## The files

**`baby_server/decide.py`** answers one question: a phone sends a record, so what happens to it?
It reads and writes nothing.

- `RecordCheck` refuses a record that is broken or too big (section 2 of the design). It checks
  the frame (ids, kind, times, flags, sizes), not the details of a diaper or a feed.
- `Rules` compares the record with the versions already stored and picks one row of the table
  in section 4.1: store it, delete, keep the server's copy, or refuse. The rows are numbered in
  the code as in the design, and the first one that matches wins.
- `Item` is a record as it was sent, `Version` a stored one, `Decision` the answer. The records in them stay
  the app's own JSON.

**`baby_server/store.py`** is the only file with SQL. `Store` is the open database. `DatabaseFile` looks at a file
without opening it as the store, for backup, restore and deploy; what it counts there is a `Facts`.

- Rows in `versions` are only ever added. The database itself refuses to change, replace or
  remove one, so every edit the server ever accepted can be found again.
- `rev` numbers the versions. It only rises, also when the server's clock is set back.
- `push` takes the records of one request: check, decide, add. `beaten`, `changes` and `totals`
  build the rest of the reply.
- Everything a request does runs inside `with store.request():`. It is saved whole or not at all.
- A newer program adds its tables with a new entry in `Store.STEPS`. It copies the file first
  (`<name>.before-step-N`, which holds real entries like the database itself, as does a
  `.tmp` left by an interrupted start).
- A damaged file, or another program's database, is refused at the start and left as it is.

**`baby_server/api.py`** is the web side: the app's files, `health`, `pair` and `sync`, the size
limits, the headers and the log. `HomeServer` holds the settings and the open store; `PairRequest` and
`SyncRequest` check what was sent. Headers and the log line are added in one place
(`_every_request`), and every error reply is made in one (`_error_reply`). No error or log line
repeats what was sent.

**`baby_server/applog.py`** is the log (`AppLog`), on stderr only: systemd's journal keeps it. A request's line
holds the call, the phone's name, two counts, a code and the duration, as in
`sync phone=iphone push=1 records=3 code=ok ms=12`. The commands log their steps and, when one fails, its name and
where it failed. Never ids, record contents, tokens, codes, anything that was sent or an exception's message.
`decide.py` logs nothing.

**`baby_server/backup.py`** is the nightly copy (`NightlyBackup`), and the rules for writing a file safely.
`ServerName` tells the real server from a TEST copy by the database's folder.
**`baby_server/restore.py`** puts a copy back (`Restore`), and tries the newest one out (`try_out`).
**`baby_server/deploy.py`** switches to a new release (`Deploy`), and back if it does not start.

**`baby_server/cli.py`** is the command line (`CommandLine`). It only calls the files above; `phones add`,
`list` and `revoke` are in it. The phone names are `iphone` and `android`.

**`systemd/`** are the units, **`install.sh`** puts them and a release on the Pi, and
**`host.env.example`** shows what goes into `host.env`: the values of the real machine. Git ignores
`host.env`; it must never be committed.

On the Pi:

| Folder | Holds | Owner |
| --- | --- | --- |
| `/opt/baby-server/releases/` | One folder per release, with its own libraries (`venv/`); `current` points to the one that runs | root, read only for the server |
| `/var/lib/baby-server/` | `baby.sqlite` and, beside it, `card-copies/`, `before-update/`, `set-aside/` | `baby-server` only |
| `/mnt/baby-backup/` | The USB drive: `baby-server-id.txt` and `baby-YYYY-MM-DD.sqlite` | `baby-server` only |

Every file in the last two rows holds real entries. `set-aside/` is never cleared by the program.

## Set up the Pi

Each step is one line. On the PC, in PowerShell, in the repo's folder, on `main` with green CI.

**Once:** copy `server\host.env.example` to `server\host.env` and put in the real values.

**Build a release and copy it to the Pi:**

```
npm ci; npm run build:home
Remove-Item $env:TEMP\baby-release -Recurse -Force -ErrorAction SilentlyContinue; New-Item -ItemType Directory $env:TEMP\baby-release
git archive --output $env:TEMP\baby-release.tar HEAD server; tar -xf $env:TEMP\baby-release.tar -C $env:TEMP\baby-release
Copy-Item dist-home $env:TEMP\baby-release\app -Recurse; Copy-Item server\host.env $env:TEMP\baby-release\server
(Get-Content package.json | ConvertFrom-Json).version | Set-Content -Encoding ascii $env:TEMP\baby-release\version.txt
$pi = (Select-String '^BT_PI=(.+)$' server\host.env).Matches.Groups[1].Value.Trim()
ssh $pi "rm -rf baby-release"; scp -r $env:TEMP\baby-release "${pi}:baby-release"
```

**On the Pi** (`ssh` to it). Each line can be pasted as it is.

1. Python must say 3.13 or newer: `python3 --version`
2. Install. It ends with `Installed in /opt/baby-server/releases/...`. If it is interrupted, run it again.

       sudo sh ~/baby-release/server/install.sh

3. Start the port and the timers, and let the server wait for the clock at each start (this last one
   counts for every program on the Pi that waits for the clock). No output, or lines saying `Created symlink`.

       sudo systemctl enable --now baby-server.socket baby-backup.timer baby-restore-test.timer
       sudo systemctl enable systemd-time-wait-sync.service

4. Switch to the release. You should see `Now running /opt/baby-server/releases/...`.

       cd /opt/baby-server/newest/server && sudo /opt/baby-server/newest/venv/bin/python -m baby_server.cli --db /var/lib/baby-server/baby.sqlite deploy /opt/baby-server/newest --current /opt/baby-server/current --port "$(sed -n 's/^BT_PORT=//p' host.env | tr -d '\r')"

5. Make the database and connect the first phone. You should see `Setup code for iphone: ...`.
   For the other phone, the same line with `android`.

       cd /opt/baby-server/current/server && sudo -u baby-server /opt/baby-server/current/venv/bin/python -m baby_server.cli --db /var/lib/baby-server/baby.sqlite phones add iphone

6. Offer it to the phones. First look that nothing uses the HTTPS port yet, and that Funnel is nowhere `on`:

       sudo tailscale serve status
       sudo tailscale serve --bg --https="$(sed -n 's/^BT_HTTPS_PORT=//p' /opt/baby-server/current/server/host.env | tr -d '\r')" "http://127.0.0.1:$(sed -n 's/^BT_PORT=//p' /opt/baby-server/current/server/host.env | tr -d '\r')"

   This adds one entry. Never use `tailscale serve reset`: it removes the entries of other programs too.

7. Plug in the USB drive (formatted exFAT) and find its `UUID`: `lsblk -f`
8. Have it mounted at every start. Put the drive's UUID in place of `PUT-UUID-HERE` before you press Enter:

       echo "UUID=PUT-UUID-HERE /mnt/baby-backup exfat nofail,uid=$(id -u baby-server),gid=$(id -g baby-server),umask=077 0 0" | sudo tee -a /etc/fstab
       sudo systemctl daemon-reload && sudo mount /mnt/baby-backup && findmnt /mnt/baby-backup

9. Mark the drive and make the first copy. You should see `Backed up to /mnt/baby-backup/baby-...`.

       cd /opt/baby-server/current/server && sudo -u baby-server /opt/baby-server/current/venv/bin/python -m baby_server.cli --db /var/lib/baby-server/baby.sqlite backup --drive /mnt/baby-backup --new-drive

## Update

1. On the PC, the same lines as under **Build a release**.
2. On the Pi: `sudo sh ~/baby-release/server/install.sh`
3. On the Pi, the line of step 4 above. You should see `Now running ...`.

Before it switches, `deploy` copies the database to `before-update/`. If the new release does not start, you
see `The new release does not start. The old one, ..., runs again.` and nothing else has to be done.

If you see `DOES NOT ANSWER EITHER`, the new release may have changed the database. Copy the line that the
message prints under it (it starts with `cd /opt/baby-server/releases/...`) and run it. You should see
`Restored. The server is open again.` Entries logged since the update come back from the phones.

To go back by hand, run the line of step 4 with the older folder under `/opt/baby-server/releases/` in place of the
first `/opt/baby-server/newest` after `deploy`. A release that raised the app's data version is never rolled
back (ADR 0014).

## Backups

A copy is made every night at about 3:10, and on the next start if the Pi was off. The newest 30 copies are
kept. Without the drive, the newest 3 are kept on the SD card instead, and after 2 days both phones say
`No backup since ...`. The date in a copy's name is the UTC date.

Make one now: `sudo systemctl start baby-backup.service`. No output means it worked. What it said:
`journalctl -u baby-backup -n 20`

Is the database sound? You should see `The database is sound (... versions).`

    cd /opt/baby-server/current/server && sudo -u baby-server /opt/baby-server/current/venv/bin/python -m baby_server.cli --db /var/lib/baby-server/baby.sqlite check

Can the newest copy be read? (Also done every Sunday.) You should see `baby-....sqlite can be read`.

    cd /opt/baby-server/current/server && sudo -u baby-server /opt/baby-server/current/venv/bin/python -m baby_server.cli --db /var/lib/baby-server/baby.sqlite restore-test --drive /mnt/baby-backup

**Unplugging the drive:** first `sudo umount /mnt/baby-backup`. After plugging it in again:
`sudo mount /mnt/baby-backup`. Until then the copies go to the SD card.

**A new drive:** steps 7 to 9 (remove the old line from `/etc/fstab` with `sudo nano /etc/fstab`). A drive
that already holds copies but no `baby-server-id.txt` is left alone: move its files into a folder on it first.

## Restore a backup

About 15 minutes. **Nothing gets deleted:** the database that is replaced is moved to `set-aside/`.
If anything goes wrong, or the power goes, run the same line again.

1. Connect to the Pi with `ssh`.
2. See which copies there are:

       sudo ls /mnt/baby-backup

   You should see names like `baby-2027-01-15.sqlite`: usually take the newest one from before things went wrong.
   If the drive is gone or dead, look on the SD card: `sudo ls /var/lib/baby-server/card-copies`
3. Put the date of the copy you want into this line, then run it. (For a copy on the SD card, replace
   `/mnt/baby-backup/baby-2027-01-15.sqlite` with `/var/lib/baby-server/card-copies/baby-...`.)

       cd /opt/baby-server/current/server && sudo -u baby-server /opt/baby-server/current/venv/bin/python -m baby_server.cli --db /var/lib/baby-server/baby.sqlite restore /mnt/baby-backup/baby-2027-01-15.sqlite --drive /mnt/baby-backup

4. It asks nothing. You should see `Restored. The server is open again.` and which phones are still
   connected. A phone that was cut off, or connected since that date, stays out until you connect it again.
5. Open the app on both phones and wait for `Synced`. They send back what is newer than the copy.
   If the message says the server has a new id, connect both phones again (step 5 under Set up).
6. A phone that is lost but was never cut off is still connected: [cut it off](#a-lost-phone-or-after-disconnect).

| It says | Do this |
| --- | --- |
| `This copy is no good` | Take an older date |
| `The server still has the database open` | `sudo systemctl restart baby-server`, then the same line again |
| `A restore is not finished, so the server stays closed` | Run the line printed under it |

### The SD card is dead

With a new SD card and the old drive:

1. Set up the Pi again: steps 1 to 4, then 7 and 8. **Do not** add a phone or mark the drive yet.
2. Restore the newest copy (steps 2 and 3 above). You should see `The server has a new id`.
3. Connect both phones and offer the server to them: steps 5 and 6 under Set up.

## A lost phone, or after Disconnect

A phone stays connected until the server cuts it off. `Disconnect` on the phone does not tell the server.

1. A lost or stolen phone: first remove it from the Tailscale network (its admin page).
2. Cut it off (`iphone` or `android`). You should see `iphone is revoked.`

       cd /opt/baby-server/current/server && sudo -u baby-server /opt/baby-server/current/venv/bin/python -m baby_server.cli --db /var/lib/baby-server/baby.sqlite phones revoke iphone

3. To connect a phone again, or a new one: step 5 under Set up.

## A TEST copy beside the real one

For made-up data only. It has its own user, folders (`/opt/baby-server-test/`, `/var/lib/baby-server-test/`),
units (all named `baby-server-test...`), ports and database. `install.sh` refuses whichever copy is installed second
if it has the other's port, HTTPS port or drive. It also refuses a TEST copy on `/mnt/baby-backup`, and an app that does
not fit the name: `Baby TEST` goes with `baby-server-test`, and only with it.

**The values that differ.** `server\host.env` on the PC stays as it is: change the copy of it in the TEST release.

| Value | TEST, made up |
| --- | --- |
| `BT_NAME` | `baby-server-test` (add this line) |
| `BT_PORT` | `8401`, not the real one |
| `BT_HTTPS_PORT` | `8451`, not the real one. Never use it for the real app later: a phone keeps storage per address |
| `BT_DRIVE` | `/mnt/baby-backup-test`, not the real drive |

**Build it** like [a release](#set-up-the-pi), with the marked app (`Baby TEST`, another icon colour) and other folder names:

```
npm ci; npm run build:home:trial
Remove-Item $env:TEMP\baby-release-test -Recurse -Force -ErrorAction SilentlyContinue; New-Item -ItemType Directory $env:TEMP\baby-release-test
git archive --output $env:TEMP\baby-release-test.tar HEAD server; tar -xf $env:TEMP\baby-release-test.tar -C $env:TEMP\baby-release-test
Copy-Item dist-home-trial $env:TEMP\baby-release-test\app -Recurse; Copy-Item server\host.env $env:TEMP\baby-release-test\server
(Get-Content package.json | ConvertFrom-Json).version | Set-Content -Encoding ascii $env:TEMP\baby-release-test\version.txt
notepad $env:TEMP\baby-release-test\server\host.env
```

In `notepad`, set the four values, save and close it. Only then run these two lines:

```
$pi = (Select-String '^BT_PI=(.+)$' server\host.env).Matches.Groups[1].Value.Trim()
ssh $pi "rm -rf baby-release-test"; scp -r $env:TEMP\baby-release-test "${pi}:baby-release-test"
```

**On the Pi** the steps are those of [Set up the Pi](#set-up-the-pi). Steps 2 and 3 are these:

    sudo sh ~/baby-release-test/server/install.sh
    sudo systemctl enable --now baby-server-test.socket baby-server-test-backup.timer baby-server-test-restore-test.timer
    sudo systemctl enable systemd-time-wait-sync.service

In steps 4, 5, 6, 8 and 9, and in the lines under Update, Backups, Restore a backup and A lost phone, write
`baby-server-test` for `baby-server`, `~/baby-release-test` for `~/baby-release` and `/mnt/baby-backup-test` for
`/mnt/baby-backup` **everywhere** before you press Enter. To update, build with the lines above. The backup units are
`baby-server-test-backup` and `baby-server-test-restore-test`, not `baby-backup` or `baby-restore-test`.

**Steps 7 to 9 (USB) can be skipped.** They need a second drive: never the real one. Without it the copies go to the
SD card, both TEST phones say `No backup since ...` after 2 days, and the weekly restore test fails.

### Remove the TEST copy

Only TEST's things. First remove `Baby TEST` from the phones' home screens. On the Pi, look at what is offered:

    sudo tailscale serve status

Switch off only TEST's HTTPS port (in place of `8451`), never another entry. Then the rest:

    sudo tailscale serve --https=8451 off
    sudo systemctl disable --now baby-server-test.socket baby-server-test-backup.timer baby-server-test-restore-test.timer
    sudo systemctl stop baby-server-test.service baby-server-test-backup.service baby-server-test-restore-test.service
    sudo rm /etc/systemd/system/baby-server-test.* /etc/systemd/system/baby-server-test-*
    sudo systemctl daemon-reload
    sudo rm -rf /opt/baby-server-test /var/lib/baby-server-test ~/baby-release-test
    sudo userdel baby-server-test

Only if you used a second drive (steps 7 to 9):

    sudo umount /mnt/baby-backup-test
    sudo sed -i '\| /mnt/baby-backup-test |d' /etc/fstab
    sudo systemctl daemon-reload

Then remove the empty folder: `sudo rmdir /mnt/baby-backup-test`

`systemd-time-wait-sync` stays on: the real server needs it.

## Try it on a PC, with made-up data only

First make `server\.venv` with the first two commands under Tests. Then, in PowerShell, from the
repo's folder:

```
npm run build:home
cd server
.venv\Scripts\python -m baby_server.cli --db $env:TEMP\made-up.sqlite phones add iphone
.venv\Scripts\python -m baby_server.cli --db $env:TEMP\made-up.sqlite serve --app ..\dist-home --version 0.0.0 --port 8400
```

The first command makes the database and prints a setup code. The second serves the app at
<http://127.0.0.1:8400/>, to this PC only, and writes one line per request. Stop it with Ctrl+C.
If it ends right after `server starting`, the port is taken (uvicorn's own messages are off).

## Tests

All data in the tests is made up. `tests/model/` is a small, separately checked copy of the sync
rules. The tests compare the server with it on random histories; the server never imports it.

On Windows (PowerShell), from the `server` folder:

```
py -3.13 -m venv .venv
.venv\Scripts\python -m pip install --require-hashes -r requirements.txt -r requirements-dev.txt
.venv\Scripts\python -m pytest
```

On the Pi, or any Linux, from the `server` folder (`python3 --version` must say 3.13 or newer):

```
python3 -m venv .venv
.venv/bin/python -m pip install --require-hashes -r requirements.txt -r requirements-dev.txt
.venv/bin/python -m pytest
```

Check the style with `python -m ruff check .` (the Python in `.venv`).
Add `--long` to run 20 times as many random histories (a few minutes on a PC, longer on the Pi).
The tests only use temporary folders, never a real database.
