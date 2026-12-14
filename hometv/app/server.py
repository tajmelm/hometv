"""HomeTV – Home Assistant add-on server.

Two HTTP servers in one process, standard library only:

* TV interface (port 8765, reachable in the LAN):
    GET  /api/v1/hello                 discovery probe
    POST /api/v1/pair/start            TV asks for a pairing code
    GET  /api/v1/pair/status?id=…      TV polls until the code was entered in the panel
    GET  /api/v1/config                paired TV fetches its playlists (Bearer token)
    POST /api/v1/sync                  favourites, watchlist, progress – newest entry wins
    GET  /api/v1/playlist/<id>         M3U download through the add-on (no CORS problems)
    GET  /api/v1/xtream/<id>?action=…  Xtream API through the add-on (films, series)
    GET  /api/v1/news/<id>             new series / series with new episodes (tracked here)
    POST /api/v1/epg                   programme guide for channel ids {ids, from?, to?}
    GET  /api/v1/tc/start?t=…&u=…      live stream with sound converted to AAC (ffmpeg, HLS)
    GET  /api/v1/tc/vod?t=…&u=…&ss=…   film/episode from a position on: picture untouched, sound
                                       AAC, streamed as fragmented MP4 for the TV's own player
    POST /api/v1/log                   player events of a TV for the add-on log
    GET  /api/v1/subs/<sid>?t=…&from=…  subtitles of a film stream (tc/vod with &sub=&sid=)
    GET  /api/v1/tc/<session>/<file>   playlist and segments of that conversion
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

import gzip
import json
import mimetypes
import os
import re
import secrets
import shutil
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

mimetypes.add_type("application/vnd.android.package-archive", ".apk")

from android import Android
from vidaa import Vidaa
from vidaa_dns import VidaaDns, HOSTS as VIDAA_DNS_HOSTS, certificate as vidaa_certificate
import ssl
from transcode import Transcoder, start_vod_stream, stop_vod_stream, subs_path, probe_cached, probe_codecs, keyframe_before
from epg import EpgStore

VERSION = "1.16.18"
SYNC_KINDS = ("favorites", "watchlist", "progress")
DAY_MS = 24 * 3600 * 1000
TOMBSTONE_TTL_MS = 30 * DAY_MS  # "removed from favourites" markers
STALE_PROGRESS_MS = 180 * DAY_MS  # unfinished items untouched for half a year
XTREAM_PARAMS = ("action", "category_id", "series_id", "vod_id")
HIDDEN_KINDS = ("live", "movies", "series")
# Xtream actions whose answers are filtered by hidden film / series categories
XTREAM_FILTER = {"get_vod_categories": "movies", "get_vod_streams": "movies",
                 "get_series_categories": "series", "get_series": "series"}
DEFAULT_UA = "HomeTV/" + VERSION
PLAYLIST_MAX_AGE = 6 * 3600  # seconds – refreshed in the background after that
VOD_URL = re.compile(r"/(movie|series)/", re.I)
APP_DIR = os.path.dirname(os.path.abspath(__file__))
WWW_DIR = os.path.join(APP_DIR, "www")
PANEL_FILE = os.path.join(APP_DIR, "panel.html")
APK_DIR = os.path.join(APP_DIR, "apk")
TIZEN_DIR = os.path.join(APP_DIR, "tizen")
DATA_DIR = os.environ.get("HOMETV_DATA", "/data")
DB_FILE = os.path.join(DATA_DIR, "hometv.json")
CACHE_DIR = os.path.join(DATA_DIR, "cache")
OPTIONS_FILE = os.path.join(DATA_DIR, "options.json")
TV_PORT = int(os.environ.get("HOMETV_TV_PORT", "8765"))
ADMIN_PORT = int(os.environ.get("HOMETV_ADMIN_PORT", "8099"))
# Home Assistant's ingress proxy. Everything else is refused on the admin port.
ADMIN_ALLOW = [a.strip() for a in os.environ.get("HOMETV_ADMIN_ALLOW", "172.30.32.2").split(",") if a.strip()]
PAIR_TTL = 15 * 60
MAX_BODY = 256 * 1024


def now_ms():
    return int(time.time() * 1000)


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def option(name):
    try:
        with open(OPTIONS_FILE, encoding="utf-8") as f:
            return json.load(f).get(name)
    except (OSError, ValueError):
        return None


def server_name():
    return option("server_name") or "HomeTV Sync"


# --------------------------------------------------------------------------- store


# subtitle extraction per film stream: sid -> running / done / error
SUBS_STATE = {}
SEEN_FIRST = set()  # first segment requests of film streams (troubleshooting)

class Store:
    """Playlists, devices and the shared sync state, kept in one JSON file in /data."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.RLock()
        self.data = {"playlists": [], "devices": [], "sync": {k: {} for k in SYNC_KINDS}}
        self.pending = {}  # pair id -> pairing request (memory only, expires)
        self._load()

    def _load(self):
        try:
            with open(self.path, encoding="utf-8") as f:
                loaded = json.load(f)
            self.data["playlists"] = loaded.get("playlists", [])
            self.data["devices"] = loaded.get("devices", [])
            sync = loaded.get("sync") or {}
            self.data["sync"] = {k: dict(sync.get(k) or {}) for k in SYNC_KINDS}
        except FileNotFoundError:
            pass
        except ValueError:
            log("WARN: hometv.json unreadable – starting empty (old file kept as .broken)")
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
                drop_playlist_cache(existing["id"])
                result = existing
            else:
                result = dict(fields, id=uuid.uuid4().hex[:12], password=body.get("password") or "", updatedAt=now_ms())
                self.data["playlists"].append(result)
            self.save()
            return result

    def set_hidden(self, pid, body):
        """Groups / categories of a playlist that no TV shows (live: group names, films/series: category ids)."""
        with self.lock:
            p = self.playlist(pid)
            if not p:
                return None
            hidden = {}
            for kind in HIDDEN_KINDS:
                items = body.get(kind) if isinstance(body.get(kind), list) else []
                hidden[kind] = sorted({str(x)[:300] for x in items if str(x).strip()})
            p["hidden"] = hidden
            p["updatedAt"] = now_ms()  # TVs notice the change and reload their lists
            self.save()
            return p

    def delete_playlist(self, pid):
        with self.lock:
            before = len(self.data["playlists"])
            self.data["playlists"] = [p for p in self.data["playlists"] if p["id"] != pid]
            drop_playlist_cache(pid)
            for d in self.data["devices"]:
                d["playlistIds"] = [x for x in d.get("playlistIds", []) if x != pid]
            # Films and series of a deleted playlist take their progress and favourites with them.
            marker = ":" + pid + ":"
            for kind in SYNC_KINDS:
                bucket = self.data["sync"][kind]
                for key in [k for k in bucket if marker in k]:
                    del bucket[key]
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

    # ---- sync

    def merge_sync(self, changes):
        """Apply a TV's changes (newest timestamp per entry wins) and return the full state."""
        with self.lock:
            limit = now_ms() + 60 * 1000  # tolerate small clock differences, refuse far-future stamps
            for kind in SYNC_KINDS:
                incoming = (changes or {}).get(kind) or {}
                if not isinstance(incoming, dict):
                    continue
                bucket = self.data["sync"][kind]
                for key, entry in list(incoming.items())[:2000]:
                    clean = sanitize_entry(key, entry)
                    if not clean:
                        continue
                    clean["t"] = min(clean["t"], limit)
                    current = bucket.get(key)
                    if current is None or clean["t"] >= current.get("t", 0):
                        bucket[key] = clean
            self._housekeeping()
            self.save()
            return {k: dict(v) for k, v in self.data["sync"].items()}

    def _housekeeping(self):
        """Keeps hometv.json small: drop old removal markers, slim down finished items, forget stale ones."""
        now = now_ms()
        sync = self.data["sync"]
        for kind in ("favorites", "watchlist"):
            bucket = sync[kind]
            for key in [k for k, e in bucket.items() if not e.get("on") and now - e.get("t", 0) > TOMBSTONE_TTL_MS]:
                del bucket[key]
        progress = sync["progress"]
        for key, e in list(progress.items()):
            if e.get("watched"):
                meta = e.get("meta") or {}
                slim = {"watched": True, "t": e.get("t", 0)}
                if meta.get("seriesId"):
                    slim["meta"] = {"seriesId": meta["seriesId"], "playlistId": meta.get("playlistId", "")}
                progress[key] = slim
            elif now - e.get("t", 0) > STALE_PROGRESS_MS:
                del progress[key]

    def sync_counts(self):
        with self.lock:
            s = self.data["sync"]
            return {
                "favorites": sum(1 for e in s["favorites"].values() if e.get("on")),
                "watchlist": sum(1 for e in s["watchlist"].values() if e.get("on")),
                "inProgress": sum(1 for k, e in s["progress"].items() if not e.get("watched") and not k.startswith("state:")),
                "watched": sum(1 for e in s["progress"].values() if e.get("watched")),
            }

    def device_playlist(self, device, pid):
        """A playlist this device may use, or None."""
        if pid not in device.get("playlistIds", []):
            return None
        return self.playlist(pid)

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
                    "playlists": playlists, "devices": devices, "pending": pending,
                    "sync": self.sync_counts()}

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
    # The TV loads the list through the add-on: no CORS limits, provider User-Agent applied here.
    out["proxyPath"] = "/api/v1/playlist/" + p["id"]
    return out


