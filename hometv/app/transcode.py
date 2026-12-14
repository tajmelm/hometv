"""Sound conversion for live TV, films and episodes.

Some channels (often the FHD/RAW variants) send Dolby sound (AC3/EAC3). Web players on TVs
such as Hisense VIDAA show the picture but stay silent. Here ffmpeg reads the stream, passes
the picture through unchanged and converts only the sound to AAC – light on the CPU.
The TV gets a short HLS playlist with fresh segments.

A session ends by itself when the TV stops fetching segments for a while.
"""

import os
import secrets
import shutil
import subprocess
import threading
import time

ROOT = "/tmp/hometv-tc"
IDLE_SECONDS = 40  # no segment request for this long -> stop ffmpeg
MAX_VOD_STREAMS = 3
MAX_SESSIONS = 3  # e.g. one per TV; the oldest is stopped first
READY_TIMEOUT = 20  # seconds until the first playlist must exist


class Session:
    def __init__(self, sid, url, user_agent, log, vod=None):
        """vod: {"start", "hevc", "sub", "subfile", "shift"} – a film for Safari as HLS (fMP4
        segments, read at playing speed, a long window so pausing a while is fine)."""
        self.id = sid
        self.url = url
        self.vod = vod
        self.created = time.time()
        self.idle = 900 if vod else IDLE_SECONDS
        self.dir = os.path.join(ROOT, sid)
        self.last_access = time.time()
        os.makedirs(self.dir, exist_ok=True)
        if vod:
            cmd = self._vod_cmd(url, user_agent, vod)
        else:
            cmd = [
            "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
            "-user_agent", user_agent,
            "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5",
            "-fflags", "+genpts",
            "-i", url,
            "-map", "0:v:0?", "-map", "0:a:0?",
            "-c:v", "copy",
            "-c:a", "aac", "-b:a", "192k", "-ac", "2",
            "-f", "hls",
            "-hls_time", "4", "-hls_list_size", "8",
            "-hls_flags", "delete_segments+independent_segments+omit_endlist",
            "-hls_segment_filename", os.path.join(self.dir, "s%05d.ts"),
            os.path.join(self.dir, "index.m3u8"),
            ]
        self.proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        threading.Thread(target=self._log_errors, args=(log,), daemon=True).start()

    def _vod_cmd(self, url, user_agent, vod):
        cmd = [
            "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
            "-user_agent", user_agent,
            "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5",
            # at playing speed, but the first 20 s at once: the player can start right away
            "-readrate", "1", "-readrate_initial_burst", "20",
        ]
        if vod["start"] > 0:
            # The copied picture has to begin at the key frame before the position; the sound
            # must begin there too. An exact seek would cut the sound at the position and leave
            # a gap at the start that Safari closes by playing the sound late.
            cmd += ["-noaccurate_seek", "-ss", "%.1f" % vod["start"]]
        cmd += ["-i", url, "-map", "0:v:0?", "-map", "0:a:0?", "-c:v", "copy"]
        if vod.get("hevc"):
            cmd += ["-tag:v", "hvc1"]
        cmd += [
            "-c:a", "aac", "-b:a", "192k", "-ac", "2",
            "-af", "aresample=async=1",
            "-f", "hls", "-hls_time", "6", "-hls_list_size", "150",
            "-hls_flags", "delete_segments+independent_segments",
            "-hls_segment_type", "fmp4", "-hls_fmp4_init_filename", "init.mp4",
            "-hls_segment_filename", os.path.join(self.dir, "s%05d.m4s"),
            # Safari picks the HEVC decoder only when a master playlist names the codecs
            "-master_pl_name", "master.m3u8",
            os.path.join(self.dir, "index.m3u8"),
        ]
        if vod.get("subfile"):
            if vod.get("shift", 0) > 0.01:
                cmd += ["-output_ts_offset", "%.3f" % vod["shift"]]
            cmd += ["-map", "0:s:%d" % vod["sub"], "-c:s", "webvtt", "-flush_packets", "1", "-f", "webvtt", "-y", vod["subfile"]]
        return cmd

    def _log_errors(self, log):
        for line in self.proc.stderr:
            text = line.decode("utf-8", "replace").strip()
            if text:
                log("Ton-Umwandlung %s: %s" % (self.id[:6], text[:200]))

    def alive(self):
        return self.proc.poll() is None

    def wait_ready(self):
        playlist = os.path.join(self.dir, "master.m3u8" if self.vod else "index.m3u8")
        end = time.time() + READY_TIMEOUT
        while time.time() < end:
            if os.path.isfile(playlist):
                return True
            if not self.alive():
                return False
            time.sleep(0.3)
        return False

    def stop(self):
        if self.alive():
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        shutil.rmtree(self.dir, ignore_errors=True)


