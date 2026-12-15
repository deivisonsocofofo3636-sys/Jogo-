// Modelos 3D: avião de transporte (com cabine interior), paraquedas e veículos.
import * as THREE from 'three';
import { box, cyl, sph, part, merge, vcMat, vcMesh } from './geo.js';
import { CHUTES } from './config.js';

// ---------- AVIÃO ----------
// Frente = -Z. Cabine: x ∈ [-1.8, 1.8], z ∈ [-6, 7]. Porta aberta na parede esquerda (-X).
export const PLANE_SEATS = [];
for (let i = 0; i < 6; i++) { PLANE_SEATS.push({ x: -1.25, z: -4.6 + i * 1.5, yaw: -Math.PI / 2 }); PLANE_SEATS.push({ x: 1.25, z: -4.6 + i * 1.5, yaw: Math.PI / 2 }); }
export const PLANE_DOOR = { x: -2.0, y: 1.0, z: 2.6 };

export function buildPlane() {
  const g = new THREE.Group();
  const HULL = '#6d7466', HULL2 = '#59604f', INT = '#8d9186', FLOOR = '#3f4238', DARKW = '#23262a';
  const ext = [], int = [];
  // piso, teto, painel traseiro
  ext.push(box(3.8, 0.2, 13.4, FLOOR, 0, -0.1, 0.7), box(3.8, 0.2, 13.4, HULL2, 0, 3.3, 0.7));
  // parede direita (+X) fechada com janelas; parede esquerda (-X) com porta
  const wallZ = (x, z0, z1, y0, y1, col) => box(0.2, y1 - y0, z1 - z0, col, x, (y0 + y1) / 2, (z0 + z1) / 2);
  for (const sx of [1, -1]) {
    const x = sx * 1.9;
    ext.push(wallZ(x, -6, 7.4, 0, 0.9, HULL), wallZ(x, -6, 7.4, 2.4, 3.2, HULL));
    const pillars = sx > 0 ? [-6, -4.1, -2.2, -0.3, 1.6, 3.5, 5.4, 7.4] : [-6, -4.1, -2.2, 0.0, 3.5, 5.4, 7.4];
    for (let i = 0; i < pillars.length - 1; i += 1) {
      const a = pillars[i], b = pillars[i + 1];
      if (sx < 0 && a === -2.2) { ext.push(wallZ(x, a, a + 0.25, 0.9, 2.4, HULL)); continue; } // abertura da porta
      if (sx < 0 && a === 0.0) { ext.push(wallZ(x, 3.25, 3.5, 0.9, 2.4, HULL)); continue; }
      ext.push(wallZ(x, a, a + 0.3, 0.9, 2.4, HULL));
      ext.push(box(0.12, 1.5, b - a - 0.3, DARKW, x, 1.65, (a + 0.3 + b) / 2));
    }
  }
  // porta aberta: moldura
  ext.push(box(0.25, 2.5, 0.2, '#c9892b', -1.9, 1.2, -0.05), box(0.25, 2.5, 0.2, '#c9892b', -1.9, 1.2, 3.35), box(0.25, 0.2, 3.5, '#c9892b', -1.9, 2.45, 1.65));
  // cockpit e nariz
  ext.push(box(3.8, 3.3, 0.3, HULL2, 0, 1.55, -6.1), box(3.4, 2.6, 2.4, HULL, 0, 1.4, -7.4), box(2.6, 2.0, 2.0, HULL, 0, 1.2, -9.2),
    box(2.1, 0.9, 0.2, '#1a2a38', 0, 1.9, -10.25, 0.2, 0, 0), box(1.6, 1.2, 1.6, HULL2, 0, 0.9, -10.8));
  // cauda
  ext.push(box(3.0, 2.6, 3.5, HULL, 0, 1.6, 8.9, -0.08, 0, 0), box(0.3, 3.8, 3.0, HULL2, 0, 4.4, 9.8), box(7.0, 0.25, 1.9, HULL2, 0, 2.8, 10.2));
  // asas e motores
  ext.push(box(26, 0.35, 3.6, HULL2, 0, 3.3, -0.8));
  for (const ex of [-7.5, -3.8, 3.8, 7.5]) {
    ext.push(cyl(0.55, 0.55, 2.4, 10, '#3a3d38', ex, 2.8, -2.4, Math.PI / 2, 0, 0), cyl(1.35, 1.35, 0.06, 14, '#1b1b1b', ex, 2.8, -3.65, Math.PI / 2, 0, 0));
  }
  // faixa de luz (emissiva) e bancos
  const strip = [box(0.5, 0.05, 11, '#ffe9a8', 0, 3.17, 0.7)];
  const benches = [];
  for (const sx of [1, -1]) benches.push(box(0.55, 0.12, 12.4, '#3a3f33', sx * 1.45, 0.45, 0.7), box(0.1, 0.9, 12.4, '#3a3f33', sx * 1.78, 0.9, 0.7));
  const hull = vcMesh(ext), bm = vcMesh(benches, false);
  const sm = new THREE.Mesh(merge(strip), new THREE.MeshBasicMaterial({ vertexColors: true }));
  g.add(hull, bm, sm);
  return g;
}

