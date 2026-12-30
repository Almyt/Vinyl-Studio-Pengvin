#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
bash python.sh -m unittest tests.test_publish tests.test_http tests.test_interchange
bash python.sh -m compileall -q backend.py deploy.py server.py scripts tests
if command -v node >/dev/null; then
    node --input-type=module --check < web/editor.js
    node --input-type=module --check < web/render.js
    for f in text project tools effects color gradient; do node --input-type=module --check < web/$f.js; done
    if [[ $(node -p "parseInt(process.versions.node)") -ge 22 ]]; then node --experimental-default-type=module tests/editor.mjs; node --experimental-default-type=module tests/surface.mjs; node --experimental-default-type=module tests/interchange.mjs; fi
fi
g++ -std=c++17 -O2 native/mod.cpp tests/native_test.cpp -o "$TMP/native-test"
"$TMP/native-test"
bash python.sh tests/shader_check.py
