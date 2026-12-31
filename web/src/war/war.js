// EVENTO ESPECIAL — GUERRA DO DRAGÃO. Quando alguém vira o dragão, a partida para, todos os vivos vão para uma
// base aérea no meio do oceano e lutam em equipe contra ele. Este arquivo é o "diretor": transição, chegada
// cinematográfica, chefe, habilidades, bots e o fim do evento. Só roda em partidas desse tipo; o resto do jogo não muda.
import * as THREE from 'three';
import { Arena } from './arena.js';
import { Turret, Jet, Missiles, HEAVY } from './mounts.js';
import { WAR, TURRETS, JETS, PLATFORM, DRAGON_START, spawnPoints, surfaceAt, bossMax, ARMOR_K, STORM, WAVE } from './layout.js';
import { Actor } from '../actor.js';
import { BotAI } from '../bots.js';
import { Vehicle } from '../vehicle.js';
import { IceWalls } from '../icewall.js';
import { shoot, updateWeaponTimers } from '../combat.js';
import { stepAir, stepGround, land, SPEED } from '../movement.js';
import { makeTag } from '../modes.js';
import { WEAPONS } from '../config.js';
import { Audio } from '../audio.js';
import { Input } from '../input.js';
import { fmtTime, clamp, TAU } from '../util.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const R = Math.random;
const rnd = (a) => (Math.random() - 0.5) * a;
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const INTRO = 10.5;

// ---------- regras da partida enquanto dura a guerra ----------
class WarLogic {
  constructor(m, war) { this.m = m; this.war = war; }
  skyTime() { return 1; }
  weather() { return 'storm'; }
  setup() {}
  begin() {}
  update() {}
  teamAlive() { return this.war.aliveCount(); }
  onPlayerDeath(killer) {
    const m = this.m, war = this.war;
    if (!war.dragonLocal) {
      m.hud.setMode('dead'); m.pc.killer = killer; Audio.play('lose'); m.spectate = war.aliveFighter();
      if (m.spectate) m.hud.banner('VOCÊ CAIU', 'Acompanhe sua equipe até o fim da guerra', 3200);
    }
    war.check();
  }
  onKill(victim) { const m = this.m, war = this.war; if (war.dragonLocal && victim !== war.dragonActor) war.downed++; if (m.spectate === victim) m.spectate = this.war.aliveFighter(); this.war.check(); }
  hud(m) {
    const war = this.war;
    return { a: [war.aliveCount(), 'COMBATENTES'], b: [war.dragonLocal ? war.downed : Math.round(m.player.dmgDealt), war.dragonLocal ? 'ABATES' : 'DANO'], c: null, zone: 'GUERRA DO DRAGÃO · ' + fmtTime(Math.max(0, WAR.TIME - war.elapsed)) };
  }
  quitText() { return 'Você abandona a Guerra do Dragão e não ganha moedas.'; }
  crates() { return 0; }
  summary(win) {
    const war = this.war, m = this.m, p = m.player, r = war.result || { dragonWon: false, why: 'hp' }, left = Math.ceil((war.boss.hp / war.boss.max) * 100);
    const sub = war.dragonLocal
      ? (r.dragonWon ? (r.why === 'time' ? 'O tempo acabou e o dragão continua de pé.' : 'A base caiu: nenhum combatente restou.') : (r.why === 'time' ? 'O tempo acabou com a equipe em vantagem.' : 'Os combatentes derrubaram o dragão no oceano.'))
      : (r.dragonWon ? (r.why === 'time' ? 'O tempo acabou e o dragão resistiu.' : 'O dragão destruiu toda a resistência.') : (r.why === 'time' ? 'A equipe resistiu até o dragão recuar.' : 'O dragão foi derrotado. A base está salva!'));
    const dmg = Math.min(200, Math.round(p.dmgDealt / (war.dragonLocal ? 8 : 60)));
    return { mode: 'war', place: win ? 1 : 2, total: war.total + 1, coins: 40 + (win ? 180 : 40) + dmg, title: win ? 'VITÓRIA!' : 'DERROTA', badge: win ? '★' : '✕', sub, placeCell: left + '%', placeLbl: 'VIDA DO DRAGÃO' };
  }
}

