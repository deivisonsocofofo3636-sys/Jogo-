// Telas e navegação: menu, personalizar, loja, configurações, carregamento, resultado. Transições suaves.
import { CHARACTERS, OUTFITS, CHUTES, TIPS, QUALITY, MODES, MODE_LIST, ABILITIES, EMOTES } from './config.js';
import { SAVE, save, resetSave } from './storage.js';
import { ICON } from './templates.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { fmtTime } from './util.js';
import { XH_STYLES, XH_COLORS, XH_HTML, applyXhair } from './xhair.js';
import { levelInfo, ensureMissions, claimMission, POOL, ACH, achDone, addXp } from './progress.js';
import { rankOf, rankBadge, rarityOf, rewards, affordable, installRipple, burst, floatText, Thumbs, fillThumbs } from './menukit.js';

const $ = (id) => document.getElementById(id);
const ALL = ['boot', 'menu', 'custom', 'shop', 'vault', 'profile', 'settings', 'loading', 'game', 'result'];

export class UI {
  constructor(app) {
    this.app = app; this.cur = null; this.stack = []; this.tab = { custom: 'char', shop: 'outfit', prof: 'stats', rank: 'br' }; this.sel = { shop: { outfit: SAVE.outfit, chute: SAVE.chute } }; this.busy = false;
    this.filter = { shop: 'all' }; this.prev = { outfit: null, chute: null }; this.thTok = 0; this.shopFocus = null;
    this.bind(); installRipple(); this.fx();
    setInterval(() => { if (this.cur === 'menu') this.refreshRewards(); }, 15000);
  }

