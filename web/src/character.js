// Personagem 3D articulado (pernas com joelho, braços com IK para empunhar armas).
import * as THREE from 'three';
import { box, cyl, sph, caps, part, merge, vcMat } from './geo.js';
import { CHARACTERS, OUTFITS, BACKPACKS, WSKINS } from './config.js';
import { buildWeapon } from './weapons3d.js';
import { clamp, lerp } from './util.js';

const L1 = 0.3, L2 = 0.3; // comprimento braço / antebraço
const geoCache = new Map();

const tone = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();

function makeGeos(ci, oi, bi = 0) {
  const C = CHARACTERS[ci], O = OUTFITS[oi], B = BACKPACKS[bi] || BACKPACKS[0];
  const jd = tone(O.jacket, 0.72), jl = tone(O.jacket, 1.18), pd = tone(O.pants, 0.7), pl = tone(O.pants, 1.15), sk = tone(C.skin, 0.86), ad = tone(O.accent, 0.8);
  const hairParts = [sph(0.118, C.hair, 0, 0.045, 0.012, 1, 0.62, 1.05), box(0.19, 0.035, 0.05, C.hair, 0, 0.065, -0.1)];
  if (C.style === 'buzz') hairParts.splice(0, hairParts.length, sph(0.112, C.hair, 0, 0.04, 0.008, 1, 0.5, 1.02));
  if (C.style === 'pony') hairParts.push(caps(0.035, 0.12, C.hair, 0, -0.02, 0.15, 0.5, 0, 0), sph(0.05, C.hair, 0, 0.05, 0.13), sph(0.03, O.accent, 0, 0.07, 0.115));
  if (C.style === 'spiky') for (let i = 0; i < 5; i++) hairParts.push(part(new THREE.ConeGeometry(0.04, 0.12, 5), C.hair, (i - 2) * 0.05, 0.14, -0.01 + (i % 2) * 0.04, 0, 0, (i - 2) * 0.18));
  if (C.style === 'bob') hairParts.push(box(0.27, 0.17, 0.2, C.hair, 0, -0.02, 0.05), box(0.05, 0.14, 0.04, C.hair, -0.12, -0.04, -0.06), box(0.05, 0.14, 0.04, C.hair, 0.12, -0.04, -0.06));
  const acc = [];
  if (C.acc === 'cap') acc.push(sph(0.124, O.accent, 0, 0.06, 0.0, 1, 0.55, 1.02), box(0.2, 0.014, 0.13, ad, 0, 0.045, -0.15), sph(0.014, '#ffffff', 0, 0.115, 0));
  if (C.acc === 'goggles') acc.push(box(0.27, 0.03, 0.26, '#1c1f24', 0, 0.055, 0.0), box(0.14, 0.05, 0.03, '#1c1f24', 0, 0.045, -0.115), cyl(0.045, 0.045, 0.03, 10, '#5fe8ff', -0.055, 0.05, -0.12, Math.PI / 2, 0, 0), cyl(0.045, 0.045, 0.03, 10, '#5fe8ff', 0.055, 0.05, -0.12, Math.PI / 2, 0, 0));
  if (C.acc === 'bandana') acc.push(box(0.255, 0.06, 0.245, O.accent, 0, 0.068, 0.01), box(0.05, 0.12, 0.03, O.accent, 0.04, 0.0, 0.135, 0, 0, 0.3), box(0.05, 0.1, 0.03, ad, -0.03, -0.0, 0.14, 0, 0, -0.2));
  if (C.acc === 'beanie') acc.push(sph(0.132, O.accent, 0, 0.06, 0.005, 1, 0.72, 1.05), box(0.245, 0.045, 0.235, ad, 0, 0.022, 0.0), sph(0.032, '#ffffff', 0, 0.15, 0.0));
  if (C.acc === 'medic') acc.push(box(0.255, 0.05, 0.245, '#f4f4f4', 0, 0.07, 0.01), box(0.05, 0.016, 0.012, '#d62a2a', 0, 0.072, -0.126), box(0.016, 0.05, 0.012, '#d62a2a', 0, 0.072, -0.126));
  if (C.acc === 'visor') acc.push(box(0.25, 0.03, 0.24, '#202328', 0, 0.075, 0.01), box(0.2, 0.018, 0.1, O.accent, 0, 0.065, -0.15), box(0.2, 0.04, 0.02, '#3fe0ff', 0, 0.03, -0.12));
  if (C.acc === 'headset') acc.push(box(0.24, 0.02, 0.03, '#25282e', 0, 0.12, 0.0), box(0.02, 0.1, 0.03, '#25282e', -0.1, 0.08, 0.0, 0, 0, 0.35), box(0.02, 0.1, 0.03, '#25282e', 0.1, 0.08, 0.0, 0, 0, -0.35), cyl(0.05, 0.05, 0.04, 10, '#2a2d33', -0.118, 0.0, 0.0, 0, 0, Math.PI / 2), cyl(0.05, 0.05, 0.04, 10, '#2a2d33', 0.118, 0.0, 0.0, 0, 0, Math.PI / 2), box(0.012, 0.012, 0.09, '#2a2d33', -0.1, -0.04, -0.07), sph(0.016, '#ff5a3a', -0.1, -0.04, -0.12));
  const eye = (x) => [box(0.034, 0.024, 0.01, '#ffffff', x, 0.014, -0.1), box(0.016, 0.02, 0.012, '#1b1b1b', x, 0.014, -0.104), box(0.045, 0.009, 0.012, C.hair, x, 0.04, -0.1)];
  const head = merge([sph(0.105, C.skin, 0, 0, 0, 1, 1.12, 1), ...hairParts, ...acc, ...eye(-0.04), ...eye(0.04),
    box(0.02, 0.032, 0.03, sk, 0, -0.008, -0.108), box(0.04, 0.008, 0.01, '#8a3b2f', 0, -0.048, -0.098), sph(0.026, C.skin, -0.103, 0.0, 0.0, 0.5, 1, 0.9), sph(0.026, C.skin, 0.103, 0.0, 0.0, 0.5, 1, 0.9)]);
  // mochila (variantes: forma + cores; índice 0 = visual original que segue a roupa)
  const pm = B.main || ad, pt = B.trim || O.accent, ps = B.strap || jd, pk = [];
  if (B.shape === 'big') pk.push(box(0.34, 0.46, 0.2, pm, 0, 0.34, 0.19), box(0.34, 0.08, 0.22, pt, 0, 0.58, 0.19), box(0.09, 0.22, 0.1, ps, -0.2, 0.27, 0.19), box(0.09, 0.22, 0.1, ps, 0.2, 0.27, 0.19), cyl(0.065, 0.065, 0.36, 8, pt, 0, 0.06, 0.2, 0, 0, Math.PI / 2));
  else if (B.shape === 'round') pk.push(sph(0.2, pm, 0, 0.34, 0.2, 1.05, 1.2, 0.75), box(0.32, 0.04, 0.2, pt, 0, 0.36, 0.2), sph(0.045, pt, 0, 0.5, 0.27), box(0.08, 0.2, 0.1, ps, -0.19, 0.28, 0.17), box(0.08, 0.2, 0.1, ps, 0.19, 0.28, 0.17));
  else if (B.shape === 'wings') { pk.push(box(0.26, 0.34, 0.12, pm, 0, 0.32, 0.16), box(0.08, 0.2, 0.1, ps, -0.19, 0.28, 0.17), box(0.08, 0.2, 0.1, ps, 0.19, 0.28, 0.17)); for (let i = 0; i < 3; i++) for (const sd of [-1, 1]) pk.push(box(0.24, 0.055, 0.02, i % 2 ? pt : pm, sd * (0.27 + i * 0.07), 0.56 - i * 0.09, 0.25, 0, sd * 0.25, sd * (-0.3 - i * 0.2))); }
  else pk.push(box(0.3, 0.38, 0.15, pm, 0, 0.32, 0.17), box(0.3, 0.07, 0.17, pt, 0, 0.52, 0.17), box(0.08, 0.2, 0.1, ps, -0.19, 0.28, 0.17), box(0.08, 0.2, 0.1, ps, 0.19, 0.28, 0.17), cyl(0.06, 0.06, 0.34, 8, B.main ? pt : '#d9d0b8', 0, 0.1, 0.19, 0, 0, Math.PI / 2));
  const packParts = pk;
  const torso = merge([box(0.36, 0.5, 0.2, O.jacket, 0, 0.3, 0), box(0.37, 0.06, 0.21, O.pants, 0, 0.06, 0), box(0.4, 0.045, 0.215, '#24262b', 0, 0.1, 0), box(0.05, 0.04, 0.22, '#e0b84a', 0, 0.1, -0.005),
    box(0.1, 0.1, 0.05, '#3a3f47', -0.14, 0.1, -0.12), box(0.1, 0.1, 0.05, '#3a3f47', 0.14, 0.1, -0.12),
    cyl(0.05, 0.055, 0.1, 8, C.skin, 0, 0.58, 0), box(0.3, 0.05, 0.17, jl, 0, 0.55, 0), box(0.014, 0.38, 0.01, '#e8e8e8', 0, 0.3, -0.103),
    box(0.1, 0.1, 0.02, jd, -0.09, 0.36, -0.105), box(0.1, 0.03, 0.025, O.accent, -0.09, 0.405, -0.106), box(0.1, 0.1, 0.02, jd, 0.09, 0.36, -0.105), box(0.1, 0.03, 0.025, O.accent, 0.09, 0.405, -0.106),
    box(0.36, 0.035, 0.205, O.accent, 0, 0.5, 0), box(0.16, 0.075, 0.1, jl, -0.19, 0.55, 0), box(0.16, 0.075, 0.1, jl, 0.19, 0.55, 0),
    ...packParts,
    box(0.05, 0.36, 0.215, '#2a2d33', -0.1, 0.34, 0), box(0.05, 0.36, 0.215, '#2a2d33', 0.1, 0.34, 0)]);
  const vest = merge([box(0.42, 0.4, 0.26, '#2c3036', 0, 0.33, 0), box(0.3, 0.22, 0.02, '#4a525c', 0, 0.37, -0.14), box(0.3, 0.12, 0.02, '#3a414a', 0, 0.2, -0.14), box(0.1, 0.08, 0.02, O.accent, 0, 0.24, -0.15), box(0.09, 0.08, 0.04, '#3a414a', -0.14, 0.14, -0.14), box(0.09, 0.08, 0.04, '#3a414a', 0.14, 0.14, -0.14), box(0.43, 0.03, 0.27, '#ff7a1f', 0, 0.5, 0)]);
  const helmet = merge([sph(0.145, '#4a5a3e', 0, 0.02, 0, 1, 0.78, 1.08), box(0.22, 0.014, 0.06, '#2a3228', 0, 0.0, -0.13), box(0.06, 0.04, 0.03, O.accent, 0, 0.07, -0.14), box(0.015, 0.1, 0.02, '#2a3228', -0.125, -0.04, -0.02), box(0.015, 0.1, 0.02, '#2a3228', 0.125, -0.04, -0.02), box(0.05, 0.05, 0.1, '#2a3228', 0, 0.12, 0.0)]);
  const uarm = merge([caps(0.056, 0.17, O.jacket, 0, -0.15, 0), sph(0.072, jl, 0, 0, 0), box(0.12, 0.035, 0.12, O.accent, 0, -0.04, 0, 0, 0, 0)]);
  const farm = merge([caps(0.05, 0.17, O.jacket, 0, -0.15, 0), cyl(0.056, 0.056, 0.045, 8, O.accent, 0, -0.26, 0), sph(0.056, '#2a2c32', 0, -0.31, 0, 1, 1.05, 1), box(0.075, 0.025, 0.08, '#1c1e22', 0, -0.285, 0), sph(0.06, jd, 0, -0.03, 0.0, 1, 0.5, 1)]);
  const thigh = merge([caps(0.097, 0.28, O.pants, 0, -0.235, 0), box(0.11, 0.13, 0.04, pl, 0, -0.2, -0.085), box(0.112, 0.03, 0.045, pd, 0, -0.14, -0.085), sph(0.1, pd, 0, -0.01, 0, 1, 0.6, 1)]);
  const shin = merge([caps(0.082, 0.3, O.pants, 0, -0.235, 0), box(0.12, 0.11, 0.035, '#2c2f36', 0, -0.06, -0.075), cyl(0.088, 0.09, 0.06, 8, '#2a2f33', 0, -0.37, 0),
    box(0.125, 0.12, 0.3, '#5a3a24', 0, -0.43, -0.05), box(0.13, 0.034, 0.31, '#e8e0d0', 0, -0.495, -0.05), sph(0.062, '#5a3a24', 0, -0.44, -0.2, 1, 0.8, 1), box(0.06, 0.012, 0.1, O.accent, 0, -0.372, -0.06)]);
  return { head, torso, vest, helmet, uarm, farm, thigh, shin };
}

