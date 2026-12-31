// Peças de interface compartilhadas pelo menu: patentes, avisos de recompensa, efeitos de toque e miniaturas 3D.
import * as THREE from 'three';
import { SAVE } from './storage.js';
import { CHARACTERS, OUTFITS, CHUTES } from './config.js';
import { Character, skinWeapon } from './character.js';
import { buildWeapon } from './weapons3d.js';
import { allItems, CAT_ORDER } from './catalog.js';
import { bal, unclaimedMail, loginState } from './economy.js';
import { claimableCount as passCount } from './pass.js';
import { claimableCount as evCount } from './events.js';
import { readyWeekly, readySpecial } from './quests.js';
import { buildChute } from './vehicles3d.js';
import { ensureMissions } from './progress.js';

const HOURS20 = 20 * 3600 * 1000;

// ---------- patentes (derivadas do nível; nada novo é salvo) ----------
export const RANKS = [
  { lvl: 1, name: 'Recruta' }, { lvl: 3, name: 'Soldado' }, { lvl: 6, name: 'Cabo' }, { lvl: 10, name: 'Sargento' }, { lvl: 15, name: 'Subtenente' },
  { lvl: 20, name: 'Tenente' }, { lvl: 26, name: 'Capitão' }, { lvl: 33, name: 'Major' }, { lvl: 41, name: 'Coronel' }, { lvl: 50, name: 'Comandante' }, { lvl: 60, name: 'Lenda da Zona' },
];
const TIERS = [['#d8a070', '#8a5426'], ['#e4eaf0', '#8793a0'], ['#ffe08a', '#d19410'], ['#ffb35a', '#e0480c'], ['#ff7a4a', '#c2185b']];
const tierOf = (i) => (i < 3 ? 0 : i < 6 ? 1 : i < 9 ? 2 : i < 10 ? 3 : 4);

export function rankOf(lvl) {
  let i = 0; for (let k = 0; k < RANKS.length; k++) if (lvl >= RANKS[k].lvl) i = k;
  const cur = RANKS[i], nx = RANKS[i + 1] || null, span = nx ? nx.lvl - cur.lvl : 1, pct = nx ? Math.min(100, ((lvl - cur.lvl) / span) * 100) : 100;
  return { i, name: cur.name, next: nx, pct, colors: TIERS[tierOf(i)] };
}

// emblema da patente: escudo com divisas (e estrela nas patentes altas)
export function rankBadge(i, uid = 'r') {
  const [a, b] = TIERS[tierOf(i)], n = (i % 3) + 1, star = i >= 9, id = 'rb' + uid + i;
  let chev = ''; for (let k = 0; k < n; k++) { const y = 30 + k * 8 - (n - 1) * 4 - (star ? 3 : 0); chev += `<path d="M20 ${y + 6}L32 ${y}L44 ${y + 6}" fill="none" stroke="url(#${id}c)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`; }
  const st = star ? `<path d="M32 10l2.6 5.4 5.9.8-4.3 4.1 1 5.9L32 23.4l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" fill="url(#${id}c)"/>` : '';
  return `<svg class="rbadge" viewBox="0 0 64 72" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="${id}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6d6"/><stop offset="1" stop-color="${a}"/></linearGradient></defs><path d="M32 2L60 12v26c0 17-12 28-28 32C16 66 4 55 4 38V12z" fill="url(#${id})"/><path d="M32 7L55 15v23c0 14-10 23-23 27C19 61 9 52 9 38V15z" fill="#14100c"/><path d="M32 7L55 15v23c0 14-10 23-23 27" fill="none" stroke="${a}" stroke-opacity=".35" stroke-width="1"/>${st}${chev}</svg>`;
}

// ---------- raridade: derivada do preço ----------
export const rarityOf = (price) => (price <= 0 ? { k: 'base', n: 'Básico' } : price < 300 ? { k: 'common', n: 'Comum' } : price < 550 ? { k: 'rare', n: 'Raro' } : price < 800 ? { k: 'epic', n: 'Épico' } : { k: 'legend', n: 'Lendário' });

