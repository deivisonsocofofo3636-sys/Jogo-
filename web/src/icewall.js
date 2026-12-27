// Parede de Gelo (Gel Wall): o jogador (ou bot) ergue uma parede à sua frente em instantes.
// Tem colisão orientada (bloqueia movimento, tiros, granadas e câmera), vida própria, quebra com dano e some sozinha.
// O estado de cada parede é serializável ({id, o, x, z, yaw, y0, hp, age}) para ser replicado no multiplayer.
import * as THREE from 'three';
import { Audio } from './audio.js';
import { clamp } from './util.js';

import { ICE } from './config.js';
export { ICE };

let shared = null;
function crackTexture(n) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2; g.lineCap = 'round';
  let seed = 7 + n * 31; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 3 + n * 4; k++) { let x = 64 + (R() - 0.5) * 60, y = 64 + (R() - 0.5) * 60, a = R() * 6.28; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 6; s++) { a += (R() - 0.5) * 1.2; x += Math.cos(a) * (10 + R() * 14); y += Math.sin(a) * (10 + R() * 14); g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function frostTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 128, 128); gr.addColorStop(0, '#b9f1ff'); gr.addColorStop(0.5, '#6fd0f0'); gr.addColorStop(1, '#a6e8ff'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  let seed = 99; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${0.05 + R() * 0.2})`; const x = R() * 128, y = R() * 128, w = 6 + R() * 26; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y + R() * 16 - 8); g.lineTo(x + w * 0.5, y + 10 + R() * 12); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function resources() {
  if (shared) return shared;
  const body = new THREE.BoxGeometry(ICE.w, ICE.h, ICE.t); body.translate(0, ICE.h / 2, 0);
  const plane = new THREE.PlaneGeometry(ICE.w * 0.98, ICE.h * 0.98); plane.translate(0, ICE.h / 2, 0);
  shared = {
    body, plane, edges: new THREE.EdgesGeometry(body),
    mat: new THREE.MeshPhongMaterial({ color: 0xffffff, map: frostTexture(), emissive: 0x0f4d68, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.74 }),
    hit: new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.9 }),
    edge: new THREE.LineBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0.85 }),
    crack: [1, 2].map((n) => new THREE.MeshBasicMaterial({ map: crackTexture(n), transparent: true, depthWrite: false, opacity: 0.85 })),
  };
  return shared;
}

export class IceWalls {
  constructor(match) {
    this.m = match; this.list = []; this.nextId = 1; this.col = match.world.col; this.col.clearDyn();
    this.R = resources(); this.group = new THREE.Group(); match.scene.add(this.group);
    // amostra escondida: os shaders da parede compilam no carregamento, sem engasgo na primeira vez
    const warm = new THREE.Group(); warm.visible = false; warm.add(new THREE.Mesh(this.R.body, this.R.mat), new THREE.LineSegments(this.R.edges, this.R.edge), new THREE.Mesh(this.R.plane, this.R.crack[0])); this.group.add(warm);
  }

  count(a) { let n = 0; for (const w of this.list) if (w.owner === a) n++; return n; }

  // Calcula a posição da parede à frente de 'a' (yaw = direção). Retorna null se não houver espaço.
  place(a, yaw) {
    const W = this.m.world, T = W.terrain, fx = -Math.sin(yaw), fz = -Math.cos(yaw), ax = Math.cos(yaw), az = -Math.sin(yaw);
    for (const reach of [ICE.reach, 1.7, 1.35]) {
      const x = a.pos.x + fx * reach, z = a.pos.z + fz * reach;
      const hs = [-0.9, 0, 0.9].map((u) => T.getHeight(x + ax * u * 1.4, z + az * u * 1.4));
      if (hs[1] < -0.35) continue; // água
      if (Math.max(...hs) - Math.min(...hs) > 1.25) continue; // terreno muito irregular
      const y0 = Math.min(...hs) - 0.18; let ok = true;
      for (const u of [-1.2, 0, 1.2]) if (this.col.blocked(x + ax * u, z + az * u, 0.28, y0 + 0.3, 1.2)) { ok = false; break; }
      if (ok) return { x, z, yaw, y0 };
    }
    return null;
  }

  // Cria a parede (também usada pela rede para reproduzir paredes de outros jogadores).
  spawn(def) {
    const R = this.R, g = new THREE.Group(), body = new THREE.Mesh(R.body, R.mat), edges = new THREE.LineSegments(R.edges, R.edge);
    g.add(body, edges);
    const cr = [0, 1].map((k) => { const p = new THREE.Mesh(R.plane, R.crack[0]); p.position.z = (k ? 1 : -1) * (ICE.t / 2 + 0.006); p.rotation.y = k ? 0 : Math.PI; p.visible = false; g.add(p); return p; });
    g.position.set(def.x, def.y0, def.z); g.rotation.y = def.yaw; g.scale.set(0.9, 0.04, 0.9); this.group.add(g);
    const c = this.col.addDyn({ x: def.x, z: def.z, yaw: def.yaw, hw: ICE.w / 2, ht: ICE.t / 2, y0: def.y0, y1: def.y0 + 0.1, ice: true });
    const w = { id: def.id || this.nextId++, owner: def.owner || null, oid: def.oid, x: def.x, z: def.z, yaw: def.yaw, y0: def.y0, hp: def.hp || ICE.hp, age: 0, g, body, edges, cr, c, flash: 0, tier: 0, dying: 0 };
    c.wall = w; this.list.push(w); this.nextId = Math.max(this.nextId, w.id + 1);
    this.fxBuild(w);
    return w;
  }

  fxBuild(w) {
    const m = this.m, fx = m.fx, ax = Math.cos(w.yaw), az = -Math.sin(w.yaw);
    for (const u of [-1.1, 0, 1.1]) fx.burst(w.x + ax * u, w.y0 + 0.25, w.z + az * u, { n: 7, speed: 3.6, spread: 2, up: 0.9, life: 0.6, s0: 0.38, s1: 0.1, color: 0xbff4ff, g: 8, a: 1 });
    fx.burst(w.x, w.y0 + 0.2, w.z, { n: 6, speed: 1.4, spread: 1.6, up: 0.2, life: 0.9, s0: 0.7, s1: 1.6, color: 0xd9f8ff, g: -0.3, a: 0.4 });
    const P = m.player, d = Math.hypot(w.x - P.pos.x, w.z - P.pos.z); Audio.playAt('icebuild', d);
  }

  // Tenta construir (jogador ou bot). Devolve null em caso de sucesso ou o motivo da falha.
  tryBuild(a, yaw) {
    if (!a.alive || a.state !== 'ground') return 'Não é possível agora';
    if (!(a.items.ice > 0)) return 'Sem Paredes de Gelo';
    if (a.iceCd > 0 || a.useT > 0) return 'Aguarde…';
    const pl = this.place(a, yaw == null ? a.yaw : yaw); if (!pl) return 'Sem espaço aqui';
    if (this.count(a) >= ICE.max) this.shatter(this.list.find((w) => w.owner === a)); // limite por jogador: a mais antiga quebra
    a.items.ice--; a.iceCd = ICE.cd; a.buildT = a.buildDur; a.reloadT = 0; a.cancelUse && a.cancelUse();
    const w = this.spawn({ ...pl, owner: a, oid: a.id });
    a.icesBuilt = (a.icesBuilt || 0) + 1;
    return null;
  }

  // Dano em uma parede (tiro, granada). Devolve true se quebrou.
  hurt(w, dmg, at) {
    if (!w || w.dying) return false;
    w.hp -= dmg; w.flash = 0.09;
    const fx = this.m.fx; if (at) fx.impact(at.x, at.y, at.z, 0, 0.5, 0, 'ice');
    const d = Math.hypot(w.x - this.m.player.pos.x, w.z - this.m.player.pos.z); if (Math.random() < 0.6) Audio.playAt('icehit', d);
    if (w.hp <= 0) { this.shatter(w); return true; }
    return false;
  }

  shatter(w) {
    if (!w || w.dying) return; w.dying = 1; const fx = this.m.fx, ax = Math.cos(w.yaw), az = -Math.sin(w.yaw);
    for (const u of [-1.2, -0.4, 0.4, 1.2]) for (const hy of [0.4, 1.3, 2.0]) fx.burst(w.x + ax * u, w.y0 + hy, w.z + az * u, { n: 4, speed: 5.5, spread: 2.2, up: 0.4, life: 0.8, s0: 0.3, s1: 0.06, color: hy > 1 ? 0xe6fbff : 0xa8ecff, g: 11, a: 1 });
    const P = this.m.player, d = Math.hypot(w.x - P.pos.x, w.z - P.pos.z); Audio.playAt('icebreak', d);
    this.col.removeDyn(w.c); this.group.remove(w.g); const i = this.list.indexOf(w); if (i >= 0) this.list.splice(i, 1);
  }

  // Explosão: danifica paredes dentro do raio (a parede protege quem está atrás pois o raycast da granada a respeita).
  explode(x, y, z, radius, maxDmg) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const w = this.list[i], d = Math.hypot(w.x - x, w.z - z) - 1.2; if (d > radius) continue;
      this.hurt(w, maxDmg * 1.3 * Math.pow(1 - clamp(d, 0, radius) / radius, 1.2), null);
    }
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const w = this.list[i]; w.age += dt;
      const k = clamp(w.age / ICE.grow, 0, 1), e = 1 - Math.pow(1 - k, 3), over = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.06 : 1; // sobe do chão com leve "pop"
      let sy = Math.max(0.04, e * over), sxz = 0.9 + 0.1 * e;
      const left = ICE.life - w.age; if (left < 2.2) sy *= Math.max(0.02, left / 2.2); // some derretendo
      if (w.flash > 0) { w.flash -= dt; w.body.material = w.flash > 0 ? this.R.hit : this.R.mat; sxz *= 1 + Math.max(0, w.flash) * 0.12; }
      w.g.scale.set(sxz, sy, sxz); w.c.y1 = w.y0 + ICE.h * Math.min(1, sy);
      const tier = w.hp < ICE.hp * 0.33 ? 2 : w.hp < ICE.hp * 0.66 ? 1 : 0;
      if (tier !== w.tier) { w.tier = tier; for (const p of w.cr) { p.visible = tier > 0; if (tier > 0) p.material = this.R.crack[tier - 1]; } }
      if (left <= 0) this.shatter(w);
    }
  }

  snapshot() { return this.list.map((w) => ({ id: w.id, o: w.oid, x: w.x, z: w.z, yaw: w.yaw, y0: w.y0, hp: w.hp, age: w.age })); }

  dispose() { for (const w of this.list) this.group.remove(w.g); this.list.length = 0; this.col.clearDyn(); this.m.scene.remove(this.group); }
}
