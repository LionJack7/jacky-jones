// =============================================================
//  player.js – Dean, Boris und Max
//
//  • CHARACTERS: Aussehen + Texte der drei Figuren (nach dem Foto)
//  • paintCharacter(): zeichnet jede Figur Pixel für Pixel
//  • Sprite-Sheet je Figur: 'char_dean', 'char_boris', 'char_max'
//      Zelle 24×24 px, 11 Spalten × 4 Zeilen
//      Zeilen:  0=unten  1=oben  2=links  3=rechts
//      Spalten: 0-1 stehen · 2-5 laufen · 6-8 schlagen · 9 getroffen · 10 K.O.
//  • Hero: eine Figur im Spiel – entweder vom Spieler gesteuert oder per KI
// =============================================================
import { TILE, clamp, dist, rand, dirFromVec, DIR_VEC, makeCanvas, px } from './utils.js';
import { defineSprite, getSprite, getFlash } from './sprites.js';
import { Input } from './input.js';
import { Audio } from './audio.js';

export const CELL = 24;
export const SHEET_COLS = 11;
export const FRAMES = { idle: 0, walk: 2, attack: 6, hurt: 9, ko: 10 };

/** Die drei Figuren. Stärken/Schwächen sind NUR Text (kein Gameplay-Einfluss). */
export const CHARACTERS = {
  dean: {
    id: 'dean', name: 'Dean',
    skin: '#f0c6a4', skinD: '#d6a27e', hair: '#6e4a2c', hairL: '#93683f', hairD: '#4a301c',
    shirt: '#1a1a20', shirtL: '#2e2e38', pants: '#2a3348', pantsD: '#1d2434', shoe: '#121212',
    strengths: 'Hat Jacky schon 2× besiegt, wohnt in Schmerzke.',
    weaknesses: 'Wird zu schnell zu high.',
  },
  boris: {
    id: 'boris', name: 'Boris',
    skin: '#c48a62', skinD: '#a66e4a', hair: '#141010', hairL: '#3a302c', hairD: '#0a0808',
    shirt: '#16161c', shirtL: '#2c2c36', pants: '#24242c', pantsD: '#18181e', shoe: '#0e0e0e',
    strengths: 'Kann gut bauen.',
    weaknesses: 'Zerbrechlich.',
  },
  max: {
    id: 'max', name: 'Max',
    skin: '#f2caae', skinD: '#dcaa8c', hair: '#2a1c16', hairL: '#4a3428', hairD: '#170e0a',
    shirt: '#e8e8ea', shirtL: '#ffffff', shirtD: '#c4c4cc', pants: '#343a4c', pantsD: '#262b3a', shoe: '#1a1a1a',
    cheek: '#e47c70',
    strengths: 'Gamer.',
    weaknesses: 'Kennt keine frische Luft.',
  },
};
export const CHAR_ORDER = ['dean', 'boris', 'max'];

// =============================================================
//  Pixel-Zeichnung einer Figur
// =============================================================
/**
 * @param ctx  Zeichenfläche (auf Zelle verschoben)
 * @param c    Figur aus CHARACTERS
 * @param dir  0=unten 1=oben 2=links (rechts = gespiegelt)
 * @param pose { bob, lStep, rStep, armSwing, punch(0..2|-1), hurt, ko }
 */
