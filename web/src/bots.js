// IA dos bots: pouso, busca de loot (entrando por portas), exploração, combate, cura e fuga da zona.
import { WEAPONS, AMMO, CONSUMABLES } from './config.js';
import { stepGround, stepAir, openChute, SPEED } from './movement.js';
import { shoot } from './combat.js';
import { tryPickup, useful, dropWeapon } from './loot.js';
import { angleDiff, clamp, TAU } from './util.js';

// o bot está na mesma construção do baú (não abre através da parede)
const sameHouse = (m, b, c) => { const h = m.world.indoor(b.pos.x, b.pos.z); return h && h.b === c.bld; };
const IDEAL = { pistol: 18, smg: 16, rifle: 30, shotgun: 7, sniper: 65, revolver: 22, dmr: 52, lmg: 30 };
const R = Math.random;

export class BotAI {
  constructor(bot, match, skill) {
    this.b = bot; this.m = match; this.skill = skill;
    this.mode = 'loot'; this.target = null; this.seenT = -99; this.react = 0; this.scanT = R(); this.wp = []; this.dest = null; this.destT = 0;
    this.lootItem = null; this.lootT = 40 + R() * 40; this.strafe = R() < 0.5 ? 1 : -1; this.strafeT = 1; this.burst = 0; this.burstPause = 0;
    this.avoid = null; this.avoidT = 0; this.stuckT = 0; this.lastP = { x: 0, z: 0, t: 0 }; this.landTarget = { x: 0, z: 0 }; this.jumpRange = 320 + R() * 120; this.blacklist = new Set();
    this.investigate = null; this.iceCd = 4 + R() * 6; this.holdT = 0; this.coolHeal = 0; this.yawGoal = bot.yaw; this.ally = false; this.crate = null; this.crateT = 3 + R() * 4; this.crateTO = 45;
  }

  // ---- queda / paraquedas ----
  air(dt) {
    const b = this.b, m = this.m;
    if (this.ally && m.player.alive && m.player.state !== 'plane') { const an = (b.id % 4) * 1.7 + 0.8; this.landTarget = { x: m.player.pos.x + Math.cos(an) * 9, z: m.player.pos.z + Math.sin(an) * 9 }; }
    const tx = this.landTarget.x - b.pos.x, tz = this.landTarget.z - b.pos.z, d = Math.hypot(tx, tz) || 1;
    const alt = b.pos.y - m.world.height(b.pos.x, b.pos.z);
    if (b.state === 'fall') { if (alt < 190 + R() * 0 || (d < 60 && alt < 320)) openChute(b); }
    const dive = d > 90 ? 1 : d > 30 ? 0.35 : 0;
    stepAir(m, b, tx / d, tz / d, dive, d < 30 ? 1 : 0, dt);
    if (b.speed > 1) b.yaw = Math.atan2(-b.vel.x, -b.vel.z);
    return b.pos.y - m.world.height(b.pos.x, b.pos.z);
  }

  hear(x, z, src, dist) {
    if (this.target && this.target.alive) return;
    if (this.mode === 'combat') return;
    if (R() < 0.75 && src) { this.investigate = { x, z, t: this.m.time }; this.react = 0.2; }
  }

  // ---- percepção ----
  scan() {
    const b = this.b, m = this.m, ey = b.eyeY; let best = null, bd = 1e9;
    const wd = b.wdef, range = wd ? Math.min(140, Math.max(60, wd.range * 0.55)) : 40;
    for (const a of m.actors) {
      if (a === b || !a.alive || a.state === 'plane' || a.state === 'fall' || a.team === b.team || a.isDummy) continue;
      const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z, d = Math.hypot(dx, dz); if (d > range) continue;
      const fov = Math.abs(angleDiff(b.yaw, Math.atan2(-dx, -dz)));
      if (d > 16 && fov > 1.25 && !(this.target === a)) continue;
      const ty = a.pos.y + 1.2, dy = ty - ey, L = Math.hypot(d, dy);
      const t = m.world.col.raycast(b.pos.x, ey, b.pos.z, dx / L, dy / L, dz / L, L);
      if (t < L - 0.8) continue;
      if (d < bd) { bd = d; best = a; }
    }
    if (best) { if (this.target !== best) { this.react = 0.35 + (1 - this.skill) * 0.7; } this.target = best; this.seenT = m.time; this.investigate = null; }
    else if (this.target && (!this.target.alive || m.time - this.seenT > 6)) this.target = null;
    return best;
  }

