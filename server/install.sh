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

refuse() { echo "$1 Nothing was changed." >&2; exit 1; }

# Every setting is read and checked before anything is made. The file may have Windows line ends.
# Sets `line` to what host.env says about $1, and `value`. At most one line may mention it, written KEY=value.
setting() {
    line=$(tr -d '\r' < "$release/server/host.env" | grep -v '^[[:space:]]*#' | grep "$1" || true)
    value=${line#"$1="}
    case $line in
        '') ;;
        *"
"*) refuse "$1 is in host.env more than once." ;;
        "$1="*) ;;
        *) refuse "The line of $1 in host.env must begin with $1=" ;;
    esac
}
port_setting() {
    setting "$1"
    case $value in
        '' | 0* | *[!0-9]* | ??????*) value=0 ;;
    esac
    [ "$value" -ge 1024 ] && [ "$value" -le 65535 ] || refuse "$1 must be set in host.env to a number from 1024 to 65535."
}
export LC_ALL=C
port_setting BT_PORT
port=$value
port_setting BT_HTTPS_PORT
https=$value
[ "$https" != "$port" ] || refuse "BT_HTTPS_PORT must not be the same as BT_PORT."
case $https in
    8443 | 10000) refuse "BT_HTTPS_PORT must not be 443, 8443 or 10000." ;;
esac
setting BT_DRIVE
drive=$value
case $drive/ in
    *[!A-Za-z0-9_./-]* | *//* | *..* | */./*) drive= ;;
    /*) ;;
    *) drive= ;;
esac
[ -n "$drive" ] || refuse "BT_DRIVE must be set in host.env to a full path such as /mnt/name: letters, digits, - _ . and /, with no / at the end."

# Which server this is. A line that is nearly right must not install over the real one.
name=baby-server
setting BT_NAME
if [ -n "$line" ]; then
    name=$value
    case $name in
        baby-server | baby-server-test) ;;
        *) refuse "BT_NAME in host.env must be baby-server or baby-server-test." ;;
    esac
fi
# The app that is marked "Baby TEST" belongs to the TEST copy, and only that one.
app=baby-server
if grep -qs 'Baby TEST' "$release/app/manifest.webmanifest"; then app=baby-server-test; fi
[ "$app" = "$name" ] || refuse "BT_NAME is $name, but the app is the one for $app: the TEST copy takes the app named Baby TEST, the real server never does."

# The two copies share no port and no drive, whichever is installed second.
if [ "$name" = baby-server ]; then other=baby-server-test; else other=baby-server; fi
theirs() {
    sed -n "s/^$1=//p" "/opt/$other/newest/server/host.env" 2>/dev/null | tr -d '\r'
}
[ "$port" != "$(theirs BT_PORT)" ] || refuse "BT_PORT is the port of $other."
[ "$https" != "$(theirs BT_HTTPS_PORT)" ] || refuse "BT_HTTPS_PORT is the HTTPS port of $other."
# Neither the same folder nor one inside the other. The real drive's usual folder is never for the TEST copy.
usual=
if [ "$name" = baby-server-test ]; then usual=/mnt/baby-backup; fi
for taken in $usual $(theirs BT_DRIVE); do
    case $drive/ in
        "${taken%/}"/*) refuse "BT_DRIVE is on the drive of $other." ;;
    esac
    case ${taken%/}/ in
        "$drive"/*) refuse "BT_DRIVE holds the drive of $other." ;;
    esac
done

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
    # Written beside it first: if sed fails, the script stops and no unit is left half written.
    sed -e 's|\r$||' -e "s|baby-server|$name|g" -e "s|@PORT@|$port|g" -e "s|@DRIVE@|$drive|g" "$unit" \
        > "/etc/systemd/system/$file.part"
    chmod 644 "/etc/systemd/system/$file.part"
    mv "/etc/systemd/system/$file.part" "/etc/systemd/system/$file"
done
systemctl daemon-reload

echo "Installed in $target. Next: deploy it (see the README)."
