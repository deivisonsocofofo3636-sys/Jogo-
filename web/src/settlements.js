// Layout procedural dos assentamentos: cada lugar tem paleta e estilos de casa próprios (cores, telhados, varandas, caixas d'água).
import { Layer, addBuilding, addCar, addCrate, addLamp, addFence } from './lbuilder.js';
import { FACADE_DEFS } from './textures.js';
import { mulberry32 } from './util.js';

const CARS = ['#e0342f', '#2f6fe0', '#f2f2ee', '#2fb85a', '#ffc21a', '#1e1e24', '#ff8a1a', '#8a3fe0'];
const TILE = ['#e2603a', '#d4502f', '#c0432e', '#e8794a', '#a8402c'];
const SLATE = ['#5b82ae', '#4f7596', '#6a9a82', '#8070b0'];
const METAL = ['#7fb0d8', '#9cc0a8', '#d89070', '#b4bcc4'];
const FLAT = ['#9aa0a8', '#b8ae9c', '#8a9096', '#a89a8a'];
const TRIM = ['#fff6ea', '#ffffff', '#fff0d0'];
const DOORS = ['#c0392b', '#2e86de', '#1e9e6a', '#f2a81d', '#6c3fb5', '#1c1c24'];
const TINTS = ['#ffffff', '#fff6ea', '#f2f7ff', '#fffbe6'];
const ID = Object.fromEntries(FACADE_DEFS.map((d, i) => [d.id, i]));

// fachadas preferidas de cada lugar (índices em FACADE_DEFS) e telhado dominante
const PAL = {
  centro:   { fi: ['rosa', 'amarelo', 'azul', 'menta', 'tijolo', 'lilas', 'terra'], tower: ['grafite', 'azul', 'grafite'] },
  porto:    { fi: ['tijolo', 'amarelo', 'azul', 'terra'], tower: ['grafite'] },
  alvorada: { fi: ['rosa', 'menta', 'lilas', 'amarelo'], tower: ['azul'] },
  monte:    { fi: ['lilas', 'terra', 'amarelo', 'rosa'], tower: ['azul'] },
  pedreira: { fi: ['tijolo', 'terra', 'grafite'], tower: ['grafite'] },
  lago:     { fi: ['azul', 'menta', 'rosa'], tower: ['azul'] },
  cinzas:   { fi: ['terra', 'amarelo', 'tijolo'], tower: ['grafite'] },
  campo:    { fi: ['menta', 'amarelo', 'rosa', 'terra'], tower: ['azul'] },
  torre:    { fi: ['grafite', 'azul', 'lilas', 'rosa'], tower: ['grafite', 'azul'] },
};

const pick = (r, a) => a[Math.floor(r() * a.length)];
const rnd = (r, a, b) => a + r() * (b - a);
const overlaps = (list, x0, z0, x1, z1, m) => list.some((b) => x0 < b.x1 + m && x1 > b.x0 - m && z0 < b.z1 + m && z1 > b.z0 - m);

function sideToward(cx, cz, x, z) { // lado da porta voltado para (cx,cz)
  return Math.abs(cx - x) > Math.abs(cz - z) ? (cx > x ? 1 : 3) : (cz > z ? 2 : 0);
}

