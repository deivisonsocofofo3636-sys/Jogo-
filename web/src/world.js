// Mundo do jogo: junta terreno, assentamentos, estradas, vegetação, colisão, minimapa e pontos de loot.
import * as THREE from 'three';
import { MAP } from './config.js';
import { Terrain, SETTLEMENTS, forestDensity } from './terrain.js';
import { Colliders } from './colliders.js';
import { buildSettlement } from './settlements.js';
import { buildVegetation } from './vegetation.js';
import { Grass, windTrees, waveWater, GU } from './gfx.js';
import { buildProps } from './props.js';
import { textures, labelTexture } from './textures.js';
import { mulberry32, clamp, smoothstep } from './util.js';

const LINKS = [['centro', 'alvorada'], ['centro', 'porto'], ['centro', 'monte'], ['centro', 'torre'], ['centro', 'lago'], ['alvorada', 'cinzas'], ['monte', 'campo'], ['porto', 'campo'], ['porto', 'lago'], ['torre', 'pedreira'], ['cinzas', 'pedreira']];
const nextFrame = () => new Promise((res) => requestAnimationFrame(() => res()));

class RoadHash { // pontos de estrada para teste de proximidade
  constructor() { this.m = new Map(); }
  add(x, z) { const k = Math.floor(x / 24) + ',' + Math.floor(z / 24); (this.m.get(k) || this.m.set(k, []).get(k)).push(x, z); }
  near(x, z, d) {
    const cx = Math.floor(x / 24), cz = Math.floor(z / 24);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = this.m.get(cx + i + ',' + (cz + j)); if (!a) continue; for (let k = 0; k < a.length; k += 2) if ((a[k] - x) ** 2 + (a[k + 1] - z) ** 2 < d * d) return true; }
    return false;
  }
}

