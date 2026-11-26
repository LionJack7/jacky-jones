// =============================================================
//  input.js – Tastatur, Maus und Touch (virtueller Joystick)
//
//  Das Spiel fragt Eingaben über "Aktionen" ab, nicht über Tasten:
//    Input.held('left')      → wird gerade gehalten?
//    Input.pressed('attack') → wurde in diesem Frame gedrückt?
//    Input.axis()            → Bewegungsrichtung {x,y} (Tastatur oder Joystick)
// =============================================================

/** Welche Tasten lösen welche Aktion aus. */
const KEYMAP = {
  ArrowUp: ['up'], KeyW: ['up'],
  ArrowDown: ['down'], KeyS: ['down'],
  ArrowLeft: ['left'], KeyA: ['left'],
  ArrowRight: ['right'], KeyD: ['right'],
  Space: ['attack', 'confirm'], KeyJ: ['attack'], KeyK: ['attack'],
  Enter: ['confirm'], NumpadEnter: ['confirm'],
  Escape: ['pause', 'back'], KeyP: ['pause'],
  Backspace: ['back'],
  KeyM: ['mute'],
};

export const Input = {
  heldSet: new Set(),     // aktuell gehaltene Aktionen (Tastatur)
  pressedSet: new Set(),  // in diesem Frame gedrückte Aktionen
  taps: [],               // Klicks/Taps für die Menüs (Geräte-Pixel)
  mouse: { x: -1, y: -1, moved: false },
  lastWasTouch: false,

  // --- Touch-Steuerung (nur aktiv, wenn Gerät = HANDY und im Spiel) ---
  touchControls: false,
  layout: null,           // { attack:{x,y,r}, pause:{x,y,w,h}, joyRadius } – setzt ui.js
  joy: { active: false, id: -1, bx: 0, by: 0, x: 0, y: 0 },
  attackTouch: -1,        // pointerId des Fingers auf dem Schlag-Button
  canvas: null,
  textInputActive: false, // während Namenseingabe Tastatur nicht abfangen

  /** Registriert alle Event-Listener. */
  init(canvas) {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      if (this.textInputActive) return;
      const acts = KEYMAP[e.code];
      if (acts) {
        e.preventDefault();
        for (const a of acts) {
          if (!this.heldSet.has(a) || !e.repeat) this.pressedSet.add(a);
          this.heldSet.add(a);
        }
      }
      this.lastWasTouch = false;
    });
    window.addEventListener('keyup', (e) => {
      const acts = KEYMAP[e.code];
      if (acts) for (const a of acts) this.heldSet.delete(a);
    });
    window.addEventListener('blur', () => { this.heldSet.clear(); this.releaseTouch(); });

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onUp(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  },

  /** Rechnet Bildschirm-Koordinaten in Canvas-(Geräte-)Pixel um. */
  toCanvas(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (this.canvas.width / r.width),
      y: (e.clientY - r.top) * (this.canvas.height / r.height),
    };
  },

  onDown(e) {
    e.preventDefault();
    const p = this.toCanvas(e);
    this.lastWasTouch = e.pointerType === 'touch';
    try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* egal */ }
    if (this.touchControls && this.layout) {
      const L = this.layout;
      // Pause-Button
      if (p.x >= L.pause.x && p.x <= L.pause.x + L.pause.w && p.y >= L.pause.y && p.y <= L.pause.y + L.pause.h) {
        this.pressedSet.add('pause');
        return;
      }
      // Ton-Button
      if (L.mute && p.x >= L.mute.x && p.x <= L.mute.x + L.mute.w && p.y >= L.mute.y && p.y <= L.mute.y + L.mute.h) {
        this.pressedSet.add('mute');
        return;
      }
      // Schlag-Button (großzügige Trefferfläche)
      if (Math.hypot(p.x - L.attack.x, p.y - L.attack.y) < L.attack.r * 1.35) {
        this.attackTouch = e.pointerId;
        this.pressedSet.add('attack');
        this.heldSet.add('attackTouch');
        return;
      }
      // Linke Bildschirmhälfte: Joystick erscheint dort, wo der Daumen landet
      if (p.x < this.canvas.width * 0.55 && !this.joy.active) {
        Object.assign(this.joy, { active: true, id: e.pointerId, bx: p.x, by: p.y, x: p.x, y: p.y });
        return;
      }
    }
    this.taps.push(p);
  },

  onMove(e) {
    const p = this.toCanvas(e);
    this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.moved = true;
    if (this.joy.active && e.pointerId === this.joy.id) {
      const R = this.layout ? this.layout.joyRadius : 60;
      let dx = p.x - this.joy.bx, dy = p.y - this.joy.by;
      const d = Math.hypot(dx, dy);
      // Zieht man weiter als der Radius, wandert die Basis mit (fühlt sich besser an)
      if (d > R) {
        this.joy.bx = p.x - (dx / d) * R;
        this.joy.by = p.y - (dy / d) * R;
      }
      this.joy.x = p.x; this.joy.y = p.y;
    }
  },

  onUp(e) {
    if (this.joy.active && e.pointerId === this.joy.id) this.joy.active = false;
    if (e.pointerId === this.attackTouch) { this.attackTouch = -1; this.heldSet.delete('attackTouch'); }
  },

  releaseTouch() {
    this.joy.active = false;
    this.attackTouch = -1;
    this.heldSet.delete('attackTouch');
  },

  held(a) { return this.heldSet.has(a) || (a === 'attack' && this.heldSet.has('attackTouch')); },
  pressed(a) { return this.pressedSet.has(a); },
  /** Verbraucht einen Tastendruck (damit er nicht doppelt wirkt). */
  consume(a) { const had = this.pressedSet.has(a); this.pressedSet.delete(a); return had; },

  /** Bewegungsrichtung, Länge 0..1 */
  axis() {
    let x = 0, y = 0;
    if (this.held('left')) x -= 1;
    if (this.held('right')) x += 1;
    if (this.held('up')) y -= 1;
    if (this.held('down')) y += 1;
    if (this.joy.active) {
      const R = this.layout ? this.layout.joyRadius : 60;
      const jx = (this.joy.x - this.joy.bx) / R, jy = (this.joy.y - this.joy.by) / R;
      const m = Math.hypot(jx, jy);
      if (m > 0.18) { x = jx; y = jy; }
    }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x, y };
  },

  /** Am Ende jedes Frames aufrufen. */
  endFrame() {
    this.pressedSet.clear();
    this.taps.length = 0;
    this.mouse.moved = false;
  },
};
