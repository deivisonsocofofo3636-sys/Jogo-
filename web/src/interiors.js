// Interiores das construções: planta (sala, cozinha, quartos, banheiro), divisórias, portas, janelas e móveis com colisão.
// Tudo é descrito em coordenadas locais: u = ao longo da fachada, v = da porta da frente para os fundos.
import { T, DH, FLOOR_H, LINTEL } from './lbuilder.js';
import { clamp } from './util.js';

const WALLS = ['#f4e4c8', '#dcecf0', '#f6dcd6', '#e4efd2', '#efe0f2', '#fbe9b8'];
const ROOMS = ['#cfe3f7', '#f7d6e0', '#d8efd0', '#fdebc0', '#e2d8f4', '#d2eeea'];
const WOODFLOOR = ['#b07b4c', '#9c6b43', '#c08a58', '#8f6240'];
const SOFAS = ['#2f8f9d', '#c0453a', '#4a66b0', '#4f8f4a', '#d08a2a', '#6d5a9e'];
const BLANKETS = ['#d9483b', '#2f7fd0', '#3aa06a', '#f0a020', '#8a4fc0', '#e86a9a'];
const BOOKS = ['#d9483b', '#2f7fd0', '#3aa06a', '#f2c430', '#8a4fc0', '#ffffff'];
const WOOD = '#8a5a34', WOOD2 = '#6e4527', WHITE = '#f4f2ec', STEEL = '#c3c9d0', DARK = '#2b2f36';
const pick = (r, a) => a[Math.floor(r() * a.length)];
const WT = 0.14; // espessura das divisórias

// Decide a planta antes de levantar as paredes (a porta da frente depende dela).
export function planInterior(spec, r, kind = 'home') {
  const alongX = spec.side === 0 || spec.side === 2;
  const W = (alongX ? spec.x1 - spec.x0 : spec.z1 - spec.z0) - 2 * T, D = (alongX ? spec.z1 - spec.z0 : spec.x1 - spec.x0) - 2 * T;
  const len = W + 2 * T;
  if (kind !== 'home') return { kind, W, D, Fd: D, rooms: [], mirror: false, du: W / 2, doorPos: 0.5 };
  const Bd = clamp(D * 0.42, 3.4, 4.6), Fd = D - Bd;
  const mirror = r() < 0.5, kw = clamp(W * 0.37, 3.1, 5.2), K0 = W - kw, du = Math.max(1.75, K0 - 1.3);
  const types = W >= 14 ? ['bed', 'bath', 'bed', 'bed'] : W >= 9 ? ['bed', 'bath', 'bed'] : ['bed', 'bath'];
  if (W >= 9 && W < 14 && r() < 0.5) types.reverse();
  const bw = clamp(W * 0.24, 2.4, 3.1), qw = (W - bw) / types.filter((t) => t === 'bed').length;
  const rooms = []; let a = 0; const bi = types.indexOf('bath');
  types.forEach((type, i) => {
    const w = type === 'bath' ? bw : qw, b = a + w, doorSide = i < bi ? 'R' : 'L';
    rooms.push({ type, a, b, doorSide, doorW: type === 'bath' ? 1.3 : 1.45, doorU: type === 'bath' ? (a + b) / 2 : doorSide === 'R' ? b - 0.92 : a + 0.92, color: type === 'bath' ? '#dff1f7' : pick(r, ROOMS) });
    a = b;
  });
  return { kind, W, D, Fd, kw, K0, rooms, mirror, du, doorPos: (T + (mirror ? W - du : du)) / len };
}

// local → mundo e mundo → local (mirror espelha a planta ao longo da fachada).
// Fica fora de buildInterior para as funções guardadas na planta não prenderem as camadas de geometria na memória.
function frame(ix0, iz0, ix1, iz1, side, W, mirror) {
  return {
    toW: (u, v) => { const um = mirror ? W - u : u; return side === 0 ? [ix0 + um, iz0 + v] : side === 2 ? [ix0 + um, iz1 - v] : side === 1 ? [ix1 - v, iz0 + um] : [ix0 + v, iz0 + um]; },
    toL: (x, z) => { const um = side === 0 || side === 2 ? x - ix0 : z - iz0, v = side === 0 ? z - iz0 : side === 2 ? iz1 - z : side === 1 ? ix1 - x : x - ix0; return { u: mirror ? W - um : um, v }; },
  };
}