class Transcoder:
    def __init__(self, log):
        self.log = log
        self.lock = threading.Lock()
        self.sessions = {}  # id -> Session
        shutil.rmtree(ROOT, ignore_errors=True)
        os.makedirs(ROOT, exist_ok=True)
        threading.Thread(target=self._reaper, daemon=True).start()

    @staticmethod
    def available():
        return shutil.which("ffmpeg") is not None

    def start(self, url, user_agent, vod=None):
        """Returns a ready session for this stream (reused if it already runs) or None."""
        with self.lock:
            for s in self.sessions.values():
                # Safari may ask twice for the same film start: give it the same session
                same_vod = vod and s.vod and s.url == url and s.alive() and time.time() - s.created < 120 and all(
                    s.vod.get(k) == vod.get(k) for k in ("start", "sub", "subfile"))
                if same_vod or (not vod and not s.vod and s.url == url and s.alive()):
                    s.last_access = time.time()
                    return s
            if vod:
                # seeking = a new stream of the same film: end the old one (one connection per film)
                for old in [x for x in self.sessions.values() if x.vod and x.url == url]:
                    del self.sessions[old.id]
                    threading.Thread(target=old.stop, daemon=True).start()
            while len(self.sessions) >= MAX_SESSIONS:
                oldest = min(self.sessions.values(), key=lambda x: x.last_access)
                del self.sessions[oldest.id]
                oldest.stop()
            sess = Session(secrets.token_urlsafe(12), url, user_agent, self.log, vod)
            self.sessions[sess.id] = sess
        self.log("Ton-Umwandlung gestartet (%d aktiv)" % len(self.sessions))
        if sess.wait_ready():
            return sess
        with self.lock:
            self.sessions.pop(sess.id, None)
        sess.stop()
        self.log("Ton-Umwandlung: Stream ließ sich nicht öffnen")
        return None

    def is_vod(self, sid):
        with self.lock:
            sess = self.sessions.get(sid)
            return bool(sess and sess.vod)

    def file(self, sid, name):
        """Path of a playlist or segment of a running session, or None."""
        seg = name.startswith("s") and (
            (name.endswith(".ts") and name[1:-3].isdigit()) or (name.endswith(".m4s") and name[1:-4].isdigit()))
        if not (name in ("index.m3u8", "master.m3u8", "init.mp4") or seg):
            return None
        with self.lock:
            sess = self.sessions.get(sid)
            if not sess:
                return None
            sess.last_access = time.time()
        path = os.path.join(sess.dir, name)
        return path if os.path.isfile(path) else None

    def _reaper(self):
        while True:
            time.sleep(5)
            now = time.time()
            with self.lock:
                # a finished film keeps its segments until the TV stops asking for them
                old = [s for s in self.sessions.values() if now - s.last_access > s.idle or (not s.alive() and not s.vod)]
                for s in old:
                    del self.sessions[s.id]
            for s in old:
                s.stop()


_vod_lock = threading.Lock()
_vod_procs = []


SUBS_ROOT = "/tmp/hometv-subs"
SUBS_KEEP = 6 * 3600


def subs_path(sid):
    return os.path.join(SUBS_ROOT, sid + ".vtt")


def _clean_subs():
    try:
        now = time.time()
        for name in os.listdir(SUBS_ROOT):
            full = os.path.join(SUBS_ROOT, name)
            if now - os.path.getmtime(full) > SUBS_KEEP:
                os.remove(full)
    except OSError:
        pass


_probe_cache = {}


def probe_codecs(url, user_agent, log=None):
    """Video and sound codec of a film (ffprobe reads only the start). Cached per address."""
    if url in _probe_cache:
        return _probe_cache[url]
    out = {"video": "", "audio": ""}
    try:
        r = subprocess.run(
            ["ffprobe", "-v", "error", "-user_agent", user_agent, "-show_entries",
             "stream=codec_type,codec_name,profile,pix_fmt:stream_tags=language,title:stream_disposition=forced,hearing_impaired,default:format=duration",
             "-of", "json", url],
            capture_output=True, timeout=20,
        )
        import json
        out["subs"] = []
        data = json.loads(r.stdout.decode("utf-8", "replace") or "{}")
        try:
            out["duration"] = float((data.get("format") or {}).get("duration") or 0)
        except ValueError:
            out["duration"] = 0
        for st in data.get("streams", []):
            kind = st.get("codec_type")
            if kind == "subtitle":
                tags = st.get("tags") or {}
                disp = st.get("disposition") or {}
                out["subs"].append({
                    "lang": tags.get("language", "") or tags.get("LANGUAGE", ""),
                    "title": tags.get("title", "") or tags.get("TITLE", ""),
                    "forced": bool(disp.get("forced")),
                    "sdh": bool(disp.get("hearing_impaired")),
                    "codec": st.get("codec_name", ""),
                })
            if kind in ("video", "audio") and not out[kind]:
                out[kind] = st.get("codec_name", "")
                if kind == "video":
                    out["pix_fmt"] = st.get("pix_fmt", "")
                    out["profile"] = st.get("profile", "")
    except (OSError, subprocess.SubprocessError, ValueError):
        pass
    if log:
        log("Film: Bild %s %s %s, Ton %s, Untertitel: %s" % (
            out["video"] or "?", out.get("profile", ""), out.get("pix_fmt", ""), out["audio"] or "?",
            "; ".join("%d %s %s%s%s %s" % (i, x["lang"], x["title"], " forced" if x["forced"] else "", " SDH" if x["sdh"] else "", x["codec"])
                      for i, x in enumerate(out.get("subs", [])))[:600] or "keine"))
    if out["video"]:
        if len(_probe_cache) > 50:
            _probe_cache.clear()
        _probe_cache[url] = out
    return out


