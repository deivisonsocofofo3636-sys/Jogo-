// Partida online: o jogo mostra e prevê; o servidor decide vida, loot, zona, paredes, granadas e o vencedor.
import * as THREE from 'three';
import { Match } from '../match.js';
import { Actor } from '../actor.js';
import { Grenades } from '../grenade.js';
import { IceWalls } from '../icewall.js';
import { Blobs } from '../gfx.js';
import { Weather } from '../weather.js';
import { buildPlane, PLANE_SEATS } from '../vehicles3d.js';
import { MODES, ABILITIES, WEAPONS, ICE, ZONE_PHASES } from '../config.js';
import { PlayerController } from '../player.js';
import { makeTag } from '../modes.js';
import { updateWeaponTimers } from '../combat.js';
import { Audio } from '../audio.js';
import { clamp } from '../util.js';
import { DragonMode } from '../dragonmode.js';
import { OnlineWar } from './onlinewar.js';
import { WIDS, F, ONLINE_MODES } from './shared.js';

const PLANE_ALT = 430, PLANE_SPEED = 50, PLANE_L = 1100;
const NAMES = { 1: 'fall', 2: 'chute', 3: 'ground' };
const CODE = { fall: 1, chute: 2, ground: 3, mount: 5, vehicle: 5 };
const WAR_MSGS = new Set(['war', 'boss', 'dact', 'daim', 'storm', 'wave', 'mounted', 'unmounted', 'mt', 'mfire', 'mis', 'dhit']);
const $ = (id) => document.getElementById(id);
const now = () => performance.now() / 1000;
const r2 = (v) => Math.round(v * 100) / 100;
const _v = new THREE.Vector3(), _e = new THREE.Vector3();

export class OnlineMatch extends Match {
  constructor(app, msg, net) {
    super(app, 0, 'br');
    this.online = true; this.msg = msg; this.net = net; this.teamSize = (ONLINE_MODES[msg.mode] || ONLINE_MODES.solo).team;
    this.mode = { ...MODES.br, id: 'br', teams: this.teamSize > 1, ranked: true, revive: false, infAmmo: false };
    this.byId = new Map(); this.sids = new Map(); this.asked = new Map(); this.sendT = 0; this.shotHits = []; this.shotWalls = []; this.nadeRef = 0; this.lastShot = -9;
  }