// ---------- companheiros de equipe controlados pelo jogo ----------
class WarBot {
  constructor(war, b, role, post, skill) {
    this.war = war; this.b = b; this.nav = new BotAI(b, war.m, skill); this.skill = skill; this.role = role; this.post = post;
    this.t = R() * 2; this.postT = 0; this.burstT = R() * 1.5; this.firing = false; this.strafe = R() < 0.5 ? 1 : -1; this.dest = null; this.destT = 0; this.phase = 'orbit'; this.phaseT = 3 + R() * 5; this.side = R() < 0.5 ? 1 : -1; this.think = 0; this.err = { x: 0, y: 0 };
  }
  hear() {}
  air(dt) {
    const b = this.b, m = this.war.m;
    const tx = clamp(b.pos.x, PLATFORM.x0 + 20, PLATFORM.x1 - 20), tz = clamp(b.pos.z, -60, 40), d = Math.hypot(tx - b.pos.x, tz - b.pos.z) || 1;
    stepAir(m, b, (tx - b.pos.x) / d, (tz - b.pos.z) / d, 0, 0, dt); b.yaw = yawTo(b.vel.x, b.vel.z);
    return b.pos.y - Math.max(0, surfaceAt(b.pos.x, b.pos.z));
  }
  // rajadas: atira um tempo, para um tempo
  trigger(dt, on, off) { this.burstT -= dt; if (this.burstT <= 0) { this.firing = !this.firing; this.burstT = (this.firing ? on : off) * (0.7 + R() * 0.6); this.err.x = rnd(0.11) * (1.2 - this.skill); this.err.y = rnd(0.09) * (1.2 - this.skill); } return this.firing; }
  update(dt) {
    const b = this.b;
    if (b.state === 'mount') { const mt = b.mount; mt.control(b, dt, mt.kind === 'turret' ? this.gunner(dt, mt) : this.pilot(dt, mt)); return; }
    if (b.state === 'ground') this.ground(dt);
  }
  gunner(dt, t) {
    const c = this.war.bossChest(_a), inp = { yaw: t.yaw, pitch: t.pitch, fire: false, exit: false }; if (!c) return inp;
    const dx = c.x - t.pos.x, dy = c.y - (t.pos.y + 3), dz = c.z - t.pos.z, flat = Math.hypot(dx, dz), want = yawTo(dx, dz) + this.err.x, d = angle(want - t.yaw);
    inp.yaw = t.yaw + clamp(d, -1.6 * dt, 1.6 * dt); inp.pitch = t.pitch + clamp(Math.atan2(dy, flat) + this.err.y - t.pitch, -1.2 * dt, 1.2 * dt);
    inp.fire = this.trigger(dt, 1.1, 2) && Math.abs(d) < 0.15;
    return inp;
  }
  pilot(dt, jet) {
    const c = this.war.bossChest(_a), inp = { yaw: jet.yaw, pitch: 0.1, fire: false, missile: false, throttle: 0, exit: false }; if (!c || jet.state !== 'fly') return inp;
    const dx = c.x - jet.pos.x, dy = c.y - jet.pos.y, dz = c.z - jet.pos.z, flat = Math.hypot(dx, dz);
    this.phaseT -= dt;
    if (this.phaseT <= 0 || (this.phase === 'attack' && flat < 170)) { this.phase = this.phase === 'attack' || flat < 250 ? 'orbit' : 'attack'; this.phaseT = this.phase === 'attack' ? 4 + R() * 2 : 4 + R() * 5; if (R() < 0.3) this.side = -this.side; }
    if (this.phase === 'attack') {
      inp.yaw = yawTo(dx, dz) + this.err.x * 0.5; inp.pitch = Math.atan2(dy, flat) + this.err.y * 0.5;
      const on = Math.abs(angle(inp.yaw - jet.yaw)) < 0.12 && flat < 620;
      inp.fire = this.trigger(dt, 0.9, 1.1) && on; inp.missile = on && R() < dt * 0.25;
    } else {
      const a = Math.atan2(jet.pos.z - c.z, jet.pos.x - c.x) + 0.55 * this.side, px = c.x + Math.cos(a) * 330, pz = c.z + Math.sin(a) * 330;
      inp.yaw = yawTo(px - jet.pos.x, pz - jet.pos.z); inp.pitch = Math.atan2(c.y + 70 - jet.pos.y, 160);
    }
    inp.exit = jet.hp < 40;
    return inp;
  }
  ground(dt) {
    const b = this.b, war = this.war, m = war.m;
    if (b.useT > 0) { stepGround(m, b, 0, 0, dt, false); return; }
    const flee = war.dangerAt(b.pos.x, b.pos.z);
    if (flee && this.skill > 0.45) { this.nav.walk(flee, SPEED.sprint * 0.95, dt); return; }
    if (b.hp < 50 && (b.items.medkit || b.items.bandage)) { b.startUse(b.items.medkit && b.hp < 40 ? 'medkit' : 'bandage') || b.startUse('medkit'); return; }
    // vai para o posto (torreta ou caça)
    const mt = this.post;
    if (mt && mt.free) {
      const d = Math.hypot(mt.pos.x - b.pos.x, mt.pos.z - b.pos.z);
      if (d < (mt.kind === 'jet' ? 7 : 4)) { mt.enter(b); return; }
      this.nav.walk({ x: mt.pos.x, z: mt.pos.z }, SPEED.sprint, dt); this.postT += dt; if (this.postT > 30) this.post = null; return;
    }
    const c = war.bossChest(_a); if (!c) { stepGround(m, b, 0, 0, dt, false); return; }
    this.destT -= dt;
    if (!this.dest || this.destT <= 0) { // procura um lugar no convés, do lado em que o dragão está
      this.destT = 4 + R() * 5;
      const hx = clamp(c.x + rnd(260), PLATFORM.x0 + 15, PLATFORM.x1 - 15), hz = clamp(c.z + 120 + R() * 140, PLATFORM.z0 + 12, 50);
      this.dest = { x: hx, z: hz };
    }
    const dx = c.x - b.pos.x, dz = c.z - b.pos.z, flat = Math.hypot(dx, dz), moving = Math.hypot(this.dest.x - b.pos.x, this.dest.z - b.pos.z) > 4;
    const shooting = this.trigger(dt, 1.4, 1.2) && flat < 500 && b.weapon;
    if (moving) this.nav.walk(this.dest, shooting ? SPEED.run * 0.6 : SPEED.run, dt);
    else stepGround(m, b, Math.cos(b.yaw) * this.strafe * 1.2, -Math.sin(b.yaw) * this.strafe * 1.2, dt, false);
    if (R() < dt * 0.4) this.strafe = -this.strafe;
    if (shooting && b.fireCd <= 0) {
      const oy = b.eyeY, ty = c.y - 40 + R() * 70, yaw = yawTo(dx, dz) + this.err.x * 0.6, pitch = Math.atan2(ty - oy, flat) + this.err.y * 0.6, cp = Math.cos(pitch);
      b.yaw = yaw; b.pitch = clamp(pitch, -0.8, 0.9);
      shoot(m, b, b.pos.x, oy, b.pos.z, -Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp, 1.2);
    }
  }
}

