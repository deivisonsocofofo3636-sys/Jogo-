// Terreno: heightfield (ilha com montanhas, lagos e platôs para as cidades) + malha em chunks.
import * as THREE from 'three';
import { MAP } from './config.js';
import { makeNoise, fbm, smoothstep, lerp, clamp } from './util.js';
import { textures } from './textures.js';

export const SETTLEMENTS = [
  { id: 'centro',   name: 'Centro Velho',    type: 'city',    x: -60,  z: 40,   r: 175 },
  { id: 'porto',    name: 'Porto Ferrugem',  type: 'port',    x: 500,  z: 330,  r: 110 },
  { id: 'alvorada', name: 'Vila Alvorada',   type: 'town',    x: -430, z: 270,  r: 105 },
  { id: 'monte',    name: 'Monte Alto',      type: 'town',    x: 300,  z: -330, r: 95 },
  { id: 'pedreira', name: 'Pedreira',        type: 'port',    x: -380, z: -380, r: 95 },
  { id: 'lago',     name: 'Lago Sereno',     type: 'village', x: 200,  z: 520,  r: 70 },
  { id: 'cinzas',   name: 'Cinzas',          type: 'village', x: -640, z: -60,  r: 70 },
  { id: 'campo',    name: 'Campo Verde',     type: 'village', x: 640,  z: -80,  r: 70 },
  { id: 'torre',    name: 'Torre Norte',     type: 'town',    x: -110, z: -560, r: 85 },
];
export const MOUNTAINS = [{ x: 520, z: -520, r: 230, h: 150 }, { x: -330, z: -640, r: 200, h: 115 }, { x: -700, z: 400, r: 150, h: 65 }];
export const LAKES = [{ x: -250, z: 420, r: 55 }, { x: 140, z: -130, r: 40 }];

const noiseA = makeNoise(1337), noiseB = makeNoise(4242), noiseC = makeNoise(777);

export function forestDensity(x, z) {
  return smoothstep(-0.02, 0.32, fbm(noiseC, x * 0.0042 + 21, z * 0.0042 + 9, 3));
}

function rawHeight(x, z) {
  const d = Math.hypot(x, z) / 1000;
  const dd = d + fbm(noiseA, x * 0.0021 + 7, z * 0.0021 + 3, 3) * 0.16;
  const land = 1 - smoothstep(0.72, 0.9, dd);
  let base = 6 + 10 * fbm(noiseA, x * 0.0035, z * 0.0035, 4) + 3 * fbm(noiseB, x * 0.012 + 50, z * 0.012, 2);
  let m = 0;
  for (const mt of MOUNTAINS) {
    const dist = Math.hypot(x - mt.x, z - mt.z), t = 1 - smoothstep(0, mt.r, dist);
    if (t > 0) m += mt.h * t * t * (0.75 + 0.5 * Math.abs(fbm(noiseB, x * 0.01 + 5, z * 0.01 + 5, 3)) * 1.6);
  }
  let h = land * (base + m) + (1 - land) * -9;
  for (const lk of LAKES) {
    const t = 1 - smoothstep(lk.r * 0.55, lk.r * 1.25, Math.hypot(x - lk.x, z - lk.z));
    h = lerp(h, Math.min(h, -3.5), t);
  }
  return h;
}

