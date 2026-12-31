// Segredo da costa: o dragão de três cabeças. Quem chega ao local secreto tem uma chance mínima de despertá-lo:
// ele surge do mar, vira energia, entra no jogador, e o jogador passa a ser o monstro. Só nos modos offline.
// Ele é maior que a maior montanha do mapa (149 m): de pé, as cabeças passam dos 195 m.
import * as THREE from 'three';
import { DragonModel } from './dragon.js';
import { rayActors } from './combat.js';
import { textures } from './textures.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { SAVE } from './storage.js';
import { MAP } from './config.js';
import { WAR, STORM, WAVE, DRAGON_K, AREA_K, SPOT, ATK } from './war/layout.js';
import { clamp, TAU } from './util.js';

export const DRAGON = { name: 'Dragão de Três Cabeças', ...SPOT, scale: 62, walk: 38, run: 74, fly: 105, ceil: 170 };
const S = DRAGON.scale, FIRE_MAX = ATK.breath.max, CD = ATK.cd, DUR = ATK.dur;
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a) => (Math.random() - 0.5) * a;
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3();

// ---------- chamas, energia, poeira e água ----------
const MAXP = 700, FIRE = 0, ENERGY = 1, DUST = 2, FOAM = 3;
const RAMPS = [
  [[0, 1, 0.95, 0.7], [0.18, 1, 0.72, 0.12], [0.5, 1, 0.33, 0.02], [0.8, 0.6, 0.07, 0.02], [1, 0.12, 0.03, 0.02]], // fogo
  [[0, 0.9, 1, 0.95], [0.3, 0.3, 1, 0.75], [0.65, 0.55, 0.2, 1], [1, 0.2, 0.02, 0.4]], // energia da transformação
  [[0, 0.56, 0.47, 0.32], [0.4, 0.66, 0.58, 0.42], [1, 0.7, 0.66, 0.56]], // poeira
  [[0, 0.95, 0.99, 1], [0.5, 0.82, 0.93, 1], [1, 0.62, 0.8, 0.92]], // água
];
class Sparks {
  constructor(scene) {
    this.scene = scene; const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3); this.size = new Float32Array(MAXP); this.col = new Float32Array(MAXP * 4);
    for (const [n, a, k] of [['position', this.pos, 3], ['aSize', this.size, 1], ['aColor', this.col, 4]]) geo.setAttribute(n, new THREE.BufferAttribute(a, k));
    // mistura "pré-multiplicada": o fogo brilha como luz e ainda cobre o céu claro; poeira e água (alfa negativo) só cobrem
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uMap: { value: textures().glow }, uScale: { value: 600 } },
      vertexShader: 'attribute float aSize; attribute vec4 aColor; varying vec4 vC; uniform float uScale; void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = min(256.0, aSize * uScale / max(0.5, -mv.z)); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec4 vC; uniform sampler2D uMap; void main(){ float a = min(1.0, abs(vC.a) * texture2D(uMap, gl_PointCoord).a * 1.35); gl_FragColor = vec4(vC.rgb * a, a * (vC.a < 0.0 ? 1.0 : 0.62)); }' });
    this.points = new THREE.Points(geo, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 7; scene.add(this.points);
    this.p = Array.from({ length: MAXP }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, ramp: 0, drag: 0, g: 0 })); this.next = 0; this.live = 0;
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, ramp = 0, drag = 0, g = 0) {
    const p = this.p[this.next]; this.next = (this.next + 1) % MAXP;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = life; p.s0 = s0; p.s1 = s1; p.ramp = ramp; p.drag = drag; p.g = g;
  }
  update(dt) {
    let live = 0;
    for (let i = 0; i < MAXP; i++) {
      const p = this.p[i];
      if (p.life <= 0) { this.size[i] = 0; continue; }
      p.life -= dt; live++; const k = 1 - Math.max(0, p.life) / p.max, d = 1 - p.drag * dt;
      p.vx *= d; p.vy = p.vy * d + p.g * dt; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z; this.size[i] = p.s0 + (p.s1 - p.s0) * k;
      const R = RAMPS[p.ramp]; let j = 1; while (j < R.length - 1 && k > R[j][0]) j++; const a = R[j - 1], b = R[j], u = clamp((k - a[0]) / (b[0] - a[0]), 0, 1);
      this.col[i * 4] = a[1] + (b[1] - a[1]) * u; this.col[i * 4 + 1] = a[2] + (b[2] - a[2]) * u; this.col[i * 4 + 2] = a[3] + (b[3] - a[3]) * u;
      const al = Math.min(1, (1 - k) * 1.6); this.col[i * 4 + 3] = p.ramp >= DUST ? -al * 0.6 : al;
    }
    if (live || this.live) for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true;
    this.live = live; this.points.visible = live > 0;
  }
  dispose() { this.scene.remove(this.points); this.points.geometry.dispose(); this.mat.dispose(); }
}

// sombra macia que acompanha o relevo: sem ela o gigante parece flutuar
const SR = 6, SN = 32;
function shadowDisc() {
  const g = new THREE.BufferGeometry(), n = 1 + SR * SN, col = new Float32Array(n * 4), idx = [];
  for (let i = 0; i < n; i++) { const ring = i ? Math.floor((i - 1) / SN) + 1 : 0; col[i * 4 + 3] = 0.42 * (1 - Math.pow(ring / SR, 2)); }
  for (let s = 0; s < SN; s++) { const t = (s + 1) % SN; idx.push(0, 1 + t, 1 + s); for (let r = 0; r < SR - 1; r++) { const a = 1 + r * SN, b = a + SN; idx.push(a + s, a + t, b + s, a + t, b + t, b + s); } }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  m.frustumCulled = false; m.visible = false; m.renderOrder = 2; return m;
}