// ---------- o dragão controlado pelo jogo (no treino do evento) ----------
export class DragonBrain {
  constructor(war) { this.war = war; this.focus = null; this.focusT = 0; this.fireT = 3; this.tailT = 8; this.roarT = 14; this.firing = false; this.flyT = 18 + R() * 10; this.hold = 0; this.abT = 7; this.side = 1; this.yaw = Math.PI; this.pitch = -0.2; }
  think(dt) {
    const war = this.war, dg = war.m.dragon, out = { yaw: this.yaw, pitch: this.pitch, mx: 0, my: 0, sprint: false, fire: false, holdFly: false, jump: false, bite: false, tail: false, roar: false };
    this.focusT -= dt;
    if (!this.focus || !this.focus.alive || this.focusT <= 0) { const list = war.fighters(); this.focus = list.length ? list[Math.floor(R() * list.length)] : null; this.focusT = 6 + R() * 5; if (R() < 0.4) this.side = -this.side; }
    const f = this.focus; if (!f) return out;
    const dx = f.pos.x - dg.pos.x, dz = f.pos.z - dg.pos.z, d = Math.hypot(dx, dz), want = yawTo(dx, dz);
    this.yaw += clamp(angle(want - this.yaw), -1.5 * dt, 1.5 * dt);
    this.pitch += (clamp(Math.atan2(f.pos.y - (dg.pos.y + 140), d), -0.9, 0.3) - this.pitch) * Math.min(1, dt * 3);
    const aligned = Math.abs(angle(want - this.yaw)) < 0.3;
    if (d > 370) out.my = 1; else if (d < 240) out.my = -0.6; else out.mx = 0.35 * this.side;
    out.sprint = d > 480;
    this.fireT -= dt; if (this.fireT <= 0) { this.firing = !this.firing; this.fireT = this.firing ? 1.4 + R() * 1.2 : 3.5 + R() * 3; }
    out.fire = this.firing && aligned && d < 520;
    this.tailT -= dt; this.roarT -= dt;
    if (aligned && d > 110 && d < 235 && dg.cd.bite <= 0 && R() < dt * 0.6) out.bite = true;
    const near = war.fighters().filter((a) => Math.hypot(a.pos.x - dg.pos.x, a.pos.z - dg.pos.z) < 170).length;
    if (near >= 2 && this.tailT <= 0 && dg.cd.tail <= 0) { out.tail = true; this.tailT = 14 + R() * 8; }
    if (near >= 3 && this.roarT <= 0 && dg.cd.roar <= 0) { out.roar = true; this.roarT = 22 + R() * 10; }
    this.flyT -= dt; if (this.flyT <= 0 && !dg.air && !dg.act) { out.jump = true; this.flyT = 22 + R() * 14; this.hold = 3 + R() * 2; }
    if (this.hold > 0) { this.hold -= dt; if (dg.air) { out.holdFly = this.hold > 1.2; out.my = 0.7; } }
    // habilidades especiais
    this.abT -= dt;
    if (this.abT <= 0 && aligned && !dg.air) { this.abT = 8 + R() * 6; if (war.cd.storm <= 0 && (war.cd.wave > 0 || R() < 0.6)) war.castStorm(f.pos.x, f.pos.z); else if (war.cd.wave <= 0) war.castWave(want); }
    out.yaw = this.yaw; out.pitch = this.pitch;
    return out;
  }
}

// ---------- o diretor ----------
export class DragonWar {
  constructor(m) { this.m = m; this.phase = 'off'; this.t = 0; this.elapsed = 0; this.downed = 0; this.mounts = []; this.marks = []; this.pending = []; this.wave = null; this.cd = { storm: 0, wave: 0 }; this.boss = { hp: 1, max: 1 }; this.total = 0; this.dragonActor = null; this.dragonLocal = false; this.dom = null; }
  get active() { return this.phase !== 'off'; }
  // partida parada: ninguém leva dano
  get busy() { const s = this.phase; return s === 'transform' || s === 'freeze' || s === 'intro' || s === 'end'; }
  get ownsCamera() { if (this.phase === 'intro') return true; const m = this.m; return this.active && !this.dragonLocal && !m.player.alive && !!(m.spectate && m.spectate.mount); }
  canStart() { const m = this.m; return this.phase === 'off' && !m.online && (m.mode.id === 'br' || m.mode.id === 'squad'); }

  // ---------- começo ----------
  // o jogador começou a se transformar: a partida pausa (só a transformação continua rodando)
  hold() {
    if (!this.canStart()) return false;
    const m = this.m; this.phase = 'transform'; this.t = 0; this.dragonLocal = true; this.dragonActor = m.player;
    this.ui(); m.hud.root.dataset.war = '1'; return true;
  }
  release() { const root = this.m.hud.root; if (root) delete root.dataset.war; if (this.dom) { this.dom.remove(); this.dom = null; } this.phase = 'off'; this.dragonActor = null; }
  // chamado quando a transformação do jogador termina: a partida para e todos vão para o oceano
  start() {
    if (this.phase !== 'transform' && !this.canStart()) return false;
    const m = this.m;
    this.phase = 'freeze'; this.t = 0; this.dragonLocal = true; this.dragonActor = m.player;
    this.ui(); m.hud.root.dataset.war = '1'; m.hud.root.dataset.cine = '1'; Input.clearPressed();
    this.caption('GUERRA DO DRAGÃO', 'A partida parou. Todos os sobreviventes estão sendo levados para o oceano…');
    Audio.play('zone'); Audio.play('roar', 0.8);
    return true;
  }
  // treino do evento: o dragão é do jogo e o jogador luta contra ele
  startTraining() {
    const m = this.m; this.dragonLocal = false;
    const d = new Actor(m.actors.length, 'Dragão', false, 0, 0, 0, { lo: true }); d.puppet = true; d.team = 1; d.state = 'ground'; m.actors.push(d); this.dragonActor = d;
    this.ui(); m.hud.root.dataset.war = '1'; m.hud.setMode('ground');
    this.setup(); this.beginIntro();
  }
  ui() {
    if (this.dom) return;
    const d = document.createElement('div'); d.id = 'warfx';
    d.innerHTML = '<div class="wfade"></div><div class="wbar top"></div><div class="wbar bot"></div><div class="wtitle"><b></b><small></small></div><button class="wskip" data-act="wSkip">PULAR ▶▶</button><div class="wwarn"></div>';
    this.m.hud.root.appendChild(d); this.dom = d;
  }
  caption(title, sub) { const t = this.dom.querySelector('.wtitle'); t.classList.toggle('on', !!title); if (title) { t.firstChild.textContent = title; t.lastChild.textContent = sub || ''; } }
  fade(on) { this.dom.querySelector('.wfade').classList.toggle('on', on); }

