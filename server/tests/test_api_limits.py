"""The 1 MB limit, counted while the body is read (sections 2 and 10)."""

import gc
import itertools
import json
import tracemalloc

import pytest

from api_client import API, uid
from baby_server import api
from builders import entry, item

CHUNK = b" " * 100_000
CHUNKS_ALLOWED = 11  # the eleventh takes the body over 1,000,000 bytes


def huge():
    """50 MB in pieces."""
    return itertools.repeat(CHUNK, 500)


def padded(data, size):
    """A request of exactly `size` bytes: JSON may end in spaces."""
    body = json.dumps(data).encode()
    return body + b" " * (size - len(body))


def stream(server, call, headers, token=None):
    if token:
        headers = {**headers, "authorization": f"Bearer {token}"}
    return server.request("POST", API + call, chunks=huge(), headers=headers)


def test_N_05_a_body_of_exactly_1_MB_is_taken(phone):
    assert phone.send(padded(phone.body([item(entry())]), 1_000_000)).status == 200


def test_N_05_one_byte_more_is_too_big_and_stores_nothing(server, phone):
    reply = phone.send(padded(phone.body([item(entry())]), 1_000_001))
    assert (reply.status, reply.json()) == (413, {"code": "too-big"})
    assert reply.headers["cache-control"] == "no-store"
    assert server.version_count() == 0


@pytest.mark.parametrize("headers", [{}, {"content-length": "10"}, {"content-length": "nonsense"}],
                         ids=["no-length", "false-length", "odd-length"])
def test_N_05_a_huge_sync_body_is_cut_off_without_being_read_to_the_end(server, phone, headers):
    reply = stream(server, "sync", headers, phone.token)
    assert reply.status == 413
    assert reply.chunks_read <= CHUNKS_ALLOWED


@pytest.mark.parametrize("headers", [{}, {"content-length": "10"}], ids=["no-length", "false-length"])
def test_N_05_a_huge_pair_body_is_cut_off_too(server, capsys, headers):
    server.add_code(capsys)
    reply = stream(server, "pair", headers)
    assert reply.status == 413
    assert reply.chunks_read <= CHUNKS_ALLOWED


def test_P_05_without_a_token_no_body_is_read(server, phone):
    reply = stream(server, "sync", {})
    assert (reply.status, reply.chunks_read) == (401, 0)


def test_N_05_the_size_is_checked_before_the_shape(phone):
    assert phone.send(b"{" * 1_000_001).status == 413


def test_SYNC_07_a_connection_that_drops_midway_stores_nothing(server, phone):
    body = json.dumps(phone.body([item(entry())])).encode()
    server.request("POST", API + "sync", chunks=[body[:50]], disconnect=True,
                   headers={"authorization": f"Bearer {phone.token}"})
    assert server.version_count() == 0


def pair_body(code="0000000000"):
    return {"protocol": 1, "code": code, "deviceId": uid(1)}


def test_P_05_a_pair_body_of_1000_bytes_is_taken(server, capsys):
    code = server.add_code(capsys)
    assert server.post("pair", padded(pair_body(code), 1000)).status == 200


def test_P_05_a_pair_body_of_1001_bytes_is_too_big(server, capsys):
    code = server.add_code(capsys)
    reply = server.post("pair", padded(pair_body(code), 1001))
    assert (reply.status, reply.json()) == (413, {"code": "too-big"})


@pytest.mark.parametrize("call", ["pair", "sync"])
def test_P_05_a_body_that_stops_arriving_is_given_up_and_the_connection_closed(server, phone, monkeypatch, call):
    monkeypatch.setattr(api.HomeServer, "BODY_SECONDS", 0.1)
    reply = server.request("POST", API + call, chunks=[b"{"], stall=True,
                           headers={"authorization": f"Bearer {phone.token}"})
    assert (reply.status, reply.json()) == (400, {"code": "bad-request"})
    assert reply.headers["connection"] == "close"


@pytest.mark.parametrize("call, token, status", [("sync", "made-up", 401), ("pair", None, 413)])
def test_P_05_a_refused_body_does_not_keep_its_connection(server, phone, call, token, status):
    reply = server.post(call, b" " * 2_000_000, token=token)
    assert (reply.status, reply.headers["connection"]) == (status, "close")


# Ways a body of about 900 kB can fail. Each makes the body anew.
FAILING = {
    "dropped": lambda phone: b" " * 900_000,
    "too-big": lambda phone: b" " * 1_000_001,
    "not-json": lambda phone: b" " * 900_000,
    "not-utf-8": lambda phone: b"\xff" * 900_000,
    "wrong-shape": lambda phone: json.dumps({"x": "a" * 900_000}).encode(),
    "wrong-server": lambda phone: json.dumps(phone.body(server=uid(5), later="a" * 900_000)).encode(),
}


@pytest.mark.parametrize("way", FAILING)
def test_P_05_a_body_that_fails_is_not_kept_in_memory(server, phone, way):
    def send():
        # A generator, so that the helper itself holds no body.
        pieces = (FAILING[way](phone) for _ in range(1))
        server.request("POST", API + "sync", chunks=pieces, disconnect=way == "dropped",
                       headers={"authorization": f"Bearer {phone.token}"})

    send()  # whatever is loaded once is loaded now
    gc.collect()
    gc.disable()  # what only the garbage collector would free now and then counts as kept
    tracemalloc.start()
    try:
        for _ in range(10):
            send()
        kept = tracemalloc.get_traced_memory()[0]
    finally:
        tracemalloc.stop()
        gc.enable()
    assert kept < 800_000  # less than one body