// Recolore uma arma (cores por vértice, só naquela instância): cores vivas viram o 'accent' da skin, as demais seguem a cor base.
export function skinWeapon(w, si) {
  if (!w) return; const col = w.mesh.geometry.attributes.color, a = col.array;
  if (!w.orig) w.orig = a.slice();
  const sk = WSKINS[si | 0] || WSKINS[0];
  if (!sk.base) a.set(w.orig);
  else {
    const base = new THREE.Color(sk.base), acc = new THREE.Color(sk.accent), c = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };
    for (let i = 0; i < a.length; i += 3) {
      c.setRGB(w.orig[i], w.orig[i + 1], w.orig[i + 2]).getHSL(hsl);
      if (hsl.s > 0.5 && hsl.l > 0.18) { const k = 0.75 + hsl.l * 0.5; a[i] = Math.min(1, acc.r * k); a[i + 1] = Math.min(1, acc.g * k); a[i + 2] = Math.min(1, acc.b * k); }
      else { const k = 0.45 + hsl.l * 1.9; a[i] = Math.min(1, base.r * k); a[i + 1] = Math.min(1, base.g * k); a[i + 2] = Math.min(1, base.b * k); }
    }
  }
  col.needsUpdate = true;
}

const mk = (g, shadow = true) => { const m = new THREE.Mesh(g, vcMat()); m.castShadow = shadow; return m; };
const DOWN = new THREE.Vector3(0, -1, 0);
const _d = new THREE.Vector3(), _p = new THREE.Vector3(), _u = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3();
const _q = new THREE.Quaternion(), _t = new THREE.Vector3(), _pole = new THREE.Vector3();

