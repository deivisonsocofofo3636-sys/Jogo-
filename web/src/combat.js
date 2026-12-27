// Combate: disparo hitscan com espalhamento, dano por distância, headshot, recarga e ruído.
import * as THREE from 'three';
import { WEAPONS } from './config.js';
import { Audio } from './audio.js';
import { rayCyl } from './util.js';

const NOISE = { pistol: 70, smg: 90, rifle: 130, shotgun: 120, sniper: 170, revolver: 110, dmr: 150, lmg: 140 };
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _mz = new THREE.Vector3(), _end = new THREE.Vector3();

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const px = ox - cx, py = oy - cy, pz = oz - cz, b = px * dx + py * dy + pz * dz, c = px * px + py * py + pz * pz - r * r, disc = b * b - c;
  if (disc < 0) return Infinity; const t = -b - Math.sqrt(disc); return t >= 0 ? t : (-b + Math.sqrt(disc) >= 0 ? 0 : Infinity);
}

// Testa o raio contra os atores; retorna { t, actor, head } do mais próximo
export function rayActors(match, shooter, ox, oy, oz, dx, dy, dz, max) {
  let best = { t: max, actor: null, head: false };
  for (const a of match.actors) {
    if (!a.alive || a === shooter || a.state === 'plane') continue;
    if (shooter && a.team === shooter.team) continue; // sem fogo amigo: o tiro atravessa aliados
    const ay = a.state === 'fall' ? a.pos.y - 0.3 : a.pos.y;
    const hh = a.state === 'fall' ? 0.6 : a.height, headY = a.state === 'fall' ? ay + 0.5 : ay + a.headY;
    const tb = rayCyl(ox, oy, oz, dx, dy, dz, a.pos.x, a.pos.z, 0.34, ay, ay + hh - 0.22);
    const th = raySphere(ox, oy, oz, dx, dy, dz, a.pos.x, headY, a.pos.z, 0.2);
    if (th < best.t) best = { t: th, actor: a, head: true }; else if (tb < best.t) best = { t: tb, actor: a, head: false };
  }
  return best;
}

export function noise(match, x, z, radius, src) {
  if (src && src.ab && src.ab.quiet) radius *= src.ab.quiet;
  for (const b of match.bots) if (b.alive && b !== src && b.state === 'ground' && !b.isZombie && !(src && b.team === src.team)) { const d = Math.hypot(b.pos.x - x, b.pos.z - z); if (d < radius) b.ai.hear(x, z, src, d); }
}

