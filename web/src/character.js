// Personagem 3D articulado (pernas com joelho, braços com IK para empunhar armas).
import * as THREE from 'three';
import { box, cyl, sph, caps, part, merge, vcMat } from './geo.js';
import { CHARACTERS, OUTFITS } from './config.js';
import { buildWeapon } from './weapons3d.js';
import { clamp, lerp } from './util.js';

const L1 = 0.3, L2 = 0.3; // comprimento braço / antebraço
const geoCache = new Map();

function makeGeos(ci, oi) {
  const C = CHARACTERS[ci], O = OUTFITS[oi];
  const hairParts = [];
  const hy = 0.0;
  hairParts.push(sph(0.118, C.hair, 0, 0.045 + hy, 0.012, 1, 0.62, 1.05));
  if (C.style === 'pony') hairParts.push(caps(0.035, 0.12, C.hair, 0, -0.02, 0.15, 0.5, 0, 0), sph(0.05, C.hair, 0, 0.05, 0.13));
  if (C.style === 'spiky') for (let i = 0; i < 5; i++) hairParts.push(part(new THREE.ConeGeometry(0.04, 0.1, 5), C.hair, (i - 2) * 0.05, 0.14, -0.01 + (i % 2) * 0.04, 0, 0, (i - 2) * 0.18));
  if (C.style === 'bob') hairParts.push(box(0.26, 0.16, 0.2, C.hair, 0, -0.02, 0.05), box(0.04, 0.14, 0.04, C.skin, 0, 0.0, -0.1));
  const acc = [];
  if (C.acc === 'cap') acc.push(sph(0.122, O.accent, 0, 0.06, 0.0, 1, 0.55, 1.02), box(0.2, 0.012, 0.12, O.accent, 0, 0.045, -0.15));
  if (C.acc === 'goggles') acc.push(box(0.27, 0.035, 0.04, '#222', 0, 0.045, -0.02), cyl(0.045, 0.045, 0.03, 10, '#47c8e0', -0.055, 0.05, -0.11, Math.PI / 2, 0, 0), cyl(0.045, 0.045, 0.03, 10, '#47c8e0', 0.055, 0.05, -0.11, Math.PI / 2, 0, 0));
  if (C.acc === 'bandana') acc.push(box(0.25, 0.055, 0.24, O.accent, 0, 0.065, 0.01));
  const head = merge([sph(0.105, C.skin, 0, 0, 0, 1, 1.12, 1), ...hairParts, ...acc,
    box(0.02, 0.02, 0.01, '#1b1b1b', -0.04, 0.012, -0.1), box(0.02, 0.02, 0.01, '#1b1b1b', 0.04, 0.012, -0.1)]);
  const torso = merge([box(0.36, 0.5, 0.2, O.jacket, 0, 0.3, 0), box(0.37, 0.06, 0.21, O.pants, 0, 0.06, 0),
    cyl(0.05, 0.055, 0.1, 8, C.skin, 0, 0.58, 0), box(0.28, 0.34, 0.14, O.accent, 0, 0.32, 0.17), box(0.3, 0.03, 0.16, O.pants, 0, 0.5, 0.17)]);
  const vest = merge([box(0.42, 0.4, 0.26, '#2c3036', 0, 0.33, 0), box(0.3, 0.2, 0.02, '#3d434b', 0, 0.36, -0.14), box(0.1, 0.08, 0.02, O.accent, 0, 0.22, -0.14)]);
  const helmet = merge([sph(0.14, '#394035', 0, 0.02, 0, 1, 0.78, 1.08), box(0.2, 0.012, 0.06, '#2a3028', 0, 0.0, -0.13)]);
  const uarm = merge([caps(0.055, 0.17, O.jacket, 0, -0.15, 0), sph(0.07, O.jacket, 0, 0, 0)]);
  const farm = merge([caps(0.05, 0.17, O.jacket, 0, -0.15, 0), sph(0.048, C.skin, 0, -0.31, 0), box(0.1, 0.03, 0.1, O.accent, 0, -0.18, 0)]);
  const thigh = merge([caps(0.095, 0.28, O.pants, 0, -0.235, 0)]);
  const shin = merge([caps(0.08, 0.3, O.pants, 0, -0.235, 0), box(0.12, 0.1, 0.3, '#1d1d20', 0, -0.43, -0.05)]);
  return { head, torso, vest, helmet, uarm, farm, thigh, shin };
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

export class Character {
  constructor(ci = 0, oi = 0) {
    this.ci = ci; this.oi = oi;
    const key = ci + '_' + oi;
    if (!geoCache.has(key)) geoCache.set(key, makeGeos(ci, oi));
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
    if (this.weapon) this.holder.add(this.weapon.mesh);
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
    if (mode !== 'dead') this.deadT = 0;
    hips.position.y = hipsY;
  }
}