  scr(n) { return $('s-' + n); }
  // aparelhos simples: sem desfoque nem efeitos pesados
  fx() { const low = this.app.qualityKey && this.app.qualityKey() === 'low'; document.documentElement.classList.toggle('lowfx', !!low); }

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
    if (name === 'custom') { ms.frameFor('custom'); this.tab.custom = 'char'; this.prev = { outfit: null, chute: null }; ms.setLook({ char: SAVE.char, outfit: SAVE.outfit, chute: SAVE.chute }); this.renderTabs('custom'); this.renderCustom(); $('inp-name').value = SAVE.name; this.coins(); }
    if (name === 'shop') { ms.frameFor('shop'); this.sel.shop = { outfit: SAVE.outfit, chute: SAVE.chute }; this.filter.shop = 'all'; if (this.shopFocus) { this.tab.shop = this.shopFocus.tab; this.sel.shop[this.shopFocus.tab] = this.shopFocus.id; this.shopFocus = null; } this.renderTabs('shop'); this.renderShop(); this.coins(); this.dailyUI(); }
    if (name === 'profile') { ms.frameFor('menu'); this.tab.prof = o.tab || 'stats'; this.renderTabs('prof'); this.renderProfile(); this.coins(); }
    if (name === 'vault') { ms.frameFor('menu'); this.renderVault(); this.coins(); }
    if (name === 'settings') this.renderSettings();
    if (name === 'menu' || name === 'custom' || name === 'shop' || name === 'settings' || name === 'profile' || name === 'vault') this.app.setMode('menu');
  }

  coins() {
    const prev = this._coins; this._coins = SAVE.coins;
    document.querySelectorAll('.coins-v,#coins').forEach((e) => (e.textContent = SAVE.coins));
    if (prev != null && prev !== SAVE.coins) {
      const chip = document.querySelector('.screen.show .chip.coins'); if (!chip) return; chip.classList.remove('pop'); void chip.offsetWidth; chip.classList.add('pop');
      const r = chip.getBoundingClientRect(), d = SAVE.coins - prev; floatText(r.left + r.width / 2, r.bottom + 4, (d > 0 ? '+' : '') + d, d > 0 ? 'up' : 'down');
    }
  }
  modeUI() {
    const md = MODES[SAVE.mode] || MODES.br; $('mode-name').textContent = md.name.toUpperCase(); $('mode-desc').textContent = md.desc;
    $('sizes').style.visibility = md.sizes ? 'visible' : 'hidden'; $('btn-play').querySelector('span').textContent = md.id === 'train' || md.id === 'free' ? 'ENTRAR' : 'JOGAR';
  }
  sizesUI() { document.querySelectorAll('#sizes button').forEach((b) => b.classList.toggle('on', +b.dataset.n === SAVE.matchSize)); }
  refreshMenu() {
    this.sizesUI(); this.modeUI(); this.coins();
    const L = levelInfo(), R = rankOf(L.lvl), S = SAVE.stats, n = (v, a, b) => v + ' ' + (v === 1 ? a : b), pct = Math.round((L.cur / L.need) * 100);
    $('pname').textContent = SAVE.name; $('avatar').textContent = (SAVE.name[0] || 'J').toUpperCase(); $('lvnum').textContent = L.lvl; $('lvring').style.setProperty('--p', pct);
    $('rankpill').innerHTML = rankBadge(R.i, 'm') + `<span>${R.name}</span>`; $('xpfill').style.width = pct + '%'; $('xptxt').textContent = `${L.cur} / ${L.need} XP`;
    $('pstats').innerHTML = `<span>${n(S.matches, 'partida', 'partidas')}</span><span class="g">${n(S.wins, 'vitória', 'vitórias')}</span><span>${n(S.kills, 'abate', 'abates')}</span>`;
    const C = CHARACTERS[SAVE.char], ab = ABILITIES[SAVE.char] || {}; $('hero-name').textContent = C.name; $('hero-role').textContent = C.role + ' · ' + ab.name;
    this.refreshRewards();
  }
  refreshRewards() {
    const rw = rewards(), st = $('rew-stack'); st.innerHTML = rw.map((r) => `<button class="rew" data-go="${r.go}"${r.tab ? ` data-tab="${r.tab}"` : ''}>${r.ico === 'coin' ? '<span class="coin"></span>' : ICON[r.ico]}<span>${r.label}</span></button>`).join('');
    const set = (id, v) => { const e = $(id); e.textContent = v || ''; e.classList.toggle('on', !!v); };
    set('bdg-vault', rw.some((r) => r.id === 'crate') ? '!' : ''); set('bdg-miss', (rw.find((r) => r.id === 'miss') || {}).n || ''); const aff = affordable(); set('bdg-shop', rw.some((r) => r.id === 'daily') ? '!' : aff || '');
  }

  toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this._t); this._t = setTimeout(() => e.classList.remove('on'), 1900); }

  bind() {
    document.addEventListener('click', (e) => {
      const g = e.target.closest('[data-go]'); if (g) { Audio.unlock(); Audio.play('click'); this.go(g.dataset.go, { tab: g.dataset.tab }); return; }
      const mp = e.target.closest('[data-mode]'); if (mp) { Audio.unlock(); Audio.play('click'); const i = MODE_LIST.indexOf(SAVE.mode), n = MODE_LIST.length; SAVE.mode = MODE_LIST[(i + +mp.dataset.mode + n * 2) % n]; save(); this.modeUI(); return; }
      if (e.target.closest('[data-back]')) { Audio.play('back'); if (this.settingsOver) this.closeSettingsOver(); else this.back(); }
    });
    $('sizes').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; Audio.unlock(); Audio.play('click'); SAVE.matchSize = +b.dataset.n; save(); this.sizesUI();
      if (SAVE.matchSize === 50 && this.app.qualityKey() === 'low') this.toast('50 jogadores exige um aparelho forte; se travar, use 25');
    });
    $('btn-play').addEventListener('click', () => { Audio.unlock(); Audio.play('click'); this.app.startMatch(); });
    $('inp-name').addEventListener('input', (e) => { SAVE.name = e.target.value.replace(/[<>&]/g, '').slice(0, 14) || 'Jogador'; save(); });
    $('inp-name').addEventListener('keydown', (e) => e.stopPropagation());
    $('inp-name').addEventListener('focus', (e) => setTimeout(() => e.target.select(), 30));
    $('inp-name').addEventListener('blur', (e) => { e.target.value = SAVE.name; });
    $('tabs-prof').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; Audio.play('click'); this.tab.prof = b.dataset.tab; this.renderTabs('prof'); this.renderProfile(); });
    $('btn-crate-free').addEventListener('click', () => this.openCrate(false)); $('btn-crate-buy').addEventListener('click', () => this.openCrate(true));
    for (const t of ['custom', 'shop']) $('tabs-' + t).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; Audio.play('click'); this.tab[t] = b.dataset.tab; this.renderTabs(t);
      if (t === 'custom') { if (this.prev.outfit != null || this.prev.chute != null) { this.prev = { outfit: null, chute: null }; this.app.menu.setLook({ char: SAVE.char, outfit: SAVE.outfit, chute: SAVE.chute }); } this.renderCustom(); } else this.renderShop(); });
    $('shop-filter').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; Audio.play('click'); this.filter.shop = b.dataset.f; this.renderShop(); });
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
  th() { if (!this._th) { this._th = new Thumbs(this.app.renderer); THUMBS = this._th; } return this._th; }
  setPlate(p) {
    $('pc-name').textContent = p.name; $('pc-rar').innerHTML = p.tag || ''; $('pc-sub').textContent = p.sub || ''; $('ability').innerHTML = p.info || '';
    const b = $('pc-act'); b.hidden = !p.act; if (p.act) { b.innerHTML = `${ICON.shop}<span>${p.act.t}</span>`; b.onclick = p.act.fn; }
  }
  renderCustom() {
    const box = $('cards-custom'), tab = this.tab.custom, ms = this.app.menu, st = box.scrollTop; box.innerHTML = '';
    ms.hideChute && ms.hideChute();
    const tok = ++this.thTok, TT = { char: 'PERSONAGENS', outfit: 'ROUPAS', chute: 'PARAQUEDAS', emote: 'EMOTES' };
    $('cat-title').textContent = TT[tab]; const ab = ABILITIES[SAVE.char] || {}, C = CHARACTERS[SAVE.char];
    const look = (o = {}) => ms.setLook({ char: SAVE.char, outfit: o.outfit != null ? o.outfit : SAVE.outfit, chute: SAVE.chute });
    const tag = (r, extra = '') => `<span class="rar r-${r.k}">${r.n}</span>${extra}`;
    if (tab === 'emote') {
      $('cat-count').textContent = EMOTES.length + ' emotes';
      EMOTES.forEach((e, i) => box.appendChild(card({ name: e.name, sub: 'Tecla ' + (i + 6), sw: [], icon: ICON.smile, sel: false, eq: false }, () => { ms.playEmote(e.id); Audio.play('click'); })));
      this.setPlate({ name: 'Emotes', tag: '<span class="rar r-base">GRÁTIS</span>', sub: 'Toque para ver no seu personagem', info: '<b>NA PARTIDA</b><small>Botão de rosto, tecla B ou teclas 6 a 9. Mexer-se, atirar ou pular cancela.</small>' });
    }
    if (tab === 'char') {
      $('cat-count').textContent = CHARACTERS.length + ' personagens';
      CHARACTERS.forEach((c) => box.appendChild(card({ name: c.name, sub: ABILITIES[c.id].name, th: `char,${c.id},${SAVE.outfit},`, sw: [c.skin, c.hair, OUTFITS[SAVE.outfit].jacket], sel: SAVE.char === c.id, eq: SAVE.char === c.id }, () => { if (SAVE.char === c.id) { ms.playEmote('wave'); Audio.play('click'); return; } SAVE.char = c.id; save(); look(); Audio.play('click'); this.renderCustom(); })));
      this.setPlate({ name: C.name, tag: '<span class="rar r-base">EQUIPADO</span>', sub: C.role, info: `<b>${ab.name}</b><small>${ab.desc}</small>` });
    }
    if (tab === 'outfit') {
      const shown = this.prev.outfit != null ? this.prev.outfit : SAVE.outfit; $('cat-count').textContent = `${SAVE.ownedOutfits.length} / ${OUTFITS.length} seus`;
      OUTFITS.forEach((o) => { const own = SAVE.ownedOutfits.includes(o.id); box.appendChild(card({ name: o.name, sub: own ? (SAVE.outfit === o.id ? 'Equipado' : 'Seu') : '', rar: rarityOf(o.price), th: `outfit,${o.id},,${SAVE.char}`, sw: [o.jacket, o.pants, o.accent], sel: shown === o.id, eq: SAVE.outfit === o.id, locked: !own, price: own ? 0 : o.price }, () => {
        Audio.play('click'); if (!own) { this.prev.outfit = o.id; look({ outfit: o.id }); this.renderCustom(); return; }
        this.prev.outfit = null; SAVE.outfit = o.id; save(); look(); this.renderCustom(); }, tok)); });
      const o = OUTFITS[shown], own = SAVE.ownedOutfits.includes(o.id);
      this.setPlate({ name: o.name, tag: tag(rarityOf(o.price), SAVE.outfit === o.id ? '<span class="rar r-eq">EQUIPADO</span>' : ''), sub: own ? (SAVE.outfit === o.id ? 'Equipado agora' : 'Toque no cartão para equipar') : `Bloqueado · ${o.price} moedas`, info: own ? '' : '<small>Você está só visualizando. Compre na Loja para usar nas partidas.</small>', act: own ? null : { t: 'COMPRAR NA LOJA', fn: () => { this.shopFocus = { tab: 'outfit', id: o.id }; this.go('shop'); } } });
    }
    if (tab === 'chute') {
      const shown = this.prev.chute != null ? this.prev.chute : SAVE.chute; $('cat-count').textContent = `${SAVE.ownedChutes.length} / ${CHUTES.length} seus`;
      CHUTES.forEach((c) => { const own = SAVE.ownedChutes.includes(c.id); box.appendChild(card({ name: c.name, sub: own ? (SAVE.chute === c.id ? 'Equipado' : 'Seu') : '', rar: rarityOf(c.price), th: `chute,${c.id},,`, sw: c.colors, sel: shown === c.id, eq: SAVE.chute === c.id, locked: !own, price: own ? 0 : c.price }, () => {
        Audio.play('click'); if (!own) { this.prev.chute = c.id; this.renderCustom(); return; }
        this.prev.chute = null; SAVE.chute = c.id; save(); look(); this.renderCustom(); }, tok)); });
      const c = CHUTES[shown], own = SAVE.ownedChutes.includes(c.id);
      this.setPlate({ name: c.name, tag: tag(rarityOf(c.price), SAVE.chute === c.id ? '<span class="rar r-eq">EQUIPADO</span>' : ''), sub: own ? (SAVE.chute === c.id ? 'Equipado agora' : 'Toque no cartão para equipar') : `Bloqueado · ${c.price} moedas`, info: own ? '' : '<small>Você está só visualizando. Compre na Loja para usar nas partidas.</small>', act: own ? null : { t: 'COMPRAR NA LOJA', fn: () => { this.shopFocus = { tab: 'chute', id: c.id }; this.go('shop'); } } });
    }
    if (tab === 'chute') { ms.showChute(this.prev.chute != null ? this.prev.chute : SAVE.chute); ms.frameFor('chute'); } else ms.frameFor('custom');
    box.scrollTop = st; fillThumbs(box, this.th(), tok);
  }

  // ---- loja ----
  renderShop() {
    const tab = this.tab.shop, list = tab === 'outfit' ? OUTFITS : CHUTES, own = tab === 'outfit' ? SAVE.ownedOutfits : SAVE.ownedChutes, eq = tab === 'outfit' ? SAVE.outfit : SAVE.chute, box = $('cards-shop'), st = box.scrollTop, flt = this.filter.shop || 'all', tok = ++this.thTok; box.innerHTML = '';
    if (this.sel.shop[tab] == null) this.sel.shop[tab] = eq; const sel = this.sel.shop[tab];
    const items = list.filter((it) => flt === 'all' || (flt === 'own' && own.includes(it.id)) || (flt === 'lock' && !own.includes(it.id)) || (flt === 'can' && !own.includes(it.id) && it.price <= SAVE.coins));
    document.querySelectorAll('#shop-filter .fchip').forEach((b) => b.classList.toggle('on', b.dataset.f === flt)); $('shop-count').textContent = `${own.length} / ${list.length} seus`;
    if (!items.length) box.innerHTML = '<p class="empty">Nenhum item neste filtro.</p>';
    items.forEach((it) => box.appendChild(card({ name: it.name, sub: own.includes(it.id) ? (eq === it.id ? 'Equipado' : 'Seu') : '', rar: rarityOf(it.price), th: tab === 'outfit' ? `outfit,${it.id},,${SAVE.char}` : `chute,${it.id},,`, sw: tab === 'outfit' ? [it.jacket, it.pants, it.accent] : it.colors, sel: sel === it.id, eq: eq === it.id, locked: !own.includes(it.id), price: own.includes(it.id) ? 0 : it.price }, () => { this.sel.shop[tab] = it.id; Audio.play('click'); this.renderShop(); })));
    box.scrollTop = st; this.previewShop(); fillThumbs(box, this.th(), tok);
  }
  previewShop() {
    const tab = this.tab.shop, s = this.sel.shop, ms = this.app.menu; ms.frameFor(tab === 'chute' ? 'chute' : 'shop');
    ms.setLook({ char: SAVE.char, outfit: tab === 'outfit' ? s.outfit : SAVE.outfit, chute: tab === 'chute' ? s.chute : SAVE.chute, showChute: tab === 'chute' ? s.chute : null });
    this.updateBuy();
  }
  updateBuy() {
    const tab = this.tab.shop, list = tab === 'outfit' ? OUTFITS : CHUTES, own = tab === 'outfit' ? SAVE.ownedOutfits : SAVE.ownedChutes, eq = tab === 'outfit' ? SAVE.outfit : SAVE.chute, it = list[this.sel.shop[tab]], b = $('btn-buy');
    if (!it) return; const owned = own.includes(it.id), R = rarityOf(it.price), left = SAVE.coins - it.price;
    $('shop-name').textContent = it.name; $('shop-rar').innerHTML = `<span class="rar r-${R.k}">${R.n}</span>`;
    $('shop-sub').textContent = owned ? (eq === it.id ? 'Equipado' : 'Você já possui') : `${it.price} moedas`;
    $('shop-price').textContent = owned ? 'SEU' : it.price; $('plate-shop').classList.toggle('owned', owned); $('plate-shop').classList.toggle('poor', !owned && left < 0);
    $('shop-bal').textContent = owned ? '' : left >= 0 ? `Sobram ${left}` : `Faltam ${-left}`; $('shop-alt').hidden = owned || left >= 0;
    b.disabled = owned && eq === it.id; b.innerHTML = `<span>${owned ? (eq === it.id ? 'EQUIPADO' : 'EQUIPAR') : 'COMPRAR · ' + it.price}</span>`;
  }
  buyOrEquip() {
    const tab = this.tab.shop, list = tab === 'outfit' ? OUTFITS : CHUTES, own = tab === 'outfit' ? SAVE.ownedOutfits : SAVE.ownedChutes, it = list[this.sel.shop[tab]], btn = $('btn-buy');
    if (!it) return; let bought = false;
    if (!own.includes(it.id)) {
      if (SAVE.coins < it.price) { this.toast('Moedas insuficientes. Jogue partidas, abra o Cofre ou resgate missões'); Audio.play('deny'); const p = $('plate-shop'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); return; }
      SAVE.coins -= it.price; own.push(it.id); bought = true; Audio.play('buy'); this.toast(it.name + ' desbloqueado!');
    } else Audio.play('click');
    if (tab === 'outfit') SAVE.outfit = it.id; else SAVE.chute = it.id;
    save(); this.coins(); this.renderShop(); this.refreshRewards();
    const r = btn.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, bought ? 'gold' : 'green'); this.app.menu.celebrate && this.app.menu.celebrate(bought);
    const p = $('plate-shop'); p.classList.remove('stamp'); void p.offsetWidth; p.classList.add('stamp');
  }
  claimDaily() {
    const now = Date.now(), last = SAVE.daily || 0, wait = 20 * 3600 * 1000;
    if (now - last < wait) { this.toast('Próxima recompensa em ' + fmtHM(wait - (now - last))); Audio.play('deny'); return; }
    SAVE.daily = now; SAVE.coins += 100; save(); this.coins(); this.dailyUI(); this.refreshRewards(); Audio.play('buy'); this.toast('+100 moedas!'); const q = $('btn-daily').getBoundingClientRect(); burst(q.left + q.width / 2, q.top + q.height / 2);
  }
  dailyUI() { const left = 20 * 3600 * 1000 - (Date.now() - (SAVE.daily || 0)); const b = $('btn-daily'); const ok = left <= 0; b.classList.toggle('gold', ok); $('daily-t').textContent = ok ? 'RECOMPENSA DIÁRIA +100' : 'PRÓXIMA EM ' + fmtHM(left); }

  // ---- perfil ----
  renderProfile() {
    const L = levelInfo(), R = rankOf(L.lvl), S = SAVE.stats, ms = ensureMissions(), el = $('prof-body');
    const mins = Math.floor((S.time || 0) / 60), tm = mins >= 60 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'min' : mins + ' min';
    const acc = S.shots ? Math.round((S.hits / S.shots) * 100) + '%' : '—', wr = S.matches ? Math.round((S.wins / S.matches) * 100) + '%' : '—';
    const cell = (v, t, cls = '') => `<div class="${cls}"><b>${v}</b><small>${t}</small></div>`;
    // cartão de patente (sempre visível ao lado)
    const left = R.next ? R.next.lvl - L.lvl : 0;
    $('rank-card').innerHTML = `<div class="rc-badge">${rankBadge(R.i, 'p')}</div><b class="rc-name">${R.name}</b><small class="rc-lv">NÍVEL ${L.lvl} · ${SAVE.name}</small>
      <div class="xpbar"><i style="width:${(L.cur / L.need) * 100}%"></i></div><small>${L.cur} / ${L.need} XP para o nível ${L.lvl + 1}</small>
      <div class="rc-next">${R.next ? `Próxima patente: <b>${R.next.name}</b><br>nível ${R.next.lvl} (faltam ${left} ${left === 1 ? 'nível' : 'níveis'})` : '<b>Patente máxima!</b>'}</div><div class="xpbar thin gold"><i style="width:${R.pct}%"></i></div>
      <div class="rc-stats">${cell(S.wins, 'VITÓRIAS')}${cell(S.kills, 'ABATES')}${cell(acc, 'PRECISÃO')}</div>`;
    const miss = ms.list.map((m, i) => {
      const d = POOL.find((p) => p.id === m.id), done = m.prog >= m.g, pct = Math.min(100, (m.prog / m.g) * 100), shown = m.id === 'time' || m.id === 'dmg' ? Math.floor(m.prog) : Math.round(m.prog);
      return `<div class="mis ${done ? 'done' : ''} ${m.claimed ? 'got' : ''}"><div class="mt"><b>${d.txt(m.g)}</b><small>${m.claimed ? 'Resgatada' : shown + ' / ' + m.g + ' · ' + m.reward + ' moedas + 40 XP'}</small><div class="xpbar"><i style="width:${pct}%"></i></div></div>${m.claimed ? `<span class="okmark">${ICON.check}</span>` : `<button class="btn ${done ? 'primary' : ''}" data-claim="${i}" ${done ? '' : 'disabled'}>RESGATAR</button>`}</div>`;
    }).join('');
    const MN = { br: 'Battle Royale', squad: 'Squad 4x4', zombie: 'Zumbi' }, MS = { br: 'BR', squad: '4x4', zombie: 'ZB', train: 'TR', free: 'LV' };
    const histRow = (h, full) => { const md = h.mode || 'br', tag = md === 'zombie' ? 'ONDA ' + (h.wave || 0) : h.win ? '★ 1º' : '#' + h.place; return `<div class="hrow ${h.win ? 'win' : ''}"><i class="hm">${MS[md] || 'BR'}</i><b class="${h.win ? 'w' : ''}">${tag}</b><span>${MODES[md] ? MODES[md].name : 'Partida'}${h.total ? ' · ' + h.total + (h.total === 1 ? ' jogador' : ' jogadores') : ''} · ${h.kills} ${h.kills === 1 ? 'abate' : 'abates'}</span><small>${fmtTime(h.time)}${full && h.t ? ' · ' + ago(h.t) : ''}</small></div>`; };
    const hist = SAVE.history || [], none = '<small class="empty">Nenhuma partida ainda. Jogue para registrar o histórico.</small>';
    const tab = this.tab.prof;
    if (tab === 'stats') {
      const mx = Math.max(1, ...['br', 'squad', 'zombie', 'train', 'free'].map((k) => (S.modes || {})[k] || 0));
      const modes = ['br', 'squad', 'zombie', 'train', 'free'].map((k) => { const v = (S.modes || {})[k] || 0; return `<div class="mbar"><span>${MODES[k].name}</span><div class="xpbar thin"><i style="width:${(v / mx) * 100}%"></i></div><b>${v}</b></div>`; }).join('');
      el.innerHTML = `<div class="pcard"><h4>RESUMO</h4><div class="sgrid g4">${cell(S.matches, 'PARTIDAS')}${cell(S.wins, 'VITÓRIAS')}${cell(wr, 'TAXA DE VITÓRIA')}${cell(S.best ? '#' + S.best : '—', 'MELHOR POSIÇÃO')}</div></div>
        <div class="pcard"><h4>COMBATE</h4><div class="sgrid">${cell(S.kills, 'ABATES')}${cell(S.dmg || 0, 'DANO TOTAL')}${cell(acc, 'PRECISÃO')}${cell(S.heads || 0, 'NA CABEÇA')}${cell(S.shots || 0, 'TIROS')}${cell(tm, 'TEMPO JOGADO')}</div></div>
        <div class="pcard"><h4>PARTIDAS POR MODO</h4><div class="mbars">${modes}</div></div>
        <div class="pcard"><h4>EXTRAS</h4><div class="sgrid">${cell(S.bestWave || 0, 'MELHOR ONDA')}${cell(S.zkills || 0, 'ZUMBIS')}${cell(S.chests || 0, 'BAÚS')}${cell(S.vaults || 0, 'COFRES')}${cell(S.drops || 0, 'SUPRIMENTOS')}${cell(S.emotes || 0, 'EMOTES')}</div></div>
        <div class="pcard"><h4>ÚLTIMAS PARTIDAS</h4><div class="hist">${hist.slice(0, 5).map((h) => histRow(h, false)).join('') || none}</div>${hist.length > 5 ? '<button class="btn small" data-ptab="hist">VER HISTÓRICO COMPLETO</button>' : ''}</div>`;
    } else if (tab === 'missions') {
      const claim = ms.list.filter((m) => m.prog >= m.g && !m.claimed).length;
      el.innerHTML = `<div class="pcard"><h4>MISSÕES DO DIA${claim ? ` · ${claim} PRONTA${claim > 1 ? 'S' : ''}` : ''}</h4>${miss}</div>`;
    } else if (tab === 'ach') {
      const done = ACH.filter(achDone).length;
      el.innerHTML = `<div class="pcard"><h4>CONQUISTAS · ${done} / ${ACH.length}</h4><div class="xpbar gold"><i style="width:${(done / ACH.length) * 100}%"></i></div><div class="achgrid">${ACH.map((a) => { const ok = achDone(a), pr = a.prog ? a.prog() : null, pct = ok ? 100 : pr ? Math.min(100, (pr[0] / pr[1]) * 100) : 0; return `<div class="ach ${ok ? 'ok' : ''}"><span class="am">${ok ? ICON.medal : ICON.lock}</span><div class="at"><b>${a.name}</b><small>${a.desc}</small><div class="xpbar"><i style="width:${pct}%"></i></div><em>${ok ? 'Desbloqueada' : (pr ? Math.min(pr[0], pr[1]) + ' / ' + pr[1] + ' · ' : '') + '+' + a.reward + ' moedas'}</em></div></div>`; }).join('')}</div></div>`;
    } else if (tab === 'rank') {
      const k = this.tab.rank || 'br', B = (SAVE.board && SAVE.board[k]) || [];
      const sub = (e) => `${k === 'zombie' ? 'Onda ' + e.wave : e.win ? 'Vitória' : '#' + e.place + ' de ' + e.total} · ${e.kills} abates · ${fmtTime(e.time)}`;
      const pod = B.length ? `<div class="podium">${[1, 0, 2].filter((i) => B[i]).map((i) => `<div class="pd p${i + 1}"><em>${B[i].score}</em><b>${B[i].name || 'Jogador'}</b><small>${sub(B[i])}</small><div class="step">${i + 1}º</div></div>`).join('')}</div>` : '';
      const rows = B.slice(3).map((e, i) => `<div class="rk"><b>${i + 4}º</b><span><strong>${e.name || 'Jogador'}</strong><small>${sub(e)}</small></span><em>${e.score}</em></div>`).join('');
      el.innerHTML = `<div class="pcard"><div class="tabs rk-tabs">${Object.keys(MN).map((q) => `<button data-rk="${q}" class="${q === k ? 'on' : ''}">${MN[q]}</button>`).join('')}</div><h4>MELHORES PARTIDAS NESTE APARELHO</h4>${pod}<div class="rklist">${rows}</div>${B.length ? '' : '<small class="empty">Ninguém no ranking ainda. Termine uma partida neste modo para entrar.</small>'}</div>`;
      el.querySelectorAll('[data-rk]').forEach((b) => b.addEventListener('click', () => { Audio.play('click'); this.tab.rank = b.dataset.rk; this.renderProfile(); }));
    } else if (tab === 'hist') {
      const w = hist.filter((h) => h.win).length, kk = hist.reduce((a, h) => a + (h.kills || 0), 0);
      el.innerHTML = `<div class="pcard"><h4>HISTÓRICO · ÚLTIMAS ${hist.length} PARTIDAS</h4>${hist.length ? `<div class="hsum"><span><b>${w}</b> vitórias</span><span><b>${kk}</b> abates</span><span><b>${hist.length ? (kk / hist.length).toFixed(1) : 0}</b> abates por partida</span></div>` : ''}<div class="hist full">${hist.map((h) => histRow(h, true)).join('') || none}</div></div>`;
    }
    el.querySelectorAll('[data-ptab]').forEach((b) => b.addEventListener('click', () => { Audio.play('click'); this.tab.prof = b.dataset.ptab; this.renderTabs('prof'); this.renderProfile(); }));
    el.querySelectorAll('[data-claim]').forEach((b) => b.addEventListener('click', () => {
      const r = claimMission(+b.dataset.claim); if (!r) return; Audio.play('buy'); this.toast(`+${r.coins} moedas · +${r.xp} XP` + (r.up ? ` · Nível ${r.lvl}!` : '')); const q = b.getBoundingClientRect(); burst(q.left + q.width / 2, q.top + q.height / 2); this.coins(); this.renderProfile(); this.refreshMenu();
    }));
    el.scrollTop = 0;
  }

  // ---- cofre: prêmio diário grátis ou cofre reforçado por moedas ----
  renderVault() {
    const left = 20 * 3600 * 1000 - (Date.now() - (SAVE.crateAt || 0)), ok = left <= 0, f = $('btn-crate-free');
    f.classList.toggle('gold', ok); f.disabled = !ok || !!this.crateBusy; $('crate-free-t').textContent = ok ? 'ABRIR GRÁTIS' : 'PRÓXIMO EM ' + fmtHM(left);
    $('btn-crate-buy').disabled = SAVE.coins < 150 || !!this.crateBusy;
  }
  async openCrate(premium) {
    if (this.crateBusy) return;
    if (premium ? SAVE.coins < 150 : Date.now() - (SAVE.crateAt || 0) < 20 * 3600 * 1000) { this.toast(premium ? 'Moedas insuficientes' : 'O cofre diário ainda não está pronto'); return; }
    this.crateBusy = true; if (premium) SAVE.coins -= 150; else SAVE.crateAt = Date.now(); save(); this.coins(); this.renderVault();
    const c = $('crate3d'), res = $('crate-res'); res.innerHTML = '<small>Abrindo…</small>'; c.className = 'crate shake'; Audio.play('click'); await wait(1150); c.className = 'crate open';
    const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1)), r = Math.random(), pool = [...OUTFITS.filter((o) => !SAVE.ownedOutfits.includes(o.id)).map((o) => ({ t: 'outfit', o })), ...CHUTES.filter((x) => !SAVE.ownedChutes.includes(x.id)).map((o) => ({ t: 'chute', o }))];
    const pSkin = premium ? 0.4 : 0.15, pXp = premium ? 0.25 : 0.3; let title, sub = '', sw = null;
    if (r < pSkin && pool.length) { const pk = pool[Math.floor(Math.random() * pool.length)]; (pk.t === 'outfit' ? SAVE.ownedOutfits : SAVE.ownedChutes).push(pk.o.id); title = (pk.t === 'outfit' ? 'Roupa: ' : 'Paraquedas: ') + pk.o.name; sub = 'Novo item desbloqueado! Equipe em Personagem.'; sw = pk.t === 'outfit' ? [pk.o.jacket, pk.o.pants, pk.o.accent] : pk.o.colors; }
    else if (r < pSkin + pXp) { const xp = premium ? rnd(80, 200) : rnd(40, 100), o = addXp(xp); title = '+' + xp + ' XP'; sub = o.up ? `Nível ${o.lvl}! +${o.coins} moedas` : 'Experiência para o seu nível'; }
    else { const co = premium ? rnd(120, 320) : rnd(60, 140); SAVE.coins += co; title = '+' + co + ' moedas'; sub = 'Direto para a sua carteira'; }
    save(); this.coins(); Audio.play('buy');
    res.innerHTML = `${sw ? `<div class="sw">${sw.map((c) => `<i style="background:${c}"></i>`).join('')}</div>` : ''}<b>${title}</b><small>${sub}</small>`; res.classList.remove('pop'); void res.offsetWidth; res.classList.add('pop');
    await wait(500); this.crateBusy = false; this.renderVault(); this.refreshMenu();
  }

  // ---- configurações ----
  renderSettings() {
    const S = SAVE.settings, el = $('set-panel'), app = this.app;
    const tgl = (k, t, d) => `<div class="row-set"><div><b>${t}</b><small>${d}</small></div><div class="tgl ${S[k] ? 'on' : ''}" data-tgl="${k}"></div></div>`;
    el.innerHTML = `
      <div class="row-set"><div><b>Qualidade gráfica</b><small>Auto ajusta ao seu aparelho</small></div><div class="seg" data-seg="quality">${['auto', 'low', 'medium', 'high'].map((q) => `<button data-v="${q}" class="${S.quality === q ? 'on' : ''}">${q === 'auto' ? 'Auto' : QUALITY[q].label}</button>`).join('')}</div></div>
      <div class="row-set"><div><b>Controles</b><small>Auto troca sozinho entre toque e teclado/mouse</small></div><div class="seg" data-seg="ctrl">${[['auto', 'Auto'], ['touch', 'Toque'], ['kbm', 'Teclado e mouse']].map(([v, t]) => `<button data-v="${v}" class="${(S.ctrl || 'auto') === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
      <div class="row-set"><div><b>Sensibilidade da câmera</b><small id="v-sens">${S.sens.toFixed(1)}×</small></div><input type="range" min="0.4" max="2.2" step="0.1" value="${S.sens}" data-rng="sens"></div>
      <div class="row-set"><div><b>Volume</b><small id="v-volume">${Math.round(S.volume * 100)}%</small></div><input type="range" min="0" max="1" step="0.05" value="${S.volume}" data-rng="volume"></div>
      ${tgl('music', 'Música', 'Trilha ambiente no menu')}${tgl('aim', 'Auxílio de mira', 'Ajuda leve ao mirar em inimigos')}${tgl('invertY', 'Inverter eixo Y', 'Inverte cima/baixo da câmera')}${tgl('fps', 'Mostrar FPS', 'Contador de quadros na partida')}
      <div class="xh-sec"><h4>MIRA</h4>
        <div class="xh-prevs"><div class="xh-prev"><div class="xh" id="xh-p1">${XH_HTML}</div><small>Mira</small></div><div class="xh-prev"><div class="xh" id="xh-p2">${XH_HTML}</div><small>Sobre inimigo</small></div></div>
        <div class="row-set"><div><b>Estilo</b><small>Formato da mira</small></div><div class="seg" id="xh-style">${XH_STYLES.map(([v, t]) => `<button data-v="${v}" class="${S.xStyle === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
        <div class="row-set"><div><b>Cor</b><small>Fica vermelha sobre inimigos</small></div><div class="sws" id="xh-color">${XH_COLORS.map((c) => `<button class="sw ${S.xColor === c ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}</div></div>
        <div class="row-set"><div><b>Tamanho</b><small id="v-xSize">${S.xSize.toFixed(1)}×</small></div><input type="range" min="0.6" max="2" step="0.1" value="${S.xSize}" data-xr="xSize"></div>
        <div class="row-set"><div><b>Opacidade</b><small id="v-xOp">${Math.round(S.xOp * 100)}%</small></div><input type="range" min="0.3" max="1" step="0.05" value="${S.xOp}" data-xr="xOp"></div>
        ${tgl('xDyn', 'Mira dinâmica', 'Abre ao correr, pular e atirar, como o espalhamento real da arma')}${tgl('xEnemy', 'Mira vermelha', 'Muda de cor quando há um inimigo sob a mira')}${tgl('xHit', 'Marcador de acerto', 'X ao acertar e número do dano')}
      </div>
      <div class="keys"><h4>TECLADO E MOUSE</h4><dl>${[['Mover', 'W A S D'], ['Correr', 'Shift'], ['Pular / saltar / paraquedas', 'Espaço'], ['Agachar', 'C ou Ctrl'], ['Atirar', 'Botão esquerdo'], ['Mirar (segurar)', 'Botão direito'], ['Recarregar', 'R'], ['Trocar de arma', '1, 2 ou roda'], ['Pegar item / veículo', 'E ou F'], ['Curar automático', 'Q'], ['Atadura, kit, energia', '3, 4, 5'], ['Granada', 'G'], ['Mochila', 'Tab ou I'], ['Mapa', 'M'], ['Câmera do avião', 'T'], ['Freio de mão (veículo)', 'Espaço'], ['Pausar', 'Esc']].map(([a, k]) => `<div><dt>${a}</dt><dd>${k}</dd></div>`).join('')}</dl></div>
      <div class="row-set"><div><b>Apagar progresso</b><small>Zera moedas, roupas e estatísticas</small></div><button class="btn danger small" id="btn-reset">APAGAR</button></div>`;
    el.querySelectorAll('[data-tgl]').forEach((t) => t.addEventListener('click', () => { const k = t.dataset.tgl; S[k] = !S[k]; t.classList.toggle('on', S[k]); save(); Audio.play('click'); if (k === 'music') Audio.music(S.music && this.cur !== 'game'); if (this.app.match) this.app.match.aimAssist = S.aim; }));
    el.querySelectorAll('[data-seg]').forEach((g) => g.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S[g.dataset.seg] = b.dataset.v; g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); save(); Audio.play('click'); if (g.dataset.seg === 'quality') this.fx(); if (g.dataset.seg === 'ctrl') Input.applyMode(); else app.applyQuality(); }));
    el.querySelectorAll('[data-rng]').forEach((r) => r.addEventListener('input', () => { const k = r.dataset.rng, v = parseFloat(r.value); S[k] = v; $('v-' + k).textContent = k === 'sens' ? v.toFixed(1) + '×' : Math.round(v * 100) + '%'; if (k === 'volume') Audio.setVolume(v); save(); }));
    // mira: prévia ao vivo e aplicação imediata no HUD
    const xhRefresh = () => {
      for (const id of ['xh-p1', 'xh-p2']) applyXhair($(id), S);
      $('xh-p2').classList.toggle('on-enemy', !!S.xEnemy); if (app.hud) applyXhair(app.hud.el.cross, S);
    };
    xhRefresh(); clearInterval(this._xhT); this._xhK = false;
    this._xhT = setInterval(() => { const a = $('xh-p1'); if (!a) { clearInterval(this._xhT); return; } this._xhK = !this._xhK; a.style.setProperty('--g', (S.xDyn && this._xhK ? 20 : 6) + 'px'); $('xh-p2').style.setProperty('--g', '6px'); }, 1100);
    $('xh-style').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.xStyle = b.dataset.v; $('xh-style').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); save(); Audio.play('click'); xhRefresh(); });
    $('xh-color').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.xColor = b.dataset.c; $('xh-color').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); save(); Audio.play('click'); xhRefresh(); });
    el.querySelectorAll('[data-xr]').forEach((r) => r.addEventListener('input', () => { const k = r.dataset.xr, v = parseFloat(r.value); S[k] = v; $('v-' + k).textContent = k === 'xSize' ? v.toFixed(1) + '×' : Math.round(v * 100) + '%'; save(); xhRefresh(); }));
    el.querySelectorAll('[data-tgl^="x"]').forEach((t) => t.addEventListener('click', xhRefresh));
    $('btn-reset').addEventListener('click', async () => { if (await this.confirm('Apagar progresso?', 'Isso remove moedas, itens comprados e estatísticas.')) { resetSave(); this.renderSettings(); this.toast('Progresso apagado'); this.app.menu.setLook({ char: 0, outfit: 0, chute: 0 }); } });
  }

  // ---- carregamento ----
  loading(p, txt) { $('loadbar').style.width = Math.round(p * 100) + '%'; $('loadpct').textContent = Math.round(p * 100) + '%'; if (txt) $('loadtxt').textContent = txt; }
  tip() { $('loadtip').textContent = 'DICA · ' + TIPS[Math.floor(Math.random() * TIPS.length)]; }

  // ---- resultado ----
  result(r) {
    const win = !!r.win; $('res-badge').className = win ? '' : 'lose'; $('res-badge').textContent = r.badge != null ? r.badge : win ? '★' : '#' + r.place;
    $('res-title').textContent = r.title || (win ? 'VITÓRIA!' : 'ELIMINADO'); $('res-sub').textContent = r.sub || '';
    $('r-xp').textContent = '+' + r.xp + ' XP'; $('r-lvl').textContent = r.up ? `NÍVEL ${r.lvl}! +${r.lvlCoins} moedas` : `Nível ${r.lvl}`;
    $('r-place').textContent = r.placeCell != null ? r.placeCell : '#' + r.place; $('r-place-l').textContent = r.placeLbl || 'POSIÇÃO'; $('r-kills').textContent = r.kills; $('r-dmg').textContent = r.dmg; $('r-time').textContent = fmtTime(r.time); $('r-acc').textContent = r.acc == null ? '—' : r.acc + '%'; $('r-coins').textContent = '+' + r.coins;
    const ex = []; if (r.rank && r.rank.pos) ex.push(`<div class="rx"><b>RANKING LOCAL #${r.rank.pos}</b><small>${r.rank.score} pontos</small></div>`);
    for (const a of r.ach || []) ex.push(`<div class="rx gold"><b>CONQUISTA · ${a.name}</b><small>+${a.reward} moedas</small></div>`);
    $('res-extra').innerHTML = ex.join('');
  }
}

function card(o, onclick) {
  const d = document.createElement('button'); d.className = 'card' + (o.sel ? ' sel' : '') + (o.eq ? ' eq' : '') + (o.locked ? ' locked' : '') + (o.rar ? ' r-' + o.rar.k : '');
  const url = o.th && THUMBS ? THUMBS.peek(o.th) : null, sw = o.sw && o.sw.length ? `<div class="sw">${o.sw.map((c) => `<i style="background:${c}"></i>`).join('')}</div>` : '';
  d.innerHTML = `<div class="th">${o.th ? `<img data-th="${o.th}" alt=""${url ? ` src="${url}" class="ok"` : ''}>` : ''}${o.icon ? `<span class="ci">${o.icon}</span>` : ''}${o.locked ? `<span class="lk">${ICON.lock}</span>` : ''}${o.rar && o.rar.k !== 'base' ? `<span class="rtag">${o.rar.n}</span>` : ''}</div>${sw}<b>${o.name}</b>${o.price ? `<span class="pr"><span class="coin"></span>${o.price}</span>` : `<small>${o.sub || '&nbsp;'}</small>`}`;
  d.addEventListener('click', onclick); return d;
}
let THUMBS = null;
const ago = (t) => { const m = Math.floor((Date.now() - t) / 60000); if (m < 2) return 'agora'; if (m < 60) return 'há ' + m + ' min'; const h = Math.floor(m / 60); if (h < 24) return 'há ' + h + ' h'; const d = Math.floor(h / 24); return d === 1 ? 'ontem' : 'há ' + d + ' dias'; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fmtHM = (ms) => { const m = Math.ceil(ms / 60000); return Math.floor(m / 60) + 'h ' + (m % 60) + 'min'; };
