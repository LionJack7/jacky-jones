# JACKY JONES – Anforderungs-Checkliste (Abschluss)

Nachweis-Screenshots liegen in `/home/user/nachweise/`.

| Nr | Anforderung | Status | Nachweis |
|---|---|---|---|
| A1 | Canvas + reines JS (ES-Module), kein Framework/Build | ✅ | index.html lädt `js/game.js` als `type=module`; keine package.json, keine Abhängigkeiten |
| A2 | Struktur index.html, js/(game,map,player,enemies,boss,ui,audio,input), assets/ leer | ✅ | `ls` – zusätzlich effects/sprites/font/utils; assets enthält nur .gitkeep |
| A3 | Läuft als statische Seite | ✅ | Getestet mit `python3 -m http.server`, 0 HTTP-Fehler (auch kein favicon-404) |
| A4 | Grafiken prozedural in Offscreen-Canvases | ✅ | `JJ.listSprites()` → alle Quelle `code`; Screenshot boris_sheet / char.png |
| A5 | PNG-Override mit Fallback | ✅ | Test: assets/lamp.png (magenta) + PNG_OVERRIDES=['lamp'] → `lamp 10x34 (png)`, Screenshot png_lamp.png; danach zurückgesetzt |
| A6 | Pixel-perfect, 60 FPS, 16px, Kamera folgt, nah | ✅ | `image-rendering: pixelated`, ganzzahliger Zoom; gemessen 60–61 FPS; Sicht ≈13 Kacheln hoch |
| A7 | Texte Deutsch | ✅ | Alle Menüs/HUD/Dialoge auf Deutsch (Screenshots) |
| A8 | Nacht, Nebel, kaum Licht | ✅ | loc_forest.png, loc_erdbau.png (Nebel am Erdbau) |
| A9 | Lichtsystem: Lichtkegel, flackernde Laternen, Fenster, rote Augen, Glühwürmchen/Funken | ✅ | walk1.png, crows.png (rote Augen), boss_dead.png; Flackern in `lightIntensity()` |
| A10 | Gras, Wege, rote Dächer, Gärten, Hecken, Zäune, Bäume wackeln | ✅ | title.png, walk1.png; Baumkrone versetzt in `drawObject()` |
| A11 | Gelbes Ortsschild + echte Straßennamen | ✅ | intro2.png (Ortsschild), Schilder Schmerzker Ring, Brunnenstraße, Mielitzweg, Am Zingel, Altes Dorf, Schmerzker Feldweg, Sterntalerweg, B 102, Pension Sumpf; HUD zeigt aktuelle Straße |
| A12 | Wohngebiet + Schmerzker Ring, Deans Haus (Nr. 156) hervorgehoben | ✅ | intro2.png: Licht in allen Fenstern, Türlampe, Hausnummer 156 |
| A13 | Brunnenstraße, Mielitzweg schräg zu Am Zingel | ✅ | loc_zingel_n.png, Mini-Map |
| A14 | Altes Dorf, Höfe, Dorfkirche, Pension Sumpf | ✅ | church.png (Feldsteinkirche mit Friedhof, Kopfsteinpflaster, Schild Pension Sumpf) |
| A15 | Am Zingel, Kiefernwald, Erdbau mit Haufen/Kies/Baggern im Nebel, Felder | ✅ | loc_erdbau.png, loc_forest.png |
| A16 | Riesiger gepflügter Acker zwischen Am Zingel/Feldweg/Sterntalerweg | ✅ | Mini-Map (größte Fläche), loc_sterntaler.png (Furchen) |
| A17 | Waldstück SW-Ecke | ✅ | ZONES.forestSW, Mini-Map unten links |
| A18 | Sterntalerweg, Wiese, B102 mit Laternen + Kurve | ✅ | b102.png |
| A19 | 120×200 Kacheln, Rand mit Bäumen | ✅ | MAP_W=120, MAP_H=200; Baumreihe + Kollision am Rand |
| A20 | Dean/Boris/Max nach Foto | ✅ | char.png / m_char.png |
| A21 | Stehen, laufen (4 Richtungen), schlagen, getroffen, K.O. | ✅ | boris_sheet (11 Spalten × 4 Richtungen); gameover.png zeigt K.O.-Pose |
| A22 | Jacky: groß, Rauch, glühende Augen, Mantel | ✅ | boss.png, boss_r4.png |
| A23 | Jacky jede Runde stärker + neue Angriffe | ✅ | Leben 260+140/Runde; beobachtete Zustände R3/R4: throwWind, dashWind, dash, summon |
| A24 | Boss-Lebensbalken oben | ✅ | boss.png |
| A25 | 3 Gegnertypen | ✅ | combat.png, crows.png (Krähen starten im Wald) |
| A26 | Hexe Ost: Heilung/Schild/Boost, gern Am Zingel | ✅ | witch_east.png; Test-Ausgabe `blessing {kind:'heal'}` |
| A27 | Hexe West: Warnung+Sound, Fluch (vertauscht/langsam/Gegner) | ✅ | ww_grid.png; Test-Ausgaben curse slow / reverse |
| A28 | Startbildschirm im Nebel | ✅ | title.png |
| A29 | Geräteauswahl PC/HANDY | ✅ | device.png |
| A30 | Charakterauswahl mit Text, ohne Gameplay-Einfluss | ✅ | char.png; Hero nutzt nur id für Aussehen |
| A31 | Rauchszene, Verschwimmen, Verwandlung | ✅ | intro2.png, intro3.png (Blur), jackyWorld 0→1 |
| A32 | Begleiter folgen + kämpfen, K.O. → zuhause wieder auf | ✅ | boss_r4.png (Begleiter schlagen Jacky); `buildRoundEnd()` belebt K.O.-Figuren |
| A33 | Route gegen Uhrzeigersinn, Boss am Feldweg, gesperrt bis besiegt | ✅ | ROUTE (21 Checkpoints), Absperrung + Arena-Ring; boss_dead.png → Weg frei |
| A34 | Pfeile/Leuchten + Mini-Map | ✅ | walk1.png (Boden-Pfeile + Kompass), Mini-Map oben rechts |
| A35 | Zuhause mehr rauchen → nächste Runde | ✅ | roundend_smoke.png; Test: round 1→2, high 10→25 |
| A36 | Schwieriger + High-Level + Effekte gedeckelt | ✅ | high55.png, high100.png (noch spielbar); Spawn-Cap/Gegnerwerte skaliert |
| A37 | Game Over bei eigenem K.O. | ✅ | gameover.png |
| A38 | Punkte: Runden, Gegner, Jackys, Zeit | ✅ | totalScore(); Stats auf gameover.png |
| A39 | Name → Top 10 localStorage, im Menü abrufbar | ✅ | localStorage-Ausgabe `[{name:'TESTER',...}]`, gameover_list.png, Menü → HIGHSCORES |
| A40 | PC-Steuerung | ✅ | Tests mit WASD, Leertaste, ESC (paused true/false) |
| A41 | Handy: Drehen-Hinweis, Joystick, Schlag, Pause, adaptiv | ✅ | m_portrait.png, m_play_joy.png (Joystick bewegt: y 978→866), Schlag-State attack, Pause true; m_small.png (667×375) |
| A42 | Web-Audio-Musik + Sounds + Ton-Knopf | ✅ | AudioContext `running`, Modi menu/game/boss/scene; Ton-Knopf in Menü/Pause/HUD + Taste M |
| A43 | HUD: Leben ×3, High, Runde, Punkte, Mini-Map | ✅ | walk1.png |
| A44 | Keine Konsolenfehler | ✅ | Alle Testläufe (Desktop 1280×720, iPhone-Querformat, Hochformat, 667×375): 0 Errors/Warnings, 0 pageerror, 0 HTTP≥400 |
| A45 | Code kommentiert | ✅ | Jede Datei mit Kopfkommentar + Abschnitts-/Funktionskommentare (Deutsch) |
| A46 | Kein Absturz bei Resize/Drehen | ✅ | Viewport-Wechsel quer→hoch→quer→klein ohne Fehler |
