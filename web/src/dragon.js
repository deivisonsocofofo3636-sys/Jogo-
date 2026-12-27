// Dragão de três cabeças: malha do arquivo enviado pelo jogador, com proporções ajustadas, asas refeitas,
// esqueleto (50 ossos) e animações calculadas no jogo (andar, correr, voar, morder, rugir, fogo, caudada, morrer).
// Coordenadas do modelo: frente = -Z, esquerda = -X, pés em y = 0.
import * as THREE from 'three';
import { DRAGON_MESH, DRAGON_PARTS } from './dragondata.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lift = (y) => (y < 10 ? y * 1.15 : y + 1.5); // pernas 15% mais longas e corpo mais alto
const L3 = (a) => V(a[0], lift(a[1]), a[2]);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const env = (t, a, b, c, d) => (t < a || t > d ? 0 : t < b ? ease((t - a) / (b - a)) : t > c ? ease((d - t) / (d - c)) : 1); // sobe a→b, fica, desce c→d

// ---------- esqueleto ----------
const NECKS = { C: [[0, 12.5, -4.5], [0, 18, -8.5], [0, 23.5, -10.5], [0, 29.3, -14], [0, 29, -20]], L: [[-2, 12, -5], [-4.4, 17, -9], [-6.5, 20, -10], [-8, 23.3, -14], [-8, 23, -20]] };
NECKS.R = NECKS.L.map((p) => [-p[0], p[1], p[2]]);
const HEADC = { C: [0, 29.3, -14.8], L: [-8, 23.3, -14.8], R: [8, 23.3, -14.8] };
const JAWJ = { C: [0, 28.3, -14.4], L: [-8, 22.3, -14.4], R: [8, 22.3, -14.4] };
const LEGS = { FL: [[-3, 10, -4], [-6.8, 5.4, -5.3], [-7, 1.2, -4.6], [-7, 0.5, -7]], BL: [[-3, 10, 4], [-6.8, 5.4, 2.7], [-7, 1.2, 3.4], [-7, 0.5, 1]] };
LEGS.FR = LEGS.FL.map((p) => [-p[0], p[1], p[2]]); LEGS.BR = LEGS.BL.map((p) => [-p[0], p[1], p[2]]);
const TAILS = { C: [[0, 11, 6], [0, 8, 17], [0, 5, 27], [0, 4, 37], [0, 10, 50]], L: [[-1.5, 11, 6], [-6, 8, 17], [-12, 5, 27], [-18, 7, 37], [-20, 8.5, 48]] };
TAILS.R = TAILS.L.map((p) => [-p[0], p[1], p[2]]);
const WING = { S: [-4, 14, -1.5], E: [-12.5, 23, -1], W: [-21, 29, 0], F1: [-38, 30, 6], F2: [-35, 17.5, 11.5], F3: [-23.5, 11.5, 12.5], A: [-4.2, 12, 8] };
for (const n of ['E', 'W', 'F1', 'F2', 'F3']) WING[n] = WING[n].map((v, i) => WING.S[i] + (v - WING.S[i]) * 1.24); // asas maiores
const BODY = [0, 11, 0];

const BONES = []; const BI = {};
function bone(name, parent, at) { BI[name] = BONES.length; BONES.push({ name, parent, at: L3(at) }); }
bone('body', null, BODY);
for (const k of ['C', 'L', 'R']) { const c = NECKS[k]; bone('n1' + k, 'body', c[0]); bone('n2' + k, 'n1' + k, c[1]); bone('n3' + k, 'n2' + k, c[2]); bone('h' + k, 'n3' + k, c[3]); bone('j' + k, 'h' + k, JAWJ[k]); }
for (const k of ['FL', 'FR', 'BL', 'BR']) { const c = LEGS[k]; bone(k + 't', 'body', c[0]); bone(k + 's', k + 't', c[1]); bone(k + 'f', k + 's', c[2]); }
for (const k of ['C', 'L', 'R']) { const c = TAILS[k]; bone('t1' + k, 'body', c[0]); for (let i = 2; i <= 4; i++) bone('t' + i + k, 't' + (i - 1) + k, c[i - 1]); }
for (const [k, s] of [['L', 1], ['R', -1]]) { const m = (p) => [p[0] * s, p[1], p[2]]; bone('wu' + k, 'body', m(WING.S)); bone('wf' + k, 'wu' + k, m(WING.E)); for (let i = 1; i <= 3; i++) bone('w' + i + k, 'wf' + k, m(WING.W)); }

// pesos de um ponto ao longo de uma cadeia de ossos (mistura suave nas juntas)
function chainW(names, joints, parent, p) {
  let best = 0, bt = 0, bd = 1e9; const ab = V(), ap = V();
  for (let k = 0; k < names.length; k++) { ab.subVectors(joints[k + 1], joints[k]); ap.subVectors(p, joints[k]); const t = clamp(ap.dot(ab) / ab.lengthSq(), 0, 1), d = ap.addScaledVector(ab, -t).lengthSq(); if (d < bd) { bd = d; best = k; bt = t; } }
  const i = BI[names[best]];
  if (bt < 0.3) { const a = 0.5 * (1 - bt / 0.3), prev = best > 0 ? BI[names[best - 1]] : BI[parent]; return [i, 1 - a, prev, a]; }
  if (bt > 0.7 && best < names.length - 1) { const a = 0.5 * (bt - 0.7) / 0.3; return [i, 1 - a, BI[names[best + 1]], a]; }
  return [i, 1, 0, 0];
}
const CHAIN = {};
for (const k of ['C', 'L', 'R']) {
  CHAIN['neck' + k] = [['n1' + k, 'n2' + k, 'n3' + k, 'h' + k], NECKS[k].map(L3), 'body'];
  CHAIN['tail' + k] = [['t1' + k, 't2' + k, 't3' + k, 't4' + k], TAILS[k].map(L3), 'body'];
}
for (const k of ['FL', 'FR', 'BL', 'BR']) CHAIN['leg' + k] = [[k + 't', k + 's', k + 'f'], LEGS[k].map(L3), 'body'];
function weightsFor(part, p) {
  if (part === 'body') return [0, 1, 0, 0];
  if (part.startsWith('head')) return [BI['h' + part.slice(4)], 1, 0, 0];
  if (part.startsWith('jaw')) return [BI['j' + part.slice(3)], 1, 0, 0];
  const c = CHAIN[part]; return chainW(c[0], c[1], c[2], p);
}

