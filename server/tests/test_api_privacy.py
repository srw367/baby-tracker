"""Nothing that was sent, no token and no code gets into an error or a log (sections 2 and 10)."""

import asyncio
import json
import logging
from unittest.mock import MagicMock

import pytest
import uvicorn
from opentelemetry import metrics, trace

from api_client import API
from baby_server import api, store
from builders import ENTRY, OTHER, T0, entry, item

SECRET = "made-up-secret-7Q"
FIELDS = {"time", "phone", "push", "records", "code", "ms"}


@pytest.fixture
def logged(caplog):
    """Everything any logger said."""
    caplog.set_level(logging.DEBUG)
    return caplog


def lines(logged):
    """The server's lines since the last logged.clear()."""
    return [json.loads(r.getMessage()) for r in logged.records if r.name == "baby_server"]


def everything(logged, capsys):
    out = capsys.readouterr()
    return logged.text + out.out + out.err + "".join(r.getMessage() for r in logged.records)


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
    assert {k: line[k] for k in FIELDS - {"ms"}} == {"time": T0, "phone": "iphone", "push": 1, "records": 1,
                                                    "code": "ok"}
    assert type(line["ms"]) is int and line["ms"] >= 0


@pytest.mark.parametrize("url, status, code", [
    ("/baby-tracker/api/health", 200, "ok"), ("/baby-tracker/", 200, "ok"),
    ("/baby-tracker/nothing", 404, "not-found"),
])
def test_P_09_every_other_request_writes_one_line_too(server, phone, logged, url, status, code):
    logged.clear()
    assert server.get(url).status == status
    [line] = lines(logged)
    assert set(line) == FIELDS
    assert (line["code"], line["phone"]) == (code, None)


def test_P_09_a_refused_request_writes_its_code(server, phone, logged):
    logged.clear()
    server.post("sync", phone.body(), token="made-up")
    [line] = lines(logged)
    assert (line["code"], line["phone"], set(line)) == ("not-connected", None, FIELDS)


def test_P_09_a_crash_logs_type_and_line_only(phone, logged, capsys, monkeypatch):
    def fail(*args, **kwargs):
        raise ValueError(f"{SECRET} {args}")

    monkeypatch.setattr(store, "push", fail)
    logged.clear()
    reply = phone.send(phone.body([item(entry(comment=SECRET))]))  # raises here if the error gets out
    assert (reply.status, reply.json()) == (500, {"code": "server-error"})
    [line] = lines(logged)
    assert set(line) == FIELDS | {"error", "file", "line"}
    assert (line["code"], line["error"], type(line["line"])) == ("server-error", "ValueError", int)
    assert line["file"] == "api.py"  # our line that called what failed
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
    for logger, (handlers, level, propagate) in zip(loggers, before):
        logger.handlers[:], logger.level, logger.propagate = handlers, level, propagate


def test_P_09_uvicorn_writes_no_log_of_its_own(server, started):
    api.serve(server.app, port=8123)
    assert started[0]["access_log"] is False
    assert started[0]["log_config"] is None


def test_P_09_the_server_lines_are_written_once_it_is_served(server, started):
    api.serve(server.app, port=8123)
    logger = logging.getLogger("baby_server")
    assert logger.isEnabledFor(logging.INFO) and logger.handlers


def test_P_04_the_server_listens_on_this_machine_only(server, started):
    api.serve(server.app, port=8123)
    assert (started[0]["host"], started[0]["port"]) == ("127.0.0.1", 8123)


def test_N_06_the_server_can_use_the_socket_that_systemd_holds(server, started):
    api.serve(server.app, fd=3)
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
    api.serve(server.app, port=8123)
    try:
        raise ValueError(SECRET)
    except ValueError:
        logging.getLogger("asyncio").error("Fatal error", exc_info=True)
    assert SECRET not in everything(logged, capsys)


def test_P_05_the_server_takes_only_a_few_requests_at_once(server, started):
    api.serve(server.app, port=8123)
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
