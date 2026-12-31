// GUERRA DO DRAGÃO ONLINE. O servidor decide quando começa, a vida, o dano, as torretas, os caças e o vencedor.
// Este arquivo mostra a guerra neste aparelho e avisa o servidor do que o jogador está fazendo.
import * as THREE from 'three';
import { DragonWar } from '../war/war.js';
import { TURRET_NAME, JET_GUN, MISSILE, dirOf } from '../war/mounts.js';
import { JET_Y } from '../war/arena.js';
import { WAR, STORM, WAVE, DRAGON_START, ARMOR_K, spawnPoints, surfaceAt } from '../war/layout.js';
import { updateWeaponTimers } from '../combat.js';
import { makeTag } from '../modes.js';
import { Audio } from '../audio.js';
import { Input } from '../input.js';
import { clamp } from '../util.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const now = () => performance.now() / 1000;
const r2 = (v) => Math.round(v * 100) / 100;
const vec = (v) => [r2(v.x), r2(v.y), r2(v.z)];
const CODE = { fall: 2, chute: 2, ground: 3 };
export const JEEP_I = 10; // índices: 0-5 torretas, 6-9 caças, 10+ jipes

export class OnlineWar extends DragonWar {
  constructor(m) { super(m); this.info = null; this.my = -1; this.aimT = 0; this.gunOn = false; this.shooters = new Map(); this.endAt = 0; }
  canStart() { return this.phase === 'off'; }
  hold() { return true; } // quem pausa a partida é o servidor
  start() { return true; } // fim da transformação: espera o servidor levar todos para o oceano
  check() {} // o vencedor vem do servidor
  posts() {} // não há bots no online

  // ---------- mensagens do servidor ----------
  handle(msg) {
    switch (msg.t) {
      case 'war':
        if (msg.ph === 'transform') this.onTransform(msg);
        else if (msg.ph === 'intro') this.onIntro(msg);
        else if (msg.ph === 'fight') this.onFight(msg);
        else if (msg.ph === 'end') this.onEnd(msg);
        else if (msg.ph === 'sync') this.onSync(msg);
        return;
      case 'boss': if (this.dragonActor) { this.boss.hp = msg.hp; this.dragonActor.hp = (100 * msg.hp) / this.boss.max; this.dragonActor.flash = 0.15; } return;
      case 'dact': if (this.arena && !this.dragonLocal) this.m.dragon.remoteAct(msg.a); return;
      case 'daim': if (!this.dragonLocal) { const d = this.m.dragon; (d.netAim || (d.netAim = new THREE.Vector3())).set(msg.a[0], msg.a[1], msg.a[2]); } return;
      case 'storm': if (this.arena) this.addStorm(msg.l); return;
      case 'wave': if (this.arena) this.addWave(msg.x, msg.z, msg.yaw); return;
      case 'mounted': if (this.arena) this.onMounted(msg.p, msg.i); return;
      case 'unmounted': if (this.arena) this.onUnmounted(msg); return;
      case 'mt': if (this.arena) this.onMountHp(msg.i, msg.hp); return;
      case 'mfire': if (msg.on) this.shooters.set(msg.p, 0); else this.shooters.delete(msg.p); return;
      case 'mis': if (this.arena) { const a = this.m.byId.get(msg.p); if (a && a !== this.m.player) this.missiles.fire(_a.set(...msg.o), _b.set(...msg.d), a); } return;
      case 'dhit': this.m.player.dmgDealt += msg.d; this.m.hitMarker({ head: false, kill: !!msg.k, dmg: msg.d }); return;
      default:
    }
  }

