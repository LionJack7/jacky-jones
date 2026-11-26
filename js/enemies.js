// =============================================================
//  enemies.js – Jackys Gang und die beiden Hexen
//
//  Gang (normale Gegner):
//    • Rauchschatten  – schnell, schwach, schwebt durch Hecken
//    • Aschekrähe     – fliegt aus dem Wald, kreist und stürzt sich herab
//    • Stummelmonster – lebender Kippenstummel: langsam, viel Leben, schlägt hart
//  Hexen:
//    • Hexe Ost (lieb) – steht am Wegesrand, segnet die Gruppe
//    • Hexe West (böse) – fliegt übers Bild und verflucht die Gruppe
// =============================================================
import { clamp, dist, rand, choice, px, makeCanvas } from './utils.js';
import { defineSprite, getSprite, getFlash } from './sprites.js';
import { Audio } from './audio.js';

// =============================================================
//  Sprites
// =============================================================
function ellipse(ctx, cx, cy, rx, ry, col) {
  ctx.fillStyle = col;
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.25))));
    ctx.fillRect(cx - w, cy + y, w * 2 + 1, 1);
  }
}

// Rauchschatten: 5 Frames à 16×22 (0-3 schweben, 4 Angriff)
defineSprite('enemy_shade', 16 * 5, 22, (ctx) => {
  for (let f = 0; f < 5; f++) {
    ctx.save(); ctx.translate(f * 16, 0);
    const o = [0, 1, 2, 1, 0][f];
    // Rauchschwänze unten
    for (let i = 0; i < 4; i++) {
      const wx = 4 + i * 2 + ((f + i) % 2);
      px(ctx, wx, 15 + o, 2, 4 + ((f + i) % 3), 'rgba(28,22,38,0.75)');
    }
    // Körper (verjüngt nach unten)
    for (let y = 8; y < 17; y++) {
      const w = Math.round(5 - (y - 8) * 0.35);
      px(ctx, 8 - w, y + o, w * 2, 1, '#1c1626');
    }
    px(ctx, 3, 8 + o, 1, 6, '#3a2e4c');
    // Kopf
    ellipse(ctx, 8, 5 + o, 4, 4, '#1c1626');
    px(ctx, 5, 2 + o, 2, 1, '#3a2e4c');
    // Arme / Klauen
    if (f === 4) {
      px(ctx, 1, 6, 3, 1, '#1c1626'); px(ctx, 0, 4, 1, 3, '#1c1626');
      px(ctx, 12, 6, 3, 1, '#1c1626'); px(ctx, 15, 4, 1, 3, '#1c1626');
      px(ctx, 6, 7, 4, 2, '#6a0a14');
    } else {
      px(ctx, 2, 10 + o, 2, 4, '#1c1626'); px(ctx, 1, 13 + o, 1, 2, '#2a2236');
      px(ctx, 12, 10 + o, 2, 4, '#1c1626'); px(ctx, 14, 13 + o, 1, 2, '#2a2236');
    }
    // Augen
    px(ctx, 5, 5 + o, 2, 1, '#ff5a3a'); px(ctx, 9, 5 + o, 2, 1, '#ff5a3a');
    px(ctx, 5, 5 + o, 1, 1, '#ffd0a0'); px(ctx, 10, 5 + o, 1, 1, '#ffd0a0');
    ctx.restore();
  }
});

