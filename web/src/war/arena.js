// Guerra do Dragão: desenha a base aérea no meio do oceano (pistas, hangares, torres, porta-aviões,
// caças, mar com ondas gigantes e raios). Oferece a mesma interface do mundo da ilha, para que jogador,
// bots, tiros, veículos e HUD funcionem aqui sem mudar.
import * as THREE from 'three';
import { box, cyl, sph, part, merge, vcMat, paint } from '../geo.js';
import { Colliders } from '../colliders.js';
import { buildPlane } from '../vehicles3d.js';
import { MAP } from '../config.js';
import { WAR, PLATFORM, CARRIER, BRIDGES, RUNWAY, ISLAND, HANGARS, TOWERS, HQ, BLOCKS, TURRETS, JEEPS, arenaTerrain, arenaBoxes, surfaceAt } from './layout.js';

const D = WAR.DECK, CD = WAR.CDECK;
const rnd = (a) => (Math.random() - 0.5) * a;
const BLOCK_COLORS = ['#b5452f', '#2f6f8f', '#5c7a3a', '#c99a2e', '#7d735f'];

// prisma vertical a partir de um contorno [x, z]
function prism(pts, y0, y1, color) {
  const s = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
  let g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
  if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); g.clearGroups(); return paint(g, color);
}

// caça a jato (frente = -Z, 16 m)
export function jetParts(body = '#8d96a1', gear = false) {
  const dark = '#2b3038', out = [
    part(new THREE.CylinderGeometry(1.05, 0.9, 10.4, 10), body, 0, 0, 0.6, Math.PI / 2, 0, 0, 1.25, 1, 0.85),
    part(new THREE.CylinderGeometry(0.05, 1.05, 4.2, 10), body, 0, 0, -6.7, Math.PI / 2, 0, 0, 1.25, 1, 0.85),
    sph(0.75, '#1d3a55', 0, 0.78, -3.4, 0.85, 0.75, 2.4),
    box(2.9, 0.5, 6.5, body, 0, -0.35, 1.6),
    cyl(0.55, 0.7, 1.2, 10, dark, -0.75, -0.05, 6.3, Math.PI / 2, 0, 0), cyl(0.55, 0.7, 1.2, 10, dark, 0.75, -0.05, 6.3, Math.PI / 2, 0, 0),
  ];
  for (const s of [-1, 1]) {
    out.push(prism([[s * 1.0, -1.8], [s * 6.6, 3.0], [s * 6.6, 4.3], [s * 1.0, 4.2]], -0.18, 0.04, body));
    out.push(prism([[s * 0.9, 3.9], [s * 3.6, 6.4], [s * 3.6, 7.2], [s * 0.9, 6.6]], -0.12, 0.06, body));
    out.push(box(0.16, 2.7, 2.0, '#6d7580', s * 1.45, 1.55, 5.2, 0.42, 0, s * -0.32));
    out.push(cyl(0.17, 0.17, 3.2, 6, '#e8edf2', s * 3.9, -0.45, 2.2, Math.PI / 2, 0, 0), box(0.14, 0.3, 0.5, '#c8362b', s * 3.9, -0.45, 3.6));
  }
  if (gear) for (const [x, z] of [[0, -4.5], [-1.4, 2.4], [1.4, 2.4]]) out.push(box(0.18, 1.2, 0.18, dark, x, -1.05, z), cyl(0.45, 0.45, 0.35, 10, '#15171a', x, -1.6, z, 0, 0, Math.PI / 2));
  return out;
}
export const JET_Y = 2.05; // altura do caça parado (até o trem de pouso tocar o chão)

