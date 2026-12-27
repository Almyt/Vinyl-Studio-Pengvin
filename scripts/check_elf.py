"""Reject missing shared libraries or a glibc requirement newer than 2.35."""
import pathlib
import re
import subprocess
import sys
root=pathlib.Path(sys.argv[1])
for path in [root/"libvinyl_studio.so",root/"bin/VinylBridge",root/"bin/mount-overlay"]:
    dynamic=subprocess.check_output(["readelf","--version-info",str(path)],text=True)
    versions=[tuple(map(int,m.split("."))) for m in re.findall(r"GLIBC_(\d+(?:\.\d+)+)",dynamic)]
    highest=max(versions,default=(0,))
    if highest>(2,35):
        raise SystemExit(f"{path}: unsupported glibc version {highest}")
    libs=subprocess.check_output(["ldd",str(path)],text=True)
    if "not found" in libs:
        raise SystemExit(libs)
    print(path, "GLIBC", ".".join(map(str,highest)))
