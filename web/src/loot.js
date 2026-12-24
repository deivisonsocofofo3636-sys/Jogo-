// Loot no chão: geração por região, renderização instanciada, coleta e queda de itens.
import * as THREE from 'three';
import { WEAPONS, AMMO, ARMOR, CONSUMABLES, RARITY, ATTACH } from './config.js';
import { Audio } from './audio.js';
import { variantKey, itemGeo, itemScale } from './items3d.js';

const CAP = 1300, CELL = 16;
const WLIST = { 0: ['viper', 'zumbido', 'pioneiro'], 1: ['aurora', 'trovao', 'corvo'], 2: ['falcao', 'ceifador'] };

export function itemName(it) {
  if (it.kind === 'weapon') return WEAPONS[it.id].name;
  if (it.kind === 'ammo') return AMMO[it.type].name + ' x' + it.n;
  if (it.kind === 'vest') return ARMOR.vest[it.lvl].name;
  if (it.kind === 'helmet') return ARMOR.helmet[it.lvl].name;
  if (it.kind === 'att') return ATTACH[it.id].name;
  return CONSUMABLES[it.id].name + (it.n > 1 ? ' x' + it.n : '');
}
export function itemColor(it) {
  if (it.kind === 'weapon') return RARITY[WEAPONS[it.id].rarity].color;
  if (it.kind === 'ammo') return AMMO[it.type].color;
  if (it.kind === 'vest' || it.kind === 'helmet') return ['', '#7fb2e0', '#4f86d8', '#a45bf2'][it.lvl];
  if (it.kind === 'att') return ATTACH[it.id].color;
  return CONSUMABLES[it.id].color;
}

export function rollItem(r, tier) {
  const x = r();
  if (x < 0.28) {
    const y = r() * (1 + tier), rar = y > 1.55 + (1 - tier) * 0.4 ? 2 : y > 0.85 ? 1 : 0, list = WLIST[rar];
    return { kind: 'weapon', id: list[Math.floor(r() * list.length)] };
  }
  if (x < 0.52) { const t = r(), type = t < 0.34 ? 'light' : t < 0.64 ? 'medium' : t < 0.86 ? 'shell' : 'heavy'; return { kind: 'ammo', type, n: AMMO[type].pack }; }
  if (x < 0.61) { const l = r() < 0.6 - tier * 0.2 ? 1 : r() < 0.7 ? 2 : 3; return { kind: 'vest', lvl: l }; }
  if (x < 0.69) { const l = r() < 0.6 - tier * 0.2 ? 1 : r() < 0.7 ? 2 : 3; return { kind: 'helmet', lvl: l }; }
  if (x < 0.77) return { kind: 'att', id: ['silencer', 'sight', 'mag'][Math.floor(r() * 3)] };
  const t = r();
  if (t < 0.4) return { kind: 'cons', id: 'bandage', n: 3 };
  if (t < 0.54) return { kind: 'cons', id: 'medkit', n: 1 };
  if (t < 0.70) return { kind: 'cons', id: 'grenade', n: 2 };
  if (t < 0.84) return { kind: 'cons', id: 'ice', n: 1 + (r() < 0.35 ? 1 : 0) };
  return { kind: 'cons', id: 'energy', n: 1 };
}

