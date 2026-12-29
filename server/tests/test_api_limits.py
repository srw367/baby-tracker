"""The 1 MB limit, counted while the body is read (sections 2 and 10)."""

import itertools
import json

import pytest

from api_client import API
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
