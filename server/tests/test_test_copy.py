"""A TEST copy of the server beside the real one, with nothing shared (#260; design sections
8 and 13; P-05, P-06, N-06).

install.sh runs for real here, in a temporary folder that stands for the Pi's /opt, /var/lib and /etc. The commands
that need root are stand-ins that only note how they were called.
"""

import os
import re
import shlex
import shutil
import subprocess

import pytest

import ops
from baby_server import deploy, restore
from baby_server.backup import Problem

POSIX = pytest.mark.skipif(os.name != "posix", reason="runs install.sh with sh; CI runs it on Linux")
REAL, TEST = "baby-server", "baby-server-test"
REAL_UNITS = {"baby-server.socket", "baby-server.service", "baby-backup.service", "baby-backup.timer",
              "baby-restore-test.service", "baby-restore-test.timer"}
TEST_UNITS = {"baby-server-test.socket", "baby-server-test.service", "baby-server-test-backup.service",
              "baby-server-test-backup.timer", "baby-server-test-restore-test.service",
              "baby-server-test-restore-test.timer"}
REAL_ENV = {"BT_PORT": "8400", "BT_HTTPS_PORT": "8450", "BT_DRIVE": "/mnt/baby-backup"}
TEST_ENV = {"BT_NAME": TEST, "BT_PORT": "8401", "BT_HTTPS_PORT": "8451", "BT_DRIVE": "/mnt/baby-backup-test"}

STUBS = {
    "id": '[ "$1" = -u ] && { echo 0; exit 0; }; exit 1',
    "useradd": 'echo "useradd $*" >> "$ROOT/calls"',
    "install": 'echo "install $*" >> "$ROOT/calls"; for a; do case $a in "$ROOT"/*) mkdir -p "$a";; esac; done',
    "chown": "exit 0",
    "systemctl": 'echo "systemctl $*" >> "$ROOT/calls"',
    "python3": 'for a; do last=$a; done; mkdir -p "$last/bin"\n'
               'printf "#!/bin/sh\\nexit 0\\n" > "$last/bin/python"; chmod +x "$last/bin/python"',
}


class Card:
    """A made-up SD card."""

    def __init__(self, tmp_path):
        self.root = tmp_path / "card"
        self.units = self.root / "etc" / "systemd" / "system"
        self.units.mkdir(parents=True)
        self.bin = tmp_path / "bin"
        self.bin.mkdir()
        for name, body in STUBS.items():
            (self.bin / name).write_text(f"#!/bin/sh\n{body}\n", encoding="utf-8", newline="\n")
            (self.bin / name).chmod(0o755)
        self.tmp_path, self.count = tmp_path, 0

    def install(self, values, lines="", app=None):
        self.count += 1
        release = self.tmp_path / f"release-{self.count}"
        shutil.copytree(ops.SERVER / "systemd", release / "server" / "systemd")
        shutil.copy(ops.SERVER / "requirements.txt", release / "server")
        app = app or ("Baby TEST" if values.get("BT_NAME") == TEST else "Baby Tracker")  # the build that fits
        (release / "app").mkdir()
        (release / "app" / "manifest.webmanifest").write_text(f'{{\n  "name": "{app}"\n}}\n', encoding="utf-8")
        script = (ops.SERVER / "install.sh").read_text(encoding="utf-8")
        for folder in ("/opt/", "/var/lib/", "/etc/systemd/system"):
            script = script.replace(folder, f"{self.root}{folder}")
        (release / "server" / "install.sh").write_text(script, encoding="utf-8", newline="\n")
        env = "".join(f"{key}={value}\n" for key, value in values.items()) + lines
        (release / "server" / "host.env").write_text(env, encoding="utf-8", newline="\r\n")  # written on Windows
        return subprocess.run(["sh", str(release / "server" / "install.sh")], capture_output=True, text=True,
                              timeout=60, env=dict(os.environ, ROOT=str(self.root),
                                                   PATH=f"{self.bin}{os.pathsep}{os.environ['PATH']}"))

    def installed(self):
        return {path.name: path.read_text(encoding="utf-8") for path in self.units.iterdir()}

    def calls(self):
        path = self.root / "calls"
        return path.read_text(encoding="utf-8") if path.exists() else ""


@pytest.fixture
def card(tmp_path):
    return Card(tmp_path)


