// =============================================================
//  game.js – Hauptprogramm von JACKY JONES
//
//  Ablauf (Szenen):
//    title → device → charselect → play (mit Zwischensequenzen) → gameover
//                    ↘ highscores
//
//  Wichtige Stellen zum Erweitern:
//    • startGame()        – Spielstart, Figuren aufstellen
//    • buildIntro() / buildRoundEnd() – die Rauch-Zwischensequenzen
//    • updatePlay()       – alles, was pro Frame im Spiel passiert
//    • updateRoute()      – Checkpoints der Runde, Bossfight, Rundenende
//    • renderWorld()      – Zeichenreihenfolge (Welt → Licht → Leuchten)
//    • effectParams()     – wie stark Nebel/Wabern/Farben pro High-Level sind
// =============================================================
import { TILE, clamp, lerp, dist, rand, choice } from './utils.js';
import { drawText } from './font.js';
import { loadOverrides, listSprites, exportSprite } from './sprites.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { GameMap, ROUTE, ZONES, G } from './map.js';
import { Effects } from './effects.js';
import { Hero, CHARACTERS, CHAR_ORDER } from './player.js';
import { Enemy, WitchEast, WitchWest, CURSES, pickEnemyType } from './enemies.js';
import { Jacky } from './boss.js';
import { UI, saveScore } from './ui.js';

const view = document.getElementById('game');   // sichtbarer Pixel-Canvas (niedrige Auflösung)
const uiCanvas = document.getElementById('ui'); // Overlay für HUD & Menüs (volle Auflösung)
const nameInput = document.getElementById('nameInput');
const vctx = view.getContext('2d');
const uctx = uiCanvas.getContext('2d');

// Sprüche für die Rauchszenen zwischen den Runden
const LINES = {
  dean: ['Zuhause. Jetzt erst recht einen.', 'Ich hab Jacky schon zweimal gepackt. Dreimal geht auch.', 'Ich merk nix... doch. Ich merk was.'],
  boris: ['Ich bau den nächsten. Größer.', 'Vorsicht, ich bin zerbrechlich.', 'Bauen ist eine Kunst, Jungs.'],
  max: ['Frische Luft wird überbewertet.', 'Das ist wie ein Bosslevel, nur in echt.', 'Mir ist schwindelig... aber geil.'],
  jacky: ['Hehehe... die nächste Runde gehört mir.', 'Ich werde stärker... und ihr immer higher.', 'Schmerzke gehört MIR.', 'Ihr kommt hier nie wieder raus...'],
};