META_FIELDS = {
    "type": str, "title": str, "poster": str, "playlistId": str, "id": str, "ext": str,
    "seriesId": str, "seriesTitle": str, "season": int, "episode": int,
}


def sanitize_entry(key, entry):
    """Only accept the fields the app writes, with sane types and sizes."""
    if not isinstance(key, str) or not key or len(key) > 200 or not isinstance(entry, dict):
        return None
    try:
        t = int(entry.get("t"))
    except (TypeError, ValueError):
        return None
    clean = {"t": t}
    if "on" in entry:
        clean["on"] = bool(entry["on"])
    for num in ("pos", "dur"):
        if isinstance(entry.get(num), (int, float)) and entry[num] >= 0:
            clean[num] = round(float(entry[num]), 1)
    if "watched" in entry:
        clean["watched"] = bool(entry["watched"])
    if isinstance(entry.get("ord"), int) and not isinstance(entry.get("ord"), bool) and 0 <= entry["ord"] < 100000:
        clean["ord"] = entry["ord"]
    meta = entry.get("meta")
    if isinstance(meta, dict):
        m = {}
        for field, typ in META_FIELDS.items():
            v = meta.get(field)
            if typ is int and isinstance(v, (int, float)) and not isinstance(v, bool):
                m[field] = int(v)
            elif typ is str and isinstance(v, (str, int)) and not isinstance(v, bool):
                m[field] = str(v)[:500]
        if m:
            clean["meta"] = m
    return clean


# ---------------------------------------------------------------- playlist cache

_refreshing = set()
_refresh_lock = threading.Lock()


def cache_path(pid):
    return os.path.join(CACHE_DIR, re.sub(r"[^\w-]", "", pid) + ".m3u.gz")


def drop_playlist_cache(pid):
    try:
        os.remove(cache_path(pid))
    except OSError:
        pass


def strip_vod(text):
    """Live channels only: films and series of Xtream lists have their own sections in the app."""
    out, pending, kept, dropped = [], [], 0, 0
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if s.startswith("#"):
            if s.upper().startswith("#EXTM3U"):
                out.append(s)
            else:
                pending.append(s)
            continue
        if VOD_URL.search(s):
            dropped += 1
        else:
            out.extend(pending)
            out.append(s)
            kept += 1
        pending = []
    return "\n".join(out) + "\n", kept, dropped


GROUP_ATTR = re.compile(r'group-title="([^"]*)"', re.I)


def hidden_of(p, kind):
    return set((p.get("hidden") or {}).get(kind) or [])


