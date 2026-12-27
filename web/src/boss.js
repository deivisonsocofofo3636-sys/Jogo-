// Segredo da costa: o Colosso Abissal, um gigante de pedra e coral que sai do mar.
// Só nos modos offline. Quem chega ao local secreto tem uma pequena chance de acordá-lo;
// depois ele anda pela ilha, pisa, soca o chão, arremessa pedras e pode ser derrotado.
import * as THREE from 'three';
import { box, cyl, part, merge } from './geo.js';
import { Audio } from './audio.js';
import { SAVE } from './storage.js';
import { earn } from './economy.js';
import { clamp, TAU } from './util.js';

export const BOSS = { name: 'Colosso Abissal', x: -717, z: 391, radius: 70, chance: 0.001, hp: 4500, gold: 500, gems: 10 };
const HIP = 10, SHX = 8.4, SHY = 10.6, SINK = 7, ROCK_G = 22;
const smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * smooth(k);

// ---------- modelo ----------
function rock(r, color, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, det = 0) {
  const g = part(new THREE.IcosahedronGeometry(r, det), color, x, y, z, rx, ry, rz, sx, sy, sz);
  g.computeVertexNormals(); // faces chapadas, com cara de pedra
  return g;
}
const weed = (x, y, z, len, tilt = 0, ry = 0) => box(0.45, len, 0.14, '#2f7a45', x, y - len / 2, z, 0, ry, tilt);
const barnacle = (x, y, z, s = 1, rx = 0, rz = 0) => cyl(0.32 * s, 0.6 * s, 0.55 * s, 6, '#d8d0ba', x, y, z, rx, 0, rz);