// IK de 2 ossos no espaço do pai do ombro.
function ik(sh, el, target, pole) {
  _d.copy(target).sub(sh.position);
  const dist = clamp(_d.length(), 0.08, (L1 + L2) * 0.995);
  _d.normalize();
  const cosA = (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist);
  const ang = Math.acos(clamp(cosA, -1, 1));
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_p.lengthSq() < 1e-6) _p.set(0, -1, 0);
  _p.normalize();
  _u.copy(_d).multiplyScalar(Math.cos(ang)).addScaledVector(_p, Math.sin(ang));
  _e.copy(sh.position).addScaledVector(_u, L1);
  _t.copy(sh.position).addScaledVector(_d, dist);
  _f.copy(_t).sub(_e).normalize();
  sh.quaternion.setFromUnitVectors(DOWN, _u);
  _q.copy(sh.quaternion).invert();
  _f.applyQuaternion(_q);
  el.quaternion.setFromUnitVectors(DOWN, _f);
}

// Zumbi: material esverdeado compartilhado
let _zmat = null;
export function zombify(char) {
  if (!_zmat) { _zmat = vcMat().clone(); _zmat.color.set('#8fcf7a'); _zmat.emissive = new THREE.Color('#0b1a08'); }
  char.root.traverse((o) => { if (o.isMesh) o.material = _zmat; });
}

