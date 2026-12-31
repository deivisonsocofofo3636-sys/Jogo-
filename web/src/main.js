// Última Zona — ponto de entrada: renderizador, carregamento, loop principal e ciclo de vida da partida.
import { HudEditor } from './hudedit.js';
import * as THREE from 'three';
import { TEMPLATE } from './templates.js';
import { QUALITY, MODES } from './config.js';
import { SAVE } from './storage.js';
import { initMeta } from './meta.js';
import { Input } from './input.js';
import { setupIcons } from './icons.js';
import { Audio } from './audio.js';
import { World } from './world.js';
import { Sky } from './sky.js';
import { FX } from './fx.js';
import { LootManager } from './loot.js';
import { Zone } from './zone.js';
import { Hud } from './hud.js';
import { Match } from './match.js';
import { MenuScene } from './menuscene.js';
import { UI } from './ui.js';
import { OnlineMatch } from './net/online.js';
import { OnlineUI } from './net/ui_online.js';

const $ = (id) => document.getElementById(id);
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TEST = /[?&]test=1/.test(location.search);

const app = {
  mode: 'boot', match: null, world: null, dyn: 1, audioReady: false, Q: QUALITY.medium, autoQ: 'medium', starting: false, fpsAcc: 0, fpsN: 0, grace: 0, fog: { near: 60, far: 900 },

  // ---------- inicialização ----------
  async boot() {
    $('ui').innerHTML = TEMPLATE;
    setupIcons();
    const bar = (p, t) => { $('bootbar').style.width = p * 100 + '%'; $('boottxt').textContent = t; };
    bar(0.1, 'Iniciando gráficos...'); await frame();
    Input.init($('ui')); Input.els.joyBase = $('joyBase'); Input.els.joyKnob = $('joyKnob'); Input.els.touch = $('touch');
    const canvas = $('gl');
    try {
      // bordas lisas (anti-serrilhado) no PC e em celulares que aguentam; fora dos aparelhos fracos e da qualidade "Baixo"
      const smoothEdges = !Input.touch || (SAVE.settings.quality !== 'low' && (navigator.hardwareConcurrency || 4) >= 6 && (navigator.deviceMemory || 4) >= 4);
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: smoothEdges, powerPreference: 'high-performance', alpha: false, stencil: false, preserveDrawingBuffer: TEST });
    } catch (e) { return this.fatal('Seu navegador não conseguiu iniciar o WebGL. Atualize o Chrome ou ative a aceleração de hardware.'); }
    const r = this.renderer; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.04; r.shadowMap.enabled = true; r.setClearColor(0x0b0d10);
    r.debug.checkShaderErrors = TEST; // consultar erros trava a GPU a cada shader novo: só nos testes
    this.autoQ = this.detectQuality(); this.Q = QUALITY[this.qualityKey()];
    bar(0.35, 'Montando o cenário do menu...'); await frame();
    initMeta(); this.menu = new MenuScene({ char: SAVE.char, outfit: SAVE.outfit, chute: SAVE.chute, pack: SAVE.pack, wskin: SAVE.wskin });
    this.hud = new Hud(); this.hudEditor = new HudEditor(this);
    this.ui = new UI(this); this.online = new OnlineUI(this);
    this.bindGlobal();
    this.resize();
    bar(0.7, 'Compilando shaders...'); await frame();
    try { r.compile(this.menu.scene, this.menu.camera); } catch (e) { /* ok */ }
    bar(1, 'Pronto'); await sleep(250);
    this.last = performance.now(); requestAnimationFrame((t) => this.loop(t));
    await this.ui.go('menu', { quick: false, noStack: true });
  },

  fatal(msg) { $('boottxt').textContent = msg; $('boottxt').style.color = '#ff8a7a'; },

  detectQuality() {
    let sw = false; try { const gl = this.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); if (ext) sw = /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)); } catch (e) { /* ok */ }
    if (sw) return 'low';
    const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
    if (!Input.touch) return 'high';
    if (mem >= 6 && cores >= 8) return 'medium';
    return mem >= 3 && cores >= 6 ? 'medium' : 'low';
  },
  qualityKey() { const q = SAVE.settings.quality; return q === 'auto' || !QUALITY[q] ? this.autoQ : q; },

  applyQuality() {
    const B = QUALITY[this.qualityKey()], G = SAVE.settings.gfx || {}, Q = (this.Q = { ...B });
    Q.shadows = G.shadows === 'off' ? 0 : G.shadows === 'on' ? Math.max(B.shadows, 1024) : B.shadows; Q.scale = B.scale * (G.res || 1); Q.fog = B.fog * (G.view || 1); Q.rain = Math.round(B.rain * (G.parts || 1));
    if (this.fx) this.fx.density = G.parts || 1;
    Q.detail = G.detail === 'off' ? 0 : G.detail === 'on' ? Math.max(1, B.detail) : B.detail;
    if (this.world) { this.world.setQuality(Q); this.sky.setShadows(Q.shadows); for (const c of this.sky.clouds) c.visible = !!Q.clouds; }
    this.menu.sky.setShadows(0); this.dyn = 1; this.slow = 0; this.shadowTick = 0; if (this.renderer) this.renderer.shadowMap.needsUpdate = true; this.resize();
  },

  // Qualidade baixa/média: o mapa de sombras é redesenhado quadro sim, quadro não (metade do custo, diferença imperceptível)
  shadowRate() {
    const S = this.renderer.shadowMap, half = this.Q.detail < 2;
    S.autoUpdate = !half; if (half && (this.shadowTick = (this.shadowTick + 1) & 1)) S.needsUpdate = true;
  },

  resize() {
    if (!this.renderer) return; const w = innerWidth, h = innerHeight, Q = this.Q;
    const pr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, Q.cap) * Q.scale * this.dyn);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.pr = pr;
    const a = w / h; this.menu.camera.aspect = a; this.menu.camera.updateProjectionMatrix();
    if (this.camera) { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }
    if (this.fx) this.fx.setScale(h * pr);
    this.dirty = true;
  },

  bindGlobal() {
    addEventListener('resize', () => { this.resize(); this.checkPortrait(); });
    addEventListener('orientationchange', () => setTimeout(() => { this.resize(); this.checkPortrait(); }, 250));
    const unlock = () => { Audio.unlock(); if (!this.audioReady) { this.audioReady = true; if (this.mode === 'menu') Audio.music(true); } };
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.autoPause(); });
    addEventListener('blur', () => this.autoPause());
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) this.autoPause(); });
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && !Input.active) { if (this.ui.settingsOver) this.ui.closeSettingsOver(); else if (this.ui.cur === 'custom' || this.ui.cur === 'shop' || this.ui.cur === 'profile' || this.ui.cur === 'settings') this.ui.back(); else if (this.ui.cur === 'online') { this.online.leaveScreen(); this.ui.back(); } } });
    // botões da partida
    $('map-close').addEventListener('click', () => this.hud.closeOverlays());
    $('bag-close').addEventListener('click', () => this.hud.closeOverlays());
    $('p-resume').addEventListener('click', () => { Audio.play('click'); this.hud.closeOverlays(); });
    $('p-settings').addEventListener('click', () => { Audio.play('click'); this.ui.openSettingsOver(); });
    $('p-quit').addEventListener('click', async () => { Audio.play('click'); { const mm = this.match; if (await this.ui.confirm(mm && mm.mode.revive ? 'Voltar ao menu?' : 'Sair da partida?', mm ? mm.logic.quitText() : '')) this.toMenu(); } });
    $('chat-close').addEventListener('click', () => this.hud.closeOverlays());
    // ponte com o app Android (botão Voltar e pausa ao sair do app)
    window.__back = () => {
      if (this.ui.settingsOver) { this.ui.closeSettingsOver(); return true; }
      if ($('confirm').classList.contains('show')) { this.ui.confirmClose(false); return true; }
      if (this.mode === 'game' && this.match) { if (this.hud.overlay) this.hud.closeOverlays(); else if (!this.match.over) this.hud.toggle('pause'); return true; }
      if (this.mode === 'loading' || this.starting) return true;
      if (this.ui.cur === 'result') { this.toMenu(); return true; }
      if (this.ui.cur === 'online') this.online.leaveScreen();
      if (['custom', 'shop', 'profile', 'settings', 'online', 'vault', 'pass', 'events', 'gifts'].includes(this.ui.cur)) { this.ui.back(); return true; }
      return false;
    };
    window.__appPause = () => this.autoPause();
    Input.onMode = (k) => { if (this.mode === 'game') this.ui.toast(k ? 'Teclado e mouse ativados' : 'Controles de toque ativados'); };
    if (TEST) { window.__app = this; this.Input = Input; }
  },

  checkPortrait() { if (innerHeight > innerWidth && this.mode === 'game' && this.match && !this.match.over && !this.hud.overlay) this.hud.toggle('pause'); },
  autoPause() { if (this.mode === 'game' && this.match && !this.match.over && !this.hud.overlay && !TEST) this.hud.toggle('pause'); },

  setMode(m) {
    this.mode = m;
    if (m === 'menu') {
      Input.active = false; Input.enabled = false; Input.reset(); try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { /* ok */ }
      if (this.hud) this.hud.closeOverlays(true);
      if (this.audioReady) Audio.music(true);
    }
  },

  // ---------- partida ----------
  async initGame(progress) {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.3, 3000); this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.sky = new Sky(this.scene, this.renderer); this.sky.addClouds(18, 2600);
    this.world = new World(this.scene); await this.world.build((p, t) => progress(p * 0.8, t));
    this.fx = new FX(this.scene); this.fx.cam = this.camera;
    this.cabin = new THREE.PointLight(0xfff0d8, 0, 16, 1.6); this.scene.add(this.cabin); // luz interna do avião (sempre presente = sem recompilar shaders)
    progress(0.8, 'Preparando sistemas de jogo'); await frame();
    this.loot = new LootManager(this.scene, this.world); this.zone = new Zone(this.scene, this.world);
    this.applyQuality();
  },

  // tela cheia + paisagem (precisa estar dentro do toque do usuário)
  fullscreen() {
    try { const el = document.documentElement; if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* ok */ }
  },

  async startMatch() {
    if (this.starting) return; this.starting = true;
    try {
      this.fullscreen();
      Audio.unlock(); Audio.music(false);
      const t0 = performance.now();
      this.mode = 'loading'; Input.active = false; Input.enabled = false; Input.reset();
      await this.ui.go('loading'); this.ui.tip(); this.ui.loading(0.02, 'Preparando...');
      const first = !this.world;
      if (first) await this.initGame((p, t) => this.ui.loading(p, t));
      this.ui.loading(0.84, 'Reiniciando a ilha'); await frame();
      if (this.match) { this.match.dispose(); this.match = null; }
      const md = MODES[SAVE.mode] || MODES.br, bots = md.id === 'br' ? Math.max(1, (SAVE.matchSize || 10) - 1) : md.bots || 0;
      const m = new Match(this, bots, md.id); this.hud.attach(m); m.start(); this.match = m;
      this.ui.loading(0.93, 'Compilando shaders'); await frame();
      this.resize(); m.update(0.016); this.updateFog(1);
      await this.warmUp();
      this.ui.loading(1, 'Pronto!'); await sleep(Math.max(250, 1100 - (performance.now() - t0)));
      this.mode = 'game'; this.grace = 6; this.fpsAcc = this.fpsN = 0;
      await this.ui.go('game');
      Input.reset(); Input.active = true; Input.enabled = true;
    } catch (err) {
      console.error(err); this.ui.toast('Erro ao iniciar a partida'); this.mode = 'menu'; await this.ui.go('menu');
    } finally { this.starting = false; }
  },

  // compila os shaders sem travar a tela (quando o aparelho permite) e desenha o primeiro quadro ainda no carregamento
  async warmUp() {
    const r = this.renderer;
    try { await Promise.race([r.compileAsync(this.scene, this.camera), sleep(6000)]); } catch (e) { /* ok */ }
    try { r.shadowMap.needsUpdate = true; r.render(this.scene, this.camera); } catch (e) { /* ok */ }
  },

  // ---------- partida online ----------
  // o servidor avisou que vai começar: carrega o mapa e responde "pronto"
  prepareOnline() {
    if (this.preparing) return this.preparing;
    this.preparing = (async () => {
      this.mode = 'loading'; Input.active = false; Input.enabled = false; Input.reset(); Audio.music(false);
      await this.ui.go('loading', { noStack: true }); this.ui.tip(); this.ui.loading(0.02, 'Entrando na partida online...');
      if (!this.world) await this.initGame((p, t) => this.ui.loading(p, t));
      if (this.match) { this.match.dispose(); this.match = null; this.hud.attach(null); }
      this.ui.loading(0.9, 'Esperando os outros jogadores');
    })().finally(() => { this.preparing = null; });
    return this.preparing;
  },

  async startOnline(msg, net) {
    await this.prepareOnline();
    const m = new OnlineMatch(this, msg, net); this.hud.attach(m); m.start(); this.match = m;
    this.resize(); m.postUpdate(0.016); this.updateFog(1);
    await this.warmUp();
    this.mode = 'game'; this.grace = 6; this.fpsAcc = this.fpsN = 0;
    await this.ui.go('game', { noStack: true, quick: true });
    Input.reset(); Input.active = true; Input.enabled = true;
    return m;
  },

  // sai da tela de resultado / da partida online e volta para a sala
  async backToLobby() {
    await this.ui.go('online', { noStack: true }); this.ui.stack = ['menu'];
    if (this.match) { this.match.dispose(); this.match = null; this.hud.attach(null); }
  },

  onMatchEnd(res) { Input.enabled = false; Input.reset(); this.ui.result(res); this.ui.go('result', { noStack: true }); try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { /* ok */ } },

  async toMenu() {
    if (this.match && this.match.online) this.online.abandon();
    await this.ui.go('menu', { noStack: true });
    if (this.match) { this.match.dispose(); this.match = null; this.hud.attach(null); }
  },

  // ---------- por quadro ----------
  updateFog(dt) {
    if (!this.scene) return; const m = this.match, F = this.scene.fog, st = m ? m.player.state : 'ground', air = st === 'plane' || st === 'fall' || st === 'chute';
    const war = !!(m && m.war && m.war.arena), big = war || !!(m && m.dragon && m.dragon.farView); // como dragão gigante, precisa enxergar longe
    const fk = m && m.wx ? m.wx.fogK : 1, tn = big ? 800 * Math.max(0.6, fk) : (air ? 350 : 60) * Math.max(0.4, fk), tf = big ? 2500 * Math.max(0.6, fk) : air ? Math.max(this.Q.fog * fk, 2300 * Math.max(fk, 0.45)) : this.Q.fog * fk, k = Math.min(1, dt * (big ? 3 : 1.6));
    F.near += (tn - F.near) * k; F.far += (tf - F.far) * k; this.camera.far = Math.max(F.far + 250, 900); this.camera.updateProjectionMatrix();
  },

  handleInput() {
    const m = this.match, h = this.hud, ui = this.ui;
    if (Input.pressed('pause')) { if (ui.settingsOver) ui.closeSettingsOver(); else if (h.overlay) h.closeOverlays(); else if (!m.over) h.toggle('pause'); }
    if (m.over || ui.settingsOver) return;
    if (Input.pressed('map')) h.toggle('map');
    if (Input.pressed('chat') && m.online) h.toggle('chat');
    if (Input.pressed('bag') && m.player.alive && m.player.state !== 'plane') h.toggle('bag');
  },

  cabinLight() {
    const m = this.match; if (!this.cabin) return;
    if (m && m.planeActive && m.player.state === 'plane') { m.plane.mesh.updateMatrixWorld(); this.cabin.position.set(0, 2.3, 0.4); m.plane.mesh.localToWorld(this.cabin.position); this.cabin.intensity = 22; } else this.cabin.intensity = 0;
  },

  // Resolução dinâmica: só mexe se o jogador ligar nas configurações. Por padrão a nitidez nunca muda sozinha.
  adaptive(dt) {
    if ((SAVE.settings.gfx || {}).dynRes !== 'auto') return;
    this.fpsAcc += dt; this.fpsN++; if (this.fpsAcc < 3) return;
    const fps = this.fpsN / this.fpsAcc; this.fpsAcc = this.fpsN = 0;
    if (this.grace > 0) { this.grace -= 3; return; }
    // limites relativos ao teto de FPS escolhido: baixa só com travamento de verdade e volta assim que folgar
    const cap = SAVE.settings.gfx.fps || 60, old = this.dyn;
    this.slow = fps < Math.min(30, cap * 0.7) ? (this.slow || 0) + 1 : 0;
    if (this.slow >= 2) { this.dyn = Math.max(0.7, this.dyn - 0.1); this.slow = 0; }
    else if (fps > Math.min(42, cap * 0.85) && this.dyn < 1) this.dyn = Math.min(1, this.dyn + 0.1);
    if (old !== this.dyn) this.resize();
  },

  loop(t) {
    requestAnimationFrame((x) => this.loop(x));
    const cap = (SAVE.settings.gfx && SAVE.settings.gfx.fps) || 0; if (cap && t - this.last < 1000 / cap - 3) return; // limite de FPS: o tempo acumula até o próximo quadro
    const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t; if (dt <= 0) return;
    const r = this.renderer;
    if (this.mode === 'menu' || (this.mode === 'boot')) { Input.clearPressed(); this.menu.update(dt); r.render(this.menu.scene, this.menu.camera); return; }
    if (this.mode === 'game' && this.match) {
      const m = this.match;
      if (Input.active) this.handleInput();
      m.update(dt); this.cabinLight(); this.updateFog(dt);
      if (!m.paused && !m.over) this.adaptive(dt);
      if (!m.paused || this.dirty || m.online) { this.shadowRate(); r.render(this.scene, this.camera); this.dirty = false; } // em pausa o último quadro permanece na tela (economiza bateria)
    }
  },
};

app.boot().catch((e) => { console.error(e); const t = document.getElementById('boottxt'); if (t) { t.textContent = 'Erro ao iniciar: ' + (e && e.message ? e.message : e); t.style.color = '#ff8a7a'; } });