// ---------- recompensas disponíveis ----------
export function rewards() {
  const now = Date.now(), out = [];
  if (now - (SAVE.crateAt || 0) >= HOURS20) out.push({ id: 'crate', go: 'vault', label: 'Cofre grátis', ico: 'chest' });
  if (!loginState().done) out.push({ id: 'login', go: 'gifts', tab: 'login', label: 'Login diário', ico: 'gift' });
  if (now - (SAVE.daily || 0) >= HOURS20) out.push({ id: 'daily', go: 'shop', tab: 'free', label: 'Diária +100', ico: 'coin' });
  const mail = unclaimedMail(); if (mail) out.push({ id: 'mail', go: 'gifts', tab: 'mail', label: mail + (mail > 1 ? ' presentes no correio' : ' presente no correio'), ico: 'mail', n: mail });
  const ms = ensureMissions(), n = ms.list.filter((m) => m.prog >= m.g && !m.claimed).length + readyWeekly() + readySpecial();
  if (n) out.push({ id: 'miss', go: 'profile', tab: 'missions', label: n + (n > 1 ? ' missões prontas' : ' missão pronta'), ico: 'target', n });
  const pc = passCount(); if (pc) out.push({ id: 'pass', go: 'pass', label: pc + (pc > 1 ? ' prêmios do passe' : ' prêmio do passe'), ico: 'star', n: pc });
  const ec = evCount(); if (ec) out.push({ id: 'event', go: 'events', label: ec + (ec > 1 ? ' prêmios de evento' : ' prêmio de evento'), ico: 'token', n: ec });
  return out;
}
// itens da loja que o jogador já consegue comprar com o ouro e os diamantes atuais
export function affordable() {
  let n = 0; for (const c of CAT_ORDER) for (const i of allItems(c)) if (i.src === 'shop' && i.price && !SAVE[{ char: 'ownedChars', outfit: 'ownedOutfits', wskin: 'ownedWskins', pack: 'ownedPacks', chute: 'ownedChutes', emote: 'ownedEmotes' }[c]].includes(i.id) && i.price.n <= bal(i.price.cur)) n++;
  return n;
}

// ---------- efeito de toque (ondinha) e explosão de partículas ----------
export function installRipple() {
  if (installRipple.done) return; installRipple.done = true;
  document.addEventListener('pointerdown', (e) => {
    const t = e.target.closest && e.target.closest('.btn,.tile,.card,.icon-btn,.chip,.rew,.mp-arrow,.tabs button,.rail button,.fchip');
    if (!t || t.disabled || document.documentElement.classList.contains('lowfx')) return;
    const r = t.getBoundingClientRect(), s = document.createElement('span'); s.className = 'rip';
    const d = Math.max(r.width, r.height) * 1.6; s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    const cs = getComputedStyle(t); if (cs.position === 'static') t.style.position = 'relative'; if (cs.overflow === 'visible') t.classList.add('rip-host');
    t.appendChild(s); setTimeout(() => s.remove(), 650);
  }, { passive: true });
}
export function burst(x, y, kind = 'gold') {
  const root = document.getElementById('ui') || document.body, low = document.documentElement.classList.contains('lowfx'), n = low ? 7 : 18;
  const cols = kind === 'gold' ? ['#ffe28a', '#ffb02e', '#fff4c4', '#ff7a1a'] : ['#7dffb0', '#4ade80', '#fff', '#ffe28a'];
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i'), a = (i / n) * Math.PI * 2 + Math.random() * 0.6, d = 50 + Math.random() * 70;
    p.className = 'spark'; p.style.cssText = `left:${x}px;top:${y}px;background:${cols[i % cols.length]};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 24}px;--rt:${Math.random() * 540 - 270}deg;animation-delay:${Math.random() * 60}ms`;
    root.appendChild(p); setTimeout(() => p.remove(), 1000);
  }
}
export function floatText(x, y, text, cls = '') {
  const root = document.getElementById('ui') || document.body, e = document.createElement('b');
  e.className = 'floatx ' + cls; e.textContent = text; e.style.cssText = `left:${x}px;top:${y}px`; root.appendChild(e); setTimeout(() => e.remove(), 1300);
}

