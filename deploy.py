"""Install, configure and activate a read-only native archive view."""
import argparse
import os
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
import time
import tomllib
from pathlib import Path
import backend as b
from tests.probe import TARGETS, check

HERE = Path(__file__).resolve().parent
MODS = Path(os.environ.get("XDG_DATA_HOME", Path.home()/".local/share"))/"PengVIn/mods"
MOD_ID = "vinyl-studio"
MOD = HERE if (HERE/"mod.toml").is_file() and HERE.name == MOD_ID else MODS/MOD_ID
DATA = MOD.parent/".pengvin/data"/MOD_ID
UNIT = "vinyl-studio-view.service"
UNIT_PATH = b.CONFIG/"systemd/user"/UNIT
BRIDGE = MOD/"bin/VinylBridge"
SELECTION = DATA/"selection.json"
ACTIVE = DATA/"active.txt"
VIEW = DATA/"view"
SETS = DATA/"sets"

def select_mount_helper(bindir=None):
    """Use a helper linked against a FUSE ABI available on this host."""
    bindir = Path(bindir) if bindir is not None else MOD/"bin"
    errors = []
    for name in ("mount-overlay-fuse4", "mount-overlay"):
        helper = bindir/name
        if not helper.is_file() or not os.access(helper, os.X_OK):
            continue
        try:
            probe = subprocess.run([str(helper), "--check"], text=True,
                                   capture_output=True, timeout=10,
                                   env=dict(os.environ, LD_BIND_NOW="1"))
            if probe.returncode == 0 and probe.stdout.startswith("FUSE runtime "):
                return helper
            errors.append(name + ": " + (probe.stderr.strip() or probe.stdout.strip() or f"exit {probe.returncode}"))
        except (OSError, subprocess.TimeoutExpired) as e:
            errors.append(name + ": " + str(e))
    detail = "\n".join(errors) or "No executable mount helper found. Reinstall Vinyl Studio PengVIn."
    raise b.Error("No compatible FUSE mount helper. Install your distribution's FUSE 3 runtime "
                  "(libfuse3.so.3 or libfuse3.so.4) and reopen the editor.\n" + detail)


def installed():
    return (MOD/"mod.toml").is_file() and os.access(BRIDGE, os.X_OK)

def configured_game(explicit=None, chooser=True):
    if explicit:
        return b.game_check(explicit)
    try:
        path = tomllib.loads(b.PENGVIN.read_text())["game"]
        return b.game_check(path)
    except (OSError, ValueError, KeyError, TypeError, b.Error):
        if chooser and shutil.which("zenity"):
            p = subprocess.run(["zenity", "--file-selection", "--directory",
                                "--title=Select your original game directory"],
                               text=True, capture_output=True)
            if p.returncode == 0:
                return b.game_check(p.stdout.rstrip("\n"))
        raise b.Error("Configure the original game directory in PengVIn, or start with --game /path/to/Game.")

def active():
    d = b.read_json(SELECTION)
    game = b.game_check(d["game"])
    gen = Path(d["generation"]).resolve(strict=True) if d["generation"] else None
    if gen is not None and (gen.parent != SETS.resolve() or not (gen/"ready").is_file()):
        raise b.Error("Invalid selected generation.")
    return game, gen, BRIDGE

def virtual_lengths(game,gen):
    sizes = []
    for kind, fragment, name in TARGETS:
        with (gen/fragment).open("rb") as f:
            if f.read(8) != b"COMETv1\0":
                raise b.Error("Bad layer signature")
            k,count,original = struct.unpack("<IIQ",f.read(16))
            if k != kind or not 1 <= count <= 2048 or (game/name).stat().st_size != original:
                raise b.Error("Source/patch mismatch")
            f.read(32)
            last = 0
            for _ in range(count):
                at,n = struct.unpack("<QI",f.read(12))
                f.read(32)
                if at < last or at > max(original,last) or n == 0 or (kind!=2 and at+n>original):
                    raise b.Error("Invalid span")
                last = at+n
                f.seek(n,1)
            if len(f.read(32)) != 32 or f.read():
                raise b.Error("Bad patch footer")
            sizes.append(max(original,last))
    return sizes