export class World {
  constructor(scene) { this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); }

  async build(progress = () => {}) {
    const T = textures();
    progress(0.05, 'Gerando terreno'); await nextFrame();
    this.terrain = new Terrain(); this.col = new Colliders(this.terrain);
    this.terrain.buildMeshes(this.group);
    progress(0.25, 'Construindo cidades'); await nextFrame();
    this.settlements = SETTLEMENTS.map((s, i) => buildSettlement(s, this.col, 900 + i * 17));
    const lm = (map) => new THREE.MeshLambertMaterial({ vertexColors: true, map }), facMats = T.facades.map(lm), plMat = lm(T.plain), tileMat = lm(T.roofTile), metalMat = lm(T.roofMetal);
    this.buildings = [];
    for (const st of this.settlements) {
      st.Fs.forEach((L, i) => { if (L.n) this.group.add(L.mesh(facMats[i])); });
      if (st.R.n) this.group.add(st.R.mesh(tileMat)); if (st.M.n) this.group.add(st.M.mesh(metalMat)); this.group.add(st.P.mesh(plMat));
      for (const b of st.buildings) { b.settle = st.def; this.buildings.push(b); }
      st.Fs = st.P = st.R = st.M = null;
    }
    progress(0.5, 'Traçando estradas'); await nextFrame();
    this.roadHash = new RoadHash(); this.roads = [];
    for (const st of this.settlements) for (const rd of st.roads) this.roads.push({ ...rd });
    this.linkRoads();
    this.buildRoadMeshes();
    progress(0.65, 'Plantando florestas'); await nextFrame();
    this.veg = buildVegetation(this.group, this.terrain, this.col, this.roadHash, 777);
    windTrees(this.veg.meshes); waveWater(this.terrain.water); this.grass = new Grass(this.group, this);
    progress(0.82, 'Posicionando loot e veículos'); await nextFrame();
    this.group.add(buildProps(this, plMat));
    this.makeLootPoints(); this.makeVehicleSpots();
    this.labels = new THREE.Group();
    for (const s of SETTLEMENTS) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(s.name.toUpperCase()), transparent: true, depthWrite: false, fog: false }));
      sp.position.set(s.x, s.gy + 95, s.z); sp.scale.set(150, 28, 1); this.labels.add(sp);
    }
    this.group.add(this.labels);
    progress(0.92, 'Desenhando o mapa'); await nextFrame();
    this.bakeMap();
    progress(1, 'Pronto');
  }

  linkRoads() {
    const byId = Object.fromEntries(SETTLEMENTS.map((s) => [s.id, s]));
    for (const [a, b] of LINKS) {
      const A = byId[a], B = byId[b], dx = B.x - A.x, dz = B.z - A.z, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, pts = [];
      const amp = 20 + (L % 31), ph = L * 0.01;
      for (let t = A.r * 0.75; t < L - B.r * 0.75; t += 14) {
        const f = t / L, off = Math.sin(f * Math.PI * 3 + ph) * amp * Math.sin(f * Math.PI);
        pts.push([A.x + (dx / L) * t + nx * off, A.z + (dz / L) * t + nz * off]);
      }
      this.roads.push({ pts, w: 7, group: 'c', link: [a, b] });
    }
    for (const rd of this.roads) {
      for (let i = 0; i < rd.pts.length - 1; i++) {
        const [x0, z0] = rd.pts[i], [x1, z1] = rd.pts[i + 1], n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 8);
        for (let k = 0; k <= n; k++) this.roadHash.add(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n);
      }
    }
  }

  buildRoadMeshes() {
    const T = textures(), groups = { h: -1, v: -2, c: -3 }, T0 = this.terrain;
    for (const g of Object.keys(groups)) {
      const pos = [], uv = [], idx = [], nor = []; let n = 0;
      for (const rd of this.roads) {
        if (rd.group !== g) continue;
        // reamostra a polilinha a cada ~6 m
        const pts = [];
        for (let i = 0; i < rd.pts.length - 1; i++) {
          const [x0, z0] = rd.pts[i], [x1, z1] = rd.pts[i + 1], len = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.ceil(len / 6));
          for (let j = 0; j < k; j++) pts.push([x0 + ((x1 - x0) * j) / k, z0 + ((z1 - z0) * j) / k]);
        }
        pts.push(rd.pts[rd.pts.length - 1]);
        let dist = 0, base = n;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
          let dx = q[0] - o[0], dz = q[1] - o[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
          if (i > 0) dist += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
          for (const s of [-1, 1]) {
            const x = p[0] - dz * s * rd.w / 2, z = p[1] + dx * s * rd.w / 2;
            pos.push(x, T0.getHeight(x, z) + 0.12, z); nor.push(0, 1, 0); uv.push(s < 0 ? 0 : 1, dist / 16);
          }
          n += 2;
          if (i > 0) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        }
      }
      if (!pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(n > 65000 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: T.road, polygonOffset: true, polygonOffsetFactor: groups[g], polygonOffsetUnits: groups[g] }));
      m.receiveShadow = true; this.group.add(m);
    }
  }

  makeLootPoints() {
    const r = mulberry32(31337); this.lootPoints = [];
    const tier = { city: 0.62, port: 0.55, town: 0.35, village: 0.2 };
    for (const st of this.settlements) for (const p of st.loot) this.lootPoints.push({ x: p.x, z: p.z, bld: p.bld, tier: tier[st.def.type] + (p.bld ? 0.1 : -0.1) });
    for (let i = 0; i < 70; i++) {
      const x = (r() - 0.5) * 1500, z = (r() - 0.5) * 1500, h = this.terrain.getHeight(x, z);
      if (h < 3 || this.terrain.slope(x, z) > 0.5 || this.col.blocked(x, z, 0.8, h, 1.5)) continue;
      this.lootPoints.push({ x, z, bld: null, tier: 0.12 });
    }
  }

  makeVehicleSpots() {
    const r = mulberry32(4242); this.vehicleSpots = [];
    const cand = this.roads.filter((rd) => rd.group === 'c' || rd.group === 'h');
    for (let tries = 0; tries < 200 && this.vehicleSpots.length < 18; tries++) {
      const rd = cand[Math.floor(r() * cand.length)], i = Math.floor(r() * (rd.pts.length - 1)), a = rd.pts[i], b = rd.pts[i + 1], t = r();
      const x = a[0] + (b[0] - a[0]) * t + 3.2, z = a[1] + (b[1] - a[1]) * t, h = this.terrain.getHeight(x, z);
      if (h < 1.5 || this.col.blocked(x, z, 2.6, h, 2) || this.vehicleSpots.some((v) => Math.hypot(v.x - x, v.z - z) < 90)) continue;
      this.vehicleSpots.push({ x, z, yaw: Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])), kind: (() => { const q = r(); return q < 0.4 ? 'jeep' : q < 0.7 ? 'buggy' : 'moto'; })() });
    }
  }

  bakeMap() {
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), img = g.createImageData(S, S), T = this.terrain, k = MAP.size / S;
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const x = (px + 0.5) * k - MAP.half, z = (py + 0.5) * k - MAP.half, h = T.getHeight(x, z);
      let r, gg, b;
      if (h < -0.1) { const d = clamp(-h / 8, 0, 1); r = 52 - d * 22; gg = 120 - d * 40; b = 150 - d * 30; }
      else if (h < 2) { r = 214; gg = 196; b = 140; }
      else {
        const f = forestDensity(x, z), sh = clamp(1 + (T.getHeight(x - 6, z - 6) - T.getHeight(x + 6, z + 6)) * 0.035, 0.6, 1.4);
        r = 112 - f * 55; gg = 150 - f * 48; b = 74 - f * 30;
        if (h > 50) { const t = smoothstep(50, 100, h); r += (150 - r) * t; gg += (146 - gg) * t; b += (138 - b) * t; }
        if (h > 105) { r = gg = b = 236; }
        r *= sh; gg *= sh; b *= sh;
      }
      const i = (py * S + px) * 4; img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const w2m = (v) => ((v + MAP.half) / MAP.size) * S;
    for (const st of this.settlements) { g.fillStyle = 'rgba(120,120,116,0.55)'; g.beginPath(); g.arc(w2m(st.def.x), w2m(st.def.z), (st.def.r / MAP.size) * S, 0, 6.3); g.fill(); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const rd of this.roads) { g.strokeStyle = rd.group === 'c' ? 'rgba(236,222,170,0.95)' : 'rgba(225,220,205,0.9)'; g.lineWidth = Math.max(1.2, (rd.w / MAP.size) * S * 1.3); g.beginPath(); rd.pts.forEach((p, i) => (i ? g.lineTo(w2m(p[0]), w2m(p[1])) : g.moveTo(w2m(p[0]), w2m(p[1])))); g.stroke(); }
    for (const b of this.buildings) { g.fillStyle = '#4b4b4a'; g.fillRect(w2m(b.x0), w2m(b.z0), Math.max(1.5, ((b.x1 - b.x0) / MAP.size) * S), Math.max(1.5, ((b.z1 - b.z0) / MAP.size) * S)); }
    this.mapCanvas = c;
  }

  // altura do terreno e utilidades de movimento
  height(x, z) { return this.terrain.getHeight(x, z); }
  isWater(x, z) { return this.terrain.getHeight(x, z) < -0.4; }
  setQuality(q) { this.veg.setDensity(q.trees, q.rocks); this.grass.setLevel(q.detail || 0); GU.uWind.value = q.detail ? 1 : 0; GU.uWave.value = q.detail ? 1 : 0; }

  // posição de terra firme mais próxima na direção do centro da ilha
  nearestLand(x, z) {
    const d = Math.hypot(x, z) || 1, ux = -x / d, uz = -z / d; let px = x, pz = z;
    for (let i = 0; i < 140 && this.terrain.getHeight(px, pz) < 1.2; i++) { px += ux * 8; pz += uz * 8; }
    return [px, pz];
  }
}
