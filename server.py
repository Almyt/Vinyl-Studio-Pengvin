#!/usr/bin/env python3
"""Local-only authoring editor. No downloads, remote calls, or game writes."""
import argparse, base64, json, os, re, secrets, sys, tempfile, subprocess, threading, webbrowser, traceback
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlparse,parse_qs
from pathlib import Path
import backend as b, deploy, project_io
ROOT=Path(__file__).resolve().parent
secret=secrets.token_urlsafe(32)
guard=threading.Lock()
codec_guard=threading.Lock()
game=gen=bridge=None
cars=[]
codes=set()
preview_only=False
feedback_url="https://gtavinylstudios.com/#feedback"


def font_families():
    # Only local family names go to the session. The browser renders previews.
    try:
        names=subprocess.check_output(['fc-list','--format=%{family[0]}\\n'],
                                      stderr=subprocess.DEVNULL,timeout=4).decode('utf-8','replace')
    except (OSError,subprocess.SubprocessError):
        return []
    return sorted({name for name in names.splitlines() if name.isprintable()
                   and 0<len(name)<=128 and not set(name)&set('"\\\\')},key=str.casefold)


def feedback_link(origin):
    parsed=urlparse(origin)
    if (parsed.scheme!="https" or not parsed.hostname or parsed.username is not None
            or parsed.path not in ("","/") or parsed.params or parsed.query or parsed.fragment
            or not re.fullmatch(r"[a-zA-Z0-9.-]+",parsed.netloc)):
        raise argparse.ArgumentTypeError("Use an HTTPS hostname without a path or credentials")
    return "https://"+parsed.hostname+"/#feedback"

def initialize(args):
    global game,gen,bridge,cars,codes
    global preview_only
    preview_only=args.preview_only
    if preview_only:
        game=deploy.configured_game(args.game,chooser=False)
        bridge=deploy.BRIDGE
    else:
        deploy.setup(args.game)
        game,gen,bridge=deploy.active()
    catalog=json.loads(subprocess.check_output([str(bridge),"list",str(game),"en"]))
    cars=[dict(code=c["code"],name=c.get("title") or c.get("name") or c["code"]) for c in catalog if re.fullmatch(r"[a-z0-9_]+",c["code"])]
    codes={c["code"] for c in cars}
    b.SUPPORTED={c["code"]:c.get("title") or c.get("name") or c["code"] for c in catalog if c["code"] in codes and c.get("slots")}


def selected():
    g,s,br=deploy.active()
    if g.resolve()!=game or br.resolve()!=bridge:
        raise b.Error("The configured game or exporter changed. Restart the editor.")
    return s

def status():
    if preview_only:
        return dict(cars=len(cars),works=[],native=False,mounted=False,ready=False,
                    supported=[],generation=None,preview=True)
    s=selected()
    works=b.read_json(s/"manifest.json")["works"] if s else []
    mounted=os.path.ismount(deploy.VIEW)
    return dict(cars=len(cars),works=works,native=deploy.installed(),
                mounted=mounted,ready=s is None or mounted,
                supported=list(b.SUPPORTED),generation=s.name if s else None)

def part_catalog(code):
    if code not in codes:
        raise b.Error("Unknown vehicle")
    items=json.loads(subprocess.check_output([str(bridge),"parts",str(game),code],timeout=180))
    if not isinstance(items,list) or len(items)>512:
        raise b.Error("Invalid part catalog")
    return items

def coatings(code,choices):
    if not isinstance(choices,list) or len(choices)>24:
        raise b.Error("Invalid part count")
    if not choices: return []
    items={(p['group'],p['id']):p for p in part_catalog(code)}
    seen=set()
    result=[]
    for p in choices:
        if set(p)!={'group','id','finish','color'} or not re.fullmatch('#[0-9a-fA-F]{6}',p['color']):
            raise b.Error('Invalid finish')
        key=p['group'],p['id']
        a=items.get(key)
        if not a or p['group'] in seen:
            raise b.Error('Part unavailable or duplicate group')
        seen.add(p['group'])
        if p['finish']=='Stock': continue
        if not a['canExport'] or not (p['finish']=='Solid' and a['paintMethod'] in ('material','atlas')
                or p['finish']=='Livery' and a['canProject'] and a['paintMethod']=='atlas'):
            raise b.Error("Finish unavailable on this vehicle")
        result.append(p)
    return result

