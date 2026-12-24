// Movimento compartilhado por jogador e bots: terra (colisão, rampas, pulo) e ar (queda livre / paraquedas).
import { clamp, lerp } from './util.js';
import { Audio } from './audio.js';

export const SPEED = { walk: 4.2, run: 5.8, sprint: 8.2, crouch: 2.3, prone: 1.2 };

// wx,wz = velocidade desejada (m/s) no plano. jump = pedir pulo.
export function stepGround(match, a, wx, wz, dt, jump) {
  const W = match.world, T = W.terrain;
  const k = Math.min(1, (a.onGround ? 12 : 2.5) * dt);
  a.vel.x += (wx - a.vel.x) * k; a.vel.z += (wz - a.vel.z) * k;
  const ox = a.pos.x, oz = a.pos.z; let nx = ox + a.vel.x * dt, nz = oz + a.vel.z * dt;
  const hOld = T.getHeight(ox, oz), hNew = T.getHeight(nx, nz), dist = Math.hypot(nx - ox, nz - oz);
  if (dist > 1e-4) {
    const slope = (hNew - hOld) / dist;
    if (a.onGround && (slope > 1.25 || (hNew < -0.45 && hNew < hOld))) { // íngreme demais ou água funda: tenta deslizar em um eixo
      const hx = T.getHeight(nx, oz), hz = T.getHeight(ox, nz), okx = (hx - hOld) / Math.max(1e-3, Math.abs(nx - ox)) < 1.25 && hx > -0.45, okz = (hz - hOld) / Math.max(1e-3, Math.abs(nz - oz)) < 1.25 && hz > -0.45;
      nx = okx ? nx : ox; nz = okz ? nz : oz; if (!okx) a.vel.x = 0; if (!okz) a.vel.z = 0;
    }
  }
  a.pos.x = nx; a.pos.z = nz;
  const p = { x: nx, z: nz }; W.col.resolve(p, 0.4, a.pos.y, a.height); a.pos.x = p.x; a.pos.z = p.z;
  const lim = 1030; // borda do mundo
  const rr = Math.hypot(a.pos.x, a.pos.z); if (rr > lim) { a.pos.x *= lim / rr; a.pos.z *= lim / rr; }
  const g = T.getHeight(a.pos.x, a.pos.z);
  if (a.onGround) {
    if (jump && a.energy > 4) { a.vy = 6.4; a.onGround = false; a.energy -= 4; a.jumpT = 0; if (a.isPlayer) Audio.play('jump'); }
    else if (g < a.pos.y - 0.7) { a.onGround = false; a.vy = 0; a.jumpT = 1; }
    else a.pos.y = g >= a.pos.y ? g : Math.max(g, a.pos.y - 14 * dt);
  }
  if (!a.onGround) {
    a.vy -= 20 * dt; a.pos.y += a.vy * dt;
    if (a.pos.y <= g) {
      if (a.vy < -13) a.hurt(match, (-a.vy - 13) * 7, null, false, 'queda', true);
      a.landT = 0.32; a.landV = Math.min(1, -a.vy / 14); a.pos.y = g; a.vy = 0; a.onGround = true; if (a.isPlayer) Audio.play('land', 0.5);
    }
  }
  a.speed = Math.hypot(a.vel.x, a.vel.z);
}

// Queda livre e paraquedas. dirx,dirz = direção desejada (unitária ou menor), dive = 0..1 (mergulho), brake = 0..1
export function stepAir(match, a, dirx, dirz, dive, brake, dt) {
  const W = match.world;
  if (a.state === 'fall') {
    const vyT = -(26 + 24 * dive - 10 * brake), hs = 9 + 24 * dive - 4 * brake;
    a.vel.y += (vyT - a.vel.y) * Math.min(1, dt * 1.6);
    a.vel.x += (dirx * hs - a.vel.x) * Math.min(1, dt * 1.4); a.vel.z += (dirz * hs - a.vel.z) * Math.min(1, dt * 1.4);
  } else { // chute
    a.vel.y += (-6.5 - a.vel.y) * Math.min(1, dt * 3);
    const hs = 9.5 + 5 * dive;
    a.vel.x += (dirx * hs - a.vel.x) * Math.min(1, dt * 1.8); a.vel.z += (dirz * hs - a.vel.z) * Math.min(1, dt * 1.8);
  }
  a.pos.x += a.vel.x * dt; a.pos.y += a.vel.y * dt; a.pos.z += a.vel.z * dt;
  const rr = Math.hypot(a.pos.x, a.pos.z); if (rr > 1100) { a.pos.x *= 1100 / rr; a.pos.z *= 1100 / rr; }
  // não atravessa telhado nem parede caindo: desliza para fora da construção
  const hit = W.indoor(a.pos.x, a.pos.z);
  if (hit && a.pos.y < hit.b.roofY + 0.6) {
    const b = hit.b, l = a.pos.x - b.x0, r = b.x1 - a.pos.x, t = a.pos.z - b.z0, d = b.z1 - a.pos.z, m = Math.min(l, r, t, d);
    if (m === l) a.pos.x = b.x0 - 0.5; else if (m === r) a.pos.x = b.x1 + 0.5; else if (m === t) a.pos.z = b.z0 - 0.5; else a.pos.z = b.z1 + 0.5;
  }
  a.speed = Math.hypot(a.vel.x, a.vel.z);
  return a.pos.y - W.height(a.pos.x, a.pos.z); // altura sobre o solo
}

export function openChute(a) { if (a.state === 'fall') { a.state = 'chute'; a.chuteK = 0; a.chute.visible = true; return true; } return false; }

// pouso: devolve false se caiu na água funda (e reposiciona)
export function land(match, a) {
  const W = match.world; a.state = 'ground'; a.onGround = true; a.vy = 0; a.chute.visible = false; a.vel.set(0, 0, 0); a.char.root.rotation.x = 0;
  if (W.height(a.pos.x, a.pos.z) < -0.4) { const [x, z] = W.nearestLand(a.pos.x, a.pos.z); a.pos.x = x; a.pos.z = z; }
  const hit = W.indoor(a.pos.x, a.pos.z); if (hit) { a.pos.x = hit.b.door.out.x; a.pos.z = hit.b.door.out.z; }
  const p = { x: a.pos.x, z: a.pos.z }; W.col.resolve(p, 0.4, W.height(p.x, p.z), 1.8); a.pos.x = p.x; a.pos.z = p.z;
  a.pos.y = W.height(a.pos.x, a.pos.z); a.fireCd = 0.4;
  if (a.isPlayer) Audio.play('land');
}
export { clamp };
