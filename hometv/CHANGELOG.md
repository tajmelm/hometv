# Änderungen

## 1.17.12

- Fire TV: In Filmen und Serien (z. B. Favoriten) rollt das Raster beim Bewegen mit der Fernbedienung wieder mit – die Reihe mit dem gewählten Titel wird nach oben gezogen.

## 1.17.11
- iPad/iPhone: Beim Fortsetzen eines Films über das Add-on sprang der Player zusätzlich noch einmal um die Startposition weiter (falsche Zeitanzeige/Position). Behoben.

## 1.17.10
- Folge aus „Weiterschauen“ (oder Favoriten/Merkliste) gestartet: „Zurück“ führt zuerst zur Serie, ein zweites „Zurück“ zur Liste.

## 1.17.9
- Live-TV im Vollbild: Der „Zurück“-Knopf kommt und geht mit der Infoleiste.

## 1.17.8
- Echtes Vollbild (Statusleiste verdeckt, wo erlaubt) jetzt für alles im Vollbild: Filme, Serien und Live-TV.

## 1.17.7
- Fehlersuche: Vollbild auf iPad wird protokolliert.

## 1.17.6
- iPad (und Browser am Computer/Tablet): Filme laufen im echten Vollbild – die Statusleiste mit Uhrzeit und Akku wird überdeckt. Beim Beenden geht es zurück in die normale Ansicht. (iPhone erlaubt das Webseiten nicht.)

## 1.17.5
- iPad/iPhone im Film: Ein Tipp blendet die Steuerleiste ein (vorher blitzte sie nur kurz auf, iOS schickt bei jedem Tipp zusätzlich eine Mausbewegung). Der „Zurück“-Knopf kommt und geht zusammen mit der Leiste.

## 1.17.4
- Sortier-Knopf: Symbol als Grafik statt Schriftzeichen (Hisense zeigte ein Viereck).

## 1.17.3
- iPad/iPhone: Nach dem Spulen lief der Ton hinterher. Bild und Ton beginnen jetzt gemeinsam am Schlüsselbild vor der gewählten Stelle (oft ein paar Sekunden davor) – lippensynchron.

## 1.17.2
- Sortier-Knopf sitzt jetzt links neben dem Listentitel (auf iPad/iPhone verdeckte ihn „Zurück“); die Sortier-Auswahl ist eine Liste untereinander (nur ▲▼).

## 1.17.1
- iPad/iPhone/Maus: Der Sortieren-Knopf wurde vom „Zurück“-Knopf verdeckt – er rückt jetzt nach links.

## 1.17.0
- Neu: **Sortieren** bei Filmen und Serien (alle Listen inkl. Favoriten und Merkliste, auf allen Geräten): Standard, neu hinzugefügt zuerst, zuerst hinzugefügt zuerst, Erscheinungsjahr neueste/älteste zuerst (aus dem Titel, z. B. „(2025)“), Titel A–Z. Knopf „⇅“ oben rechts über dem Raster – mit der Fernbedienung in der ersten Reihe ▲ drücken. Die Wahl gilt für alle Listen und bleibt gespeichert.
- iPad/iPhone: Das Film-/Serien-Raster scrollt jetzt flüssig mit dem Finger (mit Schwung) statt reihenweise.

## 1.16.19
- Touch im Film-Vollbild: Tippen aufs Bild blendet die Steuerung ein bzw. wieder aus und pausiert nie – Pause nur über den Pause-Knopf. Nach einem Knopf-Tipp blendet sich die Leiste wieder aus.
- Zeitleiste ziehen: Der Punkt lässt sich über die ganze Länge schieben (die Anzeige wird beim Ziehen nicht mehr neu aufgebaut, das brach die Berührung ab); beim Loslassen geht es genau dort weiter.

## 1.16.18
- Filme/Serien-Raster: Unter den vollen Reihen ist die nächste Reihe angeschnitten zu sehen (es geht weiter); auf iPad/iPhone lässt sich das Raster mit dem Finger nach oben/unten wischen (z. B. Favoriten, Merkliste).

## 1.16.17
- Touch/Maus im Vollbild: Die ausgeblendete Steuerleiste fing Tipps ab – ein Tipp aufs Bild drückte unsichtbar „Pause“. Jetzt blendet der erste Tipp nur die Leiste ein.

