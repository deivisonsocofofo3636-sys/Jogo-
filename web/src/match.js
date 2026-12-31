// Partida: avião → salto → pouso → batalha. Gerencia atores, bots, zona, loot, veículos, mortes e fim de jogo.
import * as THREE from 'three';
import { Actor } from './actor.js';
import { BotAI } from './bots.js';
import { Vehicle } from './vehicle.js';
import { Grenades } from './grenade.js';
import { IceWalls } from './icewall.js';
import { Blobs, tickGfx } from './gfx.js';
import { Weather, WEATHERS, rollWeather } from './weather.js';
import { buildPlane, PLANE_SEATS } from './vehicles3d.js';
import { CHARACTERS, OUTFITS, CHUTES, BOT_NAMES, WEAPONS, AMMO, MAP, MODES, AIRDROP, pickPublic } from './config.js';
import { SAVE, save } from './storage.js';
import { PlayerController } from './player.js';
import { stepAir, land } from './movement.js';
import { updateWeaponTimers } from './combat.js';
import { rollItem } from './loot.js';
import { Audio } from './audio.js';
import { recordMatch, checkAch } from './progress.js';
import { abilityFor } from './economy.js';
import { makeLogic } from './modes.js';
import { Crates } from './crates.js';
import { DragonMode } from './dragonmode.js';
import { DragonWar } from './war/war.js';
import { mulberry32, TAU, clamp } from './util.js';

const _v = new THREE.Vector3();
const PLANE_ALT = 430, PLANE_SPEED = 50;

export class Match {
  constructor(app, botCount = 10, modeId = 'br') {
    Object.assign(this, { app, scene: app.scene, world: app.world, fx: app.fx, loot: app.loot, zone: app.zone, hud: app.hud, camera: app.camera, sky: app.sky });
    this.mode = MODES[modeId] || MODES.br; this.botCount = botCount; this.spectate = null; this.time = 0; this.phase = 'drop'; this.paused = false; this.over = false; this.pendingEnd = null; this.battleT = 0;
    this.actors = []; this.bots = []; this.vehicles = []; this.marker = null; this.aimAssist = SAVE.settings.aim;
    this.seed = (Math.random() * 1e9) | 0;
    this.planeActive = true;
  }