function paintCharacter(ctx, c, dir, pose) {
  const P = (x, y, w, h, col) => px(ctx, x, y, w, h, col);
  const b = pose.bob || 0;
  const id = c.id;
  const shirtD = c.shirtD || '#0c0c10';

  // Schatten
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(7, 22, 10, 2); ctx.fillRect(6, 23, 12, 1);

  if (dir === 0 || dir === 1) {
    // ---------- vorne / hinten ----------
    // Beine
    const lU = pose.lStep || 0, rU = pose.rStep || 0;
    P(8, 19, 3, 3 - lU, c.pants); P(8, 22 - lU, 3, 2, c.shoe);
    P(13, 19, 3, 3 - rU, c.pants); P(13, 22 - rU, 3, 2, c.shoe);
    P(10, 19, 1, 2, c.pantsD); P(13, 19, 1, 2, c.pantsD);
    // Oberkörper
    P(7, 13 + b, 10, 7, c.shirt);
    P(7, 13 + b, 10, 1, c.shirtL);
    P(16, 14 + b, 1, 6, shirtD);
    P(7, 19 + b, 10, 1, c.pantsD); // Gürtel/Saum
    if (dir === 0) {
      if (id === 'boris') { // Polo: Kragen, Knopfleiste, goldenes Logo
        P(9, 13 + b, 2, 1, '#3a3a46'); P(13, 13 + b, 2, 1, '#3a3a46');
        P(11, 13 + b, 2, 3, '#0a0a0e');
        P(13, 15 + b, 2, 2, '#d8b23c'); P(14, 15 + b, 1, 1, '#f4d870'); P(13, 17 + b, 2, 1, '#b0202a');
      }
      if (id === 'max') { // Schriftzug auf dem weißen Shirt
        P(8, 15 + b, 3, 1, '#2a2a2a'); P(12, 15 + b, 4, 1, '#2a2a2a');
        P(8, 17 + b, 2, 1, '#2a2a2a'); P(11, 17 + b, 4, 1, '#2a2a2a');
        P(9, 18 + b, 5, 1, '#5a5a5a');
      }
      if (id === 'dean') { P(11, 13 + b, 2, 1, c.skinD); }
    }
    // Arme (Ärmel + Unterarm + Hand)
    const swing = pose.armSwing || 0;
    const arm = (x, dy, punching) => {
      if (punching) return;
      P(x, 14 + b + dy, 2, 2, c.shirt);
      P(x, 16 + b + dy, 2, 3, c.skin);
      P(x, 19 + b + dy, 2, 1, c.skinD);
    };
    const punchArm = pose.punch >= 0 ? (dir === 0 ? 'r' : 'l') : null;
    arm(5, swing, punchArm === 'l');
    arm(17, -swing, punchArm === 'r');
    if (pose.punch >= 0) {
      const ext = pose.punch === 1 ? 4 : pose.punch === 0 ? -1 : 2;
      const ax = punchArm === 'r' ? 16 : 6;
      if (dir === 0) { // Schlag nach unten (zur Kamera)
        P(ax, 15 + b, 2, 2, c.shirt);
        P(ax, 17 + b, 2, 2 + ext, c.skin);
        P(ax - 1, 18 + b + ext, 3, 3, c.skin); P(ax - 1, 20 + b + ext, 3, 1, c.skinD);
      } else { // Schlag nach oben
        P(ax, 12 + b - ext, 2, 4 + ext, c.skin);
        P(ax, 14 + b, 2, 2, c.shirt);
        P(ax - 1, 10 + b - ext, 3, 3, c.skin);
      }
    }
    // Kopf
    const hx = id === 'max' ? 6 : 7, hw = id === 'max' ? 12 : 10;
    const hy = 3 + b;
    P(hx + 1, hy, hw - 2, 10, c.skin);
    P(hx, hy + 1, hw, 8, c.skin);
    if (id === 'max') P(hx, hy + 9, hw, 1, c.skin);
    P(hx + hw - 1, hy + 2, 1, 7, c.skinD);
    P(hx + 1, hy + 9, hw - 2, 1, c.skinD);
    P(11, 12 + b, 2, 2, c.skinD); // Hals

    if (dir === 0) {
      // Gesicht
      const eyeY = 8 + b;
      const eL = id === 'max' ? 9 : 9, eR = id === 'max' ? 14 : 14;
      if (pose.ko) {
        P(eL - 1, eyeY - 1, 1, 1, '#1a1410'); P(eL + 1, eyeY - 1, 1, 1, '#1a1410'); P(eL, eyeY, 1, 1, '#1a1410'); P(eL - 1, eyeY + 1, 1, 1, '#1a1410'); P(eL + 1, eyeY + 1, 1, 1, '#1a1410');
        P(eR - 1, eyeY - 1, 1, 1, '#1a1410'); P(eR + 1, eyeY - 1, 1, 1, '#1a1410'); P(eR, eyeY, 1, 1, '#1a1410'); P(eR - 1, eyeY + 1, 1, 1, '#1a1410'); P(eR + 1, eyeY + 1, 1, 1, '#1a1410');
        P(11, 11 + b, 2, 1, '#c04050'); P(12, 12 + b, 1, 1, '#e06070'); // Zunge
      } else if (pose.hurt) {
        P(eL - 1, eyeY + 1, 3, 1, '#1a1410'); P(eR - 1, eyeY + 1, 3, 1, '#1a1410');
        P(11, 11 + b, 2, 2, '#5a2020');
      } else {
        P(eL, eyeY, 1, 2, '#1a1410'); P(eR, eyeY, 1, 2, '#1a1410');
        // Augen leicht rot (high)
        P(eL - 1, eyeY + 1, 1, 1, '#e8b0a0'); P(eR + 1, eyeY + 1, 1, 1, '#e8b0a0');
        P(11, 10 + b, 1, 1, c.skinD); // Nase
        if (id === 'boris') { P(10, 11 + b, 4, 1, '#2e1e16'); P(11, 12 + b, 2, 1, '#8a4a3a'); }
        else P(10, 12 + b, 4, 1, '#a0584a');
      }
      if (id === 'max') { P(7, 10 + b, 2, 1, c.cheek); P(15, 10 + b, 2, 1, c.cheek); }
      if (id === 'dean') { P(8, 10 + b, 1, 1, '#e8a890'); P(15, 10 + b, 1, 1, '#e8a890'); }
      // Haare vorne
      paintHairFront(P, c, b);
    } else {
      paintHairBack(P, c, b);
    }
  } else {
    // ---------- Seitenansicht (links) ----------
    const step = pose.sideStep || 0; // -1, 0, 1
    // hinteres Bein, vorderes Bein
    const legA = 10 + step * 2, legB = 10 - step * 2;
    P(legB, 19, 3, 3, c.pantsD); P(legB - 1, 22, 4, 2, c.shoe);
    P(legA, 19, 3, 3, c.pants); P(legA - 1, 22, 4, 2, c.shoe);
    // Körper
    P(8, 13 + b, 8, 7, c.shirt);
    P(8, 13 + b, 8, 1, c.shirtL);
    P(15, 14 + b, 1, 6, shirtD);
    P(8, 19 + b, 8, 1, c.pantsD);
    if (id === 'boris') { P(8, 13 + b, 2, 2, '#3a3a46'); }
    if (id === 'max') { P(9, 15 + b, 2, 1, '#2a2a2a'); P(9, 17 + b, 2, 1, '#2a2a2a'); }
    // Kopf
    const hx = id === 'max' ? 6 : 7, hw = id === 'max' ? 10 : 9;
    const hy = 3 + b;
    P(hx + 1, hy, hw - 2, 10, c.skin);
    P(hx, hy + 1, hw, 8, c.skin);
    P(hx - 1, hy + 6, 1, 2, c.skin);          // Nase
    P(hx + 1, hy + 9, hw - 2, 1, c.skinD);
    P(11, 12 + b, 3, 2, c.skinD);
    if (pose.ko) { P(hx + 1, hy + 4, 3, 1, '#1a1410'); P(hx + 2, hy + 3, 1, 3, '#1a1410'); }
    else if (pose.hurt) P(hx + 1, hy + 5, 3, 1, '#1a1410');
    else P(hx + 2, hy + 5, 1, 2, '#1a1410');
    if (id === 'boris') P(hx, hy + 8, 3, 1, '#2e1e16');
    else P(hx, hy + 9, 2, 1, '#a0584a');
    if (id === 'max') P(hx + 2, hy + 7, 2, 1, c.cheek);
    P(hx + 5, hy + 5, 1, 2, c.skinD); // Ohr
    paintHairSide(P, c, b, hx, hw);
    // Arm
    if (pose.punch >= 0) {
      const ext = pose.punch === 1 ? 5 : pose.punch === 0 ? -1 : 2;
      P(7 - ext, 15 + b, 6 + ext, 2, c.skin);
      P(10, 14 + b, 3, 3, c.shirt);
      P(4 - ext, 14 + b, 3, 3, c.skin); P(4 - ext, 16 + b, 3, 1, c.skinD);
    } else {
      const sw = pose.armSwing || 0;
      P(11 + sw, 14 + b, 3, 2, c.shirt);
      P(11 + sw, 16 + b, 2, 3, c.skin);
      P(11 + sw, 19 + b, 2, 1, c.skinD);
    }
  }
}

