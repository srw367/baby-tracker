"""POST /api/pair and the tokens (section 6)."""

import hashlib
import hmac
import secrets

import pytest

from api_client import uid
from builders import T0, entry, item

MINUTES = 60_000
WRONG = "0000000000"


def bad_code(reply):
    assert (reply.status, reply.json()) == (403, {"code": "bad-code"})


def not_connected(reply):
    assert (reply.status, reply.json()) == (401, {"code": "not-connected"})


def status_of(phone):
    return phone.send(phone.body()).status


def test_P_05_a_code_gives_a_token_the_device_id_and_the_server_id(server, capsys):
    reply = server.pair(server.add_code(capsys), uid(1))
    assert reply.status == 200
    assert set(reply.json()) == {"token", "deviceId", "server"}
    assert (reply.json()["deviceId"], reply.json()["server"]) == (uid(1), server.server_id())
    assert len(reply.json()["token"]) >= 43  # 256 bits
    assert reply.headers["cache-control"] == "no-store"


def test_P_05_every_phone_gets_its_own_token(server, capsys):
    assert server.connect(capsys, "iphone").token != server.connect(capsys, "android").token


def test_P_05_every_code_is_new(server, capsys):
    assert server.add_code(capsys) != server.add_code(capsys)


def test_P_05_a_code_works_once(server, capsys):
    code = server.add_code(capsys)
    server.pair(code)
    bad_code(server.pair(code))


@pytest.mark.parametrize("after, status", [(15 * MINUTES - 1000, 200), (15 * MINUTES + 1000, 403)])
def test_P_05_a_code_is_valid_for_15_minutes(server, capsys, after, status):
    code = server.add_code(capsys)
    server.clock.now = T0 + after
    assert server.pair(code).status == status


def test_P_05_only_the_newest_code_of_a_name_works(server, capsys):
    old, new = server.add_code(capsys), server.add_code(capsys)
    bad_code(server.pair(old))
    assert server.pair(new).status == 200


def test_P_05_a_code_still_works_after_4_wrong_tries(server, capsys):
    code = server.add_code(capsys)
    for _ in range(4):
        bad_code(server.pair(WRONG))
    assert server.pair(code).status == 200


def test_P_05_after_5_wrong_tries_every_open_code_is_void(server, capsys):
    one, two = server.add_code(capsys, "iphone"), server.add_code(capsys, "android")
    for _ in range(5):
        bad_code(server.pair(WRONG))
    bad_code(server.pair(one, uid(1)))
    bad_code(server.pair(two, uid(2)))


def test_P_05_a_code_made_after_the_wrong_tries_works(server, capsys):
    server.add_code(capsys)
    for _ in range(5):
        server.pair(WRONG)
    assert server.pair(server.add_code(capsys)).status == 200


def test_P_05_wrong_tries_leave_a_connected_phone_connected(server, phone):
    for _ in range(6):
        server.pair(WRONG)
    assert status_of(phone) == 200


@pytest.mark.parametrize("changes, status, code", [
    ({"protocol": 2}, 409, "server-older"), ({"protocol": 0}, 409, "app-older"),
    ({"code": 5}, 400, "bad-request"), ({"deviceId": "my phone"}, 400, "bad-request"),
    ({"protocol": "1"}, 400, "bad-request"),
])
def test_P_05_an_odd_pair_request_connects_nothing(server, capsys, changes, status, code):
    reply = server.pair(server.add_code(capsys), **changes)
    assert (reply.status, reply.json()) == (status, {"code": code})
    assert server.rows("SELECT token_hash FROM phones") == [(None,)]


def test_P_05_the_old_token_works_until_the_new_code_is_used(server, capsys, phone):
    code = server.add_code(capsys)
    assert status_of(phone) == 200
    server.pair(code)
    not_connected(phone.send(phone.body()))


def test_F_09_a_reinstalled_phone_gets_its_old_device_id_back(server, capsys, phone):
    reply = server.pair(server.add_code(capsys), uid(9))
    assert reply.json()["deviceId"] == phone.device_id


def test_F_09_a_device_id_held_by_another_phone_is_refused(server, capsys, phone):
    reply = server.pair(server.add_code(capsys, "android"), phone.device_id)
    assert (reply.status, reply.json()) == (409, {"code": "device-in-use"})


def test_P_05_device_in_use_leaves_the_code_valid_but_counts_as_a_try(server, capsys, phone):
    code = server.add_code(capsys, "android")
    for _ in range(4):
        assert server.pair(code, phone.device_id).status == 409
    assert server.pair(code, uid(2)).status == 200


