#!/usr/bin/env python3
"""Local-only authoring editor. No downloads, remote calls, or game writes."""
import argparse, base64, json, os, re, secrets, sys, tempfile, subprocess, threading, webbrowser, traceback
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlparse,parse_qs
from pathlib import Path
import backend as b, deploy
ROOT=Path(__file__).resolve().parent
secret=secrets.token_urlsafe(32)
guard=threading.Lock()
game=gen=bridge=None
cars=[]
codes=set()

def initialize(args):
    global game,gen,bridge,cars,codes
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
    s=selected()
    works=b.read_json(s/"manifest.json")["works"] if s else []
    mounted=os.path.ismount(deploy.VIEW)
    return dict(cars=len(cars),works=works,native=deploy.installed(),
                mounted=mounted,ready=s is None or mounted,
                supported=list(b.SUPPORTED),generation=s.name if s else None)

def publish(d):
    if not guard.acquire(blocking=False): raise b.Error("A build is already running")
    try:
        if not deploy.installed(): raise b.Error("Install Vinyl Studio Pengvin first.")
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

    def read_body(self):
        if self.headers.get_all("Transfer-Encoding"):
            raise b.Error("Unsupported Transfer-Encoding")

        lengths = self.headers.get_all("Content-Length", [])
        if len(lengths) != 1:
            raise b.Error("Expected exactly one Content-Length")

        value = lengths[0].strip()
        if not re.fullmatch(r"[0-9]{1,10}", value):
            raise b.Error("Invalid Content-Length")

        length = int(value)
        if not 0 < length < 34*1024*1024:
            raise b.Error("Invalid size")

        body = self.rfile.read(length)
        if len(body) != length:
            raise b.Error("Incomplete request body")

        return body

    def send(self,body,mime="application/json",status=200):
        if isinstance(body,dict) or isinstance(body,list): body=json.dumps(body).encode()
        self.send_response(status);self.send_header("Content-Type",mime);self.send_header("Content-Length",str(len(body)));self.send_header("Cache-Control","no-store");self.send_header("X-Content-Type-Options","nosniff");self.send_header("Referrer-Policy","no-referrer");self.send_header("Content-Security-Policy","default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'");self.end_headers();self.wfile.write(body)
    def check(self):
        if self.headers.get("Host")!=f"127.0.0.1:{self.server.server_port}":
            self.send({"error":"Invalid host"},status=403);return False
        return True
    def do_GET(self):
        if not self.check():return
        path=urlparse(self.path)
        try:
            if path.path in ("/","/index.html","/editor.js","/render.js","/style.css"):
                f=ROOT/"web"/("index.html" if path.path=="/" else path.path[1:])
                data=f.read_bytes()
                if f.name=="index.html":data=data.replace(b"__TOKEN__",secret.encode())
                return self.send(data,{"html":"text/html; charset=utf-8","js":"text/javascript","css":"text/css"}[f.suffix[1:]])
            if self.headers.get("X-Vinyl-Token")!=secret:return self.send({"error":"Invalid session"},status=403)
            if path.path=="/api/status":return self.send(status())
            if path.path=="/api/cars":return self.send(cars)
            if path.path=="/api/mesh":
                code=parse_qs(path.query).get("code",[""])[0]
                if code not in codes:raise b.Error("Unknown vehicle")
                raw=subprocess.check_output([str(bridge),"mesh",str(game),code],timeout=180)
                if len(raw)>100*1024*1024 or raw[:4]!=b"VEH3":raise b.Error("Invalid mesh")
                return self.send(raw,"application/octet-stream")
            self.send({"error":"Not found"},status=404)
        except Exception as e:self.send({"error":str(e)},status=400)
    def do_POST(self):
        if not self.check():return
        if self.headers.get("X-Vinyl-Token")!=secret or self.headers.get("Origin")!=f"http://127.0.0.1:{self.server.server_port}": return self.send({"error":"Invalid session"},status=403)
        try:
            if self.path!="/api/publish":raise b.Error("Unknown route")
            self.send(publish(json.loads(self.read_body())))
        except Exception as e: traceback.print_exc();self.send({"error":str(e)},status=400)
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--game",help="Original game directory (otherwise detected from PengVIn)")
    ap.add_argument("--no-browser",action="store_true")
    args=ap.parse_args()
    initialize(args)
    server=ThreadingHTTPServer(("127.0.0.1",0),API)
    url=f"http://127.0.0.1:{server.server_port}/"
    print("Vinyl Studio Pengvin:",url,flush=True)
    if not args.no_browser:threading.Timer(.25,lambda:webbrowser.open(url)).start()
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()

if __name__=="__main__":
    try:main()
    except Exception as e:
        print("ERROR:",e,file=sys.stderr)
        sys.exit(1)