// ---------- PARAQUEDAS ----------
const chuteCache = new Map();
export function buildChute(idx) {
  if (!chuteCache.has(idx)) {
    const [c1, c2] = CHUTES[idx].colors;
    const dome = new THREE.SphereGeometry(3.2, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.46).toNonIndexed();
    const pos = dome.attributes.position, col = new Float32Array(pos.count * 3), A = new THREE.Color(c1), B = new THREE.Color(c2);
    for (let i = 0; i < pos.count; i++) {
      const ang = Math.atan2(pos.getZ(i), pos.getX(i)), k = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 16) % 2 === 0 ? A : B;
      col[i * 3] = k.r; col[i * 3 + 1] = k.g; col[i * 3 + 2] = k.b;
    }
    dome.setAttribute('color', new THREE.BufferAttribute(col, 3)); dome.deleteAttribute('uv');
    dome.scale(1, 0.62, 1.1);
    const mesh = new THREE.Mesh(dome, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.castShadow = false;
    const pts = [];
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, rx = Math.cos(a) * 3.1, rz = Math.sin(a) * 3.4; pts.push(rx, 1.8, rz, 0, -2.6, 0); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xdddddd }));
    chuteCache.set(idx, { mesh, lines });
  }
  const c = chuteCache.get(idx);
  const grp = new THREE.Group();
  const m = c.mesh.clone(); m.position.y = 3.6;
  const l = c.lines.clone(); l.position.y = 2.2;
  grp.add(m, l);
  // origem do grupo: ombros do personagem
  return grp;
}

// ---------- VEÍCULOS ----------
export const VEHICLE_TYPES = {
  jeep:  { name: 'Jipe',  max: 27, acc: 15, turn: 1.9, hp: 400, halfW: 1.0, halfL: 2.0, wheelR: 0.46, colors: ['#5b6b3d', '#9a8a5a', '#8a2b2b', '#2f4f73', '#cfcfc6'] },
  buggy: { name: 'Buggy', max: 33, acc: 20, turn: 2.3, hp: 280, halfW: 0.95, halfL: 1.6, wheelR: 0.5, colors: ['#e07a1f', '#d8c22b', '#2aa6b5', '#b33a8a'] },
  moto:  { name: 'Moto',  max: 38, acc: 26, turn: 2.9, hp: 160, halfW: 0.45, halfL: 1.1, wheelR: 0.36, wheelW: 0.16, rad: 0.55, offs: [-0.8, 0, 0.9], lean: true, colors: ['#e0342f', '#2f6fe0', '#ffc21a', '#2fb85a', '#f2f2ee'] },
};

