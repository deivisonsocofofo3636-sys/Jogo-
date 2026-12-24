// Baús escondidos, cofres de cidade e suprimentos aéreos: caixas que o jogador (e os bots) abrem para pegar loot melhor.
import * as THREE from 'three';
import { box, cyl, merge, vcMat } from './geo.js';
import { rollItem } from './loot.js';
import { buildChute } from './vehicles3d.js';
import { Audio } from './audio.js';
import { noise } from './combat.js';
import { SAVE, save } from './storage.js';
import { TAU } from './util.js';

const HOLD = { chest: 1.4, vault: 4, drop: 2.5 };
export const CRATE_NAME = { chest: 'baú', vault: 'cofre', drop: 'suprimento aéreo' };
let G = null;
function geos() {
  if (G) return G;
  G = {
    chestBody: merge([box(0.95, 0.42, 0.6, '#7a4a24', 0, 0.21, 0), box(1.0, 0.07, 0.65, '#3a3d44', 0, 0.06, 0), box(1.0, 0.07, 0.65, '#3a3d44', 0, 0.36, 0), box(0.07, 0.43, 0.65, '#3a3d44', -0.4, 0.21, 0), box(0.07, 0.43, 0.65, '#3a3d44', 0.4, 0.21, 0)]),
    chestLid: merge([box(0.95, 0.16, 0.6, '#8a5530', 0, 0.08, 0), cyl(0.3, 0.3, 0.95, 10, '#8a5530', 0, 0.16, 0, 0, 0, Math.PI / 2), box(0.12, 0.14, 0.04, '#f5c542', 0, 0.02, -0.32)]),
    vaultBody: merge([box(1.5, 1.25, 1.2, '#4b525c', 0, 0.62, 0), box(1.56, 0.1, 1.26, '#f5c542', 0, 0.05, 0), box(1.56, 0.1, 1.26, '#f5c542', 0, 1.2, 0), box(0.12, 1.25, 1.26, '#2f343b', -0.7, 0.62, 0), box(0.12, 1.25, 1.26, '#2f343b', 0.7, 0.62, 0), box(0.3, 0.06, 0.3, '#f5c542', 0, 1.3, 0)]),
    vaultDoor: merge([box(1.28, 1.05, 0.1, '#6a727d', 0.64, 0.0, 0), cyl(0.28, 0.28, 0.06, 14, '#f5c542', 0.64, 0.0, -0.07, Math.PI / 2, 0, 0), cyl(0.1, 0.1, 0.1, 10, '#2f343b', 0.64, 0.0, -0.1, Math.PI / 2, 0, 0), box(0.5, 0.05, 0.05, '#2f343b', 0.64, 0.0, -0.12), box(0.05, 0.5, 0.05, '#2f343b', 0.64, 0.0, -0.12)]),
    dropBody: merge([box(1.25, 1.0, 1.25, '#4f6b3a', 0, 0.5, 0), box(1.3, 0.12, 1.3, '#2f3f24', 0, 0.06, 0), box(1.3, 0.12, 1.3, '#2f3f24', 0, 0.94, 0), box(1.27, 0.18, 1.27, '#ff7a1f', 0, 0.5, 0), box(0.5, 0.5, 0.04, '#ffffff', 0, 0.5, -0.64), box(0.38, 0.1, 0.05, '#e23b3b', 0, 0.5, -0.665), box(0.1, 0.38, 0.05, '#e23b3b', 0, 0.5, -0.665)]),
    dropLid: merge([box(1.2, 0.12, 1.2, '#5c7a44', 0, 0.06, 0.6)]),
  };
  return G;
}
const _mat = () => vcMat();

export class Crates {
  constructor(match) {
    this.m = match; this.list = []; this.group = new THREE.Group(); match.scene.add(this.group); this.t = 0; this.cullT = 0;
    this.beamGeo = new THREE.CylinderGeometry(0.6, 0.6, 1, 10, 1, true); this.beamGeo.translate(0, 0.5, 0);
  }

