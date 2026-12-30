"""The start command and deploy (design sections 1 and 7; N-06, N-08, P-05, P-09). See ops.py."""

import json
import os
import shutil
import socket
import stat
import subprocess
import sys
from contextlib import closing

import pytest

import ops

POSIX = pytest.mark.skipif(os.name != "posix", reason="needs file modes or inherited sockets; CI runs it on Linux")


@pytest.fixture
def home(tmp_path):
    return ops.Home(tmp_path / "home")


def test_N_06_serve_starts_the_server_with_the_apps_files(home, app_files):
    with ops.Running(home, app_files) as server:
        assert ops.health(server.port) == 200
        assert b"Made up" in ops.fetch(server.port, "/baby-tracker/")[1]


def test_P_09_P_05_serve_opens_only_the_named_port_on_127_0_0_1(home, app_files, tmp_path):
    sockets = tmp_path / "sockets.log"
    with ops.Running(home, app_files, BT_SOCKETS=sockets) as server:
        ops.health(server.port)
    lines = sockets.read_text().splitlines()
    bound = {line.split(" ", 1)[1] for line in lines if line.startswith("socket.bind") and not line.endswith(", 0)")}
    assert bound == {f"('127.0.0.1', {server.port})"}
    assert all("'127.0.0.1'" in line or "'::1'" in line for line in lines), lines


def test_N_06_serve_without_a_database_answers_503_and_makes_none(home, app_files):
    home.db = home.db.with_name("not-yet.sqlite")
    with ops.Running(home, app_files) as server:
        assert ops.health(server.port) == 503
        assert ops.fetch(server.port, "/baby-tracker/")[0] == 200
    assert not home.db.exists()


def test_N_06_serve_with_a_damaged_database_still_starts_and_answers_503(home, app_files):
    ops.truncate(home.db)
    with ops.Running(home, app_files) as server:
        assert ops.health(server.port) == 503


def test_N_06_serve_without_a_port_or_a_socket_from_systemd_is_refused(home, app_files, monkeypatch):
    monkeypatch.delenv("LISTEN_FDS", raising=False)
    ops.process(home, "serve", "--app", app_files, "--version", "0.4.0", timeout=20).refused()