// ---------- montagem da geometria ----------
class Skin {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.si = []; this.sw = []; }
  vert(p, n, c, u, v, w) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(c[0], c[1], c[2]); this.uv.push(u, v); this.si.push(w[0], w[2], 0, 0); this.sw.push(w[1], w[3], 0, 0); }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('color', f(this.col, 3)); g.setAttribute('uv', f(this.uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', f(this.sw, 4)); return g;
  }
  // malha indexada (pontos + triângulos): normais suaves com quinas preservadas, textura projetada por face
  mesh(pts, idx, color, weight, crease = 0.55, flat = false) {
    const nt = idx.length / 3, fn = new Array(nt), touch = pts.map(() => []), a = V(), b = V();
    for (let t = 0; t < nt; t++) { const p0 = pts[idx[t * 3]]; a.subVectors(pts[idx[t * 3 + 1]], p0); b.subVectors(pts[idx[t * 3 + 2]], p0); fn[t] = V().crossVectors(a, b); for (let k = 0; k < 3; k++) touch[idx[t * 3 + k]].push(t); }
    const unit = fn.map((n) => n.clone().normalize()), W = typeof weight === 'function' ? pts.map(weight) : null, n = V(), c = [0, 0, 0];
    for (let t = 0; t < nt; t++) {
      const u = unit[t], ax = Math.abs(u.x), ay = Math.abs(u.y), az = Math.abs(u.z);
      for (let k = 0; k < 3; k++) {
        const q = idx[t * 3 + k], p = pts[q]; n.set(0, 0, 0); for (const o of touch[q]) if (unit[o].dot(u) > crease) n.add(fn[o]); n.normalize();
        color(c, p, n);
        const uu = ax > ay && ax > az ? p.z : p.x, vv = ay >= ax && ay > az ? p.z : p.y;
        this.vert(p, n, c, flat ? 0.1875 : uu / 9, flat ? 0.89 : vv / 9, W ? W[q] : weight); // chifres e garras lisos
      }
    }
  }
}

// divide cada triângulo em 4 puxando os pontos novos para a superfície curva (deixa o corpo arredondado)
function round(pts, idx, k = 0.7) {
  const nor = pts.map(() => V()), a = V(), b = V(), f = V();
  for (let t = 0; t < idx.length; t += 3) { a.subVectors(pts[idx[t + 1]], pts[idx[t]]); b.subVectors(pts[idx[t + 2]], pts[idx[t]]); f.crossVectors(a, b); nor[idx[t]].add(f); nor[idx[t + 1]].add(f); nor[idx[t + 2]].add(f); }
  for (const n of nor) n.normalize();
  const out = pts.slice(), seen = new Map(), mid = (i, j) => {
    const key = i < j ? i * 100000 + j : j * 100000 + i; let r = seen.get(key); if (r !== undefined) return r;
    const m = V().addVectors(pts[i], pts[j]).multiplyScalar(0.5), pa = m.clone().addScaledVector(nor[i], -V().subVectors(m, pts[i]).dot(nor[i])), pb = m.clone().addScaledVector(nor[j], -V().subVectors(m, pts[j]).dot(nor[j]));
    m.lerp(pa.add(pb).multiplyScalar(0.5), k); r = out.length; out.push(m); seen.set(key, r); return r;
  };
  const ni = [];
  for (let t = 0; t < idx.length; t += 3) { const x = idx[t], y = idx[t + 1], z = idx[t + 2], xy = mid(x, y), yz = mid(y, z), zx = mid(z, x); ni.push(x, xy, zx, xy, y, yz, zx, yz, z, xy, yz, zx); }
  return [out, ni];
}

// tubo afunilado por uma lista de pontos; raio 0 na ponta vira um cone
function tube(path, radii, sides = 6) {
  const pts = [], idx = [], up = V(0, 1, 0), t = V(), a = V(), b = V();
  path.forEach((p, i) => {
    t.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize(); a.crossVectors(t, Math.abs(t.y) > 0.95 ? V(1, 0, 0) : up).normalize(); b.crossVectors(t, a);
    for (let s = 0; s < sides; s++) { const an = (s / sides) * Math.PI * 2; pts.push(p.clone().addScaledVector(a, Math.cos(an) * radii[i]).addScaledVector(b, Math.sin(an) * radii[i])); }
  });
  for (let i = 0; i < path.length - 1; i++) for (let s = 0; s < sides; s++) { const p = i * sides + s, q = i * sides + (s + 1) % sides, r = p + sides, u = q + sides; idx.push(p, q, r, q, u, r); }
  const c0 = pts.length; pts.push(path[0].clone()); for (let s = 0; s < sides; s++) idx.push(c0, (s + 1) % sides, s);
  return [pts, idx];
}

