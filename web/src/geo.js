// Helpers de geometria com cor por vértice (permite fundir várias peças em 1 draw call).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

export function paint(geo, color) {
  const n = geo.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

// Cria uma peça: geometria base transformada (posição, rotação em radianos, escala) e pintada.
export function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
  _m.compose(_p, _q, _s); g.applyMatrix4(_m);
  g.deleteAttribute('uv');
  return paint(g, color);
}

export const box = (w, h, d, color, x, y, z, rx, ry, rz) => part(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
export const cyl = (rt, rb, h, seg, color, x, y, z, rx, ry, rz) => part(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y, z, rx, ry, rz);
export const sph = (r, color, x, y, z, sx = 1, sy = 1, sz = 1, ws = 10, hs = 8) => part(new THREE.SphereGeometry(r, ws, hs), color, x, y, z, 0, 0, 0, sx, sy, sz);
export const caps = (r, len, color, x, y, z, rx, ry, rz) => part(new THREE.CapsuleGeometry(r, len, 3, 8), color, x, y, z, rx, ry, rz);

export function merge(list) {
  const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)), false);
  list.forEach((x) => x.dispose());
  g.computeBoundingSphere();
  return g;
}

let vcm = null;
export function vcMat() {
  if (!vcm) vcm = new THREE.MeshLambertMaterial({ vertexColors: true });
  return vcm;
}

export function vcMesh(list, shadow = true) {
  const m = new THREE.Mesh(merge(list), vcMat());
  m.castShadow = shadow;
  return m;
}
