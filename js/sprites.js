// =============================================================
//  sprites.js – Sprite-System mit PNG-Austausch
//
//  Jede Grafik im Spiel ist ein "Sprite" mit einem Namen.
//  Standardmäßig wird es per Code (prozedural) in einen Offscreen-Canvas gezeichnet.
//
//  EIGENE GRAFIKEN EINBAUEN:
//   1. PNG in den Ordner /assets legen, Dateiname = Sprite-Name + ".png"
//      (z. B. assets/char_dean.png). Gleiche Größe wie das Original!
//   2. Den Namen unten in PNG_OVERRIDES eintragen.
//   Fertig – beim nächsten Laden wird das PNG statt der Code-Grafik verwendet.
//   Fehlt die Datei, wird automatisch die prozedurale Grafik genutzt.
//
//  Tipp: In der Browser-Konsole  JJ.listSprites()  zeigt alle Namen + Größen,
//        JJ.exportSprite('char_dean')  lädt die Code-Grafik als PNG-Vorlage herunter.
// =============================================================
import { makeCanvas } from './utils.js';

/**
 * Liste der Sprites, die durch eine PNG-Datei in /assets ersetzt werden sollen.
 * Nur hier eingetragene Namen werden geladen – so entstehen keine 404-Fehler
 * in der Konsole für Dateien, die es (noch) nicht gibt.
 * Beispiel: export const PNG_OVERRIDES = ['char_dean', 'tree_pine'];
 */
export const PNG_OVERRIDES = [];

const registry = new Map(); // name -> { w, h, draw, img, source }
const flashCache = new Map();

/**
 * Registriert ein Sprite.
 * @param {string} name  eindeutiger Name (= PNG-Dateiname ohne .png)
 * @param {number} w,h   Größe in Pixeln
 * @param {(ctx:CanvasRenderingContext2D,w:number,h:number)=>void} draw  Zeichenfunktion
 */
export function defineSprite(name, w, h, draw) {
  const entry = { w, h, draw, img: null, source: 'code' };
  registry.set(name, entry);
  return entry;
}

/** Zeichnet ein Sprite sofort prozedural (wird beim ersten Zugriff aufgerufen). */
function renderProcedural(entry) {
  const [c, ctx] = makeCanvas(entry.w, entry.h);
  entry.draw(ctx, entry.w, entry.h);
  entry.img = c;
}

/** Liefert das Bild (Canvas oder PNG) eines Sprites. */
export function getSprite(name) {
  const e = registry.get(name);
  if (!e) throw new Error('Unbekanntes Sprite: ' + name);
  if (!e.img) renderProcedural(e);
  return e.img;
}

export function hasSprite(name) { return registry.has(name); }

/**
 * Lädt alle PNG-Overrides. Wird beim Spielstart einmal aufgerufen.
 * Schlägt das Laden fehl, bleibt die Code-Grafik aktiv (Fallback).
 */
export function loadOverrides(basePath = 'assets/') {
  const jobs = PNG_OVERRIDES.filter((n) => registry.has(n) && registry.get(n).source !== 'png').map((name) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const e = registry.get(name);
      e.img = img; e.source = 'png';
      flashCache.delete(name);
      resolve();
    };
    img.onerror = () => resolve(); // Fallback: prozedural
    img.src = basePath + name + '.png';
  }));
  return Promise.all(jobs);
}

/** Weiße Silhouette eines Sprites (für Treffer-Blitz). */
export function getFlash(name, color = '#ffffff') {
  const key = name + color;
  let f = flashCache.get(key);
  if (!f) {
    const src = getSprite(name);
    const [c, ctx] = makeCanvas(src.width, src.height);
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, c.width, c.height);
    flashCache.set(key, c);
    f = c;
  }
  return f;
}

/** Debug-Helfer: alle Sprites auflisten. */
export function listSprites() {
  return [...registry.entries()].map(([n, e]) => `${n}  ${e.w}x${e.h}  (${e.source})`);
}

/** Debug-Helfer: Sprite als PNG herunterladen (Vorlage zum Übermalen). */
export function exportSprite(name) {
  const img = getSprite(name);
  const [c, ctx] = makeCanvas(img.width, img.height);
  ctx.drawImage(img, 0, 0);
  const a = document.createElement('a');
  a.download = name + '.png';
  a.href = c.toDataURL('image/png');
  a.click();
}
