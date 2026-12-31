// Guerra do Dragão: torretas antiaéreas, caças e mísseis que os combatentes usam contra o chefe.
import * as THREE from 'three';
import { box, cyl, merge, vcMat } from '../geo.js';
import { jetParts, JET_Y } from './arena.js';
import { WAR, TOWERS, DMG, JET_HP, TURRET_HP, JET_BACK, TURRET_BACK, surfaceAt } from './layout.js';
import { rayActors } from '../combat.js';
import { Audio } from '../audio.js';
import { clamp } from '../util.js';

export const TURRET_NAME = 'Torreta antiaérea', JET_GUN = 'Canhão do caça', MISSILE = 'Míssil';
export const HEAVY = [TURRET_NAME, JET_GUN, MISSILE]; // furam o couro do dragão
const AIR_R = 820, MIS_CD = 6;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a) => (Math.random() - 0.5) * a;
export const dirOf = (yaw, pitch, out) => { const cp = Math.cos(pitch); return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp); };

// tiro instantâneo das armas montadas, do ponto (ox,oy,oz) na direção d
function strike(m, a, ox, oy, oz, d, range, dmg, name, muzzle, color) {
  const tw = m.world.col.raycast(ox, oy, oz, d.x, d.y, d.z, range);
  const h = rayActors(m, a, ox, oy, oz, d.x, d.y, d.z, Math.min(tw, range));
  const t = h.actor ? h.t : Math.min(tw, range);
  _b.set(ox + d.x * t, oy + d.y * t, oz + d.z * t);
  m.fx.tracer(muzzle, _b, color);
  if (a.isPlayer) a.shots++;
  if (h.actor) {
    const done = h.actor.hurt(m, dmg, a, false, name);
    if (done <= 0) return;
    a.dmgDealt += done; m.fx.impact(_b.x, _b.y, _b.z, -d.x, 0.3, -d.z, 'blood');
    if (a.isPlayer) { a.hits++; m.hitMarker({ head: false, kill: !h.actor.alive, dmg: done }); }
  } else if (t < range - 1) m.fx.impact(_b.x, _b.y, _b.z, -d.x * 0.5, 0.8, -d.z * 0.5, 'metal');
}

class Mount {
  constructor(war, kind, max, back) {
    this.war = war; this.kind = kind; this.hp = this.max = max; this.back = back; this.down = 0; this.user = null; this.smokeT = 0;
    this.pos = new THREE.Vector3(); this.group = new THREE.Group(); war.arena.group.add(this.group);
  }
  get free() { return !this.user && this.hp > 0; }
  enter(a) {
    if (!this.free) return false;
    const m = this.war.m;
    this.user = a; a.mount = this; a.state = 'mount'; a.vel.set(0, 0, 0); a.speed = 0; a.cancelUse(); a.reloadT = 0; a.emote = null; a.setStance('stand'); a.onGround = true; a.chute.visible = false;
    if (a.isPlayer) { m.hud.toggleEmotes(false); m.hud.setMode('mount'); if (m.hud.root) m.hud.root.dataset.mount = this.kind; m.pc.scoped = false; m.pc.prompt = null; Audio.play('click'); }
    return true;
  }
  release() {
    const a = this.user; if (!a) return null;
    this.user = null; a.mount = null; a.root.visible = true; a.char.root.visible = true;
    const root = this.war.m.hud.root; if (a.isPlayer && root) delete root.dataset.mount;
    return a;
  }
  hurt(match, a, dmg, src, name) {
    if (this.hp <= 0) return 0;
    this.hp -= dmg;
    if (a) { a.flash = 0.15; a.lastHitT = match.time; match.onDamage(a, src, dmg, false); }
    if (this.hp <= 0) this.destroy(src, name);
    return dmg;
  }
  destroy(src, name) {
    const m = this.war.m; this.hp = 0; this.down = this.back;
    m.fx.explosion(this.pos.x, this.pos.y + 1, this.pos.z); Audio.playAt('boom', this.pos.distanceTo(m.player.pos));
    const a = this.release();
    if (a) { this.eject(a); a.safeT = 0; a.hurt(m, 25, src, false, name || 'explosão', true); }
  }
  smoke(dt, y = 1.5) {
    this.smokeT -= dt; if (this.smokeT > 0) return; this.smokeT = 0.18;
    this.war.m.fx.burst(this.pos.x, this.pos.y + y, this.pos.z, { n: 2, speed: 0.6, spread: 1.6, up: 1.8, life: 1.6, s0: 1.2, s1: 3.6, color: 0x2e3238, g: -1.2, a: 0.6 });
  }
}

