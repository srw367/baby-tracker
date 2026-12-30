"""What may and may not be in the public repo (P-01, P-05; CLAUDE.md)."""

import re
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]


@pytest.mark.parametrize("name", ["server/host.env", "baby.sqlite", "server/baby.sqlite-wal", "baby.sqlite-shm",
                                  "baby.sqlite.before-step-2", "baby-2027-01-15.sqlite"])
def test_P_01_P_05_git_ignores_databases_and_the_host_file(name):
    result = subprocess.run(["git", "check-ignore", "--no-index", "-q", name], cwd=REPO)
    assert result.returncode == 0, f"{name} could be committed"


def tracked_files():
    names = subprocess.run(["git", "ls-files", "-z"], cwd=REPO, capture_output=True, check=True).stdout
    for name in names.decode().split("\0"):
        if name and (REPO / name).is_file():
            try:
                yield name, (REPO / name).read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue  # pictures


# A private or private-network address, a machine name on the private network, or somebody's home folder.
# The made-up `pi`, `user`, `name`, `runner`, `you` and `me` folders are allowed.
PRIVATE = re.compile(
    r"\b(?:192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+)\b"
    r"|\b[a-z0-9-]+\.[a-z0-9-]+\.ts\.net\b"
    r"|(?:(?<![\w/])/home/|(?<![\w/])/Users/|\b[A-Z]:[\\/]+Users[\\/]+)"
    r"(?!(?:pi|user|name|runner|you|me)\b)[A-Za-z][A-Za-z0-9._-]+")


def test_P_01_P_05_no_committed_file_names_the_real_machine_or_a_home_folder():
    found = [f"{name}: {match.group()}" for name, text in tracked_files() for match in PRIVATE.finditer(text)]
    assert not found, found


def test_P_05_the_deploy_files_hold_no_port_number():
    folder = REPO / "server" / "systemd"
    files = sorted(folder.glob("*"))
    assert files, "server/systemd is missing"
    for path in files:
        assert not re.search(r"(?:127\.0\.0\.1:|--port[ =])\d", path.read_text(encoding="utf-8")), path.name
