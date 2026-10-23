"""Hisense VIDAA installer.

VIDAA only lets a page install apps when it runs on "vidaahub.com". For 30 minutes this
module plays that site inside your own network:

* DNS on port 53: vidaahub.com (and its image host) point to this Home Assistant,
  every other name is passed on unchanged to the normal resolver.
* HTTP on port 80 (redirect) and HTTPS on port 443 (self-signed certificate):
  a page with one button that registers GMBL TV as an app on the TV.

Nothing leaves the LAN. Afterwards the TV's DNS is switched back and the add-on stops
these services by itself.
"""

import json
import os
import socket
import ssl
import struct
import subprocess
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOSTS = {"vidaahub.com", "www.vidaahub.com", "img.vidaahub.com", "vidaahubimg.com", "www.vidaahubimg.com"}
DURATION = 30 * 60
APP_ID = "GMBLTV_debug"  # the "_debug" suffix follows the community examples for custom apps


def supervisor_get(path):
    token = os.environ.get("SUPERVISOR_TOKEN")
    if not token:
        return None
    req = urllib.request.Request("http://supervisor" + path, headers={"Authorization": "Bearer " + token})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.load(r).get("data")
    except Exception:  # noqa: BLE001 – the Supervisor API is optional here
        return None


def system_resolver():
    try:
        with open("/etc/resolv.conf", encoding="utf-8") as f:
            for line in f:
                parts = line.split()
                if len(parts) >= 2 and parts[0] == "nameserver" and "." in parts[1]:
                    return parts[1]
    except OSError:
        pass
    return "1.1.1.1"


# ------------------------------------------------------------------ DNS


def parse_question(data):
    """Returns (name, qtype, end_of_question) or None."""
    if len(data) < 12 or struct.unpack(">H", data[4:6])[0] < 1:
        return None
    i, labels = 12, []
    while i < len(data):
        length = data[i]
        if length == 0:
            i += 1
            break
        if length & 0xC0:  # compression in a question – not expected
            return None
        labels.append(data[i + 1:i + 1 + length].decode("ascii", "ignore"))
        i += 1 + length
    if i + 4 > len(data):
        return None
    qtype = struct.unpack(">H", data[i:i + 2])[0]
    return ".".join(labels).lower(), qtype, i + 4


def local_answer(data, qend, qtype, ip):
    header = data[:2] + struct.pack(">HHHHH", 0x8180, 1, 1 if qtype == 1 else 0, 0, 0)
    out = header + data[12:qend]
    if qtype == 1:
        out += b"\xc0\x0c" + struct.pack(">HHIH", 1, 1, 60, 4) + socket.inet_aton(ip)
    return out


# ------------------------------------------------------------------ installer page

