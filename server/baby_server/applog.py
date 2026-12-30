# Author: Sam Reed-Weidner
# Written: December 30, 2026
#
# Purpose: The server's log, built on Python's logging module. It goes to stderr only, without colours and without a
#          file: systemd's journal keeps and rotates it, and the service may write nowhere else.
#
# Modified:

from __future__ import annotations

import logging
import traceback
from pathlib import Path
from typing import ClassVar


class _Droppable(logging.StreamHandler):
    """ Writes lines to a stream that may be gone. """

    def handleError(self, record: logging.LogRecord) -> None:
        """ Drop a line that can't be written (stderr closed, a broken pipe): it must never stop a backup or a restore.

            Python's own way writes a traceback to stderr, and raises if stderr is closed.

            :param record: The line
        """


class AppLog:
    """ One log for the whole server. Nothing is written until start() is called, so tests stay quiet.

        Never log ids, what records hold, tokens, codes, what was sent or asked for, or an exception's text.
    """

    LAYOUT: ClassVar[str] = "%(asctime)s %(levelname)-8s %(module)s.%(funcName)s: %(message)s"
    CALLER: ClassVar[int] = 2  # stack levels up to the code that called AppLog
    OTHERS: ClassVar[tuple[str, ...]] = ("uvicorn", "asyncio")  # their lines can hold what was sent
    _log: ClassVar[logging.Logger] = logging.getLogger("baby_server")
    _log.propagate = False
    _log.addHandler(logging.NullHandler())

    @classmethod
    def start(cls) -> None:
        """ Write to stderr, and switch off the logs of the libraries in OTHERS. """
        cls.stop()
        to_stderr = _Droppable()
        to_stderr.setFormatter(logging.Formatter(cls.LAYOUT))
        cls._log.addHandler(to_stderr)
        cls._log.setLevel(logging.INFO)
        # Without a handler of their own, Python itself would print their warnings and tracebacks.
        for name in cls.OTHERS:
            other = logging.getLogger(name)
            other.addHandler(logging.NullHandler())
            other.propagate = False

    @classmethod
    def stop(cls) -> None:
        """ Stop writing. A handler that somebody else added stays. """
        for handler in [handler for handler in cls._log.handlers if isinstance(handler, _Droppable)]:
            cls._log.removeHandler(handler)
            handler.close()

    @classmethod
    def info(cls, message: str) -> None:
        """ Log a normal event.

            :param message: What happened
        """
        cls._log.info(message, stacklevel=cls.CALLER)

    @classmethod
    def warning(cls, message: str) -> None:
        """ Log something that was refused.

            :param message: What happened
        """
        cls._log.warning(message, stacklevel=cls.CALLER)

    @classmethod
    def error(cls, message: str) -> None:
        """ Log something that failed.

            :param message: What failed
        """
        cls._log.error(message, stacklevel=cls.CALLER)

    @staticmethod
    def where(error: Exception) -> str:
        """ Describe an exception without its text, which may quote data.

            :param error: Exception that was caught
            :return text: Its type and the last place inside this program, such as IntegrityError at store.py:105
        """
        here = Path(__file__).parent
        ours = [frame for frame in traceback.extract_tb(error.__traceback__) if Path(frame.filename).parent == here]
        if not ours:
            return type(error).__name__
        return f"{type(error).__name__} at {Path(ours[-1].filename).name}:{ours[-1].lineno}"