  // alguém encontrou o segredo: a partida para e todos assistem à transformação
  onTransform(msg) {
    const m = this.m, a = m.byId.get(msg.dragon); if (!a || this.phase !== 'off') return;
    this.phase = 'transform'; this.t = 0; this.info = msg; this.dragonActor = a; this.dragonLocal = a === m.player;
    this.ui(); m.hud.root.dataset.war = '1'; m.hud.root.dataset.cine = '1'; m.hud.zoneWarn(false); Input.reset();
    if (!this.dragonLocal) { a.state = 'ground'; a.chute.visible = false; a.char.root.rotation.x = 0; m.scene.add(a.root); a.root.visible = true; a._far = false; m.dragon.puppet(a); }
    m.dragon.start();
    if (!this.dragonLocal) m.hud.banner('O DRAGÃO DESPERTOU', a.name + ' encontrou o segredo da costa', 4200);
  }

  onIntro(msg) {
    const m = this.m; if (this.phase !== 'transform') return;
    this.info = msg;
    if (m.dragon.state !== 'on') { if (m.dragon.home) m.dragon.pos.copy(m.dragon.home); m.dragon.become(); }
    this.phase = 'freeze'; this.t = 0; m.hud.root.dataset.cine = '1'; Input.clearPressed();
    this.caption('GUERRA DO DRAGÃO', 'A partida parou. Todos os sobreviventes estão sendo levados para o oceano…');
    Audio.play('zone'); Audio.play('roar', 0.8);
  }

  onFight(msg) {
    if (this.phase === 'freeze') { this.setup(); this.beginIntro(); }
    if (this.phase === 'intro') this.beginFight();
    this.clock(msg.left);
  }
  // o relógio segue o servidor, mesmo que o aparelho engasgue
  clock(left) { this.endAt = now() + left; this.elapsed = WAR.TIME - left; }

  onEnd(msg) {
    this.shooters.clear();
    if (!this.arena) { this.cancel(); return; } // acabou antes de chegar ao oceano (o dragão saiu)
    this.end(msg.won, msg.why);
  }
  cancel() {
    const m = this.m, d = m.hud.root.dataset; delete d.war; delete d.cine; if (this.dom) { this.dom.remove(); this.dom = null; }
    this.phase = 'off'; m.dragon.abort();
  }

  // voltou para a partida no meio da guerra
  onSync(msg) {
    const m = this.m, a = m.byId.get(msg.dragon); if (!a) return;
    this.info = msg; this.dragonActor = a; this.dragonLocal = a === m.player;
    this.ui(); m.hud.root.dataset.war = '1';
    if (!this.dragonLocal) m.dragon.puppet(a);
    if (msg.dp) { m.dragon.pos.set(msg.dp[0], msg.dp[1], msg.dp[2]); m.dragon.yaw = msg.dp[3]; }
    m.dragon.become();
    if (msg.stage === 'transform') { this.phase = 'transform'; this.t = 0; return; }
    this.setup(); this.beginIntro();
    if (msg.stage !== 'fight') return;
    this.beginFight(); this.clock(msg.left);
    this.boss.hp = msg.hp; a.hp = (100 * msg.hp) / this.boss.max;
    const [dx, dy, dz, dyaw] = msg.dp; m.dragon.pos.set(dx, dy, dz); m.dragon.yaw = dyaw; a.pos.copy(m.dragon.pos);
    for (const id of msg.dead) { const q = m.byId.get(id); if (q) { q.alive = false; q.state = 'dead'; q.deathT = m.time; } }
    for (const [i, hp] of msg.mhp) this.onMountHp(i, hp, true);
    for (const [i, x, z] of msg.jeeps || []) { const v = m.vehicles[i - JEEP_I]; if (v) { v.pos.set(x, surfaceAt(x, z), z); v.sync(); } }
    for (const [pid, i] of msg.users) if (pid !== m.player.id) this.onMounted(pid, i);
    const p = m.player;
    if (!this.dragonLocal && p.alive) p.pos.set(msg.me[0], msg.me[1], msg.me[2]);
    if (!p.alive) { p.state = 'dead'; m.hud.setMode('dead'); m.spectate = this.aliveFighter(); }
  }

