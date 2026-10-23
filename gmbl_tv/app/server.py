"""GMBL TV – Home Assistant add-on server.

Two HTTP servers in one process, standard library only:

* TV interface (port 8765, reachable in the LAN):
    GET  /api/v1/hello                 discovery probe
    POST /api/v1/pair/start            TV asks for a pairing code
    GET  /api/v1/pair/status?id=…      TV polls until the code was entered in the panel
    GET  /api/v1/config                paired TV fetches its playlists (Bearer token)
    GET  /…                            optional: serves the web app from ./www

* Admin panel (port 8099, only via Home Assistant ingress):
    GET    /                           panel page
    GET    /api/state
    POST   /api/playlists              create or update
    DELETE /api/playlists/<id>
    POST   /api/devices/approve        {code, name, playlistIds}
    PUT    /api/devices/<id>           {name, playlistIds}
    DELETE /api/devices/<id>
"""

import json
import mimetypes
import os
import re
import secrets
import threading
import time
import urllib.parse
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VERSION = "0.2.0"
APP_DIR = os.path.dirname(os.path.abspath(__file__))
WWW_DIR = os.path.join(APP_DIR, "www")
PANEL_FILE = os.path.join(APP_DIR, "panel.html")
DATA_DIR = os.environ.get("GMBL_DATA", "/data")
DB_FILE = os.path.join(DATA_DIR, "gmbl.json")
OPTIONS_FILE = os.path.join(DATA_DIR, "options.json")
TV_PORT = int(os.environ.get("GMBL_TV_PORT", "8765"))
ADMIN_PORT = int(os.environ.get("GMBL_ADMIN_PORT", "8099"))
# Home Assistant's ingress proxy. Everything else is refused on the admin port.
ADMIN_ALLOW = [a.strip() for a in os.environ.get("GMBL_ADMIN_ALLOW", "172.30.32.2").split(",") if a.strip()]
PAIR_TTL = 15 * 60
MAX_BODY = 256 * 1024


def now_ms():
    return int(time.time() * 1000)


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def server_name():
    try:
        with open(OPTIONS_FILE, encoding="utf-8") as f:
            return json.load(f).get("server_name") or "GMBL Sync"
    except (OSError, ValueError):
        return "GMBL Sync"


# --------------------------------------------------------------------------- store


