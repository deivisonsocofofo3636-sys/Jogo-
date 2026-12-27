// Granadas: arremesso balístico, quique em paredes/terreno, pavio de 2,5 s e explosão em área (com oclusão por paredes).
import * as THREE from 'three';
import { box, cyl, sph, merge } from './geo.js';
import { Audio } from './audio.js';
import { noise } from './combat.js';
import { clamp } from './util.js';

import { NADE } from './config.js';
export const { G, FUSE, RADIUS, MAXDMG } = NADE;
let geo = null;
function nadeGeo() {
  if (!geo) geo = merge([sph(0.11, '#566b3a', 0, 0, 0, 1, 1.15, 1), cyl(0.08, 0.08, 0.035, 10, '#2e3a22'), cyl(0.035, 0.045, 0.05, 8, '#8e949c', 0, 0.14, 0), box(0.02, 0.1, 0.05, '#c9ced4', 0.08, 0.12, 0, 0, 0, -0.5), box(0.05, 0.035, 0.02, '#ff9a2e', 0, 0.05, -0.11)]);
  return geo;
}

export class Grenades {
  constructor(match) {
    this.m = match; this.list = []; this.pool = [];
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.warm = new THREE.Mesh(nadeGeo(), this.mat); this.warm.visible = false; match.scene.add(this.warm); // compila o shader no carregamento
  }

  mesh() {
    let g = this.pool.pop();
    if (!g) { g = new THREE.Mesh(nadeGeo(), this.mat); g.castShadow = false; g.frustumCulled = false; }
    g.visible = true; this.m.scene.add(g); return g;
  }

  // dir normalizada; devolve a granada criada
  throwFrom(by, x, y, z, dx, dy, dz, speed) {
    const g = { mesh: this.mesh(), x, y, z, vx: dx * speed, vy: dy * speed, vz: dz * speed, t: 0, by, rest: false, spin: 6 + Math.random() * 4 };
    g.mesh.position.set(x, y, z); this.list.push(g);
    if (by.isPlayer) Audio.play('throw'); else { const d = Math.hypot(by.pos.x - this.m.player.pos.x, by.pos.z - this.m.player.pos.z); Audio.playAt('throw', d); }
    return g;
  }

  update(dt) {
    const W = this.m.world;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const g = this.list[i]; g.t += dt;
      if (!g.rest) {
        g.vy -= G * dt;
        const sx = g.vx * dt, sy = g.vy * dt, sz = g.vz * dt, L = Math.hypot(sx, sy, sz);
        let moved = false;
        if (L > 1e-5) {
          const t = W.col.raycast(g.x, g.y, g.z, sx / L, sy / L, sz / L, L + 0.1);
          if (t < L + 0.1) {
            const Lh = Math.hypot(sx, sz); let wall = false;
            if (Lh > 1e-5) { const th = W.col.raycast(g.x, g.y, g.z, sx / Lh, 0, sz / Lh, Lh + 0.1); wall = th < Lh + 0.1; if (wall) { const k = Math.max(0, th - 0.12) / Lh; g.x += sx * k; g.z += sz * k; } }
            const sp = Math.hypot(g.vx, g.vy, g.vz);
            if (wall) { g.vx *= -0.4; g.vz *= -0.4; g.vy *= 0.8; }
            else { g.x += (sx / L) * Math.max(0, t - 0.08); g.y += (sy / L) * Math.max(0, t - 0.08); g.z += (sz / L) * Math.max(0, t - 0.08); g.vy = -g.vy * 0.35; g.vx *= 0.7; g.vz *= 0.7; if (Math.abs(g.vy) < 1.6) g.vy = 0; }
            if (sp > 4) Audio.playAt('bounce', Math.hypot(g.x - this.m.player.pos.x, g.z - this.m.player.pos.z));
            moved = true;
          }
        }
        if (!moved) { g.x += sx; g.y += sy; g.z += sz; }
        const gh = W.height(g.x, g.z) + 0.11;
        if (g.y < gh) { g.y = gh; if (g.vy < 0) g.vy = Math.abs(g.vy) > 1.6 ? -g.vy * 0.35 : 0; g.vx *= 0.7; g.vz *= 0.7; }
        if (g.vy === 0 && Math.hypot(g.vx, g.vz) < 0.5) { g.rest = true; g.vx = g.vz = 0; }
        else if (g.vy === 0) { const f = Math.max(0, 1 - 4 * dt); g.vx *= f; g.vz *= f; }
        g.mesh.rotation.x += g.spin * dt; g.mesh.rotation.z += g.spin * 0.6 * dt;
      }
      const B = this.m.boss; if (B && B.alive && !g.bounced && B.distTo(g.x, g.y, g.z) < 0.3) { g.bounced = true; g.vx *= -0.15; g.vz *= -0.15; if (g.vy > 0) g.vy = 0; } // bate no monstro e cai aos pés dele
      g.mesh.position.set(g.x, g.y, g.z);
      if (g.t >= FUSE) { this.explode(g); this.release(g); this.list.splice(i, 1); }
    }
  }

  release(g) { this.m.scene.remove(g.mesh); g.mesh.visible = false; this.pool.push(g.mesh); }

  explode(g) {
    const m = this.m, W = m.world, P = m.player;
    m.fx.explosion(g.x, g.y, g.z);
    const dp = Math.hypot(g.x - P.pos.x, g.z - P.pos.z); Audio.playAt('boom', dp * 0.5);
    noise(m, g.x, g.z, 170, g.by); if (m.ice) m.ice.explode(g.x, g.y, g.z, RADIUS, MAXDMG);
    if (m.pc) m.pc.shake = Math.max(m.pc.shake || 0, clamp(1 - dp / 45, 0, 1));
    if (m.boss) m.boss.blast(g.x, g.y, g.z, RADIUS, MAXDMG, g.by);
    for (const a of m.actors) {
      if (!a.alive || a.state === 'plane') continue;
      if (g.by && a !== g.by && a.team === g.by.team) continue;
      const cy = a.pos.y + (a.state === 'vehicle' ? 1.0 : a.prone ? 0.3 : a.crouch ? 0.7 : 1.0), dx = a.pos.x - g.x, dy = cy - g.y, dz = a.pos.z - g.z, d = Math.hypot(dx, dy, dz);
      if (d > RADIUS) continue;
      if (d > 2.2) { const t = W.col.raycast(g.x, g.y + 0.2, g.z, dx / d, dy / d, dz / d, d); if (t < d - 0.7) continue; }
      const k = 1 - d / RADIUS, dmg = MAXDMG * Math.pow(k, 1.35);
      if (dmg < 1) continue;
      const done = a.hurt(m, dmg, g.by, false, 'Granada');
      if (g.by) { g.by.dmgDealt += done; if (g.by.isPlayer && a !== g.by) m.hitMarker({ head: false, kill: !a.alive }); }
    }
  }

  clear() { for (const g of this.list) this.release(g); this.list.length = 0; }
}