// Monta o interior. layers: shell = faces internas/piso/forro (sempre visível), inner = divisórias e móveis (só de perto).
export function buildInterior(plan, b, col, shell, inner, r) {
  const { x0, z0, x1, z1, gy, side } = b, { W, D, Fd, rooms, mirror } = plan;
  const ix0 = x0 + T, ix1 = x1 - T, iz0 = z0 + T, iz1 = z1 - T;
  const alongX = side === 0 || side === 2;
  const { toW, toL } = frame(ix0, iz0, ix1, iz1, side, W, mirror);
  const uReal = b.dc - (alongX ? x0 : z0) - T, du = mirror ? W - uReal : uReal;
  plan.du = du; plan.toW = toW; plan.toL = toL;
  const spots = [];

  const fy = gy + 0.07, ceil = gy + FLOOR_H - 0.03;
  const box = (L, u0, v0, u1, v1, y0, y1, color) => { const a = toW(u0, v0), c = toW(u1, v1); L.box(Math.min(a[0], c[0]), fy + y0, Math.min(a[1], c[1]), Math.max(a[0], c[0]), fy + y1, Math.max(a[1], c[1]), color); };
  const solid = (u0, v0, u1, v1, h, y0 = 0) => { const a = toW(u0, v0), c = toW(u1, v1); return col.addBox(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1]), gy + y0, gy + h); };
  const dirW = (nu, nv) => { const a = toW(1, 1), c = toW(1 + nu, 1 + nv); return [c[0] - a[0], 0, c[1] - a[1]]; };
  // face vertical entre dois pontos locais, virada para (nu,nv); alturas absolutas a partir do piso
  const face = (L, u0, v0, u1, v1, y0, y1, color, nu, nv) => { if (y1 - y0 < 0.005) return; const a = toW(u0, v0), c = toW(u1, v1); L.quad([a[0], fy + y0, a[1]], [c[0], fy + y0, c[1]], [c[0], fy + y1, c[1]], [a[0], fy + y1, a[1]], color, null, dirW(nu, nv)); };
  const flat = (L, u0, v0, u1, v1, y, color, down) => { if (u1 - u0 < 0.01 || v1 - v0 < 0.01) return; const a = toW(u0, v0), c = toW(u1, v0), d = toW(u1, v1), e = toW(u0, v1); L.quad([a[0], fy + y, a[1]], [c[0], fy + y, c[1]], [d[0], fy + y, d[1]], [e[0], fy + y, e[1]], color, null, [0, down ? -1 : 1, 0]); };
  const at = (u, v) => toW(u, v);
  const I = () => { const p = toW(W / 2, D / 2); return inner.at(p[0], p[1]); };
  const M = I(); // bloco de malha dos móveis desta casa
  const ceilH = ceil - fy;

  const mainColor = pick(r, WALLS), floorColor = pick(r, WOODFLOOR);
  const lamp = (u, v) => { box(M, u - 0.28, v - 0.28, u + 0.28, v + 0.28, ceilH - 0.1, ceilH, '#fff3c0'); const p = toW(u, v); M.fy(fy + ceilH - 0.1, p[0] - 0.28, p[0] + 0.28, p[1] - 0.28, p[1] + 0.28, -1, '#ffffff'); };

  // ---------- casca: piso, forro e faces internas das paredes externas ----------
  flat(shell, 0, 0, W, D, ceilH, '#f4efe4', true);
  const wallRun = (u0, v0, u1, v1, nu, nv, color, bath) => {
    const e = 0.004, a0 = u0 + nu * e, b0 = v0 + nv * e, a1 = u1 + nu * e, b1 = v1 + nv * e;
    face(shell, a0, b0, a1, b1, 0, ceilH, color, nu, nv);
    const k = 0.016, c0 = u0 + nu * k, d0 = v0 + nv * k, c1 = u1 + nu * k, d1 = v1 + nv * k;
    if (bath) { face(shell, c0, d0, c1, d1, 0, 1.45, '#9ed3e6', nu, nv); face(shell, c0, d0, c1, d1, 1.45, 1.55, '#ffffff', nu, nv); }
    else face(shell, c0, d0, c1, d1, 0, 0.13, '#7d5b40', nu, nv);
  };
  const dw = b.dw, dA = du - dw / 2, dB = du + dw / 2;
  wallRun(0, 0, Math.max(0, dA), 0, 0, 1, mainColor); wallRun(Math.min(W, dB), 0, W, 0, 0, 1, mainColor);
  face(shell, dA, 0.004, dB, 0.004, DH - 0.07, ceilH, mainColor, 0, 1);
  if (!rooms.length) { wallRun(0, D, W, D, 0, -1, mainColor); wallRun(0, 0, 0, D, 1, 0, mainColor); wallRun(W, 0, W, D, -1, 0, mainColor); }
  else {
    for (const rm of rooms) wallRun(rm.a, D, rm.b, D, 0, -1, rm.color, rm.type === 'bath');
    const first = rooms[0], last = rooms[rooms.length - 1];
    wallRun(0, 0, 0, Fd, 1, 0, mainColor); wallRun(0, Fd, 0, D, 1, 0, first.color, first.type === 'bath');
    wallRun(W, 0, W, Fd, -1, 0, mainColor); wallRun(W, Fd, W, D, -1, 0, last.color, last.type === 'bath');
  }

  // ---------- janelas (mesmo espaçamento das janelas pintadas na fachada) ----------
  const curtain = pick(r, ['#c0453a', '#2f6fae', '#3f8f5a', '#d9902a', '#7a55b0']);
  const windowAt = (u, v, nu, nv, small, drape) => {
    const tu = Math.abs(nv), tv = Math.abs(nu); // eixo ao longo da parede
    const q = (half, y0, y1, color, off, c = 0) => face(M, u + tu * (c - half) + nu * off, v + tv * (c - half) + nv * off, u + tu * (c + half) + nu * off, v + tv * (c + half) + nv * off, y0, y1, color, nu, nv);
    const y0 = small ? 1.7 : 0.93, y1 = small ? 2.4 : 2.45, half = small ? 0.45 : 0.62;
    q(half, y0 - 0.07, y1 + 0.07, '#ffffff', 0.025);
    q(half - 0.07, y0, (y0 + y1) / 2, '#6fb6e8', 0.035); q(half - 0.07, (y0 + y1) / 2, y1, '#bfe6ff', 0.035);
    q(0.025, y0, y1, '#ffffff', 0.045); if (!small) q(half - 0.07, (y0 + y1) / 2 - 0.02, (y0 + y1) / 2 + 0.02, '#ffffff', 0.045);
    q(half + 0.1, y0 - 0.12, y0 - 0.06, '#d8d2c4', 0.06);
    if (drape) { for (const s of [-1, 1]) q(0.13, y0 - 0.25, y1 + 0.18, curtain, 0.07, s * (half + 0.08)); q(half + 0.28, y1 + 0.18, y1 + 0.23, '#6d6d70', 0.075); }
  };
  const roomAt = (u) => rooms.find((q) => u >= q.a && u <= q.b);
  const winWall = (axisX, across, a0, a1) => {
    const wl = a1 - a0, n = Math.max(1, Math.round(wl / 7));
    for (let k = 0; k < n * 2; k++) {
      const c = a0 + (k + 0.5) * (wl / (n * 2)), p = axisX ? toL(c, across) : toL(across, c);
      let { u, v } = p, nu = 0, nv = 0;
      if (Math.abs(v) < 0.5) { v = 0; nv = 1; if (Math.abs(u - du) < dw / 2 + 0.95) continue; }
      else if (Math.abs(v - D) < 0.5) { v = D; nv = -1; if (rooms.some((q) => q.a > 0 && Math.abs(u - q.a) < 0.85)) continue; }
      else { if (Math.abs(u) < 0.5) { u = 0; nu = 1; } else { u = W; nu = -1; } if (rooms.length && Math.abs(v - Fd) < 0.85) continue; if (v < 0.8 || v > D - 0.8) continue; }
      if (nv && (u < 0.8 || u > W - 0.8)) continue;
      const room = rooms.length && v > Fd ? roomAt(u) : null;
      windowAt(u, v, nu, nv, room && room.type === 'bath', !room || room.type === 'bed');
    }
  };
  winWall(true, z0 + T, x0, x1); winWall(true, z1 - T, x0, x1); winWall(false, x0 + T, z0 + T, z1 - T); winWall(false, x1 - T, z0 + T, z1 - T);

  // porta da frente aberta, encostada na parede
  const leaf = b.doorColor || WOOD;
  if (du + dw / 2 + 1.12 < W) { box(M, dB + 0.04, 0.03, dB + 1.06, 0.1, 0, DH - 0.12, leaf); box(M, dB + 0.9, 0.1, dB + 0.98, 0.14, 1.02, 1.1, '#f5c542'); }

  if (!rooms.length) { warehouse(); return spots; }

  // ---------- divisórias ----------
  const seg = (u0, v0, u1, v1, y0 = 0) => { const h = gy + FLOOR_H; const a = toW(u0, v0), c = toW(u1, v1); col.addBox(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1]), gy + y0, h); };
  const h2 = WT / 2, doors = rooms.map((q) => ({ a: q.doorU - q.doorW / 2, b: q.doorU + q.doorW / 2, rm: q }));
  // lado da sala (um trecho só entre portas)
  let cu = 0;
  for (const d of [...doors, { a: W, b: W, rm: null }]) {
    if (d.a - cu > 0.01) { face(M, cu, Fd - h2, d.a, Fd - h2, 0, ceilH, mainColor, 0, -1); face(M, cu, Fd - h2 - 0.012, d.a, Fd - h2 - 0.012, 0, 0.13, '#7d5b40', 0, -1); seg(cu, Fd - h2, d.a, Fd + h2); }
    cu = d.b;
  }
  // lado de cada cômodo + verga, batentes e folha da porta
  for (const d of doors) {
    const q = d.rm, bath = q.type === 'bath';
    for (const [s0, s1] of [[q.a, d.a], [d.b, q.b]]) if (s1 - s0 > 0.01) { face(M, s0, Fd + h2, s1, Fd + h2, 0, ceilH, q.color, 0, 1); face(M, s0, Fd + h2 + 0.012, s1, Fd + h2 + 0.012, 0, bath ? 1.45 : 0.13, bath ? '#9ed3e6' : '#7d5b40', 0, 1); }
    face(M, d.a, Fd - h2, d.b, Fd - h2, DH - 0.07, ceilH, mainColor, 0, -1); face(M, d.a, Fd + h2, d.b, Fd + h2, DH - 0.07, ceilH, q.color, 0, 1);
    flat(M, d.a, Fd - h2, d.b, Fd + h2, DH - 0.07, WHITE, true);
    seg(d.a, Fd - h2, d.b, Fd + h2, LINTEL);
    for (const [u, n] of [[d.a, 1], [d.b, -1]]) { face(M, u, Fd - h2, u, Fd + h2, 0, DH - 0.07, WHITE, n, 0); box(M, u - 0.05, Fd - h2 - 0.03, u + 0.05, Fd + h2 + 0.03, 0, DH - 0.02, WHITE); }
    box(M, d.a - 0.05, Fd - h2 - 0.03, d.b + 0.05, Fd + h2 + 0.03, DH - 0.07, DH + 0.03, WHITE);
    const hinge = q.doorSide === 'R' ? d.b : d.a, way = q.doorSide === 'R' ? 1 : -1;
    if (!bath && hinge + way * 0.95 > q.a + 0.05 && hinge + way * 0.95 < q.b - 0.05) box(M, hinge + way * 0.08, Fd + h2 + 0.02, hinge + way * 0.95, Fd + h2 + 0.09, 0, DH - 0.14, '#c99a6a');
  }
  // paredes entre os cômodos do fundo
  for (let i = 1; i < rooms.length; i++) {
    const u = rooms[i].a, L = rooms[i - 1], R = rooms[i];
    face(M, u - h2, Fd + h2, u - h2, D, 0, ceilH, L.color, -1, 0); face(M, u + h2, Fd + h2, u + h2, D, 0, ceilH, R.color, 1, 0);
    if (L.type === 'bath') face(M, u - h2 - 0.012, Fd + h2, u - h2 - 0.012, D, 0, 1.45, '#9ed3e6', -1, 0);
    if (R.type === 'bath') face(M, u + h2 + 0.012, Fd + h2, u + h2 + 0.012, D, 0, 1.45, '#9ed3e6', 1, 0);
    seg(u - h2, Fd + h2, u + h2, D);
  }

  // ---------- pisos ----------
  const K0 = plan.K0;
  for (let u = 0, i = 0; u < K0 - 0.01; u += 0.55, i++) flat(shell, u, 0, Math.min(K0, u + 0.55), Fd, 0, i % 2 ? floorColor : '#a4714a');
  const tiles = (u0, v0, u1, v1, s, c1, c2) => { for (let u = u0, i = 0; u < u1 - 0.01; u += s, i++) for (let v = v0, j = 0; v < v1 - 0.01; v += s, j++) flat(shell, u, v, Math.min(u1, u + s), Math.min(v1, v + s), 0, (i + j) % 2 ? c1 : c2); };
  const tileA = pick(r, ['#d9d4c8', '#e8c9a0', '#c9dde0']);
  tiles(K0, 0, W, Fd, 0.85, tileA, '#f4f1ea');
  for (const q of rooms) { if (q.type === 'bath') tiles(q.a, Fd, q.b, D, 0.6, '#7fc4da', '#e8f6fa'); else flat(shell, q.a, Fd, q.b, D, 0, pick(r, WOODFLOOR)); }

  // ---------- móveis ----------
  const chair = (u, v, bu, bv, color = WOOD) => {
    box(M, u - 0.23, v - 0.23, u + 0.23, v + 0.23, 0.42, 0.5, color);
    box(M, u - 0.21, v - 0.21, u - 0.13, v + 0.21, 0, 0.42, WOOD2); box(M, u + 0.13, v - 0.21, u + 0.21, v + 0.21, 0, 0.42, WOOD2);
    box(M, u + bu * 0.17 - (bv ? 0.23 : 0.04), v + bv * 0.17 - (bu ? 0.23 : 0.04), u + bu * 0.17 + (bv ? 0.23 : 0.04), v + bv * 0.17 + (bu ? 0.23 : 0.04), 0.5, 1.05, color);
  };
  const plant = (u, v) => { box(M, u - 0.18, v - 0.18, u + 0.18, v + 0.18, 0, 0.36, '#c0603a'); const p = toW(u, v); M.cylinder(p[0], p[1], 0.26, fy + 0.36, fy + 0.8, 6, '#2f9a3c'); M.cylinder(p[0], p[1], 0.16, fy + 0.8, fy + 1.1, 6, '#52c24a'); };
  const rug = (u0, v0, u1, v1, c1, c2) => { flat(M, u0, v0, u1, v1, 0.014, c1); flat(M, u0 + 0.15, v0 + 0.15, u1 - 0.15, v1 - 0.15, 0.02, c2); };
  const picture = (u, v, nu, nv, w, y0, y1) => {
    const tu = Math.abs(nv), tv = Math.abs(nu), f = (half, a, c, color, off) => face(M, u - tu * half + nu * off, v - tv * half + nv * off, u + tu * half + nu * off, v + tv * half + nv * off, a, c, color, nu, nv);
    f(w / 2, y0, y1, WOOD2, 0.03); f(w / 2 - 0.07, y0 + 0.07, y1 - 0.07, '#8fd0f0', 0.04); f(w / 2 - 0.07, y0 + 0.07, y0 + (y1 - y0) * 0.45, pick(r, ['#4fa84a', '#e8a33a', '#c0603a']), 0.05);
  };

  // sala (entre a parede lateral e a passagem da porta); o corredor junto à divisória fica livre
  const hall = Fd - 1.4, sEnd = du - 1.15, vc = clamp(hall / 2, 1.25, Math.max(1.25, hall - 1.15));
  const sofaC = pick(r, SOFAS);
  // rack e TV
  box(M, 0.03, vc - 0.85, 0.45, vc + 0.85, 0, 0.5, WOOD); box(M, 0.45, vc - 0.7, 0.47, vc - 0.05, 0.1, 0.4, WOOD2); box(M, 0.45, vc + 0.05, 0.47, vc + 0.7, 0.1, 0.4, WOOD2); solid(0.03, vc - 0.85, 0.45, vc + 0.85, 0.57);
  box(M, 0.12, vc - 0.1, 0.22, vc + 0.1, 0.5, 0.64, DARK); box(M, 0.08, vc - 0.72, 0.15, vc + 0.72, 0.62, 1.45, '#15171c'); face(M, 0.162, vc - 0.66, 0.162, vc + 0.66, 0.68, 1.39, '#2b6fb8', 1, 0); face(M, 0.17, vc - 0.66, 0.17, vc + 0.66, 0.68, 0.95, '#2a8a5a', 1, 0);
  picture(0, vc, 1, 0, 1.2, 1.7, 2.45);
  if (sEnd >= 2.3) {
    const su = Math.min(sEnd - 0.9, 2.35), s0 = vc - 1.1, s1 = vc + 1.1;
    box(M, su, s0, su + 0.62, s1, 0.12, 0.45, sofaC); box(M, su + 0.62, s0, su + 0.88, s1, 0.12, 0.95, sofaC);
    box(M, su, s0 - 0.16, su + 0.88, s0, 0.05, 0.66, sofaC); box(M, su, s1, su + 0.88, s1 + 0.16, 0.05, 0.66, sofaC);
    box(M, su + 0.05, s0 + 0.04, su + 0.62, vc - 0.03, 0.45, 0.56, sofaC); box(M, su + 0.05, vc + 0.03, su + 0.62, s1 - 0.04, 0.45, 0.56, sofaC);
    box(M, su + 0.42, s0 + 0.12, su + 0.62, s0 + 0.62, 0.56, 0.9, '#f2e2b0'); box(M, su + 0.42, s1 - 0.62, su + 0.62, s1 - 0.12, 0.56, 0.9, '#f2e2b0');
    solid(su, s0 - 0.16, su + 0.88, s1 + 0.16, 0.92);
    if (su >= 1.95) { box(M, 1.0, vc - 0.55, 1.55, vc + 0.55, 0.34, 0.42, WOOD); box(M, 1.06, vc - 0.48, 1.14, vc + 0.48, 0, 0.34, WOOD2); box(M, 1.41, vc - 0.48, 1.49, vc + 0.48, 0, 0.34, WOOD2); box(M, 1.15, vc - 0.15, 1.4, vc + 0.1, 0.42, 0.47, pick(r, BOOKS)); solid(1.0, vc - 0.55, 1.55, vc + 0.55, 0.45); }
    rug(0.6, vc - 1.3, su + 0.3, vc + 1.3, pick(r, ['#8a3b3b', '#2d5d7b', '#6b5b8a', '#3f6b4f']), pick(r, ['#e8d2a0', '#d9e4ea', '#f0c8b0']));
  } else rug(0.6, vc - 1.1, sEnd - 0.1, vc + 1.1, '#2d5d7b', '#d9e4ea');
  plant(0.32, 0.34);
  // estante com livros no canto do fundo da sala
  if (vc + 2.25 < hall + 0.3) {
    const e0 = vc + 1.35, e1 = Math.min(vc + 2.25, hall + 0.05);
    box(M, 0.02, e0, 0.34, e1, 0, 1.9, WOOD);
    for (let y = 0.3; y < 1.7; y += 0.45) { face(M, 0.345, e0 + 0.07, 0.345, e1 - 0.07, y, y + 0.36, WOOD2, 1, 0); for (let v = e0 + 0.1; v < e1 - 0.14; v += 0.11) face(M, 0.352, v, 0.352, v + 0.08, y, y + 0.22 + r() * 0.12, pick(r, BOOKS), 1, 0); }
    solid(0.02, e0, 0.34, e1, 1.9);
  }
  if (sEnd >= 3.6) { // poltrona / luminária de piso nas salas grandes
    box(M, sEnd - 0.5, 0.2, sEnd - 0.42, 0.28, 0, 1.55, DARK); box(M, sEnd - 0.66, 0.06, sEnd - 0.26, 0.42, 1.55, 1.85, '#ffe9a8');
  }
  if (Fd >= 8 && sEnd >= 3.2) { // salas fundas (prédios): mesa de jantar extra
    const tv = vc + 3.0; if (tv + 0.9 < hall) { box(M, 0.9, tv - 0.55, 2.4, tv + 0.55, 0.72, 0.8, WOOD); box(M, 1.55, tv - 0.1, 1.75, tv + 0.1, 0, 0.72, WOOD2); solid(0.9, tv - 0.55, 2.4, tv + 0.55, 0.8); chair(0.6, tv, -1, 0); chair(2.7, tv, 1, 0); }
  }

  // cozinha: bancada com pia e fogão na parede lateral, geladeira no canto e balcão separando da sala
  const cTop = DARK, cab = pick(r, ['#f4f2ec', '#e8b84a', '#6fa8c8', '#c4574a', '#7fae7a']);
  box(M, W - 0.76, 0.06, W - 0.03, 0.82, 0, 1.88, STEEL); face(M, W - 0.765, 0.1, W - 0.765, 0.78, 1.28, 1.3, DARK, -1, 0); box(M, W - 0.82, 0.62, W - 0.76, 0.68, 1.4, 1.75, DARK); box(M, W - 0.82, 0.62, W - 0.76, 0.68, 0.7, 1.15, DARK); solid(W - 0.76, 0.06, W - 0.03, 0.82, 1.88);
  const k0 = 0.9, k1 = Math.max(k0 + 1.6, Fd - 1.45);
  box(M, W - 0.6, k0, W - 0.02, k1, 0, 0.86, cab); box(M, W - 0.66, k0 - 0.02, W - 0.01, k1 + 0.02, 0.86, 0.92, cTop); solid(W - 0.66, k0, W - 0.01, k1, 0.92);
  for (let v = k0 + 0.1; v < k1 - 0.55; v += 0.6) { face(M, W - 0.605, v, W - 0.605, v + 0.5, 0.1, 0.76, '#ffffff', -1, 0); face(M, W - 0.612, v + 0.03, W - 0.612, v + 0.47, 0.13, 0.73, cab, -1, 0); face(M, W - 0.62, v + 0.17, W - 0.62, v + 0.33, 0.66, 0.69, DARK, -1, 0); }
  face(M, W - 0.022, k0, W - 0.022, k1, 0.92, 1.5, '#e8f0f2', -1, 0);
  const sv = k0 + 0.35; // fogão
  box(M, W - 0.62, sv - 0.32, W - 0.04, sv + 0.32, 0.92, 0.945, '#14161a');
  for (const [a, c] of [[-0.45, -0.15], [-0.45, 0.15], [-0.2, -0.15], [-0.2, 0.15]]) { const p = toW(W + a, sv + c); M.cylinder(p[0], p[1], 0.09, fy + 0.945, fy + 0.965, 8, '#6b7078'); }
  face(M, W - 0.625, sv - 0.28, W - 0.625, sv + 0.28, 0.16, 0.66, '#23262c', -1, 0);
  { const p = toW(W - 0.45, sv - 0.15); M.cylinder(p[0], p[1], 0.14, fy + 0.965, fy + 1.11, 8, '#c4574a'); }
  if (k1 - sv > 1.3) { // pia com torneira
    const pv = Math.min(k1 - 0.45, sv + 1.25);
    box(M, W - 0.55, pv - 0.34, W - 0.14, pv + 0.34, 0.92, 0.935, STEEL); flat(M, W - 0.5, pv - 0.28, W - 0.2, pv + 0.28, 0.938, '#7d858f');
    box(M, W - 0.13, pv - 0.03, W - 0.08, pv + 0.03, 0.92, 1.2, STEEL); box(M, W - 0.32, pv - 0.03, W - 0.08, pv + 0.03, 1.17, 1.22, STEEL);
  }
  if (k1 - (sv + 0.6) > 0.6) { box(M, W - 0.36, sv + 0.55, W - 0.02, k1, 1.55, 2.3, cab); for (let v = sv + 0.62; v < k1 - 0.4; v += 0.55) { face(M, W - 0.365, v, W - 0.365, v + 0.46, 1.62, 2.23, '#ffffff', -1, 0); face(M, W - 0.372, v + 0.03, W - 0.372, v + 0.43, 1.65, 2.2, cab, -1, 0); } }
  box(M, W - 0.45, sv - 0.34, W - 0.02, sv + 0.34, 1.75, 1.92, STEEL); box(M, W - 0.25, sv - 0.12, W - 0.02, sv + 0.12, 1.92, 2.5, STEEL); // coifa
  if (Fd - 1.45 > 2.1) { box(M, K0 - 0.12, 1.15, K0 + 0.16, Fd - 1.45, 0, 0.98, cab); box(M, K0 - 0.2, 1.1, K0 + 0.24, Fd - 1.4, 0.98, 1.05, WOOD); solid(K0 - 0.2, 1.1, K0 + 0.24, Fd - 1.4, 1.05); box(M, K0 - 0.02, 1.4, K0 + 0.14, 1.56, 1.05, 1.3, '#c4574a'); }
  // mesa com cadeiras
  {
    const tu = (K0 + 0.24 + W - 0.66) / 2, tv = clamp(Fd * 0.34, 1.6, 2.6), room = W - 0.66 - (K0 + 0.24);
    box(M, tu - 0.42, tv - 0.55, tu + 0.42, tv + 0.55, 0.72, 0.8, WOOD); box(M, tu - 0.07, tv - 0.07, tu + 0.07, tv + 0.07, 0, 0.72, WOOD2); box(M, tu - 0.3, tv - 0.3, tu + 0.3, tv + 0.3, 0, 0.05, WOOD2); solid(tu - 0.42, tv - 0.55, tu + 0.42, tv + 0.55, 0.8);
    chair(tu, tv - 0.82, 0, -1); chair(tu, tv + 0.82, 0, 1); if (room >= 2.3) { chair(tu - 0.72, tv, -1, 0); chair(tu + 0.72, tv, 1, 0); }
    const p = toW(tu, tv); M.cylinder(p[0], p[1], 0.17, fy + 0.8, fy + 0.86, 8, '#e8e0d0'); M.cylinder(p[0], p[1], 0.09, fy + 0.86, fy + 0.95, 6, '#f2a81d');
  }
  lamp(K0 * 0.45, Fd * 0.45); lamp(K0 + plan.kw * 0.5, Fd * 0.45);

  // quartos e banheiro
  let desk = false;
  for (const q of rooms) {
    const rw = q.b - q.a, a = q.a + h2, c = q.b - h2, back = D - 0.02;
    lamp((q.a + q.b) / 2, (Fd + D) / 2);
    if (q.type === 'bath') {
      // box do chuveiro
      box(M, a, back - 1.05, a + 1.05, back, 0, 0.07, WHITE); flat(M, a + 0.1, back - 0.95, a + 0.95, back - 0.1, 0.075, '#b8d8e4');
      for (const [pu, pv] of [[a + 1.03, back - 1.03], [a + 0.03, back - 1.03]]) box(M, pu - 0.025, pv - 0.025, pu + 0.025, pv + 0.025, 0.07, 2.05, STEEL);
      box(M, a + 1.01, back - 1.05, a + 1.05, back, 2.02, 2.06, STEEL); box(M, a, back - 1.05, a + 1.05, back - 1.01, 2.02, 2.06, STEEL);
      box(M, a + 1.015, back - 1.0, a + 1.035, back - 0.05, 0.07, 0.55, '#a9d8ea');
      box(M, a + 0.45, back - 0.06, a + 0.52, back, 1.0, 2.15, STEEL); box(M, a + 0.36, back - 0.28, a + 0.61, back - 0.04, 2.12, 2.18, STEEL);
      // vaso
      box(M, c - 0.72, back - 0.22, c - 0.24, back, 0.4, 0.86, WHITE); box(M, c - 0.66, back - 0.68, c - 0.3, back - 0.22, 0, 0.4, WHITE); box(M, c - 0.69, back - 0.72, c - 0.27, back - 0.22, 0.4, 0.46, '#e4e2dc'); solid(c - 0.72, back - 0.72, c - 0.24, back, 0.6);
      // pia com espelho
      box(M, c - 0.48, Fd + 0.45, c, Fd + 1.15, 0, 0.8, WOOD); box(M, c - 0.52, Fd + 0.42, c, Fd + 1.18, 0.8, 0.88, WHITE); flat(M, c - 0.42, Fd + 0.55, c - 0.1, Fd + 1.05, 0.884, '#a9d8ea'); box(M, c - 0.08, Fd + 0.77, c - 0.04, Fd + 0.83, 0.88, 1.06, STEEL); solid(c - 0.52, Fd + 0.42, c, Fd + 1.18, 0.88);
      face(M, c - 0.02, Fd + 0.46, c - 0.02, Fd + 1.14, 1.15, 1.95, STEEL, -1, 0); face(M, c - 0.03, Fd + 0.51, c - 0.03, Fd + 1.09, 1.2, 1.9, '#cfeaf5', -1, 0);
      box(M, a, Fd + 0.55, a + 0.05, Fd + 1.05, 1.2, 1.25, STEEL); box(M, a + 0.02, Fd + 0.62, a + 0.08, Fd + 0.98, 0.7, 1.22, pick(r, BLANKETS));
      rug(a + 0.25, back - 1.6, a + 1.0, back - 1.15, '#3aa0b8', '#e8f6fa');
    } else {
      const R = q.doorSide === 'R', far = R ? a : c, dir = R ? 1 : -1, near = R ? c : a;
      const U = (off) => far + dir * off, uu = (p0, p1) => [Math.min(U(p0), U(p1)), Math.max(U(p0), U(p1))];
      const bw = clamp(rw - 1.55, 1.15, 1.6), cover = pick(r, BLANKETS);
      let [p0, p1] = uu(0.04, 0.04 + bw);
      box(M, p0, back - 2.12, p1, back, 0.05, 0.3, WOOD); box(M, p0 + 0.04, back - 2.08, p1 - 0.04, back - 0.1, 0.3, 0.5, WHITE);
      box(M, p0 + 0.02, back - 2.1, p1 - 0.02, back - 0.72, 0.5, 0.56, cover); box(M, p0 + 0.02, back - 0.86, p1 - 0.02, back - 0.72, 0.56, 0.58, '#ffffff');
      if (bw > 1.35) { box(M, p0 + 0.12, back - 0.55, (p0 + p1) / 2 - 0.05, back - 0.15, 0.5, 0.66, WHITE); box(M, (p0 + p1) / 2 + 0.05, back - 0.55, p1 - 0.12, back - 0.15, 0.5, 0.66, WHITE); } else box(M, p0 + 0.18, back - 0.55, p1 - 0.18, back - 0.15, 0.5, 0.66, WHITE);
      box(M, p0, back - 0.09, p1, back, 0.3, 1.15, WOOD2); solid(p0, back - 2.12, p1, back, 0.58);
      if (rw >= bw + 1.55) { // criado-mudo com abajur
        [p0, p1] = uu(bw + 0.12, bw + 0.55);
        box(M, p0, back - 0.48, p1, back - 0.02, 0, 0.55, WOOD); box(M, (p0 + p1) / 2 - 0.03, back - 0.28, (p0 + p1) / 2 + 0.03, back - 0.22, 0.55, 0.78, DARK); box(M, (p0 + p1) / 2 - 0.14, back - 0.39, (p0 + p1) / 2 + 0.14, back - 0.11, 0.78, 1.0, '#ffe9a8'); solid(p0, back - 0.48, p1, back - 0.02, 0.55);
      }
      if (rw >= bw + 1.0) { // guarda-roupa na parede do lado da porta
        const w0 = Math.min(near, near - dir * 0.56), w1 = Math.max(near, near - dir * 0.56), f = near - dir * 0.565;
        box(M, w0, back - 1.6, w1, back, 0, 2.15, '#b98a5a');
        face(M, f, back - 1.54, f, back - 0.82, 0.12, 2.05, '#c99a6a', -dir, 0); face(M, f, back - 0.78, f, back - 0.06, 0.12, 2.05, '#c99a6a', -dir, 0);
        face(M, f - dir * 0.008, back - 0.89, f - dir * 0.008, back - 0.85, 0.95, 1.25, DARK, -dir, 0); face(M, f - dir * 0.008, back - 0.75, f - dir * 0.008, back - 0.71, 0.95, 1.25, DARK, -dir, 0);
        solid(w0, back - 1.6, w1, back, 2.15);
      }
      if (!desk && D - Fd >= 3.3 && rw >= 3.0) { // escrivaninha com computador
        desk = true; [p0, p1] = uu(0.04, 1.15);
        box(M, p0, Fd + 0.16, p1, Fd + 0.72, 0.72, 0.78, WOOD); box(M, p0 + 0.03, Fd + 0.2, p0 + 0.09, Fd + 0.68, 0, 0.72, WOOD2); box(M, p1 - 0.09, Fd + 0.2, p1 - 0.03, Fd + 0.68, 0, 0.72, WOOD2);
        const m = (p0 + p1) / 2; box(M, m - 0.3, Fd + 0.2, m + 0.3, Fd + 0.25, 0.85, 1.25, '#15171c'); face(M, m - 0.26, Fd + 0.256, m + 0.26, Fd + 0.256, 0.89, 1.21, '#3d8fd0', 0, 1); box(M, m - 0.05, Fd + 0.2, m + 0.05, Fd + 0.24, 0.78, 0.86, DARK); box(M, m - 0.22, Fd + 0.42, m + 0.22, Fd + 0.58, 0.78, 0.8, DARK);
        solid(p0, Fd + 0.16, p1, Fd + 0.72, 0.78); chair(m, Fd + 1.0, 0, 1, '#3a3f49');
      }
      [p0, p1] = uu(0.3, bw + 0.5); rug(p0, back - 2.7, p1, back - 1.4, pick(r, ['#7b5ea7', '#c0603a', '#2d6a73']), '#efe3c8');
      picture(far, Fd + (D - Fd) * 0.55, dir, 0, 0.9, 1.55, 2.25);
    }
  }

  // pontos de loot: sempre em áreas livres (corredor, entrada da sala e de cada cômodo)
  spots.push(at(du, 1.35), at(Math.max(0.9, du - 1.7), Fd - 0.72), at(Math.min(W - 0.9, plan.K0 + 0.7), Fd - 0.72));
  for (const q of rooms) spots.push(at(q.doorU, Fd + (q.type === 'bath' ? 0.95 : 1.05)));
  return spots;

  // ---------- galpão ----------
  function warehouse() {
    for (let u = 0, i = 0; u < W - 0.01; u += 2.2, i++) flat(shell, u, 0, Math.min(W, u + 2.2), D, 0, i % 2 ? '#9a958a' : '#a8a398');
    for (const s of [-1, 1]) flat(M, du + s * 1.45 - 0.06, 0.2, du + s * 1.45 + 0.06, D - 0.2, 0.012, '#f2c430');
    const bathU = W - 2.7, bathV = D - 2.5;
    // estantes com caixas
    for (const s of [-1, 1]) for (let u = du + s * 3.2; u > 1.2 && u < W - 1.2; u += s * 3.4) {
      const v0 = 2.2, v1 = s > 0 && u > bathU - 1.2 ? bathV - 1.2 : D - 1.6;
      if (v1 - v0 < 2) continue;
      for (const [pu, pv] of [[u - 0.45, v0], [u + 0.37, v0], [u - 0.45, v1 - 0.08], [u + 0.37, v1 - 0.08]]) box(M, pu, pv, pu + 0.08, pv + 0.08, 0, 2.5, '#d9602f');
      for (const y of [0.45, 1.35, 2.25]) { box(M, u - 0.48, v0, u + 0.48, v1, y, y + 0.07, '#6b7078'); for (let v = v0 + 0.1; v < v1 - 0.85; v += 0.9) if (r() < 0.72) box(M, u - 0.34, v, u + 0.34, v + 0.7, y + 0.07, y + 0.3 + r() * 0.45, pick(r, ['#c98a42', '#b0773a', '#d9a25a', '#8a9096'])); }
      solid(u - 0.48, v0, u + 0.48, v1, 2.4);
    }
    // escritório na frente
    const ou = du > W / 2 ? 0.3 : W - 1.9;
    box(M, ou, 0.5, ou + 1.6, 1.15, 0.74, 0.8, WOOD); box(M, ou + 0.05, 0.55, ou + 0.12, 1.1, 0, 0.74, WOOD2); box(M, ou + 1.48, 0.55, ou + 1.55, 1.1, 0, 0.74, WOOD2); box(M, ou + 0.55, 0.62, ou + 1.05, 0.68, 0.86, 1.2, DARK); solid(ou, 0.5, ou + 1.6, 1.15, 0.8);
    // banheiro nos fundos
    const dC = bathU + 1.35, d0 = dC - 0.62, d1 = dC + 0.62;
    for (const [s0, s1] of [[bathU, d0], [d1, W]]) { face(M, s0, bathV - 0.07, s1, bathV - 0.07, 0, ceilH, mainColor, 0, -1); face(M, s0, bathV + 0.07, s1, bathV + 0.07, 0, ceilH, '#dff1f7', 0, 1); solid(s0, bathV - 0.07, s1, bathV + 0.07, FLOOR_H); }
    face(M, d0, bathV - 0.07, d1, bathV - 0.07, DH - 0.07, ceilH, mainColor, 0, -1); face(M, d0, bathV + 0.07, d1, bathV + 0.07, DH - 0.07, ceilH, '#dff1f7', 0, 1); solid(d0, bathV - 0.07, d1, bathV + 0.07, FLOOR_H, LINTEL);
    face(M, bathU - 0.07, bathV, bathU - 0.07, D, 0, ceilH, mainColor, -1, 0); face(M, bathU + 0.07, bathV, bathU + 0.07, D, 0, ceilH, '#dff1f7', 1, 0); solid(bathU - 0.07, bathV, bathU + 0.07, D, FLOOR_H);
    box(M, W - 0.7, D - 0.22, W - 0.22, D - 0.02, 0.4, 0.86, WHITE); box(M, W - 0.64, D - 0.68, W - 0.28, D - 0.22, 0, 0.42, WHITE); solid(W - 0.7, D - 0.7, W - 0.22, D, 0.6);
    box(M, W - 0.5, bathV + 0.4, W - 0.02, bathV + 1.0, 0.78, 0.9, WHITE); face(M, W - 0.02, bathV + 0.42, W - 0.02, bathV + 0.98, 1.15, 1.9, '#cfeaf5', -1, 0);
    lamp(W / 2, D * 0.3); lamp(W / 2, D * 0.7);
    for (const k of [0.22, 0.45, 0.68, 0.88]) spots.push(at(du, D * k));
  }
}