  // ---- navegação ----
  walk(dest, speed, dt) {
    const b = this.b, m = this.m, W = m.world;
    const dd = Math.hypot(dest.x - b.pos.x, dest.z - b.pos.z);
    if (dd < 0.4) { stepGround(m, b, 0, 0, dt, false); return true; }
    const to = W.nav(b.pos, dest), dx = to.x - b.pos.x, dz = to.z - b.pos.z, d = Math.hypot(dx, dz) || 0.01; // próximo passo: porta, quina ou o destino
    let h = Math.atan2(-dx, -dz);
    const rad = W.indoor(b.pos.x, b.pos.z) ? 0.3 : 0.45;
    const free = (ang, dist, y = b.pos.y, hg = 1.6) => { const x = b.pos.x - Math.sin(ang) * dist, z = b.pos.z - Math.cos(ang) * dist; return !W.col.blocked(x, z, rad, y, hg) && W.height(x, z) > -0.4; };
    const n1 = Math.min(1.7, d), n2 = Math.min(3.2, d);
    // muro ou cerca baixa na frente: pula em vez de desviar
    const jump = b.onGround && !free(h, Math.min(1, d)) && free(h, Math.min(1, d), b.pos.y + 0.95, 0.8);
    this.avoidT -= dt;
    if (this.avoidT > 0 && this.avoid !== null) h = this.avoid;
    else if (!jump && b.onGround && (!free(h, n1) || !free(h, n2))) {
      for (const o of [0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) { if (free(h + o, n1)) { this.avoid = h + o; this.avoidT = 0.5; h += o; break; } }
    } else this.avoid = null;
    const sp = Math.min(speed, dd * 3 + 1.5);
    b.yaw += angleDiff(b.yaw, h) * Math.min(1, dt * 8);
    stepGround(m, b, -Math.sin(h) * sp, -Math.cos(h) * sp, dt, jump);
    // detecção de travamento
    if (m.time - this.lastP.t > 1) {
      if (Math.hypot(b.pos.x - this.lastP.x, b.pos.z - this.lastP.z) < 0.5 && speed > 1) { this.stuckT++; this.avoid = h + (R() < 0.5 ? 1.57 : -1.57); this.avoidT = 1.2; if (this.stuckT > 2) { this.dest = null; this.wp.length = 0; if (this.lootItem) this.blacklist.add(this.lootItem); this.lootItem = null; this.stuckT = 0; } } else this.stuckT = 0;
      this.lastP = { x: b.pos.x, z: b.pos.z, t: m.time };
    }
    return false;
  }

  followWp(speed, dt) { // percorre waypoints (porta fora → porta dentro → item)
    while (this.wp.length) { const w = this.wp[0]; if (this.walk(w, speed, dt) || Math.hypot(w.x - this.b.pos.x, w.z - this.b.pos.z) < 0.9) this.wp.shift(); else return false; }
    return true;
  }

  // ---- decisões ----
  needs() {
    const b = this.b; if (!b.weapons[0] && !b.weapons[1]) return 3;
    const w = b.weapon; if (w && b.ammo[WEAPONS[w.id].ammo] + w.mag < 25) return 2; if (!b.vest) return 1; return 0;
  }

  pickLoot() {
    const b = this.b, m = this.m, list = m.loot.nearby(b.pos.x, b.pos.z, this.needs() >= 2 ? 170 : 90, []); let best = null, bs = -1e9;
    for (const it of list) {
      if (this.blacklist.has(it)) continue;
      if (this.ally && m.player.alive && Math.hypot(it.x - m.player.pos.x, it.z - m.player.pos.z) > 50) continue;
      if (it.kind === 'weapon') { const lo = Math.min(...b.weapons.map((w) => (w ? WEAPONS[w.id].rank : 0))); if (b.weapons[0] && b.weapons[1] && WEAPONS[it.id].rank <= lo) continue; }
      else if (!useful(b, it)) continue;
      let s = -it.d * 0.6;
      if (it.kind === 'weapon') s += b.weapons[0] || b.weapons[1] ? 20 + WEAPONS[it.id].rank * 4 : 120;
      else if (it.kind === 'att') s += 14;
      else if (it.kind === 'ammo') { const w = b.weapon; s += w && WEAPONS[w.id].ammo === it.type ? 55 : 8; }
      else if (it.kind === 'vest' || it.kind === 'helmet') s += 25 + it.lvl * 6; else if (it.id === 'grenade') s += 22; else if (it.id === 'ice') s += 18; else s += b.hp < 80 ? 25 : 10;
      if (s > bs) { bs = s; best = it; }
    }
    return best;
  }

  setLootPath(it) {
    this.lootItem = it; this.wp = [];
    this.wp.push({ x: it.x, z: it.z });
  }

  equipBest() {
    const b = this.b; let bi = b.cur, br = -1;
    b.weapons.forEach((w, i) => { if (!w) return; const d = WEAPONS[w.id], has = w.mag > 0 || b.ammo[d.ammo] > 0; const r = d.rank + (has ? 10 : 0); if (r > br) { br = r; bi = i; } });
    if (bi !== b.cur) b.switchTo(bi);
  }

  collect(dt) {
    const b = this.b, m = this.m;
    for (const it of m.loot.nearby(b.pos.x, b.pos.z, 1.5, [])) {
      if (it.kind === 'weapon' && b.weapons[0] && b.weapons[1]) { const lo = b.weapons[0] && WEAPONS[b.weapons[0].id].rank <= WEAPONS[b.weapons[1].id].rank ? 0 : 1; if (WEAPONS[it.id].rank > WEAPONS[b.weapons[lo].id].rank) { const old = b.swapWeapon(lo, it.id); m.loot.remove(it); dropWeapon(m.loot, old, b.pos.x + 1, b.pos.z + 1, b.pos.y); } continue; }
      if (it.kind !== 'weapon' && !useful(b, it)) continue;
      tryPickup(b, it, m.loot, true);
    }
    this.equipBest();
  }

  ground(dt) {
    const b = this.b, m = this.m;
    this.react -= dt; this.scanT -= dt; this.coolHeal -= dt;
    if (this.scanT <= 0) { this.scanT = 0.2 + R() * 0.15; this.scan(); }
    const outside = !m.zone.inside(b.pos.x, b.pos.z, m.zone.state === 'shrink' ? 25 : 8);
    const tgt = this.target && this.target.alive ? this.target : null;
    if (b.useT > 0) { stepGround(m, b, 0, 0, dt, false); return; } // curando
    const lowHp = b.hp < 55 && (b.items.bandage || b.items.medkit) && this.coolHeal <= 0;
    if (lowHp && (!tgt || Math.hypot(tgt.pos.x - b.pos.x, tgt.pos.z - b.pos.z) > 30 || b.hp < 28)) {
      this.coolHeal = 4; if (b.hp < 40 && b.items.medkit) b.startUse('medkit'); else if (b.items.bandage) b.startUse('bandage'); else if (b.items.medkit) b.startUse('medkit'); return;
    }
    if (b.energy < 22 && b.items.energy && this.coolHeal <= 0) { this.coolHeal = 3; b.startUse('energy'); return; }
    if (tgt && !(outside && m.zone.distOutside(b.pos.x, b.pos.z) > 30)) { this.combat(tgt, dt); return; }
    this.collect(dt);
    const P = m.player;
    if (this.ally && P.alive && !outside) { const d = Math.hypot(P.pos.x - b.pos.x, P.pos.z - b.pos.z); if (d > 38 || (P.state === 'vehicle' && d > 12)) { this.mode = 'roam'; this.lootItem = null; this.crate = null; this.walk({ x: P.pos.x, z: P.pos.z }, d > 70 ? SPEED.sprint : SPEED.run, dt); return; } }
    if (outside) { this.mode = 'zone'; this.roam(m.zone.to, SPEED.sprint * 0.95, dt, true); return; }
    if (this.investigate && m.time - this.investigate.t < 12) { const d = Math.hypot(this.investigate.x - b.pos.x, this.investigate.z - b.pos.z); if (d > 22) { this.mode = 'roam'; this.walk(this.investigate, SPEED.run, dt); return; } this.investigate = null; }
    if (this.crateStep(dt)) return;
    const need = this.needs();
    if ((need >= 2 || this.lootT > 0) && !(b.reloadT > 0)) {
      this.lootT -= dt; this.mode = 'loot';
      if (!this.lootItem || !this.lootItem.active) { this.lootItem = null; const it = this.pickLoot(); if (it) this.setLootPath(it); }
      if (this.lootItem) { this.followWp(SPEED.run, dt); if (!this.wp.length && this.lootItem && this.lootItem.active) { tryPickup(b, this.lootItem, m.loot, true); this.lootItem = null; } return; }
    }
    this.mode = 'roam'; this.roam(null, SPEED.run, dt, false);
  }

  // vai até um baú, cofre ou suprimento próximo e o abre (devolve true se está ocupado com isso)
  crateStep(dt) {
    const b = this.b, m = this.m, C = m.crates; if (!C) return false;
    this.crateT -= dt; let c = this.crate;
    if (c && (c.state === 'open' || c.state === 'falling' || (c.opener && c.opener !== b))) c = this.crate = null;
    if (!c) {
      if (this.crateT > 0) return false; this.crateT = 2.5 + R() * 2.5; if (R() < 0.3) return false;
      const P = m.player; let best = null, bd = 1e9;
      for (const k of C.list) {
        if (k.state !== 'closed' || k.opener || this.blacklist.has(k)) continue;
        const d = Math.hypot(k.x - b.pos.x, k.z - b.pos.z); if (d > (k.kind === 'drop' ? 230 : k.kind === 'vault' ? 100 : 45)) continue;
        if (this.ally && P.alive && Math.hypot(k.x - P.pos.x, k.z - P.pos.z) > 60) continue;
        if (!m.zone.inside(k.x, k.z, 20)) continue;
        if (d < bd) { bd = d; best = k; }
      }
      if (!best) return false;
      c = this.crate = best; this.crateTO = 50; this.wp = []; this.lootItem = null;
      this.wp.push({ x: c.x, z: c.z });
    }
    this.crateTO -= dt; if (this.crateTO <= 0) { this.blacklist.add(c); this.crate = null; return false; }
    const d = Math.hypot(c.x - b.pos.x, c.z - b.pos.z); this.mode = 'loot';
    if (d < 2.3 && (!c.bld || sameHouse(m, b, c))) { stepGround(m, b, 0, 0, dt, false); b.yaw += angleDiff(b.yaw, Math.atan2(-(c.x - b.pos.x), -(c.z - b.pos.z))) * Math.min(1, dt * 8); if (c.state === 'closed') C.startOpen(c, b); return true; }
    if (this.followWp(SPEED.run, dt)) this.walk({ x: c.x, z: c.z }, SPEED.run, dt);
    return true;
  }

  roam(force, speed, dt, hurry) {
    const b = this.b, m = this.m;
    if (force) this.dest = { x: force.x + (b.id % 7 - 3) * 6, z: force.z + ((b.id * 3) % 7 - 3) * 6 };
    this.destT -= dt;
    if (!this.dest || this.destT <= 0 || Math.hypot(this.dest.x - b.pos.x, this.dest.z - b.pos.z) < 3) {
      const z = m.zone.to.r > 0 ? m.zone.to : m.zone.cur; let x, zz;
      if (this.ally && m.player.alive) { const a2 = R() * TAU, d2 = 6 + R() * 22; this.dest = { x: m.player.pos.x + Math.cos(a2) * d2, z: m.player.pos.z + Math.sin(a2) * d2 }; this.destT = 8 + R() * 6; if (m.world.height(this.dest.x, this.dest.z) < 1) this.dest = { x: m.player.pos.x, z: m.player.pos.z }; this.walk(this.dest, speed, dt); return; }
      const pois = m.world.settlements.filter((s) => m.zone.inside(s.def.x, s.def.z, 30));
      if (pois.length && R() < 0.55) { const s = pois[Math.floor(R() * pois.length)].def, a = R() * TAU; x = s.x + Math.cos(a) * s.r * 0.4; zz = s.z + Math.sin(a) * s.r * 0.4; this.lootT = 12 + R() * 15; }
      else { const a = R() * TAU, d = R() * Math.min(z.r * 0.8, 120); x = z.x + Math.cos(a) * d; zz = z.z + Math.sin(a) * d; }
      if (m.world.height(x, zz) < 1) { x = z.x; zz = z.z; }
      this.dest = { x, z: zz }; this.destT = 25 + R() * 20;
    }
    this.walk(this.dest, hurry ? SPEED.sprint : speed, dt);
  }

  combat(t, dt) {
    const b = this.b, m = this.m, w = b.weapon, d = b.wdef;
    const dx = t.pos.x - b.pos.x, dz = t.pos.z - b.pos.z, dist = Math.hypot(dx, dz) || 1, ey = b.eyeY, ty = t.pos.y + (t.state === 'vehicle' ? 1.0 : 1.25), dy = ty - ey;
    // parede de gelo: sob ataque, ergue uma parede entre ele e o inimigo e se abriga (cura/recarrega) por alguns segundos
    this.iceCd -= dt;
    if (this.holdT > 0) {
      this.holdT -= dt; b.yaw += angleDiff(b.yaw, Math.atan2(-dx, -dz)) * Math.min(1, dt * 5);
      if (b.hp < 75 && this.coolHeal <= 0 && b.useT <= 0 && (b.items.bandage || b.items.medkit)) { this.coolHeal = 3; b.startUse(b.hp < 40 && b.items.medkit ? 'medkit' : b.items.bandage ? 'bandage' : 'medkit'); }
      if (w && d && w.mag < d.mag * 0.6 && b.ammo[d.ammo] > 0 && b.reloadT <= 0) b.startReload();
      return;
    }
    if (b.items.ice > 0 && this.iceCd <= 0 && m.ice && b.hp < 90 && m.time - b.lastHitT < 1.5 && dist > 7 && dist < 70 && R() < dt * 3 && !m.ice.tryBuild(b, Math.atan2(-dx, -dz))) { this.iceCd = 9 + R() * 8; this.holdT = 2.2 + R() * 2; return; }
    this.mode = 'combat'; this.strafeT -= dt;
    if (!w || (w.mag <= 0 && b.ammo[d.ammo] <= 0)) { // sem arma/munição: foge
      b.yaw += angleDiff(b.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 6); this.walk({ x: b.pos.x - dx / dist * 30, z: b.pos.z - dz / dist * 30 }, SPEED.sprint, dt); this.equipBest(); return;
    }
    const want = Math.atan2(-dx, -dz), turn = (3.5 + this.skill * 5) * dt; const diff = angleDiff(b.yaw, want);
    b.yaw += Math.abs(diff) < turn ? diff : Math.sign(diff) * turn; b.pitch = Math.atan2(dy, dist);
    if (this.strafeT <= 0) { this.strafe = -this.strafe; this.strafeT = 0.7 + R() * 1.6; }
    const ideal = IDEAL[d.snd] || 25; let fwd = dist > ideal + 6 ? 1 : dist < ideal - 6 ? -1 : 0;
    if (b.reloadT > 0 && dist < 25) fwd = -1;
    const sp = d.snd === 'sniper' ? 0 : SPEED.run * 0.8, side = d.snd === 'sniper' ? 0 : this.strafe;
    const fxs = -Math.sin(b.yaw), fzs = -Math.cos(b.yaw), rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw);
    b.crouch = d.snd === 'sniper' || (dist > 45 && this.skill > 0.7 && R() < 0.01) ? true : b.crouch && dist > 35;
    stepGround(m, b, (fxs * fwd + rx * side * 0.8) * sp, (fzs * fwd + rz * side * 0.8) * sp, dt, R() < 0.002);
    if (w.mag < d.mag * 0.25 && b.ammo[d.ammo] > 0 && dist > 25) b.startReload();
    this.burstPause -= dt;
    if (this.react > 0 || this.burstPause > 0 || Math.abs(diff) > 0.14 || dist > d.range * 0.85) return;
    // linha de visão final
    const L = Math.hypot(dist, dy), tt = m.world.col.raycast(b.pos.x, ey, b.pos.z, dx / L, dy / L, dz / L, L); if (tt < L - 0.8) return;
    if (this.tryNade(t, dx, dz, dist)) return;
    const err = (0.010 + dist * 0.00045) * (1.7 - this.skill);
    let ex = dx / L + (R() - 0.5) * 2 * err, ey2 = dy / L + (R() - 0.5) * 2 * err, ez = dz / L + (R() - 0.5) * 2 * err; const l2 = Math.hypot(ex, ey2, ez);
    if (shoot(m, b, b.pos.x, ey, b.pos.z, ex / l2, ey2 / l2, ez / l2, 0.6)) {
      this.burst++; if (d.auto ? this.burst > 3 + R() * 6 : this.burst > 0) { this.burst = 0; this.burstPause = d.auto ? 0.25 + R() * 0.5 : 0.1 + (1 - this.skill) * 0.5 + d.rof * 0.2; }
    }
  }