export class Character {
  constructor(ci = 0, oi = 0, opts = {}) {
    this.ci = ci; this.oi = oi; this.bi = opts.pack | 0; this.wskin = opts.wskin | 0;
    const key = ci + '_' + oi + '_' + this.bi;
    if (!geoCache.has(key)) geoCache.set(key, makeGeos(ci, oi, this.bi));
    const G = geoCache.get(key);
    const root = (this.root = new THREE.Group()); root.rotation.order = 'YXZ';
    const hips = (this.hips = new THREE.Group()); hips.position.y = 0.93; root.add(hips);
    const upper = (this.upper = new THREE.Group()); hips.add(upper);
    upper.add(mk(G.torso));
    const head = (this.head = new THREE.Group()); head.position.y = 0.68; upper.add(head); head.add(mk(G.head));
    this.vest = mk(G.vest); this.vest.visible = false; upper.add(this.vest);
    this.helmet = mk(G.helmet); this.helmet.visible = false; this.helmet.position.y = 0.0; head.add(this.helmet);
    const arm = (side) => {
      const sh = new THREE.Group(); sh.position.set(side * 0.235, 0.5, 0); upper.add(sh);
      sh.add(mk(G.uarm));
      const el = new THREE.Group(); el.position.y = -L1; sh.add(el); el.add(mk(G.farm));
      return { sh, el };
    };
    const leg = (side) => {
      const th = new THREE.Group(); th.position.set(side * 0.1, 0, 0); hips.add(th); th.add(mk(G.thigh));
      const sn = new THREE.Group(); sn.position.y = -0.47; th.add(sn); sn.add(mk(G.shin));
      return { th, sn };
    };
    this.armL = arm(-1); this.armR = arm(1); this.legL = leg(-1); this.legR = leg(1);
    this.holder = new THREE.Group(); this.holder.position.set(0.07, 0.34, -0.14); upper.add(this.holder);
    this.weapon = null; this.weaponId = null;
    this.phase = 0; this.speedS = 0; this.t = Math.random() * 10; this.deadT = 0; this.lean = 0;
    root.scale.setScalar(CHARACTERS[ci].build);
  }

