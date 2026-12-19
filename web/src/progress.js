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
  { id: 'top5',    txt: () => 'Termine entre os 5 últimos vivos',         goals: [1],          reward: [110],          gain: (r) => ((r.mode || 'br') === 'br' && r.place <= 5 ? 1 : 0) },
  { id: 'win',     txt: () => 'Vença uma partida',                        goals: [1],          reward: [200],          gain: (r) => (r.win ? 1 : 0) },
  { id: 'nade',    txt: (g) => `Elimine ${g} com granada`,                goals: [1, 2],       reward: [110, 170],     gain: (r) => r.nades },
  { id: 'squad',   txt: () => 'Jogue uma partida de Squad 4x4',           goals: [1],          reward: [90],           gain: (r) => (r.mode === 'squad' ? 1 : 0) },
  { id: 'zwave',   txt: (g) => `Chegue à onda ${g} no modo Zumbi`,        goals: [3, 5],       reward: [90, 160],      gain: (r) => (r.mode === 'zombie' ? 1 : 0) * 0, wave: true },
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
  const md = res.mode || 'br'; S.modes = S.modes || {}; S.modes[md] = (S.modes[md] || 0) + 1; if (md === 'zombie') { S.bestWave = Math.max(S.bestWave || 0, res.wave || 0); S.zkills = (S.zkills || 0) + res.kills; }
  SAVE.history = [{ t: Date.now(), mode: res.mode || 'br', wave: res.wave || 0, win: res.win, place: res.place, total: res.total, kills: res.kills, time: Math.round(res.time) }, ...(SAVE.history || [])].slice(0, 20);
  const f = res.total >= 50 ? 1.6 : res.total >= 25 ? 1.25 : 1;
  const xp = res.xpOverride != null ? res.xpOverride : Math.round((20 + res.kills * 25 + (res.win ? 150 : res.place <= 3 ? 60 : res.place <= 5 ? 30 : 0) + Math.min(60, (res.time / 60) * 8)) * f);
  const out = addXp(xp);
  ensureMissions();
  for (const m of SAVE.missions.list) { if (m.claimed) continue; const d = POOL.find((p) => p.id === m.id); m.prog = d.wave ? Math.min(m.g, Math.max(m.prog, res.wave || 0)) : Math.min(m.g, m.prog + d.gain(res)); }
  save();
  const rank = submitScore(res), ach = checkAch(res);
  return { xp, lvl: out.lvl, up: out.up, lvlCoins: out.coins, rank, ach };
}

export function addXp(n) {
  const before = levelInfo().lvl; SAVE.xp += n; const after = levelInfo().lvl, coins = levelCoins(before, after);
  SAVE.coins += coins; return { lvl: after, up: after > before, coins };
}