  start() {
    const msg = this.msg, net = this.net;
    this.offset = msg.time - now(); this.time = msg.time;
    this.logic = this.makeLogic(msg);
    // personagens (o seu primeiro)
    const list = [...msg.players].sort((a, b) => (a.id === msg.you ? -1 : b.id === msg.you ? 1 : a.id - b.id));
    for (const q of list) {
      const me = q.id === msg.you, a = new Actor(q.id, q.name, me, q.ci, q.oi, q.chute, { pack: q.pack, wskin: q.wskin });
      a.team = q.team; a.ab = ABILITIES[q.ci] || {}; this.actors.push(a); this.byId.set(q.id, a);
      if (me) this.player = a; else this.remoteSetup(a);
    }
    for (const q of msg.players) { const a = this.byId.get(q.id); if (a !== this.player && a.team === this.player.team && this.teamSize > 1) { a.tag = makeTag(a.name, '#3ee07a', true); a.root.add(a.tag); } }
    this.playerSetup(this.player);
    // avião (mesma rota para todos)
    const { ang, lat } = msg.plane, dx = Math.cos(ang), dz = Math.sin(ang);
    this.plane = { mesh: buildPlane(), p0: new THREE.Vector3(-dx * PLANE_L - dz * lat, PLANE_ALT, -dz * PLANE_L + dx * lat), dir: new THREE.Vector3(dx, 0, dz), speed: PLANE_SPEED, s: msg.time * PLANE_SPEED, len: PLANE_L * 2 };
    this.plane.yaw = Math.atan2(-dx, -dz); this.plane.mesh.rotation.y = this.plane.yaw; this.planePos = this.plane.p0.clone().addScaledVector(this.plane.dir, this.plane.s); this.plane.mesh.position.copy(this.planePos);
    this.planeActive = this.plane.s < this.plane.len; if (this.planeActive) this.scene.add(this.plane.mesh);
    const left = [0, 2, 4, 6, 8, 10], right = [1, 3, 5, 7, 9, 11], seats = [left[3], ...left.filter((i) => i !== left[3]), ...right].map((i) => PLANE_SEATS[i]);
    const byId = new Map(msg.players.map((q) => [q.id, q]));
    this.actors.forEach((a, i) => {
      const q = byId.get(a.id), s = seats[i % seats.length]; a.seat = s;
      if (!q.alive) { a.alive = false; a.state = 'dead'; a.root.visible = false; return; }
      if (q.st === 0 && this.planeActive) { a.state = 'plane'; a.root.position.set(s.x * 1.16, 0.02, s.z); a.char.root.rotation.y = s.yaw; a.root.visible = i < seats.length; this.plane.mesh.add(a.root); return; }
      a.state = NAMES[q.st] || 'ground'; a.onGround = a.state === 'ground'; a.pos.set(q.x, q.y, q.z); a.root.position.copy(a.pos); this.scene.add(a.root); a.root.visible = true;
      if (a.state === 'chute') { a.chute.visible = true; a.chuteK = 1; }
    });
    // mundo da partida: itens e zona vêm do servidor
    this.loot.clear(); for (const it of msg.loot) this.addLoot(it);
    this.loot.net = (a, it, auto) => this.askPick(a, it, auto);
    this.zone.reset(); this.zone.setVisible(true); this.zone.onPhase = null; this.zone.nextPhase = () => {};
    this.vehicles = []; this.crates = { list: [], nearest: () => null, freeSpot: () => null, update() {}, dispose() {}, populate() {}, startOpen() {} };
    this.grenades = new Grenades(this); this.pc = new PlayerController(this); this.ice = new IceWalls(this); this.blobs = new Blobs(this.scene);
    this.hookCombat();
    this.dragon = new DragonMode(this); this.war = new OnlineWar(this); this.dragon.war = this.war; // Guerra do Dragão (o servidor decide quando)
    for (const w of msg.walls) this.addWall(w);
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 700, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc83a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.beam.visible = false; this.scene.add(this.beam);
    this.weather = new Weather(this.scene, this.app.Q.rain || 700); this.weather.set(msg.wx, this.sky); this.wx = this.weather.kind;
    this.sky.setTime(this.logic.skyTime(this.time));
    this.applyZone(msg.zone, true); this.applyInv(msg.inv); this.player.hp = msg.hp; this.player.kills = msg.kills;
    document.documentElement.classList.add('online'); const h = document.querySelector('#ov-pause h3'); if (h) h.textContent = 'MENU (a partida continua)';
    const st = this.player.state; this.world.labels.visible = st !== 'ground'; this.phase = st === 'ground' ? 'battle' : 'drop';
    if (st === 'plane') { this.hud.setMode('plane'); this.hud.banner('PARTIDA ONLINE', `${this.actors.length} jogadores · marque o pouso no mapa e salte quando quiser`, 4200); }
    else { this.hud.setMode(st === 'ground' ? 'ground' : st === 'chute' ? 'chute' : 'air'); this.pc.camYaw = this.player.yaw; this.hud.banner('DE VOLTA À PARTIDA', 'Conexão recuperada', 2600); }
    if (msg.war) this.war.handle(msg.war);
  }

  makeLogic(msg) {
    const m = this;
    return {
      skyTime: (t) => Math.min(1, t / 1100), weather: () => msg.wx, setup() {}, begin() {}, update() {}, onPlayerDeath() {}, onKill() {}, crates: () => 0,
      hud: () => ({ a: [m.aliveCount(), 'VIVOS'], b: [m.player.kills, 'ABATES'], c: m.teamSize > 1 ? [m.teamAlive(m.player.team), 'TIME'] : null }),
      teamAlive: (t) => m.teamAlive(t),
      quitText: () => 'Você abandona a partida online e ela conta como derrota.',
      summary(win) {
        const e = m.result, mins = e.time / 60, fz = e.total * m.teamSize >= 49 ? 1.8 : e.total * m.teamSize >= 24 ? 1.35 : 1, of = m.teamSize > 1 ? 'times' : 'jogadores';
        return { mode: 'br', place: e.place, total: e.total, coins: Math.round((15 + e.kills * 18 + (win ? 160 : e.place <= 3 ? 70 : e.place <= 5 ? 35 : 0) + mins * 4) * fz), title: win ? 'VITÓRIA!' : 'ELIMINADO', badge: win ? '★' : '#' + e.place,
          sub: win ? (m.teamSize > 1 ? 'Seu time é o último de pé.' : 'Você é o último sobrevivente.') : `Você ficou em #${e.place} de ${e.total} ${of} (online).`, placeCell: '#' + e.place, placeLbl: 'POSIÇÃO' };
      },
    };
  }
  teamAlive(t) { let n = 0; for (const a of this.actors) if (a.alive && a.team === t) n++; return n; }