  start() {
    const W = this.world, rnd = mulberry32(this.seed), M = this.mode, drop = M.drop;
    this.logic = makeLogic(this);
    // jogador + bots
    this.player = new Actor(0, SAVE.name || 'Jogador', true, SAVE.char, SAVE.outfit, SAVE.chute, { pack: SAVE.pack, wskin: SAVE.wskin }); this.player.ab = abilityFor(SAVE.char); this.actors.push(this.player);
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    for (let i = 0; i < this.botCount; i++) {
      const b = new Actor(i + 1, names[i % names.length] + (i >= names.length ? Math.floor(i / names.length) + 1 : ''), false, Math.floor(Math.random() * CHARACTERS.length), pickPublic(OUTFITS), pickPublic(CHUTES));
      b.ai = new BotAI(b, this, 0.5 + Math.random() * 0.4); b.ai.acc = Math.random() * 0.1; this.bots.push(b); this.actors.push(b);
    }
    if (drop) {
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
    } else { // sem avião: avião "vazio" só para os campos que o resto do código lê
      this.planeActive = false; this.phase = 'battle'; this.plane = { mesh: null, p0: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), speed: 1, s: 0, len: 1, yaw: 0 }; this.planePos = new THREE.Vector3();
    }
    this.logic.setup();
    // mundo da partida
    const total = this.botCount + 1, rho = M.id === 'free' ? 0.9 : M.id === 'zombie' ? 0.5 : M.id === 'train' ? 0 : total >= 50 ? 0.9 : total >= 25 ? 0.45 : 0;
    if (M.id === 'train') this.loot.clear(); else this.loot.populate(rnd, rho);
    this.zone.reset(); this.zone.setVisible(!!M.zone);
    this.zone.onPhase = (ph, st) => { if (st === 'wait' && ph > 0) this.hud.banner('A ZONA SEGURA MUDOU', 'Corra para o novo círculo', 3200); if (st === 'shrink') this.hud.banner('ZONA FECHANDO', 'Fique dentro do círculo azul', 2600); };
    if (M.id !== 'train') for (const sp of W.vehicleSpots) this.vehicles.push(new Vehicle(this.scene, sp.kind, sp.x, sp.z, sp.yaw, W));
    this.crates = new Crates(this); this.crates.populate(rnd, this.logic.crates(total));
    this.grenades = new Grenades(this); this.pc = new PlayerController(this); this.ice = new IceWalls(this); this.blobs = new Blobs(this.scene);
    for (const a of this.actors) if (!a.isDummy && !a.isZombie) a.addItem('ice', a.isPlayer ? 2 : Math.random() < 0.45 ? 1 + (Math.random() < 0.3 ? 1 : 0) : 0);
    this.world.labels.visible = !!drop;
    this.dragon = new DragonMode(this);
    this.war = new DragonWar(this); this.dragon.war = this.war;
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 700, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc83a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.beam.visible = false; this.scene.add(this.beam);
    this.weather = new Weather(this.scene, this.app.Q.rain || 700); this.weather.set(this.logic.weather() || rollWeather(), this.sky); this.wx = this.weather.kind;
    this.sky.setTime(this.logic.skyTime(0));
    this.dropT = AIRDROP.first; this.drops = 0;
    if (drop) { this.hud.setMode('plane'); this.hud.banner('PREPARE-SE', (this.wx.id === 'clear' ? '' : 'Clima: ' + this.wx.name.toLowerCase() + ' · ') + 'marque o local de pouso no mapa e salte quando quiser', 4200); }
    else this.logic.begin();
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
    for (const b of this.bots) if (b.state === 'plane' && b.ai.ally) { // aliados saltam logo depois do jogador e caem perto dele
      if (this.player.state !== 'plane') { b.ai.jd = (b.ai.jd == null ? 0.5 + Math.random() * 1.6 : b.ai.jd) - dt; if (b.ai.jd <= 0) this.exitPlane(b); }
      else if (P.s > P.len - 80) this.exitPlane(b);
    } else if (b.state === 'plane' && P.s > 250) {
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
    this.hud.setMode('ground'); this.hud.banner('A PARTIDA COMEÇOU', this.mode.teams ? `${this.logic.teamAlive(1)} inimigos · seu esquadrão está por perto` : `${this.aliveCount() - 1} adversários · encontre armas`, 3600); Audio.play('start'); Audio.music(false);
  }

  assistDir(a, ox, oy, oz, dir) {
    let best = null, bc = 0.9975;
    for (const t of this.actors) { if (t === a || !t.alive || t.state === 'plane' || t.team === a.team || t.dragon) continue; const vx = t.pos.x - ox, vy = t.pos.y + 1.2 - oy, vz = t.pos.z - oz, L = Math.hypot(vx, vy, vz); if (L > 110 || L < 2) continue; const c = (vx * dir.x + vy * dir.y + vz * dir.z) / L; if (c > bc) { bc = c; best = [vx / L, vy / L, vz / L]; } }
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
    let n = 0; for (const w of victim.weapons) if (w) { drop({ kind: 'weapon', id: w.id }, n++); for (const k of victim.attachList(w)) drop({ kind: 'att', id: k }, n++); }
    for (const t of Object.keys(victim.ammo)) if (victim.ammo[t] > 0) drop({ kind: 'ammo', type: t, n: Math.min(victim.ammo[t], AMMO[t].pack) }, n++);
    if (victim.vest) drop({ kind: 'vest', lvl: victim.vest }, n++); if (victim.helmet) drop({ kind: 'helmet', lvl: victim.helmet }, n++);
    for (const k of Object.keys(victim.items)) if (victim.items[k] > 0) drop({ kind: 'cons', id: k, n: Math.min(2, victim.items[k]) }, n++);
    victim.chute.visible = false; victim.char.setWeapon(null);
    if (victim.pos.distanceToSquared(this.player.pos) < 14400) this.fx.death(victim.pos.x, victim.pos.y, victim.pos.z);
    if (!victim.isZombie) {
      this.hud.feed(killer && killer !== victim ? killer.name : null, victim.name, wname, victim.isPlayer || (killer && killer.isPlayer));
      if (killer && killer.isPlayer && victim !== killer) this.hud.banner('ELIMINOU ' + victim.name.toUpperCase(), this.war && this.war.active ? `${this.war.aliveCount()} combatentes restantes` : this.mode.teams ? `${this.logic.teamAlive(1)} inimigos restantes` : `${this.aliveCount()} restantes`, 2200);
    }
    if (victim.isPlayer) this.logic.onPlayerDeath(killer); else this.logic.onKill(victim, killer);
  }

