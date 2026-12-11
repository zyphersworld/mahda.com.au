#!/bin/sh
# Builds js/vendor/three-lite.js from three-entry.js (three r170).
# Needs node + npm. Run from the repo root:  sh _dev/build-three.sh
set -e
D=$(mktemp -d); cp _dev/three-entry.js "$D/"; (cd "$D" && npm init -y >/dev/null && npm i three@0.170.0 esbuild >/dev/null)
"$D/node_modules/.bin/esbuild" "$D/three-entry.js" --bundle --format=esm --minify --legal-comments=eof --target=es2020 --outfile=js/vendor/three-lite.js
echo "built js/vendor/three-lite.js"