function torsoGeo() {
  const L = [
    rock(3.6, '#3d5055', 0, 1, 0, 1.25, 0.9, 1), rock(3.8, '#465a5e', 0, 4.2, -0.2, 1.1, 1, 0.95, 0.2, 0.4, 0),
    rock(6, '#51686b', 0, 8.6, -0.4, 1.25, 0.95, 0.9, 0, 0.3, 0, 1), rock(4.2, '#44585b', 0, 11, 1.6, 1.4, 0.9, 1, 0.3, 0.7, 0),
    rock(3.3, '#5a7273', -7.4, 11.2, -0.2, 1, 1, 1, 0.4, 0.2, 0.1), rock(3.3, '#5a7273', 7.4, 11.2, -0.2, 1, 1, 1, 0.1, 0.9, -0.2),
    rock(2.3, '#4a7a52', -7.7, 13.3, 0.2, 1.2, 0.45, 1.2), rock(2.0, '#4a7a52', 3.2, 13.9, 1.8, 1.5, 0.4, 1.3),
    rock(2.5, '#5b7072', 0, 12.6, -4.4, 1.15, 0.95, 1, 0, 0, 0, 1),
    box(4.3, 0.75, 1.3, '#2f4044', 0, 13.75, -6.2, 0.18, 0, 0), box(3.1, 0.95, 1.4, '#384a4e', 0, 11.3, -5.9),
  ];
  for (const s of [-1, 1]) {
    L.push(cyl(0.28, 0.6, 4.2, 5, '#ff6f9c', s * 2, 15.8, -3.8, 0, 0, -s * 0.55), cyl(0.16, 0.3, 2.6, 5, '#ff8fb0', s * 3.8, 17.3, -3.8, 0, 0, -s * 1.15), cyl(0.16, 0.3, 2.4, 5, '#ff9d5c', s * 2.7, 18.2, -3.8, 0, 0, s * 0.1));
    L.push(rock(0.4, '#ffc08a', s * 3.1, 17.9, -3.8), rock(0.35, '#ffc08a', s * 5, 17.9, -3.8), rock(0.35, '#ffc08a', s * 2.6, 19.4, -3.8));
  }
  L.push(cyl(0.22, 0.5, 2.8, 5, '#ff8a4a', 7.4, 15, 0.2, 0, 0, -0.2), cyl(0.18, 0.4, 2, 5, '#ff8a4a', 8.6, 14.5, 0.9, 0.3, 0, -0.8), cyl(0.2, 0.45, 2.4, 5, '#ff6f9c', -5.4, 14, 2.6, 0.5, 0, 0.3));
  [[-3, 10, 5], [-1.2, 12.6, 4.6], [1.6, 9.2, 5.2], [3.4, 11.4, 4.6], [0.4, 7.2, 4.6], [-4.4, 7.8, 3.6], [4.8, 8.4, 3.4], [-2.4, 3.4, 3.2], [2.6, 4.8, 3.3]].forEach(([x, y, z], i) => L.push(barnacle(x, y, z, 1 + (i % 3) * 0.3, Math.PI / 2 - 0.2)));
  L.push(barnacle(-8.6, 13.4, -1.4, 1.3, -0.4, 0.4), barnacle(6.6, 13.9, -1.2, 1, -0.3, -0.3), barnacle(-6.2, 13.6, 1, 0.9, 0.2, 0.2));
  [[-6.6, 9, -3.6, 6], [-5.2, 7.6, -4.6, 3.6], [6.4, 9.2, -3.4, 5.4], [4.9, 6.8, -4.7, 3], [-8.8, 10, 0.8, 4.4], [8.9, 9.8, 0.6, 3.8], [-2.8, 6, 4.6, 4.6], [2, 7.4, 5.4, 5.2], [0, 3.2, -3.9, 3.4]].forEach(([x, y, z, len], i) => L.push(weed(x, y, z, len, (i % 3 - 1) * 0.12, i * 0.5)));
  return merge(L);
}
function glowGeo() { // olho, núcleo do peito e rachaduras (sem iluminação: parecem acesos)
  return merge([
    box(2.6, 0.55, 0.3, '#ffe27a', 0, 12.9, -6.85), box(0.6, 0.8, 0.32, '#ffffff', 0, 12.9, -6.9),
    rock(1.55, '#ffb02e', 0, 7.4, -6, 1, 1, 0.6), rock(0.8, '#fff0b0', 0, 7.4, -6.75, 1, 1, 0.4),
    box(0.28, 2.6, 0.2, '#ff8a2a', -2.2, 8.6, -5.75, 0, 0, 0.7), box(0.28, 2.4, 0.2, '#ff8a2a', 2.2, 8.3, -5.75, 0, 0, -0.65), box(0.24, 2.2, 0.2, '#ff8a2a', 0.5, 4.9, -5.1, 0.3, 0, -0.25),
  ]);
}
function legGeo() {
  return merge([
    cyl(2.2, 1.8, 4.6, 7, '#44585b', 0, -2.4, 0), rock(2.15, '#566b6d', 0, -4.9, -0.2), cyl(1.9, 2.45, 4.2, 7, '#3d5055', 0, -7, 0),
    rock(3, '#4b6063', 0, -8.7, -0.8, 1.1, 0.55, 1.35), rock(0.95, '#6a8082', -1.5, -9.3, -4.1), rock(0.95, '#6a8082', 1.5, -9.3, -4.1),
    rock(1.3, '#4a7a52', 0.7, -3.2, -1.6, 1, 1.4, 0.5), barnacle(-1.7, -7.4, -1.3, 1.1, -1.2, 0.7), barnacle(1.9, -6.4, 0.6, 0.9, 0, -1.5),
  ]);
}
function armGeo() {
  return merge([
    cyl(1.7, 1.35, 6.6, 7, '#485d60', 0, -3.4, 0), rock(1.85, '#566b6d', 0, -7, 0), cyl(1.45, 2.45, 6.8, 7, '#3f5357', 0, -10.5, -0.2),
    rock(3.1, '#576e70', 0, -15, -0.4, 1.05, 1, 1.1, 0.3, 0.2, 0, 1), rock(0.95, '#6a8082', -1.6, -16.6, -2.4), rock(0.95, '#6a8082', 0, -16.9, -2.6), rock(0.95, '#6a8082', 1.6, -16.6, -2.4),
    weed(1.7, -9, 0.8, 4.2, 0.1), weed(-1.5, -9.6, 1, 3.2, -0.12, 0.6), barnacle(0, -9.4, -2.1, 1.2, -1.5), barnacle(1.9, -12, -0.5, 0.9, 0, -1.5), cyl(0.18, 0.4, 2.2, 5, '#ff8a4a', -1.8, -2.4, 0.4, 0, 0, 0.9),
  ]);
}
let GEO = null;
function light(g, k = 1.7) { const c = g.attributes.color.array; for (let i = 0; i < c.length; i++) c[i] = Math.min(1, c[i] * k); return g; } // clareia a pedra para ler bem à noite
const geos = () => GEO || (GEO = { torso: light(torsoGeo()), glow: glowGeo(), leg: light(legGeo()), arm: light(armGeo()), rock: light(merge([rock(2.1, '#566b6d', 0, 0, 0, 1.1, 0.9, 1), rock(1.1, '#4a7a52', 0.8, 1.2, 0.3), rock(1, '#44585b', -1.3, -0.7, 0.5)])) });