/** Haare von vorne (Unterschied zwischen den Figuren!) */
function paintHairFront(P, c, b) {
  const y = b;
  if (c.id === 'dean') { // mittelbraun, wellig, zerzaust
    P(7, 1 + y, 10, 5, c.hair); P(6, 2 + y, 12, 3, c.hair);
    P(8, 0 + y, 1, 1, c.hair); P(11, 0 + y, 2, 1, c.hair); P(15, 0 + y, 1, 1, c.hair);
    P(6, 5 + y, 1, 4, c.hair); P(17, 5 + y, 1, 3, c.hair);
    P(7, 6 + y, 2, 1, c.hair); P(10, 6 + y, 1, 1, c.hair); P(12, 6 + y, 2, 1, c.hair); P(15, 6 + y, 2, 1, c.hair);
    P(9, 2 + y, 2, 1, c.hairL); P(13, 1 + y, 2, 1, c.hairL); P(8, 4 + y, 1, 1, c.hairL); P(15, 3 + y, 1, 1, c.hairL); P(11, 3 + y, 1, 1, c.hairL);
    P(7, 5 + y, 10, 1, c.hairD); P(9, 5 + y, 1, 1, c.hair); P(14, 5 + y, 1, 1, c.hair);
  } else if (c.id === 'boris') { // schwarz, glatt, Pony
    P(7, 1 + y, 10, 6, c.hair); P(6, 2 + y, 12, 5, c.hair);
    P(6, 7 + y, 1, 4, c.hair); P(17, 7 + y, 1, 4, c.hair);
    P(7, 7 + y, 10, 1, c.hair);                       // gerader Pony
    P(9, 2 + y, 5, 1, c.hairL); P(8, 3 + y, 1, 1, c.hairL);
    P(8, 7 + y, 1, 1, c.hairD); P(11, 7 + y, 1, 1, c.hairD); P(14, 7 + y, 1, 1, c.hairD);
  } else { // Max: dunkle Locken, voluminös
    P(5, 1 + y, 14, 6, c.hair); P(4, 2 + y, 16, 5, c.hair); P(6, 0 + y, 12, 1, c.hair);
    P(4, 7 + y, 2, 3, c.hair); P(18, 7 + y, 2, 3, c.hair);
    for (let x = 6; x < 18; x += 2) P(x, 7 + y, 1, 1, c.hair);
    // Locken: kleine "C"-Kringel statt Gitter
    for (const [cx_, cy_] of [[6, 1], [10, 0], [14, 1], [17, 3], [5, 4], [9, 3], [13, 4], [16, 6], [7, 6], [11, 6]]) {
      P(cx_, cy_ + y, 2, 1, c.hairL); P(cx_, cy_ + 1 + y, 1, 1, c.hairL); P(cx_ + 1, cy_ + 1 + y, 1, 1, c.hairD);
    }
    P(4, 1 + y, 1, 1, c.hair); P(19, 3 + y, 1, 1, c.hairD);
  }
}
function paintHairBack(P, c, b) {
  const y = b;
  if (c.id === 'dean') {
    P(7, 1 + y, 10, 10, c.hair); P(6, 2 + y, 12, 7, c.hair);
    P(8, 0 + y, 1, 1, c.hair); P(12, 0 + y, 2, 1, c.hair);
    P(9, 3 + y, 2, 1, c.hairL); P(13, 5 + y, 2, 1, c.hairL); P(8, 7 + y, 1, 1, c.hairL);
    P(8, 10 + y, 8, 1, c.hairD);
  } else if (c.id === 'boris') {
    P(7, 1 + y, 10, 11, c.hair); P(6, 2 + y, 12, 9, c.hair);
    P(9, 3 + y, 5, 1, c.hairL);
  } else {
    P(5, 0 + y, 14, 11, c.hair); P(4, 2 + y, 16, 8, c.hair);
    for (const [cx_, cy_] of [[6, 1], [10, 0], [14, 1], [17, 3], [5, 4], [9, 3], [13, 4], [16, 7], [7, 7], [11, 8], [14, 9]]) {
      P(cx_, cy_ + y, 2, 1, c.hairL); P(cx_, cy_ + 1 + y, 1, 1, c.hairL); P(cx_ + 1, cy_ + 1 + y, 1, 1, c.hairD);
    }
  }
}
function paintHairSide(P, c, b, hx, hw) {
  const y = b;
  if (c.id === 'dean') {
    P(hx, 1 + y, hw + 1, 4, c.hair); P(hx + 3, 4 + y, hw - 2, 5, c.hair);
    P(hx - 1, 3 + y, 3, 2, c.hair); P(hx + 2, 0 + y, 2, 1, c.hair); P(hx + 6, 0 + y, 1, 1, c.hair);
    P(hx + 3, 2 + y, 2, 1, c.hairL); P(hx + 6, 4 + y, 1, 1, c.hairL);
    P(hx + 5, 5 + y, 1, 2, c.skinD);
  } else if (c.id === 'boris') {
    P(hx, 1 + y, hw + 1, 5, c.hair); P(hx + 4, 5 + y, hw - 3, 6, c.hair);
    P(hx - 1, 4 + y, 3, 3, c.hair); // Pony vorne
    P(hx + 2, 2 + y, 4, 1, c.hairL);
  } else {
    P(hx - 1, 0 + y, hw + 3, 6, c.hair); P(hx + 3, 5 + y, hw - 1, 6, c.hair); P(hx - 1, 5 + y, 2, 2, c.hair);
    for (const [cx_, cy_] of [[0, 0], [4, 1], [8, 0], [2, 3], [6, 3], [9, 5], [5, 7], [8, 8]]) {
      P(hx + cx_, cy_ + y, 2, 1, c.hairL); P(hx + cx_, cy_ + 1 + y, 1, 1, c.hairL);
    }
  }
}