// Índices de um bloco de terreno (per x per quadrados). Grupos de 4x4 (ou 2x2) quadrados quase planos (erro de altura <= he e de
// cor <= ce) viram um só; a borda é costurada com os vizinhos para não abrir frestas.
function gridIndex(pos, col, per, sizes, he, ce) {
  const n = per + 1, V = (i, j) => j * n + i, Y = (i, j) => pos[V(i, j) * 3 + 1], size = new Uint8Array(per * per).fill(1);
  const flat = (i0, j0, q) => {
    const k = [V(i0, j0), V(i0 + q, j0), V(i0, j0 + q), V(i0 + q, j0 + q)]; let deep = true, errH = 0, errC = 0;
    for (let v = 0; v <= q; v++) for (let u = 0; u <= q; u++) {
      const fu = u / q, fv = v / q, h = Y(i0 + u, j0 + v), o = V(i0 + u, j0 + v) * 3;
      if (h > -1.2) deep = false;
      // altura do grupo simplificado neste ponto (mesma diagonal da malha)
      const hc = fu + fv <= 1 ? Y(i0, j0) + (Y(i0 + q, j0) - Y(i0, j0)) * fu + (Y(i0, j0 + q) - Y(i0, j0)) * fv : Y(i0 + q, j0 + q) + (Y(i0, j0 + q) - Y(i0 + q, j0 + q)) * (1 - fu) + (Y(i0 + q, j0) - Y(i0 + q, j0 + q)) * (1 - fv);
      errH = Math.max(errH, Math.abs(h - hc));
      for (let c = 0; c < 3; c++) { const cc = (col[k[0] * 3 + c] * (1 - fu) + col[k[1] * 3 + c] * fu) * (1 - fv) + (col[k[2] * 3 + c] * (1 - fu) + col[k[3] * 3 + c] * fu) * fv; errC = Math.max(errC, Math.abs(col[o + c] - cc)); }
    }
    return deep ? errH <= Math.max(he, 0.6) : errH <= he && errC <= ce; // no fundo do mar (sob a água) pode simplificar mais
  };
  for (const q of sizes) for (let j = 0; j < per; j += q) for (let i = 0; i < per; i += q) {
    if (size[j * per + i] > 1 || !flat(i, j, q)) continue;
    for (let v = 0; v < q; v++) for (let u = 0; u < q; u++) size[(j + v) * per + i + u] = q;
  }
  const at = (i, j) => (i < 0 || j < 0 || i >= per || j >= per ? 1 : size[j * per + i]); // borda do bloco: sempre completa
  const out = [], done = new Uint8Array(per * per);
  for (let j = 0; j < per; j++) for (let i = 0; i < per; i++) {
    if (done[j * per + i]) continue;
    const q = size[j * per + i];
    for (let v = 0; v < q; v++) for (let u = 0; u < q; u++) done[(j + v) * per + i + u] = 1;
    // contorno do grupo, com os vértices extras que os vizinhos menores usam
    const ring = [];
    const side = (vertex, neighbor) => { for (let t = 0; t < q;) { ring.push(vertex(t)); t += Math.min(q - t, neighbor(t)); } };
    side((t) => V(i, j + t), (t) => at(i - 1, j + t));
    side((t) => V(i + t, j + q), (t) => at(i + t, j + q));
    side((t) => V(i + q, j + q - t), (t) => at(i + q, j + q - 1 - t));
    side((t) => V(i + q - t, j), (t) => at(i + q - 1 - t, j - 1));
    if (ring.length === 4) { out.push(ring[0], ring[1], ring[3], ring[3], ring[1], ring[2]); continue; }
    const c = V(i + q / 2, j + q / 2);
    for (let t = 0; t < ring.length; t++) out.push(c, ring[t], ring[(t + 1) % ring.length]);
  }
  return new Uint16Array(out);
}

export class Terrain {
  constructor() {
    this.N = MAP.seg; this.cell = MAP.size / MAP.seg; this.half = MAP.half;
    this.H = new Float32Array((this.N + 1) * (this.N + 1));
    // altura de platô de cada assentamento
    for (const s of SETTLEMENTS) { s.gy = Math.max(4, Math.min(24, rawHeight(s.x, s.z))); }
    for (let j = 0; j <= this.N; j++) for (let i = 0; i <= this.N; i++) {
      const x = i * this.cell - this.half, z = j * this.cell - this.half;
      let h = rawHeight(x, z);
      for (const s of SETTLEMENTS) {
        const w = 1 - smoothstep(s.r * 1.0, s.r * 1.5, Math.hypot(x - s.x, z - s.z));
        if (w > 0) h = lerp(h, s.gy, w);
      }
      this.H[j * (this.N + 1) + i] = h;
    }
  }

  h(i, j) { const N = this.N; return this.H[clamp(j, 0, N) * (N + 1) + clamp(i, 0, N)]; }

  // Interpolação por triângulo — idêntica à malha desenhada.
  getHeight(x, z) {
    const N = this.N, gx = (x + this.half) / this.cell, gz = (z + this.half) / this.cell;
    if (gx < 0 || gz < 0 || gx >= N || gz >= N) return -9;
    const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, W = N + 1, H = this.H;
    const h00 = H[j * W + i], h10 = H[j * W + i + 1], h01 = H[(j + 1) * W + i], h11 = H[(j + 1) * W + i + 1];
    return fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }

  normal(x, z, out) {
    const e = this.cell * 0.5;
    const dx = this.getHeight(x + e, z) - this.getHeight(x - e, z), dz = this.getHeight(x, z + e) - this.getHeight(x, z - e);
    return out.set(-dx, 2 * e, -dz).normalize();
  }

  slope(x, z) {
    const e = 2;
    return Math.hypot(this.getHeight(x + e, z) - this.getHeight(x - e, z), this.getHeight(x, z + e) - this.getHeight(x, z - e)) / (2 * e);
  }

  // troca cada bloco de terreno entre a malha de perto e a de longe conforme a distância da câmera
  lod(x, y, z, range) {
    for (let i = 0; i < this.meshes.length; i++) {
      const m = this.meshes[i], b = m.geometry.boundingBox;
      const dx = Math.max(b.min.x - x, 0, x - b.max.x), dy = Math.max(y - b.max.y, 0), dz = Math.max(b.min.z - z, 0, z - b.max.z), near = dx * dx + dy * dy + dz * dz < range * range;
      m.visible = near; this.farMeshes[i].visible = !near;
    }
  }

