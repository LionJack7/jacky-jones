// =============================================================
//  ui.js – Menüs, HUD, Mini-Map, Touch-Steuerung, Highscores
//
//  Alles wird auf den Overlay-Canvas (#ui) in voller Geräte-Auflösung
//  gezeichnet – mit der eigenen Pixel-Schrift aus font.js.
//  Menü-Knöpfe: per Maus, Touch ODER Tastatur (Pfeile + Enter) bedienbar.
// =============================================================
import { drawText, textWidth, wrapText, FONT_BIG } from './font.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { clamp } from './utils.js';
import { CHARACTERS, CHAR_ORDER, drawCharFrame, CELL } from './player.js';
import { ROUTE, MAP_W, MAP_H } from './map.js';
import { CURSES, BLESSINGS } from './enemies.js';

// -------------------------------------------------------------
//  Highscores (localStorage)
// -------------------------------------------------------------
const HS_KEY = 'jackyjones_highscores';
export function loadScores() {
  try {
    const raw = JSON.parse(localStorage.getItem(HS_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((e) => e && typeof e.score === 'number').slice(0, 10) : [];
  } catch (_) { return []; }
}
/** Speichert einen Eintrag und gibt die Position (0-9) zurück, -1 wenn nicht in Top 10. */
export function saveScore(entry) {
  const list = loadScores();
  list.push(entry);
  list.sort((a, b) => b.score - a.score);
  const top = list.slice(0, 10);
  try { localStorage.setItem(HS_KEY, JSON.stringify(top)); } catch (_) { /* Speicher voll/privat */ }
  return top.indexOf(entry);
}

const COL = {
  red: '#d8282a', blood: '#8a0e14', dim: '#7a6a80', text: '#ece4f0', gold: '#ffd84a',
  green: '#6ae06a', panel: 'rgba(10,6,14,0.82)', border: '#5a2a3a', focus: '#ff4a3a',
};

export class UI {
  constructor(game) {
    this.game = game;
    this.buttons = [];
    this.focus = 0;
    this.focusGroup = '';
    this.charFocus = 0;
  }

  resize(W, H) {
    this.W = W; this.H = H;
    const handy = this.game.isHandyLayout();
    const u = handy ? Math.min(W / 400, H / 220) : Math.min(W / 480, H / 270);
    this.u = u;
    this.s = Math.max(1, Math.floor(u));
    this.hs = Math.max(1, Math.floor(handy ? u : u * 0.8));
    this.layoutTouch();
  }

  // =========================================================
  //  Bausteine
  // =========================================================
  panel(ctx, x, y, w, h, border = COL.border, fill = COL.panel) {
    const b = Math.max(1, Math.floor(this.s / 2));
    ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = border;
    ctx.fillRect(x, y, w, b); ctx.fillRect(x, y + h - b, w, b);
    ctx.fillRect(x, y, b, h); ctx.fillRect(x + w - b, y, b, h);
  }
  bar(ctx, x, y, w, h, frac, col, bg = '#200c10') {
    ctx.fillStyle = '#000'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = col; ctx.fillRect(x, y, Math.round(w * clamp(frac, 0, 1)), h);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x, y, Math.round(w * clamp(frac, 0, 1)), Math.max(1, Math.floor(h / 3)));
  }
  text(ctx, str, x, y, scale, color = COL.text, align = 'left', shadow = '#000000') {
    return drawText(ctx, str, x, y, { scale, color, align, shadow });
  }

  /** Startet eine Menü-Seite (Knöpfe werden neu gesammelt). */
  beginMenu(group) {
    if (this.focusGroup !== group) { this.focusGroup = group; this.focus = 0; }
    this.buttons = [];
  }
  button(ctx, id, label, x, y, w, h, opts = {}) {
    const i = this.buttons.length;
    this.buttons.push({ id, x, y, w, h });
    // Maus-Hover setzt Fokus
    if (Input.mouse.moved && !Input.lastWasTouch && Input.mouse.x >= x && Input.mouse.x <= x + w && Input.mouse.y >= y && Input.mouse.y <= y + h) this.focus = i;
    const f = this.focus === i;
    const t = this.game.realTime;
    this.panel(ctx, x, y, w, h, f ? COL.focus : COL.border, f ? 'rgba(60,10,16,0.9)' : COL.panel);
    const sc = opts.scale || this.s;
    const ty = y + Math.round((h - 7 * sc) / 2);
    this.text(ctx, label, x + w / 2, ty, sc, f ? '#ffffff' : opts.color || COL.text, 'center');
    if (f) {
      const ax = x + Math.round(sc * 3) + Math.round(Math.sin(t * 8) * sc);
      this.text(ctx, '▶', ax, ty, sc, COL.focus);
    }
  }
  /** Verarbeitet Eingaben für die Knöpfe. Gibt die id des gedrückten Knopfes zurück. */
  menuInput(horizontal = false) {
    const n = this.buttons.length;
    if (!n) return null;
    for (const tap of Input.taps) {
      const b = this.buttons.find((b) => tap.x >= b.x && tap.x <= b.x + b.w && tap.y >= b.y && tap.y <= b.y + b.h);
      if (b) { Audio.sfx('select'); return b.id; }
    }
    const prev = horizontal ? 'left' : 'up', next = horizontal ? 'right' : 'down';
    // Waagerechte Menüs laufen nicht im Kreis (links bleibt links)
    if (Input.pressed(prev) || (horizontal ? false : Input.pressed('left'))) { this.focus = horizontal ? Math.max(0, this.focus - 1) : (this.focus - 1 + n) % n; Audio.sfx('click'); }
    if (Input.pressed(next) || (horizontal ? false : Input.pressed('right'))) { this.focus = horizontal ? Math.min(n - 1, this.focus + 1) : (this.focus + 1) % n; Audio.sfx('click'); }
    this.focus = clamp(this.focus, 0, n - 1);
    if (Input.pressed('confirm')) { Audio.sfx('select'); return this.buttons[this.focus].id; }
    return null;
  }

  // =========================================================
  //  Startbildschirm
  // =========================================================
  drawTitle(ctx) {
    const { W, H } = this;
    const t = this.game.realTime;
    // Titel mit Bluttropfen und Flackern
    const ts = Math.max(2, Math.min(Math.floor((W * 0.84) / (11 * 6)), Math.floor((H * 0.2) / 7)));
    const tw = textWidth('JACKY JONES', ts);
    const tx = W / 2 - tw / 2, ty = Math.round(H * 0.14);
    const flick = Math.sin(t * 13) > 0.94 || Math.sin(t * 2.7) > 0.985 ? 0.35 : 1;
    ctx.globalAlpha = flick;
    drawText(ctx, 'JACKY JONES', tx, ty + Math.max(1, Math.floor(ts / 2)), { scale: ts, color: '#2a0206' });
    drawText(ctx, 'JACKY JONES', tx, ty, { scale: ts, color: COL.red });
    // Tropfen
    ctx.fillStyle = COL.blood;
    for (let i = 0; i < 11; i++) {
      if (i === 5) continue;
      const len = ((t * 0.35 + i * 0.37) % 1) * ts * 7;
      const dx = tx + i * 6 * ts + ((i * 3) % 5) * ts;
      ctx.fillRect(dx, ty + 7 * ts - ts, ts, len);
      ctx.fillRect(dx - (len > ts * 4 ? 0 : 0), ty + 7 * ts - ts + len, ts, ts);
    }
    ctx.globalAlpha = 1;
    this.text(ctx, 'EINE NACHT IN SCHMERZKE', W / 2, ty + ts * 9, Math.max(1, this.s), COL.dim, 'center');

    this.beginMenu('title');
    const bw = Math.round(this.s * 6 * 18), bh = Math.round(this.s * 14);
    const bx = Math.round(W / 2 - bw / 2);
    let by = Math.round(H * 0.5);
    const gap = Math.round(bh * 1.25);
    this.button(ctx, 'play', 'SPIELEN', bx, by, bw, bh); by += gap;
    this.button(ctx, 'scores', 'HIGHSCORES', bx, by, bw, bh); by += gap;
    this.button(ctx, 'sound', Audio.muted ? 'TON: AUS' : 'TON: AN', bx, by, bw, bh);
    const hint = Input.lastWasTouch ? 'TIPPEN ZUM AUSWÄHLEN' : 'PFEILE + ENTER ODER MAUS';
    this.text(ctx, hint, W / 2, H - this.s * 12, Math.max(1, this.s - 1), COL.dim, 'center');
    return this.menuInput();
  }

  // =========================================================
  //  Geräteauswahl
  // =========================================================
  drawDevice(ctx, touchLikely) {
    const { W, H, s } = this;
    this.text(ctx, 'WÄHLE DEIN GERÄT', W / 2, H * 0.12, s * 2, COL.red, 'center');
    this.beginMenu('device');
    const bw = Math.round(Math.min(W * 0.38, s * 6 * 22)), bh = Math.round(Math.min(H * 0.5, bw * 0.9));
    const gap = Math.round(W * 0.04);
    const x1 = Math.round(W / 2 - bw - gap / 2), x2 = Math.round(W / 2 + gap / 2), y = Math.round(H * 0.28);
    this.button(ctx, 'pc', '', x1, y, bw, bh);
    this.button(ctx, 'handy', '', x2, y, bw, bh);
    const ic = Math.max(2, Math.floor(bh / 40));
    // Symbole
    this.iconPC(ctx, x1 + bw / 2, y + bh * 0.36, ic);
    this.iconPhone(ctx, x2 + bw / 2, y + bh * 0.36, ic, 0);
    this.text(ctx, 'PC', x1 + bw / 2, y + bh * 0.66, s * 2, '#fff', 'center');
    this.text(ctx, 'HANDY', x2 + bw / 2, y + bh * 0.66, s * 2, '#fff', 'center');
    const hs = Math.max(1, s - 1);
    this.text(ctx, 'TASTATUR', x1 + bw / 2, y + bh * 0.84, hs, COL.dim, 'center');
    this.text(ctx, 'TOUCH', x2 + bw / 2, y + bh * 0.84, hs, COL.dim, 'center');
    const rec = touchLikely ? x2 : x1;
    this.text(ctx, 'EMPFOHLEN', rec + bw / 2, y - s * 10, hs, COL.green, 'center');
    if (this.focusGroup === 'device' && this.justEntered !== 'device') { this.focus = touchLikely ? 1 : 0; this.justEntered = 'device'; }
    return this.menuInput(true);
  }
  iconPC(ctx, cx, cy, k) {
    const r = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(cx + x * k), Math.round(cy + y * k), w * k, h * k); };
    r(-12, -12, 24, 15, '#8a8a96'); r(-11, -11, 22, 13, '#1a2a44'); r(-9, -9, 6, 2, '#4a6a9a');
    r(-3, 3, 6, 3, '#6a6a76'); r(-7, 6, 14, 2, '#6a6a76');
    r(-14, 10, 28, 6, '#5a5a66');
    for (let i = 0; i < 6; i++) r(-13 + i * 4.5, 11, 3, 2, '#2a2a30');
    r(-8, 14, 16, 1, '#2a2a30');
  }
  iconPhone(ctx, cx, cy, k, rot) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
    const r = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x * k), Math.round(y * k), w * k, h * k); };
    r(-7, -13, 14, 26, '#8a8a96'); r(-6, -11, 12, 20, '#1a2a44'); r(-2, 10, 4, 2, '#4a4a54'); r(-4, -9, 4, 2, '#4a6a9a');
    ctx.restore();
  }

  // =========================================================
  //  Charakterauswahl
  // =========================================================
  drawCharSelect(ctx) {
    const { W, H, s } = this;
    const t = this.game.realTime;
    this.text(ctx, 'WÄHLE DEINE FIGUR', W / 2, H * 0.05, s * 2, COL.red, 'center');
    const n = 3, gap = Math.round(W * 0.02);
    const cw = Math.floor((W - gap * 4) / 3), ch = Math.round(H * 0.74);
    const cy = Math.round(H * 0.15);
    let picked = null;
    this.beginMenu('char');
    for (let i = 0; i < n; i++) {
      const id = CHAR_ORDER[i];
      const c = CHARACTERS[id];
      const cx = gap + i * (cw + gap);
      this.buttons.push({ id, x: cx, y: cy, w: cw, h: ch });
      if (Input.mouse.moved && !Input.lastWasTouch && Input.mouse.x >= cx && Input.mouse.x <= cx + cw && Input.mouse.y >= cy && Input.mouse.y <= cy + ch) this.focus = i;
      const f = this.focus === i;
      this.panel(ctx, cx, cy, cw, ch, f ? COL.focus : COL.border, f ? 'rgba(50,8,14,0.9)' : COL.panel);
      // Große Pixel-Figur (läuft auf der Stelle, wenn ausgewählt)
      const fs = Math.max(2, Math.floor(Math.min(cw * 0.55, ch * 0.42) / CELL));
      const col = f ? 2 + (Math.floor(t * 7) % 4) : Math.floor(t * 1.5) % 2;
      const fx = cx + cw / 2 - (CELL * fs) / 2, fy = cy + Math.round(ch * 0.03);
      ctx.imageSmoothingEnabled = false;
      if (f) { ctx.fillStyle = 'rgba(255,60,40,0.12)'; ctx.beginPath(); ctx.ellipse(cx + cw / 2, fy + CELL * fs * 0.96, CELL * fs * 0.4, CELL * fs * 0.08, 0, 0, Math.PI * 2); ctx.fill(); }
      drawCharFrame(ctx, id, 0, col, fx, fy, fs);
      // Texte
      let ty = fy + CELL * fs + s * 2;
      const ns = Math.max(1, Math.min(s * 2, Math.floor(cw / (6 * 8))));
      this.text(ctx, c.name, cx + cw / 2, ty, ns, f ? '#ffffff' : COL.text, 'center');
      ty += 9 * ns;
      // Schriftgröße so wählen, dass der Text in die Karte passt
      let ts = Math.max(1, s);
      const lines = (sc) => {
        const maxC = Math.floor((cw - sc * 8) / (6 * sc));
        return [wrapText(c.strengths, maxC), wrapText(c.weaknesses, maxC)];
      };
      while (ts > 1) {
        const [a, b] = lines(ts);
        const need = (a.length + b.length + 2) * 9 * ts + 5 * ts;
        if (ty + need < cy + ch - s * 3 && Math.floor((cw - ts * 8) / (6 * ts)) >= 12) break;
        ts--;
      }
      const [la, lb] = lines(ts);
      const lx = cx + ts * 4;
      this.text(ctx, 'STÄRKEN:', lx, ty, ts, COL.green); ty += 9 * ts;
      la.forEach((l) => { this.text(ctx, l, lx, ty, ts, COL.text); ty += 9 * ts; });
      ty += 5 * ts;
      this.text(ctx, 'SCHWÄCHEN:', lx, ty, ts, '#ff6a6a'); ty += 9 * ts;
      lb.forEach((l) => { this.text(ctx, l, lx, ty, ts, COL.text); ty += 9 * ts; });
    }
    const hint = Input.lastWasTouch ? 'TIPPE AUF DEINE FIGUR' : '← → WÄHLEN · ENTER/LEERTASTE: LOS';
    this.text(ctx, hint, W / 2, H - s * 11, Math.max(1, s - 1), COL.dim, 'center');
    for (const tap of Input.taps) {
      const b = this.buttons.find((b) => tap.x >= b.x && tap.x <= b.x + b.w && tap.y >= b.y && tap.y <= b.y + b.h);
      if (b) picked = b.id;
    }
    if (Input.pressed('left')) { this.focus = (this.focus + 2) % 3; Audio.sfx('click'); }
    if (Input.pressed('right')) { this.focus = (this.focus + 1) % 3; Audio.sfx('click'); }
    if (Input.pressed('confirm')) picked = CHAR_ORDER[this.focus];
    if (Input.pressed('back')) return 'back';
    if (picked) Audio.sfx('select');
    return picked;
  }

  // =========================================================
  //  Highscore-Liste
  // =========================================================
  drawScoreList(ctx, y0, highlight = -1, maxH = null) {
    const { W, s } = this;
    const list = loadScores();
    const ls = Math.max(1, s);
    const rowH = 10 * ls;
    const tw = Math.min(W * 0.8, ls * 6 * 40);
    const x0 = W / 2 - tw / 2;
    this.text(ctx, 'PLATZ  NAME          RUNDE   PUNKTE', x0, y0, ls, COL.dim);
    let y = y0 + rowH * 1.4;
    if (!list.length) this.text(ctx, 'NOCH KEINE EINTRÄGE', W / 2, y, ls, COL.text, 'center');
    list.forEach((e, i) => {
      if (maxH && y > y0 + maxH) return;
      const c = i === highlight ? (Math.floor(this.game.realTime * 4) % 2 ? COL.gold : '#ffffff') : i < 3 ? COL.gold : COL.text;
      this.text(ctx, String(i + 1).padStart(2, ' ') + '.', x0, y, ls, c);
      this.text(ctx, String(e.name || '???').slice(0, 12), x0 + ls * 6 * 7, y, ls, c);
      this.text(ctx, String(e.round || 1), x0 + ls * 6 * 23, y, ls, c, 'right');
      this.text(ctx, String(e.score), x0 + tw, y, ls, c, 'right');
      y += rowH;
    });
    return y;
  }

  drawHighscores(ctx) {
    const { W, H, s } = this;
    this.text(ctx, 'HIGHSCORES', W / 2, H * 0.07, s * 2, COL.red, 'center');
    this.drawScoreList(ctx, H * 0.2);
    this.beginMenu('hs');
    const bw = s * 6 * 14, bh = s * 13;
    this.button(ctx, 'back', 'ZURÜCK', W / 2 - bw / 2, H - bh - s * 10, bw, bh);
    if (Input.pressed('back')) return 'back';
    return this.menuInput();
  }

  // =========================================================
  //  Pause
  // =========================================================
  drawPause(ctx) {
    const { W, H, s } = this;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, W, H);
    this.text(ctx, 'PAUSE', W / 2, H * 0.16, s * 3, COL.red, 'center');
    this.beginMenu('pause');
    const bw = s * 6 * 18, bh = s * 14, gap = Math.round(bh * 1.25);
    const bx = W / 2 - bw / 2;
    let by = H * 0.36;
    this.button(ctx, 'resume', 'WEITER', bx, by, bw, bh); by += gap;
    this.button(ctx, 'sound', Audio.muted ? 'TON: AUS' : 'TON: AN', bx, by, bw, bh); by += gap;
    this.button(ctx, 'menu', 'ZUM MENÜ', bx, by, bw, bh);
    const g = this.game;
    this.text(ctx, `RUNDE ${g.round} · ${g.totalScore()} PUNKTE`, W / 2, H - s * 14, Math.max(1, s - 1), COL.dim, 'center');
    if (Input.pressed('pause')) return 'resume';
    return this.menuInput();
  }

  // =========================================================
  //  Game Over
  // =========================================================
  drawGameOver(ctx, st) {
    const { W, H, s } = this;
    const g = this.game;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, W, H);
    const ts = Math.max(2, Math.min(s * 4, Math.floor(W * 0.6 / 54)));
    this.text(ctx, 'GAME OVER', W / 2, H * 0.06, ts, COL.red, 'center');
    const c = CHARACTERS[g.charId];
    let y = H * 0.06 + ts * 9;
    this.text(ctx, `${c.name} wurde von Jackys Welt verschluckt.`, W / 2, y, Math.max(1, s - 1), COL.dim, 'center');
    y += s * 12;
    const ls = Math.max(1, s - (W < 900 ? 1 : 0));
    const stats = [
      ['RUNDEN GESCHAFFT', g.stats.rounds], ['GEGNER BESIEGT', g.stats.kills], ['JACKYS BESIEGT', g.stats.jackys],
      ['ÜBERLEBT', `${Math.floor(g.stats.time / 60)}:${String(Math.floor(g.stats.time % 60)).padStart(2, '0')} MIN`],
    ];
    const sw = Math.min(W * 0.7, ls * 6 * 34);
    for (const [k, v] of stats) {
      this.text(ctx, k, W / 2 - sw / 2, y, ls, COL.text);
      this.text(ctx, String(v), W / 2 + sw / 2, y, ls, COL.gold, 'right');
      y += ls * 10;
    }
    this.text(ctx, 'PUNKTE', W / 2 - sw / 2, y + ls * 2, ls * 2, COL.text);
    this.text(ctx, String(g.totalScore()), W / 2 + sw / 2, y + ls * 2, ls * 2, COL.gold, 'right');
    y += ls * 22;
    this.beginMenu('go' + st.step);
    const bh = s * 13;
    if (st.step === 'name') {
      this.text(ctx, 'DEIN NAME:', W / 2, y, s, COL.text, 'center');
      st.inputRect = { x: W / 2 - s * 6 * 9, y: y + s * 10, w: s * 6 * 18, h: s * 14 };
      const bw = s * 6 * 14;
      this.button(ctx, 'save', 'SPEICHERN', W / 2 - bw / 2, y + s * 30, bw, bh);
      return this.menuInput();
    }
    // Liste
    this.drawScoreList(ctx, y, st.rank, H - y - bh - s * 16);
    const bw = s * 6 * 12;
    this.button(ctx, 'again', 'NOCHMAL', W / 2 - bw - s * 4, H - bh - s * 6, bw, bh);
    this.button(ctx, 'menu', 'MENÜ', W / 2 + s * 4, H - bh - s * 6, bw, bh);
    return this.menuInput(true);
  }

  // =========================================================
  //  Vollbild-Knopf (Pflicht vor dem Spielen)
  // =========================================================
  drawFullscreenGate(ctx, inGame) {
    const { W, H } = this;
    const t = this.game.realTime;
    ctx.fillStyle = 'rgba(5,4,10,0.9)'; ctx.fillRect(0, 0, W, H);
    const s = Math.max(2, Math.floor(Math.min(W / 300, H / 170)));
    const ts = Math.max(2, Math.min(Math.floor((W * 0.8) / 66), Math.floor((H * 0.16) / 7)));
    this.text(ctx, 'JACKY JONES', W / 2, H * 0.12, ts, COL.red, 'center', '#2a0206');
    this.text(ctx, inGame ? 'SPIEL PAUSIERT' : 'NUR IM VOLLBILD SPIELBAR', W / 2, H * 0.12 + ts * 10, Math.max(1, s - 1), COL.dim, 'center');
    // großer pulsierender Knopf
    const bw = Math.min(W * 0.8, s * 6 * 22), bh = s * 26;
    const bx = W / 2 - bw / 2, by = H * 0.5 - bh / 2;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    this.panel(ctx, bx, by, bw, bh, pulse > 0.5 ? '#ff4a3a' : COL.blood, 'rgba(70,8,16,0.95)');
    // Vollbild-Symbol (vier Ecken)
    const k = Math.max(2, Math.floor(s * 1.2)), ix = bx + s * 8, iy = by + bh / 2 - 5 * k;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ix, iy, 4 * k, k); ctx.fillRect(ix, iy, k, 4 * k);
    ctx.fillRect(ix + 6 * k, iy, 4 * k, k); ctx.fillRect(ix + 9 * k, iy, k, 4 * k);
    ctx.fillRect(ix, iy + 9 * k, 4 * k, k); ctx.fillRect(ix, iy + 6 * k, k, 4 * k);
    ctx.fillRect(ix + 6 * k, iy + 9 * k, 4 * k, k); ctx.fillRect(ix + 9 * k, iy + 6 * k, k, 4 * k);
    let ls = s * 2;
    while (ls > 1 && textWidth('VOLLBILD', ls) > bw - s * 30) ls--;
    this.text(ctx, 'VOLLBILD', bx + bw / 2 + s * 6, by + bh / 2 - (7 * ls) / 2, ls, '#ffffff', 'center');
    const hint = Input.lastWasTouch || this.game.touchLikely ? 'TIPPE IRGENDWO HIN' : 'KLICKE ODER DRÜCKE EINE TASTE';
    this.text(ctx, hint, W / 2, by + bh + s * 10, Math.max(1, s - 1), COL.text, 'center');
  }

  // =========================================================
  //  "Bitte Handy drehen"
  // =========================================================
  drawRotate(ctx) {
    const { W, H } = this;
    ctx.fillStyle = '#07050a'; ctx.fillRect(0, 0, W, H);
    const k = Math.max(3, Math.floor(Math.min(W, H) / 70));
    const rot = (Math.sin(this.game.realTime * 2) * 0.5 + 0.5) * Math.PI / 2;
    this.iconPhone(ctx, W / 2, H * 0.4, k, -rot);
    const s = Math.max(2, Math.floor(W / 140));
    this.text(ctx, 'BITTE HANDY', W / 2, H * 0.62, s, COL.red, 'center');
    this.text(ctx, 'DREHEN', W / 2, H * 0.62 + s * 10, s, COL.red, 'center');
    this.text(ctx, 'QUERFORMAT', W / 2, H * 0.62 + s * 22, Math.max(1, s - 1), COL.dim, 'center');
  }

  // =========================================================
  //  HUD
  // =========================================================
  drawHUD(ctx) {
    const g = this.game;
    const { W, H } = this;
    const hs = this.hs;
    const pad = hs * 4;
    // --- Heldenleisten oben links ---
    let y = pad;
    const pw = hs * 6 * 13, ph = hs * 17;
    for (const h of g.heroes) {
      this.panel(ctx, pad, y, pw, ph, h.isPlayer ? '#c8a040' : COL.border);
      // Porträt (Kopf aus dem Sprite-Sheet)
      const ps = hs;
      ctx.save();
      ctx.beginPath(); ctx.rect(pad + hs * 2, y + hs, 16 * ps, ph - hs * 2); ctx.clip();
      drawCharFrame(ctx, h.id, 0, h.ko ? 9 : 0, pad + hs * 2 - 4 * ps, y + hs - 1 * ps, ps);
      ctx.restore();
      const tx = pad + hs * 20;
      this.text(ctx, h.def.name + (h.isPlayer ? ' ▶' : ''), tx, y + hs * 2, hs, h.ko ? '#888' : '#fff');
      const bw = pw - hs * 23;
      this.bar(ctx, tx, y + hs * 11, bw, hs * 3, h.hp / h.maxHp, h.ko ? '#555' : h.hp / h.maxHp < 0.3 ? '#e03030' : '#4ac04a');
      if (h.ko) this.text(ctx, 'K.O.', tx + bw, y + hs * 2, hs, '#ff5050', 'right');
      else if (h.shield > 0) this.text(ctx, 'SCHILD', tx + bw, y + hs * 2, hs, '#8ac8ff', 'right');
      else if (h.boost > 0) this.text(ctx, 'BOOST', tx + bw, y + hs * 2, hs, '#ff7a5a', 'right');
      y += ph + hs * 2;
    }
    // --- High-Level, Runde, Punkte ---
    this.panel(ctx, pad, y, pw, hs * 34);
    const lx = pad + hs * 3;
    this.text(ctx, 'HIGH', lx, y + hs * 3, hs, '#9aff7a');
    const hv = Math.round(g.highShown);
    this.text(ctx, hv + '%', pad + pw - hs * 3, y + hs * 3, hs, '#9aff7a', 'right');
    const hb = pw - hs * 6;
    const hue = (g.realTime * 60) % 360;
    this.bar(ctx, lx, y + hs * 12, hb, hs * 3, hv / 100, hv > 70 ? `hsl(${hue},80%,55%)` : '#6ad04a', '#0e2010');
    this.text(ctx, 'RUNDE', lx, y + hs * 17, hs, COL.text);
    this.text(ctx, String(g.round), pad + pw - hs * 3, y + hs * 17, hs, COL.gold, 'right');
    this.text(ctx, 'PUNKTE', lx, y + hs * 26, hs, COL.text);
    this.text(ctx, String(g.totalScore()), pad + pw - hs * 3, y + hs * 26, hs, COL.gold, 'right');
    y += hs * 34 + hs * 2;
    // Flüche / Segen
    if (g.curse) {
      const C = CURSES[g.curse.type];
      this.panel(ctx, pad, y, pw, hs * 20, C.color);
      this.text(ctx, 'FLUCH', lx, y + hs * 3, hs, C.color);
      this.text(ctx, Math.ceil(g.curse.t) + 'S', pad + pw - hs * 3, y + hs * 3, hs, '#fff', 'right');
      this.text(ctx, C.short, lx, y + hs * 11, hs, '#ffffff');
      y += hs * 22;
    }

    // --- Mini-Map oben rechts ---
    this.drawMinimap(ctx);

    // --- Boss-Lebensbalken oben ---
    if (g.boss && !g.boss.dead) {
      const bw = Math.min(W * 0.42, hs * 6 * 34), bx = W / 2 - bw / 2, by = pad;
      this.panel(ctx, bx - hs * 3, by, bw + hs * 6, hs * 18, '#8a1010');
      this.text(ctx, 'JACKY JONES', W / 2, by + hs * 2, hs, '#ff4a3a', 'center');
      this.text(ctx, 'R' + g.boss.round, bx + bw, by + hs * 2, hs, COL.dim, 'right');
      this.bar(ctx, bx, by + hs * 11, bw, hs * 4, g.boss.hp / g.boss.maxHp, '#c01818', '#2a0808');
    }

    // --- Banner (große Meldungen in der Mitte, untereinander gestapelt) ---
    if (!g.paused) {
      const free = W - 2 * (pad + pw + hs * 4);
      let by = Math.round(H * 0.26);
      for (const b of g.banners) {
        const a = Math.min(1, b.t * 4, (b.life - b.t) * 3);
        // Schriftgröße so wählen, dass das Banner zwischen HUD und Mini-Map passt
        let bs = b.big ? hs * 3 : hs * 2;
        while (bs > 1 && textWidth(b.text, bs) > free) bs--;
        let ss = hs;
        while (ss > 1 && b.sub && textWidth(b.sub, ss) > free) ss--;
        if (a > 0) {
          ctx.globalAlpha = b.blink && Math.floor(g.realTime * 6) % 2 ? a * 0.4 : a;
          this.text(ctx, b.text, W / 2, by, bs, b.color, 'center');
          if (b.sub) this.text(ctx, b.sub, W / 2, by + bs * 9, ss, COL.text, 'center');
          ctx.globalAlpha = 1;
        }
        by += bs * 9 + (b.sub ? ss * 10 : 0) + hs * 4;
      }
    }

    // --- Pfeil zum nächsten Ziel am Bildschirmrand ---
    this.drawTargetArrow(ctx);

    // --- Dialog (Zwischensequenz) ---
    if (g.dialog) this.drawDialog(ctx, g.dialog);

    // --- Hinweis unten (nur PC, am Anfang) ---
    if (g.device === 'pc' && g.hintT > 0 && !g.cutscene) {
      ctx.globalAlpha = Math.min(1, g.hintT);
      this.text(ctx, 'WASD/PFEILE: LAUFEN · LEERTASTE: SCHLAGEN · ESC: PAUSE · M: TON', W / 2, H - hs * 12, Math.max(1, hs - 1), COL.dim, 'center');
      ctx.globalAlpha = 1;
    }
    // Ton-/Pause-Knöpfe (für Maus & Touch)
    this.drawHudButtons(ctx);
  }

  /** Mini-Map mit Route, Zielen und Figuren. */
  drawMinimap(ctx) {
    const g = this.game;
    const { W, H } = this;
    const hs = this.hs;
    const pad = hs * 4;
    const mh = Math.round(H * (g.isHandyLayout() ? 0.42 : 0.36));
    const k = mh / MAP_H;
    const mw = Math.round(MAP_W * k);
    const mx = W - mw - pad, my = pad;
    this.mini = { x: mx, y: my, w: mw, h: mh };
    ctx.fillStyle = '#000'; ctx.fillRect(mx - hs, my - hs, mw + hs * 2, mh + hs * 2);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(g.map.minimap, mx, my, mw, mh);
    ctx.globalAlpha = 1;
    // Abdunkeln (Nacht)
    ctx.fillStyle = 'rgba(10,0,20,0.25)'; ctx.fillRect(mx, my, mw, mh);
    const P = (p) => [mx + p.x * k, my + p.y * k];
    // Route
    ctx.lineWidth = Math.max(1, hs * 0.6);
    for (let i = 0; i < ROUTE.length - 1; i++) {
      const done = i < g.routeIdx - 1;
      ctx.strokeStyle = done ? 'rgba(120,120,120,0.6)' : 'rgba(255,214,90,0.9)';
      const [ax, ay] = P(ROUTE[i]), [bx, by] = P(ROUTE[i + 1]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    const dot = (x, y, r, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x - r), Math.round(y - r), Math.round(r * 2), Math.round(r * 2)); };
    // Deans Haus
    const [hx, hy] = P(ROUTE[0]);
    dot(hx, hy, hs * 1.6, '#ffcc33');
    // Boss-Arena
    const bcp = ROUTE.find((r) => r.boss);
    const [bx, by] = P(bcp);
    if (!g.bossDefeatedThisRound) { dot(bx, by, hs * 1.8, Math.floor(g.realTime * 3) % 2 ? '#ff2020' : '#800000'); }
    // Nächstes Ziel blinkt
    if (g.routeIdx < ROUTE.length) {
      const [nx, ny] = P(ROUTE[g.routeIdx]);
      if (Math.floor(g.realTime * 4) % 2) dot(nx, ny, hs * 1.4, '#ffffff');
    }
    // Hexen
    if (g.witchEast && !g.witchEast.gone) { const [wx, wy] = P({ x: g.witchEast.x / 16, y: g.witchEast.y / 16 }); dot(wx, wy, hs, '#90ff80'); }
    // Gegner (nur in der Nähe)
    for (const e of g.enemies) { const [ex, ey] = P({ x: e.x / 16, y: e.y / 16 }); dot(ex, ey, Math.max(1, hs * 0.5), '#ff5050'); }
    // Helden
    for (const h of g.heroes) {
      const [px_, py_] = P({ x: h.x / 16, y: h.y / 16 });
      dot(px_, py_, h.isPlayer ? hs * 1.3 : hs * 0.8, h.isPlayer ? '#ffffff' : '#8ac8ff');
    }
    // Straßenname
    const name = g.map.streetNameAt(g.player.x, g.player.y);
    const ns = Math.max(1, hs - 1);
    const tw = textWidth(name, ns);
    this.text(ctx, name, Math.min(mx + mw, W - pad), my + mh + hs * 3, ns, '#e8dca0', 'right');
    this.miniBottom = my + mh + hs * 3 + ns * 9;
    void tw;
  }

  /** Ton- und Pause-Knopf unter der Mini-Map. */
  drawHudButtons(ctx) {
    const g = this.game;
    const L = this.touchLayout;
    if (!L) return;
    const draw = (r, kind) => {
      this.panel(ctx, r.x, r.y, r.w, r.h, '#6a3a4a', 'rgba(10,6,14,0.7)');
      const k = Math.max(1, Math.floor(r.w / 14));
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      ctx.fillStyle = '#e8e0ee';
      if (kind === 'pause') { ctx.fillRect(cx - 4 * k, cy - 4 * k, 3 * k, 8 * k); ctx.fillRect(cx + 1 * k, cy - 4 * k, 3 * k, 8 * k); }
      else {
        ctx.fillRect(cx - 5 * k, cy - 2 * k, 3 * k, 4 * k);
        for (let i = 0; i < 4; i++) ctx.fillRect(cx - 2 * k + i * k, cy - (2 + i) * k, k, (4 + i * 2) * k);
        if (Audio.muted) { ctx.fillStyle = '#ff4040'; for (let i = -4; i <= 4; i++) ctx.fillRect(cx + i * k, cy + i * k, k, k); }
        else { ctx.fillRect(cx + 4 * k, cy - 3 * k, k, 6 * k); }
      }
    };
    draw(L.pause, 'pause');
    draw(L.mute, 'mute');
    void g;
  }

  /** Layout der Touch-Steuerung (wird an Input weitergegeben). */
  layoutTouch() {
    const { W, H } = this;
    if (!W) return;
    const m = Math.min(W, H);
    const R = Math.round(m * 0.13);
    const bsz = Math.round(Math.max(this.hs * 14, m * 0.085));
    const pad = this.hs * 4;
    const mh = Math.round(H * (this.game.isHandyLayout() ? 0.42 : 0.36));
    const top = pad + mh + this.hs * 14;
    this.touchLayout = {
      joyRadius: R,
      attack: { x: W - R * 1.55, y: H - R * 1.45, r: Math.round(R * 0.95) },
      pause: { x: W - pad - bsz, y: top, w: bsz, h: bsz },
      mute: { x: W - pad - bsz * 2 - this.hs * 3, y: top, w: bsz, h: bsz },
    };
    Input.layout = this.touchLayout;
  }

  /** Virtueller Joystick + Schlag-Button. */
  drawTouch(ctx) {
    const L = this.touchLayout;
    const R = L.joyRadius;
    const j = Input.joy;
    ctx.save();
    if (j.active) {
      ctx.globalAlpha = 0.35; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(j.bx, j.by, R, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.6; ctx.strokeStyle = '#e8e0ee'; ctx.lineWidth = Math.max(2, this.hs); ctx.stroke();
      let dx = j.x - j.bx, dy = j.y - j.by; const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
      ctx.globalAlpha = 0.8; ctx.fillStyle = '#c8b8d8'; ctx.beginPath(); ctx.arc(j.bx + dx, j.by + dy, R * 0.45, 0, Math.PI * 2); ctx.fill();
    } else {
      // Hinweis, wo der Joystick ist
      const hx = R * 1.5, hy = this.H - R * 1.45;
      ctx.globalAlpha = 0.25; ctx.strokeStyle = '#e8e0ee'; ctx.lineWidth = Math.max(2, this.hs);
      ctx.beginPath(); ctx.arc(hx, hy, R, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.35; ctx.fillStyle = '#c8b8d8'; ctx.beginPath(); ctx.arc(hx, hy, R * 0.45, 0, Math.PI * 2); ctx.fill();
    }
    // Schlag-Button
    const a = L.attack;
    const pressed = Input.held('attack');
    ctx.globalAlpha = pressed ? 0.75 : 0.5;
    ctx.fillStyle = pressed ? '#a02020' : '#601018';
    ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.85; ctx.strokeStyle = '#ff8070'; ctx.lineWidth = Math.max(2, this.hs); ctx.stroke();
    ctx.globalAlpha = 1;
    // Faust-Symbol
    const k = Math.max(2, Math.floor(a.r / 12));
    const fx = a.x - 5 * k, fy = a.y - 6 * k;
    ctx.fillStyle = '#f0c6a4';
    ctx.fillRect(fx, fy + 2 * k, 10 * k, 7 * k);
    ctx.fillStyle = '#c89474';
    for (let i = 1; i < 4; i++) ctx.fillRect(fx + i * 2.5 * k, fy + 2 * k, Math.max(1, k / 2), 3 * k);
    ctx.fillRect(fx, fy + 6 * k, 6 * k, Math.max(1, k / 2));
    this.text(ctx, 'SCHLAG', a.x, a.y + a.r * 0.55, Math.max(1, Math.floor(this.hs * 0.8)), '#ffe0d8', 'center');
    ctx.restore();
  }

  /** Kompass-Pfeil neben der Figur, falls das nächste Ziel nicht im Bild ist. */
  drawTargetArrow(ctx) {
    const g = this.game;
    if (g.cutscene || g.routeIdx >= ROUTE.length || !g.player || g.over) return;
    const cp = ROUTE[g.routeIdx];
    const z = g.zoomDev; // Geräte-Pixel pro Welt-Pixel
    const sx = (cp.x * 16 - g.cam.x) * z, sy = (cp.y * 16 - g.cam.y) * z;
    const { W, H } = this;
    const m = this.hs * 10;
    if (sx > m && sy > m && sx < W - m && sy < H - m) return;
    const px_ = (g.player.x - g.cam.x) * z, py = (g.player.y - 10 - g.cam.y) * z;
    const ang = Math.atan2(sy - py, sx - px_);
    const R = Math.min(W, H) * 0.2;
    ctx.save();
    ctx.translate(px_ + Math.cos(ang) * R, py + Math.sin(ang) * R); ctx.rotate(ang);
    const k = this.hs * 2;
    const pulse = 0.55 + 0.35 * Math.sin(g.realTime * 6);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = cp.boss && !g.bossDefeatedThisRound ? '#ff3a2a' : '#ffd860';
    ctx.beginPath(); ctx.moveTo(4 * k, 0); ctx.lineTo(-3 * k, -3 * k); ctx.lineTo(-1 * k, 0); ctx.lineTo(-3 * k, 3 * k); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  drawDialog(ctx, d) {
    const { W, H } = this;
    const s = this.hs;
    const w = Math.min(W * 0.86, s * 6 * 58), h = s * 26;
    const x = W / 2 - w / 2, y = H - h - s * 8;
    this.panel(ctx, x, y, w, h, '#6a4a7a', 'rgba(8,4,12,0.88)');
    if (d.speaker) {
      const c = CHARACTERS[d.speaker];
      const col = d.speaker === 'dean' ? '#ffb070' : d.speaker === 'boris' ? '#ffd84a' : d.speaker === 'max' ? '#8ac8ff' : '#ff5050';
      this.text(ctx, c ? c.name : d.speaker === 'jacky' ? 'JACKY JONES' : d.speaker, x + s * 5, y + s * 4, s, col);
    }
    const maxC = Math.floor((w - s * 10) / (6 * s));
    const shown = d.text.slice(0, Math.floor(d.chars));
    wrapText(shown, maxC).slice(0, 2).forEach((l, i) => this.text(ctx, l, x + s * 5, y + s * (d.speaker ? 14 : 6) + i * s * 9, s, COL.text));
    if (Math.floor(this.game.realTime * 2) % 2) this.text(ctx, Input.lastWasTouch ? 'TIPPEN = ÜBERSPRINGEN' : 'LEERTASTE = ÜBERSPRINGEN', x + w - s * 4, y + h + s * 2, Math.max(1, s - 1), COL.dim, 'right');
  }
}