const SEA_VERT = `
uniform float uT; varying vec3 vW; varying vec3 vN; varying float vH;
#include <fog_pars_vertex>
// três ondas somadas; a inclinação é calculada junto, para o mar ficar liso (sem facetas)
void add(vec2 p, vec2 k, float w, float amp, inout float h, inout vec2 g){ float a = dot(p, k) + uT * w; h += sin(a) * amp; g += k * cos(a) * amp; }
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  float fade = 1.0 - smoothstep(700.0, 1500.0, length(w.xz));
  float h = 0.0; vec2 g = vec2(0.0);
  add(w.xz, vec2(0.047, 0.022), 1.15, 3.1, h, g); add(w.xz, vec2(-0.027, 0.055), 1.5, 2.2, h, g); add(w.xz, vec2(0.115, -0.072), 2.3, 0.9, h, g);
  h *= fade; g *= fade; w.y += h; vH = h; vW = w.xyz; vN = vec3(-g.x, 1.0, -g.y);
  vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const SEA_FRAG = `
uniform vec3 uDeep, uSky, uSunDir, uSunCol; uniform float uT, uFlash; varying vec3 vW; varying vec3 vN; varying float vH;
#include <fog_pars_fragment>
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  float dist = length(cameraPosition - vW);
  // marolas pequenas, só perto da câmera
  vec2 q = vW.xz * 0.16 + vec2(uT * 0.55, -uT * 0.4);
  float n0 = noise(q), rip = 0.5 * (1.0 - smoothstep(120.0, 520.0, dist));
  vec3 n = normalize(vN + vec3(noise(q + vec2(0.7, 0.0)) - n0, 0.0, noise(q + vec2(0.0, 0.7)) - n0) * rip);
  vec3 v = normalize(cameraPosition - vW);
  float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
  vec3 c = mix(uDeep, uSky, clamp(0.12 + fres * 0.75, 0.0, 1.0));
  c *= 0.75 + 0.5 * max(dot(n, uSunDir), 0.0);
  c += uSunCol * pow(max(dot(reflect(-v, n), uSunDir), 0.0), 40.0) * 0.5;
  // espuma nas cristas, em manchas irregulares
  float patchy = noise(vW.xz * 0.07 + uT * 0.25) * 0.65 + noise(vW.xz * 0.31 - uT * 0.5) * 0.35;
  float foam = smoothstep(2.4, 5.6, vH) * smoothstep(0.45, 0.75, patchy) * (1.0 - smoothstep(500.0, 1100.0, dist));
  c = mix(c, vec3(0.62, 0.72, 0.78), foam * 0.8);
  c += vec3(0.35, 0.45, 0.65) * uFlash * (0.35 + fres);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// mar em anéis: fino perto da base, largo no horizonte
