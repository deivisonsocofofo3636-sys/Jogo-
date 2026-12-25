// Economia: Ouro e Diamantes, compra, inventário, equipar, recompensas, correio, login diário, códigos, kits e maestria.
// Regras: nunca gasta sem saldo; todo resgate é marcado ANTES de entregar o prêmio (não dá para repetir); item repetido vira ouro.
import { SAVE, save } from './storage.js';
import { CATS, parseKey, info, BUNDLES, FREE_ITEMS, dupGold, getCfg } from './catalog.js';
import { ABILITIES, MASTERY, EMOTE_SLOTS, CHARACTERS } from './config.js';
import { addXp, levelInfo, xpNeed } from './levels.js';

export const hooks = { pxp: null, tok: null, tokName: () => 'Fichas', adm: null }; // preenchidos por meta.js (passe e eventos)

// ---------- datas ----------
const p2 = (n) => String(n).padStart(2, '0');
export const dayKey = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
export const weekKey = (t = Date.now()) => { const d = new Date(t); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(d.getTime()); }; // segunda-feira da semana
export const msToNextDay = (t = Date.now()) => { const d = new Date(t); d.setHours(24, 0, 0, 0); return d.getTime() - t; };
export const msToNextWeek = (t = Date.now()) => { const d = new Date(t); d.setDate(d.getDate() + (8 - (d.getDay() || 7))); d.setHours(0, 0, 0, 0); return d.getTime() - t; };
export function fmtLeft(ms) { ms = Math.max(0, ms); const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4); return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}min` : `${Math.max(1, m)}min`; }

// ---------- moedas ----------
export const CUR = { g: { name: 'Ouro', ico: 'coin' }, d: { name: 'Diamantes', ico: 'gem' } };
export const bal = (cur) => Math.max(0, Math.floor(cur === 'd' ? SAVE.gems : SAVE.coins) || 0);
export const canAfford = (p) => !!p && bal(p.cur) >= p.n;
export function earn(cur, n) { n = Math.floor(n); if (!(n > 0)) return 0; if (cur === 'd') SAVE.gems = bal('d') + n; else SAVE.coins = bal('g') + n; save(); return n; }
export function spend(cur, n) { n = Math.floor(n); if (!(n >= 0) || bal(cur) < n) return false; if (cur === 'd') SAVE.gems = bal('d') - n; else SAVE.coins = bal('g') - n; save(); return true; }

// ---------- inventário ----------
export const owns = (cat, id) => !!CATS[cat] && SAVE[CATS[cat].own].includes(id);
export const ownsKey = (k) => { const { cat, id } = parseKey(k); return owns(cat, id); };
export function isEquipped(cat, id) { return cat === 'emote' ? SAVE.emoteSlots.includes(id) : SAVE[CATS[cat].eq] === id; }
export function equip(cat, id) { if (!owns(cat, id)) return false; if (cat === 'emote') return equipEmote(id); SAVE[CATS[cat].eq] = id; save(); return true; }
export function unequip(cat) { if (cat === 'char' || cat === 'emote') return false; SAVE[CATS[cat].eq] = 0; save(); return true; }
export function equipEmote(id, slot) {
  if (!owns('emote', id)) return false; const S = SAVE.emoteSlots; if (S.includes(id)) return true;
  if (slot != null && slot >= 0 && slot < S.length) S[slot] = id; else if (S.length < EMOTE_SLOTS) S.push(id); else S[S.length - 1] = id;
  save(); return true;
}
export function unequipEmote(id) { const S = SAVE.emoteSlots, i = S.indexOf(id); if (i < 0 || S.length <= 1) return false; S.splice(i, 1); save(); return true; }

// Entrega um item. Se já for seu, vira ouro. Retorna { key, cat, id, dup, gold }.
export function grant(k) {
  const { cat, id } = parseKey(k), c = CATS[cat]; if (!c || !getCfg(cat, id)) return null;
  const list = SAVE[c.own];
  if (list.includes(id)) { const g = dupGold(k); SAVE.coins = bal('g') + g; save(); return { key: k, cat, id, dup: true, gold: g }; }
  list.push(id);
  if (cat === 'emote' && SAVE.emoteSlots.length < EMOTE_SLOTS) SAVE.emoteSlots.push(id);
  save(); return { key: k, cat, id, dup: false };
}

// Compra na loja. Roupas, paraquedas, skins de arma e mochilas já saem equipadas; personagens e emotes não trocam sozinhos.
export function buy(cat, id) {
  const i = info(cat, id); if (!i) return { ok: false, err: 'Item inválido.' };
  if (owns(cat, id)) return { ok: false, err: 'Você já tem este item.' };
  if (i.src !== 'shop') return { ok: false, err: 'Este item não está à venda. ' + i.how };
  if (!canAfford(i.price)) return { ok: false, err: `Faltam ${i.price.n - bal(i.price.cur)} ${i.price.cur === 'd' ? 'diamantes' : 'de ouro'}.`, short: true, cur: i.price.cur };
  if (!spend(i.price.cur, i.price.n)) return { ok: false, err: 'Saldo insuficiente.', short: true, cur: i.price.cur };
  const g = grant(i.key);
  if (['outfit', 'chute', 'wskin', 'pack'].includes(cat)) equip(cat, id);
  return { ok: true, item: i, grant: g };
}

// ---------- recompensas ----------
// r: {t:'gold'|'gem'|'item'|'tok'|'xp'|'pxp', n, k}
export function giveReward(r) {
  switch (r.t) {
    case 'gold': earn('g', r.n); return { ...r };
    case 'gem': earn('d', r.n); return { ...r };
    case 'item': { const g = grant(r.k); return g ? { ...r, dup: g.dup, gold: g.gold } : { ...r, dup: true, gold: 0 }; }
    case 'tok': if (hooks.tok) hooks.tok(r.n); return { ...r };
    case 'xp': { const o = addXp(r.n); save(); return { ...r, up: o.up, lvl: o.lvl }; }
    case 'pxp': if (hooks.pxp) hooks.pxp(r.n); return { ...r };
  }
  return { ...r };
}
export const giveRewards = (list) => (list || []).map(giveReward);
// Texto/ícone de uma recompensa para a interface
export function describe(r) {
  const n = (r.n || 0).toLocaleString('pt-BR');
  switch (r.t) {
    case 'gold': return { ico: 'coin', title: '+' + n, sub: 'Ouro', rar: 'common' };
    case 'gem': return { ico: 'gem', title: '+' + n, sub: 'Diamantes', rar: 'epic' };
    case 'tok': return { ico: 'token', title: '+' + n, sub: hooks.tokName(), rar: 'rare' };
    case 'xp': return { ico: 'bolt', title: '+' + n + ' XP', sub: 'Nível', rar: 'common' };
    case 'pxp': return { ico: 'star', title: '+' + n + ' XP', sub: 'Passe', rar: 'rare' };
    case 'note': return { ico: 'gift', title: r.title, sub: r.sub, rar: 'legend' };
    case 'item': { const { cat, id } = parseKey(r.k), i = info(cat, id); return { ico: 'item', item: i, title: i ? i.name : r.k, sub: r.dup ? `Repetido: +${r.gold} Ouro` : i ? CATS[cat].one : '', rar: i ? i.rar.k : 'common', cat, id }; }
  }
  return { ico: 'gift', title: '?', sub: '', rar: 'common' };
}

// ---------- correio ----------
export function sendMail(id, title, body, rewards) {
  if (SAVE.mail.some((m) => m.id === id)) return false;
  SAVE.mail.unshift({ id, title, body, rewards: rewards || [], t: Date.now(), claimed: false });
  if (SAVE.mail.length > 40) { for (let i = SAVE.mail.length - 1; i >= 0 && SAVE.mail.length > 40; i--) if (SAVE.mail[i].claimed) SAVE.mail.splice(i, 1); }
  if (SAVE.mail.length > 80) SAVE.mail.length = 80;
  save(); return true;
}
export const unclaimedMail = () => SAVE.mail.filter((m) => !m.claimed && m.rewards && m.rewards.length).length;
export function claimMail(id) {
  const m = SAVE.mail.find((x) => x.id === id); if (!m || m.claimed) return null;
  m.claimed = true; save(); // marca antes de entregar
  return giveRewards(m.rewards);
}
export function claimAllMail() { const out = []; for (const m of SAVE.mail) if (!m.claimed && m.rewards && m.rewards.length) { const r = claimMail(m.id); if (r) out.push(...r); } return out; }
export function deleteMail(id) { const i = SAVE.mail.findIndex((m) => m.id === id); if (i < 0) return false; const m = SAVE.mail[i]; if (!m.claimed && m.rewards && m.rewards.length) return false; SAVE.mail.splice(i, 1); save(); return true; }

// ---------- login diário (calendário de 7 dias) ----------
const g = (n) => ({ t: 'gold', n }), d = (n) => ({ t: 'gem', n });
export const LOGIN = [[g(100)], [g(150)], [d(10)], [g(250)], [d(15)], [g(400)], [d(30), g(300)]];
export function loginState() {
  const L = SAVE.login, today = dayKey(), yest = dayKey(addDays(Date.now(), -1));
  const done = L.last >= today; // relógio voltado para o passado também conta como já resgatado
  const next = done ? L.streak : L.last === yest ? L.streak + 1 : 1;
  const day = ((next - 1) % 7) + 1;
  const cal = LOGIN.map((r, i) => ({ day: i + 1, rewards: r, state: i + 1 < day || (done && i + 1 === day) ? 'done' : i + 1 === day ? 'today' : 'future' }));
  return { done, streak: done ? L.streak : L.last === yest ? L.streak : 0, next, day, rewards: LOGIN[day - 1], cal };
}
export function claimLogin() {
  const s = loginState(); if (s.done) return null;
  SAVE.login = { streak: s.next, last: dayKey() }; save(); // marca antes de entregar
  return { day: s.day, res: giveRewards(s.rewards) };
}

// ---------- códigos de presente ----------
export const CODES = {
  ULTIMAZONA: { r: [g(300), d(20)], note: 'Código de lançamento' },
  BEMVINDO: { r: [d(10)], note: 'Boas-vindas' },
  ZONAVERMELHA: { r: [g(500), { t: 'pxp', n: 150 }], note: 'Zona Vermelha' },
  NATAL2026: { r: [d(25), g(500)], note: 'Natal 2026', until: '2027-01-15' },
};
// Código do ADM: o texto não fica dentro do jogo, só a impressão digital dele.
const ADM_KEY = 618119225207249;
function print53(t) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < t.length; i++) { const k = t.charCodeAt(i); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}
export const ADM_MONEY = 999999;
// Libera tudo. Pode ser digitado de novo (por exemplo, depois de uma atualização com itens novos).
function redeemAdm() {
  const first = !SAVE.codes.ADM; SAVE.codes.ADM = Date.now();
  for (const c of Object.values(CATS)) for (const it of c.list) if (!SAVE[c.own].includes(it.id)) SAVE[c.own].push(it.id);
  for (const e of CATS.emote.list) if (SAVE.emoteSlots.length < EMOTE_SLOTS && !SAVE.emoteSlots.includes(e.id)) SAVE.emoteSlots.push(e.id);
  SAVE.coins = Math.max(bal('g'), ADM_MONEY); SAVE.gems = Math.max(bal('d'), ADM_MONEY);
  let top = 0; for (let l = 1; l < 100; l++) top += xpNeed(l); SAVE.xp = Math.max(SAVE.xp || 0, top);
  for (const ch of CHARACTERS) SAVE.cxp[ch.id] = Math.max(SAVE.cxp[ch.id] || 0, MASTERY[MASTERY.length - 1]);
  const extras = [];
  for (const k of Object.keys(CATS)) for (const it of CATS[k].list) if (it.adm) { extras.push({ t: 'item', k: k + ':' + it.id }); if (first) SAVE[CATS[k].eq] = it.id; } // já sai vestindo
  if (hooks.adm) hooks.adm();
  save();
  return { ok: true, code: 'ADM', res: [{ t: 'note', title: 'TUDO LIBERADO', sub: 'Itens, passe e nível' }, ...extras, { t: 'gold', n: ADM_MONEY }, { t: 'gem', n: ADM_MONEY }] };
}
export function redeem(raw) {
  const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!code) return { ok: false, err: 'Digite um código.' };
  if (print53(code) === ADM_KEY) return redeemAdm();
  const def = CODES[code]; if (!def) return { ok: false, err: 'Código inválido.' };
  if (def.until && dayKey() > def.until) return { ok: false, err: 'Este código expirou.' };
  if (SAVE.codes[code]) return { ok: false, err: 'Você já usou este código.' };
  SAVE.codes[code] = Date.now(); save(); // marca antes de entregar
  return { ok: true, code, res: giveRewards(def.r) };
}

// ---------- itens gratuitos ----------
export function freeState(f) { const { cat, id } = parseKey(f.k); const lvl = levelInfo().lvl; return { f, owned: owns(cat, id), got: !!SAVE.freeGot[f.k], can: lvl >= f.lvl, lvl }; }
export function claimFree(k) {
  const f = FREE_ITEMS.find((x) => x.k === k); if (!f) return { ok: false, err: 'Item inválido.' };
  const s = freeState(f); if (s.owned || s.got) return { ok: false, err: 'Você já resgatou este item.' };
  if (!s.can) return { ok: false, err: `Chegue ao nível ${f.lvl} para resgatar.` };
  SAVE.freeGot[k] = 1; save();
  return { ok: true, res: [giveReward({ t: 'item', k })] };
}

// ---------- kits e pacotes ----------
export function bundleState(b) {
  const bought = !!b.once && !!SAVE.bundles[b.id], all = !!b.items && b.items.every(ownsKey);
  return { bought, all, locked: bought || all, afford: canAfford(b.price) };
}
export function buyBundle(id) {
  const b = BUNDLES.find((x) => x.id === id); if (!b) return { ok: false, err: 'Pacote inválido.' };
  const s = bundleState(b);
  if (s.bought) return { ok: false, err: 'Você já comprou este kit.' };
  if (s.all) return { ok: false, err: 'Você já tem todos os itens deste kit.' };
  if (!s.afford) return { ok: false, err: `Faltam ${b.price.n - bal(b.price.cur)} ${b.price.cur === 'd' ? 'diamantes' : 'de ouro'}.`, short: true, cur: b.price.cur };
  if (!spend(b.price.cur, b.price.n)) return { ok: false, err: 'Saldo insuficiente.', short: true, cur: b.price.cur };
  SAVE.bundles[id] = (SAVE.bundles[id] || 0) + 1; save();
  const res = b.items ? giveRewards(b.items.map((k) => ({ t: 'item', k }))) : giveRewards(b.r);
  return { ok: true, b, res };
}

// ---------- maestria do personagem ----------
export const masteryXp = (ci) => SAVE.cxp[ci] || 0;
export function masteryLv(ci) { const x = masteryXp(ci); let l = 1; for (let i = 1; i < MASTERY.length; i++) if (x >= MASTERY[i]) l = i + 1; return l; }
export function masteryInfo(ci) { const lvl = masteryLv(ci), xp = masteryXp(ci), max = lvl >= MASTERY.length; return { lvl, xp, max, cur: max ? 1 : xp - MASTERY[lvl - 1], need: max ? 1 : MASTERY[lvl] - MASTERY[lvl - 1] }; }
export function addMastery(ci, n) { if (!owns('char', ci) || !(n > 0)) return { lvl: masteryLv(ci), up: false }; const b = masteryLv(ci); SAVE.cxp[ci] = masteryXp(ci) + Math.round(n); save(); const l = masteryLv(ci); return { lvl: l, up: l > b }; }
// Habilidade do personagem no nível lvl (cada nível reforça o efeito em 20% do valor base)
export function abilityFor(ci, lvl = masteryLv(ci)) {
  const a = ABILITIES[ci] || {}, m = 1 + 0.2 * (lvl - 1), o = { ...a };
  if (a.spd) o.spd = 1 + (a.spd - 1) * m;
  for (const k of ['quiet', 'armor', 'reload', 'heal', 'spread', 'loot']) if (a[k]) o[k] = Math.max(0.4, 1 - (1 - a[k]) * m);
  if (a.regen) o.regen = a.regen * m;
  return o;
}
export function abilityText(ci, lvl = masteryLv(ci)) {
  const a = abilityFor(ci, lvl), pc = (x) => Math.round(x);
  if (a.spd) return `+${pc((a.spd - 1) * 100)}% de velocidade ao andar e correr`;
  if (a.quiet) return `Tiros e passos ${pc((1 - a.quiet) * 100)}% mais silenciosos para os inimigos`;
  if (a.armor) return `Recebe ${pc((1 - a.armor) * 100)}% menos dano`;
  if (a.reload) return `Recarrega ${pc((1 - a.reload) * 100)}% mais rápido`;
  if (a.regen) return `Recupera ${a.regen.toFixed(1).replace('.', ',')} de vida por segundo após 6 s sem levar dano`;
  if (a.heal) return `Usa bandagem e kit médico ${pc((1 - a.heal) * 100)}% mais rápido`;
  if (a.spread) return `Tiros ${pc((1 - a.spread) * 100)}% mais precisos`;
  if (a.loot) return `Abre baús, cofres e suprimentos ${pc((1 - a.loot) * 100)}% mais rápido`;
  return ABILITIES[ci] ? ABILITIES[ci].desc : '';
}

// ---------- início ----------
export function initEconomy() {
  if (!SAVE.welcomed) {
    SAVE.welcomed = true;
    sendMail('welcome', 'Bem-vindo à nova Loja!', 'Presente de lançamento: diamantes e ouro para começar. Dica: digite o código ULTIMAZONA na aba Presentes para ganhar mais.', [d(100), g(300)]);
    save();
  }
}
