// Personagem 3D articulado (pernas com joelho, braços com IK para empunhar armas).
import * as THREE from 'three';
import { vcMat, box, cyl, merge } from './geo.js';
import { makeGeos } from './body.js';
import { charMat } from './gfx.js';
import { CHARACTERS, WSKINS, WEAPONS } from './config.js';
import { buildWeapon } from './weapons3d.js';
import { clamp, lerp } from './util.js';

const L1 = 0.3, L2 = 0.3; // comprimento braço / antebraço
// carregador e cartucho que aparecem na mão esquerda durante a recarga
let PROPS = null;
const props = () => PROPS || (PROPS = {
  mag: merge([box(0.038, 0.14, 0.064, '#262a31', 0, 0, 0), box(0.042, 0.032, 0.07, '#ffb02e', 0, -0.058, 0)]),
  shell: merge([cyl(0.019, 0.019, 0.07, 8, '#d0392c', 0, 0, 0), cyl(0.021, 0.021, 0.018, 8, '#e0ad3c', 0, -0.04, 0)]),
});
const ANKLE = -0.37; // tornozelo, medido a partir do joelho
const geoCache = new Map();
const geosFor = (ci, oi, bi, lo) => { const key = ci + '_' + oi + '_' + bi + (lo ? 'l' : ''); if (!geoCache.has(key)) geoCache.set(key, makeGeos(ci, oi, bi, lo)); return geoCache.get(key); };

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
const _lhT = new THREE.Vector3(); // alvo da mão esquerda (não pode ser um vetor usado dentro do ik())
const _m = new THREE.Vector3(), _pz = new THREE.Vector3(), _w1 = new THREE.Vector3(), _w2 = new THREE.Vector3(), _w3 = new THREE.Vector3(), _lh = new THREE.Vector3(), _t2 = new THREE.Vector3();

export class Character {
  constructor(ci = 0, oi = 0, opts = {}) {
    this.ci = ci; this.oi = oi; this.bi = opts.pack | 0; this.wskin = opts.wskin | 0;
    this.lo = !!opts.lo; this.parts = []; // bots nascem na versão leve; a detalhada só é gerada quando chegam perto
    const G = geosFor(ci, oi, this.bi, this.lo);
    const add = (parent, name) => { const m = mk(G[name], !this.lo); parent.add(m); this.parts.push([m, name]); return m; };
    const root = (this.root = new THREE.Group()); root.rotation.order = 'YXZ';
    const hips = (this.hips = new THREE.Group()); hips.position.y = 0.93; hips.rotation.order = 'YXZ'; root.add(hips);
    add(hips, 'pelvis');
    const upper = (this.upper = new THREE.Group()); upper.rotation.order = 'YXZ'; hips.add(upper);
    add(upper, 'torso');
    const head = (this.head = new THREE.Group()); head.position.y = 0.68; head.rotation.order = 'YXZ'; head.scale.setScalar(1.13); upper.add(head); add(head, 'head');
    this.vest = add(upper, 'vest'); this.vest.visible = false;
    this.helmet = add(head, 'helmet'); this.helmet.visible = false;
    const arm = (side) => {
      const sh = new THREE.Group(); sh.position.set(side * 0.226, 0.496, 0); upper.add(sh); add(sh, 'uarm');
      const el = new THREE.Group(); el.position.y = -L1; sh.add(el); add(el, 'farm');
      return { sh, el };
    };
    const leg = (side) => {
      const th = new THREE.Group(); th.position.set(side * 0.1, 0, 0); hips.add(th); add(th, 'thigh');
      const sn = new THREE.Group(); sn.position.y = -0.47; th.add(sn); add(sn, 'shin');
      const ft = new THREE.Group(); ft.position.y = ANKLE; sn.add(ft); add(ft, 'foot');
      return { th, sn, ft };
    };
    this.armL = arm(-1); this.armR = arm(1); this.legL = leg(-1); this.legR = leg(1);
    this.holder = new THREE.Group(); this.holder.position.set(0.07, 0.34, -0.14); upper.add(this.holder);
    this.weapon = null; this.weaponId = null;
    const hand = (g, x, y, z, rx) => { const o = new THREE.Mesh(g, vcMat()); o.position.set(x, y, z); o.rotation.x = rx; o.visible = false; this.armL.el.add(o); return o; };
    this.magProp = hand(props().mag, 0, -L2 - 0.05, -0.02, 0.25); this.shellProp = hand(props().shell, 0, -L2 - 0.04, -0.035, 1.2);
    this.phase = 0; this.speedS = 0; this.t = Math.random() * 10; this.deadT = 0; this.lean = 0;
    root.scale.setScalar(CHARACTERS[ci].build);
  }

