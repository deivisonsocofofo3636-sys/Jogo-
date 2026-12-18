// Partida: avião → salto → pouso → batalha. Gerencia atores, bots, zona, loot, veículos, mortes e fim de jogo.
import * as THREE from 'three';
import { Actor } from './actor.js';
import { BotAI } from './bots.js';
import { Vehicle } from './vehicle.js';
import { Grenades } from './grenade.js';
import { Weather, WEATHERS, rollWeather } from './weather.js';
import { buildPlane, PLANE_SEATS } from './vehicles3d.js';
import { CHARACTERS, OUTFITS, CHUTES, BOT_NAMES, WEAPONS, AMMO, MAP } from './config.js';
import { SAVE, save } from './storage.js';
import { PlayerController } from './player.js';
import { stepAir, land } from './movement.js';
import { updateWeaponTimers } from './combat.js';
import { rollItem } from './loot.js';
import { Audio } from './audio.js';
import { recordMatch } from './progress.js';
import { mulberry32, TAU, clamp } from './util.js';

const _v = new THREE.Vector3();
const PLANE_ALT = 430, PLANE_SPEED = 50;

export class Match {
  constructor(app, botCount = 10) {
    Object.assign(this, { app, scene: app.scene, world: app.world, fx: app.fx, loot: app.loot, zone: app.zone, hud: app.hud, camera: app.camera, sky: app.sky });
    this.botCount = botCount; this.time = 0; this.phase = 'drop'; this.paused = false; this.over = false; this.pendingEnd = null; this.battleT = 0;
    this.actors = []; this.bots = []; this.vehicles = []; this.marker = null; this.aimAssist = SAVE.settings.aim;
    this.seed = (Math.random() * 1e9) | 0;
    this.planeActive = true;
  }

  start() {
    const W = this.world, rnd = mulberry32(this.seed);
    // jogador + bots
    this.player = new Actor(0, SAVE.name || 'Jogador', true, SAVE.char, SAVE.outfit, SAVE.chute); this.actors.push(this.player);
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    for (let i = 0; i < this.botCount; i++) {
      const b = new Actor(i + 1, names[i % names.length] + (i >= names.length ? Math.floor(i / names.length) + 1 : ''), false, Math.floor(Math.random() * CHARACTERS.length), Math.floor(Math.random() * OUTFITS.length), Math.floor(Math.random() * CHUTES.length));
      b.ai = new BotAI(b, this, 0.5 + Math.random() * 0.4); b.ai.acc = Math.random() * 0.1; this.bots.push(b); this.actors.push(b);
    }
    // avião
    const ang = Math.random() * TAU, dx = Math.cos(ang), dz = Math.sin(ang), lat = (Math.random() - 0.5) * 420, L = 1100;
    this.plane = { mesh: buildPlane(), p0: new THREE.Vector3(-dx * L - dz * lat, PLANE_ALT, -dz * L + dx * lat), dir: new THREE.Vector3(dx, 0, dz), speed: PLANE_SPEED, s: 0 };
    this.plane.len = L * 2; this.plane.yaw = Math.atan2(-dx, -dz); this.plane.mesh.rotation.y = this.plane.yaw; this.scene.add(this.plane.mesh);
    this.planePos = this.plane.p0.clone(); this.plane.mesh.position.copy(this.planePos);
    const left = [0, 1, 2, 3, 4, 5].map((i) => i * 2), right = [0, 1, 2, 3, 4, 5].map((i) => i * 2 + 1);
    const seats = [left[3], ...left.filter((i) => i !== left[3]), ...right].map((i) => PLANE_SEATS[i]);
    this.actors.forEach((a, i) => { const s = seats[i % seats.length]; a.seat = s; a.state = 'plane'; a.root.position.set(s.x * 1.16, 0.02, s.z); a.char.root.rotation.y = s.yaw; a.root.visible = i < seats.length; this.plane.mesh.add(a.root); });
    // metas de pouso dos bots
    const pois = W.settlements.map((s) => ({ s: s.def, w: { city: 3, port: 2, town: 2, village: 1 }[s.def.type] }));
    for (const b of this.bots) {
      let pick = rnd() * pois.reduce((t, p) => t + p.w, 0), c = pois[0];
      for (const p of pois) { pick -= p.w; if (pick <= 0) { c = p; break; } }
      const a = rnd() * TAU, r = c.s.r * 0.55 * Math.sqrt(rnd()); b.ai.landTarget = { x: c.s.x + Math.cos(a) * r, z: c.s.z + Math.sin(a) * r };
    }
    // mundo da partida
    this.loot.populate(rnd, this.botCount >= 49 ? 0.9 : this.botCount >= 24 ? 0.45 : 0); this.zone.reset(); this.zone.setVisible(true);
    this.zone.onPhase = (ph, st) => { if (st === 'wait' && ph > 0) this.hud.banner('A ZONA SEGURA MUDOU', 'Corra para o novo círculo', 3200); if (st === 'shrink') this.hud.banner('ZONA FECHANDO', 'Fique dentro do círculo azul', 2600); };
    for (const sp of W.vehicleSpots) this.vehicles.push(new Vehicle(this.scene, sp.kind, sp.x, sp.z, sp.yaw, W));
    this.grenades = new Grenades(this); this.pc = new PlayerController(this);
    this.app.world.labels.visible = true;
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 700, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc83a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.beam.visible = false; this.scene.add(this.beam);
    this.sky.setTime(0);
    this.weather = new Weather(this.scene, this.app.Q.rain || 700); this.weather.set(rollWeather(), this.sky); this.wx = this.weather.kind;
    this.hud.setMode('plane'); this.hud.banner('PREPARE-SE', (this.wx.id === 'clear' ? '' : 'Clima: ' + this.wx.name.toLowerCase() + ' · ') + 'marque o local de pouso no mapa e salte quando quiser', 4200);
  }