  // ergue a base no oceano e leva todo mundo para lá
  setup() {
    const m = this.m, app = m.app;
    for (const a of m.actors) if (a.alive && a.vehicle) m.leaveVehicle(a);
    if (m.planeActive) m.endPlane();
    this.arena = new Arena(m.scene, app.Q.detail === 0);
    this.arena.onThunder = (v) => Audio.play('thunder', v);
    this.island = m.world; app.world.group.visible = false; app.world.labels.visible = false; m.world = this.arena;
    m.loot.clear(); m.loot.world = this.arena;
    for (const v of m.vehicles) m.scene.remove(v.mesh);
    m.vehicles.length = 0; for (const s of this.arena.vehicleSpots) m.vehicles.push(new Vehicle(m.scene, s.kind, s.x, s.z, s.yaw, this.arena));
    m.crates.dispose(); m.crates = { list: [], update() {}, populate() {}, dispose() {}, spawnDrop() {}, startOpen() {}, nearest: () => null, freeSpot: () => null };
    m.grenades.clear(); m.ice.dispose(); m.ice = new IceWalls(m);
    m.zone.setVisible(false); m.zone.started = false; m.zone.onPhase = null;
    m.setMarker(null); m.phase = 'battle'; m.pendingEnd = null; m.spectate = null;
    this.prevLogic = m.logic; m.logic = new WarLogic(m, this);
    m.weather.set('storm', m.sky); m.wx = m.weather.kind; this.arena.stormSky(m.sky);
    this.teams();
    this.missiles = new Missiles(this);
    this.turrets = TURRETS.map((t) => new Turret(this, t)); this.jets = JETS.map((j) => new Jet(this, j)); this.mounts = [...this.turrets, ...this.jets];
    this.posts();
    this.placeDragon();
    this.bossUI();
  }
  // todos os sobreviventes contra o dragão, com equipamento de guerra
  teams() {
    const m = this.m, pts = spawnPoints(); let n = 0;
    for (const a of m.actors) {
      if (a === this.dragonActor) { a.team = 1; continue; }
      this.untag(a); a.team = 0;
      if (!a.alive) { m.scene.remove(a.root); a.gone = true; continue; } // quem já caiu fica na ilha
      this.kit(a, pts[n % pts.length]); n++;
    }
    this.total = n;
    if (!this.dragonLocal) this.aimStart();
  }
  untag(a) { if (a.tag) { a.root.remove(a.tag); a.tag.material.map.dispose(); a.tag.material.dispose(); a.tag = null; } }
  aimStart() { const m = this.m; m.player.ammo.light = m.player.ammo.medium = m.player.ammo.heavy = m.player.ammo.shell = 999; m.pc.camYaw = 0; m.pc.camPitch = 0.12; }
  kit(a, s) {
    const m = this.m;
    a.cancelUse(); a.emote = null; a.opening = null; a.reloadT = 0; a.slideT = 0; a.setStance('stand'); a.chute.visible = false; a.char.root.rotation.x = 0; a.mount = null;
    a.weapons = [{ id: 'ceifador', mag: WEAPONS.ceifador.mag, att: {} }, { id: 'aurora', mag: WEAPONS.aurora.mag, att: {} }]; a.cur = 0; a.fireCd = 0.5;
    for (const k in a.ammo) a.ammo[k] = a.isPlayer ? 999 : 9999;
    a.items.medkit = 2; a.items.bandage = 5; a.items.energy = 2; a.items.grenade = 2; a.items.ice = 2;
    a.hp = 100; a.energy = 100; if (a.vest < 2) a.setVest(2); else a.vestDur = 999; if (a.helmet < 2) a.setHelmet(2);
    a.pos.set(s.x, surfaceAt(s.x, s.z), s.z); a.vel.set(0, 0, 0); a.vy = 0; a.yaw = s.yaw; a.pitch = 0.2; a.state = 'ground'; a.onGround = true; a.landT = 0; a.speed = 0;
    m.scene.add(a.root); a.root.visible = true; a._far = false; a.syncVisual();
    if (!a.isPlayer) { const t = makeTag(a.name, '#3ee07a'); a.root.add(t); a.tag = t; }
  }
  // cada bot recebe uma função: piloto, artilheiro ou infantaria
  posts() {
    const m = this.m, bots = m.actors.filter((a) => a.alive && !a.isPlayer && !a.puppet).sort(() => R() - 0.5);
    const nj = bots.length >= 3 ? Math.min(2, Math.max(1, Math.round(bots.length * 0.2))) : 0, nt = Math.min(3, Math.round(bots.length * 0.35));
    const jets = [this.jets[1], this.jets[3], this.jets[2]], turrets = [this.turrets[1], this.turrets[0], this.turrets[5], this.turrets[4]]; // sobram caças e torretas para o jogador
    bots.forEach((b, i) => {
      const role = i < nj ? 'jet' : i < nj + nt ? 'turret' : 'ground', post = role === 'jet' ? jets[i] : role === 'turret' ? turrets[i - nj] : null;
      b.ai = new WarBot(this, b, role, post, 0.45 + R() * 0.45);
    });
  }
  placeDragon() {
    const m = this.m, dg = m.dragon, a = this.dragonActor;
    this.boss.max = this.boss.hp = bossMax(this.total);
    a.hp = 100; a.alive = true; a.dragon = true; a.vehicle = null;
    if (this.dragonLocal) { dg.pos.set(DRAGON_START.x, -5, DRAGON_START.z); dg.yaw = DRAGON_START.yaw; m.pc.camYaw = DRAGON_START.yaw; m.pc.camPitch = -0.5; dg.camY = null; }
    else this.deployDragon(a);
    dg.war = this; dg.air = false; dg.vy = 0; dg.vel.set(0, 0, 0); dg.speed = 0; dg.act = null; dg.firing = 0; dg.breathing = false; dg.stamina = 1; dg.heat = 5; dg.hot = false;
    a.pos.copy(dg.pos); a.yaw = dg.yaw; a.vel.set(0, 0, 0); a.state = 'ground'; a.onGround = true;
    const r = dg.model.root; r.visible = true; r.position.copy(dg.pos); r.rotation.y = dg.yaw; r.scale.setScalar(62); dg.shadow.visible = false;
  }
  deployDragon(a) { this.m.dragon.deploy(a, DRAGON_START.x, -5, DRAGON_START.z, DRAGON_START.yaw, new DragonBrain(this)); }
  // ---------- barra gigante do chefe ----------
  bossUI() {
    const bar = document.getElementById('bossbar'); this.bar = bar; if (!bar) return;
    const b = bar.querySelector('b'); this.barTitle = b.innerHTML; b.innerHTML = 'DRAGÃO DE TRÊS CABEÇAS · <em></em>';
    this.barHp = -1; bar.classList.add('on'); this.m.hud.root.dataset.boss = '1'; this.updateBar();
  }
  updateBar() {
    const bar = this.bar; if (!bar) return; const hp = Math.ceil(this.boss.hp); if (hp === this.barHp) return; this.barHp = hp;
    bar.querySelector('i').style.width = clamp((hp / this.boss.max) * 100, 0, 100) + '%';
    bar.querySelector('em').textContent = hp.toLocaleString('pt-BR') + ' / ' + this.boss.max.toLocaleString('pt-BR');
  }