def channel_groups(text):
    """Live group names with channel counts, in playlist order."""
    counts, group, ext = {}, None, None
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if s.upper().startswith("#EXTINF"):
            m = GROUP_ATTR.search(s)
            group = m.group(1).strip() if m else None
        elif s.upper().startswith("#EXTGRP:"):
            ext = s[8:].strip()
        elif not s.startswith("#"):
            name = group or ext or "Ohne Gruppe"
            counts[name] = counts.get(name, 0) + 1
            group = None
    return counts


def filter_groups(text, hidden):
    """Drop the channels of hidden groups from an M3U text."""
    if not hidden:
        return text
    out, pending, group, ext = [], [], None, None
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if s.startswith("#"):
            if s.upper().startswith("#EXTM3U"):
                out.append(s)
                continue
            if s.upper().startswith("#EXTINF"):
                m = GROUP_ATTR.search(s)
                group = m.group(1).strip() if m else None
            elif s.upper().startswith("#EXTGRP:"):
                ext = s[8:].strip()
            pending.append(s)
            continue
        if (group or ext or "Ohne Gruppe") not in hidden:
            out.extend(pending)
            out.append(s)
        pending, group = [], None
    return "\n".join(out) + "\n"


def refresh_playlist(p):
    """Download from the provider, keep live channels, store gzip-compressed. Returns the file path."""
    url = resolve_playlist(p)["m3uUrl"]
    with urllib.request.urlopen(provider_request(p, url), timeout=180) as resp:
        raw = resp.read()
    text = raw.decode("utf-8", errors="replace")
    slim, kept, dropped = strip_vod(text)
    os.makedirs(CACHE_DIR, exist_ok=True)
    path = cache_path(p["id"])
    tmp = path + ".tmp"
    with gzip.open(tmp, "wb", compresslevel=6) as f:
        f.write(slim.encode("utf-8"))
    os.replace(tmp, path)
    log("Playlist „%s“ aktualisiert: %d Kanäle (%d Filme/Folgen ausgeblendet, %.1f MB → %.1f MB)"
        % (p["name"], kept, dropped, len(raw) / 1e6, os.path.getsize(path) / 1e6))
    return path


def refresh_in_background(p):
    with _refresh_lock:
        if p["id"] in _refreshing:
            return
        _refreshing.add(p["id"])

    def run():
        try:
            refresh_playlist(p)
        except Exception as e:  # noqa: BLE001
            log("Playlist „%s“ konnte nicht aktualisiert werden: %r" % (p["name"], e))
        finally:
            with _refresh_lock:
                _refreshing.discard(p["id"])

    threading.Thread(target=run, daemon=True).start()


def provider_request(p, url):
    return urllib.request.Request(url, headers={"User-Agent": p.get("userAgent") or DEFAULT_UA})


