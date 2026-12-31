// Partida online. O servidor decide vida, dano, loot, zona, paredes, granadas e o vencedor.
// O movimento é calculado em cada aparelho e o servidor só aceita o que é possível.
import { WEAPONS, AMMO, ARMOR, CONSUMABLES, ATTACH, ABILITIES, ZONE_PHASES, ICE, NADE } from '../../src/config.js';
import { rollItem } from '../../src/lootroll.js';
import { mulberry32, clamp } from '../../src/util.js';
import { encodeSnap, WIDS, F, ONLINE_MODES } from '../../src/net/shared.js';
import { SPOT } from '../../src/war/layout.js';
import { watchSecret } from './dragonwar.js';

const PLANE_ALT = 430, PLANE_SPEED = 50, PLANE_L = 1100;
const PLANE = 0, FALL = 1, CHUTE = 2, GROUND = 3, DEAD = 4, MOUNT = 5;
const VMAX = [0, 80, 42, 20, 0]; // velocidade máxima aceita (m/s) em cada estado
export const TIMES = { ready: 45000, zoneStart: 50, lost: 45000, countdown: 25000 };
const fin = Number.isFinite;
const vec = (a) => Array.isArray(a) && a.length === 3 && a.every(fin);
const r1 = (v) => Math.round(v * 10) / 10;

export class Game {
  // members: [{ conn, user, look }] — conn.send(obj) e conn.bin(buffer)
  constructor(world, mode, members, onResult, opts = {}) {
    this.chance = opts.dragonChance ?? SPOT.chance; this.war = null;
    this.world = world; this.mode = ONLINE_MODES[mode] || ONLINE_MODES.solo; this.onResult = onResult || (() => {});
    this.col = world.colliders(); this.started = false; this.over = false; this.created = Date.now(); this.time = 0; this.n = 0;
    this.players = members.map((m, i) => this.newPlayer(i + 1, Math.floor(i / this.mode.team), m));
    this.teams = new Set(this.players.map((p) => p.team)).size;
    this.loot = new Map(); this.lootId = 1; this.walls = new Map(); this.wallId = 1; this.nades = new Map(); this.nadeId = 1;
    this.zone = { ph: -1, st: 'idle', t: 0, cur: { x: 0, z: 0, r: 1020 }, from: { x: 0, z: 0, r: 1020 }, to: { x: 0, z: 0, r: 1020 }, dmg: 0 };
    for (const p of this.players) this.send(p, { t: 'prepare', mode: this.mode.id });
  }

  newPlayer(pid, team, m) {
    const look = m.look;
    return { pid, team, conn: m.conn, uid: m.user.id, name: m.user.name, look, ab: ABILITIES[look.ci] || {}, ready: false, alive: true, ended: false, st: PLANE,
      x: 0, y: PLANE_ALT, z: 0, yaw: 0, pitch: 0, fl: 0, spd: 0, budget: 40, moved: 0, hp: 100, vest: 0, vestDur: 0, helmet: 0,
      weapons: [null, null], cur: 0, ammo: { light: 0, medium: 0, shell: 0, heavy: 0 }, items: { bandage: 0, medkit: 0, energy: 0, grenade: 0, ice: 2 },
      kills: 0, dmg: 0, lastHit: null, lastHitT: -99, use: null, reload: null, nextShot: 0, iceAt: 0, zoneAcc: 0, lostAt: 0, mount: null };
  }

  byPid(id) { return this.players[id - 1] || null; }
  byUid(uid) { return this.players.find((p) => p.uid === uid) || null; }
  send(p, m) { if (p && p.conn) p.conn.send(m); }
  cast(m, except) { for (const p of this.players) if (p !== except) this.send(p, m); }
  near(m, x, z, except, r = 600) { for (const p of this.players) if (p !== except && p.conn && (!p.alive || Math.hypot(p.x - x, p.z - z) < r)) p.conn.send(m); }
  aliveCount() { let n = 0; for (const p of this.players) if (p.alive) n++; return n; }
  aliveTeams() { return new Set(this.players.filter((p) => p.alive).map((p) => p.team)); }