  setWeapon(id) {
    if (id === this.weaponId) return;
    if (this.weapon) { this.holder.remove(this.weapon.mesh); }
    this.weaponId = id; this.weapon = id ? (this.cache = this.cache || {})[id] || (this.cache[id] = buildWeapon(id)) : null;
    if (this.weapon) { this.holder.add(this.weapon.mesh); this.applyWSkin(); }
  }

  setWSkin(si) { this.wskin = si | 0; this.applyWSkin(); }
  // Recolore a arma na mão (cores por vértice, só nesta instância): cores vivas viram o 'accent' da skin, as demais seguem a cor base
  applyWSkin() { skinWeapon(this.weapon, this.wskin); }

  // Emotes: poses procedurais (braços, pernas e tronco) por t segundos
  doEmote(id, t, hipsY) {
    const { upper, head, armL, armR, legL, legR } = this; this.holder.visible = false;
    const arms = (lx, lz, rx, rz, le, re) => { armL.sh.rotation.set(lx, 0, lz); armR.sh.rotation.set(rx, 0, rz); armL.el.rotation.set(0, 0, le); armR.el.rotation.set(0, 0, re); };
    const k = Math.min(1, t * 6); // entrada suave
    if (id === 'dance') {
      const b = Math.sin(t * 9) * k; hipsY = 0.93 - Math.abs(b) * 0.07; upper.rotation.y = Math.sin(t * 4.5) * 0.5 * k; head.rotation.z = Math.sin(t * 4.5) * 0.18 * k;
      arms(0, -2.4 + Math.sin(t * 9) * 0.4 * k, 0, 2.4 + Math.sin(t * 9 + Math.PI) * 0.4 * k, -0.4, 0.4);
      legL.th.rotation.x = b * 0.5; legR.th.rotation.x = -b * 0.5; legL.sn.rotation.x = -Math.max(0, -b) * 0.9; legR.sn.rotation.x = -Math.max(0, b) * 0.9;
    } else if (id === 'wave') {
      upper.rotation.z = Math.sin(t * 3) * 0.04; head.rotation.z = 0.12 * k;
      arms(0.05, -0.08, 0, 2.55 * k + (1 - k) * 0.06, 0, Math.sin(t * 9) * 0.55 * k);
    } else if (id === 'cheer') {
      const j = Math.abs(Math.sin(t * 5)) * k; hipsY = 0.93 + j * 0.16; upper.rotation.x = -0.1 * k;
      arms(0, -2.65 + Math.sin(t * 10) * 0.22 * k, 0, 2.65 - Math.sin(t * 10 + 1) * 0.22 * k, -0.3, 0.3);
      legL.th.rotation.x = -j * 0.35; legR.th.rotation.x = -j * 0.35; legL.sn.rotation.x = -j * 0.7; legR.sn.rotation.x = -j * 0.7;
    } else if (id === 'salute') {
      upper.rotation.x = -0.03 * k; head.rotation.x = -0.05 * k; const tw = Math.sin(t * 3) * 0.04 * k;
      arms(0.05, -0.1, 0.6 * k, 1.25 * k, 0, 2.15 * k + tw);
    } else if (id === 'clap') {
      const c = (Math.sin(t * 13) * 0.5 + 0.5) * k; hipsY = 0.93 - Math.abs(Math.sin(t * 6.5)) * 0.02 * k; head.rotation.x = 0.06 * k;
      arms(1.25 * k, -0.28 * k + c * 0.42, 1.25 * k, 0.28 * k - c * 0.42, 0.95 * k, -0.95 * k);
    } else if (id === 'spin') {
      this.hips.rotation.y = t * 7.5; hipsY = 0.93 + Math.abs(Math.sin(t * 3.75)) * 0.05 * k; arms(0, -1.35 * k, 0, 1.35 * k, -0.15, 0.15);
      legL.th.rotation.z = -0.12 * k; legR.th.rotation.z = 0.12 * k;
    } else if (id === 'shrug') {
      const s2 = (0.5 + 0.5 * Math.sin(t * 4)) * k; upper.rotation.z = Math.sin(t * 2) * 0.03 * k; head.rotation.z = Math.sin(t * 2) * 0.12 * k; hipsY = 0.93;
      arms(0.35 * k, -0.55 * k, 0.35 * k, 0.55 * k, 1.5 * k + s2 * 0.15, -1.5 * k - s2 * 0.15); upper.rotation.x = -0.04 * k;
    } else { // flex
      const pump = Math.sin(t * 6) * 0.14 * k; hipsY = 0.93 - 0.02; upper.rotation.x = 0.08 * k; head.rotation.x = -0.1 * k;
      arms(0, -1.5 * k, 0, 1.5 * k, -1.9 * k - pump, 1.9 * k + pump); legL.th.rotation.z = -0.14 * k; legR.th.rotation.z = 0.14 * k;
    }
    return hipsY;
  }