@POSIX
def test_N_06_serve_without_a_port_uses_the_socket_that_systemd_holds(home, app_files):
    with socket.socket() as held:
        held.bind(("127.0.0.1", ops.free_port()))
        held.listen()
        port = held.getsockname()[1]
        words = ops.command(home, "serve", "--app", app_files, "--version", "0.4.0")
        # systemd passes the socket as file descriptor 3 and says so in LISTEN_PID and LISTEN_FDS.
        process = subprocess.Popen(
            ["sh", "-c", 'LISTEN_PID=$$ LISTEN_FDS=1 exec "$@"', "sh", *words],
            preexec_fn=lambda: os.dup2(held.fileno(), 3), pass_fds=[3], env=ops.environment(home),
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            assert ops.wait_for(lambda: ops.health(port) == 200 or process.poll() is not None)
            assert process.poll() is None
        finally:
            process.kill()
            process.wait()


@POSIX
def test_P_05_phones_add_makes_a_database_only_its_owner_can_read(home):
    home.db = home.db.with_name("new.sqlite")
    ops.process(home, "phones", "add", "iphone", umask=0).ok()
    for path in home.db.parent.glob("new.sqlite*"):
        assert stat.S_IMODE(path.stat().st_mode) & 0o077 == 0, path


@POSIX
def test_P_05_every_command_runs_with_umask_077(home, capsys, monkeypatch):
    old = os.umask(0o022)
    try:
        ops.run(home, "phones", "list", capsys=capsys, monkeypatch=monkeypatch).ok()
        assert os.umask(0o022) == 0o077
    finally:
        os.umask(old)


# Deploy. The fake here is only systemd: the restart command really stops and starts `serve`.

RESTART = '''
import os, shutil, signal, subprocess, sys
from pathlib import Path
here = Path(__file__).parent
settings = {settings}
seen = here / "database-folder-at-first-restart"
if not seen.exists():
    shutil.copytree(settings["data"], seen)
pid = here / "server.pid"
if pid.exists():
    try:
        os.kill(int(pid.read_text()), signal.SIGTERM)
    except OSError:
        pass
    import time
    time.sleep(0.5)
release = Path(settings["current"]).resolve()
version = (release / "version.txt").read_text().strip()
env = dict(os.environ, PYTHONPATH=str(release / "server"), PYTHONDONTWRITEBYTECODE="1")
process = subprocess.Popen(
    [sys.executable, "-m", "baby_server.cli", "--db", settings["db"], "serve", "--app", str(release / "app"),
     "--version", version, "--port", settings["port"]],
    cwd=release / "server", env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL, start_new_session=True)
pid.write_text(str(process.pid))
'''


def make_release(folder, name, broken=False):
    release = folder / name
    shutil.copytree(ops.SERVER / "baby_server", release / "server" / "baby_server",
                    ignore=shutil.ignore_patterns("__pycache__"))
    (release / "app").mkdir()
    (release / "app" / "index.html").write_text(f"<!doctype html><title>{name}</title>", encoding="utf-8")
    (release / "version.txt").write_text("0.4.0\n", encoding="utf-8")
    if broken:
        (release / "server" / "baby_server" / "api.py").write_text("raise RuntimeError('made-up fault')\n",
                                                                   encoding="utf-8")
    return release


class Pi:
    def __init__(self, tmp_path, home):
        self.home, self.folder = home, tmp_path / "releases"
        self.folder.mkdir()
        self.old = make_release(self.folder, "old-release")
        self.current = self.folder / "current"
        try:
            os.symlink(self.old, self.current, target_is_directory=True)
        except OSError:
            pytest.skip("this computer may not make links; CI runs this on Linux")
        self.port = ops.free_port()
        self.script = tmp_path / "restart" / "restart.py"
        self.script.parent.mkdir()
        settings = {"data": str(home.db.parent), "current": str(self.current), "db": str(home.db),
                    "port": str(self.port)}
        self.script.write_text(RESTART.replace("{settings}", json.dumps(settings)), encoding="utf-8")
        self.restart()
        assert ops.wait_for(lambda: self.serving() == "old-release"), "the old release does not start"

    def restart(self):
        subprocess.run([sys.executable, str(self.script)], check=True, env=ops.environment(self.home), timeout=30)

    def serving(self):
        if ops.health(self.port) != 200:
            return None
        body = ops.fetch(self.port, "/baby-tracker/")[1].decode()
        return body.split("<title>")[1].split("</title>")[0]

    def deploy(self, release):
        snapshot = self.script.parent / "database-folder-at-first-restart"
        shutil.rmtree(snapshot, ignore_errors=True)
        return ops.process(self.home, "deploy", release, "--current", self.current, "--port", self.port,
                           "--wait", "8", "--restart", sys.executable, self.script, timeout=90)

    def copied_before_the_restart(self):
        """Sound database files that were there when the service was first restarted, beside the live one."""
        folder = self.script.parent / "database-folder-at-first-restart"
        copies = [p for p in folder.rglob("*") if p.is_file() and not p.name.endswith(("-wal", "-shm"))
                  and p.name != self.home.db.name and p.read_bytes().startswith(b"SQLite format 3")]
        return [p for p in copies if self.home.bodies(p) == self.home.bodies()]

    def stop(self):
        pid = self.script.parent / "server.pid"
        if pid.exists():
            try:
                os.kill(int(pid.read_text()), 15)
            except OSError:
                pass


@pytest.fixture
def pi(tmp_path, home):
    made = Pi(tmp_path, home)
    with closing(made):
        yield made


Pi.close = Pi.stop


def test_N_06_deploy_switches_to_a_release_that_starts(pi):
    new = make_release(pi.folder, "new-release")
    pi.deploy(new).ok()
    assert pi.current.resolve() == new.resolve()
    assert ops.wait_for(lambda: pi.serving() == "new-release")
    assert pi.old.is_dir(), "the old release stays, to go back to"


def test_N_06_N_07_deploy_copies_the_database_before_the_update(pi):
    pi.deploy(make_release(pi.folder, "new-release")).ok()
    assert pi.copied_before_the_restart()


def test_N_06_a_release_that_does_not_start_leaves_the_old_one_running(pi):
    before = pi.home.bodies()
    result = pi.deploy(make_release(pi.folder, "broken-release", broken=True))
    result.refused()
    assert pi.current.resolve() == pi.old.resolve()
    assert ops.wait_for(lambda: pi.serving() == "old-release")
    assert pi.home.bodies() == before


@pytest.mark.parametrize("state", ["missing", "empty", "no-app"])
def test_N_06_deploy_refuses_what_is_no_release_and_restarts_nothing(pi, state):
    release = pi.folder / "half"
    if state == "empty":
        release.mkdir()
    elif state == "no-app":
        shutil.rmtree(make_release(pi.folder, "half") / "app")
    pid = (pi.script.parent / "server.pid").read_text()
    pi.deploy(release).refused()
    assert pi.current.resolve() == pi.old.resolve()
    assert (pi.script.parent / "server.pid").read_text() == pid
    assert pi.serving() == "old-release"


def test_N_06_deploy_does_not_update_over_a_damaged_database(pi):
    pid = pi.script.parent / "server.pid"
    before = pid.read_text()
    os.kill(int(before), 15)
    assert ops.wait_for(lambda: ops.health(pi.port) is None)
    ops.truncate(pi.home.db)
    pi.deploy(make_release(pi.folder, "new-release")).refused()
    assert pi.current.resolve() == pi.old.resolve()
    assert pid.read_text() == before


# The systemd units, read as text. What systemd does with them is shown on the Pi (piece 8).

UNITS = ops.SERVER / "systemd"


def unit(name):
    """{(section, key): [values]} of server/systemd/<name>."""
    path = UNITS / name
    assert path.is_file(), f"server/systemd/{name} is missing"
    found, section = {}, None
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("["):
            section = line.strip("[]")
        elif line and not line.startswith(("#", ";")):
            key, _, value = line.partition("=")
            found.setdefault((section, key.strip()), []).append(value.strip())
    return found


SERVICES = ["baby-server.service", "baby-backup.service", "baby-restore-test.service"]


@pytest.mark.parametrize("name", SERVICES)
def test_P_05_each_service_runs_as_its_own_user_with_umask_077(name):
    service = unit(name)
    user = service[("Service", "User")][-1]
    assert user and user not in ("root", "pi")
    assert user == unit("baby-server.service")[("Service", "User")][-1]
    assert service[("Service", "UMask")] == ["0077"]
    assert service[("Service", "NoNewPrivileges")] in (["yes"], ["true"])


@pytest.mark.parametrize("name", SERVICES)
def test_P_09_no_service_has_a_way_out_of_the_pi(name):
    service = unit(name)
    assert service[("Service", "IPAddressDeny")] == ["any"]
    assert all(value in ("localhost", "127.0.0.0/8", "::1/128")
               for line in service.get(("Service", "IPAddressAllow"), []) for value in line.split())


@pytest.mark.parametrize("name,words", [("baby-server.service", ["serve"]),
                                        ("baby-backup.service", ["backup", "--drive"]),
                                        ("baby-restore-test.service", ["restore-test", "--drive"])])
def test_N_06_each_service_runs_its_command(name, words):
    command = unit(name)[("Service", "ExecStart")][-1]
    assert "baby_server.cli" in command and "--db" in command
    for word in words:
        assert word in command.split()


def test_P_06_every_unit_that_runs_a_command_keeps_no_output_back():
    # A line left in Python's buffer on a broken stderr fails the flush at exit: the process ends with 120.
    names = [path.name for path in sorted(UNITS.glob("*.service"))
             if "baby_server.cli" in path.read_text(encoding="utf-8")]
    assert set(names) >= set(SERVICES)
    for name in names:
        assert "PYTHONUNBUFFERED=1" in unit(name)[("Service", "Environment")], name


def test_N_06_the_server_restarts_after_a_crash_and_has_a_memory_limit():
    service = unit("baby-server.service")
    assert service[("Service", "Restart")][-1] in ("always", "on-failure")
    assert service[("Unit", "StartLimitIntervalSec")] == ["0"]
    assert service.get(("Service", "MemoryMax"))


def test_N_06_P_05_the_socket_unit_holds_the_port_on_127_0_0_1_only():
    socket_unit = unit("baby-server.socket")
    # The number comes from server/host.env, which git ignores; the install puts it in place of @PORT@.
    assert socket_unit[("Socket", "ListenStream")] == ["127.0.0.1:@PORT@"]
    assert socket_unit[("Socket", "TriggerLimitIntervalSec")] == ["0"]
    assert socket_unit[("Install", "WantedBy")] == ["sockets.target"]


@pytest.mark.parametrize("name,calendar", [("baby-backup.timer", ("daily", "*-*-*")),
                                           ("baby-restore-test.timer", ("weekly", "Mon", "Sun", "Sat"))])
def test_P_06_P_07_the_timers_make_a_missed_run_up(name, calendar):
    timer = unit(name)
    assert timer[("Timer", "Persistent")] in (["true"], ["yes"])
    assert timer[("Timer", "OnCalendar")][-1].startswith(calendar)
    assert timer[("Install", "WantedBy")] == ["timers.target"]


@pytest.mark.parametrize("command", ["serve", "deploy", "backup", "restore", "restore-test", "check"])
def test_N_08_P_07_the_readme_shows_how_to_run_each_command(command):
    text = (ops.SERVER / "README.md").read_text(encoding="utf-8")
    assert any("baby_server.cli" in line and command in line.split() for line in text.splitlines()), command
