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

## Daten

Alles liegt in `/data/gmbl.json` im Add-on und ist damit Teil der normalen HA-Backups.
Passwörter der Playlists werden im Panel nie wieder angezeigt.
