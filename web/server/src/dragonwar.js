// GUERRA DO DRAGÃO no servidor: sorteia o segredo, pausa a partida, leva todos para a base no oceano e decide
// dano, vida do chefe, torretas, caças, habilidades e o vencedor. Os aparelhos só mostram e pedem.
import { WAR, SPOT, ATK, CINE, TURRETS, JETS, JEEPS, PLATFORM, CARRIER, STORM, WAVE, DMG, DRAGON_K, AREA_K, ARMOR_K, JET_HP, TURRET_HP, JET_BACK, TURRET_BACK, DRAGON_START, spawnPoints, surfaceAt, bossMax } from '../../src/war/layout.js';
import { WEAPONS } from '../../src/config.js';
import { clamp } from '../../src/util.js';
import { F } from '../../src/net/shared.js';
import { arenaColliders } from './world.js';

const GROUND = 3, CHUTE = 2, MOUNT = 5, DRAGON_TEAM = 99;
const HEAVY = ['Torreta antiaérea', 'Canhão do caça', 'Míssil'];
const VMAX = { turret: 12, jet: 150, jeep: 45, dragon: 190, foot: 25, chute: 45 };
const fin = Number.isFinite;
const vec = (a) => Array.isArray(a) && a.length === 3 && a.every(fin);
const r1 = (v) => Math.round(v * 10) / 10;

export class DragonWar {
  constructor(game, dragon) {
    this.g = game; this.dragon = dragon; this.phase = 'transform'; this.t = 0; this.elapsed = 0; this.order = [];
    this.boss = { hp: 1, max: 1 }; this.sentHp = 1; this.cd = { bite: 0, tail: 0, roar: 2, storm: 0, wave: 0 }; this.act = null; this.hits = []; this.pending = []; this.wave = null;
    this.aim = null; this.heat = ATK.breath.max; this.breathT = 0; this.stepT = 0; this.regenT = 0; this.result = null; this.col = null; this.dead = [];
    const mk = (kind, x, z, max, back) => ({ kind, x, z, hx: x, hz: z, hp: max, max, back, user: null, down: 0, bump: 0 });
    this.mounts = [...TURRETS.map((t) => mk('turret', t.x, t.z, TURRET_HP, TURRET_BACK)), ...JETS.map((j) => mk('jet', j.x, j.z, JET_HP, JET_BACK)), ...JEEPS.map((j) => mk('jeep', j.x, j.z, 1, 0))];
    dragon.ward = false;
    game.cast({ t: 'war', ph: 'transform', dragon: dragon.pid });
  }

  height(x, z) { return this.col ? surfaceAt(x, z) : this.g.world.height(x, z); }
  get busy() { return this.phase !== 'fight'; }
  fighters() { return this.g.players.filter((p) => p.alive && p !== this.dragon); }

  // ---------- roteiro ----------
  toOcean() {
    const g = this.g, pts = spawnPoints();
    this.phase = 'intro'; this.t = 0; this.col = arenaColliders(); g.col = this.col;
    g.walls.clear(); g.nades.clear(); g.loot.clear();
    this.order = this.fighters().map((p) => p.pid);
    this.boss.max = this.boss.hp = this.sentHp = bossMax(this.order.length);
    const d = this.dragon; d.team = DRAGON_TEAM; d.st = GROUND; d.x = DRAGON_START.x; d.y = -5; d.z = DRAGON_START.z; d.yaw = DRAGON_START.yaw; d.fl = 0; d.spd = 0; d.hp = 100; d.use = d.reload = null; d.mount = null; d.moved = Date.now(); d.budget = 10;
    this.order.forEach((pid, i) => {
      const p = g.byPid(pid), s = pts[i % pts.length];
      p.team = 0; p.st = GROUND; p.x = s.x; p.y = surfaceAt(s.x, s.z); p.z = s.z; p.yaw = s.yaw; p.pitch = 0; p.fl = 0; p.spd = 0; p.mount = null; p.safeT = 0; p.moved = Date.now(); p.budget = 10;
      p.weapons = [{ id: 'ceifador', mag: WEAPONS.ceifador.mag, att: {} }, { id: 'aurora', mag: WEAPONS.aurora.mag, att: {} }]; p.cur = 0; p.reload = p.use = null; p.nextShot = 0;
      for (const k in p.ammo) p.ammo[k] = 999;
      p.items.medkit = 2; p.items.bandage = 5; p.items.energy = 2; p.items.grenade = 2; p.items.ice = 2;
      p.hp = 100; p.vest = 2; p.vestDur = 150; p.helmet = 2; p.lastHit = null; p.lastHitT = -99;
    });
    g.cast({ t: 'war', ph: 'intro', dragon: d.pid, order: this.order, max: this.boss.max });
    for (const p of this.fighters()) { g.sendInv(p); g.send(p, { t: 'hp', hp: 100, v: p.vest, vd: p.vestDur, d: 0, src: null, z: 0 }); }
  }
  fight() { this.phase = 'fight'; this.t = 0; this.elapsed = 0; this.g.cast({ t: 'war', ph: 'fight', left: WAR.TIME }); this.check(); }

