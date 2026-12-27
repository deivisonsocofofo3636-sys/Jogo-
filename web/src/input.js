// Entrada unificada: joystick e botões de toque + teclado e mouse (PC, ou celular com teclado/mouse conectados).
// Modo "kbm" (teclado e mouse): automático (troca sozinho ao detectar mouse/teclado ou toque) ou fixado em Configurações.
import { SAVE } from './storage.js';

const KEYMAP = {
  Space: 'jump', KeyC: 'crouch', KeyZ: 'prone', KeyH: 'ice', KeyY: 'shoulder', ControlLeft: 'crouch', KeyR: 'reload', KeyE: 'interact', KeyF: 'interact', Tab: 'bag', KeyI: 'bag', KeyM: 'map', Escape: 'pause',
  Digit1: 'slot0', Digit2: 'slot1', Digit3: 'useBandage', Digit4: 'useMedkit', Digit5: 'useEnergy', KeyQ: 'heal', KeyV: 'vehicle', KeyX: 'chute', KeyG: 'throwNade', KeyT: 'view', KeyB: 'emote', Digit6: 'emote0', Digit7: 'emote1', Digit8: 'emote2', Digit9: 'emote3', Digit0: 'emote4', Minus: 'emote5',
};
// teclas que indicam que há um teclado físico em uso
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', ...Object.keys(KEYMAP)]);
const NOSCROLL = (c) => c === 'Space' || c === 'Tab' || c.startsWith('Arrow');
const NATIVE_SENS = 0.75; // deslocamento bruto do mouse capturado pelo app Android -> equivalente ao movementX do navegador

