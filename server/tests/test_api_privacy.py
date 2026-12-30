"""Nothing that was sent, no token and no code gets into an error or a log (sections 2 and 10)."""

import asyncio
import io
import logging
import re
import sqlite3
import sys
from contextlib import closing
from unittest.mock import MagicMock

import pytest
import uvicorn
from opentelemetry import metrics, trace

from api_client import API
from baby_server import backup
from baby_server.applog import AppLog
from baby_server.store import Store
from builders import ENTRY, OTHER, entry, item

SECRET = "made-up-secret-7Q"
FIELDS = {"call", "phone", "push", "records", "code", "ms"}
# A request's whole line: nothing may stand before, between or after these.
LINE = (r"(?P<call>health|pair|sync|file|other) phone=(?P<phone>iphone|android|-|\?) push=(?P<push>\d+) "
        r"records=(?P<records>\d+) code=(?P<code>[a-z-]+) ms=(?P<ms>\d+)"
        r"( where=(?P<where>[A-Za-z]+ at [a-z_]+\.py:\d+))?")


@pytest.fixture
def screen(monkeypatch):
    """The server's log, started, as it is written: on a text of its own in place of stderr."""
    others = [logging.getLogger(name) for name in ("uvicorn", "asyncio")]
    before = [(list(logger.handlers), logger.propagate) for logger in others]
    written = io.StringIO()
    with monkeypatch.context() as patch:
        patch.setattr(sys, "stderr", written)
        AppLog.start()
    # The libraries' loggers stay as they were, so that everything they say is seen. `serve` silences them.
    for logger, (handlers, propagate) in zip(others, before, strict=True):
        logger.handlers[:], logger.propagate = handlers, propagate
    return written


@pytest.fixture
def logged(caplog, screen):
    """Everything any logger said, the server's started log included."""
    caplog.set_level(logging.DEBUG)
    caplog.screen = screen
    server_log = logging.getLogger("baby_server")  # it does not hand on to the root logger, where caplog listens
    server_log.addHandler(caplog.handler)
    server_log.setLevel(logging.DEBUG)
    yield caplog
    server_log.removeHandler(caplog.handler)


def messages(logged):
    """What the server said since the last logged.clear()."""
    return [r.getMessage() for r in logged.records if r.name == "baby_server"]


def lines(logged):
    """The server's lines since the last logged.clear(), each of which must be a request's line."""
    found = [re.fullmatch(LINE, message) for message in messages(logged)]
    assert all(found), messages(logged)
    return [{name: value for name, value in match.groupdict().items() if value is not None} for match in found]


def everything(logged, capsys):
    out = capsys.readouterr()
    return logged.text + logged.screen.getvalue() + out.out + out.err + "".join(r.getMessage() for r in logged.records)


def no_traceback(logged):
    assert all(r.exc_info is None and r.stack_info is None for r in logged.records)
    assert "Traceback" not in logged.text
    assert all(r.name == "baby_server" for r in logged.records if r.levelno >= logging.WARNING)


def bad_requests(phone):
    """Each holds the secret in a place that makes the request fail."""
    record = entry(comment=SECRET)
    return [
        phone.body([item(record)], appVersion=f"{SECRET} !"),
        phone.body([item(record)], since=SECRET),
        phone.body([item(record)], server=SECRET),
        phone.body([item(record), item(record)]),
        phone.body([item(record, table=SECRET)]),
        f'{{"comment": "{SECRET}"'.encode(),
        f'{{"comment": "{SECRET}\\ud800"}}'.encode(),
    ]


def test_P_09_no_error_reply_repeats_what_was_sent(phone):
    for data in bad_requests(phone):
        reply = phone.send(data)
        assert reply.status in (400, 409)
        assert set(reply.json()) == {"code"}
        assert SECRET not in reply.body.decode()


