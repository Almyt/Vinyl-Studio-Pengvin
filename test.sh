#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
bash python.sh -m unittest tests.test_publish tests.test_http
bash python.sh -m compileall -q backend.py deploy.py server.py scripts tests
if command -v node >/dev/null; then
    node --input-type=module --check < web/editor.js
    node --input-type=module --check < web/render.js
fi
g++ -std=c++17 -O2 native/mod.cpp tests/native_test.cpp -o "$TMP/native-test"
"$TMP/native-test"
bash python.sh tests/shader_check.py