@POSIX
@pytest.mark.parametrize("values", [REAL_ENV, dict(REAL_ENV, BT_NAME=REAL)], ids=["no-name", "named"])
def test_N_06_the_real_server_keeps_its_names(card, values):
    result = card.install(values)
    assert result.returncode == 0, result.stderr
    units = card.installed()
    assert set(units) == REAL_UNITS
    service = units["baby-server.service"]
    for line in ("Requires=baby-server.socket", "User=baby-server", "Group=baby-server",
                 "WorkingDirectory=/opt/baby-server/current/server", "ReadWritePaths=/var/lib/baby-server"):
        assert line in service.splitlines()
    assert "ReadWritePaths=/var/lib/baby-server -/mnt/baby-backup" in units["baby-backup.service"]
    # As the files are in the repo, with only the port and the drive filled in.
    for name, text in units.items():
        source = (ops.SERVER / "systemd" / name).read_text(encoding="utf-8")
        assert text == source.replace("@PORT@", "8400").replace("@DRIVE@", "/mnt/baby-backup")
    assert "useradd --system --user-group --no-create-home --shell /usr/sbin/nologin baby-server\n" in card.calls()


@POSIX
def test_P_05_P_06_N_06_a_TEST_copy_shares_nothing_with_the_real_server(card):
    assert card.install(REAL_ENV).returncode == 0
    real = card.installed()
    newest = os.readlink(card.root / "opt" / REAL / "newest")
    before = card.calls()

    result = card.install(TEST_ENV)
    assert result.returncode == 0, result.stderr
    units = card.installed()
    assert set(units) == REAL_UNITS | TEST_UNITS
    assert {name: units[name] for name in REAL_UNITS} == real
    assert os.readlink(card.root / "opt" / REAL / "newest") == newest
    calls = card.calls()[len(before):]
    for text in [calls, *(units[name] for name in TEST_UNITS)]:
        # Every mention of the server is the TEST one's, and none is of the real drive or port.
        assert not re.search(r"baby-server(?!-test)|baby-backup(?!-test)|:8400\b", text), text
    assert "Requires=baby-server-test.socket" in units["baby-server-test.service"]
    assert "User=baby-server-test" in units["baby-server-test.service"]
    assert "--db /var/lib/baby-server-test/baby.sqlite" in units["baby-server-test-backup.service"]
    assert "ListenStream=127.0.0.1:8401" in units["baby-server-test.socket"]
    assert (card.root / "var" / "lib" / TEST).is_dir()


@POSIX
@pytest.mark.parametrize("line", ["BT_NAME=baby", "BT_NAME=", "BT_NAME=baby-server-test ", "BT_NAME = baby-server-test",
                                  " BT_NAME=baby-server-test", "BT_NAME=baby-server-test2",
                                  "BT_NAME=baby-server\nBT_NAME=baby-server-test"])
def test_P_05_install_refuses_any_other_name_and_changes_nothing(card, line):
    result = card.install(REAL_ENV, lines=line + "\n")
    assert result.returncode != 0 and "BT_NAME" in result.stderr
    assert not card.installed() and not card.calls()


@POSIX
@pytest.mark.parametrize("change", [{"BT_DRIVE": "/mnt/baby-backup"}, {"BT_DRIVE": "/mnt/baby-backup/"},
                                    {"BT_DRIVE": "/mnt/baby-backup/test"}, {"BT_DRIVE": "/srv/real-drive"},
                                    {"BT_DRIVE": "/srv/real-drive/test"}, {"BT_DRIVE": "/srv"}, {"BT_PORT": "8400"},
                                    {"BT_HTTPS_PORT": "8450"}],
                         ids=["default-drive", "slash", "inside", "real-drive", "inside-real", "around-real",
                              "real-port", "real-https-port"])
def test_P_05_P_06_a_TEST_copy_never_takes_the_real_drive_or_port(card, change):
    assert card.install(dict(REAL_ENV, BT_DRIVE="/srv/real-drive")).returncode == 0
    units, calls = card.installed(), card.calls()
    result = card.install(dict(TEST_ENV, **change))
    assert result.returncode != 0 and next(iter(change)) in result.stderr
    assert card.installed() == units and card.calls() == calls


@POSIX
@pytest.mark.parametrize("change", [{"BT_DRIVE": "/mnt/baby-backup-test"}, {"BT_DRIVE": "/mnt/baby-backup-test/in"},
                                    {"BT_PORT": "8401"}, {"BT_HTTPS_PORT": "8451"}],
                         ids=["drive", "inside", "port", "https-port"])
def test_P_05_P_06_the_real_server_installed_second_takes_nothing_of_the_TEST_copy(card, change):
    assert card.install(TEST_ENV).returncode == 0
    units, calls = card.installed(), card.calls()
    result = card.install(dict(REAL_ENV, **change))
    assert result.returncode != 0 and next(iter(change)) in result.stderr
    assert card.installed() == units and card.calls() == calls


