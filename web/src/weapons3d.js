// Modelos 3D das armas fictícias. Cano aponta para -Z; origem na empunhadura.
import * as THREE from 'three';
import { box, cyl, merge, vcMesh } from './geo.js';
import { RARITY, WEAPONS } from './config.js';

const DARK = '#2c2f36', MID = '#464b55', LIGHT = '#98a1ae', WOOD = '#8a5a30', ORANGE = '#ff7a1f', GOLD = '#f2b632', RED = '#e0382c';

function specs(id, acc) {
  switch (id) {
    case 'viper': return {
      parts: [box(0.044, 0.055, 0.23, '#3a3e47', 0, 0.03, -0.07), box(0.046, 0.014, 0.23, '#c9ced6', 0, 0.062, -0.07), box(0.036, 0.11, 0.05, MID, 0, -0.045, 0.03, 0.25, 0, 0),
        box(0.04, 0.02, 0.055, GOLD, 0, -0.1, 0.045, 0.25, 0, 0), box(0.03, 0.012, 0.07, DARK, 0, -0.018, -0.03), box(0.012, 0.03, 0.012, DARK, 0, -0.0, -0.045),
        box(0.012, 0.014, 0.012, RED, 0, 0.078, -0.17), box(0.03, 0.014, 0.012, DARK, 0, 0.078, 0.03), box(0.048, 0.01, 0.2, acc, 0, 0.068, -0.07),
        cyl(0.012, 0.012, 0.06, 8, LIGHT, 0, 0.03, -0.22, Math.PI / 2, 0, 0)],
      grip: [0, -0.02, 0.02], fore: [0, 0.0, -0.14], muzzle: -0.25, len: 0.3 };
    case 'zumbido': return {
      parts: [box(0.052, 0.078, 0.34, '#2f3238', 0, 0.04, -0.14), box(0.056, 0.05, 0.16, ORANGE, 0, 0.03, -0.27), box(0.04, 0.16, 0.05, MID, 0, -0.06, 0.02, 0.15, 0, 0),
        box(0.034, 0.19, 0.045, ORANGE, 0, -0.08, -0.12, 0.1, 0, 0), box(0.042, 0.055, 0.17, MID, 0, 0.03, 0.15), box(0.044, 0.07, 0.03, DARK, 0, 0.03, 0.245),
        cyl(0.015, 0.015, 0.14, 8, LIGHT, 0, 0.05, -0.38, Math.PI / 2, 0, 0), cyl(0.022, 0.022, 0.05, 8, DARK, 0, 0.05, -0.45, Math.PI / 2, 0, 0),
        box(0.052, 0.014, 0.3, acc, 0, 0.085, -0.12), box(0.014, 0.025, 0.014, DARK, 0, 0.1, -0.3), box(0.03, 0.02, 0.014, DARK, 0, 0.1, 0.0)],
      grip: [0, -0.04, 0.02], fore: [0, -0.02, -0.22], muzzle: -0.48, len: 0.6 };
    case 'aurora': return {
      parts: [box(0.058, 0.088, 0.46, '#30343b', 0, 0.04, -0.2), box(0.062, 0.07, 0.26, ORANGE, 0, 0.03, -0.45), box(0.042, 0.12, 0.05, MID, 0, -0.07, 0.03, 0.18, 0, 0),
        box(0.04, 0.19, 0.052, '#3d424a', 0, -0.1, -0.16, 0.14, 0, 0), box(0.04, 0.02, 0.054, ORANGE, 0, -0.2, -0.14, 0.14, 0, 0), box(0.048, 0.1, 0.3, '#3d424a', 0, 0.01, 0.3, -0.05, 0, 0),
        box(0.052, 0.12, 0.03, DARK, 0, 0.0, 0.46), cyl(0.014, 0.014, 0.32, 8, LIGHT, 0, 0.055, -0.62, Math.PI / 2, 0, 0), cyl(0.025, 0.025, 0.07, 8, DARK, 0, 0.055, -0.77, Math.PI / 2, 0, 0),
        box(0.034, 0.034, 0.1, '#15171a', 0, 0.115, -0.12), cyl(0.022, 0.022, 0.012, 8, '#4fe0ff', 0, 0.115, -0.175, Math.PI / 2, 0, 0), box(0.06, 0.012, 0.42, acc, 0, 0.092, -0.2),
        box(0.014, 0.03, 0.014, DARK, 0, 0.1, -0.7), box(0.036, 0.03, 0.02, DARK, 0, 0.098, 0.04)],
      grip: [0, -0.04, 0.02], fore: [0, -0.01, -0.38], muzzle: -0.8, len: 0.95 };
    case 'trovao': return {
      parts: [box(0.062, 0.085, 0.4, '#2b2d31', 0, 0.035, -0.18), cyl(0.021, 0.021, 0.52, 8, LIGHT, 0, 0.055, -0.56, Math.PI / 2, 0, 0),
        cyl(0.028, 0.028, 0.3, 8, MID, 0, -0.005, -0.45, Math.PI / 2, 0, 0), box(0.056, 0.07, 0.2, WOOD, 0, -0.008, -0.45), box(0.052, 0.11, 0.32, WOOD, 0, 0.0, 0.27, -0.1, 0, 0),
        box(0.054, 0.12, 0.03, DARK, 0, -0.01, 0.43, -0.1, 0, 0), box(0.04, 0.1, 0.05, MID, 0, -0.06, 0.04, 0.2, 0, 0),
        cyl(0.012, 0.012, 0.05, 8, RED, -0.036, 0.04, -0.06, 0, 0, Math.PI / 2), cyl(0.012, 0.012, 0.05, 8, RED, -0.036, 0.04, -0.1, 0, 0, Math.PI / 2), cyl(0.012, 0.012, 0.05, 8, RED, -0.036, 0.04, -0.14, 0, 0, Math.PI / 2),
        cyl(0.03, 0.03, 0.035, 8, DARK, 0, 0.055, -0.83, Math.PI / 2, 0, 0), box(0.064, 0.012, 0.3, acc, 0, 0.082, -0.18), box(0.014, 0.025, 0.014, GOLD, 0, 0.082, -0.8)],
      grip: [0, -0.04, 0.03], fore: [0, -0.01, -0.36], muzzle: -0.85, len: 1.0 };
    default: return { // falcao (sniper)
      parts: [box(0.056, 0.088, 0.55, '#4b5b3a', 0, 0.04, -0.2), cyl(0.014, 0.014, 0.58, 8, '#2c2f36', 0, 0.05, -0.82, Math.PI / 2, 0, 0), cyl(0.03, 0.03, 0.06, 8, DARK, 0, 0.05, -1.12, Math.PI / 2, 0, 0),
        box(0.046, 0.13, 0.32, '#3c4a2e', 0, 0.0, 0.34, -0.08, 0, 0), box(0.05, 0.04, 0.08, DARK, 0, -0.03, 0.5), box(0.04, 0.12, 0.05, MID, 0, -0.07, 0.04, 0.2, 0, 0), box(0.034, 0.1, 0.05, DARK, 0, -0.06, -0.12),
        cyl(0.031, 0.031, 0.32, 10, '#15171a', 0, 0.125, -0.18, Math.PI / 2, 0, 0), cyl(0.045, 0.045, 0.06, 10, '#15171a', 0, 0.125, -0.36, Math.PI / 2, 0, 0), cyl(0.04, 0.04, 0.05, 10, '#15171a', 0, 0.125, 0.0, Math.PI / 2, 0, 0),
        cyl(0.036, 0.036, 0.012, 10, '#4fe0ff', 0, 0.125, -0.395, Math.PI / 2, 0, 0), box(0.02, 0.05, 0.02, MID, 0, 0.09, -0.08), box(0.02, 0.05, 0.02, MID, 0, 0.09, -0.3), box(0.056, 0.012, 0.35, acc, 0, 0.088, -0.15),
        box(0.012, 0.15, 0.012, LIGHT, 0.034, -0.12, -0.6, 0.0, 0, -0.5), box(0.012, 0.15, 0.012, LIGHT, -0.034, -0.12, -0.6, 0.0, 0, 0.5), box(0.034, 0.03, 0.08, ORANGE, 0.0, 0.035, 0.1)],
      grip: [0, -0.04, 0.03], fore: [0, -0.01, -0.45], muzzle: -1.15, len: 1.3 };
  }
}

// geometria fundida de uma arma (usada pelos itens no chão)
export function weaponGeo(id) { return merge(specs(id, RARITY[WEAPONS[id].rarity].color).parts); }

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