  setMarker(x, z) { this.marker = x == null ? null : { x, z }; if (this.marker) { this.beam.visible = true; this.beam.position.set(x, this.world.height(x, z) + 340, z); } else this.beam.visible = false; }
  aliveCount() { let n = 0; for (const a of this.actors) if (a.alive) n++; return n; }
  get alive() { return this.aliveCount(); }

  // ---- avião ----
  exitPlane(a) {
    if (a.state !== 'plane') return;
    this.plane.mesh.updateMatrixWorld(); _v.set(-2.1, 0.4, 1.0); this.plane.mesh.localToWorld(_v);
    a.pos.copy(_v); a.vel.copy(this.plane.dir).multiplyScalar(30); a.vel.y = -4; a.yaw = this.plane.yaw; a.state = 'fall'; a.onGround = false;
    this.scene.add(a.root); a.root.visible = true; a._far = false; a.char.setWeapon(a.weapon ? a.weapon.id : null);
    if (a.isPlayer) { this.pc.camYaw = a.yaw; this.pc.camPitch = -0.35; this.hud.setMode('air'); this.hud.banner('QUEDA LIVRE', 'Empurre o joystick para mergulhar', 2600); Audio.play('jump'); }
  }

  updatePlane(dt) {
    const P = this.plane; P.s += P.speed * dt; this.planePos.copy(P.p0).addScaledVector(P.dir, P.s); P.mesh.position.copy(this.planePos);
    P.mesh.position.y += Math.sin(this.time * 0.8) * 0.15; P.mesh.rotation.z = Math.sin(this.time * 0.6) * 0.012;
    for (const b of this.bots) if (b.state === 'plane' && P.s > 250) {
      const t = b.ai.landTarget, d = Math.hypot(t.x - this.planePos.x, t.z - this.planePos.z);
      if (d < b.ai.jumpRange || P.s > P.len - 80) this.exitPlane(b);
    }
    if (P.s >= P.len) { for (const a of this.actors) if (a.state === 'plane') this.exitPlane(a); this.endPlane(); }
    if (this.player.state !== 'plane' && !this.actors.some((a) => a.state === 'plane')) this.endPlane();
  }
  endPlane() { if (this.planeActive) { this.planeActive = false; this.scene.remove(this.plane.mesh); } }

