"""Read-only live FUSE smoke test. Verify all modified bytes and original gaps."""
import json
import os
from pathlib import Path
import struct
import sys
TARGETS = (
    (0, "shop.smr", "packs.rpf"),
    (2, "paint.smr", "data/ttdb/vehicles/ttdb_vehicles_loose_1_1.ttpf"),
    (3, "story.smr", "pack/story000/story000.rpf"),
    (4, "text.smr", "data.rpf"),
)
def read_exact(f, n):
    b = f.read(n)
    if len(b) != n:
        raise ValueError("Truncated layer")
    return b
def check(root, mount, directory, kind, fragment, name):
    source, view = root / name, mount / name
    with (directory / fragment).open("rb") as patch, source.open("rb") as stock, view.open("rb") as mounted:
        if read_exact(patch, 8) != b"COMETv1\0":
            raise ValueError("Invalid layer signature")
        k, count, original = struct.unpack("<IIQ", read_exact(patch, 16))
        if k != kind or not 1 <= count <= 2048 or source.stat().st_size != original:
            raise ValueError("Different source")
        read_exact(patch, 32)
        last = 0
        changed = 0
        for _ in range(count):
            at, size = struct.unpack("<QI", read_exact(patch, 12))
            read_exact(patch, 32)
            if at < last or at > max(last, original) or not size:
                raise ValueError("Invalid span")
            # Sample an untouched gap before the changed bytes.
            gap = min(4096, at-last)
            if gap:
                x = at-gap
                if os.pread(stock.fileno(), gap, x) != os.pread(mounted.fileno(), gap, x):
                    raise ValueError(f"{name}: stock gap mismatch at {x}")
            for offset in range(0, size, 1 << 20):
                expected = read_exact(patch, min(size-offset, 1 << 20))
                if os.pread(mounted.fileno(), len(expected), at+offset) != expected:
                    raise ValueError(f"{name}: overlay mismatch at {at+offset}")
            changed += size
            last = at+size
        read_exact(patch, 32)
        if patch.read(1):
            raise ValueError("Unexpected patch data")
        if view.stat().st_size != max(original, last):
            raise ValueError(f"{name}: incorrect virtual size")
        gap = min(4096, max(0, original-last))
        if gap and os.pread(stock.fileno(), gap, last) != os.pread(mounted.fileno(), gap, last):
            raise ValueError(f"{name}: trailing original bytes mismatch")
        if os.pread(mounted.fileno(), 1, max(original, last)):
            raise ValueError(f"{name}: incorrect EOF")
        print(f"PASS {name}: {count} spans, {changed:,} changed bytes, correct file size")
def main():
    current = json.loads(Path(sys.argv[1]).read_text())
    root, directory, mount = Path(current["game"]), Path(current["generation"]), Path(sys.argv[2])
    if not os.path.ismount(mount):
        raise SystemExit("Game view is not mounted.")
    for kind, fragment, name in TARGETS:
        check(root, mount, directory, kind, fragment, name)
    print("All four layers passed live readback. The original game files were read only.")
if __name__ == "__main__":
    main()
