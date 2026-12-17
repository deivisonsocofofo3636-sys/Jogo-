// Ícones dos itens (atlas 4x4 gerado na Higgsfield). Armas sem ícone próprio usam o da sua classe (revólver = pistola etc.).
import { ART } from './arte.js';

const CELL = { // [coluna, linha] no atlas
  pistol: [0, 0], smg: [1, 0], rifle: [2, 0], shotgun: [3, 0], sniper: [0, 1], bandage: [1, 1], medkit: [2, 1], energy: [3, 1],
  helmet1: [0, 2], vest1: [1, 2], pack1: [2, 2], ammoA: [3, 2], helmet2: [0, 3], vest2: [1, 3], pack2: [2, 3], ammoB: [3, 3],
};
const WEAPON = { viper: 'pistol', pioneiro: 'pistol', zumbido: 'smg', aurora: 'rifle', ceifador: 'rifle', trovao: 'shotgun', falcao: 'sniper', corvo: 'sniper' };
const AMMO = { light: 'ammoA', shell: 'ammoA', medium: 'ammoB', heavy: 'ammoB' };

// it: { kind: 'weapon'|'ammo'|'vest'|'helmet'|'cons', id | type | lvl }
export function iconKey(it) {
  if (!it) return null;
  if (it.kind === 'weapon') return WEAPON[it.id] || null;
  if (it.kind === 'ammo') return AMMO[it.type] || null;
  if (it.kind === 'vest') return it.lvl >= 2 ? 'vest2' : 'vest1';
  if (it.kind === 'helmet') return it.lvl >= 2 ? 'helmet2' : 'helmet1';
  if (it.kind === 'cons') return CELL[it.id] ? it.id : null; // granada não tem ícone
  return null;
}
export const cellOf = (key) => CELL[key] || null;
export function setIconVars(el, key) { const c = CELL[key]; if (c) { el.style.setProperty('--ix', c[0]); el.style.setProperty('--iy', c[1]); } }
export function icoHTML(key, ring = 'transparent', cls = '') { const c = CELL[key]; return c ? `<span class="ico ${cls}" style="--ix:${c[0]};--iy:${c[1]};--ring:${ring}"></span>` : ''; }
export function setupIcons() { document.documentElement.style.setProperty('--icons', `url(${ART.icones})`); }