  // ---------- personagens ----------
  remoteSetup(a) {
    a.isBot = false; a.remote = true; a.onGround = true;
    // vida dos outros só muda pelo servidor: aqui só registramos o que o seu tiro acertou
    a.hurt = (match, dmg, src, head, weapon) => { if (src === match.player && weapon !== 'Granada') { match.shotHits.push([a.id, head ? 1 : 0]); return dmg; } return 0; };
  }

  playerSetup(p) {
    const net = this.net;
    p.hurt = (match, dmg, src, head, weapon) => { if (weapon === 'queda') net.send({ t: 'fall', d: r2(dmg) }); return 0; };
    const reload = p.startReload.bind(p), swap = p.switchTo.bind(p), use = p.startUse.bind(p), cancel = p.cancelUse.bind(p);
    p.startReload = () => { const r = reload(); if (r) net.send({ t: 'reload' }); return r; };
    p.switchTo = (i) => { const r = swap(i); if (r) net.send({ t: 'switch', s: i }); return r; };
    p.startUse = (id) => { const r = use(id); if (r) net.send({ t: 'use', id }); return r; };
    p.cancelUse = () => { if (p.useT > 0) net.send({ t: 'cancel' }); cancel(); };
    p.finishUse = () => { if (p.useItem === 'energy') { p.energy = 100; p.boost = 15; } p.useItem = null; p.useT = 0; };
  }

  hookCombat() {
    const net = this.net, G = this.grenades, pc = this.pc;
    this.hookIce();
    const throwFrom = G.throwFrom.bind(G), explode = G.explode.bind(G);
    G.throwFrom = (by, x, y, z, dx, dy, dz, speed) => { const g = throwFrom(by, x, y, z, dx, dy, dz, speed); if (by === this.player) { g.ref = ++this.nadeRef; net.send({ t: 'nade', o: [r2(x), r2(y), r2(z)], d: [r2(dx), r2(dy), r2(dz)], sp: speed, n: g.ref }); } return g; };
    G.explode = (g) => { if (g.by === this.player && g.ref) net.send({ t: 'boom', n: g.ref, p: [r2(g.x), r2(g.y), r2(g.z)] }); explode(g); };
    const emote = pc.startEmote.bind(pc);
    pc.startEmote = (i) => { const r = emote(i); if (r) net.send({ t: 'emote', e: this.player.emote }); return r; };
  }

  hookIce() {
    const net = this.net, ice = this.ice;
    ice.hurt = (w, dmg, at) => { this.shotWalls.push(w.id); if (at) this.fx.impact(at.x, at.y, at.z, 0, 0.5, 0, 'ice'); return false; };
    ice.explode = () => {};
    ice.tryBuild = (a, yaw) => {
      if (!a.alive || a.state !== 'ground') return 'Não é possível agora';
      if (!(a.items.ice > 0)) return 'Sem Paredes de Gelo';
      if (a.iceCd > 0 || a.useT > 0) return 'Aguarde…';
      const pl = ice.place(a, yaw == null ? a.yaw : yaw); if (!pl) return 'Sem espaço aqui';
      a.items.ice--; a.iceCd = ICE.cd; a.buildT = a.buildDur; a.reloadT = 0;
      net.send({ t: 'ice', x: r2(pl.x), z: r2(pl.z), yaw: r2(pl.yaw), y0: r2(pl.y0) }); return null;
    };
  }