/** Erzeugt das komplette Sprite-Sheet einer Figur. */
function buildSheet(ctx, c) {
  const poseFor = (col) => {
    if (col <= 1) return { bob: col, punch: -1 };
    if (col <= 5) {
      const f = col - 2;
      return { bob: f % 2, lStep: f === 2 ? 1 : 0, rStep: f === 0 ? 1 : 0, armSwing: f === 0 ? 1 : f === 2 ? -1 : 0, sideStep: f === 0 ? 1 : f === 2 ? -1 : 0, punch: -1 };
    }
    if (col <= 8) return { bob: 0, punch: col - 6 };
    if (col === 9) return { bob: 0, punch: -1, hurt: true };
    return { bob: 0, punch: -1, ko: true };
  };
  for (let dir = 0; dir < 4; dir++) {
    for (let col = 0; col < SHEET_COLS; col++) {
      const pose = poseFor(col);
      ctx.save();
      if (col === 10) {
        // K.O.: liegende Figur (90° gedreht)
        const [tmp, tctx] = makeCanvas(CELL, CELL);
        paintCharacter(tctx, c, 0, pose);
        ctx.translate(col * CELL + CELL / 2, dir * CELL + CELL / 2 + 6);
        ctx.rotate(dir === 2 ? Math.PI / 2 : -Math.PI / 2);
        ctx.drawImage(tmp, -CELL / 2, -CELL / 2);
      } else if (dir === 3) {
        // rechts = links gespiegelt
        ctx.translate(col * CELL + CELL, dir * CELL);
        ctx.scale(-1, 1);
        paintCharacter(ctx, c, 2, pose);
      } else {
        ctx.translate(col * CELL, dir * CELL);
        if (col === 9) ctx.translate(dir === 0 ? 0 : 0, dir === 0 ? -1 : 1);
        paintCharacter(ctx, c, dir, pose);
      }
      ctx.restore();
    }
  }
}

