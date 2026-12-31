// Modelo do personagem (v0.15.0): formas lisas e contínuas (perfis com curva suave, pontas arredondadas,
// rosto, mãos e botas modelados). O esqueleto é o mesmo de antes, então skins, heróis, mochilas, armadura
// e emotes continuam valendo. Cada osso vira 1 malha (cor por vértice).
// Há duas versões: completa (perto) e leve (bots distantes).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { part, paint, merge } from './geo.js';
import { CHARACTERS, OUTFITS, BACKPACKS } from './config.js';

const tone = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
const mix = (a, b, k) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
const TAU = Math.PI * 2, FRONT = -Math.PI / 2; // ângulo que aponta para a frente (-z)
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => { const k = clamp01(v); return k * k * (3 - 2 * k); };
const lerp = (a, b, k) => a + (b - a) * k;
// superelipse: e = 1 é elipse; menor que 1 fica mais "quadrado arredondado"
const se = (a, e) => { const c = Math.cos(a), s = Math.sin(a); return e === 1 ? [c, s] : [Math.sign(c) * Math.abs(c) ** e, Math.sign(s) * Math.abs(s) ** e]; };

// curva suave (Catmull-Rom) entre os anéis de um perfil
function spline(P, sub) {
  if (sub <= 1) return P;
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    for (let s = 0; s < sub; s++) {
      const t = s / sub, t2 = t * t, t3 = t2 * t;
      out.push(p1.map((v, k) => 0.5 * (2 * v + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * v + 4 * p2[k] - p3[k]) * t2 + (3 * v - p0[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

// malha a partir de fileiras de pontos (com pontas opcionais). open = a fileira não fecha a volta
function surface(rows, color, { start = null, end = null, open = false, check = false } = {}) {
  const n = rows[0].length, pos = [], idx = [];
  for (const r of rows) for (const p of r) pos.push(p[0], p[1], p[2]);
  const last = open ? n - 1 : n;
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < last; j++) {
    const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n;
    idx.push(a, c, b, b, c, d);
  }
  const tip = (p, row, top) => {
    const v = pos.length / 3; pos.push(p[0], p[1], p[2]);
    for (let j = 0; j < last; j++) { const a = row * n + j, b = row * n + ((j + 1) % n); if (top) idx.push(v, b, a); else idx.push(v, a, b); }
  };
  if (start) tip(start, 0, false);
  if (end) tip(end, rows.length - 1, true);
  if (check) { // garante as faces viradas para fora (volume com sinal em relação ao centro)
    let cx = 0, cy = 0, cz = 0; const m = pos.length / 3; for (let i = 0; i < m; i++) { cx += pos[i * 3]; cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2]; }
    cx /= m; cy /= m; cz /= m; let vol = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const A = idx[t] * 3, B = idx[t + 1] * 3, C = idx[t + 2] * 3, ax = pos[A] - cx, ay = pos[A + 1] - cy, az = pos[A + 2] - cz, bx = pos[B] - cx, by = pos[B + 1] - cy, bz = pos[B + 2] - cz, dx = pos[C] - cx, dy = pos[C + 1] - cy, dz = pos[C + 2] - cz;
      vol += ax * (by * dz - bz * dy) - ay * (bx * dz - bz * dx) + az * (bx * dy - by * dx);
    }
    if (vol < 0) for (let t = 0; t < idx.length; t += 3) { const x = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = x; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const out = g.toNonIndexed(); g.dispose();
  return paint(out, color);
}

// caixa de quinas chanfradas com normais suaves: parece arredondada usando só 44 triângulos
function chamfer(w, h, d, r) {
  const H = [w / 2, h / 2, d / 2], pos = [], nor = [], idx = [], id = {};
  for (let c = 0; c < 8; c++) { // cada quina vira 3 vértices (um por face vizinha)
    const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1];
    for (let ax = 0; ax < 3; ax++) {
      id[c * 3 + ax] = pos.length / 3;
      pos.push(...[0, 1, 2].map((i) => s[i] * (i === ax ? H[i] : H[i] - r)));
      nor.push(...[0, 1, 2].map((i) => (i === ax ? s[i] : 0)));
    }
  }
  const P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  const tri = (a, b, c) => { // orienta a face para fora
    const A = P(a), B = P(b), C = P(c), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (n[0] * (A[0] + B[0] + C[0]) + n[1] * (A[1] + B[1] + C[1]) + n[2] * (A[2] + B[2] + C[2]) >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  const quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
  for (let ax = 0; ax < 3; ax++) { // 6 faces
    const [u, v] = [0, 1, 2].filter((i) => i !== ax);
    for (const side of [0, 1]) { const c = side << ax; quad(id[c * 3 + ax], id[(c | (1 << u)) * 3 + ax], id[(c | (1 << u) | (1 << v)) * 3 + ax], id[(c | (1 << v)) * 3 + ax]); }
  }
  for (let ax = 0; ax < 3; ax++) { // 12 arestas
    const [u, v] = [0, 1, 2].filter((i) => i !== ax);
    for (const su of [0, 1]) for (const sv of [0, 1]) { const c = (su << u) | (sv << v), e = c | (1 << ax); quad(id[c * 3 + u], id[e * 3 + u], id[e * 3 + v], id[c * 3 + v]); }
  }
  for (let c = 0; c < 8; c++) tri(id[c * 3], id[c * 3 + 1], id[c * 3 + 2]); // 8 quinas
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

// sombra suave "assada" nas cores: partes viradas para baixo ficam um pouco mais escuras (custo zero no jogo)
function shade(g) {
  const n = g.attributes.normal, c = g.attributes.color;
  for (let i = 0; i < c.count; i++) {
    const ny = n.getY(i), k = 0.8 + 0.2 * smooth((ny + 0.9) / 1.15) + (ny > 0.6 ? (ny - 0.6) * 0.14 : 0);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

export function makeGeos(ci, oi, bi = 0, lo = false) {
  const C = CHARACTERS[ci], O = OUTFITS[oi], B = BACKPACKS[bi] || BACKPACKS[0];
  const hi = !lo;

  // ---------------- peças básicas ----------------
  // "loft": anéis [y, raioX, raioZ, centroZ, centroX] de baixo para cima. cb/ct: 'd' = ponta abaulada, 'f' = tampa, false = aberto
  const loft = (rings, color, { seg = 16, sub = 2, e = 1, cb = false, ct = false, dh = 0.7 } = {}) => {
    const S = lo ? Math.min(seg > 18 ? 8 : 7, seg) : seg;
    const R = spline(rings.map(([y, rx, rz, cz = 0, cx = 0]) => [y, rx, rz, cz, cx]), lo ? 1 : sub);
    const ring = ([y, rx, rz, cz, cx]) => Array.from({ length: S }, (_, j) => { const [c, s] = se((j / S) * TAU, e); return [cx + rx * c, y, cz + rz * s]; });
    const rows = R.map(ring);
    let start = null, end = null;
    const dome = (r, dir) => {
      const h = Math.min(r[1], r[2]) * dh, m = lo ? 1 : 2, list = [];
      for (let i = 1; i <= m; i++) { const t = (i / (m + 1)) * Math.PI / 2; list.push(ring([r[0] + dir * h * Math.sin(t), r[1] * Math.cos(t), r[2] * Math.cos(t), r[3], r[4]])); }
      return [list, [r[4], r[0] + dir * h, r[3]]];
    };
    if (cb === 'd') { const [l, p] = dome(R[0], -1); rows.unshift(...l.reverse()); start = p; }
    if (ct === 'd') { const [l, p] = dome(R[R.length - 1], 1); rows.push(...l); end = p; }
    if (cb === 'f') start = [R[0][4], R[0][0], R[0][3]];
    if (ct === 'f') { const r = R[R.length - 1]; end = [r[4], r[0], r[3]]; }
    return surface(rows, color, { start, end });
  };
  // tubo liso por uma curva, com raio variando (sobrancelha, boca, cabelo, dedos, alças)
  const tube = (points, radii, color, { seg = 8, steps = 8, flat = 1 } = {}) => {
    const S = lo ? 4 : seg, N = lo ? Math.max(2, Math.ceil(steps / 3)) : steps;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const F = curve.computeFrenetFrames(N, false), R = Array.isArray(radii) ? radii : [radii, radii];
    const rad = (t) => { const k = t * (R.length - 1), i = Math.min(R.length - 2, Math.floor(k)); return lerp(R[i], R[i + 1], k - i); };
    const rows = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = curve.getPointAt(t), r = rad(t), nr = F.normals[i], bn = F.binormals[i];
      rows.push(Array.from({ length: S }, (_, j) => { const a = (j / S) * TAU, c = Math.cos(a) * r * flat, s = -Math.sin(a) * r; return [p.x + nr.x * c + bn.x * s, p.y + nr.y * c + bn.y * s, p.z + nr.z * c + bn.z * s]; }));
    }
    const a = curve.getPointAt(0), b = curve.getPointAt(1), ta = curve.getTangentAt(0).multiplyScalar(-R[0] * 0.8), tb = curve.getTangentAt(1).multiplyScalar(R[R.length - 1] * 0.8);
    return surface(rows, color, { start: [a.x + ta.x, a.y + ta.y, a.z + ta.z], end: [b.x + tb.x, b.y + tb.y, b.z + tb.z] });
  };
  // caixa de cantos arredondados (na versão leve vira caixa simples; só as grandes usam a malha mais densa)
  const rb = (w, h, d, r, color, x, y, z, rx, ry, rz) => {
    const m = Math.min(w, h, d), k = Math.min(r, m * 0.45);
    return part(lo || m < 0.012 ? new THREE.BoxGeometry(w, h, d) : m >= 0.06 ? new RoundedBoxGeometry(w, h, d, m >= 0.12 ? 2 : 1, Math.min(r, m * 0.49)) : chamfer(w, h, d, k), color, x, y, z, rx, ry, rz);
  };
  const ball = (r, color, x, y, z, sx = 1, sy = 1, sz = 1, small = false, rx = 0, ry = 0, rz = 0) => part(new THREE.SphereGeometry(r, lo ? 6 : small ? 8 : 14, lo ? 3 : small ? 6 : 10), color, x, y, z, rx, ry, rz, sx, sy, sz);
  const cyl = (rt, rbt, h, seg, color, x, y, z, rx, ry, rz) => part(new THREE.CylinderGeometry(rt, rbt, h, lo ? Math.min(seg, 7) : seg), color, x, y, z, rx, ry, rz);
  const torus = (r, t, color, x, y, z, rx = 0, ry = 0, rz = 0, arc = TAU, sx = 1, sy = 1, sz = 1) => part(new THREE.TorusGeometry(r, t, lo ? 4 : 8, lo ? 8 : 20, arc), color, x, y, z, rx, ry, rz, sx, sy, sz);

  const jk = O.jacket, jd = tone(O.jacket, 0.76), jl = tone(O.jacket, 1.18), pn = O.pants, pd = tone(O.pants, 0.74), ac = O.accent, ad = tone(O.accent, 0.76);
  const sk = C.skin, skd = tone(C.skin, 0.86), hair = C.hair, hl = mix(C.hair, '#ffffff', 0.12);
  const strapC = mix(tone(O.jacket, 0.5), '#2b2f38', 0.35), gear = '#353b45', gear2 = '#454c58', glove = '#31343c', boot = '#5c3c27', sole = '#2b2520';

  // ---------------- cabeça ----------------
  const HEAD = [[-0.108, 0.034, 0.036, -0.036], [-0.093, 0.064, 0.068, -0.022], [-0.064, 0.085, 0.091, -0.01], [-0.028, 0.098, 0.102, -0.003], [0.01, 0.104, 0.109, 0], [0.048, 0.103, 0.11, 0.003], [0.084, 0.092, 0.1, 0.006], [0.108, 0.067, 0.075, 0.008]];
  const TOP = 0.133; // topo do crânio
  const HS = spline(HEAD.map((r) => [...r]), 5);
  // raios do crânio numa altura qualquer (inclui a calota do topo)
  const headAt = (y) => {
    const n = HS.length - 1, top = HS[n];
    if (y >= top[0]) { const k = Math.sqrt(Math.max(0.02, 1 - ((y - top[0]) / (TOP - top[0])) ** 2)); return [top[1] * k, top[2] * k, top[3]]; }
    let i = 0; while (i < n - 1 && HS[i + 1][0] < y) i++;
    const a = HS[i], b = HS[i + 1], k = clamp01((y - a[0]) / (b[0] - a[0]));
    return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
  };
  const faceZ = (x, y) => { const [rx, rz, cz] = headAt(y); return cz - rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)); };
  // ponto na "casca" do crânio: ângulo, altura, folga (k) e levantamento no topo
  const on = (a, y, k, lift = 0, minY = -1) => { const [rx, rz, cz] = headAt(Math.max(y, minY)), up = smooth((y - 0.03) / 0.09); return [rx * k * Math.cos(a), y + ((k - 1) * 0.11 + lift) * up, cz + rz * k * Math.sin(a)]; };
  // casca que cobre o crânio a partir de uma linha (cabelo, boné, gorro, capacete)
  const shell = (line, k, color, { lift = 0, minY = -1, lip = 1.005, seg = 24 } = {}) => {
    const S = lo ? 9 : seg, M = lo ? 3 : 7, top = 0.122, rows = [[], []];
    for (let j = 0; j < S; j++) {
      const a = (j / S) * TAU, y0 = typeof line === 'function' ? line(a) : line;
      rows[0].push(on(a, y0 - 0.003, lip, 0, minY));
      for (let i = 0; i <= M; i++) { if (!rows[i + 1]) rows[i + 1] = []; rows[i + 1].push(on(a, y0 + (top - y0) * (1 - (1 - i / M) ** 1.5), k, lift, minY)); }
    }
    return surface(rows, color, { end: [0, TOP + (k - 1) * 0.11 + lift, 0.009] });
  };
  // faixa em volta da cabeça, entre duas alturas
  const band = (y0, y1, k, color, seg = 24) => {
    const S = lo ? 8 : seg, f0 = typeof y0 === 'function' ? y0 : () => y0, f1 = typeof y1 === 'function' ? y1 : () => y1;
    const defs = [[f0, 1.0], [(a) => f0(a) + 0.003, k], [(a) => (f0(a) + f1(a)) / 2, k + 0.008], [(a) => f1(a) - 0.003, k], [f1, 1.0]];
    const rows = (lo ? [defs[0], defs[2], defs[4]] : defs).map(([y, q]) => Array.from({ length: S }, (_, j) => { const a = (j / S) * TAU; return on(a, y(a), q); }));
    return surface(rows, color);
  };
  // altura da linha do cabelo conforme o ângulo: frente, lado e nuca
  const hairline = (front, side, back) => (a) => { const f = -Math.sin(a); return f >= 0 ? lerp(side, front, smooth(f / 0.85)) : lerp(side, back, smooth(-f)); };

  const head = [loft(HEAD, sk, { seg: 22, sub: 2, cb: 'd', ct: 'd', dh: 0.37 })];
  // orelhas
  for (const s of [-1, 1]) {
    head.push(ball(0.027, sk, s * 0.102, -0.004, 0.012, 0.42, 1.12, 0.82, true, 0, s * 0.25, 0));
    if (hi) head.push(ball(0.015, skd, s * 0.111, -0.004, 0.01, 0.25, 1.15, 0.75, true));
  }
  // rosto
  const brow = C.hair === '#e9e2cc' ? '#b7ad8e' : tone(C.hair, 0.8);
  for (const s of [-1, 1]) {
    if (hi) {
      const ex = s * 0.037, ey = 0.004, ez = faceZ(ex, ey);
      head.push(ball(0.0205, '#fdfcf8', ex, ey, ez + 0.0042, 1.12, 0.92, 0.42, true),
        ball(0.0118, '#5a3620', ex - s * 0.002, ey - 0.001, ez - 0.0038, 1, 1.05, 0.4, true),
        ball(0.0064, '#170e09', ex - s * 0.002, ey - 0.001, ez - 0.0075, 1, 1.05, 0.4, true),
        ball(0.0029, '#ffffff', ex - s * 0.002 - 0.0042, ey + 0.0045, ez - 0.0102, 1, 1, 0.6, true),
        tube([[ex - 0.022, ey + 0.006, faceZ(ex - 0.022, ey + 0.006) - 0.001], [ex, ey + 0.0185, ez - 0.0055], [ex + 0.022, ey + 0.006, faceZ(ex + 0.022, ey + 0.006) - 0.001]], [0.0022, 0.0042, 0.0022], '#24150f', { seg: 6 }),
        tube([[s * 0.017, 0.036, faceZ(0.017, 0.036) - 0.002], [s * 0.038, 0.043, faceZ(0.038, 0.043) - 0.0035], [s * 0.059, 0.036, faceZ(0.059, 0.036) - 0.001]], [0.0062, 0.0058, 0.0025], brow, { seg: 7 }),
        ball(0.017, mix(sk, '#e8685c', 0.1), s * 0.055, -0.027, faceZ(0.055, -0.027) + 0.0038, 1.15, 0.72, 0.22, true, 0, s * -0.55, 0));
    } else head.push(ball(0.0125, '#231a14', s * 0.036, 0.008, faceZ(0.036, 0.008), 1, 1.1, 0.5));
  }
  head.push(ball(0.0158, mix(sk, skd, 0.35), 0, -0.022, faceZ(0, -0.022) - 0.004, 1, 0.82, 0.9, true));
  if (hi) {
    head.push(tube([[0, 0.012, faceZ(0, 0.012) + 0.001], [0, -0.016, faceZ(0, -0.016) - 0.003]], [0.0038, 0.0085], sk, { seg: 8, steps: 4 }),
      tube([[-0.025, -0.049, faceZ(0.025, -0.049) - 0.0006], [0, -0.057, faceZ(0, -0.057) - 0.0022], [0.025, -0.049, faceZ(0.025, -0.049) - 0.0006]], [0.0018, 0.0048, 0.0018], '#9c4c44', { seg: 7 }),
      ball(0.009, mix(sk, '#c0665a', 0.5), 0, -0.065, faceZ(0, -0.065) + 0.001, 1.6, 0.45, 0.35, true));
  } else head.push(ball(0.012, '#9c4c44', 0, -0.054, faceZ(0, -0.054) + 0.002, 1.8, 0.35, 0.3));

  // cabelo
  if (C.style === 'buzz') head.push(shell(hairline(0.069, 0.014, -0.05), 1.03, mix(hair, sk, 0.22)));
  else if (C.style === 'bob') {
    const line = (a) => { const f = -Math.sin(a); return f > 0.82 ? lerp(0.05, 0.062, smooth((-Math.cos(a) + 0.3) / 0.6)) : f > 0.4 ? lerp(-0.094, 0.05, smooth((f - 0.4) / 0.42)) : -0.094; };
    head.push(shell(line, 1.15, hair, { minY: -0.006, lip: 1.02, seg: 32, lift: 0.004 }),
      tube([[-0.092, 0.045, -0.072], [-0.03, 0.082, -0.11], [0.04, 0.078, -0.109], [0.094, 0.04, -0.07]], [0.009, 0.015, 0.012, 0.006], hair, { steps: 10, flat: 0.45 }));
  } else {
    head.push(shell(hairline(0.067, 0.008, -0.058), 1.085, hair, { lift: C.style === 'short' ? 0.008 : 0, seg: 28 }));
    // franja penteada de lado (escondida por boné e gorro)
    if (C.acc === 'none' || C.acc === 'goggles' || C.acc === 'headset') head.push(tube([[-0.078, 0.066, -0.084], [-0.022, 0.096, -0.104], [0.04, 0.091, -0.102], [0.082, 0.058, -0.076]], [0.009, 0.019, 0.014, 0.004], mix(hair, '#ffffff', 0.05), { steps: 10, flat: 0.55 }));
    if (C.style === 'pony') head.push(tube([[0, 0.062, 0.1], [0, 0.064, 0.152], [0, -0.01, 0.17], [0, -0.09, 0.158], [0.008, -0.155, 0.146]], [0.028, 0.044, 0.04, 0.028, 0.006], hair, { seg: 10, steps: 12 }), torus(0.031, 0.011, ac, 0, 0.064, 0.122, 0.12));
    if (C.style === 'spiky') {
      const sp = [[0, 0.118, -0.062, 0, 0.19, -0.098], [-0.042, 0.122, -0.048, -0.066, 0.188, -0.072], [0.042, 0.122, -0.048, 0.064, 0.19, -0.074], [0, 0.138, -0.008, 0.004, 0.212, -0.02], [-0.052, 0.128, 0.0, -0.092, 0.184, -0.004], [0.052, 0.128, 0.0, 0.092, 0.182, 0.002], [-0.03, 0.13, 0.044, -0.05, 0.192, 0.068], [0.03, 0.13, 0.044, 0.048, 0.19, 0.072], [0, 0.11, 0.078, 0, 0.158, 0.126]];
      sp.forEach(([x, y, z, x2, y2, z2], i) => head.push(tube([[x, y - 0.012, z], [(x + x2) / 2, (y + y2) / 2 + 0.006, (z + z2) / 2], [x2, y2 - 0.006, z2]], [0.028, 0.018, 0.002], i % 3 ? hair : hl, { seg: 7, steps: 5 })));
    }
  }
  if (O.crown) { // coroa da skin do ADM
    head.push(band(0.1, 0.132, 1.2, '#ffd23a'));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + FRONT, [x, y, z] = on(a, 0.128, 1.2);
      head.push(cyl(0.001, 0.021, 0.062, 8, '#ffd23a', x, y + 0.03, z), ball(0.009, '#fff1b0', x, y + 0.063, z, 1, 1, 1, true));
    }
    const [x, y, z] = on(FRONT, 0.117, 1.23); head.push(ball(0.018, '#ff2d55', x, y, z, 1, 1.1, 0.6, true));
  }
  // acessório do herói
  if (C.acc === 'cap') {
    head.push(shell(hairline(0.054, 0.044, 0.028), 1.17, ac, { lift: 0.012 }), ball(0.014, ad, 0, TOP + 0.034, 0.009, 1, 0.55, 1, true));
    // aba curva e arredondada
    const rows = [], A = lo ? 6 : 14;
    for (let i = 0; i <= A; i++) {
      const u = (i / A) * 2 - 1, [x, y, z] = on(FRONT + u * 0.98, 0.058, 1.14), ext = 0.078 * Math.sqrt(Math.max(0.03, 1 - u * u * 0.96)), ox = x * 1.06, oy = y - 0.016 + u * u * 0.004, oz = z - ext;
      rows.push([[x, y + 0.008, z], [ox, oy + 0.006, oz], [ox, oy - 0.001, oz - 0.008], [ox, oy - 0.008, oz], [x, y - 0.008, z]]);
    }
    head.push(surface(rows, ad, { check: true }));
    const [x, y, z] = on(FRONT, 0.092, 1.185, 0.012); head.push(ball(0.02, '#ffffff', x, y, z + 0.004, 1.15, 0.95, 0.36, true, -0.3));
  }
  if (C.acc === 'goggles') {
    head.push(band(0.05, 0.08, 1.13, '#2a2e36'));
    for (const s of [-1, 1]) {
      const x = s * 0.043, z = faceZ(x, 0.07) - 0.02;
      head.push(torus(0.03, 0.01, '#2a2e36', x, 0.068, z, 0, s * -0.3, 0), ball(0.029, '#5fe8ff', x, 0.068, z + 0.002, 1, 1, 0.42, true, 0, s * -0.3, 0), ball(0.006, '#e9ffff', x - 0.01, 0.079, z - 0.011, 1, 1, 0.5, true));
    }
    head.push(rb(0.026, 0.012, 0.014, 0.006, '#2a2e36', 0, 0.068, faceZ(0, 0.07) - 0.02));
  }
  if (C.acc === 'bandana') {
    head.push(band(0.048, 0.088, 1.13, ac));
    const [, , zb] = on(Math.PI / 2, 0.066, 1.13);
    head.push(ball(0.027, ac, 0.01, 0.066, zb + 0.008, 1.1, 0.9, 0.8, true),
      tube([[0.018, 0.058, zb + 0.008], [0.048, 0.012, zb + 0.04], [0.064, -0.045, zb + 0.032]], [0.012, 0.019, 0.007], ac, { flat: 0.4 }),
      tube([[0.0, 0.056, zb + 0.008], [-0.008, 0.006, zb + 0.03], [-0.022, -0.038, zb + 0.022]], [0.011, 0.016, 0.006], ad, { flat: 0.4 }));
  }
  if (C.acc === 'beanie') {
    head.push(shell(hairline(0.056, 0.03, 0.006), 1.17, ac, { lift: 0.022 }), band(hairline(0.05, 0.022, 0), hairline(0.082, 0.056, 0.032), 1.23, ad));
    head.push(ball(0.036, '#f4f4f4', 0, TOP + 0.056, 0.012, 1, 0.92, 1, true));
  }
  if (C.acc === 'medic') {
    head.push(band(0.05, 0.086, 1.14, '#f6f6f6'));
    const z = faceZ(0, 0.07) - 0.019;
    head.push(rb(0.046, 0.016, 0.01, 0.005, '#e03434', 0, 0.069, z), rb(0.016, 0.046, 0.01, 0.005, '#e03434', 0, 0.069, z));
  }
  if (C.acc === 'visor') {
    head.push(band(0.046, 0.078, 1.12, '#262a31'));
    const rows = [], A = lo ? 6 : 18;
    for (let i = 0; i <= A; i++) {
      const a = FRONT + ((i / A) * 2 - 1) * 1.15;
      rows.push([on(a, 0.036, 1.1), on(a, 0.034, 1.2), on(a, 0.012, 1.24), on(a, -0.014, 1.19), on(a, -0.014, 1.09)].map(([x, y, z]) => [x, y, z]));
    }
    head.push(surface(rows, '#48e2ff', { check: true }));
    for (const s of [-1, 1]) head.push(tube([on(s > 0 ? FRONT + 1.15 : FRONT - 1.15, 0.022, 1.15), [s * 0.113, 0.016, 0.004]], [0.008, 0.008], '#262a31', { steps: 4 }));
  }
  if (C.acc === 'headset') {
    head.push(torus(0.14, 0.013, '#2b2f37', 0, 0.012, 0.012, 0, 0, 0, Math.PI, 0.94, 1.06, 1));
    for (const s of [-1, 1]) head.push(ball(0.047, '#2f333b', s * 0.128, 0.002, 0.012, 0.56, 1.06, 1, true), ball(0.031, ac, s * 0.15, 0.002, 0.012, 0.4, 1, 1, true));
    head.push(tube([[-0.146, -0.02, 0.0], [-0.128, -0.06, -0.075], [-0.07, -0.062, -0.12]], [0.0062, 0.0062], '#2b2f37', { seg: 6 }), ball(0.016, '#ff5a3a', -0.064, -0.061, -0.122, 1.1, 0.9, 0.9, true));
  }

  // ---------------- tronco ----------------
  // perfil [y, rx, rz, cz]; surf() devolve a superfície para encaixar bolsos, zíper e alças
  const TE = 0.86; // secção levemente "quadrada"
  const T = spline([[0.062, 0.14, 0.098, 0], [0.14, 0.134, 0.094, 0], [0.22, 0.142, 0.101, 0], [0.3, 0.165, 0.114, -0.004], [0.38, 0.19, 0.127, -0.008], [0.45, 0.205, 0.125, -0.006], [0.508, 0.21, 0.112, 0], [0.548, 0.182, 0.099, 0.002], [0.578, 0.128, 0.084, 0.004], [0.6, 0.074, 0.064, 0.006]], lo ? 1 : 2);
  const at = (y) => { let i = 0; while (i < T.length - 2 && T[i + 1][0] < y) i++; const a = T[i], b = T[i + 1], k = clamp01((y - a[0]) / (b[0] - a[0])); return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)]; };
  const surf = (y, x, front = true) => { const [rx, rz, cz] = at(y), n = 2 / TE, q = Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x) / rx), n)), 1 / n); return cz + (front ? -rz : rz) * q; };
  const grow = (y, d) => { const [rx, rz, cz] = at(y); return [y, rx + d, rz + d, cz]; };
  // fita que acompanha o corpo, com bordas arredondadas (alças e zíper); a face olha para fora
  const ribbon = (x, y0, y1, w, color, front = true, off = 0.006) => {
    const N = lo ? 4 : 12, rows = [], o = front ? -1 : 1;
    for (let i = 0; i <= N; i++) {
      const y = lerp(y0, y1, i / N), pt = (dx, k) => [x + dx, y, surf(y, x + dx, front) + o * off * k];
      const row = [pt(-w / 2, 0.1), pt(-w * 0.3, 1), pt(w * 0.3, 1), pt(w / 2, 0.1)];
      rows.push(front ? row : row.reverse());
    }
    return surface(rows, color, { open: true });
  };

  const torso = [loft(T, jk, { seg: 20, sub: 1, e: TE, cb: 'f', ct: 'f' }),
    // cinto
    loft([grow(0.064, 0.001), grow(0.07, 0.007), grow(0.112, 0.007), grow(0.118, 0.001)], '#2b2e36', { seg: 20, sub: 1, e: TE }),
    // faixa na cor de destaque
    loft([grow(0.452, 0.0004), grow(0.457, 0.0046), grow(0.476, 0.0046), grow(0.481, 0.0004)], ac, { seg: 20, sub: 1, e: TE }),
    // gola e pescoço
    loft([[0.578, 0.1, 0.09, 0.004], [0.6, 0.094, 0.086, 0.005], [0.626, 0.07, 0.068, 0.008], [0.62, 0.056, 0.055, 0.006]], ac, { seg: 18, sub: 1 }),
    loft([[0.56, 0.056, 0.054, 0.004], [0.61, 0.05, 0.049, 0.002], [0.67, 0.049, 0.05, 0]], sk, { seg: 12, sub: 1 }),
    rb(0.056, 0.04, 0.018, 0.009, '#e8c25a', 0, 0.091, surf(0.091, 0) - 0.01)];
  // ombros: ligação arredondada entre o tronco e os braços
  for (const s of [-1, 1]) torso.push(ball(0.068, jk, s * 0.172, 0.492, 0.002, 1.12, 0.78, 1.06, false, 0, 0, s * -0.42));
  // alças da mochila
  for (const s of [-1, 1]) torso.push(ribbon(s * 0.098, 0.115, 0.566, 0.032, strapC, true, 0.009), ribbon(s * 0.098, 0.115, 0.566, 0.032, strapC, false, 0.009));
  if (hi) {
    torso.push(ribbon(0, 0.118, 0.575, 0.012, jd, true, 0.004), rb(0.012, 0.026, 0.008, 0.004, '#e8c25a', 0, 0.535, surf(0.535, 0) - 0.008));
    for (const s of [-1, 1]) {
      const x = s * 0.062;
      // bolso do peito com aba
      torso.push(rb(0.062, 0.058, 0.016, 0.0078, tone(jk, 0.86), x, 0.326, surf(0.326, x) - 0.002, 0, s * -0.36, 0), rb(0.066, 0.022, 0.02, 0.0098, ad, x, 0.362, surf(0.362, x) - 0.003, 0, s * -0.36, 0));
      // bolsinhos do cinto
      const px = s * 0.092;
      torso.push(rb(0.058, 0.072, 0.044, 0.02, gear2, px, 0.094, surf(0.094, px) - 0.016, 0, s * -0.3, 0), rb(0.062, 0.022, 0.048, 0.01, gear, px, 0.128, surf(0.128, px) - 0.016, 0, s * -0.3, 0));
    }
    // rádio preso na alça
    torso.push(rb(0.04, 0.072, 0.03, 0.013, '#23262d', 0.098, 0.42, surf(0.42, 0.1) - 0.02), ball(0.007, ac, 0.098, 0.438, surf(0.42, 0.1) - 0.036, 1, 1, 0.7, true),
      tube([[0.108, 0.45, surf(0.45, 0.11) - 0.02], [0.11, 0.5, surf(0.5, 0.11) - 0.018]], [0.0055, 0.004], '#23262d', { seg: 6, steps: 3 }));
  }
  torso.push(rb(0.05, 0.086, 0.07, 0.022, gear2, -0.146, 0.086, 0.008), rb(0.05, 0.086, 0.07, 0.022, gear2, 0.146, 0.086, 0.008), rb(0.12, 0.068, 0.044, 0.02, gear, 0, 0.09, 0.104));
  // mochila (índice 0 segue a roupa)
  const pm = B.main || ad, pt = B.trim || ac, ps = B.strap || jd;
  const roll = (len, r, color, x, y, z) => loft([[-len / 2, r * 0.93, r * 0.93], [-len / 2 + 0.014, r, r], [len / 2 - 0.014, r, r], [len / 2, r * 0.93, r * 0.93]], color, { seg: 16, sub: 1, cb: 'd', ct: 'd', dh: 0.3 }).applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2)).translate(x, y, z);
  const sides = (x, y, z, h) => { for (const s of [-1, 1]) torso.push(rb(0.072, h, 0.092, 0.034, ps, s * x, y, z)); };
  if (B.shape === 'big') {
    torso.push(rb(0.31, 0.43, 0.18, 0.084, pm, 0, 0.33, 0.21), rb(0.33, 0.115, 0.2, 0.055, pt, 0, 0.54, 0.21), rb(0.19, 0.14, 0.06, 0.029, tone(pm, 0.82), 0, 0.27, 0.3));
    sides(0.18, 0.27, 0.21, 0.2); torso.push(roll(0.33, 0.062, pt, 0, 0.07, 0.22));
  } else if (B.shape === 'round') {
    torso.push(ball(0.19, pm, 0, 0.33, 0.21, 1.02, 1.15, 0.72), torus(0.182, 0.016, pt, 0, 0.352, 0.21, Math.PI / 2, 0, 0, TAU, 1.07, 0.76, 1), ball(0.046, pt, 0, 0.45, 0.33, 1, 1, 0.6, true));
    sides(0.175, 0.28, 0.18, 0.17);
  } else if (B.shape === 'wings') {
    torso.push(rb(0.23, 0.31, 0.12, 0.058, pm, 0, 0.32, 0.17), ball(0.07, pt, 0, 0.34, 0.228, 0.9, 1, 0.35, true));
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) torso.push(ball(0.14 - i * 0.008, i % 2 ? pt : pm, s * (0.21 + i * 0.05), 0.55 - i * 0.082, 0.25, 1, 0.22, 0.09, true, 0, s * 0.25, s * (0.42 - i * 0.2)));
  } else {
    torso.push(rb(0.26, 0.33, 0.135, 0.065, pm, 0, 0.33, 0.185), rb(0.272, 0.1, 0.15, 0.048, pt, 0, 0.48, 0.185), rb(0.16, 0.12, 0.052, 0.025, tone(pm, 0.84), 0, 0.27, 0.256));
    sides(0.152, 0.28, 0.175, 0.16); torso.push(roll(0.27, 0.052, B.main ? pt : '#e2d9c0', 0, 0.132, 0.2));
  }

  // ---------------- quadril ----------------
  const pelvis = [loft([[-0.034, 0.124, 0.084], [-0.008, 0.148, 0.099], [0.02, 0.155, 0.103], [0.066, 0.142, 0.098], [0.096, 0.132, 0.092]], pn, { seg: 24, e: 0.88, cb: 'd', dh: 0.36 })];

  // ---------------- colete e capacete ----------------
  const VE = 0.8;
  const vest = [loft([grow(0.15, 0.004), grow(0.165, 0.018), grow(0.25, 0.022), grow(0.38, 0.021), grow(0.47, 0.017), grow(0.525, 0.014), grow(0.542, 0.003)], gear, { seg: 24, sub: 2, e: VE }),
    loft([grow(0.488, 0.019), grow(0.494, 0.024), grow(0.51, 0.022), grow(0.516, 0.014)], '#ff8a24', { seg: 24, sub: 1, e: VE }),
    rb(0.2, 0.165, 0.05, 0.024, '#535c69', 0, 0.372, surf(0.372, 0) - 0.03), rb(0.104, 0.05, 0.024, 0.011, ac, 0, 0.414, surf(0.414, 0) - 0.056)];
  for (const x of [-0.082, 0, 0.082]) vest.push(rb(0.07, 0.088, 0.048, 0.022, gear2, x, 0.226, surf(0.226, x) - 0.032, 0, x * -2.4, 0), rb(0.072, 0.026, 0.052, 0.012, gear, x, 0.264, surf(0.264, x) - 0.032, 0, x * -2.4, 0));
  for (const s of [-1, 1]) vest.push(tube([[s * 0.116, 0.5, surf(0.5, 0.116) - 0.02], [s * 0.128, 0.578, -0.055], [s * 0.132, 0.592, 0.01], [s * 0.128, 0.57, 0.07], [s * 0.116, 0.49, surf(0.49, 0.116, false) + 0.02]], [0.03, 0.034, 0.036, 0.034, 0.03], gear, { seg: 8, steps: 12, flat: 0.55 }));
  vest.push(rb(0.21, 0.21, 0.046, 0.022, gear2, 0, 0.38, surf(0.38, 0, false) + 0.022));

  const helmetColor = '#5a6b49';
  const hLine = hairline(0.05, 0.004, -0.02);
  const helmet = [shell(hLine, 1.3, helmetColor, { lift: 0.006, lip: 1.1 }),
    band(hairline(0.044, -0.002, -0.026), hairline(0.064, 0.018, -0.006), 1.34, '#36412f'),
    rb(0.052, 0.046, 0.034, 0.015, '#29312a', 0, 0.103, -0.14, -0.45, 0, 0), ball(0.012, ac, 0, 0.106, -0.158, 1, 1, 0.6, true),
    rb(0.028, 0.048, 0.084, 0.013, '#29312a', -0.135, 0.05, 0.012), rb(0.028, 0.048, 0.084, 0.013, '#29312a', 0.135, 0.05, 0.012)];
  for (const s of [-1, 1]) helmet.push(tube([[s * 0.118, 0.014, -0.02], [s * 0.094, -0.066, -0.05], [s * 0.03, -0.11, -0.082]], [0.007, 0.007], '#2c332a', { seg: 6, steps: 7, flat: 0.6 }));

  // ---------------- braços e mãos ----------------
  const uarm = [loft([[-0.3, 0.045, 0.047], [-0.22, 0.051, 0.054], [-0.13, 0.059, 0.062], [-0.065, 0.066, 0.067], [-0.022, 0.063, 0.065], [0.008, 0.052, 0.055]], jk, { seg: 16, sub: 2, cb: 'd', ct: 'd', dh: 0.62 }),
    loft([[-0.104, 0.0615, 0.064], [-0.098, 0.0655, 0.0675], [-0.074, 0.0675, 0.069], [-0.068, 0.0645, 0.066]], ac, { seg: 16, sub: 1 })];
  const farm = [loft([[-0.232, 0.033, 0.035], [-0.17, 0.042, 0.045], [-0.085, 0.051, 0.054], [-0.02, 0.048, 0.049], [0.004, 0.044, 0.045]], jk, { seg: 16, sub: 2, ct: 'd', dh: 0.9 }),
    ball(0.038, jd, 0, -0.016, 0.026, 0.9, 1.25, 0.5, true),
    // punho da manga e pulso
    loft([[-0.258, 0.034, 0.036], [-0.251, 0.041, 0.043], [-0.228, 0.042, 0.044], [-0.219, 0.036, 0.038]], ac, { seg: 16, sub: 1, cb: 'f' }),
    loft([[-0.292, 0.028, 0.026], [-0.252, 0.03, 0.031]], sk, { seg: 12, sub: 1 }),
    // palma com luva
    loft([[-0.346, 0.03, 0.017, -0.006], [-0.33, 0.035, 0.022, -0.004], [-0.3, 0.034, 0.025], [-0.276, 0.029, 0.027]], glove, { seg: 12, sub: 1, e: 0.85, cb: 'd', ct: 'd', dh: 0.5 }),
    // polegar
    tube([[0, -0.292, -0.016], [0, -0.314, -0.036], [0, -0.34, -0.038]], [0.015, 0.0135, 0.0095], sk, { seg: 8, steps: 5 })];
  if (hi) {
    for (const x of [-0.023, -0.0077, 0.0077, 0.023]) farm.push(tube([[x, -0.342, -0.006], [x, -0.368, -0.012], [x, -0.374, -0.029]], [0.0088, 0.0083, 0.0072], sk, { seg: 5, steps: 3 }));
    farm.push(loft([[-0.296, 0.033, 0.03], [-0.284, 0.034, 0.031]], gear2, { seg: 14, sub: 1 }));
  } else farm.push(rb(0.06, 0.036, 0.036, 0.016, sk, 0, -0.362, -0.012));

  // ---------------- pernas e botas ----------------
  const thigh = [loft([[-0.47, 0.061, 0.065], [-0.39, 0.069, 0.073], [-0.27, 0.082, 0.087], [-0.13, 0.092, 0.097], [-0.03, 0.094, 0.097], [0.012, 0.082, 0.087]], pn, { seg: 16, sub: 2, cb: 'd', ct: 'd', dh: 0.5 }),
    // bolsos laterais
    ball(0.058, pd, -0.08, -0.225, 0, 0.3, 1.05, 0.82, true), ball(0.058, pd, 0.08, -0.225, 0, 0.3, 1.05, 0.82, true)];
  if (hi) thigh.push(ball(0.05, ad, -0.084, -0.183, 0, 0.32, 0.3, 0.9, true), ball(0.05, ad, 0.084, -0.183, 0, 0.32, 0.3, 0.9, true));
  const shin = [loft([[-0.375, 0.047, 0.051], [-0.29, 0.056, 0.062, 0.006], [-0.17, 0.069, 0.075, 0.012], [-0.07, 0.065, 0.07, 0.004], [-0.004, 0.061, 0.065]], pn, { seg: 16, sub: 2, ct: 'd', dh: 0.9 }),
    // joelheira
    ball(0.055, gear2, 0, -0.024, -0.052, 0.95, 1.12, 0.52, true), ball(0.032, '#5d6778', 0, -0.018, -0.07, 0.9, 1.05, 0.45, true),
    loft([[-0.066, 0.066, 0.072, 0.003], [-0.058, 0.07, 0.076, 0.003], [-0.044, 0.069, 0.075, 0.003], [-0.038, 0.064, 0.07, 0.002]], gear, { seg: 16, sub: 1 }),
    // barra da calça sobre a bota
    loft([[-0.352, 0.052, 0.058], [-0.338, 0.064, 0.07], [-0.3, 0.064, 0.07, 0.004], [-0.284, 0.055, 0.061, 0.005]], pd, { seg: 16, sub: 1 })];
  // bota (origem no tornozelo; a sola fica a 9 cm abaixo). Perfis deitados: [distância para a frente, meia largura, meia altura, altura do centro]
  const lay = (rings, color, e) => loft(rings, color, { seg: 14, sub: 1, e, cb: 'd', ct: 'd', dh: 0.7 }).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
  const foot = [loft([[-0.05, 0.053, 0.06, 0.004], [0.0, 0.054, 0.059, 0.002], [0.038, 0.057, 0.062], [0.052, 0.055, 0.06]], boot, { seg: 14, sub: 1 }),
    lay([[-0.062, 0.047, 0.036, -0.044], [-0.02, 0.058, 0.046, -0.036], [0.04, 0.056, 0.038, -0.042], [0.096, 0.055, 0.029, -0.05], [0.142, 0.047, 0.024, -0.054]], boot, 0.82),
    lay([[-0.07, 0.049, 0.0135, -0.0765], [-0.03, 0.062, 0.0145, -0.0755], [0.06, 0.063, 0.0145, -0.0755], [0.15, 0.052, 0.0135, -0.0765]], sole, 0.72)];
  if (hi) {
    for (const [y, z] of [[0.001, -0.066], [-0.013, -0.088], [-0.024, -0.11]]) foot.push(tube([[-0.028, y - 0.006, z], [0, y + 0.004, z - 0.002], [0.028, y - 0.006, z]], [0.0048, 0.0048], ac, { seg: 5, steps: 3 }));
    foot.push(ball(0.04, tone(boot, 0.72), 0, -0.052, -0.14, 1.12, 0.58, 0.8, true));
  }

  const G = { head, torso, pelvis, vest, helmet, uarm, farm, thigh, shin, foot };
  for (const k in G) G[k] = shade(merge(G[k]));
  return G;
}