  check() {
    if (this.phase === 'end') return;
    const alive = this.fighters().length;
    if (!this.dragon.alive || this.boss.hp <= 0) return this.finishWar(false, 'hp');
    if (this.phase !== 'fight') { if (!alive) this.finishWar(true, 'wipe'); return; }
    if (!alive) return this.finishWar(true, 'wipe');
    if (this.elapsed >= WAR.TIME) this.finishWar(this.boss.hp / this.boss.max >= alive / Math.max(1, this.order.length), 'time');
  }
  finishWar(dragonWon, why) {
    this.phase = 'end'; this.t = 0; this.result = { dragonWon, why }; this.pending.length = 0; this.hits.length = 0; this.wave = null;
    this.g.cast({ t: 'war', ph: 'end', won: dragonWon, why });
  }
  // fim: o dragão de um lado, todos os outros do outro
  settle() {
    const g = this.g, won = this.result.dragonWon;
    for (const p of g.players) if (!p.ended) g.finish(p, (p === this.dragon ? won : !won) ? 1 : 2, 2);
    g.over = true;
  }

  // ---------- movimento ----------
  move(p, m) {
    if (this.phase !== 'fight' || !vec(m.p)) return;
    const [x, y, z] = m.p, dragon = p === this.dragon, mt = p.mount != null ? this.mounts[p.mount] : null;
    let st = dragon ? GROUND : mt ? MOUNT : m.s === CHUTE || m.s === 1 ? CHUTE : m.s === GROUND ? GROUND : p.st === MOUNT ? GROUND : p.st;
    const vmax = dragon ? VMAX.dragon : mt ? VMAX[mt.kind] : p.st === CHUTE ? VMAX.chute : VMAX.foot;
    const now = Date.now(), dt = Math.min(2, Math.max(0, (now - p.moved) / 1000)); p.moved = now;
    p.budget = Math.min(p.budget + vmax * dt, vmax * 1.5 + 8);
    const d = Math.hypot(x - p.x, y - p.y, z - p.z);
    if (d > p.budget + 2 || Math.hypot(x, z) > 1000 || y > 500 || (!dragon && y < surfaceAt(x, z) - 3)) { if (!dragon && !mt) this.g.send(p, { t: 'pos', p: [p.x, p.y, p.z], s: p.st }); return; }
    p.budget = Math.max(0, p.budget - d); p.x = x; p.y = y; p.z = z; p.st = st;
    if (fin(m.r)) p.yaw = m.r; if (fin(m.pt)) p.pitch = clamp(m.pt, -1.5, 1.5);
    p.fl = (m.f | 0) & (F.crouch | F.prone | F.reload | F.slide | F.heal | F.air); p.spd = clamp(+m.v || 0, 0, 25);
    if (mt && mt.kind !== 'turret') { mt.x = x; mt.z = z; }
    if (!mt && !dragon && (m.c === 0 || m.c === 1) && m.c !== p.cur && p.weapons[m.c]) { p.cur = m.c; p.reload = null; }
  }