for (const id of CHAR_ORDER) {
  defineSprite('char_' + id, CELL * SHEET_COLS, CELL * 4, (ctx) => buildSheet(ctx, CHARACTERS[id]));
}

/** Zeichnet ein Einzelbild einer Figur (auch für Menüs / HUD). */
export function drawCharFrame(ctx, id, dir, col, x, y, scale = 1, flash = null) {
  const img = flash ? getFlash('char_' + id, flash) : getSprite('char_' + id);
  ctx.drawImage(img, col * CELL, dir * CELL, CELL, CELL, Math.round(x), Math.round(y), CELL * scale, CELL * scale);
}

// =============================================================
//  Hero – eine Figur im Spiel
// =============================================================
export class Hero {
  constructor(id, isPlayer, slot) {
    this.id = id;
    this.def = CHARACTERS[id];
    this.isPlayer = isPlayer;
    this.slot = slot;           // Position in der Formation (für KI)
    this.team = 'hero';
    this.maxHp = 100;
    this.reset(0, 0);
  }

  /** Setzt die Figur zurück (Rundenstart zuhause). */
  reset(x, y) {
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.dir = 0;
    this.hp = this.maxHp;
    this.state = 'idle'; this.stateT = 0; this.animT = 0;
    this.attackCd = 0; this.invuln = 0; this.flash = 0;
    this.ko = false;
    this.hitDone = true;
    this.knockX = 0; this.knockY = 0;
    this.stuckT = 0; this.detour = null;
    this.shield = 0; this.boost = 0;
    this.radius = 6;
    this.scripted = null; // Für Zwischensequenzen
  }