  // ---------- montagem ----------
  setup() {
    const m = this.m;
    super.setup(); // base no oceano, veículos, torretas, caças, dragão e barra do chefe
    m.sids.clear(); m.asked.clear(); m.hookIce();
    this.boss.max = this.info.max; this.boss.hp = this.info.max; this.barHp = -1; this.updateBar();
    for (const mt of this.mounts) mt.hurt = () => 0; // a vida das torretas e dos caças vem do servidor
    const fire = this.missiles.fire.bind(this.missiles);
    this.missiles.fire = (from, dir, owner) => { if (owner === m.player) m.net.send({ t: 'mis', o: vec(from), d: vec(dir) }); fire(from, dir, owner); };
    if (!this.dragonLocal) this.hookBoss();
    this.watchIfDead();
  }
  beginFight() { super.beginFight(); this.watchIfDead(); }
  // quem já tinha caído antes (ou caiu agora) só assiste
  watchIfDead() { const m = this.m; if (m.player.alive || this.dragonLocal) return; m.hud.setMode('dead'); m.spectate = this.aliveFighter(); }
  // tiros no dragão: o aparelho só avisa; o servidor confere e desconta a vida
  hookBoss() {
    const m = this.m, a = this.dragonActor;
    a.hurt = (match, dmg, src, head, weapon) => {
      if (this.phase !== 'fight' || src !== m.player || weapon === 'Granada') return 0;
      if (weapon === MISSILE) m.net.send({ t: 'mishit' });
      else if (weapon === TURRET_NAME || weapon === JET_GUN) m.net.send({ t: 'whit' });
      else { m.shotHits.push([a.id, 0]); return dmg * ARMOR_K; }
      return dmg;
    };
  }
  teams() {
    const m = this.m, pts = spawnPoints(), order = this.info.order;
    for (const a of m.actors) {
      if (a === this.dragonActor) { a.team = 1; this.untag(a); continue; }
      this.untag(a); a.team = 0; a.net = null;
      const i = order.indexOf(a.id);
      if (i < 0) { a.alive = false; a.state = 'dead'; m.scene.remove(a.root); a.gone = true; continue; } // quem já tinha caído fica na ilha
      a.alive = true; this.kit(a, pts[i % pts.length]);
      if (!a.isPlayer) a.hurt = () => 0; // quem decide o dano é o servidor
    }
    this.total = order.length; if (!this.dragonLocal) this.aimStart();
  }
  deployDragon(a) {
    const dg = this.m.dragon; if (!dg.remote) dg.puppet(a);
    a.puppet = true; a.root.visible = false; a.net = null;
    dg.state = 'on'; dg.warm = false; dg.pos.set(DRAGON_START.x, -5, DRAGON_START.z); dg.yaw = DRAGON_START.yaw; dg.glow(0);
  }
  intro(dt) { Input.pressed('wSkip'); Input.pressed('jump'); Input.pressed('interact'); super.intro(dt); } // online não dá para pular

  // ---------- habilidades do dragão: o servidor sorteia onde caem ----------
  castStorm(x, z) { if (this.phase !== 'fight' || this.cd.storm > 0) return false; this.cd.storm = STORM.cd; this.m.net.send({ t: 'dstorm', x: r2(x), z: r2(z) }); return true; }
  castWave(yaw) { if (this.phase !== 'fight' || this.cd.wave > 0) return false; this.cd.wave = WAVE.cd; this.m.net.send({ t: 'dwave', yaw: r2(yaw) }); return true; }
  special() {}

  // ---------- quadro a quadro ----------
  update(dt) {
    const m = this.m;
    if (this.phase === 'transform') { // a ilha fica parada enquanto o dragão nasce
      this.t += dt; this.dt = dt;
      if (this.dragonLocal && m.dragon.state !== 'on') m.pc.update(dt); else { Input.consumeLook(); Input.clearPressed(); }
      if (m.dragon.state === 'on') m.dragon.idle(dt); else m.dragon.update(dt);
      m.postUpdate(dt); return;
    }
    super.update(dt);
  }