def assert_nothing_was_made(card):
    assert not card.installed() and not card.calls()
    assert not (card.root / "opt").exists() and not (card.root / "var").exists()


BAD_SETTINGS = {
    "BT_PORT": ["", "BT_PORT=", "BT_PORT=8400x", "BT_PORT= 8400", "BT_PORT=8400 ", "BT_PORT=1023", "BT_PORT=65536",
                "BT_PORT=99999999999999999999", "BT_PORT=08400", " BT_PORT=8400", "BT_PORT = 8400",
                "BT_PORT=8400\nBT_PORT=8400", "BT_PORT=8400\nBT_PORT=8402"],
    "BT_HTTPS_PORT": ["", "BT_HTTPS_PORT=443", "BT_HTTPS_PORT=8443", "BT_HTTPS_PORT=10000", "BT_HTTPS_PORT=8400",
                      "BT_HTTPS_PORT=80", "BT_HTTPS_PORT=84a0", "BT_HTTPS_PORT=8450\nBT_HTTPS_PORT=8452"],
    "BT_DRIVE": ["", "BT_DRIVE=", "BT_DRIVE=mnt/drive", "BT_DRIVE=/mnt/drive/", "BT_DRIVE=/", "BT_DRIVE=/mnt//drive",
                 "BT_DRIVE=/mnt/../drive", "BT_DRIVE=/mnt/./drive", "BT_DRIVE=/mnt/my drive", "BT_DRIVE='/mnt/drive'",
                 'BT_DRIVE="/mnt/drive"', "BT_DRIVE=/mnt/a|b", "BT_DRIVE=/mnt/a&b", "BT_DRIVE=/mnt/drive # USB",
                 "BT_DRIVE=/mnt/drive\nBT_DRIVE=/mnt/drive"],
}


@POSIX
@pytest.mark.parametrize("key,line", [(key, line) for key, lines in BAD_SETTINGS.items() for line in lines])
def test_P_05_P_06_N_06_install_reads_every_setting_strictly_and_changes_nothing(card, key, line):
    result = card.install({k: v for k, v in REAL_ENV.items() if k != key}, lines=line + "\n")
    assert result.returncode == 1 and key in result.stderr, result.stderr
    assert_nothing_was_made(card)


@POSIX
def test_N_06_a_missing_last_newline_and_comments_are_fine(card):
    result = card.install({"BT_PORT": "1024", "BT_HTTPS_PORT": "65535"},
                          lines="# BT_PORT=1 and BT_DRIVE are explained here\nBT_PI=made-up\nBT_DRIVE=/mnt/a_b-1.x")
    assert result.returncode == 0, result.stderr
    assert "ListenStream=127.0.0.1:1024" in card.installed()["baby-server.socket"]


@POSIX
@pytest.mark.parametrize("values,app", [(REAL_ENV, "Baby TEST"), (TEST_ENV, "Baby Tracker")], ids=["real", "test"])
def test_P_05_N_06_install_refuses_an_app_that_does_not_fit_the_name(card, values, app):
    result = card.install(values, app=app)
    assert result.returncode == 1 and "BT_NAME" in result.stderr and "Baby TEST" in result.stderr
    assert_nothing_was_made(card)


@POSIX
def test_N_06_a_unit_that_cannot_be_written_stops_the_install(card):
    broken = card.bin / "sed"
    broken.write_text(f'#!/bin/sh\ncase "$*" in *@PORT@*) exit 4;; esac\nexec {shutil.which("sed")} "$@"\n',
                      encoding="utf-8", newline="\n")
    broken.chmod(0o755)
    result = card.install(REAL_ENV)
    assert result.returncode != 0 and "Installed in" not in result.stdout
    assert not REAL_UNITS & set(card.installed())
    assert "daemon-reload" not in card.calls()


# The Python follows the folder of the database: /var/lib/<name>/baby.sqlite.

@pytest.mark.parametrize("folder,name", [(REAL, REAL), (TEST, TEST), ("made-up", REAL)])
def test_N_06_printed_commands_are_for_the_server_whose_database_it_is(tmp_path, folder, name, monkeypatch):
    database = tmp_path / folder / "baby.sqlite"
    database.parent.mkdir()
    assert f"sudo -u {name} " in restore.Restore.command_line(database, tmp_path / "copy.sqlite")

    def refuse(*_):
        raise PermissionError

    monkeypatch.setattr(restore.Restore, "MOVE_TRIES", 1)
    monkeypatch.setattr(restore.os, "rename", refuse)
    with pytest.raises(Problem, match=f"systemctl restart {name}`"):
        restore.Restore._move(database, tmp_path / "aside")