// ---------- torreta antiaérea ----------
export class Turret extends Mount {
  constructor(war, t) {
    super(war, 'turret', TURRET_HP, TURRET_BACK);
    this.pos.set(t.x, surfaceAt(t.x, t.z), t.z); this.yaw = Math.atan2(-t.x, -t.z); this.pitch = 0.3; this.cool = 0; this.side = 1; this.camDist = 11;
    this.group.position.copy(this.pos);
    const base = new THREE.Mesh(merge([cyl(2.1, 2.5, 0.8, 12, '#4b535c', 0, 0.4, 0), cyl(0.9, 1.1, 1.2, 10, '#6a737d', 0, 1.3, 0), cyl(2.52, 2.52, 0.18, 12, '#c99a2e', 0, 0.2, 0)]), vcMat());
    this.head = new THREE.Group(); this.head.position.y = 2;
    const yoke = new THREE.Mesh(merge([box(2.3, 0.35, 2.6, '#5c6670', 0, 0, 0.3), box(0.25, 1.4, 1.2, '#6b7580', -1, 0.7, -0.1), box(0.25, 1.4, 1.2, '#6b7580', 1, 0.7, -0.1), box(0.8, 0.3, 0.8, '#2b3038', 0, 0.3, 1.45), box(0.8, 0.9, 0.16, '#2b3038', 0, 0.85, 1.9)]), vcMat());
    this.gun = new THREE.Group(); this.gun.position.y = 1.15;
    const g = [box(1.6, 0.6, 1.5, '#424a53', 0, 0, -0.2)];
    for (const s of [-1, 1]) g.push(cyl(0.13, 0.17, 4.4, 8, '#23282e', s * 0.5, 0, -2.9, Math.PI / 2, 0, 0), cyl(0.25, 0.25, 0.5, 8, '#c99a2e', s * 0.5, 0, -5, Math.PI / 2, 0, 0), box(0.5, 0.8, 1.1, '#3c5a3a', s * 1.05, -0.1, 0));
    this.gun.add(new THREE.Mesh(merge(g), vcMat()));
    this.head.add(yoke, this.gun); this.group.add(base, this.head); this.orient();
  }
  orient() { this.head.rotation.y = this.yaw; this.gun.rotation.x = this.pitch; }
  enter(a) {
    if (!super.enter(a)) return false;
    if (a.isPlayer) { const pc = this.war.m.pc; pc.camYaw = this.yaw; pc.camPitch = 0.22; }
    return true;
  }
  control(a, dt, inp) {
    if (inp.exit) { this.release(); this.eject(a); return; }
    this.yaw = inp.yaw; this.pitch = clamp(inp.pitch, -0.15, 1.2); this.cool -= dt; this.orient();
    a.pos.copy(this.pos); a.yaw = this.yaw;
    if (inp.fire && this.cool <= 0) { this.cool = 0.12; this.side = -this.side; this.fire(a); }
  }
  fire(a) {
    const m = this.war.m, d = dirOf(this.yaw, this.pitch, _a);
    this.head.updateWorldMatrix(true, true); const mz = this.gun.localToWorld(_c.set(this.side * 0.5, 0, -5.3));
    // o jogador mira pelo centro da tela (a câmera fica atrás e acima da arma)
    let ox = mz.x, oy = mz.y, oz = mz.z;
    if (a.isPlayer) { const c = m.camera.position, k = this.camDist; ox = c.x + d.x * k; oy = c.y + d.y * k; oz = c.z + d.z * k; }
    d.x += rnd(0.012); d.y += rnd(0.012); d.z += rnd(0.012); d.normalize();
    strike(m, a, ox, oy, oz, d, 900, DMG.turret, TURRET_NAME, mz, 0xffd27a);
    m.fx.muzzle(mz, false);
    if (a.isPlayer) { Audio.play('lmg', 0.9); m.pc.shake = Math.max(m.pc.shake, 0.1); } else Audio.playAt('lmg', this.pos.distanceTo(m.player.pos));
  }
  eject(a) { // desce ao lado da arma, virado para o meio da base
    const m = this.war.m, y = this.pos.y, p = { x: this.pos.x - (Math.sign(this.pos.x) || 1) * 4.5, z: this.pos.z - (this.pos.z > 200 ? 4 : Math.sign(this.pos.z) * 4.5) };
    m.world.col.resolve(p, 0.4, y, 1.8);
    a.state = 'ground'; a.onGround = true; a.vel.set(0, 0, 0); a.vy = 0; a.fireCd = 0.4; a.pos.set(p.x, m.world.height(p.x, p.z), p.z);
    if (a.isPlayer) m.hud.setMode('ground');
  }
  // artilheiro sentado atrás da arma
  seat(a) { a.root.position.set(this.pos.x + Math.sin(this.yaw) * 1.45, this.pos.y + 1.75, this.pos.z + Math.cos(this.yaw) * 1.45); a.char.root.rotation.y = this.yaw; }
  camera(cam, pc) {
    const pitch = clamp(pc.camPitch, -0.15, 1.2), d = dirOf(pc.camYaw, pitch, _a), k = this.camDist;
    cam.position.set(this.pos.x - d.x * k, Math.max(this.pos.y + 1.4, this.pos.y + 6 - d.y * k), this.pos.z - d.z * k);
    cam.rotation.set(pitch, pc.camYaw, 0); return 68;
  }
  update(dt) {
    if (this.hp > 0) return;
    this.down -= dt; this.head.rotation.z = 0.45; this.smoke(dt, 2.5);
    if (this.down <= 0) { this.hp = this.max; this.head.rotation.z = 0; }
  }
}

