// =============================================================
//  boss.js – JACKY JONES
//
//  Große, unheimliche Gestalt mit Hut, langem Mantel, glühenden Augen
//  und ständigen Rauchschwaden. Wird jede Runde stärker:
//    Runde 1: Nahkampf + Rauchwolken werfen
//    Runde 2: + Sprint-Angriff
//    Runde 3: + ruft Gang-Mitglieder
//    Runde 4+: wirft 3 Rauchwolken auf einmal, schneller, mehr Leben
// =============================================================
import { clamp, dist, rand, px } from './utils.js';
import { defineSprite, getSprite, getFlash } from './sprites.js';
import { Audio } from './audio.js';
import { Enemy } from './enemies.js';

const FW = 32, FH = 48;

// Sprite-Sheet: 11 Frames à 32×48, Blick nach rechts
//  0-1 stehen · 2-5 laufen · 6 ausholen · 7 schlagen · 8 zaubern · 9 sprinten · 10 getroffen
defineSprite('boss_jacky', FW * 11, FH, (ctx) => {
  const coat = '#2c2034', coatL = '#4a3a58', coatD = '#140e1a', skin = '#9aaa96', skinD = '#6e7c69';
  for (let f = 0; f < 11; f++) {
    ctx.save(); ctx.translate(f * FW, 0);
    const P = (x, y, w, h, c) => px(ctx, x, y, w, h, c);
    const lean = f === 9 ? 3 : f === 10 ? -2 : 0;      // Oberkörper-Neigung
    const sway = f < 2 ? f : f < 6 ? [0, 1, 0, -1][f - 2] : 0;
    const step = f >= 2 && f < 6 ? [1, 0, -1, 0][f - 2] : 0;
    // Beine
    P(12 + step * 2, 41, 3, 5, coatD); P(18 - step * 2, 41, 3, 5, coatD);
    P(11 + step * 2, 46, 5, 2, '#060406'); P(18 - step * 2, 46, 6, 2, '#060406');
    // Mantel (wird nach unten breiter, zerfranster Saum)
    for (let y = 16; y < 44; y++) {
      const k = (y - 16) / 28;
      const w = Math.round(7 + k * 4);
      const sh = Math.round(lean * (1 - k)) + (y > 34 ? sway : 0);
      P(16 - w + sh, y, w * 2, 1, coat);
      P(16 - w + sh, y, 2, 1, coatL);
      P(16 + w - 2 + sh, y, 2, 1, coatD);
    }
    for (let x = 6; x < 27; x += 3) P(x + sway, 43 + ((x + f) % 2), 2, 2, coat); // Fransen
    P(15 + lean, 24, 2, 18, coatD);                // Mantelschlitz
    P(13 + lean, 16, 2, 8, '#2a2030'); P(18 + lean, 16, 2, 8, '#2a2030'); // Revers
    for (let y = 26; y < 38; y += 4) P(17 + lean, y, 1, 1, '#5a4a3a'); // Knöpfe
    // Arme
    const armColor = coat;
    if (f === 6) { // ausholen: rechter Arm hoch
      P(21 + lean, 6, 4, 13, armColor); P(21 + lean, 2, 5, 4, skin); P(21 + lean, 0, 1, 3, skin); P(24 + lean, 0, 1, 3, skin);
      P(8 + lean, 18, 4, 12, armColor); P(8 + lean, 30, 3, 4, skin);
    } else if (f === 7) { // zuschlagen: Arm nach vorne
      P(20 + lean, 20, 10, 4, armColor); P(29, 19, 3, 6, skin); P(31, 18, 1, 2, skin);
      P(8 + lean, 18, 4, 12, armColor); P(8 + lean, 30, 3, 4, skin);
    } else if (f === 8) { // zaubern: beide Arme hoch
      P(5 + lean, 6, 4, 12, armColor); P(4 + lean, 2, 4, 4, skin);
      P(23 + lean, 6, 4, 12, armColor); P(24 + lean, 2, 4, 4, skin);
    } else {
      const s = f === 9 ? -3 : sway;
      P(8 + lean, 18, 4, 13 + s, armColor); P(8 + lean, 31 + s, 3, 4, skin); P(8 + lean, 34 + s, 1, 2, skinD);
      P(20 + lean, 18, 4, 13 - s, armColor); P(21 + lean, 31 - s, 3, 4, skin); P(23 + lean, 34 - s, 1, 2, skinD);
    }
    // Kopf
    const hx = 11 + lean;
    P(hx, 7, 10, 10, skin); P(hx + 9, 8, 1, 8, skinD); P(hx, 15, 10, 2, skinD);
    P(hx + 1, 8, 8, 2, '#3a4438');                  // Schatten unter der Krempe
    // Augen (glühen zusätzlich im Glow-Durchgang)
    const eyeC = f === 10 ? '#ffffff' : '#ffd84a';
    P(hx + 2, 10, 2, 1, eyeC); P(hx + 6, 10, 2, 1, eyeC);
    P(hx + 1, 9, 3, 1, '#2a3028'); P(hx + 6, 9, 3, 1, '#2a3028');
    // Grinsen mit Zähnen
    P(hx + 2, 13, 6, 1, '#1a0e0e');
    for (let x = hx + 2; x < hx + 8; x += 2) P(x, 13, 1, 1, '#d8d0b0');
    // Joint im Mundwinkel
    P(hx + 8, 13, 5, 1, '#e8e4d8'); P(hx + 13, 13, 1, 1, '#ff6a1a');
    // Hut
    P(hx - 4, 6, 18, 2, '#141016'); P(hx - 5, 7, 20, 1, '#0c0a0e');
    P(hx - 1, 0, 12, 6, '#141016'); P(hx, 0, 10, 1, '#221c26'); P(hx - 1, 4, 12, 1, '#5a1420');
    ctx.restore();
  }
});