  setArmor(vest, helmet) { this.vest.visible = vest > 0; this.helmet.visible = helmet > 0; }

  muzzleWorld(out) { if (!this.weapon) return out.set(0, 1.4, 0); this.weapon.muzzle.getWorldPosition(out); return out; }

  // st: { mode, speed, crouch, pitch, recoil, healing, fallPitch, dt }
  update(dt, st) {
    this.t += dt;
    const mode = st.mode, speed = st.speed || 0;
    this.speedS += (speed - this.speedS) * Math.min(1, dt * 10);
    const sp = this.speedS;
    if (sp > 0.2) this.phase += dt * (3.2 + sp * 1.25);
    const amp = clamp(sp / 5.5, 0, 1.15), ph = this.phase;
    const { hips, upper, head, armL, armR, legL, legR, root } = this;
    // reset
    root.rotation.set(0, root.rotation.y, 0); root.position.y = st.rootY || 0;
    hips.rotation.set(0, 0, 0); upper.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0);
    legL.th.rotation.set(0, 0, 0); legR.th.rotation.set(0, 0, 0); legL.sn.rotation.set(0, 0, 0); legR.sn.rotation.set(0, 0, 0);
    let hipsY = 0.93;
    const armed = !!this.weapon && (mode === 'ground' || mode === 'idle');
    this.holder.visible = armed;
    if (st.relaxed) { this.holder.position.set(0.2, 0.2, -0.06); this.holder.rotation.set(-0.75, 0.2, 0); }
    else { this.holder.position.set(0.07, 0.34, -0.14 + (st.recoil || 0) * 0.06); this.holder.rotation.set((st.recoil || 0) * 0.07, 0, 0); }

