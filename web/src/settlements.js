// Planejamento dos assentamentos: ruas com calçadas e faixas, lotes alinhados, casas mobiliadas, praças e mobiliário urbano.
import { Layer, addBuilding, addCar, addCrate, addFence } from './lbuilder.js';
import { planInterior, buildInterior } from './interiors.js';
import { decorateHome, decorateBlock, lotFrame, yardTools } from './yards.js';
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
const SW = 2; // largura da calçada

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
const hit = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;

// G = camadas compartilhadas por todo o mapa: { inner, detail (blocos), trees }
export function buildSettlement(S, col, seed, G) {
  const r = mulberry32(seed), P = new Layer(), R = new Layer(), M = new Layer(), Fs = FACADE_DEFS.map(() => new Layer()), shell = new Layer(), glow = new Layer();
  shell.shade = true;
  const out = { def: S, buildings: [], roads: [], loot: [], lots: [], streets: [], gates: [], noGrass: [], keep: [], Fs, P, R, M, shell, glow };
  const gy = S.gy, pal = PAL[S.id] || PAL.centro, village = S.type === 'village', sw = village ? 0 : SW;
  const ctx = { col, r, gy, detail: G.detail, trees: G.trees, noGrass: out.noGrass, edges: new Set(), kind: village ? 'village' : 'town' };

  // estilo de cada construção: cor da fachada, telhado, varanda, arbustos etc.
  const styleFor = (kind) => {
    const fi = ID[pick(r, kind === 'tower' ? pal.tower : kind === 'industrial' ? ['tijolo', 'amarelo', 'terra', 'azul'] : pal.fi)];
    const st = { fi, tint: pick(r, TINTS), trim: pick(r, TRIM), doorColor: pick(r, DOORS), RL: P, tank: true };
    if (kind === 'house') {
      st.roof = pick(r, ['gable', 'gable', 'hip', 'hip', 'shed']);
      st.RL = R; st.roofColor = r() < 0.78 ? pick(r, TILE) : pick(r, SLATE);
      st.porch = r() < 0.65; st.bush = r() < 0.75; st.chimney = r() < 0.35;
    } else if (kind === 'mid') {
      if (r() < 0.3) { st.roof = pick(r, ['hip', 'gable']); st.RL = R; st.roofColor = pick(r, TILE); st.chimney = r() < 0.2; } else { st.roof = 'flat'; st.roofColor = pick(r, FLAT); }
    } else if (kind === 'tower') { st.roof = 'flat'; st.roofColor = '#8a8f98'; st.trim = '#e8eef7'; st.tank = false; }
    else { st.roof = r() < 0.7 ? 'gable' : 'flat'; st.RL = M; st.roofColor = pick(r, METAL); st.trim = '#f2f2ee'; }
    return st;
  };

  const make = (spec, kind, extra = {}) => {
    const st = styleFor(kind), plan = planInterior(spec, r, kind === 'industrial' ? 'warehouse' : 'home');
    const full = { ...spec, color: FACADE_DEFS[st.fi].base, tint: st.tint, trim: st.trim, roof: st.roof, roofColor: st.roofColor, RL: st.RL, porch: st.porch, bush: st.bush, chimney: st.chimney, doorColor: st.doorColor, tank: st.tank, doorPos: plan.doorPos, ...extra };
    const b = addBuilding(Fs[st.fi], P, col, r, full); b.doorColor = st.doorColor; b.plan = plan;
    const spots = buildInterior(plan, b, col, shell, G.inner, r);
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    const area = (spec.x1 - spec.x0) * (spec.z1 - spec.z0);
    b.loot = spots.slice(0, Math.min(5, 1 + Math.floor(area / 110))).map(([x, z]) => ({ x, z }));
    out.buildings.push(b); return b;
  };

  // ---------- ruas ----------
  const street = (h, c, a, b, w) => { const s = { h, c, a, b, w }; out.streets.push(s); return s; };
  const sRect = (s, pad) => (s.h ? { x0: s.a, x1: s.b, z0: s.c - s.w / 2 - pad, z1: s.c + s.w / 2 + pad } : { x0: s.c - s.w / 2 - pad, x1: s.c + s.w / 2 + pad, z0: s.a, z1: s.b });
  const quadY = (L, x0, z0, x1, z1, y, color) => { if (x1 - x0 > 0.05 && z1 - z0 > 0.05) L.fy(gy + y, x0, x1, z0, z1, 1, color); };
  const covers = (q, p) => p >= q.a - 0.1 && p <= q.b + 0.1;
  const paveStreets = () => {
    for (const s of out.streets) {
      out.roads.push({ pts: s.h ? [[s.a, s.c], [s.b, s.c]] : [[s.c, s.a], [s.c, s.b]], w: s.w, group: s.h ? 'h' : 'v', lift: s.h ? 0.04 : 0.046, dirt: village });
      out.noGrass.push(sRect(s, sw + 0.2));
      for (const [p, dir] of [[s.a, -1], [s.b, 1]]) {
        const g = s.h ? { x: p, z: s.c, dx: dir, dz: 0 } : { x: s.c, z: p, dx: 0, dz: dir };
        if (Math.hypot(g.x - S.x, g.z - S.z) > S.r * 0.55) out.gates.push(g);
      }
      if (!sw) continue;
      // calçadas com meio-fio, interrompidas nos cruzamentos
      for (const side of [-1, 1]) {
        const lane = s.c + side * (s.w / 2 + sw / 2), cuts = [];
        for (const q of out.streets) if (q.h !== s.h && covers(q, lane) && q.c > s.a - q.w && q.c < s.b + q.w) cuts.push(s.h ? [q.c - q.w / 2, q.c + q.w / 2] : [q.c - q.w / 2 - sw, q.c + q.w / 2 + sw]);
        cuts.sort((p, q) => p[0] - q[0]);
        let t = s.a;
        for (const [c0, c1] of [...cuts, [s.b, s.b]]) {
          const e = Math.min(c0, s.b);
          if (e - t > 0.3) {
            const e0 = s.c + side * s.w / 2, e1 = s.c + side * (s.w / 2 + sw), lo = Math.min(e0, e1), hiV = Math.max(e0, e1), cb = e0 + side * 0.2;
            for (let u = t, i = 0; u < e - 0.01; u += 2.5, i++) { const u1 = Math.min(e, u + 2.5), color = i % 2 ? '#d6d0c3' : '#cbc5b8'; if (s.h) quadY(P, u, lo, u1, hiV, 0.1, color); else quadY(P, lo, u, hiV, u1, 0.1, color); }
            if (s.h) { quadY(P, t, Math.min(e0, cb), e, Math.max(e0, cb), 0.112, '#f2eee4'); P.fz(e0, gy, gy + 0.112, t, e, -side, '#a9a398'); }
            else { quadY(P, Math.min(e0, cb), t, Math.max(e0, cb), e, 0.112, '#f2eee4'); P.fx(e0, gy, gy + 0.112, t, e, -side, '#a9a398'); }
          }
          t = Math.max(t, c1);
        }
      }
    }
    // cruzamentos: asfalto limpo e faixas de pedestres
    for (const hs of out.streets) for (const vs of out.streets) {
      if (!hs.h || vs.h || !covers(hs, vs.c) || !covers(vs, hs.c)) continue;
      quadY(P, vs.c - vs.w / 2, hs.c - hs.w / 2, vs.c + vs.w / 2, hs.c + hs.w / 2, 0.056, village ? '#a9875c' : '#626367');
      if (village) continue;
      for (const d of [-1, 1]) {
        const cx = vs.c + d * (vs.w / 2 + 1.6); if (covers(hs, cx + d * 2)) for (let z = hs.c - hs.w / 2 + 0.5; z < hs.c + hs.w / 2 - 0.7; z += 1) quadY(P, cx - 1.1, z, cx + 1.1, z + 0.5, 0.066, '#f1efe6');
        const cz = hs.c + d * (hs.w / 2 + 1.6); if (covers(vs, cz + d * 2)) for (let x = vs.c - vs.w / 2 + 0.5; x < vs.c + vs.w / 2 - 0.7; x += 1) quadY(P, x, cz - 1.1, x + 0.5, cz + 1.1, 0.066, '#f1efe6');
      }
    }
  };

  // postes de luz com fiação, árvores de calçada, lixeiras, hidrantes e carros estacionados
  const furnishStreets = () => {
    const D = G.detail;
    const clear = (x, z, m) => !out.keep.some((k) => x > k.x0 - m && x < k.x1 + m && z > k.z0 - m && z < k.z1 + m);
    const nearCross = (s, t, m) => out.streets.some((q) => q.h !== s.h && Math.abs(t - q.c) < q.w / 2 + sw + m && covers(q, s.c));
    const nearGate = (x, z) => out.buildings.some((b) => Math.hypot(b.door.out.x - x, b.door.out.z - z) < 4.6);
    for (const s of out.streets) {
      const len = s.b - s.a, W = s.w / 2 + 0.5;
      const at = (t, side, off) => (s.h ? [t, s.c + side * off] : [s.c + side * off, t]);
      let prev = null;
      for (let t = s.a + 8, i = 0; t < s.b - 4; t += 24, i++) {
        const side = i % 2 ? 1 : -1, [x, z] = at(t, side, W);
        if (nearCross(s, t, 1.4) || !clear(x, z, 1) || col.blocked(x, z, 0.3, gy, 2)) continue;
        const L = D.at(x, z), [ax, az] = at(t, side, W - 1.1);
        L.box(x - 0.08, gy, z - 0.08, x + 0.08, gy + 5.3, z + 0.08, '#33383d'); L.box(x - 0.16, gy, z - 0.16, x + 0.16, gy + 0.45, z + 0.16, '#24282c');
        L.box(Math.min(x, ax) - 0.05, gy + 5.2, Math.min(z, az) - 0.05, Math.max(x, ax) + 0.05, gy + 5.3, Math.max(z, az) + 0.05, '#33383d');
        L.box(ax - 0.24, gy + 5.05, az - 0.24, ax + 0.24, gy + 5.2, az + 0.24, '#24282c'); glow.box(ax - 0.19, gy + 4.9, az - 0.19, ax + 0.19, gy + 5.06, az + 0.19, '#fff2b0'); glow.fy(gy + 4.9, ax - 0.19, ax + 0.19, az - 0.19, az + 0.19, -1, '#fff2b0');
        col.addCircle(x, z, 0.15, gy, gy + 5.3);
        if (S.type !== 'city' && S.type !== 'port') { // fios entre os postes do mesmo lado
          if (prev && t - prev.t < 50) { const [px, pz] = at(prev.t, prev.side, W), [qx, qz] = at(t, prev.side, W); if (prev.side === side) L.box(Math.min(px, qx) - 0.012, gy + 5.08, Math.min(pz, qz) - 0.012, Math.max(px, qx) + 0.012, gy + 5.1, Math.max(pz, qz) + 0.012, '#1c1f22'); }
          prev = { t, side };
        }
        // lixeira ou hidrante ao lado do poste
        const [lx, lz] = at(t + 1.3, side, W);
        if (sw && r() < 0.4 && !nearGate(lx, lz)) {
          if (r() < 0.65) { L.cylinder(lx, lz, 0.27, gy, gy + 0.78, 8, pick(r, ['#2f8a4a', '#2f6fae', '#e07a1f'])); L.cylinder(lx, lz, 0.29, gy + 0.78, gy + 0.86, 8, '#24282c'); col.addCircle(lx, lz, 0.28, gy, gy + 0.85); }
          else { L.cylinder(lx, lz, 0.17, gy, gy + 0.6, 8, '#d9382c'); L.cylinder(lx, lz, 0.1, gy + 0.6, gy + 0.75, 6, '#f2c430'); col.addCircle(lx, lz, 0.18, gy, gy + 0.7); }
        }
      }
      // árvores na calçada
      if (sw && (S.type === 'city' || S.type === 'town')) for (const side of [-1, 1]) for (let t = s.a + 14 + (side > 0 ? 6 : 0); t < s.b - 6; t += 13.5 + r() * 3) {
        const [x, z] = at(t, side, s.w / 2 + 0.55);
        if (r() < 0.45 || nearCross(s, t, 2.2) || !clear(x, z, 1) || nearGate(x, z) || col.blocked(x, z, 0.5, gy, 2)) continue;
        const L = D.at(x, z); quadY(L, x - 0.42, z - 0.42, x + 0.42, z + 0.42, 0.116, '#6b5236');
        G.trees.push({ x, z, y: gy, type: r() < 0.7 ? 'small' : 'flor', sc: 0.75 + r() * 0.2 });
      }
      // carros estacionados junto ao meio-fio
      if (!village) for (let t = s.a + 20 + r() * 20; t < s.b - 10; t += 30 + r() * 34) {
        const side = r() < 0.5 ? -1 : 1, [x, z] = at(t, side, s.w / 2 - 1.15);
        if (len < 40 || nearCross(s, t, 4) || !clear(x, z, 3) || col.blocked(x, z, 2.4, gy, 2)) continue;
        addCar(P, col, x, z, gy, s.h, pick(r, CARS));
      }
    }
  };

  // ---------- lotes ----------
  const inCircle = (q, k = 0.995) => Math.max(Math.hypot(q.x0 - S.x, q.z0 - S.z), Math.hypot(q.x1 - S.x, q.z1 - S.z), Math.hypot(q.x0 - S.x, q.z1 - S.z), Math.hypot(q.x1 - S.x, q.z0 - S.z)) <= S.r * k;
  const lotFree = (q) => inCircle(q) && !out.lots.some((l) => hit(q, l, -0.1)) && !out.streets.some((s) => hit(q, sRect(s, sw), -0.1)) && !out.buildings.some((b) => hit(q, b, 0.3));
  // casa térrea mobiliada no lote; devolve false se não couber
  const homeLot = (lot) => {
    if (!lotFree(lot)) return false;
    const F = lotFrame(lot), fs = 4.4;
    if (F.LW < 13 || F.LD < 15.4) return false;
    const w = Math.min(F.LW - 2.8, rnd(r, 10.6, 13)), d = Math.min(F.LD - fs - 3, rnd(r, 9.8, 11.6)), slack = Math.max(0, (F.LW - w) / 2 - 1.3);
    const u0 = (F.LW - w) / 2 + rnd(r, -slack, slack), q = F.rect(u0, fs, u0 + w, fs + d);
    out.lots.push(lot);
    const b = make({ ...q, gy, floors: 1, side: lot.front }, 'house');
    decorateHome(ctx, lot, b); return true;
  };
  // prédio (térreo é um apartamento mobiliado)
  const blockLot = (lot, floors, wMax = 19) => {
    if (!lotFree(lot)) return false;
    const F = lotFrame(lot), fs = 2.8, w = Math.min(F.LW - 3, rnd(r, 15, wMax)), d = Math.min(F.LD - fs - 1.5, rnd(r, 13, 16));
    if (w < 12 || d < 11) return false;
    const u0 = (F.LW - w) / 2 + rnd(r, -0.5, 0.5), q = F.rect(u0, fs, u0 + w, fs + d);
    out.lots.push(lot);
    const b = make({ ...q, gy, floors, side: lot.front, doorW: 2.6 }, floors >= 5 ? 'tower' : 'mid');
    decorateBlock(ctx, lot, b); return true;
  };
  // terreno de horta/pomar cercado (vilas) ou praça de bairro (cidades)
  const gardenLot = (lot) => {
    if (!lotFree(lot)) return;
    out.lots.push(lot);
    const t = yardTools(ctx, lot), { F } = t, { LW, LD } = F;
    if (village) {
      t.flat(0.3, 0.3, LW - 0.3, LD - 0.3, 0.018, '#8a6a42');
      for (let v = 2; v < LD - 1.6; v += 1.5) for (let u = 1.4; u < LW - 1.4; u += 0.7) t.box(u - 0.12, v - 0.12, u + 0.12, v + 0.12, 0.02, 0.3 + r() * 0.2, r() < 0.5 ? '#3f9a34' : '#8fd04a');
      const a = F.toW(0.3, 0.3), b = F.toW(LW - 0.3, 0.3), c = F.toW(LW - 0.3, LD - 0.3), d = F.toW(0.3, LD - 0.3), L = t.D;
      for (const [p, q] of [[b, c], [c, d], [d, a]]) addFence(L, p[0], p[1], q[0], q[1], gy, '#8a5a34');
    } else {
      t.flat(0.2, 0.2, LW - 0.2, LD - 0.2, 0.018, '#6fbe44'); t.flat(LW / 2 - 1.2, 0.2, LW / 2 + 1.2, LD - 0.2, 0.04, '#ddd6c6'); t.flat(0.2, LD / 2 - 1.2, LW - 0.2, LD / 2 + 1.2, 0.042, '#ddd6c6');
      const [cx, cz] = F.toW(LW / 2, LD / 2); fountain(t.D, cx, cz, 1.9);
      for (const [u, v] of [[0.2, 0.22], [0.8, 0.2], [0.18, 0.8], [0.82, 0.78]]) t.tree(LW * u, LD * v, r() < 0.5 ? 'oak' : 'flor', 0.85 + r() * 0.2);
      t.bench(LW / 2 - 3.4, LD / 2, false); t.bench(LW / 2, LD / 2 + 3.4, true);
      t.flowerBed(1.5, LD / 2 - 2.4, 4.5, LD / 2 - 1.5); t.flowerBed(LW - 4.5, LD / 2 + 1.5, LW - 1.5, LD / 2 + 2.4);
    }
  };
  const fountain = (L, x, z, rad) => {
    L.cylinder(x, z, rad, gy, gy + 0.55, 14, '#d9d4c8'); L.cylinder(x, z, rad - 0.3, gy + 0.55, gy + 0.57, 14, '#3fb4e8');
    L.cylinder(x, z, 0.28, gy + 0.55, gy + 1.5, 8, '#cfc9bd'); L.cylinder(x, z, 0.75, gy + 1.5, gy + 1.68, 10, '#d9d4c8'); L.cylinder(x, z, 0.12, gy + 1.68, gy + 2.3, 6, '#9fe3ff');
    col.addCircle(x, z, rad, gy, gy + 0.6); col.addCircle(x, z, 0.35, gy, gy + 1.7);
    out.noGrass.push({ x0: x - rad, z0: z - rad, x1: x + rad, z1: z + rad });
  };

  if (S.type === 'city') cityPlan();
  else if (S.type === 'town') townPlan();
  else if (village) villagePlan();
  else portPlan();

  // ---------- cidade: quadras regulares, praça central, prédios no miolo e casas na borda ----------
  function cityPlan() {
    const PITCH = 64, RW = 10, R0 = S.r, half = PITCH / 2 - RW / 2 - SW;
    for (let k = -4; k <= 3; k++) {
      const z = S.z + (k + 0.5) * PITCH, x = S.x + (k + 0.5) * PITCH;
      const hh = Math.sqrt(Math.max(0, R0 * R0 - (z - S.z) ** 2)) - 6, vh = Math.sqrt(Math.max(0, R0 * R0 - (x - S.x) ** 2)) - 6;
      if (hh > 20) street(true, z, S.x - hh, S.x + hh, RW);
      if (vh > 20) street(false, x, S.z - vh, S.z + vh, RW);
    }
    out.keep.push({ x0: S.x - 17, x1: S.x + 17, z0: S.z - 100, z1: S.z + 40 }); // eixo livre da praça (campo de treino)
    paveStreets();
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const bx = S.x + i * PITCH, bz = S.z + j * PITCH, dc = Math.hypot(bx - S.x, bz - S.z);
      if (dc > R0 - 28) continue;
      if (i === 0 && (j === 0 || j === -1)) { plaza(bx, bz, j === 0); continue; }
      if (dc < 100) { // prédios
        const floorsBase = dc < 70 ? 3 : 2;
        for (let li = 0; li < 2; li++) for (let lj = 0; lj < 2; lj++) {
          const lot = { x0: bx - half + li * half, z0: bz - half + lj * half, x1: bx - half + (li + 1) * half, z1: bz - half + (lj + 1) * half, front: r() < 0.5 ? (li === 0 ? 3 : 1) : lj === 0 ? 0 : 2 };
          if (r() < 0.13) { parking(lot); continue; }
          blockLot(lot, floorsBase + Math.floor(r() * 4));
        }
      } else { // casas com quintal
        for (let lj = 0; lj < 2; lj++) {
          const n = r() < 0.3 ? 3 : 2, w = (half * 2) / n;
          for (let li = 0; li < n; li++) {
            const lot = { x0: bx - half + li * w, z0: bz - half + lj * half, x1: bx - half + (li + 1) * w, z1: bz - half + (lj + 1) * half, front: lj === 0 ? 0 : 2 };
            if (!homeLot(lot)) gardenLot(lot);
          }
        }
      }
    }
    furnishStreets();
  }

  // estacionamento com carros e caixotes
  function parking(lot) {
    if (!lotFree(lot)) return;
    out.lots.push(lot); out.noGrass.push(lot);
    quadY(P, lot.x0 + 0.3, lot.z0 + 0.3, lot.x1 - 0.3, lot.z1 - 0.3, 0.035, '#75767a');
    for (let x = lot.x0 + 2.5; x < lot.x1 - 2; x += 3.2) { quadY(P, x - 0.06, lot.z0 + 2, x + 0.06, lot.z0 + 8, 0.048, '#f1efe6'); quadY(P, x - 0.06, lot.z1 - 8, x + 0.06, lot.z1 - 2, 0.048, '#f1efe6'); }
    for (let x = lot.x0 + 4.1; x < lot.x1 - 3; x += 3.2) for (const z of [lot.z0 + 5, lot.z1 - 5]) if (r() < 0.4) addCar(P, col, x, z, gy, false, pick(r, CARS));
    const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2;
    addCrate(P, col, cx - 2.5, cz, gy, 1.6, 1.3, 1.6, '#c98a42'); addCrate(P, col, cx - 0.8, cz + 0.3, gy, 1.2, 0.9, 1.2, '#b0773a'); addCrate(P, col, cx + 4, cz - 0.5, gy, 1.5, 1.5, 1.5, '#c98a42');
  }

  // praça central: o eixo do meio fica livre; fonte, quiosque, bancos, árvores e postes nas laterais
  function plaza(bx, bz, main) {
    const h = 25, lot = { x0: bx - h, z0: bz - h, x1: bx + h, z1: bz + h, front: 2 };
    out.lots.push(lot); out.noGrass.push(lot);
    const t = yardTools(ctx, lot), D = G.detail.at(bx, bz);
    quadY(P, lot.x0, lot.z0, lot.x1, lot.z1, 0.03, '#d8d2c4');
    for (let v = -h + 2.5; v < h - 2; v += 5) quadY(P, bx - 7.8, bz + v, bx + 7.8, bz + v + 2.5, 0.036, '#c9c1ae');
    for (const s of [-1, 1]) quadY(P, bx + s * 4 - 0.18, bz - h, bx + s * 4 + 0.18, bz + h, 0.042, '#b0705a');
    if (main) { quadY(P, bx - 3.2, bz - 3.2, bx + 3.2, bz + 3.2, 0.046, '#8a9ab0'); quadY(P, bx - 2.4, bz - 2.4, bx + 2.4, bz + 2.4, 0.052, '#e8dcc0'); quadY(P, bx - 1.1, bz - 1.1, bx + 1.1, bz + 1.1, 0.058, '#f08a24'); }
    for (const s of [-1, 1]) {
      quadY(P, bx + s * 16.5 - (s < 0 ? 7.5 : 0), bz - 22, bx + s * 16.5 + (s > 0 ? 7.5 : 0), bz + 22, 0.04, '#6fbe44');
      quadY(P, bx + s * 8 - 0.2, bz - h, bx + s * 8 + 0.2, bz + h, 0.045, '#b9b2a2');
      for (const dz of [-20, -9, 9, 20]) G.trees.push({ x: bx + s * 22, z: bz + dz, y: gy, type: dz === 9 || dz === -9 ? 'flor' : 'oak', sc: 0.9 });
      for (const dz of [-15, 15]) bench(D, bx + s * 18, bz + dz);
      for (const dz of [-23, 0, 23]) { const x = bx + s * 17.2, z = bz + dz; D.box(x - 0.08, gy, z - 0.08, x + 0.08, gy + 3.6, z + 0.08, '#24282c'); glow.box(x - 0.2, gy + 3.6, z - 0.2, x + 0.2, gy + 3.95, z + 0.2, '#fff2b0'); D.box(x - 0.26, gy + 3.95, z - 0.26, x + 0.26, gy + 4.05, z + 0.26, '#24282c'); col.addCircle(x, z, 0.15, gy, gy + 3.9); }
    }
    if (main) {
      fountain(D, bx - 20.2, bz + 1, 3); // fonte
      const kx = bx + 20.5, kz = bz + 2; // quiosque
      D.box(kx - 2, gy, kz - 1.6, kx + 2, gy + 1.05, kz + 1.6, '#e8b84a'); D.box(kx - 1.6, gy + 1.05, kz - 1.2, kx + 1.6, gy + 2.6, kz + 1.2, '#6fa8c8'); D.box(kx - 2.6, gy + 2.6, kz - 2.2, kx + 2.6, gy + 2.85, kz + 2.2, '#d9483b'); D.box(kx - 1.3, gy + 2.85, kz - 1, kx + 1.3, gy + 3.3, kz + 1, '#f4f2ec');
      col.addBox(kx - 2, kz - 1.6, kx + 2, kz + 1.6, gy, gy + 2.6);
    } else {
      const mx = bx - 20, mz = bz; // monumento
      D.box(mx - 1.6, gy, mz - 1.6, mx + 1.6, gy + 0.6, mz + 1.6, '#bfb8a8'); D.box(mx - 0.6, gy + 0.6, mz - 0.6, mx + 0.6, gy + 4.6, mz + 0.6, '#d9d4c8'); D.box(mx - 0.8, gy + 4.6, mz - 0.8, mx + 0.8, gy + 5, mz + 0.8, '#f5c542'); col.addBox(mx - 1.6, mz - 1.6, mx + 1.6, mz + 1.6, gy, gy + 0.6); col.addBox(mx - 0.6, mz - 0.6, mx + 0.6, mz + 0.6, gy, gy + 5);
      const px = bx + 20, pz = bz; // parquinho: escorregador e balanço
      quadY(P, px - 3.5, pz - 6, px + 3.5, pz + 6, 0.05, '#e8d9a8');
      D.box(px - 0.7, gy, pz - 4, px - 0.55, gy + 1.8, pz - 3.85, '#2f78d8'); D.box(px + 0.55, gy, pz - 4, px + 0.7, gy + 1.8, pz - 3.85, '#2f78d8'); D.box(px - 0.7, gy + 1.7, pz - 4.6, px + 0.7, gy + 1.85, pz - 3.8, '#f2c430');
      for (let k = 0; k < 6; k++) D.box(px - 0.45, gy + 1.5 - k * 0.27, pz - 3.8 + k * 0.45, px + 0.45, gy + 1.62 - k * 0.27, pz - 3.35 + k * 0.45, '#e0382c');
      col.addBox(px - 0.7, pz - 4.6, px + 0.7, pz - 3.8, gy, gy + 1.85);
      for (const sx of [-1.8, 1.8]) D.box(px + sx - 0.08, gy, pz + 3.4, px + sx + 0.08, gy + 2.6, pz + 3.56, '#8a4fc0'); D.box(px - 1.9, gy + 2.55, pz + 3.42, px + 1.9, gy + 2.68, pz + 3.54, '#8a4fc0');
      for (const sx of [-0.8, 0.8]) { D.box(px + sx - 0.3, gy + 0.6, pz + 3.3, px + sx + 0.3, gy + 0.68, pz + 3.65, '#d9382c'); for (const o of [-0.26, 0.26]) D.box(px + sx + o - 0.012, gy + 0.68, pz + 3.46, px + sx + o + 0.012, gy + 2.55, pz + 3.49, '#4a4f55'); }
      for (const sx of [-1.8, 1.8]) col.addCircle(px + sx, pz + 3.48, 0.12, gy, gy + 2.6);
    }
    for (const s of [-1, 1]) t.flowerBed(25 + s * 12.6 - 0.6, 6, 25 + s * 12.6 + 0.6, 12);
  }
  function bench(D, x, z) {
    D.box(x - 0.25, gy + 0.4, z - 0.9, x + 0.25, gy + 0.5, z + 0.9, '#a8744a'); D.box(x - 0.2, gy, z - 0.8, x + 0.2, gy + 0.4, z - 0.68, '#3a3f45'); D.box(x - 0.2, gy, z + 0.68, x + 0.2, gy + 0.4, z + 0.8, '#3a3f45');
    D.box(x - 0.27, gy + 0.55, z - 0.9, x - 0.19, gy + 0.95, z + 0.9, '#a8744a'); col.addBox(x - 0.27, z - 0.9, x + 0.25, z + 0.9, gy, gy + 0.55);
  }

  // ---------- bairros: avenida, duas ruas paralelas, duas transversais e lotes dos dois lados ----------
  function townPlan() {
    const alongX = r() < 0.5, R0 = S.r * 0.98, cs = alongX ? S.x : S.z, ct = alongX ? S.z : S.x;
    const Lp = Math.sqrt(R0 * R0 - 46 * 46) - 2, xc = Math.min(46, Lp - 6), long = r() < 0.5 ? -1 : 1, Lx = Math.sqrt(R0 * R0 - xc * xc) - 2;
    street(alongX, ct, cs - R0, cs + R0, 9);
    for (const s of [-1, 1]) street(alongX, ct + s * 46, cs - Lp, cs + Lp, 7);
    for (const s of [-1, 1]) street(!alongX, cs + s * xc, ct - (s === long ? Lx : 46), ct + (s === long ? Lx : 46), 7);
    paveStreets();
    // lote em coordenadas (s = ao longo da avenida, t = transversal); face = para que lado a porta olha (-1 ou +1 em t)
    const lotAt = (s0, s1, t0, t1, face) => ({ x0: alongX ? cs + s0 : ct + t0, x1: alongX ? cs + s1 : ct + t1, z0: alongX ? ct + t0 : cs + s0, z1: alongX ? ct + t1 : cs + s1, front: alongX ? (face < 0 ? 0 : 2) : face < 0 ? 3 : 1 });
    let plazaDone = false, shops = 0;
    for (const sd of [-1, 1]) for (const [near, far, face, skip] of [[6.5, 24.5, -1, 0], [24.5, 40.5, 1, 0.22], [51.5, 69, -1, 0.3]]) {
      const lim = Math.sqrt(Math.max(0, R0 * R0 - far * far)) - 1; if (lim < 12) continue;
      const cuts = [-1, 1].filter((s) => near < 46 || s === long).map((s) => [s * xc - 5.6, s * xc + 5.6]);
      let s0 = -lim;
      for (const [c0, c1] of [...cuts, [lim, lim]]) {
        const s1 = Math.min(c0, lim), len = s1 - s0;
        if (len >= 14) {
          const n = Math.max(1, Math.floor(len / 18)), w = len / n;
          for (let i = 0; i < n; i++) {
            const lot = sd > 0 ? lotAt(s0 + i * w, s0 + (i + 1) * w, near, far, face) : lotAt(s0 + i * w, s0 + (i + 1) * w, -far, -near, -face);
            if (near === 24.5 && !plazaDone && Math.abs(s0 + (i + 0.5) * w) < 22) { plazaDone = true; gardenLot(lot); continue; }
            if (near === 6.5 && !shops && w >= 17.5 && r() < 0.3) { if (blockLot(lot, 2, 17)) { shops++; continue; } }
            if (r() < skip) { gardenLot(lot); continue; }
            if (!homeLot(lot)) gardenLot(lot);
          }
        }
        s0 = Math.max(s0, c1);
      }
    }
    furnishStreets();
  }

  // ---------- vilas: rua de terra principal e uma transversal, casas cercadas e hortas ----------
  function villagePlan() {
    const alongX = r() < 0.5, R0 = S.r * 0.97, cs = alongX ? S.x : S.z, ct = alongX ? S.z : S.x;
    street(alongX, ct, cs - R0, cs + R0, 6); street(!alongX, cs, ct - R0, ct + R0, 5);
    paveStreets();
    const lotAt = (s0, s1, t0, t1, front) => ({ x0: alongX ? cs + s0 : ct + t0, x1: alongX ? cs + s1 : ct + t1, z0: alongX ? ct + t0 : cs + s0, z1: alongX ? ct + t1 : cs + s1, front });
    const frontT = (face) => (alongX ? (face < 0 ? 0 : 2) : face < 0 ? 3 : 1); // porta olhando para a rua principal
    const frontS = (face) => (alongX ? (face < 0 ? 3 : 1) : face < 0 ? 0 : 2); // porta olhando para a transversal
    let homes = 0;
    const place = (lot) => { if (homes < 11 && r() < 0.8 && homeLot(lot)) homes++; else gardenLot(lot); };
    for (const t of [-1, 1]) {
      const lim = Math.sqrt(R0 * R0 - 23 * 23) - 1;
      for (const s of [-1, 1]) {
        const len = lim - 3.6, n = Math.floor(len / 16.5), w = len / n;
        for (let i = 0; i < n; i++) { const a = 3.6 + i * w, b = a + w; place(lotAt(s > 0 ? a : -b, s > 0 ? b : -a, t > 0 ? 3.6 : -22.6, t > 0 ? 22.6 : -3.6, frontT(t))); }
        const a = 25, b = 41; place(lotAt(s > 0 ? 3.6 : -21.6, s > 0 ? 21.6 : -3.6, t > 0 ? a : -b, t > 0 ? b : -a, frontS(s)));
      }
    }
    // poço no cruzamento
    const [wx, wz] = [S.x + 7, S.z + 7], L = G.detail.at(wx, wz);
    if (!col.blocked(wx, wz, 1.3, gy, 2)) { L.cylinder(wx, wz, 0.9, gy, gy + 0.85, 10, '#9a948a'); L.cylinder(wx, wz, 0.66, gy + 0.85, gy + 0.87, 10, '#2f6f9a'); L.box(wx - 0.8, gy + 0.8, wz - 0.06, wx - 0.68, gy + 2.2, wz + 0.06, '#8a5a34'); L.box(wx + 0.68, gy + 0.8, wz - 0.06, wx + 0.8, gy + 2.2, wz + 0.06, '#8a5a34'); L.box(wx - 1.1, gy + 2.2, wz - 0.7, wx + 1.1, gy + 2.34, wz + 0.7, '#a8402c'); col.addCircle(wx, wz, 0.95, gy, gy + 0.9); }
    furnishStreets();
  }

  // ---------- porto / pedreira: galpões, contêineres, silos e uma vila de operários ----------
  function portPlan() {
    street(true, S.z + 6, S.x - S.r * 0.85, S.x + S.r * 0.85, 9); street(false, S.x + 4, S.z - S.r * 0.7, S.z + S.r * 0.7, 7); street(true, S.z + 56, S.x - 52, S.x + 52, 7);
    paveStreets();
    for (let k = 0; k < 4; k++) {
      const x = S.x + (k % 2 ? 1 : -1) * rnd(r, 36, 50), z = S.z + (k < 2 ? -1 : 1) * rnd(r, 28, 39), w = rnd(r, 28, 36), d = rnd(r, 16, 20);
      for (const [ww, dd, zz] of [[w, d, z], [15, 12, S.z + (k < 2 ? -30 : 24)]]) {
        const q = { x0: x - ww / 2, x1: x + ww / 2, z0: zz - dd / 2, z1: zz + dd / 2 };
        if (out.buildings.some((b) => hit(q, b, 3)) || out.streets.some((s) => hit(q, sRect(s, 0.6)))) continue;
        make({ ...q, gy, floors: 2, side: k < 2 ? 2 : 0, doorW: 5 }, 'industrial'); out.noGrass.push(q); break;
      }
    }
    const colors = ['#e0482c', '#2f78c8', '#ffc21a', '#2fa862', '#9aa0a2', '#c04a8a', '#ff8a1a'];
    for (let row = 0; row < 3; row++) for (let c = 0; c < 4; c++) {
      const cx = S.x - 30 + c * 7.2, cz = S.z - 5 - row * 5.6;
      if (out.buildings.some((b) => hit({ x0: cx - 3.1, x1: cx + 3.1, z0: cz - 1.3, z1: cz + 1.3 }, b, 1.6))) continue;
      const hgt = r() < 0.4 ? 5.2 : 2.6, cc = pick(r, colors);
      P.box(cx - 3, gy, cz - 1.2, cx + 3, gy + hgt, cz + 1.2, cc); P.box(cx - 3.05, gy + hgt - 0.12, cz - 1.25, cx + 3.05, gy + hgt, cz + 1.25, '#2a2a30'); col.addBox(cx - 3, cz - 1.2, cx + 3, cz + 1.2, gy, gy + hgt);
    }
    const free = (x, z, rad) => !out.buildings.some((b) => hit({ x0: x - rad, x1: x + rad, z0: z - rad, z1: z + rad }, b, 1));
    for (let k = 0; k < 3; k++) { const sx = S.x + 62 + k * 11, sz = S.z - 5; if (!free(sx, sz, 4.2)) continue; P.cylinder(sx, sz, 4, gy, gy + 15, 12, '#f2f2ee'); P.cylinder(sx, sz, 4.2, gy + 13, gy + 14, 12, '#e0482c'); col.addCircle(sx, sz, 4, gy, gy + 15); }
    for (let k = 0; k < 3; k++) { const sx = S.x - 68, sz = S.z - 42 + k * 15; if (!free(sx, sz, 5)) continue; P.cylinder(sx, sz, 5, gy, gy + 6, 12, '#4aa3d8'); col.addCircle(sx, sz, 5, gy, gy + 6); }
    // vila de operários na rua de baixo
    for (const [s0, s1] of [[-48, -1.6], [9.6, 48]]) { const n = 2, w = (s1 - s0) / n; for (let i = 0; i < n; i++) homeLot({ x0: S.x + s0 + i * w, x1: S.x + s0 + (i + 1) * w, z0: S.z + 61.5, z1: S.z + 79, front: 0 }); }
    furnishStreets();
  }

  for (const b of out.buildings) out.loot.push(...b.loot.map((p) => ({ ...p, bld: b })));
  for (let i = 0; i < 6; i++) { const a = r() * 6.28, rr = rnd(r, 8, S.r * 0.7), x = S.x + Math.cos(a) * rr, z = S.z + Math.sin(a) * rr; if (!col.blocked(x, z, 1, gy, 1.5) && !out.buildings.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) out.loot.push({ x, z, bld: null }); }
  return out;
}