class Store:
    """Playlists and devices, kept in one JSON file in the add-on's /data folder."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.RLock()
        self.data = {"playlists": [], "devices": []}
        self.pending = {}  # pair id -> pairing request (memory only, expires)
        self._load()

    def _load(self):
        try:
            with open(self.path, encoding="utf-8") as f:
                loaded = json.load(f)
            self.data["playlists"] = loaded.get("playlists", [])
            self.data["devices"] = loaded.get("devices", [])
        except FileNotFoundError:
            pass
        except ValueError:
            log("WARN: gmbl.json unreadable – starting empty (old file kept as .broken)")
            os.replace(self.path, self.path + ".broken")

    def save(self):
        with self.lock:
            os.makedirs(os.path.dirname(self.path), exist_ok=True)
            tmp = self.path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(self.data, f, ensure_ascii=False, indent=2)
            os.replace(tmp, self.path)

    # ---- playlists

    def playlist(self, pid):
        return next((p for p in self.data["playlists"] if p["id"] == pid), None)

    def upsert_playlist(self, body):
        with self.lock:
            ptype = body.get("type") if body.get("type") in ("m3u", "xtream") else "m3u"
            name = (body.get("name") or "").strip()
            if not name:
                raise ValueError("Bitte einen Namen für die Playlist angeben.")
            fields = {
                "name": name,
                "type": ptype,
                "url": (body.get("url") or "").strip(),
                "server": (body.get("server") or "").strip().rstrip("/"),
                "username": (body.get("username") or "").strip(),
                "epgUrl": (body.get("epgUrl") or "").strip(),
                "streamFormat": body.get("streamFormat") if body.get("streamFormat") in ("ts", "m3u8") else "ts",
                "userAgent": (body.get("userAgent") or "").strip(),
            }
            if ptype == "m3u" and not fields["url"]:
                raise ValueError("Bitte die M3U-Adresse angeben.")
            if ptype == "xtream" and not (fields["server"] and fields["username"]):
                raise ValueError("Für Xtream werden Server und Benutzername gebraucht.")

            existing = self.playlist(body.get("id") or "")
            if existing:
                existing.update(fields)
                # An empty password field in the panel means "keep the stored one".
                if body.get("password"):
                    existing["password"] = body["password"]
                existing["updatedAt"] = now_ms()
                result = existing
            else:
                result = dict(fields, id=uuid.uuid4().hex[:12], password=body.get("password") or "", updatedAt=now_ms())
                self.data["playlists"].append(result)
            self.save()
            return result

    def delete_playlist(self, pid):
        with self.lock:
            before = len(self.data["playlists"])
            self.data["playlists"] = [p for p in self.data["playlists"] if p["id"] != pid]
            for d in self.data["devices"]:
                d["playlistIds"] = [x for x in d.get("playlistIds", []) if x != pid]
            self.save()
            return len(self.data["playlists"]) != before

    # ---- pairing

    def _expire_pending(self):
        limit = time.time() - PAIR_TTL
        for key in [k for k, v in self.pending.items() if v["created"] < limit and v["status"] == "pending"]:
            del self.pending[key]

    def start_pairing(self, body):
        with self.lock:
            self._expire_pending()
            used = {p["code"] for p in self.pending.values()}
            code = "%06d" % secrets.randbelow(1000000)
            while code in used:
                code = "%06d" % secrets.randbelow(1000000)
            pid = uuid.uuid4().hex
            self.pending[pid] = {
                "id": pid,
                "code": code,
                "status": "pending",
                "platform": str(body.get("platform") or "")[:40],
                "model": str(body.get("model") or "")[:80],
                "mac": str(body.get("mac") or "")[:40],
                "created": time.time(),
            }
            return self.pending[pid]

    def approve(self, code, name, playlist_ids):
        with self.lock:
            self._expire_pending()
            code = re.sub(r"\D", "", code or "")
            req = next((p for p in self.pending.values() if p["code"] == code and p["status"] == "pending"), None)
            if not req:
                raise ValueError("Code nicht gefunden oder abgelaufen. Am TV wird nach 15 Minuten ein neuer Code angezeigt.")
            device = {
                "id": uuid.uuid4().hex[:12],
                "name": (name or "").strip() or "TV",
                "token": secrets.token_urlsafe(32),
                "platform": req["platform"],
                "model": req["model"],
                "mac": req["mac"],
                "playlistIds": [p for p in playlist_ids or [] if self.playlist(p)],
                "createdAt": now_ms(),
                "lastSeen": None,
            }
            self.data["devices"].append(device)
            req["status"] = "approved"
            req["token"] = device["token"]
            req["deviceName"] = device["name"]
            self.save()
            return device

    def pair_status(self, pid):
        with self.lock:
            req = self.pending.get(pid)
            if not req:
                return {"status": "expired"}
            if req["status"] == "approved":
                # Hand the token out once, then forget the pairing request.
                del self.pending[pid]
                return {"status": "approved", "token": req["token"], "deviceName": req["deviceName"]}
            return {"status": "pending", "code": req["code"]}

    # ---- devices

    def device_by_token(self, token):
        if not token:
            return None
        for d in self.data["devices"]:
            if secrets.compare_digest(d["token"], token):
                return d
        return None

    def update_device(self, did, body):
        with self.lock:
            d = next((x for x in self.data["devices"] if x["id"] == did), None)
            if not d:
                return None
            if "name" in body:
                d["name"] = (body.get("name") or "").strip() or d["name"]
            if "playlistIds" in body:
                d["playlistIds"] = [p for p in body.get("playlistIds") or [] if self.playlist(p)]
            self.save()
            return d

    def delete_device(self, did):
        with self.lock:
            before = len(self.data["devices"])
            self.data["devices"] = [d for d in self.data["devices"] if d["id"] != did]
            self.save()
            return len(self.data["devices"]) != before

    def touch(self, device):
        with self.lock:
            device["lastSeen"] = now_ms()
            self.save()

    # ---- views

    def admin_state(self):
        with self.lock:
            self._expire_pending()
            playlists = []
            for p in self.data["playlists"]:
                view = {k: v for k, v in p.items() if k != "password"}
                view["hasPassword"] = bool(p.get("password"))
                playlists.append(view)
            devices = [{k: v for k, v in d.items() if k != "token"} for d in self.data["devices"]]
            pending = [
                {"code": p["code"], "platform": p["platform"], "model": p["model"], "mac": p["mac"],
                 "age": int(time.time() - p["created"])}
                for p in self.pending.values() if p["status"] == "pending"
            ]
            return {"version": VERSION, "serverName": server_name(), "tvPort": TV_PORT,
                    "playlists": playlists, "devices": devices, "pending": pending}

    def device_config(self, device):
        with self.lock:
            playlists = []
            for pid in device.get("playlistIds", []):
                p = self.playlist(pid)
                if p:
                    playlists.append(resolve_playlist(p))
            return {
                "device": {"id": device["id"], "name": device["name"]},
                "serverName": server_name(),
                "playlists": playlists,
            }


def resolve_playlist(p):
    """Turn a stored playlist into what the TV needs: a ready-to-load M3U URL and EPG URL."""
    out = {"id": p["id"], "name": p["name"], "type": p["type"], "updatedAt": p.get("updatedAt", 0),
           "userAgent": p.get("userAgent", "")}
    if p["type"] == "xtream":
        q = urllib.parse.urlencode({"username": p["username"], "password": p.get("password", "")})
        out["m3uUrl"] = "%s/get.php?%s&type=m3u_plus&output=%s" % (p["server"], q, p.get("streamFormat", "ts"))
        out["epgUrl"] = p.get("epgUrl") or "%s/xmltv.php?%s" % (p["server"], q)
        out["xtream"] = {"server": p["server"], "username": p["username"], "password": p.get("password", "")}
    else:
        out["m3uUrl"] = p["url"]
        out["epgUrl"] = p.get("epgUrl", "")
    return out


STORE = None  # set in main()


# --------------------------------------------------------------------------- http helpers


class BaseHandler(BaseHTTPRequestHandler):
    server_version = "GMBL-Sync/" + VERSION
    cors = False

    def log_message(self, fmt, *args):  # quieter than the default access log
        pass

    def _headers_common(self):
        if self.cors:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
            # Chrome-based TV browsers: allow a page from elsewhere to reach this LAN address.
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")

    def send_json(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._headers_common()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, status, msg):
        self.send_json(status, {"error": msg})

    def send_file(self, path):
        try:
            with open(path, "rb") as f:
                body = f.read()
        except OSError:
            return self.send_error_json(404, "Nicht gefunden")
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self.send_response(200)
        self._headers_common()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY:
            raise ValueError("Anfrage zu groß")
        raw = self.rfile.read(length) if length else b""
        if not raw:
            return {}
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("JSON-Objekt erwartet")
        return data

    def route(self, method):
        raise NotImplementedError

    def _dispatch(self, method):
        try:
            self.route(method)
        except ValueError as e:
            self.send_error_json(400, str(e))
        except Exception as e:  # noqa: BLE001 – never crash the server thread
            log("ERROR %s %s: %r" % (method, self.path, e))
            self.send_error_json(500, "Interner Fehler")

    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_DELETE(self):
        self._dispatch("DELETE")


# --------------------------------------------------------------------------- TV interface


class TvHandler(BaseHandler):
    cors = True

    def do_OPTIONS(self):
        self.send_response(204)
        self._headers_common()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _device(self):
        auth = self.headers.get("Authorization") or ""
        token = auth[7:] if auth.startswith("Bearer ") else ""
        return STORE.device_by_token(token)

    def route(self, method):
        url = urllib.parse.urlparse(self.path)
        path = url.path

        if path == "/api/v1/hello" and method == "GET":
            return self.send_json(200, {"app": "gmbl-tv-sync", "version": VERSION, "name": server_name()})

        if path == "/api/v1/pair/start" and method == "POST":
            req = STORE.start_pairing(self.read_json())
            log("Kopplung angefragt: Code %s (%s %s)" % (req["code"], req["platform"], req["model"]))
            return self.send_json(200, {"pairId": req["id"], "code": req["code"], "expiresIn": PAIR_TTL})

        if path == "/api/v1/pair/status" and method == "GET":
            pid = urllib.parse.parse_qs(url.query).get("id", [""])[0]
            return self.send_json(200, STORE.pair_status(pid))

        if path == "/api/v1/config" and method == "GET":
            device = self._device()
            if not device:
                return self.send_error_json(401, "Gerät nicht gekoppelt")
            STORE.touch(device)
            return self.send_json(200, STORE.device_config(device))

        if path.startswith("/api/"):
            return self.send_error_json(404, "Unbekannte Adresse")

        # Static web app (for TVs that open GMBL TV in their browser).
        if method == "GET" and os.path.isdir(WWW_DIR):
            rel = path.lstrip("/") or "index.html"
            full = os.path.realpath(os.path.join(WWW_DIR, rel))
            if not full.startswith(os.path.realpath(WWW_DIR) + os.sep) or not os.path.isfile(full):
                full = os.path.join(WWW_DIR, "index.html")
            return self.send_file(full)

        return self.send_error_json(404, "Nicht gefunden")


# --------------------------------------------------------------------------- admin panel


class AdminHandler(BaseHandler):
    def route(self, method):
        if self.client_address[0] not in ADMIN_ALLOW:
            return self.send_error_json(403, "Nur über Home Assistant erreichbar")

        path = urllib.parse.urlparse(self.path).path
        # Ingress forwards paths without its prefix; be lenient anyway.
        path = "/" + path.lstrip("/")

        if method == "GET" and path in ("/", "/index.html"):
            return self.send_file(PANEL_FILE)
        if method == "GET" and path == "/api/state":
            return self.send_json(200, STORE.admin_state())
        if method == "POST" and path == "/api/playlists":
            STORE.upsert_playlist(self.read_json())
            return self.send_json(200, STORE.admin_state())

        m = re.fullmatch(r"/api/playlists/([\w-]+)", path)
        if m and method == "DELETE":
            STORE.delete_playlist(m.group(1))
            return self.send_json(200, STORE.admin_state())

        if method == "POST" and path == "/api/devices/approve":
            body = self.read_json()
            device = STORE.approve(body.get("code"), body.get("name"), body.get("playlistIds"))
            log("Gerät gekoppelt: %s" % device["name"])
            return self.send_json(200, STORE.admin_state())

        m = re.fullmatch(r"/api/devices/([\w-]+)", path)
        if m and method == "PUT":
            if not STORE.update_device(m.group(1), self.read_json()):
                return self.send_error_json(404, "Gerät nicht gefunden")
            return self.send_json(200, STORE.admin_state())
        if m and method == "DELETE":
            STORE.delete_device(m.group(1))
            return self.send_json(200, STORE.admin_state())

        return self.send_error_json(404, "Nicht gefunden")


# --------------------------------------------------------------------------- main


def main():
    global STORE
    STORE = Store(DB_FILE)
    tv = ThreadingHTTPServer(("0.0.0.0", TV_PORT), TvHandler)
    admin = ThreadingHTTPServer(("0.0.0.0", ADMIN_PORT), AdminHandler)
    threading.Thread(target=admin.serve_forever, daemon=True).start()
    log("GMBL TV %s – TV-Schnittstelle auf Port %d, Verwaltung auf Port %d" % (VERSION, TV_PORT, ADMIN_PORT))
    tv.serve_forever()


if __name__ == "__main__":
    main()
