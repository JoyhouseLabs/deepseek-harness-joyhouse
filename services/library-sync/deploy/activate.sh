#!/bin/sh
set -eu

# Run as root on the deployment host after unpacking and testing the release.
release=${1:?absolute release directory required}
case "$release" in /opt/joyhouse-library-sync/releases/*) ;; *) exit 2;; esac
test -f "$release/services/library-sync/cli.mjs"
test -f "$release/packages/joyhouse-library-web/src/index.html"
test -x /opt/joyhouse-library-sync/runtime/node
test -f /etc/letsencrypt/live/cloud.joyhouse.chat/fullchain.pem
root=/opt/joyhouse-library-sync
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup="$root/backups/$stamp"
install -d -m 700 "$backup"
getent passwd joyhouse-sync >/dev/null || useradd --system --home-dir /var/lib/joyhouse-library-sync --shell /usr/sbin/nologin joyhouse-sync
install -d -m 700 -o joyhouse-sync -g joyhouse-sync /var/lib/joyhouse-library-sync
previous=$(readlink "$root/current" || true)
for path in /etc/nginx/conf.d/cloud.joyhouse.chat.conf /etc/systemd/system/joyhouse-library-sync.service; do
    if test -f "$path"; then cp -a "$path" "$backup/$(basename "$path")"; fi
done
if test -f /var/lib/joyhouse-library-sync/library.sqlite && test -n "$previous"; then
    JOYHOUSE_SYNC_DB=/var/lib/joyhouse-library-sync/library.sqlite "$root/runtime/node" "$previous/services/library-sync/cli.mjs" backup "$backup/library.sqlite"
fi
printf '%s\n' "$previous" > "$backup/previous-release"
rollback() {
    if test -n "$previous"; then
        ln -sfn "$previous" "$root/current.rollback"
        mv -Tf "$root/current.rollback" "$root/current"
    fi
    for path in /etc/nginx/conf.d/cloud.joyhouse.chat.conf /etc/systemd/system/joyhouse-library-sync.service; do
        if test -f "$backup/$(basename "$path")"; then cp -a "$backup/$(basename "$path")" "$path"; else rm -f "$path"; fi
    done
    systemctl daemon-reload
    if test -n "$previous"; then systemctl restart joyhouse-library-sync; else systemctl stop joyhouse-library-sync || true; fi
    nginx -t && nginx -s reload
}
trap 'rollback' EXIT
ln -sfn "$release" "$root/current.new"
mv -Tf "$root/current.new" "$root/current"
install -m 644 "$release/services/library-sync/deploy/joyhouse-library-sync.service" /etc/systemd/system/joyhouse-library-sync.service
systemctl daemon-reload
systemctl enable joyhouse-library-sync
systemctl restart joyhouse-library-sync
ready=0
for attempt in 1 2 3 4 5 6 7 8 9 10; do
    if curl --fail --silent http://127.0.0.1:4410/healthz >/dev/null; then ready=1; break; fi
    sleep 1
done
test "$ready" = 1
install -m 644 "$release/services/library-sync/deploy/cloud.joyhouse.chat.conf" /etc/nginx/conf.d/cloud.joyhouse.chat.conf
nginx -t
nginx -s reload
sleep 1
curl --fail --silent --resolve cloud.joyhouse.chat:443:127.0.0.1 https://cloud.joyhouse.chat/healthz
curl --fail --silent --resolve cloud.joyhouse.chat:443:127.0.0.1 https://cloud.joyhouse.chat/ -o /dev/null
trap - EXIT
printf '\nActivated %s; rollback snapshot %s\n' "$release" "$backup"