def test_P_09_no_log_holds_what_was_sent_or_a_token(server, phone, logged, capsys):
    for data in bad_requests(phone):
        phone.send(data)
    phone.sync([item(entry(comment=SECRET))])
    server.post("sync", phone.body(), token=SECRET)
    server.get(f"/baby-tracker/{SECRET}")
    server.get(API + SECRET)
    text = everything(logged, capsys)
    assert SECRET not in text and phone.token not in text and entry()["id"] not in text
    no_traceback(logged)


def test_P_09_no_log_holds_a_setup_code(server, capsys, logged):
    code = server.add_code(capsys)
    server.pair("WRONG" + code[:5])
    reply = server.pair(code)
    text = everything(logged, capsys)
    assert code not in text and reply.json()["token"] not in text


def test_P_09_a_code_sent_with_a_bad_request_is_not_repeated(server, capsys, logged):
    code = server.add_code(capsys)
    reply = server.pair(code, deviceId="nonsense")
    assert code not in reply.body.decode() + everything(logged, capsys)


def test_P_09_half_a_character_in_a_record_is_refused_without_an_error(phone, logged):
    reply = phone.sync([item(entry(comment="\ud800"))])
    assert reply["results"][0]["outcome"] == "refused"
    no_traceback(logged)


def test_P_09_a_sync_writes_one_line_with_the_allowed_fields(server, phone, logged):
    logged.clear()
    phone.sync([item(entry())])
    [line] = lines(logged)
    assert set(line) == FIELDS
    assert {k: line[k] for k in FIELDS - {"ms"}} == {"call": "sync", "phone": "iphone", "push": "1", "records": "1",
                                                    "code": "ok"}


def test_P_09_the_line_on_screen_has_the_time_the_level_and_the_caller(phone, screen, capsys):
    capsys.readouterr()
    phone.sync([item(entry())])
    stamp = r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d,\d{3}"
    assert capsys.readouterr() == ("", "")
    assert re.fullmatch(f"{stamp} INFO     api\\._log_request: {LINE}\n", screen.getvalue()), screen.getvalue()


@pytest.mark.parametrize("url, status, code", [
    ("/baby-tracker/api/health", 200, "ok"), ("/baby-tracker/", 200, "ok"),
    ("/baby-tracker/nothing", 404, "not-found"),
])
def test_P_09_every_other_request_writes_one_line_too(server, phone, logged, url, status, code):
    logged.clear()
    assert server.get(url).status == status
    [line] = lines(logged)
    assert set(line) == FIELDS
    assert (line["code"], line["phone"]) == (code, "-")


def test_P_09_a_refused_request_writes_its_code(server, phone, logged):
    logged.clear()
    server.post("sync", phone.body(), token="made-up")
    [line] = lines(logged)
    assert (line["code"], line["phone"], set(line)) == ("not-connected", "-", FIELDS)


def test_P_09_a_crash_logs_type_and_line_only(phone, logged, capsys, monkeypatch):
    def fail(*args, **kwargs):
        raise ValueError(f"{SECRET} {args}")

    monkeypatch.setattr(Store, "push", fail)
    logged.clear()
    reply = phone.send(phone.body([item(entry(comment=SECRET))]))  # raises here if the error gets out
    assert (reply.status, reply.json()) == (500, {"code": "server-error"})
    [line] = lines(logged)
    assert set(line) == FIELDS | {"where"}
    assert line["code"] == "server-error"
    assert re.fullmatch(r"ValueError at api\.py:\d+", line["where"])  # our line that called what failed
    assert [r.levelname for r in logged.records if r.name == "baby_server"] == ["ERROR"]
    assert SECRET not in everything(logged, capsys)
    no_traceback(logged)


@pytest.fixture
def started(monkeypatch):
    """What serve() passes to uvicorn.run. Nothing listens."""
    calls = []
    monkeypatch.setattr(uvicorn, "run", lambda app, **options: calls.append(options))
    loggers = [logging.getLogger(name) for name in ("baby_server", "uvicorn", "asyncio")]
    before = [(list(logger.handlers), logger.level, logger.propagate) for logger in loggers]
    yield calls
    AppLog.stop()
    for logger, (handlers, level, propagate) in zip(loggers, before, strict=True):
        logger.handlers[:], logger.level, logger.propagate = handlers, level, propagate