def publish(d):
    if preview_only: raise b.Error("Publishing disabled in preview mode")
    if not guard.acquire(blocking=False): raise b.Error("A build is already running")
    try:
        if not deploy.installed(): raise b.Error("Install Vinyl Studio PengVIn first.")
        b.check_closed()
        deploy.select_mount_helper()
        import fcntl
        with (deploy.DATA/"build.lock").open("a") as lock:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            s=selected();works=b.read_json(s/"manifest.json")["works"] if s else []
            if works: b.validate_works(works)
            code=d["code"];name=b.title(d["name"]);identity=d.get("id")
            if code not in b.SUPPORTED: raise b.Error("This vehicle has no supported shop template.")
            if identity:
                w=next((x for x in works if x["id"]==identity),None)
                if not w or w["code"]!=code: raise b.Error("Invalid replacement")
                w["name"]=name
            else:
                token=next((i for i in range(46) if i not in {x["token"] for x in works}),None)
                w=b.entry(code,name,token);works.append(w)
            w["parts"]=coatings(code,d.get("parts",[]))
            b.validate_works(works)
            png=base64.b64decode(d["png"],validate=True)
            if len(png)>24*1024*1024 or png[:8]!=b"\x89PNG\r\n\x1a\n" or png[16:24]!=bytes.fromhex("0000080000000800"): raise b.Error("Expected a 2048-square PNG")
            sources={x["id"]:(s/"images"/(x["id"]+".png"),True) for x in works if x["id"] != w["id"]}
            with tempfile.TemporaryDirectory() as td:
                p=Path(td)/"image.png";p.write_bytes(png)
                sources[w["id"]]=(p,False)
                fresh=b.new_generation(deploy.SETS,works,sources,bridge,game)
            deploy.activate(game,fresh,bridge)
            return dict(id=w["id"],generation=fresh.name,message="Verified and activated. Start PengVIn with Vinyl Studio enabled; check Customizable Liveries → Vinyl Studio.")
    finally: guard.release()