  fight(dt) {
    const m = this.m, dg = m.dragon, p = m.player, t = now();
    if (this.phase === 'fight') this.elapsed = WAR.TIME - Math.max(0, this.endAt - t);
    m.pc.update(dt);
    if (this.dragonLocal && this.phase === 'fight' && p.alive && dg.act && dg.at === 0) m.net.send({ t: 'dact', a: dg.act });
    if (p.safeT > 0) p.safeT -= dt;
    if (p.alive && !this.dragonLocal) {
      updateWeaponTimers(p, dt);
      if (p.state === 'ground') { p.energy = clamp(p.energy + (p.speed > 6.8 ? -8 : 8) * dt, 0, 100); if (p.boost > 0) p.boost -= dt; }
    }
    this.tellMount(); this.tellGun();
    for (const a of m.actors) {
      if (a === p || a.gone || a === this.dragonActor || !a.alive) continue;
      if (a.mount || a.vehicle) this.moveRider(a, dt, t); else m.moveRemote(a, dt, t);
    }
    for (const mt of this.mounts) mt.update(dt);
    for (const v of m.vehicles) if (!v.driver && Math.abs(v.speed) > 0.05) v.update(dt, 0, 0, false, m);
    this.remoteGuns(dt);
    this.missiles.update(dt); m.grenades.update(dt); m.ice.update(dt);
    for (let i = this.pending.length - 1; i >= 0; i--) { const s = this.pending[i]; s.t -= dt; s.mesh.children[1].material.opacity = 0.26 + 0.3 * Math.abs(Math.sin(s.t * 10)); if (s.t <= 0) { this.pending.splice(i, 1); this.strike(s); } }
    this.updateWave(dt);
    if (!this.dragonLocal && this.dragonActor.alive) dg.control(dt);
    dg.update(dt);
    if (this.dragonLocal && dg.breathing) { this.aimT -= dt; if (this.aimT <= 0) { this.aimT = 0.1; m.net.send({ t: 'daim', a: vec(dg.aim) }); } }
    if (!this.dragonLocal && this.dragonActor.alive) this.dragonActor.yaw = dg.yaw;
    if (p.state === 'ground' && (m.hud.mode === 'chute' || m.hud.mode === 'air' || m.hud.mode === 'mount')) m.hud.setMode('ground');
    m.sendMove(dt);
    m.postUpdate(dt); this.updateBar();
    if (this.phase === 'end' && this.t > 4.2 && m.result) { this.caption('', ''); m.finish(this.win); }
  }

  // avisa o servidor quando entra ou sai de uma torreta, caça ou jipe
  tellMount() {
    const m = this.m, p = m.player, cur = p.mount ? this.mounts.indexOf(p.mount) : p.vehicle ? JEEP_I + m.vehicles.indexOf(p.vehicle) : -1;
    if (cur === this.my) return;
    if (this.my >= 0) m.net.send({ t: 'unmount', p: vec(p.pos), s: CODE[p.state] || 3 });
    if (cur >= 0 && p.alive) m.net.send({ t: 'mount', i: cur });
    this.my = cur;
  }
  tellGun() {
    const p = this.m.player, mt = p.mount, on = !!(p.alive && mt && Input.held.fire && (mt.kind === 'turret' || mt.state === 'fly'));
    if (on !== this.gunOn) { this.gunOn = on; this.m.net.send({ t: 'mfire', on: on ? 1 : 0 }); }
  }