def test_P_09_uvicorn_writes_no_log_of_its_own(server, started):
    server.home.serve(port=8123)
    assert started[0]["access_log"] is False
    assert started[0]["log_config"] is None


def test_P_09_the_server_lines_are_written_once_it_is_served(server, started, capsys):
    server.get("/baby-tracker/nothing")
    assert capsys.readouterr().err == ""
    server.home.serve(port=8123)
    assert " INFO     api.serve: server starting version=0.4.0\n" in capsys.readouterr().err
    server.get("/baby-tracker/nothing")
    assert "api._log_request: file phone=- push=0 records=0 code=not-found ms=" in capsys.readouterr().err


def test_P_04_the_server_listens_on_this_machine_only(server, started):
    server.home.serve(port=8123)
    assert (started[0]["host"], started[0]["port"]) == ("127.0.0.1", 8123)


def test_N_06_the_server_can_use_the_socket_that_systemd_holds(server, started):
    server.home.serve(fd=3)
    assert started[0]["fd"] == 3


def test_P_01_nothing_is_measured_for_telemetry(server, phone, monkeypatch):
    tracer, meter = MagicMock(), MagicMock()
    monkeypatch.setattr(trace, "get_tracer_provider", lambda: tracer)
    monkeypatch.setattr(metrics, "get_meter_provider", lambda: meter)
    phone.sync([item(entry())])
    assert tracer.mock_calls == [] and meter.mock_calls == []


def test_P_01_settings_in_the_environment_switch_no_telemetry_on(server, monkeypatch):
    monkeypatch.setenv("FASTAPI_OTEL_AUTO_CONFIGURE", "true")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://127.0.0.1:9")
    asyncio.run(start_and_stop(server.app))


async def start_and_stop(app):
    messages = iter([{"type": "lifespan.startup"}, {"type": "lifespan.shutdown"}])
    sent = []

    async def receive():
        return next(messages)

    async def send(message):
        sent.append(message["type"])

    await app({"type": "lifespan", "asgi": {"version": "3.0"}, "state": {}}, receive, send)
    assert sent == ["lifespan.startup.complete", "lifespan.shutdown.complete"]


def test_P_09_asyncio_prints_no_traceback_of_its_own(server, started, logged, capsys):
    server.home.serve(port=8123)
    try:
        raise ValueError(SECRET)
    except ValueError:
        logging.getLogger("asyncio").error("Fatal error", exc_info=True)
    assert SECRET not in everything(logged, capsys)


def test_P_05_the_server_takes_only_a_few_requests_at_once(server, started):
    server.home.serve(port=8123)
    assert started[0]["limit_concurrency"] == 32


@pytest.mark.parametrize("data, status", [(b"{", 400), (b" " * 1_000_001, 413)])
def test_P_09_a_bad_request_with_a_good_token_is_logged_with_the_phones_name(phone, logged, data, status):
    logged.clear()
    assert phone.send(data).status == status
    [line] = lines(logged)
    assert line["phone"] == "iphone"


def test_P_09_each_phone_is_logged_and_recorded_under_its_own_name(server, capsys, phone, logged):
    other = server.connect(capsys, "android")
    logged.clear()
    other.sync([item(entry(id=OTHER))], appVersion="0.0.2")
    phone.sync([item(entry())], appVersion="0.0.1")
    assert [line["phone"] for line in lines(logged)] == ["android", "iphone"]
    assert server.rows("SELECT name, last_app FROM phones ORDER BY name") == [("android", "0.0.2"),
                                                                              ("iphone", "0.0.1")]
    assert server.rows("SELECT p.name, v.id FROM versions v JOIN phones p ON p.id = v.phone ORDER BY v.rev") == [
        ("android", OTHER), ("iphone", ENTRY)]


