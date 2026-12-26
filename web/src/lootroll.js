// Sorteio do loot (usado pelo jogo e pelo servidor online: não pode depender de Three.js).
import { AMMO } from './config.js';

const WLIST = { 0: ['viper', 'zumbido', 'pioneiro'], 1: ['aurora', 'trovao', 'corvo'], 2: ['falcao', 'ceifador'] };

export function rollItem(r, tier) {
  const x = r();
  if (x < 0.28) {
    const y = r() * (1 + tier), rar = y > 1.55 + (1 - tier) * 0.4 ? 2 : y > 0.85 ? 1 : 0, list = WLIST[rar];
    return { kind: 'weapon', id: list[Math.floor(r() * list.length)] };
  }
  if (x < 0.52) { const t = r(), type = t < 0.34 ? 'light' : t < 0.64 ? 'medium' : t < 0.86 ? 'shell' : 'heavy'; return { kind: 'ammo', type, n: AMMO[type].pack }; }
  if (x < 0.61) { const l = r() < 0.6 - tier * 0.2 ? 1 : r() < 0.7 ? 2 : 3; return { kind: 'vest', lvl: l }; }
  if (x < 0.69) { const l = r() < 0.6 - tier * 0.2 ? 1 : r() < 0.7 ? 2 : 3; return { kind: 'helmet', lvl: l }; }
  if (x < 0.77) return { kind: 'att', id: ['silencer', 'sight', 'mag'][Math.floor(r() * 3)] };
  const t = r();
  if (t < 0.4) return { kind: 'cons', id: 'bandage', n: 3 };
  if (t < 0.54) return { kind: 'cons', id: 'medkit', n: 1 };
  if (t < 0.70) return { kind: 'cons', id: 'grenade', n: 2 };
  if (t < 0.84) return { kind: 'cons', id: 'ice', n: 1 + (r() < 0.35 ? 1 : 0) };
  return { kind: 'cons', id: 'energy', n: 1 };
}