## 1.16.16
- iPad/iPhone: Die Zeitleiste lässt sich mit dem Finger ziehen (Sprung beim Loslassen) und hat eine größere Trefferfläche; die Filmlänge kommt vom Add-on, auch wenn der Stream sie nicht nennt.
- Spulen über das Add-on beendet die vorherige Umwandlung desselben Films sofort (nur eine Verbindung zum Anbieter).

## 1.16.15
- Touch: „Zurück“ öffnete die Serie gleich wieder – der Tipp landete zusätzlich auf der Seite darunter (die Saison-Deko am Seitenrand zählte als Staffel-Knopf). Behoben, ebenso Tipps auf leere Flächen.
- iPad/iPhone: Filme als HLS mit Master-Playlist samt Codec-Angabe (Safari wählt sonst den HEVC-Decoder nicht).

## 1.16.14
- Fehlersuche iPad: Player-Ereignisse der Film-Umwandlung, Segment-Anfragen und Tipps werden protokolliert.

## 1.16.13
- iPad/iPhone: Segmente der Film-Umwandlung beantworten jetzt Byte-Bereichs-Anfragen (Apple-Player fragen so an und brachen sonst ab).
- Fehlersuche: „Zurück“ auf iPad/iPhone und die ersten Film-Segmente werden protokolliert.

## 1.16.12
- iPad/iPhone: Filme über das Add-on starten sofort (die ersten 20 s werden auf einmal vorbereitet, danach im Abspieltempo) und beginnen am Anfang der Liste statt am „Live-Ende“; doppelte Anfragen von Safari teilen sich dieselbe Umwandlung.
- iPhone: „Zurück“-Knopf sitzt unter der Statusleiste/Dynamic Island – dort fing iOS die Berührung ab.

## 1.16.11
- iPad/iPhone: Filme und Folgen, die Safari nicht selbst abspielen kann (MKV, AVI …), laufen gleich über das Add-on, statt endlos zu laden. Allgemein: Startet ein Film nach 12 s nicht und meldet auch keinen Fehler, übernimmt das Add-on.

## 1.16.10
- iPhone im Querformat: Menü und Inhalt halten Abstand zur Dynamic Island / Notch und den runden Ecken (Suche usw. war verdeckt).

## 1.16.9
- iPad/iPhone: Zoomen mit zwei Fingern und per Doppeltipp ist abgeschaltet.

## 1.16.8
- iPad/iPhone (Safari, auch als Home-Bildschirm-App): Filme und Folgen starten wieder. Safari spielt MKV nicht und einen umgewandelten MP4-Stream ohne Längenangabe auch nicht (Fehler 4) – das Add-on liefert Filme für Safari jetzt als HLS (Bild unverändert, HEVC inklusive, Ton AAC), Untertitel funktionieren dabei ebenfalls.
- Touch: Antippen eines Menüpunkts links verlässt jetzt die Einstellungen (vorher blieb man darin, nur „Zurück“ ging).
- Untertitel-Namen aus der Datei auch, wenn der TV nur einen Teil der Spuren auflistet; „German (Forced)“ & Co. werden zu „Deutsch (nur Fremdsprache)“.

## 1.16.7
- Untertitel kamen nach dem Einschalten/Spulen zu früh: Das Bild beginnt beim Kopieren am vorherigen Schlüsselbild (oft mehrere Sekunden vor der Startposition), die Untertitel zählten aber ab der Startposition. Das Add-on gleicht den Unterschied jetzt aus.
- Untertitel-Auswahl zeigt die Namen aus der Datei (z. B. „Forced“, „SDH“, „Vollständig“), sobald das Add-on den Film einmal gelesen hat; das Protokoll listet alle Untertitel-Spuren.

## 1.16.6
- Untertitel auf Hisense & Co.: Läuft der Film nur wegen der Untertitel über das Add-on, bleiben Bild und Ton unverändert und kommen als MKV – wie die Originaldatei, die der TV ja abspielen kann. Der Hisense verweigerte HEVC im umgewandelten MP4 (Fehler 4). Untertitel aus → zurück zum Originalstream.

## 1.16.5
- Film-Umwandlung (Ton → AAC, Untertitel): HEVC-Filme bekommen im MP4 die Kennung „hvc1“ statt „hev1“. Hisense VIDAA und viele andere TVs verweigerten sonst den umgewandelten Stream („Stream kann hier nicht abgespielt werden“, Fehler 4). Das Protokoll nennt Bild- und Ton-Codec jedes Films.