// Aschekrähe: 4 Frames à 18×14 (0-2 Flügelschlag, 3 Sturzflug)
defineSprite('enemy_crow', 18 * 4, 14, (ctx) => {
  for (let f = 0; f < 4; f++) {
    ctx.save(); ctx.translate(f * 18, 0);
    const body = '#262223', ash = '#6e6868', dark = '#141212';
    if (f === 3) {
      ellipse(ctx, 9, 7, 5, 2, body);
      px(ctx, 3, 5, 6, 2, dark); px(ctx, 2, 5, 2, 1, ash);
      ellipse(ctx, 14, 7, 2, 2, body); px(ctx, 16, 7, 2, 1, '#4a4646'); px(ctx, 14, 6, 1, 1, '#ff5030');
    } else {
      ellipse(ctx, 9, 8, 4, 2, body);
      ellipse(ctx, 13, 6, 2, 2, body);
      px(ctx, 15, 6, 2, 1, '#4a4646'); px(ctx, 13, 5, 1, 1, '#ff5030');
      px(ctx, 2, 8, 3, 2, body); px(ctx, 1, 9, 2, 1, ash); // Schwanz
      if (f === 0) { px(ctx, 6, 1, 3, 6, dark); px(ctx, 5, 0, 2, 2, ash); px(ctx, 9, 3, 2, 4, dark); }
      if (f === 1) { px(ctx, 3, 6, 12, 2, dark); px(ctx, 2, 6, 2, 1, ash); px(ctx, 14, 6, 2, 1, ash); }
      if (f === 2) { px(ctx, 6, 9, 3, 4, dark); px(ctx, 5, 12, 2, 2, ash); px(ctx, 9, 9, 2, 3, dark); }
    }
    ctx.restore();
  }
});

// Stummelmonster: 6 Frames à 20×28 (0-3 laufen, 4 ausholen, 5 zuschlagen)
defineSprite('enemy_stummel', 20 * 6, 28, (ctx) => {
  for (let f = 0; f < 6; f++) {
    ctx.save(); ctx.translate(f * 20, 0);
    const sq = f === 5 ? 2 : 0;          // gestaucht beim Schlag
    const top = 2 + sq;
    // Beine
    const l = f < 4 ? [0, 1, 0, -1][f] : 0;
    px(ctx, 6, 23 - Math.max(0, l), 3, 4 + Math.max(0, l), '#3a2a1a');
    px(ctx, 11, 23 - Math.max(0, -l), 3, 4 + Math.max(0, -l), '#3a2a1a');
    px(ctx, 5, 26, 4, 2, '#1e140c'); px(ctx, 11, 26, 4, 2, '#1e140c');
    // Filter (orange, gesprenkelt)
    px(ctx, 4, 14 + sq, 12, 10 - sq, '#d88a3a');
    for (let i = 0; i < 14; i++) px(ctx, 4 + ((i * 7) % 12), 15 + sq + ((i * 5) % (8 - sq)), 1, 1, '#a8602a');
    px(ctx, 4, 14 + sq, 12, 1, '#e8c060'); px(ctx, 15, 15 + sq, 1, 9 - sq, '#a8602a');
    // Papier
    px(ctx, 4, top + 3, 12, 11 - sq, '#e4e0d6'); px(ctx, 15, top + 3, 1, 11 - sq, '#b8b4aa');
    px(ctx, 4, top + 9, 12, 1, '#cfcac0');
    // Asche + Glut
    px(ctx, 4, top, 12, 3, '#6a6a6a'); px(ctx, 6, top - 1, 3, 1, '#7a7a7a'); px(ctx, 11, top - 1, 2, 1, '#5a5a5a');
    px(ctx, 5, top + 2, 2, 1, '#ff6a1a'); px(ctx, 9, top + 2, 3, 1, '#ffb040'); px(ctx, 13, top + 2, 2, 1, '#ff6a1a');
    // Gesicht
    const ey = top + 5;
    px(ctx, 6, ey, 2, 2, '#1a1010'); px(ctx, 12, ey, 2, 2, '#1a1010');
    px(ctx, 5, ey - 1, 3, 1, '#3a2a2a'); px(ctx, 12, ey - 1, 3, 1, '#3a2a2a');
    px(ctx, 7, ey + 4, 6, 1, '#3a1010');
    for (let x = 7; x < 13; x += 2) px(ctx, x, ey + 3, 1, 1, '#3a1010');
    // Arme
    if (f === 4) { px(ctx, 1, 4, 3, 8, '#5a3a22'); px(ctx, 16, 4, 3, 8, '#5a3a22'); }
    else if (f === 5) { px(ctx, 0, 18, 4, 6, '#5a3a22'); px(ctx, 16, 18, 4, 6, '#5a3a22'); }
    else { px(ctx, 2, 15, 2, 6, '#5a3a22'); px(ctx, 16, 15, 2, 6, '#5a3a22'); }
    ctx.restore();
  }
});