  // ---------- torretas, caças e jipes ----------
  mount(p, m) {
    const i = m.i | 0, mt = this.mounts[i];
    const reach = mt && (mt.kind === 'jet' ? 12 : mt.kind === 'turret' ? 8 : 8);
    if (this.phase !== 'fight' || p === this.dragon || !mt || p.mount != null || mt.user != null || mt.down > 0 || p.st !== GROUND || Math.hypot(mt.x - p.x, mt.z - p.z) > reach) return this.g.send(p, { t: 'unmounted', p: p.pid, i });
    mt.user = p.pid; p.mount = i; p.st = MOUNT; p.use = p.reload = null; p.budget = 12; p.moved = Date.now(); p.misT = 0; p.missiles = [];
    this.g.cast({ t: 'mounted', p: p.pid, i });
  }
  unmount(p, m) {
    const forced = p.forced && this.g.time - p.forced < 4;
    if (p.mount == null && !forced) return;
    const mt = p.mount != null ? this.mounts[p.mount] : null;
    if (mt) this.release(p, mt.kind === 'jet' && p.y > surfaceAt(mt.hx, mt.hz) + 8);
    p.forced = 0;
    if (vec(m.p) && Math.abs(m.p[0]) <= 290 && m.p[2] >= -170 && m.p[2] <= 290 && m.p[1] < p.y + 60 && m.p[1] >= surfaceAt(m.p[0], m.p[2]) - 3) { p.x = m.p[0]; p.y = m.p[1]; p.z = m.p[2]; }
    p.st = m.s === CHUTE ? CHUTE : GROUND; if (p.st === CHUTE) p.safeT = this.g.time + 1.5; p.budget = 12; p.moved = Date.now();
  }
  // libera o veículo (flying = caça abandonado no ar: cai e demora para voltar)
  release(p, flying = false) {
    const i = p.mount; if (i == null) return; const mt = this.mounts[i];
    p.mount = null; mt.user = null; if (p.st === MOUNT) p.st = GROUND;
    if (mt.kind === 'jet') { if (flying) { mt.hp = 0; mt.down = 4 + mt.back; } mt.x = mt.hx; mt.z = mt.hz; }
    this.g.cast({ t: 'unmounted', p: p.pid, i }, p);
  }
  mountHurt(i, dmg, src) {
    const mt = this.mounts[i]; if (!mt || mt.kind === 'jeep' || mt.hp <= 0) return 0;
    mt.hp -= dmg;
    if (mt.hp > 0) { this.g.cast({ t: 'mt', i, hp: Math.round(mt.hp) }); return dmg; }
    mt.hp = 0; mt.down = mt.back;
    const p = mt.user != null ? this.g.byPid(mt.user) : null;
    this.g.cast({ t: 'mt', i, hp: 0 });
    if (p) {
      p.mount = null; mt.user = null; p.forced = this.g.time; p.budget = 12; p.moved = Date.now();
      if (mt.kind === 'jet') { p.st = CHUTE; p.x = clamp(p.x, -250, 250); p.z = clamp(p.z, -130, 130); p.y = Math.max(p.y, WAR.DECK + 45); } else p.st = GROUND;
      this.g.hurt(p, 25, src, false, 'explosão', true);
    }
    mt.x = mt.hx; mt.z = mt.hz;
    return dmg;
  }

