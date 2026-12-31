// Clima da partida: céu limpo, névoa ou chuva (partículas de chuva ao redor da câmera, céu mais escuro e visão reduzida).
import * as THREE from 'three';
import { Audio } from './audio.js';

export const WEATHERS = {
  clear: { id: 'clear', name: 'Céu limpo', fogK: 1, dim: 1, gray: 0, rain: 0 },
  fog:   { id: 'fog',   name: 'Névoa',     fogK: 0.45, dim: 0.85, gray: 0.5, rain: 0 },
  rain:  { id: 'rain',  name: 'Chuva',     fogK: 0.62, dim: 0.62, gray: 0.6, rain: 1 },
  storm: { id: 'storm', name: 'Tempestade', fogK: 0.8, dim: 0.55, gray: 0.85, rain: 1 }, // só na Guerra do Dragão
};
export function rollWeather() { const x = Math.random(); return x < 0.55 ? 'clear' : x < 0.78 ? 'fog' : 'rain'; }

const W = 70, H = 40;

export class Weather {
  constructor(scene, count = 700) {
    this.scene = scene; this.kind = WEATHERS.clear; this.N = count;
    this.px = new Float32Array(count); this.py = new Float32Array(count); this.pz = new Float32Array(count);
    for (let i = 0; i < count; i++) { this.px[i] = (Math.random() - 0.5) * W; this.py[i] = Math.random() * H - 10; this.pz[i] = (Math.random() - 0.5) * W; }
    this.pos = new Float32Array(count * 6);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb8cfe6, transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
  }

  set(kind, sky) {
    this.kind = WEATHERS[kind] || WEATHERS.clear; this.mesh.visible = this.kind.rain > 0;
    sky.setWeather(this.kind); Audio.rain(this.kind.rain);
  }

  update(dt, camPos) {
    if (!this.kind.rain) return;
    const g = this.mesh.geometry, p = this.pos;
    for (let i = 0; i < this.N; i++) {
      this.py[i] -= 38 * dt; if (this.py[i] < -10) { this.py[i] += H; this.px[i] = (Math.random() - 0.5) * W; this.pz[i] = (Math.random() - 0.5) * W; }
      const o = i * 6; p[o] = this.px[i]; p[o + 1] = this.py[i]; p[o + 2] = this.pz[i]; p[o + 3] = this.px[i] + 0.12; p[o + 4] = this.py[i] + 0.9; p[o + 5] = this.pz[i];
    }
    g.attributes.position.needsUpdate = true; this.mesh.position.copy(camPos);
  }

  dispose(sky) {
    this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose();
    sky.setWeather(WEATHERS.clear); Audio.rain(0);
  }
}