  // ---------- consultas ----------
  fighters() { return this.m.actors.filter((a) => a.alive && a !== this.dragonActor && !a.gone); }
  aliveCount() { let n = 0; for (const a of this.m.actors) if (a.alive && a !== this.dragonActor && !a.gone) n++; return n; }
  aliveFighter() { const l = this.fighters().filter((a) => !a.isPlayer); return l.find((a) => !a.mount) || l[0] || null; }
  bossBody() { const a = this.dragonActor, dg = this.m.dragon; return a && a.alive ? { x: dg.pos.x, y: dg.pos.y, z: dg.pos.z } : null; }
  bossChest(out) { const a = this.dragonActor, dg = this.m.dragon; return a && a.alive ? out.set(dg.pos.x, dg.pos.y + 100, dg.pos.z) : null; }

  // ---------- dano no chefe ----------
  bossHurt(a, dmg, src, weapon) {
    if (this.phase !== 'fight' || !a.alive) return 0;
    if (!HEAVY.includes(weapon)) dmg *= ARMOR_K; // o couro segura balas comuns
    dmg = Math.min(dmg, this.boss.hp);
    this.boss.hp -= dmg; a.hp = (100 * this.boss.hp) / this.boss.max; a.flash = 0.15; if (src) { a.lastHit = src; a.lastHitT = this.m.time; }
    if (a.isPlayer && weapon === 'Míssil') this.m.onDamage(a, src, 1, false);
    if (this.boss.hp <= 0.5) {
      this.boss.hp = 0; a.hp = 0; a.alive = false; a.state = 'dead'; a.deathT = this.m.time;
      if (src) { src.kills++; this.m.hud.feed(src.name, 'Dragão de Três Cabeças', weapon, true); }
      this.check();
    }
    return dmg;
  }