export class DragonMode {
  constructor(match) {
    this.m = match; this.war = null; this.owner = null; this.remote = false; this.netAim = null; this.brain = null; this.view = null; this.holding = false; this.state = 'sleep'; this.armed = true; this.t = 0; this.sparks = new Sparks(match.scene);
    this.model = new DragonModel(); const r = this.model.root; match.scene.add(r);
    r.position.set(0, -900, 0); r.scale.setScalar(S); this.warm = true; // visível e escondido sob o mapa só para o primeiro desenho (compila os shaders)
    this.pos = new THREE.Vector3(); this.yaw = 0; this.speed = 0; this.vel = new THREE.Vector3(); this.turnRate = 0; this.vy = 0; this.air = false; this.stamina = 1;
    this.act = null; this.at = 0; this.hitDone = false; this.cd = { bite: 0, tail: 0, roar: 0 }; this.heat = FIRE_MAX; this.hot = false; this.firing = 0; this.fireTick = 0; this.aim = new THREE.Vector3(); this.stepSnd = 0; this.roarIdle = 14;
    this.rings = [0, 1, 2].map(() => { const o = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })); o.visible = false; o.renderOrder = 6; match.scene.add(o); return { o, t: 0, dur: 1, R: 1 }; });
    this.shadow = shadowDisc(); match.scene.add(this.shadow);
    this.bar = document.getElementById('bossbar'); this.btn = {}; for (const k of ['dFire', 'dBite', 'dTail', 'dRoar', 'dFly', 'dStorm', 'dWave']) this.btn[k] = document.querySelector(`#hud [data-act="${k}"]`);
    // marcadores de inimigos: lá de cima uma pessoa vira um pontinho
    this.marks = document.createElement('div'); this.marks.id = 'dmarks'; this.markList = Array.from({ length: 12 }, () => { const e = document.createElement('i'); e.appendChild(document.createElement('b')); e.hidden = true; this.marks.appendChild(e); return e; });
    if (match.hud.root) match.hud.root.appendChild(this.marks);
  }

  // quem é o dragão: o jogador (easter egg) ou o boneco do treino do evento
  get p() { return this.owner || this.m.player; }
  get local() { return !this.owner || this.owner.isPlayer; }
  get inWar() { const w = this.war; return !!(w && w.active && w.phase !== 'transform'); }
  get ownsCamera() { const s = this.state; if (!this.local) return this.remote && (s === 'rise' || s === 'merge' || s === 'grow'); // online: os outros assistem ao surgimento
    return s === 'rise' || s === 'merge' || s === 'grow' || s === 'on' || (s === 'dead' && !this.m.spectate); }
  // lá de cima se enxerga longe: a neblina recua enquanto a câmera é do dragão
  get farView() { return this.ownsCamera; }
  // chão sob o corpo (média de uma área larga, para não tremer em cada barranco)
  height(x, z) { const W = this.m.world, d = 40; return Math.max((W.height(x, z) * 2 + W.height(x + d, z) + W.height(x - d, z) + W.height(x, z + d) + W.height(x, z - d)) / 6, -5); }

  // ---------- o segredo ----------
  watch() {
    if (this.m.online) return; // online: quem sorteia é o servidor
    const p = this.m.player; if (!p.alive || p.state === 'plane') return;
    const d = Math.hypot(p.pos.x - DRAGON.x, p.pos.z - DRAGON.z);
    if (d > DRAGON.radius + 50) this.armed = true;
    else if (d < DRAGON.radius && this.armed && (p.state === 'ground' || p.state === 'vehicle')) {
      this.armed = false; // um sorteio por visita
      const sure = !!(SAVE.codes.ADM && SAVE.settings.bossTest);
      if (sure || Math.random() < DRAGON.chance) this.start();
    }
  }

  // ---------- transformação ----------
  start() {
    if (this.state !== 'sleep') return;
    const m = this.m, p = this.p; if (p.vehicle) m.leaveVehicle(p);
    if (this.war) this.war.hold(); // no Battle Royale e no Esquadrão isto abre a Guerra do Dragão
    p.morph = true; p.cancelUse(); p.emote = null; p.reloadT = 0; p.slideT = 0; p.setStance('stand'); p.vel.set(0, 0, 0); p.speed = 0; Input.clearPressed();
    if (this.local) { m.pc.scoped = false; m.pc.prompt = null; m.hud.root.dataset.dragon = '1'; }
    m.hud.toggleEmotes(false); m.hud.root.dataset.cine = '1';
    const l = Math.hypot(DRAGON.x, DRAGON.z) || 1, ux = DRAGON.x / l, uz = DRAGON.z / l; // o mar fica para fora da ilha
    const x = p.pos.x + ux * 390, z = p.pos.z + uz * 390; // bem longe da praia: ele é enorme
    this.sea = new THREE.Vector3(x, -5, z); this.seaYaw = Math.atan2(x - p.pos.x, z - p.pos.z); // de frente para o jogador
    this.home = p.pos.clone(); this.endYaw = Math.atan2(ux, uz); // no fim, de frente para a ilha
    this.camFrom = this.clearView(); this.look = null; this.roared = false;
    this.state = 'rise'; this.t = 0; this.warm = false; const r = this.model.root; r.visible = true; r.scale.setScalar(S); r.position.set(x, -230, z); r.rotation.y = this.seaYaw;
    p.yaw = Math.atan2(-(x - p.pos.x), -(z - p.pos.z));
    m.hud.banner('O DRAGÃO DESPERTOU', 'Algo maior que uma montanha sobe do mar…', 3200); this.sound('roar', 1);
  }

  // câmera do surgimento: atrás e ao lado do jogador, alta o bastante para o morro não esconder o mar
  clearView() {
    const W = this.m.world, h = this.home, s = this.sea, l = Math.hypot(s.x - h.x, s.z - h.z) || 1, ux = (s.x - h.x) / l, uz = (s.z - h.z) / l;
    const x = h.x - ux * 30 - uz * 16, z = h.z - uz * 30 + ux * 16; let y = Math.max(h.y + 14, W.height(x, z) + 6);
    const hidden = () => { for (let i = 1; i < 16; i++) { const k = i / 16; if (W.height(x + (s.x - x) * k, z + (s.z - z) * k) > y + (60 - y) * k - 2) return true; } return false; };
    for (let n = 0; n < 14 && hidden(); n++) y += 4;
    return new THREE.Vector3(x, y, z);
  }

  glow(k) { this.model.mat.emissive.setRGB(k * 0.2, k * 0.09, k * 0.3); }

  // nuvem de poeira (ou água, se for no mar) num ponto do chão
  cloud(x, z, n, spread, size, up) {
    const h = this.m.world.height(x, z), wet = h < 0, y = Math.max(h, 0);
    for (let i = 0; i < n; i++) this.sparks.emit(x + rnd(spread), y + Math.random() * size * 0.3, z + rnd(spread), rnd(spread), Math.random() * up, rnd(spread), 0.9 + Math.random() * 0.9, size * 0.5, size * 1.6, wet ? FOAM : DUST, 1.3, wet ? -up : -4);
  }

  cine(dt) {
    const m = this.m, p = this.p, r = this.model.root, t = (this.t += dt); this.sparks.mat.uniforms.uScale.value = m.fx.mat.uniforms.uScale.value;
    p.pos.copy(this.home); p.vel.set(0, 0, 0);
    if (this.state === 'rise') {
      const k = ease(t / 3.2); r.position.y = -230 + 225 * k;
      this.shake(0.55);
      // o mar se abre
      if (t < 3.4) for (let i = 0; i < 5; i++) { const a = Math.random() * TAU, d = 40 + Math.random() * 130; this.sparks.emit(this.sea.x + Math.cos(a) * d, 1, this.sea.z + Math.sin(a) * d, Math.cos(a) * 30, 35 + Math.random() * 75, Math.sin(a) * 30, 1.6, 14, 34, FOAM, 0.3, -70); }
      this.pose(dt, { act: t > 1.6 ? 'roar' : null, at: t - 1.6 });
      if (t > 2.2 && !this.roared) { this.roared = true; this.sound('roar', 1); this.ring(this.sea.x, 1.5, this.sea.z, 420, 1.6); this.shake(1.2); }
      if (t >= 4.2) { this.state = 'merge'; this.t = 0; this.sound('morph', 1); m.hud.banner('TRANSFORMAÇÃO', 'O poder do dragão está entrando em você', 2600); }
    } else if (this.state === 'merge') {
      const u = clamp(t / 2.4, 0, 1), k = u * u, target = _a.set(this.home.x, this.home.y + 3, this.home.z);
      r.position.lerpVectors(this.sea, target, k); r.position.y += Math.sin(u * Math.PI) * 130; r.scale.setScalar(S * (1 - 0.98 * ease(u))); r.rotation.y = this.seaYaw + k * 5; this.glow(ease(u * 1.4));
      this.pose(dt, { air: 1, vy: 8 });
      // fluxo de energia do dragão para o jogador
      for (let i = 0; i < 7; i++) { const s = r.scale.x * 5, x = r.position.x + rnd(s), y = r.position.y + Math.random() * s * 0.6, z = r.position.z + rnd(s), T = 0.6; this.sparks.emit(x, y, z, (this.home.x - x) / T, (this.home.y + 3 - y) / T, (this.home.z - z) / T, T, 9 * (1 - u) + 2, 0.8, ENERGY); }
      this.swirl(this.home.x, this.home.y, this.home.z, 1.6 + u * 2, 5, 0.8);
      if (t >= 2.4) { this.state = 'grow'; this.t = 0; p.dragon = true; this.roared = false; this.yaw = this.endYaw; this.pos.copy(this.home); r.visible = true; m.fx.explosion(this.home.x, this.home.y + 2, this.home.z); this.sound('boom', 1); this.shake(1); if (this.local) { m.pc.camYaw = this.endYaw; m.pc.camPitch = -0.22; } }
    } else {
      const u = t / 4; this.pos.copy(this.home); this.pos.y = this.height(this.home.x, this.home.z);
      r.position.copy(this.pos); r.rotation.y = this.yaw; const g = ease(u / 0.7); r.scale.setScalar(S * (0.03 + 0.97 * g + Math.sin(g * Math.PI) * g * 0.08)); this.glow(1 - ease(u));
      this.pose(dt, { act: u > 0.55 ? 'roar' : null, at: t - 2.2 });
      const s = r.scale.x;
      if (u < 0.75) { this.swirl(this.pos.x, this.pos.y, this.pos.z, s * 2.6, 9, s * 0.12); if (u < 0.66) { const a = Math.random() * TAU; this.cloud(this.pos.x + Math.cos(a) * s * 2.4, this.pos.z + Math.sin(a) * s * 2.4, 2, s * 0.3, s * 0.4, s * 0.3); } this.shake(0.45); }
      if (u > 0.68 && !this.roared) { this.roared = true; this.sound('roar', 1); this.ring(this.pos.x, this.pos.y + 3, this.pos.z, 430, 1.5); this.ring(this.pos.x, this.pos.y + 60, this.pos.z, 260, 1.1); this.shake(1.4); this.area(this.pos.x, this.pos.z, 220, 25, 'Rugido do dragão', 45); }
      if (u >= 1.15) this.ready();
    }
  }

  ready() {
    const m = this.m, p = this.p; this.state = 'on'; this.t = 0; p.morph = false; p.hp = 100; p.energy = 100; p.pos.copy(this.pos); p.yaw = this.yaw; p.onGround = true; this.glow(0);
    if (this.remote) return; // online, assistindo: a guerra segue pelo servidor
    delete m.hud.root.dataset.cine; m.hud.setMode('ground'); Input.reset(); this.cd.roar = 4;
    if (this.war && this.war.start()) return; // evento: daqui em diante a guerra manda
    m.hud.banner('VOCÊ É O DRAGÃO', Input.kbm ? 'Mouse: fogo · E: morder · R: cauda · Q: rugir · Espaço: voar' : 'Cuspa fogo, morda, use a cauda, ruja e voe', 4600);
    if (this.bar) { this.bar.classList.add('on'); m.hud.root.dataset.boss = '1'; }
  }

  // ---------- controle ----------
  // o que o jogador está pedindo (mesmo formato que o cérebro do treino devolve)
  readInput(dt) {
    const m = this.m, pc = m.pc, I = Input;
    pc.look(dt); pc.camPitch = clamp(pc.camPitch, -0.95, 0.4);
    const hit = (a, b) => { const x = I.pressed(a), y = b ? I.pressed(b) : false; return x || y; };
    const war = this.inWar, out = { yaw: pc.camYaw, pitch: pc.camPitch, mx: I.mx, my: I.my, sprint: I.sprinting, fire: !!(I.held.fire || I.held.dFire), holdFly: !!(I.keys.Space || I.held.dFly) };
    out.bite = hit('dBite', 'interact'); out.tail = hit('dTail', 'reload');
    const r1 = hit('dRoar', 'heal'), r2 = I.pressed('emote'); out.roar = r1 || r2;
    out.storm = war && hit('dStorm', 'slot0'); out.wave = war && hit('dWave', 'slot1');
    for (const k of ['crouch', 'prone', 'ice', 'throwNade', 'slot0', 'slot1', 'useBandage', 'useMedkit', 'useEnergy', 'vehicle', 'shoulder']) I.pressed(k);
    out.jump = hit('jump', 'dFly');
    return out;
  }
  control(dt) {
    const p = this.p, pc = this.m.pc;
    if (this.remote) { this.follow(dt); return; }
    if (this.state !== 'on') { if (this.local) Input.consumeLook(); return; }
    const inp = this.local ? this.readInput(dt) : this.brain.think(dt);
    this.view = inp; this.holding = inp.holdFly;
    if (inp.bite) this.action('bite');
    if (inp.tail) this.action('tail');
    if (inp.roar) this.action('roar');
    if (inp.storm) { if (this.war.cd.storm > 0) this.m.hud.toast('Tempestade recarregando'); else { this.findAim(); this.war.castStorm(this.aim.x, this.aim.z); } }
    if (inp.wave) { if (this.war.cd.wave > 0) this.m.hud.toast('Onda recarregando'); else this.war.castWave(inp.yaw); }
    if (inp.jump && !this.air && !this.act && this.stamina > 0.25) { this.action('jump'); }

    const wantFire = inp.fire && !this.hot && this.act !== 'tail' && this.act !== 'roar' && this.act !== 'bite';
    this.firing += ((wantFire ? 1 : 0) - this.firing) * Math.min(1, dt * 7); this.breathing = wantFire;

    // direção e velocidade
    const fx = -Math.sin(inp.yaw), fz = -Math.cos(inp.yaw), rx = Math.cos(inp.yaw), rz = -Math.sin(inp.yaw);
    const mag = Math.min(1, Math.hypot(inp.mx, inp.my)), dx = fx * inp.my + rx * inp.mx, dz = fz * inp.my + rz * inp.mx;
    const running = mag > 0.1 && inp.sprint && inp.my > 0.2 && !wantFire;
    let sp = mag < 0.08 ? 0 : (running ? DRAGON.run : DRAGON.walk * Math.max(0.45, mag));
    if (this.air) sp = mag < 0.08 ? 14 : DRAGON.fly * Math.max(0.5, mag);
    if (wantFire) sp *= 0.6; if (this.act === 'bite') sp *= 0.5; if (this.act === 'tail') sp *= 0.3; if (this.act === 'roar' || this.act === 'land') sp = 0;
    const want = wantFire ? inp.yaw : mag >= 0.08 ? Math.atan2(-dx, -dz) : null, prevYaw = this.yaw;
    if (want != null) { const d = angle(want - this.yaw), rate = (this.air ? 1.8 : 1.4) * dt; this.yaw += clamp(d, -rate, rate); }
    this.turnRate += (angle(this.yaw - prevYaw) / Math.max(dt, 1e-3) - this.turnRate) * Math.min(1, dt * 6);
    // mirando, pode andar de lado; senão vai para onde o corpo aponta
    let tx = 0, tz = 0;
    if (sp > 0) {
      if (wantFire && mag >= 0.08) { const l = Math.hypot(dx, dz) || 1; tx = (dx / l) * sp; tz = (dz / l) * sp; }
      else { const align = want == null ? 1 : Math.max(0.2, Math.cos(angle(want - this.yaw))); tx = -Math.sin(this.yaw) * sp * align; tz = -Math.cos(this.yaw) * sp * align; }
    }
    const acc = Math.min(1, dt * (this.air ? 2 : 3)); this.vel.x += (tx - this.vel.x) * acc; this.vel.z += (tz - this.vel.z) * acc;
    if (this.act === 'bite' && this.at > 0.4 && this.at < 0.65) { this.pos.x -= Math.sin(this.yaw) * 60 * dt; this.pos.z -= Math.cos(this.yaw) * 60 * dt; } // bote
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const R = Math.hypot(this.pos.x, this.pos.z), lim = this.inWar ? WAR.LIMIT : MAP.playR - 20; if (R > lim) { this.pos.x *= lim / R; this.pos.z *= lim / R; }
    this.speed = Math.hypot(this.vel.x, this.vel.z);

    // altura: chão, pulo e voo
    const h = this.height(this.pos.x, this.pos.z), holding = this.holding;
    if (this.air) {
      const alt = this.pos.y - h;
      if (holding && this.stamina > 0) { this.stamina = Math.max(0, this.stamina - dt / 11); this.vy += ((alt < DRAGON.ceil ? 45 : 0) - this.vy) * Math.min(1, dt * 2.5); }
      else this.vy = Math.max(this.vy - 40 * dt, -55);
      this.pos.y += this.vy * dt;
      if (this.pos.y <= h && this.vy <= 0) this.land(h);
      this.flapT = (this.flapT || 0) - dt; if (this.air && this.flapT <= 0) { this.flapT = this.vy > 8 ? 1.8 : 2.5; this.sound('flap', 1); }
    } else {
      this.stamina = Math.min(1, this.stamina + dt / 5); this.pos.y += (h - this.pos.y) * Math.min(1, dt * 4);
    }
    p.pos.copy(this.pos); p.yaw = this.yaw; p.pitch = 0; p.vel.set(this.vel.x, 0, this.vel.z); p.speed = this.speed; p.onGround = !this.air;
  }

  // online: o dragão de outro jogador só acompanha o que o servidor repassa
  puppet(actor) { this.owner = actor; this.remote = true; this.netAim = null; }
  follow(dt) {
    const p = this.p, n = p.net; if (this.state !== 'on' || !n) return;
    const age = Math.min(performance.now() / 1000 - n.at, 0.25), k = 1 - Math.exp(-dt * 10);
    const tx = n.x + n.vx * age, ty = n.y, tz = n.z + n.vz * age;
    if (Math.hypot(tx - this.pos.x, tz - this.pos.z) > 40) this.pos.set(tx, ty, tz); else { this.pos.x += (tx - this.pos.x) * k; this.pos.y += (ty - this.pos.y) * k; this.pos.z += (tz - this.pos.z) * k; }
    const prev = this.yaw; this.yaw += angle(n.yaw - this.yaw) * k;
    this.turnRate += (angle(this.yaw - prev) / Math.max(dt, 1e-3) - this.turnRate) * Math.min(1, dt * 6);
    this.vel.set(n.vx, 0, n.vz); this.speed = age < 0.24 ? Math.hypot(n.vx, n.vz) : 0;
    this.air = !!(n.fl & 32); this.vy = this.air ? n.vy : 0;
    const fire = !!(n.fl & 1) && !!this.netAim; this.breathing = fire && !this.hot; this.firing += ((this.breathing ? 1 : 0) - this.firing) * Math.min(1, dt * 7);
    if (this.netAim) this.aim.lerp(this.netAim, Math.min(1, dt * 12));
    p.pos.copy(this.pos); p.yaw = this.yaw; p.speed = this.speed; p.vel.copy(this.vel); p.onGround = !this.air;
  }

  // pula a cena: já é o dragão (quem está atrasado ou voltou para a partida)
  become() {
    const p = this.p; this.state = 'on'; this.warm = false; this.t = 0; this.act = null; p.dragon = true; p.morph = false; this.glow(0);
    const r = this.model.root; r.visible = true; r.scale.setScalar(S);
    if (this.local) { const d = this.m.hud.root.dataset; d.dragon = '1'; delete d.cine; this.m.hud.setMode('ground'); Input.reset(); }
  }
  remoteAct(name) {
    if (name === 'land') { this.land(this.height(this.pos.x, this.pos.z)); return; }
    this.act = name; this.at = 0; this.hitDone = false; this.sound(name === 'bite' ? 'bite' : name === 'roar' ? 'roar' : 'flap', 1);
  }

  action(name) {
    if (name !== 'jump' && (this.act === 'roar' || this.act === 'tail' || (this.air && name === 'tail'))) return false;
    if (CD[name] && (this.cd[name] > 0 || (this.act && this.act !== 'land'))) return false;
    this.act = name; this.at = 0; this.hitDone = false; if (CD[name]) this.cd[name] = CD[name];
    if (name === 'bite') this.sound('bite', 1); else if (name === 'tail') this.sound('flap', 1); else if (name === 'roar') this.sound('roar', 1);
    return true;
  }
  land(h) {
    this.air = false; this.pos.y = h; this.vy = 0; this.act = 'land'; this.at = 0;
    const m = this.m; this.ring(this.pos.x, h + 3, this.pos.z, 280 * this.wr('land'), 1.1); this.sound('boom', 1); this.shake(1.3);
    for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; this.cloud(this.pos.x + Math.cos(a) * 75, this.pos.z + Math.sin(a) * 75, 3, 30, 28, 30); }
    if (m.ice) m.ice.explode(this.pos.x, h + 2, this.pos.z, 150, 600);
    this.area(this.pos.x, this.pos.z, 170 * this.wr('land'), 85, 'Pisão do dragão', 40);
  }

  // ---------- dano ----------
  wr(k) { return this.inWar ? AREA_K[k] : 1; } // alcance dos golpes em área
  enemies(fn) { const p = this.p; for (const a of this.m.actors) if (a.alive && !a.gone && a !== p && a.team !== p.team && (a.state === 'ground' || a.state === 'vehicle' || a.state === 'mount')) fn(a); }
  hurt(a, dmg, name) {
    const m = this.m, p = this.p; if (this.inWar) dmg *= DRAGON_K; // na guerra o golpe é mais fraco: os combatentes têm de ter chance
    const done = a.hurt(m, dmg, p, false, name); if (!done) return 0;
    p.dmgDealt += Math.min(done, dmg); this.sum += done; this.killed = this.killed || !a.alive; return done;
  }
  burstStart() { this.sum = 0; this.killed = false; }
  burstEnd() { if (this.sum > 0 && this.local) this.m.hitMarker({ head: false, kill: this.killed, dmg: this.sum }); }
  push(a, x, z, dist) {
    if (this.m.online) return; // online: o empurrão é do servidor
    if (a.state !== 'ground' || a.isDummy || !a.alive) return;
    const W = this.m.world, dx = a.pos.x - x, dz = a.pos.z - z, l = Math.hypot(dx, dz) || 1, q = { x: a.pos.x + (dx / l) * dist, z: a.pos.z + (dz / l) * dist };
    if (W.height(q.x, q.z) < 0.3) return; // não joga ninguém no mar
    W.col.resolve(q, 0.4, W.height(q.x, q.z), 1.8); a.pos.x = q.x; a.pos.z = q.z; if (a.onGround) a.pos.y = W.height(q.x, q.z);
    if (a.ai) a.ai.react = Math.max(a.ai.react || 0, 1.6);
  }
  area(x, z, radius, dmg, name, knock = 0) {
    this.burstStart();
    this.enemies((a) => { const d = Math.hypot(a.pos.x - x, a.pos.z - z); if (d >= radius || (a.state === 'mount' ? a.pos.y - this.pos.y > 220 : a.pos.y - this.m.world.height(a.pos.x, a.pos.z) > 9)) return; this.hurt(a, dmg * (1 - (d / radius) * 0.4), name); if (knock) this.push(a, x, z, knock * (1 - (d / radius) * 0.6)); });
    this.burstEnd();
  }

  // alvo do fogo: centro da tela, com ajuda de mira para inimigos próximos dele
  findAim() {
    if (this.remote) return this.aim; // a mira vem de quem controla
    const m = this.m, V = this.view || { yaw: this.yaw, pitch: -0.2 }, cp = Math.cos(V.pitch), dir = _f.set(-Math.sin(V.yaw) * cp, Math.sin(V.pitch), -Math.cos(V.yaw) * cp), o = this.local ? this.pivot || this.pos : _b.set(this.pos.x, this.pos.y + 150, this.pos.z);
    let best = null, bc = 1e9; const up = Math.asin(clamp(dir.y, -1, 1));
    this.enemies((a) => {
      const x = a.pos.x - o.x, z = a.pos.z - o.z, flat = Math.hypot(x, z); if (flat > 750 || flat < 20) return;
      const side = Math.abs(angle(Math.atan2(-x, -z) - V.yaw)), tilt = Math.abs(Math.atan2(a.pos.y + 1 - o.y, flat) - up); if (side > 0.14 || tilt > 0.22) return;
      const c = side + tilt * 0.4; if (c < bc) { bc = c; best = a; }
    });
    if (best) return this.aim.set(best.pos.x, best.pos.y + 0.9, best.pos.z);
    const t = Math.min(850, m.world.col.raycast(o.x, o.y, o.z, dir.x, dir.y, dir.z, 850)), h = rayActors(m, this.p, o.x, o.y, o.z, dir.x, dir.y, dir.z, t);
    return this.aim.set(o.x + dir.x * h.t, o.y + dir.y * h.t, o.z + dir.z * h.t);
  }

  breath(dt) {
    if (this.breathing) { this.heat = Math.max(0, this.heat - dt); if (this.heat <= 0) { this.hot = true; this.breathing = false; if (this.local) this.m.hud.toast('Fôlego esgotado'); } }
    else { this.heat = Math.min(FIRE_MAX, this.heat + dt * 1.4); if (this.hot && this.heat > FIRE_MAX * 0.35) this.hot = false; }
    if (!this.breathing || this.firing < 0.45) return;
    const m = this.m, aim = this.aim, low = m.app.Q.shadows === false || m.app.Q.shadows === 0;
    for (const k of ['C', 'L', 'R']) {
      const o = this.model.mouth(k, _a), d = _b.subVectors(aim, o), len = d.length() || 1; d.divideScalar(len);
      const n = low ? 2 : 3, sp = 480, far = this.local ? 1 : 0.42;
      for (let i = 0; i < n; i++) { const off = Math.random() * dt * sp; this.sparks.emit(o.x + d.x * off, o.y + d.y * off, o.z + d.z * off, d.x * sp + rnd(90), d.y * sp + rnd(90), d.z * sp + rnd(90), Math.min(1.7, len / sp + 0.08), (low ? 34 : 24) * far, (low ? 125 : 95) * far, FIRE, 0.1); }
    }
    // chamas onde o fogo bate
    for (let i = 0; i < 2; i++) if (Math.random() < dt * 24) this.sparks.emit(aim.x + rnd(this.local ? 50 : 18), aim.y + (this.local ? 4 : 1), aim.z + rnd(this.local ? 50 : 18), 0, 10 + Math.random() * 18, 0, 0.8 + Math.random() * 0.6, this.local ? 34 : 9, this.local ? 12 : 3, FIRE, 0.5, 8);
    this.fireTick -= dt; if (this.fireTick > 0) return; this.fireTick = 0.15; this.sound('fire', 1);
    const o = this.model.mouth('C', _a), d = _b.subVectors(aim, o), len = d.length() || 1; d.divideScalar(len);
    this.burstStart();
    this.enemies((a) => {
      const x = a.pos.x - o.x, y = a.pos.y + 0.9 - o.y, z = a.pos.z - o.z, along = x * d.x + y * d.y + z * d.z;
      const side = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along));
      if ((along > 0 && along < len + 12 && side < 6 + along * 0.06) || (Math.hypot(a.pos.x - aim.x, a.pos.z - aim.z) < 35 && Math.abs(a.pos.y - aim.y) < 20)) this.hurt(a, this.inWar ? 12 : 18, 'Sopro do dragão');
    });
    this.burstEnd();
    if (m.ice) m.ice.explode(aim.x, aim.y + 1, aim.z, 30, 90);
  }

  strikes() {
    if (this.hitDone || !this.act) return;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), x = this.pos.x, z = this.pos.z, m = this.m;
    if (this.act === 'bite' && this.at >= 0.62) {
      this.hitDone = true; const bx = x + fx * 170, bz = z + fz * 170, h = this.model.mouth('C', _a);
      for (let i = 0; i < 24; i++) this.sparks.emit(h.x, h.y, h.z, rnd(200), rnd(140), rnd(200), 0.45, 18, 3, FIRE, 2);
      this.area(bx, bz, 68, 160, 'Mordida do dragão'); this.cloud(bx, bz, 10, 56, 25, 22); this.shake(0.7); if (m.ice) m.ice.explode(bx, this.pos.y + 2, bz, 55, 500);
    } else if (this.act === 'tail' && this.at >= 0.95) {
      const k = this.wr('tail'); this.hitDone = true; this.ring(x, this.pos.y + 6, z, 380 * k, 0.8);
      for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; this.cloud(x + Math.cos(a) * 270 * k, z + Math.sin(a) * 270 * k, 2, 45, 34, 26); }
      this.area(x, z, 360 * k, 90, 'Cauda do dragão', 45); this.shake(1); this.sound('stomp', 1); if (m.ice) m.ice.explode(x, this.pos.y + 2, z, 280, 500);
    } else if (this.act === 'roar' && this.at >= 0.7) {
      this.hitDone = true; const h = this.model.headPos('C', _a);
      const k = this.wr('roar'); this.ring(x, this.pos.y + 6, z, 480 * k, 1.3); this.ring(h.x, h.y, h.z, 250, 0.9); this.shake(1.3);
      this.area(x, z, 470 * k, 30, 'Rugido do dragão', 55);
    }
  }

  footfalls(steps) {
    if (this.air || this.speed < 4) return;
    const m = this.m;
    for (const i of steps) {
      const f = this.model.foot(i, _a), x = f.x, z = f.z;
      this.cloud(x, z, 7, 22, 16, 14);
      this.area(x, z, 32, 45, 'Pisão do dragão');
      if (m.time - this.stepSnd > 0.3) { this.stepSnd = m.time; this.sound('stomp', 1); this.shake(this.speed > 45 ? 0.45 : 0.3); }
    }
  }

  // ---------- efeitos comuns ----------
  near() { if (this.local || this.state === 'rise' || this.state === 'merge' || this.state === 'grow') return 1; const p = this.m.player; return clamp(1.25 - Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) / 700, 0.12, 1); }
  sound(name, vol) { Audio.play(name, vol * this.near()); }
  shake(k) { const pc = this.m.pc; if (pc) pc.shake = Math.max(pc.shake || 0, this.local ? k : k * this.near() * 0.55); }
  ring(x, y, z, R, dur) { const r = this.rings.find((q) => !q.o.visible) || this.rings[0]; r.t = 0; r.R = R; r.dur = dur; r.o.position.set(x, y, z); r.o.scale.setScalar(1); r.o.visible = true; }
  swirl(x, y, z, rad, n, size) {
    const t = this.m.time;
    for (let i = 0; i < n; i++) { const a = t * 6 + (i / n) * TAU + Math.random() * 0.4, h = Math.random() * rad * 1.3, r = rad * (0.45 + 0.25 * Math.sin(h + t * 3)); this.sparks.emit(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r, -Math.sin(a) * rad * 1.6, rad * 0.5, Math.cos(a) * rad * 1.6, 0.5, size * 1.4 + rad * 0.07, 0.2, ENERGY, 1.5); }
  }

  pose(dt, st) {
    return this.model.animate(dt, { speed: 0, turn: 0, air: 0, vy: 0, act: null, at: 0, fire: 0, ...st });
  }

  // ---------- atualização ----------
  update(dt) {
    const s = this.state;
    if (s === 'sleep') { if (this.warm) { this.warm = false; this.model.root.visible = false; return; } this.watch(); return; }
    const m = this.m, p = this.p, r = this.model.root;
    for (const q of this.rings) if (q.o.visible) { q.t += dt / q.dur; if (q.t >= 1) q.o.visible = false; else { q.o.scale.setScalar(1 + q.t * q.R); q.o.material.opacity = 0.75 * (1 - q.t); } }
    this.sparks.mat.uniforms.uScale.value = m.fx.mat.uniforms.uScale.value;
    if (s === 'rise' || s === 'merge' || s === 'grow') { if (!p.alive) { this.abort(); return; } this.cine(dt); this.sparks.update(dt); if (this.state !== 'rise') this.drawShadow(); return; }
    if (s === 'on' && !p.alive) this.die();
    if (this.state === 'dead') {
      this.t += dt; this.pos.y += (this.height(this.pos.x, this.pos.z) - this.pos.y) * Math.min(1, dt * 1.5); r.position.copy(this.pos);
      this.pose(dt, { dead: this.t }); this.drawShadow();
      if (!this.thud && this.t > 1.6) { this.thud = true; this.shake(1.3); this.sound('boom', 1); for (let i = 0; i < 24; i++) this.cloud(this.pos.x + rnd(260), this.pos.z + rnd(260), 3, 40, 34, 30); }
      this.sparks.update(dt); this.markers(); return;
    }
    // jogando como dragão
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
    if (this.act) {
      this.at += dt;
      if (this.at >= DUR[this.act]) {
        if (this.act === 'jump') { this.air = true; this.vy = 45; this.pos.y += 2; this.sound('flap', 1); this.ring(this.pos.x, this.pos.y + 3, this.pos.z, 180, 0.8); for (let i = 0; i < 14; i++) this.cloud(this.pos.x + rnd(150), this.pos.z + rnd(150), 2, 30, 26, 24); }
        this.act = null;
      }
    }
    r.position.copy(this.pos); r.rotation.y = this.yaw; r.updateMatrixWorld();
    let aimYaw = 0, aimPitch = 0;
    if (this.firing > 0.05) {
      this.findAim(); const hy = this.pos.y + 145, dx = this.aim.x - this.pos.x, dz = this.aim.z - this.pos.z;
      aimYaw = angle(Math.atan2(-dx, -dz) - this.yaw); aimPitch = Math.atan2(this.aim.y - hy, Math.max(70, Math.hypot(dx, dz) - 112));
    }
    const steps = this.pose(dt, { speed: this.speed / S, turn: this.turnRate, air: this.air ? 1 : 0, vy: this.vy, act: this.act, at: this.at, fire: this.firing, aimYaw, aimPitch });
    r.updateMatrixWorld(true);
    this.footfalls(steps); this.strikes(); this.breath(dt);
    this.roarIdle -= dt; if (this.roarIdle <= 0) { this.roarIdle = 18 + Math.random() * 14; this.sound('roar', 0.25); }
    this.sparks.update(dt); this.hud(); this.markers(); this.drawShadow();
  }

  hud() {
    if (!this.local) return;
    const set = (k, v) => { const e = this.btn[k]; if (!e) return; const q = Math.round(v * 40) / 40; if (e._cd !== q) { e._cd = q; e.style.setProperty('--cd', q); } };
    set('dBite', this.cd.bite / CD.bite); set('dTail', this.cd.tail / CD.tail); set('dRoar', this.cd.roar / CD.roar); set('dFire', 1 - this.heat / FIRE_MAX); set('dFly', 1 - this.stamina);
    if (this.btn.dFire) this.btn.dFire.classList.toggle('hot', this.hot);
    if (this.inWar) { set('dStorm', this.war.cd.storm / STORM.cd); set('dWave', this.war.cd.wave / WAVE.cd); return; } // a barra do chefe é da guerra
    if (this.bar) { const hp = Math.ceil(this.m.player.hp); if (this.barHp !== hp) { this.barHp = hp; this.bar.querySelector('i').style.width = clamp(hp, 0, 100) + '%'; this.bar.querySelector('em').textContent = hp + '%'; } }
  }

  // sombra: elipse no sentido do corpo, menor e mais fraca quanto mais alto ele voa
  drawShadow() {
    const s = this.shadow, size = this.model.root.scale.x / S; s.visible = size > 0.08; if (!s.visible) return;
    const W = this.m.world, x = this.model.root.position.x, z = this.model.root.position.z, alt = Math.max(0, this.model.root.position.y - this.height(x, z));
    const k = size * Math.max(0.45, 1 - alt / 320), sn = Math.sin(this.model.root.rotation.y), cs = Math.cos(this.model.root.rotation.y), P = s.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const ring = i ? Math.floor((i - 1) / SN) + 1 : 0, a = i ? (((i - 1) % SN) / SN) * TAU : 0, lx = Math.cos(a) * (ring / SR) * 135 * k, lz = Math.sin(a) * (ring / SR) * 215 * k + 45 * k;
      const px = x + lx * cs + lz * sn, pz = z - lx * sn + lz * cs; P.setXYZ(i, px, Math.max(W.height(px, pz), 0) + 1.2, pz);
    }
    P.needsUpdate = true; s.material.opacity = Math.max(0.35, 1 - alt / 260);
  }

  markers() {
    const m = this.m, cam = m.camera, list = []; if (this.state === 'on' && this.local) this.enemies((a) => { const d = Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z); if (d < 850) list.push([d, a]); });
    list.sort((a, b) => a[0] - b[0]); cam.updateMatrixWorld();
    const W = window.innerWidth, H = window.innerHeight;
    this.markList.forEach((e, i) => {
      const it = list[i]; let show = false;
      if (it) { const v = _v.set(it[1].pos.x, it[1].pos.y + 2, it[1].pos.z).project(cam); if (v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.94) { show = true; e.style.transform = `translate(${Math.round((v.x + 1) * 0.5 * W)}px,${Math.round((1 - v.y) * 0.5 * H)}px)`; const txt = Math.round(it[0]) + ' m'; if (e._t !== txt) { e._t = txt; e.firstChild.textContent = txt; } } }
      if (e.hidden === show) e.hidden = !show;
    });
  }

  die() {
    this.state = 'dead'; this.t = 0; this.act = null; this.air = false; this.breathing = false; this.firing = 0; this.thud = false;
    this.sound('roar', 1); if (!this.inWar) this.hideBar();
  }
  // parado enquanto a partida está congelada
  idle(dt) {
    const r = this.model.root; r.position.copy(this.pos); r.rotation.y = this.yaw; this.pose(dt, {});
    for (const q of this.rings) q.o.visible = false; this.sparks.update(dt); this.drawShadow();
  }
  // coloca o dragão do treino no mapa, comandado pelo cérebro
  deploy(actor, x, y, z, yaw, brain) {
    this.owner = actor; this.brain = brain; this.state = 'on'; this.warm = false; this.t = 0; this.act = null; this.air = false; this.vy = 0; this.vel.set(0, 0, 0);
    this.pos.set(x, y, z); this.yaw = yaw; this.cd = { bite: 1, tail: 2, roar: 6 }; this.roarIdle = 12;
    const r = this.model.root; r.visible = true; r.scale.setScalar(S); r.position.copy(this.pos); r.rotation.y = yaw; this.glow(0);
  }
  abort() { this.state = 'sleep'; this.model.root.visible = false; this.shadow.visible = false; this.clearHud(); }
  hideBar() { if (this.bar) this.bar.classList.remove('on'); if (this.m.hud.root) delete this.m.hud.root.dataset.boss; }
  clearHud() { this.hideBar(); const d = this.m.hud.root && this.m.hud.root.dataset; if (d) { delete d.dragon; delete d.cine; } for (const e of this.markList) e.hidden = true; }

  // o personagem humano durante a transformação (levanta e cresce envolto em energia) e depois escondido
  dressHuman(a) {
    if (a.dragon) { a.root.visible = false; return; }
    if (this.state === 'merge') { const u = ease(this.t / 2.4); a.root.position.y += u * 2.6; a.root.scale.setScalar(1 + u * 0.9); a.char.root.rotation.y += u * u * 9; }
  }

  // ---------- câmera ----------
  camera(dt, pc) {
    const m = this.m, cam = m.camera, W = m.world; let fov = 66;
    const near = this.state === 'on' || this.state === 'dead' ? 3 : 0.6; if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
    if (this.state === 'rise' || this.state === 'merge') {
      // atrás do jogador, olhando o monstro
      const look = this.state === 'rise' ? _b.set(this.home.x, this.home.y + 2, this.home.z).lerp(_v.set(this.sea.x, 130, this.sea.z), ease(this.t / 1.8))
        : _b.copy(this.model.root.position).setY(this.model.root.position.y + this.model.root.scale.x * 1.6).lerp(_v.set(this.home.x, this.home.y + 4, this.home.z), ease(this.t / 2.2));
      cam.position.lerp(this.camFrom, Math.min(1, dt * 3.5)); if (!this.look) this.look = look.clone(); this.look.lerp(look, Math.min(1, dt * 5)); cam.lookAt(this.look);
      fov = 62; this.camEnd = (this.camEnd || new THREE.Vector3()).copy(cam.position);
    } else {
      const grow = this.state === 'grow', dead = this.state === 'dead', run = clamp((this.speed - DRAGON.walk) / 30, 0, 1);
      // enquanto ele cresce, a câmera recua junto
      const f = grow ? clamp(Math.max(this.model.root.scale.x / S, ease(this.t / 1.8)), 0, 1) : 1;
      const yaw = this.local ? pc.camYaw : this.endYaw, pitch = dead ? -0.34 : this.local ? pc.camPitch : -0.22, cp = Math.cos(pitch);
      const war = this.inWar, dist = 14 + ((war ? 330 : 480) + (this.air ? 45 : 0) + run * 28) * f * (SAVE.settings.camDist || 1); // na guerra a câmera chega mais perto e olha a base de cima
      const py = this.pos.y + 4 + (dead ? 80 : war ? 185 : 170) * f;
      this.camY = this.camY == null || grow || Math.abs(this.camY - py) > 90 ? py : this.camY + (py - this.camY) * Math.min(1, dt * 6);
      // câmera "por cima do ombro": o dragão fica à esquerda e a mira livre das cabeças
      const side = dead ? 0 : (war ? 125 : 145) * f;
      this.pivot = (this.pivot || new THREE.Vector3()).set(this.pos.x + Math.cos(yaw) * side, this.camY, this.pos.z - Math.sin(yaw) * side);
      cam.position.set(this.pivot.x + Math.sin(yaw) * cp * dist, this.camY - Math.sin(pitch) * dist, this.pivot.z + Math.cos(yaw) * cp * dist);
      const gh = W.height(cam.position.x, cam.position.z) + 6; if (cam.position.y < gh) cam.position.y = gh;
      cam.rotation.set(pitch, yaw, 0);
      if (grow && this.t < 0.9 && this.camEnd) { // sai da câmera do surgimento sem corte seco
        const u = ease(this.t / 0.9); cam.position.lerpVectors(this.camEnd, _v.copy(cam.position), u); cam.lookAt(_b.copy(this.look).lerp(this.pivot, u));
      }
      fov = 60 + run * 6;
    }
    pc.camDist = 3;
    if (pc.shake > 0) { cam.rotation.x += rnd(0.025) * pc.shake; cam.rotation.y += rnd(0.025) * pc.shake; pc.shake = Math.max(0, pc.shake - dt * 1.6); }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 7); cam.updateProjectionMatrix(); }
  }

  dispose() {
    this.clearHud(); this.marks.remove(); this.model.dispose(); this.sparks.dispose(); this.m.scene.remove(this.shadow); this.shadow.geometry.dispose(); this.shadow.material.dispose();
    for (const r of this.rings) { this.m.scene.remove(r.o); r.o.geometry.dispose(); r.o.material.dispose(); }
    for (const e of Object.values(this.btn)) if (e) { e.style.removeProperty('--cd'); e._cd = null; e.classList.remove('hot'); }
  }
}
