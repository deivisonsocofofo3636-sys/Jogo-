// Árvores e pedras instanciadas em chunks (culling por chunk + redução de densidade por qualidade).
import * as THREE from 'three';
import { box, cyl, part, merge, vcMat } from './geo.js';
import { mulberry32, smoothstep } from './util.js';
import { forestDensity, SETTLEMENTS } from './terrain.js';
import { MAP } from './config.js';

const CHN = 8, CHS = MAP.size / CHN;

function pineGeo() {
  return merge([cyl(0.22, 0.34, 2.6, 6, '#7a4a28', 0, 1.3, 0), part(new THREE.ConeGeometry(2.1, 3.6, 7), '#1f8a3c', 0, 3.8, 0), part(new THREE.ConeGeometry(1.6, 3.2, 7), '#27a043', 0, 5.7, 0), part(new THREE.ConeGeometry(1.05, 2.8, 7), '#34b84d', 0, 7.5, 0)]);
}
function oakGeo() {
  return merge([cyl(0.25, 0.4, 3.0, 6, '#7d4e2c', 0, 1.5, 0), part(new THREE.IcosahedronGeometry(2.4, 0), '#4cbc30', 0, 4.6, 0, 0, 0.4, 0, 1, 0.88, 1), part(new THREE.IcosahedronGeometry(1.6, 0), '#76d23e', 1.3, 3.7, 0.5), part(new THREE.IcosahedronGeometry(1.5, 0), '#38a02c', -1.2, 3.9, -0.6)]);
}
function rockGeo() {
  const ico = new THREE.IcosahedronGeometry(1, 1), g = ico.index ? ico.toNonIndexed() : ico, p = g.attributes.position, r = mulberry32(5), v = new THREE.Vector3(), seen = new Map();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const k = v.x.toFixed(3) + v.y.toFixed(3) + v.z.toFixed(3);
    if (!seen.has(k)) seen.set(k, 0.75 + r() * 0.5); v.multiplyScalar(seen.get(k)); v.y *= 0.75; p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); g.deleteAttribute('uv');
  const n = p.count, col = new Float32Array(n * 3), c = new THREE.Color('#a29c92');
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// árvores plantadas nas cidades (calçadas, quintais e praças)
function smallGeo() {
  return merge([cyl(0.11, 0.17, 2.1, 6, '#7d4e2c', 0, 1.05, 0), part(new THREE.IcosahedronGeometry(1.15, 0), '#46b32e', 0, 2.75, 0, 0, 0.3, 0), part(new THREE.IcosahedronGeometry(0.8, 0), '#6ecf3c', 0.5, 2.4, 0.3)]);
}
function florGeo() {
  return merge([cyl(0.11, 0.17, 2.1, 6, '#7d4e2c', 0, 1.05, 0), part(new THREE.IcosahedronGeometry(1.1, 0), '#3f9a34', 0, 2.7, 0), part(new THREE.IcosahedronGeometry(0.75, 0), '#f07ab0', 0.55, 3.05, 0.25), part(new THREE.IcosahedronGeometry(0.6, 0), '#f79ac4', -0.6, 2.9, -0.3), part(new THREE.IcosahedronGeometry(0.5, 0), '#ea5f9e', -0.1, 3.45, 0.4)]);
}
function palmGeo() {
  const list = [cyl(0.13, 0.22, 2.2, 6, '#9a7447', 0, 1.1, 0), cyl(0.11, 0.14, 2.1, 6, '#a98250', 0.06, 3.2, 0)];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, f = new THREE.ConeGeometry(0.36, 2.3, 4);
    f.scale(1, 1, 0.22); f.translate(0, 1.15, 0); f.rotateZ(-1.85); f.rotateY(a);
    list.push(part(f, i % 2 ? '#2f9a3c' : '#4cbc30', 0.06, 4.25, 0));
  }
  list.push(part(new THREE.IcosahedronGeometry(0.26, 0), '#7a5a2a', 0.06, 4.15, 0));
  return merge(list);
}