  onShot(w, ends, ox, oy, oz) {
    this.lastShot = now();
    this.net.send({ t: 'shot', w: WIDS.indexOf(w.id) + 1, o: [r2(ox), r2(oy), r2(oz)], e: ends, h: this.shotHits.splice(0), wl: this.shotWalls.splice(0) });
  }

  dropSlot(i) { this.net.send({ t: 'drop', s: i }); const p = this.player; p.weapons[i] = null; if (p.cur === i && p.weapons[1 - i]) p.cur = 1 - i; p.reloadT = 0; p.syncVisual(); }

  // ---------- loot ----------
  addLoot([sid, def, x, z, y]) { if (this.sids.has(sid)) return; const it = this.loot.spawn(def, x, z, y); if (it) { it.sid = sid; this.sids.set(sid, it); } }
  askPick(a, it, auto) {
    if (a !== this.player || !it.sid) return false; const t = now(); if (t - (this.asked.get(it.sid) || 0) < (auto ? 1.2 : 0.35)) return false;
    this.asked.set(it.sid, t); this.net.send({ t: 'pick', l: it.sid, auto }); return false;
  }

  // ---------- paredes de gelo ----------
  addWall(d) { const o = this.byId.get(d.o), w = this.ice.spawn({ id: d.id, owner: o, oid: d.o, x: d.x, z: d.z, yaw: d.yaw, y0: d.y0, hp: d.hp }); w.age = d.age || 0; }
  wallById(id) { return this.ice.list.find((w) => w.id === id); }

  // ---------- mensagens do servidor ----------
  handle(m) {
    const p = this.player;
    if (WAR_MSGS.has(m.t)) return this.war.handle(m);
    switch (m.t) {
      case 'loot+': for (const it of m.l) this.addLoot(it); return;
      case 'loot-': { const it = this.sids.get(m.l); if (it) { this.sids.delete(m.l); this.loot.remove(it); if (m.by === p.id) Audio.play('pickup'); } return; }
      case 'inv': return this.applyInv(m);
      case 'hp': return this.applyHp(m);
      case 'zone': return this.applyZone(m);
      case 'die': return this.war.active ? this.war.onDie(m) : this.applyDeath(m);
      case 'shot': return this.remoteShot(m);
      case 'wall+': return this.addWall(m.w);
      case 'wall': { const w = this.wallById(m.id); if (w) { w.hp = m.hp; w.flash = 0.09; Audio.playAt('icehit', Math.hypot(w.x - p.pos.x, w.z - p.pos.z)); } return; }
      case 'wall-': { const w = this.wallById(m.id); if (w) this.ice.shatter(w); return; }
      case 'nade': { const a = this.byId.get(m.p); if (a) this.grenades.throwFrom(a, m.o[0], m.o[1], m.o[2], m.d[0], m.d[1], m.d[2], m.s); return; }
      case 'emote': { const a = this.byId.get(m.p); if (a && a !== p) { a.emote = m.e; a.emoteT = 0; } return; }
      case 'pos': if (this.war.active) return this.war.onPos(m); p.pos.set(m.p[0], m.p[1], m.p[2]); p.vel.set(0, 0, 0); return;
      case 'end': return this.applyEnd(m);
      case 'chat': return this.chatLine(m);
      default:
    }
  }

  applyInv(m) {
    const p = this.player, had = !!p.weapons[p.cur], busy = p.reloadT > 0 || now() - this.lastShot < 0.6;
    m.w.forEach((w, i) => {
      const old = p.weapons[i];
      if (!w) { p.weapons[i] = null; return; }
      if (old && old.id === w.id) { old.att = w.att; if (!busy || i !== p.cur) old.mag = w.mag; } else { p.weapons[i] = { id: w.id, mag: w.mag, att: w.att }; if (i === p.cur) p.reloadT = 0; }
    });
    if (!had || !p.weapons[p.cur]) p.cur = m.c;
    Object.assign(p.ammo, m.a); Object.assign(p.items, m.i); p.vest = m.v; p.vestDur = m.vd; p.helmet = m.h; p.syncVisual();
  }

