# HomeTV – Home-Assistant-Add-on

Verwaltet Playlists, EPG und Zugangsdaten zentral für alle HomeTV-Geräte im Heimnetz.
Nichts davon geht ins Internet: Die TVs holen sich ihre Einstellungen direkt von hier.

## Was das Add-on macht

- **Panel „HomeTV“ in der Seitenleiste** (nur mit HA-Anmeldung erreichbar):
  Playlists anlegen (M3U-Link oder Xtream-Login, EPG-Adresse), TVs koppeln,
  jedem TV seine Playlists zuweisen.
- **Port 8765 im Heimnetz:** Schnittstelle für die TV-Apps. Die TVs bekommen
  Zugangsdaten erst, nachdem sie im Panel gekoppelt wurden.
- Optional liefert Port 8765 auch die App selbst aus (für TVs, die HomeTV im Browser öffnen).

## Installation

1. Home Assistant: **Einstellungen → Add-ons → Add-on Store → ⋮ → Repositories**,
   `https://github.com/tajmelm/hometv` hinzufügen.
2. „HomeTV“ installieren.
3. Reiter **Konfiguration**: bei **„IP-Adresse von Home Assistant“** die IP deines Home Assistant im
   Heimnetz eintragen (z. B. 192.168.1.10). Leer lassen geht auch – dann erkennt das Add-on sie selbst;
   klappt das nicht, weist das Panel darauf hin.
4. Starten, „In Seitenleiste anzeigen“ aktivieren.
5. Updates: neue Version im Repository → im Add-on-Store erscheint „Aktualisieren“.

Die Web-App für Browser-TVs liegt fertig in `app/www`. Nach Änderungen an `web/`
mit `npm run build:addon` neu erzeugen.

## Koppeln

1. HomeTV am Fernseher starten – die App sucht das Add-on und zeigt einen 6-stelligen Code.
2. Im Panel unter „TV koppeln“ den Code eintragen (wartende Codes kann man auch anklicken),
   Namen vergeben, Playlists auswählen, **Koppeln**.
3. Der TV lädt die Playlists sofort. Spätere Änderungen im Panel übernimmt er beim nächsten Start
   oder über Einstellungen → „Playlists aktualisieren“.

Findet ein TV das Add-on nicht: in der App **Manuell verbinden** und die HA-IP eingeben (Port 8765 ist vorgegeben).

## Hisense (VIDAA): HomeTV als eigene App

Die App wird direkt aus dem Panel auf den Fernseher geschickt – kein PC, kein DNS-Umstellen,
keine fremden Server. Das Add-on spricht dafür mit der Fernbedien-Schnittstelle des TVs
(dieselbe, die auch die VIDAA-Handy-App nutzt):

1. TV einschalten. Im Panel unter **Hisense-App installieren** die IP des TVs eintragen,
   **Mit TV verbinden**.
2. Der TV zeigt eine 4-stellige PIN – im Panel eintragen, **Bestätigen**.
3. Das Add-on koppelt sich und installiert HomeTV sofort. Die App liegt danach im Home-Menü
   des TVs.

Die Kopplung bleibt gespeichert (`/data/vidaa/`); erneut installieren oder aktualisieren geht
später mit einem Klick. Der TV lädt die App als Adresse `http://<HA-IP>:8765/` – wird die
HA-IP falsch erkannt, in der Konfiguration `ha_ip` setzen und neu installieren.
Die Oberfläche kommt immer direkt von diesem Add-on und ist damit automatisch aktuell.
VIDAA spielt MPEG-TS meist nicht direkt – bei Xtream daher **Stream-Format: HLS (m3u8)** wählen.

Die TV-Verbindung stammt aus dem Projekt Sidee (MIT-Lizenz, `app/sidee/LICENSE`).

### Hisense (alt): ältere Firmware

Legt die normale Installation keine App an (manche ältere VIDAA-Versionen ignorieren den
Installationsbefehl), installiert sich der TV HomeTV selbst über seinen Browser:

