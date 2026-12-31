// Mapa do servidor: relevo, paredes das construções e pontos de loot (exportados do próprio jogo).
import fs from 'node:fs';
import { Colliders } from '../../src/colliders.js';
import { arenaTerrain, arenaBoxes } from '../../src/war/layout.js';

// base aérea da Guerra do Dragão (a mesma planta que o jogo desenha)
let arena = null;
export function arenaColliders() {
  if (!arena) { arena = new Colliders(arenaTerrain); for (const b of arenaBoxes()) arena.addBox(b[0], b[1], b[2], b[3], b[4], b[5]); }
  return ownColliders(arena);
}
// cada partida tem os próprios colisores móveis (paredes de gelo); a grade fixa é reaproveitada
function ownColliders(base) { const c = Object.create(base); c.dyn = []; c.hitDyn = null; Object.defineProperty(c, 'stamp', { get: () => base.stamp, set: (v) => { base.stamp = v; } }); return c; }

export function loadWorld(path) {
  const d = JSON.parse(fs.readFileSync(path, 'utf8'));
  const i16 = (b) => { const u = Buffer.from(b, 'base64'); return new Int16Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); };
  const H = i16(d.h), B = i16(d.boxes), N = d.n, half = d.size / 2, cell = d.size / N, W = N + 1;
  const terrain = {
    getHeight(x, z) { // mesma interpolação da malha do jogo
      const gx = (x + half) / cell, gz = (z + half) / cell; if (gx < 0 || gz < 0 || gx >= N || gz >= N) return -9;
      const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j;
      const h00 = H[j * W + i] / 100, h10 = H[j * W + i + 1] / 100, h01 = H[(j + 1) * W + i] / 100, h11 = H[(j + 1) * W + i + 1] / 100;
      return fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
    },
  };
  const boxes = [];
  for (let i = 0; i < B.length; i += 6) boxes.push([B[i] / 20, B[i + 1] / 20, B[i + 2] / 20, B[i + 3] / 20, B[i + 4] / 20, B[i + 5] / 20]);
  const loot = d.loot.map(([x, z, bld, tier]) => ({ x, z, bld, tier }));
  // cada partida tem seu próprio conjunto de colisores (as paredes de gelo são por partida); a grade fixa é reaproveitada
  const base = new Colliders(terrain);
  for (const b of boxes) base.addBox(b[0], b[1], b[2], b[3], b[4], b[5]);
  const colliders = () => ownColliders(base);
  return { terrain, colliders, loot, height: (x, z) => terrain.getHeight(x, z) };
}