// Hexe Ost (lieb): 2 Frames à 22×32
defineSprite('witch_east', 22 * 2, 32, (ctx) => {
  for (let f = 0; f < 2; f++) {
    ctx.save(); ctx.translate(f * 22, f);
    // Robe
    for (let y = 15; y < 31 - f; y++) { const w = Math.round(4 + (y - 15) * 0.4); px(ctx, 10 - w, y, w * 2, 1, '#4a3a7a'); }
    px(ctx, 6, 22, 2, 8 - f, '#2f2450'); px(ctx, 9, 16, 2, 14 - f, '#5e4c94');
    // Haare (weiß)
    px(ctx, 5, 9, 2, 9, '#d8d8e8'); px(ctx, 13, 9, 2, 9, '#d8d8e8');
    // Gesicht
    px(ctx, 7, 9, 6, 6, '#d8e8c0'); px(ctx, 8, 11, 1, 1, '#2a3a2a'); px(ctx, 11, 11, 1, 1, '#2a3a2a'); px(ctx, 8, 13, 4, 1, '#a05a5a');
    px(ctx, 7, 12, 1, 1, '#f0a0a0'); px(ctx, 12, 12, 1, 1, '#f0a0a0');
    // Hut
    for (let y = 0; y < 8; y++) { const w = Math.round(y * 0.6); px(ctx, 10 - w + (y < 3 ? 2 - y : 0), y, w * 2 + 1, 1, '#3a2a5a'); }
    px(ctx, 3, 8, 15, 2, '#3a2a5a'); px(ctx, 6, 7, 9, 1, '#7ad07a');
    // Laterne
    px(ctx, 16, 15, 1, 3, '#5a5a5a'); px(ctx, 15, 18, 4, 5, '#3a3a3a'); px(ctx, 16, 19, 2, 3, '#d8ffa0');
    ctx.restore();
  }
});

// Hexe West (böse) auf dem Besen: 2 Frames à 36×26 (blickt nach rechts)
defineSprite('witch_west', 36 * 2, 26, (ctx) => {
  for (let f = 0; f < 2; f++) {
    ctx.save(); ctx.translate(f * 36, 0);
    // Besen
    px(ctx, 2, 18, 32, 2, '#6a4a2a'); px(ctx, 2, 18, 32, 1, '#8a6a3a');
    for (let i = 0; i < 6; i++) px(ctx, 0, 15 + i, 7 - (i % 2), 1, i % 2 ? '#c8a050' : '#a8802a');
    // Umhang flattert
    const fl = f ? 2 : 0;
    px(ctx, 6 + fl, 9, 8, 8, '#141018'); px(ctx, 4 + fl, 12, 4, 5, '#141018'); px(ctx, 6 + fl, 16, 8, 1, '#8a1a2a');
    // Körper
    px(ctx, 13, 8, 8, 10, '#141018'); px(ctx, 13, 17, 8, 1, '#8a1a2a');
    px(ctx, 20, 11, 6, 2, '#141018'); px(ctx, 25, 11, 2, 2, '#a8b890'); // Arm am Besen
    px(ctx, 17, 18, 3, 4, '#141018'); px(ctx, 19, 21, 3, 1, '#2a2020'); // Bein
    // Kopf
    px(ctx, 16, 2, 7, 7, '#a8b890'); px(ctx, 23, 5, 2, 1, '#a8b890'); px(ctx, 24, 6, 1, 1, '#a8b890'); // Nase
    px(ctx, 20, 4, 2, 1, '#ff2020'); px(ctx, 19, 7, 4, 1, '#3a1010');
    px(ctx, 13, 3, 4, 8, '#5a0e1a'); // rote Haare
    // Hut (nach hinten gebogen)
    px(ctx, 13, 1, 12, 2, '#141018');
    for (let i = 0; i < 6; i++) px(ctx, 16 - i, 1 - Math.floor(i / 2) - (i > 3 ? 1 : 0) + 0, 3, 1, '#141018');
    px(ctx, 9, -2 + 3, 3, 1, '#141018');
    ctx.restore();
  }
});

