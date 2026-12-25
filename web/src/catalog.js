// Catálogo de itens: categorias, origem (loja, grátis, passe, evento, kit), preço e raridade. Só dados e consultas, sem alterar o save.
import { CHARACTERS, OUTFITS, CHUTES, WSKINS, BACKPACKS, EMOTES } from './config.js';
import { passLocate } from './passdata.js';
import { eventLocate } from './eventdata.js';

export const CATS = {
  char:   { label: 'Personagens',      one: 'Personagem',       list: CHARACTERS, own: 'ownedChars',   eq: 'char' },
  outfit: { label: 'Skins de personagem', one: 'Skin de personagem', list: OUTFITS,  own: 'ownedOutfits', eq: 'outfit' },
  wskin:  { label: 'Skins de arma',    one: 'Skin de arma',     list: WSKINS,     own: 'ownedWskins',  eq: 'wskin' },
  pack:   { label: 'Mochilas',         one: 'Mochila',          list: BACKPACKS,  own: 'ownedPacks',   eq: 'pack' },
  chute:  { label: 'Paraquedas',       one: 'Paraquedas',       list: CHUTES,     own: 'ownedChutes',  eq: 'chute' },
  emote:  { label: 'Emotes',           one: 'Emote',            list: EMOTES,     own: 'ownedEmotes',  eq: null },
};
export const CAT_ORDER = ['char', 'outfit', 'wskin', 'pack', 'chute', 'emote'];

export const key = (cat, id) => cat + ':' + id;
export function parseKey(k) { const i = k.indexOf(':'), cat = k.slice(0, i), raw = k.slice(i + 1); return { cat, id: cat === 'emote' ? raw : +raw }; }
export const getCfg = (cat, id) => (cat === 'emote' ? CATS.emote.list.find((e) => e.id === id) : CATS[cat] && CATS[cat].list[id]) || null;

export const RARS = { base: { k: 'base', n: 'Básico' }, common: { k: 'common', n: 'Comum' }, rare: { k: 'rare', n: 'Raro' }, epic: { k: 'epic', n: 'Épico' }, legend: { k: 'legend', n: 'Lendário' } };
const rarByPrice = (p) => (p <= 0 ? RARS.base : p < 300 ? RARS.common : p < 550 ? RARS.rare : p < 800 ? RARS.epic : RARS.legend);

// Itens que já vêm com o jogo
const BASE = new Set(['char:0', 'char:1', 'char:2', 'char:3', 'outfit:0', 'chute:0', 'wskin:0', 'pack:0', 'emote:dance', 'emote:wave', 'emote:cheer', 'emote:flex']);

// Loja: preço em ouro (g) ou diamantes (d) + raridade dos itens novos. Roupas/paraquedas antigos usam o preço do config.
const SHOP = {
  'char:4': { p: { cur: 'g', n: 2500 }, r: 'epic' },  'char:5': { p: { cur: 'g', n: 2500 }, r: 'epic' },  'char:6': { p: { cur: 'd', n: 400 }, r: 'legend' },
  'outfit:10': { p: { cur: 'd', n: 250 }, r: 'legend' }, 'outfit:11': { p: { cur: 'g', n: 1200 }, r: 'epic' },
  'chute:7': { p: { cur: 'd', n: 150 }, r: 'epic' },   'chute:12': { p: { cur: 'g', n: 800 }, r: 'epic' },
  'wskin:1': { p: { cur: 'g', n: 600 }, r: 'rare' },   'wskin:2': { p: { cur: 'g', n: 600 }, r: 'rare' },  'wskin:3': { p: { cur: 'g', n: 500 }, r: 'rare' },
  'wskin:4': { p: { cur: 'd', n: 200 }, r: 'legend' }, 'wskin:5': { p: { cur: 'd', n: 250 }, r: 'legend' },
  'pack:1': { p: { cur: 'g', n: 350 }, r: 'rare' },    'pack:2': { p: { cur: 'g', n: 350 }, r: 'rare' },  'pack:3': { p: { cur: 'g', n: 500 }, r: 'rare' },
  'pack:4': { p: { cur: 'd', n: 150 }, r: 'epic' },
  'emote:salute': { p: { cur: 'g', n: 300 }, r: 'rare' }, 'emote:spin': { p: { cur: 'd', n: 120 }, r: 'epic' },
};
// Itens gratuitos: ganhe ao atingir o nível indicado (resgate uma única vez)
export const FREE_ITEMS = [
  { k: 'emote:clap', lvl: 1 }, { k: 'outfit:14', lvl: 2 }, { k: 'chute:10', lvl: 3 }, { k: 'pack:7', lvl: 4 }, { k: 'wskin:8', lvl: 6 },
];
const FREE_R = { 'emote:clap': 'common', 'outfit:14': 'common', 'chute:10': 'common', 'pack:7': 'common', 'wskin:8': 'rare' };
// Raridade dos itens de passe/evento/kit
const OTHER_R = {
  'char:7': 'legend', 'outfit:12': 'rare', 'outfit:13': 'epic', 'outfit:15': 'epic', 'outfit:16': 'legend', 'outfit:17': 'legend', 'outfit:18': 'epic', 'outfit:19': 'epic',
  'chute:8': 'rare', 'chute:9': 'epic', 'chute:11': 'epic', 'wskin:6': 'legend', 'wskin:7': 'epic', 'wskin:9': 'epic', 'pack:5': 'epic', 'pack:6': 'legend', 'pack:8': 'epic', 'emote:shrug': 'rare',
};