PAGE = """<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GMBL TV installieren</title>
<style>
  html { font-size: calc(100vw / 120); }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    font-family: Roboto, Arial, sans-serif; color: #fff;
    background: radial-gradient(70rem 45rem at 10% -10%, rgba(18,184,255,.45), transparent 60%),
                radial-gradient(60rem 40rem at 105% 110%, rgba(196,60,255,.4), transparent 60%), #05070d; }
  .card { width: 80rem; padding: 3rem; border-radius: 1.6rem; text-align: center;
    background: rgba(255,255,255,.07); border: 1px solid rgba(140,150,255,.25); }
  img { width: 11rem; height: 11rem; border-radius: 2.4rem; }
  h1 { font-size: 2.6rem; margin: 1.5rem 0 .5rem; }
  p { font-size: 1.3rem; color: rgba(255,255,255,.75); line-height: 1.5; }
  .row { margin-top: 2rem; }
  button { font: inherit; font-size: 1.3rem; font-weight: 700; margin: 0 .6rem; padding: 1.1rem 2.6rem;
    border: 0; border-radius: 2rem; background: rgba(255,255,255,.14); color: #fff; cursor: pointer; }
  button:focus, button:hover { outline: none; color: #fff;
    background: linear-gradient(100deg, #12b8ff 0%, #3f6bff 45%, #8a3dff 75%, #d43cff 100%);
    box-shadow: 0 .5rem 2rem rgba(90,108,255,.5); }
  #msg { min-height: 2rem; font-size: 1.4rem; margin-top: 1.8rem; }
  .ok { color: #3fcf83; } .err { color: #ff7a80; }
  small { display: block; margin-top: 1.5rem; color: rgba(255,255,255,.45); font-size: 1rem; }
  #diag { margin-top: 1.2rem; font-size: 1rem; color: rgba(255,255,255,.6); text-align: left;
    background: rgba(0,0,0,.3); border-radius: .8rem; padding: .8rem 1.2rem; word-break: break-all; }
</style></head>
<body><div class="card">
  <img src="/icon.png" alt="">
  <h1>GMBL TV für deinen Hisense</h1>
  <p>Installiert GMBL TV als eigene App. Die App lädt ihre Oberfläche danach direkt von deinem Home Assistant.</p>
  <div class="row">
    <button id="auto" tabindex="0">Automatisch probieren</button>
    <button id="install" tabindex="0">Installieren</button>
    <button id="install2" tabindex="0">V2 (Objekt)</button>
    <button id="install3" tabindex="0">V2 (Text)</button>
    <button id="check" tabindex="0">Installierte Apps</button>
    <button id="remove" tabindex="0">Entfernen</button>
  </div>
  <div id="msg"></div>
  <div id="diag"></div>
  <small>App-Adresse: __APPURL__ · danach am TV den DNS wieder zurückstellen</small>
</div>
<script>
(function () {
  var APP = { id: '__APPID__', name: 'GMBL TV', url: '__APPURL__', icon: '__ICON__' };
  var msg = document.getElementById('msg');
  var buttons = ['auto', 'install', 'install2', 'install3', 'check', 'remove'].map(function (id) { return document.getElementById(id); });
  function show(v) {
    try { return typeof v + ' ' + (typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) { return String(v); }
  }
  var idx = 0;
  function say(text, cls) { msg.textContent = text; msg.className = cls || ''; }
  function focus(i) { idx = i; buttons[i].focus(); }
  function diag(text) {
    var d = document.getElementById('diag');
    d.textContent = (d.textContent ? d.textContent + ' | ' : '') + text;
  }
  // Which Hisense functions does this TV offer? Helps when a model behaves differently.
  try {
    var names = [];
    for (var k in window) { if (/^(hisense|vidaa|omi_)/i.test(k)) names.push(k); }
    var fw = [];
    ['Hisense_GetFirmWareVersion', 'Hisense_GetOSVersion', 'Hisense_GetApiVersion', 'Hisense_GetModelName', 'Hisense_GetChromiumVersion'].forEach(function (f) {
      try { if (typeof window[f] === 'function') { var r = window[f](); fw.push(f.replace('Hisense_Get', '') + '=' + show(r)); } } catch (e) { fw.push(f + ' Fehler'); }
    });
    diag('Gerät: ' + fw.join(', ') + ' · UA: ' + navigator.userAgent);
    diag('Parameter: installApp ' + (window.Hisense_installApp ? window.Hisense_installApp.length : '-') +
      ', installApp_V2 ' + (window.Hisense_installApp_V2 ? window.Hisense_installApp_V2.length : '-') +
      ', getInstalledApps ' + (window.Hisense_getInstalledApps ? window.Hisense_getInstalledApps.length : '-'));
    diag('VIDAA: ' + (navigator.userAgent.match(/VIDAA\\/?[\\w.]*/i) || ['?'])[0] +
      ' · Funktionen: ' + (names.length ? names.sort().join(', ') : 'keine gefunden'));
  } catch (e) { diag('Diagnose: ' + e.message); }
  function available(fn) {
    if (typeof window[fn] === 'function') return true;
    say('Diese Seite muss am Hisense-TV unter vidaahub.com geöffnet werden (DNS auf Home Assistant gestellt?).', 'err');
    return false;
  }
  buttons[1].onclick = function () {
    if (!available('Hisense_installApp')) return;
    say('Installiere …');
    try {
      window.Hisense_installApp(APP.id, APP.name, APP.icon, APP.icon, APP.icon, APP.url, 'store', function (status) {
        diag('Antwort des TVs: ' + typeof status + ' ' + JSON.stringify(status));
        if (status !== 0 && status !== '0' && status !== false) {
          say('Der TV meldet keinen Erfolg (Code ' + JSON.stringify(status) + ').', 'err');
          return;
        }
        say('Installiert! GMBL TV ist jetzt in deinen Apps. DNS am TV wieder zurückstellen.', 'ok');
        if (typeof window.refreshAppsOnHisenseUI === 'function') window.refreshAppsOnHisenseUI(APP.id);
      });
    } catch (e) { say('Fehler: ' + e.message, 'err'); }
  };
  // Newer VIDAA versions: installApp_V2(appInfo, callback). The field names are not
  // documented, so the info carries the usual spellings side by side.
  function v2Info() {
    return {
      appId: APP.id, id: APP.id, appName: APP.name, name: APP.name, title: APP.name,
      thumbnail: APP.icon, thumbnailUrl: APP.icon, iconSmall: APP.icon, iconSmallUrl: APP.icon,
      iconBig: APP.icon, iconBigUrl: APP.icon, icon: APP.icon, iconUrl: APP.icon, image_url: APP.icon,
      appUrl: APP.url, AppUrl: APP.url, url: APP.url, startUrl: APP.url,
      storeType: 'store', storetype: 'store', category: 'store', type: 'store'
    };
  }
  function installV2(asText) {
    if (!available('Hisense_installApp_V2')) return;
    var label = asText ? 'V2 (Text)' : 'V2 (Objekt)';
    say(label + ': installiere …');
    var answered = false;
    try {
      var r = window.Hisense_installApp_V2(asText ? JSON.stringify(v2Info()) : v2Info(), function (status) {
        answered = true;
        diag(label + '-Antwort: ' + show(status));
        var ok = status === 0 || status === '0' || status === true;
        say(label + (ok ? ': gemeldet als installiert – jetzt „Installierte Apps“ prüfen.' : ': Code ' + show(status)), ok ? 'ok' : 'err');
      });
      if (r !== undefined && r !== null) diag(label + '-Rückgabe: ' + show(r));
      setTimeout(function () { if (!answered) diag(label + ': keine Antwort nach 8 s'); }, 8000);
    } catch (e) { say(label + '-Fehler: ' + e.message, 'err'); }
  }
  buttons[2].onclick = function () { installV2(false); };
  buttons[3].onclick = function () { installV2(true); };
  buttons[4].onclick = function () {
    if (!available('Hisense_getInstalledApps')) return;
    say('Frage installierte Apps ab …');
    var answered = false;
    function report(v) {
      answered = true;
      var text = show(v);
      var found = text.indexOf(APP.id) >= 0 || text.indexOf('GMBL') >= 0;
      say(found ? 'GMBL TV ist in der Liste der installierten Apps.' : 'GMBL TV ist NICHT in der Liste.', found ? 'ok' : 'err');
      diag('Installierte Apps: ' + text.slice(0, 3000));
    }
    try {
      var r = window.Hisense_getInstalledApps(function (v) { report(v); });
      // a direct return value only counts when it carries data – the real answer may come later
      if (r !== undefined && r !== null) report(r);
      setTimeout(function () { if (!answered) { say('Keine Antwort vom TV auf die App-Liste.', 'err'); } }, 8000);
    } catch (e) { say('Fehler: ' + e.message, 'err'); }
  };
  buttons[5].onclick = function () {
    if (!available('Hisense_uninstallApp')) return;
    say('Entferne …');
    try {
      window.Hisense_uninstallApp(APP.id, function (status) {
        if (!status) { say('Entfernen fehlgeschlagen.', 'err'); return; }
        say('GMBL TV wurde entfernt.', 'ok');
        if (typeof window.refreshAppsOnHisenseUI === 'function') window.refreshAppsOnHisenseUI();
      });
    } catch (e) { say('Fehler: ' + e.message, 'err'); }
  };
  // ---- V2 in the TV's own app format, tried variant by variant until the app shows up
  function listApps(cb) {
    var done = false;
    function finish(v) { if (done) return; done = true; cb(show(v)); }
    try {
      var r = window.Hisense_getInstalledApps(function (v) { finish(v); });
      if (r !== undefined && r !== null) finish(r);
    } catch (e) { finish('Fehler ' + e.message); }
    setTimeout(function () { finish('keine Antwort'); }, 6000);
  }
  // Every app on the TV has its symbol on img.vidaahub.com – during the installation
  // that name points to Home Assistant as well, so the symbol can be served "from there".
  var IMG_HTTP = '__IMGHTTP__';
  var IMG_HTTPS = 'https://img.vidaahub.com' + (location.port ? ':' + location.port : '') + '/icon.png';
  function appFormat(icon, extra) {
    var o = { AppName: APP.name, appId: 'GMBLTV', URL: APP.url, image: icon, StoreType: 99,
      from: 'store', remove: true, isShowOnLauncher: true };
    for (var k in (extra || {})) o[k] = extra[k];
    return o;
  }
  function v1Format(icon) {
    return { appId: APP.id, appName: APP.name, thumbnail: icon, iconSmall: icon, iconBig: icon, appUrl: APP.url, storeType: 'store' };
  }
  function v1(icon) {
    return function (cb) { window.Hisense_installApp(APP.id, APP.name, icon, icon, icon, APP.url, 'store', cb); };
  }
  function v2(info) {
    return function (cb) { window.Hisense_installApp_V2(info, cb); };
  }
  var VARIANTS = [
    { label: 'V1, Symbol http img.vidaahub.com', call: v1(IMG_HTTP) },
    { label: 'V1, Symbol https img.vidaahub.com', call: v1(IMG_HTTPS) },
    { label: 'V2 Objekt (App-Format), Symbol http img', call: v2(appFormat(IMG_HTTP)) },
    { label: 'V2 Objekt (App-Format), Symbol https img', call: v2(appFormat(IMG_HTTPS)) },
    { label: 'V2 Objekt (V1-Felder), Symbol http img', call: v2(v1Format(IMG_HTTP)) },
    { label: 'V2 Objekt (V1-Felder), Symbol https img', call: v2(v1Format(IMG_HTTPS)) },
    { label: 'V2 Objekt (App-Format), Zahl-ID, Symbol http img', call: v2(appFormat(IMG_HTTP, { appId: '90001', mediaId: '90001' })) },
    { label: 'V2 Objekt (beide Formate), Symbol http img', call: v2((function () { var o = appFormat(IMG_HTTP); var b = v1Format(IMG_HTTP); for (var k in b) o[k] = b[k]; return o; })()) }
  ];
  function runVariant(i) {
    if (i >= VARIANTS.length) { say('Keine Variante hat GMBL TV in die App-Liste gebracht.', 'err'); return; }
    var v = VARIANTS[i];
    say('Probiere ' + (i + 1) + '/' + VARIANTS.length + ': ' + v.label + ' …');
    var answered = false;
    function next(code) {
      if (answered) return;
      answered = true;
      setTimeout(function () {
        listApps(function (text) {
          var found = text.indexOf('GMBL') >= 0;
          diag((i + 1) + ') ' + v.label + ' → Code ' + code + (found ? ' → IN DER LISTE ✓' : ''));
          if (found) say('Geschafft mit Variante ' + (i + 1) + ' (' + v.label + ')! DNS zurückstellen, TV neu starten, in den Apps nachsehen.', 'ok');
          else runVariant(i + 1);
        });
      }, 2500);
    }
    try {
      v.call(function (status) { next(show(status)); });
      setTimeout(function () { next('keine Antwort'); }, 8000);
    } catch (e) { next('Fehler ' + e.message); }
  }
  buttons[0].onclick = function () {
    if (!available('Hisense_installApp_V2') || !available('Hisense_getInstalledApps')) return;
    runVariant(0);
  };

  document.addEventListener('keydown', function (e) {
    if (e.keyCode === 37) { focus(Math.max(0, idx - 1)); e.preventDefault(); }
    else if (e.keyCode === 39) { focus(Math.min(buttons.length - 1, idx + 1)); e.preventDefault(); }
    else if (e.keyCode === 13) { buttons[idx].click(); e.preventDefault(); }
  });
  focus(0);
})();
</script></body></html>
"""