export const Input = {
  _en: false, _act: false, _cap: false, _mb: 0, _wt: 0,
  touch: false,
  kbm: false, // true = teclado e mouse (esconde os controles de toque)
  noLock: false, // o navegador não conseguiu travar o ponteiro: o mouse gira a câmera sem travar
  mx: 0, my: 0,
  lookDX: 0, lookDY: 0, wheelDir: 0,
  held: { fire: false, sprint: false, handbrake: false, scope: false, dFire: false, dFly: false },
  _p: {},
  keys: {},
  joyId: null, lookId: null, btnIds: new Map(),
  joyOrigin: { x: 0, y: 0 },
  runLock: false, lockArm: false, // corrida travada: arraste o joystick bem para cima e solte
  els: {},
  onMode: null,

  // enabled: os controles da partida respondem; active: há partida em andamento. Ao mudar, o mouse é capturado/solto.
  get enabled() { return this._en; },
  set enabled(v) { v = !!v; if (v === this._en) return; this._en = v; if (!v) this.setRunLock(false); this.syncCapture(); },
  get active() { return this._act; },
  set active(v) { v = !!v; if (v === this._act) return; this._act = v; this.syncCapture(); },

  pressed(name) { if (this._p[name]) { this._p[name] = false; return true; } return false; },
  press(name) { this._p[name] = true; },
  clearPressed() { this._p = {}; },
  consumeLook() { const r = { x: this.lookDX, y: this.lookDY }; this.lookDX = this.lookDY = 0; return r; },
  takeWheel() { const w = this.wheelDir; this.wheelDir = 0; return w; },
  reset() { this.mx = this.my = 0; this.lookDX = this.lookDY = 0; this.wheelDir = 0; this._mb = 0; this.kbSprint = false; this.held = { fire: false, sprint: false, handbrake: false, scope: false, dFire: false, dFly: false }; this._p = {}; this.keys = {}; this.joyId = this.lookId = null; this.btnIds.clear(); this.runLock = this.lockArm = false; this.lockUI(); this.joyUI(false); },

  setRunLock(on) {
    this.lockArm = false;
    if (!!on !== this.runLock) { this.runLock = !!on; if (on) { this.mx = 0; this.my = 1; } else if (this.joyId === null) this.mx = this.my = 0; }
    this.lockUI();
  },
  lockUI() { const t = this.els.touch; if (!t) return; t.classList.toggle('arm', this.lockArm); t.classList.toggle('lock', this.runLock); },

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
    window.addEventListener('blur', () => { this.keys = {}; this.held.fire = false; this.held.scope = false; this._mb = 0; });
    document.addEventListener('mousemove', (e) => { if (this._en && document.pointerLockElement) { this.lookDX += e.movementX; this.lookDY += e.movementY; } });
    window.addEventListener('wheel', (e) => { if (!this._en || e.target.closest('.overlay,.panel')) return; e.preventDefault(); this.wheel(e.deltaY); }, opts);
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) { this._fromClick = false; document.documentElement.classList.remove('nolock'); } });
    document.addEventListener('pointerlockerror', () => { if (this._fromClick) { this._fromClick = false; this.noLock = true; document.documentElement.classList.add('nolock'); } });
    // ponte com o app Android: o app captura o mouse (movimento relativo, botões e roda) e entrega aqui
    window.__zm = (dx, dy) => { this.applyMode('kbm'); if (this._en) { this.lookDX += dx * NATIVE_SENS; this.lookDY += dy * NATIVE_SENS; } };
    window.__zb = (mask) => { this.applyMode('kbm'); this.mouseButtons(mask | 0); };
    window.__zw = (v) => { if (this._en && v) this.wheel(v > 0 ? -1 : 1); };
    this.applyMode(); // modo inicial: PC = teclado e mouse; celular = toque (até detectar mouse/teclado)
  },

  // ---- modo de controle ----
  pref() { const u = /[?&]ctrl=(touch|kbm)/.exec(location.search); return u ? u[1] : SAVE.settings.ctrl || 'auto'; },
  // src: 'kbm' / 'touch' = evento detectado; sem argumento = reavaliar a preferência (ex.: depois de mudar em Configurações)
  applyMode(src) {
    const pref = this.pref();
    this.setKbm(pref === 'kbm' ? true : pref === 'touch' ? false : src === 'kbm' ? true : src === 'touch' ? false : src === undefined ? !this.touch : this.kbm);
  },
  setKbm(k) {
    if (k === this.kbm) return; this.kbm = k;
    document.documentElement.classList.toggle('kbm', k);
    if (!k) { this.keys = {}; this.kbSprint = false; this._mb = 0; if (this.joyId === null) this.mx = this.my = 0; this.held.fire = this.held.scope = false; }
    else this.setRunLock(false);
    this.syncCapture();
    if (this.onMode) this.onMode(k);
  },
  detect(e) { // pointerType manda: dedo/caneta = toque; mouse = teclado e mouse
    if (e.pointerType === 'touch' || e.pointerType === 'pen') { if (this.kbm) this.applyMode('touch'); } else if (e.pointerType === 'mouse' && !this.kbm) this.applyMode('kbm');
  },

  // ---- captura do mouse (olhar sem limite de tela) ----
  native() { // ponte do app Android (Android 8+); no navegador não existe e usamos o Pointer Lock
    const N = window.ZonaNative; return N && N.capture && (!N.supported || N.supported()) ? N : null;
  },
  wantCapture() { return this.kbm && this._en && this._act; },
  syncCapture() {
    const want = this.wantCapture(), N = this.native();
    if (N && N.capture) { // app Android
      if (want !== this._cap) { this._cap = want; try { N.capture(want); } catch (x) { /* ok */ } }
    } else if (want) { if (!document.pointerLockElement && !this.noLock) this.lock(false); } // navegador: Pointer Lock
    else if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (x) { /* ok */ } }
    if (!want) { this.held.fire = this.held.scope = false; this._mb = 0; }
  },
  lock(fromClick) {
    this._fromClick = fromClick;
    try { const r = document.getElementById('gl').requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (x) { if (fromClick) this.noLock = true; }
  },

  // botão esquerdo = atirar (segurar); direito = mirar (segurar). Aceita a máscara de botões (1 esquerdo, 2 direito, 4 meio).
  mouseButtons(mask) {
    const diff = mask ^ this._mb; this._mb = mask; if (!diff) return;
    if (diff & 1) this.held.fire = this._en && !!(mask & 1);
    if (diff & 2) this.held.scope = this._en && !!(mask & 2);
  },
  wheel(dir) { const t = performance.now(); if (t - this._wt < 140) return; this._wt = t; this.wheelDir = dir > 0 ? 1 : -1; },

  joyUI(show, x, y, kx, ky) {
    const b = this.els.joyBase, k = this.els.joyKnob; if (!b || !k) return;
    b.style.opacity = show ? '1' : '0.35'; if (!show) { b.style.transform = ''; k.style.transform = ''; b.style.left = ''; b.style.top = ''; return; }
    b.style.left = x - 60 + 'px'; b.style.top = y - 60 + 'px'; k.style.transform = `translate(${kx}px,${ky}px)`;
  },

  down(e) {
    this.detect(e);
    if (!this._en) return;
    const btn = e.target.closest && e.target.closest('[data-act]');
    if (btn) {
      e.preventDefault(); const a = btn.dataset.act; this.btnIds.set(e.pointerId, { act: a, el: btn, lx: e.clientX, ly: e.clientY });
      try { btn.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
      btn.classList.add('on');
      if (this.runLock && (a === 'crouch' || a === 'prone' || a === 'scope' || a === 'sprint')) this.setRunLock(false);
      if (a === 'fire' || a === 'handbrake' || a === 'dFire' || a === 'dFly') { this.held[a] = true; if (a === 'dFly') this.press(a); }
      else if (a === 'scope') { this.held.scope = !this.held.scope; btn.classList.toggle('active', this.held.scope); }
      else if (a === 'sprint') { this.held.sprint = !this.held.sprint; btn.classList.toggle('active', this.held.sprint); }
      else this.press(a);
      return;
    }
    if (e.target.closest && e.target.closest('.overlay,.panel')) return;
    if (e.pointerType === 'mouse') {
      this.mouseButtons(e.buttons);
      if (this.kbm && !this.native() && !document.pointerLockElement && !this.noLock) this.lock(true);
      return;
    }
    e.preventDefault();
    const w = innerWidth;
    if (e.clientX < w * 0.45 && this.joyId === null) { this.setRunLock(false); this.joyId = e.pointerId; this.joyOrigin = { x: e.clientX, y: e.clientY }; this.joyUI(true, e.clientX, e.clientY, 0, 0); }
    else if (this.lookId === null) { this.lookId = e.pointerId; this.lx = e.clientX; this.ly = e.clientY; }
  },

  move(e) {
    if (e.pointerType === 'mouse' && !this.kbm) this.detect(e);
    if (!this._en) return;
    if (e.pointerType === 'mouse') {
      if (e.buttons !== this._mb && !e.target.closest('.overlay,.panel,[data-act]')) this.mouseButtons(e.buttons); // botão apertado/solto junto de outro (sem novo pointerdown)
      if (this.kbm && this.noLock && !this.native() && !document.pointerLockElement && !e.target.closest('.overlay,.panel,[data-act]')) { this.lookDX += e.movementX; this.lookDY += e.movementY; } // sem trava: gira com o cursor
      return;
    }
    if (e.pointerId === this.joyId) {
      let dx = e.clientX - this.joyOrigin.x, dy = e.clientY - this.joyOrigin.y; const R = 56, l = Math.hypot(dx, dy);
      const arm = dy < -R * 2.1 && Math.abs(dx) < -dy * 0.6; if (arm !== this.lockArm) { this.lockArm = arm; this.lockUI(); }
      if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
      const l2 = Math.hypot(dx, dy) || 1, mm = Math.min(1, l2 / R), DZ = 0.1, k = mm < DZ ? 0 : (mm - DZ) / (1 - DZ); // zona morta de 10 %
      this.mx = (dx / l2) * k; this.my = (-dy / l2) * k; this.joyUI(true, this.joyOrigin.x, this.joyOrigin.y, dx, dy); e.preventDefault(); return;
    }
    if (e.pointerId === this.lookId) { this.lookDX += e.clientX - this.lx; this.lookDY += e.clientY - this.ly; this.lx = e.clientX; this.ly = e.clientY; e.preventDefault(); return; }
    const b = this.btnIds.get(e.pointerId);
    if (b && (b.act === 'fire' || b.act === 'dFire' || b.act === 'dFly')) { this.lookDX += e.clientX - b.lx; this.lookDY += e.clientY - b.ly; b.lx = e.clientX; b.ly = e.clientY; e.preventDefault(); }
  },

  up(e) {
    if (e.pointerId === this.joyId) { const lock = this.lockArm && e.type !== 'pointercancel'; this.joyId = null; this.mx = this.my = 0; this.joyUI(false); this.setRunLock(lock); if (this.kbm) this.recompute(); }
    if (e.pointerId === this.lookId) this.lookId = null;
    const b = this.btnIds.get(e.pointerId);
    if (b) { this.btnIds.delete(e.pointerId); if (b.act === 'fire' || b.act === 'handbrake' || b.act === 'dFire' || b.act === 'dFly') this.held[b.act] = [...this.btnIds.values()].some((x) => x.act === b.act); b.el.classList.remove('on'); } // há dois botões de tiro
    if (e.pointerType === 'mouse') this.mouseButtons(e.buttons);
  },

  kd(e) {
    if (e.isTrusted && GAME_KEYS.has(e.code)) this.applyMode('kbm');
    if (this._en && NOSCROLL(e.code)) e.preventDefault(); // Espaço/Tab/setas não rolam a página nem apertam botões
    if (e.repeat) return;
    const a = KEYMAP[e.code];
    if (a && this._act && (this._en || a === 'pause' || a === 'map' || a === 'bag') && !(a === 'jump' && this.vehicleMode)) this.press(a);
    if (!this._en) return;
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

  get sprinting() { return this.held.sprint || this.kbSprint || this.runLock || (this.touch && !this.kbm && Math.hypot(this.mx, this.my) > 0.93); },
  get sens() { return SAVE.settings.sens; },
  get lookScale() { return this.touch && !this.kbm ? 0.0042 : 0.0024; }, // radianos por pixel (sem a sensibilidade)
};
