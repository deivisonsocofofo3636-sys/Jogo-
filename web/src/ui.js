// Telas e navegação: menu, personalizar, loja, configurações, carregamento, resultado. Transições suaves.
import { CHARACTERS, OUTFITS, CHUTES, TIPS, QUALITY } from './config.js';
import { SAVE, save, resetSave } from './storage.js';
import { Audio } from './audio.js';
import { fmtTime } from './util.js';

const $ = (id) => document.getElementById(id);
const ALL = ['boot', 'menu', 'custom', 'shop', 'settings', 'loading', 'game', 'result'];

export class UI {
  constructor(app) {
    this.app = app; this.cur = null; this.stack = []; this.tab = { custom: 'char', shop: 'outfit' }; this.sel = { shop: { outfit: SAVE.outfit, chute: SAVE.chute } }; this.busy = false;
    this.bind();
  }

  scr(n) { return $('s-' + n); }

  async go(name, opts = {}) {
    if (this.busy) return; this.busy = true; const f = $('fade');
    const quick = opts.quick; if (!quick) { f.classList.add('on'); await wait(260); }
    this.settingsOver = false; this.scr('settings').classList.remove('over');
    for (const n of ALL) this.scr(n).classList.remove('show');
    if (!opts.back && this.cur && !opts.noStack) this.stack.push(this.cur);
    this.cur = name; this.scr(name).classList.add('show'); this.onEnter(name, opts);
    if (!quick) { await wait(60); f.classList.remove('on'); }
    this.busy = false;
  }
  back() { const p = this.stack.pop() || 'menu'; return this.go(p, { back: true }); }
  show(name) { this.scr(name).classList.add('show'); }
  hide(name) { this.scr(name).classList.remove('show'); }
  // Configurações abertas por cima da partida (menu de pausa)
  openSettingsOver() { this.settingsOver = true; this.renderSettings(); const s = this.scr('settings'); s.classList.add('over', 'show'); }
  closeSettingsOver() { this.settingsOver = false; const s = this.scr('settings'); s.classList.remove('over', 'show'); }

  onEnter(name, o) {
    const ms = this.app.menu;
    if (name === 'menu') { ms.frameFor('menu'); ms.setLook({ char: SAVE.char, outfit: SAVE.outfit, chute: SAVE.chute }); this.refreshMenu(); }
    if (name === 'custom') { ms.frameFor('custom'); this.tab.custom = 'char'; this.renderTabs('custom'); this.renderCustom(); $('inp-name').value = SAVE.name; this.coins(); }
    if (name === 'shop') { ms.frameFor('shop'); this.sel.shop = { outfit: SAVE.outfit, chute: SAVE.chute }; this.renderTabs('shop'); this.renderShop(); this.coins(); this.dailyUI(); }
    if (name === 'settings') this.renderSettings();
    if (name === 'menu' || name === 'custom' || name === 'shop' || name === 'settings') this.app.setMode('menu');
  }

  coins() { document.querySelectorAll('.coins-v,#coins').forEach((e) => (e.textContent = SAVE.coins)); }
  refreshMenu() {
    $('pname').textContent = SAVE.name; $('avatar').textContent = (SAVE.name[0] || 'J').toUpperCase(); this.coins();
    const n = (v, a, b) => v + ' ' + (v === 1 ? a : b); $('pstats').textContent = `${n(SAVE.stats.matches, 'partida', 'partidas')} · ${n(SAVE.stats.wins, 'vitória', 'vitórias')} · ${n(SAVE.stats.kills, 'abate', 'abates')}`;
  }

  toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this._t); this._t = setTimeout(() => e.classList.remove('on'), 1900); }

  bind() {
    document.addEventListener('click', (e) => {
      const g = e.target.closest('[data-go]'); if (g) { Audio.unlock(); Audio.play('click'); this.go(g.dataset.go); return; }
      if (e.target.closest('[data-back]')) { Audio.play('back'); if (this.settingsOver) this.closeSettingsOver(); else this.back(); }
    });
    $('btn-play').addEventListener('click', () => { Audio.unlock(); Audio.play('click'); this.app.startMatch(); });
    $('inp-name').addEventListener('input', (e) => { SAVE.name = e.target.value.replace(/[<>&]/g, '').slice(0, 14) || 'Jogador'; save(); });
    $('inp-name').addEventListener('keydown', (e) => e.stopPropagation());
    $('inp-name').addEventListener('focus', (e) => setTimeout(() => e.target.select(), 30));
    $('inp-name').addEventListener('blur', (e) => { e.target.value = SAVE.name; });
    for (const t of ['custom', 'shop']) $('tabs-' + t).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; Audio.play('click'); this.tab[t] = b.dataset.tab; this.renderTabs(t); t === 'custom' ? this.renderCustom() : this.renderShop(); });
    $('btn-buy').addEventListener('click', () => this.buyOrEquip());
    $('btn-daily').addEventListener('click', () => this.claimDaily());
    $('r-again').addEventListener('click', () => { Audio.play('click'); this.app.startMatch(); });
    $('r-menu').addEventListener('click', () => { Audio.play('click'); this.app.toMenu(); });
    // arrastar para girar o personagem
    let drag = null; const area = (e) => this.cur === 'custom' || this.cur === 'shop' || this.cur === 'menu';
    this.scr('custom').addEventListener('pointerdown', (e) => { if (!e.target.closest('.side-panel,.top-row')) drag = e.clientX; });
    this.scr('shop').addEventListener('pointerdown', (e) => { if (!e.target.closest('.side-panel,.top-row')) drag = e.clientX; });
    window.addEventListener('pointermove', (e) => { if (drag != null && area()) { this.app.menu.drag(e.clientX - drag); drag = e.clientX; } this.app.menu && this.app.menu.pointer((e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2); });
    window.addEventListener('pointerup', () => (drag = null));
    $('cf-no').addEventListener('click', () => this.confirmClose(false)); $('cf-yes').addEventListener('click', () => this.confirmClose(true));
  }

  confirm(title, text) { return new Promise((res) => { $('cf-t').textContent = title; $('cf-p').textContent = text; $('confirm').classList.add('show'); this._cf = res; }); }
  confirmClose(v) { $('confirm').classList.remove('show'); Audio.play(v ? 'click' : 'back'); if (this._cf) this._cf(v); this._cf = null; }

  renderTabs(which) { const el = $('tabs-' + which); el.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab[which])); }

  // ---- personalizar ----
  renderCustom() {
    const box = $('cards-custom'), tab = this.tab.custom; box.innerHTML = '';
    const ms = this.app.menu;
    ms.hideChute && ms.hideChute();
    if (tab === 'char') CHARACTERS.forEach((c) => box.appendChild(card({ name: c.name, sub: c.role, sw: [c.skin, c.hair, OUTFITS[SAVE.outfit].jacket], sel: SAVE.char === c.id, eq: SAVE.char === c.id }, () => { SAVE.char = c.id; save(); ms.setLook({ char: SAVE.char, outfit: SAVE.outfit, chute: SAVE.chute }); Audio.play('click'); this.renderCustom(); })));
    if (tab === 'outfit') OUTFITS.forEach((o) => { const own = SAVE.ownedOutfits.includes(o.id); box.appendChild(card({ name: o.name, sub: own ? 'Desbloqueado' : 'Bloqueado', sw: [o.jacket, o.pants, o.accent], sel: SAVE.outfit === o.id, eq: SAVE.outfit === o.id, locked: !own, price: own ? 0 : o.price }, () => { if (!own) { this.toast('Compre esta roupa na Loja'); Audio.play('deny'); return; } SAVE.outfit = o.id; save(); ms.setLook({ char: SAVE.char, outfit: SAVE.outfit, chute: SAVE.chute }); Audio.play('click'); this.renderCustom(); })); });
    if (tab === 'chute') CHUTES.forEach((c) => { const own = SAVE.ownedChutes.includes(c.id); box.appendChild(card({ name: c.name, sub: own ? 'Desbloqueado' : 'Bloqueado', sw: c.colors, sel: SAVE.chute === c.id, eq: SAVE.chute === c.id, locked: !own, price: own ? 0 : c.price }, () => { if (!own) { this.toast('Compre este paraquedas na Loja'); Audio.play('deny'); return; } SAVE.chute = c.id; save(); ms.setLook({ char: SAVE.char, outfit: SAVE.outfit, chute: SAVE.chute, showChute: c.id }); Audio.play('click'); this.renderCustom(); })); });
    if (tab === 'chute') { ms.showChute(SAVE.chute); ms.frameFor('chute'); } else ms.frameFor('custom');
  }

  // ---- loja ----
  renderShop() {
    const tab = this.tab.shop, list = tab === 'outfit' ? OUTFITS : CHUTES, own = tab === 'outfit' ? SAVE.ownedOutfits : SAVE.ownedChutes, eq = tab === 'outfit' ? SAVE.outfit : SAVE.chute, box = $('cards-shop'); box.innerHTML = '';
    if (this.sel.shop[tab] == null) this.sel.shop[tab] = eq; const sel = this.sel.shop[tab];
    list.forEach((it) => box.appendChild(card({ name: it.name, sub: own.includes(it.id) ? 'Seu' : '', sw: tab === 'outfit' ? [it.jacket, it.pants, it.accent] : it.colors, sel: sel === it.id, eq: eq === it.id, locked: !own.includes(it.id), price: own.includes(it.id) ? 0 : it.price }, () => { this.sel.shop[tab] = it.id; Audio.play('click'); this.previewShop(); this.renderShop(); })));
    this.previewShop(); this.updateBuy();
  }
  previewShop() {
    const tab = this.tab.shop, s = this.sel.shop, ms = this.app.menu; ms.frameFor(tab === 'chute' ? 'chute' : 'shop');
    ms.setLook({ char: SAVE.char, outfit: tab === 'outfit' ? s.outfit : SAVE.outfit, chute: tab === 'chute' ? s.chute : SAVE.chute, showChute: tab === 'chute' ? s.chute : null });
    this.updateBuy();
  }
  updateBuy() {
    const tab = this.tab.shop, list = tab === 'outfit' ? OUTFITS : CHUTES, own = tab === 'outfit' ? SAVE.ownedOutfits : SAVE.ownedChutes, eq = tab === 'outfit' ? SAVE.outfit : SAVE.chute, it = list[this.sel.shop[tab]], b = $('btn-buy');
    if (!it) return; $('shop-name').textContent = it.name; const owned = own.includes(it.id);
    $('shop-sub').textContent = owned ? (eq === it.id ? 'Equipado' : 'Você já possui') : `${it.price} moedas`;
    b.disabled = owned && eq === it.id; b.querySelector ? null : null; b.innerHTML = `<span>${owned ? (eq === it.id ? 'EQUIPADO' : 'EQUIPAR') : 'COMPRAR · ' + it.price}</span>`;
  }
  buyOrEquip() {
    const tab = this.tab.shop, list = tab === 'outfit' ? OUTFITS : CHUTES, own = tab === 'outfit' ? SAVE.ownedOutfits : SAVE.ownedChutes, it = list[this.sel.shop[tab]];
    if (!it) return;
    if (!own.includes(it.id)) {
      if (SAVE.coins < it.price) { this.toast('Moedas insuficientes — jogue partidas para ganhar mais'); Audio.play('deny'); return; }
      SAVE.coins -= it.price; own.push(it.id); Audio.play('buy'); this.toast(it.name + ' desbloqueado!');
    }
    if (tab === 'outfit') SAVE.outfit = it.id; else SAVE.chute = it.id;
    save(); this.coins(); this.renderShop();
  }
  claimDaily() {
    const now = Date.now(), last = SAVE.daily || 0, wait = 20 * 3600 * 1000;
    if (now - last < wait) { this.toast('Próxima recompensa em ' + fmtHM(wait - (now - last))); Audio.play('deny'); return; }
    SAVE.daily = now; SAVE.coins += 100; save(); this.coins(); this.dailyUI(); Audio.play('buy'); this.toast('+100 moedas!');
  }
  dailyUI() { const left = 20 * 3600 * 1000 - (Date.now() - (SAVE.daily || 0)); const b = $('btn-daily'); const ok = left <= 0; b.classList.toggle('gold', ok); $('daily-t').textContent = ok ? 'RECOMPENSA DIÁRIA +100' : 'PRÓXIMA EM ' + fmtHM(left); }

  // ---- configurações ----
  renderSettings() {
    const S = SAVE.settings, el = $('set-panel'), app = this.app;
    const tgl = (k, t, d) => `<div class="row-set"><div><b>${t}</b><small>${d}</small></div><div class="tgl ${S[k] ? 'on' : ''}" data-tgl="${k}"></div></div>`;
    el.innerHTML = `
      <div class="row-set"><div><b>Qualidade gráfica</b><small>Auto ajusta ao seu aparelho</small></div><div class="seg" data-seg="quality">${['auto', 'low', 'medium', 'high'].map((q) => `<button data-v="${q}" class="${S.quality === q ? 'on' : ''}">${q === 'auto' ? 'Auto' : QUALITY[q].label}</button>`).join('')}</div></div>
      <div class="row-set"><div><b>Sensibilidade da câmera</b><small id="v-sens">${S.sens.toFixed(1)}×</small></div><input type="range" min="0.4" max="2.2" step="0.1" value="${S.sens}" data-rng="sens"></div>
      <div class="row-set"><div><b>Volume</b><small id="v-volume">${Math.round(S.volume * 100)}%</small></div><input type="range" min="0" max="1" step="0.05" value="${S.volume}" data-rng="volume"></div>
      ${tgl('music', 'Música', 'Trilha ambiente no menu')}${tgl('aim', 'Auxílio de mira', 'Ajuda leve ao mirar em inimigos')}${tgl('invertY', 'Inverter eixo Y', 'Inverte cima/baixo da câmera')}${tgl('fps', 'Mostrar FPS', 'Contador de quadros na partida')}
      <div class="row-set"><div><b>Apagar progresso</b><small>Zera moedas, roupas e estatísticas</small></div><button class="btn danger small" id="btn-reset">APAGAR</button></div>`;
    el.querySelectorAll('[data-tgl]').forEach((t) => t.addEventListener('click', () => { const k = t.dataset.tgl; S[k] = !S[k]; t.classList.toggle('on', S[k]); save(); Audio.play('click'); if (k === 'music') Audio.music(S.music && this.cur !== 'game'); if (this.app.match) this.app.match.aimAssist = S.aim; }));
    el.querySelectorAll('[data-seg]').forEach((g) => g.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S[g.dataset.seg] = b.dataset.v; g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); save(); Audio.play('click'); app.applyQuality(); }));
    el.querySelectorAll('[data-rng]').forEach((r) => r.addEventListener('input', () => { const k = r.dataset.rng, v = parseFloat(r.value); S[k] = v; $('v-' + k).textContent = k === 'sens' ? v.toFixed(1) + '×' : Math.round(v * 100) + '%'; if (k === 'volume') Audio.setVolume(v); save(); }));
    $('btn-reset').addEventListener('click', async () => { if (await this.confirm('Apagar progresso?', 'Isso remove moedas, itens comprados e estatísticas.')) { resetSave(); this.renderSettings(); this.toast('Progresso apagado'); this.app.menu.setLook({ char: 0, outfit: 0, chute: 0 }); } });
  }

  // ---- carregamento ----
  loading(p, txt) { $('loadbar').style.width = Math.round(p * 100) + '%'; $('loadpct').textContent = Math.round(p * 100) + '%'; if (txt) $('loadtxt').textContent = txt; }
  tip() { $('loadtip').textContent = 'DICA · ' + TIPS[Math.floor(Math.random() * TIPS.length)]; }

  // ---- resultado ----
  result(r) {
    $('res-badge').className = r.win ? '' : 'lose'; $('res-badge').textContent = r.win ? '★' : '#' + r.place;
    $('res-title').textContent = r.win ? 'VITÓRIA!' : 'ELIMINADO';
    $('res-sub').textContent = r.win ? 'Você é o último sobrevivente da Última Zona.' : `Você ficou em #${r.place} de ${r.total} jogadores.`;
    $('r-place').textContent = '#' + r.place; $('r-kills').textContent = r.kills; $('r-dmg').textContent = r.dmg; $('r-time').textContent = fmtTime(r.time); $('r-coins').textContent = '+' + r.coins;
  }
}

function card(o, onclick) {
  const d = document.createElement('button'); d.className = 'card' + (o.sel ? ' sel' : '') + (o.eq ? ' eq' : '') + (o.locked ? ' locked' : '');
  d.innerHTML = `${o.locked ? '<span class="lk"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>' : ''}<div class="sw">${o.sw.map((c) => `<i style="background:${c}"></i>`).join('')}</div><b>${o.name}</b>${o.price ? `<span class="pr"><span class="coin"></span>${o.price}</span>` : `<small>${o.sub || ''}</small>`}`;
  d.addEventListener('click', onclick); return d;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fmtHM = (ms) => { const m = Math.ceil(ms / 60000); return Math.floor(m / 60) + 'h ' + (m % 60) + 'min'; };