## 1.16.4
- Fehlersuche: Der Player am TV meldet Videofehler, Ton-Umwandlung und Untertitel-Wechsel ins Add-on-Protokoll.

## 1.16.3
- Fehlersuche Untertitel/Film-Umwandlung: Das Add-on-Protokoll zeigt Start, Ende und Fehler jeder Film-Umwandlung; die Fehlermeldung am TV nennt den Fehlercode.

## 1.16.2
- Untertitel auf Hisense, Samsung und im Browser: Der TV listet die Untertitel eines Films zwar auf, gibt ihren Text aber nicht heraus. Jetzt liest das Add-on die gewählten Untertitel beim Abspielen selbst aus dem Film (über dieselbe Verbindung zum Anbieter, der Film läuft dabei über das Add-on wie bei der Ton-Umwandlung) und die App zeigt sie an. Bild-Untertitel (PGS/DVD) lassen sich nicht umwandeln – dann kommt ein Hinweis und der Film läuft ohne weiter.

## 1.16.1
- Untertitel auf Hisense, Samsung und im Browser: Die App zeichnet die Untertitel jetzt selbst (weiß, dunkler Hintergrund, über der Zeitleiste, wenn diese eingeblendet ist). Manche TVs listen die Spuren zwar auf, zeigen sie aber nicht an. Liefert der TV auch nach einer Minute keinen Text, kommt ein Hinweis.
- Gleiche Sprache mehrmals in der Liste: wird jetzt durchnummeriert bzw. als „(Hörgeschädigte)“ oder „(nur Fremdsprache)“ gekennzeichnet.

## 1.16.0
- Neu: **Untertitel** bei Filmen und Folgen – im Player ▼ drücken, Button „UT: Aus“ → Sprache wählen. Die gewählte Sprache wird bei jedem weiteren Film und jeder Folge automatisch wieder eingeschaltet (bzw. bleibt aus). Android/Fire TV: alle im Film eingebetteten Untertitel (SRT, ASS, PGS …), dafür ist die App-Version ab 1.0.9 nötig. Andere TVs (Hisense, Samsung, Browser): Untertitel, die der Stream als HLS-Untertitel mitliefert oder die der TV-Player selbst meldet.

## 1.15.1
- Hisense (alt): Installationsseite zusätzlich auf den Standard-Ports – `http://vidaahub.com` (80/tcp) und `https://vidaahub.com` (443/tcp, eigenes Zertifikat), beide standardmäßig aus. Der TV gibt die Install-Funktion nur ohne Portnummer frei. Die Seite und das Panel zeigen zusätzlich, welche Hisense-Funktionen der TV anbietet.

## 1.15.0
- Neu: **Hisense (alt)** für ältere VIDAA-Firmware, bei der die normale Installation keine App anlegt. Das Add-on dient kurz als DNS-Server (Port 53/udp, standardmäßig aus), der TV öffnet `vidaahub.com:8765` und installiert HomeTV über seinen Browser. Das Panel zeigt Modell, Firmware und Ergebnis.

## 1.14.0
- Weiterschauen: Filme und Serien lassen sich entfernen – OK lang drücken auf die Kachel → „Aus Weiterschauen entfernen“ (bei Serien auch im Fortsetzen-Dialog). Gilt auf allen TVs; „gesehen“-Markierungen bleiben erhalten.

## 1.13.8
- „App beenden“ im Menü fragt jetzt auch nach (Beenden / Neu starten / Abbrechen), wie die Zurück-Taste.

## 1.13.7
- Android/Fire-TV-App 1.0.8 mit neuem Signier-Schlüssel (liegt nicht mehr im Repo). Beim ersten Update wird die App einmal automatisch deinstalliert und neu installiert; die App-Einstellungen am Gerät müssen danach neu gesetzt werden.

## 1.13.6
- Hisense (VIDAA): „App beenden“ schließt die App jetzt wirklich (window.close(), wie von VIDAA vorgesehen) statt nur im Verlauf zurückzuspringen.

## 1.13.5
- Spulen beim Halten etwas gemächlicher (Mittelweg): nach 1 s 30 s, nach 2,5 s 1 min pro Schritt.

## 1.13.4
- Spulen beim Halten deutlich schneller: kürzerer Takt und früher größere Sprünge (nach 0,6 s 30 s, nach 1,5 s 1 min pro Schritt).