export function buildSettlement(S, col, seed) {
  const r = mulberry32(seed), P = new Layer(), R = new Layer(), M = new Layer(), Fs = FACADE_DEFS.map(() => new Layer());
  const out = { def: S, buildings: [], roads: [], loot: [], Fs, P, R, M, lamps: 0 };
  const gy = S.gy, pal = PAL[S.id] || PAL.centro;

  // estilo de cada construção: cor da fachada, telhado, varanda, arbustos etc.
  const styleFor = (ctx) => {
    const fi = ID[pick(r, ctx === 'tower' ? pal.tower : ctx === 'industrial' ? ['tijolo', 'amarelo', 'terra', 'azul'] : pal.fi)];
    const st = { fi, tint: pick(r, TINTS), trim: pick(r, TRIM), doorColor: pick(r, DOORS), RL: P, tank: true };
    if (ctx === 'house') {
      st.roof = pick(r, ['gable', 'gable', 'hip', 'hip', 'shed']);
      st.RL = R; st.roofColor = r() < 0.78 ? pick(r, TILE) : pick(r, SLATE);
      st.porch = r() < 0.65; st.bush = r() < 0.75; st.chimney = r() < 0.35;
    } else if (ctx === 'mid') {
      if (r() < 0.3) { st.roof = pick(r, ['hip', 'gable']); st.RL = R; st.roofColor = pick(r, TILE); st.chimney = r() < 0.2; } else { st.roof = 'flat'; st.roofColor = pick(r, FLAT); }
    } else if (ctx === 'tower') { st.roof = 'flat'; st.roofColor = '#8a8f98'; st.trim = '#e8eef7'; st.tank = false; }
    else { st.roof = r() < 0.7 ? 'gable' : 'flat'; st.RL = M; st.roofColor = pick(r, METAL); st.trim = '#f2f2ee'; }
    return st;
  };
  const make = (spec, ctx, extra = {}) => {
    const st = styleFor(ctx);
    const full = { ...spec, color: FACADE_DEFS[st.fi].base, tint: st.tint, trim: st.trim, roof: st.roof, roofColor: st.roofColor, RL: st.RL, porch: st.porch, bush: st.bush, chimney: st.chimney, doorColor: st.doorColor, tank: st.tank, ...extra };
    return addBuilding(Fs[st.fi], P, col, r, full);
  };
  const house = (x, z, w, d, floors, side, ctx = 'house', extra = {}) => {
    const sp = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, gy, floors, side };
    if (overlaps(out.buildings, sp.x0, sp.z0, sp.x1, sp.z1, 3)) return null;
    const b = make(sp, ctx, extra); out.buildings.push(b);
    if (ctx === 'house' && r() < 0.55) { // cerca baixa na frente da casa, com vão para a porta
      const f = 3.4, fc = pick(r, ['#ffffff', '#ffd23a', '#38b6c8', '#ff7a5c', '#8fd16a']);
      const dc = b.side === 0 || b.side === 2 ? b.door.cx : b.door.cz;
      if (b.side === 0 || b.side === 2) { const zf = b.side === 0 ? b.z0 - f : b.z1 + f; addFence(P, b.x0 - 1.4, zf, dc - 1.8, zf, gy, fc); addFence(P, dc + 1.8, zf, b.x1 + 1.4, zf, gy, fc); }
      else { const xf = b.side === 3 ? b.x0 - f : b.x1 + f; addFence(P, xf, b.z0 - 1.4, xf, dc - 1.8, gy, fc); addFence(P, xf, dc + 1.8, xf, b.z1 + 1.4, gy, fc); }
    }
    return b;
  };

  if (S.type === 'city') {
    const PITCH = 64, SW = 11, R0 = S.r;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const bx = S.x + i * PITCH, bz = S.z + j * PITCH, dc = Math.hypot(bx - S.x, bz - S.z);
      if (dc > R0 - 28) continue;
      const half = (PITCH - SW) / 2, big = dc < 110 && r() < 0.16;
      if (big) {
        const w = rnd(r, 34, 44), d = rnd(r, 34, 44);
        out.buildings.push(make({ x0: bx - w / 2, x1: bx + w / 2, z0: bz - d / 2, z1: bz + d / 2, gy, floors: Math.floor(rnd(r, 5, 9)), side: Math.floor(r() * 4), doorW: 3.4 }, 'tower')); continue;
      }
      for (let li = 0; li < 2; li++) for (let lj = 0; lj < 2; lj++) {
        const lx0 = bx - half + li * half, lz0 = bz - half + lj * half;
        if (r() < 0.16) { // lote vazio: carro + caixotes
          addCar(P, col, lx0 + half / 2, lz0 + half / 2, gy, r() < 0.5, pick(r, CARS));
          addCrate(P, col, lx0 + rnd(r, 4, half - 4), lz0 + rnd(r, 4, half - 4), gy, rnd(r, 1, 2), rnd(r, 0.8, 1.6), rnd(r, 1, 2), '#c98a42');
          continue;
        }
        const w = rnd(r, 12, half - 3), d = rnd(r, 12, half - 3);
        const x0 = lx0 + rnd(r, 1.5, half - w - 1.5 > 1.5 ? half - w - 1.5 : 1.6), z0 = lz0 + rnd(r, 1.5, half - d - 1.5 > 1.5 ? half - d - 1.5 : 1.6);
        const floors = dc < 70 ? Math.floor(rnd(r, 3, 7)) : Math.floor(rnd(r, 1, 4));
        const side = r() < 0.5 ? (li === 0 ? 3 : 1) : (lj === 0 ? 0 : 2);
        out.buildings.push(make({ x0, x1: x0 + w, z0, z1: z0 + d, gy, floors, side }, floors >= 5 ? 'tower' : floors === 1 ? 'house' : 'mid'));
      }
    }
    for (let k = -4; k <= 3; k++) {
      const z = S.z + (k + 0.5) * PITCH, x = S.x + (k + 0.5) * PITCH;
      const hh = Math.sqrt(Math.max(0, R0 * R0 - (z - S.z) ** 2)) - 6, vh = Math.sqrt(Math.max(0, R0 * R0 - (x - S.x) ** 2)) - 6;
      if (hh > 20) out.roads.push({ pts: [[S.x - hh, z], [S.x + hh, z]], w: SW, group: 'h' });
      if (vh > 20) out.roads.push({ pts: [[x, S.z - vh], [x, S.z + vh]], w: SW, group: 'v' });
    }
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
    const alongX = r() < 0.5, R0 = S.r * 0.9;
    out.roads.push({ pts: alongX ? [[S.x - R0, S.z], [S.x + R0, S.z]] : [[S.x, S.z - R0], [S.x, S.z + R0]], w: 9, group: 'h' });
    out.roads.push({ pts: alongX ? [[S.x, S.z - R0 * 0.6], [S.x, S.z + R0 * 0.6]] : [[S.x - R0 * 0.6, S.z], [S.x + R0 * 0.6, S.z]], w: 7, group: 'v' });
    for (const sg of [-1, 1]) for (let t = -R0 + 12; t < R0 - 12; t += rnd(r, 14, 19)) {
      if (Math.abs(t) < 8) continue;
      const w = rnd(r, 8, 12), d = rnd(r, 8, 11), off = sg * (4.5 + 3 + (alongX ? d : w) / 2), side = alongX ? (sg > 0 ? 0 : 2) : (sg > 0 ? 3 : 1);
      const px = alongX ? S.x + t : S.x + off, pz = alongX ? S.z + off : S.z + t;
      const two = r() < 0.3; house(px, pz, w, d, two ? 2 : 1, side, two ? 'mid' : 'house');
    }
    house(S.x + (alongX ? 14 : -20), S.z + (alongX ? -20 : 14), 18, 14, 2, alongX ? 2 : 1, 'mid', { roof: 'flat', roofColor: pick(r, FLAT), RL: P, doorW: 3 });
    for (let i = 0; i < 3; i++) addCar(P, col, S.x + (alongX ? rnd(r, -R0, R0) : 2.5), S.z + (alongX ? 2.5 : rnd(r, -R0, R0)), gy, alongX, pick(r, CARS));
  } else if (S.type === 'village') {
    const n = 6 + Math.floor(r() * 3);
    for (let k = 0; k < n * 3 && out.buildings.length < n; k++) {
      const a = r() * Math.PI * 2, rr = rnd(r, 16, S.r * 0.8), x = S.x + Math.cos(a) * rr, z = S.z + Math.sin(a) * rr;
      house(x, z, rnd(r, 7, 11), rnd(r, 7, 10), 1, sideToward(S.x, S.z, x, z));
    }
    for (let i = 0; i < 4; i++) addCrate(P, col, S.x + rnd(r, -10, 10), S.z + rnd(r, -10, 10), gy, rnd(r, 1, 2), rnd(r, 1, 1.6), rnd(r, 1, 2), '#c98a42');
    out.roads.push({ pts: [[S.x - S.r * 0.7, S.z], [S.x + S.r * 0.7, S.z]], w: 6, group: 'h' });
  } else { // porto / área industrial
    for (let k = 0; k < 4; k++) {
      const x = S.x + (k % 2 ? 1 : -1) * rnd(r, 36, 50), z = S.z + (k < 2 ? -1 : 1) * rnd(r, 28, 40), w = rnd(r, 28, 36), d = rnd(r, 16, 20);
      const b = k < 3 ? house(x, z, w, d, 2, k < 2 ? 2 : 0, 'industrial', { doorW: 5 }) : null;
      if (!b) house(x, z, 14, 11, 2, 0, 'industrial');
    }
    const colors = ['#e0482c', '#2f78c8', '#ffc21a', '#2fa862', '#9aa0a2', '#c04a8a', '#ff8a1a'];
    for (let row = 0; row < 3; row++) for (let c = 0; c < 4; c++) {
      const cx = S.x - 30 + c * 7.2, cz = S.z + (row - 1) * 5.6;
      if (overlaps(out.buildings, cx - 3.1, cz - 1.3, cx + 3.1, cz + 1.3, 1)) continue;
      const hgt = r() < 0.4 ? 5.2 : 2.6, cc = pick(r, colors);
      P.box(cx - 3, gy, cz - 1.2, cx + 3, gy + hgt, cz + 1.2, cc); P.box(cx - 3.05, gy + hgt - 0.12, cz - 1.25, cx + 3.05, gy + hgt, cz + 1.25, '#2a2a30'); col.addBox(cx - 3, cz - 1.2, cx + 3, cz + 1.2, gy, gy + hgt);
    }
    for (let k = 0; k < 3; k++) { const sx = S.x + 62 + k * 11, sz = S.z - 4; P.cylinder(sx, sz, 4, gy, gy + 15, 12, '#f2f2ee'); P.cylinder(sx, sz, 4.2, gy + 13, gy + 14, 12, '#e0482c'); col.addCircle(sx, sz, 4, gy, gy + 15); }
    for (let k = 0; k < 3; k++) { const sx = S.x - 68, sz = S.z - 30 + k * 16; P.cylinder(sx, sz, 5, gy, gy + 6, 12, '#4aa3d8'); col.addCircle(sx, sz, 5, gy, gy + 6); }
    out.roads.push({ pts: [[S.x - S.r * 0.85, S.z + 6], [S.x + S.r * 0.85, S.z + 6]], w: 9, group: 'h' }, { pts: [[S.x + 4, S.z - S.r * 0.7], [S.x + 4, S.z + S.r * 0.7]], w: 7, group: 'v' });
  }
  for (const b of out.buildings) { out.loot.push(...b.loot.map((p) => ({ ...p, bld: b }))); }
  for (let i = 0; i < 6; i++) { const a = r() * 6.28, rr = rnd(r, 8, S.r * 0.7), x = S.x + Math.cos(a) * rr, z = S.z + Math.sin(a) * rr; if (!col.blocked(x, z, 1, gy, 1.5)) out.loot.push({ x, z, bld: null }); }
  return out;
}