class Game {
  constructor() {
    this.realTime = 0;
    this.scene = 'title';
    this.device = null;
    try { this.device = localStorage.getItem('jackyjones_device'); } catch (_) { this.device = null; }
    if (this.device !== 'pc' && this.device !== 'handy') this.device = null;
    this.deviceChosen = false;
    this.map = new GameMap();
    this.fx = new Effects();
    this.ui = new UI(this);
    this.heroes = [];
    this.enemies = []; this.projectiles = []; this.clouds = [];
    this.banners = [];
    this.cam = { x: 0, y: 0 };
    this.titleS = 0;
    this.jackyWorld = 1;
    this.highShown = 10; this.high = 10;
    this.shakeAmp = 0; this.shakeT = 0;
    this.cssBlur = 0; this.csWave = 0; this.flash = 0; this.flashColor = '#ffffff';
    this.paused = false;
    this.timeScale = 1;
    this.lastFilter = '';
    this.goState = { step: 'name', rank: -1 };
    this.round = 1;
    this.stats = { rounds: 0, kills: 0, jackys: 0, time: 0 };
    this.scorePts = 0;
    this.routeIdx = 1;
    this.godMode = false;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.scene === 'play' && !this.over) this.paused = true; });
    this.setupNameInput();
    Audio.music('menu');
    this.last = performance.now() / 1000;
    requestAnimationFrame((t) => this.frame(t));
  }

  // =========================================================
  //  Bildschirmgröße & Pixel-Skalierung
  // =========================================================
  isHandyLayout() {
    if (this.device) return this.device === 'handy';
    return window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  }
  get touchLikely() { return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window; }

  /**
   * Der Welt-Canvas hat eine kleine Auflösung (ca. 13 Kacheln hoch) und wird
   * mit einem GANZZAHLIGEN Faktor hochskaliert → pixel-perfekt.
   */
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cssW = window.innerWidth, cssH = window.innerHeight;
    const devW = Math.max(1, Math.round(cssW * dpr)), devH = Math.max(1, Math.round(cssH * dpr));
    const targetH = this.isHandyLayout() ? 196 : 216;
    const zoom = Math.max(1, Math.round(devH / targetH));
    const vw = Math.ceil(devW / zoom), vh = Math.ceil(devH / zoom);
    view.width = vw; view.height = vh;
    view.style.width = (vw * zoom) / dpr + 'px';
    view.style.height = (vh * zoom) / dpr + 'px';
    vctx.imageSmoothingEnabled = false;
    uiCanvas.width = devW; uiCanvas.height = devH;
    uiCanvas.style.width = cssW + 'px'; uiCanvas.style.height = cssH + 'px';
    this.dpr = dpr; this.zoomDev = zoom;
    this.viewW = vw; this.viewH = vh;
    this.buffer = document.createElement('canvas');
    this.buffer.width = vw; this.buffer.height = vh;
    this.bctx = this.buffer.getContext('2d');
    this.bctx.imageSmoothingEnabled = false;
    this.fx.resize(vw, vh);
    this.ui.resize(devW, devH);
  }

  get needsRotate() { return this.device === 'handy' && window.innerHeight > window.innerWidth; }

  // ---------------------------------------------------------
  //  Vollbild-Pflicht: Gespielt wird nur im Vollbild.
  //  Geht das auf einem Gerät nicht (z. B. iPhone-Safari), wird man nicht ausgesperrt.
  // ---------------------------------------------------------
  get fsSupported() {
    const el = document.documentElement;
    return !!(el.requestFullscreen || el.webkitRequestFullscreen) && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  }
  get isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  get isStandalone() {
    const m = (q) => window.matchMedia && window.matchMedia(q).matches;
    return m('(display-mode: fullscreen)') || m('(display-mode: standalone)') || navigator.standalone === true;
  }
  /** Muss gerade der Vollbild-Knopf gezeigt werden? */
  needsFullscreenGate() { return this.fsSupported && !this.isFullscreen && !this.isStandalone && !this.fsDenied; }

  // =========================================================
  //  Hauptschleife
  // =========================================================
  frame(ts) {
    const now = ts / 1000;
    let dt = Math.min(now - this.last, 1 / 20);
    if (dt < 0) dt = 0;
    this.last = now;
    this.realTime += dt;
    try {
      this.step(dt);
      this.render();
    } catch (err) {
      // Fehler sichtbar machen statt einzufrieren
      console.error(err);
    }
    Input.endFrame();
    requestAnimationFrame((t) => this.frame(t));
  }

  step(dt) {
    if (Input.pressed('mute')) Audio.toggle();
    // Touch-Steuerung nur, wenn man wirklich selbst spielt (in Szenen zählt ein Tipp als "weiter")
    Input.touchControls = this.scene === 'play' && this.device === 'handy' && !this.cutscene && !this.paused && !this.over && !this.needsFullscreenGate();
    if (this.scene === 'play' && this.needsFullscreenGate() && !this.over) { this.paused = true; Input.releaseTouch(); }
    if (this.scene === 'play') {
      if (!this.paused && !this.over && Input.consume('pause')) { this.paused = true; Input.releaseTouch(); Audio.sfx('click'); }
      if (!this.paused && !this.needsRotate) this.updatePlay(dt * this.timeScale, dt);
      else this.fx.update(0);
    } else if (this.scene === 'gameover') {
      this.updatePlay(dt * 0.25, dt);
    } else {
      // Menü-Hintergrund: Kamera gleitet durch Schmerzke
      this.titleS += dt * 22;
      this.updateTitleCam();
      this.fx.update(dt);
      this.ambient(dt);
    }
    // Effekt-Stärke folgt dem High-Level
    this.highShown += (this.high - this.highShown) * Math.min(1, dt * 1.5);
  }

  // =========================================================
  //  Menü-Szenen
  // =========================================================
  updateTitleCam() {
    // Kamera fährt die Route entlang
    let s = this.titleS;
    for (let i = 0; i < ROUTE.length - 1; i++) {
      const a = ROUTE[i], b = ROUTE[i + 1];
      const L = dist(a.x, a.y, b.x, b.y) * 16;
      if (s <= L) {
        const k = s / L;
        this.cam.x = lerp(a.x, b.x, k) * 16 - this.viewW / 2;
        this.cam.y = lerp(a.y, b.y, k) * 16 - this.viewH / 2;
        return;
      }
      s -= L;
    }
    this.titleS = 0;
  }

  chooseDevice(d) {
    this.device = d;
    this.deviceChosen = true;
    try { localStorage.setItem('jackyjones_device', d); } catch (_) { /* egal */ }
    if (d === 'handy') this.enterFullscreen();
    this.resize();
    this.scene = 'charselect';
    this.ui.focus = 0;
  }

  /**
   * Vollbild + (auf Handys) Querformat sperren.
   * Muss direkt aus einem Klick/Tipp/Tastendruck heraus aufgerufen werden.
   * Lehnt der Browser ab, wird die Pflicht aufgehoben (man kann trotzdem spielen).
   */
  enterFullscreen() {
    if (this.isFullscreen) return;
    try {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!req) return;
      const p = req.call(el, { navigationUI: 'hide' });
      const lock = () => {
        if (this.device === 'handy' && window.screen.orientation && window.screen.orientation.lock) window.screen.orientation.lock('landscape').catch(() => {});
      };
      if (p && p.then) p.then(lock).catch(() => { this.fsDenied = true; });
      else lock();
    } catch (_) { this.fsDenied = true; }
  }

  // =========================================================
  //  Spielstart
  // =========================================================
  startGame(charId) {
    this.charId = charId;
    this.round = 1;
    this.high = 10; this.highShown = 10;
    this.stats = { rounds: 0, kills: 0, jackys: 0, time: 0 };
    this.scorePts = 0;
    const others = CHAR_ORDER.filter((c) => c !== charId);
    this.heroes = [new Hero(charId, true, 0), new Hero(others[0], false, 1), new Hero(others[1], false, 2)];
    this.player = this.heroes[0];
    this.enemies = []; this.projectiles = []; this.clouds = [];
    this.fx.particles.length = 0; this.fx.eyes.length = 0;
    this.witchEast = null; this.witchWest = null;
    this.boss = null; this.bossActive = false; this.arenaLock = false;
    this.curse = null; this.blessing = null;
    this.banners = [];
    this.over = false; this.timeScale = 1; this.paused = false;
    this.jackyWorld = 0;
    this.routeIdx = 1;
    this.bossDefeatedThisRound = false;
    this.map.setBarricade(true);
    this.placeAtHome();
    this.scene = 'play';
    this.controlLocked = true;
    Input.touchControls = this.device === 'handy';
    Input.releaseTouch();
    this.hintT = 9;
    this.spawnT = 3; this.eastT = rand(20, 35); this.westT = rand(40, 55);
    this.forestWitchDone = false;
    this.snapCamera();
    this.startCutscene(this.buildIntro());
  }

  /** Die drei stehen im Kreis vor Deans Haus. */
  placeAtHome() {
    const S = this.smokeSpot();
    const pos = [[-12, 2, 3], [12, 2, 2], [0, -11, 0]];
    this.heroes.forEach((h, i) => {
      h.reset(S.x + pos[i][0], S.y + pos[i][1]);
      h.dir = pos[i][2];
    });
  }
  smokeSpot() { return { x: 56.5 * TILE, y: 61 * TILE }; }

  snapCamera() {
    const p = this.player;
    this.cam.x = p.x - this.viewW / 2; this.cam.y = p.y - 10 - this.viewH / 2;
    this.clampCam();
  }
  clampCam() {
    this.cam.x = clamp(this.cam.x, 0, this.map.w * TILE - this.viewW);
    this.cam.y = clamp(this.cam.y, 0, this.map.h * TILE - this.viewH);
  }

  // =========================================================
  //  Zwischensequenzen (Rauchszenen)
  // =========================================================
  startCutscene(steps) {
    this.cutscene = { steps, i: -1, t: 0 };
    this.controlLocked = true;
    Audio.music('scene');
    Input.releaseTouch();
    this.nextStep();
  }
  nextStep() {
    const cs = this.cutscene;
    cs.i++; cs.t = 0;
    if (cs.i >= cs.steps.length) { this.endCutscene(); return; }
    const st = cs.steps[cs.i];
    this.dialog = st.text ? { text: st.text, speaker: st.speaker || null, chars: 0 } : null;
    if (st.start) st.start();
  }
  endCutscene() {
    const cs = this.cutscene;
    this.cutscene = null;
    this.dialog = null;
    this.joint = null;
    this.controlLocked = false;
    for (const h of this.heroes) h.scripted = null;
    if (cs.onEnd) cs.onEnd();
    Audio.music(this.bossActive ? 'boss' : 'game');
  }
  updateCutscene(dt) {
    const cs = this.cutscene;
    const st = cs.steps[cs.i];
    cs.t += dt;
    if (this.dialog) this.dialog.chars += dt * 45;
    if (st.update) st.update(cs.t, dt);
    const skip = Input.pressed('attack') || Input.pressed('confirm') || Input.taps.length > 0;
    if (skip && cs.t > 0.15) {
      if (this.dialog && this.dialog.chars < this.dialog.text.length) this.dialog.chars = 999;
      else { if (st.finish) st.finish(); this.nextStep(); return; }
    }
    if (cs.t >= st.dur) { if (st.finish) st.finish(); this.nextStep(); }
  }

  /** Joint wandert reihum; Rauchwolken aus dem Mund. */
  updateJoint(dt, intensity) {
    const j = this.joint;
    if (!j) return;
    j.t += dt;
    if (j.t > j.pass) {
      j.t = 0; j.holder = (j.holder + 1) % 3;
      Audio.sfx(Math.random() < 0.35 ? 'cough' : 'exhale');
      if (Math.random() < 0.5) setTimeout(() => Audio.sfx('inhale'), 300);
    }
    const h = this.heroes[j.holder];
    if (Math.random() < dt * (6 + intensity * 10)) {
      this.fx.spawn({ kind: 'smoke', x: h.x + rand(-3, 3), y: h.y - 17, vx: rand(-6, 6), vy: rand(-16, -8), size: rand(2, 4), grow: 7, color: Math.random() < 0.5 ? '#c8d8c0' : '#a8b8a8', life: rand(1.6, 2.6), alpha: 0.55 });
    }
  }
  jointPos() {
    if (!this.joint) return null;
    const h = this.heroes[this.joint.holder];
    const S = this.smokeSpot();
    const k = Math.min(1, this.joint.t / 0.4);
    const prev = this.heroes[(this.joint.holder + 2) % 3];
    const ax = lerp(prev.x, h.x, k), ay = lerp(prev.y, h.y, k);
    return { x: lerp(ax, S.x, 0.25), y: ay - 12 };
  }

  buildIntro() {
    const steps = [
      { dur: 3.4, text: 'Schmerzke. Schmerzker Ring 156. Kurz nach Mitternacht...', start: () => { this.cssBlurTarget = 0; } },
      { dur: 2.8, speaker: 'dean', text: 'Ey Jungs... eine geht noch.' },
      { dur: 2.8, speaker: 'boris', text: 'Lass mich bauen. Ich kann das.', start: () => this.fx.sparks(this.heroes.find((h) => h.id === 'boris').x, this.heroes.find((h) => h.id === 'boris').y - 12, 6, [255, 230, 160], 30) },
      { dur: 2.8, speaker: 'max', text: 'Ich war seit drei Tagen nicht draußen...', start: () => { Audio.sfx('lighter'); this.joint = { holder: CHAR_ORDER.indexOf('boris') >= 0 ? this.heroes.findIndex((h) => h.id === 'boris') : 0, t: 0, pass: 1.4 }; } },
      { dur: 4.6, text: '*zieh* ... *hust* *hust* ...', start: () => Audio.sfx('inhale'), update: (t, dt) => { this.updateJoint(dt, 0.5); this.cssBlurTarget = Math.min(2.4, t * 0.6); } },
      {
        dur: 4.0, speaker: 'dean', text: 'Leute... warum wabert die Straße so?',
        start: () => { Audio.sfx('jacky'); },
        update: (t, dt) => {
          this.updateJoint(dt, 0.8);
          const k = Math.min(1, t / 3.6);
          this.jackyWorld = k; this.csWave = Math.sin(k * Math.PI) * 4;
          this.cssBlurTarget = 2.4 - k * 1.2;
          if (Math.random() < dt * 4) this.shake(1.5, 0.2);
        },
        finish: () => { this.jackyWorld = 1; this.csWave = 0; this.flash = 1; this.flashColor = '#a01020'; this.joint = null; },
      },
      { dur: 3.2, speaker: 'jacky', text: 'Hehehe... willkommen in MEINER Welt.', start: () => { this.jackyWorld = 1; this.joint = null; this.cssBlurTarget = 0; Audio.sfx('witchEvil'); } },
    ];
    const cs = steps;
    cs.onEnd = null;
    this.afterCutscene = () => {
      this.jackyWorld = 1; this.cssBlurTarget = 0; this.csWave = 0;
      this.banner('RUNDE 1', '#ff4040', 3.2, false, true, 'Lauf die Runde und besiege Jacky Jones!');
    };
    return steps;
  }

  buildRoundEnd() {
    const r = this.round;
    const S = this.smokeSpot();
    const speakers = CHAR_ORDER.slice().sort(() => Math.random() - 0.5);
    return [
      {
        dur: 2.8, text: `Wieder zuhause. Runde ${r} geschafft!`,
        start: () => {
          // K.O.-Gegangene stehen zuhause wieder auf
          const pos = [[-12, 2, 3], [12, 2, 2], [0, -11, 0]];
          this.heroes.forEach((h, i) => {
            if (h.ko) { this.fx.smokeBurst(h.x, h.y - 6, 8, '#4a4450', 20, 6, 1); h.reset(S.x + pos[i][0], S.y + pos[i][1] + 30); this.fx.smokeBurst(h.x, h.y - 6, 10, '#c8d8c0', 20, 6, 1.2); }
            h.hp = h.maxHp; h.invuln = 0;
            h.scripted = { x: S.x + pos[i][0], y: S.y + pos[i][1], face: pos[i][2] };
          });
          this.enemies.forEach((e) => this.fx.smokeBurst(e.x, e.y - 8, 6, '#2a2232', 20, 5, 1));
          this.enemies = []; this.projectiles = []; this.clouds = [];
          this.curse = null;
          Audio.sfx('round');
        },
      },
      { dur: 2.8, speaker: speakers[0], text: choice(LINES[speakers[0]]), start: () => { Audio.sfx('lighter'); this.joint = { holder: 0, t: 0, pass: 1.0 }; } },
      {
        dur: 4.6, text: '*zieh* ... noch einer ... *hust*',
        start: () => { Audio.sfx('inhale'); this.high = Math.min(100, 10 + r * 15); },
        update: (t, dt) => { this.updateJoint(dt, 1); this.cssBlurTarget = Math.min(3, t * 0.9); this.csWave = Math.min(3, t); },
      },
      { dur: 2.6, speaker: speakers[1], text: choice(LINES[speakers[1]]), update: (t, dt) => { this.updateJoint(dt, 1); this.cssBlurTarget = 2; } },
      {
        dur: 3.0, speaker: 'jacky', text: choice(LINES.jacky),
        start: () => { Audio.sfx('jacky'); this.flash = 0.8; this.flashColor = '#801020'; this.joint = null; this.cssBlurTarget = 0; this.csWave = 0; this.shake(3, 0.6); },
      },
    ];
  }

  // =========================================================
  //  Spiel-Update
  // =========================================================
  updatePlay(dt, realDt) {
    if (this.cutscene) this.updateCutscene(realDt);
    if (!this.cutscene && this.afterCutscene) { const f = this.afterCutscene; this.afterCutscene = null; f(); }
    if (!this.cutscene && !this.over && this.scene === 'play') this.stats.time += dt;

    for (const h of this.heroes) h.update(dt, this);
    for (const e of this.enemies) e.update(dt, this);
    this.enemies = this.enemies.filter((e) => !e.dead && dist(e.x, e.y, this.player.x, this.player.y) < 560);
    if (this.boss) this.boss.update(dt, this);
    for (const p of this.projectiles) p.update(dt, this);
    this.projectiles = this.projectiles.filter((p) => !p.done);
    for (const c of this.clouds) c.update(dt, this);
    this.clouds = this.clouds.filter((c) => !c.done);
    if (this.witchEast) { this.witchEast.update(dt, this); if (this.witchEast.gone) this.witchEast = null; }
    if (this.witchWest) { this.witchWest.update(dt, this); if (this.witchWest.gone) this.witchWest = null; }
    this.fx.update(dt);
    this.ambient(dt);

    if (!this.cutscene && !this.over && this.scene === 'play') {
      this.updateRoute();
      this.updateDirector(dt);
      this.updateWitches(dt);
    }
    if (this.curse) { this.curse.t -= dt; if (this.curse.t <= 0) { this.curse = null; this.banner('FLUCH VORBEI', '#c0c0c0', 1.4); } }
    for (const b of this.banners) b.t += realDt;
    this.banners = this.banners.filter((b) => b.t < b.life);
    this.hintT = Math.max(0, (this.hintT || 0) - dt);
    this.flash = Math.max(0, this.flash - realDt * 1.2);
    this.cssBlur += ((this.cssBlurTarget || 0) - this.cssBlur) * Math.min(1, realDt * 3);
    if (this.overT !== undefined && this.over) {
      this.overT -= realDt;
      if (this.overT <= 0 && this.scene === 'play') this.enterGameOver();
    }
    this.updateCamera(realDt);
  }

  updateCamera(dt) {
    const p = this.player;
    let tx = p.x - this.viewW / 2, ty = p.y - 10 - this.viewH / 2;
    if (this.cutscene) { const S = this.smokeSpot(); tx = S.x - this.viewW / 2; ty = S.y - 14 - this.viewH / 2; }
    this.cam.x += (tx - this.cam.x) * Math.min(1, dt * 7);
    this.cam.y += (ty - this.cam.y) * Math.min(1, dt * 7);
    this.clampCam();
    this.shakeT = Math.max(0, this.shakeT - dt);
  }
  shake(amp, time) { this.shakeAmp = Math.max(this.shakeT > 0 ? this.shakeAmp : 0, amp); this.shakeT = Math.max(this.shakeT, time); }

  /** Kleiner Atmosphäre-Kram: Glühwürmchen, rote Augen, Funken, Asche. */
  ambient(dt) {
    const cx = this.cam.x, cy = this.cam.y, w = this.viewW, h = this.viewH;
    let flies = 0;
    for (const p of this.fx.particles) {
      if (p.kind === 'firefly') { flies++; p.vx += rand(-30, 30) * dt; p.vy += rand(-30, 30) * dt; p.vx = clamp(p.vx, -12, 12); p.vy = clamp(p.vy, -12, 12); }
    }
    if (flies < 14 && Math.random() < dt * 6) {
      const x = cx + rand(0, w), y = cy + rand(0, h);
      const g = this.map.groundAtPx(x, y);
      if (g === G.MEADOW || g === G.FOREST || g === G.YARD || g === G.GRASS || g === G.CHURCHYARD || g === G.CROP) {
        this.fx.spawn({ kind: 'firefly', x, y, z: rand(4, 14), vx: rand(-8, 8), vy: rand(-8, 8), drag: 1, life: rand(4, 8), glowColor: [190, 255, 110], seed: rand(0, 10) });
      }
    }
    // Rote Augen im Wald (in Jackys Welt auch mal im Acker/Feld)
    if (this.fx.eyes.length < 6 && Math.random() < dt * 2.5) {
      const x = cx + rand(0, w), y = cy + rand(0, h);
      const g = this.map.groundAtPx(x, y);
      const p = this.player;
      const far = !p || dist(x, y, p.x, p.y) > 70;
      const ok = g === G.FOREST || ((g === G.FIELD || g === G.CROP) && this.jackyWorld > 0.5 && Math.random() < 0.25);
      if (ok && far) this.fx.eyes.push({ x, y: y - 6, t: 0, life: rand(2.5, 5.5), seed: rand(0, 3) });
    }
    if (this.player) {
      for (const e of this.fx.eyes) if (dist(e.x, e.y, this.player.x, this.player.y) < 45 && e.life - e.t > 0.5) e.t = e.life - 0.5;
    }
    // Asche rieselt in Jackys Welt
    if (this.jackyWorld > 0.5 && Math.random() < dt * (3 + this.fxK * 10)) {
      this.fx.spawn({ kind: 'ash', x: cx + rand(0, w), y: cy + rand(-10, h * 0.5), vx: rand(-6, 2), vy: rand(8, 16), drag: 1, color: Math.random() < 0.3 ? '#c06040' : '#7a7480', life: rand(3, 6) });
    }
  }

  get fxK() { return clamp((this.highShown - 10) / 90, 0, 1); }

  // =========================================================
  //  Route, Checkpoints, Boss
  // =========================================================
  updateRoute() {
    const p = this.player;
    if (p.ko) return;
    const cp = ROUTE[this.routeIdx];
    if (!cp) return;
    if (cp.boss && !this.bossDefeatedThisRound) {
      if (!this.bossActive && dist(p.x, p.y, cp.x * TILE, cp.y * TILE) < 60) this.startBoss();
      return;
    }
    for (let k = 0; k < 3 && this.routeIdx + k < ROUTE.length; k++) {
      const c = ROUTE[this.routeIdx + k];
      if (k > 0 && c.boss && !this.bossDefeatedThisRound) break;
      if (dist(p.x, p.y, c.x * TILE, c.y * TILE) < 44) {
        this.routeIdx += k + 1;
        if (c.home) { this.roundComplete(); return; }
        Audio.sfx('checkpoint');
        // Am Waldstück Am Zingel taucht gern die Hexe Ost auf
        if (this.routeIdx >= 7 && this.routeIdx <= 9 && !this.forestWitchDone && !this.witchEast) {
          this.forestWitchDone = true;
          if (Math.random() < 0.7) this.spawnWitchEast(true);
        }
        break;
      }
    }
  }

  startBoss() {
    this.bossActive = true;
    this.arenaLock = true;
    const A = this.map.arena;
    this.boss = new Jacky(A.x + 56, A.y + 2, this.round);
    for (const e of this.enemies) this.fx.smokeBurst(e.x, e.y - 8, 6, '#2a2232', 20, 5, 1);
    this.enemies = [];
    this.fx.smokeBurst(this.boss.x, this.boss.y - 20, 30, '#1a1422', 50, 10, 2);
    this.banner('JACKY JONES ERSCHEINT!', '#ff3030', 3.2, true, true, this.round > 1 ? 'Er ist stärker als letzte Runde...' : 'Besiege ihn, um den Weg freizumachen!');
    Audio.sfx('jacky');
    Audio.music('boss');
    this.shake(4, 1.2);
  }

  onBossDefeated() {
    this.bossActive = false; this.arenaLock = false;
    this.boss = null;
    this.bossDefeatedThisRound = true;
    this.map.setBarricade(false);
    this.stats.jackys++;
    const pts = 500 * this.round;
    this.scorePts += pts;
    this.routeIdx = ROUTE.findIndex((r) => r.boss) + 1;
    this.banner('JACKY JONES BESIEGT!', '#ffd84a', 3.5, false, true, `+${pts} PUNKTE · Weiter über den Sterntalerweg nach Hause!`);
    this.fx.sparks(this.player.x, this.player.y - 20, 30, [255, 220, 90], 120);
    Audio.music('game');
  }

  roundComplete() {
    this.stats.rounds++;
    const pts = 1000 * this.round;
    this.scorePts += pts;
    this.banner(`RUNDE ${this.round} GESCHAFFT!`, '#ffd84a', 3, false, true, `+${pts} PUNKTE`);
    this.startCutscene(this.buildRoundEnd());
    this.afterCutscene = () => {
      this.round++;
      this.routeIdx = 1;
      this.bossDefeatedThisRound = false;
      this.map.setBarricade(true);
      this.forestWitchDone = false;
      this.cssBlurTarget = 0; this.csWave = 0;
      this.spawnT = 2;
      this.banner('RUNDE ' + this.round, '#ff4040', 3.2, false, true, 'Jacky ist stärker geworden. High-Level: ' + Math.round(this.high) + '%');
    };
  }

  // =========================================================
  //  Gegner erzeugen
  // =========================================================
  allEnemies() {
    if (this.boss && !this.boss.untargetable) return this.enemies.concat([this.boss]);
    return this.enemies;
  }

  updateDirector(dt) {
    if (this.bossActive || this.routeIdx < 2) return;
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = Math.max(0.9, 3.2 - 0.3 * this.round) * rand(0.7, 1.3);
    const cap = Math.min(3 + 2 * this.round, 16);
    if (this.enemies.length < cap) this.spawnEnemy();
  }

  /** Sucht einen begehbaren Punkt in der Nähe (Spirale). */
  findFreeSpot(x, y) {
    const free = (px_, py) => !this.map.rectBlocked(px_ - 4, py - 4, px_ + 4, py - 0.01);
    if (free(x, y)) return { x, y };
    for (let r = 8; r <= 56; r += 8) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
        const nx = x + Math.cos(a) * r, ny = y + Math.sin(a) * r;
        if (free(nx, ny)) return { x: nx, y: ny };
      }
    }
    return null;
  }

  /** Zufälliger Waldpunkt in der Nähe (für Krähen & Hexe Ost). */
  forestPointNear(x, y, maxD = 260) {
    for (const z of [ZONES.forestWest, ZONES.forestSW]) {
      const cx = clamp(x, z.x0 * TILE, (z.x1 + 1) * TILE), cy = clamp(y, z.y0 * TILE, (z.y1 + 1) * TILE);
      if (dist(x, y, cx, cy) < maxD) {
        for (let i = 0; i < 10; i++) {
          const px_ = clamp(cx + rand(-120, 60), z.x0 * TILE, (z.x1 + 1) * TILE), py = clamp(cy + rand(-120, 120), z.y0 * TILE, (z.y1 + 1) * TILE);
          if (this.map.groundAtPx(px_, py) === G.FOREST) return { x: px_, y: py };
        }
      }
    }
    return null;
  }

  spawnEnemy(forceType) {
    const p = this.player;
    const forest = this.forestPointNear(p.x, p.y);
    const type = forceType || pickEnemyType(this.round, !!forest);
    if (type === 'crow') {
      // Krähen fliegen aus dem Wald (oder vom Bildrand)
      const src = forest || { x: p.x + choice([-1, 1]) * (this.viewW / 2 + 20), y: p.y - rand(40, 90) };
      const e = new Enemy('crow', src.x, src.y, this.round);
      e.z = 40;
      this.enemies.push(e);
      return e;
    }
    const cp = ROUTE[Math.min(this.routeIdx, ROUTE.length - 1)];
    const base = Math.atan2(cp.y * TILE - p.y, cp.x * TILE - p.x);
    for (let i = 0; i < 12; i++) {
      const a = Math.random() < 0.7 ? base + rand(-1.3, 1.3) : rand(0, Math.PI * 2);
      const r = rand(140, 200);
      const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
      if (this.map.rectBlocked(x - 4, y - 4, x + 4, y - 0.01)) continue;
      const e = new Enemy(type, x, y, this.round);
      this.enemies.push(e);
      this.fx.smokeBurst(x, y - 6, 5, '#1c1626', 14, 5, 0.9);
      return e;
    }
    return null;
  }

  onEnemyKilled(e) {
    this.stats.kills++;
    const pts = e.T.score * this.round;
    this.scorePts += pts;
    this.fx.floatText(e.x, e.y - 40, '+' + pts, '#9aff7a', 1.1);
  }

  onHeroKO(h) {
    if (h.isPlayer) {
      this.over = true;
      this.controlLocked = true;
      this.timeScale = 0.35;
      this.overT = 2.4;
      this.banner('K.O.!', '#ff2020', 3, false, true, `${h.def.name} geht zu Boden...`);
      Audio.music(null);
    } else {
      this.banner(`${h.def.name} ist K.O.!`, '#ff8a6a', 2.4, false, false, 'Steht nächste Runde zuhause wieder auf.');
    }
  }

  // =========================================================
  //  Hexen & Flüche
  // =========================================================
  updateWitches(dt) {
    if (this.bossActive) return;
    this.eastT -= dt; this.westT -= dt;
    if (this.eastT <= 0) {
      this.eastT = rand(45, 75);
      if (!this.witchEast) this.spawnWitchEast(false);
    }
    if (this.westT <= 0) {
      this.westT = rand(40, 65) / (1 + 0.12 * (this.round - 1));
      if (!this.witchWest && this.routeIdx >= 2) this.witchWest = new WitchWest(this);
    }
  }

  spawnWitchEast(forest) {
    const p = this.player;
    const cp = ROUTE[Math.min(this.routeIdx, ROUTE.length - 1)];
    const d = dist(p.x, p.y, cp.x * TILE, cp.y * TILE);
    const k = Math.min(1, 170 / Math.max(1, d));
    let x = lerp(p.x, cp.x * TILE, k), y = lerp(p.y, cp.y * TILE, k);
    if (forest || (this.routeIdx >= 6 && this.routeIdx <= 10)) {
      x = 20 * TILE + 2;  // Waldrand an der Straße Am Zingel (vor den Bäumen)
      y = clamp(p.y + 150, 104 * TILE, 144 * TILE);
    } else {
      const a = Math.atan2(cp.y * TILE - p.y, cp.x * TILE - p.x) + Math.PI / 2;
      x += Math.cos(a) * 34; y += Math.sin(a) * 34;
    }
    const s = this.findFreeSpot(x, y);
    if (!s) return;
    this.witchEast = new WitchEast(s.x, s.y);
    this.banner('HEXE OST IST IN DER NÄHE...', '#9aff8a', 2.4, false, false, 'Lauf zu ihr!');
    Audio.sfx('witchGood');
  }

  applyCurse(type) {
    const C = CURSES[type];
    Audio.sfx('curse');
    this.banner('HEXE WEST: ' + C.text, C.color, 2.6, true);
    this.flash = 0.3; this.flashColor = '#40ff40';
    if (type === 'spawn') {
      const n = 3 + Math.floor(this.round / 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const s = this.findFreeSpot(this.player.x + Math.cos(a) * 70, this.player.y + Math.sin(a) * 50);
        if (s) { this.enemies.push(new Enemy(i % 3 === 2 ? 'stummel' : 'shade', s.x, s.y, this.round)); this.fx.smokeBurst(s.x, s.y - 6, 6, '#1c1626', 16, 5, 1); }
      }
    } else {
      this.curse = { type, t: C.dur };
    }
  }

  /** Steht ein Held in einer Rauchwolke von Jacky? */
  inSmoke(h) { return this.clouds.some((c) => c.contains(h)); }

  banner(text, color, life = 2.5, blink = false, big = false, sub = null) {
    if (this.banners.length >= 3) this.banners.shift();
    this.banners.push({ text, color, life, t: 0, blink, big, sub, slot: 0 });
    this.banners.forEach((b, i) => { b.slot = i; });
  }

  totalScore() { return Math.floor(this.scorePts + this.stats.time * 2); }

  // =========================================================
  //  Game Over & Namenseingabe
  // =========================================================
  enterGameOver() {
    this.scene = 'gameover';
    this.goState = { step: 'name', rank: -1 };
    Audio.sfx('gameover');
    Audio.music('menu');
    Input.touchControls = false;
    Input.releaseTouch();
    let last = '';
    try { last = localStorage.getItem('jackyjones_lastname') || ''; } catch (_) { last = ''; }
    nameInput.value = last || CHARACTERS[this.charId].name.toUpperCase();
    nameInput.style.display = 'block';
    if (!this.touchLikely) setTimeout(() => { try { nameInput.focus(); nameInput.select(); } catch (_) { /* egal */ } }, 50);
  }

  setupNameInput() {
    nameInput.addEventListener('focus', () => { Input.textInputActive = true; Input.heldSet.clear(); });
    nameInput.addEventListener('blur', () => { Input.textInputActive = false; });
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.submitName(); }
      e.stopPropagation();
    });
  }

  submitName() {
    if (this.goState.step !== 'name') return;
    let name = String(nameInput.value || '').toUpperCase().replace(/ß/g, 'SS').replace(/[^A-Z0-9ÄÖÜ .\-!?]/g, '').trim().slice(0, 12);
    if (!name) name = 'ANONYM';
    try { localStorage.setItem('jackyjones_lastname', name); } catch (_) { /* egal */ }
    const entry = { name, score: this.totalScore(), round: this.round, kills: this.stats.kills, date: new Date().toISOString().slice(0, 10) };
    this.goState.rank = saveScore(entry);
    this.goState.step = 'list';
    nameInput.blur();
    nameInput.style.display = 'none';
    Input.textInputActive = false;
    Audio.sfx('select');
  }

  toMenu() {
    nameInput.style.display = 'none';
    Input.textInputActive = false;
    Input.touchControls = false;
    this.scene = 'title';
    this.paused = false;
    this.over = false;
    this.cutscene = null; this.dialog = null;
    this.heroes = []; this.enemies = []; this.boss = null; this.witchEast = null; this.witchWest = null;
    this.projectiles = []; this.clouds = [];
    this.jackyWorld = 1; this.cssBlurTarget = 0; this.cssBlur = 0; this.csWave = 0; this.timeScale = 1;
    this.high = 10;
    this.player = null;
    this.ui.focusGroup = '';
    Audio.music('menu');
  }

  // =========================================================
  //  Rendering
  // =========================================================
  /** Wie stark sind die Effekte gerade? (Nach oben gedeckelt → immer spielbar.) */
  effectParams() {
    const w = this.jackyWorld, k = this.fxK;
    const normal = [72, 78, 116];
    const jw = [lerp(44, 26, k), lerp(38, 20, k), lerp(66, 44, k)];
    return {
      ambient: [0, 1, 2].map((i) => Math.round(lerp(normal[i], jw[i], w))),
      fog: lerp(0.08, 0.32 + 0.22 * k, w),
      haze: w * (0.05 + 0.08 * k),
      wave: Math.min(2.2, w * (0.25 + 1.3 * k) + this.csWave),
      ghost: Math.min(0.2, w * k * 0.22),
      vignette: lerp(0.35, 0.55 + 0.3 * k, w),
      tint: [110, 30, 150, w * (0.06 + 0.12 * k)],
      groupLight: lerp(82, 70, k),
      hue: Math.sin(this.realTime * 0.25) * 28 * k * w,
      sat: 1 + 0.45 * k * w,
    };
  }

  lightIntensity(l, t) {
    const w = this.jackyWorld, k = this.fxK;
    switch (l.flicker) {
      case 1: {
        const dip = w * (0.15 + 0.35 * k) * (Math.sin(t * 1.3 + l.seed) > 0.85 ? 1 : 0);
        return 0.86 + 0.08 * Math.sin(t * 7 + l.seed) + 0.04 * Math.sin(t * 23 + l.seed * 3) - dip;
      }
      case 2: {
        const v = Math.sin(t * 2.1 + l.seed) + Math.sin(t * 5.7 + l.seed * 1.7) * 0.6 + Math.sin(t * 17 + l.seed) * 0.3;
        return v > 0.9 ? 0.06 : 0.72 + 0.2 * Math.sin(t * 31 + l.seed);
      }
      case 3: return (t * 2 + l.seed) % 1 < 0.5 ? 1 : 0.15;
      default: return 1;
    }
  }

  render() {
    const t = this.realTime;
    const P = this.effectParams();
    this.renderWorld(t, P);
    // Post-Effekte auf den sichtbaren Canvas
    this.fx.post(this.buffer, vctx, { wave: P.wave, ghost: P.ghost, vignette: P.vignette, t, flash: this.flash, flashColor: this.flashColor, tint: P.tint });
    // CSS-Filter (Farbverschiebung + Unschärfe in der Rauchszene) – nur bei Änderung setzen
    const blur = this.scene === 'play' || this.scene === 'gameover' ? this.cssBlur : 0;
    const f = `hue-rotate(${P.hue.toFixed(0)}deg) saturate(${P.sat.toFixed(2)}) blur(${blur.toFixed(1)}px)`;
    if (f !== this.lastFilter) { view.style.filter = f; this.lastFilter = f; }
    this.renderUI();
  }

  renderWorld(t, P) {
    const ctx = this.bctx;
    let sx = 0, sy = 0;
    if (this.shakeT > 0) { sx = Math.round(rand(-1, 1) * this.shakeAmp); sy = Math.round(rand(-1, 1) * this.shakeAmp); }
    const cx = Math.round(this.cam.x) + sx, cy = Math.round(this.cam.y) + sy;
    const W = this.viewW, H = this.viewH;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#05040a'; ctx.fillRect(0, 0, W, H);
    this.map.drawGround(ctx, cx, cy, W, H);

    // --- Objekte + Figuren nach Y sortiert zeichnen ---
    const list = this.map.collectObjects(cx, cy, cx + W, cy + H, []);
    const ents = [];
    for (const h of this.heroes) ents.push(h);
    for (const e of this.enemies) ents.push(e);
    if (this.boss) ents.push(this.boss);
    if (this.witchEast) ents.push(this.witchEast);
    for (const p of this.projectiles) ents.push(p);
    for (const e of ents) e.sortY = e.y;
    const all = list.concat(ents).sort((a, b) => a.sortY - b.sortY);
    const wind = 0.6 + Math.sin(t * 0.4) * 0.6;
    for (const o of all) {
      if (o.sprite) this.map.drawObject(ctx, o, cx, cy, t, wind);
      else o.draw(ctx, cx, cy, t);
    }

    // --- Rauch, Nebel ---
    this.fx.drawPre(ctx, cx, cy);
    let fog = P.fog;
    // Extra-Nebel am Erdbau-Gelände und im Wald
    const fp = this.player || { x: cx + W / 2, y: cy + H / 2 };
    const ez = ZONES.erdbau;
    const de = dist(fp.x, fp.y, clamp(fp.x, ez.x0 * TILE, ez.x1 * TILE), clamp(fp.y, ez.y0 * TILE, ez.y1 * TILE));
    if (de < 200) fog += 0.25 * (1 - de / 200);
    this.fx.drawFog(ctx, cx, cy, t, fog);

    // --- LICHT ---
    this.fx.beginLight(P.ambient);
    const lights = this.map.collectLights(cx, cy, cx + W, cy + H, []);
    for (const l of lights) this.fx.light(l.x - cx, l.y - cy, l.radius, l.color, this.lightIntensity(l, t));
    for (const h of this.heroes) {
      if (h.isPlayer) {
        const fl = 0.95 + Math.sin(t * 11) * 0.03 + Math.sin(t * 4.3) * 0.02;
        this.fx.light(h.x - cx, h.y - cy - 8, P.groupLight, [255, 226, 186], fl);
        this.fx.light(h.x - cx, h.y - cy - 8, P.groupLight * 0.45, [255, 240, 220], 0.5);
      } else if (!h.ko) this.fx.light(h.x - cx, h.y - cy - 8, 40, [220, 200, 255], 0.55);
      if (h.shield > 0) this.fx.light(h.x - cx, h.y - cy - 8, 30, [120, 190, 255], 0.6);
    }
    if (this.boss) this.boss.light(this.fx, cx, cy);
    if (this.witchEast) this.witchEast.light(this.fx, cx, cy);
    const jp = this.jointPos();
    if (jp) this.fx.light(jp.x - cx, jp.y - cy, 30, [255, 120, 40], 0.8);
    if (!this.player) {
      // Menü: etwas Mondlicht in der Bildmitte
      this.fx.light(W / 2, H / 2, 150, [70, 60, 110], 0.5);
    }
    this.fx.applyLight(ctx);

    // --- Leuchten (additiv) ---
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      if (l.lamp) this.fx.glow(ctx, l.x - cx, l.headY - cy, 10, l.color, this.lightIntensity(l, t) * 0.9);
      if (l.barricade) this.fx.glow(ctx, l.x - cx, l.y - cy - 6, 6, l.color, this.lightIntensity(l, t));
    }
    if (this.scene === 'play' && !this.cutscene) this.drawRouteGuides(ctx, cx, cy, t);
    for (const e of this.enemies) if (e.drawGlow) e.drawGlow(ctx, cx, cy, this.fx);
    if (this.boss) this.boss.drawGlow(ctx, cx, cy, this.fx, t);
    if (this.witchEast) this.witchEast.drawGlow(ctx, cx, cy, this.fx, t);
    for (const h of this.heroes) {
      if (h.boost > 0) this.fx.glow(ctx, h.x - cx, h.y - cy - 10, 16, [255, 60, 30], 0.35 + Math.sin(t * 8) * 0.1);
    }
    if (jp) this.fx.glow(ctx, jp.x - cx, jp.y - cy, 6, [255, 120, 40], 0.9 + Math.sin(t * 20) * 0.1);
    ctx.restore();
    this.fx.drawGlow(ctx, cx, cy, t);
    // Schutzschild-Blase
    for (const h of this.heroes) {
      if (h.shield > 0 && !h.ko) {
        ctx.globalAlpha = 0.5 + Math.sin(t * 10) * 0.2;
        ctx.strokeStyle = '#8ac8ff'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(Math.round(h.x - cx) + 0.5, Math.round(h.y - cy - 10) + 0.5, 11, 14, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    // Arena-Grenze beim Bossfight (Rauchring)
    if (this.arenaLock) {
      const A = this.map.arena;
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2 + t * 0.2;
        const px_ = A.x + Math.cos(a) * A.r - cx, py = A.y + Math.sin(a) * A.r * 0.9 - cy;
        if (Math.random() < 0.08) this.fx.spawn({ kind: 'smoke', x: px_ + cx, y: py + cy, vy: -10, size: 4, grow: 4, color: '#2a1a30', life: 1.2, alpha: 0.7 });
        ctx.fillStyle = i % 2 ? '#5a1a2a' : '#3a0e1a';
        ctx.fillRect(Math.round(px_), Math.round(py) - 1, 2, 2);
      }
    }

    // --- Hexe West fliegt über allem ---
    if (this.witchWest) {
      this.witchWest.draw(ctx, cx, cy, t);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      this.witchWest.drawGlow(ctx, cx, cy, this.fx);
      ctx.restore();
    }
    // --- leichter Dunst über allem ---
    if (P.haze > 0.01) this.fx.drawFog(ctx, cx * 1.15 + 50, cy * 1.15 + 30, t * 1.4, P.haze);

    // --- Texte und Spieler-Markierung ---
    this.fx.drawTexts(ctx, cx, cy, drawText);
    if (this.player && this.scene === 'play' && !this.player.ko && !this.cutscene) {
      const p = this.player;
      const bob = Math.round(Math.sin(t * 4) * 1);
      ctx.fillStyle = '#ffd860';
      const mx = Math.round(p.x - cx), my = Math.round(p.y - cy - 29 + bob);
      ctx.fillRect(mx - 2, my, 5, 1); ctx.fillRect(mx - 1, my + 1, 3, 1); ctx.fillRect(mx, my + 2, 1, 1);
    }
  }

  /** Leuchtende Pfeile auf dem Boden zum nächsten Ziel. */
  drawRouteGuides(ctx, cx, cy, t) {
    if (!this.player || this.routeIdx >= ROUTE.length) return;
    const p = this.player;
    const segs = [];
    const i0 = this.routeIdx;
    segs.push([ROUTE[i0 - 1], ROUTE[i0], true]);
    if (i0 + 1 < ROUTE.length && !(ROUTE[i0].boss && !this.bossDefeatedThisRound)) segs.push([ROUTE[i0], ROUTE[i0 + 1], false]);
    let idx = 0;
    for (const [a, b, first] of segs) {
      const ax = a.x * TILE, ay = a.y * TILE, bx = b.x * TILE, by = b.y * TILE;
      const L = dist(ax, ay, bx, by);
      const ux = (bx - ax) / L, uy = (by - ay) / L;
      // Position des Spielers auf dem Segment → nur Pfeile vor ihm zeigen
      const proj = first ? (p.x - ax) * ux + (p.y - ay) * uy : -1;
      for (let s = 20; s < L - 8; s += 26) {
        if (s < proj + 14) continue;
        const x = ax + ux * s - cx, y = ay + uy * s - cy;
        idx++;
        if (x < -10 || y < -10 || x > this.viewW + 10 || y > this.viewH + 10) continue;
        const a = 0.25 + 0.55 * Math.max(0, Math.sin(t * 5 - idx * 0.7));
        this.drawChevron(ctx, x, y, ux, uy, a);
      }
    }
    // Ziel-Leuchten
    const c = ROUTE[this.routeIdx];
    const col = c.boss && !this.bossDefeatedThisRound ? [255, 50, 30] : [255, 220, 110];
    this.fx.glow(ctx, c.x * TILE - cx, c.y * TILE - cy, 22, col, 0.35 + Math.sin(t * 4) * 0.15);
  }
  drawChevron(ctx, x, y, ux, uy, a) {
    const col = [255, 214, 110];
    this.fx.glow(ctx, x, y, 6, col, a * 0.7);
    ctx.globalAlpha = a;
    ctx.fillStyle = '#ffd86e';
    // Pfeilspitze aus Pixeln
    for (let k = -2; k <= 2; k++) {
      const back = Math.abs(k);
      const px_ = Math.round(x + ux * (2 - back) - uy * k), py = Math.round(y + uy * (2 - back) + ux * k);
      ctx.fillRect(px_, py, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  renderUI() {
    const ctx = uctx;
    const ui = this.ui;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, uiCanvas.width, uiCanvas.height);
    ctx.imageSmoothingEnabled = false;
    if (this.needsFullscreenGate()) {
      ui.drawFullscreenGate(ctx, this.scene === 'play');
      return;
    }
    let a;
    switch (this.scene) {
      case 'title':
        a = ui.drawTitle(ctx);
        if (a === 'play') { this.scene = 'device'; ui.justEntered = null; }
        if (a === 'scores') this.scene = 'highscores';
        if (a === 'sound') Audio.toggle();
        break;
      case 'device':
        a = ui.drawDevice(ctx, this.touchLikely);
        if (a === 'pc' || a === 'handy') this.chooseDevice(a);
        if (Input.pressed('back')) this.scene = 'title';
        break;
      case 'charselect':
        a = ui.drawCharSelect(ctx);
        if (a === 'back') this.scene = 'device';
        else if (a) this.startGame(a);
        break;
      case 'highscores':
        a = ui.drawHighscores(ctx);
        if (a === 'back') this.scene = 'title';
        break;
      case 'play':
        ui.drawHUD(ctx);
        if (this.device === 'handy' && !this.paused && !this.cutscene && !this.over) ui.drawTouch(ctx);
        if (!this.paused && this.device !== 'handy') {
          // Maus-Klicks auf Ton/Pause-Knopf
          for (const tap of Input.taps) {
            const L = ui.touchLayout;
            const hit = (r) => tap.x >= r.x && tap.x <= r.x + r.w && tap.y >= r.y && tap.y <= r.y + r.h;
            if (hit(L.pause) && !this.over) { this.paused = true; Audio.sfx('click'); }
            else if (hit(L.mute)) Audio.toggle();
          }
        }
        if (this.paused) {
          Input.touchControls = false;
          a = ui.drawPause(ctx);
          if (a === 'resume') { this.paused = false; Input.touchControls = this.device === 'handy'; Input.releaseTouch(); }
          if (a === 'sound') Audio.toggle();
          if (a === 'menu') this.toMenu();
        }
        break;
      case 'gameover': {
        a = ui.drawGameOver(ctx, this.goState);
        if (this.goState.step === 'name' && this.goState.inputRect) {
          const r = this.goState.inputRect;
          Object.assign(nameInput.style, { left: r.x / this.dpr + 'px', top: r.y / this.dpr + 'px', width: r.w / this.dpr + 'px', height: r.h / this.dpr + 'px', fontSize: Math.max(14, (r.h / this.dpr) * 0.55) + 'px' });
        }
        if (a === 'save') this.submitName();
        if (a === 'again') { nameInput.style.display = 'none'; this.startGame(this.charId); }
        if (a === 'menu') this.toMenu();
        break;
      }
    }
    if (this.needsRotate) ui.drawRotate(ctx);
  }
}

// =============================================================
//  Start
// =============================================================
Audio.loadSetting();
const unlock = () => Audio.unlock();
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

const canvasUI = document.getElementById('ui');
Input.init(canvasUI);

loadOverrides().then(() => {
  const game = new Game();
  const fsGesture = (e) => {
    if (e.type === 'keydown' && (e.key === 'Escape' || e.repeat)) return;
    if (game.needsFullscreenGate()) game.enterFullscreen();
  };
  window.addEventListener('pointerup', fsGesture);
  window.addEventListener('keydown', fsGesture);
  const onFsChange = () => setTimeout(() => game.resize(), 120);
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  // Houses/Schilder werden erst beim Kartenbau registriert → zweiter Durchlauf
  loadOverrides();
  document.getElementById('loading').style.display = 'none';
  // Kleine Debug-Helfer für die Konsole
  window.JJ = {
    game, listSprites, exportSprite,
    /** Springt zu Checkpoint i der Route */
    goto(i) { const c = ROUTE[i]; if (game.player) { game.player.x = c.x * TILE; game.player.y = c.y * TILE; game.heroes.forEach((h, k) => { if (!h.isPlayer) { h.x = c.x * TILE + k * 8; h.y = c.y * TILE + 6; } }); game.routeIdx = i; } },
    god(on = true) { game.godMode = on; },
  };
});