## 1.13.3
- Filme/Serien: Gedrückt halten beim Spulen beschleunigt jetzt auch auf Fire TV und Android TV (15 s → 30 s → 1 min pro Schritt). Diese Geräte melden gehaltene Tasten nicht als Wiederholung, das erkennt die App jetzt selbst.

## 1.13.2
- Suche: Der Platz rechts wird genutzt – ein weiterer Treffer ragt angeschnitten ins Bild.
- Suche: Die Löschtaste der Bildschirmtastatur zeigt ein eigenes Symbol statt eines leeren Kästchens.
- Suche: Wer die Suche ins Hauptmenü verlässt, findet sie beim nächsten Mal leer vor.

## 1.13.1
- Suche: Beim Blättern nach rechts durch Film-, Serien- und Sender-Treffer läuft die Reihe jetzt mit, der Auswahlrahmen verschwindet nicht mehr aus dem Bild (passt sich an Bildschirmbreite und Schriftgröße an).

## 1.13.0
- Neues Feiertags-Design „Silvester & Neujahr“ am 31.12. und 1.1.: Feuerwerk, Wunderkerzen, Sterne, eine Stadt-Silhouette und „Happy New Year“ mit der neuen Jahreszahl, in Gold, Pink und Lila.
- Weihnachten läuft dafür vom 1. bis 30. Dezember (am 6. Dezember Nikolaus & Krampus).
- Einstellungen → Feiertags-Designs: auch „Silvester“ fest wählbar.

## 1.12.0
- Neues Feiertags-Design „Nikolaus & Krampus“ am 6. Dezember: Nikolaus mit Mitra und Stab, Krampus mit Hörnern, Kette und Rute, goldene Glocken.
- Kleine Szene im aufgeklappten Menü (zwischen „Synchronisieren“ und den unteren Einträgen): Weihnachtsmann im Schlitten mit Rentieren, Vogelscheuche mit Krähe und Geist zu Halloween, Osterhase mit Eier-Rucksack, Nikolaus und Krampus.
- Einstellungen → Feiertags-Designs: auch „Nikolaus“ fest wählbar.

## 1.11.0
- Feiertags-Designs mit Deko in den freien Flächen: Weihnachten mit Christbaumkugeln, Weihnachtsmann, Rentieren, Bäumen und Geschenken; Halloween mit Kürbissen, Geistern und Fledermäusen; Ostern mit bunten Eiern, Osterhasen und Gras. Die Deko sitzt neben der Uhr in der Info-Leiste, als Girlande über der Zeitleiste und – wenn Platz ist – unter dem letzten Sender.
- Einstellungen → Feiertags-Designs: neben „Automatisch“ und „Aus“ lassen sich Halloween, Weihnachten und Ostern auch fest auswählen (zum Ansehen).
- Die Akzentfarbe „Schwarz-Weiß“ ist wieder entfernt.

## 1.10.2
- Weihnachts-Design schon ab 1. Dezember (bis 1. Jänner).

## 1.10.1
- „Grau“ und „Schwarz-Weiß“ sind jetzt Akzentfarben (Verlauf aus zwei Farben wie bei „HomeTV“) statt eigener Modi – kombinierbar mit Hell, Dunkel und Glas.

## 1.10.0
- Feiertags-Designs: HomeTV stellt sich zu Halloween (28.10.–1.11., Orange/Lila), Weihnachten (1.12.–1.1., Rot/Grün mit etwas Schnee) und Ostern (Karwoche bis Ostermontag, Pastell) von selbst auf ein passendes Design um – danach wieder auf dein eigenes.
- In den Einstellungen unter „Feiertags-Designs“ abschaltbar (Standard: Automatisch).

## 1.9.0
- Zwei neue Designs in den Einstellungen: „Grau“ (neutrales Grau/Schwarz ohne Farbstich) und „Schwarz-Weiß“ (reines Schwarz, Auswahl in Weiß mit schwarzer Schrift – die Akzentfarbe wird dabei nicht verwendet).
- Neue Schriftgröße „Riesig“ (eine Stufe über „Sehr groß“).

## 1.8.8
- EPG-Zeitleiste: zeigt immer mindestens die letzten 15 Minuten (z. B. um 22:32 ab 22:00), die laufende Sendung wird also nicht mehr am linken Rand abgeschnitten. Sehr kurze Sendungen erscheinen als schmaler Block ohne abgeschnittene Buchstaben.