  mk(kind, x, z, y) {
    const g = geos(), grp = new THREE.Group(), c = { kind, x, z, y, state: 'closed', prog: 0, opener: null, hold: HOLD[kind], mesh: grp, loot: null, t: 0, ang: 0 };
    const body = new THREE.Mesh(kind === 'chest' ? g.chestBody : kind === 'vault' ? g.vaultBody : g.dropBody, _mat()); body.castShadow = false; grp.add(body);
    if (kind === 'chest') { const lid = new THREE.Mesh(g.chestLid, _mat()), pv = new THREE.Group(); pv.position.set(0, 0.42, 0.3); lid.position.z = -0.3; pv.add(lid); grp.add(pv); c.lid = pv; }
    else if (kind === 'vault') { const hinge = new THREE.Group(); hinge.position.set(-0.64, 0.62, -0.62); const d = new THREE.Mesh(g.vaultDoor, _mat()); hinge.add(d); grp.add(hinge); c.lid = hinge; }
    if (kind === 'vault' || kind === 'drop') {
      const bm = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: kind === 'vault' ? 0xffc83a : 0xff4a3a, transparent: true, opacity: kind === 'vault' ? 0.22 : 0.3, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      bm.scale.set(1, kind === 'vault' ? 38 : 260, 1); bm.frustumCulled = false; grp.add(bm); c.beam = bm;
    }
    grp.position.set(x, y, z); grp.rotation.y = Math.random() * TAU; this.group.add(grp); this.list.push(c); return c;
  }

