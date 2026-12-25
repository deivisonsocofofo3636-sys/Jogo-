// Liga tudo no fim da partida: passe, evento, missões semanais, maestria do personagem e bônus de vitória.
// (não importa progress.js: o progress.js é quem chama onMatch)
import { SAVE, save } from './storage.js';
import { hooks, initEconomy, earn, addMastery, dayKey, masteryLv } from './economy.js';
import { ensurePass, addPassXp, cumXp } from './pass.js';
import { PASS_LEVELS } from './passdata.js';
import { ensureEvent, addTok, onMatchEvent, tokName } from './events.js';
import { ensureWeekly, weeklyProgress } from './quests.js';
import { CHARACTERS } from './config.js';

export function initMeta() {
  hooks.pxp = addPassXp; hooks.tok = addTok; hooks.tokName = tokName;
  hooks.adm = () => { const P = ensurePass(); P.premium = true; P.xp = cumXp(PASS_LEVELS); ensureEvent(); SAVE.ev.tok = Math.max(SAVE.ev.tok || 0, 99999); };
  initEconomy(); ensurePass(); ensureEvent(); ensureWeekly();
}

// res = resultado da partida; xp = XP de nível que a partida deu. Retorna o resumo para a tela de resultado.
export function onMatch(res, xp) {
  initMeta();
  const out = {};
  const px = addPassXp(Math.round(xp * 0.8) + (res.win ? 100 : 0)); out.pxp = Math.round(xp * 0.8) + (res.win ? 100 : 0); out.passUp = px.up; out.passLvl = px.lvl;
  const ev = onMatchEvent(res); out.tok = ev.tok; out.tokName = ev.name;
  weeklyProgress(res);
  if (res.win) {
    out.winGold = 200; earn('g', 200);
    const today = dayKey(); if (SAVE.firstWin !== today) { SAVE.firstWin = today; earn('d', 5); out.winGems = 5; }
  }
  const ci = SAVE.char, m = addMastery(ci, Math.max(10, Math.round(xp * 0.5)));
  out.mastery = { name: (CHARACTERS[ci] || {}).name, xp: Math.max(10, Math.round(xp * 0.5)), lvl: m.lvl, up: m.up };
  save(); return out;
}