  enterVehicle(a, v) { if (v.driver || a.state !== 'ground') return false; v.driver = a; a.vehicle = v; a.state = 'vehicle'; a.crouch = false; a.prone = false; a.cancelUse(); a.vel.set(0, 0, 0); if (a.isPlayer) this.hud.setMode('vehicle'); return true; }
  leaveVehicle(a, dead = false) {
    const v = a.vehicle; if (!v) return; v.driver = null; a.vehicle = null; if (dead) return;
    v.exitPos(a.pos); a.pos.y = this.world.height(a.pos.x, a.pos.z); const p = { x: a.pos.x, z: a.pos.z }; this.world.col.resolve(p, 0.4, a.pos.y, 1.8); a.pos.x = p.x; a.pos.z = p.z; a.pos.y = this.world.height(p.x, p.z);
    a.state = 'ground'; a.onGround = true; a.vel.set(0, 0, 0); if (a.isPlayer) this.hud.setMode('ground');
  }

  finish(win) {
    if (this.over) return; this.over = true; this.phase = 'ended'; const p = this.player, M = this.mode, S = this.logic.summary(win);
    SAVE.coins += S.coins; SAVE.stats.matches++; if (M.ranked && win) SAVE.stats.wins++; if (S.mode === 'br') SAVE.stats.best = SAVE.stats.best ? Math.min(SAVE.stats.best, S.place) : S.place; if (S.mode !== 'zombie') SAVE.stats.kills += p.kills; save();
    Audio.engine(false, 0); Audio.wind(0); Audio.rain(0); Audio.play(win ? 'win' : 'lose');
    const pr = recordMatch({ mode: S.mode, wave: S.wave || 0, win, place: S.place, total: S.total, kills: p.kills, dmg: p.dmgDealt, time: this.time, nades: p.nadeKills, shots: p.shots, hits: p.hits, heads: p.heads, xpOverride: S.xpOverride });
    this.app.onMatchEnd({ ...S, win, acc: p.shots ? Math.round((p.hits / p.shots) * 100) : null, kills: p.kills, dmg: Math.round(p.dmgDealt), time: this.time, xp: pr.xp, lvl: pr.lvl, up: pr.up, lvlCoins: pr.lvlCoins, rank: pr.rank, ach: pr.ach, lvlGems: pr.lvlGems, meta: pr.meta });
  }

  // conquistas liberadas durante a partida (baús, emotes...)
  onAch() { for (const a of checkAch(null)) this.hud.toast('Conquista: ' + a.name + ' · +' + a.reward + ' moedas'); }

