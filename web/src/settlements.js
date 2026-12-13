// Layout procedural dos assentamentos: cidade em quadras, vilas, vilarejos e áreas portuárias/industriais.
import { Layer, addBuilding, addCar, addCrate, addLamp } from './lbuilder.js';
import { mulberry32 } from './util.js';

const WALLS = ['#b9b1a2', '#a8826a', '#9aa3a8', '#c7bda4', '#8f9a8a', '#b58a72', '#a7a79f', '#b3a08a'];
const ROOFS = ['#8a4a35', '#5d5f63', '#6b4a3a', '#44505a'];
const CARS = ['#8d2b2b', '#2b4a7a', '#b8b8b0', '#3f4a3a', '#c9a227', '#1e1e20', '#7a7a7a'];

const pick = (r, a) => a[Math.floor(r() * a.length)];
const rnd = (r, a, b) => a + r() * (b - a);
const overlaps = (list, x0, z0, x1, z1, m) => list.some((b) => x0 < b.x1 + m && x1 > b.x0 - m && z0 < b.z1 + m && z1 > b.z0 - m);

function sideToward(cx, cz, x, z) { // lado da porta voltado para (cx,cz)
  return Math.abs(cx - x) > Math.abs(cz - z) ? (cx > x ? 1 : 3) : (cz > z ? 2 : 0);
}

