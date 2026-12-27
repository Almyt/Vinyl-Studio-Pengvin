#!/usr/bin/env bash
# Select a Python interpreter with standard-library TOML support.
set -euo pipefail
for exe in python3 python3.14 python3.13 python3.12 python3.11; do
    if command -v "$exe" >/dev/null && "$exe" -c 'import sys,tomllib; assert sys.version_info >= (3,11)' 2>/dev/null; then
        exec "$exe" "$@"
    fi
done
echo "Python 3.11 or newer is required." >&2
exit 1
