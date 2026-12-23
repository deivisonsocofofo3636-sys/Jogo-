// Personagem 3D articulado (pernas com joelho, braços com IK para empunhar armas).
import * as THREE from 'three';
import { box, cyl, sph, caps, part, merge, vcMat } from './geo.js';
import { charMat } from './gfx.js';
import { CHARACTERS, OUTFITS, BACKPACKS, WSKINS, WEAPONS } from './config.js';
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
    box(0.07, 0.045, 0.016, '#e0b84a', 0, 0.4, -0.11), box(0.05, 0.09, 0.035, '#1d2026', 0.135, 0.43, -0.112), cyl(0.006, 0.006, 0.12, 5, '#111', 0.15, 0.52, -0.1), sph(0.012, O.accent, 0.15, 0.58, -0.1),
    box(0.06, 0.09, 0.07, '#3a3f47', -0.2, 0.08, -0.02), box(0.06, 0.09, 0.07, '#3a3f47', 0.2, 0.08, -0.02), box(0.13, 0.07, 0.04, '#2a2d33', 0, 0.09, 0.115),
    box(0.3, 0.1, 0.19, tone(O.jacket, 0.9), 0, 0.64, 0.0), box(0.04, 0.26, 0.012, '#d6d6d6', -0.15, 0.3, -0.105), box(0.04, 0.26, 0.012, '#d6d6d6', 0.15, 0.3, -0.105),
    ...packParts,
    box(0.05, 0.36, 0.215, '#2a2d33', -0.1, 0.34, 0), box(0.05, 0.36, 0.215, '#2a2d33', 0.1, 0.34, 0)]);
  const vest = merge([box(0.42, 0.4, 0.26, '#2c3036', 0, 0.33, 0), box(0.3, 0.22, 0.02, '#4a525c', 0, 0.37, -0.14), box(0.3, 0.12, 0.02, '#3a414a', 0, 0.2, -0.14), box(0.1, 0.08, 0.02, O.accent, 0, 0.24, -0.15), box(0.09, 0.08, 0.04, '#3a414a', -0.14, 0.14, -0.14), box(0.09, 0.08, 0.04, '#3a414a', 0.14, 0.14, -0.14), box(0.43, 0.03, 0.27, '#ff7a1f', 0, 0.5, 0)]);
  const helmet = merge([sph(0.145, '#4a5a3e', 0, 0.02, 0, 1, 0.78, 1.08), box(0.22, 0.014, 0.06, '#2a3228', 0, 0.0, -0.13), box(0.06, 0.04, 0.03, O.accent, 0, 0.07, -0.14), box(0.015, 0.1, 0.02, '#2a3228', -0.125, -0.04, -0.02), box(0.015, 0.1, 0.02, '#2a3228', 0.125, -0.04, -0.02), box(0.05, 0.05, 0.1, '#2a3228', 0, 0.12, 0.0)]);
  const uarm = merge([caps(0.056, 0.17, O.jacket, 0, -0.15, 0), sph(0.072, jl, 0, 0, 0), box(0.12, 0.035, 0.12, O.accent, 0, -0.04, 0, 0, 0, 0), sph(0.082, '#2c3036', 0, 0.018, 0, 1, 0.55, 1.05), box(0.025, 0.07, 0.11, '#2c3036', 0.07, -0.1, 0, 0, 0, 0.1)]);
  const farm = merge([caps(0.05, 0.17, O.jacket, 0, -0.15, 0), cyl(0.056, 0.056, 0.045, 8, O.accent, 0, -0.26, 0), sph(0.056, '#2a2c32', 0, -0.31, 0, 1, 1.05, 1), box(0.075, 0.025, 0.08, '#1c1e22', 0, -0.285, 0), sph(0.06, jd, 0, -0.03, 0.0, 1, 0.5, 1), sph(0.066, '#2c3036', 0, -0.015, 0.012, 1, 0.55, 1), box(0.085, 0.03, 0.09, '#33373e', 0, -0.325, -0.01), box(0.02, 0.06, 0.02, '#1c1e22', 0, -0.35, -0.045)]);
  const thigh = merge([caps(0.097, 0.28, O.pants, 0, -0.235, 0), box(0.04, 0.13, 0.1, pd, 0.095, -0.2, 0.0), box(0.045, 0.03, 0.105, ad, 0.098, -0.14, 0.0), box(0.04, 0.13, 0.1, pd, -0.095, -0.2, 0.0), box(0.045, 0.03, 0.105, ad, -0.098, -0.14, 0.0), sph(0.092, '#2c3036', 0, -0.435, -0.045, 1, 0.8, 0.8), box(0.11, 0.13, 0.04, pl, 0, -0.2, -0.085), box(0.112, 0.03, 0.045, pd, 0, -0.14, -0.085), sph(0.1, pd, 0, -0.01, 0, 1, 0.6, 1)]);
  const shin = merge([caps(0.082, 0.3, O.pants, 0, -0.235, 0), box(0.12, 0.11, 0.035, '#2c2f36', 0, -0.06, -0.075), sph(0.08, '#2c3036', 0, -0.02, -0.055, 1, 0.9, 0.7), box(0.14, 0.022, 0.12, '#1c1f24', 0, -0.33, -0.01), cyl(0.088, 0.09, 0.06, 8, '#2a2f33', 0, -0.37, 0),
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

const mk = (g, shadow = true) => { const m = new THREE.Mesh(g, charMat()); m.castShadow = shadow; return m; };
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

const RK = { pistol: 1, pump: 1, bolt: 1, auto: 1 };
const RKS = { pistol: 1.1, revolver: 1.9, smg: 0.55, rifle: 0.9, shotgun: 2.2, sniper: 2.6, dmr: 1.5, lmg: 0.7 };
const easeIn = (x) => x * x, easeOut = (x) => 1 - (1 - x) * (1 - x), sm2 = (x) => x * x * (3 - 2 * x);
const _m = new THREE.Vector3(), _pz = new THREE.Vector3(), _w1 = new THREE.Vector3(), _w2 = new THREE.Vector3(), _w3 = new THREE.Vector3(), _lh = new THREE.Vector3(), _t2 = new THREE.Vector3();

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

  // tipo de arma para as animações: pistol | pump | bolt | auto
  wkind() { const d = this.weaponId && WEAPONS[this.weaponId]; if (!d) return 'auto'; return d.snd === 'shotgun' ? 'pump' : d.snd === 'sniper' || d.snd === 'dmr' ? 'bolt' : d.snd === 'pistol' || d.snd === 'revolver' ? 'pistol' : 'auto'; }

  // st: { mode, speed, crouch, prone, pitch, recoil, healing, fallPitch, moveAng, air, vy, landK, reload (0..1 ou -1), cyc (0..1 ou -1), swap (0..1 ou -1), swapFrom, swapTo, throwP, buildP, dt }
  update(dt, st) {
    this.t += dt;
    const mode = st.mode, speed = st.speed || 0;
    this.speedS += (speed - this.speedS) * Math.min(1, dt * 10);
    const sp = this.speedS, bl = (this.bl = this.bl || { cr: 0, pr: 0, air: 0, spr: 0, aim: 1, rl: 0 });
    const ease = (k, tgt, r) => (bl[k] += (tgt - bl[k]) * Math.min(1, dt * r));
    const prone = !!st.prone, stancePh = prone ? 0.55 : st.crouch ? 0.8 : 1;
    if (sp > 0.2) this.phase += dt * (3.2 + sp * 1.25) * stancePh;
    const amp = clamp(sp / 5.5, 0, 1.25), ph = this.phase;
    const { hips, upper, head, armL, armR, legL, legR, root } = this;
    // reset
    root.rotation.set(0, root.rotation.y, 0); root.position.set(0, st.rootY || 0, 0);
    hips.rotation.set(0, 0, 0); upper.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0);
    legL.th.rotation.set(0, 0, 0); legR.th.rotation.set(0, 0, 0); legL.sn.rotation.set(0, 0, 0); legR.sn.rotation.set(0, 0, 0);
    armL.sh.rotation.set(0, 0, 0); armR.sh.rotation.set(0, 0, 0); armL.el.rotation.set(0, 0, 0); armR.el.rotation.set(0, 0, 0);
    let hipsY = 0.93;
    // arma na mão: durante a troca mostra a antiga na primeira metade e a nova na segunda
    const swapP = st.swap != null ? st.swap : -1;
    if (swapP >= 0 && (mode === 'ground' || mode === 'idle')) this.setWeapon(swapP < 0.5 ? (st.swapFrom !== undefined ? st.swapFrom : this.weaponId) : st.swapTo);
    const armed = !!this.weapon && (mode === 'ground' || mode === 'idle');
    this.holder.visible = armed;
    const kick = Math.pow(st.recoil || 0, 1.25), K = RK[this.wkind()] || 1, wd = this.weaponId && WEAPONS[this.weaponId], snd = wd ? wd.snd : 'rifle', KS = RKS[snd] || 1;
    if (st.relaxed) { this.holder.position.set(0.2, 0.2, -0.06); this.holder.rotation.set(-0.75, 0.2, 0); }
    else { this.holder.position.set(0.07, 0.34, -0.14 + kick * 0.075 * KS); this.holder.rotation.set(kick * 0.1 * KS, 0, 0); }

    if (mode === 'ground' || mode === 'idle') {
      const ma = st.moveAng || 0, fwd = Math.cos(ma), side = Math.sin(ma), sd = clamp(fwd * 2.8, -1, 1);
      const cr = ease('cr', st.crouch ? 1 : 0, 12), pr = ease('pr', prone ? 1 : 0, 8), air = ease('air', st.air ? 1 : 0, 16);
      const sprinting = sp > 7 && fwd > 0.3 && !(st.recoil > 0.15) && !st.prone && !st.crouch && !(st.reload >= 0) && !st.air;
      const spr = ease('spr', sprinting && armed ? 1 : 0, 7);
      this.lean = cr;
      const lk = clamp(st.landK || 0, 0, 1), bob = Math.abs(Math.sin(ph));
      // --- pernas (andar / correr / lateral / ré) ---
      hipsY = lerp(0.93, 0.66, cr) - bob * (0.035 + spr * 0.02) * amp * (1 - cr * 0.6) - lk * 0.2;
      const sw = (0.85 + spr * 0.3) * amp, kn = (1.1 + spr * 0.5) * amp * (0.62 + 0.38 * Math.abs(sd)), a = Math.sin(ph) * sw * sd, b = Math.sin(ph + Math.PI) * sw * sd;
      legL.th.rotation.x = a + cr * 1.0 + lk * 0.9; legR.th.rotation.x = b + cr * 1.0 + lk * 0.9;
      legL.sn.rotation.x = -(Math.max(0, -Math.sin(ph + 0.6)) * kn) - cr * 1.7 - lk * 1.4;
      legR.sn.rotation.x = -(Math.max(0, Math.sin(ph + 0.6)) * kn) - cr * 1.7 - lk * 1.4;
      const spl = 0.5 * amp * side; legL.th.rotation.z = -0.03 + Math.sin(ph) * spl - cr * 0.07; legR.th.rotation.z = 0.03 + Math.sin(ph + Math.PI) * spl + cr * 0.07;
      // --- no ar (pulo / queda de beirada) ---
      if (air > 0.01) {
        const up = clamp((st.vy || 0) / 6.4, -1, 1), rise = clamp(0.5 + up * 0.5, 0, 1), push = clamp(1 - (st.jumpT != null ? st.jumpT : 9) / 0.14, 0, 1);
        const tl = lerp(0.2, 0.95, rise) + push * -0.5, tr = lerp(-0.1, -0.35, rise) + push * 0.4, kl = lerp(-0.45, -1.35, rise) + push * 1.0, kr = lerp(-0.25, -0.95, rise) + push * 0.5;
        legL.th.rotation.x = lerp(legL.th.rotation.x, tl, air); legR.th.rotation.x = lerp(legR.th.rotation.x, tr, air);
        legL.sn.rotation.x = lerp(legL.sn.rotation.x, kl, air); legR.sn.rotation.x = lerp(legR.sn.rotation.x, kr, air);
        legL.th.rotation.z = lerp(legL.th.rotation.z, -0.12, air); legR.th.rotation.z = lerp(legR.th.rotation.z, 0.12, air);
        hipsY = lerp(hipsY, 0.93 + (rise - 0.5) * 0.06, air);
      }
      // --- deitado (prone): corpo horizontal, avanço rastejando ---
      if (pr > 0.01) {
        const cw = Math.sin(ph) * clamp(sp / 1.4, 0, 1);
        root.rotation.x = -1.5 * pr; const yaw = root.rotation.y; root.position.set(Math.sin(yaw) * 0.88 * pr, (st.rootY || 0) + 0.16 * pr, Math.cos(yaw) * 0.88 * pr);
        legL.th.rotation.x = lerp(legL.th.rotation.x, -0.06 + cw * 0.3, pr); legR.th.rotation.x = lerp(legR.th.rotation.x, -0.06 - cw * 0.3, pr);
        legL.sn.rotation.x = lerp(legL.sn.rotation.x, -0.2 - Math.max(0, cw) * 0.7, pr); legR.sn.rotation.x = lerp(legR.sn.rotation.x, -0.2 - Math.max(0, -cw) * 0.7, pr);
        legL.th.rotation.z = lerp(legL.th.rotation.z, -0.14, pr); legR.th.rotation.z = lerp(legR.th.rotation.z, 0.14, pr);
        hipsY = lerp(hipsY, 0.93, pr);
      }
      const breathe = Math.sin(this.t * (prone ? 1.3 : 1.8)) * (0.012 + pr * 0.008);
      // inclinação do tronco: frente ao correr (negativo = para frente), para trás ao olhar para cima; agachado inclina um pouco à frente
      upper.rotation.x = -cr * 0.18 + breathe - amp * 0.05 - spr * 0.2 + lk * 0.22 + pr * 0.62;
      upper.rotation.y = side * amp * 0.1 * (1 - pr);
      upper.rotation.z = Math.sin(ph) * 0.03 * amp * (1 - pr);
      if (armed) {
        const pitch = clamp(st.pitch || 0, -1.2, 1.2) * 0.8;
        upper.rotation.x += pitch * (1 - pr * 0.5);
        head.rotation.x = -pitch * 0.35 + (st.pitch || 0) * 0.3 + pr * 0.95;
        const hd = this.holder;
        // arma baixa ao correr (sprint)
        if (spr > 0.01) { hd.position.x = lerp(hd.position.x, 0.12, spr); hd.position.y = lerp(hd.position.y, 0.2 + Math.sin(ph * 2) * 0.012 * spr, spr); hd.position.z = lerp(hd.position.z, -0.04, spr); hd.rotation.x = lerp(hd.rotation.x, -0.62, spr); hd.rotation.y = lerp(hd.rotation.y, 0.35, spr); }
        if (pr > 0.01) { hd.rotation.x += 0.85 * pr; hd.position.y -= 0.04 * pr; }
        // troca de arma (guarda e saca)
        if (swapP >= 0) { const k = swapP < 0.5 ? easeIn(swapP * 2) : 1 - easeOut((swapP - 0.5) * 2); hd.position.y -= k * 0.3; hd.position.x += k * 0.14; hd.position.z += k * 0.1; hd.rotation.x += -k * 0.9; hd.rotation.z += -k * 0.7; upper.rotation.z += -k * 0.06; head.rotation.x += k * 0.06; }
        // construção (parede de gelo): arma baixa e mãos à frente
        const bp = st.buildP != null ? st.buildP : -1;
        if (bp >= 0) { const k = Math.sin(clamp(bp, 0, 1) * Math.PI); hd.position.y -= k * 0.28; hd.rotation.x += -k * 0.8; upper.rotation.x += -k * 0.28; }
        const w = this.weapon, rl = st.reload != null ? st.reload : -1;
        let lh = _t.copy(w.fore); // alvo da mão esquerda (espaço da arma)
        // recarga em fases
        let rollZ = 0;
        if (rl >= 0) {
          const kind = this.wkind(); _m.copy(w.grip).lerp(w.fore, kind === 'pistol' ? 0.15 : 0.32); _m.y -= kind === 'pistol' ? 0.14 : 0.1; // boca do carregador
          const pouch = _pz.set(-0.14, 0.1, -0.14); // bolsa no quadril (espaço do tronco)
          const mw = _w1.copy(_m).applyEuler(hd.rotation).add(hd.position); // magwell no espaço do tronco
          const fw = _w2.copy(w.fore).applyEuler(hd.rotation).add(hd.position), gw = _w3.copy(w.grip).applyEuler(hd.rotation).add(hd.position);
          const sm = (x) => x * x * (3 - 2 * x);
          if (kind === 'pump') { // escopeta: enfia cartuchos um a um e bombeia no fim
            const n = Math.min(5, 2 + (wd ? wd.mag >> 1 : 3));
            if (rl < 0.86) { const c = (rl / 0.86) * n % 1, kk = c < 0.5 ? sm(c * 2) : 1 - sm((c - 0.5) * 2); rollZ = -0.45; lh = _lh.copy(pouch).lerp(mw, kk); }
            else { const c = (rl - 0.86) / 0.14, kk = c < 0.5 ? sm(c * 2) : 1 - sm((c - 0.5) * 2); lh = _lh.copy(fw).lerp(gw, kk * 0.55); }
          } else if (rl < 0.2) { rollZ = -0.5 * sm(rl / 0.2); lh = _lh.copy(fw).lerp(mw, sm(rl / 0.2)); }
          else if (rl < 0.42) { rollZ = -0.5; lh = _lh.copy(mw).lerp(pouch, sm((rl - 0.2) / 0.22)); }
          else if (rl < 0.7) { rollZ = -0.5; lh = _lh.copy(pouch).lerp(mw, sm((rl - 0.42) / 0.28)); if (rl > 0.64) hd.position.y -= Math.sin((rl - 0.64) / 0.06 * Math.PI) * 0.02; }
          else { const c = (rl - 0.7) / 0.3, kk = c < 0.4 ? sm(c / 0.4) : 1 - sm((c - 0.4) / 0.6); rollZ = -0.5 * (1 - sm(clamp(c * 1.6, 0, 1))); lh = _lh.copy(mw).lerp(fw, sm(Math.min(1, c * 2.5))).lerp(gw, kk * 0.6); }
          hd.rotation.z += rollZ; hd.position.y += rollZ * 0.03; hd.rotation.x += 0.12 * Math.abs(rollZ) * 2;
          upper.rotation.y += 0.12 * Math.abs(rollZ) * 2; head.rotation.x += 0.1 * Math.abs(rollZ) * 2; head.rotation.y += -0.15 * Math.abs(rollZ) * 2;
        } else if ((st.cyc != null && st.cyc >= 0) && (this.wkind() === 'pump' || this.wkind() === 'bolt')) { // ciclo pós-tiro: bombear / ferrolho
          const c = clamp((st.cyc - 0.2) / 0.55, 0, 1);
          if (c > 0 && c < 1) { const kk = Math.sin(c * Math.PI); _w2.copy(w.fore).applyEuler(hd.rotation).add(hd.position); _w3.copy(w.grip).applyEuler(hd.rotation).add(hd.position); lh = _lh.copy(_w2).lerp(_w3, kk * (this.wkind() === 'pump' ? 0.5 : 0.9)); hd.rotation.z += (this.wkind() === 'bolt' ? 0.25 : 0) * kk; }
        }
        _t2.copy(w.grip).applyEuler(hd.rotation).add(hd.position);
        ik(armR.sh, armR.el, _t2, _pole.set(0.5, -1, 0.3));
        if (lh === _t) { _t.applyEuler(hd.rotation).add(hd.position); } // sem reload/ciclo: mão no apoio frontal
        if (spr > 0.01 && rl < 0) { /* correndo: mão esquerda no apoio, balançando um pouco */ }
        ik(armL.sh, armL.el, lh, _pole.set(-0.5, -1, 0.2));
        // lançar granada: braço direito faz o arremesso (por cima da arma)
        const tp = st.throwP != null ? st.throwP : -1;
        if (tp >= 0) { const wnd = tp < 0.45 ? sm2(tp / 0.45) : 1, swing = tp < 0.45 ? 0 : sm2((tp - 0.45) / 0.3), rel = clamp((tp - 0.75) / 0.25, 0, 1); armR.sh.quaternion.identity(); armR.el.quaternion.identity(); armR.sh.rotation.set(lerp(lerp(0.4, -2.6, wnd), 1.6, swing), 0, 0.25 - 0.1 * swing); armR.el.rotation.set(lerp(-0.9, -0.2, swing) * (1 - rel * 0.5), 0, 0); upper.rotation.x += -0.2 * swing + 0.18 * wnd * (1 - swing); upper.rotation.y += 0.25 * wnd * (1 - swing) - 0.3 * swing; hd.position.y -= 0.2 * (wnd + swing); hd.rotation.x += -0.6 * (wnd + swing); }
      } else if (st.healing) {
        armR.sh.rotation.x = 1.25; armR.el.rotation.x = 1.4; armL.sh.rotation.x = 0.2;
      } else if (st.zombie) { // braços esticados à frente, tronco curvado
        armL.sh.rotation.set(1.45 + Math.sin(this.t * 2.1) * 0.08, 0, -0.08); armR.sh.rotation.set(1.45 + Math.sin(this.t * 2.1 + 1) * 0.08, 0, 0.08); armL.el.rotation.set(0.12, 0, 0); armR.el.rotation.set(0.12, 0, 0);
        upper.rotation.x += 0.22 + (st.recoil || 0) * 0.45; head.rotation.x = 0.28; upper.rotation.z = Math.sin(ph * 0.5) * 0.06 * amp;
      } else {
        const aS = Math.sin(ph) * sd, bS = Math.sin(ph + Math.PI) * sd;
        armL.sh.rotation.x = bS * 0.7 * amp; armR.sh.rotation.x = aS * 0.7 * amp; armL.el.rotation.x = 0.25 + spr * 0.6 + amp * 0.2; armR.el.rotation.x = 0.25 + spr * 0.6 + amp * 0.2;
        armL.sh.rotation.z = -0.06 - air * 0.5; armR.sh.rotation.z = 0.06 + air * 0.5;
        if (air > 0.01) { const rise = clamp(0.5 + clamp((st.vy || 0) / 6.4, -1, 1) * 0.5, 0, 1); armL.sh.rotation.x = lerp(armL.sh.rotation.x, -0.9 * rise - 0.2, air); armR.sh.rotation.x = lerp(armR.sh.rotation.x, -0.9 * rise - 0.2, air); }
        if (pr > 0.01) { armL.sh.rotation.x = lerp(armL.sh.rotation.x, 0.5, pr); armR.sh.rotation.x = lerp(armR.sh.rotation.x, 0.5, pr); armL.sh.rotation.z = -0.3; armR.sh.rotation.z = 0.3; }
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
