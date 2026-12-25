// Peças de interface compartilhadas pelas telas do menu (cartões, recompensas, miniaturas).
import { ICON } from './templates.js';
import { CATS, parseKey, info } from './catalog.js';
import { describe } from './economy.js';
import { SAVE } from './storage.js';

export const $ = (id) => document.getElementById(id);
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const fmtHM = (ms) => { const m = Math.ceil(ms / 60000); return Math.floor(m / 60) + 'h ' + (m % 60) + 'min'; };
export const ago = (t) => { const m = Math.floor((Date.now() - t) / 60000); if (m < 2) return 'agora'; if (m < 60) return 'há ' + m + ' min'; const h = Math.floor(m / 60); if (h < 24) return 'há ' + h + ' h'; const d = Math.floor(h / 24); return d === 1 ? 'ontem' : 'há ' + d + ' dias'; };
export const n2 = (n) => (n || 0).toLocaleString('pt-BR');

let THUMBS = null;
export const setThumbs = (t) => { THUMBS = t; };
export const getThumbs = () => THUMBS;

export const curIcon = (cur) => `<span class="${cur === 'd' ? 'gem' : 'coin'}"></span>`;
export const curName = (cur) => (cur === 'd' ? 'diamantes' : 'de ouro');

// miniatura 3D para um item do catálogo (emotes usam ícone)
export function thFor(cat, id) {
  if (cat === 'char') return `char,${id},${SAVE.outfit},`;
  if (cat === 'outfit') return `outfit,${id},,${SAVE.char}`;
  if (cat === 'pack') return `pack,${id},${SAVE.outfit},${SAVE.char}`;
  if (cat === 'wskin' || cat === 'chute') return `${cat},${id},,`;
  return null;
}

// cartão de item: o = { name, sub, rar, th, sw, sel, eq, eqTxt, locked, price, cur, icon }
export function card(o, onclick) {
  const d = document.createElement('button'); d.className = 'card' + (o.sel ? ' sel' : '') + (o.eq ? ' eq' : '') + (o.eqTxt ? ' emo' : '') + (o.locked ? ' locked' : '') + (o.rar ? ' r-' + o.rar.k : '');
  const url = o.th && THUMBS ? THUMBS.peek(o.th) : null, sw = o.sw && o.sw.length ? `<div class="sw">${o.sw.map((c) => `<i style="background:${c}"></i>`).join('')}</div>` : '';
  d.innerHTML = `<div class="th">${o.th ? `<img data-th="${o.th}" alt=""${url ? ` src="${url}" class="ok"` : ''}>` : ''}${o.icon ? `<span class="ci">${o.icon}</span>` : ''}${o.locked ? `<span class="lk">${ICON.lock}</span>` : ''}${o.rar && o.rar.k !== 'base' ? `<span class="rtag">${o.rar.n}</span>` : ''}</div>${sw}<b>${o.name}</b>${o.price ? `<span class="pr">${curIcon(o.cur)}${n2(o.price)}</span>` : `<small>${o.sub || '&nbsp;'}</small>`}`;
  d.addEventListener('click', onclick); return d;
}

// junta recompensas iguais (vários ouros viram um só) para mostrar na janela de prêmio
export function mergeRes(list) {
  const out = [], sum = {};
  for (const r of list || []) { if (!r) continue; if (r.t === 'item') out.push(r); else if (sum[r.t]) sum[r.t].n += r.n || 0; else { sum[r.t] = { ...r }; out.push(sum[r.t]); } }
  return out;
}
// ladrilho de recompensa. r = {t,n,k,dup,gold}
export function rewTile(r, extra = '') {
  const d = describe(r); let ico;
  if (r.t === 'gold') ico = '<span class="coin big"></span>'; else if (r.t === 'gem') ico = '<span class="gem big"></span>'; else if (r.t === 'tok') ico = '<span class="tok big"></span>';
  else if (r.t === 'note') ico = `<span class="ci">${ICON.star}</span>`; else if (r.t === 'xp') ico = `<span class="ci">${ICON.bolt}</span>`; else if (r.t === 'pxp') ico = `<span class="ci">${ICON.star}</span>`;
  else { const { cat, id } = parseKey(r.k), th = thFor(cat, id), url = th && THUMBS ? THUMBS.peek(th) : null; ico = th ? `<img data-th="${th}" alt=""${url ? ` src="${url}" class="ok"` : ''}>` : `<span class="ci">${ICON.smile}</span>`; }
  return `<div class="rt r-${d.rar}${extra}"><div class="rt-i">${ico}</div><b>${d.title}</b><small>${d.sub}</small></div>`;
}
// texto curto de uma lista de recompensas (para linhas e botões)
export function rewText(list) {
  return (list || []).map((r) => { const d = describe(r); return r.t === 'item' ? d.title : `${d.title.replace('+', '')} ${d.sub}`; }).join(' + ');
}
// ícone pequeno + valor de uma recompensa, para linhas compactas
export function rewMini(r) {
  const d = describe(r);
  if (r.t === 'item') { const { cat, id } = parseKey(r.k), i = info(cat, id); return `<span class="rm item r-${d.rar}"><em>${CATS[cat] ? CATS[cat].one : ''}</em>${i ? i.name : r.k}</span>`; }
  const ic = r.t === 'gold' ? '<span class="coin"></span>' : r.t === 'gem' ? '<span class="gem"></span>' : r.t === 'tok' ? '<span class="tok"></span>' : `<span class="ci">${r.t === 'pxp' ? ICON.star : ICON.bolt}</span>`;
  return `<span class="rm">${ic}<b>${(r.n || 0).toLocaleString('pt-BR')}</b>${r.t === 'pxp' ? '<small>XP passe</small>' : r.t === 'xp' ? '<small>XP</small>' : ''}</span>`;
}
