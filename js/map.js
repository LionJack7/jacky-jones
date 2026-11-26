// =============================================================
//  map.js – Die Karte von Schmerzke (Brandenburg an der Havel)
//
//  Nachgebaut nach dem Satellitenbild (Norden = oben), 120 × 200 Kacheln.
//  Alle Koordinaten unten sind KACHEL-Koordinaten (1 Kachel = 16 px).
//
//   ┌──────────── Altes Dorf (Höfe, Dorfkirche, Pension Sumpf) ──────┐
//   │ Felder │ Am  │ Mielitzweg ↘ Brunnenstraße                │ Stern-│ B102
//   │        │Zingel│      ┌── Schmerzker Ring (Schleife) ──┐  │ taler-│
//   │ Erdbau │     │      │   Wohngebiet, Deans Haus        │  │ weg   │
//   │ Wald   │     │      └─────────────────────────────────┘  │       │
//   │ Felder │     │            ACKER (riesig)                  │       │
//   │ Wald   └──── Schmerzker Feldweg ──────(Bossfight)─────────┘    ╱
//   └────────────────────────────────────────────────────────────────┘
//
//  Aufbau:
//   1. Bodenarten (ground) werden in ein Array gemalt (Straßen, Acker, Wald …)
//   2. Objekte (Häuser, Bäume, Hecken, Laternen, Schilder) werden platziert
//   3. Kollision (solid) wird aus den Objekten berechnet
//   4. Boden wird einmalig in große "Chunk"-Canvases vorgerendert (schnell!)
// =============================================================
import { TILE, makeRng, hash2, makeCanvas, px, clamp, distToSegment, mixColor } from './utils.js';
import { defineSprite, getSprite } from './sprites.js';
import { drawText, textWidth, FONT_SMALL, FONT_BIG } from './font.js';

export const MAP_W = 120;
export const MAP_H = 200;

/** Bodenarten */
export const G = {
  GRASS: 0, ROAD: 1, PATH: 2, FIELD: 3, GRAVEL: 4, FOREST: 5, MEADOW: 6,
  YARD: 7, CROP: 8, ROAD_B: 9, CHURCHYARD: 10, COBBLE: 11, DIRT: 12,
};
const G_NAMES = ['grass', 'road', 'path', 'field', 'gravel', 'forest', 'meadow', 'yard', 'crop', 'roadb', 'churchyard', 'cobble', 'dirt'];

/** Farben für die Mini-Map (eine Farbe pro Bodenart) */
const MINI_COLORS = ['#2f4f2a', '#6d6d74', '#9a8460', '#6a4a30', '#8a847c', '#183020', '#35552c', '#3d6a32', '#4a6630', '#5a5a64', '#2a4426', '#77726a', '#5a4430'];

// -------------------------------------------------------------
//  Straßennetz (Mittellinien in Kachel-Koordinaten)
// -------------------------------------------------------------
export const ROADS = [
  { name: 'Altes Dorf', type: G.COBBLE, w: 3, pts: [[0, 6], [20, 10], [42, 16], [77, 23], [103, 25], [117, 26]] },
  { name: 'Am Zingel', type: G.ROAD, w: 3, pts: [[24, 11], [22, 40], [21, 100], [21, 172], [24, 179]] },
  { name: 'Mielitzweg', type: G.ROAD, w: 3, pts: [[22, 30], [36, 37], [50, 44]] },
  { name: 'Brunnenstraße', type: G.ROAD, w: 3, pts: [[50, 44], [90, 44]] },
  { name: 'Schmerzker Ring', type: G.ROAD, w: 3, pts: [[38, 52], [90, 52], [90, 96], [38, 96], [38, 52]] },
  { name: 'Schmerzker Ring', type: G.ROAD, w: 3, pts: [[90, 44], [90, 52]] },
  { name: 'Schmerzker Ring', type: G.ROAD, w: 3, pts: [[90, 44], [90, 24]] },
  { name: 'Schmerzker Ring', type: G.ROAD, w: 3, pts: [[56, 44], [56, 96]] },
  { name: 'Schmerzker Ring', type: G.ROAD, w: 3, pts: [[38, 68], [90, 68]] },
  { name: 'Schmerzker Ring', type: G.ROAD, w: 3, pts: [[38, 82], [103, 82]] },
  { name: 'Fußweg', type: G.PATH, w: 2, pts: [[71, 53], [72, 67], [74, 81], [76, 95]] },
  { name: 'Schmerzker Feldweg', type: G.PATH, w: 3, pts: [[24, 179], [45, 182], [64, 186], [85, 189], [103, 192]] },
  { name: 'Sterntalerweg', type: G.ROAD, w: 3, pts: [[103, 25], [103, 195]] },
  { name: 'B102', type: G.ROAD_B, w: 4, pts: [[114, 0], [114, 150], [113, 170], [110, 186], [107, 199]] },
];

/**
 * Die Runde (gegen den Uhrzeigersinn). Jeder Punkt ist ein Checkpoint.
 * boss:true = hier erscheint Jacky Jones.
 */
export const ROUTE = [
  { x: 56.5, y: 60.5, label: 'Deans Haus' },
  { x: 56.5, y: 52.5 },
  { x: 56.5, y: 44.5 },
  { x: 50.5, y: 44.5 },
  { x: 36.5, y: 37.5 },
  { x: 22.5, y: 30.5 },
  { x: 22, y: 60 },
  { x: 21.5, y: 88 },
  { x: 21.5, y: 124 },
  { x: 21.5, y: 168 },
  { x: 24.5, y: 179.5 },
  { x: 45, y: 182.5 },
  { x: 64.5, y: 186.5, boss: true, label: 'Jacky Jones' },
  { x: 85, y: 189.5 },
  { x: 103.5, y: 191.5 },
  { x: 103.5, y: 150 },
  { x: 103.5, y: 110 },
  { x: 103.5, y: 82.5 },
  { x: 90.5, y: 82.5 },
  { x: 56.5, y: 82.5 },
  { x: 56.5, y: 62, home: true, label: 'Deans Haus' },
];

/** Größere Gebiete (für Krähen, rote Augen, Hexe Ost …) */
export const ZONES = {
  forestWest: { x0: 2, y0: 102, x1: 19, y1: 145 },
  forestSW: { x0: 2, y0: 172, x1: 19, y1: 197 },
  erdbau: { x0: 3, y0: 74, x1: 18, y1: 101 },
  acker: { x0: 24, y0: 102, x1: 100, y1: 176 },
  church: { x0: 57, y0: 2, x1: 77, y1: 19 },
};

// =============================================================
//  Boden-Kacheln (je 4 Varianten nebeneinander = 64×16 Sprite)
// =============================================================
function speckle(ctx, rng, colors, n, w = 16, h = 16) {
  for (let i = 0; i < n; i++) px(ctx, rng.int(0, w - 1), rng.int(0, h - 1), 1, 1, rng.pick(colors));
}

const TILE_DRAW = {
  grass(ctx, r) {
    px(ctx, 0, 0, 16, 16, '#466f37');
    speckle(ctx, r, ['#3d6431', '#507b3f', '#3a5f2f'], 40);
    for (let i = 0; i < 4; i++) { const x = r.int(0, 15), y = r.int(1, 15); px(ctx, x, y - 1, 1, 2, '#5b8a46'); }
  },
  road(ctx, r) {
    px(ctx, 0, 0, 16, 16, '#4a4c54');
    speckle(ctx, r, ['#54565e', '#43454c', '#3e4047', '#5a5c63'], 45);
    if (r() < 0.25) px(ctx, r.int(2, 12), r.int(2, 12), r.int(2, 4), 1, '#3a3c42'); // Riss
  },
  path(ctx, r) {
    px(ctx, 0, 0, 16, 16, '#9a845d');
    speckle(ctx, r, ['#8a7550', '#ab9469', '#7f6b49', '#b09a70'], 50);
    for (let i = 0; i < 3; i++) px(ctx, r.int(0, 14), r.int(0, 14), 2, 1, '#6f5d40');
  },
  field(ctx, r) {
    // gepflügter Acker: Furchen (horizontale Rillen)
    px(ctx, 0, 0, 16, 16, '#6a4a30');
    for (let y = 0; y < 16; y += 4) {
      px(ctx, 0, y, 16, 1, '#53391f');
      px(ctx, 0, y + 1, 16, 1, '#5d4128');
      px(ctx, 0, y + 3, 16, 1, '#7a5739');
    }
    speckle(ctx, r, ['#4a3220', '#80603f', '#5b3f27'], 25);
  },
  gravel(ctx, r) {
    px(ctx, 0, 0, 16, 16, '#837d76');
    speckle(ctx, r, ['#958f87', '#6f6a64', '#a39d94', '#5f5a55'], 90);
  },
  forest(ctx, r) {
    px(ctx, 0, 0, 16, 16, '#2b3f26');
    speckle(ctx, r, ['#243620', '#3a3022', '#33482c', '#4a3c26'], 55);
    for (let i = 0; i < 3; i++) px(ctx, r.int(0, 13), r.int(0, 15), 3, 1, '#5a4528'); // Nadeln
  },
  meadow(ctx, r) {
    px(ctx, 0, 0, 16, 16, '#4a7239');
    speckle(ctx, r, ['#42672f', '#55803f', '#3c5e2c'], 40);
    for (let i = 0; i < 6; i++) { const x = r.int(0, 15), y = r.int(2, 15); px(ctx, x, y - 2, 1, 3, '#5e8c46'); }
    if (r() < 0.7) px(ctx, r.int(1, 14), r.int(1, 14), 1, 1, r.pick(['#e8e0d0', '#e8d24a', '#b08ad0']));
  },
  yard(ctx, r, v) {
    // gemähter Rasen mit Streifen
    px(ctx, 0, 0, 16, 16, v % 2 ? '#4f8240' : '#4b7c3c');
    speckle(ctx, r, ['#45743a', '#579046'], 20);
  },
  crop(ctx, r) {
    px(ctx, 0, 0, 16, 16, '#5b4630');
    for (let y = 1; y < 16; y += 4) {
      for (let x = 0; x < 16; x += 2) px(ctx, x, y - (r() < 0.5 ? 1 : 0), 1, 2, r.pick(['#5d7a34', '#6c8a3c', '#4e6a2c']));
    }
  },
  roadb(ctx, r) {
    px(ctx, 0, 0, 16, 16, '#3f4148');
    speckle(ctx, r, ['#474951', '#383a40', '#4c4e55'], 45);
  },
  churchyard(ctx, r) {
    px(ctx, 0, 0, 16, 16, '#38582f');
    speckle(ctx, r, ['#314e29', '#406536', '#2c4625'], 45);
  },
  cobble(ctx, r) {
    // Kopfsteinpflaster (Altes Dorf)
    px(ctx, 0, 0, 16, 16, '#4f4b47');
    for (let y = 0; y < 16; y += 4) {
      const off = (y / 4) % 2 ? 2 : 0;
      for (let x = -2; x < 16; x += 4) {
        px(ctx, x + off, y, 3, 3, r.pick(['#6d6862', '#77716a', '#645f59', '#7f7972']));
        px(ctx, x + off, y, 3, 1, '#87817a');
      }
    }
  },
  dirt(ctx, r) {
    px(ctx, 0, 0, 16, 16, '#5e4a33');
    speckle(ctx, r, ['#6a553b', '#52412c', '#75603f'], 50);
  },
};