  // versão leve para bots distantes (mesmo esqueleto, menos triângulos, sem sombra)
  setLod(lo) {
    if (lo === this.lo) return; this.lo = lo;
    const G = geosFor(this.ci, this.oi, this.bi, lo);
    for (const [m, name] of this.parts) { m.geometry = G[name]; m.castShadow = !lo; }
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

  poseFeet(mode, st) {
    const grounded = mode === 'ground' || mode === 'idle' || mode === 'sit' || mode === 'drive', b = this.bl || {};
    for (const [leg, off] of [[this.legL, 0], [this.legR, Math.PI]]) {
      let x;
      if (!grounded) x = -0.4;
      else {
        const amp = clamp(this.speedS / 5.5, 0, 1), swing = Math.sin(this.phase + off) * amp;
        x = clamp(-(leg.th.rotation.x + leg.sn.rotation.x), -0.9, 0.9) + (swing < 0 ? swing * 0.45 : swing * 0.22); // ponta empurra atrás, calcanhar toca à frente
        x = lerp(x, -0.35, b.air || 0); x = lerp(x, -0.8, b.pr || 0); x = lerp(x, leg === this.legL ? 0.1 : -0.7, b.sl || 0);
        if (st.emote) x = clamp(-(leg.th.rotation.x + leg.sn.rotation.x), -0.5, 0.5);
      }
      leg.ft.rotation.x = x;
    }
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
    const sp = this.speedS, bl = (this.bl = this.bl || { cr: 0, pr: 0, air: 0, spr: 0, aim: 1, rl: 0, sl: 0, fs: 0 });
    const ease = (k, tgt, r) => (bl[k] += (tgt - bl[k]) * Math.min(1, dt * r));
    const prone = !!st.prone, stancePh = prone ? 0.55 : st.crouch ? 0.8 : 1;
    if (sp > 0.2) this.phase += dt * (3.2 + sp * 1.25) * stancePh;
    const amp = clamp(sp / 5.5, 0, 1.25), ph = this.phase;
    const { hips, upper, head, armL, armR, legL, legR, root } = this;
    // reset
    root.rotation.set(0, root.rotation.y, 0); root.position.set(0, st.rootY || 0, 0);
    hips.rotation.set(0, 0, 0); hips.position.x = 0; upper.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0); legL.ft.rotation.set(0, 0, 0); legR.ft.rotation.set(0, 0, 0);
    legL.th.rotation.set(0, 0, 0); legR.th.rotation.set(0, 0, 0); legL.sn.rotation.set(0, 0, 0); legR.sn.rotation.set(0, 0, 0);
    armL.sh.rotation.set(0, 0, 0); armR.sh.rotation.set(0, 0, 0); armL.el.rotation.set(0, 0, 0); armR.el.rotation.set(0, 0, 0);
    let hipsY = 0.93;
    this.magProp.visible = this.shellProp.visible = false;
    // arma na mão: durante a troca mostra a antiga na primeira metade e a nova na segunda
    const swapP = st.swap != null ? st.swap : -1;
    if (swapP >= 0 && (mode === 'ground' || mode === 'idle')) this.setWeapon(swapP < 0.5 ? (st.swapFrom !== undefined ? st.swapFrom : this.weaponId) : st.swapTo);
    const armed = !!this.weapon && (mode === 'ground' || mode === 'idle');
    this.holder.visible = armed;
    const kick = Math.pow(st.recoil || 0, 1.25), K = RK[this.wkind()] || 1, wd = this.weaponId && WEAPONS[this.weaponId], snd = wd ? wd.snd : 'rifle', KS = RKS[snd] || 1;
    if (st.relaxed) { this.holder.position.set(0.13, 0.31, -0.12); this.holder.rotation.set(-0.6, 0.45, 0); }
    else { this.holder.position.set(0.07, 0.34, -0.14 + kick * 0.075 * KS); this.holder.rotation.set(kick * 0.1 * KS, 0, 0); }

    if (mode === 'ground' || mode === 'idle') {
      const ma = st.moveAng || 0, fwd = Math.cos(ma), side = Math.sin(ma), sd = clamp(fwd * 2.8, -1, 1);
      const cr = ease('cr', st.crouch ? 1 : 0, 12), pr = ease('pr', prone ? 1 : 0, 8), air = ease('air', st.air ? 1 : 0, 16);
      const sprinting = sp > 7 && fwd > 0.3 && !(st.recoil > 0.15) && !st.prone && !st.crouch && !(st.reload >= 0) && !st.air;
      const spr = ease('spr', sprinting && armed ? 1 : 0, 7);
      this.lean = cr;
      if ((st.recoil || 0) > 0.1) this.fireT = 0.45; else this.fireT = Math.max(0, (this.fireT || 0) - dt);
      const fs = ease('fs', this.fireT > 0 && !st.relaxed ? 1 : 0, 14);
      const lk = clamp(st.landK || 0, 0, 1), bob = Math.abs(Math.sin(ph));
      // --- pernas (andar / correr / lateral / ré) ---
      hipsY = lerp(0.93, 0.66, cr) - bob * (0.035 + spr * 0.02) * amp * (1 - cr * 0.6) - lk * 0.2;
      const sw = (0.74 + spr * 0.06) * amp, kn = (1.05 + spr * 0.3) * amp * (0.62 + 0.38 * Math.abs(sd)), a = Math.sin(ph) * sw * sd, b = Math.sin(ph + Math.PI) * sw * sd;
      legL.th.rotation.x = a + cr * 1.0 + lk * 0.9; legR.th.rotation.x = b + cr * 1.0 + lk * 0.9;
      legL.sn.rotation.x = -(Math.max(0, -Math.sin(ph + 0.6)) * kn) - cr * 1.7 - lk * 1.4;
      legR.sn.rotation.x = -(Math.max(0, Math.sin(ph + 0.6)) * kn) - cr * 1.7 - lk * 1.4;
      const spl = 0.5 * amp * side; legL.th.rotation.z = -0.03 + Math.sin(ph) * spl - cr * 0.07; legR.th.rotation.z = 0.03 + Math.sin(ph + Math.PI) * spl + cr * 0.07;
      // --- no ar (pulo / queda de beirada) ---
      if (air > 0.01) {
        const up = clamp((st.vy || 0) / 6.4, -1, 1), rise = clamp(0.5 + up * 0.5, 0, 1), push = clamp(1 - (st.jumpT != null ? st.jumpT : 9) / 0.14, 0, 1);
        const tl = lerp(0.18, 0.75, rise) + push * -0.5, tr = lerp(-0.1, -0.3, rise) + push * 0.4, kl = lerp(-0.4, -1.15, rise) + push * 1.0, kr = lerp(-0.25, -0.95, rise) + push * 0.5;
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
      // --- deslizar (correndo + agachar): uma perna à frente, tronco para trás ---
      const sl = ease('sl', st.slide ? 1 : 0, 14);
      if (sl > 0.01) {
        hipsY = lerp(hipsY, 0.46, sl);
        legL.th.rotation.x = lerp(legL.th.rotation.x, 1.45, sl); legL.sn.rotation.x = lerp(legL.sn.rotation.x, -0.25, sl);
        legR.th.rotation.x = lerp(legR.th.rotation.x, 0.55, sl); legR.sn.rotation.x = lerp(legR.sn.rotation.x, -1.75, sl);
        legL.th.rotation.z = lerp(legL.th.rotation.z, -0.08, sl); legR.th.rotation.z = lerp(legR.th.rotation.z, 0.2, sl);
      }
      // --- peso do corpo: quadril balança e gira no passo; ombros compensam ---
      const free = (1 - pr) * (1 - sl) * (1 - air);
      hips.rotation.y = Math.sin(ph) * 0.1 * amp * sd * free;
      hips.position.x = (Math.sin(ph) * 0.016 * amp + (sp < 0.25 ? Math.sin(this.t * 0.55) * 0.007 : 0)) * free;
      hips.rotation.z = Math.sin(ph) * 0.035 * amp * free;
      const acc = dt > 0 ? (sp - (this.prevSp == null ? sp : this.prevSp)) / dt : 0; this.prevSp = sp;
      this.accS = (this.accS || 0) + (clamp(acc, -12, 12) - (this.accS || 0)) * Math.min(1, dt * 6);
      let turn = this.prevYaw == null ? 0 : Math.atan2(Math.sin(root.rotation.y - this.prevYaw), Math.cos(root.rotation.y - this.prevYaw)); this.prevYaw = root.rotation.y;
      this.turnS = (this.turnS || 0) + (clamp(turn / Math.max(dt, 1e-3), -5, 5) - (this.turnS || 0)) * Math.min(1, dt * 7);
      const breathe = Math.sin(this.t * (prone ? 1.3 : 1.8)) * (0.012 + pr * 0.008);
      // inclinação do tronco: frente ao correr (negativo = para frente), para trás ao olhar para cima; agachado inclina um pouco à frente
      upper.rotation.x = -cr * 0.18 + breathe - amp * 0.05 - spr * 0.2 + lk * 0.22 + pr * 0.62 + sl * 0.42 - clamp(this.accS * 0.012, -0.1, 0.1) * free;
      upper.rotation.y = side * amp * 0.1 * (1 - pr) - hips.rotation.y;
      upper.rotation.z = -hips.rotation.z + (-side * amp * 0.06 + clamp(this.turnS * 0.028, -0.09, 0.09) * amp) * free;
      if (armed) {
        const pitch = clamp(st.pitch || 0, -1.2, 1.2) * 0.8;
        upper.rotation.x += pitch * (1 - pr * 0.5);
        head.rotation.x = -pitch * 0.35 + (st.pitch || 0) * 0.3 + pr * 0.95;
        const hd = this.holder;
        // arma baixa ao correr (sprint)
        if (spr > 0.01) { hd.position.x = lerp(hd.position.x, 0.12, spr); hd.position.y = lerp(hd.position.y, 0.2 + Math.sin(ph * 2) * 0.012 * spr, spr); hd.position.z = lerp(hd.position.z, -0.04, spr); hd.rotation.x = lerp(hd.rotation.x, -0.62, spr); hd.rotation.y = lerp(hd.rotation.y, 0.35, spr); }
        if (pr > 0.01) { hd.rotation.x += 0.85 * pr; hd.position.y -= 0.04 * pr; }
        if (!st.relaxed) {
          const blade = 0.3 * (1 - spr) * (1 - pr) * (this.wkind() === 'pistol' ? 0.5 : 1), c = Math.cos(blade), s_ = Math.sin(blade), hx = hd.position.x, hz = hd.position.z;
          upper.rotation.y -= blade; head.rotation.y += blade; hd.rotation.y += blade; hd.position.x = hx * c + hz * s_; hd.position.z = -hx * s_ + hz * c;
          upper.rotation.x += kick * 0.045 * KS; head.rotation.x -= kick * 0.03 * KS; // o coice empurra os ombros
        } else head.rotation.y += Math.sin(this.t * 0.31) * 0.18;
        // postura de tiro: arma no ombro (ou braços estendidos com pistola), rosto na mira e tronco firme à frente
        const pis = this.wkind() === 'pistol';
        if (fs > 0.01) { const f = fs * (1 - spr); hd.position.y += (pis ? 0.09 : 0.055) * f; hd.position.z -= (pis ? 0.07 : 0) * f; hd.position.x -= 0.02 * f; upper.rotation.x -= 0.07 * f * (1 - pr); if (!pis) head.rotation.z -= 0.12 * f; head.rotation.x += 0.04 * f; }
        // troca de arma: a mão leva a arma às costas (pistola: ao coldre) e saca a outra pelo mesmo caminho
        let swK = 0;
        if (swapP >= 0) {
          const k = (swK = swapP < 0.5 ? easeIn(swapP * 2) : 1 - easeOut((swapP - 0.5) * 2)), mv = (cur, to) => lerp(cur, to, k);
          hd.position.set(mv(hd.position.x, pis ? 0.25 : 0.17), mv(hd.position.y, pis ? 0.07 : 0.55), mv(hd.position.z, pis ? 0.0 : 0.13));
          hd.rotation.set(mv(hd.rotation.x, pis ? -1.4 : 1.25), mv(hd.rotation.y, pis ? 0 : 0.7), mv(hd.rotation.z, pis ? 0 : -0.5));
          upper.rotation.y -= 0.18 * k * (pis ? 0.3 : 1); upper.rotation.z += -k * 0.06; head.rotation.x += k * 0.1;
        }
        // construção (parede de gelo): arma baixa e mãos à frente
        const bp = st.buildP != null ? st.buildP : -1;
        if (bp >= 0) { const k = Math.sin(clamp(bp, 0, 1) * Math.PI); hd.position.y -= k * 0.28; hd.rotation.x += -k * 0.8; upper.rotation.x += -k * 0.28; }
        const w = this.weapon, rl = st.reload != null ? st.reload : -1;
        let lh = _lhT.copy(w.fore); // alvo da mão esquerda (espaço da arma)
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
          const tilt = Math.abs(rollZ) * 2; hd.rotation.z += rollZ; hd.rotation.x += 0.45 * tilt; hd.position.y += 0.03 * tilt; hd.position.z += 0.035 * tilt; // cano sobe e a arma chega perto do corpo
          if (kind === 'pump') this.shellProp.visible = rl < 0.86 && ((rl / 0.86) * Math.min(5, 2 + (wd ? wd.mag >> 1 : 3))) % 1 < 0.55; else this.magProp.visible = rl > 0.2 && rl < 0.68;
          upper.rotation.y += 0.12 * Math.abs(rollZ) * 2; head.rotation.x += 0.1 * Math.abs(rollZ) * 2; head.rotation.y += -0.15 * Math.abs(rollZ) * 2;
        } else if ((st.cyc != null && st.cyc >= 0) && (this.wkind() === 'pump' || this.wkind() === 'bolt')) { // ciclo pós-tiro: bombear / ferrolho
          const c = clamp((st.cyc - 0.2) / 0.55, 0, 1);
          if (c > 0 && c < 1) { const kk = Math.sin(c * Math.PI); _w2.copy(w.fore).applyEuler(hd.rotation).add(hd.position); _w3.copy(w.grip).applyEuler(hd.rotation).add(hd.position); lh = _lh.copy(_w2).lerp(_w3, kk * (this.wkind() === 'pump' ? 0.5 : 0.9)); hd.rotation.z += (this.wkind() === 'bolt' ? 0.25 : 0) * kk; }
        }
        _t2.copy(w.grip).applyEuler(hd.rotation).add(hd.position);
        ik(armR.sh, armR.el, _t2, _pole.set(0.5 + swK * 0.5, -1 + swK * 0.9, 0.3 - swK * 0.4));
        if (lh === _lhT) { _lhT.applyEuler(hd.rotation).add(hd.position); } // sem reload/ciclo: mão no apoio frontal
        if (swK > 0) lh.lerp(_w3.set(-0.27, 0.06, -0.06), Math.min(1, swK * 1.4)); // a mão esquerda solta a arma
        ik(armL.sh, armL.el, lh, _pole.set(rl >= 0 ? -1 : -0.5, rl >= 0 ? -0.55 : -1, 0.2));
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
    this.poseFeet(mode, st);
  }
}
