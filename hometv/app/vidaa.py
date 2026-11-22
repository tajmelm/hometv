"""Install HomeTV on Hisense / VIDAA TVs straight from Home Assistant.

Uses the TV's own remote-control interface (MQTT over TLS, port 36669) – the same way the
official VIDAA phone app adds web apps to the launcher. The connection code comes from
Sidee (MIT licence, see sidee/LICENSE): pairing by a 4-digit PIN shown on the TV, then
an "app_install" message with name, URL and icon.

Each TV keeps its own pairing in /data/vidaa/<ip>/. Only one TV operation runs at a time
(the Sidee code reads its state folder from an environment variable).
"""

import ipaddress
import os
import re
import sys
import threading
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "sidee"))

APP_ID = "hometv"
APP_NAME = "HomeTV"


def _clean_ip(value):
    value = (value or "").strip().replace(",", ".")
    try:
        return str(ipaddress.ip_address(value))
    except ValueError:
        raise ValueError("Bitte die IP-Adresse des Fernsehers angeben, z. B. 10.0.1.97")


def _paho_v1_callbacks():
    """Sidee's callbacks use the paho 1.x signature. paho 2.0 requires the callback API
    version as first argument – pass VERSION1 there, whatever paho version Alpine ships."""
    try:
        import paho.mqtt.client as mqtt
    except ImportError:
        return
    api = getattr(mqtt, "CallbackAPIVersion", None)
    if api is None or getattr(mqtt.Client, "_hometv_v1", False):
        return
    base = mqtt.Client

    class Client(base):
        _hometv_v1 = True

        def __init__(self, *args, **kwargs):
            if not args or not isinstance(args[0], api):
                kwargs.setdefault("callback_api_version", api.VERSION1)
            super().__init__(*args, **kwargs)

    mqtt.Client = Client


