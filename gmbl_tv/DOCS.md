# GMBL TV – Home-Assistant-Add-on

Verwaltet Playlists, EPG und Zugangsdaten zentral für alle GMBL-TV-Geräte im Heimnetz.
Nichts davon geht ins Internet: Die TVs holen sich ihre Einstellungen direkt von hier.

## Was das Add-on macht

- **Panel „GMBL TV“ in der Seitenleiste** (nur mit HA-Anmeldung erreichbar):
  Playlists anlegen (M3U-Link oder Xtream-Login, EPG-Adresse), TVs koppeln,
  jedem TV seine Playlists zuweisen.
- **Port 8765 im Heimnetz:** Schnittstelle für die TV-Apps. Die TVs bekommen
  Zugangsdaten erst, nachdem sie im Panel gekoppelt wurden.
- Optional liefert Port 8765 auch die App selbst aus (für TVs, die GMBL TV im Browser öffnen).

## Installation

1. Home Assistant: **Einstellungen → Add-ons → Add-on Store → ⋮ → Repositories**,
   `https://github.com/tajmelm/gmbliptv` hinzufügen.
2. „GMBL TV“ installieren, starten, „In Seitenleiste anzeigen“ aktivieren.
3. Updates: neue Version im Repository → im Add-on-Store erscheint „Aktualisieren“.

Die Web-App für Browser-TVs liegt fertig in `app/www`. Nach Änderungen an `web/`
mit `npm run build:addon` neu erzeugen.

## Koppeln

1. GMBL TV am Fernseher starten – die App sucht das Add-on und zeigt einen 6-stelligen Code.
2. Im Panel unter „TV koppeln“ den Code eintragen (wartende Codes kann man auch anklicken),
   Namen vergeben, Playlists auswählen, **Koppeln**.
3. Der TV lädt die Playlists sofort. Spätere Änderungen im Panel übernimmt er beim nächsten Start
   oder über Einstellungen → „Playlists aktualisieren“.

Findet ein TV das Add-on nicht: in der App **Manuell verbinden** und die HA-IP eingeben (Port 8765 ist vorgegeben).

## Hisense (VIDAA): GMBL TV als eigene App

VIDAA installiert eigene Apps nur von einer Seite unter „vidaahub.com“. Das Add-on spielt diese
Seite für 30 Minuten selbst – ohne fremde Server, alles bleibt im Heimnetz:

1. Einmalig: **Konfiguration → Netzwerk** im Add-on – bei `53/udp` „53“ und bei `443/tcp` „443“
   eintragen (ist 443 belegt, z. B. durch Tailscale Funnel: „8443“), speichern, Add-on neu starten.
   `80/tcp` ist optional (nur Weiterleitung). Standard ist alles aus.
2. Im Panel **„Installationsmodus starten“**.
3. Am TV den DNS auf die IP von Home Assistant stellen, im Browser `https://vidaahub.com` öffnen
   (bzw. `https://vidaahub.com:8443`, die genaue Adresse steht im Panel),
   Zertifikatswarnung bestätigen, **Installieren**.
4. DNS am TV zurück auf „Automatisch“, TV neu starten. Modus im Panel beenden
   (oder er endet nach 30 Min. von selbst). Die Ports kannst du danach wieder leeren.

Während der Modus läuft, beantwortet das Add-on nur `vidaahub.com` selbst, alle anderen
Namen gibt es an den normalen DNS weiter. Falls die eigene IP nicht erkannt wird: Option `ha_ip`.
Die App lädt ihre Oberfläche später direkt von diesem Add-on und ist damit immer aktuell.
VIDAA spielt MPEG-TS meist nicht direkt – bei Xtream daher **Stream-Format: HLS (m3u8)** wählen.

## Sync

Favoriten (Kanäle, Filme, Serien), Merkliste und Fortschritt gleichen sich über dieses Add-on
zwischen allen TVs ab: beim Start, jede Minute, beim Stoppen eines Films und über
„Synchronisieren“ im Menü. Bei gleichzeitigen Änderungen gewinnt die neuere.
Das Panel zeigt oben, wie viel gerade gespeichert ist.

## Daten

Alles liegt in `/data/gmbl.json` im Add-on und ist damit Teil der normalen HA-Backups.
Die Datei räumt sich selbst auf (fertig Gesehenes wird verkleinert, ein halbes Jahr unberührte
angefangene Titel fallen aus „Weiterschauen“) und bleibt so auch nach Jahren klein.
Passwörter der Playlists werden im Panel nie wieder angezeigt.
