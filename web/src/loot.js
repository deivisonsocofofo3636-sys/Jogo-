// Loot no chão: geração por região, renderização instanciada, coleta e queda de itens.
import * as THREE from 'three';
import { WEAPONS, AMMO, ARMOR, CONSUMABLES, RARITY, ATTACH } from './config.js';
import { Audio } from './audio.js';
import { variantKey, itemGeo, itemScale } from './items3d.js';
import { rollItem } from './lootroll.js';
export { rollItem };

const CAP = 1300, CELL = 16, PER = 420;
// só o que está perto da câmera vai para a GPU: modelos até NEAR m, feixes de luz até FAR m (o zoom da mira aumenta o alcance)
const NEAR = 100, FAR = 230;
const cellKey = (cx, cz) => (cx + 512) * 4096 + cz + 512;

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

export class LootManager {
  constructor(scene, world) {
    this.world = world; this.items = []; this.free = []; this.grid = new Map(); this.t = 0; this.near = [];
    this.V = new Map(); this.vmat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const beam = new THREE.CylinderGeometry(0.07, 0.07, 6, 5, 1, true); beam.translate(0, 3, 0);
    this.beams = new THREE.InstancedMesh(beam, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }), CAP);
    for (const m of [this.beams]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
    this.beams.count = 0; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.col = new THREE.Color();
    this.beams.setColorAt(0, this.col); // cria o atributo de cor já no começo (evita recompilar o shader no meio da partida)
    this.scene = scene; this.bn = 0; this.vx = 0; this.vz = 0; this.zk = 1; this.dirty = true;
  }

  clear() { this.items.length = 0; this.free.length = 0; this.grid.clear(); this.bn = 0; this.beams.count = 0; this.dirty = true; for (const v of this.V.values()) { v.n = 0; v.total = 0; v.mesh.count = 0; } }

  // malha instanciada de uma variante (arma, munição, colete, capacete, consumível), criada sob demanda
  variant(it) {
    const k = variantKey(it); let v = this.V.get(k);
    if (!v) {
      const mesh = new THREE.InstancedMesh(itemGeo(it, itemColor(it)), this.vmat, PER);
      mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.castShadow = false; this.scene.add(mesh);
      v = { mesh, n: 0, total: 0, k: itemScale(it) }; this.V.set(k, v);
    }
    return v;
  }

  key(x, z) { return cellKey(Math.floor(x / CELL), Math.floor(z / CELL)); }

  spawn(def, x, z, y) {
    const probe = { ...def }, vr = this.variant(probe);
    if (vr.total >= PER) return null;
    let idx;
    if (this.free.length) idx = this.free.pop(); else { if (this.items.length >= CAP) return null; idx = this.items.length; this.items.push(null); }
    vr.total++;
    const it = { ...def, x, z, y: y == null ? this.world.height(x, z) : y, idx, vi: -1, bi: -1, vr, active: true, rot: Math.random() * 6.28 };
    it.color = itemColor(it); it.name = itemName(it); it.ky = this.world.indoor(it.x, it.z) ? 0.2 : 1; this.items[idx] = it;
    const k = this.key(x, z); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(it);
    if (!this.dirty) this.show(it, Math.hypot(x - this.vx, z - this.vz));
    return it;
  }

  // coloca o item nos buffers de desenho se ele estiver ao alcance da câmera
  show(it, d) {
    if (d > FAR * this.zk) return;
    if (this.bn >= CAP || it.vr.n >= PER) { this.dirty = true; return; } // buffers com buracos: reorganiza no próximo quadro
    it.bi = this.bn++; this.p.set(it.x, it.y, it.z); this.q.identity(); this.s.set(1, it.ky, 1); this.m.compose(this.p, this.q, this.s); this.beams.setMatrixAt(it.bi, this.m);
    this.beams.setColorAt(it.bi, this.col.set(it.color)); this.beams.count = this.bn; this.beams.instanceMatrix.needsUpdate = true; this.beams.instanceColor.needsUpdate = true;
    if (d > NEAR * this.zk) return;
    it.vi = it.vr.n++; it.vr.mesh.count = it.vr.n; this.write(it, 0);
  }

  rebuild(x, z, zk) {
    this.vx = x; this.vz = z; this.zk = zk; this.dirty = false; this.bn = 0; this.beams.count = 0;
    for (const v of this.V.values()) { v.n = 0; v.mesh.count = 0; }
    for (const it of this.items) { if (!it || !it.active) continue; it.vi = it.bi = -1; this.show(it, Math.hypot(it.x - x, it.z - z)); }
  }

  write(it, bob) {
    this.e.set(0, it.rot, 0); this.q.setFromEuler(this.e); this.p.set(it.x, it.y + 0.4 + bob, it.z); this.s.setScalar(it.vr.k);
    this.m.compose(this.p, this.q, this.s); it.vr.mesh.setMatrixAt(it.vi, this.m); it.vr.mesh.instanceMatrix.needsUpdate = true;
  }

  remove(it) {
    if (!it.active) return; it.active = false;
    const arr = this.grid.get(this.key(it.x, it.z)); if (arr) { const i = arr.indexOf(it); if (i >= 0) arr.splice(i, 1); }
    this.m.makeScale(0, 0, 0);
    if (it.vi >= 0) { it.vr.mesh.setMatrixAt(it.vi, this.m); it.vr.mesh.instanceMatrix.needsUpdate = true; }
    if (it.bi >= 0) { this.beams.setMatrixAt(it.bi, this.m); this.beams.instanceMatrix.needsUpdate = true; }
    this.items[it.idx] = { active: false }; this.free.push(it.idx); it.vr.total--;
  }

  nearby(x, z, r, out = []) {
    out.length = 0; const c = Math.ceil(r / CELL), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), r2 = r * r;
    for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) { const a = this.grid.get(cellKey(cx + i, cz + j)); if (!a) continue; for (const it of a) { const dx = it.x - x, dz = it.z - z, d2 = dx * dx + dz * dz; if (d2 <= r2) { it.d = Math.sqrt(d2); out.push(it); } } }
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

  // escolhe o que desenhar (quando a câmera anda ou usa zoom) e anima só os itens perto do jogador
  update(dt, px, pz, cam) {
    if (cam) { const zk = Math.min(3.5, Math.max(1, 68 / cam.fov)); if (this.dirty || Math.abs(zk - this.zk) > 0.15 || Math.hypot(cam.position.x - this.vx, cam.position.z - this.vz) > 8) this.rebuild(cam.position.x, cam.position.z, zk); }
    this.t += dt; this.nearby(px, pz, 28, this.near);
    for (const it of this.near) { it.rot += dt * 0.8; if (it.vi >= 0) this.write(it, Math.sin(this.t * 2 + it.idx) * 0.06); }
  }
}

// regras de coleta (compartilhadas por jogador e bots). Retorna true se consumiu o item.
export function tryPickup(a, it, loot, auto) {
  if (loot.net) return loot.net(a, it, auto); // partida online: quem decide é o servidor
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