  // ---- eventos de jogo ----
  onPlayerLanded() {
    if (this.phase !== 'drop') return; this.phase = 'battle'; this.zone.start(); this.world.labels.visible = false; this.setMarker(null);
    this.hud.setMode('ground'); this.hud.banner('A PARTIDA COMEÇOU', `${this.aliveCount() - 1} adversários · encontre armas`, 3600); Audio.play('start'); Audio.music(false);
  }

  assistDir(a, ox, oy, oz, dir) {
    let best = null, bc = 0.9975;
    for (const t of this.actors) { if (t === a || !t.alive || t.state === 'plane') continue; const vx = t.pos.x - ox, vy = t.pos.y + 1.2 - oy, vz = t.pos.z - oz, L = Math.hypot(vx, vy, vz); if (L > 110 || L < 2) continue; const c = (vx * dir.x + vy * dir.y + vz * dir.z) / L; if (c > bc) { bc = c; best = [vx / L, vy / L, vz / L]; } }
    if (best) dir.set(dir.x + (best[0] - dir.x) * 0.4, dir.y + (best[1] - dir.y) * 0.4, dir.z + (best[2] - dir.z) * 0.4).normalize();
  }
  recoilKick(d) { this.pc.kick(d); }
  hitMarker(h) { this.hud.hitMarker(h.kill ? 'kill' : h.head ? 'head' : 'hit', h.dmg); Audio.play(h.kill ? 'kill' : h.head ? 'head' : 'hit'); }

  onDamage(victim, src, dmg, head) {
    if (victim.isPlayer) { this.hud.damaged(src ? Math.atan2(src.pos.x - victim.pos.x, src.pos.z - victim.pos.z) : null, dmg); if (!victim._hs || this.time - victim._hs > 0.25) { Audio.play('hurt'); victim._hs = this.time; } }
    else if (src && victim.ai && !victim.ai.target) { victim.ai.target = src; victim.ai.seenT = this.time; victim.ai.react = 0.25; }
  }

  kill(victim, killer, wname) {
    victim.alive = false; victim.state = 'dead'; victim.deathT = this.time; victim.placement = this.aliveCount() + 1; victim.cancelUse();
    if (victim.vehicle) this.leaveVehicle(victim, true);
    if (killer && killer !== victim) { killer.kills++; if (wname === 'Granada') killer.nadeKills++; }
    // solta o equipamento
    const drop = (def, i) => this.loot.spawn(def, victim.pos.x + Math.cos(i * 1.7) * 1.1, victim.pos.z + Math.sin(i * 1.7) * 1.1, victim.pos.y);
    let n = 0; for (const w of victim.weapons) if (w) drop({ kind: 'weapon', id: w.id }, n++);
    for (const t of Object.keys(victim.ammo)) if (victim.ammo[t] > 0) drop({ kind: 'ammo', type: t, n: Math.min(victim.ammo[t], AMMO[t].pack) }, n++);
    if (victim.vest) drop({ kind: 'vest', lvl: victim.vest }, n++); if (victim.helmet) drop({ kind: 'helmet', lvl: victim.helmet }, n++);
    for (const k of Object.keys(victim.items)) if (victim.items[k] > 0) drop({ kind: 'cons', id: k, n: Math.min(2, victim.items[k]) }, n++);
    victim.chute.visible = false; victim.char.setWeapon(null);
    this.hud.feed(killer && killer !== victim ? killer.name : null, victim.name, wname, victim.isPlayer || (killer && killer.isPlayer));
    if (killer && killer.isPlayer && victim !== killer) { this.hud.banner('ELIMINOU ' + victim.name.toUpperCase(), `${this.aliveCount()} restantes`, 2200); }
    if (victim.isPlayer) { this.pendingEnd = { t: 3.2, win: false }; this.hud.setMode('dead'); this.pc.killer = killer; this.hud.banner('VOCÊ FOI ELIMINADO', killer ? 'por ' + killer.name : 'pela zona', 3000); Audio.play('lose'); }
    else if (this.aliveCount() <= 1 && this.player.alive && !this.pendingEnd) this.pendingEnd = { t: 2.5, win: true };
  }

