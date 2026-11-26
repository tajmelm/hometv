"""Programme guide (EPG) from XMLTV.

Providers' XMLTV files are big (often 50-300 MB unpacked) – far too much for a TV. The add-on
downloads the file, keeps only the programmes from a few hours ago to the next days, and hands
the TVs just the channels they ask for.

The parsed guide is kept per playlist in memory and on disk (gzip JSON), refreshed every
REFRESH_S in the background. The first request of a playlist starts the download and gets
"loading": true until it is ready.
"""

import calendar
import gzip
import json
import os
import threading
import time
import urllib.request
import xml.etree.ElementTree as ET

REFRESH_S = 6 * 3600
KEEP_BEFORE_S = 3 * 3600  # programmes that ended more than this ago are dropped
KEEP_AFTER_S = 36 * 3600  # how far ahead the guide reaches
DESC_MAX = 400


def parse_time(value):
    """XMLTV time "20261126200000 +0100" -> unix seconds (None if unreadable)."""
    if not value:
        return None
    v = value.strip()
    digits = v[:14]
    try:
        y, mo, d = int(digits[0:4]), int(digits[4:6]), int(digits[6:8])
        h = int(digits[8:10] or 0)
        mi = int(digits[10:12] or 0)
        s = int(digits[12:14] or 0)
    except ValueError:
        return None
    t = calendar.timegm((y, mo, d, h, mi, s, 0, 0, 0))
    rest = v[14:].strip()
    if len(rest) >= 5 and rest[0] in "+-" and rest[1:5].isdigit():
        off = int(rest[1:3]) * 3600 + int(rest[3:5]) * 60
        t -= off if rest[0] == "+" else -off
    return t


def _text(elem, tag):
    """First child text, preferring German."""
    best = None
    for child in elem.findall(tag):
        if child.text:
            if (child.get("lang") or "").lower().startswith("de"):
                return child.text.strip()
            if best is None:
                best = child.text.strip()
    return best or ""


def parse_xmltv(stream, now=None):
    """{channel_id: [[start, stop, title, desc], ...]} for the time window around now."""
    now = now or time.time()
    lo, hi = now - KEEP_BEFORE_S, now + KEEP_AFTER_S
    out = {}
    context = ET.iterparse(stream, events=("start", "end"))
    root = None
    count = 0
    for event, elem in context:
        if root is None and event == "start":
            root = elem
            continue
        if event != "end" or elem.tag != "programme":
            continue
        start = parse_time(elem.get("start"))
        stop = parse_time(elem.get("stop"))
        ch = elem.get("channel")
        if ch and start is not None:
            if stop is None:
                stop = start + 3600
            if stop > lo and start < hi:
                desc = _text(elem, "desc")
                if len(desc) > DESC_MAX:
                    desc = desc[:DESC_MAX].rsplit(" ", 1)[0] + " …"
                out.setdefault(ch, []).append([start, stop, _text(elem, "title"), desc])
        elem.clear()
        count += 1
        if count % 2000 == 0 and root is not None:
            root.clear()
    for items in out.values():
        items.sort(key=lambda x: x[0])
    return out


class _Gunzip:
    """Unpacks the download on the fly when it starts with the gzip magic bytes."""

    def __init__(self, resp):
        head = resp.read(2)
        self._head = head
        self._resp = resp
        self._gz = None
        if head == b"\x1f\x8b":
            self._gz = gzip.GzipFile(fileobj=_Prefixed(head, resp))

    def read(self, n=-1):
        if self._gz is not None:
            return self._gz.read(n)
        if self._head:
            head, self._head = self._head, b""
            return head + (self._resp.read(n - len(head)) if n and n > len(head) else b"")
        return self._resp.read(n)


class _Prefixed:
    def __init__(self, prefix, resp):
        self._prefix = prefix
        self._resp = resp

    def read(self, n=-1):
        if self._prefix:
            p, self._prefix = self._prefix, b""
            if n is None or n < 0:
                return p + self._resp.read()
            return p + self._resp.read(max(0, n - len(p)))
        return self._resp.read(n)


class EpgStore:
    def __init__(self, data_dir, log):
        self.dir = os.path.join(data_dir, "epg")
        self.log = log
        self.lock = threading.Lock()
        self.guides = {}  # playlist id -> {"at": ts, "url": url, "data": {...}}
        self.loading = set()
        os.makedirs(self.dir, exist_ok=True)

    def _path(self, pid):
        return os.path.join(self.dir, pid + ".json.gz")

    def _from_disk(self, pid, url):
        path = self._path(pid)
        try:
            with gzip.open(path, "rb") as f:
                g = json.loads(f.read().decode("utf-8"))
        except (OSError, ValueError):
            return None
        if g.get("url") != url:
            return None
        return g

    def guide(self, pid, url, user_agent):
        """The guide of a playlist, or None while it is being loaded the first time."""
        with self.lock:
            g = self.guides.get(pid)
        if g is None or g.get("url") != url:
            g = self._from_disk(pid, url)
            if g is not None:
                with self.lock:
                    self.guides[pid] = g
        if g is None or time.time() - g.get("at", 0) > REFRESH_S:
            self._refresh_async(pid, url, user_agent)
        return g

    def is_loading(self, pid):
        with self.lock:
            return pid in self.loading

    def _refresh_async(self, pid, url, user_agent):
        with self.lock:
            if pid in self.loading:
                return
            self.loading.add(pid)
        threading.Thread(target=self._refresh, args=(pid, url, user_agent), daemon=True).start()

    def _refresh(self, pid, url, user_agent):
        started = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": user_agent})
            with urllib.request.urlopen(req, timeout=300) as resp:
                data = parse_xmltv(_Gunzip(resp))
            g = {"at": time.time(), "url": url, "data": data}
            tmp = self._path(pid) + ".tmp"
            with gzip.open(tmp, "wb", compresslevel=5) as f:
                f.write(json.dumps(g, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
            os.replace(tmp, self._path(pid))
            with self.lock:
                self.guides[pid] = g
            self.log("EPG geladen: %d Sender mit Programm (%.0f s)" % (len(data), time.time() - started))
        except Exception as e:  # noqa: BLE001 – keep the old guide, try again later
            self.log("EPG konnte nicht geladen werden: %r" % (e,))
            with self.lock:
                old = self.guides.get(pid)
                if old is not None:
                    old["at"] = time.time() - REFRESH_S + 1800  # retry in 30 min
        finally:
            with self.lock:
                self.loading.discard(pid)

    def lookup(self, guides, ids, frm, to):
        """Programmes of the given channel ids between frm and to from several guides."""
        out = {}
        for cid in ids:
            for g in guides:
                items = g["data"].get(cid)
                if items:
                    out[cid] = [x for x in items if x[1] > frm and x[0] < to]
                    break
        return out