// ---- conquistas ----
const ST = () => SAVE.stats;
export const ACH = [
  { id: 'first', name: 'Primeiro Sangue',   desc: 'Elimine 1 jogador',                               reward: 30,  prog: () => [ST().kills, 1] },
  { id: 'k25',   name: 'Caçador',           desc: 'Some 25 abates',                                  reward: 80,  prog: () => [ST().kills, 25] },
  { id: 'k100',  name: 'Lenda da Ilha',     desc: 'Some 100 abates',                                 reward: 220, prog: () => [ST().kills, 100] },
  { id: 'win1',  name: 'Último de Pé',      desc: 'Vença uma partida',                               reward: 120, prog: () => [ST().wins, 1] },
  { id: 'win5',  name: 'Campeão',           desc: 'Vença 5 partidas',                                reward: 300, prog: () => [ST().wins, 5] },
  { id: 'sharp', name: 'Mira Afiada',       desc: 'Termine uma partida com 50%+ de precisão (mín. 20 tiros)', reward: 100, test: (r) => r && r.shots >= 20 && r.hits / r.shots >= 0.5 },
  { id: 'head10', name: 'Cabeça Fria',      desc: 'Acerte 10 tiros na cabeça',                       reward: 90,  prog: () => [ST().heads, 10] },
  { id: 'nade',  name: 'Chef de Granadas',  desc: 'Elimine alguém com granada',                      reward: 80,  prog: () => [ST().nades, 1] },
  { id: 'surv',  name: 'Sobrevivente',      desc: 'Sobreviva 10 minutos em uma partida',             reward: 100, test: (r) => r && r.time >= 600 },
  { id: 'squad', name: 'Irmandade',         desc: 'Vença uma partida de Squad 4x4',                  reward: 150, test: (r) => r && r.mode === 'squad' && r.win },
  { id: 'zw5',   name: 'Noite Longa',       desc: 'Chegue à onda 5 no modo Zumbi',                   reward: 150, prog: () => [ST().bestWave, 5] },
  { id: 'zw10',  name: 'Apocalipse',        desc: 'Chegue à onda 10 no modo Zumbi',                  reward: 300, prog: () => [ST().bestWave, 10] },
  { id: 'z100',  name: 'Exterminador',      desc: 'Elimine 100 zumbis',                              reward: 200, prog: () => [ST().zkills, 100] },
  { id: 'chest', name: 'Caçador de Baús',   desc: 'Abra 5 baús escondidos',                          reward: 80,  prog: () => [ST().chests, 5] },
  { id: 'vault', name: 'Arrombador',        desc: 'Abra um cofre da cidade',                         reward: 120, prog: () => [ST().vaults, 1] },
  { id: 'drop',  name: 'Entrega Especial',  desc: 'Abra um suprimento aéreo',                        reward: 120, prog: () => [ST().drops, 1] },
  { id: 'emote', name: 'Showman',           desc: 'Use um emote',                                    reward: 40,  prog: () => [ST().emotes, 1] },
  { id: 'modes', name: 'Explorador',        desc: 'Jogue os 5 modos de jogo',                        reward: 150, prog: () => [Object.keys(ST().modes || {}).filter((k) => ST().modes[k] > 0).length, 5] },
  { id: 'lvl5',  name: 'Veterano',          desc: 'Chegue ao nível 5',                               reward: 150, prog: () => [levelInfo().lvl, 5] },
];
export const achDone = (a) => !!(SAVE.ach && SAVE.ach[a.id]);
// Libera as conquistas cujo critério foi atingido. res = resultado da partida (para critérios por partida). Retorna as novas.
export function checkAch(res) {
  SAVE.ach = SAVE.ach || {}; const out = [];
  for (const a of ACH) {
    if (SAVE.ach[a.id]) continue;
    const ok = a.test ? a.test(res) : (() => { const [c, g] = a.prog(); return c >= g; })();
    if (ok) { SAVE.ach[a.id] = Date.now(); SAVE.coins += a.reward; out.push(a); }
  }
  if (out.length) save();
  return out;
}

// ---- ranking local (top 10 por modo, salvo no aparelho) ----
export function scoreOf(res) {
  if (res.mode === 'zombie') return (res.wave || 0) * 500 + res.kills * 40;
  const placeS = res.win ? 1000 : Math.round(((res.total - res.place) / Math.max(1, res.total - 1)) * 500);
  const f = res.total >= 50 ? 1.7 : res.total >= 25 ? 1.3 : 1;
  return Math.round((res.kills * 100 + Math.round(res.dmg * 0.4) + placeS + Math.min(300, res.time / 2)) * f);
}
export function submitScore(res) {
  const key = res.mode || 'br'; if (!SAVE.board) SAVE.board = {}; const b = SAVE.board[key] || (SAVE.board[key] = []);
  const e = { t: Date.now(), name: SAVE.name, score: scoreOf(res), kills: res.kills, place: res.place, total: res.total, wave: res.wave || 0, win: !!res.win, time: Math.round(res.time) };
  b.push(e); b.sort((x, y) => y.score - x.score); b.length = Math.min(b.length, 10); save();
  const i = b.indexOf(e); return { pos: i >= 0 ? i + 1 : 0, score: e.score };
}

// Resgata a recompensa de uma missão concluída. Retorna null se não for possível.
export function claimMission(i) {
  const ms = ensureMissions(), m = ms.list[i];
  if (!m || m.claimed || m.prog < m.g) return null;
  m.claimed = true; SAVE.coins += m.reward; const out = addXp(40); save();
  return { coins: m.reward, xp: 40, up: out.up, lvl: out.lvl, lvlCoins: out.coins };
}
