"""Install HomeTV on Android TV / Fire TV / Android devices straight from Home Assistant.

Uses ADB over the network (port 5555). On the device once: developer options → ADB debugging
on (Fire TV: Settings → My Fire TV → Developer options). The first connection shows
"Allow USB debugging?" on the TV – confirm with "Always allow from this computer".
The ADB key lives in /data/android/.android/ and so survives updates and backups.
"""

import ipaddress
import json
import os
import subprocess
import threading
import time

PACKAGE = "at.hometv.app"
ACTIVITY = PACKAGE + "/.MainActivity"
ADB_PORT = 5555


def _clean_ip(value):
    value = (value or "").strip().replace(",", ".")
    host, _, port = value.partition(":")
    try:
        ipaddress.ip_address(host)
    except ValueError:
        raise ValueError("Bitte die IP-Adresse des Geräts angeben, z. B. 10.0.1.120")
    if port and not port.isdigit():
        raise ValueError("Ungültiger Port")
    return host + ":" + (port or str(ADB_PORT))


class Android:
    def __init__(self, data_dir, apk_dir, log, app_url):
        self.root = os.path.join(data_dir, "android")
        os.makedirs(self.root, exist_ok=True)
        self.db = os.path.join(self.root, "devices.json")
        self.apk = os.path.join(apk_dir, "hometv.apk")
        self.version_file = os.path.join(apk_dir, "version.txt")
        self.log = log
        self.app_url = app_url
        self.lock = threading.Lock()
        self.busy = ""
        self.env = dict(os.environ, HOME=self.root)  # ADB key in /data/android/.android
        self.devices = self._load()

    # ---- storage

    def _load(self):
        try:
            with open(self.db, encoding="utf-8") as f:
                data = json.load(f)
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save(self):
        tmp = self.db + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self.devices, f, indent=1)
        os.replace(tmp, self.db)

    def _note(self, serial, ok, msg, **extra):
        entry = self.devices.setdefault(serial, {})
        entry.update(extra)
        entry.update({"ok": ok, "msg": msg, "t": int(time.time() * 1000)})
        self._save()
        self.log("Android %s: %s" % (serial, msg))

    # ---- adb

    def available(self):
        try:
            subprocess.run(["adb", "version"], capture_output=True, timeout=10, env=self.env)
            return True
        except (OSError, subprocess.TimeoutExpired):
            return False

    def _adb(self, *args, timeout=30):
        try:
            r = subprocess.run(["adb"] + list(args), capture_output=True, text=True,
                               timeout=timeout, env=self.env)
        except FileNotFoundError:
            raise ValueError("ADB fehlt im Add-on – bitte Add-on neu bauen.")
        except subprocess.TimeoutExpired:
            raise ValueError("Gerät antwortet nicht (Zeitüberschreitung).")
        return (r.stdout + r.stderr).strip()

    def _state(self, serial):
        out = self._adb("-s", serial, "get-state", timeout=10)
        for word in ("device", "unauthorized", "offline"):
            if out.endswith(word):
                return word
        return "missing"

    def _connect(self, serial):
        """Connect and wait until the TV allows this Home Assistant (up to ~40 s)."""
        out = self._adb("connect", serial, timeout=20)
        if "cannot" in out or "failed to connect" in out or "refused" in out:
            raise ValueError("Keine Verbindung zu %s – ist ADB-Debugging am Gerät eingeschaltet "
                             "und die IP richtig? (%s)" % (serial, out))
        deadline = time.time() + 40
        state = self._state(serial)
        while state != "device" and time.time() < deadline:
            if state in ("offline", "missing"):
                self._adb("connect", serial, timeout=15)
            time.sleep(2)
            state = self._state(serial)
        if state == "unauthorized":
            raise ValueError("Am Fernseher „USB-Debugging zulassen?“ mit „Immer von diesem Computer "
                             "zulassen“ bestätigen und dann nochmal auf Installieren tippen.")
        if state != "device":
            raise ValueError("Gerät nicht bereit (%s). ADB-Debugging am Gerät prüfen." % state)

    def _props(self, serial):
        model = self._adb("-s", serial, "shell", "getprop", "ro.product.model", timeout=10)
        maker = self._adb("-s", serial, "shell", "getprop", "ro.product.manufacturer", timeout=10)
        name = model if model.lower().startswith(maker.lower()) else (maker + " " + model)
        return name.strip()[:60]

    # ---- panel

    def apk_version(self):
        if not os.path.isfile(self.apk):
            return ""
        try:
            with open(self.version_file, encoding="utf-8") as f:
                return f.read().strip()
        except OSError:
            return "?"

    def state(self):
        devices = []
        for serial, d in sorted(self.devices.items()):
            item = {"ip": serial[:-5] if serial.endswith(":%d" % ADB_PORT) else serial}
            item.update(d)
            devices.append(item)
        return {"devices": devices, "apk": self.apk_version(), "busy": self.busy, "appUrl": self.app_url()}

    def _claim(self, serial):
        with self.lock:
            if self.busy:
                raise ValueError("Gerade läuft schon eine Installation – bitte kurz warten.")
            self.busy = serial

    def _release(self):
        with self.lock:
            self.busy = ""

    def install(self, ip):
        serial = _clean_ip(ip)
        if not os.path.isfile(self.apk):
            raise ValueError("Die Android-App ist in diesem Add-on noch nicht enthalten – bitte Add-on aktualisieren.")
        url = self.app_url()
        if not url:
            raise ValueError("IP-Adresse von Home Assistant unbekannt – in der Add-on-Konfiguration „ha_ip“ eintragen.")
        self._claim(serial)
        try:
            self._connect(serial)
            model = self._props(serial)
            out = self._adb("-s", serial, "install", "-r", self.apk, timeout=240)
            if "Success" not in out:
                if "INSTALL_FAILED_UPDATE_INCOMPATIBLE" in out or "signatures do not match" in out:
                    self._adb("-s", serial, "uninstall", PACKAGE, timeout=60)
                    out = self._adb("-s", serial, "install", self.apk, timeout=240)
                if "Success" not in out:
                    raise ValueError("Installation abgelehnt: %s" % out[-300:])
            self._adb("-s", serial, "shell", "am", "start", "-n", ACTIVITY, "--es", "server", url, timeout=20)
            self._note(serial, True, "HomeTV %s installiert und gestartet" % self.apk_version(),
                       model=model, version=self.apk_version())
            return {"ok": True, "model": model}
        except ValueError as e:
            self._note(serial, False, str(e))
            raise
        finally:
            self._release()

    def launch(self, ip):
        serial = _clean_ip(ip)
        self._claim(serial)
        try:
            self._connect(serial)
            self._adb("-s", serial, "shell", "am", "start", "-n", ACTIVITY, "--es", "server", self.app_url(), timeout=20)
            self._note(serial, True, "gestartet")
            return {"ok": True}
        except ValueError as e:
            self._note(serial, False, str(e))
            raise
        finally:
            self._release()

    def forget(self, ip):
        serial = _clean_ip(ip)
        try:
            self._adb("disconnect", serial, timeout=10)
        except ValueError:
            pass
        self.devices.pop(serial, None)
        self._save()
        return self.state()