  enterVehicle(a, v) { if (v.driver || a.state !== 'ground') return false; v.driver = a; a.vehicle = v; a.state = 'vehicle'; a.crouch = false; a.cancelUse(); a.vel.set(0, 0, 0); if (a.isPlayer) this.hud.setMode('vehicle'); return true; }
  leaveVehicle(a, dead = false) {
    const v = a.vehicle; if (!v) return; v.driver = null; a.vehicle = null; if (dead) return;
    v.exitPos(a.pos); a.pos.y = this.world.height(a.pos.x, a.pos.z); const p = { x: a.pos.x, z: a.pos.z }; this.world.col.resolve(p, 0.4, a.pos.y, 1.8); a.pos.x = p.x; a.pos.z = p.z; a.pos.y = this.world.height(p.x, p.z);
    a.state = 'ground'; a.onGround = true; a.vel.set(0, 0, 0); if (a.isPlayer) this.hud.setMode('ground');
  }

  finish(win) {
    if (this.over) return; this.over = true; this.phase = 'ended'; const p = this.player;
    const place = win ? 1 : p.placement || this.botCount + 1, mins = this.time / 60;
    const fz = this.botCount >= 49 ? 1.8 : this.botCount >= 24 ? 1.35 : 1;
    const coins = Math.round((15 + p.kills * 18 + (win ? 160 : place <= 3 ? 70 : place <= 5 ? 35 : 0) + mins * 4) * fz);
    SAVE.coins += coins; SAVE.stats.matches++; if (win) SAVE.stats.wins++; SAVE.stats.kills += p.kills; SAVE.stats.best = SAVE.stats.best ? Math.min(SAVE.stats.best, place) : place; save();
    Audio.engine(false, 0); Audio.wind(0); Audio.rain(0); Audio.play(win ? 'win' : 'lose');
    const total = this.botCount + 1, pr = recordMatch({ win, place, total, kills: p.kills, dmg: p.dmgDealt, time: this.time, nades: p.nadeKills, shots: p.shots, hits: p.hits, heads: p.heads });
    this.app.onMatchEnd({ win, place, acc: p.shots ? Math.round((p.hits / p.shots) * 100) : null, kills: p.kills, dmg: Math.round(p.dmgDealt), time: this.time, coins, total, xp: pr.xp, lvl: pr.lvl, up: pr.up, lvlCoins: pr.lvlCoins });
  }

  // ---- visuais ----
  syncActor(a, dt) {
    if (!a.isPlayer && a.state !== 'plane') { // LOD: bots distantes não são desenhados nem animados
      const c = this.camera.position, dx = a.pos.x - c.x, dz = a.pos.z - c.z, lim = a.state === 'fall' || a.state === 'chute' ? 600 : 420, far = dx * dx + dz * dz > lim * lim;
      if (far !== a._far) { a._far = far; a.root.visible = !far; }
      if (far) return;
    }
    const ch = a.char; let mode = 'ground', extra = {};
    if (a.state === 'plane') mode = 'sit';
    else if (a.state === 'fall') { mode = 'fall'; a.root.position.set(a.pos.x, a.pos.y - 0.45, a.pos.z); ch.root.rotation.y = a.yaw; extra.fallPitch = -1.2 - clamp(-a.vel.y / 60, 0, 1) * 0.35; }
    else if (a.state === 'chute') { mode = 'chute'; a.root.position.copy(a.pos); ch.root.rotation.y = a.yaw; a.chuteK = Math.min(1, a.chuteK + dt * 1.6); const k = a.chuteK; a.chute.scale.set(k, k, k); a.chute.position.y = 1.83; a.chute.rotation.y = a.yaw; }
    else if (a.state === 'vehicle') { mode = 'drive'; const v = a.vehicle; v.seatWorld(a.root.position); a.root.position.y -= 0.5; ch.root.rotation.y = v.yaw; extra.steer = v.steer; a.pos.copy(v.pos); }
    else if (a.state === 'dead') mode = 'dead';
    else { a.root.position.copy(a.pos); ch.root.rotation.y = a.yaw; if (a.weapon === null && a.speed < 0.3) mode = 'idle'; }
    ch.update(dt, { mode, speed: a.state === 'ground' ? a.speed : 0, crouch: a.crouch, pitch: a.pitch, recoil: a.recoil, healing: a.useT > 0 && a.useItem !== 'energy', ...extra });
    if (a.isPlayer || a.state === 'ground') a.root.visible = true;
    // passos
    if (a.state === 'ground' && a.onGround && a.speed > 1.5) { a.stepT -= dt * a.speed * 0.22; if (a.stepT <= 0) { a.stepT = 1; const d = Math.hypot(a.pos.x - this.player.pos.x, a.pos.z - this.player.pos.z); if (a.isPlayer) Audio.play('step'); else if (d < 25) Audio.playAt('step', d * 1.5); } }
  }