function seaGeometry(seg, step) {
  const radii = [0]; let r = 0, s = step;
  while (r < WAR.SEA_R) { r += s; radii.push(r); if (r > 640) s *= 1.22; }
  const pos = new Float32Array(radii.length * seg * 3), idx = [];
  radii.forEach((rad, i) => { for (let j = 0; j < seg; j++) { const a = (j / seg) * Math.PI * 2 + (i % 2) * (Math.PI / seg), k = (i * seg + j) * 3; pos[k] = Math.cos(a) * rad; pos[k + 1] = 0; pos[k + 2] = Math.sin(a) * rad; } });
  for (let i = 0; i < radii.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + ((j + 1) % seg), c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

const BOLTS = 4, BSEG = 11;

export class Arena {
  constructor(scene, low = false) {
    this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); this.low = low; this.lowDetail = low;
    this.terrain = arenaTerrain; this.col = new Colliders(arenaTerrain);
    for (const b of arenaBoxes()) this.col.addBox(b[0], b[1], b[2], b[3], b[4], b[5]);
    this.settlements = []; this.buildings = []; this.lootPoints = []; this.vehicleSpots = JEEPS.map((j) => ({ ...j, kind: 'jeep' }));
    this.labels = new THREE.Group(); this.grass = { update() {} }; this.radars = []; this.flash = 0; this.t = 0; this.nextBolt = 2.5; this.bolts = []; this.onThunder = null;
    this.buildDeck(); this.buildStructures(); this.buildCarrier(); this.buildAircraft(); this.buildSea(); this.buildBolts(); this.bakeMap();
  }

  // ---------- interface de mundo ----------
  height(x, z) { return surfaceAt(x, z); }
  isWater(x, z) { return surfaceAt(x, z) < 0; }
  indoor() { return null; }
  nav(from, to) { return to; }
  update() {}
  // ponto firme mais perto (para quem cair no mar)
  nearestLand(x, z) {
    const near = (R, pad) => [Math.max(R.x0 + pad, Math.min(R.x1 - pad, x)), Math.max(R.z0 + pad, Math.min(R.z1 - pad, z))];
    const a = near(PLATFORM, 8), b = near(CARRIER, 6), da = Math.hypot(a[0] - x, a[1] - z), db = Math.hypot(b[0] - x, b[1] - z), p = da <= db ? a : b;
    const q = { x: p[0], z: p[1] }; this.col.resolve(q, 0.6, surfaceAt(q.x, q.z), 1.8); return [q.x, q.z];
  }

  mesh(list, mat = vcMat(), receive = true) { const m = new THREE.Mesh(merge(list), mat); m.receiveShadow = receive; this.group.add(m); return m; }

  // ---------- plataforma, pista e guarda-corpos ----------
  buildDeck() {
    const P = PLATFORM, w = P.x1 - P.x0, d = P.z1 - P.z0, cx = (P.x0 + P.x1) / 2, cz = (P.z0 + P.z1) / 2, deck = [], under = [];
    // laje em placas de duas cores (dá escala ao chão)
    const TX = 12, TZ = 6, tw = w / TX, td = d / TZ;
    for (let i = 0; i < TX; i++) for (let j = 0; j < TZ; j++) deck.push(box(tw, 2, td, (i + j) % 2 ? '#737a80' : '#6b7278', P.x0 + tw * (i + 0.5), D - 1, P.z0 + td * (j + 0.5)));
    under.push(box(w - 6, 1.6, d - 6, '#333a42', cx, D - 2.6, cz));
    for (let x = P.x0 + 30; x <= P.x1 - 30; x += 96) for (const z of [P.z0 + 25, cz, P.z1 - 25]) under.push(cyl(4, 4.6, D + 26, 8, '#3d444d', x, (D - 28) / 2, z), cyl(5.6, 5.6, 2.4, 8, '#c99a2e', x, 3.5, z));
    for (const z of [P.z0 + 6, P.z1 - 6]) under.push(box(w - 30, 1.1, 1.1, '#2b3139', cx, 8, z));
    for (const x of [P.x0 + 6, P.x1 - 6]) under.push(box(1.1, 1.1, d - 30, '#2b3139', x, 8, cz));
    this.mesh(deck); this.mesh(under, vcMat(), false);

    // pinturas no chão
    const mk = [], R = RUNWAY, y = D + 0.09;
    mk.push(box(R.x1 - R.x0, 0.1, R.w, '#464c55', 0, D + 0.03, R.z));
    const over = [];
    for (let x = R.x0 + 30; x < R.x1 - 30; x += 28) over.push(box(13, 0.06, 1.3, '#eef2f4', x, y, R.z));
    for (const s of [-1, 1]) over.push(box(R.x1 - R.x0 - 8, 0.06, 0.7, '#eef2f4', 0, y, R.z + s * (R.w / 2 - 2)));
    for (const x of [R.x0 + 9, R.x1 - 9]) for (let z = -18; z <= 18; z += 6) over.push(box(12, 0.06, 2.6, '#eef2f4', x, y, R.z + z));
    for (const h of HANGARS) over.push(box(1, 0.06, h.z0 - (R.z + R.w / 2), '#e8b730', h.x, y, (h.z0 + R.z + R.w / 2) / 2));
    over.push(box(400, 0.06, 1, '#e8b730', 0, y, -38));
    // heliponto
    for (const [ox, oz, bw, bd] of [[-6, 0, 2, 16], [6, 0, 2, 16], [0, 0, 12, 2]]) over.push(box(bw, 0.06, bd, '#eef2f4', 190 + ox, y, 12 + oz));
    over.push(part(new THREE.TorusGeometry(14, 0.6, 4, 28), '#e8b730', 190, y, 12, Math.PI / 2, 0, 0, 1, 1, 0.08));
    this.mesh(mk, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    this.mesh(over, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));

    // guarda-corpos (desenhados a partir das mesmas caixas da colisão)
    const rails = [];
    for (const [x0, z0, x1, z1, y0, y1] of arenaBoxes()) {
      const bw = x1 - x0, bd = z1 - z0; if (Math.min(bw, bd) > 0.5) continue;
      const alongX = bw > bd, len = Math.max(bw, bd), n = Math.max(1, Math.round(len / 7)), bridge = y1 - y0 > 2;
      if (bridge) { const h = CD - D, a = Math.atan2(h, len); rails.push(box(0.16, 0.16, Math.hypot(len, h), '#d7dde2', (x0 + x1) / 2, D + h / 2 + 1.05, (z0 + z1) / 2, -a, 0, 0)); }
      else rails.push(box(alongX ? len : 0.14, 0.14, alongX ? 0.14 : len, '#d7dde2', (x0 + x1) / 2, y0 + 1.05, (z0 + z1) / 2));
      for (let i = 0; i <= n; i++) { const k = i / n, x = alongX ? x0 + len * k : (x0 + x1) / 2, z = alongX ? (z0 + z1) / 2 : z0 + len * k; rails.push(box(0.16, 1.05, 0.16, '#aab2ba', x, (bridge ? D + (CD - D) * k : y0) + 0.52, z)); }
    }
    this.mesh(rails, vcMat(), false);

    // pontes até o porta-aviões
    const br = [];
    for (const b of BRIDGES) { const len = b.z1 - b.z0, h = CD - D, a = Math.atan2(h, len); br.push(box(b.hw * 2, 0.7, Math.hypot(len, h) + 1, '#59616a', b.x, D + h / 2 - 0.36, (b.z0 + b.z1) / 2, -a, 0, 0)); br.push(box(0.6, 0.06, len - 2, '#e8b730', b.x, D + h / 2 + 0.05, (b.z0 + b.z1) / 2, -a, 0, 0)); }
    this.mesh(br);

    // luzes de pista e balizas
    const lamps = [];
    for (let x = R.x0; x <= R.x1; x += 30) for (const s of [-1, 1]) lamps.push(box(0.8, 0.45, 0.8, s < 0 ? '#ffd27a' : '#8fd8ff', x, D + 0.3, R.z + s * (R.w / 2 + 1.5)));
    for (const x of [P.x0 + 1, P.x1 - 1]) for (const z of [P.z0 + 1, P.z1 - 1]) lamps.push(sph(1.1, '#ff5a3a', x, D + 2, z));
    this.mesh(lamps, new THREE.MeshBasicMaterial({ vertexColors: true }), false);
  }

  // ---------- hangares, torres, comando e cobertura ----------
  buildStructures() {
    const walls = [], roofs = [], glow = [];
    for (const h of HANGARS) {
      const d = h.z1 - h.z0, cz = (h.z0 + h.z1) / 2;
      walls.push(box(h.hw * 2, h.h, 1, '#66737d', h.x, D + h.h / 2, h.z1 - 0.5), box(1, h.h, d, '#5d6a74', h.x - h.hw + 0.5, D + h.h / 2, cz), box(1, h.h, d, '#5d6a74', h.x + h.hw - 0.5, D + h.h / 2, cz));
      roofs.push(part(new THREE.CylinderGeometry(h.hw, h.hw, d + 1, 14, 1, true, Math.PI / 2, Math.PI), '#8b98a3', h.x, D + h.h, cz, Math.PI / 2, 0, 0, 1, 1, 0.3));
      roofs.push(part(new THREE.CircleGeometry(h.hw, 14, 0, Math.PI), '#66737d', h.x, D + h.h, h.z1 - 0.3, 0, 0, 0, 1, 0.3, 1));
      walls.push(box(h.hw * 2 + 1, 1.1, 1.2, '#e8b730', h.x, D + h.h - 0.5, h.z0));
      for (const s of [-1, 1]) walls.push(box(6, 4, 6, '#8a6a3f', h.x + s * (h.hw - 5), D + 2, h.z1 - 6)); // caixotes no fundo
      for (let i = -1; i <= 1; i++) glow.push(box(8, 0.3, 0.6, '#fff0c0', h.x + i * 15, D + h.h - 1.5, h.z1 - 1.2));
    }
    for (const t of TOWERS) {
      walls.push(box(9, t.h, 9, '#9aa0a6', t.x, D + t.h / 2, t.z), box(10, 1.2, 10, '#c99a2e', t.x, D + 4, t.z), box(14, 1, 14, '#5b636b', t.x, D + t.h + 0.5, t.z), box(13, 5, 13, '#1f3a57', t.x, D + t.h + 3.5, t.z), box(15, 1.2, 15, '#aeb5bc', t.x, D + t.h + 6.6, t.z), cyl(0.25, 0.35, 12, 6, '#d5dade', t.x + 4, D + t.h + 13, t.z + 4));
      glow.push(box(13.1, 0.5, 13.1, '#ffe2a0', t.x, D + t.h + 1.6, t.z), sph(0.7, '#ff4433', t.x + 4, D + t.h + 19.2, t.z + 4));
      this.radar(t.x - 1.5, D + t.h + 9, t.z - 1.5, 1);
    }
    walls.push(box(HQ.hw * 2, HQ.h, HQ.hd * 2, '#7b848b', HQ.x, D + HQ.h / 2, HQ.z), box(HQ.hw * 2 + 2, 0.8, HQ.hd * 2 + 2, '#4d545c', HQ.x, D + HQ.h + 0.4, HQ.z));
    for (let i = -3; i <= 3; i++) for (const y of [3.4, 7]) glow.push(box(3, 1.4, 0.2, '#ffd98a', HQ.x + i * 5.4, D + y, HQ.z - HQ.hd - 0.05));
    this.radar(HQ.x, D + HQ.h + 3, HQ.z, 1.7);
    for (const [x, z, w, d, h, c] of BLOCKS) {
      const col = BLOCK_COLORS[c];
      walls.push(box(w - 0.1, Math.min(h, 5) - 0.12, d - 0.1, col, x, D + h - Math.min(h, 5) / 2, z));
      const long = w > d, n = Math.max(1, Math.floor(Math.max(w, d) / 2.4));
      if (w !== d) for (let i = 0; i < n; i++) { const o = -Math.max(w, d) / 2 + 1.4 + i * 2.4; walls.push(box(long ? 0.3 : w + 0.06, Math.min(h, 5) - 0.6, long ? d + 0.06 : 0.3, '#39404a', x + (long ? o : 0), D + h - Math.min(h, 5) / 2, z + (long ? 0 : o))); }
    }
    for (const t of TURRETS) { const y = surfaceAt(t.x, t.z); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; if (i === 2) continue; walls.push(box(1.7, 0.75, 0.8, '#8f7f56', t.x + Math.cos(a) * 3.6, y + 0.38, t.z + Math.sin(a) * 3.6, 0, -a + Math.PI / 2, 0)); } }
    this.mesh(walls);
    this.mesh(roofs, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.mesh(glow, new THREE.MeshBasicMaterial({ vertexColors: true }), false);
  }

  radar(x, y, z, s) {
    const g = merge([part(new THREE.SphereGeometry(3, 10, 4, 0, Math.PI * 2, 0, 0.75), '#dfe5ea', 0, 2.6, 0, Math.PI / 2, 0, 0), cyl(0.25, 0.35, 2.6, 6, '#59616a', 0, -1, 0), box(0.2, 0.2, 2.6, '#59616a', 0, 0.3, 1.2)]);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.position.set(x, y, z); m.scale.setScalar(s); this.group.add(m); this.radars.push(m);
  }

  // ---------- porta-aviões ----------
  buildCarrier() {
    const C = CARRIER, w = C.x1 - C.x0, d = C.z1 - C.z0, cx = (C.x0 + C.x1) / 2, cz = (C.z0 + C.z1) / 2, hull = [], deck = [], mk = [], glow = [];
    hull.push(prism([[C.x0 + 6, C.z0 + 7], [C.x1, C.z0 + 7], [C.x1 + 46, cz], [C.x1, C.z1 - 7], [C.x0 + 6, C.z1 - 7]], -9, CD - 3, '#4b525b'));
    hull.push(prism([[C.x0 + 5, C.z0 + 6], [C.x1, C.z0 + 6], [C.x1 + 49, cz], [C.x1, C.z1 - 6], [C.x0 + 5, C.z1 - 6]], -1, 2.5, '#8a2f26'));
    deck.push(prism([[C.x0, C.z0], [C.x1, C.z0], [C.x1 + 30, C.z0 + 16], [C.x1 + 30, C.z1 - 16], [C.x1, C.z1], [C.x0, C.z1]], CD - 3, CD, '#59616c'));
    this.mesh(hull, vcMat(), false); this.mesh(deck);
    for (let x = C.x0 + 14; x < C.x1 - 6; x += 22) mk.push(box(11, 0.06, 0.9, '#eef2f4', x, CD + 0.08, cz));
    mk.push(box(w - 16, 0.06, 0.6, '#e8b730', cx, CD + 0.08, C.z0 + 4), box(w - 16, 0.06, 0.6, '#e8b730', cx, CD + 0.08, C.z1 - 4));
    for (const x of [-96, -30]) for (const [ox, oz, bw, bd] of [[0, -9, 20, 0.6], [0, 9, 20, 0.6], [-10, 0, 0.6, 18], [10, 0, 0.6, 18]]) mk.push(box(bw, 0.06, bd, '#aab2ba', x + ox, CD + 0.08, cz + oz));
    this.mesh(mk, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    const I = ISLAND, iw = I.x1 - I.x0, id = I.z1 - I.z0, ix = (I.x0 + I.x1) / 2, iz = (I.z0 + I.z1) / 2, sup = [];
    sup.push(box(iw, 9, id, '#7a828b', ix, CD + 4.5, iz), box(iw - 8, 7, id - 3, '#8a929b', ix, CD + 12.5, iz), box(iw - 16, 5, id - 2, '#1f3a57', ix, CD + 18.5, iz), box(iw - 14, 1, id - 1, '#aeb5bc', ix, CD + 21.4, iz), cyl(0.5, 0.8, 16, 6, '#d5dade', ix + 8, CD + 29, iz), box(10, 0.4, 0.4, '#d5dade', ix + 8, CD + 32, iz), box(5, 6, id - 6, '#4b525b', ix - 14, CD + 19, iz));
    glow.push(box(iw - 7.9, 0.6, id - 2.9, '#ffe2a0', ix, CD + 13, iz), sph(0.8, '#ff4433', ix + 8, CD + 37.5, iz));
    this.mesh(sup); this.radar(ix - 4, CD + 24, iz, 1.2);
    for (let x = C.x0; x <= C.x1; x += 30) for (const z of [C.z0 + 1, C.z1 - 1]) glow.push(box(0.7, 0.35, 0.7, '#8fd8ff', x, CD + 0.25, z));
    this.mesh(glow, new THREE.MeshBasicMaterial({ vertexColors: true }), false);
  }

  // ---------- aviões parados ----------
  buildAircraft() {
    const list = [];
    for (const [x, z, y, ry] of [[-205, 88, D, Math.PI], [205, 88, D, Math.PI], [6, 228, CD, -Math.PI / 2], [-6, 248, CD, -1.9]]) {
      for (const g of jetParts('#7f8893', true)) { g.applyMatrix4(new THREE.Matrix4().makeRotationY(ry)); g.translate(x, y + JET_Y, z); list.push(g); }
    }
    this.mesh(list);
    for (const x of [-135, 135]) { const p = buildPlane(); p.scale.setScalar(0.92); p.position.set(x, D + 1.0, 87); p.rotation.y = 0; this.group.add(p); }
  }

  buildSea() {
    this.sea = new THREE.Mesh(seaGeometry(this.low ? 76 : 112, this.low ? 18 : 12), new THREE.ShaderMaterial({
      vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uT: { value: 0 }, uFlash: { value: 0 }, uDeep: { value: new THREE.Color('#0c3242') }, uSky: { value: new THREE.Color('#6f8396') }, uSunDir: { value: new THREE.Vector3(0.6, 0.3, 0.74).normalize() }, uSunCol: { value: new THREE.Color('#ff9a50') } },
    }));
    this.sea.frustumCulled = false; this.group.add(this.sea);
    // espuma batendo nos pilares e no casco
    const rings = [];
    for (let x = PLATFORM.x0 + 30; x <= PLATFORM.x1 - 30; x += 96) for (const z of [PLATFORM.z0 + 25, PLATFORM.z1 - 25]) rings.push(part(new THREE.RingGeometry(5, 10, 12), '#cfe2ec', x, 0, z, -Math.PI / 2, 0, 0));
    this.foam = new THREE.Mesh(merge(rings), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false })); this.group.add(this.foam);
  }

  // ---------- raios ----------
  buildBolts() {
    for (let i = 0; i < BOLTS; i++) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BSEG * 18), 3));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 8; this.group.add(m); this.bolts.push({ m, t: 0, dur: 0.28 });
    }
  }
  // raio do céu até (x, y, z); `cam` orienta a fita para a câmera
  bolt(x, y, z, cam, width = 3, top = 420) {
    const b = this.bolts.find((q) => !q.m.visible) || this.bolts[0], p = b.m.geometry.attributes.position.array, pts = [];
    for (let i = 0; i <= BSEG; i++) { const k = i / BSEG, j = i === BSEG ? 0 : 1; pts.push(new THREE.Vector3(x + rnd(46) * j + (1 - k) * 30, top + (y - top) * k, z + rnd(46) * j)); }
    const side = new THREE.Vector3(), dir = new THREE.Vector3(), view = new THREE.Vector3(); let o = 0;
    for (let i = 0; i < BSEG; i++) {
      const a = pts[i], c = pts[i + 1]; dir.subVectors(c, a); view.subVectors(cam, a); side.crossVectors(dir, view).normalize().multiplyScalar(width * (1 - (i / BSEG) * 0.55));
      for (const [v, s] of [[a, -1], [a, 1], [c, -1], [c, -1], [a, 1], [c, 1]]) { p[o++] = v.x + side.x * s; p[o++] = v.y + side.y * s; p[o++] = v.z + side.z * s; }
    }
    b.m.geometry.attributes.position.needsUpdate = true; b.m.visible = true; b.t = 0;
  }

  // ---------- céu de tempestade (dura até o fim da partida) ----------
  stormSky(sky) {
    this.sky = sky; sky.setTime(1);
    sky.hemi.color.set('#a9bfdd'); sky.hemi.groundColor.set('#3a3f4a'); sky.hemi.intensity = this.hemiBase = 2.15;
    sky.sun.color.set('#ffb574'); sky.sun.intensity = 2.1;
    const u = sky.dome.material.uniforms; u.uTop.value.set('#222c42'); u.uHorizon.value.set('#77808f'); u.uGround.value.set('#2c3544'); u.uSun.value.set('#8a4a24');
    this.scene.fog.color.set('#626d7c');
    this.sea.material.uniforms.uSunDir.value.copy(sky.sunDir);
  }

  animate(dt, camera) {
    this.t += dt; const U = this.sea.material.uniforms; U.uT.value = this.t;
    for (const r of this.radars) r.rotation.y += dt * 1.4;
    this.foam.position.y = Math.sin(this.t * 1.5) * 2.2 + 1.2; this.foam.material.opacity = 0.3 + 0.2 * Math.sin(this.t * 1.5 + 1);
    // relâmpagos ao longe
    this.nextBolt -= dt;
    if (this.nextBolt <= 0) {
      this.nextBolt = 2.5 + Math.random() * 5; const a = Math.random() * Math.PI * 2, d = 620 + Math.random() * 500;
      this.bolt(Math.cos(a) * d, 0, Math.sin(a) * d, camera.position, 4.5, 520); this.flash = 0.8 + Math.random() * 0.5; this.thunderT = 0.35 + d / 2400;
    }
    if (this.thunderT > 0) { this.thunderT -= dt; if (this.thunderT <= 0 && this.onThunder) this.onThunder(0.55); }
    for (const b of this.bolts) if (b.m.visible) { b.t += dt; if (b.t >= b.dur) b.m.visible = false; else b.m.material.opacity = (1 - b.t / b.dur) * (Math.floor(b.t * 30) % 3 === 1 ? 0.35 : 1); }
    this.flash = Math.max(0, this.flash - dt * 3.2);
    const f = this.flash * (Math.floor(this.t * 24) % 3 === 0 ? 0.55 : 1);
    U.uFlash.value = f; if (this.sky) this.sky.hemi.intensity = this.hemiBase + f * 2.6;
  }

  // ---------- minimapa ----------
  bakeMap() {
    const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), k = S / MAP.size, w = (v) => (v + MAP.half) * k;
    const rect = (x0, z0, x1, z1, col) => { g.fillStyle = col; g.fillRect(w(x0), w(z0), (x1 - x0) * k, (z1 - z0) * k); };
    g.fillStyle = '#17384a'; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(150,200,225,.14)'; g.lineWidth = 2; for (let i = 0; i < 260; i++) { const x = Math.random() * S, y = Math.random() * S; g.beginPath(); g.moveTo(x - 9, y); g.quadraticCurveTo(x, y - 5, x + 9, y); g.stroke(); }
    const P = PLATFORM, C = CARRIER, R = RUNWAY;
    rect(P.x0, P.z0, P.x1, P.z1, '#7c848b'); rect(R.x0, R.z - R.w / 2, R.x1, R.z + R.w / 2, '#3b4047'); rect(R.x0 + 14, R.z - 1.5, R.x1 - 14, R.z + 1.5, '#e8edf0');
    rect(C.x0, C.z0, C.x1 + 30, C.z1, '#4a515a'); rect(C.x0 + 8, (C.z0 + C.z1) / 2 - 1, C.x1, (C.z0 + C.z1) / 2 + 1, '#e8edf0');
    for (const b of BRIDGES) rect(b.x - b.hw, b.z0, b.x + b.hw, b.z1, '#9aa2a9');
    for (const h of HANGARS) rect(h.x - h.hw, h.z0, h.x + h.hw, h.z1, '#2f3942');
    for (const t of TOWERS) rect(t.x - 6, t.z - 6, t.x + 6, t.z + 6, '#e8b730');
    rect(HQ.x - HQ.hw, HQ.z - HQ.hd, HQ.x + HQ.hw, HQ.z + HQ.hd, '#2f3942'); rect(ISLAND.x0, ISLAND.z0, ISLAND.x1, ISLAND.z1, '#2f3942');
    for (const [x, z, bw, bd] of BLOCKS) rect(x - bw / 2, z - bd / 2, x + bw / 2, z + bd / 2, '#3a4048');
    this.mapCanvas = c;
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== vcMat()) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); });
  }
}