## 1.8.7
- Live-TV: Der Abstand zwischen Menüleiste und Gruppenliste ist jetzt genauso groß wie zwischen den anderen Bereichen.

## 1.8.6
- Das Zurückgleiten von der Kanalliste zu den Gruppen läuft etwas langsamer und dadurch ruhiger.

## 1.8.5
- Abfragen und Menüs (z. B. „App wirklich beenden?“) sind jetzt zentriert und symmetrisch; das Ein/Aus-Zeichen, das manche TVs nicht darstellen konnten, ist entfernt.

## 1.8.4
- Übergänge ruckeln nicht mehr: Beim Ein- und Ausklappen der Gruppen ändert sich das Layout nur einmal, gleiten tun die Bereiche danach per Grafikchip (statt die ganze Liste in jedem Bild neu zu berechnen).
- Die Beenden-Abfrage hat zusätzlich „Neu starten“: lädt HomeTV frisch vom Add-on (praktisch nach einem Update).

## 1.8.3
- Zurück-Taste geht jetzt immer genau eine Ebene zurück: Kanalliste → Gruppen → Menüleiste (bei Filmen/Serien: Titel → Kategorien → Menüleiste, Einstellungen → Menüleiste). Erst in der Menüleiste fragt die App „App wirklich beenden?“ – das bisherige „Nochmal Zurück zum Beenden“ entfällt.

## 1.8.2
- Flüssigere Übergänge: Die Gruppenliste gleitet beim Wechsel in die Kanalliste weich weg und kommt mit ← weich zurück. Live-TV, Filme, Serien, Suche und Einstellungen blenden beim Umschalten sanft ein, ebenso die Kanäle einer neu gewählten Gruppe (z. B. Favoriten).

## 1.8.1
- Filme und Serien: ◀ ▶ spult feiner – einzelne Tipper springen 5, dann 10, dann 15 Sekunden; gedrückt halten beschleunigt bis auf 1-Minuten-Schritte. Die Knöpfe „30 s“ unten bleiben bei 30 Sekunden.

## 1.8.0
- Live-TV im Stil von TiviMate: Sobald du in der Kanalliste bist, klappt die Gruppenliste ein und neben den Kanälen erscheint das Programm als Zeitleiste (2 Stunden, mit Uhrzeiten oben und einer Linie für „jetzt“).
- ◀ ▶ blättert im Programm in halben Stunden vor und zurück (bis 10 Stunden voraus); oben in der Info-Leiste steht die markierte Sendung mit Beschreibung. ◀ am Anfang führt zurück zu den Gruppen.
- OK lang auf einem Sender öffnet ein Menü: Abspielen, zu Favoriten hinzufügen bzw. aus Favoriten entfernen und – in den Favoriten – Verschieben. Der Favoriten-Knopf rechts in der Zeile entfällt dafür (ohne EPG bleibt er wie bisher).
- Home-Assistant-Panel: Bei M3U-Playlists ist die EPG-Adresse als optional beschriftet.

## 1.7.0
- Programminfos (EPG): Die Kanalliste zeigt die laufende Sendung mit Fortschrittsbalken, die Info-Leiste die Sendung mit Uhrzeit, Beschreibung und was danach kommt, ebenso die Einblendung im Vollbild.
- Das Add-on lädt das EPG (bei Xtream automatisch vom Anbieter, sonst die eingetragene XMLTV-Adresse) alle 6 Stunden, behält nur die nächsten 36 Stunden und schickt den TVs nur die Sender, die gerade angezeigt werden. Beim allerersten Laden steht kurz „Programm wird geladen …“.

## 1.6.0
- Android/Fire TV: Filme und Serien laufen jetzt im eingebauten Player der App (ExoPlayer, wie bei TiviMate). Dolby-Ton (AC3/EAC3) und HEVC spielt der Fire TV damit direkt ab – ohne Umwandlung in Home Assistant, Bild und Ton bleiben auch beim Spulen synchron. Kann der TV einen Titel trotzdem nicht abspielen, springt die App automatisch auf den bisherigen Weg mit Ton-Umwandlung zurück.
- Dafür ist die neue Android-App 1.0.7 nötig: im HomeTV-Panel bei „Android / Fire TV“ neu installieren. Ältere App-Versionen spielen weiter wie bisher.

## 1.5.4
- Filme und Serien mit umgewandeltem Ton: Nach dem Spulen lief der Ton weiterhin knapp hinter dem Bild. Der Player wird beim Spulen jetzt komplett neu gestartet statt nur die Quelle zu tauschen.

