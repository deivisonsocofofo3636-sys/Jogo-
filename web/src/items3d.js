// Modelos 3D dos itens no chão (cores por vértice, 1 geometria por variante).
import * as THREE from 'three';
import { box, cyl, sph, merge, part } from './geo.js';
import { weaponGeo } from './weapons3d.js';
import { AMMO } from './config.js';

const LV = ['', '#7fb2e0', '#4f86d8', '#a45bf2'];
const halo = (c, r = 0.34) => cyl(r, r, 0.018, 16, c, 0, -0.2, 0);

export function variantKey(it) {
  return it.kind === 'weapon' ? 'w:' + it.id : it.kind === 'ammo' ? 'a:' + it.type : it.kind === 'vest' ? 'v:' + it.lvl : it.kind === 'helmet' ? 'h:' + it.lvl : it.kind === 'att' ? 't:' + it.id : 'c:' + it.id;
}

export function itemScale(it) { return it.kind === 'weapon' ? 1 : 1.55; }

function attGeo(it, color) {
  if (it.id === 'silencer') return merge([halo(color, 0.24), cyl(0.07, 0.07, 0.34, 12, '#5b6370', 0, 0, 0, 0, 0, Math.PI / 2), cyl(0.075, 0.075, 0.04, 12, '#2a2e35', 0.17, 0, 0, 0, 0, Math.PI / 2), cyl(0.075, 0.075, 0.04, 12, '#2a2e35', -0.17, 0, 0, 0, 0, Math.PI / 2), cyl(0.074, 0.074, 0.03, 12, '#9aa3b0', 0.05, 0, 0, 0, 0, Math.PI / 2), cyl(0.074, 0.074, 0.03, 12, '#9aa3b0', -0.06, 0, 0, 0, 0, Math.PI / 2)]);
  if (it.id === 'sight') return merge([halo(color, 0.24), box(0.3, 0.05, 0.12, '#2a2e35', 0, -0.1, 0), box(0.04, 0.2, 0.12, '#2a2e35', -0.13, 0, 0), box(0.04, 0.2, 0.12, '#2a2e35', 0.13, 0, 0), box(0.3, 0.04, 0.12, '#2a2e35', 0, 0.1, 0), box(0.22, 0.15, 0.02, '#3fe0ff', 0, 0, 0), box(0.02, 0.07, 0.025, '#ff3b3b', 0, 0, 0.012)]);
  return merge([halo(color, 0.24), box(0.14, 0.32, 0.2, '#2a2e35', 0, 0, 0, 0, 0, 0.18), box(0.15, 0.06, 0.21, '#f2c230', 0.02, -0.12, 0, 0, 0, 0.18), box(0.15, 0.06, 0.21, '#f2c230', -0.02, 0.1, 0, 0, 0, 0.18), box(0.1, 0.05, 0.22, '#c9ced4', 0.02, 0.17, 0, 0, 0, 0.18)]);
}

