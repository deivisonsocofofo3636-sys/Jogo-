// Mundo do jogo: junta terreno, assentamentos, estradas, vegetação, colisão, minimapa e pontos de loot.
import * as THREE from 'three';
import { MAP } from './config.js';
import { Terrain, SETTLEMENTS, forestDensity } from './terrain.js';
import { Colliders } from './colliders.js';
import { buildSettlement } from './settlements.js';
import { buildVegetation } from './vegetation.js';
import { Grass, windTrees, waveWater, GU } from './gfx.js';
import { buildProps } from './props.js';
import { Chunks, cull } from './chunks.js';
import { gateLink, navStep, indexBuildings, locate } from './nav.js';
import { textures, labelTexture } from './textures.js';
import { mulberry32, clamp, smoothstep } from './util.js';

const LINKS = [['centro', 'alvorada'], ['centro', 'porto'], ['centro', 'monte'], ['centro', 'torre'], ['centro', 'lago'], ['alvorada', 'cinzas'], ['monte', 'campo'], ['porto', 'campo'], ['porto', 'lago'], ['torre', 'pedreira'], ['cinzas', 'pedreira']];
const gk = (i, j) => (i + 4096) * 8192 + j + 4096; // chave numérica da grade (não cria texto a cada consulta)
const nextFrame = () => new Promise((res) => requestAnimationFrame(() => res()));

