import pytest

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