const COL = { rocha: [0.035, 0.17, 0.13], dorso: [0.012, 0.055, 0.055], pele: [0.44, 0.27, 0.09], osso: [0.72, 0.62, 0.42], ponta: [0.16, 0.09, 0.05], olho: [1.0, 0.62, 0.06], asa: [0.2, 0.035, 0.27] };
const hash = (p) => { const s = Math.sin(p.x * 12.9898 + p.y * 78.233 + p.z * 37.719) * 43758.5453; return s - Math.floor(s); };
const paint = (base, under) => (c, p, n) => {
  const j = 0.88 + hash(p) * 0.24; let r = base[0], g = base[1], b = base[2];
  if (under) { // verde com dorso escuro e ventre amarelado
    const top = clamp((n.y - 0.25) / 0.7, 0, 1), bot = clamp((-n.y - n.z * 0.35 - 0.35) / 0.55, 0, 1);
    r += (COL.dorso[0] - r) * top; g += (COL.dorso[1] - g) * top; b += (COL.dorso[2] - b) * top;
    r += (under[0] - r) * bot * 0.75; g += (under[1] - g) * bot * 0.75; b += (under[2] - b) * bot * 0.75;
  }
  c[0] = r * j; c[1] = g * j; c[2] = b * j;
};

function decode() {
  const bin = (s) => { const t = atob(s), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a.buffer; };
  return { pos: new Int16Array(bin(DRAGON_MESH.pos)), idx: new Uint16Array(bin(DRAGON_MESH.idx)) };
}

// afasta um ponto do eixo de uma cadeia (engrossa pescoços, pernas e caudas)
function thicken(p, joints, k) {
  let bd = 1e9; const q = V(), ab = V(), ap = V(), c = V();
  for (let i = 0; i < joints.length - 1; i++) { ab.subVectors(joints[i + 1], joints[i]); ap.subVectors(p, joints[i]); const t = clamp(ap.dot(ab) / ab.lengthSq(), 0, 1); c.copy(joints[i]).addScaledVector(ab, t); const d = c.distanceToSquared(p); if (d < bd) { bd = d; q.copy(c); } }
  p.sub(q).multiplyScalar(k).add(q);
}

function buildHide(hide, eyes) {
  const { pos, idx } = decode(), Q = DRAGON_MESH.q, MATS = ['rocha', 'pele', 'osso', 'brilho'];
  const neckRad = {};
  for (const [mi, pi, v0, nv, i0, ni] of DRAGON_MESH.comps) {
    const mat = MATS[mi], part = DRAGON_PARTS[pi];
    let pts = []; for (let k = v0; k < v0 + nv; k++) pts.push(V(pos[k * 3] / Q, pos[k * 3 + 1] / Q, pos[k * 3 + 2] / Q));
    let ind = Array.from(idx.subarray(i0, i0 + ni));
    const cen = pts.reduce((a, p) => a.add(p), V()).divideScalar(pts.length);
    // proporções: cabeças maiores, pescoços, pernas e caudas mais grossos, peito mais largo
    if (part.startsWith('head') || part.startsWith('jaw')) { const h = V(...HEADC[part.slice(-1)]); for (const p of pts) p.sub(h).multiplyScalar(1.32).add(h); }
    else if (part.startsWith('neck')) { const j = NECKS[part.slice(4)].map((a) => V(...a)); for (const p of pts) thicken(p, j, mat === 'osso' ? 1.22 : 1.24); }
    else if (part.startsWith('tail')) { const j = TAILS[part.slice(4)].map((a) => V(...a)); for (const p of pts) thicken(p, j, mat === 'osso' ? 1.2 : 1.2); }
    else if (part.startsWith('leg')) { const k = part.slice(3); if (mat === 'pele') { const j = LEGS[k].map((a) => V(...a)); for (const p of pts) thicken(p, j, 1.3); } else { const f = V(LEGS[k][3][0], 0.3, LEGS[k][2][2] - 0.4); for (const p of pts) { p.sub(f).multiplyScalar(1.3).add(f); p.y = Math.max(0, p.y); } } }
    else for (const p of pts) { p.x *= 1.14; p.y = 10.9 + (p.y - 10.9) * 1.08; }
    for (const p of pts) p.y = lift(p.y);
    if (mat === 'brilho') { eyes.mesh(pts, ind, (c) => { c[0] = COL.olho[0]; c[1] = COL.olho[1]; c[2] = COL.olho[2]; }, weightsFor(part, cen), 0); continue; }
    if (mat !== 'osso') [pts, ind] = round(pts, ind);
    // pernas "pele" viram escamas verdes; a pele clara fica na barriga e nas mandíbulas
    const isLegSkin = part.startsWith('leg') && mat === 'pele';
    const color = mat === 'osso' ? paint(COL.osso) : mat === 'pele' && !isLegSkin ? paint(COL.pele) : paint(COL.rocha, COL.pele);
    const flex = (part.startsWith('neck') || part.startsWith('tail') || part.startsWith('leg')) && mat !== 'osso';
    hide.mesh(pts, ind, color, flex ? (p) => weightsFor(part, p) : weightsFor(part, V(cen.x, lift(cen.y), cen.z)), mat === 'osso' ? 0.7 : 0.35, mat === 'osso');
  }
}