def xtream_get(p, url, timeout=90):
    with urllib.request.urlopen(provider_request(p, url), timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", "replace"))


def xtream_action(p, action):
    q = urllib.parse.urlencode({"username": p["username"], "password": p.get("password", ""), "action": action})
    return xtream_get(p, "%s/player_api.php?%s" % (p["server"], q))


def playlist_groups(p):
    """Everything the provider offers, for the panel's "hide groups" dialog."""
    path = cache_path(p["id"])
    if not os.path.isfile(path):
        path = refresh_playlist(p)
    with gzip.open(path, "rb") as f:
        counts = channel_groups(f.read().decode("utf-8", "replace"))
    out = {"live": [{"name": k, "count": v} for k, v in counts.items()], "movies": [], "series": [],
           "hidden": {k: sorted(hidden_of(p, k)) for k in HIDDEN_KINDS}, "errors": []}
    if p["type"] == "xtream":
        for kind, action in (("movies", "get_vod_categories"), ("series", "get_series_categories")):
            try:
                cats = xtream_action(p, action)
                out[kind] = [{"id": str(c.get("category_id")), "name": c.get("category_name") or "?"}
                             for c in cats if isinstance(c, dict)]
            except Exception as e:  # noqa: BLE001 – the panel shows what is missing
                out["errors"].append("%s: %s" % ("Filme" if kind == "movies" else "Serien", e))
    return out


# ---------------------------------------------------------------- series news

NEWS_REFRESH_S = 3 * 3600  # how often the provider's full series list is fetched again
NEWS_KEEP_MS = 60 * 86400 * 1000  # only series new / changed within this time go to the TVs
_news_lock = threading.Lock()
_news_cache = {}  # pid -> (fetched_at, items for the TVs)


def _seen_path():
    return os.path.join(os.path.dirname(STORE.path), "series_seen.json")


def _seen_load():
    try:
        with open(_seen_path(), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _seen_save(seen):
    tmp = _seen_path() + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(seen, f, separators=(",", ":"))
    os.replace(tmp, _seen_path())


def series_news(p):
    """New series (first seen by the add-on) and series the provider changed lately.

    The first list of a playlist is the baseline: nothing in it counts as new."""
    with _news_lock:
        hit = _news_cache.get(p["id"])
        if hit and time.time() - hit[0] < NEWS_REFRESH_S:
            return hit[1]
        items = xtream_action(p, "get_series")
        if not isinstance(items, list):
            items = []
        hidden = hidden_of(p, "series")
        seen = _seen_load()
        known = seen.get(p["id"])
        baseline = known is None
        known = known or {}
        now = now_ms()
        out = []
        for x in items:
            if not isinstance(x, dict) or x.get("series_id") is None:
                continue
            sid = str(x.get("series_id"))
            first = known.get(sid)
            if first is None:
                first = 0 if baseline else now
                known[sid] = first
            if str(x.get("category_id")) in hidden:
                continue
            try:
                mod = int(float(x.get("last_modified") or 0)) * 1000
            except (TypeError, ValueError):
                mod = 0
            if mod > now + 86400 * 1000:
                mod = 0
            if (first and now - first < NEWS_KEEP_MS) or (mod and now - mod < NEWS_KEEP_MS):
                out.append({"id": sid, "name": str(x.get("name") or "")[:200], "cover": str(x.get("cover") or "")[:500],
                            "first": first, "modified": mod})
        seen[p["id"]] = known
        # forget playlists that no longer exist
        ids = {pl["id"] for pl in STORE.data.get("playlists", [])}
        for pid in [k for k in seen if k not in ids]:
            del seen[pid]
        _seen_save(seen)
        _news_cache[p["id"]] = (time.time(), out)
        return out


_SUPERVISOR_WARNED = set()


def supervisor_get(path):
    token = os.environ.get("SUPERVISOR_TOKEN")
    if not token:
        if "token" not in _SUPERVISOR_WARNED:
            _SUPERVISOR_WARNED.add("token")
            log("Hinweis: keine Verbindung zur Supervisor-API – HA-IP bitte in der Konfiguration (ha_ip) eintragen")
        return None
    req = urllib.request.Request("http://supervisor" + path, headers={"Authorization": "Bearer " + token})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.load(r).get("data")
    except Exception as e:  # noqa: BLE001 – the Supervisor API is optional here
        if path not in _SUPERVISOR_WARNED:
            _SUPERVISOR_WARNED.add(path)
            log("Hinweis: Supervisor %s nicht lesbar (%s)" % (path, e))
        return None


_HA_IP = {"v": "", "t": 0.0}


def ha_ip():
    """Address the TVs use to reach this add-on: option ha_ip, else HA's primary IPv4."""
    manual = (option("ha_ip") or "").strip()
    if manual:
        return manual
    if time.time() - _HA_IP["t"] > 300:
        info = supervisor_get("/network/info") or {}
        for iface in info.get("interfaces", []):
            if iface.get("primary") and iface.get("ipv4", {}).get("address"):
                _HA_IP["v"] = iface["ipv4"]["address"][0].split("/")[0]
                _HA_IP["t"] = time.time()
                break
    return _HA_IP["v"]


STORE = None  # set in main()
VIDAA = None  # Hisense VIDAA installer, set in main()
VIDAA_DNS = None  # Hisense (alt): DNS + browser installer for older firmware, set in main()
ANDROID = None  # Android / Fire TV installer over ADB, set in main()
TRANSCODER = None  # live sound conversion, set in main()
EPG = None  # programme guide, set in main()


# --------------------------------------------------------------------------- http helpers


class BaseHandler(BaseHTTPRequestHandler):
    server_version = "HomeTV-Sync/" + VERSION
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

    def send_wgt(self):
        body = build_wgt()
        self.send_response(200)
        self._headers_common()
        self.send_header("Content-Type", "application/widget")
        self.send_header("Content-Disposition", 'attachment; filename="HomeTV.wgt"')
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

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

    def read_json(self, limit=MAX_BODY):
        length = int(self.headers.get("Content-Length") or 0)
        if length > limit:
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


def build_wgt():
    """Zip the Tizen loader with this add-on's URL. The TV loads the interface from here."""
    import io
    import zipfile
    url = ("http://%s:%d/" % (ha_ip(), TV_PORT)) if ha_ip() else ""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name in ("config.xml", "index.html", "icon.png"):
            with open(os.path.join(TIZEN_DIR, name), "rb") as f:
                data = f.read()
            if name == "index.html" and url:
                data = data.replace(b"__HOMETV_SERVER__", url.encode())
            z.writestr(name, data)
    return buf.getvalue()


class TvHandler(BaseHandler):
    cors = True

    def do_OPTIONS(self):
        self.send_response(204)
        self._headers_common()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def send_playlist(self, p):
        """Serve the cached live list; fetch it on first use, refresh it in the background when old."""
        path = cache_path(p["id"])
        try:
            age = time.time() - os.path.getmtime(path)
        except OSError:
            age = None
        try:
            if age is None:
                path = refresh_playlist(p)
            elif age > PLAYLIST_MAX_AGE:
                refresh_in_background(p)
        except urllib.error.HTTPError as e:
            return self.send_error_json(502, "Anbieter antwortet mit Fehler %d" % e.code)
        except (urllib.error.URLError, OSError) as e:
            return self.send_error_json(502, "Anbieter nicht erreichbar: %s" % getattr(e, "reason", e))
        with open(path, "rb") as f:
            data = f.read()
        gz = "gzip" in (self.headers.get("Accept-Encoding") or "")
        hidden = hidden_of(p, "live")
        if hidden:
            text = filter_groups(gzip.decompress(data).decode("utf-8", "replace"), hidden)
            data = text.encode("utf-8")
            if gz:
                data = gzip.compress(data, 5)
        elif not gz:
            data = gzip.decompress(data)
        self.send_response(200)
        self._headers_common()
        self.send_header("Content-Type", "audio/x-mpegurl; charset=utf-8")
        if gz:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def proxy(self, p, url, content_type, timeout):
        """Fetch from the provider and stream the answer to the TV."""
        try:
            with urllib.request.urlopen(provider_request(p, url), timeout=timeout) as resp:
                self.send_response(200)
                self._headers_common()
                self.send_header("Content-Type", content_type)
                length = resp.headers.get("Content-Length")
                if length:
                    self.send_header("Content-Length", length)
                    self.end_headers()
                    shutil.copyfileobj(resp, self.wfile, 64 * 1024)
                else:
                    data = resp.read()
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
        except urllib.error.HTTPError as e:
            self.send_error_json(502, "Anbieter antwortet mit Fehler %d" % e.code)
        except (urllib.error.URLError, OSError) as e:
            reason = getattr(e, "reason", e)
            self.send_error_json(502, "Anbieter nicht erreichbar: %s" % reason)

    def tc_target(self, query):
        """Checks ?t= and ?u= of a conversion request. Returns (device, playlist, stream) or
        None after sending the error. The <video> element cannot send headers, hence ?t=."""
        device = STORE.device_by_token(query.get("t", [""])[0])
        if not device:
            self.send_error_json(401, "Gerät nicht gekoppelt")
            return None
        stream = query.get("u", [""])[0]
        target = urllib.parse.urlparse(stream)
        if target.scheme not in ("http", "https") or not target.hostname:
            self.send_error_json(400, "Ungültige Stream-Adresse")
            return None
        # Only streams of this device's own playlists – no open proxy.
        playlist = None
        for pid in device.get("playlistIds", []):
            p = STORE.playlist(pid)
            if not p:
                continue
            source = p.get("server") if p.get("type") == "xtream" else p.get("url")
            if source and urllib.parse.urlparse(source).hostname == target.hostname:
                playlist = p
                break
            if p.get("type") != "xtream" and playlist is None:
                playlist = p  # M3U lists may point to other hosts
        if not playlist:
            self.send_error_json(403, "Stream gehört zu keiner Playlist dieses Geräts")
            return None
        if not Transcoder.available():
            self.send_error_json(501, "ffmpeg fehlt im Add-on")
            return None
        return device, playlist, stream

    def start_transcode(self, query):
        target = self.tc_target(query)
        if not target:
            return
        device, playlist, stream = target
        sess = TRANSCODER.start(stream, playlist.get("userAgent") or DEFAULT_UA)
        if not sess:
            return self.send_error_json(502, "Stream ließ sich nicht umwandeln")
        STORE.touch(device)
        self.send_response(302)
        self._headers_common()
        self.send_header("Location", "/api/v1/tc/%s/index.m3u8" % sess.id)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def start_vod_hls(self, query):
        """Film/episode for Safari (iPad, iPhone): HLS with fMP4 segments – Safari plays a
        progressive video only from servers that answer byte ranges."""
        target = self.tc_target(query)
        if not target:
            return
        device, playlist, stream = target
        try:
            start = max(0.0, float(query.get("ss", ["0"])[0]))
        except ValueError:
            return self.send_error_json(400, "Ungültige Startposition")
        ua = playlist.get("userAgent") or DEFAULT_UA
        sid = query.get("sid", [""])[0]
        sub = query.get("sub", [""])[0]
        sid = sid if re.fullmatch(r"[\w-]{6,40}", sid or "") else ""
        sub = int(sub) if sub.isdigit() else None
        info = probe_codecs(stream, ua, log)
        vod = {"start": start, "hevc": info.get("video") == "hevc"}
        if sid and sub is not None and sub < len(info.get("subs") or []) and info["subs"][sub].get("codec") not in (
                "hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle"):
            os.makedirs(os.path.dirname(subs_path(sid)), exist_ok=True)
            kf = keyframe_before(stream, ua, start) if start > 0 else None
            vod.update(sub=sub, subfile=subs_path(sid), shift=(start - kf) if kf is not None else 0.0)
            SUBS_STATE[sid] = "running"
        elif sid and sub is not None:
            SUBS_STATE[sid] = "error"
        log("Film als HLS ab %d s%s" % (start, ", Untertitel-Spur %d" % sub if vod.get("subfile") else ""))
        sess = TRANSCODER.start(stream, ua, vod)
        if not sess:
            return self.send_error_json(502, "Film ließ sich nicht umwandeln")
        STORE.touch(device)
        self.send_response(302)
        self._headers_common()
        self.send_header("Location", "/api/v1/tc/%s/master.m3u8" % sess.id)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def stream_vod(self, query):
        """Film/episode with converted sound, piped straight from ffmpeg as fragmented MP4.

        The picture is copied, so the TV decodes it exactly as before (HEVC included);
        seeking = a new request with another ?ss=."""
        target = self.tc_target(query)
        if not target:
            return
        device, playlist, stream = target
        try:
            start = max(0.0, float(query.get("ss", ["0"])[0]))
        except ValueError:
            return self.send_error_json(400, "Ungültige Startposition")
        ua = playlist.get("userAgent") or DEFAULT_UA
        sid = query.get("sid", [""])[0]
        sub = query.get("sub", [""])[0]
        sid = sid if re.fullmatch(r"[\w-]{6,40}", sid or "") else ""
        sub = int(sub) if sub.isdigit() else None
        keep = query.get("keep", [""])[0] == "1" and sid and sub is not None
        log("Film-Umwandlung%s ab %d s%s%s" % (" (nur Untertitel, MKV)" if keep else "", start, ", Untertitel-Spur %d" % sub if sid and sub is not None else "",
                                            ", Range " + self.headers["Range"] if self.headers.get("Range") else ""))
        proc = start_vod_stream(stream, ua, start, sub if sid else None, sid, log, keep)
        first = proc.stdout.read1(65536) if proc.stdout else b""
        if not first and sid and sub is not None:
            # e.g. picture subtitles (PGS/DVD) cannot become text: play without them
            stop_vod_stream(proc)
            SUBS_STATE[sid] = "error"
            log("Film-Umwandlung: Untertitel lassen sich nicht umwandeln – ohne weiter")
            keep = False
            proc = start_vod_stream(stream, ua, start, log=log)
            first = proc.stdout.read1(65536) if proc.stdout else b""
        elif sid and sub is not None:
            SUBS_STATE[sid] = "running"
        if not first:
            stop_vod_stream(proc)
            return self.send_error_json(502, "Film ließ sich nicht umwandeln")
        STORE.touch(device)
        self.close_connection = True
        self.send_response(200)
        self._headers_common()
        self.send_header("Content-Type", "video/x-matroska" if keep else "video/mp4")
        self.send_header("Connection", "close")
        self.end_headers()
        sent = 0
        why = "Film zu Ende"
        try:
            chunk = first
            while chunk:
                self.wfile.write(chunk)
                sent += len(chunk)
                chunk = proc.stdout.read1(65536)
            if proc.poll() not in (None, 0):
                why = "ffmpeg beendet (%s)" % proc.returncode
        except OSError:
            why = "TV hat abgebrochen"  # stop, seek, next episode
        finally:
            stop_vod_stream(proc)
            log("Film-Umwandlung Ende: %s, %.1f MB gesendet" % (why, sent / 1048576))
            if sid and SUBS_STATE.get(sid) == "running":
                SUBS_STATE[sid] = "done"

    def send_subs(self, sid, query):
        """Subtitle text written so far for a film stream (?from = bytes already fetched).
        Only whole cues: the answer ends after the last blank line."""
        if not STORE.device_by_token(query.get("t", [""])[0]):
            return self.send_error_json(401, "Gerät nicht gekoppelt")
        try:
            start = max(0, int(query.get("from", ["0"])[0]))
        except ValueError:
            start = 0
        data = b""
        try:
            with open(subs_path(sid), "rb") as fh:
                fh.seek(start)
                data = fh.read(512 * 1024)
        except OSError:
            pass
        cut = data.rfind(b"\n\n")
        data = data[: cut + 2] if cut >= 0 else b""
        return self.send_json(200, {
            "text": data.decode("utf-8", "ignore"),
            "next": start + len(data),
            "state": SUBS_STATE.get(sid, "waiting"),
        })

    def xtream_filtered(self, p, target, params, hidden):
        """Like proxy(), but without the categories hidden in the panel."""
        if params.get("category_id") in hidden:
            return self.send_json(200, [])
        try:
            items = xtream_get(p, target)
        except urllib.error.HTTPError as e:
            return self.send_error_json(502, "Anbieter antwortet mit Fehler %d" % e.code)
        except (urllib.error.URLError, OSError, ValueError) as e:
            return self.send_error_json(502, "Anbieter nicht erreichbar: %s" % getattr(e, "reason", e))
        if isinstance(items, list):
            items = [x for x in items if not (isinstance(x, dict) and str(x.get("category_id")) in hidden)]
        return self.send_json(200, items)

    def _device(self):
        auth = self.headers.get("Authorization") or ""
        token = auth[7:] if auth.startswith("Bearer ") else ""
        return STORE.device_by_token(token)

    def send_vidaa_install_page(self):
        """Hisense (alt): the TV opened vidaahub.com, which our DNS points here."""
        url = ("http://%s:%d/" % (ha_ip(), TV_PORT)) if ha_ip() else ""
        with open(os.path.join(APP_DIR, "vidaa_install.html"), encoding="utf-8") as f:
            page = f.read().replace("{APP_URL}", url).replace("{ICON}", url + "hometv-icon-300.png")
        body = page.encode("utf-8")
        self.send_response(200)
        self._headers_common()
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def route(self, method):
        url = urllib.parse.urlparse(self.path)
        path = url.path

        host = (self.headers.get("Host") or "").split(":")[0].strip().lower()
        if host in VIDAA_DNS_HOSTS:
            if method == "POST" and path == "/api/v1/vidaa-legacy/report":
                VIDAA_DNS.set_report(self.read_json())
                return self.send_json(200, {"ok": True})
            if method == "GET" and path in ("/", "/index.html"):
                return self.send_vidaa_install_page()

        if path == "/hometv.wgt" and method == "GET":
            # Samsung Tizen package (unsigned – the installer tool signs it for the TV),
            # with this add-on's address filled in.
            return self.send_wgt()

        if path == "/hometv.apk" and method == "GET":
            # Sideload by hand (e.g. app "Downloader" on Fire TV): http://<HA-IP>:8765/hometv.apk
            return self.send_file(os.path.join(APK_DIR, "hometv.apk"))

        if path == "/api/v1/hello" and method == "GET":
            return self.send_json(200, {"app": "hometv-sync", "version": VERSION, "name": server_name(),
                                        "apk": ANDROID.apk_version() if ANDROID else ""})

        if path == "/api/v1/log" and method == "POST":
            # player events of a TV, for troubleshooting in the add-on log
            device = self._device()
            if not device:
                return self.send_error_json(401, "Gerät nicht gekoppelt")
            body = self.read_json(8192) or {}
            msg = str(body.get("msg", ""))[:300] if isinstance(body, dict) else ""
            if msg:
                log("TV %s: %s" % (device.get("name") or self.client_address[0], msg))
            return self.send_json(200, {"ok": True})

        if path == "/api/v1/android/update" and method == "POST":
            # The Android/Fire TV app asks for its own update: install over ADB to the address
            # the request came from. Runs in the background – the install restarts the app.
            device = self._device()
            if not device:
                return self.send_error_json(401, "Gerät nicht gekoppelt")
            ip = self.client_address[0]

            def run():
                try:
                    ANDROID.install(ip)
                except ValueError as e:
                    log("App-Update für %s fehlgeschlagen: %s" % (ip, e))

            threading.Thread(target=run, daemon=True).start()
            return self.send_json(202, {"ok": True})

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

        if path == "/api/v1/sync" and method == "POST":
            device = self._device()
            if not device:
                return self.send_error_json(401, "Gerät nicht gekoppelt")
            body = self.read_json(limit=4 * 1024 * 1024)
            state = STORE.merge_sync(body.get("changes"))
            STORE.touch(device)
            return self.send_json(200, {"state": state, "serverTime": now_ms()})

        if path == "/api/v1/epg" and method == "POST":
            device = self._device()
            if not device:
                return self.send_error_json(401, "Gerät nicht gekoppelt")
            try:
                body = self.read_json()
            except ValueError as e:
                return self.send_error_json(400, str(e))
            ids = [str(x) for x in (body.get("ids") or []) if x][:800]
            now = time.time()
            try:
                frm = float(body.get("from") or now - 1800)
                to = float(body.get("to") or now + 6 * 3600)
            except (TypeError, ValueError):
                return self.send_error_json(400, "Ungültiger Zeitraum")
            guides, loading = [], False
            for pid in device.get("playlistIds", []):
                p = STORE.playlist(pid)
                if not p:
                    continue
                url = resolve_playlist(p).get("epgUrl")
                if not url:
                    continue
                g = EPG.guide(p["id"], url, p.get("userAgent") or DEFAULT_UA)
                if g is None:
                    loading = True
                else:
                    guides.append(g)
                loading = loading or EPG.is_loading(p["id"]) and g is None
            STORE.touch(device)
            return self.send_json(200, {"items": EPG.lookup(guides, ids, frm, to), "loading": loading,
                                        "available": bool(guides)})

        m = re.fullmatch(r"/api/v1/news/([\w-]+)", path)
        if m and method == "GET":
            device = self._device()
            if not device:
                return self.send_error_json(401, "Gerät nicht gekoppelt")
            p = STORE.device_playlist(device, m.group(1))
            if not p:
                return self.send_error_json(404, "Playlist ist diesem Gerät nicht zugewiesen")
            if p["type"] != "xtream":
                return self.send_json(200, {"items": []})
            try:
                items = series_news(p)
            except Exception as e:  # noqa: BLE001 – the TV shows the message
                return self.send_error_json(502, "Anbieter nicht erreichbar: %s" % getattr(e, "reason", e))
            return self.send_json(200, {"items": items})

        m = re.fullmatch(r"/api/v1/(playlist|xtream)/([\w-]+)", path)
        if m and method == "GET":
            device = self._device()
            if not device:
                return self.send_error_json(401, "Gerät nicht gekoppelt")
            p = STORE.device_playlist(device, m.group(2))
            if not p:
                return self.send_error_json(404, "Playlist ist diesem Gerät nicht zugewiesen")
            if m.group(1) == "playlist":
                return self.send_playlist(p)
            if p["type"] != "xtream":
                return self.send_error_json(400, "Filme und Serien gibt es nur mit einem Xtream-Login")
            query = urllib.parse.parse_qs(url.query)
            params = {"username": p["username"], "password": p.get("password", "")}
            for key in XTREAM_PARAMS:
                if query.get(key):
                    params[key] = query[key][0]
            target = "%s/player_api.php?%s" % (p["server"], urllib.parse.urlencode(params))
            kind = XTREAM_FILTER.get(params.get("action", ""))
            hidden = hidden_of(p, kind) if kind else set()
            if hidden:
                return self.xtream_filtered(p, target, params, hidden)
            return self.proxy(p, target, "application/json; charset=utf-8", 60)

        if path == "/api/v1/subinfo" and method == "GET":
            # names of a film's subtitles as the file states them (TVs often show only the language)
            target = self.tc_target(urllib.parse.parse_qs(url.query))
            if not target:
                return None
            # only what is known already: probing now would open a second connection to the
            # provider while the TV streams (many allow only one)
            info = probe_cached(target[2])
            return self.send_json(200, {"subs": info.get("subs", []), "duration": info.get("duration", 0)})

        m = re.fullmatch(r"/api/v1/subs/([\w-]{6,40})", path)
        if m and method == "GET":
            return self.send_subs(m.group(1), urllib.parse.parse_qs(url.query))

        if path == "/api/v1/tc/vodhls" and method == "GET":
            return self.start_vod_hls(urllib.parse.parse_qs(url.query))

        if path == "/api/v1/tc/vod" and method == "GET":
            return self.stream_vod(urllib.parse.parse_qs(url.query))

        if path == "/api/v1/tc/start" and method == "GET":
            return self.start_transcode(urllib.parse.parse_qs(url.query))

        m = re.fullmatch(r"/api/v1/tc/([\w-]+)/([\w.]+)", path)
        if m and method == "GET":
            full = TRANSCODER.file(m.group(1), m.group(2))
            if not full:
                return self.send_error_json(404, "Umwandlung beendet")
            ctype = ("application/vnd.apple.mpegurl" if full.endswith(".m3u8")
                     else "video/mp2t" if full.endswith(".ts") else "video/mp4")
            try:
                with open(full, "rb") as fh:
                    body = fh.read()
            except OSError:
                return self.send_error_json(404, "Segment nicht mehr vorhanden")
            if full.endswith(".m3u8") and TRANSCODER.is_vod(m.group(1)):
                # a film: start at the beginning of the list, not at its "live" end
                body = body.replace(b"#EXTM3U\n", b"#EXTM3U\n#EXT-X-START:TIME-OFFSET=0,PRECISE=YES\n", 1)
            name = m.group(2)
            seg = name.endswith(".m4s") and name[1:-4].isdigit() and int(name[1:-4]) < 6
            if TRANSCODER.is_vod(m.group(1)) and len(SEEN_FIRST) < 400 and (name in ("init.mp4", "index.m3u8", "master.m3u8") or seg):
                key = (m.group(1), name, self.headers.get("Range") or "-")
                n_lists = len([k for k in SEEN_FIRST if k[0] == m.group(1) and k[1] == "index.m3u8"])
                if name.endswith(".m3u8") and n_lists < 4:
                    key = key + (time.time(),)
                if key not in SEEN_FIRST:
                    SEEN_FIRST.add(key)
                    log("Film-HLS %s: %s, %d Bytes, Range %s, %s" % (m.group(1), name, len(body), self.headers.get("Range") or "-",
                                                                 (self.headers.get("User-Agent") or "")[:60]))
            # Apple players ask for byte ranges of segments (often bytes=0-1 first)
            rng = re.fullmatch(r"bytes=(\d*)-(\d*)", (self.headers.get("Range") or "").strip())
            size = len(body)
            if rng and size and not full.endswith(".m3u8") and (rng.group(1) or rng.group(2)):
                if rng.group(1):
                    a = int(rng.group(1))
                    b = min(int(rng.group(2)), size - 1) if rng.group(2) else size - 1
                else:
                    a, b = max(0, size - int(rng.group(2))), size - 1
                if a > b or a >= size:
                    self.send_response(416)
                    self._headers_common()
                    self.send_header("Content-Range", "bytes */%d" % size)
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                self.send_response(206)
                self._headers_common()
                self.send_header("Content-Type", ctype)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", "bytes %d-%d/%d" % (a, b, size))
                self.send_header("Content-Length", str(b - a + 1))
                self.end_headers()
                try:
                    self.wfile.write(body[a:b + 1])
                except OSError:
                    pass
                return
            self.send_response(200)
            self._headers_common()
            self.send_header("Content-Type", ctype)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(size))
            self.end_headers()
            try:
                self.wfile.write(body)
            except OSError:
                pass  # the player gave up on this request (seek, cancel)
            return

        if path.startswith("/api/"):
            return self.send_error_json(404, "Unbekannte Adresse")

        # Static web app (for TVs that open HomeTV in their browser).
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
        if method == "GET" and path == "/logo.png":
            return self.send_file(os.path.join(WWW_DIR, "icon-192.png"))
        if method == "GET" and path == "/hometv.wgt":
            return self.send_wgt()
        if path == "/api/android":
            if method == "POST":
                body = self.read_json()
                action = body.get("action")
                if action == "install":
                    return self.send_json(200, ANDROID.install(body.get("ip")))
                if action == "launch":
                    return self.send_json(200, ANDROID.launch(body.get("ip")))
                if action == "forget":
                    return self.send_json(200, ANDROID.forget(body.get("ip")))
                raise ValueError("Unbekannte Aktion")
            return self.send_json(200, ANDROID.state())
        if path == "/api/vidaa-legacy" and method == "GET":
            info = supervisor_get("/addons/self/info") or {}
            return self.send_json(200, VIDAA_DNS.state(info.get("network") or {}))
        if path == "/api/vidaa":
            if method == "POST":
                body = self.read_json()
                action = body.get("action")
                if action == "pair":
                    return self.send_json(200, VIDAA.pair_start(body.get("ip")))
                if action == "confirm":
                    return self.send_json(200, VIDAA.pair_confirm(body.get("pairingId"), body.get("pin")))
                if action == "install":
                    return self.send_json(200, VIDAA.install(body.get("ip")))
                if action == "forget":
                    VIDAA.forget(body.get("ip"))
                    return self.send_json(200, VIDAA.state())
                raise ValueError("Unbekannte Aktion")
            return self.send_json(200, VIDAA.state())
        if method == "GET" and path == "/api/state":
            state = STORE.admin_state()
            state["haIp"] = ha_ip()
            return self.send_json(200, state)
        if method == "POST" and path == "/api/playlists":
            STORE.upsert_playlist(self.read_json())
            return self.send_json(200, STORE.admin_state())

        m = re.fullmatch(r"/api/playlists/([\w-]+)/groups", path)
        if m:
            p = STORE.playlist(m.group(1))
            if not p:
                return self.send_error_json(404, "Playlist nicht gefunden")
            if method == "GET":
                try:
                    return self.send_json(200, playlist_groups(p))
                except (urllib.error.URLError, OSError) as e:
                    return self.send_error_json(502, "Anbieter nicht erreichbar: %s" % getattr(e, "reason", e))
            if method == "POST":
                STORE.set_hidden(p["id"], self.read_json(limit=2 * 1024 * 1024))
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


def import_after_rename():
    """First start after the rename: take over the data the old add-on left in /share."""
    source = "/share/hometv-migration"
    if os.path.exists(DB_FILE) or not os.path.isfile(os.path.join(source, "store.json")):
        return
    try:
        shutil.copy2(os.path.join(source, "store.json"), DB_FILE)
        for sub_dir in ("vidaa", "android"):
            src = os.path.join(source, sub_dir)
            if os.path.isdir(src) and not os.path.exists(os.path.join(DATA_DIR, sub_dir)):
                shutil.copytree(src, os.path.join(DATA_DIR, sub_dir))
        os.rename(source, source + "-done")
        log("Playlists, Geräte und Sync aus der vorherigen Installation übernommen")
    except OSError as e:
        log("WARN: Übernahme der alten Daten fehlgeschlagen: %s" % e)


def start_vidaa_pages():
    """Hisense (alt): the install page also on the standard ports 80 / 443 (only reachable when
    those ports are switched on in the add-on's network settings)."""
    def serve(server):
        threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        serve(ThreadingHTTPServer(("0.0.0.0", 80), TvHandler))
    except OSError as e:
        log("Hinweis: Port 80 für Hisense (alt) nicht verfügbar: %s" % e)
    pair = vidaa_certificate(DATA_DIR, log)
    if not pair:
        return
    try:
        httpd = ThreadingHTTPServer(("0.0.0.0", 443), TvHandler)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        import warnings
        with warnings.catch_warnings():  # old TV browsers may only speak TLS 1.0
            warnings.simplefilter("ignore", DeprecationWarning)
            ctx.minimum_version = ssl.TLSVersion.TLSv1
        try:
            ctx.set_ciphers("DEFAULT:@SECLEVEL=0")
        except ssl.SSLError:
            pass
        ctx.load_cert_chain(pair[0], pair[1])
        httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
        serve(httpd)
    except (OSError, ssl.SSLError) as e:
        log("Hinweis: Port 443 für Hisense (alt) nicht verfügbar: %s" % e)


def main():
    import_after_rename()
    global STORE
    global VIDAA
    STORE = Store(DB_FILE)
    app_url = lambda: ("http://%s:%d/" % (ha_ip(), TV_PORT)) if ha_ip() else ""  # noqa: E731
    VIDAA = Vidaa(DATA_DIR, log, app_url)
    global VIDAA_DNS
    VIDAA_DNS = VidaaDns(log, ha_ip)
    VIDAA_DNS.start()
    start_vidaa_pages()
    global ANDROID
    ANDROID = Android(DATA_DIR, APK_DIR, log, app_url)
    global TRANSCODER
    TRANSCODER = Transcoder(log)
    global EPG
    EPG = EpgStore(DATA_DIR, log)
    tv = ThreadingHTTPServer(("0.0.0.0", TV_PORT), TvHandler)
    admin = ThreadingHTTPServer(("0.0.0.0", ADMIN_PORT), AdminHandler)
    threading.Thread(target=admin.serve_forever, daemon=True).start()
    log("HomeTV %s – TV-Schnittstelle auf Port %d, Verwaltung auf Port %d" % (VERSION, TV_PORT, ADMIN_PORT))
    tv.serve_forever()


if __name__ == "__main__":
    main()
