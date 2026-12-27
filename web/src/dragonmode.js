// Segredo da costa: o dragão de três cabeças. Quem chega ao local secreto tem uma chance mínima de despertá-lo:
// ele surge do mar, vira energia, entra no jogador, e o jogador passa a ser o monstro. Só nos modos offline.
import * as THREE from 'three';
import { DragonModel } from './dragon.js';
import { rayActors } from './combat.js';
import { textures } from './textures.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { SAVE } from './storage.js';
import { MAP } from './config.js';
import { clamp, TAU } from './util.js';

export const DRAGON = { name: 'Dragão de Três Cabeças', x: -717, z: 391, radius: 70, chance: 0.001, scale: 0.7, walk: 9, run: 19 };
const S = DRAGON.scale, FIRE_MAX = 5, CD = { bite: 1.1, tail: 4, roar: 10 }, DUR = { bite: 0.95, tail: 1.15, roar: 2.3, jump: 0.28, land: 0.55 };
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const back = (x) => { x = clamp(x, 0, 1) - 1; return 1 + x * x * (2.4 * x + 1.4); }; // cresce, passa um pouco e volta
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3();

// ---------- chamas e energia (partículas que somam luz) ----------
const MAXP = 520;
const RAMPS = [
  [[0, 1, 0.95, 0.7], [0.18, 1, 0.72, 0.12], [0.5, 1, 0.33, 0.02], [0.8, 0.6, 0.07, 0.02], [1, 0.12, 0.03, 0.02]], // fogo
  [[0, 0.9, 1, 0.95], [0.3, 0.3, 1, 0.75], [0.65, 0.55, 0.2, 1], [1, 0.2, 0.02, 0.4]], // energia da transformação
];
class Sparks {
  constructor(scene) {
    this.scene = scene; const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3); this.size = new Float32Array(MAXP); this.col = new Float32Array(MAXP * 4);
    for (const [n, a, k] of [['position', this.pos, 3], ['aSize', this.size, 1], ['aColor', this.col, 4]]) geo.setAttribute(n, new THREE.BufferAttribute(a, k));
    // mistura "pré-multiplicada": brilha como luz e ainda cobre o céu claro (só somar luz some de dia)
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uMap: { value: textures().glow }, uScale: { value: 600 } },
      vertexShader: 'attribute float aSize; attribute vec4 aColor; varying vec4 vC; uniform float uScale; void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = min(256.0, aSize * uScale / max(0.5, -mv.z)); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec4 vC; uniform sampler2D uMap; void main(){ float a = min(1.0, vC.a * texture2D(uMap, gl_PointCoord).a * 1.35); gl_FragColor = vec4(vC.rgb * a, a * 0.62); }' });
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
      this.col[i * 4] = a[1] + (b[1] - a[1]) * u; this.col[i * 4 + 1] = a[2] + (b[2] - a[2]) * u; this.col[i * 4 + 2] = a[3] + (b[3] - a[3]) * u; this.col[i * 4 + 3] = Math.min(1, (1 - k) * 1.6);
    }
    if (live || this.live) for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true;
    this.live = live; this.points.visible = live > 0;
  }
  dispose() { this.scene.remove(this.points); this.points.geometry.dispose(); this.mat.dispose(); }
}