// Kachel-Sprites registrieren: tile_grass, tile_road, …
G_NAMES.forEach((n) => {
  defineSprite('tile_' + n, 64, 16, (ctx) => {
    for (let v = 0; v < 4; v++) {
      ctx.save(); ctx.translate(v * 16, 0);
      TILE_DRAW[n](ctx, makeRng(n.length * 1000 + v * 77 + 3), v);
      ctx.restore();
    }
  });
});

// =============================================================
//  Objekt-Sprites (Bäume, Hecken, Laternen, Schilder, …)
// =============================================================
function blob(ctx, cx, cy, rx, ry, color) {
  ctx.fillStyle = color;
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.01))));
    ctx.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1);
  }
}

// --- Kiefer (3 Varianten) ---
for (let v = 0; v < 3; v++) {
  defineSprite('tree_pine_' + v, 24, 44, (ctx) => {
    const r = makeRng(100 + v);
    // Stamm (Kiefern sind oben rötlich)
    px(ctx, 10, 20, 4, 24, '#4a3122');
    px(ctx, 11, 20, 2, 22, '#7a4a2e');
    px(ctx, 11, 20, 1, 10, '#9a5c36');
    px(ctx, 8, 42, 8, 2, '#2e2016');
    // Krone: mehrere dunkle Büschel
    const cols = ['#1c3322', '#23402a', '#2e5233', '#3a6640'];
    const clumps = [[12, 9, 9, 7], [7, 15, 5, 4], [17, 14, 6, 4], [12, 4, 6, 4], [12, 18, 7, 4]];
    clumps.forEach(([cx, cy, rx, ry], i) => {
      const jx = r.int(-1, 1), jy = r.int(-1, 1);
      blob(ctx, cx + jx, cy + jy + 1, rx, ry, cols[0]);
      blob(ctx, cx + jx, cy + jy, rx - 1, ry - 1, cols[1]);
      blob(ctx, cx + jx - 1, cy + jy - 1, Math.max(1, rx - 3), Math.max(1, ry - 2), cols[2]);
      if (i < 3) px(ctx, cx + jx - 2, cy + jy - 2, 2, 1, cols[3]);
    });
  });
}
// --- Laubbaum (2 Varianten) ---
for (let v = 0; v < 2; v++) {
  defineSprite('tree_oak_' + v, 32, 40, (ctx) => {
    const r = makeRng(200 + v);
    px(ctx, 13, 24, 6, 16, '#4a3424');
    px(ctx, 14, 24, 2, 15, '#634631');
    px(ctx, 10, 38, 12, 2, '#2a1e14');
    const cols = v ? ['#1f3a22', '#2a4d2a', '#376334', '#4a7a40'] : ['#26381e', '#334a26', '#41602e', '#557a3a'];
    blob(ctx, 16, 15, 14, 12, cols[0]);
    for (let i = 0; i < 7; i++) blob(ctx, r.int(7, 25), r.int(7, 20), r.int(4, 7), r.int(3, 5), cols[1]);
    for (let i = 0; i < 6; i++) blob(ctx, r.int(8, 22), r.int(5, 15), r.int(2, 4), r.int(2, 3), cols[2]);
    for (let i = 0; i < 8; i++) px(ctx, r.int(8, 22), r.int(4, 14), 2, 1, cols[3]);
  });
}
// --- toter Baum (gruselig, am Acker) ---
defineSprite('tree_dead', 28, 40, (ctx) => {
  const c = '#3b3430', h = '#55493f';
  px(ctx, 12, 14, 4, 26, c); px(ctx, 13, 14, 1, 24, h);
  const br = [[12, 20, -1, -1, 8], [15, 18, 1, -1, 9], [13, 14, -1, -1, 7], [14, 12, 1, -1, 6], [12, 26, -1, -1, 5], [16, 24, 1, -1, 6]];
  br.forEach(([x, y, dx, dy, len]) => { for (let i = 0; i < len; i++) px(ctx, x + dx * i, y + dy * Math.floor(i * 0.8), 1, 1, i % 3 ? c : h); });
  px(ctx, 9, 38, 10, 2, '#221c18');
});
// --- Busch ---
for (let v = 0; v < 2; v++) {
  defineSprite('bush_' + v, 16, 14, (ctx) => {
    const r = makeRng(300 + v);
    blob(ctx, 8, 8, 7, 5, '#1f3a20');
    blob(ctx, 8, 7, 6, 4, '#2d5229');
    for (let i = 0; i < 5; i++) px(ctx, r.int(3, 12), r.int(4, 9), 2, 1, '#3f6c35');
    if (v === 1) for (let i = 0; i < 4; i++) px(ctx, r.int(3, 12), r.int(5, 10), 1, 1, '#a0303a'); // Beeren
  });
}
// --- Hecke (pro Kachel) ---
for (let v = 0; v < 2; v++) {
  defineSprite('hedge_' + v, 16, 22, (ctx) => {
    const r = makeRng(400 + v);
    px(ctx, 0, 4, 16, 18, '#1e3a1f');
    px(ctx, 0, 4, 16, 6, '#2d5a2b');
    px(ctx, 0, 4, 16, 1, '#3f7438');
    speckle(ctx, r, ['#264a25', '#36683a', '#1a321b'], 40, 16, 18);
    px(ctx, 0, 20, 16, 2, '#142614');
  });
}
// --- Gartenzaun horizontal / vertikal ---
defineSprite('fence_h', 16, 16, (ctx) => {
  px(ctx, 0, 8, 16, 2, '#9a8a6c'); px(ctx, 0, 12, 16, 2, '#8a7a5c');
  for (let x = 1; x < 16; x += 4) { px(ctx, x, 4, 2, 12, '#c2b294'); px(ctx, x, 4, 2, 1, '#d8ccb0'); px(ctx, x + 1, 5, 1, 11, '#9e8e70'); }
});
defineSprite('fence_v', 16, 20, (ctx) => {
  px(ctx, 7, 0, 2, 20, '#a8987a'); px(ctx, 7, 0, 1, 20, '#c8b89a');
  for (let y = 2; y < 20; y += 6) px(ctx, 6, y, 4, 3, '#c2b294');
});
// --- Bauzaun (Erdbau-Gelände) ---
defineSprite('bauzaun', 16, 20, (ctx) => {
  px(ctx, 0, 4, 16, 1, '#8c9096'); px(ctx, 0, 17, 16, 1, '#8c9096');
  for (let x = 0; x < 16; x += 2) px(ctx, x, 5, 1, 12, '#6c7076');
  for (let y = 6; y < 17; y += 2) px(ctx, 0, y, 16, 1, 'rgba(120,124,130,0.6)');
  px(ctx, 0, 3, 2, 17, '#a8acb2'); px(ctx, 0, 18, 4, 2, '#b84a2a');
});
// --- Steinmauer (Friedhof / Höfe) ---
defineSprite('wall_stone', 16, 20, (ctx) => {
  const r = makeRng(77);
  px(ctx, 0, 6, 16, 14, '#4a4744');
  for (let y = 6; y < 20; y += 4) for (let x = (y / 4) % 2 ? -3 : 0; x < 16; x += 6) px(ctx, x, y, 5, 3, r.pick(['#6e6a64', '#7a756e', '#5e5a55', '#857f77']));
  px(ctx, 0, 6, 16, 1, '#8a857e');
});
// --- Straßenlaterne ---
defineSprite('lamp', 10, 34, (ctx) => {
  px(ctx, 4, 6, 2, 28, '#33343a'); px(ctx, 4, 6, 1, 28, '#4a4b52');
  px(ctx, 2, 32, 6, 2, '#26272c');
  px(ctx, 1, 2, 8, 4, '#2a2b30'); px(ctx, 2, 5, 6, 2, '#ffe6a0'); px(ctx, 3, 5, 4, 1, '#fff6d8');
  px(ctx, 3, 0, 4, 2, '#26272c');
});
// --- Grabkreuz & Grabstein ---
defineSprite('grave_cross', 10, 16, (ctx) => {
  px(ctx, 4, 0, 2, 14, '#6a645c'); px(ctx, 1, 3, 8, 2, '#6a645c'); px(ctx, 4, 0, 1, 14, '#8a837a');
  px(ctx, 2, 14, 6, 2, '#2e3a26');
});
defineSprite('grave_stone', 12, 14, (ctx) => {
  px(ctx, 1, 2, 10, 11, '#5e5c58'); px(ctx, 2, 0, 8, 2, '#5e5c58'); px(ctx, 2, 1, 7, 1, '#7c7974');
  px(ctx, 3, 5, 6, 1, '#45433f'); px(ctx, 3, 7, 6, 1, '#45433f');
  px(ctx, 0, 12, 12, 2, '#2e3a26');
});
// --- Vogelscheuche ---
defineSprite('scarecrow', 20, 30, (ctx) => {
  px(ctx, 9, 8, 2, 22, '#5a4028');
  px(ctx, 2, 12, 16, 2, '#5a4028');
  px(ctx, 6, 11, 8, 10, '#5a4a6a'); px(ctx, 6, 11, 8, 1, '#6e5e80');
  px(ctx, 3, 12, 3, 4, '#5a4a6a'); px(ctx, 14, 12, 3, 4, '#5a4a6a');
  px(ctx, 6, 3, 8, 8, '#c8a868'); px(ctx, 7, 5, 2, 2, '#1a1a1a'); px(ctx, 11, 5, 2, 2, '#1a1a1a');
  px(ctx, 8, 8, 4, 1, '#1a1a1a');
  px(ctx, 4, 2, 12, 2, '#3a2a1a'); px(ctx, 7, 0, 6, 2, '#3a2a1a');
});
// --- Erdhaufen, Kieshaufen, Bagger, Container ---
defineSprite('heap_earth', 48, 26, (ctx) => {
  const r = makeRng(501);
  for (let y = 0; y < 22; y++) {
    const w = Math.round(22 * Math.sin(((y + 2) / 24) * Math.PI / 1.1));
    px(ctx, 24 - w, y + 2, w * 2, 1, mixColor('#7a5a3a', '#4a3220', y / 22));
  }
  speckle(ctx, r, ['#3a2818', '#8a6a48', '#5a4028'], 70, 48, 24);
  px(ctx, 6, 24, 36, 2, 'rgba(0,0,0,0.35)');
});
defineSprite('heap_gravel', 40, 22, (ctx) => {
  const r = makeRng(502);
  for (let y = 0; y < 18; y++) {
    const w = Math.round(18 * Math.sin(((y + 2) / 20) * Math.PI / 1.1));
    px(ctx, 20 - w, y + 2, w * 2, 1, mixColor('#a8a29a', '#6e6862', y / 18));
  }
  speckle(ctx, r, ['#c0bab2', '#5a5550', '#8a847c'], 90, 40, 20);
  px(ctx, 4, 20, 32, 2, 'rgba(0,0,0,0.35)');
});
defineSprite('excavator', 60, 44, (ctx) => {
  // Ketten
  px(ctx, 4, 34, 40, 9, '#2a2a2c'); for (let x = 5; x < 44; x += 3) px(ctx, x, 35, 1, 7, '#3e3e42');
  px(ctx, 4, 34, 40, 1, '#4a4a4e');
  // Oberwagen (gelb, rostig)
  px(ctx, 8, 22, 34, 12, '#c8961c'); px(ctx, 8, 22, 34, 2, '#e0b032'); px(ctx, 8, 32, 34, 2, '#8a6410');
  px(ctx, 12, 26, 3, 3, '#7a4a18'); px(ctx, 33, 28, 4, 2, '#7a4a18');
  // Kabine
  px(ctx, 10, 8, 14, 14, '#b88a18'); px(ctx, 12, 10, 10, 8, '#1e2a36'); px(ctx, 13, 11, 3, 2, '#3a5066');
  // Ausleger + Schaufel
  px(ctx, 38, 14, 4, 12, '#c8961c'); px(ctx, 40, 6, 14, 4, '#c8961c'); px(ctx, 40, 6, 14, 1, '#e0b032');
  px(ctx, 52, 8, 4, 18, '#b88a18'); px(ctx, 48, 26, 10, 7, '#5a5a5e'); px(ctx, 48, 33, 2, 2, '#5a5a5e'); px(ctx, 52, 33, 2, 2, '#5a5a5e'); px(ctx, 56, 33, 2, 2, '#5a5a5e');
});
defineSprite('container', 48, 30, (ctx) => {
  px(ctx, 0, 4, 48, 24, '#3b5a72'); px(ctx, 0, 4, 48, 2, '#4f7590');
  for (let x = 3; x < 48; x += 4) px(ctx, x, 7, 1, 20, '#2c465a');
  px(ctx, 6, 12, 10, 6, '#7a3a20'); px(ctx, 30, 20, 8, 4, '#7a3a20');
  px(ctx, 0, 28, 48, 2, 'rgba(0,0,0,0.4)');
});
// --- Autos ---
['#8a1e22', '#1e3e6a', '#c8c8c0'].forEach((col, i) => {
  defineSprite('car_' + i, 34, 22, (ctx) => {
    px(ctx, 2, 19, 30, 3, 'rgba(0,0,0,0.4)');
    px(ctx, 1, 8, 32, 10, col); px(ctx, 1, 8, 32, 1, mixColor(col, '#ffffff', 0.35));
    px(ctx, 7, 2, 19, 7, mixColor(col, '#000000', 0.2));
    px(ctx, 9, 3, 7, 5, '#1c2834'); px(ctx, 17, 3, 7, 5, '#1c2834'); px(ctx, 10, 3, 2, 1, '#4a6074');
    px(ctx, 4, 16, 7, 5, '#141414'); px(ctx, 23, 16, 7, 5, '#141414'); px(ctx, 6, 17, 3, 3, '#5a5a5a'); px(ctx, 25, 17, 3, 3, '#5a5a5a');
    px(ctx, 31, 10, 2, 2, '#f0e0a0'); px(ctx, 1, 10, 2, 2, '#a02020');
  });
});
// --- Absperrung (Feldweg vor dem Boss) ---
defineSprite('barricade', 16, 22, (ctx) => {
  px(ctx, 2, 10, 2, 12, '#5a5a5a'); px(ctx, 12, 10, 2, 12, '#5a5a5a');
  for (let x = 0; x < 16; x += 4) { px(ctx, x, 6, 2, 6, '#d02020'); px(ctx, x + 2, 6, 2, 6, '#f0f0f0'); }
  px(ctx, 0, 6, 16, 1, '#ff5050');
  px(ctx, 6, 2, 4, 4, '#ff3a1a'); px(ctx, 7, 2, 2, 1, '#ffd0a0');
});