export function buildVegetation(scene, terrain, col, roadHash, seed, planted = []) {
  const r = mulberry32(seed), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), Pv = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
  const geos = { pine: pineGeo(), oak: oakGeo(), rock: rockGeo() };
  const buckets = { pine: new Map(), oak: new Map(), rock: new Map() };
  const add = (type, x, z, y, sc, yaw, tint) => {
    const k = Math.floor((x + MAP.half) / CHS) + Math.floor((z + MAP.half) / CHS) * CHN;
    let b = buckets[type].get(k); if (!b) buckets[type].set(k, (b = []));
    const o = { x, y, z, sc, yaw, tint, cs: null }; b.push(o); return o;
  };
  const nearSettlement = (x, z, pad) => SETTLEMENTS.some((s) => Math.hypot(x - s.x, z - s.z) < s.r * 1.08 + pad);
  let trees = 0;
  const step = 10;
  for (let gx = -MAP.half + 20; gx < MAP.half - 20; gx += step) for (let gz = -MAP.half + 20; gz < MAP.half - 20; gz += step) {
    const x = gx + (r() - 0.5) * step * 0.95, z = gz + (r() - 0.5) * step * 0.95, h = terrain.getHeight(x, z);
    if (h < 2.2 || h > 90) continue;
    const dens = forestDensity(x, z);
    let p = dens * 0.9 + 0.015; if (h > 60) p *= 1 - smoothstep(60, 90, h);
    if (r() > p) continue;
    if (terrain.slope(x, z) > 0.75 || nearSettlement(x, z, 4) || roadHash.near(x, z, 8)) continue;
    const pine = h > 28 ? r() < 0.85 : r() < 0.3 + dens * 0.3;
    const o = add(pine ? 'pine' : 'oak', x, z, h - 0.2, 0.8 + r() * 0.7, r() * 6.28, 0.8 + r() * 0.35);
    o.cs = col.addCircle(x, z, 0.45, h, h + 8); trees++;
  }
  let rocks = 0;
  for (let i = 0; i < 900 && rocks < 320; i++) {
    const x = (r() - 0.5) * MAP.size * 0.9, z = (r() - 0.5) * MAP.size * 0.9, h = terrain.getHeight(x, z);
    if (h < 1.5 || nearSettlement(x, z, 6) || roadHash.near(x, z, 7)) continue;
    const sl = terrain.slope(x, z); if (sl < 0.25 && r() < 0.8) continue;
    const sc = 0.9 + r() * r() * 4.2, o = add('rock', x, z, h + sc * 0.1, sc, r() * 6.28, 0.75 + r() * 0.4);
    if (sc > 1.5) o.cs = col.addCircle(x, z, sc * 0.8, h, h + sc * 1.4); rocks++;
  }
  const meshes = [];
  // plantadas: sempre visíveis (não somem com a densidade) e com tronco sólido
  const pg = { small: smallGeo(), flor: florGeo(), palm: palmGeo(), oak: geos.oak }, groups = new Map();
  for (const t of planted) {
    const k = t.type + ':' + Math.floor((t.x + MAP.half) / CHS) + ':' + Math.floor((t.z + MAP.half) / CHS);
    let g = groups.get(k); if (!g) groups.set(k, (g = [])); g.push(t);
    col.addCircle(t.x, t.z, t.type === 'oak' ? 0.3 : 0.19, t.y, t.y + 3.2);
  }
  for (const arr of groups.values()) {
    const type = arr[0].type, im = new THREE.InstancedMesh(pg[type], vcMat(), arr.length);
    arr.forEach((o, i) => {
      const sc = o.sc * (type === 'oak' ? 0.62 : 1);
      E.set(0, r() * 6.28, 0); Q.setFromEuler(E); Pv.set(o.x, o.y - 0.05, o.z); S.set(sc, sc, sc);
      M.compose(Pv, Q, S); im.setMatrixAt(i, M); C.setScalar(0.9 + r() * 0.2); im.setColorAt(i, C);
    });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = true; im.computeBoundingSphere(); im.userData = { total: arr.length, type, cs: [], fixed: true };
    scene.add(im); meshes.push(im);
  }
  for (const type of Object.keys(buckets)) for (const [k, arr] of buckets[type]) {
    // embaralha: reduzir `count` remove árvores uniformemente
    for (let i = arr.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [arr[i], arr[j]] = [arr[j], arr[i]]; }
    const im = new THREE.InstancedMesh(geos[type], vcMat(), arr.length);
    arr.forEach((o, i) => {
      E.set(0, o.yaw, 0); Q.setFromEuler(E); Pv.set(o.x, o.y, o.z); S.set(o.sc, o.sc * (type === 'rock' ? 0.8 : 1), o.sc);
      M.compose(Pv, Q, S); im.setMatrixAt(i, M); C.setScalar(o.tint); im.setColorAt(i, C);
    });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = true; im.receiveShadow = type === 'rock'; im.computeBoundingSphere(); im.userData = { total: arr.length, type, cs: arr.map((o) => o.cs) };
    scene.add(im); meshes.push(im);
  }
  // árvore/pedra escondida pela qualidade também deixa de colidir (antes ficava um obstáculo invisível)
  return { meshes, trees, rocks, setDensity(t, rk) { for (const m of meshes) { if (m.userData.fixed) continue; m.count = Math.max(1, Math.ceil(m.userData.total * (m.userData.type === 'rock' ? rk : t))); m.userData.cs.forEach((c, i) => { if (c) c.off = i >= m.count; }); } } };
}