class RoadHash { // pontos de estrada para teste de proximidade
  constructor() { this.m = new Map(); this.e = new Map(); }
  addEdge(x, z, half) { const k = gk(Math.floor(x / 12), Math.floor(z / 12)); (this.e.get(k) || this.e.set(k, []).get(k)).push(x, z, half); }
  on(x, z, pad) { // está em cima de alguma estrada?
    const cx = Math.floor(x / 12), cz = Math.floor(z / 12);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = this.e.get(gk(cx + i, cz + j)); if (!a) continue; for (let k = 0; k < a.length; k += 3) if ((a[k] - x) ** 2 + (a[k + 1] - z) ** 2 < (a[k + 2] + pad) ** 2 + 1) return true; }
    return false;
  }
  add(x, z) { const k = gk(Math.floor(x / 24), Math.floor(z / 24)); (this.m.get(k) || this.m.set(k, []).get(k)).push(x, z); }
  near(x, z, d) {
    const cx = Math.floor(x / 24), cz = Math.floor(z / 24);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = this.m.get(gk(cx + i, cz + j)); if (!a) continue; for (let k = 0; k < a.length; k += 2) if ((a[k] - x) ** 2 + (a[k + 1] - z) ** 2 < d * d) return true; }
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
    const G = { inner: new Chunks(32, true), detail: new Chunks(64), trees: [] };
    this.settlements = SETTLEMENTS.map((s, i) => buildSettlement(s, this.col, 900 + i * 17, G));
    const lm = (map) => new THREE.MeshLambertMaterial({ vertexColors: true, map }), facMats = T.facades.map(lm), plMat = lm(T.plain), tileMat = lm(T.roofTile), metalMat = lm(T.roofMetal);
    // interiores sem cálculo de luz (cor já sombreada na geometria): muito mais leve em celular simples
    this.intMat = new THREE.MeshBasicMaterial({ vertexColors: true }); this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.buildings = []; this.shells = []; this.town = []; this.lots = []; this.noGrass = []; this.streets = [];
    const keep = (mesh) => { this.group.add(mesh); const b = mesh.geometry.boundingSphere, c = b.center.clone().multiply(mesh.scale).add(mesh.position); this.town.push({ mesh, x: c.x, z: c.z, r: b.radius * mesh.scale.x }); }; // some junto quando fica toda dentro da neblina
    for (const st of this.settlements) {
      st.Fs.forEach((L, i) => { if (L.n) keep(L.mesh(facMats[i])); });
      if (st.R.n) keep(st.R.mesh(tileMat)); if (st.M.n) keep(st.M.mesh(metalMat)); keep(st.P.mesh(plMat));
      if (st.shell.n) { const mesh = st.shell.mesh(this.intMat, false, true); this.group.add(mesh); this.shells.push({ mesh, x: st.def.x, z: st.def.z, r: st.def.r }); }
      if (st.glow.n) { const g = st.glow.mesh(this.glowMat, false, true); this.group.add(g); this.town.push({ mesh: g, x: st.def.x, z: st.def.z, r: st.def.r + 20 }); }
      for (const b of st.buildings) { b.settle = st.def; this.buildings.push(b); }
      this.lots.push(...st.lots); this.noGrass.push(...st.noGrass); this.streets.push(...st.streets);
      st.Fs = st.P = st.R = st.M = st.shell = st.glow = null;
    }
    this.innerCells = G.inner.build(this.intMat, this.group, false, true);
    this.detailCells = G.detail.build(plMat, this.group, true, false);
    this.bIndex = indexBuildings(this.buildings);
    this.lowDetail = false;
    const main = SETTLEMENTS.find((q) => q.id === 'centro') || SETTLEMENTS[0];
    this.trainSpot = { x: main.x, z: main.z + 22 }; // eixo livre da praça central
    progress(0.5, 'Traçando estradas'); await nextFrame();
    this.roadHash = new RoadHash(); this.roads = [];
    for (const st of this.settlements) for (const rd of st.roads) this.roads.push({ ...rd });
    this.linkRoads();
    this.buildRoadMeshes();
    progress(0.65, 'Plantando florestas'); await nextFrame();
    this.veg = buildVegetation(this.group, this.terrain, this.col, this.roadHash, 777, G.trees);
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
    const byId = Object.fromEntries(this.settlements.map((s) => [s.def.id, s]));
    // as estradas entre localidades saem do fim de uma rua (portal) e chegam no fim de outra, sem cortar quadras
    for (const [a, b] of LINKS) this.roads.push({ pts: gateLink(byId[a], byId[b]), w: 7, group: 'c', link: [a, b] });
    for (const rd of this.roads) {
      for (let i = 0; i < rd.pts.length - 1; i++) {
        const [x0, z0] = rd.pts[i], [x1, z1] = rd.pts[i + 1], len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / 8)), m = Math.max(1, Math.ceil(len / 2.5));
        for (let k = 0; k <= n; k++) this.roadHash.add(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n);
        for (let k = 0; k <= m; k++) this.roadHash.addEdge(x0 + ((x1 - x0) * k) / m, z0 + ((z1 - z0) * k) / m, rd.w / 2);
      }
    }
  }

  buildRoadMeshes() {
    const T = textures(), groups = { c: -1, h: -2, v: -3, d: -2 }, T0 = this.terrain;
    for (const g of Object.keys(groups)) {
      const pos = [], uv = [], idx = [], nor = []; let n = 0;
      for (const rd of this.roads) {
        if ((rd.dirt ? 'd' : rd.group) !== g) continue;
        // reamostra a polilinha a cada ~6 m
        const pts = [], lift = rd.lift != null ? rd.lift + (rd.dirt && rd.group === 'v' ? 0.004 : 0) : 0.12;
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
            pos.push(x, T0.getHeight(x, z) + lift, z); nor.push(0, 1, 0); uv.push(s < 0 ? 0 : 1, dist / 16);
          }
          n += 2;
          if (i > 0) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        }
      }
      if (!pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(n > 65000 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); geo.computeBoundingSphere();
      const par = g === 'd' ? { color: '#b08d60' } : { map: T.road };
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ ...par, polygonOffset: true, polygonOffsetFactor: g === 'c' ? -1 : 0, polygonOffsetUnits: groups[g] * 2 }));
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
    for (let tries = 0; tries < 400 && this.vehicleSpots.length < 18; tries++) {
      const rd = cand[Math.floor(r() * cand.length)], i = Math.floor(r() * (rd.pts.length - 1)), a = rd.pts[i], b = rd.pts[i + 1], t = r();
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      // encostado na beira da pista, do lado direito
      const off = Math.max(1.2, rd.w / 2 - 1.3), x = a[0] + (b[0] - a[0]) * t - dz * off, z = a[1] + (b[1] - a[1]) * t + dx * off, h = this.terrain.getHeight(x, z);
      if (h < 1.5 || this.col.blocked(x, z, 2.2, h, 2) || locate(this.bIndex, x, z) || this.vehicleSpots.some((v) => Math.hypot(v.x - x, v.z - z) < 90)) continue;
      this.vehicleSpots.push({ x, z, yaw: Math.atan2(-dx, -dz), kind: (() => { const q = r(); return q < 0.4 ? 'jeep' : q < 0.7 ? 'buggy' : 'moto'; })() });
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
    g.fillStyle = 'rgba(196,204,150,0.6)'; for (const q of this.lots) g.fillRect(w2m(q.x0) + 0.3, w2m(q.z0) + 0.3, ((q.x1 - q.x0) / MAP.size) * S - 0.6, ((q.z1 - q.z0) / MAP.size) * S - 0.6);
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const rd of this.roads) { g.strokeStyle = rd.group === 'c' ? 'rgba(236,222,170,0.95)' : 'rgba(225,220,205,0.9)'; g.lineWidth = Math.max(1.2, (rd.w / MAP.size) * S * 1.3); g.beginPath(); rd.pts.forEach((p, i) => (i ? g.lineTo(w2m(p[0]), w2m(p[1])) : g.moveTo(w2m(p[0]), w2m(p[1])))); g.stroke(); }
    for (const b of this.buildings) { g.fillStyle = '#4b4b4a'; g.fillRect(w2m(b.x0), w2m(b.z0), Math.max(1.5, ((b.x1 - b.x0) / MAP.size) * S), Math.max(1.5, ((b.z1 - b.z0) / MAP.size) * S)); }
    this.mapCanvas = c;
  }

  // altura do terreno e utilidades de movimento
  height(x, z) { return this.terrain.getHeight(x, z); }
  isWater(x, z) { return this.terrain.getHeight(x, z) < -0.4; }
  setQuality(q) { this.lowDetail = !q.detail; this.veg.setDensity(q.trees, q.rocks); this.grass.setLevel(q.detail || 0); GU.uWind.value = q.detail ? 1 : 0; GU.uWave.value = q.detail ? 1 : 0; }

  // liga só o que está perto da câmera (móveis, muros, jardins e postes); de noite as casas ficam com luz quente
  update(x, z, night = 0, far = 1e9, y = 0, zoom = 1, vegFar = far) {
    const low = this.lowDetail;
    this.terrain.lod(x, y, z, (low ? 170 : 240) * zoom);
    // além do fim da neblina tudo tem a cor do horizonte: não precisa desenhar
    for (const t of this.town) t.mesh.visible = Math.hypot(x - t.x, z - t.z) - t.r < far;
    cull(this.innerCells, x, z, low ? 30 : 46); cull(this.detailCells, x, z, low ? 90 : 160);
    for (const s of this.shells) s.mesh.visible = Math.hypot(x - s.x, z - s.z) < s.r + (low ? 50 : 120);
    for (const m of this.veg.meshes) { const s = m.boundingSphere, d = Math.hypot(x - s.center.x, z - s.center.z) - s.radius; m.visible = d < (m.userData.fixed ? (low ? 170 : 320) * zoom : vegFar); }
    this.intMat.color.setRGB(1 - night * 0.22, 1 - night * 0.34, 1 - night * 0.52); this.glowMat.color.setScalar(0.62 + night * 0.38);
  }

  // em qual construção (e cômodo) está o ponto
  indoor(x, z) { return locate(this.bIndex, x, z); }
  // próximo ponto a seguir para ir de `from` até `to`: usa as portas e desvia das casas
  nav(from, to) { return navStep(this.bIndex, from, to); }

  // posição de terra firme mais próxima na direção do centro da ilha
  nearestLand(x, z) {
    const d = Math.hypot(x, z) || 1, ux = -x / d, uz = -z / d; let px = x, pz = z;
    for (let i = 0; i < 140 && this.terrain.getHeight(px, pz) < 1.2; i++) { px += ux * 8; pz += uz * 8; }
    return [px, pz];
  }
}