// volumes de acerto [x, y, z, raio, multiplicador] no espaço do monstro (frente = -z)
const HIT = [];
for (const s of [-1, 1]) HIT.push([s * 3.6, 2, -0.6, 2.5, 1], [s * 3.6, 5.5, 0, 2.3, 1], [s * 3.6, 8.7, 0, 2.5, 1], [s * 4.6, 19, -0.3, 3.8, 1], [s * 7.4, 21.2, -0.2, 3.4, 1]);
HIT.push([0, 11.2, 0, 4.2, 1], [0, 14.4, -0.2, 4.2, 1], [0, 18.6, -0.4, 6, 1], [0, 21, 1.6, 4, 1], [0, 22.6, -4.4, 2.7, 2], [0, 17.4, -6, 1.75, 2.5]);

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const px = ox - cx, py = oy - cy, pz = oz - cz, b = px * dx + py * dy + pz * dz, c = px * px + py * py + pz * pz - r * r, disc = b * b - c;
  if (disc < 0) return Infinity; const t = -b - Math.sqrt(disc); return t >= 0 ? t : (-b + Math.sqrt(disc) >= 0 ? 0 : Infinity);
}

export class Boss {
  constructor(match) {
    this.m = match; this.state = 'sleep'; this.armed = true; this.hp = this.max = BOSS.hp; this.t = 0; this.ph = 0; this.x = BOSS.x; this.z = BOSS.z; this.y = 0; this.yaw = 0;
    this.byPlayer = 0; this.flash = 0; this.cdSmash = 0; this.cdThrow = 4; this.cdRoar = 12; this.goal = null; this.hitDone = false;
    const G = geos();
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true }); this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const mesh = (g, mat = this.mat) => { const o = new THREE.Mesh(g, mat); o.castShadow = mat === this.mat; return o; };
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ';
    this.torso = new THREE.Group(); this.torso.position.y = HIP; this.torso.add(mesh(G.torso), mesh(G.glow, this.glowMat));
    this.legs = [-1, 1].map((s) => { const p = new THREE.Group(); p.position.set(s * 3.6, HIP, 0); p.add(mesh(G.leg)); this.root.add(p); return p; });
    this.arms = [-1, 1].map((s) => { const p = new THREE.Group(); p.position.set(s * SHX, SHY, -0.2); p.rotation.z = s * 0.08; p.add(mesh(G.arm)); this.torso.add(p); return p; });
    this.root.add(this.torso); this.root.visible = false; match.scene.add(this.root);
    // pedra arremessada e aviso vermelho no chão
    this.rock = mesh(G.rock); this.rock.visible = false; this.rock.frustumCulled = false; match.scene.add(this.rock); this.shot = null;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(5.2, 7, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.8, depthWrite: false })); this.ring.visible = false; this.ring.renderOrder = 6; match.scene.add(this.ring);
    this.bar = document.getElementById('bossbar');
  }

  get alive() { return this.state !== 'sleep' && this.state !== 'die' && this.state !== 'gone'; }

  // ---------- o segredo ----------
  watch() {
    const p = this.m.player; if (!p.alive || p.state === 'plane') return;
    const d = Math.hypot(p.pos.x - BOSS.x, p.pos.z - BOSS.z), low = p.state === 'ground' || p.state === 'vehicle' || p.pos.y - this.m.world.height(p.pos.x, p.pos.z) < 80;
    if (d > BOSS.radius + 50) this.armed = true;
    else if (d < BOSS.radius && this.armed && low) {
      this.armed = false; // um sorteio por visita
      const sure = !!(SAVE.codes.ADM && SAVE.settings.bossTest);
      if (sure || Math.random() < BOSS.chance) this.emerge();
    }
  }

  emerge() {
    if (this.state !== 'sleep') return;
    const W = this.m.world, l = Math.hypot(BOSS.x, BOSS.z) || 1, ux = BOSS.x / l, uz = BOSS.z / l; // para fora da ilha
    let x = BOSS.x + ux * 60, z = BOSS.z + uz * 60;
    for (let d = 25; d <= 260; d += 6) { const px = BOSS.x + ux * d, pz = BOSS.z + uz * d; if (W.height(px, pz) < -3) { x = px + ux * 8; z = pz + uz * 8; break; } }
    this.x = x; this.z = z; this.floor = this.ground(x, z); this.y = this.floor - 27; this.yaw = Math.atan2(ux, uz); // olhando para a ilha
    this.state = 'rise'; this.t = 0; this.root.visible = true; this.goal = { x: BOSS.x, z: BOSS.z }; this.sync();
    this.m.hud.banner('ALGO SAIU DO MAR…', BOSS.name.toUpperCase() + ' · marcado no mapa', 5200); this.sound('roar', 260, 1);
    this.bar && this.bar.classList.add('on'); this.m.hud.root.dataset.boss = '1'; this.updateBar();
  }

  ground(x, z) { return Math.max(this.m.world.height(x, z), -SINK); }
  sound(name, reach, vol = 1) { const p = this.m.player.pos, d = Math.hypot(p.x - this.x, p.z - this.z), v = vol / (1 + d / reach); if (v > 0.08) Audio.play(name, Math.min(1, v)); }
  shake(k, x = this.x, z = this.z, reach = 110) { const pc = this.m.pc; if (!pc) return; const p = this.m.player.pos, d = Math.hypot(p.x - x, p.z - z), v = k * clamp(1 - d / reach, 0, 1); if (v > 0.03) pc.shake = Math.max(pc.shake || 0, v); }
  // ponto local (frente = -z) para o mundo
  world(lx, ly, lz, out) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); out[0] = this.x + lx * c + lz * s; out[1] = this.y + ly; out[2] = this.z - lx * s + lz * c; return out; }

  // ---------- acertos ----------
  forEachHit(fn) {
    const w = [0, 0, 0];
    for (const h of HIT) { this.world(h[0], h[1], h[2], w); fn(w[0], w[1], w[2], h[3], h[4]); }
    for (let i = 0; i < 2; i++) { // braços acompanham a animação
      const s = i ? 1 : -1, rx = this.arms[i].rotation.x, c = Math.cos(rx), sn = Math.sin(rx);
      for (const [len, r] of [[4, 1.9], [10, 2.1], [15, 3.1]]) { this.world(s * (SHX + len * 0.08), HIP + SHY - c * len, -0.2 - sn * len, w); fn(w[0], w[1], w[2], r, 1); }
    }
  }
  rayHit(ox, oy, oz, dx, dy, dz, max) {
    if (!this.alive || raySphere(ox, oy, oz, dx, dy, dz, this.x, this.y + 14, this.z, 21) === Infinity) return null;
    let t = max, mul = 0;
    this.forEachHit((x, y, z, r, k) => { const h = raySphere(ox, oy, oz, dx, dy, dz, x, y, z, r); if (h < t) { t = h; mul = k; } });
    return mul ? { t, mul } : null;
  }
  distTo(x, y, z) { let best = Infinity; this.forEachHit((cx, cy, cz, r) => { const d = Math.hypot(x - cx, y - cy, z - cz) - r; if (d < best) best = d; }); return Math.max(0, best); }
  blast(x, y, z, radius, max, by) {
    if (!this.alive || Math.hypot(x - this.x, z - this.z) > radius + 20) return 0;
    const d = this.distTo(x, y, z); if (d >= radius) return 0;
    const done = this.damage(max * (1 - d / radius) * 3, by); if (by && by.isPlayer && done) this.m.hitMarker({ head: false, kill: !this.alive, dmg: done });
    return done;
  }
  damage(dmg, by) {
    if (!this.alive || !(dmg > 0)) return 0;
    dmg = Math.min(dmg, this.hp); this.hp -= dmg; this.flash = 0.12; if (by && by.isPlayer) this.byPlayer += dmg;
    this.updateBar(); if (this.hp <= 0.5) this.die();
    return dmg;
  }
  updateBar() { if (!this.bar) return; this.bar.querySelector('i').style.width = clamp((this.hp / this.max) * 100, 0, 100) + '%'; this.bar.querySelector('em').textContent = Math.ceil(this.hp); }

  die() {
    this.hp = 0; this.state = 'die'; this.t = 0; this.hitDone = false; this.ring.visible = false; this.rock.visible = false; this.shot = null;
    this.sound('roar', 260, 1); this.hideBar();
    const m = this.m;
    if (this.byPlayer >= this.max * 0.25) { earn('g', BOSS.gold); earn('d', BOSS.gems); m.hud.banner('COLOSSO DERROTADO!', `+${BOSS.gold} de ouro · +${BOSS.gems} diamantes · loot no chão`, 5200); }
    else m.hud.banner('O COLOSSO CAIU', 'Há loot no chão', 3800);
  }
  hideBar() { if (this.bar) this.bar.classList.remove('on'); if (this.m.hud.root) delete this.m.hud.root.dataset.boss; }
  dropLoot() {
    const L = [{ kind: 'weapon', id: 'falcao' }, { kind: 'weapon', id: 'ceifador' }, { kind: 'vest', lvl: 3 }, { kind: 'helmet', lvl: 3 }, { kind: 'cons', id: 'medkit', n: 2 }, { kind: 'cons', id: 'grenade', n: 3 }, { kind: 'ammo', type: 'medium', n: 90 }, { kind: 'ammo', type: 'heavy', n: 20 }];
    const W = this.m.world; let cx = this.x, cz = this.z;
    for (let k = 0; k < 40 && W.height(cx, cz) < 0.5; k++) { const l = Math.hypot(cx, cz) || 1; cx -= (cx / l) * 6; cz -= (cz / l) * 6; } // caiu no mar: o loot vai para a praia
    L.forEach((d, i) => { const a = (i / L.length) * TAU, x = cx + Math.cos(a) * 4.5, z = cz + Math.sin(a) * 4.5; this.m.loot.spawn(d, x, z, W.height(x, z)); });
  }

  // ---------- comportamento ----------
  target() {
    let best = null, bd = 140;
    const p = this.m.player; if (p.alive && (p.state === 'ground' || p.state === 'vehicle')) { const d = Math.hypot(p.pos.x - this.x, p.pos.z - this.z); if (d < bd) return { a: p, d }; }
    for (const a of this.m.actors) { if (!a.alive || a.isDummy || a.isPlayer || a.state !== 'ground') continue; const d = Math.hypot(a.pos.x - this.x, a.pos.z - this.z); if (d < Math.min(bd, 60)) { bd = d; best = { a, d }; } }
    return best;
  }
  pickGoal() {
    const W = this.m.world;
    for (let i = 0; i < 30; i++) {
      let x, z; if (Math.random() < 0.6) { const s = W.settlements[Math.floor(Math.random() * W.settlements.length)].def; x = s.x; z = s.z; } else { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 700; x = Math.cos(a) * r; z = Math.sin(a) * r; }
      if (W.height(x, z) > 0.5 && Math.hypot(x - this.x, z - this.z) > 180) return { x, z };
    }
    return { x: 0, z: 0 };
  }
  turn(x, z, dt) { // vira para o ponto; devolve o quanto ainda falta (rad)
    const want = Math.atan2(-(x - this.x), -(z - this.z)); let d = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    const step = clamp(d, -0.95 * dt, 0.95 * dt); this.yaw += step; return Math.abs(d - step);
  }
  walk(speed, dt) {
    this.x -= Math.sin(this.yaw) * speed * dt; this.z -= Math.cos(this.yaw) * speed * dt;
    const c0 = Math.cos(this.ph); this.ph += dt * speed * 0.66; const c1 = Math.cos(this.ph);
    if (speed > 0.2 && c0 > 0 !== c1 > 0) this.stomp(Math.sin(this.ph) > 0 ? -1 : 1);
  }
  stomp(side) { // o pé bateu no chão
    const w = this.world(side * 3.6, 0, -3, [0, 0, 0]), W = this.m.world, h = W.height(w[0], w[2]);
    if (h < 0) this.m.fx.splash(w[0], 0, w[2], 3.2); else this.m.fx.dust(w[0], h, w[2], 0xab9a72, 10, 3.6);
    this.sound('stomp', 45, 1); this.shake(0.55, w[0], w[2], 75);
    this.areaDamage(w[0], w[2], 4.5, 35);
  }
  hitActor(a, dmg) { const m = this.m; m.deathCause = 'pelo ' + BOSS.name; a.hurt(m, dmg, null, false, BOSS.name); m.deathCause = null; }
  areaDamage(x, z, radius, max) {
    for (const a of this.m.actors) {
      if (!a.alive || a.isDummy || !(a.state === 'ground' || a.state === 'vehicle')) continue;
      const d = Math.hypot(a.pos.x - x, a.pos.z - z); if (d >= radius || a.pos.y - this.m.world.height(a.pos.x, a.pos.z) > 7) continue;
      this.hitActor(a, max * (1 - (d / radius) * 0.55));
    }
  }
  slam() {
    const w = this.world(0, 0, -10, [0, 0, 0]), W = this.m.world, h = W.height(w[0], w[2]), m = this.m;
    m.fx.explosion(w[0], Math.max(h, 0), w[2]);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, x = w[0] + Math.cos(a) * 6, z = w[2] + Math.sin(a) * 6, y = W.height(x, z); if (y < 0) m.fx.splash(x, 0, z, 2.6); else m.fx.dust(x, y, z, 0xab9a72, 5, 3.4); }
    this.sound('boom', 80, 1); this.shake(1, w[0], w[2], 90);
    if (m.ice) m.ice.explode(w[0], h + 2, w[2], 13, 600);
    this.areaDamage(w[0], w[2], 12.5, 52);
  }
  launch(a) {
    const h = this.arms[1].children[0]; this.arms[1].updateWorldMatrix(true, true);
    const from = new THREE.Vector3(0, -19, -1.6).applyMatrix4(h.matrixWorld);
    const d = Math.hypot(a.pos.x - from.x, a.pos.z - from.z), T = clamp(d / 40, 0.9, 2.4);
    const tx = a.pos.x + (a.vel.x || 0) * T * 0.5, tz = a.pos.z + (a.vel.z || 0) * T * 0.5, ty = this.m.world.height(tx, tz);
    this.shot = { x: from.x, y: from.y, z: from.z, vx: (tx - from.x) / T, vz: (tz - from.z) / T, vy: (ty - from.y + 0.5 * ROCK_G * T * T) / T, t: 0, T };
    this.rock.visible = true; this.rock.position.copy(from);
    this.ring.position.set(tx, Math.max(ty, 0) + 0.25, tz); this.ring.visible = true; Audio.play('throw', 1);
  }
  updateRock(dt) {
    const s = this.shot; if (!s) return; s.t += dt; s.vy -= ROCK_G * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    this.rock.position.set(s.x, s.y, s.z); this.rock.rotation.x += dt * 4; this.rock.rotation.z += dt * 2.5;
    const h = Math.max(this.m.world.height(s.x, s.z), 0);
    if ((s.t > s.T * 0.5 && s.y <= h + 1) || s.t > s.T + 1.5) {
      this.m.fx.explosion(s.x, h + 0.5, s.z); const p = this.m.player.pos; Audio.playAt('boom', Math.hypot(p.x - s.x, p.z - s.z) * 0.5); this.shake(0.8, s.x, s.z, 40);
      if (this.m.ice) this.m.ice.explode(s.x, h + 1, s.z, 8, 400);
      this.areaDamage(s.x, s.z, 7.5, 40);
      this.shot = null; this.rock.visible = false; this.ring.visible = false;
    }
  }
  // empurra o jogador para fora das pernas
  solid() {
    const p = this.m.player; if (!p.alive || !(p.state === 'ground' || p.state === 'vehicle')) return;
    const w = [0, 0, 0];
    for (const s of [-1, 1]) {
      this.world(s * 3.6, 0, -0.6, w); if (p.pos.y > this.y + 8) continue;
      const dx = p.pos.x - w[0], dz = p.pos.z - w[2], d = Math.hypot(dx, dz), r = p.vehicle ? 4 : 2.8;
      if (d >= r) continue;
      const k = (r - d) / (d || 1), o = p.vehicle ? p.vehicle.pos : p.pos; o.x += dx * k || r; o.z += dz * k;
      if (p.vehicle) { p.vehicle.speed *= -0.35; p.pos.copy(p.vehicle.pos); }
    }
  }

  pose(dt, speed) { // pernas, braços e tronco quando está andando ou parado
    const s = Math.sin(this.ph), c = Math.cos(this.ph), k = Math.min(1, speed / 2.5), k8 = Math.min(1, dt * 6), breath = Math.sin(this.m.time * 1.3) * 0.12;
    for (let i = 0; i < 2; i++) {
      const sd = i ? -1 : 1, leg = this.legs[i], arm = this.arms[i];
      leg.rotation.x += (s * sd * 0.42 * k - leg.rotation.x) * k8; leg.position.y = HIP + Math.max(0, c * sd) * 1.3 * k;
      arm.rotation.x += (-s * sd * 0.3 * k + 0.06 - arm.rotation.x) * k8;
    }
    this.torso.position.y = HIP + Math.abs(c) * 0.55 * k + breath; this.torso.rotation.x += (-0.08 - this.torso.rotation.x) * k8; this.torso.rotation.z = s * 0.045 * k; this.torso.rotation.y = s * 0.07 * k;
  }

  update(dt) {
    if (this.state === 'sleep') { this.watch(); return; }
    this.updateRock(dt);
    if (this.state === 'gone') return;
    this.t += dt; this.cdSmash -= dt; this.cdThrow -= dt; this.cdRoar -= dt;
    if (this.flash > 0) this.flash -= dt; this.mat.emissive.setScalar(this.flash > 0 ? 0.16 : 0);
    this.glowMat.color.setScalar(this.state === 'die' ? Math.max(0.15, 1 - this.t / 2) : 0.9 + Math.sin(this.m.time * 4) * 0.1);
    let speed = 0;
    if (this.state === 'rise') {
      const k = smooth(this.t / 7); this.y = this.floor - 27 * (1 - k); this.shake(0.35, this.x, this.z, 200);
      this.foam = (this.foam || 0) - dt; if (this.foam <= 0) { this.foam = 0.12; const a = Math.random() * TAU, r = 3 + Math.random() * 8; this.m.fx.splash(this.x + Math.cos(a) * r, 0, this.z + Math.sin(a) * r, 3.5); }
      this.pose(dt, 0); for (const arm of this.arms) arm.rotation.x = mix(2.6, 0.06, (this.t - 3.5) / 3);
      if (this.t >= 7) { this.state = 'walk'; this.t = 0; this.sound('roar', 260, 1); }
    } else if (this.state === 'walk') {
      const tg = this.target();
      if (tg) {
        const off = this.turn(tg.a.pos.x, tg.a.pos.z, dt);
        if (tg.d < 16 && off < 0.7 && this.cdSmash <= 0) { this.state = 'smash'; this.t = 0; this.hitDone = false; }
        else if (tg.d > 22 && tg.d < 130 && off < 0.5 && this.cdThrow <= 0 && !this.shot) { this.state = 'throw'; this.t = 0; this.hitDone = false; this.victim = tg.a; }
        else if (tg.d > 9 && off < 1.3) speed = 5 * Math.max(0.3, Math.cos(off));
      } else {
        if (!this.goal || Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < 14) this.goal = this.pickGoal();
        const off = this.turn(this.goal.x, this.goal.z, dt); if (off < 1.3) speed = 3.6 * Math.max(0.3, Math.cos(off));
      }
      this.walk(speed, dt); this.pose(dt, speed);
      if (this.cdRoar <= 0) { this.cdRoar = 14 + Math.random() * 10; this.sound('roar', 140, 0.8); }
    } else if (this.state === 'smash') {
      const u = this.t / 1.7;
      const arm = u < 0.55 ? mix(0.06, 2.75, u / 0.55) : u < 0.68 ? mix(2.75, 0.55, (u - 0.55) / 0.13) : mix(0.55, 0.06, (u - 0.8) / 0.2);
      const lean = u < 0.55 ? mix(-0.08, 0.2, u / 0.55) : u < 0.68 ? mix(0.2, -0.5, (u - 0.55) / 0.13) : mix(-0.5, -0.08, (u - 0.8) / 0.2);
      this.pose(dt, 0); for (const a of this.arms) a.rotation.x = arm; this.torso.rotation.x = lean;
      if (!this.hitDone && u >= 0.66) { this.hitDone = true; this.slam(); }
      if (u >= 1) { this.state = 'walk'; this.t = 0; this.cdSmash = 2.6; }
    } else if (this.state === 'throw') {
      const u = this.t / 1.9, a = this.arms[1];
      this.pose(dt, 0);
      a.rotation.x = u < 0.5 ? mix(0.06, -2.3, u / 0.5) : u < 0.68 ? mix(-2.3, 1.9, (u - 0.5) / 0.18) : mix(1.9, 0.06, (u - 0.75) / 0.25);
      this.torso.rotation.y = u < 0.5 ? mix(0, -0.45, u / 0.5) : mix(-0.45, 0, (u - 0.5) / 0.3);
      if (this.victim && this.victim.alive) this.turn(this.victim.pos.x, this.victim.pos.z, dt);
      if (!this.hitDone) {
        a.updateWorldMatrix(true, true); this.rock.position.set(0, -19, -1.6).applyMatrix4(a.children[0].matrixWorld); this.rock.visible = u > 0.15;
        if (u >= 0.62) { this.hitDone = true; if (this.victim && this.victim.alive) this.launch(this.victim); else this.rock.visible = false; }
      }
      if (u >= 1) { this.state = 'walk'; this.t = 0; this.cdThrow = 6.5 + Math.random() * 3; }
    } else if (this.state === 'die') {
      const k = smooth(this.t / 2.8); this.root.rotation.x = -1.45 * k * k; for (const a of this.arms) a.rotation.x += (1.2 - a.rotation.x) * Math.min(1, dt * 2);
      if (!this.hitDone && this.t > 2.7) { this.hitDone = true; const w = this.world(0, 0, -16, [0, 0, 0]); this.m.fx.explosion(w[0], Math.max(this.m.world.height(w[0], w[2]), 0), w[2]); this.sound('boom', 120, 1); this.shake(1, w[0], w[2], 160); this.dropLoot(); }
      if (this.t > 7) this.y -= dt * 2.4;
      if (this.t > 12) { this.state = 'gone'; this.root.visible = false; return; }
    }
    if (this.state !== 'rise' && this.state !== 'die') this.y += (this.ground(this.x, this.z) - this.y) * Math.min(1, dt * 3);
    this.sync(); if (this.alive) this.solid();
  }
  sync() { this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = this.yaw; }

  dispose() {
    const S = this.m.scene; S.remove(this.root); S.remove(this.rock); S.remove(this.ring); this.hideBar();
    this.ring.geometry.dispose(); this.ring.material.dispose(); this.mat.dispose(); this.glowMat.dispose();
  }
}