    if (mode === 'ground' || mode === 'idle') {
      const crouch = st.crouch ? 1 : 0;
      this.lean += ((st.crouch ? 1 : 0) - this.lean) * Math.min(1, dt * 12);
      const cr = this.lean;
      hipsY = lerp(0.93, 0.66, cr) - Math.abs(Math.sin(ph)) * 0.035 * amp;
      const a = Math.sin(ph) * 0.85 * amp, b = Math.sin(ph + Math.PI) * 0.85 * amp;
      legL.th.rotation.x = a + cr * 1.0; legR.th.rotation.x = b + cr * 1.0;
      legL.sn.rotation.x = -(Math.max(0, -Math.sin(ph + 0.6)) * 1.1 * amp) - cr * 1.7;
      legR.sn.rotation.x = -(Math.max(0, Math.sin(ph + 0.6)) * 1.1 * amp) - cr * 1.7;
      const breathe = Math.sin(this.t * 1.8) * 0.012;
      upper.rotation.x = cr * 0.25 + breathe + (amp > 0.5 ? 0.08 : 0);
      if (armed) {
        const pitch = clamp(st.pitch || 0, -1.2, 1.2) * 0.8;
        upper.rotation.x += pitch;
        head.rotation.x = -pitch * 0.35 + (st.pitch || 0) * 0.3;
        const w = this.weapon;
        _t.copy(w.grip).applyEuler(this.holder.rotation).add(this.holder.position);
        ik(armR.sh, armR.el, _t, _pole.set(0.5, -1, 0.3));
        _t.copy(w.fore).applyEuler(this.holder.rotation).add(this.holder.position);
        ik(armL.sh, armL.el, _t, _pole.set(-0.5, -1, 0.2));
      } else if (st.healing) {
        armR.sh.rotation.x = 1.25; armR.el.rotation.x = 1.4; armL.sh.rotation.x = 0.2;
      } else if (st.zombie) { // braços esticados à frente, tronco curvado
        armL.sh.rotation.set(1.45 + Math.sin(this.t * 2.1) * 0.08, 0, -0.08); armR.sh.rotation.set(1.45 + Math.sin(this.t * 2.1 + 1) * 0.08, 0, 0.08); armL.el.rotation.set(0.12, 0, 0); armR.el.rotation.set(0.12, 0, 0);
        upper.rotation.x += 0.22 + (st.recoil || 0) * 0.45; head.rotation.x = 0.28; upper.rotation.z = Math.sin(ph * 0.5) * 0.06 * amp;
      } else {
        armL.sh.rotation.x = b * 0.7; armR.sh.rotation.x = a * 0.7; armL.el.rotation.x = 0.25; armR.el.rotation.x = 0.25;
        armL.sh.rotation.z = -0.06; armR.sh.rotation.z = 0.06;
      }
    } else if (mode === 'sit' || mode === 'drive') {
      hipsY = 0.5;
      legL.th.rotation.x = legR.th.rotation.x = 1.5; legL.sn.rotation.x = legR.sn.rotation.x = -1.5;
      if (mode === 'sit') {
        armL.sh.rotation.x = armR.sh.rotation.x = 0.8; armL.el.rotation.x = armR.el.rotation.x = 0.9;
        upper.rotation.x = Math.sin(this.t * 1.3) * 0.015;
      } else {
        armL.sh.rotation.x = armR.sh.rotation.x = 1.15; armL.el.rotation.x = armR.el.rotation.x = 0.5;
        armL.sh.rotation.z = -0.15; armR.sh.rotation.z = 0.15;
        upper.rotation.y = (st.steer || 0) * 0.25;
      }
    } else if (mode === 'fall') {
      hips.rotation.x = st.fallPitch != null ? st.fallPitch : -1.45;
      hipsY = 0.75;
      const fl = Math.sin(this.t * 14) * 0.08;
      armL.sh.rotation.z = -1.25 + fl; armR.sh.rotation.z = 1.25 - fl; armL.sh.rotation.x = armR.sh.rotation.x = 0.5;
      armL.el.rotation.x = armR.el.rotation.x = 0.5;
      legL.th.rotation.z = -0.2; legR.th.rotation.z = 0.2; legL.th.rotation.x = legR.th.rotation.x = -0.25;
      legL.sn.rotation.x = legR.sn.rotation.x = -0.5 + fl;
      head.rotation.x = 0.7;
    } else if (mode === 'chute') {
      armL.sh.rotation.x = armR.sh.rotation.x = Math.PI * 0.82; armL.sh.rotation.z = -0.25; armR.sh.rotation.z = 0.25;
      armL.el.rotation.x = armR.el.rotation.x = 0.35;
      legL.th.rotation.x = 0.15 + Math.sin(this.t * 1.7) * 0.1; legR.th.rotation.x = 0.1 + Math.sin(this.t * 1.5 + 1) * 0.1;
      legL.sn.rotation.x = legR.sn.rotation.x = -0.3;
      upper.rotation.z = (st.bank || 0) * 0.2;
    } else if (mode === 'dead') {
      this.deadT = Math.min(1, this.deadT + dt * 1.6);
      const k = this.deadT * this.deadT * (3 - 2 * this.deadT);
      root.rotation.x = k * 1.5;
      root.position.y = (st.rootY || 0) + k * 0.16;
      armL.sh.rotation.z = -0.7 * k; armR.sh.rotation.z = 0.7 * k; legL.th.rotation.z = -0.15 * k; legR.th.rotation.z = 0.15 * k;
      this.holder.visible = false;
    }
    if (st.emote && (mode === 'ground' || mode === 'idle')) hipsY = this.doEmote(st.emote, st.emoteT || 0, hipsY);
    if (mode !== 'dead') this.deadT = 0;
    hips.position.y = hipsY;
  }
}
