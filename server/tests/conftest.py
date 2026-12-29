import pytest

from api_client import Server
from baby_server import store


def pytest_addoption(parser):
    parser.addoption("--long", action="store_true", help="run 20 times as many random histories")


@pytest.fixture
def times(request):
    """How much longer the random runs are."""
    return 20 if request.config.getoption("--long") else 1


@pytest.fixture
def path(tmp_path):
    return tmp_path / "baby.sqlite"


@pytest.fixture
def db(path):
    connection = store.open_store(path)
    yield connection
    connection.close()


@pytest.fixture
def app_files(tmp_path):
    """A made-up build of the app, with a file beside it that must never be served."""
    folder = tmp_path / "app"
    contents = {
        "index.html": b"<!doctype html><title>Made up</title>", "sw.js": b"// made-up worker",
        "manifest.webmanifest": b'{"name": "Made up"}', "assets/app.js": b"export {}",
        "assets/app.css": b"body {}", "icons/icon.png": b"\x89PNG made up", "icons/icon.svg": b"<svg/>",
    }
    for name, content in contents.items():
        (folder / name).parent.mkdir(parents=True, exist_ok=True)
        (folder / name).write_bytes(content)
    (tmp_path / "secret.txt").write_bytes(b"outside the app folder")
    return folder


@pytest.fixture
def server(path, app_files):
    return Server(path, app_files)


@pytest.fixture
def phone(server, capsys):
    """A connected phone."""
    return server.connect(capsys)