  // ---------- dano ----------
  // devolve null quando o dano segue as regras normais do jogo
  hurt(p, dmg, src, weapon) {
    if (this.phase !== 'fight') return 0;
    if (p === this.dragon) return this.bossHurt(dmg, src, weapon);
    if (this.g.time < (p.safeT || 0)) return 0;
    if (p.mount != null && this.mounts[p.mount].kind !== 'jeep') { p.lastHitT = this.g.time; return this.mountHurt(p.mount, dmg, src); }
    return null;
  }
  bossHurt(dmg, src, weapon) {
    const d = this.dragon; if (!d.alive) return 0;
    if (!HEAVY.includes(weapon)) dmg *= ARMOR_K;
    dmg = Math.min(dmg, this.boss.hp); this.boss.hp -= dmg; d.hp = (100 * this.boss.hp) / this.boss.max; if (src) { d.lastHit = src; d.lastHitT = this.g.time; }
    if (this.boss.hp <= 0.5) { this.boss.hp = 0; this.sentHp = 0; this.g.cast({ t: 'boss', hp: 0 }); this.g.kill(d, src, weapon); }
    return dmg;
  }
  whit(p) {
    const mt = p.mount != null && this.mounts[p.mount]; if (!mt || mt.kind === 'jeep' || this.phase !== 'fight') return;
    p.whit = Math.min(4, (p.whit == null ? 4 : p.whit) + (this.g.time - (p.whitAt || 0)) * 12); p.whitAt = this.g.time; if (p.whit < 1) return; p.whit--; // cadência máxima da arma
    const d = this.dragon, dx = d.x - p.x, dz = d.z - p.z, flat = Math.hypot(dx, dz); if (flat > 960) return;
    if (flat > 90 && Math.abs(Math.atan2(Math.sin(Math.atan2(-dx, -dz) - p.yaw), Math.cos(Math.atan2(-dx, -dz) - p.yaw))) > Math.atan(75 / flat) + 0.45) return; // tem de estar apontando para ele
    const turret = mt.kind === 'turret'; p.dmg += this.bossHurt(turret ? DMG.turret : DMG.jet, p, turret ? HEAVY[0] : HEAVY[1]);
  }
  missile(p, m) {
    const mt = p.mount != null && this.mounts[p.mount]; if (!mt || mt.kind !== 'jet' || this.phase !== 'fight' || !vec(m.o) || !vec(m.d) || this.g.time < (p.misT || 0)) return;
    p.misT = this.g.time + 5.5; (p.missiles || (p.missiles = [])).push(this.g.time);
    this.g.cast({ t: 'mis', p: p.pid, o: m.o, d: m.d }, p);
  }
  missileHit(p) {
    const l = p.missiles; if (!l || this.phase !== 'fight') return;
    while (l.length && this.g.time - l[0] > 8) l.shift();
    if (l.length) { l.shift(); p.dmg += this.bossHurt(DMG.missile, p, HEAVY[2]); }
  }