// espinhos no lombo e nas caudas, sobrancelhas, lâminas nas pontas das caudas
function buildExtras(hide) {
  const bone_ = paint(COL.osso), spike = (base, dir, len, rad, w, col = bone_) => {
    const d = dir.clone().normalize(), path = [base.clone(), base.clone().addScaledVector(d, len * 0.55).add(V(0, 0, len * 0.08)), base.clone().addScaledVector(d, len).add(V(0, -len * 0.04, len * 0.3))];
    const [p, i] = tube(path, [rad, rad * 0.6, 0.02], 5); hide.mesh(p, i, col, w, 0.6, true);
  };
  for (let k = 0; k < 8; k++) { const z = -4.5 + k * 1.55, s = 1 - Math.abs(k - 3) * 0.09; spike(V(0, lift(15.3 - Math.max(0, Math.abs(z) - 3) * 0.28), z), V(0, 1, 0.45), 5.4 * s, 1.05 * s, [0, 1, 0, 0]); }
  for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) spike(V(sx * (4.6 + k * 0.1), lift(13.6), -3 + k * 2.3), V(sx * 0.8, 0.7, 0.35), 2.8, 0.75, [0, 1, 0, 0]);
  for (const k of ['C', 'L', 'R']) {
    const J = CHAIN['tail' + k][1];
    for (let s = 0; s < 3; s++) for (const t of [0.3, 0.72]) { const p = J[s].clone().lerp(J[s + 1], t), r = 2.7 - s * 0.6 - t * 0.45; p.y += r * 0.8; spike(p, V(0, 1, 0.7), 3.8 - s * 0.75, 0.7 - s * 0.1, chainW(...CHAIN['tail' + k], p)); }
    // ponta da cauda em lâmina de lança
    const tip = J[4].clone(), dir = V().subVectors(J[4], J[3]).normalize(), w = [BI['t4' + k], 1, 0, 0], sd = V().crossVectors(dir, V(0, 1, 0)).normalize(), up = V().crossVectors(sd, dir);
    const at = (d, x, y) => tip.clone().addScaledVector(dir, d).addScaledVector(sd, x).addScaledVector(up, y);
    hide.mesh([at(-1.2, 0, 0), at(1.2, 2.2, 0), at(2, 0, 0.8), at(1.2, -2.2, 0), at(2, 0, -0.8), at(8.5, 0, 0)], [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4], paint(COL.osso), w, 0.8, true);
    // crista e chifres extras em cada cabeça
    const h = V(...HEADC[k]), hw = [BI['h' + k], 1, 0, 0];
    for (const sx of [-1, 1]) { spike(V(h.x + sx * 1.5, lift(h.y + 1.6), h.z - 1.2), V(sx * 0.35, 0.55, 1), 4.6, 0.62, hw); spike(V(h.x + sx * 2.1, lift(h.y - 0.3), h.z + 0.4), V(sx * 0.9, 0.05, 0.8), 2.6, 0.42, hw); }
    spike(V(h.x, lift(h.y + 1.3), h.z - 3.4), V(0, 1, 0.3), 1.3, 0.35, hw);
    // presas inferiores presas na mandíbula
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) { const b = V(h.x + sx * 0.75, lift(h.y - 2.0), h.z - 3.2 - i * 1.25); const [p, ix] = tube([b, b.clone().add(V(0, 1.15, 0))], [0.24, 0.02], 4); hide.mesh(p, ix, paint(COL.osso), [BI['j' + k], 1, 0, 0], 0.6, true); }
  }
}

// placas da garganta e do peito (brilham quando o dragão prepara o fogo)
function buildThroat(throat) {
  const col = (c, p) => { const j = 0.85 + hash(p) * 0.3; c[0] = 0.55 * j; c[1] = 0.27 * j; c[2] = 0.05 * j; };
  for (const k of ['C', 'L', 'R']) {
    const J = CHAIN['neck' + k][1];
    for (let s = 0; s < 3; s++) for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4, p = J[s].clone().lerp(J[s + 1], t), dir = V().subVectors(J[s + 1], J[s]).normalize();
      const out = V(0, -0.55, -1).addScaledVector(dir, -V(0, -0.55, -1).dot(dir)).normalize(), side = V().crossVectors(dir, out).normalize(), r = (k === 'C' ? 2.3 : 2.05) - s * 0.2, w = (k === 'C' ? 1.55 : 1.3) - s * 0.14;
      p.addScaledVector(out, r);
      const [pts, ix] = tube([p.clone().addScaledVector(side, -w).addScaledVector(out, -0.6), p.clone().addScaledVector(out, 0.15), p.clone().addScaledVector(side, w).addScaledVector(out, -0.6)], [0.22, 0.62, 0.22], 5);
      throat.mesh(pts, ix, col, chainW(...CHAIN['neck' + k], p), 0.5);
    }
  }
  for (let i = 0; i < 6; i++) { const z = -5 + i * 2, y = lift(5.7 + Math.max(0, Math.abs(z) - 2) * 0.33); const [p, ix] = tube([V(-3, y + 0.8, z), V(0, y - 0.15, z), V(3, y + 0.8, z)], [0.3, 0.75, 0.3], 5); throat.mesh(p, ix, col, [0, 1, 0, 0], 0.5); }
}