class Installer:
    def __init__(self, data_dir, www_dir, tv_port, log, option):
        self.dir = os.path.join(data_dir, "installer")
        self.www = www_dir
        self.tv_port = tv_port
        self.log = log
        self.option = option  # callable: option(name) -> value from the add-on options
        self.lock = threading.Lock()
        self.until = 0
        self.error = ""
        self.servers = []
        self.dns_sock = None
        self.stop_flag = threading.Event()
        self.timer = None

    # ---- information for the panel

    def ha_ip(self):
        manual = (self.option("ha_ip") or "").strip()
        if manual:
            return manual
        info = supervisor_get("/network/info") or {}
        for iface in info.get("interfaces", []):
            if iface.get("primary") and iface.get("ipv4", {}).get("address"):
                return iface["ipv4"]["address"][0].split("/")[0]
        return ""

    def ports(self):
        """Host ports mapped in the add-on's network settings (None = switched off)."""
        info = supervisor_get("/addons/self/info") or {}
        net = info.get("network") or {}
        return {k: net.get(k) for k in ("53/udp", "80/tcp", "443/tcp")} if net else None

    def state(self):
        active = self.until > time.time()
        return {
            "active": active,
            "remaining": int(self.until - time.time()) if active else 0,
            "haIp": self.ha_ip(),
            "ports": self.ports(),
            "error": self.error,
        }

    # ---- start / stop

    def start(self):
        with self.lock:
            if self.until > time.time():
                self.until = time.time() + DURATION
                self._arm_timer()
                return self.state()
            ip = self.ha_ip()
            if not ip:
                self.error = "IP-Adresse von Home Assistant unbekannt – bitte in der Add-on-Konfiguration „ha_ip“ eintragen."
                return self.state()
            self.error = ""
            self.stop_flag.clear()
            try:
                self._cert()
                self._start_dns(ip)
                self._start_web(ip)
            except Exception as e:  # noqa: BLE001
                self.error = "Start fehlgeschlagen: %s" % e
                self._shutdown()
                return self.state()
            self.until = time.time() + DURATION
            self._arm_timer()
            self.log("Hisense-Installationsmodus an (30 Min.) – vidaahub.com → %s" % ip)
            return self.state()

    def stop(self):
        with self.lock:
            self._shutdown()
            self.until = 0
            self.log("Hisense-Installationsmodus aus")
            return self.state()

    def _arm_timer(self):
        if self.timer:
            self.timer.cancel()
        self.timer = threading.Timer(max(1, self.until - time.time()), self.stop)
        self.timer.daemon = True
        self.timer.start()

    def _shutdown(self):
        self.stop_flag.set()
        for srv in self.servers:
            try:
                srv.shutdown()
                srv.server_close()
            except Exception:  # noqa: BLE001
                pass
        self.servers = []
        if self.dns_sock:
            try:
                self.dns_sock.close()
            except OSError:
                pass
            self.dns_sock = None

    # ---- certificate (self-signed, made once)

    def _cert(self):
        os.makedirs(self.dir, exist_ok=True)
        cert, key = os.path.join(self.dir, "cert2.pem"), os.path.join(self.dir, "key2.pem")
        if os.path.exists(cert) and os.path.exists(key):
            return
        subprocess.run(
            ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert,
             "-days", "3650", "-subj", "/CN=vidaahub.com",
             "-addext", "subjectAltName=DNS:vidaahub.com,DNS:www.vidaahub.com,DNS:img.vidaahub.com,DNS:vidaahubimg.com"],
            check=True, capture_output=True, timeout=60,
        )

    # ---- DNS

    def _start_dns(self, ip):
        upstream = (self.option("dns_upstream") or "").strip() or system_resolver()
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind(("0.0.0.0", 53))
        sock.settimeout(1.0)
        self.dns_sock = sock

        def answer(data, addr):
            q = parse_question(data)
            try:
                if q and q[0] in HOSTS and q[1] in (1, 28):
                    sock.sendto(local_answer(data, q[2], q[1], ip), addr)
                    return
                fwd = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                fwd.settimeout(4)
                fwd.sendto(data, (upstream, 53))
                resp, _ = fwd.recvfrom(4096)
                fwd.close()
                sock.sendto(resp, addr)
            except OSError:
                pass

        def loop():
            while not self.stop_flag.is_set():
                try:
                    data, addr = sock.recvfrom(4096)
                except socket.timeout:
                    continue
                except OSError:
                    break
                threading.Thread(target=answer, args=(data, addr), daemon=True).start()

        threading.Thread(target=loop, daemon=True).start()

    # ---- web page

    def _page(self, ip):
        app_url = "http://%s:%d/" % (ip, self.tv_port)
        img_http = "http://img.vidaahub.com:%d/icon-300.png" % self.tv_port
        icon = "http://%s:%d/icon-300.png" % (ip, self.tv_port)
        return (PAGE.replace("__IMGHTTP__", img_http).replace("__APPURL__", app_url).replace("__ICON__", icon).replace("__APPID__", APP_ID)).encode("utf-8")

    def _start_web(self, ip):
        page = self._page(ip)
        icon_file = os.path.join(self.www, "icon-300.png")

        class Page(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):  # noqa: N802
                if self.path.startswith("/icon"):
                    try:
                        with open(icon_file, "rb") as f:
                            body, ctype = f.read(), "image/png"
                    except OSError:
                        self.send_response(404)
                        self.end_headers()
                        return
                else:
                    body, ctype = page, "text/html; charset=utf-8"
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)

        class Redirect(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):  # noqa: N802
                self.send_response(302)
                self.send_header("Location", "https://vidaahub.com/")
                self.send_header("Content-Length", "0")
                self.end_headers()

        https = ThreadingHTTPServer(("0.0.0.0", 443), Page)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(os.path.join(self.dir, "cert2.pem"), os.path.join(self.dir, "key2.pem"))
        https.socket = ctx.wrap_socket(https.socket, server_side=True)
        http = ThreadingHTTPServer(("0.0.0.0", 80), Redirect)
        for srv in (https, http):
            self.servers.append(srv)
            threading.Thread(target=srv.serve_forever, daemon=True).start()