// =============================================================
//  Gegner-Typen
// =============================================================
export const ENEMY_TYPES = {
  shade: { name: 'Rauchschatten', hp: 18, speed: 60, dmg: 6, radius: 6, range: 15, windup: 0.35, cd: 1.0, score: 10, ghost: true, sprite: 'enemy_shade', fw: 16, fh: 22 },
  crow: { name: 'Aschekrähe', hp: 10, speed: 82, dmg: 5, radius: 5, range: 0, windup: 0, cd: 0, score: 15, flying: true, sprite: 'enemy_crow', fw: 18, fh: 14 },
  stummel: { name: 'Stummelmonster', hp: 70, speed: 28, dmg: 16, radius: 9, range: 22, windup: 0.7, cd: 1.6, score: 30, sprite: 'enemy_stummel', fw: 20, fh: 28 },
};

export class Enemy {
  /**
   * @param type  'shade' | 'crow' | 'stummel'
   * @param round aktuelle Runde (macht Gegner stärker)
   */
  constructor(type, x, y, round) {
    const T = ENEMY_TYPES[type];
    this.type = type; this.T = T;
    const mul = 1 + 0.3 * (round - 1);
    this.maxHp = this.hp = Math.round(T.hp * mul);
    this.dmg = T.dmg * (1 + 0.2 * (round - 1));
    this.speed = T.speed * (1 + 0.04 * Math.min(round - 1, 8));
    this.radius = T.radius;
    this.x = x; this.y = y;
    this.z = T.flying ? 30 : 0;     // Flughöhe
    this.state = 'spawn'; this.stateT = 0;
    this.animT = Math.random() * 4;
    this.cd = rand(0.3, 1);
    this.face = 1;
    this.flash = 0;
    this.knockX = 0; this.knockY = 0;
    this.dead = false;
    this.team = 'enemy';
    this.orbitA = rand(0, Math.PI * 2);
  }
  get cx() { return this.x; }
  get cy() { return this.y - (this.type === 'stummel' ? 12 : 8) - this.z * 0.5; }

