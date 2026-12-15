// Entrada unificada: joystick e botões de toque (Android) + teclado/mouse (PC).
import { SAVE } from './storage.js';

const KEYMAP = { Space: 'jump', KeyC: 'crouch', KeyR: 'reload', KeyE: 'interact', KeyF: 'interact', Tab: 'bag', KeyI: 'bag', KeyM: 'map', Escape: 'pause', Digit1: 'slot0', Digit2: 'slot1', KeyQ: 'heal', KeyV: 'vehicle', KeyX: 'chute', KeyG: 'throwNade' };

export const Input = {
  enabled: false,
  active: false, // true enquanto há partida em andamento (teclas de atalho só valem aí)
  touch: false,
  mx: 0, my: 0,
  lookDX: 0, lookDY: 0,
  held: { fire: false, sprint: false, handbrake: false, scope: false },
  _p: {},
  keys: {},
  joyId: null, lookId: null, btnIds: new Map(),
  joyOrigin: { x: 0, y: 0 },
  els: {},

  pressed(name) { if (this._p[name]) { this._p[name] = false; return true; } return false; },
  press(name) { this._p[name] = true; },
  clearPressed() { this._p = {}; },
  consumeLook() { const r = { x: this.lookDX, y: this.lookDY }; this.lookDX = this.lookDY = 0; return r; },
  reset() { this.mx = this.my = 0; this.lookDX = this.lookDY = 0; this.held = { fire: false, sprint: false, handbrake: false, scope: false }; this._p = {}; this.keys = {}; this.joyId = this.lookId = null; this.btnIds.clear(); this.joyUI(false); },

  init(root) {
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || /[?&]touch=1/.test(location.search);
    this.root = root;
    const opts = { passive: false };
    root.addEventListener('pointerdown', (e) => this.down(e), opts);
    root.addEventListener('pointermove', (e) => this.move(e), opts);
    root.addEventListener('pointerup', (e) => this.up(e), opts);
    root.addEventListener('pointercancel', (e) => this.up(e), opts);
    window.addEventListener('keydown', (e) => this.kd(e));
    window.addEventListener('keyup', (e) => this.ku(e));
    window.addEventListener('blur', () => { this.keys = {}; this.held.fire = false; });
    document.addEventListener('mousemove', (e) => { if (this.enabled && document.pointerLockElement) { this.lookDX += e.movementX; this.lookDY += e.movementY; } });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
  },

  joyUI(show, x, y, kx, ky) {
    const b = this.els.joyBase, k = this.els.joyKnob; if (!b || !k) return;
    b.style.opacity = show ? '1' : '0.35'; if (!show) { b.style.transform = ''; k.style.transform = ''; b.style.left = ''; b.style.top = ''; return; }
    b.style.left = x - 60 + 'px'; b.style.top = y - 60 + 'px'; k.style.transform = `translate(${kx}px,${ky}px)`;
  },

  down(e) {
    if (!this.enabled) return;
    const btn = e.target.closest && e.target.closest('[data-act]');
    if (btn) {
      e.preventDefault(); const a = btn.dataset.act; this.btnIds.set(e.pointerId, { act: a, el: btn, lx: e.clientX, ly: e.clientY });
      try { btn.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
      btn.classList.add('on');
      if (a === 'fire' || a === 'handbrake') this.held[a] = true;
      else if (a === 'scope') { this.held.scope = !this.held.scope; btn.classList.toggle('active', this.held.scope); }
      else if (a === 'sprint') { this.held.sprint = !this.held.sprint; btn.classList.toggle('active', this.held.sprint); }
      else this.press(a);
      return;
    }
    if (e.target.closest && e.target.closest('.overlay,.panel')) return;
    if (e.pointerType === 'mouse') { // PC
      if (e.button === 0) { this.held.fire = true; if (!document.pointerLockElement && !this.touch) { try { this.root.requestPointerLock && document.getElementById('gl').requestPointerLock(); } catch (x) { /* ok */ } } }
      if (e.button === 2) this.held.scope = !this.held.scope;
      return;
    }
    e.preventDefault();
    const w = innerWidth;
    if (e.clientX < w * 0.45 && this.joyId === null) { this.joyId = e.pointerId; this.joyOrigin = { x: e.clientX, y: e.clientY }; this.joyUI(true, e.clientX, e.clientY, 0, 0); }
    else if (this.lookId === null) { this.lookId = e.pointerId; this.lx = e.clientX; this.ly = e.clientY; }
  },

  move(e) {
    if (!this.enabled) return;
    if (e.pointerId === this.joyId) {
      let dx = e.clientX - this.joyOrigin.x, dy = e.clientY - this.joyOrigin.y; const R = 56, l = Math.hypot(dx, dy);
      if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
      this.mx = dx / R; this.my = -dy / R; this.joyUI(true, this.joyOrigin.x, this.joyOrigin.y, dx, dy); e.preventDefault(); return;
    }
    if (e.pointerId === this.lookId) { this.lookDX += e.clientX - this.lx; this.lookDY += e.clientY - this.ly; this.lx = e.clientX; this.ly = e.clientY; e.preventDefault(); return; }
    const b = this.btnIds.get(e.pointerId);
    if (b && b.act === 'fire') { this.lookDX += e.clientX - b.lx; this.lookDY += e.clientY - b.ly; b.lx = e.clientX; b.ly = e.clientY; e.preventDefault(); }
  },

  up(e) {
    if (e.pointerId === this.joyId) { this.joyId = null; this.mx = this.my = 0; this.joyUI(false); }
    if (e.pointerId === this.lookId) this.lookId = null;
    const b = this.btnIds.get(e.pointerId);
    if (b) { this.btnIds.delete(e.pointerId); if (b.act === 'fire' || b.act === 'handbrake') this.held[b.act] = false; b.el.classList.remove('on'); }
    if (e.pointerType === 'mouse' && e.button === 0) this.held.fire = false;
  },

  kd(e) {
    if (e.repeat) return;
    const a = KEYMAP[e.code];
    if (a && this.active && (this.enabled || a === 'pause' || a === 'map' || a === 'bag')) { if (e.code === 'Tab') e.preventDefault(); this.press(a); }
    if (!this.enabled) return;
    this.keys[e.code] = true; this.recompute();
  },
  ku(e) { this.keys[e.code] = false; this.recompute(); },

  recompute() {
    if (this.joyId !== null) return;
    const k = this.keys;
    this.my = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    this.mx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    const l = Math.hypot(this.mx, this.my); if (l > 1) { this.mx /= l; this.my /= l; }
    this.kbSprint = !!(k.ShiftLeft || k.ShiftRight);
    this.held.handbrake = !!k.Space && this.vehicleMode;
  },

  get sprinting() { return this.held.sprint || this.kbSprint || Math.hypot(this.mx, this.my) > 0.93 && this.touch; },
  get sens() { return SAVE.settings.sens; },
};
