// Camadas de geometria divididas em blocos do mapa: cada bloco vira uma malha e só é desenhado quando a câmera está perto.
import { Layer } from './lbuilder.js';

export class Chunks {
  constructor(size, shade = false) { this.size = size; this.shade = shade; this.map = new Map(); }
  at(x, z) {
    const k = Math.floor(x / this.size) + ':' + Math.floor(z / this.size); let L = this.map.get(k);
    if (!L) { L = new Layer(); L.shade = this.shade; this.map.set(k, L); }
    return L;
  }
  build(material, group, shadows = false, lean = false) {
    const out = [];
    for (const L of this.map.values()) {
      if (!L.n) continue;
      const mesh = L.mesh(material, shadows, lean); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix); group.add(mesh); out.push({ mesh, x0: b.min.x, z0: b.min.z, x1: b.max.x, z1: b.max.z });
    }
    this.map.clear(); return out;
  }
}

// liga só os blocos a até `range` metros do ponto (x,z)
export function cull(list, x, z, range) {
  const r2 = range * range;
  for (const c of list) { const dx = x < c.x0 ? c.x0 - x : x > c.x1 ? x - c.x1 : 0, dz = z < c.z0 ? c.z0 - z : z > c.z1 ? z - c.z1 : 0; c.mesh.visible = dx * dx + dz * dz <= r2; }
}