export function buildSettlement(S, col, seed) {
  const r = mulberry32(seed), F = new Layer(), P = new Layer();
  const out = { def: S, buildings: [], roads: [], loot: [], F, P, lamps: 0 };
  const gy = S.gy;
  const house = (x, z, w, d, floors, side, extra = {}) => {
    const sp = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, gy, floors, side, color: pick(r, WALLS), roofColor: pick(r, ROOFS), roof: 'gable', ...extra };
    if (overlaps(out.buildings, sp.x0, sp.z0, sp.x1, sp.z1, 3)) return null;
    const b = addBuilding(F, P, col, r, sp); out.buildings.push(b); return b;
  };

  if (S.type === 'city') {
    const PITCH = 64, SW = 11, R = S.r;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const bx = S.x + i * PITCH, bz = S.z + j * PITCH, dc = Math.hypot(bx - S.x, bz - S.z);
      if (dc > R - 28) continue;
      const half = (PITCH - SW) / 2, big = dc < 110 && r() < 0.16;
      if (big) {
        const w = rnd(r, 34, 44), d = rnd(r, 34, 44);
        const b = addBuilding(F, P, col, r, { x0: bx - w / 2, x1: bx + w / 2, z0: bz - d / 2, z1: bz + d / 2, gy, floors: Math.floor(rnd(r, 5, 9)), side: Math.floor(r() * 4), color: pick(r, WALLS), roofColor: '#46464a', doorW: 3.4 });
        out.buildings.push(b); continue;
      }
      for (let li = 0; li < 2; li++) for (let lj = 0; lj < 2; lj++) {
        const lx0 = bx - half + li * half, lz0 = bz - half + lj * half;
        if (r() < 0.16) { // lote vazio: carro + destroços
          addCar(P, col, lx0 + half / 2, lz0 + half / 2, gy, r() < 0.5, pick(r, CARS));
          addCrate(P, col, lx0 + rnd(r, 4, half - 4), lz0 + rnd(r, 4, half - 4), gy, rnd(r, 1, 2), rnd(r, 0.8, 1.6), rnd(r, 1, 2), '#6c675e');
          continue;
        }
        const w = rnd(r, 12, half - 3), d = rnd(r, 12, half - 3);
        const x0 = lx0 + rnd(r, 1.5, half - w - 1.5 > 1.5 ? half - w - 1.5 : 1.6), z0 = lz0 + rnd(r, 1.5, half - d - 1.5 > 1.5 ? half - d - 1.5 : 1.6);
        const floors = dc < 70 ? Math.floor(rnd(r, 3, 7)) : Math.floor(rnd(r, 1, 4));
        const side = r() < 0.5 ? (li === 0 ? 3 : 1) : (lj === 0 ? 0 : 2);
        out.buildings.push(addBuilding(F, P, col, r, { x0, x1: x0 + w, z0, z1: z0 + d, gy, floors, side, color: pick(r, WALLS), roofColor: '#46464a' }));
      }
    }
    for (let k = -4; k <= 3; k++) {
      const z = S.z + (k + 0.5) * PITCH, x = S.x + (k + 0.5) * PITCH;
      const hh = Math.sqrt(Math.max(0, R * R - (z - S.z) ** 2)) - 6, vh = Math.sqrt(Math.max(0, R * R - (x - S.x) ** 2)) - 6;
      if (hh > 20) out.roads.push({ pts: [[S.x - hh, z], [S.x + hh, z]], w: SW, group: 'h' });
      if (vh > 20) out.roads.push({ pts: [[x, S.z - vh], [x, S.z + vh]], w: SW, group: 'v' });
    }
    // carros e postes nas ruas
    for (const rd of out.roads) {
      const [a, b] = rd.pts, horiz = rd.group === 'h', len = horiz ? b[0] - a[0] : b[1] - a[1];
      for (let t = 12; t < len - 12; t += 30) {
        const off = (r() < 0.5 ? -1 : 1) * 6.6, px = horiz ? a[0] + t : a[0] + off, pz = horiz ? a[1] + off : a[1] + t;
        addLamp(P, col, px, pz, gy); out.lamps++;
        if (r() < 0.35) {
          const o2 = (r() < 0.5 ? -1 : 1) * rnd(r, 1.8, 3.6), cx = horiz ? a[0] + t + 10 : a[0] + o2, cz = horiz ? a[1] + o2 : a[1] + t + 10;
          if (!col.blocked(cx, cz, 2.6, gy, 2)) addCar(P, col, cx, cz, gy, horiz, pick(r, CARS));
        }
      }
    }
  } else if (S.type === 'town') {
    const alongX = r() < 0.5, R = S.r * 0.9;
    out.roads.push({ pts: alongX ? [[S.x - R, S.z], [S.x + R, S.z]] : [[S.x, S.z - R], [S.x, S.z + R]], w: 9, group: 'h' });
    out.roads.push({ pts: alongX ? [[S.x, S.z - R * 0.6], [S.x, S.z + R * 0.6]] : [[S.x - R * 0.6, S.z], [S.x + R * 0.6, S.z]], w: 7, group: 'v' });
    for (const sg of [-1, 1]) for (let t = -R + 12; t < R - 12; t += rnd(r, 14, 19)) {
      if (Math.abs(t) < 8) continue;
      const w = rnd(r, 8, 12), d = rnd(r, 8, 11), off = sg * (4.5 + 3 + (alongX ? d : w) / 2), side = alongX ? (sg > 0 ? 0 : 2) : (sg > 0 ? 3 : 1);
      const px = alongX ? S.x + t : S.x + off, pz = alongX ? S.z + off : S.z + t;
      house(px, pz, w, d, r() < 0.3 ? 2 : 1, side);
    }
    house(S.x + (alongX ? 14 : -20), S.z + (alongX ? -20 : 14), 18, 14, 2, alongX ? 2 : 1, { roof: 'flat', roofColor: '#4a4a4d', doorW: 3 });
    for (let i = 0; i < 3; i++) addCar(P, col, S.x + (alongX ? rnd(r, -R, R) : 2.5), S.z + (alongX ? 2.5 : rnd(r, -R, R)), gy, alongX, pick(r, CARS));
  } else if (S.type === 'village') {
    const n = 6 + Math.floor(r() * 3);
    for (let k = 0; k < n * 3 && out.buildings.length < n; k++) {
      const a = r() * Math.PI * 2, rr = rnd(r, 16, S.r * 0.8), x = S.x + Math.cos(a) * rr, z = S.z + Math.sin(a) * rr;
      house(x, z, rnd(r, 7, 11), rnd(r, 7, 10), 1, sideToward(S.x, S.z, x, z));
    }
    for (let i = 0; i < 4; i++) addCrate(P, col, S.x + rnd(r, -10, 10), S.z + rnd(r, -10, 10), gy, rnd(r, 1, 2), rnd(r, 1, 1.6), rnd(r, 1, 2), '#7a5a38');
    out.roads.push({ pts: [[S.x - S.r * 0.7, S.z], [S.x + S.r * 0.7, S.z]], w: 6, group: 'h' });
  } else { // port / industrial
    for (let k = 0; k < 4; k++) {
      const x = S.x + (k % 2 ? 1 : -1) * rnd(r, 36, 50), z = S.z + (k < 2 ? -1 : 1) * rnd(r, 28, 40), w = rnd(r, 28, 36), d = rnd(r, 16, 20);
      const b = k < 3 ? house(x, z, w, d, 2, k < 2 ? 2 : 0, { roof: 'flat', roofColor: '#55575a', doorW: 5, color: pick(r, ['#8d9aa3', '#a39c8b', '#7e8a7a']) }) : null;
      if (!b) house(x, z, 14, 11, 2, 0, { roof: 'flat', roofColor: '#55575a' });
    }
    const colors = ['#b5472f', '#2f5f8f', '#c9a227', '#3f7a4f', '#8a8a86', '#8f3a6a'];
    for (let row = 0; row < 3; row++) for (let c = 0; c < 4; c++) {
      const cx = S.x - 30 + c * 7.2, cz = S.z + (row - 1) * 5.6 + 70 * (S.id === 'porto' ? -0.0 : 0.0) + 60 * (row === 2 ? 0 : 0);
      if (overlaps(out.buildings, cx - 3.1, cz - 1.3, cx + 3.1, cz + 1.3, 1)) continue;
      const hgt = r() < 0.4 ? 5.2 : 2.6;
      P.box(cx - 3, gy, cz - 1.2, cx + 3, gy + hgt, cz + 1.2, pick(r, colors)); col.addBox(cx - 3, cz - 1.2, cx + 3, cz + 1.2, gy, gy + hgt);
    }
    for (let k = 0; k < 3; k++) { const sx = S.x + 62 + k * 11, sz = S.z - 4; P.cylinder(sx, sz, 4, gy, gy + 15, 12, '#b9b9b2'); col.addCircle(sx, sz, 4, gy, gy + 15); }
    for (let k = 0; k < 3; k++) { const sx = S.x - 68, sz = S.z - 30 + k * 16; P.cylinder(sx, sz, 5, gy, gy + 6, 12, '#7d8b94'); col.addCircle(sx, sz, 5, gy, gy + 6); }
    out.roads.push({ pts: [[S.x - S.r * 0.85, S.z + 6], [S.x + S.r * 0.85, S.z + 6]], w: 9, group: 'h' }, { pts: [[S.x + 4, S.z - S.r * 0.7], [S.x + 4, S.z + S.r * 0.7]], w: 7, group: 'v' });
  }
  // pontos de loot externos (perto das construções)
  for (const b of out.buildings) { out.loot.push(...b.loot.map((p) => ({ ...p, bld: b }))); }
  for (let i = 0; i < 6; i++) { const a = r() * 6.28, rr = rnd(r, 8, S.r * 0.7), x = S.x + Math.cos(a) * rr, z = S.z + Math.sin(a) * rr; if (!col.blocked(x, z, 1, gy, 1.5)) out.loot.push({ x, z, bld: null }); }
  return out;
}