@pytest.mark.parametrize("name", [REAL, TEST])
def test_N_06_the_wrong_user_is_told_the_right_one(tmp_path, name, capsys, monkeypatch):
    home = ops.Home(tmp_path / "home")
    home.db = tmp_path / name / "baby.sqlite"
    monkeypatch.setattr("baby_server.cli.CommandLine._is_the_wrong_user", lambda args: True)
    assert f"sudo -u {name} " in ops.run(home, "check", capsys=capsys, monkeypatch=monkeypatch).refused().err


def release_folder(folder, name):
    release = folder / name
    for part in deploy.Deploy.NEEDED:
        (release / part).parent.mkdir(parents=True, exist_ok=True)
        (release / part).write_text("made up\n", encoding="utf-8")
    return release


@pytest.mark.parametrize("name", [REAL, TEST])
def test_N_06_deploy_restarts_and_names_only_its_own_server(tmp_path, name, monkeypatch):
    database = tmp_path / name / "baby.sqlite"
    database.parent.mkdir()
    ran = []
    monkeypatch.setattr(deploy, "_refuse_if_funnel_is_on", lambda: None)
    monkeypatch.setattr(deploy, "_point", lambda link, release: None)
    monkeypatch.setattr(deploy, "_health", lambda port: None)
    monkeypatch.setattr(deploy.subprocess, "run",
                        lambda words: ran.append(words) or subprocess.CompletedProcess(words, 0))
    with pytest.raises(Problem, match=f"journalctl -u {name}`"):
        deploy.Deploy(database, release_folder(tmp_path, "new"), tmp_path / "current", 8400, 0, 0, None).run()
    assert ran == [["systemctl", "restart", name]]


@pytest.mark.parametrize("database_of,link_of", [(REAL, TEST), (TEST, REAL), ("made-up", TEST)])
def test_P_05_N_06_deploy_refuses_one_servers_database_with_the_others_link(tmp_path, database_of, link_of):
    database = tmp_path / database_of / "baby.sqlite"
    database.parent.mkdir()
    (tmp_path / link_of).mkdir(exist_ok=True)
    link = tmp_path / link_of / "current"
    with pytest.raises(Problem, match="Nothing was changed"):
        deploy.Deploy(database, release_folder(tmp_path, "new"), link, 8400, 0, 0, ["never-run"]).run()
    assert not link.exists()


@pytest.mark.parametrize("database_of,release_of", [(REAL, TEST), (TEST, REAL), ("made-up", TEST)])
def test_P_05_N_06_deploy_refuses_a_release_from_the_other_servers_folder(tmp_path, database_of, release_of):
    database = tmp_path / database_of / "baby.sqlite"
    database.parent.mkdir()
    release = release_folder(tmp_path / release_of / "releases", "new")
    with pytest.raises(Problem, match="Nothing was changed") as refused:
        deploy.Deploy(database, release, tmp_path / "current", 8400, 0, 0, ["never-run"]).run()
    assert str(release.resolve()) in str(refused.value)
    assert not (tmp_path / "current").exists()


@pytest.mark.parametrize("name", [REAL, TEST])
def test_N_06_the_restore_line_after_a_failed_deploy_uses_the_new_releases_code(tmp_path, name, monkeypatch):
    """The new release may have changed the database's layout, so only its code is sure to read the copy."""
    home = ops.Home(tmp_path / "home")
    folder = tmp_path / name
    shutil.copytree(home.db.parent, folder)
    database = folder / home.db.name
    old, new = release_folder(tmp_path, "old"), release_folder(tmp_path, "new")
    link = tmp_path / "current"
    try:
        os.symlink(old, link, target_is_directory=True)
    except OSError:
        pytest.skip("this computer may not make links; CI runs this on Linux")
    monkeypatch.setattr(deploy.Deploy, "_starts", lambda *_: False)
    with pytest.raises(Problem) as failed:
        deploy.Deploy(database, new, link, 8400, 0, 0, ["never-run"]).run()
    line = str(failed.value).splitlines()[-1].strip()
    assert line.startswith(f"cd {shlex.quote(str(new.resolve() / 'server'))} && sudo -u {name} ")


def test_P_07_a_restore_without_a_drive_does_not_ask_about_the_drive(tmp_path):
    home = ops.Home(tmp_path / "home")
    copy = tmp_path / "copy.sqlite"
    shutil.copy(home.db, copy)
    said = restore.Restore(home.db, copy, None, 0).run()
    assert "Restored." in said and "drive" not in said.lower() and "marker" not in said.lower()