def write_active(game,gen):
    if any("\n" in str(p) or "\r" in str(p) for p in (game,gen)):
        raise b.Error("Paths contain a line break")
    if gen is None:
        ACTIVE.unlink(missing_ok=True)
        b.save(SELECTION,dict(game=str(game),generation=None))
        return
    sizes=virtual_lengths(game,gen)
    b.save(SELECTION,dict(game=str(game),generation=str(gen)))
    b.atomic(ACTIVE,str(game)+"\n"+gen.name+"\n"+"\n".join(map(str,sizes))+"\n")

def svc(*a):
    return b.run("systemctl","--user",*a)

def stop():
    if os.path.ismount(VIEW):
        b.run("fusermount3","-u",VIEW)
    svc("stop",UNIT)

def wait():
    for _ in range(120):
        if os.path.ismount(VIEW):
            game,gen,_ = active()
            for k,fragment,name in TARGETS:
                check(game,VIEW,gen,k,fragment,name)
            return
        state = subprocess.run(["systemctl", "--user", "show", "--property=ActiveState",
                                "--value", UNIT], capture_output=True, text=True)
        if state.returncode or state.stdout.strip() in ("failed", "inactive", "deactivating"):
            raise b.Error("Archive mount service stopped unexpectedly. Inspect journalctl --user -u " + UNIT)
        time.sleep(1)
    raise b.Error("View did not mount; inspect journalctl --user -u "+UNIT)

def activate(game,gen,bridge):
    b.check_closed()
    if not installed() or not SELECTION.is_file():
        raise b.Error("Open Vinyl Studio PengVIn once to configure it.")
    select_mount_helper()
    old_game,old_gen,_ = active()
    stop()
    try:
        write_active(game,gen)
        svc("start",UNIT)
        wait()
    except BaseException:
        try:
            stop()
        finally:
            write_active(old_game,old_gen)
        if old_gen is not None:
            svc("start",UNIT)
            wait()
        raise

def serve():
    game,gen,bridge = active()
    if gen is None:
        return
    helper = select_mount_helper()
    b.run(bridge,"verify-layers",game,gen)
    print("Using FUSE helper:", helper.name, flush=True)
    os.execv(str(helper), [str(helper),str(game),str(gen),str(VIEW)])

def q(value):
    return '"'+str(value).replace("\\","\\\\").replace('"','\\"').replace("%","%%").replace("$","$$")+'"'

def service_text():
    return ("[Unit]\nDescription=Vinyl Studio PengVIn archive view\n"
            "ConditionPathExists="+str(ACTIVE).replace("%","%%")+"\n"
            "ConditionPathExists="+str(MOD/"mod.toml").replace("%","%%")+"\n"
            "[Service]\nType=simple\nExecStart="+q(sys.executable)+" "+q(MOD/"deploy.py")+" serve\n"
            "ExecStop=-"+q(shutil.which("fusermount3"))+" -u "+q(VIEW)+"\n"
            "TimeoutStopSec=30\n[Install]\nWantedBy=default.target\n")

def prerequisites():
    missing = [exe for exe in ("fusermount3","systemctl") if not shutil.which(exe)]
    if not (shutil.which("magick") or shutil.which("convert")):
        missing.append("ImageMagick")
    if missing:
        raise b.Error("Missing dependencies: "+", ".join(missing)+". Please install FUSE 3 and ImageMagick using your distribution’s package manager")
    if not Path("/dev/fuse").exists():
        raise b.Error("FUSE is not available.")
    select_mount_helper()
    b.run("systemctl","--user","show-environment",stdout=subprocess.DEVNULL)

def desktop_entry():
    path = Path(os.environ.get("XDG_DATA_HOME",Path.home()/".local/share"))/"applications/vinyl-studio-pengvin.desktop"
    marker = "X-VinylStudioPengvin=true"
    if path.exists() and marker not in path.read_text():
        return
    target = str(MOD/"start.sh")
    if any(c in target for c in "\n\r"):
        return
    # Desktop Entry exec arguments escape spaces and reserved characters.
    value = target.replace("\\","\\\\").replace('"','\\"').replace("`","\\`").replace("$","\\$").replace("%","%%")
    b.atomic(path,"[Desktop Entry]\nType=Application\nName=Vinyl Studio PengVIn\n"
             "Comment=Create and install vehicle liveries\nIcon=applications-graphics\n"
             'Exec=bash "'+value+'"\nTerminal=true\nCategories=Graphics;Game;\n'+marker+"\n")

