// Gráficos (v0.8.0): grama ao redor da câmera, vento nas árvores, ondas na água, contorno de luz nos personagens
// e sombras de contato. Tudo pensado para celular simples: pouca geometria, 1 chamada de desenho por efeito
// e desligado no modo "Baixo" (exceto a sombra de contato, que é quase de graça).
import * as THREE from 'three';
import { vcMat } from './geo.js';
import { forestDensity, SETTLEMENTS } from './terrain.js';
import { clamp } from './util.js';

export const GU = { uT: { value: 0 }, uWind: { value: 1 }, uWave: { value: 1 } };
export function tickGfx(dt) { GU.uT.value = (GU.uT.value + dt) % 3600; }

// ---------- contorno de luz (rim) nos personagens: destaca o boneco do cenário ----------
let _cmat = null;
export function charMat() {
  if (_cmat) return _cmat;
  _cmat = vcMat().clone();
  _cmat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>',
      'float rimK = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);\n outgoingLight += vec3(0.50, 0.66, 0.95) * rimK * 0.3 * (diffuseColor.rgb * 0.5 + 0.5);\n outgoingLight += reflectedLight.indirectDiffuse * 0.22 + outgoingLight * pow(max(dot(normal, normalize(vec3(0.3, 0.55, 0.78))), 0.0), 12.0) * 0.14;\n #include <opaque_fragment>');
  };
  _cmat.customProgramCacheKey = () => 'uz-char-rim';
  return _cmat;
}

// ---------- vento ----------
function addWind(mat, key, from, amp) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = GU.uT; sh.uniforms.uWind = GU.uWind;
    sh.vertexShader = 'uniform float uT; uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
#ifdef USE_INSTANCING
  float wph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
  float wk = max(0.0, position.y - ${from.toFixed(2)}) * ${amp.toFixed(3)} * uWind;
  transformed.x += sin(uT * 1.6 + wph) * wk;
  transformed.z += cos(uT * 1.25 + wph * 1.3) * wk * 0.7;
#endif`);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
// troca o material das árvores (pedras ficam como estão)
export function windTrees(meshes) {
  const mat = addWind(vcMat().clone(), 'uz-wind-tree', 1.6, 0.024);
  for (const m of meshes) if (m.userData.type !== 'rock') m.material = mat;
}

