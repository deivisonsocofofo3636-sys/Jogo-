// Nível do jogador (XP). Subir de nível dá ouro; a cada 5 níveis também dá diamantes.
import { SAVE } from './storage.js';

export const xpNeed = (lvl) => 120 + 60 * (lvl - 1);
export function levelInfo(xp = SAVE.xp) {
  let lvl = 1, rest = xp;
  while (rest >= xpNeed(lvl)) { rest -= xpNeed(lvl); lvl++; }
  return { lvl, cur: rest, need: xpNeed(lvl) };
}
export const levelCoins = (from, to) => { let c = 0; for (let l = from; l < to; l++) c += 40 + 10 * l; return c; };
export const levelGems = (from, to) => { let g = 0; for (let l = from + 1; l <= to; l++) if (l % 5 === 0) g += 10; return g; };

// Soma XP e entrega as recompensas de nível (ouro + diamantes). Não grava: quem chama chama save().
export function addXp(n) {
  const before = levelInfo().lvl; SAVE.xp += n; const after = levelInfo().lvl, coins = levelCoins(before, after), gems = levelGems(before, after);
  SAVE.coins += coins; SAVE.gems = (SAVE.gems || 0) + gems;
  return { lvl: after, up: after > before, coins, gems, from: before };
}