// asas: braço com três dedos e membrana recortada
function buildWings(hide, wing) {
  for (const [k, s] of [['L', 1], ['R', -1]]) {
    const P = {}; for (const n in WING) P[n] = L3([WING[n][0] * s, WING[n][1], WING[n][2]]);
    const U = BI['wu' + k], F = BI['wf' + k], D = [BI['w1' + k], BI['w2' + k], BI['w3' + k]], col = paint(COL.rocha, COL.pele);
    const arm = (a, b, r0, r1, w) => { const [p, i] = tube([a, a.clone().lerp(b, 0.5), b], [r0, (r0 + r1) * 0.55, r1], 6); hide.mesh(p, i, col, w, 0.3); };
    const claw = (a, dir, len, w) => { const [p, i] = tube([a, a.clone().addScaledVector(dir, len * 0.6), a.clone().addScaledVector(dir, len).add(V(0, -len * 0.35, 0))], [0.45, 0.28, 0.02], 5); hide.mesh(p, i, paint(COL.osso), w, 0.6, true); };
    arm(P.S, P.E, 1.7, 1.1, (p) => (p.distanceTo(P.E) < 2 ? [U, 0.5, F, 0.5] : [U, 1, 0, 0])); arm(P.E, P.W, 1.15, 0.8, [F, 1, 0, 0]);
    [P.F1, P.F2, P.F3].forEach((tip, i) => { const m = P.W.clone().lerp(tip, 0.5).add(V(0, 0.9 - i * 0.2, 0)); arm(P.W, m, 0.75, 0.45, [D[i], 1, 0, 0]); arm(m, tip, 0.45, 0.16, [D[i], 1, 0, 0]); claw(tip, V().subVectors(tip, m).normalize(), 1.6, [D[i], 1, 0, 0]); });
    claw(P.W, V(-s * 0.3, 0.7, -0.75).normalize(), 3, [F, 1, 0, 0]);
    // membranas: grade entre duas bordas, com a borda de trás recortada
    const panel = (NV, NU, point, weight, uvx) => {
      const g = [], n = V(), a = V(), b = V();
      for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) g.push({ p: point(v / NV, u / NU), w: weight(v / NV, u / NU), v: v / NV, u: u / NU });
      const quad = (i, j, l) => { a.subVectors(g[j].p, g[i].p); b.subVectors(g[l].p, g[i].p); n.crossVectors(a, b).normalize(); if (s < 0) n.negate(); for (const q of [g[i], g[j], g[l]]) { const sh = 1.15 - q.u * 0.4 + (hash(q.p) - 0.5) * 0.15; wing.vert(q.p, n, [COL.asa[0] * sh, COL.asa[1] * sh, COL.asa[2] * sh], uvx + q.v * 0.5, q.u, q.w); } };
      for (let v = 0; v < NV; v++) for (let u = 0; u < NU; u++) { const i = v * (NU + 1) + u, j = i + NU + 1; quad(i, j, i + 1); quad(j, j + 1, i + 1); }
    };
    const fan = (t0, t1, d0, d1, uvx) => panel(6, 5, (v, u) => { const e = t0.clone().lerp(t1, v); e.lerp(P.W, Math.sin(Math.PI * v) * 0.24); return P.W.clone().lerp(e, u).add(V(0, -Math.sin(Math.PI * v) * u * 0.9, Math.sin(Math.PI * v) * u * 0.6)); }, (v) => [D[d0], 1 - v, D[d1], v], uvx);
    fan(P.F1, P.F2, 0, 1, 0); fan(P.F2, P.F3, 1, 2, 0.5);
    // membrana do braço até o corpo
    const lead = (v) => (v < 0.5 ? P.S.clone().lerp(P.E, v * 2) : P.E.clone().lerp(P.W, v * 2 - 1));
    const trail = (v) => P.A.clone().lerp(P.F3, v).lerp(P.E, Math.sin(Math.PI * v) * 0.16);
    panel(8, 4, (v, u) => lead(v).lerp(trail(v), u), (v, u) => {
      const top = v < 0.5 ? [U, 1 - Math.max(0, v - 0.3) * 2.5, F, Math.max(0, v - 0.3) * 2.5] : [F, 1, 0, 0];
      if (u < 0.5) return top;
      return v < 0.5 ? [0, 1 - v * 2, U, v * 2] : [D[2], (v - 0.5) * 2, U, 1 - (v - 0.5) * 2];
    }, 0.25);
  }
}

// ---------- texturas ----------
function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const scaleTex = () => canvasTex(256, (g, N) => {
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, N, N); const S = 32, R = 21;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const shade = []; for (let i = 0; i < 64; i++) shade.push(rnd());
  for (let row = -1; row <= 9; row++) for (let col = -1; col <= 8; col++) {
    const x = col * S + (row & 1 ? S / 2 : 0), y = row * S, k = shade[((row + 8) % 8) * 8 + ((col + 8) % 8)];
    const gr = g.createRadialGradient(x, y - 4, 2, x, y, R); const v = 222 + k * 33 | 0; gr.addColorStop(0, `rgb(${v},${v},${v})`); gr.addColorStop(0.75, `rgb(${v - 45},${v - 45},${v - 45})`); gr.addColorStop(1, '#5a5a5a');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x - S / 2, y - 10); g.quadraticCurveTo(x - S / 2, y + 14, x, y + R); g.quadraticCurveTo(x + S / 2, y + 14, x + S / 2, y - 10); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,30,30,.55)'; g.lineWidth = 1.6; g.stroke();
  }
});
const veinTex = () => canvasTex(256, (g, N) => {
  g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, N, N);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) { const v = 170 + rnd() * 85 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(rnd() * N, rnd() * N, 2 + rnd() * 7, 2 + rnd() * 7); }
  const vein = (x, y, a, w, len) => { for (let i = 0; i < len; i++) { const nx = x + Math.cos(a) * 9, ny = y + Math.sin(a) * 9; g.strokeStyle = 'rgba(255,235,255,.85)'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; a += (rnd() - 0.5) * 0.5; w *= 0.93; if (i % 6 === 5 && w > 1) vein(x, y, a + (rnd() < 0.5 ? 0.8 : -0.8), w * 0.65, len - i - 2); } };
  for (let i = 0; i < 6; i++) vein(20 + i * 44, 0, Math.PI / 2 + (rnd() - 0.5) * 0.4, 4, 26);
});

// ---------- dragão montado ----------
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v = V(), _h = V(), _k = V(), _t = V(), _u = V(), _p = V();
const LEG_KEYS = ['FL', 'FR', 'BL', 'BR'];
const WALK = { off: [0.25, 0.75, 0, 0.5], duty: 0.68, stride: 7.5, lift: 2.6 };
const RUN = { off: [0.55, 0.68, 0.0, 0.13], duty: 0.44, stride: 9.5, lift: 4.2 };

