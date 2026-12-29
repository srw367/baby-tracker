# Home server

The server that the two phones will sync with. The design is `docs/design/sync-and-server.md`.
Here are its core, its API and the commands for the phones. Nothing runs on the Pi yet, the app
does not sync yet, and there is no start command, backup or restore yet.
It needs Python 3.13. `requirements.txt` is for the server, `requirements-dev.txt` for the tests.

## The files

**`baby_server/decide.py`** answers one question: a phone sends a record, so what happens to it?
It reads and writes nothing.

- `check_record` refuses a record that is broken or too big (section 2 of the design). It checks
  the frame (ids, kind, times, flags, sizes), not the details of a diaper or a feed.
- `decide` compares the record with the versions already stored and picks one row of the table
  in section 4.1: store it, delete, keep the server's copy, or refuse. The rows are numbered in
  the code as in the design, and the first one that matches wins.

**`baby_server/store.py`** is the only file that touches the database (SQLite).

- Rows in `versions` are only ever added. The database itself refuses to change, replace or
  remove one, so every edit the server ever accepted can be found again.
- `rev` numbers the versions. It only rises, also when the server's clock is set back.
- `push` takes the records of one request: check, decide, add. `beaten`, `changes` and `totals`
  build the rest of the reply.
- Everything a request does runs inside `with request(db):`. It is saved whole or not at all.
- A newer program adds its tables with a new entry in `STEPS`. It copies the file first
  (`<name>.before-step-N`, which holds real entries like the database itself, as does a
  `.tmp` left by an interrupted start).
- A damaged file, or another program's database, is refused at the start and left as it is.

**`baby_server/api.py`** is the web side: the app's files, `health`, `pair` and `sync`, the size
limits, the headers and the log. Headers and the log line are added in one place
(`every_request`), and every error reply is made in one (`_error_reply`). No error or log line
repeats what was sent; a log line holds the time, the phone's name, two counts, a code and the duration.

**`baby_server/cli.py`** connects and cuts off phones: `phones add`, `phones list`,
`phones revoke`. The names are `iphone` and `android`.

## Try it on a PC, with made-up data only

First make `server\.venv` with the first two commands under Tests. Then, in PowerShell, from the
repo's folder:

```
npm run build
cd server
.venv\Scripts\python -m baby_server.cli --db $env:TEMP\made-up.sqlite phones add iphone
.venv\Scripts\python -c "import os; from pathlib import Path; from baby_server import api; api.serve(api.create_app(Path(os.environ['TEMP'], 'made-up.sqlite'), Path('../dist'), version='0.0.0'), port=8199)"
```

The first command makes the database and prints a setup code. The second serves the app at
<http://127.0.0.1:8199/>, to this PC only, and writes one line per request. Stop it with Ctrl+C.
If it ends at once without a word, the port is taken (uvicorn's own messages are off).
The app can't connect yet; a script can, with `pair` and then `sync`.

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

Add `--long` to run 20 times as many random histories (a few minutes on a PC, longer on the Pi).
The tests only use temporary folders, never a real database.
