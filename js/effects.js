// =============================================================
//  effects.js – Licht, Nebel, Partikel und Bild-Effekte
//
//  Reihenfolge pro Frame (siehe game.js → render):
//   1. Welt zeichnen (Boden, Objekte, Figuren)
//   2. Partikel "pre" (Rauch) – werden vom Licht beeinflusst
//   3. Nebel (vor dem Licht → im Dunkeln dunkel, im Licht hell)
//   4. LICHT: Dunkelheits-Canvas mit Lichtkegeln, per "multiply" darüber
//   5. Leuchten (Glühwürmchen, rote Augen, Funken) – additiv
//   6. Post-Effekte: Wabern, Doppelbild, Vignette
// =============================================================
import { makeCanvas, rand, clamp } from './utils.js';

/** Weiche Rauch-Wolke als Sprite (Cache nach Farbe/Größe). */
const puffCache = new Map();
function puffSprite(r, color) {
  const key = r + color;
  let c = puffCache.get(key);
  if (!c) {
    const [cv, ctx] = makeCanvas(r * 2, r * 2);
    // Pixel-Wolke: konzentrische Kreise mit abnehmender Deckkraft (pixelig, nicht weich)
    for (let i = r; i > 0; i--) {
      ctx.globalAlpha = 0.18 + 0.5 * (1 - i / r);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(r, r, i, 0, Math.PI * 2); ctx.fill();
    }
    puffCache.set(key, cv);
    c = cv;
  }
  return c;
}

export class Effects {
  constructor() {
    this.particles = [];
    this.lightCache = new Map();
    this.eyes = [];
    this.w = 0; this.h = 0;
    this.buildFog();
  }

  resize(w, h) {
    this.w = w; this.h = h;
    [this.lightCanvas, this.lctx] = makeCanvas(w, h);
    [this.postCanvas, this.pctx] = makeCanvas(w, h);
    this.vignette = null;
  }

  // ---------------------------------------------------------
  //  LICHT
  // ---------------------------------------------------------
  /** Radialer Lichtfleck (gecacht). rgb = [r,g,b] */
  lightSprite(radius, rgb) {
    const r = Math.max(4, Math.round(radius / 4) * 4);
    const key = r + ',' + rgb.join(',');
    let c = this.lightCache.get(key);
    if (!c) {
      const [cv, ctx] = makeCanvas(r * 2, r * 2);
      const g = ctx.createRadialGradient(r, r, 0, r, r, r);
      const [R, G, B] = rgb;
      g.addColorStop(0, `rgba(${R},${G},${B},1)`);
      g.addColorStop(0.35, `rgba(${R},${G},${B},0.65)`);
      g.addColorStop(0.7, `rgba(${R},${G},${B},0.2)`);
      g.addColorStop(1, `rgba(${R},${G},${B},0)`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, r * 2, r * 2);
      this.lightCache.set(key, cv);
      c = cv;
    }
    return c;
  }