  // Malhas em 4x4 chunks com cor por vértice (relevo, inclinação, floresta, concreto das cidades).
  buildMeshes(scene) {
    const T = textures(), N = this.N, W = N + 1, CH = 4, per = N / CH;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: T.ground });
    const C = (h) => new THREE.Color(h);
    const sand = C('#f2d98e'), wet = C('#c9ae72'), g1 = C('#48b02c'), g2 = C('#74c238'), forest = C('#2a8a30'), dirt = C('#b0824a'), rock = C('#a39d92'), rock2 = C('#7a7468'), snow = C('#f4f9fc'), conc = C('#c9c0ae'), town = C('#b4c874'), port = C('#d2c19a'), sea = C('#1d8fb8');
    const tmp = new THREE.Color(), grp = [];
    const normal = new THREE.Vector3();
    this.meshes = []; this.farMeshes = [];
    for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CH; cx++) {
      const n = per + 1, pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const gi = cx * per + i, gj = cy * per + j, x = gi * this.cell - this.half, z = gj * this.cell - this.half, h = this.H[gj * W + gi], k = j * n + i;
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z; uv[k * 2] = x / 22; uv[k * 2 + 1] = z / 22;
        const hx = this.h(gi + 1, gj) - this.h(gi - 1, gj), hz = this.h(gi, gj + 1) - this.h(gi, gj - 1);
        normal.set(-hx, 2 * this.cell, -hz).normalize(); nor[k * 3] = normal.x; nor[k * 3 + 1] = normal.y; nor[k * 3 + 2] = normal.z;
        const sl = Math.hypot(hx, hz) / (2 * this.cell), nz = noiseB(x * 0.05, z * 0.05) * 0.5 + 0.5, nz2 = noiseA(x * 0.013 + 9, z * 0.013) * 0.5 + 0.5;
        if (h < -0.2) tmp.copy(sea).lerp(sand, smoothstep(-8, -0.2, h) * 0.6);
        else if (h < 1.6) tmp.copy(wet).lerp(sand, smoothstep(0, 1.6, h));
        else {
          tmp.copy(g1).lerp(g2, nz2);
          if (h < 4.2) tmp.lerp(sand, 1 - smoothstep(1.6, 4.2, h));
          tmp.lerp(forest, forestDensity(x, z) * 0.85);
          tmp.lerp(dirt, smoothstep(0.55, 0.85, nz) * 0.35);
          tmp.lerp(rock, smoothstep(0.55, 0.95, sl));
          if (h > 48) tmp.lerp(rock, smoothstep(48, 75, h));
          if (h > 95) tmp.lerp(snow, smoothstep(95, 118, h) * (1 - smoothstep(0.9, 1.4, sl) * 0.7));
          if (sl > 1.1) tmp.lerp(rock2, 0.5);
        }
        for (const s of SETTLEMENTS) {
          const dd = Math.hypot(x - s.x, z - s.z), w = 1 - smoothstep(s.r * 0.85, s.r * 1.2, dd);
          if (w > 0) tmp.lerp(s.type === 'village' ? dirt : s.type === 'town' ? town : s.type === 'city' ? conc : port, w * (s.type === 'village' ? 0.5 : s.type === 'town' ? 0.55 : 0.85));
        }
        const v = 0.9 + nz * 0.2; col[k * 3] = tmp.r * v; col[k * 3 + 1] = tmp.g * v; col[k * 3 + 2] = tmp.b * v;
      }
      const g = new THREE.BufferGeometry();
      // normal em 8 bits e cor em 16 bits: mesma aparência com bem menos memória
      const n8 = new Int8Array(n * n * 4); for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) n8[i * 4 + c] = Math.round(nor[i * 3 + c] * 127);
      const c16 = new Uint16Array(n * n * 3); for (let i = 0; i < c16.length; i++) c16[i] = Math.min(1, col[i]) * 65535 + 0.5;
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n8, 4, true));
      g.setAttribute('color', new THREE.BufferAttribute(c16, 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      // malha de perto: só junta trechos realmente planos e de cor igual; malha de longe: tolera 25 cm (o fundo do mar mais)
      g.setIndex(new THREE.BufferAttribute(gridIndex(pos, col, per, [4, 2], 0.04, 0.035), 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const far = new THREE.BufferGeometry(); for (const k in g.attributes) far.setAttribute(k, g.attributes[k]); // mesmos vértices, menos triângulos
      far.setIndex(new THREE.BufferAttribute(gridIndex(pos, col, per, [4, 2], 0.25, 9), 1));
      far.boundingSphere = g.boundingSphere; far.boundingBox = g.boundingBox;
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); this.meshes.push(m);
      const fm = new THREE.Mesh(far, mat); fm.receiveShadow = true; fm.visible = false; scene.add(fm); this.farMeshes.push(fm);
    }
    // água
    const wm = new THREE.MeshPhongMaterial({ color: 0x14a3dc, transparent: true, opacity: 0.88, shininess: 110, specular: 0xbbe0ff, depthWrite: false });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000), wm); water.rotation.x = -Math.PI / 2; water.position.y = -0.05; water.renderOrder = 1;
    scene.add(water); this.water = water;
  }
}