  // suprimento aéreo: caiu no chão. Bots próximos vão buscar.
  onDropLanded(c) {
    this.hud.banner('SUPRIMENTO NO CHÃO', 'Marcado no mapa e na bússola · abra para pegar loot raro', 3600); Audio.play('start');
    for (const b of this.bots) if (b.alive && b.state === 'ground' && b.ai.mode !== 'combat' && !b.ai.crate && Math.hypot(b.pos.x - c.x, b.pos.z - c.z) < 230 && Math.random() < 0.55) { b.ai.crate = c; b.ai.crateTO = 70; b.ai.wp = []; b.ai.lootItem = null; b.ai.wp.push({ x: c.x, z: c.z + 1.2 }); }
  }
  airdropTick(dt) {
    if (!this.mode.zone || this.phase !== 'battle' || this.drops >= AIRDROP.max) return;
    this.dropT -= dt; if (this.dropT > 0) return;
    const z = this.zone.to.r > 0 ? this.zone.to : this.zone.cur, W = this.world; this.dropT = AIRDROP.every;
    for (let t = 0; t < 14; t++) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * Math.max(10, z.r * 0.8), x = z.x + Math.cos(a) * d, zz = z.z + Math.sin(a) * d, h = W.height(x, zz);
      if (h < 2 || W.col.blocked(x, zz, 3, h, 2.5) || W.indoor(x, zz)) continue;
      this.crates.spawnDrop(x, zz); this.drops++; this.hud.banner('SUPRIMENTO AÉREO', 'Uma caixa está descendo · veja no mapa e na bússola', 4200); Audio.play('zone'); return;
    }
  }

  // ---- visuais ----
  syncActor(a, dt) {
    if (a.gone || a.puppet) return; // fora do evento / o dragão do treino é desenhado pelo DragonMode
    if (!a.isPlayer && a.state !== 'plane') { // LOD: bots distantes não são desenhados nem animados
      // além disso o personagem teria 2 ou 3 pixels; o zoom da mira aumenta o alcance
      const c = this.camera.position, dx = a.pos.x - c.x, dz = a.pos.z - c.z, lim = (a.state === 'fall' || a.state === 'chute' || (this.war && this.war.active) ? 620 : 260) * Math.max(1, 68 / this.camera.fov), far = dx * dx + dz * dz > lim * lim;
      if (far !== a._far) { a._far = far; a.root.visible = !far; }
      if (far) return;
      const d2 = dx * dx + dz * dz, det = this.app.Q.detail, nd = det >= 2 ? 26 : det === 1 ? 18 : 11; a.char.setLod(a.char.lo ? d2 > nd * nd : d2 > (nd + 5) * (nd + 5)); // modelo detalhado só para bots perto
    }
    const ch = a.char; let mode = 'ground', extra = {};
    if (a.state === 'plane') mode = 'sit';
    else if (a.state === 'fall') { mode = 'fall'; a.root.position.set(a.pos.x, a.pos.y - 0.45, a.pos.z); ch.root.rotation.y = a.yaw; extra.fallPitch = -1.2 - clamp(-a.vel.y / 60, 0, 1) * 0.35; }
    else if (a.state === 'chute') { mode = 'chute'; a.root.position.copy(a.pos); ch.root.rotation.y = a.yaw; a.chuteK = Math.min(1, a.chuteK + dt * 1.6); const k = a.chuteK; a.chute.scale.set(k, k, k); a.chute.position.y = 1.83; a.chute.rotation.y = a.yaw; }
    else if (a.state === 'vehicle') { mode = 'drive'; const v = a.vehicle; v.seatWorld(a.root.position); a.root.position.y -= 0.5; ch.root.rotation.y = v.yaw; extra.steer = v.steer; a.pos.copy(v.pos); }
    else if (a.state === 'dead') mode = 'dead';
    else if (a.state === 'mount') { a.mount.seat(a); mode = a.mount.kind === 'turret' ? 'drive' : 'sit'; }
    else { a.root.position.copy(a.pos); ch.root.rotation.y = a.yaw; if (a.weapon === null && a.speed < 0.3) mode = 'idle'; }
    if (mode === 'ground' || mode === 'idle') { // animação do corpo: direção do movimento, pulo/pouso, recarga, troca, ciclo de ferrolho/pump, arremesso e construção
      const spd = a.speed; let ma = 0; if (spd > 0.35) { const yy = a.yaw, vx = a.vel.x, vz = a.vel.z; ma = Math.atan2((vx * Math.cos(yy) - vz * Math.sin(yy)), (-vx * Math.sin(yy) - vz * Math.cos(yy))); }
      const wd = a.wdef, rl = a.reloadT > 0 && a.reloadDur > 0 ? 1 - a.reloadT / a.reloadDur : -1;
      extra.moveAng = ma; extra.slide = a.slideT > 0; extra.prone = a.prone; extra.air = !a.onGround; extra.vy = a.vy; extra.jumpT = a.jumpT; extra.landK = a.landT > 0 ? a.landV * Math.sin(Math.PI * clamp(1 - a.landT / 0.32, 0, 1)) : 0;
      extra.reload = rl; extra.cyc = wd && a.fireCd > 0 && wd.rof > 0.32 ? 1 - a.fireCd / wd.rof : -1;
      extra.swap = a.swapT > 0 ? 1 - a.swapT / a.swapDur : -1; extra.swapFrom = a.swapFrom; extra.swapTo = a.weapon ? a.weapon.id : null;
      extra.throwP = a.throwT > 0 ? 1 - a.throwT / (a.throwDur || 0.55) : -1; extra.buildP = a.buildT > 0 ? 1 - a.buildT / (a.buildDur || 0.5) : -1;
    }
    ch.update(dt, { mode, speed: a.state === 'ground' ? a.speed : 0, crouch: a.crouch, pitch: a.pitch, recoil: a.recoil, healing: a.useT > 0 && a.useItem !== 'energy', zombie: a.isZombie, emote: a.emote, emoteT: a.emoteT, ...extra });
    if ((a.isPlayer && !(a.mount && a.mount.kind === 'jet')) || a.state === 'ground') a.root.visible = true;
    if (this.dragon && (a.isPlayer || a === this.dragon.owner)) this.dragon.dressHuman(a);
    // passos
    if (a.state === 'ground' && a.onGround && a.speed > 1.5) { a.stepT -= dt * a.speed * 0.22; if (a.stepT <= 0) { a.stepT = 1; const d = Math.hypot(a.pos.x - this.player.pos.x, a.pos.z - this.player.pos.z); if (a.isPlayer) Audio.play('step'); else if (d < 25) Audio.playAt('step', d * 1.5); this.stepFx(a, d); } }
    // poeira do pouso (uma vez por aterrissagem)
    if (a.state === 'ground' && a.landT > 0.25) { if (!a.landFx) { a.landFx = true; if (a.landV > 0.28 && a.pos.distanceToSquared(this.player.pos) < 1600) this.stepFx(a, 0, 2.2); } } else if (a.landT <= 0) a.landFx = false;
  }

  // poeira (terra/areia) ou respingo (água) nos pés; só perto do jogador
  stepFx(a, d, big = 1) {
    if (d > 28 || (big === 1 && (a.speed < 4.6 || a.crouch || a.prone))) return;
    const W = this.world, th = W.height(a.pos.x, a.pos.z);
    if (th < -0.08 && a.pos.y < 0.2) { this.fx.splash(a.pos.x, -0.05, a.pos.z, 0.8 * big); return; }
    if (a.pos.y - th > 0.3) return; // dentro de construção/sobre piso
    this.fx.dust(a.pos.x, a.pos.y, a.pos.z, th < 4 ? 0xe9d293 : 0xab9a72, big > 1 ? 9 : 2, big > 1 ? 1.5 : 0.85);
  }

  // veículos têm várias peças (uma chamada de desenho cada): longe da câmera ficam desligados
  cullVehicles() {
    const c = this.camera.position, lim = 280 * Math.max(1, 68 / this.camera.fov), l2 = lim * lim;
    for (const v of this.vehicles) { const dx = v.pos.x - c.x, dz = v.pos.z - c.z; v.mesh.visible = !!v.driver || dx * dx + dz * dz < l2; }
  }

  contactShadows() {
    const B = this.blobs, W = this.world, T = W.terrain, cam = this.camera.position;
    B.mat.opacity = this.app.Q.shadows ? 0.26 : 0.48; B.begin();
    for (const a of this.actors) {
      if (!a.alive || a.gone || a.dragon || !a.root.visible || !(a.state === 'ground' || a.state === 'chute' || a.state === 'fall') || a.pos.distanceToSquared(cam) > 4900) continue;
      if (a.prone) B.add(T, a.pos.x, a.pos.y, a.pos.z, a.onGround, 0.85, 1.9, a.yaw); else B.add(T, a.pos.x, a.pos.y, a.pos.z, a.state === 'ground' && a.onGround, 0.95, 0.95);
    }
    for (const v of this.vehicles) if (v.pos.distanceToSquared(cam) < 14400) { const moto = v.kind === 'moto'; B.add(T, v.pos.x, v.pos.y, v.pos.z, true, moto ? 1.1 : 2.7, moto ? 2.5 : 4.4, v.yaw); }
    B.end();
  }

  survival(a, dt) {
    if (a.state !== 'ground' && a.state !== 'vehicle') return;
    const sprinting = a.speed > 6.8 && !a.dragon; a.energy = clamp(a.energy + (sprinting ? -11 : a.boost > 0 ? 9 : 4.5) * dt, 0, 100);
    if (a.boost > 0) { a.boost -= dt; a.hp = Math.min(100, a.hp + 1.6 * dt); }
    if (a.ab.regen && a.alive && a.hp < 100 && this.time - a.lastHitT > 6) a.hp = Math.min(100, a.hp + a.ab.regen * dt);
    if (a.energy <= 0 && a.hp > 1) a.hp = Math.max(1, a.hp - 0.2 * dt); // exaustão
    if (!this.zone.inside(a.pos.x, a.pos.z)) { a.zoneAcc = (a.zoneAcc || 0) + this.zone.dmg * dt; if (a.zoneAcc >= 1) { const d = Math.floor(a.zoneAcc); a.zoneAcc -= d; a.hurt(this, d, null, false, 'zona', true); } if (a.isPlayer) this.hud.zoneWarn(true); } else if (a.isPlayer) this.hud.zoneWarn(false);
  }

  update(dt) {
    if (this.paused || this.over) { if (this.over) this.postUpdate(dt); return; }
    dt = Math.min(dt, 0.05); this.time += dt;
    this.sky.setTime(this.logic.skyTime(this.time));
    if (this.war && this.war.active) { this.war.update(dt); return; } // evento: o diretor cuida do quadro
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
    this.zone.update(dt); this.grenades.update(dt); this.ice.update(dt); this.logic.update(dt); this.crates.update(dt); this.airdropTick(dt); this.dragon.update(dt);
    for (const v of this.vehicles) if (!v.driver) { if (Math.abs(v.speed) > 0.05) v.update(dt, 0, 0, false, this); }
    this.postUpdate(dt);
    if (this.pendingEnd) { this.pendingEnd.t -= dt; if (this.pendingEnd.t <= 0) this.finish(this.pendingEnd.win); }
    if (this.phase === 'battle') this.battleT += dt;
  }

  postUpdate(dt) {
    for (const a of this.actors) this.syncActor(a, dt);
    this.loot.update(dt, this.player.pos.x, this.player.pos.z, this.camera);
    this.pc.updateCamera(dt);
    { const c = this.camera, big = !!(this.dragon && this.dragon.farView), far = this.scene.fog.far; this.world.update(c.position.x, c.position.z, this.sky.night || 0, big ? Math.min(far, 1500) : far, c.position.y, Math.max(1, 68 / c.fov), big ? 850 : far); }
    this.cullVehicles();
    this.sky.follow(this.camera.position, this.spectate && !this.player.alive ? this.spectate.pos : this.player.pos, dt);
    this.fx.update(dt); this.weather.update(dt, this.camera.position);
    tickGfx(dt); { const f = this.spectate && !this.player.alive ? this.spectate.pos : this.player.pos; this.world.grass.update(f.x, f.z, f.y); }
    this.contactShadows();
    this.hud.update(this, dt);
  }

  dispose() {
    this.war && this.war.dispose();
    for (const a of this.actors) { if (a.root.parent) a.root.parent.remove(a.root); }
    for (const v of this.vehicles) this.scene.remove(v.mesh);
    if (this.grenades) { this.grenades.clear(); this.scene.remove(this.grenades.warm); } this.ice && this.ice.dispose(); this.blobs && this.blobs.dispose(); this.weather && this.weather.dispose(this.sky); this.scene.remove(this.beam); if (this.plane && this.planeActive) this.scene.remove(this.plane.mesh);
    this.dragon && this.dragon.dispose(); this.crates && this.crates.dispose(); this.loot.clear(); this.zone.setVisible(false); this.zone.onPhase = null; this.app.world.labels.visible = false;
  }
}