// dir normalizada; origem = olho (ou câmera para o jogador). skip = metros iniciais ignorados.
export function shoot(match, a, ox, oy, oz, dirx, diry, dirz, aimMul = 1) {
  const w = a.weapon, d = a.wdef; if (!w || !d) return false;
  if (a.reloadT > 0 || a.fireCd > 0 || a.useT > 0) return false;
  if (w.mag <= 0) { if (a.isPlayer) { Audio.play('click'); } a.startReload(); return false; }
  const att = w.att || {}, silent = !!att.silencer;
  if (!(match.mode.infAmmo && a.isPlayer)) w.mag--; a.fireCd = d.rof; if (a.isPlayer) a.shots++;
  // espalhamento: parado/agachado melhora, correndo piora
  let spread = d.spread * aimMul; if (att.sight) spread *= 0.78; if (a.prone) spread *= 0.5; else if (a.crouch) spread *= 0.65; if (a.speed > 5.5) spread *= 1.6; else if (a.speed > 0.5) spread *= 1.2; if (!a.onGround) spread *= 2.5; if (a.ab && a.ab.spread) spread *= a.ab.spread;
  a.char.muzzleWorld(_mz); if (a.state !== 'ground') _mz.set(a.pos.x, a.eyeY, a.pos.z);
  let hitMsg = null; const ends = match.onShot && a.isPlayer ? [] : null;
  for (let p = 0; p < d.pellets; p++) {
    _d.set(dirx + (Math.random() - 0.5) * 2 * spread, diry + (Math.random() - 0.5) * 2 * spread, dirz + (Math.random() - 0.5) * 2 * spread).normalize();
    // ajuda de mira (jogador, toque): puxa levemente para o inimigo mais próximo do centro
    if (a.isPlayer && match.aimAssist) match.assistDir(a, ox, oy, oz, _d);
    const tw = match.world.col.raycast(ox, oy, oz, _d.x, _d.y, _d.z, d.range), wall = match.world.col.hitDyn && match.world.col.hitDyn.wall;
    const h = rayActors(match, a, ox, oy, oz, _d.x, _d.y, _d.z, Math.min(tw, d.range));
    const bh = match.boss ? match.boss.rayHit(ox, oy, oz, _d.x, _d.y, _d.z, h.actor ? h.t : Math.min(tw, d.range)) : null;
    const t = bh ? bh.t : h.actor ? h.t : tw;
    _end.set(ox + _d.x * t, oy + _d.y * t, oz + _d.z * t); if (ends && ends.length < 4) ends.push([+_end.x.toFixed(1), +_end.y.toFixed(1), +_end.z.toFixed(1)]);
    if (p < 3 || d.pellets === 1) match.fx.tracer(_mz, _end);
    if (bh) {
      const fall = d.pellets > 1 ? Math.max(0.15, 1 - t / d.range) : 1 - 0.3 * Math.min(1, t / d.range), weak = bh.mul > 1;
      match.fx.impact(_end.x, _end.y, _end.z, -_d.x * 0.5, 0.5, -_d.z * 0.5, weak ? 'metal' : 'dirt');
      const done = match.boss.damage(d.dmg * fall * bh.mul, a);
      if (done) hitMsg = hitMsg ? { head: hitMsg.head || weak, kill: hitMsg.kill || !match.boss.alive, dmg: hitMsg.dmg + done } : { head: weak, kill: !match.boss.alive, dmg: done };
    } else if (h.actor) {
      const fall = d.pellets > 1 ? Math.max(0.15, 1 - t / d.range) : 1 - 0.3 * Math.min(1, t / d.range);
      const dmg = d.dmg * fall * (h.head ? 2.0 : 1) * (silent ? 0.92 : 1);
      match.fx.impact(_end.x, _end.y, _end.z, -_d.x, 0.3, -_d.z, 'blood');
      const done = h.actor.hurt(match, dmg, a, h.head, d.name);
      a.dmgDealt += done; hitMsg = hitMsg ? { head: hitMsg.head || h.head, kill: hitMsg.kill || !h.actor.alive, dmg: hitMsg.dmg + done } : { head: h.head, kill: !h.actor.alive, dmg: done };
    } else if (wall && t >= tw - 1e-4) { // a parede de gelo absorve o tiro
      match.ice.hurt(wall, d.dmg * (silent ? 0.92 : 1), _end);
    } else if (t < d.range - 0.5) {
      const ty = match.world.height(_end.x, _end.z), onGround = Math.abs(_end.y - ty) < 0.8;
      match.fx.impact(_end.x, _end.y, _end.z, -_d.x * 0.5, 0.8, -_d.z * 0.5, onGround ? 'dirt' : 'metal');
    }
  }
  if (ends) match.onShot(w, ends, ox, oy, oz);
  if (!silent) match.fx.muzzle(_mz, d.pellets > 1 || d.rank >= 4);
  if (match.camera && _mz.distanceToSquared(match.camera.position) < 900) { const l = Math.hypot(dirx, dirz) || 1; match.fx.casing(_mz.x - dirx * 0.45, _mz.y - diry * 0.45 + 0.03, _mz.z - dirz * 0.45, -dirz / l, dirx / l); }
  if (a.isPlayer) {
    Audio.play(d.snd, silent ? 0.3 : 1); match.recoilKick(d); if (hitMsg) { a.hits++; if (hitMsg.head) a.heads++; match.hitMarker(hitMsg); }
  } else {
    const dist = Math.hypot(a.pos.x - match.player.pos.x, a.pos.z - match.player.pos.z); Audio.playAt(d.snd, silent ? dist * 3 : dist);
  }
  noise(match, a.pos.x, a.pos.z, (NOISE[d.snd] || 100) * (silent ? 0.3 : 1), a);
  a.recoil = 1;
  if (w.mag <= 0 && a.ammo[d.ammo] > 0) a.startReload();
  return true;
}

export function updateWeaponTimers(a, dt) {
  if (a.fireCd > 0) a.fireCd -= dt;
  if (a.nadeCd > 0) a.nadeCd -= dt; if (a.iceCd > 0) a.iceCd -= dt;
  if (a.recoil > 0) a.recoil = Math.max(0, a.recoil - dt * 9);
  if (a.swapT > 0) a.swapT = Math.max(0, a.swapT - dt); if (a.throwT > 0) a.throwT = Math.max(0, a.throwT - dt); if (a.buildT > 0) a.buildT = Math.max(0, a.buildT - dt); if (a.landT > 0) a.landT = Math.max(0, a.landT - dt); a.jumpT += dt;
  if (a.reloadT > 0) { a.reloadT -= dt; if (a.reloadT <= 0) { a.reloadT = 0; a.finishReload(); } }
  if (a.useT > 0) { a.useT -= dt; if (a.useT <= 0) { a.finishUse(); if (a.isPlayer) Audio.play('heal'); } }
}
export { WEAPONS };