  // ---------- os outros nas torretas, caças e jipes ----------
  onMounted(pid, i) {
    const m = this.m, a = m.byId.get(pid); if (!a || a === m.player) return;
    this.dropRider(a); a.net = null;
    if (i >= JEEP_I) { const v = m.vehicles[i - JEEP_I]; if (!v) return; v.driver = a; a.vehicle = v; a.state = 'vehicle'; a.pos.copy(v.pos); return; }
    const mt = this.mounts[i]; if (!mt) return;
    mt.user = a; a.mount = mt; a.state = 'mount'; a.pos.copy(mt.pos); a.yaw = mt.yaw; a.chute.visible = false;
    if (mt.kind === 'jet') { mt.state = 'roll'; mt.speed = 0; mt.mesh.visible = true; }
  }
  onUnmounted(msg) {
    const m = this.m, p = m.player, a = m.byId.get(msg.p); if (!a) return;
    if (a !== p) { this.dropRider(a); return; }
    // o servidor recusou (ocupado ou longe): desce
    const mt = this.mounts[msg.i];
    if (mt && p.mount === mt) { mt.release(); if (mt.kind === 'turret') mt.eject(p); else { p.state = 'ground'; p.onGround = true; p.pos.set(mt.home.x, surfaceAt(mt.home.x, mt.home.z + 6), mt.home.z + 6); m.hud.setMode('ground'); mt.reset(); } m.hud.toast('Já está ocupado'); }
    else if (msg.i >= JEEP_I && p.vehicle) { m.leaveVehicle(p); m.hud.toast('Já está ocupado'); }
    this.my = -1;
  }
  dropRider(a) {
    if (a.vehicle) { a.vehicle.driver = null; a.vehicle.speed = 0; a.vehicle = null; a.state = 'ground'; a.net = null; return; }
    const mt = a.mount; if (!mt) return;
    const flying = mt.kind === 'jet' && mt.state === 'fly';
    mt.user = null; a.mount = null; a.root.visible = true; a.char.root.visible = true; a.state = 'ground'; a.net = null; this.shooters.delete(a.id);
    if (mt.kind === 'jet') { if (flying) { mt.state = 'drift'; mt.driftT = 0; } else if (mt.state !== 'dead') mt.reset(); }
  }
  moveRider(a, dt, t) {
    const n = a.net; if (!n) return;
    const age = Math.min(t - n.at, 0.2), tx = n.x + n.vx * age, ty = n.y + n.vy * age, tz = n.z + n.vz * age, k = 1 - Math.exp(-dt * 12);
    if (Math.hypot(tx - a.pos.x, ty - a.pos.y, tz - a.pos.z) > 30) a.pos.set(tx, ty, tz); else { a.pos.x += (tx - a.pos.x) * k; a.pos.y += (ty - a.pos.y) * k; a.pos.z += (tz - a.pos.z) * k; }
    const prev = a.yaw; a.yaw += angle(n.yaw - a.yaw) * k; a.pitch = n.pitch; a.vel.set(n.vx, n.vy, n.vz);
    const v = a.vehicle;
    if (v) { v.speed = age < 0.2 ? Math.hypot(n.vx, n.vz) : 0; v.steer = 0; v.pos.copy(a.pos); v.yaw = a.yaw; v.wheelRot -= (v.speed * dt) / v.T.wheelR; v.sync(); return; }
    const mt = a.mount; if (!mt) return;
    if (mt.kind === 'turret') { mt.yaw = a.yaw; mt.pitch = clamp(a.pitch, -0.15, 1.2); mt.orient(); a.pos.copy(mt.pos); return; }
    mt.roll += (clamp((angle(a.yaw - prev) / Math.max(dt, 1e-3)) * 0.6, -1, 1) - mt.roll) * Math.min(1, dt * 4);
    mt.pos.copy(a.pos); mt.yaw = a.yaw; mt.pitch = a.pitch; mt.speed = a.vel.length();
    mt.state = mt.pos.y > surfaceAt(mt.home.x, mt.home.z) + JET_Y + 4 ? 'fly' : 'roll'; mt.sync();
  }
  remoteGuns(dt) {
    const m = this.m;
    for (const [pid, left] of this.shooters) {
      const a = m.byId.get(pid), mt = a && a.mount; if (!mt) { this.shooters.delete(pid); continue; }
      let next = left - dt;
      if (next <= 0) {
        next = mt.kind === 'turret' ? 0.12 : 0.09; mt.side = -mt.side;
        let mz; if (mt.kind === 'turret') { mt.head.updateWorldMatrix(true, true); mz = mt.gun.localToWorld(_c.set(mt.side * 0.5, 0, -5.3)); } else { mt.mesh.updateWorldMatrix(true, false); mz = mt.mesh.localToWorld(_c.set(mt.side * 1.6, -0.3, -6)); }
        dirOf(mt.yaw, mt.pitch, _a); _b.copy(mz).addScaledVector(_a, 420);
        m.fx.tracer(mz, _b, mt.kind === 'turret' ? 0xffd27a : 0xffe08a); if (mt.kind === 'turret') m.fx.muzzle(mz, false);
        Audio.playAt(mt.kind === 'turret' ? 'lmg' : 'rifle', mt.pos.distanceTo(m.player.pos));
      }
      this.shooters.set(pid, next);
    }
  }
  onMountHp(i, hp, quiet = false) {
    const m = this.m, mt = this.mounts[i]; if (!mt) return;
    if (hp <= 0) { if (mt.hp > 0) { const a = mt.user; if (a && a !== m.player) this.shooters.delete(a.id); if (quiet) { mt.hp = 0; mt.down = mt.back; if (mt.kind === 'jet') { mt.state = 'dead'; mt.mesh.visible = false; } } else mt.destroy(null, 'o dragão'); } return; }
    if (mt.hp <= 0) { if (mt.kind === 'jet') mt.reset(); else { mt.down = 0; mt.head.rotation.z = 0; } }
    else if (mt.user === m.player && hp < mt.hp) m.hud.damaged(null, mt.hp - hp);
    mt.hp = hp;
  }