  ready(p) { p.ready = true; if (!this.started && this.players.every((q) => q.ready || !q.conn)) this.begin(); }

  begin() {
    if (this.started || this.over) return; this.started = true; this.time = 0; this.last = Date.now();
    const ang = Math.random() * Math.PI * 2, lat = (Math.random() - 0.5) * 420, dx = Math.cos(ang), dz = Math.sin(ang);
    this.plane = { ang, lat, x0: -dx * PLANE_L - dz * lat, z0: -dz * PLANE_L + dx * lat, dx, dz, len: PLANE_L * 2 };
    this.wx = (() => { const r = Math.random(); return r < 0.6 ? 'clear' : r < 0.8 ? 'fog' : 'rain'; })();
    this.populate();
    for (const p of this.players) this.send(p, this.startMsg(p));
  }

  populate() {
    const r = mulberry32((Math.random() * 1e9) | 0), boost = this.players.length >= 40 ? 0.9 : this.players.length >= 20 ? 0.45 : 0.1;
    for (const pt of this.world.loot) {
      const n = (pt.bld ? (r() < 0.55 ? 2 : 1) : r() < 0.7 ? 1 : 0) + (r() < boost ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const j = pt.bld ? 0.8 : 1.8, q = { x: pt.x + (r() - 0.5) * j, z: pt.z + (r() - 0.5) * j };
        this.col.resolve(q, 0.3, this.world.height(q.x, q.z), 0.5);
        this.addLoot(rollItem(r, Math.min(1, pt.tier)), q.x, q.z, undefined, false);
      }
    }
  }

  addLoot(def, x, z, y, tell = true) {
    if (this.loot.size >= 1500) return;
    const it = { id: this.lootId++, def, x: r1(x), z: r1(z), y: r1(y == null ? this.height(x, z) : y) }; this.loot.set(it.id, it);
    if (tell) this.cast({ t: 'loot+', l: [[it.id, def, it.x, it.z, it.y]] });
  }

  startMsg(p, rejoin = false) {
    return {
      t: 'start', you: p.pid, mode: this.mode.id, rejoin, time: this.time, wx: this.wx, plane: { ang: this.plane.ang, lat: this.plane.lat },
      players: this.players.map((q) => ({ id: q.pid, name: q.name, team: q.team, ...q.look, alive: q.alive, st: q.st, x: r1(q.x), y: r1(q.y), z: r1(q.z) })),
      loot: [...this.loot.values()].map((it) => [it.id, it.def, it.x, it.z, it.y]),
      walls: [...this.walls.values()].map((w) => this.wallDef(w)),
      zone: this.zoneMsg(), inv: this.invMsg(p), hp: p.hp, kills: p.kills, war: this.war ? this.war.state(p) : null,
    };
  }

  invMsg(p) { return { t: 'inv', w: p.weapons.map((w) => (w ? { id: w.id, mag: w.mag, att: w.att } : null)), c: p.cur, a: { ...p.ammo }, i: { ...p.items }, v: p.vest, vd: Math.round(p.vestDur), h: p.helmet }; }
  sendInv(p) { this.send(p, this.invMsg(p)); }
  zoneMsg() { const z = this.zone; return { t: 'zone', ph: z.ph, st: z.st, left: z.t, cur: z.cur, from: z.from, to: z.to, dmg: z.dmg }; }
  height(x, z) { return this.war ? this.war.height(x, z) : this.world.height(x, z); }
  wallDef(w) { return { id: w.id, o: w.o, x: w.x, z: w.z, yaw: w.yaw, y0: w.y0, hp: w.hp, age: this.time - w.born }; }

  planeAt(t) { const P = this.plane, s = PLANE_SPEED * t; return { x: P.x0 + P.dx * s, z: P.z0 + P.dz * s, s }; }

  jump(p) {
    if (!this.started || p.st !== PLANE || !p.alive) return;
    const q = this.planeAt(this.time); p.st = FALL; p.x = q.x; p.y = PLANE_ALT; p.z = q.z; p.budget = 60; p.moved = Date.now();
  }