// ---------- miniaturas 3D (geradas uma vez, guardadas em memória) ----------
const TW = 144, TH = 168;
export class Thumbs {
  constructor(renderer) {
    this.r = renderer; this.cache = new Map(); this.ok = true;
    try {
      this.rt = new THREE.WebGLRenderTarget(TW, TH, { samples: 0 }); this.rt.texture.colorSpace = THREE.SRGBColorSpace;
      this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(26, TW / TH, 0.1, 60);
      this.scene.add(new THREE.HemisphereLight(0xfff0dd, 0x6a5a50, 1.25));
      const k = new THREE.DirectionalLight(0xffe2c0, 1.9); k.position.set(-3, 4, 5); this.scene.add(k);
      const f = new THREE.DirectionalLight(0x8fb4ff, 0.8); f.position.set(4, 2, 2); this.scene.add(f);
      const rim = new THREE.DirectionalLight(0xff9a40, 1.0); rim.position.set(2, 3, -4); this.scene.add(rim);
      this.px = new Uint8Array(TW * TH * 4); this.cv = document.createElement('canvas'); this.cv.width = TW; this.cv.height = TH; this.cx = this.cv.getContext('2d');
    } catch (e) { this.ok = false; }
  }
  // objeto 3D → imagem (data URL). Enquadra pelo tamanho do objeto.
  shoot(obj, view = 'body') {
    if (!this.ok) return null;
    try {
      this.scene.add(obj); obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      if (view === 'bust') c.y = box.max.y - size.y * 0.25; // retrato: cabeça e peito
      const h = view === 'chute' ? Math.max(size.x, size.y) : view === 'weapon' ? size.x * 1.12 : view === 'bust' ? size.y * 0.46 : size.y, dist = (h * 0.62) / Math.tan((this.cam.fov * Math.PI) / 360) + size.z * 0.5;
      this.cam.position.set(c.x + dist * 0.28, c.y + (view === 'chute' ? size.y * 0.1 : view === 'bust' ? 0.04 : size.y * 0.04), c.z + dist); this.cam.lookAt(c.x, c.y, c.z);
      const r = this.r, prevRT = r.getRenderTarget(), prevClear = r.getClearColor(new THREE.Color()), prevA = r.getClearAlpha(), prevAuto = r.autoClear, prevSh = r.shadowMap.enabled;
      r.shadowMap.enabled = false; r.setRenderTarget(this.rt); r.setClearColor(0x000000, 0); r.autoClear = true; r.clear(); r.render(this.scene, this.cam);
      r.readRenderTargetPixels(this.rt, 0, 0, TW, TH, this.px);
      r.setRenderTarget(prevRT); r.setClearColor(prevClear, prevA); r.autoClear = prevAuto; r.shadowMap.enabled = prevSh;
      this.scene.remove(obj);
      const img = this.cx.createImageData(TW, TH), s = this.px, d = img.data;
      for (let y = 0; y < TH; y++) { const sy = (TH - 1 - y) * TW * 4, dy = y * TW * 4; for (let x = 0; x < TW * 4; x++) d[dy + x] = s[sy + x]; }
      this.cx.putImageData(img, 0, 0); return this.cv.toDataURL('image/png');
    } catch (e) { this.ok = false; return null; }
  }
  // devolve a miniatura se já estiver pronta ("tipo,id,roupa,personagem")
  peek(str) { const [kind, id, outfit, char] = str.split(','); return this.cache.get(kind + ':' + +id + ':' + (outfit === '' ? '' : +outfit) + ':' + (char === '' ? '' : +char)) || null; }
  // chave → miniatura; gera quando pedir
  get(kind, id, ctx = {}) {
    const key = kind + ':' + id + ':' + (ctx.outfit ?? '') + ':' + (ctx.char ?? '');
    if (this.cache.has(key)) return this.cache.get(key);
    let url = null;
    if (kind === 'char' || kind === 'outfit') {
      const ch = new Character(kind === 'char' ? id : ctx.char ?? 0, kind === 'char' ? ctx.outfit ?? 0 : id); ch.setWeapon(null); ch.update(0.016, { mode: 'idle', speed: 0, relaxed: true }); ch.root.rotation.y = Math.PI - 0.45; // de frente: mostra o rosto
      url = this.shoot(ch.root, kind === 'char' ? 'bust' : 'body');
    } else if (kind === 'pack') {
      const ch = new Character(ctx.char ?? 0, ctx.outfit ?? 0, { pack: id }); ch.setWeapon(null); ch.update(0.016, { mode: 'idle', speed: 0, relaxed: true }); ch.root.rotation.y = 0.5; // de costas: mostra a mochila
      url = this.shoot(ch.root, 'body');
    } else if (kind === 'wskin') {
      const w = buildWeapon('aurora'); skinWeapon(w, id); w.mesh.rotation.y = -Math.PI / 2; const g = new THREE.Group(); g.add(w.mesh); url = this.shoot(g, 'weapon');
    } else if (kind === 'chute') { const g = buildChute(id); url = this.shoot(g, 'chute'); }
    if (url) this.cache.set(key, url); return url;
  }
}

// preenche as <img data-th> de um contêiner, uma por quadro (não trava o aparelho)
export function fillThumbs(root, thumbs, token) {
  const list = [...root.querySelectorAll('img[data-th]')]; let i = 0;
  const next = () => {
    if (!thumbs.ok || root._tok !== token || i >= list.length) return;
    const im = list[i++], [kind, id, outfit, char] = im.dataset.th.split(',');
    const url = thumbs.get(kind, +id, { outfit: outfit === '' ? undefined : +outfit, char: char === '' ? undefined : +char });
    if (url) { im.src = url; im.classList.add('ok'); }
    requestAnimationFrame(next);
  };
  root._tok = token; requestAnimationFrame(next);
}

export { CHARACTERS };