def test_P_05_after_5_times_device_in_use_the_code_is_void(server, capsys, phone):
    code = server.add_code(capsys, "android")
    for _ in range(5):
        assert server.pair(code, phone.device_id).status == 409
    bad_code(server.pair(code, uid(2)))


def test_F_09_a_revoked_phone_loses_a_device_id_that_another_took_over(server, capsys, phone):
    server.cli("phones", "revoke", "iphone")
    server.pair(server.add_code(capsys, "android"), phone.device_id)
    reply = server.pair(server.add_code(capsys), uid(9))
    assert (reply.status, reply.json()["deviceId"]) == (200, uid(9))


def test_P_05_a_code_typed_in_small_letters_works(server, capsys):
    assert server.pair(server.add_code(capsys).lower()).status == 200


def test_P_05_a_code_has_no_characters_that_look_alike(server, capsys):
    codes = "".join(server.add_code(capsys) for _ in range(50))
    assert not set("0O1IL") & set(codes)


def test_F_09_the_device_id_of_a_revoked_phone_is_free(server, capsys, phone):
    server.cli("phones", "revoke", "iphone")
    assert server.pair(server.add_code(capsys, "android"), phone.device_id).status == 200


@pytest.mark.parametrize("headers", [{}, {"authorization": ""}, {"authorization": "Bearer "},
                                     {"authorization": "Bearer made-up"}, {"authorization": "Basic made-up"}])
def test_P_05_a_missing_or_unknown_token_gets_401_and_stores_nothing(server, phone, headers):
    not_connected(server.post("sync", phone.body([item(entry())]), headers=headers))
    assert server.version_count() == 0


def test_P_05_a_token_without_the_word_bearer_is_refused(server, phone):
    not_connected(server.post("sync", phone.body(), headers={"authorization": phone.token}))


def test_P_05_a_revoked_phone_gets_401_and_the_other_stays(server, capsys, phone):
    other = server.connect(capsys, "android")
    assert server.cli("phones", "revoke", "iphone") == 0
    not_connected(phone.send(phone.body()))
    assert status_of(other) == 200


def test_P_05_revoking_also_voids_an_open_code(server, capsys):
    code = server.add_code(capsys)
    server.cli("phones", "revoke", "iphone")
    bad_code(server.pair(code))


def test_P_05_a_revoked_phone_connects_again_with_a_new_code_and_token(server, capsys, phone):
    server.cli("phones", "revoke", "iphone")
    again = server.connect(capsys)
    assert status_of(again) == 200
    assert again.device_id == phone.device_id
    not_connected(phone.send(phone.body()))


def test_P_05_the_database_holds_only_the_hash_of_a_token(server, phone):
    assert server.rows("SELECT token_hash FROM phones") == [(hashlib.sha256(phone.token.encode()).hexdigest(),)]
    files = server.path.parent.glob("baby.sqlite*")
    assert not any(phone.token.encode() in file.read_bytes() for file in files)


def test_P_05_the_database_never_holds_a_code(server, capsys):
    code = server.add_code(capsys)
    files = server.path.parent.glob("baby.sqlite*")
    assert not any(code.encode() in file.read_bytes() for file in files)


@pytest.fixture
def compared(monkeypatch):
    """Every call of a constant-time comparison."""
    calls = []
    real = hmac.compare_digest

    def spy(a, b):
        calls.append((a, b))
        return real(a, b)

    monkeypatch.setattr(hmac, "compare_digest", spy)
    monkeypatch.setattr(secrets, "compare_digest", spy)
    return calls


def test_P_05_tokens_are_compared_in_constant_time(phone, compared):
    compared.clear()
    status_of(phone)
    assert compared


def test_P_05_codes_are_compared_in_constant_time(server, capsys, compared):
    server.add_code(capsys)
    compared.clear()
    server.pair(WRONG)
    assert compared


@pytest.mark.parametrize("protocol, code", [(2, "server-older"), (0, "app-older")])
def test_N_07_another_protocol_of_pair_in_a_new_shape_is_named(server, capsys, protocol, code):
    server.add_code(capsys)
    reply = server.post("pair", {"protocol": protocol, "setupCode": WRONG})
    assert (reply.status, reply.json()) == (409, {"code": code})


def test_P_05_a_new_code_starts_with_no_wrong_tries(server, capsys):
    server.add_code(capsys)
    for _ in range(4):
        server.pair(WRONG)
    code = server.add_code(capsys)
    for _ in range(4):
        server.pair(WRONG)
    assert server.pair(code).status == 200