// ---------- caça ----------
export class Jet extends Mount {
  constructor(war, j) {
    super(war, 'jet', JET_HP, JET_BACK); this.home = j; this.side = 1; this.camDist = 26;
    this.mesh = new THREE.Group(); this.mesh.rotation.order = 'YXZ';
    this.parked = new THREE.Mesh(merge(jetParts('#9aa6b2', true)), vcMat()); this.flying = new THREE.Mesh(merge(jetParts('#9aa6b2', false)), vcMat());
    const flame = merge([-0.75, 0.75].map((x) => cyl(0.02, 0.45, 2.6, 8, '#ffb347', x, -0.05, 8.2, Math.PI / 2, 0, 0)));
    this.flame = new THREE.Mesh(flame, new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.mesh.add(this.parked, this.flying, this.flame); this.group.add(this.mesh);
    this.reset();
  }
  get free() { return !this.user && this.hp > 0 && this.state === 'park'; }
  reset() {
    const j = this.home; this.pos.set(j.x, surfaceAt(j.x, j.z) + JET_Y, j.z); this.yaw = j.yaw; this.pitch = 0; this.roll = 0; this.speed = 0;
    this.state = 'park'; this.hp = this.max; this.down = 0; this.gunCd = 0; this.misCd = 0; this.bumpCd = 0; this.mesh.visible = true; this.sync();
  }
  sync() {
    this.mesh.position.copy(this.pos); this.mesh.rotation.set(this.pitch, this.yaw, this.roll);
    const air = this.state === 'fly' || this.state === 'drift';
    this.parked.visible = !air; this.flying.visible = air; this.flame.visible = this.speed > 6; if (this.flame.visible) this.flame.scale.z = 0.9 + Math.random() * 0.2;
  }
  enter(a) {
    if (!super.enter(a)) return false;
    this.state = 'roll'; this.speed = 0; this.misCd = 1;
    if (a.isPlayer) { const pc = this.war.m.pc; pc.camYaw = this.yaw; pc.camPitch = 0.05; }
    return true;
  }
  control(a, dt, inp) {
    const m = this.war.m;
    if (inp.exit) { this.leave(a); return; }
    this.gunCd -= dt; this.misCd = Math.max(0, this.misCd - dt); this.bumpCd -= dt;
    if (this.state === 'roll') { // decolagem automática
      this.speed = Math.min(80, this.speed + 34 * dt);
      if (this.speed > 34) this.pitch += (0.24 - this.pitch) * Math.min(1, dt * 3);
      this.move(dt);
      if (a.isPlayer) m.pc.camYaw += angle(this.yaw - m.pc.camYaw) * Math.min(1, dt * 4);
      if (this.speed >= 80 || this.pos.y > surfaceAt(this.home.x, this.home.z) + JET_Y + 16) { this.state = 'fly'; if (a.isPlayer) m.pc.camPitch = Math.max(m.pc.camPitch, 0.12); }
    } else this.fly(dt, inp);
    this.collideBoss();
    if (this.user !== a) return; // derrubado na colisão
    a.pos.copy(this.pos); a.yaw = this.yaw;
    if (this.state === 'fly') {
      if (inp.fire && this.gunCd <= 0) this.gun(a);
      if (inp.missile && this.misCd <= 0) this.launch(a);
    }
    this.sync();
  }
  fly(dt, inp) {
    const x = this.pos.x, z = this.pos.z, want = clamp(80 + (inp.throttle || 0) * 40, 48, 120);
    this.speed += (want - this.speed) * Math.min(1, dt * 1.1);
    let ty = inp.yaw, tp = clamp(inp.pitch, -0.75, 0.95);
    this.outside = Math.hypot(x, z) > AIR_R; if (this.outside) ty = Math.atan2(x, z); // volta para o combate
    // altura de segurança: nunca bate no mar, no convés nem nas torres
    let floor = Math.max(surfaceAt(x, z), 0) + 26;
    for (const t of TOWERS) if (Math.hypot(x - t.x, z - t.z) < 70) floor = Math.max(floor, WAR.DECK + t.h + 20);
    const safe = (floor + 14 - this.pos.y) / 40; if (safe > 0 && tp < safe) tp = Math.min(0.7, safe);
    if (this.pos.y > 330) tp = Math.min(tp, -0.1);
    const dy = angle(ty - this.yaw);
    this.yaw += clamp(dy, -1.5 * dt, 1.5 * dt); this.pitch += clamp(tp - this.pitch, -1.2 * dt, 1.2 * dt);
    this.roll += (clamp(dy * 1.6, -1, 1) - this.roll) * Math.min(1, dt * 4);
    this.move(dt);
  }
  move(dt) {
    this.pos.addScaledVector(dirOf(this.yaw, this.pitch, _a), this.speed * dt);
    const f = surfaceAt(this.pos.x, this.pos.z), min = f > 0 ? f + JET_Y : 5; if (this.pos.y < min) this.pos.y = min;
  }
  // o corpo do dragão é sólido: bater nele machuca o caça
  collideBoss() {
    const b = this.war.bossBody(); if (!b) return;
    const dx = this.pos.x - b.x, dz = this.pos.z - b.z, d = Math.hypot(dx, dz);
    if (d >= 58 || this.pos.y > b.y + 185 || this.pos.y < b.y) return;
    this.pos.x = b.x + (dx / (d || 1)) * 58; this.pos.z = b.z + (dz / (d || 1)) * 58;
    if (this.bumpCd <= 0) { this.bumpCd = 0.9; this.hurt(this.war.m, this.user, 35, this.war.dragonActor, 'colisão com o dragão'); }
  }
  // direção do tiro: onde o jogador olha, se o nariz já estiver virado para lá; com ajuda de mira no dragão
  aimDir(a, out) {
    const m = this.war.m, fwd = dirOf(this.yaw, this.pitch, _d);
    out.copy(fwd);
    if (a.isPlayer) { dirOf(m.pc.camYaw, m.pc.camPitch, out); if (out.angleTo(fwd) > 0.32) out.copy(fwd); }
    const c = this.war.bossChest(_b); if (c) { c.sub(this.pos); const d = c.length(); c.divideScalar(d || 1); if (d < 900 && out.angleTo(c) < 0.2) out.lerp(c, 0.7).normalize(); }
    return out;
  }
  gun(a) {
    const m = this.war.m; this.gunCd = 0.09; this.side = -this.side;
    const d = this.aimDir(a, _a);
    this.mesh.updateWorldMatrix(true, false); const mz = this.mesh.localToWorld(_c.set(this.side * 1.6, -0.3, -6));
    d.x += rnd(0.014); d.y += rnd(0.014); d.z += rnd(0.014); d.normalize();
    strike(m, a, mz.x, mz.y, mz.z, d, 900, DMG.jet, JET_GUN, mz, 0xffe08a);
    if (a.isPlayer) Audio.play('rifle', 0.7); else Audio.playAt('rifle', this.pos.distanceTo(m.player.pos));
  }
  launch(a) {
    this.misCd = MIS_CD; this.side = -this.side;
    const d = this.aimDir(a, _a);
    this.mesh.updateWorldMatrix(true, false); const from = this.mesh.localToWorld(_c.set(this.side * 3.9, -1, 0));
    this.war.missiles.fire(from, d, a);
  }
  leave(a) {
    const m = this.war.m;
    this.release();
    if (this.state !== 'fly') { // ainda no chão: só desce
      const x = this.home.x, z = this.home.z + 6;
      a.state = 'ground'; a.onGround = true; a.vel.set(0, 0, 0); a.vy = 0; a.fireCd = 0.4; a.pos.set(x, m.world.height(x, z), z);
      if (a.isPlayer) m.hud.setMode('ground');
      this.reset(); return;
    }
    this.eject(a); this.state = 'drift'; this.driftT = 0;
  }
  eject(a) { // paraquedas
    const m = this.war.m;
    a.state = 'chute'; a.chuteK = 0; a.chute.visible = true; a.onGround = false; a.fireCd = 0.6;
    // o assento ejetável leva o piloto de volta para cima da base, longe do corpo do dragão
    let x = clamp(this.pos.x, -250, 250), z = clamp(this.pos.z, -130, 130); const dg = m.dragon.pos, dx = x - dg.x, dz = z - dg.z, d = Math.hypot(dx, dz);
    if (d < 150) { x = clamp(dg.x + (dx / (d || 1)) * 150, -250, 250); z = clamp(dg.z + (dz / (d || 1) || 1) * 150, -130, 130); }
    a.pos.set(x, Math.max(this.pos.y + 2, WAR.DECK + 45), z); a.vel.set(0, -4, 0); a.safeT = 1.5;
    if (a.isPlayer) { m.hud.setMode('chute'); m.pc.camPitch = -0.3; Audio.play('chute'); m.hud.banner('EJETADO', 'Pouse na base para voltar à luta', 2200); }
  }
  destroy(src, name) {
    super.destroy(src, name);
    this.state = 'dead'; this.speed = 0; this.mesh.visible = false;
  }
  seat(a) { a.root.position.copy(this.pos); a.root.visible = false; } // dentro da cabine
  camera(cam, pc) {
    const d = dirOf(pc.camYaw, pc.camPitch, _a), k = this.camDist;
    cam.position.set(this.pos.x - d.x * k, this.pos.y + 5.5 - d.y * k, this.pos.z - d.z * k);
    const floor = Math.max(surfaceAt(cam.position.x, cam.position.z), 0) + 3; if (cam.position.y < floor) cam.position.y = floor;
    cam.rotation.set(pc.camPitch, pc.camYaw, this.roll * 0.14); return 70 + clamp((this.speed - 80) / 40, 0, 1) * 10;
  }
  update(dt) {
    if (this.state === 'drift') { // sem piloto: cai girando
      this.driftT += dt; this.pitch = Math.max(-0.9, this.pitch - 0.35 * dt); this.roll += dt * 1.4; this.move(dt); this.sync();
      if (this.driftT > 4 || this.pos.y <= Math.max(surfaceAt(this.pos.x, this.pos.z), 0) + JET_Y + 4) {
        this.war.m.fx.explosion(this.pos.x, this.pos.y, this.pos.z); Audio.playAt('boom', this.pos.distanceTo(this.war.m.player.pos));
        this.state = 'dead'; this.speed = 0; this.mesh.visible = false; this.down = this.back;
      }
    } else if (this.state === 'dead') { this.down -= dt; if (this.down <= 0) this.reset(); }
  }
}

// ---------- mísseis teleguiados ----------
export class Missiles {
  constructor(war) {
    this.war = war; this.list = [];
    this.geo = merge([cyl(0.28, 0.28, 2.6, 8, '#e8edf2', 0, 0, 0, Math.PI / 2, 0, 0), cyl(0, 0.28, 0.6, 8, '#c8362b', 0, 0, -1.6, -Math.PI / 2, 0, 0), box(1.1, 0.08, 0.5, '#7d858f', 0, 0, 1.1), box(0.08, 1.1, 0.5, '#7d858f', 0, 0, 1.1)]);
  }
  fire(from, dir, owner) {
    const mesh = new THREE.Mesh(this.geo, vcMat()); mesh.position.copy(from); this.war.arena.group.add(mesh);
    this.list.push({ mesh, v: dir.clone().multiplyScalar(160), owner, t: 0, smoke: 0 });
    if (owner.isPlayer) Audio.play('boom', 0.35);
  }
  update(dt) {
    const war = this.war, m = war.m;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i], p = s.mesh.position; s.t += dt;
      const chest = war.bossChest(_a), speed = Math.min(280, 160 + s.t * 110);
      if (chest) s.v.lerp(chest.sub(p).normalize().multiplyScalar(speed), Math.min(1, dt * 2.6));
      s.v.setLength(speed); p.addScaledVector(s.v, dt); s.mesh.lookAt(_b.copy(p).sub(s.v));
      s.smoke -= dt; if (s.smoke <= 0) { s.smoke = 0.03; m.fx.burst(p.x, p.y, p.z, { n: 1, speed: 0.4, spread: 1, life: 0.6, s0: 0.9, s1: 2.6, color: 0xc9d0d6, g: -0.2, a: 0.55 }); }
      const b = war.bossBody(), hit = b && Math.hypot(p.x - b.x, p.z - b.z) < 66 && p.y > b.y - 5 && p.y < b.y + 190;
      if (!hit && s.t < 7 && p.y > Math.max(surfaceAt(p.x, p.z), 0)) continue;
      m.fx.explosion(p.x, p.y, p.z); m.fx.burst(p.x, p.y, p.z, { n: 14, speed: 26, spread: 2.4, life: 0.6, s0: 5, s1: 11, color: 0xff9a2e, g: 0, a: 1 });
      Audio.playAt('boom', p.distanceTo(m.player.pos) * 0.3);
      if (hit) {
        const done = war.dragonActor.hurt(m, DMG.missile, s.owner, false, MISSILE);
        if (done > 0) { s.owner.dmgDealt += done; if (s.owner.isPlayer) { s.owner.hits++; m.hitMarker({ head: false, kill: !war.dragonActor.alive, dmg: done }); } }
      }
      war.arena.group.remove(s.mesh); this.list.splice(i, 1);
    }
  }
}
