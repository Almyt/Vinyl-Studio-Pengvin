#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
if [[ ! -f package/vinyl-studio/libvinyl_studio.so ]]; then
    bash build.sh
fi
exec bash python.sh deploy.py install "$@"
