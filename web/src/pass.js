// Passe de Temporada: 50 níveis, trilha grátis e premium, XP vindo de partidas e missões. Cada recompensa é resgatada uma única vez.
import { SAVE, save } from './storage.js';
import { PASS_LEVELS, PASS_PREMIUM_COST, PASS_LEVEL_COST, passNeed, SEASON_START, SEASON_DAYS, SEASON_NAMES, passRewards } from './passdata.js';
import { giveRewards, spend, bal, sendMail } from './economy.js';

export const cumXp = (lvl) => { let s = 0; for (let l = 1; l <= lvl; l++) s += passNeed(l); return s; };
export const seasonIdx = (t = Date.now()) => Math.max(0, Math.floor((t - SEASON_START) / (SEASON_DAYS * 864e5)));
export const seasonName = (i = seasonIdx()) => SEASON_NAMES[i % SEASON_NAMES.length];
export const seasonLeft = () => SEASON_START + (seasonIdx() + 1) * SEASON_DAYS * 864e5 - Date.now();
export const passLevelOf = (xp) => { let l = 0; while (l < PASS_LEVELS && xp >= cumXp(l + 1)) l++; return l; };

// Nova temporada: o passe recomeça; prêmios já liberados e não resgatados chegam pelo correio.
export function ensurePass() {
  const idx = seasonIdx(), P = SAVE.pass;
  if (P.season === idx) return P;
  const lv = passLevelOf(P.xp || 0), rw = [];
  for (let l = 1; l <= lv; l++) {
    if (!P.free.includes(l)) rw.push(...passRewards(l, 'free'));
    if (P.premium && !P.prem.includes(l)) rw.push(...passRewards(l, 'prem'));
  }
  SAVE.pass = { season: idx, xp: 0, premium: false, free: [], prem: [] };
  if (rw.length) sendMail('pass-s' + P.season, 'Passe da temporada anterior', 'Estas recompensas do passe anterior não tinham sido resgatadas.', rw);
  save(); return SAVE.pass;
}
export function passInfo() {
  const P = ensurePass(), lvl = passLevelOf(P.xp), max = lvl >= PASS_LEVELS;
  return { lvl, max, xp: P.xp, premium: !!P.premium, cur: max ? 1 : P.xp - cumXp(lvl), need: max ? 1 : passNeed(lvl + 1), season: seasonName(), left: seasonLeft() };
}
export function addPassXp(n) {
  const P = ensurePass(); n = Math.floor(n); if (!(n > 0)) return { up: false, lvl: passLevelOf(P.xp) };
  const b = passLevelOf(P.xp); P.xp = Math.min(cumXp(PASS_LEVELS), P.xp + n); save();
  const l = passLevelOf(P.xp); return { up: l > b, lvl: l };
}
export const passState = (lvl, track) => { const P = ensurePass(), got = (track === 'prem' ? P.prem : P.free).includes(lvl), reached = lvl <= passLevelOf(P.xp); return { got, reached, locked: track === 'prem' && !P.premium, can: reached && !got && (track === 'free' || !!P.premium) }; };
export function claimLevel(lvl, track) {
  const s = passState(lvl, track);
  if (lvl < 1 || lvl > PASS_LEVELS || (track !== 'free' && track !== 'prem')) return { ok: false, err: 'Nível inválido.' };
  if (s.got) return { ok: false, err: 'Recompensa já resgatada.' };
  if (!s.reached) return { ok: false, err: 'Nível ainda não alcançado.' };
  if (s.locked) return { ok: false, err: 'Compre o Passe Premium para resgatar.' };
  (track === 'prem' ? SAVE.pass.prem : SAVE.pass.free).push(lvl); save(); // marca antes de entregar
  return { ok: true, res: giveRewards(passRewards(lvl, track)) };
}
export function claimableCount() { const lv = passInfo().lvl; let n = 0; for (let l = 1; l <= lv; l++) for (const t of ['free', 'prem']) if (passState(l, t).can) n++; return n; }
export function claimAllPass() { const lv = passInfo().lvl, res = []; for (let l = 1; l <= lv; l++) for (const t of ['free', 'prem']) if (passState(l, t).can) { const r = claimLevel(l, t); if (r.ok) res.push(...r.res); } return res; }
export function buyPremium() {
  const P = ensurePass(); if (P.premium) return { ok: false, err: 'Você já tem o Passe Premium.' };
  if (bal('d') < PASS_PREMIUM_COST) return { ok: false, err: `Faltam ${PASS_PREMIUM_COST - bal('d')} diamantes.`, short: true };
  if (!spend('d', PASS_PREMIUM_COST)) return { ok: false, err: 'Saldo insuficiente.', short: true };
  P.premium = true; save(); return { ok: true };
}
export function buyLevels(n = 1) {
  const P = ensurePass(), lv = passLevelOf(P.xp); n = Math.min(Math.max(1, n | 0), PASS_LEVELS - lv);
  if (lv >= PASS_LEVELS) return { ok: false, err: 'Você já está no nível máximo.' };
  const cost = n * PASS_LEVEL_COST;
  if (bal('d') < cost) return { ok: false, err: `Faltam ${cost - bal('d')} diamantes.`, short: true };
  if (!spend('d', cost)) return { ok: false, err: 'Saldo insuficiente.', short: true };
  P.xp = cumXp(lv + n); save(); return { ok: true, lvl: lv + n, cost };
}