  // ---------- mortes e posição ----------
  onDie(msg) {
    const m = this.m, v = m.byId.get(msg.v), k = msg.k && m.byId.get(msg.k), p = m.player; if (!v || !v.alive) return;
    v.alive = false; v.hp = 0; v.deathT = m.time;
    if (v.mount) { if (v === p) { v.mount.release(); this.my = -1; } else this.dropRider(v); }
    if (v.vehicle) { if (v === p) { m.leaveVehicle(v, true); this.my = -1; } else this.dropRider(v); }
    if (v !== this.dragonActor) { v.state = 'dead'; v.chute.visible = false; v.char.setWeapon(null); if (v.tag) v.tag.visible = false; if (this.arena && v.pos.distanceToSquared(p.pos) < 14400) m.fx.death(v.pos.x, v.pos.y, v.pos.z); }
    m.hud.feed(k ? k.name : null, v === this.dragonActor ? 'Dragão de Três Cabeças' : v.name, msg.w, v === p || k === p);
    if (k && k !== v) k.kills++;
    if (this.dragonLocal && v !== this.dragonActor) this.downed++;
    if (v === p && !this.dragonLocal) {
      p.cancelUse(); m.hud.setMode('dead'); m.pc.killer = k || null; Audio.play('lose'); Audio.wind(0); m.spectate = this.aliveFighter();
      if (m.spectate) m.hud.banner('VOCÊ CAIU', 'Acompanhe sua equipe até o fim da guerra', 3200);
    } else if (m.spectate === v) m.spectate = this.aliveFighter();
  }
  // o servidor corrigiu onde você está (empurrão da onda, resgate do mar)
  onPos(msg) {
    const m = this.m, p = m.player; if (p.mount || p.vehicle || this.dragonLocal) return;
    p.pos.set(msg.p[0], msg.p[1], msg.p[2]); p.vel.set(0, 0, 0); p.vy = 0;
    if (msg.s === 3) { p.state = 'ground'; p.onGround = true; p.chute.visible = false; p.char.root.rotation.x = 0; }
    if (msg.sea) this.warn('RESGATADO DO MAR');
  }
}
