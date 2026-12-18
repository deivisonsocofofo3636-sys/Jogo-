// Progressão: XP e nível, missões diárias, histórico de partidas e estatísticas (tudo salvo no aparelho).
import { SAVE, save } from './storage.js';
import { mulberry32 } from './util.js';

export const xpNeed = (lvl) => 120 + 60 * (lvl - 1);
export function levelInfo(xp = SAVE.xp) {
  let lvl = 1, rest = xp;
  while (rest >= xpNeed(lvl)) { rest -= xpNeed(lvl); lvl++; }
  return { lvl, cur: rest, need: xpNeed(lvl) };
}
const levelCoins = (from, to) => { let c = 0; for (let l = from; l < to; l++) c += 40 + 10 * l; return c; };

export const POOL = [
  { id: 'kills',   txt: (g) => `Elimine ${g} jogadores`,                 goals: [2, 3, 5],    reward: [70, 100, 150], gain: (r) => r.kills },
  { id: 'dmg',     txt: (g) => `Cause ${g} de dano`,                      goals: [300, 500, 800], reward: [60, 90, 140], gain: (r) => r.dmg },
  { id: 'time',    txt: (g) => `Sobreviva ${g} minutos no total`,         goals: [4, 7, 10],   reward: [60, 90, 130],  gain: (r) => r.time / 60 },
  { id: 'matches', txt: (g) => `Jogue ${g} partidas`,                     goals: [2, 3, 4],    reward: [50, 75, 100],  gain: () => 1 },
  { id: 'top5',    txt: () => 'Termine entre os 5 últimos vivos',         goals: [1],          reward: [110],          gain: (r) => (r.place <= 5 ? 1 : 0) },
  { id: 'win',     txt: () => 'Vença uma partida',                        goals: [1],          reward: [200],          gain: (r) => (r.win ? 1 : 0) },
  { id: 'nade',    txt: (g) => `Elimine ${g} com granada`,                goals: [1, 2],       reward: [110, 170],     gain: (r) => r.nades },
];

export const todayKey = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };

export function ensureMissions() {
  const day = todayKey();
  if (SAVE.missions && SAVE.missions.day === day && Array.isArray(SAVE.missions.list)) return SAVE.missions;
  let h = 7; for (const ch of day) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const r = mulberry32(h), pool = [...POOL];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const list = pool.slice(0, 3).map((d) => { const k = Math.floor(r() * d.goals.length); return { id: d.id, g: d.goals[k], reward: d.reward[k], prog: 0, claimed: false }; });
  SAVE.missions = { day, list }; save();
  return SAVE.missions;
}

// Chamado ao fim de cada partida. res: { win, place, total, kills, dmg, time, nades }
export function recordMatch(res) {
  const S = SAVE.stats; S.dmg = (S.dmg || 0) + Math.round(res.dmg); S.time = (S.time || 0) + Math.round(res.time); S.nades = (S.nades || 0) + res.nades; S.shots = (S.shots || 0) + (res.shots || 0); S.hits = (S.hits || 0) + (res.hits || 0); S.heads = (S.heads || 0) + (res.heads || 0); if (res.total >= 50) S.big = (S.big || 0) + 1;
  SAVE.history = [{ t: Date.now(), win: res.win, place: res.place, total: res.total, kills: res.kills, time: Math.round(res.time) }, ...(SAVE.history || [])].slice(0, 20);
  const f = res.total >= 50 ? 1.6 : res.total >= 25 ? 1.25 : 1;
  const xp = Math.round((20 + res.kills * 25 + (res.win ? 150 : res.place <= 3 ? 60 : res.place <= 5 ? 30 : 0) + Math.min(60, (res.time / 60) * 8)) * f);
  const out = addXp(xp);
  ensureMissions();
  for (const m of SAVE.missions.list) { if (m.claimed) continue; const d = POOL.find((p) => p.id === m.id); m.prog = Math.min(m.g, m.prog + d.gain(res)); }
  save();
  return { xp, lvl: out.lvl, up: out.up, lvlCoins: out.coins };
}

function addXp(n) {
  const before = levelInfo().lvl; SAVE.xp += n; const after = levelInfo().lvl, coins = levelCoins(before, after);
  SAVE.coins += coins; return { lvl: after, up: after > before, coins };
}

// Resgata a recompensa de uma missão concluída. Retorna null se não for possível.
export function claimMission(i) {
  const ms = ensureMissions(), m = ms.list[i];
  if (!m || m.claimed || m.prog < m.g) return null;
  m.claimed = true; SAVE.coins += m.reward; const out = addXp(40); save();
  return { coins: m.reward, xp: 40, up: out.up, lvl: out.lvl, lvlCoins: out.coins };
}