  get cx() { return this.x; }
  get cy() { return this.y - 9; }

  update(dt, game) {
    this.animT += dt;
    this.stateT += dt;
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.shield = Math.max(0, this.shield - dt);
    this.boost = Math.max(0, this.boost - dt);
    if (this.ko) { this.state = 'ko'; return; }

    // Rückstoß
    if (this.knockX || this.knockY) {
      game.map.move(this, this.knockX * dt, this.knockY * dt);
      this.knockX *= Math.pow(0.0005, dt); this.knockY *= Math.pow(0.0005, dt);
      if (Math.abs(this.knockX) + Math.abs(this.knockY) < 4) this.knockX = this.knockY = 0;
    }

    if (this.state === 'hurt' && this.stateT > 0.22) this.state = 'idle';
    if (this.state === 'attack') {
      if (!this.hitDone && this.stateT >= 0.08) { this.hitDone = true; this.doHit(game); }
      if (this.stateT >= 0.27) this.state = 'idle';
    }

    let mx = 0, my = 0;
    if (this.scripted) {
      // Zwischensequenz: zu einem Punkt laufen
      const d = dist(this.x, this.y, this.scripted.x, this.scripted.y);
      if (d > 2) { mx = (this.scripted.x - this.x) / d; my = (this.scripted.y - this.y) / d; }
      else if (this.scripted.face !== undefined) this.dir = this.scripted.face;
    } else if (game.controlLocked) {
      mx = my = 0;
    } else if (this.isPlayer) {
      const a = Input.axis();
      mx = a.x; my = a.y;
      if (game.curse && game.curse.type === 'reverse') { mx = -mx; my = -my; }
      if (Input.pressed('attack')) this.startAttack(game);
    } else {
      [mx, my] = this.think(dt, game);
    }

    // Bewegung
    let speed = 72;
    if (game.curse && game.curse.type === 'slow') speed *= 0.5;
    if (game.inSmoke && game.inSmoke(this)) speed *= 0.7;
    if (!this.isPlayer && !this.scripted) speed *= this.catchUp || 1;
    if (this.state === 'attack') speed *= 0.35;
    if (this.state === 'hurt') speed *= 0.4;
    const moving = Math.abs(mx) + Math.abs(my) > 0.1;
    if (moving) {
      if (this.state !== 'attack') this.dir = dirFromVec(mx, my);
      const ox = this.x, oy = this.y;
      game.map.move(this, mx * speed * dt, my * speed * dt);
      const moved = Math.abs(this.x - ox) + Math.abs(this.y - oy);
      this.stuckT = moved < speed * dt * 0.2 ? this.stuckT + dt : 0;
      if (this.state === 'idle' || this.state === 'walk') this.state = 'walk';
    } else if (this.state === 'walk') this.state = 'idle';

    // Arena-Grenze beim Bossfight
    if (game.arenaLock) {
      const A = game.map.arena;
      const d = dist(this.x, this.y, A.x, A.y);
      if (d > A.r) { this.x = A.x + ((this.x - A.x) / d) * A.r; this.y = A.y + ((this.y - A.y) / d) * A.r; }
    }
  }