// Rauchkugel (Projektil) 10×10
defineSprite('smokeball', 10, 10, (ctx) => {
  ctx.fillStyle = '#3a3448'; ctx.beginPath(); ctx.arc(5, 5, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a5070'; ctx.beginPath(); ctx.arc(4, 4, 3, 0, Math.PI * 2); ctx.fill();
  px(ctx, 3, 3, 2, 1, '#8a80a0');
});

/** Fliegende Rauchkugel. Explodiert zu einer giftigen Rauchwolke. */
export class SmokeBall {
  constructor(x, y, tx, ty, dmg) {
    this.x = x; this.y = y; this.sx = x; this.sy = y;
    this.tx = tx; this.ty = ty;
    const d = Math.max(1, dist(x, y, tx, ty));
    this.dur = clamp(d / 130, 0.35, 1.2);
    this.t = 0; this.z = 0; this.dmg = dmg; this.done = false;
  }
  update(dt, game) {
    this.t += dt;
    const k = Math.min(1, this.t / this.dur);
    this.x = this.sx + (this.tx - this.sx) * k;
    this.y = this.sy + (this.ty - this.sy) * k;
    this.z = 20 + Math.sin(k * Math.PI) * 26 - k * 20;
    if (Math.random() < dt * 30) game.fx.spawn({ kind: 'smoke', x: this.x, y: this.y - this.z, size: 2, grow: 5, color: '#4a4258', life: 0.5, alpha: 0.6 });
    if (k >= 1) {
      this.done = true;
      for (const h of game.heroes) if (!h.ko && dist(h.x, h.y, this.x, this.y) < 14) h.takeDamage(this.dmg, this.x, this.y, game);
      game.clouds.push(new SmokeCloud(this.x, this.y, this.dmg * 0.6));
      game.fx.smokeBurst(this.x, this.y - 4, 10, '#3a3448', 30, 7, 1.0);
      Audio.sfx('smokeThrow');
    }
  }
  draw(ctx, camX, camY) {
    const sx = Math.round(this.x - camX), sy = Math.round(this.y - camY);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(sx - 4, sy - 1, 8, 2);
    ctx.drawImage(getSprite('smokeball'), sx - 5, Math.round(sy - this.z - 5));
  }
}

/** Liegenbleibende Rauchwolke: schadet & verlangsamt die Helden darin. */
export class SmokeCloud {
  constructor(x, y, dps) {
    this.x = x; this.y = y; this.r = 24; this.life = 3.6; this.t = 0; this.dps = dps; this.done = false;
    this.tick = 0;
  }
  update(dt, game) {
    this.t += dt;
    if (this.t > this.life) { this.done = true; return; }
    if (Math.random() < dt * 14) {
      const a = rand(0, Math.PI * 2), rr = rand(0, this.r);
      game.fx.spawn({ kind: 'smoke', x: this.x + Math.cos(a) * rr, y: this.y + Math.sin(a) * rr * 0.6, vy: -5, size: rand(4, 7), grow: 3, color: '#3a3a2a', life: 1.2, alpha: 0.55 });
    }
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.5;
      for (const h of game.heroes) if (!h.ko && this.contains(h)) h.takeDamage(this.dps * 0.5, this.x, this.y, game);
    }
  }
  contains(h) { const dx = h.x - this.x, dy = (h.y - this.y) / 0.6; return dx * dx + dy * dy < this.r * this.r; }
}

