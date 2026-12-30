"""The app files, their headers, health and a database that is away (sections 1, 2 and 6)."""

import sqlite3
from contextlib import closing

import pytest

from api_client import API
from baby_server import api
from baby_server.store import Store
from builders import entry, item

# index.html's policy for the home build, plus frame-ancestors (section 6).
CSP = {
    "default-src": "'self'", "script-src": "'self'", "style-src": "'self'", "img-src": "'self'",
    "font-src": "'none'", "connect-src": "'self'", "manifest-src": "'self'", "worker-src": "'self'",
    "object-src": "'none'", "base-uri": "'none'", "form-action": "'none'", "frame-ancestors": "'none'",
}
EVERY_KIND_OF_PATH = ["/", "/baby-tracker/", "/baby-tracker/nothing", API + "health", API + "sync"]


def policy(reply):
    parts = reply.headers["content-security-policy"].split(";")
    return dict(part.strip().split(" ", 1) for part in parts if part.strip())


@pytest.mark.parametrize("url", ["/", "/baby-tracker"])
def test_P_01_the_root_redirects_to_the_app(server, url):
    reply = server.get(url)
    assert reply.status in (301, 302, 307, 308)
    assert reply.headers["location"].endswith("/baby-tracker/")


def test_P_01_the_app_path_serves_the_index(server):
    reply = server.get("/baby-tracker/")
    assert (reply.status, reply.body) == (200, (server.files / "index.html").read_bytes())


@pytest.mark.parametrize("name, kind", [
    ("index.html", "text/html"), ("sw.js", "text/javascript"), ("assets/app.js", "text/javascript"),
    ("assets/app.css", "text/css"), ("manifest.webmanifest", "application/manifest+json"),
    ("icons/icon.png", "image/png"), ("icons/icon.svg", "image/svg+xml"),
])
def test_P_01_each_file_is_served_with_its_content_type(server, name, kind):
    reply = server.get(f"/baby-tracker/{name}")
    assert (reply.status, reply.body) == (200, (server.files / name).read_bytes())
    assert reply.headers["content-type"].split(";")[0] == kind


@pytest.mark.parametrize("url", ["/baby-tracker/nothing.js", "/baby-tracker/assets", "/baby-tracker/assets/",
                                  "/other", "/index.html"])
def test_P_01_what_is_not_a_file_of_the_app_is_not_found(server, url):
    reply = server.get(url)
    assert (reply.status, reply.json()) == (404, {"code": "not-found"})


@pytest.mark.parametrize("url", [
    "/baby-tracker/../secret.txt", "/baby-tracker/assets/../../secret.txt", "/baby-tracker/..\\secret.txt",
    "/baby-tracker/assets\\..\\..\\secret.txt", "/baby-tracker/%2e%2e/secret.txt", "/../secret.txt",
    "ABSOLUTE",
])
def test_P_05_no_path_leads_outside_the_app_folder(server, url):
    if url == "ABSOLUTE":
        url = "/baby-tracker/" + str(server.files.parent / "secret.txt")
    reply = server.get(url)
    assert reply.status in (400, 404)
    assert b"outside" not in reply.body


@pytest.mark.parametrize("url", EVERY_KIND_OF_PATH)
def test_P_09_every_reply_has_the_security_headers(server, phone, url):
    reply = server.get(url)
    assert policy(reply) == CSP
    assert reply.headers["x-content-type-options"] == "nosniff"


@pytest.mark.parametrize("url", [API + "health", API + "sync", API + "nothing", "/baby-tracker/api"])
def test_D_02_nothing_under_api_is_cached(server, phone, url):
    assert server.get(url).headers["cache-control"] == "no-store"


def test_N_07_the_service_worker_is_not_cached_for_long(server):
    cache = server.get("/baby-tracker/sw.js").headers["cache-control"]
    assert cache in ("no-cache", "no-store", "max-age=0")


@pytest.mark.parametrize("prefix", ["", "/baby-tracker", "/baby-tracker/api"])
@pytest.mark.parametrize("page", ["/docs", "/redoc", "/openapi.json"])
def test_P_01_there_are_no_docs_pages(server, prefix, page):
    assert server.get(prefix + page).status == 404


