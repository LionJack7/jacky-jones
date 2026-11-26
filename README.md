# JACKY JONES

Ein düsteres 2D-Pixel-Browsergame in Schmerzke (Brandenburg an der Havel).
Reines HTML5-Canvas + JavaScript (ES-Module), **kein Framework, kein Build-Schritt**.

## Starten
ES-Module brauchen einen Webserver (Doppelklick auf `index.html` reicht nicht):

```bash
python3 -m http.server 8000
```

Dann `http://localhost:8000` öffnen.

**Online stellen (GitHub Pages, kostenlos, dauerhaft):**
1. Auf github.com ein neues, öffentliches Repository `jacky-jones` anlegen.
2. Alle Dateien dieses Ordners hochladen (*Add file → Upload files*).
3. *Settings → Pages → Source: Deploy from a branch → main / (root) → Save*.
4. Nach 1–2 Minuten läuft das Spiel unter `https://<dein-name>.github.io/jacky-jones/`.

**Vollbild:** Gespielt wird nur im Vollbild. Vor dem Spiel kommt ein VOLLBILD-Knopf, verlässt man das Vollbild, pausiert das Spiel.
Auf dem iPhone kann Safari keine Webseite ins Vollbild schalten – dort *Teilen → Zum Home-Bildschirm*, dann startet das Spiel als App im Vollbild.

## Steuerung
| | PC | Handy |
|---|---|---|
| Laufen | WASD / Pfeiltasten | Joystick (linke Hälfte, erscheint unter dem Daumen) |
| Schlagen | Leertaste (auch J/K) | großer SCHLAG-Button rechts |
| Pause | ESC / P | Pause-Knopf unter der Mini-Map |
| Ton an/aus | M | Lautsprecher-Knopf |

## Aufbau
```
index.html        Canvas-Elemente, CSS (pixelated), Namensfeld
js/game.js        Hauptschleife, Szenen, Runden, Zwischensequenzen, Rendering
js/map.js         Karte von Schmerzke (Straßen, Häuser, Wald, Acker, Schilder, Laternen)
js/player.js      Dean, Boris, Max: Pixel-Sprites, Steuerung, Begleiter-KI
js/enemies.js     Rauchschatten, Aschekrähen, Stummelmonster, Hexe Ost, Hexe West
js/boss.js        Jacky Jones + Rauchkugeln/Rauchwolken
js/ui.js          Menüs, HUD, Mini-Map, Touch-Steuerung, Highscores
js/audio.js       Musik + Soundeffekte (Web Audio, alles synthetisch)
js/input.js       Tastatur, Maus, Touch/Joystick
js/effects.js     Licht, Nebel, Partikel, Wabern/Vignette
js/sprites.js     Sprite-System mit PNG-Austausch
js/font.js        eigene Pixel-Schriften (5×7 und 3×5)
js/utils.js       Mathe- und Zufallshelfer
assets/           leer – hier kommen eigene PNGs rein
```

## Eigene Grafiken (PNG) einbauen
1. Browser-Konsole öffnen (F12) und `JJ.listSprites()` eingeben → alle Sprite-Namen + Größen.
2. Vorlage herunterladen: `JJ.exportSprite('char_dean')` – das ist die Code-Grafik als PNG.
3. Bearbeiten, gleiche Größe behalten, als `assets/char_dean.png` speichern.
4. In `js/sprites.js` den Namen in `PNG_OVERRIDES` eintragen: `export const PNG_OVERRIDES = ['char_dean'];`

Fehlt eine Datei, wird automatisch die Code-Grafik benutzt.
Figuren-Sheets: Zelle 24×24, Zeilen = unten/oben/links/rechts, Spalten = 0-1 stehen, 2-5 laufen, 6-8 schlagen, 9 getroffen, 10 K.O.

## Debug-Helfer (Konsole)
- `JJ.goto(12)` – springt zum Checkpoint 12 (Bossfight)
- `JJ.god(true)` – unverwundbar