export function itemGeo(it, color) {
  if (it.kind === 'att') return attGeo(it, color);
  if (it.kind === 'weapon') return merge([weaponGeo(it.id), cyl(0.3, 0.3, 0.016, 16, color, 0, -0.14, -0.1)]);
  if (it.kind === 'ammo') {
    const c = AMMO[it.type].color, big = it.type === 'heavy', shell = it.type === 'shell', parts = [halo(color, 0.26), box(0.34, 0.17, 0.24, '#4a5238', 0, -0.08, 0), box(0.36, 0.035, 0.26, '#5f6a48', 0, 0.025, 0), box(0.345, 0.05, 0.245, c, 0, -0.1, 0), box(0.1, 0.025, 0.012, '#e8e8e0', 0, -0.07, 0.125)];
    for (let k = 0; k < 5; k++) parts.push(cyl(shell ? 0.03 : 0.022, shell ? 0.03 : 0.022, big ? 0.16 : shell ? 0.1 : 0.12, 7, shell ? '#e0382c' : '#e0b23a', -0.12 + k * 0.06, 0.1, 0), cyl(0.0, shell ? 0.03 : 0.022, 0.04, 7, shell ? '#d9b23a' : '#c97a3a', -0.12 + k * 0.06, 0.1 + (big ? 0.1 : shell ? 0.07 : 0.08), 0));
    return merge(parts);
  }
  if (it.kind === 'vest') {
    const c = LV[it.lvl], dk = '#2b3038';
    return merge([halo(color, 0.3), box(0.38, 0.42, 0.14, dk, 0, 0, 0), box(0.3, 0.3, 0.03, c, 0, 0.02, -0.085), box(0.1, 0.09, 0.03, '#e8e8e0', 0, 0.06, -0.1), box(0.07, 0.4, 0.15, '#3a414b', -0.13, 0.31 - 0.1, 0), box(0.07, 0.4, 0.15, '#3a414b', 0.13, 0.31 - 0.1, 0),
      box(0.4, 0.05, 0.16, '#ff7a1f', 0, -0.14, 0), box(0.07, 0.1, 0.05, dk, -0.1, -0.06, -0.1), box(0.07, 0.1, 0.05, dk, 0.1, -0.06, -0.1), box(0.14, 0.13, 0.12, dk, 0, 0.26, 0.0), box(0.12, 0.04, 0.12, '#ff7a1f', 0, 0.34, 0)]);
  }
  if (it.kind === 'helmet') {
    const c = LV[it.lvl];
    return merge([halo(color, 0.3), sph(0.2, '#3f4b36', 0, 0.0, 0, 1, 0.85, 1.08), box(0.36, 0.035, 0.1, '#2a3224', 0, -0.07, -0.18), box(0.3, 0.07, 0.04, '#15181c', 0, -0.03, -0.205), box(0.06, 0.2, 0.34, c, 0, 0.12, 0), box(0.1, 0.06, 0.06, '#ff7a1f', 0, 0.1, -0.2), box(0.04, 0.12, 0.05, '#2a3224', -0.2, -0.03, 0.0), box(0.04, 0.12, 0.05, '#2a3224', 0.2, -0.03, 0.0)]);
  }
  if (it.id === 'bandage') return merge([halo(color, 0.24), cyl(0.12, 0.12, 0.15, 14, '#f6f6f0', 0, 0, 0), cyl(0.123, 0.123, 0.05, 14, '#e23b3b', 0, 0.0, 0), cyl(0.05, 0.05, 0.152, 10, '#d8d8d0', 0, 0, 0), box(0.1, 0.015, 0.2, '#f6f6f0', 0.14, -0.06, 0.1, 0, 0.5, 0), box(0.1, 0.055, 0.2, '#e23b3b', 0, 0.12, 0, 0, 0, 0)].slice(0, 5));
  if (it.id === 'medkit') return merge([halo(color, 0.3), box(0.36, 0.25, 0.14, '#e23b3b', 0, 0, 0), box(0.37, 0.03, 0.145, '#b8261f', 0, 0.06, 0), box(0.16, 0.06, 0.145, '#ffffff', 0, 0.02, 0), box(0.06, 0.16, 0.145, '#ffffff', 0, 0.02, 0), box(0.16, 0.04, 0.05, '#c9ced4', 0, 0.15, 0), box(0.025, 0.04, 0.15, '#c9ced4', -0.07, 0.13, 0), box(0.025, 0.04, 0.15, '#c9ced4', 0.07, 0.13, 0), box(0.04, 0.05, 0.02, '#f2b632', -0.13, 0.06, -0.08), box(0.04, 0.05, 0.02, '#f2b632', 0.13, 0.06, -0.08)]);
  if (it.id === 'ice') return merge([halo(color, 0.3), box(0.3, 0.34, 0.12, '#8fe3ff', 0, 0, 0), box(0.32, 0.03, 0.13, '#eafcff', 0, 0.18, 0), box(0.32, 0.03, 0.13, '#eafcff', 0, -0.18, 0), box(0.08, 0.2, 0.125, '#ffffff', -0.07, 0.0, 0, 0, 0, 0.25), box(0.04, 0.12, 0.125, '#d4f6ff', 0.06, 0.05, 0, 0, 0, -0.3), part(new THREE.ConeGeometry(0.06, 0.2, 4), '#b8f0ff', 0.12, 0.28, 0), part(new THREE.ConeGeometry(0.05, 0.16, 4), '#e4fbff', -0.1, 0.26, 0, 0, 0, 0.2)]);
  if (it.id === 'grenade') return merge([halo(color, 0.24), sph(0.13, '#566b3a', 0, 0, 0, 1, 1.15, 1), cyl(0.09, 0.09, 0.04, 10, '#2e3a22', 0, 0.0, 0), box(0.1, 0.03, 0.04, '#c9ced4', 0.0, 0.17, 0), cyl(0.04, 0.05, 0.05, 8, '#8e949c', 0, 0.15, 0), box(0.06, 0.04, 0.02, '#ff9a2e', 0, 0.06, -0.125), box(0.02, 0.1, 0.06, '#c9ced4', 0.09, 0.14, 0, 0, 0, -0.5)]);
  return merge([halo(color, 0.22), cyl(0.09, 0.09, 0.27, 12, '#2fd27a', 0, 0, 0), cyl(0.092, 0.092, 0.1, 12, '#ffd23a', 0, 0.0, 0), cyl(0.075, 0.09, 0.03, 12, '#c9ced4', 0, 0.15, 0), cyl(0.06, 0.06, 0.02, 12, '#8e949c', 0, 0.17, 0), box(0.05, 0.16, 0.02, '#1b1f24', 0, 0.0, -0.094, 0, 0, 0.35), box(0.05, 0.16, 0.02, '#1b1f24', 0, 0.0, 0.094, 0, 0, -0.35)]);
}