export class DragonModel {
  constructor() {
    this.root = new THREE.Group(); this.root.name = 'dragao';
    this.pose = new THREE.Group(); this.root.add(this.pose); // giro da caudada e queda na morte
    const bones = BONES.map(() => new THREE.Bone()); this.bones = bones; this.b = {};
    BONES.forEach((d, i) => { const o = bones[i]; this.b[d.name] = o; o.position.copy(d.at); if (d.parent) { o.position.sub(BONES[BI[d.parent]].at); bones[BI[d.parent]].add(o); } else this.pose.add(o); });
    const hide = new Skin(), eyes = new Skin(), throat = new Skin(), wing = new Skin();
    buildHide(hide, eyes); buildExtras(hide); buildThroat(throat); buildWings(hide, wing);
    const tex = scaleTex(), vein = veinTex(); this.textures = [tex, vein];
    this.mats = {
      hide: new THREE.MeshLambertMaterial({ vertexColors: true, map: tex }),
      wing: new THREE.MeshLambertMaterial({ vertexColors: true, map: vein, side: THREE.DoubleSide, emissive: 0x1a0524 }),
      eyes: new THREE.MeshBasicMaterial({ vertexColors: true }),
      throat: new THREE.MeshLambertMaterial({ vertexColors: true, map: tex, emissive: 0xff5a0a, emissiveIntensity: 0.12 }),
    };
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones); this.skeleton = skeleton; this.meshes = [];
    for (const [name, s] of [['hide', hide], ['wing', wing], ['eyes', eyes], ['throat', throat]]) {
      const m = new THREE.SkinnedMesh(s.geometry(), this.mats[name]); m.frustumCulled = false; m.castShadow = name === 'hide' || name === 'wing'; this.pose.add(m); m.updateMatrixWorld(true); m.bind(skeleton, m.matrixWorld); this.meshes.push(m);
    }
    this.leg = LEG_KEYS.map((k) => { const c = LEGS[k].map(L3); return { k, hip: c[0], knee: c[1], ankle: c[2], l1: c[0].distanceTo(c[1]), l2: c[1].distanceTo(c[2]), d1: V().subVectors(c[1], c[0]).normalize(), d2: V().subVectors(c[2], c[1]).normalize(), pole: V().subVectors(c[1], c[0].clone().lerp(c[2], 0.5)).normalize(), foot: V(), gy: 0 }; });
    this.phase = 0; this.t = 0; this.amp = 0; this.runK = 0; this.airK = 0; this.glow = 0;
  }

  // ponto de saída do fogo (boca) de uma cabeça, no mundo
  mouth(k, out) { return this.b['h' + k].localToWorld(out.set(0, -1.6, -7.2)); }
  // centro de uma cabeça, no mundo
  headPos(k, out) { return this.b['h' + k].localToWorld(out.set(0, 0, -2)); }

  // st: { speed (unidades do modelo/s), run 0..1, dirX, dirZ (direção do passo no corpo), turn, air 0..1, vy,
  //       act (nome), at (segundos da ação), fire 0..1, aimYaw, aimPitch, ground(x, z) -> altura, dead (segundos) }
  animate(dt, st) {
    this.t += dt; const t = this.t, b = this.b, k = Math.min(1, dt * 8);
    const moving = st.speed > 0.8 && !st.dead;
    this.amp += ((moving ? 1 : 0) - this.amp) * k; this.runK += ((st.run || 0) - this.runK) * Math.min(1, dt * 4); this.airK += ((st.air || 0) - this.airK) * Math.min(1, dt * 5);
    const R = this.runK, A = this.amp * (1 - this.airK), air = this.airK;
    const duty = WALK.duty + (RUN.duty - WALK.duty) * R, stride = WALK.stride + (RUN.stride - WALK.stride) * R, liftH = WALK.lift + (RUN.lift - WALK.lift) * R;
    const before = this.phase; if (moving && air < 0.5) this.phase = (this.phase + dt * clamp(st.speed * duty / stride, 0.3, 2.2)) % 1;
    const ph = this.phase * Math.PI * 2;

    const at = st.act ? st.at : 0, act = st.act;
    const roar = act === 'roar' ? env(at, 0, 0.5, 1.7, 2.3) : 0;
    const wind = act === 'bite' ? env(at, 0, 0.26, 0.3, 0.42) : 0, strike = act === 'bite' ? env(at, 0.28, 0.42, 0.55, 0.95) : 0;
    const swipe = act === 'tail' ? env(at, 0, 0.18, 0.85, 1.15) : 0;
    const crouch = act === 'jump' ? env(at, 0, 0.16, 0.18, 0.3) : act === 'land' ? env(at, 0, 0.08, 0.14, 0.55) : 0;
    const fire = st.fire || 0;
    const dead = st.dead ? ease(st.dead / 1.6) : 0;

    // corpo
    const bob = Math.sin(ph * 2) * (0.28 + R * 0.25) * A + Math.sin(t * 1.6) * 0.22 * (1 - A);
    b.body.position.set(0, BONES[0].at.y + bob - 0.5 * A - crouch * 3 + roar * 0.6 - fire * 0.5, -strike * 3 + wind * 1.5);
    const bp = Math.sin(ph + 0.6) * 0.11 * R * A + roar * 0.3 - strike * 0.1 + wind * 0.08 - crouch * 0.06 + air * clamp((st.vy || 0) * 0.008, -0.2, 0.25);
    const br = Math.sin(ph) * 0.045 * (1 - R) * A + clamp((st.turn || 0) * -0.05, -0.12, 0.12) * A;
    b.body.rotation.set(bp, Math.sin(ph) * 0.05 * A, br);

    // pescoços e cabeças
    const NK = ['C', 'L', 'R'];
    for (let i = 0; i < 3; i++) {
      const n = NK[i], side = n === 'L' ? 1 : n === 'R' ? -1 : 0, o = i * 2.1;
      const calm = (1 - fire) * (1 - roar) * (1 - strike);
      let p = (Math.sin(t * 1.1 + o) * 0.09 + Math.sin(ph * 2 + o) * 0.07 * A) * calm - 0.32 * R * A - bp * 0.6;
      let y = side * 0.26 * (1 - fire) * (1 - strike) + (Math.sin(t * 0.55 + o * 1.7) * 0.22 + Math.sin(t * 1.3 + o) * 0.05) * calm * (1 - A * 0.65) - clamp((st.turn || 0) * -0.14, -0.3, 0.3) * A;
      p += side ? -0.06 * calm : 0.1 * calm;
      let hp = Math.sin(t * 1.4 + o + 1) * 0.08 * calm + 0.2 * R * A, hy = Math.sin(t * 0.8 + o * 2.3) * 0.14 * calm, hr = Math.sin(t * 0.7 + o) * 0.07 * calm;
      // de vez em quando uma cabeça abre a boca e rosna
      const snarl = Math.max(0, Math.sin(t * 0.83 + o * 1.9) - 0.9) * 10 * calm;
      let jaw = 0.08 + Math.max(0, Math.sin(t * 2 + o)) * 0.05 + snarl * 0.3 + R * A * 0.12;
      // rugido: pescoços sobem e se abrem, bocas escancaradas
      p += roar * (n === 'C' ? 0.34 : 0.22); y += roar * side * 0.42; hp += roar * 0.35 + Math.sin(t * 38 + o) * 0.025 * roar; hr += Math.sin(t * 31 + o) * 0.06 * roar; jaw += roar * 0.85;
      // mordida: a cabeça do meio ataca primeiro, as laterais logo depois
      const s2 = act === 'bite' && side ? env(at, 0.4, 0.55, 0.62, 0.95) : 0, sk = n === 'C' ? strike : s2 * 0.75, wk = n === 'C' ? wind : wind * 0.5;
      p += wk * 0.4 - sk * 0.95; hp += -wk * 0.2 + sk * 0.6; jaw += wk * 0.7 + sk * (act === 'bite' && at < (n === 'C' ? 0.46 : 0.6) ? 0.8 : -0.05); y -= sk * side * 0.2;
      // fogo: as três cabeças miram no mesmo ponto
      if (fire > 0.01) { const ay = clamp(st.aimYaw || 0, -1.5, 1.5) - side * 0.06, ap = clamp(st.aimPitch || 0, -0.8, 0.8); p += fire * (ap * 0.45 - 0.42 - bp * 0.4); y += fire * ay * 0.66; hp += fire * (ap * 0.55 + 0.4); hy += fire * ay * 0.34; jaw += fire * (0.75 + Math.sin(t * 40 + o) * 0.04); }
      // caudada: cabeças abaixadas acompanhando o giro
      p -= swipe * 0.35; y += swipe * 0.3;
      // no ar e morrendo
      p -= air * 0.28; hp += air * 0.15;
      p = p * (1 - dead) - dead * (0.85 + i * 0.1); y = y * (1 - dead) + dead * side * 0.25; hp = hp * (1 - dead) + dead * 0.5; jaw = jaw * (1 - dead) + dead * 0.55;
      b['n1' + n].rotation.set(p * 0.42, y * 0.4, 0, 'YXZ'); b['n2' + n].rotation.set(p * 0.34, y * 0.33, 0, 'YXZ'); b['n3' + n].rotation.set(p * 0.24, y * 0.27, 0, 'YXZ');
      b['h' + n].rotation.set(hp - p * 0.45, hy, hr, 'YXZ'); b['j' + n].rotation.set(-clamp(jaw, 0, 1.05), 0, 0);
    }

    // caudas: onda que corre da base à ponta
    for (let i = 0; i < 3; i++) {
      const n = NK[i], side = n === 'L' ? 1 : n === 'R' ? -1 : 0, o = i * 1.9;
      for (let s = 1; s <= 4; s++) {
        const sw = Math.sin(t * (1.5 + R * 2) + o - s * 0.85) * (0.1 + s * 0.025) * (1 - swipe);
        const gait = Math.sin(ph - s * 0.8 + o * 0.4) * 0.09 * A;
        const curl = swipe * -0.2 - clamp((st.turn || 0) * 0.04, -0.12, 0.12) * A;
        let px = Math.sin(t * 1.15 + o - s * 0.7) * 0.045 + (s === 1 ? -0.1 * R * A - bp * 0.7 : 0) + Math.sin(ph * 2 - s) * 0.04 * A - roar * (s > 2 ? 0.16 : -0.06) + swipe * (s === 1 ? 0.12 : -0.06) - air * 0.08;
        let yy = sw + gait + curl - side * (roar * 0.05 - swipe * 0.02);
        px = px * (1 - dead) + dead * (s === 1 ? 0.25 : 0.02); yy *= 1 - dead * 0.7;
        b['t' + s + n].rotation.set(px, yy, 0, 'YXZ');
      }
    }

    // asas: recolhidas no chão, abertas no rugido e batendo no ar
    const flapW = t * (st.vy > 2 ? 9 : 5.2), flap = Math.sin(flapW) * air;
    const open = Math.max(roar, air, swipe * 0.55);
    for (const [n, s] of [['L', 1], ['R', -1]]) {
      const breathe = Math.sin(t * 1.6) * 0.05;
      let raise = -0.02 + breathe + Math.sin(ph * 2) * 0.05 * A + roar * 0.3 + flap * 0.65 + wind * 0.15 - fire * 0.35 + dead * (s > 0 ? 0.45 : -1.4); // morto: a asa de cima cai sobre o corpo
      // no chão as asas ficam meio dobradas, erguidas sobre as costas; morto, elas caem soltas
      const q = 1 - open, W = [0.85 * (1 - dead), 0.65 - 0.41 * dead, -0.2 + 0.54 * dead, -1.15 + 1.05 * dead, 0.95 - 0.65 * dead];
      raise += W[0] * q;
      let sweep = W[1] * q - roar * 0.12 + R * A * 0.12 + fire * 0.3; // cuspindo fogo, baixa as asas e mostra as cabeças
      const elbow = W[2] * q - flap * 0.1, er = W[3] * q + Math.sin(flapW - 0.8) * 0.35 * air, fold = W[4] * q + dead * 0.15;
      b['wu' + n].rotation.set(0, sweep * s, -raise * s, 'ZYX'); b['wf' + n].rotation.set(0, elbow * s, -er * s, 'ZYX');
      const fr = Math.sin(flapW - 1.5) * 0.22 * air;
      b['w1' + n].rotation.set(0, fold * 0.8 * s, -fr * s, 'ZYX'); b['w2' + n].rotation.set(0, fold * 0.35 * s, -fr * 0.7 * s, 'ZYX'); b['w3' + n].rotation.set(0, -fold * 0.15 * s, -fr * 0.45 * s, 'ZYX');
    }

    // pernas: passada com o pé preso ao chão (cinemática inversa)
    const bq = b.body.quaternion, steps = [];
    const dx = st.dirX || 0, dz = st.dirZ == null ? -1 : st.dirZ;
    for (let i = 0; i < 4; i++) {
      const L = this.leg[i], off = WALK.off[i] + (RUN.off[i] - WALK.off[i]) * R;
      const f = (this.phase + 1 - off) % 1, f0 = (before + 1 - off) % 1;
      let along = 0, up = 0;
      if (f < duty) along = stride * (0.5 - f / duty); else { const u = (f - duty) / (1 - duty); along = stride * (-0.5 + ease(u)); up = Math.sin(Math.PI * u) * liftH; }
      if (A > 0.6 && f0 >= duty && f < duty) steps.push(i);
      const tgt = L.foot.copy(L.ankle); tgt.x += dx * along * A; tgt.z += dz * along * A; up *= A;
      // parado: patas abertas no rugido, bate a pata no chão
      tgt.z += roar * (i < 2 ? -1.2 : 1.2); up += swipe * 1.4;
      const gy = st.ground ? clamp(st.ground(tgt.x, tgt.z), -5, 5) : 0; L.gy += (gy - L.gy) * Math.min(1, dt * 12);
      tgt.y += up + L.gy;
      if (air > 0.01) { _v.copy(L.ankle); _v.y += i < 2 ? 4.2 : 2.6; _v.z += i < 2 ? -1.8 : 3.2; _v.x *= 0.82; tgt.lerp(_v, air); }
      // quadril no mundo do modelo, levando em conta o giro do corpo
      _h.copy(L.hip).sub(BONES[0].at).applyQuaternion(bq).add(b.body.position);
      _u.subVectors(tgt, _h); const D = clamp(_u.length(), Math.abs(L.l1 - L.l2) + 0.05, L.l1 + L.l2 - 0.02); _u.normalize();
      _p.copy(L.pole).addScaledVector(_u, -L.pole.dot(_u)).normalize();
      const c = clamp((L.l1 * L.l1 + D * D - L.l2 * L.l2) / (2 * L.l1 * D), -1, 1), sn = Math.sqrt(1 - c * c);
      _k.copy(_h).addScaledVector(_u, c * L.l1).addScaledVector(_p, sn * L.l1);
      _t.copy(_h).addScaledVector(_u, D);
      _q.setFromUnitVectors(L.d1, _v.subVectors(_k, _h).normalize());
      b[L.k + 't'].quaternion.copy(_q2.copy(bq).invert().multiply(_q));
      _q2.setFromUnitVectors(L.d2, _v.subVectors(_t, _k).normalize());
      b[L.k + 's'].quaternion.copy(_q3.copy(_q).invert().multiply(_q2));
      _q.setFromEuler(_e.set((up > 0.1 ? -up * 0.14 : 0) - air * 0.5, 0, 0));
      b[L.k + 'f'].quaternion.copy(_q2.invert().multiply(_q));
      if (dead > 0) { _q.setFromEuler(_e.set(i < 2 ? 0.9 : -0.9, 0, (i % 2 ? 1 : -1) * 0.3)); b[L.k + 't'].quaternion.slerp(_q, dead); b[L.k + 's'].quaternion.slerp(_q.identity(), dead); b[L.k + 'f'].quaternion.slerp(_q, dead); }
    }

    // corpo inteiro: giro da caudada e tombo na morte
    const spin = act === 'tail' ? ease((at - 0.18) / 0.72) * Math.PI * 2 : 0;
    this.pose.rotation.set(0, spin, dead * 1.25, 'YXZ'); this.pose.position.set(0, -dead * 1.2, 0);
    if (dead > 0) { b.body.position.y -= dead * 5; this.pose.position.x = dead * 9; }

    this.glow += (Math.max(fire, roar * 0.8, wind) - this.glow) * Math.min(1, dt * 7);
    this.mats.throat.emissiveIntensity = (0.12 + Math.sin(t * 2.2) * 0.06 + this.glow * (1.1 + Math.sin(t * 24) * 0.15)) * (1 - dead);
    this.mats.eyes.color.setScalar(1 - dead * 0.9);
    return steps; // patas que acabaram de tocar o chão
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    for (const t of this.textures) t.dispose();
    this.skeleton.dispose(); this.root.removeFromParent();
  }
}