def keyframe_before(url, user_agent, start):
    """Time of the key frame a copy from `start` on really begins with. The copied picture
    starts there (shown as 0), the subtitles count from `start`: they need this difference."""
    try:
        r = subprocess.run(
            ["ffprobe", "-v", "error", "-user_agent", user_agent, "-select_streams", "v:0",
             "-read_intervals", "%.1f%%+#1" % start, "-show_entries", "packet=pts_time", "-of", "csv=p=0", url],
            capture_output=True, timeout=15,
        )
        t = float(r.stdout.decode().strip().splitlines()[0].strip(","))
        return t if 0 <= t <= start else None
    except (OSError, subprocess.SubprocessError, ValueError, IndexError):
        return None


def probe_cached(url):
    return _probe_cache.get(url) or {}


def start_vod_stream(url, user_agent, start, sub=None, sid=None, log=None, keep=False):
    """ffmpeg for a film/episode from start (seconds): picture copied, sound AAC, fragmented
    MP4 on stdout. At most MAX_VOD_STREAMS at once – the oldest is stopped.

    sub/sid: also write subtitle stream number `sub` as WebVTT to subs_path(sid) – from the
    same connection to the provider (many allow only one at a time). Cue times count from
    the start of this stream, like the picture.

    keep: only for the subtitles – picture and sound stay as they are, sent as Matroska (the
    TV played the original file, so it can decode both; some TVs refuse HEVC in a streamed MP4)."""
    cmd = [
        "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
        "-user_agent", user_agent,
        "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5",
    ]
    if start > 0:
        cmd += ["-ss", "%.1f" % start]
    cmd += [
        "-i", url,
        "-map", "0:v:0?", "-map", "0:a:0?",
        "-c:v", "copy",
    ]
    if keep:
        probe_codecs(url, user_agent, log)  # names of the subtitles for the TV (no second connection later)
        cmd += ["-c:a", "copy", "-avoid_negative_ts", "make_zero", "-f", "matroska", "pipe:1"]
    elif probe_codecs(url, user_agent, log).get("video") == "hevc":
        # HEVC in MP4: most TV players (e.g. Hisense VIDAA) accept only the hvc1 tag
        # (ffmpeg writes hev1 by default) and otherwise refuse the stream (error 4).
        cmd += ["-tag:v", "hvc1"]
    if not keep:
        cmd += [
            "-c:a", "aac", "-b:a", "192k", "-ac", "2",
            # Fill gaps in the sound with silence (also before a late first audio packet): many
            # TV players ignore timestamp gaps and would play the sound out of step with the picture.
            "-af", "aresample=async=1:first_pts=0",
            "-avoid_negative_ts", "make_zero",
            "-f", "mp4", "-movflags", "frag_keyframe+empty_moov+default_base_moof",
            "pipe:1",
        ]
    if sub is not None and sid:
        os.makedirs(SUBS_ROOT, exist_ok=True)
        _clean_subs()
        shift = 0.0
        if start > 0:
            kf = keyframe_before(url, user_agent, start)
            if kf is not None:
                shift = start - kf
            if log:
                log("Untertitel: Bild beginnt %.2f s vor der Startposition" % shift)
        if shift > 0.01:
            cmd += ["-output_ts_offset", "%.3f" % shift]
        cmd += ["-map", "0:s:%d" % int(sub), "-c:s", "webvtt", "-flush_packets", "1", "-f", "webvtt", "-y", subs_path(sid)]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE if log else subprocess.DEVNULL)
    if log:
        def errors(p=proc):
            n = 0
            for line in p.stderr:
                text = line.decode("utf-8", "replace").strip()
                if text and n < 20:
                    n += 1
                    log("Film-Umwandlung: %s" % text[:200])
        threading.Thread(target=errors, daemon=True).start()
    with _vod_lock:
        _vod_procs.append(proc)
        while len(_vod_procs) > MAX_VOD_STREAMS:
            _kill(_vod_procs.pop(0))
    return proc


def stop_vod_stream(proc):
    with _vod_lock:
        if proc in _vod_procs:
            _vod_procs.remove(proc)
    _kill(proc)


def _kill(proc):
    if proc.poll() is None:
        proc.kill()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        pass
    if proc.stdout:
        proc.stdout.close()