## 1.5.3
- Filme und Serien mit umgewandeltem Ton: Nach dem Vor- oder Zurückspulen lief der Ton dem Bild hinterher. Jedes Spulen startet die Umwandlung jetzt an der neuen Stelle neu (kurze Ladepause), dadurch bleiben Bild und Ton synchron.

## 1.5.2
- Filme und Serien mit umgewandeltem Ton: Der Ton lief bei manchen Titeln dem Bild hinterher. Lücken und ein verspäteter Tonbeginn in der Quelle werden jetzt mit Stille aufgefüllt, so bleiben Bild und Ton gleichauf.

## 1.5.1
- Filme und Serien mit umgewandeltem Ton: Bei manchen Titeln kam nach dem Umschalten zwar Ton, aber kein Bild mehr (z. B. HEVC/H.265-Videos). Das Bild bleibt jetzt unverändert und wird wie vorher vom TV selbst abgespielt, nur der Ton wird umgewandelt.

## 1.5.0
- Filme und Serien: Wenn der TV Bild, aber keinen Ton hat (z. B. AC3/EAC3/DTS-Ton), wandelt das Add-on den Ton jetzt automatisch in AAC um – wie bisher schon bei Live-TV. Vor- und Zurückspulen funktioniert weiter; springt man über den schon umgewandelten Teil hinaus, startet die Umwandlung ab der neuen Stelle (kurze Ladepause).

## 1.4.0
- Serien: zwei neue Kategorien.
  - „Neue Folgen“: Serien, die du schaust, als Favorit hast oder dir gemerkt hast, und bei denen der Anbieter seit deinem letzten Anschauen etwas geändert hat (neue Folgen).
  - „Neue Serien“: Serien, die in den letzten 14 Tagen dazugekommen sind. Das Add-on merkt sich dafür, welche Serien es schon kennt – gezählt wird ab dem ersten Abruf nach dem Update.

## 1.3.0
- Neue Einstellung „Beim Start“: „Letzten Sender starten“ spielt beim Öffnen der App den zuletzt gesehenen Sender gleich im Vollbild – auch wenn er zuletzt auf einem anderen TV lief. Nur wenn zuletzt Live-TV lief (nicht bei Filmen, Serien oder Einstellungen). Standard: „Senderliste zeigen“ wie bisher.

## 1.2.1
- Einstellungen: Die Zeile „Ohne Server · Demo-Playlist laden“ ist entfernt.

## 1.2.0
- Neue Einstellung „Merkliste · nach dem Anschauen“: „Manuell entfernen“ (wie bisher) oder „Automatisch entfernen“. Automatisch verschwindet ein Film von der Merkliste, sobald er fertig geschaut ist, eine Serie nach der letzten Folge. Die Einstellung gilt pro Gerät.

## 1.1.1
- Serien: Die Folgenliste misst jetzt, wie viele Folgen wirklich auf den Bildschirm passen. Die letzte Folge einer Staffel wird nicht mehr abgeschnitten, auch bei größerer Schrift.
- Einstellungen: Bei großer Schrift lässt sich die Seite jetzt scrollen; die gewählte Zeile bleibt beim Navigieren immer sichtbar.

## 1.1.0
- Serien-Autoplay: Kurz vor Ende einer Folge erscheint „Nächste Folge in … s“ – OK startet sofort, Zurück bricht ab, sonst läuft die nächste Folge von selbst an. Klappt jetzt auch, wenn die Folge über „Weiterschauen“ gestartet wurde. Abschaltbar unter Einstellungen → Serien.

## 1.0.2
- Hisense: Die App-Kachel bekommt das HomeTV-Icon unter neuer Adresse, weil der TV das alte Bild zwischengespeichert hatte. Im Panel einmal „HomeTV installieren“.

## 1.0.1
- Konfiguration mit verständlichen Feldern (Deutsch/Englisch): „IP-Adresse von Home Assistant“ und „Name des Servers“.
- Panel zeigt einen Hinweis, wenn die HA-IP nicht erkannt wurde, und die verwendete Adresse oben in der Statuszeile.
- Keine fest eingebaute IP mehr in den Apps: Sie finden HA über homeassistant.local bzw. die Adresse, von der sie geladen wurden; „Manuell verbinden“ ist leer mit Beispiel.