class API(BaseHTTPRequestHandler):
    timeout = 15

    def read_body(self,maximum=34*1024*1024-1):
        if self.headers.get_all("Transfer-Encoding"):
            raise b.Error("Unsupported Transfer-Encoding")

        lengths = self.headers.get_all("Content-Length", [])
        if len(lengths) != 1:
            raise b.Error("Expected exactly one Content-Length")

        value = lengths[0].strip()
        if not re.fullmatch(r"[0-9]{1,10}", value):
            raise b.Error("Invalid Content-Length")

        length = int(value)
        if not 0 < length <= maximum:
            raise b.Error("Invalid size")

        body = self.rfile.read(length)
        if len(body) != length:
            raise b.Error("Incomplete request body")

        return body

    def send(self,body,mime="application/json",status=200,project=None):
        if isinstance(body,dict) or isinstance(body,list): body=json.dumps(body).encode()
        self.send_response(status)
        if project:
            # Only codec-generated flags and text cross this boundary.
            self.send_header("X-Vinyl-Info",json.dumps({
                "warning":project["warning"],"rasterized":project["rasterized"]
            },ensure_ascii=True))
        self.send_header("Content-Type",mime);self.send_header("Content-Length",str(len(body)));self.send_header("Cache-Control","no-store");self.send_header("X-Content-Type-Options","nosniff");self.send_header("Referrer-Policy","no-referrer");self.send_header("Content-Security-Policy","default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'");self.end_headers();self.wfile.write(body)
    def check(self):
        if self.headers.get("Host")!=f"127.0.0.1:{self.server.server_port}":
            self.send({"error":"Invalid host"},status=403);return False
        return True
    def do_GET(self):
        if not self.check():return
        path=urlparse(self.path)
        try:
            if path.path in ("/","/index.html","/editor.js","/render.js","/project.js","/text.js","/tools.js","/effects.js","/gradient.js","/color.js","/style.css"):
                f=ROOT/"web"/("index.html" if path.path=="/" else path.path[1:])
                data=f.read_bytes()
                if f.name=="index.html":data=data.replace(b"__TOKEN__",secret.encode())
                return self.send(data,{"html":"text/html; charset=utf-8","js":"text/javascript","css":"text/css"}[f.suffix[1:]])
            if path.path=="/icon.svg":
                # Packages keep the icon beside mod.toml, where PengVIn reads it.
                icon=ROOT/"icon.svg"
                return self.send((icon if icon.is_file() else ROOT/"native/icon.svg").read_bytes(),"image/svg+xml")
            if self.headers.get("X-Vinyl-Token")!=secret:return self.send({"error":"Invalid session"},status=403)
            if path.path=="/api/status":return self.send(dict(status(),feedback=feedback_url))
            if path.path=="/api/cars":return self.send(cars)
            if path.path=="/api/fonts":return self.send(font_families())
            if path.path=="/api/parts":
                return self.send(part_catalog(parse_qs(path.query).get("code",[""])[0]))
            if path.path in ("/api/mesh","/api/part"):
                code=parse_qs(path.query).get("code",[""])[0]
                if code not in codes:raise b.Error("Unknown vehicle")
                args=["mesh",str(game),code]
                if path.path=="/api/part":
                    part=parse_qs(path.query).get("id",[""])[0]
                    if not re.fullmatch("[a-zA-Z0-9_-]{1,96}",part):
                        raise b.Error("Invalid part ID")
                    args=["part",str(game),code,part]
                raw=subprocess.check_output([str(bridge),*args],timeout=180)
                if len(raw)>100*1024*1024 or raw[:4]!=b"VEH3":raise b.Error("Invalid mesh")
                return self.send(raw,"application/octet-stream")
            self.send({"error":"Not found"},status=404)
        except Exception as e:self.send({"error":str(e)},status=400)
    def do_POST(self):
        if not self.check():return
        if self.headers.get("X-Vinyl-Token")!=secret or self.headers.get("Origin")!=f"http://127.0.0.1:{self.server.server_port}": return self.send({"error":"Invalid session"},status=403)
        try:
            if self.path in ("/api/project/open","/api/project/save"):
                if not codec_guard.acquire(blocking=False):
                    return self.send({"error":"Another project is still processing."},status=409)
                try:
                    action=self.path.rsplit("/",1)[1]
                    meta,output=project_io.translate(self.read_body(project_io.MAX_BYTES),action,codes)
                    mime="application/json" if action=="open" else "application/octet-stream"
                    return self.send(output,mime,project=meta)
                finally:
                    codec_guard.release()
            if self.path!="/api/publish":raise b.Error("Unknown route")
            self.send(publish(json.loads(self.read_body())))
        except (ValueError,b.Error) as e: self.send({"error":str(e)},status=400)
        except Exception: traceback.print_exc();self.send({"error":"Local operation failed. See the editor terminal."},status=500)
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--game",help="Original game directory (otherwise detected from PengVIn)")
    ap.add_argument("--preview-only",action="store_true",help="Skip installation and disable publication")
    ap.add_argument("--no-browser",action="store_true")
    global feedback_url
    ap.add_argument("--gallery-origin",type=feedback_link,help="Approved HTTPS gallery origin for the Feedback link")
    args=ap.parse_args()
    if args.gallery_origin:
        feedback_url=args.gallery_origin
    initialize(args)
    server=ThreadingHTTPServer(("127.0.0.1",0),API)
    url=f"http://127.0.0.1:{server.server_port}/"
    print("Vinyl Studio PengVIn:",url,flush=True)
    if not args.no_browser:threading.Timer(.25,lambda:webbrowser.open(url)).start()
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()

if __name__=="__main__":
    try:main()
    except Exception as e:
        print("ERROR:",e,file=sys.stderr)
        sys.exit(1)