  // ---------- habilidades especiais do dragão ----------
  deckPoint(x, z) { // puxa o alvo para cima da base
    if (surfaceAt(x, z) > 0) return [x, z];
    const P = PLATFORM; return [clamp(x, P.x0 + 8, P.x1 - 8), clamp(z, P.z0 + 8, P.z1 - 8)];
  }
  ring(x, z, radius) {
    const y = Math.max(surfaceAt(x, z), 1) + 0.3, g = new THREE.Group();
    const mk = (geo, op) => { const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff3d2e, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide })); o.rotation.x = -Math.PI / 2; o.renderOrder = 3; return o; };
    g.add(mk(new THREE.RingGeometry(radius * 0.8, radius, 32), 1), mk(new THREE.CircleGeometry(radius * 0.8, 32), 0.36));
    g.position.set(x, y, z); this.arena.group.add(g); return g;
  }
  castStorm(x, z) {
    if (this.phase !== 'fight' || this.cd.storm > 0) return false;
    this.cd.storm = STORM.cd; [x, z] = this.deckPoint(x, z);
    const list = [];
    for (let i = 0; i < STORM.strikes; i++) { const a = R() * TAU, r = i ? Math.sqrt(R()) * STORM.spread : 0; list.push([x + Math.cos(a) * r, z + Math.sin(a) * r, STORM.delay + i * 0.11]); }
    this.addStorm(list);
    return true;
  }
  addStorm(list) {
    for (const [x, z, t] of list) this.pending.push({ t, x, z, mesh: this.ring(x, z, STORM.radius) });
    Audio.play('thunder', 0.8); if (!this.dragonLocal) this.warn('TEMPESTADE DE RAIOS · saia das marcas vermelhas');
  }
  strike(s) {
    const m = this.m, y = Math.max(surfaceAt(s.x, s.z), 0);
    this.arena.group.remove(s.mesh); this.disposeTree(s.mesh);
    this.arena.bolt(s.x, y, s.z, m.camera.position, 3, 320); this.arena.flash = 0.7; m.fx.explosion(s.x, y, s.z);
    const d = Math.hypot(m.camera.position.x - s.x, m.camera.position.z - s.z); Audio.playAt('boom', d * 0.5); if (d < 60) m.pc.shake = Math.max(m.pc.shake, 0.6);
    for (const a of this.fighters()) if (Math.hypot(a.pos.x - s.x, a.pos.z - s.z) < STORM.radius && Math.abs(a.pos.y - y) < 40) this.special(a, STORM.dmg, 'Tempestade do dragão');
    for (const mt of this.mounts) if (!mt.user && mt.hp > 0 && Math.hypot(mt.pos.x - s.x, mt.pos.z - s.z) < STORM.radius) mt.hurt(m, null, STORM.dmg, this.dragonActor, 'Tempestade do dragão');
  }
  special(a, dmg, name) {
    const p = this.dragonActor, done = a.hurt(this.m, dmg, p, false, name); if (done <= 0) return;
    p.dmgDealt += done; if (p.isPlayer) this.m.hitMarker({ head: false, kill: !a.alive, dmg: done });
  }
  castWave(yaw) {
    if (this.phase !== 'fight' || this.cd.wave > 0) return false;
    this.cd.wave = WAVE.cd;
    const dg = this.m.dragon; this.addWave(dg.pos.x - Math.sin(yaw) * 60, dg.pos.z - Math.cos(yaw) * 60, yaw);
    return true;
  }
  addWave(x, z, yaw) {
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw), o = { x, z };
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(WAVE.half * 2, WAVE.range), new THREE.MeshBasicMaterial({ color: 0x3fc8ff, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
    strip.geometry.rotateX(-Math.PI / 2); strip.rotation.y = yaw; strip.position.set(o.x + dx * WAVE.range / 2, WAR.DECK + 0.45, o.z + dz * WAVE.range / 2); strip.renderOrder = 3;
    const wall = this.waveMesh(); wall.rotation.y = yaw; wall.position.set(o.x, 0, o.z); wall.visible = false;
    this.arena.group.add(strip, wall);
    this.wave = { t: -WAVE.delay, o, dx, dz, front: 0, hit: new Set(), strip, wall };
    Audio.play('roar', 0.7); if (!this.dragonLocal) this.warn('ONDA GIGANTE · saia da faixa azul');
  }
  waveMesh() {
    const H = 34, g = new THREE.PlaneGeometry(WAVE.half * 2.1, 1, 36, 8), p = g.attributes.position, col = new Float32Array(p.count * 3);
    const deep = new THREE.Color('#1d6b86'), mid = new THREE.Color('#4fb0c4'), foam = new THREE.Color('#e4f4fa'), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), v = p.getY(i) + 0.5, edge = 1 - Math.pow(Math.min(1, Math.abs(x) / (WAVE.half * 1.05)), 4);
      const y = Math.sin(v * Math.PI * 0.62) * H * edge * (1 + Math.sin(x * 0.11) * 0.08) - 5;
      p.setXYZ(i, x, y, 14 - Math.pow(v, 1.6) * 24);
      if (v > 0.78) c.copy(foam); else c.copy(deep).lerp(mid, v / 0.78); if (v > 0.55 && R() < 0.25) c.lerp(foam, 0.6);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.9, side: THREE.DoubleSide, emissive: 0x14505f }));
  }
  disposeTree(o) { o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }); }
  updateWave(dt) {
    const w = this.wave; if (!w) return; const m = this.m; w.t += dt;
    if (w.t < 0) { w.strip.material.opacity = 0.18 + 0.2 * Math.abs(Math.sin(w.t * 9)); return; }
    w.front = w.t * WAVE.speed; w.wall.visible = true; w.wall.position.set(w.o.x + w.dx * w.front, 0, w.o.z + w.dz * w.front);
    w.strip.material.opacity = Math.max(0, 0.25 - w.t * 0.06);
    for (let i = 0; i < 4; i++) { const s = rnd(WAVE.half * 1.8), x = w.wall.position.x - w.dz * s, z = w.wall.position.z + w.dx * s; m.fx.burst(x, 24 + R() * 8, z, { n: 1, speed: 3, spread: 2, up: 4, life: 0.7, s0: 3, s1: 7, color: 0xdff2fa, g: 14, a: 0.8 }); }
    const hit = (p) => { const rx = p.x - w.o.x, rz = p.z - w.o.z, along = rx * w.dx + rz * w.dz, side = Math.abs(rx * -w.dz + rz * w.dx); return along > 0 && along <= w.front && along > w.front - 22 && side < WAVE.half && p.y < WAR.DECK + 26; };
    for (const a of this.fighters()) {
      if (w.hit.has(a) || !hit(a.pos)) continue; w.hit.add(a);
      if (a.state === 'ground' && !m.online) { const q = { x: a.pos.x + w.dx * WAVE.push, z: a.pos.z + w.dz * WAVE.push }; if (surfaceAt(q.x, q.z) > 0) { this.arena.col.resolve(q, 0.4, surfaceAt(q.x, q.z), 1.8); a.pos.x = q.x; a.pos.z = q.z; a.pos.y = surfaceAt(q.x, q.z); } }
      this.special(a, WAVE.dmg, 'Onda gigante'); if (a.isPlayer) m.pc.shake = Math.max(m.pc.shake, 1);
    }
    for (const mt of this.mounts) if (!mt.user && mt.hp > 0 && !w.hit.has(mt) && hit(mt.pos)) { w.hit.add(mt); mt.hurt(m, null, WAVE.dmg * 2, this.dragonActor, 'Onda gigante'); }
    if (w.front > WAVE.range) { this.arena.group.remove(w.strip, w.wall); this.disposeTree(w.strip); this.disposeTree(w.wall); this.wave = null; }
  }
  // para onde correr se estiver numa área marcada
  dangerAt(x, z) {
    for (const s of this.pending) { const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (d < STORM.radius + 2) return { x: x + (dx / (d || 1)) * 25, z: z + (dz / (d || 1)) * 25 }; }
    const w = this.wave;
    if (w) { const rx = x - w.o.x, rz = z - w.o.z, along = rx * w.dx + rz * w.dz, side = rx * -w.dz + rz * w.dx; if (Math.abs(side) < WAVE.half + 6 && along > w.front - 10 && along < w.front + 200) { const s = side < 0 ? -1 : 1; return { x: x - w.dz * s * 30, z: z + w.dx * s * 30 }; } }
    return null;
  }
  warn(text) { const e = this.dom && this.dom.querySelector('.wwarn'); if (!e) return; e.textContent = text; e.classList.add('on'); this.warnT = 2.2; }

  // ---------- controles do jogador na guerra ----------
  nearMount(p) {
    let best = null, bd = 1e9;
    for (const mt of this.mounts) { if (!mt.free) continue; const d = Math.hypot(mt.pos.x - p.pos.x, mt.pos.z - p.pos.z); if (d < (mt.kind === 'jet' ? 8 : 4.5) && d < bd && Math.abs(mt.pos.y - p.pos.y) < 5) { bd = d; best = mt; } }
    return best;
  }
  playerMount() {
    const m = this.m, p = m.player, pc = m.pc, I = Input, mt = p.mount, dt = this.dt;
    const a = I.pressed('wMissile'), b = I.pressed('reload');
    const x = I.pressed('interact'), y = I.pressed('vehicle');
    for (const k of ['jump', 'crouch', 'prone', 'ice', 'throwNade', 'slot0', 'slot1', 'useBandage', 'useMedkit', 'useEnergy', 'emote', 'shoulder', 'heal']) I.pressed(k);
    if (mt.kind === 'turret') pc.camPitch = clamp(pc.camPitch, -0.15, 1.15);
    pc.prompt = { text: mt.kind === 'turret' ? 'Sair da torreta' : mt.state === 'fly' ? 'Ejetar' : 'Sair do caça', kind: 'exit' };
    mt.control(p, dt, { yaw: pc.camYaw, pitch: pc.camPitch, fire: I.held.fire, missile: a || b, throttle: I.my, exit: x || y });
    if (p.mount && p.mount.kind === 'jet') { const e = this.m.hud.root.querySelector('.wmis'); if (e) e.style.setProperty('--cd', (p.mount.misCd / 6).toFixed(2)); if (p.mount.outside) this.warn('VOLTE PARA A ZONA DE COMBATE'); }
    Audio.wind(mt.kind === 'jet' ? clamp(mt.speed / 140, 0, 1) : 0);
  }

  // ---------- quadro a quadro ----------
  update(dt) {
    const m = this.m; this.t += dt; this.dt = dt;
    if (this.warnT > 0) { this.warnT -= dt; if (this.warnT <= 0) this.dom.querySelector('.wwarn').classList.remove('on'); }
    if (this.phase === 'transform') { // a ilha fica congelada enquanto o dragão nasce
      m.pc.update(dt); m.dragon.update(dt);
      if (this.phase === 'transform' && m.dragon.state === 'sleep') { this.release(); return; }
      m.postUpdate(dt); return;
    }
    if (this.phase === 'freeze') { this.freeze(); return; }
    this.arena.animate(dt, m.camera);
    if (this.phase === 'intro') { this.intro(dt); return; }
    if (this.phase === 'fight') { this.elapsed += dt; this.cd.storm = Math.max(0, this.cd.storm - dt); this.cd.wave = Math.max(0, this.cd.wave - dt); }
    this.fight(dt);
  }
  // a partida fica parada, a tela escurece e o mapa troca
  freeze() {
    const m = this.m, t = this.t;
    if (m.dragon) m.dragon.idle(this.dt);
    m.pc.updateCamera(this.dt); m.fx.update(this.dt); m.hud.update(m, this.dt);
    if (t > 2.2) this.fade(true);
    if (t > 3.1) { this.setup(); this.beginIntro(); }
  }
  beginIntro() {
    this.phase = 'intro'; this.t = 0; this.shot = -1; this.roared = false;
    const m = this.m; m.hud.root.dataset.cine = '1'; this.dom.classList.add('cine'); this.fade(true);
    m.hud.banner('', '', 1); m.pc.shake = 0;
    Audio.play('thunder', 1);
  }
  intro(dt) {
    const m = this.m, t = this.t, dg = m.dragon, a = this.dragonActor;
    if (t > 0.25) this.fade(t > INTRO - 0.35);
    // o dragão sobe do mar na última tomada
    const k = ease((t - 6.2) / 2.4); dg.pos.set(DRAGON_START.x, -240 + 235 * k, DRAGON_START.z); a.pos.copy(dg.pos);
    dg.pose(dt, { act: t > 8.2 ? 'roar' : null, at: t - 8.2 }); dg.model.root.position.copy(dg.pos); dg.model.root.rotation.y = dg.yaw;
    if (t > 8.5 && !this.roared) { this.roared = true; Audio.play('roar', 1); Audio.play('thunder', 1); m.pc.shake = 1.2; this.arena.flash = 1.2; for (const x of [-190, 230]) this.arena.bolt(x, 0, DRAGON_START.z - 60, m.camera.position, 7, 520); }
    if (t > 6.2 && t < 9) for (let i = 0; i < 3; i++) m.fx.burst(rnd(260), 4, DRAGON_START.z + rnd(220), { n: 1, speed: 10, spread: 2, up: 26, life: 1.2, s0: 12, s1: 26, color: 0xdcecf4, g: 26, a: 0.7 });
    const shot = t < 3.4 ? 0 : t < 6.2 ? 1 : 2;
    if (shot !== this.shot) {
      this.shot = shot;
      if (shot === 0) this.caption('GUERRA DO DRAGÃO', 'Base aérea · no meio do oceano');
      else if (shot === 1) this.caption('PREPAREM AS DEFESAS', 'Torretas antiaéreas, caças e porta-aviões');
      else this.caption('', '');
    }
    if (shot === 2 && t > 8.6) this.caption(this.dragonLocal ? 'VOCÊ É O DRAGÃO' : 'ELE CHEGOU', this.dragonLocal ? 'Destrua a resistência da base' : 'Derrubem o dragão juntos');
    m.fx.update(dt); m.weather.update(dt, m.camera.position);
    for (const b of m.actors) m.syncActor(b, dt);
    this.camera(dt); m.cullVehicles(); m.contactShadows();
    m.sky.follow(m.camera.position, _c.set(0, WAR.DECK, 0), dt);
    m.hud.update(m, dt);
    if (Input.pressed('wSkip') || (t > 1 && (Input.pressed('jump') || Input.pressed('interact'))) || t >= INTRO) this.beginFight();
  }
  beginFight() {
    const m = this.m, dg = m.dragon; this.phase = 'fight'; this.t = 0;
    dg.pos.set(DRAGON_START.x, -5, DRAGON_START.z); this.dragonActor.pos.copy(dg.pos); dg.model.root.position.copy(dg.pos); dg.camY = null;
    this.dom.classList.remove('cine'); this.fade(false); this.caption('', '');
    delete m.hud.root.dataset.cine; Input.reset(); m.pc.shake = 0;
    const cam = m.camera; cam.near = 0.3; cam.updateProjectionMatrix();
    if (this.dragonLocal) {
      m.hud.setMode('ground'); m.pc.camYaw = DRAGON_START.yaw; m.pc.camPitch = -0.5; dg.cd.roar = 4;
      m.hud.banner('GUERRA DO DRAGÃO', Input.kbm ? '1: tempestade · 2: onda gigante · E: morder · R: cauda · Q: rugir' : 'Use fogo, mordida, cauda, rugido, tempestade e onda gigante', 4600);
    } else {
      m.hud.setMode('ground'); m.pc.camYaw = 0; m.pc.camPitch = 0.14;
      m.hud.banner('DERRUBEM O DRAGÃO', 'Suba numa torreta ou num caça · saia das marcas no chão', 4600);
    }
    Audio.play('start');
  }
  fight(dt) {
    const m = this.m, dg = m.dragon;
    m.pc.update(dt);
    for (const a of m.actors) {
      if (a.gone || a.puppet) continue;
      if (a.safeT > 0) a.safeT -= dt;
      if (!a.alive) continue;
      if (!a.isPlayer && !a.dragon) {
        if (a.state === 'fall' || a.state === 'chute') { const agl = a.ai.air(dt); if (agl <= 0.15) { if (a.state === 'fall') a.state = 'chute'; land(m, a); } }
        else a.ai.update(dt);
      }
      updateWeaponTimers(a, dt); if (!a.dragon) this.survival(a, dt);
      this.seaCheck(a);
    }
    for (const mt of this.mounts) mt.update(dt);
    for (const v of m.vehicles) if (!v.driver && Math.abs(v.speed) > 0.05) v.update(dt, 0, 0, false, m);
    this.missiles.update(dt); m.grenades.update(dt); m.ice.update(dt);
    for (let i = this.pending.length - 1; i >= 0; i--) { const s = this.pending[i]; s.t -= dt; s.mesh.children[1].material.opacity = 0.26 + 0.3 * Math.abs(Math.sin(s.t * 10)); if (s.t <= 0) { this.pending.splice(i, 1); this.strike(s); } }
    this.updateWave(dt);
    if (!this.dragonLocal && this.dragonActor.alive) dg.control(dt);
    dg.update(dt);
    if (this.dragonActor.alive && !this.dragonActor.isPlayer) this.dragonActor.yaw = dg.yaw;
    const p = m.player; if (p.state === 'ground' && (m.hud.mode === 'chute' || m.hud.mode === 'air' || m.hud.mode === 'mount')) m.hud.setMode('ground');
    m.postUpdate(dt); this.updateBar();
    if (this.phase === 'fight' && this.elapsed >= WAR.TIME) this.check();
    if (this.phase === 'end' && this.t > 4.2) { this.caption('', ''); m.finish(this.win); }
  }
  survival(a, dt) {
    if (a.state !== 'ground' && a.state !== 'vehicle' && a.state !== 'mount') return;
    a.energy = clamp(a.energy + (a.speed > 6.8 ? -8 : 8) * dt, 0, 100);
    if (a.boost > 0) { a.boost -= dt; a.hp = Math.min(100, a.hp + 1.6 * dt); }
    if (a.hp < 100 && this.m.time - a.lastHitT > 4) a.hp = Math.min(100, a.hp + 6 * dt); // recuperação durante o evento
  }
  // quem cai no mar é resgatado de volta para a base
  seaCheck(a) {
    if (a.dragon || a.state === 'mount' || a.state === 'vehicle' || a.pos.y > 2 || surfaceAt(a.pos.x, a.pos.z) > 0) return;
    const m = this.m, [x, z] = this.arena.nearestLand(a.pos.x, a.pos.z);
    m.fx.splash(a.pos.x, 1, a.pos.z, 3);
    a.pos.set(x, surfaceAt(x, z), z); a.vel.set(0, 0, 0); a.vy = 0; a.state = 'ground'; a.onGround = true; a.chute.visible = false; a.char.root.rotation.x = 0;
    if (a.isPlayer) { m.hud.setMode('ground'); this.warn('RESGATADO DO MAR'); }
    a.hurt(m, 10, null, false, 'o mar', true);
  }
  // ---------- fim ----------
  check() {
    if (this.phase !== 'fight') return;
    const alive = this.aliveCount(), frac = this.boss.hp / this.boss.max;
    let dragonWon, why;
    if (this.boss.hp <= 0) { dragonWon = false; why = 'hp'; }
    else if (!alive) { dragonWon = true; why = 'wipe'; }
    else if (this.elapsed >= WAR.TIME) { dragonWon = frac >= alive / Math.max(1, this.total); why = 'time'; }
    else return;
    this.end(dragonWon, why);
  }
  end(dragonWon, why) {
    const m = this.m; this.phase = 'end'; this.t = 0; this.result = { dragonWon, why }; this.win = this.dragonLocal ? dragonWon : !dragonWon;
    for (const s of this.pending) { this.arena.group.remove(s.mesh); this.disposeTree(s.mesh); } this.pending.length = 0;
    this.caption(this.win ? 'VITÓRIA!' : 'DERROTA', dragonWon ? (why === 'time' ? 'O dragão resistiu até o fim' : 'O dragão venceu a guerra') : (why === 'time' ? 'A equipe venceu a guerra' : 'O dragão caiu'));
    Audio.play(this.win ? 'win' : 'lose');
  }

  // ---------- câmera ----------
  camera(dt) {
    const m = this.m, cam = m.camera; let fov = 64;
    if (this.phase !== 'intro') { // acompanhando um companheiro que está numa torreta ou caça
      const mt = m.spectate.mount, a = this.t * 0.2, k = mt.kind === 'jet' ? 30 : 13;
      cam.position.set(mt.pos.x + Math.sin(a) * k, mt.pos.y + k * 0.45, mt.pos.z + Math.cos(a) * k); cam.lookAt(mt.pos.x, mt.pos.y + 2, mt.pos.z);
    } else {
      const t = this.t;
      if (this.shot <= 0) { const k = ease(t / 3.4); cam.position.set(430 - 190 * k, 210 - 110 * k, 470 - 170 * k); cam.lookAt(0, 15, 20); fov = 58; }
      else if (this.shot === 1) { const k = ease((t - 3.4) / 2.8); cam.position.set(-272 + 40 * k, WAR.DECK + 16 - 7 * k, -46 - 30 * k); cam.lookAt(-170 + 70 * k, WAR.DECK + 3 + 8 * k, -96); fov = 66; }
      else { const k = ease((t - 6.2) / 4.3); cam.position.set(46 - 20 * k, WAR.DECK + 4, 46 - 30 * k); cam.lookAt(0, 30 + 90 * ease((t - 6.4) / 2.6), DRAGON_START.z); fov = 68; }
    }
    if (cam.near !== 0.5) { cam.near = 0.5; }
    if (m.pc.shake > 0) { cam.rotation.x += rnd(0.03) * m.pc.shake; cam.rotation.y += rnd(0.03) * m.pc.shake; m.pc.shake = Math.max(0, m.pc.shake - dt * 1.6); }
    cam.fov = fov; cam.updateProjectionMatrix();
  }

  // ---------- minimapa ----------
  drawMap(c, px, size) {
    const b = this.bossBody();
    for (const mt of this.mounts) { if (mt.hp <= 0 || mt.user === this.m.player) continue; const [x, y] = px(mt.pos.x, mt.pos.z); c.fillStyle = mt.kind === 'jet' ? '#7fe9ff' : '#ffd24a'; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); if (mt.kind === 'jet') { c.moveTo(x, y - size); c.lineTo(x + size * 0.8, y + size * 0.7); c.lineTo(x - size * 0.8, y + size * 0.7); c.closePath(); } else c.rect(x - size * 0.55, y - size * 0.55, size * 1.1, size * 1.1); c.fill(); c.stroke(); }
    if (b && !this.dragonLocal) { const [x, y] = px(b.x, b.z, true); c.fillStyle = '#ff3b30'; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, size * 1.5, 0, TAU); c.fill(); c.stroke(); }
  }

  dispose() {
    if (this.dom) { this.dom.remove(); this.dom = null; }
    const root = this.m.hud.root; if (root) { delete root.dataset.war; delete root.dataset.mount; delete root.dataset.cine; delete root.dataset.boss; }
    if (this.bar && this.barTitle != null) { this.bar.querySelector('b').innerHTML = this.barTitle; this.bar.classList.remove('on'); }
    if (this.arena) { this.arena.dispose(); this.arena = null; this.m.app.world.group.visible = true; this.m.loot.world = this.island; }
    this.phase = 'off';
  }
}
