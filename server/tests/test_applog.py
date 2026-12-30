# Author: Sam Reed-Weidner
# Written: December 30, 2026
#
# Purpose: Tests for the server's log
#
# Modified:

from __future__ import annotations

import logging
from collections.abc import Iterator
from pathlib import Path

import pytest

from baby_server.api import Refused, check_protocol
from baby_server.applog import AppLog

# ---- fixtures ----


@pytest.fixture
def others() -> Iterator[None]:
    """ Puts uvicorn's and asyncio's loggers back as they were, after start() has silenced them. """
    loggers = [logging.getLogger(name) for name in ("uvicorn", "asyncio")]
    before = [(list(logger.handlers), logger.propagate) for logger in loggers]
    yield
    for logger, (handlers, propagate) in zip(loggers, before, strict=True):
        logger.handlers[:], logger.propagate = handlers, propagate


# ---- tests ----


def test_P_09_lines_name_their_level_and_caller(others: None, capsys: pytest.CaptureFixture[str]) -> None:
    """ Each line says how serious it is and where it came from, on stderr and without colours. """
    AppLog.start()
    AppLog.info("one")
    AppLog.warning("two")
    AppLog.error("three")
    out, err = capsys.readouterr()
    lines = err.splitlines()
    assert out == "" and "\033" not in err
    assert [line.split()[2] for line in lines] == ["INFO", "WARNING", "ERROR"]
    assert all("test_applog.test_P_09_lines_name_their_level_and_caller:" in line for line in lines)


def test_P_09_silent_until_started_and_after_stop(others: None, capsys: pytest.CaptureFixture[str]) -> None:
    """ Logging before start() or after stop() does nothing. """
    AppLog.error("not shown")
    AppLog.start()
    AppLog.stop()
    AppLog.error("not shown either")
    assert capsys.readouterr() == ("", "")


def test_P_09_starting_again_doubles_no_line(others: None, capsys: pytest.CaptureFixture[str]) -> None:
    """ One line, however often start() is called. """
    AppLog.start()
    AppLog.start()
    AppLog.info("once")
    assert capsys.readouterr().err.count("once") == 1


def test_P_09_nothing_is_written_to_a_file(others: None, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """ systemd's journal keeps the lines; the service may write nowhere else. """
    monkeypatch.chdir(tmp_path)
    AppLog.start()
    AppLog.info("one")
    assert list(tmp_path.iterdir()) == []
    ours = [handler for handler in logging.getLogger("baby_server").handlers
            if not type(handler).__module__.startswith("_pytest")]  # pytest listens to a log that hands nothing on
    assert not any(isinstance(handler, logging.FileHandler) for handler in ours)


def test_P_09_other_programs_logs_are_silenced(others: None, capsys: pytest.CaptureFixture[str]) -> None:
    """ uvicorn's and asyncio's warnings can hold what was sent. """
    AppLog.start()
    for name in ("uvicorn", "uvicorn.error", "asyncio"):
        logging.getLogger(name).error("made-up detail")
    assert capsys.readouterr() == ("", "")


def test_P_09_where_gives_the_type_and_our_place_but_no_message() -> None:
    """ An exception's message may quote data. """
    with pytest.raises(Refused) as caught:
        check_protocol(0)
    described = AppLog.where(caught.value)
    assert described.startswith("Refused at api.py:") and described.rsplit(":", 1)[1].isdigit()
    assert "app-older" not in described


def test_P_09_where_names_only_the_type_of_an_error_from_elsewhere() -> None:
    """ No line of another program's is given. """
    with pytest.raises(ValueError) as caught:
        raise ValueError("made-up detail")
    assert AppLog.where(caught.value) == "ValueError"