  /** Nächster lebender Held (Spieler wird leicht bevorzugt). */
  pickTarget(game) {
    let best = null, bd = 1e9;
    for (const h of game.heroes) {
      if (h.ko) continue;
      const d = dist(this.x, this.y, h.x, h.y) * (h.isPlayer ? 0.8 : 1);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  update(dt, game) {
    this.animT += dt; this.stateT += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.cd = Math.max(0, this.cd - dt);
    if (this.state === 'die') { if (this.stateT > 0.35) this.dead = true; return; }
    if (this.state === 'spawn') { if (this.stateT > 0.5) this.state = 'chase'; else return; }
    // Rückstoß
    if (this.knockX || this.knockY) {
      if (this.T.ghost || this.T.flying) { this.x += this.knockX * dt; this.y += this.knockY * dt; }
      else game.map.move(this, this.knockX * dt, this.knockY * dt);
      const k = Math.pow(0.001, dt); this.knockX *= k; this.knockY *= k;
      if (Math.abs(this.knockX) + Math.abs(this.knockY) < 3) this.knockX = this.knockY = 0;
    }
    const target = this.pickTarget(game);
    if (!target) return;
    if (this.type === 'crow') return this.updateCrow(dt, game, target);

    const d = dist(this.x, this.y, target.x, target.y);
    this.face = target.x < this.x ? -1 : 1;
    if (this.state === 'chase') {
      if (d < this.T.range + 4 && this.cd <= 0) {
        this.state = 'windup'; this.stateT = 0;
        if (this.type === 'stummel') Audio.sfx('stummel');
      } else if (d > 8) {
        const mx = ((target.x - this.x) / d) * this.speed * dt, my = ((target.y - this.y) / d) * this.speed * dt;
        // leichtes Ausweichen voneinander
        let sx = 0, sy = 0;
        for (const o of game.enemies) {
          if (o === this || o.dead || o.type === 'crow') continue;
          const od = dist(this.x, this.y, o.x, o.y);
          if (od < 12 && od > 0.01) { sx += (this.x - o.x) / od; sy += (this.y - o.y) / od; }
        }
        if (this.T.ghost) { this.x += mx + sx * 0.6; this.y += my + sy * 0.6; }
        else game.map.move(this, mx + sx * 0.4, my + sy * 0.4);
      }
    } else if (this.state === 'windup') {
      if (this.stateT >= this.T.windup) {
        this.state = 'attack'; this.stateT = 0;
        const reach = this.T.range + 6;
        for (const h of game.heroes) {
          if (!h.ko && dist(this.x, this.y, h.x, h.y) < reach) h.takeDamage(this.dmg, this.x, this.y, game);
        }
        if (this.type === 'stummel') {
          game.shake(3, 0.2);
          game.fx.smokeBurst(this.x, this.y - 2, 8, '#6a6a6a', 30, 4, 0.7);
          game.fx.sparks(this.x, this.y - 22, 6, [255, 120, 40], 50);
        }
      }
    } else if (this.state === 'attack') {
      if (this.stateT > 0.3) { this.state = 'chase'; this.cd = this.T.cd; }
    }
    // Stummel qualmt
    if (this.type === 'stummel' && Math.random() < dt * 6) {
      game.fx.spawn({ kind: 'smoke', x: this.x + rand(-3, 3), y: this.y - 26, vy: -14, vx: rand(-4, 4), size: 2, grow: 4, color: '#8a8a90', life: 1.2, alpha: 0.5 });
    }
    if (this.type === 'shade' && Math.random() < dt * 8) {
      game.fx.spawn({ kind: 'smoke', x: this.x + rand(-4, 4), y: this.y - 2, vy: -6, size: 2, grow: 3, color: '#1c1626', life: 0.7, alpha: 0.6 });
    }
  }

  /** Krähe: kreist über dem Ziel und stürzt sich dann herab. */
  updateCrow(dt, game, target) {
    if (this.state === 'chase') { this.state = 'circle'; this.stateT = 0; this.circleTime = rand(1.4, 2.8); }
    if (this.state === 'circle') {
      this.orbitA += dt * 2.2;
      const ox = target.x + Math.cos(this.orbitA) * 38, oy = target.y + Math.sin(this.orbitA) * 22;
      const d = dist(this.x, this.y, ox, oy);
      if (d > 1) { this.x += ((ox - this.x) / d) * Math.min(d, this.speed * dt * 1.3); this.y += ((oy - this.y) / d) * Math.min(d, this.speed * dt * 1.3); }
      this.z += (26 - this.z) * dt * 3;
      this.face = Math.cos(this.orbitA + Math.PI / 2) < 0 ? -1 : 1;
      if (this.stateT > this.circleTime) {
        this.state = 'dive'; this.stateT = 0;
        const d2 = Math.max(1, dist(this.x, this.y, target.x, target.y));
        this.dvx = ((target.x - this.x) / d2) * 165; this.dvy = ((target.y - this.y) / d2) * 165;
        this.face = this.dvx < 0 ? -1 : 1;
        this.hitDone = false;
        Audio.sfx('crow');
      }
    } else if (this.state === 'dive') {
      this.x += this.dvx * dt; this.y += this.dvy * dt;
      this.z = Math.max(4, this.z - dt * 90);
      if (!this.hitDone) {
        for (const h of game.heroes) {
          if (!h.ko && dist(this.x, this.y, h.x, h.y) < 12) { h.takeDamage(this.dmg, this.x, this.y, game); this.hitDone = true; break; }
        }
      }
      if (Math.random() < dt * 30) game.fx.spawn({ kind: 'ash', x: this.x, y: this.y - this.z, vy: 10, vx: rand(-8, 8), color: '#8a8484', life: 0.8 });
      if (this.stateT > 0.6) { this.state = 'circle'; this.stateT = 0; this.circleTime = rand(1.6, 3); }
    }
  }

  takeDamage(dmg, src, game) {
    if (this.dead || this.state === 'die') return;
    this.hp -= dmg;
    this.flash = 0.12;
    const d = Math.max(1, dist(src.x, src.y, this.x, this.y));
    const kb = this.type === 'stummel' ? 40 : 140;
    this.knockX = ((this.x - src.x) / d) * kb; this.knockY = ((this.y - src.y) / d) * kb;
    game.fx.floatText(this.x, this.y - 30 - this.z * 0.5, String(Math.round(dmg)), '#ffe08a');
    Audio.sfx('hit');
    if (this.type === 'crow' && this.state === 'circle') { this.state = 'circle'; this.stateT = 0; }
    if (this.hp <= 0) {
      this.state = 'die'; this.stateT = 0;
      Audio.sfx('enemyDie');
      game.fx.smokeBurst(this.x, this.y - 8 - this.z * 0.5, 10, this.type === 'stummel' ? '#7a7a80' : '#2a2232', 28, 6, 1.0);
      for (let i = 0; i < 8; i++) game.fx.spawn({ kind: 'ash', x: this.x + rand(-6, 6), y: this.y - 10, vx: rand(-20, 20), vy: rand(-30, 0), gravity: 40, color: '#9a9494', life: rand(0.6, 1.2) });
      game.onEnemyKilled(this);
    }
  }

  frame() {
    if (this.type === 'shade') return this.state === 'windup' || this.state === 'attack' ? 4 : Math.floor(this.animT * 6) % 4;
    if (this.type === 'crow') return this.state === 'dive' ? 3 : Math.floor(this.animT * 10) % 3;
    if (this.state === 'windup') return 4;
    if (this.state === 'attack') return 5;
    return Math.floor(this.animT * 5) % 4;
  }

  draw(ctx, camX, camY, t) {
    const T = this.T;
    const fr = this.frame();
    const img = getSprite(T.sprite);
    const sx = Math.round(this.x - camX), sy = Math.round(this.y - camY);
    // Schatten
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    const sw = this.type === 'stummel' ? 14 : this.type === 'crow' ? 8 : 10;
    ctx.fillRect(sx - sw / 2, sy - 1, sw, 2);
    let alpha = this.type === 'shade' ? 0.88 : 1;
    if (this.state === 'spawn') alpha *= this.stateT / 0.5;
    if (this.state === 'die') alpha *= 1 - this.stateT / 0.35;
    ctx.globalAlpha = clamp(alpha, 0, 1);
    const dx = sx - Math.floor(T.fw / 2), dy = sy - T.fh - Math.round(this.z) + (this.type === 'crow' ? 0 : 1);
    const draw = (im) => {
      if (this.face < 0 && this.type !== 'shade') {
        ctx.save(); ctx.translate(dx + T.fw, dy); ctx.scale(-1, 1);
        ctx.drawImage(im, fr * T.fw, 0, T.fw, T.fh, 0, 0, T.fw, T.fh);
        ctx.restore();
      } else ctx.drawImage(im, fr * T.fw, 0, T.fw, T.fh, dx, dy, T.fw, T.fh);
    };
    // Windup-Warnung: rot aufblinken
    if (this.state === 'windup' && Math.floor(t * 16) % 2 === 0) draw(getFlash(T.sprite, '#ff3020'));
    else draw(img);
    if (this.flash > 0) draw(getFlash(T.sprite));
    ctx.globalAlpha = 1;
    // Lebensbalken (nur wenn verletzt)
    if (this.hp < this.maxHp && this.state !== 'die') {
      const w = this.type === 'stummel' ? 16 : 10;
      ctx.fillStyle = '#000'; ctx.fillRect(sx - w / 2 - 1, dy - 4, w + 2, 3);
      ctx.fillStyle = '#c03030'; ctx.fillRect(sx - w / 2, dy - 3, Math.max(0, Math.round(w * this.hp / this.maxHp)), 1);
    }
  }

  /** Leuchtende Augen/Glut im Dunkeln. */
  drawGlow(ctx, camX, camY, fx) {
    if (this.state === 'die') return;
    const sx = this.x - camX, sy = this.y - camY - this.z;
    if (this.type === 'shade') fx.glow(ctx, sx, sy - 16, 10, [255, 70, 40], 0.5);
    if (this.type === 'stummel') fx.glow(ctx, sx, sy - 25, this.state === 'windup' ? 22 : 14, [255, 110, 30], this.state === 'windup' ? 0.9 : 0.6);
    if (this.type === 'crow') fx.glow(ctx, sx + this.face * 4, sy - 9, 5, [255, 60, 40], 0.6);
  }
}

// =============================================================
//  Hexe Ost – die Liebe
// =============================================================
export const BLESSINGS = {
  heal: { text: 'LEBEN AUFGEFÜLLT!', color: '#7aff8a' },
  shield: { text: 'SCHUTZSCHILD!', color: '#8ac8ff' },
  boost: { text: 'SCHADENS-BOOST!', color: '#ff7a5a' },
};

export class WitchEast {
  constructor(x, y) {
    this.x = x; this.y = y;
    this.t = 0; this.life = 32;
    this.used = false; this.gone = false;
    this.radius = 8;
  }
  update(dt, game) {
    this.t += dt;
    if (this.t > this.life && !this.used) this.vanish(game, 'Hexe Ost ist verschwunden...');
    if (Math.random() < dt * 10) game.fx.spawn({ kind: 'spark', x: this.x + rand(-10, 10), y: this.y - rand(4, 28), vy: -15, vx: rand(-5, 5), life: rand(0.5, 1), glowColor: [160, 255, 140] });
    const p = game.player;
    if (!this.used && !p.ko && dist(p.x, p.y, this.x, this.y) < 20) this.bless(game);
  }
  bless(game) {
    this.used = true;
    const kind = choice(['heal', 'shield', 'boost']);
    const B = BLESSINGS[kind];
    for (const h of game.heroes) {
      if (h.ko) continue;
      if (kind === 'heal') h.hp = h.maxHp;
      if (kind === 'shield') h.shield = 7;
      if (kind === 'boost') h.boost = 10;
    }
    game.blessing = { kind, t: kind === 'shield' ? 7 : kind === 'boost' ? 10 : 2 };
    Audio.sfx('witchGood');
    game.banner('HEXE OST: ' + B.text, B.color, 2.6);
    game.fx.floatText(this.x, this.y - 40, 'Hihi, viel Glück!', '#c8ffb0', 1.8);
    for (let i = 0; i < 30; i++) game.fx.sparks(this.x, this.y - 14, 1, [160, 255, 140], 90);
    this.vanish(game);
  }
  vanish(game, msg) {
    this.gone = true;
    game.fx.smokeBurst(this.x, this.y - 12, 12, '#5a4a8a', 26, 6, 1.2);
    if (msg) game.fx.floatText(this.x, this.y - 36, msg, '#b8a8e8', 1.5);
  }
  draw(ctx, camX, camY, t) {
    const f = Math.floor(t * 2) % 2;
    const img = getSprite('witch_east');
    const sx = Math.round(this.x - camX), sy = Math.round(this.y - camY);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(sx - 7, sy - 1, 14, 2);
    const a = Math.min(1, this.t * 2);
    ctx.globalAlpha = a;
    ctx.drawImage(img, f * 22, 0, 22, 32, sx - 11, sy - 31, 22, 32);
    ctx.globalAlpha = 1;
  }
  drawGlow(ctx, camX, camY, fx, t) {
    const sx = this.x - camX, sy = this.y - camY;
    fx.glow(ctx, sx + 6, sy - 10, 14, [190, 255, 150], 0.9);
    // Hinweis-Symbol über dem Kopf
    if (!this.used) {
      const bob = Math.round(Math.sin(t * 5) * 2);
      fx.glow(ctx, sx, sy - 42 + bob, 8, [160, 255, 140], 0.8);
      ctx.fillStyle = '#c8ffb0';
      ctx.fillRect(Math.round(sx), Math.round(sy - 46 + bob), 1, 4);
      ctx.fillRect(Math.round(sx), Math.round(sy - 41 + bob), 1, 1);
    }
  }
  light(fx, camX, camY) { fx.light(this.x - camX, this.y - camY - 10, 64, [140, 255, 130], 0.8); }
}

// =============================================================
//  Hexe West – die Böse
// =============================================================
export const CURSES = {
  reverse: { text: 'STEUERUNG VERTAUSCHT!', short: 'VERTAUSCHT', color: '#d080ff', dur: 6 },
  slow: { text: 'IHR SEID LANGSAMER!', short: 'LANGSAM', color: '#80a0ff', dur: 6 },
  spawn: { text: 'EXTRA GEGNER!', short: 'GEGNER', color: '#ff6060', dur: 2 },
};

export class WitchWest {
  constructor(game) {
    this.state = 'warn'; // warn → fly → gone
    this.t = 0;
    this.gone = false;
    this.cursed = false;
    this.curse = choice(Object.keys(CURSES));
    Audio.sfx('warning');
    setTimeout(() => Audio.sfx('witchEvil'), 900);
    game.banner('! HEXE WEST NAHT !', '#ff5050', 2.2, true);
  }
  update(dt, game) {
    this.t += dt;
    const p = game.player;
    if (this.state === 'warn' && this.t > 2.2) {
      this.state = 'fly'; this.t = 0;
      this.dirX = Math.random() < 0.5 ? 1 : -1;
      this.x = p.x - this.dirX * (game.viewW / 2 + 40);
      this.y = p.y - 6;
      this.z = 38;
      Audio.sfx('witchEvil');
    }
    if (this.state === 'fly') {
      this.x += this.dirX * 170 * dt;
      this.y += (p.y - 6 - this.y) * dt * 1.5;
      this.z = 38 + Math.sin(this.t * 4) * 4;
      if (Math.random() < dt * 30) game.fx.spawn({ kind: 'spark', x: this.x - this.dirX * 14, y: this.y - this.z + rand(-2, 6), vx: -this.dirX * 20, vy: rand(-5, 10), gravity: 20, life: 0.8, glowColor: [120, 255, 60] });
      if (!this.cursed && Math.abs(this.x - p.x) < 12) {
        this.cursed = true;
        game.applyCurse(this.curse);
      }
      if (this.t > 6) { this.gone = true; }
    }
  }
  draw(ctx, camX, camY, t) {
    if (this.state !== 'fly') return;
    const img = getSprite('witch_west');
    const f = Math.floor(t * 8) % 2;
    const sx = Math.round(this.x - camX), sy = Math.round(this.y - camY);
    // Schatten am Boden
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(sx - 10, sy - 1, 20, 3);
    const dy = Math.round(sy - this.z - 26);
    if (this.dirX < 0) {
      ctx.save(); ctx.translate(sx + 18, dy); ctx.scale(-1, 1);
      ctx.drawImage(img, f * 36, 0, 36, 26, 0, 0, 36, 26);
      ctx.restore();
    } else ctx.drawImage(img, f * 36, 0, 36, 26, sx - 18, dy, 36, 26);
  }
  drawGlow(ctx, camX, camY, fx) {
    if (this.state !== 'fly') return;
    fx.glow(ctx, this.x - camX + this.dirX * 3, this.y - camY - this.z - 21, 7, [255, 40, 40], 0.9);
  }
}

/** Kleiner Helfer für die Gegnerwahl je nach Ort/Runde. */
export function pickEnemyType(round, nearForest) {
  const r = Math.random();
  if (nearForest && r < 0.45) return 'crow';
  const stummelChance = Math.min(0.12 + round * 0.04, 0.35);
  if (r < stummelChance) return 'stummel';
  if (r < stummelChance + 0.15) return 'crow';
  return 'shade';
}