@pytest.mark.parametrize("method", ["GET", "OPTIONS"])
@pytest.mark.parametrize("url", ["/baby-tracker/", API + "sync", API + "health"])
def test_P_01_no_other_origin_is_allowed_in(server, method, url):
    reply = server.request(method, url, headers={"origin": "https://other.example",
                                                  "access-control-request-method": "POST"})
    assert not any(name.startswith("access-control-") for name in reply.headers)


# Health and a database that is away.

def test_N_06_health_says_ok_and_nothing_else_without_a_token(server, phone):
    reply = server.get(API + "health")
    assert (reply.status, reply.json()) == (200, {"ok": True})


def assert_away(server, phone=None):
    replies = [server.get(API + "health"), server.pair("0000000000"),
               server.post("sync", phone.body([item(entry())]) if phone else {}, token="made-up")]
    for reply in replies:
        assert (reply.status, reply.json()) == (503, {"code": "unavailable"})
        assert reply.headers["cache-control"] == "no-store"
    assert server.get("/baby-tracker/").status == 200


def test_D_08_without_a_database_the_api_answers_503_and_makes_none(server):
    assert_away(server)
    assert not server.path.exists()


def test_D_08_an_empty_file_gets_503_and_stays_empty(server):
    server.path.write_bytes(b"")
    assert_away(server)
    assert server.path.read_bytes() == b""


def test_D_08_a_database_emptied_while_it_is_open_gets_503(server, phone):
    assert server.get(API + "health").status == 200
    server.path.write_bytes(b"")
    assert server.get(API + "health").status == 503


def test_D_08_a_database_without_tables_gets_503_and_is_left_as_it_is(server):
    with closing(sqlite3.connect(server.path)) as db:
        db.execute("CREATE TABLE gone (x)")
        db.execute("DROP TABLE gone")
    before = server.path.read_bytes()
    assert before
    assert_away(server)
    assert server.path.read_bytes() == before


def test_D_08_a_damaged_database_gets_503_and_is_left_as_it_is(server):
    server.path.write_bytes(b"not a database " * 100)
    assert_away(server)
    assert server.path.read_bytes() == b"not a database " * 100


def test_D_08_another_programs_database_gets_503(server):
    with closing(sqlite3.connect(server.path)) as db:
        db.execute("CREATE TABLE other (x)")
    assert_away(server)


def test_D_08_a_database_another_program_holds_gets_503(server, phone):
    with closing(sqlite3.connect(server.path, autocommit=True)) as other:
        other.execute("BEGIN IMMEDIATE")  # the request waits 5 seconds for it
        reply = phone.send(phone.body([item(entry())]))
        other.execute("ROLLBACK")
    assert (reply.status, reply.json()) == (503, {"code": "unavailable"})
    assert server.version_count() == 0


def test_D_08_a_database_found_damaged_in_a_request_gets_503_and_is_checked_again(server, phone, monkeypatch):
    def damaged(db):
        raise sqlite3.DatabaseError("database disk image is malformed")

    with monkeypatch.context() as patch:
        patch.setattr(Store, "totals", damaged)
        reply = phone.send(phone.body([item(entry())]))
    assert (reply.status, reply.json()) == (503, {"code": "unavailable"})
    assert server.version_count() == 0
    opened = []
    monkeypatch.setattr(api, "Store", lambda path: opened.append(path) or Store(path))
    assert phone.send(phone.body([item(entry())])).status == 200
    assert opened == [server.path]


@pytest.mark.parametrize("url", [API + "nothing", API + "sync/more", API + "health/", "/baby-tracker/api"])
def test_D_02_a_post_to_an_unknown_call_is_not_found(server, url):
    reply = server.request("POST", url)
    assert (reply.status, reply.json()) == (404, {"code": "not-found"})


@pytest.mark.parametrize("method, call", [("POST", "health"), ("GET", "sync"), ("GET", "pair")])
def test_D_02_a_known_call_with_the_wrong_method_is_405(server, method, call):
    assert server.request(method, API + call).status == 405
