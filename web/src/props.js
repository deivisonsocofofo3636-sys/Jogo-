// Props espalhados pelo mapa: postes nas estradas, carcaças de carros, barris, caçambas e fardos de feno (com colisão).
import * as THREE from 'three';
import { Layer, addCar } from './lbuilder.js';
import { SETTLEMENTS } from './terrain.js';
import { mulberry32 } from './util.js';

const BARREL = ['#d9382c', '#2f78d8', '#e8b020', '#3c9a52'];
const RUST = ['#8a5a3c', '#6f7a80', '#7a4a3a', '#5d6b52', '#9a7a4a'];
const SKIP = new Set(['plane']);

export function buildProps(world, material) {
  const r = mulberry32(2024), P = new Layer(), col = world.col, T = world.terrain, bl = world.buildings;
  let count = { pole: 0, wreck: 0, barrel: 0, dump: 0, hay: 0 };
  const free = (x, z, rad) => {
    const h = T.getHeight(x, z); if (h < 1.2 || T.slope(x, z) > 0.32 || col.blocked(x, z, rad, h, 2)) return false;
    for (const b of bl) if (x > b.x0 - 1.5 - rad && x < b.x1 + 1.5 + rad && z > b.z0 - 1.5 - rad && z < b.z1 + 1.5 + rad) return false;
    for (const q of world.noGrass) if (x > q.x0 - rad && x < q.x1 + rad && z > q.z0 - rad && z < q.z1 + rad) return false; // ruas e praças
    for (const q of world.lots) if (x > q.x0 - rad && x < q.x1 + rad && z > q.z0 - rad && z < q.z1 + rad) return false; // quintais
    return true;
  };
  const inAny = (x, z, m = 0) => SETTLEMENTS.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + m);
  const around = (s) => { const a = r() * Math.PI * 2, d = s.r * (0.15 + 0.8 * Math.sqrt(r())); return [s.x + Math.cos(a) * d, s.z + Math.sin(a) * d]; };
  const barrel = (x, z, gy, c) => { P.cylinder(x, z, 0.34, gy, gy + 0.95, 8, c); P.cylinder(x, z, 0.355, gy + 0.5, gy + 0.56, 8, '#2a2d31'); col.addCircle(x, z, 0.36, gy, gy + 0.95); };

  // postes de energia ao longo das estradas entre localidades
  for (const rd of world.roads) {
    if (!rd.link) continue;
    for (let i = 2; i < rd.pts.length - 2; i += 4) {
      const p = rd.pts[i], q = rd.pts[i + 1]; let dx = q[0] - p[0], dz = q[1] - p[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const side = (i / 4) % 2 ? 1 : -1, x = p[0] - dz * side * (rd.w / 2 + 2.6), z = p[1] + dx * side * (rd.w / 2 + 2.6);
      if (inAny(x, z, 20) || !free(x, z, 0.5)) continue;
      const gy = T.getHeight(x, z);
      P.box(x - 0.12, gy, z - 0.12, x + 0.12, gy + 9, z + 0.12, '#5a4632'); P.box(x - 1.2, gy + 8.2, z - 0.08, x + 1.2, gy + 8.4, z + 0.08, '#4a3a28');
      for (const o of [-1, 0, 1]) P.box(x + o * 0.95 - 0.05, gy + 8.4, z - 0.05, x + o * 0.95 + 0.05, gy + 8.7, z + 0.05, '#e8e8e0');
      col.addCircle(x, z, 0.2, gy, gy + 9); count.pole++;
    }
    // carcaças de carros na pista
    if (r() < 0.8) {
      const i = 1 + Math.floor(r() * (rd.pts.length - 2)), p = rd.pts[i], q = rd.pts[i + 1] || p, along = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]);
      const x = p[0] + (along ? 0 : 1.8), z = p[1] + (along ? 1.8 : 0);
      if (!inAny(x, z, 10) && free(x, z, 2.4)) { addCar(P, col, x, z, T.getHeight(x, z), along, RUST[Math.floor(r() * RUST.length)]); count.wreck++; }
    }
  }

  // barris, caçambas e entulho nas localidades
  for (const s of SETTLEMENTS) {
    const nB = { city: 6, port: 6, town: 4, village: 2 }[s.type], nD = { city: 6, port: 4, town: 3, village: 1 }[s.type];
    for (let k = 0; k < nB; k++) {
      const [x, z] = around(s); if (!free(x, z, 1.7)) continue; const gy = T.getHeight(x, z), c = BARREL[Math.floor(r() * BARREL.length)];
      barrel(x, z, gy, c); barrel(x + 0.8, z + 0.1, gy, c); barrel(x + 0.35, z + 0.75, gy, BARREL[Math.floor(r() * BARREL.length)]); count.barrel += 3;
    }
    for (let k = 0; k < nD; k++) {
      const [x, z] = around(s), alongX = r() < 0.5, ex = alongX ? 1.05 : 0.55, ez = alongX ? 0.55 : 1.05; if (!free(x, z, 1.6)) continue; const gy = T.getHeight(x, z);
      P.box(x - ex, gy, z - ez, x + ex, gy + 1.1, z + ez, '#2f8a4a'); P.box(x - ex - 0.05, gy + 1.1, z - ez - 0.05, x + ex + 0.05, gy + 1.18, z + ez + 0.05, '#1f5c33');
      col.addBox(x - ex, z - ez, x + ex, z + ez, gy, gy + 1.18); count.dump++;
    }
  }

  // fardos de feno nos campos
  for (let tries = 0; tries < 160 && count.hay < 28; tries++) {
    const x = (r() - 0.5) * 1500, z = (r() - 0.5) * 1500; if (inAny(x, z, 30) || !free(x, z, 1.2) || T.getHeight(x, z) < 3) continue;
    const gy = T.getHeight(x, z); P.cylinder(x, z, 0.8, gy, gy + 1.1, 10, '#d8b84a'); P.cylinder(x, z, 0.82, gy + 0.5, gy + 0.56, 10, '#b08a30'); col.addCircle(x, z, 0.82, gy, gy + 1.1); count.hay++;
  }

  const mesh = P.mesh(material, true); mesh.name = 'props'; mesh.userData.count = count;
  return mesh;
}