  applyHp(m) {
    const p = this.player; p.hp = m.hp; if (p.vest !== m.v) { p.vest = m.v; p.syncVisual(); } p.vestDur = m.vd;
    if (m.d <= 0) return;
    p.flash = 0.15; if (!m.z && p.useT > 0) { p.useT = 0; p.useItem = null; }
    const src = m.src && this.byId.get(m.src);
    this.hud.damaged(src ? Math.atan2(src.pos.x - p.pos.x, src.pos.z - p.pos.z) : null, m.d);
    if (!p._hs || this.time - p._hs > 0.25) { Audio.play('hurt'); p._hs = this.time; }
  }

  applyZone(z, quiet = false) {
    if (this.war && this.war.active) return; // na guerra não há zona
    const Z = this.zone, was = Z.state, ph = Z.phase;
    Z.phase = Math.min(z.ph, ZONE_PHASES.length - 1); Z.state = z.st; Z.t = z.left; Z.cur = { ...z.cur }; Z.from = { ...z.from }; Z.to = { ...z.to }; Z.dmg = z.dmg; Z.started = z.ph >= 0; Z.apply();
    if (quiet || (was === z.st && ph === Z.phase)) return;
    if (z.st === 'wait') { if (z.ph > 0) { this.hud.banner('A ZONA SEGURA MUDOU', 'Corra para o novo círculo', 3200); Audio.play('zone'); } } else if (z.st === 'shrink') this.hud.banner('ZONA FECHANDO', 'Fique dentro do círculo azul', 2600);
  }

  applyDeath(m) {
    const v = this.byId.get(m.v), k = m.k && this.byId.get(m.k), p = this.player; if (!v || !v.alive) return;
    v.alive = false; v.hp = 0; v.deathT = this.time; if (v.state === 'plane') { this.scene.add(v.root); v.root.visible = false; }
    v.state = 'dead'; v.chute.visible = false; v.char.setWeapon(null); if (v.tag) v.tag.visible = false;
    if (v.pos.distanceToSquared(p.pos) < 14400) this.fx.death(v.pos.x, v.pos.y, v.pos.z);
    this.hud.feed(k ? k.name : null, v.name, m.w, v === p || k === p);
    if (k && k !== v) { k.kills++; if (k === p) { if (m.w === 'Granada') p.nadeKills++; this.hud.banner('ELIMINOU ' + v.name.toUpperCase(), `${this.aliveCount()} restantes`, 2200); this.hud.hitMarker('kill', 0); Audio.play('kill'); } }
    if (v === p) {
      p.cancelUse(); this.hud.setMode('dead'); this.pc.killer = k || null; Audio.play('lose'); Audio.wind(0);
      const ally = this.actors.find((a) => a !== p && a.alive && a.team === p.team);
      this.spectate = ally || (k && k.alive ? k : null);
      this.hud.banner('VOCÊ FOI ELIMINADO', ally ? 'Acompanhe seu time' : k ? 'por ' + k.name : 'pela zona', 3000);
    } else if (this.spectate === v) this.spectate = this.actors.find((a) => a.alive && a.team === p.team && a !== p) || (k && k.alive ? k : this.actors.find((a) => a.alive && a !== p)) || null;
  }

  applyEnd(m) {
    if (this.result) return; this.result = m;
    const p = this.player; p.kills = m.kills; p.dmgDealt = m.dmg; p.placement = m.place;
    if (this.war.active && this.war.arena) return; // a guerra mostra o resultado e encerra
    this.pendingEnd = { t: m.win ? 2.5 : 3.2, win: m.win }; if (m.win) this.hud.banner('VITÓRIA!', 'Online', 2500);
  }
  finish(win) { if (this.over) return; this.time = this.result.time; super.finish(win); }

  remoteShot(m) {
    const a = this.byId.get(m.p), d = WEAPONS[WIDS[m.w - 1]]; if (!a || !d || a === this.player) return;
    a.recoil = 1; const dist = a.pos.distanceTo(this.player.pos);
    if (a.root.visible) a.char.muzzleWorld(_v); else _v.set(a.pos.x, a.pos.y + 1.4, a.pos.z);
    for (const e of (m.e || []).slice(0, 3)) this.fx.tracer(_v, _e.set(e[0], e[1], e[2]));
    if (!m.s) this.fx.muzzle(_v, d.pellets > 1 || d.rank >= 4);
    Audio.playAt(d.snd, m.s ? dist * 3 : dist);
  }