  tryNade(t, dx, dz, dist) {
    const b = this.b; if (!b.items.grenade || b.nadeCd > 0 || dist < 13 || dist > 42 || R() > 0.08) return false;
    const th = 0.6, v = Math.sqrt(17 * dist / Math.sin(2 * th)) * (0.95 + R() * 0.1), ya = Math.atan2(dx, dz) + (R() - 0.5) * 0.1, hx = Math.sin(ya), hz = Math.cos(ya);
    this.m.grenades.throwFrom(b, b.pos.x, b.eyeY, b.pos.z, hx * Math.cos(th), Math.sin(th), hz * Math.cos(th), v);
    b.items.grenade--; b.nadeCd = 6 + R() * 6; return true;
  }

  update(dt) { const b = this.b; if (b.state === 'ground') this.ground(dt); }
}
export { clamp, AMMO, CONSUMABLES };

// Zumbi: persegue o jogador sem parar e ataca corpo a corpo.
export class ZombieAI extends BotAI {
  constructor(bot, match, wave) {
    super(bot, match, 0.5);
    const run = wave >= 3 && R() < 0.15 + Math.min(0.4, wave * 0.04);
    this.spd = (run ? 5.3 : 2.2 + R() * 0.9) + Math.min(0.8, wave * 0.06); this.dmg = Math.min(20, Math.round(6 + wave * 0.8)); this.cd = 0.6; this.run = run; this.acc = 0;
  }
  hear() {}
  scan() { return null; }
  update(dt) {
    const b = this.b, m = this.m, P = m.player; if (b.state !== 'ground') return;
    this.cd -= dt;
    for (const o of m.bots) { if (o === b || !o.alive || !o.isZombie) continue; const dx = b.pos.x - o.pos.x, dz = b.pos.z - o.pos.z, d = Math.hypot(dx, dz); if (d < 0.85 && d > 0.001) { b.pos.x += (dx / d) * (0.85 - d) * Math.min(1, dt * 5); b.pos.z += (dz / d) * (0.85 - d) * Math.min(1, dt * 5); } }
    if (!P.alive) { stepGround(m, b, 0, 0, dt, false); return; }
    const dx = P.pos.x - b.pos.x, dz = P.pos.z - b.pos.z, d = Math.hypot(dx, dz);
    if (d < 1.75 && Math.abs(P.pos.y - b.pos.y) < 2.2) {
      b.yaw += angleDiff(b.yaw, Math.atan2(-dx, -dz)) * Math.min(1, dt * 10); stepGround(m, b, 0, 0, dt, false);
      if (this.cd <= 0) { this.cd = 1.1; b.recoil = 1; P.hurt(m, this.dmg, b, false, 'Zumbi'); }
    } else this.walk({ x: P.pos.x, z: P.pos.z }, this.spd, dt);
  }
}