def setup(explicit=None):
    if os.getuid()==0:
        raise b.Error("Run as your regular desktop user, without sudo.")
    if not installed():
        raise b.Error("Install Vinyl Studio PengVIn through the Mod Browser first.")
    prerequisites()
    if SELECTION.exists():
        game,gen,_ = active()
        if explicit and b.game_check(explicit) != game:
            raise b.Error("A library is already configured for another game directory.")
        # An empty library must allow the first publication.
        if not UNIT_PATH.exists():
            b.check_closed()
            configure_service()
        if gen and not os.path.ismount(VIEW):
            b.check_closed()
            svc("start",UNIT)
            wait()
        desktop_entry()
        return
    b.check_closed()
    game = configured_game(explicit)
    DATA.mkdir(parents=True,exist_ok=True)
    VIEW.mkdir(exist_ok=True)
    if os.path.ismount(VIEW) or any(VIEW.iterdir()):
        raise b.Error("Archive view is already in use.")
    # Verify a compatible catalog before registering the service.
    subprocess.check_output([str(BRIDGE),"list",str(game),"en"])
    write_active(game,None)
    try:
        configure_service()
    except BaseException:
        SELECTION.unlink(missing_ok=True)
        raise
    desktop_entry()
    print("Configured game:",game,flush=True)

def configure_service():
    prerequisites()
    b.atomic(UNIT_PATH,service_text())
    svc("daemon-reload")
    svc("enable",UNIT)

def install(explicit=None):
    b.check_closed()
    if MOD.exists():
        raise b.Error("Vinyl Studio is already installed. Open its start.sh instead.")
    if not MODS.is_dir():
        raise b.Error("Open PengVIn once to create its mods folder, then close it.")
    game = configured_game(explicit)
    if SELECTION.exists() and active()[0] != game:
        raise b.Error("An existing library uses another game directory.")
    package = HERE/"package"/MOD_ID
    if not (package/"libvinyl_studio.so").is_file():
        raise b.Error("Build the release package first with bash build.sh.")
    with tempfile.TemporaryDirectory(prefix=".vinyl-studio-",dir=MODS) as tmp:
        dst=Path(tmp)/MOD_ID
        shutil.copytree(package,dst)
        dst.rename(MOD)
    print("Installed:",MOD)
    # Start configuration in the installed copy, with its own paths.
    b.run(sys.executable,MOD/"deploy.py","setup","--game",game)
    print("Enable Vinyl Studio PengVIn in PengVIn. Open the editor with:")
    print("bash "+str(MOD/"start.sh"))

def uninstall():
    b.check_closed()
    if UNIT_PATH.exists():
        stop()
        svc("disable",UNIT)
        UNIT_PATH.unlink()
        svc("daemon-reload")
    shortcut=Path(os.environ.get("XDG_DATA_HOME",Path.home()/".local/share"))/"applications/vinyl-studio-pengvin.desktop"
    if shortcut.is_file() and "X-VinylStudioPengvin=true" in shortcut.read_text():
        shortcut.unlink()
    print("Archive service removed. Your library is preserved in",DATA)
    print("Remove Vinyl Studio PengVIn in the launcher if desired.")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("command",choices=["setup","install","serve","uninstall"])
    parser.add_argument("--game")
    args=parser.parse_args()
    if os.getuid()==0:
        raise b.Error("Run as your regular desktop user, without sudo.")
    if args.command=="setup":setup(args.game)
    elif args.command=="install":install(args.game)
    elif args.command=="serve":serve()
    else:uninstall()

if __name__=="__main__":
    try:main()
    except Exception as e:
        print("ERROR:",e,file=sys.stderr)
        sys.exit(1)