  // ---------- chat ----------
  chatLine(m) {
    const log = $('net-log'); if (!log) return; const e = document.createElement('p');
    const b = document.createElement('b'); b.textContent = (m.team ? '[time] ' : '') + m.from + ': '; e.append(b, document.createTextNode(m.text)); log.append(e);
    while (log.children.length > 4) log.firstChild.remove(); setTimeout(() => e.remove(), 9000);
  }

  // ---------- avião ----------
  exitPlane(a) {
    if (a.state !== 'plane') return;
    if (a !== this.player) return;
    this.net.send({ t: 'jump' }); super.exitPlane(a);
  }
  updatePlane() {
    const P = this.plane; P.s = (now() + this.offset) * P.speed; this.planePos.copy(P.p0).addScaledVector(P.dir, P.s); P.mesh.position.copy(this.planePos);
    P.mesh.position.y += Math.sin(this.time * 0.8) * 0.15; P.mesh.rotation.z = Math.sin(this.time * 0.6) * 0.012;
    if (this.player.state === 'plane' && P.s > P.len - 80) this.exitPlane(this.player);
    if (P.s >= P.len || !this.actors.some((a) => a.alive && a.state === 'plane')) this.endPlane();
  }
  onPlayerLanded() {
    if (this.phase !== 'drop') return; this.phase = 'battle'; this.world.labels.visible = false; this.setMarker(null);
    this.hud.setMode('ground'); this.hud.banner('BOA SORTE', this.teamSize > 1 ? 'Fique perto do seu time' : `${this.aliveCount() - 1} adversários reais`, 3200); Audio.play('start'); Audio.music(false);
  }

  // ---------- posições dos outros ----------
  snap(s) {
    const t = s.time / 1000, at = now(); this.offset += (t - at - this.offset) * 0.1;
    for (const q of s.list) {
      const a = this.byId.get(q.id); if (!a || a === this.player || !a.alive) continue;
      let n = a.net; const first = !n; if (first) n = a.net = { x: q.x, y: q.y, z: q.z, vx: 0, vy: 0, vz: 0, t };
      const dt = t - n.t;
      if (!first && dt > 0.01 && dt < 1.2) { n.vx = (q.x - n.x) / dt; n.vy = (q.y - n.y) / dt; n.vz = (q.z - n.z) / dt; } else if (dt >= 1.2) n.vx = n.vy = n.vz = 0;
      Object.assign(n, { x: q.x, y: q.y, z: q.z, yaw: q.yaw, pitch: q.pitch, st: q.st, fl: q.fl, w: q.w, spd: q.spd, t, at });
      if (a.state === 'plane') { this.scene.add(a.root); a.root.visible = true; a._far = false; a.pos.set(q.x, q.y, q.z); a.yaw = q.yaw; a.state = NAMES[q.st] || 'ground'; a.onGround = a.state === 'ground'; }
    }
  }

