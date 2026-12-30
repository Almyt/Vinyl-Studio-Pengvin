"""Generate prebuilt package catalog metadata from a real release archive."""
import argparse
import hashlib
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import tomllib

p=argparse.ArgumentParser()
p.add_argument("--repo",required=True)
p.add_argument("--tag",required=True)
p.add_argument("archive",type=Path)
p.add_argument("output",type=Path)
p.add_argument("--gallery-origin",help="Approved HTTPS hostname for a future public catalog")
a=p.parse_args()
if a.gallery_origin and not re.fullmatch(r"https://[a-zA-Z0-9.-]+",a.gallery_origin):
    p.error("Expected an HTTPS origin without a path, credentials or trailing slash")
root=Path(__file__).resolve().parents[1]
mod=tomllib.loads((root/"native/mod.toml").read_text())
if a.tag != "v"+mod["version"]:
    p.error("Tag must match manifest version")
if not re.fullmatch(r"[A-Za-z0-9._-]+/[A-Za-z0-9._-]+",a.repo):
    p.error("Provide a GitHub owner/repository")
with a.archive.open("rb") as f:
    digest=hashlib.file_digest(f,"sha256").hexdigest()
now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
entry={
    "id":"vinyl-studio",
    "added":"2026-12-27T16:01:41Z",  # first listing; must not change on updates
    "updated":now,
    "license":"MIT",
    "requires":[],
    "hotkeys":"",
    "name":mod["name"],
    "version":mod["version"],
    "author":mod["author"],
    "category":"Vehicles",
    "summary":"Design car liveries in 3D, use them in the title and share them online.",
    "description":mod["description"],
    "library":mod["library"],
    "icon":(root/"native/icon.svg").read_text(),
    "upstream":"https://github.com/drdredd007/VinylStudio",
    "notes":"Close the title and launcher, then run bash \"$HOME/.local/share/PengVIn/mods/vinyl-studio/start.sh\" (or use your custom mods path). Requires Python 3.11+, FUSE 3 (ABI 3 or 4), ImageMagick and a systemd user session. Install Pillow for .vinyl projects and Fontconfig for local fonts. First run creates a user service (vinyl-studio-view.service) and a desktop entry. Run uninstall.sh from the mod folder before removing the mod. Can conflict with other mods that overlay packs.rpf.",
    "prebuilt":{"repo":a.repo,"tag":a.tag,"asset":a.archive.name,"sha256":digest,"size":a.archive.stat().st_size},
}
if a.gallery_origin:
    entry['notes']+=" Feedback at "+a.gallery_origin+"/#feedback"
a.output.write_text(json.dumps({"schema_version":1,"mods":[entry]},indent=2)+"\n")
