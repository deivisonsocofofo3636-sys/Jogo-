// Zona segura: fases com espera + fechamento; parede azul visível; dano fora do círculo.
import * as THREE from 'three';
import { ZONE_PHASES, MAP } from './config.js';
import { lerp } from './util.js';
import { Audio } from './audio.js';

export class Zone {
  constructor(scene, world) {
    this.world = world; this.scene = scene;
    const g = new THREE.CylinderGeometry(1, 1, 500, 96, 1, true); g.translate(0, 220, 0);
    this.wall = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x2f7dff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    const ring = new THREE.RingGeometry(0.985, 1, 128); ring.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0x7fb4ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    this.wall.frustumCulled = false; this.ring.frustumCulled = false; scene.add(this.wall, this.ring);
    this.reset();
  }

  reset() {
    this.phase = -1; this.state = 'idle'; this.t = 0; this.cur = { x: 0, z: 0, r: MAP.playR + 60 }; this.from = { ...this.cur }; this.to = { ...this.cur };
    this.dmg = 0; this.started = false; this.apply();
  }

  start() { this.started = true; this.nextPhase(); }

  nextPhase() {
    this.phase++;
    if (this.phase >= ZONE_PHASES.length) { this.state = 'done'; return; }
    const P = ZONE_PHASES[this.phase], c = this.cur;
    let tx = c.x, tz = c.z;
    for (let i = 0; i < 14; i++) { // novo centro dentro do círculo atual, em terra firme
      const a = Math.random() * 6.28, d = Math.random() * Math.max(0, c.r - P.r) * 0.85, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      if (this.world.height(x, z) > 1.5) { tx = x; tz = z; break; }
    }
    this.from = { ...this.cur }; this.to = { x: tx, z: tz, r: P.r }; this.state = 'wait'; this.t = P.wait; this.dmg = P.dmg;
    if (this.phase > 0) Audio.play('zone');
    if (this.onPhase) this.onPhase(this.phase, 'wait');
  }

  inside(x, z, margin = 0) { return Math.hypot(x - this.cur.x, z - this.cur.z) <= this.cur.r - margin; }
  distOutside(x, z) { return Math.hypot(x - this.cur.x, z - this.cur.z) - this.cur.r; }

  update(dt) {
    if (!this.started || this.state === 'done' || this.state === 'idle') { this.apply(); return; }
    const P = ZONE_PHASES[this.phase];
    this.t -= dt;
    if (this.state === 'wait' && this.t <= 0) { this.state = 'shrink'; this.t = P.shrink; this.from = { ...this.cur }; if (this.onPhase) this.onPhase(this.phase, 'shrink'); }
    else if (this.state === 'shrink') {
      const k = 1 - Math.max(0, this.t) / P.shrink;
      this.cur.x = lerp(this.from.x, this.to.x, k); this.cur.z = lerp(this.from.z, this.to.z, k); this.cur.r = lerp(this.from.r, this.to.r, k);
      if (this.t <= 0) { this.cur = { ...this.to }; this.nextPhase(); }
    }
    this.apply();
  }

  apply() {
    this.wall.position.set(this.cur.x, 0, this.cur.z); this.wall.scale.set(this.cur.r, 1, this.cur.r);
    this.ring.position.set(this.cur.x, 0.5, this.cur.z); this.ring.scale.set(this.cur.r, 1, this.cur.r);
  }

  setVisible(v) { this.wall.visible = this.ring.visible = v; }
}