const DESC = {
  char: (c) => `${c.role}. ${c.story.split('. ')[0]}.`,
  outfit: () => 'Muda a jaqueta, a calça e os detalhes do seu personagem.',
  wskin: () => 'Pinta a arma que você está segurando, na partida e no menu.',
  pack: () => 'Mochila nas costas do seu personagem, visível na partida e no menu.',
  chute: () => 'Muda as cores do paraquedas na descida.',
  emote: () => 'Animação do personagem. Coloque na roda de emotes para usar na partida.',
};

// Kits (compra única) e pacotes de ouro por diamantes (repetíveis)
export const BUNDLES = [
  { id: 'starter', name: 'Kit Iniciante', desc: 'Visual completo para começar bem.', items: ['outfit:2', 'wskin:1', 'pack:1'], price: { cur: 'g', n: 1000 }, once: true },
  { id: 'warrior', name: 'Kit Guerreiro', desc: 'Roupa, arma, mochila e emote de elite.', items: ['outfit:11', 'wskin:3', 'pack:2', 'emote:salute'], price: { cur: 'g', n: 1800 }, once: true },
  { id: 'elite', name: 'Kit Elite', desc: 'O melhor visual premium da loja.', items: ['outfit:10', 'wskin:4', 'pack:4'], price: { cur: 'd', n: 450 }, once: true },
  { id: 'gold1', name: 'Saco de Ouro', desc: '1.000 de Ouro', r: [{ t: 'gold', n: 1000 }], price: { cur: 'd', n: 50 }, once: false },
  { id: 'gold2', name: 'Baú de Ouro', desc: '3.000 de Ouro', r: [{ t: 'gold', n: 3000 }], price: { cur: 'd', n: 140 }, once: false },
  { id: 'gold3', name: 'Cofre de Ouro', desc: '8.000 de Ouro', r: [{ t: 'gold', n: 8000 }], price: { cur: 'd', n: 350 }, once: false },
];

// Informações completas de um item (nome, raridade, preço, origem, texto de "como conseguir")
export function info(cat, id) {
  const cfg = getCfg(cat, id); if (!cfg) return null;
  const k = key(cat, id), sh = SHOP[k];
  let src = 'other', price = null, rar = RARS.common, how = '', extra = null;
  if (cfg.adm) { rar = RARS.legend; how = 'Exclusivo do ADM.'; }
  else if (BASE.has(k)) { src = 'base'; rar = RARS.base; how = 'Já vem com o jogo.'; }
  else if (sh || (cfg.price > 0 && (cat === 'outfit' || cat === 'chute'))) {
    src = 'shop'; price = sh ? sh.p : { cur: 'g', n: cfg.price }; rar = sh ? RARS[sh.r] : rarByPrice(cfg.price);
    how = `Compre na Loja por ${price.n} ${price.cur === 'd' ? 'diamantes' : 'de ouro'}.`;
  } else {
    const fr = FREE_ITEMS.find((f) => f.k === k), ps = passLocate(k), ev = eventLocate(k);
    const bd = BUNDLES.find((b) => b.items && b.items.includes(k));
    if (fr) { src = 'free'; rar = RARS[FREE_R[k] || 'common']; how = `Grátis: resgate ao chegar no nível ${fr.lvl}.`; extra = fr; }
    else if (ps) { src = 'pass'; rar = RARS[OTHER_R[k] || 'epic']; how = `Passe de Temporada, nível ${ps.lvl} (${ps.track === 'prem' ? 'trilha Premium' : 'trilha Grátis'}).`; extra = ps; }
    else if (ev) { src = 'event'; rar = RARS[OTHER_R[k] || 'epic']; how = ev.track ? `Evento ${ev.ev.name}: ${ev.track} ${ev.ev.tok} na trilha de recompensas.` : `Evento ${ev.ev.name}: troque por ${ev.cost} ${ev.ev.tok}.`; extra = ev; }
    else if (bd) { src = 'bundle'; rar = RARS.epic; how = `Vem no ${bd.name}.`; }
    else how = 'Item especial.';
    if (src !== 'bundle' && bd && !how.includes(bd.name)) how += ` Também no ${bd.name}.`;
  }
  const desc = (DESC[cat] || (() => ''))(cfg);
  return { cat, id, key: k, cfg, name: cfg.name, src, price, rar, how, desc, extra };
}
export const allItems = (cat) => CATS[cat].list.map((c) => info(cat, c.id));
// Preço "em ouro" aproximado para converter duplicatas (metade do valor, 3 ouros por diamante)
export function dupGold(k) { const { cat, id } = parseKey(k), i = info(cat, id); if (!i) return 50; const g = i.price ? (i.price.cur === 'd' ? i.price.n * 3 : i.price.n) : { common: 150, rare: 300, epic: 500, legend: 800, base: 0 }[i.rar.k] || 150; return Math.max(50, Math.round(g / 2)); }

// Cores para mostrar o item em cartões simples
export function swatch(cat, id) {
  const c = getCfg(cat, id); if (!c) return ['#444', '#222'];
  if (cat === 'outfit') return [c.jacket, c.pants, c.accent];
  if (cat === 'chute') return c.colors;
  if (cat === 'wskin') return [c.base || '#5a6270', c.accent || '#ff8a1f'];
  if (cat === 'pack') return [c.main || '#3f9a4a', c.trim || '#ff8a1f'];
  if (cat === 'char') return [c.skin, c.hair];
  return ['#ff8a1f', '#ffd23a'];
}
