// =============================================================
//  audio.js – Komplette Musik und Soundeffekte per Web Audio API
//  Es gibt KEINE Audiodateien: alle Töne werden aus Oszillatoren
//  und Rauschen synthetisiert.
//
//  Benutzung:  Audio.sfx('punch');  Audio.music('game');  Audio.toggle();
// =============================================================

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

// Akkordfolge (MIDI-Noten) in d-Moll – düster, mit Tritonus-Spannung
const CHORDS = [
  [62, 65, 69, 74], // Dm
  [58, 62, 65, 70], // Bb
  [55, 58, 62, 67], // Gm
  [57, 61, 64, 68], // A (mit Gis = unheimlich)
];
const BASS = [38, 34, 31, 33]; // Grundtöne passend zu CHORDS

export const Audio = {
  ctx: null,
  master: null, musicBus: null, sfxBus: null,
  noise: null,
  muted: false,
  mode: null,          // aktueller Musik-Modus
  step: 0, nextTime: 0, timer: null,
  drone: null,
  wobble: 0,           // "High"-Wabern der Melodie (0..1)

  /** Lädt die Ton-Einstellung aus dem localStorage. */
  loadSetting() {
    try { this.muted = localStorage.getItem('jackyjones_muted') === '1'; } catch (_) { this.muted = false; }
  },

  /**
   * Erst nach einer Nutzer-Aktion (Klick/Taste) darf Audio starten.
   * Diese Funktion wird bei jeder Eingabe aufgerufen und ist idempotent.
   */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
      // leichter Kompressor, damit nichts übersteuert
      const comp = this.ctx.createDynamicsCompressor();
      comp.connect(this.master);
      this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = 0.5; this.musicBus.connect(comp);
      this.sfxBus = this.ctx.createGain(); this.sfxBus.gain.value = 0.8; this.sfxBus.connect(comp);
      // 1 Sekunde weißes Rauschen als Quelle für Schläge, Rauch, Wind ...
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.startDrone();
      this.timer = setInterval(() => this.schedule(), 25);
      if (this.pendingMode) { const m = this.pendingMode; this.pendingMode = null; this.music(m); }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  },

  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('jackyjones_muted', m ? '1' : '0'); } catch (_) { /* privat-Modus */ }
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  },
  toggle() { this.setMuted(!this.muted); if (!this.muted) this.sfx('click'); },

  // ---------------------------------------------------------
  //  Bausteine
  // ---------------------------------------------------------
  /** Ein einzelner Ton mit Hüllkurve und optionalem Tonhöhen-Sweep. */
  tone({ type = 'square', f0 = 440, f1 = null, dur = 0.2, vol = 0.2, at = 0, attack = 0.005, bus = null, filter = null, detune = 0, vib = 0 }) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    o.detune.value = detune;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (vib) { // Vibrato (z. B. für das Kichern der Hexe)
      const l = c.createOscillator(); const lg = c.createGain();
      l.frequency.value = vib; lg.gain.value = f0 * 0.08;
      l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05);
    }
    if (filter) {
      const f = c.createBiquadFilter(); f.type = filter.type || 'lowpass';
      f.frequency.value = filter.f || 1000; f.Q.value = filter.q || 1;
      node.connect(f); node = f;
    }
    node.connect(g); g.connect(bus || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  },

  /** Gefiltertes Rauschen (Schläge, Rauch, Atmen). */
  noiseBurst({ dur = 0.2, vol = 0.3, at = 0, f0 = 1000, f1 = null, type = 'bandpass', q = 1, attack = 0.005, bus = null }) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at;
    const s = c.createBufferSource(); s.buffer = this.noise;
    s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus || this.sfxBus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  },

  // ---------------------------------------------------------
  //  Soundeffekte
  // ---------------------------------------------------------
  sfx(name) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'punch':
        this.noiseBurst({ dur: 0.09, vol: 0.35, f0: 1400, f1: 400, q: 0.8 });
        this.tone({ type: 'sine', f0: 170, f1: 55, dur: 0.12, vol: 0.4 });
        break;
      case 'whiff':
        this.noiseBurst({ dur: 0.12, vol: 0.12, f0: 2500, f1: 900, q: 2 });
        break;
      case 'hit':
        this.tone({ type: 'square', f0: 320, f1: 70, dur: 0.12, vol: 0.18 });
        this.noiseBurst({ dur: 0.06, vol: 0.25, f0: 3000, q: 1 });
        break;
      case 'hurt':
        this.tone({ type: 'sawtooth', f0: 260, f1: 90, dur: 0.22, vol: 0.2, filter: { f: 1200 } });
        break;
      case 'ko':
        this.tone({ type: 'sawtooth', f0: 300, f1: 40, dur: 0.8, vol: 0.25, filter: { f: 900 } });
        this.noiseBurst({ dur: 0.5, vol: 0.2, f0: 600, f1: 100, type: 'lowpass' });
        break;
      case 'enemyDie':
        this.noiseBurst({ dur: 0.4, vol: 0.25, f0: 2000, f1: 150, type: 'lowpass' });
        this.tone({ type: 'square', f0: 500, f1: 120, dur: 0.18, vol: 0.1 });
        break;
      case 'crow':
        this.tone({ type: 'sawtooth', f0: 820, f1: 520, dur: 0.18, vol: 0.09, vib: 40, filter: { type: 'bandpass', f: 1200, q: 2 } });
        this.tone({ type: 'sawtooth', f0: 760, f1: 480, dur: 0.2, vol: 0.08, at: 0.22, vib: 40, filter: { type: 'bandpass', f: 1100, q: 2 } });
        break;
      case 'stummel':
        this.tone({ type: 'square', f0: 90, f1: 50, dur: 0.3, vol: 0.2, filter: { f: 400 } });
        break;
      case 'witchGood':
        [72, 76, 79, 84, 88].forEach((n, i) => this.tone({ type: 'triangle', f0: midi(n), dur: 0.35, vol: 0.14, at: i * 0.07 }));
        this.noiseBurst({ dur: 0.6, vol: 0.05, f0: 7000, q: 3, at: 0.1 });
        break;
      case 'witchEvil': // Kichern: "hehehehe"
        for (let i = 0; i < 7; i++) {
          this.tone({ type: 'sawtooth', f0: 900 - i * 45, f1: 650 - i * 40, dur: 0.09, vol: 0.12, at: i * 0.11, vib: 25, filter: { type: 'bandpass', f: 1500, q: 1.5 } });
        }
        break;
      case 'warning':
        for (let i = 0; i < 3; i++) {
          this.tone({ type: 'square', f0: 660, f1: 440, dur: 0.25, vol: 0.1, at: i * 0.3, filter: { f: 2000 } });
        }
        break;
      case 'curse':
        this.tone({ type: 'sawtooth', f0: 400, f1: 90, dur: 0.7, vol: 0.18, vib: 12, filter: { f: 1500 } });
        break;
      case 'buff':
        [60, 67, 72, 79].forEach((n, i) => this.tone({ type: 'square', f0: midi(n), dur: 0.15, vol: 0.08, at: i * 0.06, filter: { f: 3000 } }));
        break;
      case 'jacky': // tiefes Grollen
        this.tone({ type: 'sawtooth', f0: 110, f1: 35, dur: 1.4, vol: 0.35, filter: { f: 500 }, vib: 6 });
        this.tone({ type: 'sawtooth', f0: 116, f1: 38, dur: 1.4, vol: 0.25, filter: { f: 450 } });
        this.noiseBurst({ dur: 1.2, vol: 0.2, f0: 300, f1: 80, type: 'lowpass' });
        break;
      case 'jackyHit':
        this.tone({ type: 'sawtooth', f0: 140, f1: 70, dur: 0.25, vol: 0.2, filter: { f: 600 } });
        break;
      case 'dash':
        this.noiseBurst({ dur: 0.45, vol: 0.3, f0: 400, f1: 3000, q: 1.2 });
        break;
      case 'smokeThrow':
        this.noiseBurst({ dur: 0.5, vol: 0.2, f0: 1500, f1: 300, type: 'lowpass' });
        break;
      case 'summon':
        this.tone({ type: 'triangle', f0: 200, f1: 600, dur: 0.6, vol: 0.15, vib: 9 });
        this.tone({ type: 'triangle', f0: 205, f1: 300, dur: 0.6, vol: 0.12, vib: 7 });
        break;
      case 'inhale':
        this.noiseBurst({ dur: 1.3, vol: 0.14, f0: 400, f1: 2500, attack: 0.6, q: 1.5 });
        this.tone({ type: 'sine', f0: 1800, dur: 0.15, vol: 0.03, at: 0.2 }); // Knistern der Glut
        break;
      case 'exhale':
        this.noiseBurst({ dur: 1.6, vol: 0.16, f0: 1800, f1: 250, type: 'lowpass', attack: 0.05 });
        break;
      case 'cough':
        for (let i = 0; i < 3; i++) this.noiseBurst({ dur: 0.14, vol: 0.28, f0: 700, q: 0.7, at: i * 0.2 });
        break;
      case 'lighter':
        this.noiseBurst({ dur: 0.05, vol: 0.3, f0: 5000, q: 2 });
        this.noiseBurst({ dur: 0.4, vol: 0.06, f0: 1200, q: 0.5, at: 0.05 });
        break;
      case 'click':
        this.tone({ type: 'square', f0: 880, dur: 0.05, vol: 0.08 });
        break;
      case 'select':
        this.tone({ type: 'square', f0: 660, dur: 0.06, vol: 0.08 });
        this.tone({ type: 'square', f0: 990, dur: 0.1, vol: 0.08, at: 0.06 });
        break;
      case 'checkpoint':
        this.tone({ type: 'triangle', f0: midi(69), dur: 0.15, vol: 0.12 });
        this.tone({ type: 'triangle', f0: midi(74), dur: 0.3, vol: 0.12, at: 0.1 });
        break;
      case 'round':
        [62, 65, 69, 74, 78, 81].forEach((n, i) => this.tone({ type: 'square', f0: midi(n), dur: 0.3, vol: 0.09, at: i * 0.12, filter: { f: 2500 } }));
        break;
      case 'bossDown':
        this.tone({ type: 'sawtooth', f0: 220, f1: 30, dur: 2.0, vol: 0.3, filter: { f: 800 } });
        this.noiseBurst({ dur: 1.8, vol: 0.3, f0: 3000, f1: 60, type: 'lowpass' });
        [74, 77, 81, 86].forEach((n, i) => this.tone({ type: 'triangle', f0: midi(n), dur: 0.5, vol: 0.1, at: 1 + i * 0.15 }));
        break;
      case 'gameover':
        [69, 65, 62, 57, 50].forEach((n, i) => this.tone({ type: 'sawtooth', f0: midi(n), dur: 0.5, vol: 0.12, at: i * 0.3, filter: { f: 1200 } }));
        break;
    }
  },

  // ---------------------------------------------------------
  //  Musik
  // ---------------------------------------------------------
  /** Dauerhaftes düsteres Brummen (Drone) mit langsam wanderndem Filter. */
  startDrone() {
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0.0;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 4;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = c.createGain(); lfoG.gain.value = 140;
    lfo.connect(lfoG); lfoG.connect(f.frequency); lfo.start();
    const oscs = [midi(26), midi(26) * 1.006, midi(33)].map((fr, i) => {
      const o = c.createOscillator(); o.type = i === 2 ? 'triangle' : 'sawtooth';
      o.frequency.value = fr; o.connect(f); o.start(); return o;
    });
    f.connect(g); g.connect(this.musicBus);
    this.drone = { g, f, oscs };
  },

  /** Wechselt das Musikstück: 'menu' | 'game' | 'boss' | 'scene' | null */
  music(mode) {
    if (!this.ctx) { this.pendingMode = mode; return; }
    if (mode === this.mode) return;
    this.mode = mode;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.05;
    const droneVol = { menu: 0.35, game: 0.22, boss: 0.18, scene: 0.4 }[mode] || 0;
    this.drone.g.gain.setTargetAtTime(droneVol, this.ctx.currentTime, 0.6);
  },

  /** Sequencer: plant die nächsten Noten ein Stück im Voraus (stabiles Timing). */
  schedule() {
    if (!this.ctx || !this.mode || this.ctx.state !== 'running') return;
    const bpm = { menu: 66, game: 96, boss: 138, scene: 60 }[this.mode];
    const stepDur = 60 / bpm / 4; // 16tel
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime - this.ctx.currentTime, stepDur);
      this.nextTime += stepDur;
      this.step++;
    }
  },

  playStep(s, at, sd) {
    if (this.muted) return;
    const bar = Math.floor(s / 16) % 4;
    const i = s % 16;
    const chord = CHORDS[bar];
    const bus = this.musicBus;
    const wob = this.wobble * 35; // Cent-Verstimmung bei hohem High-Level
    const det = () => (Math.random() - 0.5) * wob;
    if (this.mode === 'menu' || this.mode === 'scene') {
      // langsame Glocken-Arpeggios
      if (i % 4 === 0) {
        const n = chord[(i / 4 + bar) % 4] + 12;
        this.tone({ type: 'triangle', f0: midi(n), dur: sd * 7, vol: 0.06, at, bus, detune: det() });
      }
      if (i === 0) this.tone({ type: 'sine', f0: midi(BASS[bar]), dur: sd * 15, vol: 0.12, at, bus, attack: 0.3 });
      return;
    }
    const boss = this.mode === 'boss';
    // Bass
    const bassPat = boss ? [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1] : [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0];
    if (bassPat[i]) {
      const n = BASS[bar] + (i === 14 && !boss ? 7 : 0);
      this.tone({ type: 'square', f0: midi(n), dur: sd * 1.8, vol: 0.09, at, bus, filter: { f: boss ? 900 : 600 } });
    }
    // Arpeggio (Chiptune)
    if (boss || i % 2 === 0) {
      const n = chord[(boss ? i : i / 2) % 4] + 12;
      this.tone({ type: boss ? 'square' : 'triangle', f0: midi(n), dur: sd * 0.9, vol: boss ? 0.035 : 0.05, at, bus, detune: det(), filter: boss ? { f: 2200 } : null });
    }
    // Schlagzeug
    if (i % (boss ? 4 : 8) === 0) this.tone({ type: 'sine', f0: 140, f1: 40, dur: 0.18, vol: 0.3, at, bus });
    if (i % 4 === 2) this.noiseBurst({ dur: 0.04, vol: 0.05, f0: 8000, q: 1, at, bus, type: 'highpass' });
    if (boss && (i === 4 || i === 12)) this.noiseBurst({ dur: 0.12, vol: 0.14, f0: 1800, q: 0.7, at, bus });
    // Unheimliche hohe Note ab und zu
    if (!boss && i === 0 && bar === 3) this.tone({ type: 'sine', f0: midi(80), dur: sd * 12, vol: 0.03, at, bus, vib: 5, attack: 0.4 });
  },
};