  // chaves: baús dentro das construções, cofres nas cidades
  populate(rnd, nChests) {
    const W = this.m.world, spots = W.lootPoints.filter((p) => p.bld && p.tier >= 0.3);
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    for (let i = 0, n = 0; i < spots.length && n < nChests; i++) {
      const p = spots[i]; if (this.list.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 22)) continue;
      const q = { x: p.x, z: p.z }; W.col.resolve(q, 0.55, W.height(p.x, p.z), 1); const c = this.mk('chest', q.x, q.z, W.height(q.x, q.z)); c.bld = p.bld; c.tier = 0.5 + rnd() * 0.4; n++;
    }
    for (const st of W.settlements) {
      const d = st.def, n = d.type === 'city' ? 2 : d.type === 'port' || d.type === 'town' ? 1 : 0;
      for (let k = 0; k < n; k++) {
        const s = this.freeSpot(d.x, d.z, 6 + k * 14, d.r * 0.6); if (!s) continue;
        const c = this.mk('vault', s[0], s[1], W.height(s[0], s[1])); c.tier = 1; c.name = d.name;
      }
    }
  }

  // procura um ponto livre em anéis a partir de (x,z)
  freeSpot(x, z, r0, rMax) {
    const W = this.m.world;
    for (let r = r0; r <= rMax; r += 4) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + r, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, h = W.height(px, pz), T = W.trainSpot;
      if (this.m.mode.id === 'train' && T && Math.abs(px - T.x) < 14 && pz < T.z + 12 && pz > T.z - 126) continue; // não atrapalha o campo de tiro
      if (h > 1.2 && !W.indoor(px, pz) && !W.col.blocked(px, pz, 2.2, h, 2.2) && !this.list.some((c) => Math.hypot(c.x - px, c.z - pz) < 8)) return [px, pz];
    }
    return null;
  }

  spawnDrop(x, z) {
    const W = this.m.world, y = W.height(x, z), c = this.mk('drop', x, z, y + 380); c.gy = y; c.state = 'falling'; c.tier = 1;
    const ch = buildChute(2); ch.scale.setScalar(1.7); ch.position.y = 5.2; ch.rotation.y = Math.random() * TAU; c.chute = ch; c.mesh.add(ch);
    for (const [sx, sz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 4.6, 4), new THREE.MeshBasicMaterial({ color: 0xdddddd })); l.position.set(sx * 0.5, 3, sz * 0.5); l.rotation.set(sz * 0.2, 0, -sx * 0.2); c.mesh.add(l); (c.lines = c.lines || []).push(l); }
    return c;
  }

  nearest(x, z, r, a) {
    let best = null, bd = r;
    for (const c of this.list) {
      if (c.state !== 'closed' && c.state !== 'opening') continue; if (c.opener && c.opener !== a) continue;
      const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  startOpen(c, a) {
    if (c.state !== 'closed' || (c.opener && c.opener !== a)) return false;
    c.opener = a; c.prog = 0; c.state = 'opening'; a.opening = c; c.startHit = a.lastHitT;
    if (c.kind === 'vault') noise(this.m, c.x, c.z, 110, a);
    if (a.isPlayer) Audio.play('click');
    return true;
  }
  cancel(c) { const a = c.opener; if (a) a.opening = null; c.opener = null; c.prog = 0; if (c.state === 'opening') c.state = 'closed'; if (a && a.isPlayer && a.alive) this.m.hud.toast('Abertura cancelada'); }

  open(c, a) {
    if (c.opener) c.opener.opening = null; c.opener = null; c.state = 'open'; c.t = 0;
    const items = [], r = Math.random;
    if (c.kind === 'chest') for (let i = 0; i < 3; i++) items.push(rollItem(r, c.tier));
    else if (c.kind === 'vault') { items.push({ kind: 'weapon', id: r() < 0.5 ? 'falcao' : 'ceifador' }, { kind: 'vest', lvl: 3 }, { kind: 'helmet', lvl: 3 }, rollItem(r, 1), rollItem(r, 1), { kind: 'att', id: ['silencer', 'sight', 'mag'][Math.floor(r() * 3)] }); }
    else { const w = ['falcao', 'ceifador', 'aurora', 'corvo'][Math.floor(r() * 4)]; items.push({ kind: 'weapon', id: w }, { kind: 'vest', lvl: 3 }, { kind: 'helmet', lvl: 3 }, { kind: 'cons', id: 'medkit', n: 2 }, { kind: 'att', id: 'silencer' }, { kind: 'att', id: 'sight' }, { kind: 'att', id: 'mag' }, { kind: 'cons', id: 'grenade', n: 2 }, rollItem(r, 1)); }
    const wdef = items.find((i) => i.kind === 'weapon'); if (wdef && c.kind !== 'chest') { const w = wdef.id; const t = w === 'falcao' ? 'heavy' : 'medium'; items.push({ kind: 'ammo', type: t, n: t === 'heavy' ? 10 : 60 }); }
    items.forEach((def, i) => { const an = (i / items.length) * TAU + 0.5, rr = c.kind === 'chest' ? 0.95 : 1.5; this.m.loot.spawn(def, c.x + Math.cos(an) * rr, c.z + Math.sin(an) * rr, c.y); });
    Audio.playAt('pickup', Math.hypot(c.x - this.m.player.pos.x, c.z - this.m.player.pos.z));
    if (a && a.isPlayer) { const S = SAVE.stats; if (c.kind === 'chest') S.chests++; else if (c.kind === 'vault') S.vaults++; else S.drops++; save(); this.m.hud.toast(c.kind === 'drop' ? 'Suprimento aberto!' : c.kind === 'vault' ? 'Cofre aberto!' : 'Baú aberto!'); this.m.onAch(); }
    if (c.beam) c.beam.visible = false;
  }

  update(dt) {
    this.t += dt; const m = this.m, P = m.player;
    for (const c of this.list) {
      if (c.state === 'falling') {
        c.y -= (c.y - c.gy > 60 ? 9 : 6) * dt; c.mesh.position.y = c.y; c.mesh.rotation.y += dt * 0.1; c.chute.rotation.z = Math.sin(this.t * 1.3) * 0.05;
        if (c.y <= c.gy) { c.y = c.gy; c.mesh.position.y = c.y; c.state = 'closed'; c.mesh.remove(c.chute); if (c.lines) for (const l of c.lines) c.mesh.remove(l); c.chute = null; Audio.playAt('land', Math.hypot(c.x - P.pos.x, c.z - P.pos.z)); if (m.onDropLanded) m.onDropLanded(c); }
        continue;
      }
      if (c.state === 'opening') {
        const a = c.opener; const d = a ? Math.hypot(a.pos.x - c.x, a.pos.z - c.z) : 99;
        if (!a || !a.alive || a.state !== 'ground' || d > 3.6 || a.lastHitT > c.startHit) { this.cancel(c); continue; }
        c.prog += dt / ((c.opener && c.opener.ab && c.opener.ab.loot) || 1); if (c.prog >= c.hold) this.open(c, a);
      }
      if (c.lid) { const target = c.state === 'open' ? 1 : c.state === 'opening' ? 0.12 * Math.min(1, c.prog / c.hold * 6) : 0; c.ang += (target - c.ang) * Math.min(1, dt * 5); if (c.kind === 'chest') c.lid.rotation.x = c.ang * 1.9; else c.lid.rotation.y = c.ang * 1.7; }
    }
    this.cullT -= dt; if (this.cullT <= 0) { this.cullT = 0.6; const cam = m.camera.position; for (const c of this.list) c.mesh.visible = c.state === 'falling' || c.beam ? true : Math.hypot(c.x - cam.x, c.z - cam.z) < 170; }
  }

  dispose() { this.m.scene.remove(this.group); this.list.length = 0; }
}