  /** KI der Begleiter: folgen und den nächsten Gegner angreifen. */
  think(dt, game) {
    const leader = game.player;
    this.catchUp = 1;
    const dl = dist(this.x, this.y, leader.x, leader.y);
    // Zu weit weg (hängen geblieben)? → zur Gruppe teleportieren
    if (dl > 230 || this.stuckT > 1.6) {
      const p = game.findFreeSpot(leader.x - DIR_VEC[leader.dir][0] * 16 + (this.slot ? 10 : -10), leader.y - DIR_VEC[leader.dir][1] * 16);
      if (p) {
        game.fx.smokeBurst(this.x, this.y - 8, 6, '#3a3442', 18, 5, 0.8);
        this.x = p.x; this.y = p.y; this.stuckT = 0;
        game.fx.smokeBurst(this.x, this.y - 8, 6, '#3a3442', 18, 5, 0.8);
      }
      return [0, 0];
    }
    // Umweg, falls blockiert
    if (this.detour) {
      this.detour.t -= dt;
      if (this.detour.t <= 0) this.detour = null; else return [this.detour.x, this.detour.y];
    }
    if (this.stuckT > 0.45) {
      const a = Math.random() < 0.5 ? 1 : -1;
      const toL = Math.atan2(leader.y - this.y, leader.x - this.x) + a * Math.PI / 2;
      this.detour = { x: Math.cos(toL), y: Math.sin(toL), t: 0.35 };
      this.stuckT = 0.5;
    }
    // Ziel suchen
    let target = null, best = 120;
    for (const e of game.allEnemies()) {
      if (e.dead || e.untargetable) continue;
      const d = dist(this.x, this.y, e.x, e.y);
      if (d < best && dist(leader.x, leader.y, e.x, e.y) < 170) { best = d; target = e; }
    }
    if (target) {
      const side = this.slot === 1 ? -1 : 1;
      const tx = target.x + side * 10, ty = target.y + 2;
      const d = dist(this.x, this.y, tx, ty);
      if (best < 20 + (target.radius || 6)) {
        this.dir = dirFromVec(target.x - this.x, target.y - this.y);
        if (this.attackCd <= 0 && this.state !== 'attack') this.startAttack(game, true);
        return [0, 0];
      }
      if (dl > 140) this.catchUp = 1.2;
      return d > 2 ? [(tx - this.x) / d, (ty - this.y) / d] : [0, 0];
    }
    // Formation hinter dem Anführer
    const back = DIR_VEC[leader.dir];
    const side = this.slot === 1 ? -1 : 1;
    const fx = leader.x - back[0] * 16 + back[1] * side * 14 + (back[1] === 0 ? 0 : 0);
    const fy = leader.y - back[1] * 14 + back[0] * side * 12;
    const d = dist(this.x, this.y, fx, fy);
    if (d < 6) { this.dir = leader.dir; return [0, 0]; }
    if (dl > 70) this.catchUp = 1.3;
    return [(fx - this.x) / d, (fy - this.y) / d];
  }