## 1.0.0
- Alles heißt jetzt HomeTV: Add-on (`hometv`), Android-/Fire-TV-App (`at.hometv.app`), Samsung- und Hisense-App. Beim ersten Start übernimmt das Add-on Playlists, Geräte, Favoriten, Fortschritt, Hisense-Kopplungen und die ADB-Freigaben der vorherigen Installation.
- Die Apps auf den Geräten einmal neu installieren (Panel) und neu koppeln.

## 0.10.0
- Neuer Name und neues App-Icon auf allen Geräten (TV-Oberfläche, Panel, Android/Fire TV, Samsung, Hisense). Die Hisense- und Android-App zeigen Name und Icon nach „Neu installieren“ im Panel.

## 0.9.2
- Samsung TV (Tizen): Panel → „Samsung TV (Tizen)“ → HomeTV.wgt herunterladen und einmalig mit Apps2Samsung vom PC installieren. Die App lädt ihre Oberfläche vom Add-on und folgt damit jedem Update ohne Neuinstallation.

## 0.9.1
- Live TV im Vollbild: Sender als Favorit setzen oder entfernen – → und OK auf „☆ Favorit“ in der Infoleiste, OK lang halten, Rot bzw. ☰ am Fire TV, oder am iPad den Knopf antippen.

## 0.9.0
- Favoriten sortieren: in der Gruppe „Favoriten“ auf einem Sender → und OK (oder ☰) → „Verschieben“, dann mit ▲▼ an die gewünschte Stelle, OK = fertig. Am iPad/Handy mit den Knöpfen ▲ ▼ ✓ in der Zeile. Die Reihenfolge gleicht sich über Home Assistant auf alle Geräte ab.

## 0.8.9
- Live TV startet in den Favoriten, sobald es welche gibt (sonst „Alle Kanäle“). Beim Neuladen der Playlists bleibt die gerade gewählte Gruppe.

## 0.8.8
- Einstellungen → Software → „Nach Update suchen“: lädt eine neue Version vom Add-on; auf Android/Fire TV wird eine neue App-Version auf Wunsch direkt über Home Assistant installiert.
- Seitenleiste: „App beenden“ über dem Zahnrad (nicht im Browser/iPad, dort kann sich eine Seite nicht selbst schließen).

## 0.8.7
- Panel: alle Bereiche lassen sich über ihren Titel auf- und zuklappen (merkt sich der Browser). Die Installer für Hisense und Android starten zugeklappt; Geräte und Playlists zeigen ihre Anzahl.

## 0.8.6
- Serien: OK auf einer Staffel öffnet ein Menü – ganze Staffel gesehen / ungesehen, „Staffel 1 bis X gesehen“. Bei einer Folge (→ dann OK, oder ☰/Rot): „Diese Folge gesehen“ oder „Bis hier alles gesehen“.
- iPad/iPhone/Browser: HomeTV läuft direkt unter http://<HA-IP>:8765 (Safari → Teilen → „Zum Home-Bildschirm“ für eine eigene App-Kachel). Live-Sender laufen dort jetzt auch (HLS statt MPEG-TS).

## 0.8.5
- Panel → Geräte: Playlist-Zuordnung ist gesperrt, bis man „Playlists bearbeiten“ tippt (kein versehentliches Umschalten mehr).

## 0.8.4
- Android/Fire TV: Vorschaufenster zeigt jetzt das Bild (war schwarz mit Ton).

## 0.8.3
- TVs, die HomeTV vom Add-on laden (Hisense, Android, Fire TV), laden nach einem Add-on-Update von selbst neu – sobald gerade nichts im Vollbild läuft. Die Version unten in den Einstellungen entspricht jetzt der Add-on-Version.

## 0.8.2
- Android/Fire TV: Live-Sender laufen als HLS (m3u8) statt MPEG-TS, das die Android-WebView nicht abspielen kann.
- Kann ein Gerät einen Stream gar nicht abspielen, verpackt ihn das Add-on einmal neu (Bild unverändert, Ton AAC), bevor eine Fehlermeldung kommt.

## 0.8.1
- Panel: IP-Felder zeigen am iPhone eine Tastatur mit Punkt (vorher nur Komma); ein Komma wird ohnehin als Punkt gelesen.