class Vidaa:
    def __init__(self, data_dir, log, app_url):
        """app_url() -> URL of the HomeTV web app as the TV must load it (http://<HA-IP>:8765/)."""
        self.root = os.path.join(data_dir, "vidaa")
        os.makedirs(self.root, exist_ok=True)
        self.log = log
        self.app_url = app_url
        self.lock = threading.Lock()
        self.busy = ""  # ip of the running operation
        self.flow = None
        self.flow_ip = ""
        self.flow_started = 0.0
        self.last = {}  # ip -> {"ok": bool, "msg": str, "t": ms}

    # ---- helpers

    def _modules(self):
        _paho_v1_callbacks()
        try:
            from core import client, pairing  # noqa: WPS433 – vendored Sidee code
        except ImportError as e:
            raise ValueError("TV-Verbindung nicht verfügbar (%s)" % e)
        return client, pairing

    def _use(self, ip):
        path = os.path.join(self.root, re.sub(r"[^0-9a-fA-F.:]", "", ip).replace(":", "_"))
        os.makedirs(path, exist_ok=True)
        os.environ["SIDEE_STATE_DIR"] = path
        return path

    def _note(self, ip, ok, msg):
        self.last[ip] = {"ok": ok, "msg": msg, "t": int(time.time() * 1000)}
        self.log("Hisense %s: %s" % (ip, msg))

    def _flow_active(self):
        """A pairing that still waits for a PIN keeps the TV slot for up to 2 minutes."""
        if not self.flow:
            return False
        attempt = getattr(self.flow, "attempt", None)
        state = getattr(attempt, "state", "")
        if state in ("starting", "awaiting_pin", "confirming") and time.time() - self.flow_started < 130:
            return True
        self.flow = None
        self.flow_ip = ""
        return False

    def _claim(self, ip):
        with self.lock:
            if self.busy or (self._flow_active() and self.flow_ip != ip):
                raise ValueError("Gerade läuft schon eine Aktion mit einem anderen TV – bitte kurz warten.")
            self.busy = ip

    def _release(self):
        with self.lock:
            self.busy = ""

    # ---- state for the panel

    def tvs(self):
        out = []
        for name in sorted(os.listdir(self.root)):
            if os.path.isfile(os.path.join(self.root, name, "session.json")):
                ip = name.replace("_", ":")
                entry = {"ip": ip, "paired": True}
                entry.update(self.last.get(ip, {}))
                out.append(entry)
        return out

    def state(self):
        with self.lock:
            waiting = self.flow_ip if self._flow_active() else ""
        return {"tvs": self.tvs(), "waitingPin": waiting, "busy": self.busy, "appUrl": self.app_url()}

    # ---- pairing

    def pair_start(self, ip):
        """Ask the TV for a PIN. Blocks until the TV shows it (up to about a minute)."""
        ip = _clean_ip(ip)
        client, pairing = self._modules()
        self._claim(ip)
        try:
            with self.lock:
                if self.flow:
                    self.flow.close()
                self._use(ip)
                self.flow = pairing.PairingFlow()
                self.flow_ip = ip
                self.flow_started = time.time()
            result = self.flow.start(ip)
        except Exception as e:  # noqa: BLE001 – shown in the panel
            self._note(ip, False, "Kopplung fehlgeschlagen: %s" % e)
            raise ValueError(str(e))
        finally:
            self._release()
        if not result.get("ok"):
            self._note(ip, False, result.get("error") or "TV antwortet nicht")
            raise ValueError(result.get("error") or "Der TV hat nicht geantwortet.")
        self._note(ip, True, "PIN wird am TV angezeigt")
        return {"pairingId": result.get("pairing_id"), "ip": ip}

    def pair_confirm(self, pairing_id, pin):
        pin = re.sub(r"\D", "", pin or "")
        with self.lock:
            flow, ip = self.flow, self.flow_ip
        if not flow:
            raise ValueError("Keine laufende Kopplung – bitte neu verbinden.")
        self._claim(ip)
        try:
            os.environ["SIDEE_STATE_DIR"] = os.path.join(self.root, ip.replace(":", "_"))
            result = flow.confirm(pairing_id or "", pin)
        except Exception as e:  # noqa: BLE001
            self._note(ip, False, "PIN abgelehnt: %s" % e)
            raise ValueError(str(e))
        finally:
            self._release()
        if not result.get("ok"):
            self._note(ip, False, result.get("error") or "Kopplung fehlgeschlagen")
            raise ValueError(result.get("error") or "Kopplung fehlgeschlagen")
        with self.lock:
            self.flow = None
            self.flow_ip = ""
        self._note(ip, True, "gekoppelt")
        return {"ip": ip}

    def forget(self, ip):
        ip = _clean_ip(ip)
        path = os.path.join(self.root, ip.replace(":", "_"))
        for name in ("session.json",):
            try:
                os.remove(os.path.join(path, name))
            except OSError:
                pass
        self.last.pop(ip, None)

    # ---- install

    def install(self, ip):
        ip = _clean_ip(ip)
        client, _ = self._modules()
        url = self.app_url()
        if not url:
            raise ValueError("IP-Adresse von Home Assistant unbekannt – in der Add-on-Konfiguration „ha_ip“ eintragen.")
        # Own file name: the TV caches tile icons by address, so a new icon needs a new address.
        icon = url.rstrip("/") + "/hometv-icon-300.png"
        self._claim(ip)
        try:
            self._use(ip)
            session = client.Session().load_or_none()
            if not session:
                raise ValueError("Dieser TV ist noch nicht gekoppelt.")
            session.host = ip
            apps = client.add_tile(session, APP_ID, APP_NAME, url, icon)
            ok = any(client.tile_confirms_install(a, APP_ID, url) for a in apps)
        except client.AuthError as e:
            self._note(ip, False, "Kopplung abgelaufen – bitte neu koppeln (%s)" % e)
            raise ValueError("Der TV kennt die Kopplung nicht mehr – bitte neu koppeln.")
        except Exception as e:  # noqa: BLE001
            self._note(ip, False, "Installation fehlgeschlagen: %s" % e)
            raise ValueError(str(e))
        finally:
            self._release()
        if ok:
            self._note(ip, True, "HomeTV installiert")
        else:
            self._note(ip, False, "gesendet, aber der TV hat die App (noch) nicht gemeldet – im Home-Menü nachsehen")
        return {"ok": ok, "url": url}
