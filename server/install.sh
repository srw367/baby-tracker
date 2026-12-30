#!/bin/sh
# Puts the release that this file is part of under /opt/<name> and installs the systemd units. <name> is
# baby-server, or baby-server-test with BT_NAME in host.env: a TEST copy that shares nothing with the real one.
# Safe to run again. It switches nothing over (`deploy` does that) and touches only what is that server's.
#
#     sudo sh server/install.sh      (server/host.env must be filled in)
set -eu

if [ "$(id -u)" != 0 ]; then echo "Run this with sudo." >&2; exit 1; fi
release=$(cd "$(dirname "$0")/.." && pwd)
# Python also looks for modules in the current folder. Root must not be in one that others can write to.
cd /
[ -f "$release/server/host.env" ] || { echo "server/host.env is missing. See host.env.example." >&2; exit 1; }

# A value from host.env. The file may have Windows line ends.
setting() {
    sed -n "s/^$1=//p" "$release/server/host.env" | tr -d '\r'
}
port=$(setting BT_PORT)
drive=$(setting BT_DRIVE)
[ -n "$port" ] && [ -n "$drive" ] || { echo "BT_PORT and BT_DRIVE must be set in host.env." >&2; exit 1; }

# Which server this is. A line that is nearly right must not install over the real one.
name=baby-server
if grep -v '^[[:space:]]*#' "$release/server/host.env" | grep -q BT_NAME; then
    name=$(setting BT_NAME)
    case $name in
        baby-server | baby-server-test) ;;
        *) echo "BT_NAME in host.env must be baby-server or baby-server-test." >&2; exit 1 ;;
    esac
fi
# A TEST copy takes neither the real server's drive (or a folder in it) nor its port.
if [ "$name" = baby-server-test ]; then
    real=$(sed -n 's/.* backup --drive //p' /etc/systemd/system/baby-backup.service 2>/dev/null || true)
    for taken in /mnt/baby-backup "${real:-/mnt/baby-backup}"; do
        case ${drive%/}/ in
            "${taken%/}"/*) echo "BT_DRIVE of a TEST copy must not be the real server's drive." >&2; exit 1 ;;
        esac
    done
    if grep -qsx "ListenStream=127.0.0.1:$port" /etc/systemd/system/baby-server.socket; then
        echo "BT_PORT of a TEST copy must not be the real server's port." >&2; exit 1
    fi
fi

# Its own user, which nobody can log in as.
id "$name" >/dev/null 2>&1 || useradd --system --user-group --no-create-home --shell /usr/sbin/nologin "$name"

# The folders. The one for the drive is only made if it is missing, never changed.
install -d -o root -g root -m 755 "/opt/$name" "/opt/$name/releases"
install -d -o "$name" -g "$name" -m 700 "/var/lib/$name"
[ -d "$drive" ] || install -d -o root -g root -m 755 "$drive"

# This release, owned by root: the server can read it and not change it.
target=/opt/$name/releases/$(date -u +%Y%m%d-%H%M%S)
cp -R "$release" "$target"
# The libraries of this release, checked against the hashes. Each release has its own, so that going back to
# an older release also brings back its libraries.
rm -rf "$target/venv"
python3 -I -m venv "$target/venv"
"$target/venv/bin/python" -I -m pip install --require-hashes -r "$target/server/requirements.txt"
chown -R root:root "$target"
chmod -R u=rwX,go=rX "$target"
# Only a complete release gets the name `newest`. After an interruption, run this script again.
case $name in
    baby-server) ln -sfn "$target" /opt/baby-server/newest ;;
    *) ln -sfn "$target" /opt/baby-server-test/newest ;;
esac

# The units, with the port and the drive's folder filled in, and for a TEST copy its name in place of
# baby-server (user, folders, the socket). All of the TEST copy's begin with its name:
# baby-server-test.socket, baby-server-test-backup.timer and so on.
for unit in "$target"/server/systemd/*; do
    file=$(basename "$unit")
    if [ "$name" = baby-server-test ]; then
        case $file in
            baby-server.*) file=$name.${file#*.} ;;
            *) file=$name-${file#baby-} ;;
        esac
    fi
    sed -e "s|baby-server|$name|g" -e "s|@PORT@|$port|g" -e "s|@DRIVE@|$drive|g" "$unit" | tr -d '\r' > "/etc/systemd/system/$file"
    chmod 644 "/etc/systemd/system/$file"
done
systemctl daemon-reload

echo "Installed in $target. Next: deploy it (see the README)."