## 0.8.0
- Android TV / Fire TV / Android: neue App (ab Fire OS 5), wird im Panel per IP über ADB installiert, aktualisiert und gestartet. Die App lädt ihre Oberfläche vom Add-on, kennt die HA-Adresse automatisch und koppelt sich wie gewohnt per Code.
- Fire-TV-Fernbedienung: Zurück funktioniert, Menü-Taste (☰) = Favorit.
- APK zum manuellen Laden: http://<HA-IP>:8765/hometv.apk (z. B. mit der App „Downloader“).

## 0.7.0
- Hisense/VIDAA direkt aus Home Assistant: im Panel TV-IP eintragen, PIN vom TV bestätigen – das Add-on installiert HomeTV ins Home-Menü. Kein PC, kein Sidee, kein DNS-Umstellen mehr. Kopplungen bleiben gespeichert, neu installieren mit einem Klick.
- Alter DNS-Installer (Ports 53/80/443, Option dns_upstream) entfernt.

## 0.6.0
- Panel → Playlists → **Gruppen**: Live-TV-Gruppen sowie Film- und Serien-Kategorien des Anbieters für alle TVs ausblenden (mit Suche und „alle an/aus“). Das Add-on filtert die Listen, bevor sie an die TVs gehen.

## 0.5.9
- Ton-Umwandlung: Sender, die am TV ohne Ton laufen (Dolby AC3/EAC3, oft FHD/RAW), wandelt das Add-on mit ffmpeg in AAC um – das Bild bleibt unverändert. Startet automatisch, wenn der TV kein Ton dekodiert; im Vollbild schaltet ▶▶ von Hand um.
- Einstellungen → Schriftgröße: Normal, Groß (neuer Standard), Sehr groß.
- Live-TV-Gruppen ausblenden: in der Gruppenliste Rot oder OK lang drücken. Einblenden unter Einstellungen → Ausgeblendete Gruppen.
- web/build-addon.sh: Build ohne npm-Pakete (tsc + bun), hls.js weiter vom CDN.

## 0.5.8
- Player: Nach dem Wechsel auf den TV-Player blieb der Ton stumm – jetzt wird nur noch stummgeschaltet, wenn der TV Autoplay mit Ton wirklich blockiert.

## 0.5.7
- Player: Kann hls.js einen Sender nicht verarbeiten (z. B. fragParsingError bei HEVC oder AC3), spielt die App ihn automatisch über den eingebauten Player des TVs ab.

## 0.5.6
- Hisense-Installer: Logo wird während der Installation auch über img.vidaahub.com ausgeliefert (wie bei allen TV-Apps), neue Varianten für V1 und V2, Anzeige der Firmware-Version.

## 0.5.5
- Hisense-Installer: „V2 automatisch probieren“ – installiert im App-Format des TVs und prüft nach jeder Variante die App-Liste.

## 0.5.4
- Hisense-Installer: V2-Installation mit App-Infos als Objekt oder Text, App-Liste wartet auf die echte Antwort des TVs.

## 0.5.3
- Hisense-Installationsseite: Installation über die neuere VIDAA-Funktion (V2) und Anzeige der installierten Apps.

## 0.5.2
- Hisense-Installationsseite zeigt die genaue Antwort des TVs und die verfügbaren VIDAA-Funktionen (Fehlersuche).

## 0.5.1
- Hisense-Installer funktioniert auch, wenn Port 443 belegt ist (z. B. Tailscale Funnel): Installationsseite auf einem anderen Port, das Panel zeigt die genaue Adresse.

## 0.5.0
- Hisense-Installer im Add-on: HomeTV als eigene App auf VIDAA installieren, ohne fremde Server (Installationsmodus im Panel, 30 Minuten).

## 0.4.4
- Tastentest in den Einstellungen der App.

## 0.4.3
- Schneller Start auch bei großen Playlists: Zwischenspeicher im Add-on und am TV, Filme/Folgen aus der Live-Liste gefiltert.

## 0.4.2
- Bedienung im TV-Browser: Zurück verlässt die App nicht mehr, Mauszeiger-Modus mit Zurück-Button.

## 0.4.1
- Playlist-Adressen und Benutzernamen werden im Panel nur noch beim Bearbeiten angezeigt.

## 0.4.0
- Film-Player mit Zeitleiste und Buttons, Spulen 30 s (halten = schneller), globale Suche, Favorit- und Gesehen-Buttons.

## 0.3.x
- Filme und Serien, Weiterschauen, Favoriten, Merkliste, Sync zwischen allen TVs, Logo und HomeTV-Farben.
