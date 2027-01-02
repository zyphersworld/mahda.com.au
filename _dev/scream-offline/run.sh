#!/bin/sh
# Every step for one browser: save with a network, race with none, update with one, open again with none.
#   ENGINE=chromium|webkit PHONE=0|1 sh _dev/scream-offline/run.sh <work folder>
# Needs Linux with sudo (for a shell with no network), openssl, node and playwright.
W=$1; HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd); mkdir -p "$W"; : > "$W/server.log"
[ -f "$W/key.pem" ] || openssl req -x509 -newkey rsa:2048 -nodes -days 2 -keyout "$W/key.pem" -out "$W/cert.pem" -subj /CN=scream.test -addext subjectAltName=DNS:scream.test 2>/dev/null
grep -q scream.test /etc/hosts || echo '127.0.0.1 scream.test' | sudo tee -a /etc/hosts >/dev/null
BAD=0
serve() { TLS_KEY="$W/key.pem" TLS_CERT="$W/cert.pem" node "$HERE/server.mjs" "$ROOT" "$W/server.log" & SERVER=$!; sleep 1; }
unserve() { kill $SERVER; wait $SERVER 2>/dev/null; }
no_network() { sudo unshare -n sudo -u "$(id -un)" env PATH="$PATH" HOME="$HOME" ENGINE="$ENGINE" PHONE="$PHONE" "$@"; }
serve; node "$HERE/run.mjs" save "$W" || BAD=1; unserve
no_network node "$HERE/run.mjs" offline "$W" || BAD=1
serve; node "$HERE/run.mjs" update "$W" || BAD=1; unserve
no_network node "$HERE/run.mjs" offline-after-update "$W" || BAD=1
exit $BAD