export class LootManager {
  constructor(scene, world) {
    this.world = world; this.items = []; this.free = []; this.grid = new Map(); this.t = 0; this.near = [];
    this.V = new Map(); this.vmat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const beam = new THREE.CylinderGeometry(0.07, 0.07, 6, 5, 1, true); beam.translate(0, 3, 0);
    this.beams = new THREE.InstancedMesh(beam, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }), CAP);
    for (const m of [this.beams]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
    this.beams.count = 0; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.col = new THREE.Color();
    this.scene = scene;
  }

  clear() { this.items.length = 0; this.free.length = 0; this.grid.clear(); this.beams.count = 0; for (const v of this.V.values()) { v.n = 0; v.free.length = 0; v.mesh.count = 0; } }

  // malha instanciada de uma variante (arma, munição, colete, capacete, consumível), criada sob demanda
  variant(it) {
    const k = variantKey(it); let v = this.V.get(k);
    if (!v) {
      const mesh = new THREE.InstancedMesh(itemGeo(it, itemColor(it)), this.vmat, 420);
      mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.castShadow = false; this.scene.add(mesh);
      v = { mesh, n: 0, free: [], k: itemScale(it) }; this.V.set(k, v);
    }
    return v;
  }

  key(x, z) { return Math.floor(x / CELL) + ',' + Math.floor(z / CELL); }

  spawn(def, x, z, y) {
    const probe = { ...def }, vr = this.variant(probe);
    let vi;
    if (vr.free.length) vi = vr.free.pop(); else { if (vr.n >= 420) return null; vi = vr.n++; vr.mesh.count = vr.n; }
    let idx;
    if (this.free.length) idx = this.free.pop(); else { if (this.items.length >= CAP) { vr.free.push(vi); return null; } idx = this.items.length; this.items.push(null); this.beams.count = this.items.length; }
    const it = { ...def, x, z, y: y == null ? this.world.height(x, z) : y, idx, vi, vr, active: true, rot: Math.random() * 6.28 };
    it.color = itemColor(it); it.name = itemName(it); this.items[idx] = it;
    const k = this.key(x, z); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(it);
    this.col.set(it.color); this.beams.setColorAt(idx, this.col);
    this.write(it, 0); if (this.beams.instanceColor) this.beams.instanceColor.needsUpdate = true;
    return it;
  }

  write(it, bob) {
    this.e.set(0, it.rot, 0); this.q.setFromEuler(this.e); this.p.set(it.x, it.y + 0.4 + bob, it.z); this.s.setScalar(it.vr.k);
    this.m.compose(this.p, this.q, this.s); it.vr.mesh.setMatrixAt(it.vi, this.m); it.vr.mesh.instanceMatrix.needsUpdate = true;
    this.p.set(it.x, it.y, it.z); this.s.set(1, this.world.indoor(it.x, it.z) ? 0.2 : 1, 1); this.m.compose(this.p, this.q, this.s); this.beams.setMatrixAt(it.idx, this.m);
    this.beams.instanceMatrix.needsUpdate = true;
  }

  remove(it) {
    if (!it.active) return; it.active = false;
    const arr = this.grid.get(this.key(it.x, it.z)); if (arr) { const i = arr.indexOf(it); if (i >= 0) arr.splice(i, 1); }
    this.m.makeScale(0, 0, 0); it.vr.mesh.setMatrixAt(it.vi, this.m); this.beams.setMatrixAt(it.idx, this.m);
    it.vr.mesh.instanceMatrix.needsUpdate = this.beams.instanceMatrix.needsUpdate = true;
    this.items[it.idx] = { active: false }; this.free.push(it.idx); it.vr.free.push(it.vi);
  }

  nearby(x, z, r, out = []) {
    out.length = 0; const c = Math.ceil(r / CELL), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) { const a = this.grid.get(cx + i + ',' + (cz + j)); if (!a) continue; for (const it of a) { const d = Math.hypot(it.x - x, it.z - z); if (d <= r) { it.d = d; out.push(it); } } }
    return out;
  }

  // gera o loot inicial
  populate(r, boost = 0) {
    this.clear();
    for (const p of this.world.lootPoints) {
      const n = (p.bld ? (r() < 0.55 ? 2 : 1) : r() < 0.7 ? 1 : 0) + (r() < boost ? 1 : 0);
      for (let k = 0; k < n; k++) { const j = p.bld ? 0.8 : 1.8, q = { x: p.x + (r() - 0.5) * j, z: p.z + (r() - 0.5) * j }; this.world.col.resolve(q, 0.3, this.world.height(q.x, q.z), 0.5); // nada de item preso em parede ou móvel
        const it = this.spawn(rollItem(r, Math.min(1, p.tier)), q.x, q.z); if (it) it.bld = p.bld; }
    }
  }

  // animação só dos itens perto do jogador
  update(dt, px, pz) {
    this.t += dt; this.nearby(px, pz, 28, this.near);
    for (const it of this.near) { it.rot += dt * 0.8; this.write(it, Math.sin(this.t * 2 + it.idx) * 0.06); }
  }
}

// regras de coleta (compartilhadas por jogador e bots). Retorna true se consumiu o item.
export function tryPickup(a, it, loot, auto) {
  let ok = false;
  if (it.kind === 'weapon') {
    const slot = a.giveWeapon(it.id);
    if (slot >= 0) ok = true;
    else if (!auto) { // troca a arma atual
      const old = a.swapWeapon(a.cur, it.id); loot.remove(it); dropWeapon(loot, old, a.pos.x + 0.8, a.pos.z + 0.8, a.pos.y); return true;
    }
  } else if (it.kind === 'att') ok = a.attach(it.id);
  else if (it.kind === 'ammo') ok = a.addAmmo(it.type, it.n) > 0;
  else if (it.kind === 'vest') { if (it.lvl > a.vest) { a.setVest(it.lvl); ok = true; } }
  else if (it.kind === 'helmet') { if (it.lvl > a.helmet) { a.setHelmet(it.lvl); ok = true; } }
  else if (it.kind === 'cons') ok = a.addItem(it.id, it.n) > 0;
  if (ok) { loot.remove(it); if (a.isPlayer) Audio.play('pickup'); }
  return ok;
}

// solta uma arma no chão; os acessórios dela viram itens separados
export function dropWeapon(loot, w, x, z, y) {
  if (!w) return; loot.spawn({ kind: 'weapon', id: w.id }, x, z, y);
  let i = 0; for (const k of Object.keys(w.att || {})) if (w.att[k]) loot.spawn({ kind: 'att', id: k }, x + Math.cos(2 + i) * 0.9, z + Math.sin(2 + i++) * 0.9, y);
}

export function useful(a, it) {
  if (it.kind === 'weapon') return true;
  if (it.kind === 'att') return a.canAttach(it.id);
  if (it.kind === 'ammo') return a.ammo[it.type] < AMMO[it.type].max;
  if (it.kind === 'vest') return it.lvl > a.vest;
  if (it.kind === 'helmet') return it.lvl > a.helmet;
  return a.items[it.id] < CONSUMABLES[it.id].max;
}
