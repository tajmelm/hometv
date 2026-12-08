# HomeTV

Eigener IPTV-Player für den privaten Gebrauch. Bedienung und Aufbau wie man es von
den großen TV-Playern kennt, eigenes Design, und dazu Sync im Heimnetz.

## Neueste Änderungen

Alle Änderungen stehen in [hometv/CHANGELOG.md](hometv/CHANGELOG.md), jede Version
auch unter [Releases](../../releases). In Home Assistant zeigt die App (Add-on) den
Changelog beim Update an.

## Aufbau des Projekts

```
hometv/
├── web/        Web-Kern (TypeScript): Oberfläche, Themes, Playlists, Player-Schnittstelle
├── android/    Android-TV-/Fire-TV-Hülle (folgt): WebView + nativer ExoPlayer
└── hometv/    Home-Assistant-Add-on: Playlists, EPG, Geräte koppeln (Anleitung in hometv/DOCS.md)
```

Playlists werden nicht mehr am TV eingetippt: Du legst sie im Home Assistant im Panel
„HomeTV“ an, koppelst den TV über einen 6-stelligen Code und weist ihm seine Playlists zu.

Ein Code-Kern für alle Geräte:

| Gerät | Wie die App drauf kommt |
|---|---|
| Android TV, Fire TV (Fire OS) | APK per Sideload (z. B. App „Downloader“ oder `adb install`) |
| Samsung (Tizen) | Entwicklermodus am TV, Installation mit Tizen CLI / Tizen Studio |
| Hisense (VIDAA) | eigene App, direkt aus dem Panel installiert (bei älterer Firmware: „Hisense (alt)“), Oberfläche kommt vom Add-on (siehe hometv/DOCS.md) |
| Titan OS | Browser-Lesezeichen auf das Add-on |
| Fire TV mit Vega OS | später, eigener Port nötig (React Native) |

## Web-Kern starten

Voraussetzung: Node.js 20 oder neuer.

```bash
cd web
npm install
npm run dev        # Entwicklungsserver, im Browser öffnen (auch vom TV im LAN erreichbar)
npm test           # Test für den M3U-Parser
npm run build      # fertiger Build in web/dist
```

Bedienung mit der Tastatur wie mit der Fernbedienung:

| Taste | Fernbedienung | Funktion |
|---|---|---|
| ↑ ↓ ← → | Steuerkreuz | Navigation; im Film-Player ◀▶ = 30 s spulen (halten = schneller) |
| → auf einem Kanal / einer Folge | → | Favorit- bzw. Gesehen-Button |
| Leertaste / J / L / S | Play-Pause / ◀◀ / ▶▶ / Stopp | Medientasten im Film-Player |
| Enter | OK | Abspielen, nochmal OK = Vollbild |
| Enter lang halten / F | OK lang / Rot | Favorit an/aus |
| Bild ↑ / Bild ↓ | CH+ / CH− | Seite blättern, im Vollbild Kanal wechseln |
| Esc / Backspace | Zurück | Zurück, 2× auf der Kanalliste = Beenden |

Beim ersten Start sucht die App das Add-on im Heimnetz und zeigt einen Kopplungscode.
Ohne Add-on: „Ohne Server (Demo)“ lädt eine Demo-Playlist mit öffentlichen Test-Streams.
Die vorgeschlagene HA-Adresse steht in `web/src/config.ts`.

## Themes

- Modus: Hell, Dunkel, Glas
- Akzentfarbe: Blau, Rot, Grün, Gelb, Orange
- Alle Farben sind CSS-Variablen in `web/src/styles.css`, die Akzente in `web/src/theme.ts`.

## Roadmap

1. ✅ Web-Kern: Themes, Hauptscreen, Gruppen, Favoriten, Vorschau und Vollbild, M3U
2. ✅ HA-Add-on: Playlists (M3U/Xtream, EPG) und Geräte im Panel, Kopplung per Code, Auto-Suche + manuell
3. ✅ Filme und Serien (Xtream) mit Weiterschauen, Favoriten, Merkliste
4. ✅ Sync über das Add-on: Favoriten, Merkliste, Fortschritt + Sync-Button; Logo überall
5. ✅ Player mit Zeitleiste und Buttons (30 s spulen, halten = schneller), globale Suche, Favorit-/Gesehen-Buttons
6. Hisense VIDAA als eigene App – Test am 65E8DS
7. ✅ EPG (XMLTV): Programm in der Kanalliste (Zeitleiste wie TiviMate), Info-Leiste und im Vollbild
8. Android-/Fire-TV-App (APK übers Add-on), Samsung-Tizen-Paket
9. Aufnahmen, Catch-up, Erinnerungen

## Hinweise

- Im normalen Browser blockieren viele IPTV-Server das Laden der Playlist (CORS) und
  MPEG-TS-Streams laufen nicht. Am TV (Tizen-Paket, Android-Hülle) gilt das nicht.
- Die Kanal-IDs (`tvg-id` bzw. Gruppe + Name) sind stabil und die Basis für den späteren Sync.