1. Add-on → **Konfiguration → Netzwerk**: bei **53/udp** `53`, bei **80/tcp** `80` und bei
   **443/tcp** `443` eintragen, speichern, Add-on neu starten. (Standardmäßig aus, damit ein vorhandener DNS-Server – z. B. AdGuard –
   den Start des Add-ons nicht blockiert.)
2. Am TV den DNS manuell auf die IP von Home Assistant stellen. Das Add-on beantwortet nur
   `vidaahub.com` selbst, alles andere reicht es an den normalen DNS weiter.
3. Im TV-Browser `https://vidaahub.com` öffnen (Zertifikatswarnung bestätigen), notfalls
   `http://vidaahub.com` → **HomeTV installieren**. Die Install-Funktion gibt der TV nur ohne
   Portnummer frei.
4. DNS am TV wieder auf automatisch, TV vom Strom trennen und neu starten.

Das Panel zeigt unter „Hisense (alt)“, ob der TV die Seite erreicht hat, Modell, Firmware und
das Ergebnis der Installation.

## Android TV, Fire TV, Android-Handy

1. Einmalig am Gerät **ADB-Debugging** einschalten. Fire TV: Einstellungen → Mein Fire TV
   (bzw. Gerät) → Entwickleroptionen. Fehlen die Entwickleroptionen: Einstellungen → Mein Fire TV
   → Info, 7× auf den Gerätenamen drücken.
2. Im Panel unter **Android TV / Fire TV** die IP des Geräts eintragen, **Installieren**.
3. Beim ersten Mal fragt der TV „USB-Debugging zulassen?“ – **Immer von diesem Computer zulassen**
   wählen, dann im Panel nochmal **Installieren**.
4. Die App startet sofort, zeigt einen Kopplungscode – wie gewohnt im Panel bestätigen.

Updates: Bringt ein Add-on-Update eine neue App-Version mit, zeigt das Panel **Aktualisieren**.
Ohne ADB geht es auch von Hand: am Gerät `http://<HA-IP>:8765/hometv.apk` laden
(z. B. mit der App „Downloader“) und installieren.

## Samsung TV (Tizen)

Samsung lässt nur signierte Apps zu; das Signieren übernimmt das kostenlose PC-Programm
**Apps2Samsung** (früher Jellyfin2Samsung, auf GitHub).

1. Panel → **Samsung TV (Tizen)** → **HomeTV.wgt herunterladen** (die Adresse dieses Add-ons ist darin
   schon eingetragen). Im Heimnetz geht auch direkt `http://<HA-IP>:8765/hometv.wgt`.
2. Am TV: Apps öffnen, **1 2 3 4 5** auf der Fernbedienung → Entwicklermodus **Ein**, Host-IP = IP des PCs,
   TV neu starten.
3. Apps2Samsung starten, TV wählen, **eigene .wgt-Datei** → HomeTV.wgt, installieren (beim ersten Mal
   mit dem Samsung-Konto anmelden, für das Zertifikat).
4. HomeTV starten und im Panel koppeln.

Das Paket enthält nur einen kleinen Lader; die Oberfläche kommt immer vom Add-on.

## iPad, iPhone, Browser

Safari (oder jeder Browser) im Heimnetz: `http://<HA-IP>:8765` öffnen, mit Code koppeln wie ein TV.
In Safari über **Teilen → Zum Home-Bildschirm** bekommt HomeTV eine eigene Kachel und startet
ohne Adressleiste. Favoriten und Fortschritt gleichen sich mit den TVs ab.

## Sync

Favoriten (Kanäle, Filme, Serien), Merkliste und Fortschritt gleichen sich über dieses Add-on
zwischen allen TVs ab: beim Start, jede Minute, beim Stoppen eines Films und über
„Synchronisieren“ im Menü. Bei gleichzeitigen Änderungen gewinnt die neuere.
Das Panel zeigt oben, wie viel gerade gespeichert ist.

## Daten

Alles liegt in `/data/hometv.json` im Add-on und ist damit Teil der normalen HA-Backups.
Die Datei räumt sich selbst auf (fertig Gesehenes wird verkleinert, ein halbes Jahr unberührte
angefangene Titel fallen aus „Weiterschauen“) und bleibt so auch nach Jahren klein.
Passwörter der Playlists werden im Panel nie wieder angezeigt.