  // ---------- mensagens do jogador ----------
  handle(p, m) {
    if (m.t === 'ready') return this.ready(p);
    if (m.t === 'quit') return this.quit(p);
    if (!this.started || this.over) return;
    if (m.t === 'resync') return this.send(p, this.startMsg(p, true));
    if (!p.alive) return;
    const W = this.war;
    if (W) {
      switch (m.t) {
        case 'mv': return W.move(p, m);
        case 'mount': return W.mount(p, m);
        case 'unmount': return W.unmount(p, m);
        case 'whit': return W.whit(p);
        case 'mis': return W.missile(p, m);
        case 'mishit': return W.missileHit(p);
        case 'mfire': return p.mount != null ? this.cast({ t: 'mfire', p: p.pid, on: m.on ? 1 : 0 }, p) : undefined;
        case 'dact': return W.action(p, m);
        case 'daim': return W.aimAt(p, m);
        case 'dstorm': return W.storm(p, m);
        case 'dwave': return W.castWave(p, m);
        case 'emote': break;
        default: if (W.busy || p === W.dragon || p.mount != null) return; // partida pausada, dragão ou dentro de um veículo
      }
    }
    switch (m.t) {
      case 'jump': return this.jump(p);
      case 'fall': if (p.st === GROUND && fin(m.d) && m.d > 0) this.hurt(p, Math.min(m.d, 120), null, false, 'queda', true); return;
      case 'drop': return this.dropSlot(p, m.s);
      case 'mv': return this.move(p, m);
      case 'shot': return this.shot(p, m);
      case 'reload': return this.startReload(p);
      case 'switch': if ((m.s === 0 || m.s === 1) && p.weapons[m.s] && p.cur !== m.s) { p.cur = m.s; p.reload = null; p.nextShot = Math.max(p.nextShot, this.time + 0.3); } return;
      case 'use': return this.startUse(p, m.id);
      case 'cancel': p.use = null; return;
      case 'pick': return this.pick(p, m);
      case 'ice': return this.ice(p, m);
      case 'nade': return this.nade(p, m);
      case 'boom': return this.boom(p, m);
      case 'emote': return this.near({ t: 'emote', p: p.pid, e: typeof m.e === 'string' ? m.e.slice(0, 12) : null }, p.x, p.z, p, 200);
      default:
    }
  }

  move(p, m) {
    if (!vec(m.p) || p.st === PLANE) return;
    const [x, y, z] = m.p, st = [FALL, CHUTE, GROUND].includes(m.s) ? m.s : p.st;
    if (st < p.st) return; // não volta de um estado para o anterior
    const now = Date.now(), dt = Math.min(2, Math.max(0, (now - p.moved) / 1000)); p.moved = now;
    p.budget = Math.min(p.budget + VMAX[p.st] * dt, VMAX[p.st] * 1.5 + 8);
    const d = Math.hypot(x - p.x, y - p.y, z - p.z);
    if (d > p.budget + 1.5 || y < this.world.height(x, z) - 2.5 || Math.hypot(x, z) > 1500) return this.send(p, { t: 'pos', p: [p.x, p.y, p.z], s: p.st });
    p.budget = Math.max(0, p.budget - d); p.x = x; p.y = y; p.z = z; p.st = st;
    if (fin(m.r)) p.yaw = m.r; if (fin(m.pt)) p.pitch = clamp(m.pt, -1.5, 1.5);
    p.fl = (m.f | 0) & (F.crouch | F.prone | F.reload | F.slide | F.heal | F.air); p.spd = clamp(+m.v || 0, 0, 80);
    if ((m.c === 0 || m.c === 1) && m.c !== p.cur && p.weapons[m.c]) { p.cur = m.c; p.reload = null; }
    watchSecret(this, p);
  }

