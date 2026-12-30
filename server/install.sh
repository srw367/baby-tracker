#!/bin/sh
# Puts the release that this file is part of under /opt/baby-server and installs the systemd units.
# Safe to run again. It switches nothing over (`deploy` does that) and touches only what is the baby server's.
#
#     sudo sh server/install.sh      (server/host.env must be filled in)
set -eu

if [ "$(id -u)" != 0 ]; then echo "Run this with sudo." >&2; exit 1; fi
release=$(cd "$(dirname "$0")/.." && pwd)
[ -f "$release/server/host.env" ] || { echo "server/host.env is missing. See host.env.example." >&2; exit 1; }

# A value from host.env. The file may have Windows line ends.
setting() {
    sed -n "s/^$1=//p" "$release/server/host.env" | tr -d '\r'
}
port=$(setting BT_PORT)
drive=$(setting BT_DRIVE)
[ -n "$port" ] && [ -n "$drive" ] || { echo "BT_PORT and BT_DRIVE must be set in host.env." >&2; exit 1; }

# Its own user, which nobody can log in as.
id baby-server >/dev/null 2>&1 || useradd --system --user-group --no-create-home --shell /usr/sbin/nologin baby-server

# The folders. The one for the drive is only made if it is missing, never changed.
install -d -o root -g root -m 755 /opt/baby-server /opt/baby-server/releases
install -d -o baby-server -g baby-server -m 700 /var/lib/baby-server
[ -d "$drive" ] || install -d -o root -g root -m 755 "$drive"

# This release, owned by root: the server can read it and not change it.
target=/opt/baby-server/releases/$(date -u +%Y%m%d-%H%M%S)
cp -R "$release" "$target"
chown -R root:root "$target"
chmod -R u=rwX,go=rX "$target"
ln -sfn "$target" /opt/baby-server/newest

# The libraries, checked against the hashes in requirements.txt.
[ -x /opt/baby-server/venv/bin/python ] || python3 -m venv /opt/baby-server/venv
/opt/baby-server/venv/bin/python -m pip install --require-hashes -r "$target/server/requirements.txt"
chmod -R u=rwX,go=rX /opt/baby-server/venv

# The units, with the port and the drive's folder filled in.
for unit in "$target"/server/systemd/*; do
    sed -e "s|@PORT@|$port|g" -e "s|@DRIVE@|$drive|g" "$unit" | tr -d '\r' > "/etc/systemd/system/$(basename "$unit")"
    chmod 644 "/etc/systemd/system/$(basename "$unit")"
done
systemctl daemon-reload

echo "Installed in $target. Next: deploy it (see the README)."
