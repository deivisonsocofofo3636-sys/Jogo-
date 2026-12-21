// Missões semanais (renovam toda segunda-feira) e especiais (metas de longo prazo, resgate único).
import { SAVE, save } from './storage.js';
import { mulberry32 } from './util.js';
import { giveRewards, weekKey } from './economy.js';
import { levelInfo } from './levels.js';

const g = (n) => ({ t: 'gold', n }), d = (n) => ({ t: 'gem', n }), px = (n) => ({ t: 'pxp', n });
export const WPOOL = [
  { id: 'w_matches', txt: (n) => `Jogue ${n} partidas`, goals: [8, 12], rw: [[g(600), px(150)], [g(900), px(220)]], gain: () => 1 },
  { id: 'w_kills', txt: (n) => `Elimine ${n} jogadores`, goals: [15, 25], rw: [[g(600), px(150)], [g(900), d(5), px(220)]], gain: (r) => r.kills },
  { id: 'w_wins', txt: (n) => (n === 1 ? 'Vença uma partida' : `Vença ${n} partidas`), goals: [1, 2], rw: [[g(700), d(5), px(200)], [g(1200), d(10), px(300)]], gain: (r) => (r.win ? 1 : 0) },
  { id: 'w_dmg', txt: (n) => `Cause ${n} de dano`, goals: [3000, 5000], rw: [[g(600), px(150)], [g(900), px(220)]], gain: (r) => r.dmg },
  { id: 'w_time', txt: (n) => `Sobreviva ${n} minutos no total`, goals: [30, 50], rw: [[g(500), px(150)], [g(800), px(220)]], gain: (r) => r.time / 60 },
  { id: 'w_top5', txt: (n) => `Termine ${n} partidas entre os 5 últimos vivos`, goals: [3, 5], rw: [[g(600), px(150)], [g(900), d(5), px(220)]], gain: (r) => ((r.mode || 'br') === 'br' && r.place <= 5 ? 1 : 0) },
  { id: 'w_nade', txt: (n) => `Elimine ${n} jogadores com granada`, goals: [3, 5], rw: [[g(600), px(150)], [g(900), px(220)]], gain: (r) => r.nades },
];
const hash = (s) => { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
export function ensureWeekly() {
  const key = weekKey(); if (SAVE.weekly && SAVE.weekly.key === key && Array.isArray(SAVE.weekly.list)) return SAVE.weekly;
  const r = mulberry32(hash('w' + key)), pool = [...WPOOL];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const list = pool.slice(0, 4).map((q) => { const k = Math.floor(r() * q.goals.length); return { id: q.id, g: q.goals[k], rw: q.rw[k], prog: 0, claimed: false }; });
  SAVE.weekly = { key, list }; save(); return SAVE.weekly;
}
export const weeklyText = (m) => WPOOL.find((q) => q.id === m.id).txt(m.g);
export function weeklyProgress(res) { const W = ensureWeekly(); for (const m of W.list) { if (m.claimed) continue; const q = WPOOL.find((x) => x.id === m.id); m.prog = Math.min(m.g, m.prog + (q ? q.gain(res) : 0)); } save(); }
export function claimWeekly(i) {
  const W = ensureWeekly(), m = W.list[i]; if (!m) return { ok: false, err: 'Missão inválida.' };
  if (m.claimed) return { ok: false, err: 'Recompensa já resgatada.' };
  if (m.prog < m.g) return { ok: false, err: 'Missão ainda não concluída.' };
  m.claimed = true; save(); return { ok: true, res: giveRewards(m.rw) };
}

// Especiais: o progresso vem das estatísticas salvas, então contam também o que você já jogou
const ST = () => SAVE.stats;
export const SPECIAL = [
  { id: 'sp_kills', txt: 'Some 50 abates', prog: () => [ST().kills, 50], rw: [g(500), d(10)] },
  { id: 'sp_matches', txt: 'Jogue 25 partidas', prog: () => [ST().matches, 25], rw: [g(600), px(200)] },
  { id: 'sp_wins', txt: 'Vença 3 partidas', prog: () => [ST().wins, 3], rw: [d(15)] },
  { id: 'sp_heads', txt: 'Acerte 25 tiros na cabeça', prog: () => [ST().heads, 25], rw: [d(10)] },
  { id: 'sp_chests', txt: 'Abra 10 baús escondidos', prog: () => [ST().chests, 10], rw: [g(400)] },
  { id: 'sp_dmg', txt: 'Cause 10.000 de dano no total', prog: () => [ST().dmg, 10000], rw: [g(800)] },
  { id: 'sp_zwave', txt: 'Chegue à onda 7 no modo Zumbi', prog: () => [ST().bestWave, 7], rw: [d(15)] },
  { id: 'sp_squad', txt: 'Jogue 5 partidas de Squad 4x4', prog: () => [(ST().modes || {}).squad || 0, 5], rw: [g(500), px(150)] },
  { id: 'sp_time', txt: 'Sobreviva 1 hora no total', prog: () => [ST().time, 3600], rw: [d(10), g(300)] },
  { id: 'sp_lvl', txt: 'Chegue ao nível 10', prog: () => [levelInfo().lvl, 10], rw: [d(20)] },
];
export function specialList() { return SPECIAL.map((s) => { const [c, goal] = s.prog(), p = Math.min(goal, Math.floor(c || 0)); return { ...s, cur: p, goal, done: p >= goal, claimed: !!SAVE.special[s.id] }; }); }
export function claimSpecial(id) {
  const s = SPECIAL.find((x) => x.id === id); if (!s) return { ok: false, err: 'Missão inválida.' };
  if (SAVE.special[id]) return { ok: false, err: 'Recompensa já resgatada.' };
  const [c, goal] = s.prog(); if (c < goal) return { ok: false, err: 'Missão ainda não concluída.' };
  SAVE.special[id] = Date.now(); save(); return { ok: true, res: giveRewards(s.rw) };
}
export const readyWeekly = () => ensureWeekly().list.filter((m) => m.prog >= m.g && !m.claimed).length;
export const readySpecial = () => specialList().filter((s) => s.done && !s.claimed).length;