export function buildVehicle(kind, color) {
  const T = VEHICLE_TYPES[kind], g = new THREE.Group(), wheels = [];
  const dark = '#1c1d1f';
  const body = [], glass = [], lights = [];
  if (kind === 'jeep') {
    body.push(box(1.9, 0.55, 3.9, color, 0, 0.75, 0), box(1.7, 0.4, 1.5, color, 0, 1.1, -1.2), box(1.8, 0.12, 0.2, dark, 0, 0.55, -2.0),
      box(1.8, 0.9, 1.6, color, 0, 1.45, 0.35), box(1.9, 0.1, 1.7, '#222', 0, 1.95, 0.35), box(1.8, 0.5, 0.9, color, 0, 1.0, 1.55),
      box(0.1, 0.8, 0.1, dark, -0.85, 1.4, 1.15), box(0.1, 0.8, 0.1, dark, 0.85, 1.4, 1.15), box(1.95, 0.18, 0.3, '#2a2a2c', 0, 0.55, -2.05), box(1.9, 0.12, 0.25, '#2a2a2c', 0, 0.55, 2.0));
    glass.push(box(1.62, 0.62, 0.06, '#23384a', 0, 1.6, -0.5, -0.25, 0, 0), box(0.06, 0.55, 1.2, '#23384a', 0.91, 1.55, 0.45), box(0.06, 0.55, 1.2, '#23384a', -0.91, 1.55, 0.45));
    lights.push(box(0.3, 0.2, 0.08, '#fff2b0', -0.65, 1.0, -1.97), box(0.3, 0.2, 0.08, '#fff2b0', 0.65, 1.0, -1.97));
  } else if (kind === 'moto') {
    body.push(box(0.3, 0.35, 0.7, '#2b2e33', 0, 0.55, 0.05), box(0.34, 0.28, 0.5, color, 0, 0.88, -0.2), box(0.3, 0.12, 0.7, '#1b1c1f', 0, 0.8, 0.5), box(0.26, 0.06, 0.45, color, 0, 0.74, 1.0),
      box(0.08, 0.72, 0.08, '#aeb4bc', 0.13, 0.55, -0.82, -0.3, 0, 0), box(0.08, 0.72, 0.08, '#aeb4bc', -0.13, 0.55, -0.82, -0.3, 0, 0), box(0.8, 0.06, 0.06, '#222', 0, 1.05, -0.72),
      box(0.12, 0.08, 0.12, '#111', 0.4, 1.05, -0.72), box(0.12, 0.08, 0.12, '#111', -0.4, 1.05, -0.72), box(0.22, 0.05, 0.4, color, 0, 0.78, -0.95), box(0.2, 0.2, 0.1, '#3a3e46', 0, 0.95, -0.93),
      cyl(0.05, 0.06, 0.8, 8, '#8d96a3', 0.22, 0.38, 0.65, Math.PI / 2, 0, 0), box(0.2, 0.22, 0.3, '#3a3e46', 0, 0.35, -0.1));
    lights.push(box(0.16, 0.14, 0.06, '#fff2b0', 0, 0.97, -1.0), box(0.14, 0.06, 0.04, '#e0342f', 0, 0.75, 1.26));
  } else {
    body.push(box(1.4, 0.3, 3.0, color, 0, 0.7, 0.1), box(1.2, 0.35, 1.0, color, 0, 0.95, -1.0), box(0.9, 0.3, 0.8, '#222', 0, 0.95, 0.9),
      box(0.08, 1.0, 0.08, dark, -0.7, 1.3, -0.1), box(0.08, 1.0, 0.08, dark, 0.7, 1.3, -0.1), box(0.08, 1.0, 0.08, dark, -0.7, 1.3, 1.1), box(0.08, 1.0, 0.08, dark, 0.7, 1.3, 1.1),
      box(1.5, 0.08, 1.4, dark, 0, 1.82, 0.5), box(1.5, 0.08, 0.08, dark, 0, 1.3, -0.15), box(1.0, 0.5, 0.5, dark, 0, 0.9, 1.6));
    lights.push(box(0.25, 0.18, 0.08, '#fff2b0', -0.45, 1.0, -1.55), box(0.25, 0.18, 0.08, '#fff2b0', 0.45, 1.0, -1.55));
  }
  const bm = vcMesh(body); g.add(bm);
  if (glass.length) { const gm = new THREE.Mesh(merge(glass), new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.8 })); g.add(gm); }
  const lm = new THREE.Mesh(merge(lights), new THREE.MeshBasicMaterial({ vertexColors: true })); g.add(lm);
  const ww = T.wheelW || 0.38;
  const wg = merge([part(new THREE.CylinderGeometry(T.wheelR, T.wheelR, ww, 14), '#17181a', 0, 0, 0, 0, 0, Math.PI / 2),
    part(new THREE.CylinderGeometry(T.wheelR * 0.55, T.wheelR * 0.55, ww + 0.02, 8), '#8a8d92', 0, 0, 0, 0, 0, Math.PI / 2)]);
  const slots = kind === 'moto' ? [[0, -0.9, -1], [0, 0.95, 1]] : [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (const sl of slots) {
    const sx = sl[0], sz = kind === 'moto' ? sl[2] : sl[1], piv = new THREE.Group();
    if (kind === 'moto') piv.position.set(0, T.wheelR, sl[1]); else piv.position.set(sx * (T.halfW - 0.1), T.wheelR, sz * (T.halfL - 0.7));
    const w = new THREE.Mesh(wg, vcMat()); w.castShadow = true; piv.add(w); g.add(piv); wheels.push({ piv, w, front: sz < 0 });
  }
  g.userData = { wheels, seat: kind === 'moto' ? new THREE.Vector3(0, 0.98, 0.5) : new THREE.Vector3(-0.42, kind === 'jeep' ? 0.95 : 0.85, kind === 'jeep' ? 0.35 : 0.2), kind };
  return g;
}