  /** Startet den Licht-Durchgang mit Umgebungsfarbe (Mondlicht). */
  beginLight(ambient) {
    const l = this.lctx;
    l.globalCompositeOperation = 'source-over';
    l.globalAlpha = 1;
    l.fillStyle = `rgb(${ambient[0]},${ambient[1]},${ambient[2]})`;
    l.fillRect(0, 0, this.w, this.h);
    l.globalCompositeOperation = 'lighter';
  }
  /** Fügt eine Lichtquelle (Bildschirm-Koordinaten) hinzu. */
  light(sx, sy, radius, rgb, intensity = 1) {
    if (intensity <= 0.01) return;
    const spr = this.lightSprite(radius, rgb);
    this.lctx.globalAlpha = clamp(intensity, 0, 1);
    this.lctx.drawImage(spr, Math.round(sx - spr.width / 2), Math.round(sy - spr.height / 2));
  }
  /** Legt die Dunkelheit über die Welt. */
  applyLight(ctx) {
    this.lctx.globalAlpha = 1;
    this.lctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(this.lightCanvas, 0, 0);
    ctx.restore();
  }
  /** Kleiner leuchtender Punkt (nach dem Licht, additiv). */
  glow(ctx, sx, sy, radius, rgb, intensity = 1) {
    const spr = this.lightSprite(radius, rgb);
    ctx.globalAlpha = clamp(intensity, 0, 1);
    ctx.drawImage(spr, Math.round(sx - spr.width / 2), Math.round(sy - spr.height / 2));
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------
  //  NEBEL
  // ---------------------------------------------------------
  /** Erzeugt eine nahtlos kachelbare Nebeltextur aus vielen weichen Kreisen. */
  buildFog() {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    for (let i = 0; i < 46; i++) {
      const x = rand(0, S), y = rand(0, S), r = rand(18, 60);
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, 'rgba(210,215,235,0.30)');
        g.addColorStop(1, 'rgba(210,215,235,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    this.fogTex = c;
    this.fogSize = S;
  }

  /** Zeichnet zwei driftende Nebelschichten. density 0..1 */
  drawFog(ctx, camX, camY, t, density, layerScale = 1) {
    if (density <= 0.01) return;
    const S = this.fogSize;
    const layers = [
      { par: 1.0, sx: 7, sy: 2, a: 0.9 },
      { par: 1.0, sx: -4, sy: 1.5, a: 0.7, flip: true },
    ];
    ctx.save();
    for (const L of layers) {
      ctx.globalAlpha = clamp(density * L.a * layerScale, 0, 1);
      let ox = -((camX * L.par + t * L.sx) % S); if (ox > 0) ox -= S;
      let oy = -((camY * L.par + t * L.sy + (L.flip ? 97 : 0)) % S); if (oy > 0) oy -= S;
      for (let y = oy; y < this.h; y += S) for (let x = ox; x < this.w; x += S) ctx.drawImage(this.fogTex, Math.round(x), Math.round(y));
    }
    ctx.restore();
  }

  // ---------------------------------------------------------
  //  PARTIKEL
  // ---------------------------------------------------------
  /**
   * Erzeugt einen Partikel.
   * kind: 'smoke' (Rauch, vom Licht beeinflusst), 'spark' (leuchtend), 'ash', 'text', 'ring'
   */
  spawn(p) {
    const d = {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 3, grow: 0, color: '#888', kind: 'smoke',
      drag: 0.98, gravity: 0, alpha: 1, glowColor: null, text: '', ...p,
    };
    d.max = d.life;
    if (this.particles.length < 900) this.particles.push(d);
    return d;
  }

  /** Mehrere Rauchwolken auf einmal. */
  smokeBurst(x, y, n, color = '#2a2430', spread = 20, size = 6, life = 1.2) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(spread * 0.3, spread);
      this.spawn({ kind: 'smoke', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6 - 6, size: rand(size * 0.6, size), grow: rand(2, 6), color, life: rand(life * 0.6, life), alpha: 0.8 });
    }
  }
  sparks(x, y, n, rgb = [255, 160, 60], speed = 60) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(speed * 0.3, speed);
      this.spawn({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, gravity: 80, life: rand(0.25, 0.6), glowColor: rgb, size: 1 });
    }
  }
  /** Schwebender Text (Schadenszahlen, "+50" usw.). */
  floatText(x, y, text, color = '#ffffff', life = 0.9) {
    this.spawn({ kind: 'text', x, y, vy: -24, drag: 0.94, text, color, life });
  }

  update(dt) {
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
      p.vy += p.gravity * dt;
      const dr = Math.pow(p.drag, dt * 60);
      p.vx *= dr; p.vy *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.size += p.grow * dt;
    }
    for (let i = this.eyes.length - 1; i >= 0; i--) {
      const e = this.eyes[i];
      e.t += dt;
      if (e.t > e.life) this.eyes.splice(i, 1);
    }
  }

  /** Rauch & Asche (vor dem Licht). */
  drawPre(ctx, camX, camY) {
    for (const p of this.particles) {
      if (p.kind !== 'smoke' && p.kind !== 'ash') continue;
      const k = p.life / p.max;
      const sx = p.x - camX, sy = p.y - camY - p.z;
      if (sx < -40 || sy < -40 || sx > this.w + 40 || sy > this.h + 40) continue;
      if (p.kind === 'ash') {
        ctx.globalAlpha = k;
        ctx.fillStyle = p.color; ctx.fillRect(Math.round(sx), Math.round(sy), 1, 1);
        continue;
      }
      const r = Math.max(1, Math.round(p.size));
      ctx.globalAlpha = clamp(p.alpha * Math.min(1, k * 1.6), 0, 1);
      ctx.drawImage(puffSprite(r, p.color), Math.round(sx - r), Math.round(sy - r));
    }
    ctx.globalAlpha = 1;
  }

  /** Leuchtende Partikel (nach dem Licht, additiv). */
  drawGlow(ctx, camX, camY, t) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      if (p.kind !== 'spark' && p.kind !== 'firefly') continue;
      const sx = p.x - camX, sy = p.y - camY - p.z;
      if (sx < -20 || sy < -20 || sx > this.w + 20 || sy > this.h + 20) continue;
      const k = p.life / p.max;
      const pulse = p.kind === 'firefly' ? 0.5 + 0.5 * Math.sin(t * 4 + p.seed) : 1;
      const a = Math.min(1, k * 2) * pulse;
      this.glow(ctx, sx, sy, p.kind === 'firefly' ? 8 : 4, p.glowColor, p.kind === 'firefly' ? a * 0.8 : a * 0.3);
      ctx.globalAlpha = a;
      ctx.fillStyle = `rgb(${p.glowColor[0]},${p.glowColor[1]},${p.glowColor[2]})`;
      ctx.fillRect(Math.round(sx), Math.round(sy), 1, 1);
    }
    // Rote Augen im Wald (blinzeln ab und zu)
    for (const e of this.eyes) {
      const sx = Math.round(e.x - camX), sy = Math.round(e.y - camY);
      const fade = Math.min(1, e.t * 2, (e.life - e.t) * 2);
      const blink = (e.t * 1.7 + e.seed) % 3 < 0.12 ? 0 : 1;
      const a = fade * blink;
      if (a <= 0) continue;
      this.glow(ctx, sx + 1, sy, 6, [255, 30, 20], a * 0.6);
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ff2a1a';
      ctx.fillRect(sx - 1, sy, 2, 1); ctx.fillRect(sx + 3, sy, 2, 1);
    }
    ctx.restore();
  }

  /** Texte (ganz oben, ohne Licht). */
  drawTexts(ctx, camX, camY, drawText) {
    for (const p of this.particles) {
      if (p.kind !== 'text') continue;
      const k = p.life / p.max;
      ctx.globalAlpha = Math.min(1, k * 2);
      drawText(ctx, p.text, p.x - camX, p.y - camY, { align: 'center', color: p.color, shadow: '#000000' });
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------
  //  POST-EFFEKTE
  // ---------------------------------------------------------
  /**
   * Kopiert das fertige Bild auf den sichtbaren Canvas – mit Wabern & Co.
   * p = { wave, ghost, vignette, t, flash, flashColor, tint }
   */
  post(src, dctx, p) {
    const w = this.w, h = this.h;
    dctx.globalCompositeOperation = 'source-over';
    dctx.globalAlpha = 1;
    if (p.wave > 0.05) {
      // Horizontales Wabern in 2-Pixel-Streifen
      dctx.fillStyle = '#000'; dctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) {
        const off = Math.round(Math.sin(y * 0.07 + p.t * 2.2) * p.wave + Math.sin(y * 0.023 - p.t * 1.3) * p.wave * 0.5);
        dctx.drawImage(src, 0, y, w, 2, off, y, w, 2);
      }
    } else {
      dctx.drawImage(src, 0, 0);
    }
    // Doppelbild (wie zu high)
    if (p.ghost > 0.01) {
      dctx.globalAlpha = clamp(p.ghost, 0, 0.4);
      dctx.globalCompositeOperation = 'screen';
      const gx = Math.round(Math.sin(p.t * 0.9) * (2 + p.ghost * 6)), gy = Math.round(Math.cos(p.t * 0.7) * 2);
      dctx.drawImage(src, gx, gy);
      dctx.globalCompositeOperation = 'source-over';
      dctx.globalAlpha = 1;
    }
    // Farbstich
    if (p.tint && p.tint[3] > 0.01) {
      dctx.globalCompositeOperation = 'overlay';
      dctx.fillStyle = `rgba(${p.tint[0]},${p.tint[1]},${p.tint[2]},${p.tint[3]})`;
      dctx.fillRect(0, 0, w, h);
      dctx.globalCompositeOperation = 'source-over';
    }
    // Vignette
    if (p.vignette > 0.01) {
      if (!this.vignette) {
        const [c, ctx] = makeCanvas(w, h);
        const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.65);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,1)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        this.vignette = c;
      }
      dctx.globalAlpha = clamp(p.vignette, 0, 1);
      dctx.drawImage(this.vignette, 0, 0);
      dctx.globalAlpha = 1;
    }
    if (p.flash > 0.01) {
      dctx.globalAlpha = clamp(p.flash, 0, 1);
      dctx.fillStyle = p.flashColor || '#ffffff';
      dctx.fillRect(0, 0, w, h);
      dctx.globalAlpha = 1;
    }
  }
}