  // ---------- o dragão ----------
  action(p, m) {
    const a = m.a; if (p !== this.dragon || this.phase !== 'fight' || !ATK.dur[a]) return;
    if (ATK.cd[a]) { if (this.cd[a] > 0.25) return; this.cd[a] = ATK.cd[a]; this.hits.push({ t: ATK[a].at, a }); }
    else if (a === 'land') this.hits.push({ t: 0, a });
    this.g.cast({ t: 'dact', a }, p);
  }
  aimAt(p, m) {
    if (p !== this.dragon || !vec(m.a) || Math.hypot(m.a[0] - p.x, m.a[2] - p.z) > ATK.breath.range) return;
    this.aim = m.a; this.g.cast({ t: 'daim', a: m.a }, p);
  }
  // golpe do dragão num combatente, com as proteções dele
  strike(q, dmg, name) {
    const g = this.g, before = q.alive, done = g.hurt(q, dmg, this.dragon, false, name); if (done <= 0) return 0;
    this.dragon.dmg += done; this.sum += done; if (before && !q.alive) this.killed = true; return done;
  }
  report() { if (this.sum > 0) this.g.send(this.dragon, { t: 'dhit', d: r1(this.sum), k: this.killed ? 1 : 0 }); this.sum = 0; this.killed = false; }
  push(q, dx, dz, dist) {
    if (!q.alive || q.mount != null || q.st !== GROUND) return;
    const l = Math.hypot(dx, dz) || 1, to = { x: q.x + (dx / l) * dist, z: q.z + (dz / l) * dist }; if (surfaceAt(to.x, to.z) <= 0) return; // ninguém é jogado no mar
    this.col.resolve(to, 0.4, surfaceAt(to.x, to.z), 1.8); q.x = to.x; q.z = to.z; q.y = surfaceAt(to.x, to.z); q.moved = Date.now(); q.budget = 8;
    this.g.send(q, { t: 'pos', p: [r1(q.x), r1(q.y), r1(q.z)], s: GROUND });
  }
  area(x, z, radius, dmg, name, knock = 0) {
    const d = this.dragon;
    for (const q of this.fighters()) {
      const dist = Math.hypot(q.x - x, q.z - z); if (dist >= radius) continue;
      if (q.mount != null ? q.y - d.y > 220 : q.y - surfaceAt(q.x, q.z) > 9) continue; // no ar não é atingido
      this.strike(q, dmg * DRAGON_K * (1 - (dist / radius) * 0.4), name);
      if (knock) this.push(q, q.x - x, q.z - z, knock * (1 - (dist / radius) * 0.6));
    }
    for (const w of [...this.g.walls.values()]) if (Math.hypot(w.x - x, w.z - z) < radius * 0.8) this.g.dropWall(w);
  }
  impact(a) {
    const d = this.dragon, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);
    if (a === 'bite') this.area(d.x + fx * ATK.bite.ahead, d.z + fz * ATK.bite.ahead, ATK.bite.r, ATK.bite.dmg, 'Mordida do dragão');
    else if (a === 'tail') this.area(d.x, d.z, ATK.tail.r * AREA_K.tail, ATK.tail.dmg, 'Cauda do dragão', ATK.tail.knock);
    else if (a === 'roar') this.area(d.x, d.z, ATK.roar.r * AREA_K.roar, ATK.roar.dmg, 'Rugido do dragão', ATK.roar.knock);
    else if (a === 'land') this.area(d.x, d.z, ATK.land.r * AREA_K.land, ATK.land.dmg, 'Pisão do dragão', ATK.land.knock);
  }
  breath(dt) {
    const d = this.dragon, on = !!(d.fl & F.crouch) && this.aim;
    this.heat = on && this.heat > 0 ? this.heat - dt : Math.min(ATK.breath.max, this.heat + dt * 1.4);
    if (!on || this.heat <= 0) { this.breathT = 0.2; return; }
    this.breathT -= dt; if (this.breathT > 0) return; this.breathT += ATK.breath.every;
    const ox = d.x - Math.sin(d.yaw) * 90, oy = d.y + 150, oz = d.z - Math.cos(d.yaw) * 90, [ax, ay, az] = this.aim;
    let vx = ax - ox, vy = ay - oy, vz = az - oz; const len = Math.hypot(vx, vy, vz) || 1; vx /= len; vy /= len; vz /= len;
    for (const q of this.fighters()) {
      const x = q.x - ox, y = q.y + 0.9 - oy, z = q.z - oz, along = x * vx + y * vy + z * vz, side = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along));
      if ((along > 0 && along < len + 12 && side < 6 + along * 0.06) || (Math.hypot(q.x - ax, q.z - az) < 35 && Math.abs(q.y - ay) < 20)) this.strike(q, ATK.breath.dmg * DRAGON_K, 'Sopro do dragão');
    }
    for (const w of [...this.g.walls.values()]) if (Math.hypot(w.x - ax, w.z - az) < 6) this.g.hurtWall(w, 90);
  }
  storm(p, m) {
    if (p !== this.dragon || this.phase !== 'fight' || this.cd.storm > 0.25 || !fin(m.x) || !fin(m.z)) return;
    this.cd.storm = STORM.cd;
    let x = m.x, z = m.z; if (surfaceAt(x, z) <= 0) { x = clamp(x, PLATFORM.x0 + 8, PLATFORM.x1 - 8); z = clamp(z, PLATFORM.z0 + 8, PLATFORM.z1 - 8); }
    const list = [];
    for (let i = 0; i < STORM.strikes; i++) { const a = Math.random() * 6.283, r = i ? Math.sqrt(Math.random()) * STORM.spread : 0; list.push([r1(x + Math.cos(a) * r), r1(z + Math.sin(a) * r), STORM.delay + i * 0.11]); }
    for (const [sx, sz, t] of list) this.pending.push({ x: sx, z: sz, t });
    this.g.cast({ t: 'storm', l: list });
  }
  castWave(p, m) {
    if (p !== this.dragon || this.phase !== 'fight' || this.cd.wave > 0.25 || !fin(m.yaw)) return;
    this.cd.wave = WAVE.cd;
    const dx = -Math.sin(m.yaw), dz = -Math.cos(m.yaw), x = p.x + dx * 60, z = p.z + dz * 60;
    this.wave = { t: -WAVE.delay, x, z, dx, dz, hit: new Set() };
    this.g.cast({ t: 'wave', x: r1(x), z: r1(z), yaw: m.yaw });
  }
  updateStorm(dt) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const s = this.pending[i]; s.t -= dt; if (s.t > 0) continue; this.pending.splice(i, 1);
      const y = Math.max(surfaceAt(s.x, s.z), 0);
      for (const q of this.fighters()) if (Math.hypot(q.x - s.x, q.z - s.z) < STORM.radius && Math.abs(q.y - y) < 40) this.strike(q, STORM.dmg, 'Tempestade do dragão');
      this.mounts.forEach((mt, k) => { if (mt.user == null && Math.hypot(mt.x - s.x, mt.z - s.z) < STORM.radius) this.mountHurt(k, STORM.dmg, this.dragon); });
    }
  }
  updateWave(dt) {
    const w = this.wave; if (!w) return; w.t += dt; if (w.t < 0) return;
    const front = w.t * WAVE.speed;
    const inside = (x, y, z) => { const rx = x - w.x, rz = z - w.z, along = rx * w.dx + rz * w.dz, side = Math.abs(rx * -w.dz + rz * w.dx); return along > 0 && along <= front && along > front - 24 && side < WAVE.half && y < WAR.DECK + 26; };
    for (const q of this.fighters()) if (!w.hit.has(q) && inside(q.x, q.y, q.z)) { w.hit.add(q); this.push(q, w.dx, w.dz, WAVE.push); this.strike(q, WAVE.dmg, 'Onda gigante'); }
    this.mounts.forEach((mt, k) => { if (mt.user == null && !w.hit.has(mt) && inside(mt.x, surfaceAt(mt.x, mt.z), mt.z)) { w.hit.add(mt); this.mountHurt(k, WAVE.dmg * 2, this.dragon); } });
    if (front > WAVE.range) this.wave = null;
  }

  // ---------- quadro a quadro ----------
  tick(dt) {
    const g = this.g; this.t += dt;
    if (this.phase === 'transform') { if (this.t >= CINE.transform) this.toOcean(); else this.check(); return; }
    if (this.phase === 'intro') { if (this.t >= CINE.freeze + CINE.intro) this.fight(); else this.check(); return; }
    if (this.phase === 'end') { if (this.t >= CINE.end) this.settle(); return; }
    this.elapsed += dt; this.sum = 0; this.killed = false;
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
    for (let i = this.hits.length - 1; i >= 0; i--) { const h = this.hits[i]; h.t -= dt; if (h.t <= 0) { this.hits.splice(i, 1); this.impact(h.a); } }
    this.updateStorm(dt); this.updateWave(dt);
    const d = this.dragon;
    if (d.alive) {
      this.breath(dt);
      this.stepT -= dt; if (this.stepT <= 0 && !(d.fl & F.air) && d.spd > 4) { this.stepT = ATK.step.every; this.area(d.x, d.z, ATK.step.r, ATK.step.dmg, 'Pisão do dragão'); }
    }
    this.mounts.forEach((mt, i) => {
      if (mt.down > 0) { mt.down -= dt; if (mt.down <= 0) { mt.hp = mt.max; g.cast({ t: 'mt', i, hp: mt.hp }); } }
      // o corpo do dragão é sólido: bater nele machuca o caça
      mt.bump -= dt;
      if (mt.kind === 'jet' && mt.user != null && mt.bump <= 0 && d.alive) { const p = g.byPid(mt.user); if (Math.hypot(p.x - d.x, p.z - d.z) < 62 && p.y > d.y && p.y < d.y + 185) { mt.bump = 0.9; this.mountHurt(i, 35, d); } }
    });
    this.regenT -= dt; const tell = this.regenT <= 0; if (tell) this.regenT = 0.5;
    for (const p of this.fighters()) {
      if (p.hp < 100 && g.time - p.lastHitT > 4) { p.hp = Math.min(100, p.hp + 6 * dt); if (tell) g.send(p, { t: 'hp', hp: r1(p.hp), v: p.vest, vd: Math.round(p.vestDur), d: 0, src: null, z: 0 }); }
      if (p.mount == null && p.y <= 2 && surfaceAt(p.x, p.z) <= 0) this.rescue(p);
    }
    this.report();
    if (Math.ceil(this.boss.hp) !== this.sentHp) { this.sentHp = Math.ceil(this.boss.hp); g.cast({ t: 'boss', hp: this.sentHp }); }
    this.check();
  }
  rescue(p) {
    const near = (R, pad) => ({ x: clamp(p.x, R.x0 + pad, R.x1 - pad), z: clamp(p.z, R.z0 + pad, R.z1 - pad) });
    const a = near(PLATFORM, 8), b = near(CARRIER, 6), q = Math.hypot(a.x - p.x, a.z - p.z) <= Math.hypot(b.x - p.x, b.z - p.z) ? a : b;
    this.col.resolve(q, 0.6, surfaceAt(q.x, q.z), 1.8); p.x = q.x; p.z = q.z; p.y = surfaceAt(q.x, q.z); p.st = GROUND; p.moved = Date.now(); p.budget = 8;
    this.g.send(p, { t: 'pos', p: [r1(p.x), r1(p.y), r1(p.z)], s: GROUND, sea: 1 });
    this.g.hurt(p, 10, null, false, 'o mar', true);
  }

  // tudo o que quem volta para a partida precisa saber
  state(p) {
    const d = this.dragon, stage = this.phase === 'end' ? 'fight' : this.phase;
    return {
      t: 'war', ph: 'sync', stage, dragon: d.pid, order: this.order, max: this.boss.max, hp: Math.ceil(this.boss.hp), left: Math.max(0, WAR.TIME - this.elapsed),
      dp: stage === 'transform' ? [r1(d.x), r1(d.y), r1(d.z), d.yaw] : [r1(d.x), r1(d.y), r1(d.z), d.yaw], me: [r1(p.x), r1(p.y), r1(p.z)],
      dead: this.order.filter((id) => !this.g.byPid(id).alive), mhp: this.mounts.map((mt, i) => [i, Math.round(mt.hp)]).filter(([i]) => this.mounts[i].hp < this.mounts[i].max && this.mounts[i].kind !== 'jeep'),
      users: this.mounts.map((mt, i) => [mt.user, i]).filter(([u]) => u != null),
      jeeps: this.mounts.map((mt, i) => (mt.kind === 'jeep' ? [i, r1(mt.x), r1(mt.z)] : null)).filter(Boolean),
    };
  }
}

// o segredo da costa: um sorteio por visita, só com mais alguém vivo para lutar
export function watchSecret(g, p) {
  if (g.war || g.over || p.st !== GROUND || !p.alive) return;
  const d = Math.hypot(p.x - SPOT.x, p.z - SPOT.z);
  if (d > SPOT.radius + 50) { p.armed = true; return; }
  if (d >= SPOT.radius || p.armed === false) return;
  p.armed = false;
  if (g.aliveCount() > 1 && Math.random() < g.chance) g.war = new DragonWar(g, p);
}