// ---------- ondas na água (só muda a normal no shader: nenhum triângulo a mais) ----------
export function waveWater(water) {
  const mat = water.material;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = GU.uT; sh.uniforms.uWave = GU.uWave;
    sh.vertexShader = 'varying vec3 vWw;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uT; uniform float uWave; varying vec3 vWw;\n' + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  vec2 wp = vWw.xz;
  float wf = uWave * (1.0 - smoothstep(60.0, 420.0, length(vViewPosition)));
  float nx = cos(wp.x * 0.23 + uT * 1.4) * 0.5 + cos((wp.x + wp.y) * 0.61 - uT * 2.1) * 0.3 + cos(wp.y * 1.7 + uT * 2.6) * 0.14;
  float nz = cos(wp.y * 0.19 - uT * 1.2) * 0.5 + cos((wp.y - wp.x) * 0.53 + uT * 1.8) * 0.3 + cos(wp.x * 1.5 - uT * 2.3) * 0.14;
  normal = normalize(normal + mat3(viewMatrix) * vec3(nx, 0.0, nz) * (0.13 * wf));
  diffuseColor.rgb *= 1.0 + (nx * nz) * 0.35 * wf;`);
  };
  mat.customProgramCacheKey = () => 'uz-water';
  mat.needsUpdate = true;
}

// ---------- grama ----------
function tuftGeo() {
  const pos = [], col = [], nor = [];
  const v = (x, y, z, c) => { pos.push(x, y, z); col.push(c, c, c); nor.push(0, 1, 0); };
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4 + 0.3, r = i === 0 ? 0 : 0.13 + (i % 2) * 0.07, cx = Math.cos(a) * r, cz = Math.sin(a) * r, h = 0.3 + ((i * 7) % 5) * 0.045, wx = Math.cos(a + 1.57) * 0.035, wz = Math.sin(a + 1.57) * 0.035, lx = Math.cos(a) * 0.07, lz = Math.sin(a) * 0.07;
    v(cx - wx, 0, cz - wz, 0.72); v(cx + wx, 0, cz + wz, 0.72); v(cx + lx, h, cz + lz, 1.25);
    v(cx + wx, 0, cz + wz, 0.72); v(cx - wx, 0, cz - wz, 0.72); v(cx + lx, h, cz + lz, 1.25); // verso (mesma normal = mesma luz)
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
const hash = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
const GRASS_LV = [null, { step: 1.7, R: 22 }, { step: 1.15, R: 28 }];

export class Grass {
  constructor(scene, world) {
    this.scene = scene; this.world = world; this.level = 0; this.mesh = null; this.cx = 1e9; this.cz = 1e9;
    this.mat = addWind(new THREE.MeshLambertMaterial({ vertexColors: true }), 'uz-grass', 0.02, 0.28);
    this.geo = tuftGeo(); this.count = 0;
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(); this.C = new THREE.Color();
    this.c1 = new THREE.Color('#4aa82c'); this.c2 = new THREE.Color('#86c63a'); this.cf = new THREE.Color('#2f7f2c'); this.up = new THREE.Vector3(0, 1, 0);
  }

  setLevel(lv) {
    if (lv === this.level) return; this.level = lv; this.cx = 1e9;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); this.mesh = null; }
    const L = GRASS_LV[lv]; if (!L) { this.count = 0; return; }
    const max = Math.ceil((Math.PI * (L.R + L.step) ** 2) / (L.step * L.step));
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, max); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.count = 0;
    this.mesh.setColorAt(0, this.C.set('#fff')); this.scene.add(this.mesh); this.max = max;
  }

  // recalcula só quando o foco anda alguns metros
  update(x, z, height) {
    const L = GRASS_LV[this.level]; if (!L || !this.mesh) return;
    const W = this.world, T = W.terrain;
    this.mesh.visible = height - T.getHeight(x, z) < 45; // no avião/paraquedas alto não desenha
    if (!this.mesh.visible || Math.hypot(x - this.cx, z - this.cz) < 3) return;
    this.cx = x; this.cz = z;
    const st = L.step, R = L.R, i0 = Math.floor((x - R) / st), i1 = Math.ceil((x + R) / st), j0 = Math.floor((z - R) / st), j1 = Math.ceil((z + R) / st);
    const near = SETTLEMENTS.filter((s) => (s.type === 'city' || s.type === 'port') && Math.hypot(x - s.x, z - s.z) < s.r * 1.1 + R + 4); // cidade/porto são de concreto
    // casas: sem grama atravessando o piso
    const houses = (W.buildings || []).concat(W.noGrass || []).filter((b) => b.x1 > x - R - 1 && b.x0 < x + R + 1 && b.z1 > z - R - 1 && b.z0 < z + R + 1);
    let n = 0;
    for (let j = j0; j <= j1 && n < this.max; j++) for (let i = i0; i <= i1 && n < this.max; i++) {
      const px = (i + hash(i, j, 1) * 0.9) * st, pz = (j + hash(i, j, 2) * 0.9) * st, d = Math.hypot(px - x, pz - z);
      if (d > R) continue;
      const h = T.getHeight(px, pz); if (h < 2.6 || h > 62) continue;
      if (near.some((s) => Math.hypot(px - s.x, pz - s.z) < s.r * 1.02)) continue;
      if (houses.some((b) => px > b.x0 - 0.4 && px < b.x1 + 0.4 && pz > b.z0 - 0.4 && pz < b.z1 + 0.4)) continue;
      if (W.roadHash && W.roadHash.on(px, pz, 0.35)) continue;
      if (T.slope(px, pz) > 0.55) continue;
      if (W.col.blocked(px, pz, 0.15, h + 0.1, 0.4)) continue;
      const fade = clamp((R - d) / 7, 0, 1), k = hash(i, j, 3), sc = (0.7 + k * 0.75) * (0.35 + 0.65 * fade) * (h < 4 ? 0.7 : 1);
      this.P.set(px, h - 0.03, pz); this.Q.setFromAxisAngle(this.up, hash(i, j, 4) * 6.283); this.S.set(sc, sc * (0.85 + hash(i, j, 5) * 0.5), sc);
      this.mesh.setMatrixAt(n, this.M.compose(this.P, this.Q, this.S));
      this.C.copy(this.c1).lerp(this.c2, hash(i >> 2, j >> 2, 6)).lerp(this.cf, clamp(forestDensity(px, pz), 0, 1) * 0.8).multiplyScalar(0.9 + k * 0.2);
      this.mesh.setColorAt(n, this.C); n++;
    }
    this.mesh.count = this.count = n;
    this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// ---------- sombra de contato (disco macio sob personagens e veículos) ----------
function blobTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Blobs {
  constructor(scene, max = 72) {
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, max); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 2; scene.add(this.mesh);
    this.scene = scene; this.max = max; this.n = 0;
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.Qy = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(); this.N = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
  }

  begin() { this.n = 0; }
  // y = altura dos pés; a sombra cola no terreno (ou no piso) e encolhe conforme o corpo sobe
  add(terrain, x, y, z, onGround, sx, sz, yaw = 0) {
    if (this.n >= this.max) return;
    const th = terrain.getHeight(x, z), floor = onGround ? y : th, lift = y - floor; if (lift > 14) return;
    const k = 1 - clamp(lift / 14, 0, 1) * 0.75;
    if (Math.abs(floor - th) < 0.25) this.N.set(terrain.getHeight(x - 0.6, z) - terrain.getHeight(x + 0.6, z), 1.2, terrain.getHeight(x, z - 0.6) - terrain.getHeight(x, z + 0.6)).normalize(); else this.N.set(0, 1, 0);
    this.Q.setFromUnitVectors(this.up, this.N).multiply(this.Qy.setFromAxisAngle(this.up, yaw));
    this.P.set(x, floor + 0.035, z).addScaledVector(this.N, 0.02); this.S.set(sx * k, 1, sz * k);
    this.mesh.setMatrixAt(this.n++, this.M.compose(this.P, this.Q, this.S));
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
  dispose() { this.scene.remove(this.mesh); this.mesh.dispose(); this.mesh.geometry.dispose(); this.mat.map.dispose(); this.mat.dispose(); }
}
