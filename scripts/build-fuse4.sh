#!/usr/bin/env bash
# Build the alternative helper with the earliest stable FUSE ABI 4 headers.
# Only the dynamically linked helper is packaged, not the build-time library.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
work=$(realpath -m "${1:?Specify a fresh build directory}")
mkdir -p "$work"
version=3.17.1
archive="$work/fuse.tar.gz"
curl --fail --location --retry 3 --output "$archive" \
    "https://github.com/libfuse/libfuse/archive/refs/tags/fuse-$version.tar.gz"
echo "b81027fc8f444fb574de7f13edf0cf9810643d2935670c4fe19f140354241208  $archive" | sha256sum --check -
tar -xzf "$archive" -C "$work"
meson setup "$work/build" "$work/libfuse-fuse-$version" \
    --prefix "$work/prefix" --libdir lib --buildtype release \
    -Dutils=false -Dexamples=false -Dtests=false -Duseroot=false
meson compile -C "$work/build"
meson install -C "$work/build"
PKG_CONFIG_LIBDIR="$work/prefix/lib/pkgconfig" pkg-config --exact-version="$version" fuse3
g++ -std=c++17 -O2 -I"$work/prefix/include" -pthread native/mount.cpp \
    -o package/vinyl-studio/bin/mount-overlay-fuse4 -L"$work/prefix/lib" -lfuse3
readelf -d package/vinyl-studio/bin/mount-overlay-fuse4 | grep -F 'Shared library: [libfuse3.so.4]'
LD_LIBRARY_PATH="$work/prefix/lib" LD_BIND_NOW=1 package/vinyl-studio/bin/mount-overlay-fuse4 --check
mkdir -p package/vinyl-studio/licenses/libfuse
cp "$work/libfuse-fuse-$version/"{LICENSE,LGPL2.txt,AUTHORS} package/vinyl-studio/licenses/libfuse/
printf '%s\n' "https://github.com/libfuse/libfuse/tree/fuse-$version" > package/vinyl-studio/licenses/libfuse/SOURCE.txt