// =============================================================
//  Jacky Jones
// =============================================================
export class Jacky {
  constructor(x, y, round) {
    this.round = round;
    this.x = x; this.y = y;
    this.maxHp = this.hp = 260 + 140 * (round - 1);
    this.speed = Math.min(34 + 6 * (round - 1), 80);
    this.mul = 1 + 0.2 * (round - 1);
    this.radius = 11;
    this.state = 'intro'; this.stateT = 0; this.animT = 0;
    this.face = -1;
    this.flash = 0;
    this.dead = false; this.defeated = false;
    this.untargetable = true;
    this.cds = { melee: 0.5, throw: 2.0, dash: 4.0, summon: 6.0 };
    this.hitHeroes = new Set();
    this.staggerAcc = 0;
    this.team = 'enemy';
    this.z = 0;
    // Neue Angriffe pro Runde
    this.can = { dash: round >= 2, summon: round >= 3, triple: round >= 4 };
  }
  get cx() { return this.x; }
  get cy() { return this.y - 22; }

  target(game) {
    let best = null, bd = 1e9;
    for (const h of game.heroes) {
      if (h.ko) continue;
      const d = dist(this.x, this.y, h.x, h.y) * (h.isPlayer ? 0.7 : 1);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  setState(s) { this.state = s; this.stateT = 0; }

  update(dt, game) {
    this.animT += dt; this.stateT += dt;
    this.flash = Math.max(0, this.flash - dt);
    for (const k in this.cds) this.cds[k] = Math.max(0, this.cds[k] - dt);
    // Rauchschwaden um Jacky
    if (Math.random() < dt * 22) {
      game.fx.spawn({ kind: 'smoke', x: this.x + rand(-10, 10), y: this.y - rand(0, 30), vx: rand(-6, 6), vy: rand(-14, -4), size: rand(2, 4), grow: 5, color: Math.random() < 0.5 ? '#2a2232' : '#4a4058', life: rand(0.8, 1.6), alpha: 0.6 });
    }
    if (this.state === 'die') {
      if (Math.random() < dt * 12) game.fx.smokeBurst(this.x + rand(-12, 12), this.y - rand(5, 40), 3, '#2a2232', 30, 7, 1.2);
      if (Math.random() < dt * 10) game.fx.sparks(this.x, this.y - 24, 4, [255, 200, 80], 90);
      if (this.stateT > 2.4) { this.dead = true; game.onBossDefeated(this); }
      return;
    }
    if (this.state === 'intro') {
      if (this.stateT > 2.2) { this.untargetable = false; this.setState('chase'); }
      return;
    }
    const tg = this.target(game);
    if (!tg) return;
    const d = dist(this.x, this.y, tg.x, tg.y);
    if (this.state !== 'dash') this.face = tg.x < this.x ? -1 : 1;
    const phase2 = this.hp < this.maxHp * 0.5;
    const cdMul = phase2 ? 0.7 : 1;

    switch (this.state) {
      case 'chase': {
        if (d < 30 && this.cds.melee <= 0) { this.setState('windup'); break; }
        if (this.can.summon && this.cds.summon <= 0 && game.enemies.length < 6) { this.setState('summon'); Audio.sfx('summon'); break; }
        if (this.can.dash && this.cds.dash <= 0 && d > 55) {
          this.setState('dashWind');
          this.dashDir = { x: (tg.x - this.x) / d, y: (tg.y - this.y) / d };
          break;
        }
        if (this.cds.throw <= 0 && d > 45) { this.setState('throwWind'); break; }
        if (d > 18) {
          const sp = this.speed * (phase2 ? 1.25 : 1);
          game.map.move(this, ((tg.x - this.x) / d) * sp * dt, ((tg.y - this.y) / d) * sp * dt);
          this.clampArena(game);
        }
        break;
      }
      case 'windup':
        if (this.stateT > 0.5) {
          this.setState('swing');
          game.shake(2, 0.15);
          const fx = this.x + this.face * 14;
          for (const h of game.heroes) if (!h.ko && dist(fx, this.y, h.x, h.y) < 30) h.takeDamage(18 * this.mul, this.x, this.y, game);
          Audio.sfx('jackyHit');
        }
        break;
      case 'swing':
        if (this.stateT > 0.35) { this.setState('chase'); this.cds.melee = 1.2 * cdMul; }
        break;
      case 'throwWind':
        if (this.stateT > 0.45) {
          const shots = this.can.triple ? [-0.35, 0, 0.35] : [0];
          for (const a of shots) {
            const ang = Math.atan2(tg.y - this.y, tg.x - this.x) + a;
            const dd = Math.min(d, 150);
            game.projectiles.push(new SmokeBall(this.x + this.face * 8, this.y - 4, this.x + Math.cos(ang) * dd, this.y + Math.sin(ang) * dd, 10 * this.mul));
          }
          Audio.sfx('smokeThrow');
          this.setState('throwRecover');
        }
        break;
      case 'throwRecover':
        if (this.stateT > 0.35) { this.setState('chase'); this.cds.throw = rand(2.4, 3.4) * cdMul; }
        break;
      case 'dashWind':
        if (this.stateT > 0.7) { this.setState('dash'); this.hitHeroes.clear(); Audio.sfx('dash'); }
        break;
      case 'dash': {
        const sp = 250 + this.round * 10;
        this.x += this.dashDir.x * sp * dt; this.y += this.dashDir.y * sp * dt;
        this.clampArena(game);
        if (Math.random() < 0.8) game.fx.spawn({ kind: 'smoke', x: this.x, y: this.y - rand(4, 30), size: 4, grow: 6, color: '#2a2232', life: 0.6, alpha: 0.7 });
        for (const h of game.heroes) {
          if (!h.ko && !this.hitHeroes.has(h) && dist(this.x, this.y, h.x, h.y) < 16) { this.hitHeroes.add(h); h.takeDamage(22 * this.mul, this.x - this.dashDir.x * 10, this.y - this.dashDir.y * 10, game); }
        }
        if (this.stateT > 0.45) { this.setState('dashRecover'); game.shake(2, 0.2); }
        break;
      }
      case 'dashRecover':
        if (this.stateT > 0.8) { this.setState('chase'); this.cds.dash = rand(4.5, 6) * cdMul; }
        break;
      case 'summon':
        if (this.stateT > 0.9) {
          const n = Math.min(2 + Math.floor(this.round / 3), 4);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
            const p = game.findFreeSpot(this.x + Math.cos(a) * 34, this.y + Math.sin(a) * 24);
            if (p) game.enemies.push(new Enemy(this.round >= 5 && i === 0 ? 'crow' : 'shade', p.x, p.y, this.round));
          }
          game.fx.smokeBurst(this.x, this.y - 20, 14, '#2a2232', 40, 8, 1.2);
          this.setState('chase'); this.cds.summon = rand(9, 12) * cdMul;
        }
        break;
      case 'hurt':
        if (this.stateT > 0.22) this.setState('chase');
        break;
    }
  }

  clampArena(game) {
    const A = game.map.arena;
    const d = dist(this.x, this.y, A.x, A.y);
    if (d > A.r - 6) { this.x = A.x + ((this.x - A.x) / d) * (A.r - 6); this.y = A.y + ((this.y - A.y) / d) * (A.r - 6); }
  }

  takeDamage(dmg, src, game) {
    if (this.untargetable || this.state === 'die') return;
    this.hp -= dmg;
    this.flash = 0.06;
    game.fx.floatText(this.x, this.y - 52, String(Math.round(dmg)), '#ffe08a');
    Audio.sfx('hit');
    this.staggerAcc += dmg;
    if (this.staggerAcc > 70 && this.state === 'chase') { this.staggerAcc = 0; this.setState('hurt'); }
    if (this.hp <= 0) {
      this.hp = 0;
      this.untargetable = true;
      this.setState('die');
      Audio.sfx('bossDown');
      game.shake(5, 1.5);
    }
  }

  frame() {
    switch (this.state) {
      case 'windup': return 6;
      case 'swing': return 7;
      case 'throwWind': return 6;
      case 'throwRecover': return 7;
      case 'summon': return 8;
      case 'intro': return 8;
      case 'dash': case 'dashWind': return 9;
      case 'hurt': case 'die': return 10;
      case 'chase': return 2 + (Math.floor(this.animT * 6) % 4);
      default: return Math.floor(this.animT * 2) % 2;
    }
  }

  draw(ctx, camX, camY, t) {
    const sx = Math.round(this.x - camX), sy = Math.round(this.y - camY);
    // Sprint-Warnung: rote Linie in Laufrichtung
    if (this.state === 'dashWind' && Math.floor(t * 14) % 2 === 0) {
      ctx.strokeStyle = 'rgba(255,40,30,0.8)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx, sy - 2); ctx.lineTo(sx + this.dashDir.x * 120, sy - 2 + this.dashDir.y * 120); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(sx - 12, sy - 2, 24, 4);
    let alpha = 1;
    if (this.state === 'intro') alpha = Math.min(1, this.stateT / 1.6);
    if (this.state === 'die') alpha = Math.max(0, 1 - this.stateT / 2.4);
    ctx.globalAlpha = alpha;
    const fr = this.frame();
    const dx = sx - FW / 2, dy = sy - FH + 1 + (this.state === 'intro' ? Math.round((1 - Math.min(1, this.stateT / 1.6)) * 10) : 0);
    const draw = (img) => {
      if (this.face < 0) {
        ctx.save(); ctx.translate(dx + FW, dy); ctx.scale(-1, 1);
        ctx.drawImage(img, fr * FW, 0, FW, FH, 0, 0, FW, FH); ctx.restore();
      } else ctx.drawImage(img, fr * FW, 0, FW, FH, dx, dy, FW, FH);
    };
    if ((this.state === 'windup' || this.state === 'throwWind' || this.state === 'dashWind') && Math.floor(t * 16) % 2 === 0) draw(getFlash('boss_jacky', '#ff2a1a'));
    else draw(getSprite('boss_jacky'));
    if (this.flash > 0) { ctx.globalAlpha = alpha * 0.6; draw(getFlash('boss_jacky')); }
    ctx.globalAlpha = 1;
  }

  drawGlow(ctx, camX, camY, fx, t) {
    if (this.dead) return;
    const sx = this.x - camX, sy = this.y - camY;
    const lean = this.state === 'dash' || this.state === 'dashWind' ? 3 : 0;
    const hx = sx - FW / 2 + 11 + lean;
    const ey = sy - FH + 11;
    const k = this.state === 'die' ? Math.max(0, 1 - this.stateT / 2.4) : 1;
    const pulse = 0.75 + Math.sin(t * 6) * 0.25;
    const ex1 = this.face > 0 ? hx + 3 : sx + FW / 2 - (11 + lean) - 3;
    const ex2 = this.face > 0 ? hx + 7 : sx + FW / 2 - (11 + lean) - 7;
    fx.glow(ctx, ex1, ey, 5, [255, 200, 60], 0.75 * k * pulse);
    fx.glow(ctx, ex2, ey, 5, [255, 200, 60], 0.75 * k * pulse);
    const jx = this.face > 0 ? hx + 13 : sx + FW / 2 - (11 + lean) - 13;
    fx.glow(ctx, jx, ey + 3, 4, [255, 100, 30], 0.7 * k);
  }

  light(fx, camX, camY) {
    // Rötliches Eigenleuchten, damit man Jacky im Dunkeln erkennt
    fx.light(this.x - camX, this.y - camY - 22, 84, [200, 70, 110], 0.75);
  }
}