@pytest.mark.parametrize("method, url, call", [
    ("GET", API + "health", "health"), ("POST", API + "pair", "pair"), ("POST", API + "sync", "sync"),
    ("POST", API + "health", "health"), ("GET", "/", "file"), ("GET", "/baby-tracker", "file"),
    ("GET", f"/baby-tracker/{SECRET}", "file"), ("GET", API + SECRET, "other"), ("GET", "/baby-tracker/api", "other"),
    ("GET", f"/{SECRET}", "other"), ("POST", f"/baby-tracker/{SECRET}\nhealth", "file"),
])
def test_P_09_a_call_is_named_by_a_fixed_word_and_never_by_its_path(server, phone, logged, capsys, method, url, call):
    logged.clear()
    server.request(method, url)
    [line] = lines(logged)
    assert line["call"] == call
    assert SECRET not in everything(logged, capsys)


@pytest.mark.parametrize("url, token, level", [
    (API + "health", None, "INFO"), ("/baby-tracker/nothing", None, "WARNING"),
])
def test_P_09_a_refusal_is_a_warning(server, phone, logged, url, token, level):
    logged.clear()
    server.get(url)
    assert [r.levelname for r in logged.records if r.name == "baby_server"] == [level]


def test_P_09_an_unusable_database_is_an_error_without_a_place(server, logged):
    server.get(API + "health")
    [line] = lines(logged)
    assert (line["code"], set(line)) == ("unavailable", FIELDS)
    assert [r.levelname for r in logged.records if r.name == "baby_server"] == ["ERROR"]


@pytest.mark.parametrize("name", ["iphone\nFORGED code=ok", "iphone\rFORGED", "iphone\u2028FORGED", "a phone=x"])
def test_P_09_a_phones_name_cannot_add_a_line_or_a_field(server, phone, logged, name):
    with closing(sqlite3.connect(server.path)) as db, db:
        db.execute("UPDATE phones SET name = ?", (name,))
    logged.clear()
    logged.screen.seek(0)
    logged.screen.truncate()
    phone.sync()
    [line] = lines(logged)
    assert line["phone"] == "?"
    written = logged.screen.getvalue()
    assert written.count("\n") == 1 and len(written.splitlines()) == 1 and "FORGED" not in written


def test_P_09_a_connected_phone_is_logged_by_its_name_only(server, capsys, logged):
    code = server.add_code(capsys)
    logged.clear()
    token = server.pair(code).json()["token"]
    opened, connected, request = messages(logged)
    assert (opened, connected) == ("database opened", "phone connected name=iphone")
    assert re.fullmatch(LINE, request)
    text = everything(logged, capsys)
    assert code not in text and token not in text


@pytest.mark.parametrize("name", ["iphone\nFORGED code=ok", "iphone\rFORGED", "iphone\u2028FORGED", "a phone=x"])
def test_P_09_a_connected_phones_name_cannot_add_a_line_or_a_field(server, capsys, logged, name):
    code = server.add_code(capsys)
    with closing(sqlite3.connect(server.path)) as db, db:
        db.execute("UPDATE phones SET name = ?", (name,))
    logged.clear()
    assert server.pair(code).status == 200
    said = messages(logged)
    assert said[1] == "phone connected name=?"
    assert all(len(message.splitlines()) == 1 and "FORGED" not in message for message in said)


def test_P_07_closing_for_a_restore_and_opening_again_are_logged_once(server, phone, logged):
    logged.clear()
    note = backup.restore_note(server.path)
    note.write_text("made up")
    server.get(API + "health")
    server.get(API + "health")
    assert [m for m in messages(logged) if not re.fullmatch(LINE, m)] == ["database closed because of a restore"]
    logged.clear()
    note.unlink()
    server.get(API + "health")
    server.get(API + "health")
    assert [m for m in messages(logged) if not re.fullmatch(LINE, m)] == ["database opened"]