  eye(p) { return p.y + (p.fl & F.prone ? 0.5 : p.fl & F.crouch ? 1.15 : 1.55); }
  sight(ax, ay, az, bx, by, bz) { // há linha de visão? (paredes, construções, gelo e terreno)
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz); if (d < 1.5) return true;
    return this.col.raycast(ax, ay, az, dx / d, dy / d, dz / d, d) > d - 1.2;
  }

  shot(p, m) {
    const w = p.weapons[p.cur], def = w && WEAPONS[w.id];
    if (!def || p.st !== GROUND || WIDS[m.w - 1] !== w.id || !vec(m.o)) return;
    if (p.reload) { if (p.reload.t - this.time > 0.45) return; this.finishReload(p); }
    if (w.mag <= 0 || this.time < p.nextShot - 0.15) return;
    p.nextShot = Math.max(p.nextShot, this.time - 0.25) + def.rof * 0.92; w.mag--; p.use = null;
    const silent = !!w.att.silencer, o = m.o;
    if (Math.hypot(o[0] - p.x, o[2] - p.z) > 12 || Math.abs(o[1] - p.y) > 12) return;
    const ends = (Array.isArray(m.e) ? m.e : []).filter(vec).slice(0, 4);
    this.near({ t: 'shot', p: p.pid, w: m.w, s: silent ? 1 : 0, e: ends }, p.x, p.z, p);
    const hits = (Array.isArray(m.h) ? m.h : []).slice(0, def.pellets), total = new Map(), W = this.war;
    for (const h of hits) {
      const q = Array.isArray(h) && this.byPid(h[0]); if (!q || q === p || !q.alive || q.team === p.team || q.st === PLANE) continue;
      const boss = W && q === W.dragon, range = W ? Math.max(def.range, 520) : def.range;
      const d = boss ? Math.max(0, Math.hypot(q.x - p.x, q.z - p.z) - 62) : Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); if (d > range + 8) continue;
      const ey = this.eye(p);
      if (!boss && !this.sight(p.x, ey, p.z, q.x, q.y + 1.0, q.z) && !this.sight(p.x, ey, p.z, q.x, this.eye(q), q.z) && !this.sight(o[0], o[1], o[2], q.x, this.eye(q), q.z)) continue;
      const head = !!h[1] && !boss, fall = def.pellets > 1 ? Math.max(0.15, 1 - d / range) : 1 - 0.3 * Math.min(1, d / range);
      const dmg = def.dmg * fall * (head ? 2 : 1) * (silent ? 0.92 : 1), t = total.get(q) || { dmg: 0, head: false, list: [] };
      t.list.push([dmg, head]); total.set(q, t);
    }
    for (const [q, t] of total) for (const [dmg, head] of t.list) { if (!q.alive) break; p.dmg += this.hurt(q, dmg, p, head, def.name); }
    for (const id of (Array.isArray(m.wl) ? m.wl : []).slice(0, def.pellets)) {
      const wl = this.walls.get(id); if (!wl || Math.hypot(wl.x - p.x, wl.z - p.z) > def.range + 4) continue;
      this.hurtWall(wl, def.dmg * (silent ? 0.92 : 1));
    }
  }

  hurtWall(w, dmg) { w.hp -= dmg; if (w.hp <= 0) this.dropWall(w); else this.cast({ t: 'wall', id: w.id, hp: Math.round(w.hp) }); }
  dropWall(w) { this.col.removeDyn(w.c); this.walls.delete(w.id); this.cast({ t: 'wall-', id: w.id }); }

  hurt(p, dmg, src, head, weapon, raw = false) {
    if (!p.alive) return 0;
    if (this.war) { const r = this.war.hurt(p, dmg, src, weapon); if (r !== null) return r; }
    if (!raw) {
      if (p.ab.armor) dmg *= p.ab.armor;
      if (head && p.helmet) dmg *= 1 - ARMOR.helmet[p.helmet].red;
      if (p.vest) { const abs = Math.min(dmg * ARMOR.vest[p.vest].abs, p.vestDur); p.vestDur -= abs; dmg -= abs; if (p.vestDur <= 0.01) p.vest = 0; }
      p.use = null;
    }
    const done = Math.min(dmg, p.hp); p.hp -= dmg;
    if (src && src !== p) { p.lastHit = src; p.lastHitT = this.time; }
    this.send(p, { t: 'hp', hp: Math.max(0, r1(p.hp)), v: p.vest, vd: Math.round(p.vestDur), d: r1(dmg), src: src && src !== p ? src.pid : null, z: raw ? 1 : 0 });
    if (p.hp <= 0.001) { p.hp = 0; this.kill(p, src, weapon); }
    return done;
  }

  startReload(p) {
    const w = p.weapons[p.cur], d = w && WEAPONS[w.id]; if (!d || p.reload || p.ammo[d.ammo] <= 0 || w.mag >= this.cap(w)) return;
    p.reload = { t: this.time + d.reload * (p.ab.reload || 1), w };
  }
  cap(w) { return Math.round(WEAPONS[w.id].mag * (w.att.mag ? 1.5 : 1)); }
  finishReload(p) {
    const rl = p.reload; p.reload = null; if (!rl) return; const w = rl.w, d = WEAPONS[w.id];
    const take = Math.min(this.cap(w) - w.mag, p.ammo[d.ammo]); if (take > 0) { w.mag += take; p.ammo[d.ammo] -= take; }
  }

  startUse(p, id) {
    const c = CONSUMABLES[id]; if (!c || id === 'grenade' || id === 'ice' || p.items[id] <= 0 || p.use || (id !== 'energy' && p.hp >= c.cap)) return this.sendInv(p);
    p.reload = null; p.use = { id, t: this.time + (id === 'energy' ? c.time : c.time * (p.ab.heal || 1)) };
  }
  finishUse(p) {
    const { id } = p.use, c = CONSUMABLES[id]; p.use = null; if (p.items[id] <= 0) return;
    p.items[id]--; if (id !== 'energy') p.hp = Math.min(c.cap, p.hp + c.heal);
    this.send(p, { t: 'hp', hp: r1(p.hp), v: p.vest, vd: Math.round(p.vestDur), d: 0, src: null, z: 0 }); this.sendInv(p);
  }

  // mesmas regras de coleta do jogo offline
  pick(p, m) {
    const it = this.loot.get(m.l); if (!it) return this.send(p, { t: 'loot-', l: m.l });
    if (p.st !== GROUND || Math.hypot(it.x - p.x, it.z - p.z) > 4.5 || Math.abs(it.y - p.y) > 4) return;
    const d = it.def, auto = !!m.auto; let ok = false, drop = null;
    if (d.kind === 'weapon') {
      const slot = p.weapons[0] ? (p.weapons[1] ? -1 : 1) : 0, fresh = { id: d.id, mag: WEAPONS[d.id].mag, att: {} };
      if (slot >= 0) { p.weapons[slot] = fresh; if (!p.weapons[p.cur]) p.cur = slot; ok = true; }
      else if (!auto) { drop = p.weapons[p.cur]; p.weapons[p.cur] = fresh; p.reload = null; ok = true; }
    } else if (d.kind === 'att') {
      for (const w of [p.weapons[p.cur], p.weapons[1 - p.cur]]) if (w && ATTACH[d.id].ok(WEAPONS[w.id]) && !w.att[d.id]) { w.att = { ...w.att, [d.id]: true }; ok = true; break; }
    } else if (d.kind === 'ammo') { const t = Math.min(AMMO[d.type].max - p.ammo[d.type], d.n); if (t > 0) { p.ammo[d.type] += t; ok = true; } }
    else if (d.kind === 'vest') { if (d.lvl > p.vest) { p.vest = d.lvl; p.vestDur = ARMOR.vest[d.lvl].dur; ok = true; } }
    else if (d.kind === 'helmet') { if (d.lvl > p.helmet) { p.helmet = d.lvl; ok = true; } }
    else if (d.kind === 'cons') { const t = Math.min(CONSUMABLES[d.id].max - p.items[d.id], d.n); if (t > 0) { p.items[d.id] += t; ok = true; } }
    if (!ok) return this.sendInv(p);
    this.loot.delete(it.id); this.cast({ t: 'loot-', l: it.id, by: p.pid });
    if (drop) this.dropWeapon(drop, p.x + 0.8, p.z + 0.8, p.y);
    this.sendInv(p);
  }
  dropSlot(p, s) {
    const w = (s === 0 || s === 1) && p.weapons[s]; if (!w || p.st !== GROUND) return this.sendInv(p);
    p.weapons[s] = null; p.reload = null; if (p.cur === s && p.weapons[1 - s]) p.cur = 1 - s;
    this.dropWeapon(w, p.x - Math.sin(p.yaw) * 1.2, p.z - Math.cos(p.yaw) * 1.2, p.y); this.sendInv(p);
  }
  dropWeapon(w, x, z, y) {
    this.addLoot({ kind: 'weapon', id: w.id }, x, z, y);
    let i = 0; for (const k of Object.keys(w.att)) if (w.att[k]) { this.addLoot({ kind: 'att', id: k }, x + Math.cos(2 + i) * 0.9, z + Math.sin(2 + i) * 0.9, y); i++; }
  }

  ice(p, m) {
    if (p.st !== GROUND || p.items.ice <= 0 || this.time < p.iceAt || ![m.x, m.z, m.yaw, m.y0].every(fin) || Math.hypot(m.x - p.x, m.z - p.z) > 4.5 || Math.abs(m.y0 - p.y) > 3) return this.sendInv(p);
    const mine = [...this.walls.values()].filter((w) => w.o === p.pid); if (mine.length >= ICE.max) this.dropWall(mine[0]);
    p.items.ice--; p.iceAt = this.time + ICE.cd * 0.8; p.reload = null; p.use = null;
    const w = { id: this.wallId++, o: p.pid, x: m.x, z: m.z, yaw: m.yaw, y0: m.y0, hp: ICE.hp, born: this.time };
    w.c = this.col.addDyn({ x: w.x, z: w.z, yaw: w.yaw, hw: ICE.w / 2, ht: ICE.t / 2, y0: w.y0, y1: w.y0 + ICE.h });
    this.walls.set(w.id, w); this.cast({ t: 'wall+', w: this.wallDef(w) }); this.sendInv(p);
  }

  nade(p, m) {
    if (p.st !== GROUND || p.items.grenade <= 0 || !vec(m.o) || !vec(m.d) || Math.hypot(m.o[0] - p.x, m.o[2] - p.z) > 4) return this.sendInv(p);
    p.items.grenade--; const n = this.nadeId++; this.nades.set(n, { p, t: this.time, o: m.o, ref: m.n });
    this.near({ t: 'nade', p: p.pid, o: m.o, d: m.d, s: clamp(+m.sp || 25, 1, 30) }, p.x, p.z, p); this.sendInv(p);
  }
  boom(p, m) {
    let key = null, nd = null; for (const [k, v] of this.nades) if (v.p === p && v.ref === m.n) { key = k; nd = v; break; }
    if (!nd || !vec(m.p) || this.time - nd.t < NADE.FUSE - 0.4 || Math.hypot(m.p[0] - nd.o[0], m.p[2] - nd.o[2]) > 75) return;
    this.nades.delete(key); const [gx, gy, gz] = m.p, R = NADE.RADIUS;
    for (const w of [...this.walls.values()]) { const d = Math.hypot(w.x - gx, w.z - gz) - 1.2; if (d <= R) this.hurtWall(w, NADE.MAXDMG * 1.3 * Math.pow(1 - clamp(d, 0, R) / R, 1.2)); }
    for (const q of this.players) {
      if (!q.alive || q.st === PLANE || (q !== p && q.team === p.team)) continue;
      const boss = this.war && q === this.war.dragon;
      const cy = boss ? clamp(gy, q.y, q.y + 160) : q.y + (q.fl & F.prone ? 0.3 : q.fl & F.crouch ? 0.7 : 1), d = boss ? Math.max(0, Math.hypot(q.x - gx, q.z - gz) - 62) : Math.hypot(q.x - gx, cy - gy, q.z - gz); if (d > R) continue;
      if (!boss && d > 2.2 && !this.sight(gx, gy + 0.2, gz, q.x, cy, q.z)) continue;
      const dmg = NADE.MAXDMG * Math.pow(1 - d / R, 1.35); if (dmg < 1) continue;
      const done = this.hurt(q, dmg, p, false, 'Granada'); if (q !== p) p.dmg += done;
    }
  }

  kill(v, killer, weapon) {
    if (!v.alive) return; v.alive = false;
    if (this.war && v.mount != null) this.war.release(v, v.st === MOUNT);
    v.st = DEAD; v.use = v.reload = null;
    if (killer && killer !== v) killer.kills++;
    if (this.war) { // na guerra não cai equipamento e o fim é decidido pelo evento
      this.cast({ t: 'die', v: v.pid, k: killer && killer !== v ? killer.pid : null, w: weapon || 'zona', alive: this.aliveCount() });
      return this.war.check();
    }
    let n = 0; const drop = (def) => { const i = n++; this.addLoot(def, v.x + Math.cos(i * 1.7) * 1.1, v.z + Math.sin(i * 1.7) * 1.1, Math.max(this.height(v.x, v.z), v.y > this.height(v.x, v.z) + 6 ? 0 : v.y)); };
    for (const w of v.weapons) if (w) { drop({ kind: 'weapon', id: w.id }); for (const k of Object.keys(w.att)) if (w.att[k]) drop({ kind: 'att', id: k }); }
    for (const t of Object.keys(v.ammo)) if (v.ammo[t] > 0) drop({ kind: 'ammo', type: t, n: Math.min(v.ammo[t], AMMO[t].pack) });
    if (v.vest) drop({ kind: 'vest', lvl: v.vest }); if (v.helmet) drop({ kind: 'helmet', lvl: v.helmet });
    for (const k of Object.keys(v.items)) if (v.items[k] > 0) drop({ kind: 'cons', id: k, n: Math.min(2, v.items[k]) });
    this.cast({ t: 'die', v: v.pid, k: killer && killer !== v ? killer.pid : null, w: weapon || 'zona', alive: this.aliveCount() });
    this.checkEnd(v.team);
  }

  checkEnd(team) {
    const left = this.aliveTeams();
    if (!left.has(team)) this.finishTeam(team, left.size + 1);
    if (left.size === 1 && this.teams > 1) this.finishTeam([...left][0], 1);
    if (left.size === 0 || (left.size === 1 && this.teams > 1)) this.over = true;
  }

  finishTeam(team, place) {
    for (const p of this.players) if (p.team === team && !p.ended) this.finish(p, place);
  }
  finish(p, place, total = this.teams) {
    p.ended = true; const win = place === 1 && total > 1, time = Math.round(this.time);
    const xp = Math.round(40 + p.kills * 25 + (win ? 150 : place <= 3 && total > 3 ? 60 : 0) + Math.min(20, time / 60) * 8);
    const r = { win, place, total, kills: p.kills, dmg: Math.round(p.dmg), time, xp };
    this.send(p, { t: 'end', ...r }); this.onResult(p.uid, r);
  }

  quit(p) {
    if (this.over) { p.conn = null; return; }
    p.quit = true;
    if (!this.started) { this.drop(p); p.lostAt = 1; return; } // saiu antes de começar: eliminado logo no início
    p.conn = null;
    if (p.alive) this.kill(p, p.lastHit && this.time - p.lastHitT < 10 ? p.lastHit : null, 'saiu');
    if (!p.ended) { if (this.war) this.finish(p, 2, 2); else this.finish(p, this.aliveTeams().size + 1); }
  }
  drop(p) {
    p.conn = null; p.lostAt = Date.now();
    if (!this.started) { p.ready = true; if (this.players.every((q) => q.ready || !q.conn) && this.players.some((q) => q.conn)) this.begin(); }
  }
  rejoin(p, conn) { p.conn = conn; p.lostAt = 0; if (this.started) this.send(p, this.startMsg(p, true)); else this.send(p, { t: 'prepare', mode: this.mode.id }); }

  tick(now = Date.now()) {
    if (this.over) return;
    if (!this.started) { if (now - this.created > TIMES.ready) this.begin(); return; }
    const dt = Math.min(0.5, (now - this.last) / 1000); this.last = now; this.time += dt; this.n++;
    if (this.players.every((p) => !p.conn && now - p.lostAt > TIMES.lost)) { this.over = true; return; }
    // avião: quem está dentro acompanha a rota; no fim todos saltam
    const q = this.planeAt(this.time), W = this.war;
    if (!W) { // na guerra o avião e a zona ficam parados
      for (const p of this.players) if (p.st === PLANE && p.alive) { p.x = q.x; p.z = q.z; if (q.s > this.plane.len - 80) this.jump(p); }
      this.updateZone(dt);
    }
    for (const p of this.players) {
      if (!p.alive) continue;
      if (p.lostAt && !p.conn) { // caiu a conexão: desce sozinho e, passado o prazo, sai da partida
        if (!W && (p.st === FALL || p.st === CHUTE)) { p.st = CHUTE; p.y = Math.max(this.world.height(p.x, p.z), p.y - 25 * dt); if (p.y <= this.world.height(p.x, p.z) + 0.2) p.st = GROUND; }
        if (now - p.lostAt > TIMES.lost) { this.kill(p, p.lastHit && this.time - p.lastHitT < 20 ? p.lastHit : null, 'desconectado'); continue; }
      }
      if (p.reload && this.time >= p.reload.t) { this.finishReload(p); this.sendInv(p); }
      if (p.use && this.time >= p.use.t) this.finishUse(p);
      if (p.ab.regen && p.hp < 100 && this.time - p.lastHitT > 6) p.hp = Math.min(100, p.hp + p.ab.regen * dt);
      const Z = this.zone;
      if (!W && Z.ph >= 0 && p.st === GROUND && Math.hypot(p.x - Z.cur.x, p.z - Z.cur.z) > Z.cur.r) { p.zoneAcc += Z.dmg * dt; if (p.zoneAcc >= 2) { const d = Math.floor(p.zoneAcc); p.zoneAcc -= d; this.hurt(p, d, null, false, 'zona', true); } }
    }
    for (const w of [...this.walls.values()]) if (this.time - w.born > ICE.life) this.dropWall(w);
    for (const [k, v] of this.nades) if (this.time - v.t > 12) this.nades.delete(k);
    if (W) W.tick(dt);
    this.snapshots();
  }

  updateZone(dt) {
    const Z = this.zone;
    if (Z.st === 'idle') { if (this.time >= TIMES.zoneStart) this.nextPhase(); return; }
    if (Z.st === 'done') return;
    const P = ZONE_PHASES[Z.ph]; Z.t -= dt;
    if (Z.st === 'wait') { if (Z.t <= 0) { Z.st = 'shrink'; Z.t = P.shrink; Z.from = { ...Z.cur }; this.cast(this.zoneMsg()); } return; }
    const k = 1 - Math.max(0, Z.t) / P.shrink;
    Z.cur = { x: Z.from.x + (Z.to.x - Z.from.x) * k, z: Z.from.z + (Z.to.z - Z.from.z) * k, r: Z.from.r + (Z.to.r - Z.from.r) * k };
    if (Z.t <= 0) { Z.cur = { ...Z.to }; this.nextPhase(); }
  }
  nextPhase() {
    const Z = this.zone; Z.ph++;
    if (Z.ph >= ZONE_PHASES.length) { Z.ph = ZONE_PHASES.length - 1; Z.st = 'done'; this.cast(this.zoneMsg()); return; }
    const P = ZONE_PHASES[Z.ph], c = Z.cur; let tx = c.x, tz = c.z;
    for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28, d = Math.random() * Math.max(0, c.r - P.r) * 0.85, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; if (this.world.height(x, z) > 1.5) { tx = x; tz = z; break; } }
    Z.from = { ...c }; Z.to = { x: tx, z: tz, r: P.r }; Z.st = 'wait'; Z.t = P.wait; Z.dmg = P.dmg; this.cast(this.zoneMsg());
  }

  snapshots() {
    const all = this.players.filter((p) => p.alive && p.st !== PLANE).map((p) => ({ id: p.pid, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, st: p.st, fl: p.fl | (p.lostAt ? F.away : 0), w: p.mount != null ? p.mount + 1 : p.weapons[p.cur] ? WIDS.indexOf(p.weapons[p.cur].id) + 1 : 0, spd: p.spd }));
    for (const v of this.players) {
      if (!v.conn) continue;
      // longe: atualiza só 2 vezes por segundo (poupa internet)
      const list = all.filter((o) => o.id !== v.pid && (this.war || this.n % 5 === 0 || !v.alive || Math.hypot(o.x - v.x, o.z - v.z) < 450));
      v.conn.bin(encodeSnap(Math.round(this.time * 1000), list));
    }
  }
}