/** Erzeugt ein Straßenschild (weiß, schwarze Schrift) als Sprite. */
function defineStreetSign(name, text, style = 'street') {
  const tw = textWidth(text, 1, FONT_SMALL);
  const w = tw + 6;
  defineSprite(name, Math.max(w, 8), 26, (ctx) => {
    const cx = Math.floor(w / 2);
    px(ctx, cx - 1, 9, 2, 17, '#5c5e64'); px(ctx, cx - 1, 9, 1, 17, '#7a7c82');
    const plate = style === 'b' ? '#f2c618' : style === 'pension' ? '#5a3a22' : style === 'red' ? '#e8e8e8' : '#ececec';
    const ink = style === 'pension' ? '#f8c8e8' : style === 'red' ? '#c81818' : '#111111';
    px(ctx, 0, 0, w, 10, '#111');
    px(ctx, 1, 1, w - 2, 8, plate);
    drawText(ctx, text, 3, 3, { font: FONT_SMALL, color: ink });
  });
}

/** Das gelbe Ortsschild "Schmerzke – Stadt Brandenburg an der Havel". */
defineSprite('ortsschild', 78, 44, (ctx) => {
  px(ctx, 12, 26, 3, 18, '#6a6c72'); px(ctx, 63, 26, 3, 18, '#6a6c72');
  px(ctx, 12, 26, 1, 18, '#8a8c92'); px(ctx, 63, 26, 1, 18, '#8a8c92');
  px(ctx, 0, 0, 78, 28, '#141414');
  px(ctx, 1, 1, 76, 26, '#f4c81a');
  px(ctx, 2, 2, 74, 1, '#141414'); px(ctx, 2, 25, 74, 1, '#141414');
  px(ctx, 2, 2, 1, 24, '#141414'); px(ctx, 75, 2, 1, 24, '#141414');
  px(ctx, 3, 3, 72, 1, '#ffe060');
  drawText(ctx, 'SCHMERZKE', 39, 5, { font: FONT_BIG, color: '#141414', align: 'center' });
  drawText(ctx, 'STADT BRANDENBURG', 39, 14, { font: FONT_SMALL, color: '#141414', align: 'center' });
  drawText(ctx, 'AN DER HAVEL', 39, 20, { font: FONT_SMALL, color: '#141414', align: 'center' });
});

