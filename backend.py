"""Local image and archive-generation utilities."""
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile
import uuid

ROOT = Path(os.environ.get("XDG_DATA_HOME", Path.home()/".local/share"))/"VinylStudio-PengVIn"
CONFIG = Path(os.environ.get("XDG_CONFIG_HOME", Path.home()/".config"))
PENGVIN = CONFIG/"PengVIn/config.toml"
SUPPORTED = {}
MAX = 16
FILES = ("game_scarlett_master.exe", "packs.rpf", "levels.rpf", "data.rpf",
         "pack/story000/story000.rpf", "data/ttdb/vehicles/ttdb_vehicles_loose_1_1.ttpf")

class Error(Exception):
    pass

def run(*args, **kw):
    return subprocess.run([str(x) for x in args], check=True, **kw)

def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))

def atomic(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    mode = stat.S_IMODE(path.stat().st_mode) if path.exists() else 0o600
    fd, temp = tempfile.mkstemp(prefix=".vinyl-", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            os.fchmod(f.fileno(), mode)
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)

def save(path, data):
    atomic(path, json.dumps(data, indent=2, ensure_ascii=False)+"\n")

def game_check(path):
    game = Path(path).expanduser().resolve(strict=True)
    if game == ROOT.resolve() or game.is_relative_to(ROOT.resolve()) or ROOT.resolve().is_relative_to(game):
        raise Error("Choose the original game directory, outside the Vinyl Studio installation.")
    missing = [f for f in FILES if not (game/f).is_file()]
    if missing:
        raise Error("Game directory is missing: "+", ".join(missing))
    return game

def check_closed():
    # Match the native title and launcher processes, not the shell issuing this command.
    for p in Path("/proc").iterdir():
        if not p.name.isdigit():
            continue
        try:
            if p.stat().st_uid != os.getuid():
                continue
            name = (p/"comm").read_text().strip().lower()
            exe = Path(os.readlink(p/"exe")).name.lower()
            if name.startswith("pengvin") or exe.startswith("pengvin"):
                raise Error("Close the game AND PengVIn launcher, then run the same command again.")
        except (FileNotFoundError, ProcessLookupError, PermissionError):
            continue

def image_tool():
    p = shutil.which("magick") or shutil.which("convert")
    if not p:
        raise Error("Install ImageMagick first.")
    return p

def normalize(src, dest):
    src = Path(src).expanduser().resolve(strict=True)
    if not src.is_file() or src.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
        raise Error("Choose a PNG, JPEG or WebP UV atlas.")
    if src.stat().st_size > 128*1024*1024:
        raise Error("Image exceeds 128 MB.")
    cmd = [image_tool(), "-limit", "memory", "512MiB", "-limit", "map", "1GiB",
           "-limit", "disk", "2GiB", "-limit", "time", "120"]
    sizes = subprocess.check_output(cmd+[str(src), "-ping", "-format", "%wx%h\n", "info:"], text=True).splitlines()
    if len(sizes) != 1 or sizes[0] not in ("2048x2048", "4096x4096", "8192x8192"):
        raise Error("Use one square 2048, 4096 or 8192 pixel UV atlas; no cropping or stretching is performed.")
    if sizes[0] != "2048x2048":
        print(f"Normalizing {sizes[0]} to 2048x2048 (current exporter limit).", flush=True)
    run(*cmd, src, "-colorspace", "sRGB", "-filter", "Lanczos", "-resize", "2048x2048!",
        "-alpha", "on", "-depth", "8", "-strip", "PNG32:"+str(dest))
    if dest.stat().st_size > 24*1024*1024:
        raise Error("Normalized PNG is too large for the exporter.")

def title(name):
    name = name.strip()
    if not name or len(name.encode("utf-16-le"))//2 > 48 or any(ord(c)<32 or c in "~<>%" for c in name):
        raise Error("Use a title of 1–48 characters without control characters or ~<>%.")
    return name

def entry(code, name, token, identity=None):
    if code not in SUPPORTED:
        raise Error("Supported vehicles: "+", ".join(SUPPORTED))
    return dict(id=identity or uuid.uuid4().hex, code=code, name=title(name),
                mid="new", primary=False, token=token)

def validate_works(works):
    if not isinstance(works, list) or not 1 <= len(works) <= MAX:
        raise Error(f"Library must contain 1–{MAX} wraps.")
    ids, tokens = set(), set()
    for w in works:
        if not re.fullmatch(r"[a-f0-9]{32}", w["id"]) or w["id"] in ids:
            raise Error("Invalid or duplicate wrap ID.")
        if type(w["token"]) is not int or not 0 <= w["token"] < 46 or w["token"] in tokens:
            raise Error("Invalid or duplicate catalog token.")
        if w["code"] not in SUPPORTED or w["mid"] != "new" or w["primary"] is not False:
            raise Error("Unsupported library record.")
        title(w["name"])
        ids.add(w["id"])
        tokens.add(w["token"])

def new_generation(sets, works, sources, bridge, game):
    validate_works(works)
    sets.mkdir(parents=True, exist_ok=True)
    gen = sets/uuid.uuid4().hex
    gen.mkdir()
    try:
        (gen/"images").mkdir()
        for w in works:
            src, normalized = sources[w["id"]]
            dest = gen/"images"/(w["id"]+".png")
            if normalized:
                # Sources are immutable validated generation files.
                try:
                    os.link(src, dest)
                except OSError:
                    shutil.copy2(src, dest)
            else:
                normalize(src, dest)
        save(gen/"manifest.json", dict(generation=gen.name, nativeVersion=1, works=works))
        run(bridge, "publish", game, gen)
        run(bridge, "verify-layers", game, gen)
        if not (gen/"ready").is_file():
            raise Error("Exporter did not create its verification receipt.")
        return gen
    except BaseException:
        shutil.rmtree(gen, ignore_errors=True)
        raise

