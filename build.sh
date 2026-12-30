#!/usr/bin/env bash
# Build the original exporter and the Linux native integration.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
[[ $(uname -m) == x86_64 ]] || { echo "An x86-64 Linux system is required."; exit 1; }
for tool in python3 cargo g++ pkg-config; do
    command -v "$tool" >/dev/null || { echo "Missing build dependency: $tool"; exit 1; }
done
pkg-config --exists fuse3 || { echo "Install the FUSE 3 development headers."; exit 1; }
bash python.sh upstream/Scripts/prepare.py "$@"
CARGO_TARGET_DIR="$PWD/upstream/target" cargo build --manifest-path upstream/Cargo.toml --release --locked --bin VinylBridge
mkdir -p package
STAGE=$(mktemp -d "$PWD/package/.stage.XXXXXX")
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/bin" "$STAGE/tests"
install -m 755 upstream/target/release/VinylBridge "$STAGE/bin/VinylBridge"
g++ -std=c++17 -O2 -fPIC -fvisibility=hidden -fvisibility-inlines-hidden -shared -Wl,--version-script=native/exports.map native/mod.cpp -o "$STAGE/libvinyl_studio.so"
g++ -std=c++17 -O2 native/mount.cpp -o "$STAGE/bin/mount-overlay" $(pkg-config --cflags --libs fuse3)
# PengVIn shows this README and icon on its Mods page. The root README is for GitHub.
cp native/mod.toml native/README.md native/icon.svg native/banner.jpg "$STAGE/"
cp backend.py deploy.py server.py vinyl_codec.py project_io.py start.sh uninstall.sh python.sh LICENSE ThirdParty.txt "$STAGE/"
cp upstream/OpenRage-LICENSE.txt "$STAGE/"
cp native/pengvin_mod.h "$STAGE/"
# PengVIn shows these pictures on the mod page, sorted by name.
cp -r native/images "$STAGE/"
cp -r web "$STAGE/"
cp tests/__init__.py tests/probe.py "$STAGE/tests/"
chmod +x "$STAGE/start.sh" "$STAGE/uninstall.sh" "$STAGE/python.sh"
rm -rf package/vinyl-studio
mv "$STAGE" package/vinyl-studio
echo "Package ready: package/vinyl-studio"
