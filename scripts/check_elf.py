"""Reject missing shared libraries or a glibc requirement newer than 2.35."""
import argparse
import os
import pathlib
import re
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument("root", type=pathlib.Path)
parser.add_argument("--require-dual-fuse", action="store_true")
args = parser.parse_args()
root = args.root

symbols = subprocess.check_output(
    ["nm", "-D", "--defined-only", str(root/"libvinyl_studio.so")],
    text=True
)
exports = {line.split()[-1] for line in symbols.splitlines() if line.strip()}
if exports != {"pengvin_mod_entry"}:
    raise SystemExit(f"Unexpected native exports: {sorted(exports)}")
print("Native exports OK")
helpers = [root/"bin/mount-overlay"]
extra = root/"bin/mount-overlay-fuse4"
if args.require_dual_fuse or extra.exists():
    helpers.append(extra)
for path in [root/"libvinyl_studio.so", root/"bin/VinylBridge", *helpers]:
    dynamic = subprocess.check_output(["readelf", "--version-info", str(path)], text=True)
    versions = [tuple(map(int, m.split("."))) for m in re.findall(r"GLIBC_(\d+(?:\.\d+)+)", dynamic)]
    highest = max(versions, default=(0,))
    if highest > (2,35):
        raise SystemExit(f"{path}: unsupported glibc version {highest}")
    libs = subprocess.check_output(["ldd", str(path)], text=True)
    if "not found" in libs:
        raise SystemExit(libs)
    if path in helpers:
        if args.require_dual_fuse:
            soname = "libfuse3.so.4" if path == extra else "libfuse3.so.3"
            needed = subprocess.check_output(["readelf", "-d", str(path)], text=True)
            if f"Shared library: [{soname}]" not in needed:
                raise SystemExit(f"{path}: expected {soname}")
        subprocess.run([str(path.resolve()), "--check"], check=True,
                       env=dict(os.environ, LD_BIND_NOW="1"))
    print(path, "GLIBC", ".".join(map(str, highest)))
