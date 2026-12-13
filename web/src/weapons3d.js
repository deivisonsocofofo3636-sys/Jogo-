// Modelos 3D das armas fictícias. Cano aponta para -Z; origem na empunhadura.
import * as THREE from 'three';
import { box, cyl, vcMesh } from './geo.js';
import { RARITY, WEAPONS } from './config.js';

const DARK = '#26282c', MID = '#3d4046', LIGHT = '#5a5e66', WOOD = '#6e4b2e';

function specs(id, acc) {
  switch (id) {
    case 'viper': return {
      parts: [box(0.042, 0.05, 0.22, DARK, 0, 0.03, -0.07), box(0.036, 0.1, 0.05, MID, 0, -0.04, 0.03, 0.25, 0, 0),
        box(0.044, 0.012, 0.2, acc, 0, 0.058, -0.07), cyl(0.011, 0.011, 0.05, 8, LIGHT, 0, 0.03, -0.2, Math.PI / 2, 0, 0)],
      grip: [0, -0.02, 0.02], fore: [0, 0.0, -0.14], muzzle: -0.23, len: 0.3 };
    case 'zumbido': return {
      parts: [box(0.05, 0.075, 0.34, DARK, 0, 0.04, -0.14), box(0.04, 0.16, 0.05, MID, 0, -0.06, 0.02, 0.15, 0, 0),
        box(0.034, 0.17, 0.045, LIGHT, 0, -0.07, -0.12), box(0.04, 0.05, 0.16, MID, 0, 0.03, 0.15),
        cyl(0.014, 0.014, 0.14, 8, LIGHT, 0, 0.05, -0.38, Math.PI / 2, 0, 0), box(0.05, 0.012, 0.12, acc, 0, 0.082, -0.12)],
      grip: [0, -0.04, 0.02], fore: [0, -0.02, -0.22], muzzle: -0.46, len: 0.6 };
    case 'aurora': return {
      parts: [box(0.055, 0.085, 0.46, DARK, 0, 0.04, -0.2), box(0.04, 0.12, 0.05, MID, 0, -0.07, 0.03, 0.18, 0, 0),
        box(0.04, 0.18, 0.05, LIGHT, 0, -0.1, -0.16, 0.12, 0, 0), box(0.045, 0.09, 0.28, MID, 0, 0.02, 0.28),
        cyl(0.014, 0.014, 0.32, 8, LIGHT, 0, 0.055, -0.58, Math.PI / 2, 0, 0), box(0.05, 0.05, 0.2, MID, 0, 0.0, -0.42),
        box(0.03, 0.03, 0.08, '#111', 0, 0.105, -0.12), box(0.058, 0.012, 0.3, acc, 0, 0.088, -0.18)],
      grip: [0, -0.04, 0.02], fore: [0, -0.01, -0.38], muzzle: -0.76, len: 0.95 };
    case 'trovao': return {
      parts: [box(0.06, 0.08, 0.4, DARK, 0, 0.035, -0.18), cyl(0.02, 0.02, 0.5, 8, LIGHT, 0, 0.05, -0.55, Math.PI / 2, 0, 0),
        cyl(0.026, 0.026, 0.3, 8, MID, 0, -0.005, -0.45, Math.PI / 2, 0, 0), box(0.05, 0.1, 0.3, WOOD, 0, 0.0, 0.26, -0.1, 0, 0),
        box(0.04, 0.1, 0.05, MID, 0, -0.06, 0.04, 0.2, 0, 0), box(0.062, 0.012, 0.3, acc, 0, 0.078, -0.18)],
      grip: [0, -0.04, 0.03], fore: [0, -0.01, -0.36], muzzle: -0.82, len: 1.0 };
    default: return { // falcao (sniper)
      parts: [box(0.055, 0.085, 0.55, DARK, 0, 0.04, -0.2), cyl(0.013, 0.013, 0.55, 8, LIGHT, 0, 0.05, -0.8, Math.PI / 2, 0, 0),
        box(0.045, 0.12, 0.3, MID, 0, 0.0, 0.34, -0.08, 0, 0), box(0.04, 0.12, 0.05, MID, 0, -0.07, 0.04, 0.2, 0, 0),
        cyl(0.03, 0.03, 0.3, 10, '#15171a', 0, 0.12, -0.18, Math.PI / 2, 0, 0), cyl(0.04, 0.04, 0.05, 10, '#15171a', 0, 0.12, -0.34, Math.PI / 2, 0, 0),
        box(0.02, 0.05, 0.02, MID, 0, 0.09, -0.08), box(0.02, 0.05, 0.02, MID, 0, 0.09, -0.3), box(0.058, 0.012, 0.35, acc, 0, 0.088, -0.15),
        box(0.012, 0.14, 0.012, LIGHT, 0.03, -0.12, -0.6, 0.0, 0, -0.5), box(0.012, 0.14, 0.012, LIGHT, -0.03, -0.12, -0.6, 0.0, 0, 0.5)],
      grip: [0, -0.04, 0.03], fore: [0, -0.01, -0.45], muzzle: -1.08, len: 1.3 };
  }
}

// Retorna { mesh, grip, fore, muzzle } — mesh é um único draw call.
export function buildWeapon(id) {
  const acc = RARITY[WEAPONS[id].rarity].color;
  const s = specs(id, acc);
  const mesh = vcMesh(s.parts);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.05, s.muzzle);
  mesh.add(muzzle);
  return { mesh, grip: new THREE.Vector3(...s.grip), fore: new THREE.Vector3(...s.fore), muzzle, len: s.len };
}