  survival(a, dt) {
    if (a.state !== 'ground' && a.state !== 'vehicle') return;
    const sprinting = a.speed > 6.8; a.energy = clamp(a.energy + (sprinting ? -11 : a.boost > 0 ? 9 : 4.5) * dt, 0, 100);
    if (a.boost > 0) { a.boost -= dt; a.hp = Math.min(100, a.hp + 1.6 * dt); }
    if (a.energy <= 0 && a.hp > 1) a.hp = Math.max(1, a.hp - 0.2 * dt); // exaustão
    if (!this.zone.inside(a.pos.x, a.pos.z)) { a.zoneAcc = (a.zoneAcc || 0) + this.zone.dmg * dt; if (a.zoneAcc >= 1) { const d = Math.floor(a.zoneAcc); a.zoneAcc -= d; a.hurt(this, d, null, false, 'zona', true); } if (a.isPlayer) this.hud.zoneWarn(true); } else if (a.isPlayer) this.hud.zoneWarn(false);
  }

  update(dt) {
    if (this.paused || this.over) { if (this.over) this.postUpdate(dt); return; }
    dt = Math.min(dt, 0.05); this.time += dt;
    this.sky.setTime(Math.min(1, this.time / 1100));
    if (this.planeActive) this.updatePlane(dt);
    this.pc.update(dt);
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (b.state === 'fall' || b.state === 'chute') {
        const agl = b.ai.air(dt); if (agl <= 0.15 && b.state === 'chute') land(this, b);
        else if (agl <= 0.15 && b.state === 'fall') { b.state = 'chute'; land(this, b); }
      } else if (b.state === 'ground') {
        const dx = b.pos.x - this.player.pos.x, dz = b.pos.z - this.player.pos.z;
        if (dx * dx + dz * dz > 260 * 260 && b.ai.mode !== 'combat') { b.ai.acc += dt; if (b.ai.acc >= 0.1) { b.ai.update(b.ai.acc); b.ai.acc = 0; } } else { b.ai.acc = 0; b.ai.update(dt); }
      }
    }
    for (const a of this.actors) { if (!a.alive) continue; updateWeaponTimers(a, dt); this.survival(a, dt); }
    this.zone.update(dt); this.grenades.update(dt);
    for (const v of this.vehicles) if (!v.driver) { if (Math.abs(v.speed) > 0.05) v.update(dt, 0, 0, false, this); }
    this.postUpdate(dt);
    if (this.pendingEnd) { this.pendingEnd.t -= dt; if (this.pendingEnd.t <= 0) this.finish(this.pendingEnd.win); }
    if (this.phase === 'battle') this.battleT += dt;
  }

  postUpdate(dt) {
    for (const a of this.actors) this.syncActor(a, dt);
    this.loot.update(dt, this.player.pos.x, this.player.pos.z);
    this.pc.updateCamera(dt);
    this.sky.follow(this.camera.position, this.player.pos, dt);
    this.fx.update(dt); this.weather.update(dt, this.camera.position);
    this.hud.update(this, dt);
  }

  dispose() {
    for (const a of this.actors) { if (a.root.parent) a.root.parent.remove(a.root); }
    for (const v of this.vehicles) this.scene.remove(v.mesh);
    this.grenades && this.grenades.clear(); this.weather && this.weather.dispose(this.sky); this.scene.remove(this.beam); if (this.plane && this.planeActive) this.scene.remove(this.plane.mesh);
    this.loot.clear(); this.zone.setVisible(false); this.zone.onPhase = null; this.app.world.labels.visible = false;
  }
}