/** Die alte Feldsteinkirche von Schmerzke. */
defineSprite('church', 208, 168, (ctx) => {
  const r = makeRng(900);
  const stones = ['#77746e', '#8a857d', '#6a6660', '#949088', '#5f5c57'];
  const fieldstone = (x, y, w, h) => {
    px(ctx, x, y, w, h, '#3e3c39');
    for (let yy = y; yy < y + h; yy += 3) for (let xx = x - r.int(0, 3); xx < x + w; xx += r.int(3, 6)) {
      const sw = r.int(2, 5);
      px(ctx, clamp(xx, x, x + w - 1), yy, Math.min(sw, x + w - clamp(xx, x, x + w - 1)), 2, r.pick(stones));
    }
  };
  // Kirchenschiff: Dach + Wand
  const nx = 64, nw = 144;
  // Dach (dunkle Ziegel)
  for (let y = 64; y < 128; y++) {
    const shade = y < 92 ? '#5c2a24' : '#4a221e';
    px(ctx, nx + 2, y, nw - 4, 1, shade);
  }
  for (let y = 64; y < 128; y += 4) px(ctx, nx + 2, y, nw - 4, 1, '#3a1814');
  for (let y = 66; y < 128; y += 8) for (let x = nx + 4; x < nx + nw - 4; x += 8) px(ctx, x, y, 1, 3, '#3a1814');
  px(ctx, nx + 2, 91, nw - 4, 2, '#6e3a30'); // First
  fieldstone(nx, 128, nw, 40);
  // Spitzbogenfenster (rot glimmend)
  for (let i = 0; i < 4; i++) {
    const wx = nx + 18 + i * 32;
    px(ctx, wx, 136, 8, 20, '#141018'); px(ctx, wx + 1, 134, 6, 2, '#141018'); px(ctx, wx + 3, 133, 2, 1, '#141018');
    px(ctx, wx + 2, 138, 4, 16, '#5a1418'); px(ctx, wx + 3, 140, 2, 12, '#8a2020');
  }
  // Turm
  fieldstone(0, 40, 70, 128);
  px(ctx, 0, 40, 70, 2, '#9a958c');
  // Turmdach (Pyramide) + Kreuz
  for (let y = 0; y < 40; y++) {
    const w = Math.round((y / 40) * 37);
    px(ctx, 35 - w, y + 2, w * 2, 1, y % 4 === 0 ? '#2a1a18' : '#3e2420');
  }
  px(ctx, 34, -0, 2, 10, '#8a8a80'); px(ctx, 31, 3, 8, 2, '#8a8a80');
  // Schallöffnungen + Uhr
  px(ctx, 14, 58, 8, 12, '#0e0c10'); px(ctx, 48, 58, 8, 12, '#0e0c10');
  px(ctx, 28, 78, 14, 14, '#2a2620'); px(ctx, 30, 80, 10, 10, '#d8d0b8'); px(ctx, 34, 82, 1, 4, '#141414'); px(ctx, 35, 85, 3, 1, '#141414');
  // Portal
  px(ctx, 25, 140, 20, 28, '#120e0c'); px(ctx, 27, 138, 16, 2, '#120e0c'); px(ctx, 30, 136, 10, 2, '#120e0c');
  px(ctx, 27, 142, 7, 26, '#3a2418'); px(ctx, 36, 142, 7, 26, '#3a2418'); px(ctx, 33, 152, 1, 3, '#a08040');
});

// =============================================================
//  Häuser (jedes Haus bekommt ein eigenes Sprite aus einem Seed)
// =============================================================
const ROOF_COLORS = ['#b8432f', '#c4562c', '#a63a2a', '#d06a32', '#9a3a2c', '#c0482a'];
const WALL_COLORS = ['#d8d0c0', '#c9bfae', '#e0d6c2', '#bfb8ac', '#d4c4a0', '#cfc6b8'];

/**
 * Zeichnet ein Haus. Rückgabe: Liste der Fenster (für Lichtquellen).
 * @param style 'house' | 'farm' | 'dean' | 'pension' | 'autohaus'
 */
function paintHouse(ctx, wT, hT, seed, style) {
  const r = makeRng(seed);
  const W = wT * 16, H = hT * 16 + 16;
  const wallH = style === 'farm' ? 26 : 22;
  const roofH = H - wallH;
  const roof = style === 'farm' ? r.pick(['#7a3424', '#6a2e22', '#8a3a28']) : style === 'dean' ? '#c4562c' : r.pick(ROOF_COLORS);
  const wall = style === 'farm' ? r.pick(['#a86a4a', '#9a5e44', '#b8a890']) : style === 'autohaus' ? '#b0b4ba' : style === 'pension' ? '#c8b8a0' : r.pick(WALL_COLORS);
  const dark = mixColor(roof, '#000000', 0.35), light = mixColor(roof, '#ffffff', 0.18);
  const hip = r() < 0.45 && style !== 'farm';
  // Dach
  for (let y = 0; y < roofH; y++) {
    const inset = hip ? Math.max(0, Math.round((1 - y / (roofH * 0.45)) * 8)) : 0;
    const back = y < roofH * 0.38;
    px(ctx, inset, y, W - inset * 2, 1, back ? light : roof);
  }
  // Ziegelreihen
  for (let y = 2; y < roofH; y += 4) {
    const inset = hip ? Math.max(0, Math.round((1 - y / (roofH * 0.45)) * 8)) : 0;
    px(ctx, inset, y, W - inset * 2, 1, dark);
    for (let x = inset + ((y / 4) % 2 ? 3 : 0); x < W - inset; x += 6) px(ctx, x, y - 2, 1, 2, mixColor(roof, '#000000', 0.18));
  }
  px(ctx, 0, Math.round(roofH * 0.38), W, 1, mixColor(roof, '#ffffff', 0.35)); // First
  px(ctx, 0, roofH - 2, W, 2, dark);
  // Schornstein
  if (r() < 0.7) {
    const cx = r.int(6, W - 12);
    px(ctx, cx, 2, 6, 9, '#6a2a22'); px(ctx, cx - 1, 1, 8, 2, '#4a4a4a'); px(ctx, cx + 1, 4, 1, 6, '#8a3a2e');
  }
  // Wand
  px(ctx, 0, roofH, W, wallH, wall);
  px(ctx, 0, roofH, W, 2, 'rgba(0,0,0,0.35)'); // Dachschatten
  px(ctx, 0, H - 3, W, 3, mixColor(wall, '#000000', 0.35)); // Sockel
  if (style === 'farm') { // Backstein-Fugen
    for (let y = roofH + 3; y < H - 3; y += 3) for (let x = (y % 2) * 3; x < W; x += 6) px(ctx, x, y, 1, 1, mixColor(wall, '#000000', 0.25));
  } else {
    for (let i = 0; i < W; i += 3) px(ctx, i + r.int(0, 2), roofH + r.int(3, wallH - 4), 1, 1, mixColor(wall, '#000000', 0.08));
  }
  // Tür
  const doorX = style === 'dean' ? Math.floor(W / 2) - 4 : r.int(4, W - 14);
  const doorW = style === 'farm' ? 14 : style === 'autohaus' ? 20 : 8;
  const doorH = style === 'farm' ? 18 : 14;
  px(ctx, doorX - 1, H - doorH - 3, doorW + 2, doorH + 1, '#3a2a1e');
  px(ctx, doorX, H - doorH - 2, doorW, doorH, style === 'autohaus' ? '#2a3a4a' : style === 'dean' ? '#2a4a3a' : '#6b4428');
  px(ctx, doorX + doorW - 2, H - Math.floor(doorH / 2) - 3, 1, 1, '#e0c060');
  px(ctx, doorX - 2, H - 2, doorW + 4, 2, '#8a8478');
  // Fenster
  const windows = [];
  const litChance = style === 'dean' || style === 'pension' ? 1 : style === 'farm' ? 0.25 : 0.38;
  const lit = r() < litChance;
  for (let x = 4; x < W - 10; x += 14) {
    if (x + 10 > doorX - 2 && x < doorX + doorW + 2) continue;
    const wy = roofH + 5;
    const on = lit && (style === 'dean' || r() < 0.75);
    px(ctx, x, wy, 10, 9, '#e6e2d6');
    px(ctx, x + 1, wy + 1, 8, 7, on ? '#ffcf6a' : '#1a2132');
    if (on) { px(ctx, x + 2, wy + 2, 3, 2, '#fff0b8'); } else px(ctx, x + 2, wy + 2, 1, 2, '#3a4a66');
    px(ctx, x + 5, wy + 1, 1, 7, '#e6e2d6'); px(ctx, x + 1, wy + 4, 8, 1, '#e6e2d6');
    if (on) windows.push({ x: x + 5, y: wy + 4 });
  }
  if (style === 'dean') {
    // Hausnummer 156 + Briefkasten-Leuchte
    px(ctx, doorX + 10, H - 15, 13, 7, '#2a2a2a');
    drawText(ctx, '156', doorX + 11, H - 14, { font: FONT_SMALL, color: '#f0e0a0' });
    px(ctx, doorX - 4, H - 18, 2, 3, '#ffe6a0');
  }
  if (style === 'pension') {
    px(ctx, 4, roofH + 4, W - 8, 8, '#3a2418');
    drawText(ctx, 'PENSION SUMPF', W / 2, roofH + 6, { font: FONT_SMALL, color: '#ff9ad8', align: 'center' });
  }
  if (style === 'autohaus') {
    px(ctx, 4, roofH + 3, W - 8, 8, '#1a2a6a');
    drawText(ctx, 'AUTOHAUS', W / 2, roofH + 5, { font: FONT_SMALL, color: '#e8e8f0', align: 'center' });
  }
  return { windows, H, W };
}

