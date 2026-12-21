// Eventos temporários: ficha do evento, desafios, trilha de recompensas, loja de troca e ofertas limitadas.
import { SAVE, save } from './storage.js';
import { EVENTS, EVENT_EPOCH, EVENT_DAYS } from './eventdata.js';
import { giveRewards, giveReward, spend, bal, ownsKey, sendMail, grant } from './economy.js';

const DAY = 864e5;
export const periodIdx = (t = Date.now()) => Math.max(0, Math.floor((t - EVENT_EPOCH) / (EVENT_DAYS * DAY)));
export function current(t = Date.now()) { const idx = periodIdx(t), ev = EVENTS[idx % EVENTS.length]; return { ev, idx, key: ev.id + '-' + idx, left: EVENT_EPOCH + (idx + 1) * EVENT_DAYS * DAY - t }; }
export const tokName = () => current().ev.tok;

// Ao trocar de evento, o progresso zera; fichas que sobraram viram ouro (5 por ficha) pelo correio.
export function ensureEvent() {
  const c = current(), E = SAVE.ev;
  if (E.key === c.key) return c;
  if (E.key && E.tok > 0) sendMail('evtok-' + E.key, 'Evento encerrado', `Suas ${E.tok} fichas sobrando foram trocadas por ouro.`, [{ t: 'gold', n: E.tok * 5 }]);
  SAVE.ev = { key: c.key, tok: 0, earned: 0, claimed: [], ch: [], prog: {}, bought: {}, offers: {} }; save(); return c;
}
export function addTok(n) { ensureEvent(); n = Math.floor(n); if (!(n > 0)) return 0; SAVE.ev.tok += n; SAVE.ev.earned = (SAVE.ev.earned || 0) + n; save(); return n; }

// Desafios
export function challenges() { const c = ensureEvent(), E = SAVE.ev; return c.ev.challenges.map((ch) => { const p = Math.min(ch.goal, Math.floor(E.prog[ch.id] || 0)); return { ...ch, prog: p, done: p >= ch.goal, claimed: E.ch.includes(ch.id) }; }); }
export function claimChallenge(id) {
  const c = ensureEvent(), ch = c.ev.challenges.find((x) => x.id === id); if (!ch) return { ok: false, err: 'Desafio inválido.' };
  if (SAVE.ev.ch.includes(id)) return { ok: false, err: 'Recompensa já resgatada.' };
  if ((SAVE.ev.prog[id] || 0) < ch.goal) return { ok: false, err: 'Desafio ainda não concluído.' };
  SAVE.ev.ch.push(id); save(); return { ok: true, res: giveRewards(ch.r) };
}
// Trilha de recompensas por fichas acumuladas
export function track() { const c = ensureEvent(), E = SAVE.ev; return c.ev.track.map((t, i) => ({ ...t, i, reached: (E.earned || 0) >= t.at, claimed: E.claimed.includes(i) })); }
export function claimTrack(i) {
  const c = ensureEvent(), t = c.ev.track[i]; if (!t) return { ok: false, err: 'Recompensa inválida.' };
  if (SAVE.ev.claimed.includes(i)) return { ok: false, err: 'Recompensa já resgatada.' };
  if ((SAVE.ev.earned || 0) < t.at) return { ok: false, err: `Junte ${t.at} ${c.ev.tok} no total.` };
  SAVE.ev.claimed.push(i); save(); return { ok: true, res: giveRewards(t.r) };
}
// Loja de troca (fichas)
export function shopList() { const c = ensureEvent(), E = SAVE.ev; return c.ev.shop.map((s) => { const n = E.bought[s.id] || 0, owned = s.k ? ownsKey(s.k) : false; return { ...s, n, owned, soldOut: s.limit ? n >= s.limit : owned, afford: E.tok >= s.cost }; }); }
export function buyShop(id) {
  const c = ensureEvent(), s = c.ev.shop.find((x) => x.id === id); if (!s) return { ok: false, err: 'Item inválido.' };
  const E = SAVE.ev, n = E.bought[id] || 0;
  if (s.k && ownsKey(s.k)) return { ok: false, err: 'Você já tem este item.' };
  if (s.limit && n >= s.limit) return { ok: false, err: 'Limite de trocas atingido.' };
  if (E.tok < s.cost) return { ok: false, err: `Faltam ${s.cost - E.tok} ${c.ev.tok}.`, short: true };
  E.tok -= s.cost; E.bought[id] = n + 1; save();
  return { ok: true, res: s.k ? [giveReward({ t: 'item', k: s.k })] : giveRewards(s.r) };
}
// Ofertas limitadas (diamantes), compra única por evento
export function offers() { const c = ensureEvent(); return c.ev.offers.map((o) => { const bought = !!SAVE.ev.offers[o.id], all = !!o.items && o.items.every(ownsKey); return { ...o, bought, all, locked: bought || all, afford: bal(o.price.cur) >= o.price.n, left: c.left }; }); }
export function buyOffer(id) {
  const c = ensureEvent(), o = c.ev.offers.find((x) => x.id === id); if (!o) return { ok: false, err: 'Oferta inválida.' };
  if (SAVE.ev.offers[id]) return { ok: false, err: 'Você já comprou esta oferta.' };
  if (o.items && o.items.every(ownsKey)) return { ok: false, err: 'Você já tem todos os itens.' };
  if (bal(o.price.cur) < o.price.n) return { ok: false, err: `Faltam ${o.price.n - bal(o.price.cur)} diamantes.`, short: true };
  if (!spend(o.price.cur, o.price.n)) return { ok: false, err: 'Saldo insuficiente.', short: true };
  SAVE.ev.offers[id] = 1; save();
  return { ok: true, o, res: o.items ? giveRewards(o.items.map((k) => ({ t: 'item', k }))) : giveRewards(o.r) };
}
export function claimableCount() { ensureEvent(); return challenges().filter((c) => c.done && !c.claimed).length + track().filter((t) => t.reached && !t.claimed).length; }
// Progresso de uma partida nos desafios do evento. Retorna as fichas ganhas.
export function onMatchEvent(res) {
  const c = ensureEvent(), E = SAVE.ev, add = { matches: 1, kills: res.kills || 0, wins: res.win ? 1 : 0, dmg: Math.round(res.dmg || 0) };
  for (const ch of c.ev.challenges) { if (E.ch.includes(ch.id)) continue; E.prog[ch.id] = Math.min(ch.goal, (E.prog[ch.id] || 0) + (add[ch.stat] || 0)); }
  const tok = 3 + Math.min(res.kills || 0, 5) + (res.win ? 10 : 0) + ((res.mode || 'br') === 'br' && res.place <= 5 ? 2 : 0);
  addTok(tok); save(); return { tok, name: c.ev.tok };
}