  moveRemote(a, dt, t) {
    const n = a.net; if (!n || a.state === 'plane') return;
    const age = Math.min(t - n.at, 0.2), tx = n.x + n.vx * age, ty = n.y + (n.st === 3 ? 0 : n.vy * age), tz = n.z + n.vz * age, k = 1 - Math.exp(-dt * 14);
    if (Math.hypot(tx - a.pos.x, ty - a.pos.y, tz - a.pos.z) > 10) a.pos.set(tx, ty, tz); else { a.pos.x += (tx - a.pos.x) * k; a.pos.y += (ty - a.pos.y) * k; a.pos.z += (tz - a.pos.z) * k; }
    a.yaw += Math.atan2(Math.sin(n.yaw - a.yaw), Math.cos(n.yaw - a.yaw)) * k; a.pitch = n.pitch;
    const st = NAMES[n.st] || 'ground';
    if (st !== a.state) { if (st === 'chute') { a.chute.visible = true; a.chuteK = 0; } else a.chute.visible = false; if (st === 'ground') { a.char.root.rotation.x = 0; a.landT = 0.32; a.landV = 0.4; } a.state = st; }
    const fl = n.fl; a.crouch = !!(fl & F.crouch); a.prone = !!(fl & F.prone); a.slideT = fl & F.slide ? 0.3 : 0;
    const air = !!(fl & F.air) && st === 'ground'; if (air && a.onGround) a.jumpT = 0; a.onGround = !air; a.vy = n.vy;
    a.vel.set(n.vx, st === 'ground' ? 0 : n.vy, n.vz); a.speed = st === 'ground' ? (age < 0.2 || t - n.at < 0.7 ? n.spd : 0) : Math.hypot(n.vx, n.vz);
    const wid = n.w ? WIDS[n.w - 1] : null, cur = a.weapon ? a.weapon.id : null;
    if (wid !== cur) { a.swapFrom = cur; a.weapons[0] = wid ? { id: wid, mag: WEAPONS[wid].mag, att: {} } : null; a.cur = 0; a.swapT = a.swapDur; a.reloadT = 0; a.syncVisual(); }
    if (fl & F.reload) { if (a.reloadT <= 0 && a.wdef) a.reloadT = a.reloadDur = a.wdef.reload; } else a.reloadT = 0;
    a.useT = fl & F.heal ? 1 : 0; a.useItem = a.useT ? 'bandage' : null;
    if (a.emote) { a.emoteT += dt; if (a.emoteT > 4.2 || a.speed > 0.6) a.emote = null; }
    if (a.reloadT > 0) a.reloadT = Math.max(0.01, a.reloadT - dt);
    if (a.recoil > 0) a.recoil = Math.max(0, a.recoil - dt * 9);
    if (a.swapT > 0) a.swapT = Math.max(0, a.swapT - dt); if (a.landT > 0) a.landT = Math.max(0, a.landT - dt); a.jumpT += dt;
  }

  // o online não pausa: o menu abre por cima e a partida continua
  update(dt) {
    if (this.over) { this.postUpdate(Math.min(dt, 0.05)); return; }
    const t = now(); this.time = t + this.offset; const step = Math.min(dt, 0.05);
    this.sky.setTime(this.logic.skyTime(this.time));
    if (this.war.active) { this.war.update(step); return; }
    if (this.planeActive) this.updatePlane();
    this.pc.update(step);
    const p = this.player;
    if (p.alive) {
      updateWeaponTimers(p, step);
      if (p.state === 'ground') {
        p.energy = clamp(p.energy + (p.speed > 6.8 ? -11 : p.boost > 0 ? 9 : 4.5) * step, 0, 100); if (p.boost > 0) p.boost -= step;
        this.hud.zoneWarn(this.zone.started && !this.zone.inside(p.pos.x, p.pos.z));
      } else this.hud.zoneWarn(false);
    }
    for (const a of this.actors) if (a !== p && a.alive) this.moveRemote(a, step, t);
    this.zone.update(step); this.grenades.update(step); this.ice.update(step); this.dragon.update(step);
    this.sendMove(step);
    this.postUpdate(step);
    if (this.pendingEnd) { this.pendingEnd.t -= dt; if (this.pendingEnd.t <= 0) this.finish(this.pendingEnd.win); }
  }

  sendMove(dt) {
    this.sendT -= dt; const p = this.player; if (this.sendT > 0 || !p.alive || !CODE[p.state]) return; this.sendT = 0.1;
    let f = (p.crouch ? F.crouch : 0) | (p.prone ? F.prone : 0) | (p.reloadT > 0 ? F.reload : 0) | (p.slideT > 0 ? F.slide : 0) | (p.useT > 0 && p.useItem !== 'energy' ? F.heal : 0) | (p.onGround ? 0 : F.air);
    if (p.dragon) f = (this.dragon.breathing ? F.crouch : 0) | (this.dragon.air ? F.air : 0); // como dragão: fogo e voo
    this.net.send({ t: 'mv', p: [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)], r: r2(p.yaw), pt: r2(p.pitch), s: CODE[p.state], f, v: r2(p.speed), c: p.cur });
  }

  dispose() {
    super.dispose();
    delete this.zone.nextPhase; this.loot.net = null;
    document.documentElement.classList.remove('online'); const h = document.querySelector('#ov-pause h3'); if (h) h.textContent = 'PAUSADO';
    const log = $('net-log'); if (log) log.innerHTML = '';
  }
}