export class DragonMode {
  constructor(match) {
    this.m = match; this.state = 'sleep'; this.armed = true; this.t = 0; this.sparks = new Sparks(match.scene);
    this.model = new DragonModel(); const r = this.model.root; match.scene.add(r);
    r.position.set(0, -600, 0); r.scale.setScalar(S); this.warm = true; // visível e escondido sob o mapa só para o primeiro desenho (compila os shaders)
    this.pos = new THREE.Vector3(); this.yaw = 0; this.speed = 0; this.vel = new THREE.Vector3(); this.turnRate = 0; this.vy = 0; this.air = false; this.stamina = 1;
    this.act = null; this.at = 0; this.hitDone = false; this.cd = { bite: 0, tail: 0, roar: 0 }; this.heat = FIRE_MAX; this.hot = false; this.firing = 0; this.fireTick = 0; this.aim = new THREE.Vector3(); this.stepSnd = 0; this.roarIdle = 14;
    this.rings = [0, 1, 2].map(() => { const o = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); o.visible = false; o.renderOrder = 6; match.scene.add(o); return { o, t: 0, dur: 1, R: 1 }; });
    this.bar = document.getElementById('bossbar'); this.btn = {}; for (const k of ['dFire', 'dBite', 'dTail', 'dRoar', 'dFly']) this.btn[k] = document.querySelector(`#hud [data-act="${k}"]`);
  }

  get ownsCamera() { const s = this.state; return s === 'rise' || s === 'merge' || s === 'grow' || s === 'on' || (s === 'dead' && !this.m.spectate); }
  height(x, z) { return Math.max(this.m.world.height(x, z), -5); } // na água funda ele anda com o corpo fora

  // ---------- o segredo ----------
  watch() {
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
    const m = this.m, p = m.player, W = m.world; if (p.vehicle) m.leaveVehicle(p);
    p.morph = true; p.cancelUse(); p.emote = null; p.reloadT = 0; p.slideT = 0; p.setStance('stand'); p.vel.set(0, 0, 0); p.speed = 0; m.pc.scoped = false; m.pc.prompt = null; Input.clearPressed();
    m.hud.toggleEmotes(false); m.hud.root.dataset.dragon = '1'; m.hud.root.dataset.cine = '1';
    const l = Math.hypot(DRAGON.x, DRAGON.z) || 1, ux = DRAGON.x / l, uz = DRAGON.z / l; // o mar fica para fora da ilha
    let x = p.pos.x + ux * 75, z = p.pos.z + uz * 75;
    for (let d = 45; d <= 220; d += 6) { const px = p.pos.x + ux * d, pz = p.pos.z + uz * d; if (W.height(px, pz) < -3) { x = px + ux * 12; z = pz + uz * 12; break; } }
    this.sea = new THREE.Vector3(x, this.height(x, z), z); this.seaYaw = Math.atan2(x - p.pos.x, z - p.pos.z); // de frente para o jogador
    this.home = p.pos.clone(); this.endYaw = Math.atan2(ux, uz); // no fim, de frente para a ilha
    this.camFrom = this.clearView(); this.look = null;
    this.state = 'rise'; this.t = 0; this.warm = false; const r = this.model.root; r.visible = true; r.scale.setScalar(S); r.position.set(x, this.sea.y - 34, z); r.rotation.y = this.seaYaw;
    p.yaw = Math.atan2(-(x - p.pos.x), -(z - p.pos.z));
    m.hud.banner('O DRAGÃO DESPERTOU', 'Três cabeças surgem do mar…', 3000); this.sound('roar', 1);
  }

  // câmera do surgimento: atrás e ao lado do jogador, alta o bastante para o morro não esconder o mar
  clearView() {
    const W = this.m.world, h = this.home, s = this.sea, l = Math.hypot(s.x - h.x, s.z - h.z) || 1, ux = (s.x - h.x) / l, uz = (s.z - h.z) / l;
    const x = h.x - ux * 20 - uz * 12, z = h.z - uz * 20 + ux * 12; let y = Math.max(h.y + 11, W.height(x, z) + 4);
    const hidden = () => { for (let i = 1; i < 12; i++) { const k = i / 12; if (W.height(x + (s.x - x) * k, z + (s.z - z) * k) > y + (5 - y) * k - 2) return true; } return false; };
    for (let n = 0; n < 14 && hidden(); n++) y += 3;
    return new THREE.Vector3(x, y, z);
  }

  glow(k) { const M = this.model.mats; M.hide.emissive.setRGB(k * 0.4, k * 0.17, k * 0.03); M.wing.emissive.setRGB(0.1 + k * 0.22, 0.02 + k * 0.08, 0.14 + k * 0.08); }

  cine(dt) {
    const m = this.m, p = m.player, r = this.model.root, t = (this.t += dt); this.sparks.mat.uniforms.uScale.value = m.fx.mat.uniforms.uScale.value;
    p.pos.copy(this.home); p.vel.set(0, 0, 0);
    if (this.state === 'rise') {
      const k = ease(t / 2.8); r.position.y = this.sea.y - 34 * (1 - k);
      this.shake(0.4);
      if (t < 2.8) for (let i = 0; i < 3; i++) { const a = Math.random() * TAU, d = 4 + Math.random() * 14; m.fx.splash(this.sea.x + Math.cos(a) * d, Math.max(0, m.world.height(this.sea.x, this.sea.z)), this.sea.z + Math.sin(a) * d, 4); }
      this.pose(dt, { act: t > 1.3 ? 'roar' : null, at: t - 1.3 });
      if (t > 1.55 && !this.roared) { this.roared = true; this.sound('roar', 1); this.ring(this.sea.x, Math.max(this.sea.y, 0) + 1, this.sea.z, 45, 1.1); this.shake(1); }
      if (t >= 3.6) { this.state = 'merge'; this.t = 0; this.sound('morph', 1); m.hud.banner('TRANSFORMAÇÃO', 'O poder do dragão está entrando em você', 2600); }
    } else if (this.state === 'merge') {
      const u = clamp(t / 2, 0, 1), k = u * u, target = _a.set(this.home.x, this.home.y + 3, this.home.z);
      r.position.lerpVectors(this.sea, target, k); r.position.y += Math.sin(u * Math.PI) * 16; r.scale.setScalar(S * (1 - 0.95 * ease(u))); r.rotation.y = this.seaYaw + k * 5; this.glow(ease(u * 1.4));
      this.pose(dt, { air: 1, vy: 3 });
      // fluxo de energia do dragão para o jogador
      for (let i = 0; i < 6; i++) { const s = r.scale.x * 18, x = r.position.x + (Math.random() - 0.5) * s, y = r.position.y + Math.random() * s, z = r.position.z + (Math.random() - 0.5) * s, T = 0.55; this.sparks.emit(x, y, z, (this.home.x - x) / T, (this.home.y + 3 - y) / T, (this.home.z - z) / T, T, 1.6, 0.5, 1); }
      this.swirl(this.home.x, this.home.y, this.home.z, 1.4 + u, 5, 0.7);
      if (t >= 2) { this.state = 'grow'; this.t = 0; p.dragon = true; this.roared = false; this.yaw = this.endYaw; this.pos.copy(this.home); r.visible = true; m.fx.explosion(this.home.x, this.home.y + 2, this.home.z); this.sound('boom', 1); this.shake(1); m.pc.camYaw = this.endYaw; m.pc.camPitch = -0.3; }
    } else {
      const u = t / 3; this.pos.copy(this.home); this.pos.y = this.height(this.home.x, this.home.z);
      r.position.copy(this.pos); r.rotation.y = this.yaw; r.scale.setScalar(S * (0.07 + 0.93 * back(u / 0.66))); this.glow(1 - ease(u));
      this.pose(dt, { act: u > 0.52 ? 'roar' : null, at: t - 1.56 });
      if (u < 0.75) { this.swirl(this.pos.x, this.pos.y, this.pos.z, r.scale.x * 24, 8, 1.3); if (u < 0.66) { const a = Math.random() * TAU; m.fx.dust(this.pos.x + Math.cos(a) * r.scale.x * 18, this.pos.y, this.pos.z + Math.sin(a) * r.scale.x * 18, 0xab9a72, 4, 4); } this.shake(0.35); }
      if (u > 0.6 && !this.roared) { this.roared = true; this.sound('roar', 1); this.ring(this.pos.x, this.pos.y + 0.5, this.pos.z, 55, 1.2); this.ring(this.pos.x, this.pos.y + 8, this.pos.z, 38, 0.9); this.shake(1.2); this.area(this.pos.x, this.pos.z, 34, 25, 'Rugido do dragão', 9); }
      if (u >= 1.12) this.ready();
    }
  }

  ready() {
    const m = this.m, p = m.player; this.state = 'on'; this.t = 0; p.morph = false; p.hp = 100; p.energy = 100; p.pos.copy(this.pos); p.yaw = this.yaw; p.onGround = true; this.glow(0);
    delete m.hud.root.dataset.cine; m.hud.setMode('ground'); Input.reset(); this.cd.roar = 4;
    m.hud.banner('VOCÊ É O DRAGÃO', Input.kbm ? 'Mouse: fogo · E: morder · R: cauda · Q: rugir · Espaço: voar' : 'Cuspa fogo, morda, use a cauda, ruja e voe', 4600);
    if (this.bar) { this.bar.classList.add('on'); m.hud.root.dataset.boss = '1'; }
  }

  // ---------- controle ----------
  control(dt) {
    const m = this.m, p = m.player, pc = m.pc, I = Input;
    if (this.state !== 'on') { I.consumeLook(); return; }
    pc.look(dt); pc.camPitch = clamp(pc.camPitch, -0.95, 0.4);
    const hit = (a, b) => { const x = I.pressed(a), y = b ? I.pressed(b) : false; return x || y; };
    if (hit('dBite', 'interact')) this.action('bite');
    if (hit('dTail', 'reload')) this.action('tail');
    const r1 = hit('dRoar', 'heal'), r2 = I.pressed('emote'); if (r1 || r2) this.action('roar');
    for (const k of ['crouch', 'prone', 'ice', 'throwNade', 'slot0', 'slot1', 'useBandage', 'useMedkit', 'useEnergy', 'vehicle', 'shoulder']) I.pressed(k);
    const jump = hit('jump', 'dFly');
    if (jump && !this.air && !this.act && this.stamina > 0.25) { this.action('jump'); }

    const wantFire = (I.held.fire || I.held.dFire) && !this.hot && this.act !== 'tail' && this.act !== 'roar' && this.act !== 'bite';
    this.firing += ((wantFire ? 1 : 0) - this.firing) * Math.min(1, dt * 9); this.breathing = wantFire;

    // direção e velocidade
    const fx = -Math.sin(pc.camYaw), fz = -Math.cos(pc.camYaw), rx = Math.cos(pc.camYaw), rz = -Math.sin(pc.camYaw);
    const mag = Math.min(1, Math.hypot(I.mx, I.my)), dx = fx * I.my + rx * I.mx, dz = fz * I.my + rz * I.mx;
    const running = mag > 0.1 && I.sprinting && I.my > 0.2 && !wantFire;
    let sp = mag < 0.08 ? 0 : (running ? DRAGON.run : DRAGON.walk * Math.max(0.45, mag));
    if (this.air) sp = mag < 0.08 ? 4 : 27 * Math.max(0.5, mag);
    if (wantFire) sp *= 0.6; if (this.act === 'bite') sp *= 0.5; if (this.act === 'tail') sp *= 0.3; if (this.act === 'roar' || this.act === 'land') sp = 0;
    const want = wantFire ? pc.camYaw : mag >= 0.08 ? Math.atan2(-dx, -dz) : null, prevYaw = this.yaw;
    if (want != null) { const d = angle(want - this.yaw), rate = (this.air ? 2.8 : 2.3) * dt; this.yaw += clamp(d, -rate, rate); }
    this.turnRate += (angle(this.yaw - prevYaw) / Math.max(dt, 1e-3) - this.turnRate) * Math.min(1, dt * 6);
    // mirando, pode andar de lado; senão vai para onde o corpo aponta
    let tx = 0, tz = 0;
    if (sp > 0) {
      if (wantFire && mag >= 0.08) { const l = Math.hypot(dx, dz) || 1; tx = (dx / l) * sp; tz = (dz / l) * sp; }
      else { const align = want == null ? 1 : Math.max(0.2, Math.cos(angle(want - this.yaw))); tx = -Math.sin(this.yaw) * sp * align; tz = -Math.cos(this.yaw) * sp * align; }
    }
    const acc = Math.min(1, dt * (this.air ? 2.5 : 4)); this.vel.x += (tx - this.vel.x) * acc; this.vel.z += (tz - this.vel.z) * acc;
    if (this.act === 'bite' && this.at > 0.28 && this.at < 0.46) { this.pos.x -= Math.sin(this.yaw) * 14 * dt; this.pos.z -= Math.cos(this.yaw) * 14 * dt; } // bote
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const R = Math.hypot(this.pos.x, this.pos.z), lim = MAP.playR - 20; if (R > lim) { this.pos.x *= lim / R; this.pos.z *= lim / R; }
    this.speed = Math.hypot(this.vel.x, this.vel.z);

    // altura: chão, pulo e voo
    const h = this.height(this.pos.x, this.pos.z), holding = !!(I.keys.Space || I.held.dFly);
    if (this.air) {
      const alt = this.pos.y - h;
      if (holding && this.stamina > 0) { this.stamina = Math.max(0, this.stamina - dt / 7); this.vy += ((alt < 34 ? 10 : 0) - this.vy) * Math.min(1, dt * 3); }
      else this.vy = Math.max(this.vy - 17 * dt, -15);
      this.pos.y += this.vy * dt;
      if (this.pos.y <= h && this.vy <= 0) this.land(h);
      this.flapT = (this.flapT || 0) - dt; if (this.air && this.flapT <= 0) { this.flapT = this.vy > 2 ? 0.7 : 1.2; this.sound('flap', 0.8); }
    } else {
      this.stamina = Math.min(1, this.stamina + dt / 5); this.pos.y += (h - this.pos.y) * Math.min(1, dt * 10);
    }
    p.pos.copy(this.pos); p.yaw = this.yaw; p.pitch = 0; p.vel.set(this.vel.x, 0, this.vel.z); p.speed = this.speed; p.onGround = !this.air;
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
    const m = this.m; this.ring(this.pos.x, h + 0.4, this.pos.z, 26, 0.7); this.sound('boom', 0.8); this.shake(1);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, x = this.pos.x + Math.cos(a) * 9, z = this.pos.z + Math.sin(a) * 9, y = m.world.height(x, z); if (y < 0) m.fx.splash(x, 0, z, 4); else m.fx.dust(x, y, z, 0xab9a72, 6, 4.5); }
    if (m.ice) m.ice.explode(this.pos.x, h + 2, this.pos.z, 16, 600);
    this.area(this.pos.x, this.pos.z, 18, 80, 'Pisão do dragão', 6);
  }

  // ---------- dano ----------
  enemies(fn) { const p = this.m.player; for (const a of this.m.actors) if (a.alive && a !== p && a.team !== p.team && (a.state === 'ground' || a.state === 'vehicle')) fn(a); }
  hurt(a, dmg, name) {
    const m = this.m, p = m.player, done = a.hurt(m, dmg, p, false, name); if (!done) return 0;
    p.dmgDealt += Math.min(done, dmg); this.sum += done; this.killed = this.killed || !a.alive; return done;
  }
  burstStart() { this.sum = 0; this.killed = false; }
  burstEnd() { if (this.sum > 0) this.m.hitMarker({ head: false, kill: this.killed, dmg: this.sum }); }
  push(a, x, z, dist) {
    if (a.state !== 'ground' || a.isDummy || !a.alive) return;
    const W = this.m.world, dx = a.pos.x - x, dz = a.pos.z - z, l = Math.hypot(dx, dz) || 1, q = { x: a.pos.x + (dx / l) * dist, z: a.pos.z + (dz / l) * dist };
    W.col.resolve(q, 0.4, a.pos.y, 1.8); a.pos.x = q.x; a.pos.z = q.z; if (a.onGround) a.pos.y = W.height(q.x, q.z);
    if (a.ai) a.ai.react = Math.max(a.ai.react || 0, 1.6);
  }
  area(x, z, radius, dmg, name, knock = 0) {
    this.burstStart();
    this.enemies((a) => { const d = Math.hypot(a.pos.x - x, a.pos.z - z); if (d >= radius || a.pos.y - this.m.world.height(a.pos.x, a.pos.z) > 9) return; this.hurt(a, dmg * (1 - (d / radius) * 0.4), name); if (knock) this.push(a, x, z, knock * (1 - (d / radius) * 0.6)); });
    this.burstEnd();
  }

  // alvo do fogo: centro da tela, com ajuda de mira para inimigos próximos dele
  findAim() {
    const m = this.m, pc = m.pc, cp = Math.cos(pc.camPitch), dir = _f.set(-Math.sin(pc.camYaw) * cp, Math.sin(pc.camPitch), -Math.cos(pc.camYaw) * cp), o = this.pivot || this.pos;
    let best = null, bc = 1e9; const up = Math.asin(clamp(dir.y, -1, 1));
    this.enemies((a) => {
      const x = a.pos.x - o.x, z = a.pos.z - o.z, flat = Math.hypot(x, z); if (flat > 85 || flat < 6) return;
      const side = Math.abs(angle(Math.atan2(-x, -z) - pc.camYaw)), tilt = Math.abs(Math.atan2(a.pos.y + 1 - o.y, flat) - up); if (side > 0.3 || tilt > 0.5) return; // folga: a mira fica ao lado do dragão
      const c = side + tilt * 0.25; if (c < bc) { bc = c; best = a; }
    });
    if (best) return this.aim.set(best.pos.x, best.pos.y + 0.9, best.pos.z);
    const t = Math.min(80, m.world.col.raycast(o.x, o.y, o.z, dir.x, dir.y, dir.z, 80)), h = rayActors(m, m.player, o.x, o.y, o.z, dir.x, dir.y, dir.z, t);
    return this.aim.set(o.x + dir.x * h.t, o.y + dir.y * h.t, o.z + dir.z * h.t);
  }

  breath(dt) {
    if (this.breathing) { this.heat = Math.max(0, this.heat - dt); if (this.heat <= 0) { this.hot = true; this.breathing = false; this.m.hud.toast('Fôlego esgotado'); } }
    else { this.heat = Math.min(FIRE_MAX, this.heat + dt * 1.4); if (this.hot && this.heat > FIRE_MAX * 0.35) this.hot = false; }
    if (!this.breathing || this.firing < 0.45) return;
    const m = this.m, aim = this.aim, low = m.app.Q.shadows === false;
    for (const k of ['C', 'L', 'R']) {
      const o = this.model.mouth(k, _a), d = _b.subVectors(aim, o), len = d.length() || 1; d.divideScalar(len);
      const n = low ? 1 : 2, sp = 52;
      for (let i = 0; i < n; i++) { const off = Math.random() * dt * sp; this.sparks.emit(o.x + d.x * off, o.y + d.y * off, o.z + d.z * off, d.x * sp + (Math.random() - 0.5) * 12, d.y * sp + (Math.random() - 0.5) * 12, d.z * sp + (Math.random() - 0.5) * 12, Math.min(1.2, len / sp + 0.08), low ? 4 : 3, low ? 18 : 14, 0, 0.15); }
    }
    // chamas onde o fogo bate
    if (Math.random() < dt * 40) this.sparks.emit(aim.x + (Math.random() - 0.5) * 6, aim.y, aim.z + (Math.random() - 0.5) * 6, 0, 2 + Math.random() * 3, 0, 0.6 + Math.random() * 0.4, 6, 2, 0, 0.5, 2);
    this.fireTick -= dt; if (this.fireTick > 0) return; this.fireTick = 0.15; this.sound('fire', 0.9);
    const o = this.model.mouth('C', _a), d = _b.subVectors(aim, o), len = d.length() || 1; d.divideScalar(len);
    this.burstStart();
    this.enemies((a) => {
      const x = a.pos.x - o.x, y = a.pos.y + 0.9 - o.y, z = a.pos.z - o.z, along = x * d.x + y * d.y + z * d.z;
      const side = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along));
      if ((along > 0 && along < len + 3 && side < 1.6 + along * 0.075) || (Math.hypot(a.pos.x - aim.x, a.pos.z - aim.z) < 6 && Math.abs(a.pos.y - aim.y) < 5)) this.hurt(a, 15, 'Sopro do dragão');
    });
    this.burstEnd();
    if (m.ice) m.ice.explode(aim.x, aim.y + 1, aim.z, 5, 70);
  }

  strikes() {
    if (this.hitDone || !this.act) return;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), x = this.pos.x, z = this.pos.z, m = this.m;
    if (this.act === 'bite' && this.at >= 0.44) {
      this.hitDone = true; const bx = x + fx * 15, bz = z + fz * 15, h = this.model.headPos('C', _a);
      for (let i = 0; i < 18; i++) this.sparks.emit(h.x, h.y - 1, h.z, (Math.random() - 0.5) * 26, (Math.random() - 0.3) * 18, (Math.random() - 0.5) * 26, 0.3, 2.2, 0.3, 0, 2);
      this.area(bx, bz, 10, 140, 'Mordida do dragão'); this.shake(0.5); if (m.ice) m.ice.explode(bx, this.pos.y + 2, bz, 8, 500);
    } else if (this.act === 'tail' && this.at >= 0.6) {
      this.hitDone = true; this.ring(x, this.pos.y + 1, z, 34, 0.55);
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, px = x + Math.cos(a) * 24, pz = z + Math.sin(a) * 24, y = m.world.height(px, pz); if (y < 0) m.fx.splash(px, 0, pz, 3); else m.fx.dust(px, y, pz, 0xab9a72, 5, 3.6); }
      this.area(x, z, 32, 90, 'Cauda do dragão', 9); this.shake(0.8); this.sound('stomp', 1); if (m.ice) m.ice.explode(x, this.pos.y + 2, z, 28, 500);
    } else if (this.act === 'roar' && this.at >= 0.5) {
      this.hitDone = true; const h = this.model.headPos('C', _a);
      this.ring(x, this.pos.y + 1, z, 46, 0.9); this.ring(h.x, h.y, h.z, 24, 0.7); this.shake(1);
      this.area(x, z, 44, 30, 'Rugido do dragão', 10);
    }
  }

  footfalls(steps) {
    if (this.air || this.speed < 1) return;
    const m = this.m, c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    for (const i of steps) {
      const L = this.model.leg[i], lx = L.foot.x * S, lz = L.foot.z * S, x = this.pos.x + lx * c + lz * s, z = this.pos.z - lx * s + lz * c, y = m.world.height(x, z);
      if (y < 0) m.fx.splash(x, 0, z, 3); else m.fx.dust(x, y, z, 0xab9a72, 8, 3.2);
      this.area(x, z, 4.5, 45, 'Pisão do dragão');
      if (m.time - this.stepSnd > 0.22) { this.stepSnd = m.time; this.sound('stomp', 0.75); this.shake(this.speed > 14 ? 0.3 : 0.18); }
    }
  }

  // ---------- efeitos comuns ----------
  sound(name, vol) { Audio.play(name, vol); }
  shake(k) { const pc = this.m.pc; if (pc) pc.shake = Math.max(pc.shake || 0, k); }
  ring(x, y, z, R, dur) { const r = this.rings.find((q) => !q.o.visible) || this.rings[0]; r.t = 0; r.R = R; r.dur = dur; r.o.position.set(x, y, z); r.o.scale.setScalar(1); r.o.visible = true; }
  swirl(x, y, z, rad, n, size) {
    const t = this.m.time;
    for (let i = 0; i < n; i++) { const a = t * 6 + (i / n) * TAU + Math.random() * 0.4, h = Math.random() * rad * 1.3, r = rad * (0.45 + 0.25 * Math.sin(h + t * 3)); this.sparks.emit(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r, -Math.sin(a) * rad * 1.6, rad * 0.5, Math.cos(a) * rad * 1.6, 0.5, size * 1.4 + rad * 0.07, 0.2, 1, 1.5); }
  }

  pose(dt, st) {
    return this.model.animate(dt, { speed: 0, run: 0, dirX: 0, dirZ: -1, turn: 0, air: 0, vy: 0, act: null, at: 0, fire: 0, ground: null, ...st });
  }

  // ---------- atualização ----------
  update(dt) {
    const s = this.state;
    if (s === 'sleep') { if (this.warm) { this.warm = false; this.model.root.visible = false; return; } this.watch(); return; }
    const m = this.m, p = m.player, r = this.model.root;
    for (const q of this.rings) if (q.o.visible) { q.t += dt / q.dur; if (q.t >= 1) q.o.visible = false; else { q.o.scale.setScalar(1 + q.t * q.R); q.o.material.opacity = 0.85 * (1 - q.t); } }
    this.sparks.mat.uniforms.uScale.value = m.fx.mat.uniforms.uScale.value;
    if (s === 'rise' || s === 'merge' || s === 'grow') { if (!p.alive) { this.abort(); return; } this.cine(dt); this.sparks.update(dt); return; }
    if (s === 'on' && !p.alive) this.die();
    if (this.state === 'dead') {
      this.t += dt; this.pos.y += (this.height(this.pos.x, this.pos.z) - this.pos.y) * Math.min(1, dt * 2.5); r.position.copy(this.pos);
      this.pose(dt, { dead: this.t });
      if (!this.thud && this.t > 1.25) { this.thud = true; this.shake(1); this.sound('boom', 1); for (let i = 0; i < 14; i++) m.fx.dust(this.pos.x + (Math.random() - 0.5) * 24, this.pos.y, this.pos.z + (Math.random() - 0.5) * 24, 0xab9a72, 6, 5); }
      this.sparks.update(dt); return;
    }
    // jogando como dragão
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
    if (this.act) {
      this.at += dt;
      if (this.at >= DUR[this.act]) { if (this.act === 'jump') { this.air = true; this.vy = 18; this.pos.y += 0.6; this.sound('flap', 1); this.ring(this.pos.x, this.pos.y + 0.4, this.pos.z, 14, 0.5); for (let i = 0; i < 10; i++) m.fx.dust(this.pos.x + (Math.random() - 0.5) * 16, this.pos.y, this.pos.z + (Math.random() - 0.5) * 16, 0xab9a72, 5, 4); } this.act = null; }
    }
    r.position.copy(this.pos); r.rotation.y = this.yaw; r.updateMatrixWorld();
    let aimYaw = 0, aimPitch = 0;
    if (this.firing > 0.05) {
      this.findAim(); const hy = this.pos.y + 18, dx = this.aim.x - this.pos.x, dz = this.aim.z - this.pos.z;
      aimYaw = angle(Math.atan2(-dx, -dz) - this.yaw); aimPitch = Math.atan2(this.aim.y - hy, Math.max(6, Math.hypot(dx, dz) - 10));
    }
    const c = Math.cos(this.yaw), sn = Math.sin(this.yaw), sp = this.speed, lx = this.vel.x * c - this.vel.z * sn, fw = -this.vel.x * sn - this.vel.z * c;
    const steps = this.pose(dt, {
      speed: sp / S, run: clamp((sp - DRAGON.walk) / (DRAGON.run - DRAGON.walk), 0, 1), dirX: sp > 0.3 ? lx / sp : 0, dirZ: sp > 0.3 ? -fw / sp : -1, turn: this.turnRate,
      air: this.air ? 1 : 0, vy: this.vy, act: this.act, at: this.at, fire: this.firing, aimYaw, aimPitch,
      ground: this.air ? null : (x, z) => (this.height(this.pos.x + (x * c + z * sn) * S, this.pos.z + (-x * sn + z * c) * S) - this.pos.y) / S,
    });
    r.updateMatrixWorld(true);
    this.footfalls(steps); this.strikes(); this.breath(dt);
    this.roarIdle -= dt; if (this.roarIdle <= 0) { this.roarIdle = 18 + Math.random() * 14; this.sound('roar', 0.25); }
    this.sparks.update(dt); this.hud();
  }

  hud() {
    const set = (k, v) => { const e = this.btn[k]; if (!e) return; const q = Math.round(v * 40) / 40; if (e._cd !== q) { e._cd = q; e.style.setProperty('--cd', q); } };
    set('dBite', this.cd.bite / CD.bite); set('dTail', this.cd.tail / CD.tail); set('dRoar', this.cd.roar / CD.roar); set('dFire', 1 - this.heat / FIRE_MAX); set('dFly', 1 - this.stamina);
    if (this.btn.dFire) this.btn.dFire.classList.toggle('hot', this.hot);
    if (this.bar) { const hp = Math.ceil(this.m.player.hp); if (this.barHp !== hp) { this.barHp = hp; this.bar.querySelector('i').style.width = clamp(hp, 0, 100) + '%'; this.bar.querySelector('em').textContent = hp + '%'; } }
  }

  die() {
    this.state = 'dead'; this.t = 0; this.act = null; this.air = false; this.breathing = false; this.firing = 0; this.thud = false;
    this.sound('roar', 1); this.hideBar();
  }
  abort() { this.state = 'sleep'; this.model.root.visible = false; this.clearHud(); }
  hideBar() { if (this.bar) this.bar.classList.remove('on'); if (this.m.hud.root) delete this.m.hud.root.dataset.boss; }
  clearHud() { this.hideBar(); const d = this.m.hud.root && this.m.hud.root.dataset; if (d) { delete d.dragon; delete d.cine; } }

  // o personagem humano durante a transformação (levanta e cresce envolto em energia) e depois escondido
  dressHuman(a) {
    if (a.dragon) { a.root.visible = false; return; }
    if (this.state === 'merge') { const u = ease(this.t / 2); a.root.position.y += u * 2.6; a.root.scale.setScalar(1 + u * 0.9); a.char.root.rotation.y += u * u * 9; }
  }

  // ---------- câmera ----------
  camera(dt, pc) {
    const m = this.m, cam = m.camera, p = m.player, W = m.world; let fov = 66;
    if (cam.near !== 0.6) { cam.near = 0.6; cam.updateProjectionMatrix(); }
    if (this.state === 'rise' || this.state === 'merge') {
      // atrás do jogador, olhando o monstro
      const look = this.state === 'rise' ? _b.set(this.home.x, this.home.y + 2, this.home.z).lerp(_v.set(this.sea.x, this.sea.y + 13, this.sea.z), ease(this.t / 1.6))
        : _b.copy(this.model.root.position).lerp(_v.set(this.home.x, this.home.y + 4, this.home.z), ease(this.t / 1.8));
      cam.position.lerp(this.camFrom, Math.min(1, dt * 3.5)); if (!this.look) this.look = look.clone(); this.look.lerp(look, Math.min(1, dt * 5)); cam.lookAt(this.look);
      fov = 50; this.camEnd = (this.camEnd || new THREE.Vector3()).copy(cam.position);
    } else {
      const grow = this.state === 'grow', dead = this.state === 'dead', run = clamp((this.speed - DRAGON.walk) / 10, 0, 1);
      const yaw = pc.camYaw, pitch = dead ? -0.34 : pc.camPitch, cp = Math.cos(pitch);
      const dist = (56 + (this.air ? 6 : 0) + run * 3) * (SAVE.settings.camDist || 1);
      const py = this.pos.y + (dead ? 9 : 17);
      this.camY = this.camY == null || grow || Math.abs(this.camY - py) > 25 ? py : this.camY + (py - this.camY) * Math.min(1, dt * 8);
      // câmera "por cima do ombro": o dragão fica à esquerda e a mira livre das cabeças
      const side = dead ? 0 : 11;
      this.pivot = (this.pivot || new THREE.Vector3()).set(this.pos.x + Math.cos(yaw) * side, this.camY, this.pos.z - Math.sin(yaw) * side);
      cam.position.set(this.pivot.x + Math.sin(yaw) * cp * dist, this.camY - Math.sin(pitch) * dist, this.pivot.z + Math.cos(yaw) * cp * dist);
      const gh = W.height(cam.position.x, cam.position.z) + 2.5; if (cam.position.y < gh) cam.position.y = gh;
      cam.rotation.set(pitch, yaw, 0);
      if (grow && this.t < 1 && this.camEnd) { // sai da câmera do surgimento sem corte seco
        const u = ease(this.t); cam.position.lerpVectors(this.camEnd, _v.copy(cam.position), u); cam.lookAt(_b.copy(this.look).lerp(this.pivot, u));
      }
      fov = 60 + run * 7;
    }
    pc.camDist = 3;
    if (pc.shake > 0) { cam.rotation.x += (Math.random() - 0.5) * 0.035 * pc.shake; cam.rotation.y += (Math.random() - 0.5) * 0.035 * pc.shake; pc.shake = Math.max(0, pc.shake - dt * 1.6); }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 7); cam.updateProjectionMatrix(); }
  }

  dispose() {
    this.clearHud(); this.model.dispose(); this.sparks.dispose();
    for (const r of this.rings) { this.m.scene.remove(r.o); r.o.geometry.dispose(); r.o.material.dispose(); }
    for (const e of Object.values(this.btn)) if (e) { e.style.removeProperty('--cd'); e._cd = null; e.classList.remove('hot'); }
  }
}
