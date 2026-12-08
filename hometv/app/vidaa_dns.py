"""Hisense (alt): installer for older VIDAA firmware that ignores the remote install command.

Older VIDAA browsers can install a web app with the JavaScript function Hisense_installApp(),
but only on pages served as vidaahub.com. So for the install the TV uses this add-on as its
DNS server: vidaahub.com (and www.) point to Home Assistant, every other name is passed on to
the normal resolver, so the TV keeps working if the DNS is left on Home Assistant.

The TV then opens http://vidaahub.com:8765/ – the add-on's TV port answers requests for that
host with the install page (see TvHandler). The page reports what the TV could do back to
the add-on so the panel can show it.

Port 53/udp is off by default (a DNS server already running on the host would otherwise stop
the add-on from starting); it is switched on in the add-on's network settings when needed.
"""

import os
import socket
import struct
import subprocess
import threading
import time

HOSTS = ("vidaahub.com", "www.vidaahub.com")
FALLBACK_UPSTREAM = "1.1.1.1"


def _upstream():
    """The resolver this container uses itself (Home Assistant's DNS)."""
    try:
        with open("/etc/resolv.conf", encoding="utf-8") as f:
            for line in f:
                parts = line.split()
                if len(parts) >= 2 and parts[0] == "nameserver" and ":" not in parts[1]:
                    return parts[1]
    except OSError:
        pass
    return FALLBACK_UPSTREAM


def _question(packet):
    """(name, qtype, end offset of the question) of a DNS query, or None."""
    if len(packet) < 12 or struct.unpack(">H", packet[4:6])[0] < 1:
        return None
    pos, labels = 12, []
    while pos < len(packet):
        n = packet[pos]
        if n == 0:
            pos += 1
            break
        if n & 0xC0:  # compression is not used in questions
            return None
        labels.append(packet[pos + 1 : pos + 1 + n].decode("ascii", "replace"))
        pos += 1 + n
    if pos + 4 > len(packet):
        return None
    qtype = struct.unpack(">H", packet[pos : pos + 2])[0]
    return ".".join(labels).lower().rstrip("."), qtype, pos + 4


def _answer(packet, q_end, ip):
    """Reply to the query: one A record for `ip` (none when ip is empty, e.g. for AAAA)."""
    tid = packet[:2]
    flags = struct.pack(">H", 0x8180)  # response, recursion desired + available, no error
    count = 1 if ip else 0
    header = tid + flags + struct.pack(">HHHH", 1, count, 0, 0)
    body = packet[12:q_end]
    if ip:
        body += b"\xc0\x0c" + struct.pack(">HHIH", 1, 1, 60, 4) + socket.inet_aton(ip)
    return header + body


class VidaaDns:
    def __init__(self, log, ha_ip):
        self.log = log
        self.ha_ip = ha_ip
        self.running = False
        self.error = ""
        self.hits = 0
        self.last_hit = 0.0
        self.last_client = ""
        self.report = None  # what the install page found on the TV

    def start(self):
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind(("0.0.0.0", 53))
        except OSError as e:
            self.error = str(e)
            self.log("Hinweis: DNS für Hisense (alt) nicht gestartet: %s" % e)
            return
        self.running = True
        threading.Thread(target=self._serve, args=(sock,), daemon=True).start()

    def _serve(self, sock):
        while True:
            try:
                packet, addr = sock.recvfrom(1500)
            except OSError:
                continue
            threading.Thread(target=self._handle, args=(sock, packet, addr), daemon=True).start()

    def _handle(self, sock, packet, addr):
        q = _question(packet)
        try:
            if q and q[0] in HOSTS:
                name, qtype, q_end = q
                ip = self.ha_ip() if qtype == 1 else ""
                sock.sendto(_answer(packet, q_end, ip), addr)
                if qtype == 1:
                    self.hits += 1
                    self.last_hit = time.time()
                    self.last_client = addr[0]
                return
            up = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            up.settimeout(4)
            try:
                up.sendto(packet, (_upstream(), 53))
                reply, _ = up.recvfrom(4096)
                sock.sendto(reply, addr)
            finally:
                up.close()
        except OSError:
            pass  # the TV asks again

    def set_report(self, data):
        keep = ("firmware", "model", "brand", "hasInstall", "hasInstallV2", "result", "error", "origin", "funcs")
        self.report = {k: data.get(k) for k in keep if k in data}
        self.report["t"] = time.time()
        self.log("Hisense (alt): Installationsseite meldet %s" % self.report)

    def state(self, ports):
        return {
            "running": self.running,
            "error": self.error,
            "portMapped": bool(ports.get("53/udp")),
            "httpMapped": bool(ports.get("80/tcp")),
            "httpsMapped": bool(ports.get("443/tcp")),
            "dnsIp": self.ha_ip(),
            "hits": self.hits,
            "lastHit": self.last_hit,
            "lastClient": self.last_client,
            "report": self.report,
        }


def certificate(data_dir, log):
    """Self-signed certificate for vidaahub.com (the TV shows a warning once, that is fine)."""
    folder = os.path.join(data_dir, "vidaa-dns")
    cert, key = os.path.join(folder, "cert.pem"), os.path.join(folder, "key.pem")
    if os.path.isfile(cert) and os.path.isfile(key):
        return cert, key
    os.makedirs(folder, exist_ok=True)
    try:
        subprocess.run(
            ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "3650",
             "-keyout", key, "-out", cert, "-subj", "/CN=vidaahub.com",
             "-addext", "subjectAltName=DNS:vidaahub.com,DNS:www.vidaahub.com"],
            check=True, capture_output=True, timeout=60)
        return cert, key
    except (OSError, subprocess.SubprocessError) as e:
        log("Hinweis: Zertifikat für vidaahub.com nicht erstellt: %s" % e)
        return None
