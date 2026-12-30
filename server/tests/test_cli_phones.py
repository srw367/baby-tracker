"""`phones add/list/revoke` (section 6)."""

import hashlib

import pytest


def listed(server, capsys):
    capsys.readouterr()
    assert server.cli("phones", "list") == 0
    return capsys.readouterr().out


def test_P_05_add_on_a_new_database_makes_it_and_prints_one_code(server, capsys):
    server.add_code(capsys)
    assert server.path.exists()


def test_P_05_list_names_only_the_phones_that_were_added(server, capsys):
    server.add_code(capsys)
    out = listed(server, capsys)
    assert "iphone" in out and "android" not in out


def test_P_05_list_shows_the_names(server, capsys):
    server.connect(capsys, "iphone")
    server.connect(capsys, "android")
    out = listed(server, capsys)
    assert "iphone" in out and "android" in out


def test_P_05_list_shows_no_token_code_or_hash(server, capsys, phone):
    code = server.add_code(capsys)
    out = listed(server, capsys)
    for secret in (phone.token, code, hashlib.sha256(phone.token.encode()).hexdigest(),
                   hashlib.sha256(code.encode()).hexdigest()):
        assert secret not in out


@pytest.mark.parametrize("name", ["ipad", "Robin's phone", ""])
def test_P_05_only_neutral_names_can_be_added(server, capsys, name):
    server.add_code(capsys)
    assert server.cli("phones", "add", name) != 0
    assert server.rows("SELECT name FROM phones") == [("iphone",)]


def test_P_05_revoking_a_phone_that_was_never_added_fails(server, capsys):
    server.add_code(capsys)
    assert server.cli("phones", "revoke", "android") != 0


def test_P_05_list_shows_the_last_sync(server, capsys, phone):
    phone.sync()
    assert "last sync 2026-11-30" in listed(server, capsys)


@pytest.mark.parametrize("words", [("list",), ("revoke", "iphone")])
def test_D_08_only_add_makes_a_database(server, words):
    assert server.cli("phones", *words) != 0
    assert not server.path.exists()


def test_D_08_a_damaged_database_is_reported_and_left_as_it_is(server, capsys):
    server.path.write_bytes(b"not a database " * 100)
    assert server.cli("phones", "add", "iphone") != 0
    assert "damaged" in capsys.readouterr().err
    assert server.path.read_bytes() == b"not a database " * 100


def test_D_08_a_place_that_cannot_be_written_is_reported_without_a_traceback(server, capsys):
    server.path = server.path.parent / "no such folder" / "baby.sqlite"
    assert server.cli("phones", "add", "iphone") != 0
    assert "could not be used" in capsys.readouterr().err


def test_P_05_list_shows_that_a_phone_is_revoked_until_it_connects_again(server, capsys, phone):
    server.cli("phones", "revoke", "iphone")
    assert "revoked" in listed(server, capsys)
    server.connect(capsys)
    out = listed(server, capsys)
    assert "connected" in out and "revoked" not in out