  startAttack(game, isAI = false) {
    if (this.attackCd > 0 || this.ko) return;
    // Zielhilfe: nahen Gegner automatisch anvisieren
    let near = null, bd = 34;
    for (const e of game.allEnemies()) {
      if (e.dead) continue;
      const d = dist(this.x, this.y, e.x, e.y);
      if (d < bd) { bd = d; near = e; }
    }
    if (near) this.dir = dirFromVec(near.x - this.x, near.y - this.y);
    this.state = 'attack'; this.stateT = 0; this.hitDone = false;
    this.attackCd = isAI ? 0.6 : 0.3;
    if (this.isPlayer) Audio.sfx('whiff');
  }

  doHit(game) {
    const [dx, dy] = DIR_VEC[this.dir];
    const hx = this.x + dx * 13, hy = this.y - 8 + dy * 11;
    let dmg = this.isPlayer ? 12 : 8;
    if (this.boost > 0) dmg *= 2;
    let hits = 0;
    for (const e of game.allEnemies()) {
      if (e.dead) continue;
      if (dist(hx, hy, e.cx, e.cy) < 14 + (e.radius || 6)) {
        e.takeDamage(dmg, this, game);
        hits++;
      }
    }
    if (hits) {
      Audio.sfx('punch');
      game.fx.sparks(hx, hy, 6, this.boost > 0 ? [255, 60, 40] : [255, 230, 150], 70);
      if (this.isPlayer) game.shake(1.5, 0.08);
    }
  }

  /** Schaden nehmen. Gibt true zurück, wenn Schaden ankam. */
  takeDamage(amount, fromX, fromY, game) {
    if (this.ko || this.invuln > 0 || game.godMode) return false;
    if (this.shield > 0) {
      game.fx.sparks(this.x, this.y - 10, 5, [120, 200, 255], 50);
      return false;
    }
    this.hp -= amount;
    this.invuln = 0.6;
    this.flash = 0.15;
    const d = Math.max(1, dist(fromX, fromY, this.x, this.y));
    this.knockX = ((this.x - fromX) / d) * 110; this.knockY = ((this.y - fromY) / d) * 110;
    game.fx.floatText(this.x, this.y - 28, '-' + Math.round(amount), '#ff6a5a');
    if (this.hp <= 0) {
      this.hp = 0; this.ko = true; this.state = 'ko';
      Audio.sfx('ko');
      game.fx.smokeBurst(this.x, this.y - 6, 8, '#4a4450', 20, 6, 1.2);
      game.onHeroKO(this);
    } else {
      this.state = 'hurt'; this.stateT = 0;
      Audio.sfx('hurt');
      if (this.isPlayer) game.shake(3, 0.18);
    }
    return true;
  }

  frameCol() {
    switch (this.state) {
      case 'walk': return FRAMES.walk + (Math.floor(this.animT * 9) % 4);
      case 'attack': return FRAMES.attack + Math.min(2, Math.floor(this.stateT / 0.09));
      case 'hurt': return FRAMES.hurt;
      case 'ko': return FRAMES.ko;
      default: return FRAMES.idle + (Math.floor(this.animT * 1.6) % 2);
    }
  }

  draw(ctx, camX, camY, t) {
    if (this.invuln > 0 && !this.ko && Math.floor(t * 20) % 2 === 0 && this.state !== 'hurt') return;
    const x = Math.round(this.x - camX - CELL / 2), y = Math.round(this.y - camY - CELL + 1);
    const dir = this.ko ? (this.dir === 2 ? 2 : 0) : this.dir;
    drawCharFrame(ctx, this.id, dir, this.frameCol(), x, y);
    if (this.flash > 0) {
      ctx.globalAlpha = 0.8;
      drawCharFrame(ctx, this.id, dir, this.frameCol(), x, y, 1, '#ffffff');
      ctx.globalAlpha = 1;
    }
    // Schlag-Effekt (Bogen)
    if (this.state === 'attack' && this.stateT < 0.2) {
      const [dx, dy] = DIR_VEC[this.dir];
      const k = this.stateT / 0.2;
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = this.boost > 0 ? '#ff5a3a' : '#f0f0ff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const cx = this.x - camX + dx * 10, cy = this.y - camY - 9 + dy * 9;
      const base = Math.atan2(dy, dx);
      ctx.arc(Math.round(cx), Math.round(cy), 8 + k * 4, base - 1.1, base + 1.1);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
}