// =============================================================
//  Die Karte
// =============================================================
export class GameMap {
  constructor(seed = 1337) {
    this.w = MAP_W; this.h = MAP_H;
    this.rng = makeRng(seed);
    this.ground = new Uint8Array(MAP_W * MAP_H).fill(G.GRASS);
    this.reserved = new Uint8Array(MAP_W * MAP_H); // belegt (Straße, Objekt, Zone)
    this.solid = new Uint8Array(MAP_W * MAP_H);
    this.border = new Uint8Array(MAP_W * MAP_H);   // Hecke/Zaun schon gesetzt
    this.objects = [];
    this.lights = [];
    this.houseCount = 0;
    this.generate();
    this.buildCollision();
    this.buildBuckets();
    this.renderChunks();
    this.buildMinimap();
  }

  // ---------- Hilfen ----------
  idx(x, y) { return y * MAP_W + x; }
  inside(x, y) { return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H; }
  get(x, y) { return this.inside(x, y) ? this.ground[this.idx(x, y)] : G.FOREST; }
  set(x, y, g, reserve = false) {
    if (!this.inside(x, y)) return;
    this.ground[this.idx(x, y)] = g;
    if (reserve) this.reserved[this.idx(x, y)] = 1;
  }
  fillRect(x0, y0, x1, y1, g, reserve = false) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, g, reserve);
  }
  isFree(x, y) { return this.inside(x, y) && !this.reserved[this.idx(x, y)]; }
  areaFree(x0, y0, x1, y1, allowed = [G.GRASS]) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!this.isFree(x, y) || !allowed.includes(this.get(x, y))) return false;
    }
    return true;
  }
  /** Malt eine Straße entlang einer Mittellinie. */
  paintLine(pts, width, type) {
    const rad = width / 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const x0 = Math.floor(Math.min(ax, bx) - rad - 1), x1 = Math.ceil(Math.max(ax, bx) + rad + 1);
      const y0 = Math.floor(Math.min(ay, by) - rad - 1), y1 = Math.ceil(Math.max(ay, by) + rad + 1);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (distToSegment(x, y, ax, ay, bx, by) <= rad + 0.05) this.set(x, y, type, true);
      }
    }
  }

  /** Fügt ein Objekt hinzu. solid = {x,y,w,h} in Kacheln. */
  addObject(o) {
    this.objects.push(o);
    if (o.solid) {
      const s = o.solid;
      for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) if (this.inside(x, y)) this.reserved[this.idx(x, y)] = 1;
    }
    return o;
  }

  /** Baum an Kachel (tx,ty). */
  addTree(tx, ty, kind) {
    const spr = kind === 'pine' ? 'tree_pine_' + this.rng.int(0, 2) : kind === 'oak' ? 'tree_oak_' + this.rng.int(0, 1) : kind;
    const img = getSprite(spr);
    const bx = tx * 16 + 8 + this.rng.int(-3, 3), by = ty * 16 + 14;
    this.addObject({
      kind: 'tree', sprite: spr, dx: bx - img.width / 2, dy: by - img.height + 2, sortY: by,
      sway: true, swayRows: Math.floor(img.height * 0.62), seed: this.rng() * 100,
      solid: kind === 'bush_0' || kind === 'bush_1' ? null : { x: tx, y: ty, w: 1, h: 1 },
    });
  }

  addSimple(spriteName, wx, wy, solid = null, extra = {}) {
    const img = getSprite(spriteName);
    return this.addObject({ kind: 'simple', sprite: spriteName, dx: Math.round(wx - img.width / 2), dy: Math.round(wy - img.height), sortY: wy, solid, ...extra });
  }

  addLight(x, y, radius, color, flicker = 0, extra = {}) {
    const l = { x, y, radius, color, flicker, seed: Math.random() * 1000, ...extra };
    this.lights.push(l);
    return l;
  }

  // =========================================================
  //  Generierung
  // =========================================================
  generate() {
    const r = this.rng;
    // --- 1. Flächen / Zonen ---
    this.fillRect(2, 14, 18, 72, G.CROP);         // Felder westlich von Am Zingel
    this.fillRect(2, 146, 18, 170, G.CROP);
    this.fillRect(ZONES.erdbau.x0, ZONES.erdbau.y0, ZONES.erdbau.x1, ZONES.erdbau.y1, G.GRAVEL);
    this.fillRect(ZONES.forestWest.x0, ZONES.forestWest.y0, ZONES.forestWest.x1, ZONES.forestWest.y1, G.FOREST);
    this.fillRect(ZONES.forestSW.x0, ZONES.forestSW.y0, ZONES.forestSW.x1, ZONES.forestSW.y1, G.FOREST);
    this.fillRect(105, 2, 117, 197, G.MEADOW);     // Wiese östlich Sterntalerweg
    this.fillRect(ZONES.church.x0, ZONES.church.y0, ZONES.church.x1, ZONES.church.y1, G.CHURCHYARD);
    // Acker: zwischen Wohngebiet, Am Zingel, Feldweg und Sterntalerweg
    const feldY = (x) => { // y des Feldwegs an Stelle x
      const p = ROADS[11].pts;
      for (let i = 0; i < p.length - 1; i++) if (x >= p[i][0] && x <= p[i + 1][0]) return p[i][1] + ((x - p[i][0]) / (p[i + 1][0] - p[i][0])) * (p[i + 1][1] - p[i][1]);
      return 190;
    };
    this.feldY = feldY;
    for (let x = 24; x <= 100; x++) {
      const bottom = Math.floor(feldY(x)) - 3;
      for (let y = 102; y <= bottom; y++) {
        // abgerundete Ecke links unten wie im Satellitenbild
        if (x < 28 && y > bottom - (28 - x)) continue;
        this.set(x, y, G.FIELD);
      }
    }

    // --- 2. Straßen ---
    for (const road of ROADS) this.paintLine(road.pts, road.w, road.type);

    // Kartenrand ist reserviert (Bäume)
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      if (x < 2 || y < 2 || x >= MAP_W - 2 || y >= MAP_H - 2) this.reserved[this.idx(x, y)] = 1;
    }

    // --- 3. Besondere Orte ---
    this.buildDeansHouse();
    this.buildChurch();
    this.buildErdbau();
    this.buildBoss();

    // Pension Sumpf (südlich von Altes Dorf)
    this.placeHouse(47, 22, 7, 4, 'pension', 991);
    this.addStreetSign('sign_pension', 'PENSION SUMPF', 55, 21, 'pension');
    // Autohaus östlich vom Sterntalerweg
    this.placeHouse(106, 44, 5, 4, 'autohaus', 992);
    this.addSimple('car_0', 107.5 * 16, 51 * 16, { x: 106, y: 50, w: 2, h: 1 });
    this.addSimple('car_2', 107.5 * 16, 54 * 16, { x: 106, y: 53, w: 2, h: 1 });

    // --- 6. Laternen entlang der Straßen ---
    this.placeLamps();

    // --- 7. Schilder ---
    this.addSimple('ortsschild', 53 * 16 + 8, 64 * 16, { x: 52, y: 63, w: 3, h: 1 }, { kind: 'sign' });
    this.addSimple('ortsschild', 26 * 16 + 8, 16 * 16, { x: 25, y: 15, w: 3, h: 1 }, { kind: 'sign' });
    const signs = [
      ['sign_ring', 'SCHMERZKER RING', 59, 50], ['sign_ring2', 'SCHMERZKER RING', 93, 99],
      ['sign_brunnen', 'BRUNNENSTRASSE', 54, 42], ['sign_mielitz', 'MIELITZWEG', 26, 29],
      ['sign_zingel', 'AM ZINGEL', 25, 35], ['sign_zingel2', 'AM ZINGEL', 25, 166],
      ['sign_altesdorf', 'ALTES DORF', 31, 15], ['sign_altesdorf2', 'ALTES DORF', 99, 28],
      ['sign_feldweg', 'SCHMERZKER FELDWEG', 30, 184], ['sign_stern', 'STERNTALERWEG', 100, 188],
      ['sign_stern2', 'STERNTALERWEG', 100, 79], ['sign_erdbau', 'ABRISS- UND ERDBAUSERVICE', 19, 84],
      ['sign_ring3', 'SCHMERZKER RING', 41, 98],
    ];
    for (const [n, t, x, y] of signs) this.addStreetSign(n, t, x, y);
    this.addStreetSign('sign_b102', 'B 102', 111, 60, 'b');
    this.addStreetSign('sign_b102b', 'B 102', 111, 160, 'b');
  
    // --- 4. Wohngebiet (Grundstücke mit Häusern & Gärten) ---
    const blocks = [
      [40, 46, 54, 50], [58, 46, 88, 50],
      [40, 54, 54, 66], [58, 54, 88, 66],
      [40, 70, 54, 80], [58, 70, 88, 80],
      [40, 84, 54, 94], [58, 84, 88, 94],
      [92, 28, 101, 41], [92, 46, 101, 80], [92, 84, 101, 94],
      [25, 46, 36, 100], [24, 40, 36, 45],
      [26, 17, 44, 29], [38, 26, 48, 36], [28, 33, 38, 42], [42, 36, 48, 41],
      [50, 24, 88, 41],
    ];
    for (const b of blocks) this.fillLots(...b, 'house');
    // Höfe am Alten Dorf
    const farms = [[22, 2, 40, 9], [42, 3, 56, 13], [79, 2, 101, 20]];
    for (const f of farms) this.fillLots(...f, 'farm');

    // --- 5. Wald, Bäume, Felder ---
    const forestFill = (z, dens) => {
      for (let y = z.y0; y <= z.y1; y += 2) for (let x = z.x0; x <= z.x1; x += 2) {
        const tx = x + r.int(0, 1), ty = y + r.int(0, 1);
        if (r() < dens && this.isFree(tx, ty) && this.get(tx, ty) === G.FOREST) this.addTree(tx, ty, 'pine');
      }
    };
    forestFill(ZONES.forestWest, 0.8);
    forestFill(ZONES.forestSW, 0.8);
    // Kartenrand: dichte Baumreihe
    for (let x = 0; x < MAP_W; x += 2) { this.addTree(x, 1, r() < 0.7 ? 'pine' : 'oak'); this.addTree(x, MAP_H - 1, 'pine'); }
    for (let y = 2; y < MAP_H - 1; y += 2) { this.addTree(0, y, 'pine'); this.addTree(MAP_W - 1, y, r() < 0.5 ? 'pine' : 'oak'); }
    // Baumreihe südlich vom Feldweg
    for (let x = 26; x < 100; x += r.int(2, 4)) {
      const y = Math.round(feldY(x)) + 3;
      if (this.isFree(x, y)) this.addTree(x, y, r() < 0.5 ? 'oak' : 'pine');
    }
    // Hecke/Baumreihe zwischen Wohngebiet und Acker
    for (let x = 25; x < 101; x++) {
      if (this.isFree(x, 100) && this.get(x, 100) === G.GRASS) {
        if (r() < 0.25) this.addTree(x, 100, 'oak'); else if (r() < 0.6) this.addTree(x, 100, 'bush_' + r.int(0, 1));
      }
    }
    // Ein paar tote Bäume und Vogelscheuchen
    [[40, 120], [77, 140], [60, 165], [92, 110]].forEach(([x, y]) => { if (this.isFree(x, y)) this.addTree(x, y, 'tree_dead'); });
    [[10, 40], [9, 158], [70, 130]].forEach(([x, y]) => this.addSimple('scarecrow', x * 16 + 8, y * 16 + 14, { x, y, w: 1, h: 1 }));
    // Streu-Bäume auf freiem Gras
    for (let i = 0; i < 260; i++) {
      const x = r.int(3, MAP_W - 4), y = r.int(3, MAP_H - 4);
      const g = this.get(x, y);
      if (!this.isFree(x, y)) continue;
      if (g === G.GRASS && r() < 0.6) this.addTree(x, y, r() < 0.5 ? 'oak' : 'bush_' + r.int(0, 1));
      else if (g === G.MEADOW && r() < 0.35) this.addTree(x, y, r() < 0.3 ? 'oak' : 'bush_' + r.int(0, 1));
      else if (g === G.CHURCHYARD && r() < 0.4) this.addTree(x, y, 'oak');
    }

  }

  addStreetSign(name, text, tx, ty, style) {
    defineStreetSign(name, text, style);
    this.addSimple(name, tx * 16 + 8, ty * 16 + 14, { x: tx, y: ty, w: 1, h: 1 }, { kind: 'sign' });
  }

  /** Platziert ein Haus mit Footprint (x,y,w,h). */
  placeHouse(x, y, w, h, style, seed) {
    const name = style === 'dean' ? 'house_dean' : 'house_' + this.houseCount++;
    let windows = [];
    const H = h * 16 + 16;
    defineSprite(name, w * 16, H, (ctx) => { windows = paintHouse(ctx, w, h, seed, style).windows; });
    getSprite(name); // sofort zeichnen, damit Fenster bekannt sind
    const baseY = (y + h) * 16;
    const o = this.addObject({ kind: 'house', sprite: name, dx: x * 16, dy: baseY - H, sortY: baseY, solid: { x, y, w, h }, style });
    // Fensterlicht
    for (const win of windows) {
      this.addLight(x * 16 + win.x, baseY - H + win.y + 6, style === 'dean' ? 46 : 30, style === 'dean' ? [255, 190, 90] : [255, 180, 80], 1, { window: true });
    }
    return o;
  }

  /** Füllt einen Block mit Grundstücken (Haus + Garten + Hecke/Zaun). */
  fillLots(x0, y0, x1, y1, style) {
    const r = this.rng;
    const depth = y1 - y0 + 1;
    const rows = depth >= 12 ? [[y0, y0 + Math.floor(depth / 2) - 1], [y0 + Math.floor(depth / 2), y1]] : [[y0, y1]];
    for (const [ry0, ry1] of rows) {
      let x = x0;
      while (x <= x1 - 6) {
        const lw = style === 'farm' ? r.int(10, 13) : r.int(7, 9);
        const lx1 = Math.min(x + lw - 1, x1);
        if (lx1 - x + 1 < 7) break;
        // Grundstück verkleinern, bis es passt (wegen schräger Straßen)
        let ok = false, ly0 = ry0, ly1 = ry1;
        for (let shrink = 0; shrink < 4 && !ok; shrink++) {
          ly0 = ry0 + shrink; ly1 = ry1;
          if (ly1 - ly0 + 1 < 5) break;
          ok = this.areaFree(x, ly0, lx1, ly1);
          if (!ok) { ly0 = ry0; ly1 = ry1 - shrink - 1; if (ly1 - ly0 + 1 >= 5) ok = this.areaFree(x, ly0, lx1, ly1); }
        }
        if (ok) { this.makeLot(x, ly0, lx1, ly1, style); x = lx1 + 1; } else x++;
      }
    }
  }

  makeLot(lx0, ly0, lx1, ly1, style) {
    const r = this.rng;
    const lw = lx1 - lx0 + 1, ld = ly1 - ly0 + 1;
    this.fillRect(lx0, ly0, lx1, ly1, style === 'farm' ? G.COBBLE : G.YARD);
    // Haus
    const hw = clamp(lw - 3, 4, style === 'farm' ? 9 : 6);
    const hh = clamp(ld - 3, 3, style === 'farm' ? 5 : 4);
    const hx = lx0 + 1 + r.int(0, Math.max(0, lw - 2 - hw));
    const hy = ly0 + 1;
    this.placeHouse(hx, hy, hw, hh, style, r.int(1, 1e9));
    // Einfriedung: Hecke, Zaun oder Mauer
    const kind = style === 'farm' ? 'wall_stone' : r() < 0.55 ? 'hedge' : 'fence';
    const gate = lx0 + Math.floor(lw / 2);
    for (let x = lx0; x <= lx1; x++) {
      this.addBorder(x, ly0, kind, true);
      if (x !== gate && x !== gate - 1) this.addBorder(x, ly1, kind, true);
    }
    for (let y = ly0 + 1; y < ly1; y++) { this.addBorder(lx0, y, kind, false); this.addBorder(lx1, y, kind, false); }
    // Gartendeko
    const tries = r.int(0, 3);
    for (let i = 0; i < tries; i++) {
      const tx = r.int(lx0 + 1, lx1 - 1), ty = r.int(ly0 + 1, ly1 - 1);
      if (this.isFree(tx, ty)) this.addTree(tx, ty, r() < 0.35 ? 'oak' : 'bush_' + r.int(0, 1));
    }
  }

  addBorder(x, y, kind, horizontal) {
    if (!this.inside(x, y) || this.border[this.idx(x, y)] || this.reserved[this.idx(x, y)]) return;
    this.border[this.idx(x, y)] = 1;
    let spr = kind;
    if (kind === 'hedge') spr = 'hedge_' + ((x + y) % 2);
    if (kind === 'fence') spr = horizontal ? 'fence_h' : 'fence_v';
    const img = getSprite(spr);
    this.addObject({ kind: 'border', sprite: spr, dx: x * 16, dy: (y + 1) * 16 - img.height, sortY: (y + 1) * 16 - 1, solid: { x, y, w: 1, h: 1 } });
  }

  buildDeansHouse() {
    // Grundstück Schmerzker Ring 156 (wie die Markierung im Satellitenbild)
    const lx0 = 58, ly0 = 54, lx1 = 66, ly1 = 61;
    this.fillRect(lx0, ly0, lx1, ly1, G.YARD);
    this.deanHouse = this.placeHouse(59, 55, 6, 4, 'dean', 156);
    // Garten mit Hecke, Tor nach Westen zur Straße
    for (let x = lx0; x <= lx1; x++) { this.addBorder(x, ly0, 'hedge', true); this.addBorder(x, ly1, 'hedge', true); }
    for (let y = ly0 + 1; y < ly1; y++) { if (y < 59) this.addBorder(lx0, y, 'hedge', false); this.addBorder(lx1, y, 'hedge', false); }
    // Gartenweg vor dem Haus
    for (let x = 58; x <= 62; x++) this.set(x, 59, G.PATH, false), this.set(x, 60, G.PATH, false);
    // Lampe an der Haustür
    this.addLight(62 * 16, 59 * 16 + 4, 64, [255, 170, 80], 1);
    this.home = { x: 56.5 * 16, y: 60.5 * 16 };
    this.reserved[this.idx(60, 59)] = 1;
  }

  buildChurch() {
    // Kirchturm im Westen, Schiff nach Osten – Kulisse am oberen Rand
    const img = getSprite('church');
    const baseY = 15 * 16;
    this.addObject({ kind: 'house', sprite: 'church', dx: 60 * 16, dy: baseY - img.height, sortY: baseY, solid: { x: 60, y: 8, w: 13, h: 7 } });
    // rote Glut in den Fenstern
    for (let i = 0; i < 4; i++) this.addLight(60 * 16 + 64 + 22 + i * 32, baseY - 28, 22, [200, 40, 40], 2);
    // Friedhof: Kreuze, Grabsteine, Mauer
    const r = this.rng;
    for (let i = 0; i < 26; i++) {
      const x = r.int(58, 76), y = r.int(3, 18);
      if (!this.isFree(x, y) || this.get(x, y) !== G.CHURCHYARD) continue;
      this.addSimple(r() < 0.5 ? 'grave_cross' : 'grave_stone', x * 16 + 8, y * 16 + 14, { x, y, w: 1, h: 1 });
    }
    for (let x = 57; x <= 77; x++) if (x < 66 || x > 68) this.addBorder(x, 19, 'wall_stone', true);
    for (let y = 2; y < 19; y++) { this.addBorder(57, y, 'wall_stone', false); this.addBorder(77, y, 'wall_stone', false); }
  }

  buildErdbau() {
    const z = ZONES.erdbau;
    // Bauzaun mit Einfahrt zur Straße Am Zingel
    for (let x = z.x0; x <= z.x1; x++) { this.addBorder(x, z.y0, 'bauzaun', true); this.addBorder(x, z.y1, 'bauzaun', true); }
    for (let y = z.y0 + 1; y < z.y1; y++) { this.addBorder(z.x0, y, 'bauzaun', false); if (y < 85 || y > 89) this.addBorder(z.x1, y, 'bauzaun', false); }
    this.fillRect(z.x1 - 2, 85, z.x1, 89, G.DIRT);
    const place = (spr, tx, ty, w, h) => {
      const img = getSprite(spr);
      this.addObject({ kind: 'simple', sprite: spr, dx: tx * 16 + (w * 16 - img.width) / 2, dy: (ty + h) * 16 - img.height, sortY: (ty + h) * 16, solid: { x: tx, y: ty, w, h } });
    };
    place('heap_earth', 5, 77, 3, 1); place('heap_earth', 10, 93, 3, 1); place('heap_earth', 13, 78, 3, 1);
    place('heap_gravel', 5, 96, 2, 1); place('heap_gravel', 9, 82, 2, 1); place('heap_gravel', 14, 97, 2, 1);
    place('excavator', 5, 86, 3, 2); place('excavator', 11, 89, 3, 1);
    place('container', 13, 82, 3, 1);
    // flackernde Baustellenlampe
    this.addLight(9 * 16, 88 * 16, 70, [255, 140, 60], 2);
    for (let y = 75; y <= 100; y++) for (let x = 4; x <= 17; x++) if (this.get(x, y) === G.GRAVEL && hash2(x, y) < 0.18) this.set(x, y, G.DIRT);
  }

  buildBoss() {
    // Absperrung quer über den Feldweg östlich der Arena (bis Jacky besiegt ist)
    const bx = 74;
    const cy = Math.round(this.feldY(bx));
    this.barricades = [];
    for (let y = cy - 2; y <= cy + 2; y++) {
      const o = this.addSimple('barricade', bx * 16 + 8, (y + 1) * 16 - 1, null, { kind: 'barricade' });
      o.tile = { x: bx, y };
      this.barricades.push(o);
      this.addLight(bx * 16 + 8, (y + 1) * 16 - 16, 20, [255, 40, 20], 3, { barricade: true });
    }
    this.addStreetSign('sign_gesperrt', 'GESPERRT!', 76, cy - 3, 'red');
    const c = ROUTE.find((p) => p.boss);
    this.arena = { x: c.x * 16, y: c.y * 16, r: 9 * 16 };
  }

  /** Aktiviert/deaktiviert die Absperrung (Kollision + Sichtbarkeit). */
  setBarricade(on) {
    for (const b of this.barricades) {
      b.hidden = !on;
      this.solid[this.idx(b.tile.x, b.tile.y)] = on ? 1 : 0;
    }
    for (const l of this.lights) if (l.barricade) l.off = !on;
  }

  placeLamps() {
    const r = this.rng;
    const lampRoads = ROADS.filter((rd) => rd.name !== 'Fußweg' && rd.name !== 'Schmerzker Feldweg');
    for (const road of lampRoads) {
      const isB = road.type === G.ROAD_B;
      const spacing = isB ? 7 : 9;
      let side = 1, acc = r.int(2, 6);
      for (let i = 0; i < road.pts.length - 1; i++) {
        const [ax, ay] = road.pts[i], [bx, by] = road.pts[i + 1];
        const len = Math.hypot(bx - ax, by - ay);
        const nx = -(by - ay) / len, ny = (bx - ax) / len;
        for (; acc < len; acc += spacing) {
          const t = acc / len;
          const off = isB ? -(road.w / 2 + 1.2) : side * (road.w / 2 + 0.5);
          const tx = Math.round(ax + (bx - ax) * t + nx * off), ty = Math.round(ay + (by - ay) * t + ny * off);
          side = -side;
          if (!this.inside(tx, ty) || !this.isFree(tx, ty) || [G.ROAD, G.ROAD_B, G.COBBLE].includes(this.get(tx, ty))) continue;
          const wx = tx * 16 + 8, wy = ty * 16 + 14;
          this.addSimple('lamp', wx, wy, { x: tx, y: ty, w: 1, h: 1 }, { kind: 'lamp' });
          const broken = r() < 0.22;
          this.addLight(wx, wy - 2, isB ? 78 : 70, isB ? [255, 175, 90] : [255, 214, 150], broken ? 2 : 1, { lamp: true, headY: wy - 28 });
        }
        acc -= len;
      }
    }
  }

  // =========================================================
  //  Kollision
  // =========================================================
  buildCollision() {
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1) this.solid[this.idx(x, y)] = 1;
    }
    for (const o of this.objects) {
      if (!o.solid) continue;
      const s = o.solid;
      for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) if (this.inside(x, y)) this.solid[this.idx(x, y)] = 1;
    }
  }
  isSolidTile(tx, ty) { return !this.inside(tx, ty) || this.solid[this.idx(tx, ty)] === 1; }
  isSolidAt(wx, wy) { return this.isSolidTile(Math.floor(wx / TILE), Math.floor(wy / TILE)); }
  /** Prüft ein Rechteck (Füße einer Figur) auf Kollision. */
  rectBlocked(x0, y0, x1, y1) {
    const tx0 = Math.floor(x0 / TILE), ty0 = Math.floor(y0 / TILE), tx1 = Math.floor(x1 / TILE), ty1 = Math.floor(y1 / TILE);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (this.isSolidTile(tx, ty)) return true;
    return false;
  }
  /**
   * Bewegt eine Figur mit Kollision (Füße = Rechteck 8×4 px).
   * Erst X, dann Y – so "rutscht" man an Wänden entlang.
   * Kleine Ecken-Hilfe: Bleibt man knapp an einer Kante hängen, wird man vorbeigeschoben.
   */
  move(e, dx, dy) {
    const hw = 4, hh = 4;
    const blocked = (x, y) => this.rectBlocked(x - hw, y - hh, x + hw - 0.01, y - 0.01);
    if (dx) {
      const nx = e.x + dx;
      if (!blocked(nx, e.y)) e.x = nx;
      else if (Math.abs(dy) < 0.01) {
        for (const s of [1, -1]) {
          let freed = false;
          for (let k = 2; k <= 7; k++) if (!blocked(nx, e.y + s * k)) { freed = true; break; }
          if (freed && !blocked(e.x, e.y + s * Math.abs(dx))) { e.y += s * Math.abs(dx); break; }
        }
      }
    }
    if (dy) {
      const ny = e.y + dy;
      if (!blocked(e.x, ny)) e.y = ny;
      else if (Math.abs(dx) < 0.01) {
        for (const s of [1, -1]) {
          let freed = false;
          for (let k = 2; k <= 7; k++) if (!blocked(e.x + s * k, ny)) { freed = true; break; }
          if (freed && !blocked(e.x + s * Math.abs(dy), e.y)) { e.x += s * Math.abs(dy); break; }
        }
      }
    }
  }
  groundAtPx(wx, wy) { return this.get(Math.floor(wx / TILE), Math.floor(wy / TILE)); }
  isForestPx(wx, wy) { return this.groundAtPx(wx, wy) === G.FOREST; }

  /** Name der nächstgelegenen Straße (für die HUD-Anzeige). */
  streetNameAt(wx, wy) {
    const tx = wx / TILE, ty = wy / TILE;
    let best = null, bd = 4;
    for (const rd of ROADS) {
      if (rd.name === 'Fußweg') continue;
      for (let i = 0; i < rd.pts.length - 1; i++) {
        const d = distToSegment(tx, ty, ...rd.pts[i], ...rd.pts[i + 1]);
        if (d < bd) { bd = d; best = rd.name; }
      }
    }
    if (best) return best;
    if (this.get(Math.floor(tx), Math.floor(ty)) === G.FIELD) return 'Acker';
    if (this.get(Math.floor(tx), Math.floor(ty)) === G.FOREST) return 'Wald';
    if (this.get(Math.floor(tx), Math.floor(ty)) === G.GRAVEL) return 'Erdbau-Gelände';
    return 'Schmerzke';
  }

  // =========================================================
  //  Rendering
  // =========================================================
  /** Objekte in Eimer (Buckets) nach Position sortieren → schnelles Culling. */
  buildBuckets() {
    this.BS = 8; // Bucket-Größe in Kacheln
    this.bw = Math.ceil(MAP_W / this.BS); this.bh = Math.ceil(MAP_H / this.BS);
    this.buckets = Array.from({ length: this.bw * this.bh }, () => []);
    for (const o of this.objects) {
      const img = getSprite(o.sprite);
      o.w = img.width; o.h = img.height;
      const bx = clamp(Math.floor((o.dx + o.w / 2) / 16 / this.BS), 0, this.bw - 1);
      const by = clamp(Math.floor(o.sortY / 16 / this.BS), 0, this.bh - 1);
      this.buckets[by * this.bw + bx].push(o);
    }
    this.lightBuckets = Array.from({ length: this.bw * this.bh }, () => []);
    for (const l of this.lights) {
      const bx = clamp(Math.floor(l.x / 16 / this.BS), 0, this.bw - 1);
      const by = clamp(Math.floor(l.y / 16 / this.BS), 0, this.bh - 1);
      this.lightBuckets[by * this.bw + bx].push(l);
    }
  }

  /** Sammelt alle sichtbaren Objekte im Welt-Rechteck. */
  collectObjects(x0, y0, x1, y1, out) {
    const S = this.BS * 16;
    const bx0 = clamp(Math.floor((x0 - 120) / S), 0, this.bw - 1), bx1 = clamp(Math.floor((x1 + 120) / S), 0, this.bw - 1);
    const by0 = clamp(Math.floor(y0 / S), 0, this.bh - 1), by1 = clamp(Math.floor((y1 + 180) / S), 0, this.bh - 1);
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) {
      for (const o of this.buckets[by * this.bw + bx]) {
        if (o.hidden) continue;
        if (o.dx > x1 || o.dx + o.w < x0 || o.dy > y1 || o.dy + o.h < y0) continue;
        out.push(o);
      }
    }
    return out;
  }

  collectLights(x0, y0, x1, y1, out) {
    const S = this.BS * 16;
    const bx0 = clamp(Math.floor((x0 - 100) / S), 0, this.bw - 1), bx1 = clamp(Math.floor((x1 + 100) / S), 0, this.bw - 1);
    const by0 = clamp(Math.floor((y0 - 100) / S), 0, this.bh - 1), by1 = clamp(Math.floor((y1 + 100) / S), 0, this.bh - 1);
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) {
      for (const l of this.lightBuckets[by * this.bw + bx]) {
        if (l.off) continue;
        if (l.x + l.radius < x0 || l.x - l.radius > x1 || l.y + l.radius < y0 || l.y - l.radius > y1) continue;
        out.push(l);
      }
    }
    return out;
  }

  /** Zeichnet ein Kartenobjekt. Bäume wackeln im Wind (Krone versetzt). */
  drawObject(ctx, o, camX, camY, t, wind) {
    const img = getSprite(o.sprite);
    const x = Math.round(o.dx - camX), y = Math.round(o.dy - camY);
    if (o.sway) {
      const s = Math.round(Math.sin(t * 1.4 + o.seed) * 0.8 + Math.sin(t * 0.7 + o.seed * 0.3) * wind);
      const cut = o.swayRows;
      ctx.drawImage(img, 0, 0, o.w, cut, x + s, y, o.w, cut);
      ctx.drawImage(img, 0, cut, o.w, o.h - cut, x, y + cut, o.w, o.h - cut);
    } else {
      ctx.drawImage(img, x, y);
    }
  }

  /** Boden einmalig in Chunks (32×32 Kacheln) vorrendern. */
  renderChunks() {
    const CS = 32;
    this.CS = CS;
    this.cw = Math.ceil(MAP_W / CS); this.ch = Math.ceil(MAP_H / CS);
    this.chunks = [];
    const sheets = G_NAMES.map((n) => getSprite('tile_' + n));
    const roadish = (g) => g === G.ROAD || g === G.ROAD_B || g === G.COBBLE;
    for (let cy = 0; cy < this.ch; cy++) for (let cx = 0; cx < this.cw; cx++) {
      const [c, ctx] = makeCanvas(CS * 16, CS * 16);
      for (let ty = 0; ty < CS; ty++) for (let tx = 0; tx < CS; tx++) {
        const x = cx * CS + tx, y = cy * CS + ty;
        if (!this.inside(x, y)) continue;
        const g = this.get(x, y);
        const v = Math.floor(hash2(x, y) * 4);
        const dx = tx * 16, dy = ty * 16;
        ctx.drawImage(sheets[g], v * 16, 0, 16, 16, dx, dy, 16, 16);
        // Bordsteine an Straßenrändern
        if (roadish(g)) {
          const curb = g === G.COBBLE ? '#3a3632' : '#8a8a8e';
          if (!roadish(this.get(x, y - 1))) { px(ctx, dx, dy, 16, 1, curb); px(ctx, dx, dy + 1, 16, 1, '#2e3036'); }
          if (!roadish(this.get(x, y + 1))) { px(ctx, dx, dy + 15, 16, 1, curb); }
          if (!roadish(this.get(x - 1, y))) { px(ctx, dx, dy, 1, 16, curb); }
          if (!roadish(this.get(x + 1, y))) { px(ctx, dx + 15, dy, 1, 16, curb); }
        } else if (g === G.PATH || g === G.FIELD) {
          // Grasbüschel am Rand
          const r = makeRng(x * 999 + y);
          const nb = [[0, -1], [0, 1], [-1, 0], [1, 0]];
          for (const [ox, oy] of nb) {
            const ng = this.get(x + ox, y + oy);
            if (ng === G.GRASS || ng === G.YARD || ng === G.MEADOW) {
              for (let i = 0; i < 5; i++) {
                const px_ = ox === 0 ? r.int(0, 15) : ox < 0 ? r.int(0, 2) : r.int(13, 15);
                const py_ = oy === 0 ? r.int(0, 15) : oy < 0 ? r.int(0, 2) : r.int(13, 15);
                px(ctx, dx + px_, dy + py_, 1, 2, '#4a6a34');
              }
            }
          }
        } else if (g === G.GRASS && roadish(this.get(x, y - 1))) {
          px(ctx, dx, dy, 16, 2, 'rgba(0,0,0,0.18)');
        }
      }
      this.chunks.push(c);
    }
    // Mittelstreifen der B102 (gestrichelt)
    const b = ROADS.find((rd) => rd.name === 'B102');
    let acc = 0;
    for (let i = 0; i < b.pts.length - 1; i++) {
      const [ax, ay] = b.pts[i], [bx, by] = b.pts[i + 1];
      const len = Math.hypot(bx - ax, by - ay) * 16;
      for (let d = 0; d < len; d += 1, acc++) {
        if (acc % 14 > 7) continue;
        const wx = (ax + 0.5) * 16 + ((bx - ax) * 16 * d) / len, wy = (ay + 0.5) * 16 + ((by - ay) * 16 * d) / len;
        this.paintWorldPixel(wx, wy, '#d8d4c0', 2);
      }
    }
    // Gullideckel & Pfützen
    const r = makeRng(4242);
    for (let i = 0; i < 160; i++) {
      const x = r.int(2, MAP_W - 3), y = r.int(2, MAP_H - 3);
      if (this.get(x, y) === G.ROAD && r() < 0.5) {
        const wx = x * 16 + 5, wy = y * 16 + 5;
        this.paintWorldRect(wx, wy, 6, 6, '#2e3036'); this.paintWorldRect(wx + 1, wy + 1, 4, 4, '#3d3f46');
        this.paintWorldRect(wx + 1, wy + 2, 4, 1, '#2e3036');
      } else if (this.get(x, y) === G.YARD) {
        // Blumenbeet
        for (let k = 0; k < 5; k++) this.paintWorldRect(x * 16 + r.int(2, 13), y * 16 + r.int(2, 13), 1, 1, r.pick(['#d84a6a', '#e8d24a', '#e8e8f0', '#9a6ad8']));
      }
    }
  }

  paintWorldRect(wx, wy, w, h, color) {
    const CSp = this.CS * 16;
    const cx = Math.floor(wx / CSp), cy = Math.floor(wy / CSp);
    if (cx < 0 || cy < 0 || cx >= this.cw || cy >= this.ch) return;
    const ctx = this.chunks[cy * this.cw + cx].getContext('2d');
    px(ctx, wx - cx * CSp, wy - cy * CSp, w, h, color);
  }
  paintWorldPixel(wx, wy, color, size = 1) { this.paintWorldRect(Math.floor(wx), Math.floor(wy), size, size, color); }

  drawGround(ctx, camX, camY, vw, vh) {
    const CSp = this.CS * 16;
    const cx0 = Math.max(0, Math.floor(camX / CSp)), cy0 = Math.max(0, Math.floor(camY / CSp));
    const cx1 = Math.min(this.cw - 1, Math.floor((camX + vw) / CSp)), cy1 = Math.min(this.ch - 1, Math.floor((camY + vh) / CSp));
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      ctx.drawImage(this.chunks[cy * this.cw + cx], cx * CSp - camX, cy * CSp - camY);
    }
  }

  /** Mini-Map: 1 Pixel pro Kachel. */
  buildMinimap() {
    const [c, ctx] = makeCanvas(MAP_W, MAP_H);
    const img = ctx.createImageData(MAP_W, MAP_H);
    for (let i = 0; i < MAP_W * MAP_H; i++) {
      const col = parseInt(MINI_COLORS[this.ground[i]].slice(1), 16);
      img.data[i * 4] = (col >> 16) & 255; img.data[i * 4 + 1] = (col >> 8) & 255; img.data[i * 4 + 2] = col & 255; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    for (const o of this.objects) {
      if (o.kind === 'house' && o.solid) px(ctx, o.solid.x, o.solid.y, o.solid.w, o.solid.h, o.sprite === 'house_dean' ? '#ffcc33' : '#9a3a2a');
    }
    this.minimap = c;
  }
}
