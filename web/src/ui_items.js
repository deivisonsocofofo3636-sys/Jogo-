// Inventário (ver/equipar itens, trocar herói, emotes) e Loja (8 categorias, pacotes, itens grátis). Misturado em UI.prototype.
import { CHARACTERS, ABILITIES, EMOTE_SLOTS, MASTERY } from './config.js';
import { SAVE, save } from './storage.js';
import { ICON } from './templates.js';
import { Audio } from './audio.js';
import { CATS, CAT_ORDER, info, allItems, BUNDLES, FREE_ITEMS, swatch, parseKey } from './catalog.js';
import * as E from './economy.js';
import { levelInfo } from './levels.js';
import { burst } from './menukit.js';
import { fillThumbs } from './menukit.js';
import { $, card, curIcon, curName, thFor, n2, fmtHM, rewMini } from './uikit.js';

const TITLE = { char: 'HERÓIS', outfit: 'SKINS DE PERSONAGEM', wskin: 'SKINS DE ARMA', pack: 'MOCHILAS', chute: 'PARAQUEDAS', emote: 'EMOTES' };
const ABIL = (ci) => (ABILITIES[ci] ? ABILITIES[ci].name : '');
const eqDefault = (cat) => (cat === 'emote' ? SAVE.emoteSlots[0] : SAVE[CATS[cat].eq]);

export function mixItems(UI) {
  const P = UI.prototype;

  // ---------- visualização 3D do item selecionado ----------
  P.previewItem = function (cat, id) {
    const ms = this.app.menu, look = { char: SAVE.char, outfit: SAVE.outfit, pack: SAVE.pack, wskin: SAVE.wskin, chute: SAVE.chute, showChute: null };
    if (cat === 'char') look.char = id; else if (cat === 'outfit') look.outfit = id; else if (cat === 'pack') look.pack = id; else if (cat === 'wskin') look.wskin = id; else if (cat === 'chute') { look.chute = id; look.showChute = id; }
    ms.frameFor(cat === 'chute' ? 'chute' : 'custom'); ms.setLook(look); ms.showBack(cat === 'pack'); if (cat === 'emote') ms.playEmote(id);
  };
  P.itemCard = function (i, sel, onclick) {
    const owned = E.owns(i.cat, i.id), eq = E.isEquipped(i.cat, i.id), isE = i.cat === 'emote';
    const sub = owned ? (eq ? (isE ? 'Na roda' : 'Equipado') : 'Seu') : i.src === 'shop' ? '' : i.src === 'pass' ? `Passe nv. ${i.extra.lvl}` : i.src === 'event' ? 'Evento' : i.src === 'free' ? `Nível ${i.extra.lvl}` : i.src === 'bundle' ? 'Pacote' : '';
    return card({ name: i.name, sub, rar: i.rar, th: thFor(i.cat, i.id), sw: i.cat === 'emote' ? [] : null, icon: isE ? ICON.smile : null, sel, eq, eqTxt: isE && eq, locked: !owned, price: !owned && i.src === 'shop' ? i.price.n : 0, cur: i.price && i.price.cur }, onclick);
  };

  // ---------- Inventário ----------
  P.enterInv = function () {
    this.tab.custom = this.tab.custom || 'char'; this.filter.inv = 'all';
    this.sel.inv = { char: SAVE.char, outfit: SAVE.outfit, wskin: SAVE.wskin, pack: SAVE.pack, chute: SAVE.chute, emote: SAVE.emoteSlots[0] };
  };
  P.renderCustom = function () {
    const cat = this.tab.custom, box = $('cards-custom'), st = box.scrollTop, tok = ++this.thTok, flt = this.filter.inv || 'all';
    let items = allItems(cat).filter((i) => !i.cfg.adm || E.owns(cat, i.id)); const own = items.filter((i) => E.owns(cat, i.id)).length, total = items.length;
    items = items.slice().sort((a, b) => (E.owns(cat, b.id) - E.owns(cat, a.id)) || (E.isEquipped(cat, b.id) - E.isEquipped(cat, a.id)) || a.id - b.id || 0);
    if (flt === 'own') items = items.filter((i) => E.owns(cat, i.id)); if (flt === 'lock') items = items.filter((i) => !E.owns(cat, i.id));
    $('cat-title').textContent = TITLE[cat]; $('cat-count').textContent = `${own} / ${total} seus`;
    document.querySelectorAll('#inv-filter .fchip').forEach((b) => b.classList.toggle('on', b.dataset.f === flt));
    box.innerHTML = ''; if (this.sel.inv[cat] == null) this.sel.inv[cat] = eqDefault(cat); const sel = this.sel.inv[cat];
    if (!items.length) box.innerHTML = '<p class="empty">Nenhum item neste filtro.</p>';
    for (const i of items) box.appendChild(this.itemCard(i, sel === i.id, () => { Audio.play('click'); this.sel.inv[cat] = i.id; this.renderCustom(); }));
    this.previewItem(cat, sel); this.plateInv(info(cat, sel));
    box.scrollTop = st; fillThumbs(box, this.th(), tok);
  };
  P.plateInv = function (i) {
    const cat = i.cat, owned = E.owns(cat, i.id), eq = E.isEquipped(cat, i.id), isE = cat === 'emote';
    $('pc-name').textContent = i.name; $('pc-rar').innerHTML = `<span class="rar r-${i.rar.k}">${i.rar.n}</span>` + (eq ? `<span class="rar r-eq">${isE ? 'NA RODA' : 'EQUIPADO'}</span>` : '');
    $('pc-sub').textContent = `${CATS[cat].one}${owned ? '' : ' · bloqueado'}`;
    let desc = owned ? i.desc : i.how, ab = '';
    if (cat === 'char') {
      const C = CHARACTERS[i.id], M = E.masteryInfo(i.id), A = E.abilityText(i.id, M.lvl);
      $('pc-sub').textContent = `${C.role}${owned ? '' : ' · bloqueado'}`; desc = C.story;
      ab = `<b>${ABIL(i.id)}</b><small>${A}</small><div class="mastery"><span>Nv ${M.lvl}${M.max ? ' (máx.)' : ''}</span><div class="xpbar thin gold"><i style="width:${M.max ? 100 : (M.cur / M.need) * 100}%"></i></div><small>${M.max ? 'Habilidade no máximo' : `${M.xp} XP · próximo nível em ${MASTERY[M.lvl] - M.xp} XP`}</small></div>` + (owned ? '' : `<small class="how">${i.how}</small>`);
      desc = C.story;
    }
    $('pc-desc').textContent = desc; $('ability').innerHTML = ab;
    const a1 = $('pc-act'), a2 = $('pc-act2'); a1.hidden = a2.hidden = false; a1.disabled = a2.disabled = false; a1.className = 'btn primary small'; a2.className = 'btn small'; a1.onclick = a2.onclick = null;
    const go = (screen, o = {}) => { this.go(screen, o); };
    if (owned) {
      if (isE) {
        a1.innerHTML = `<span>${eq ? 'REMOVER DA RODA' : 'COLOCAR NA RODA'}</span>`; a1.onclick = () => this.toggleEmoteSlot(i.id);
        a2.innerHTML = `${ICON.smile}<span>VER ANIMAÇÃO</span>`; a2.onclick = () => { Audio.play('click'); this.app.menu.playEmote(i.id); };
        $('ability').innerHTML = `<b>Roda de emotes</b><small>${SAVE.emoteSlots.length} / ${EMOTE_SLOTS} espaços usados. Na partida: botão de rosto, tecla B ou teclas 6 a 9, 0 e -.</small>`;
      } else if (cat === 'char') { a1.innerHTML = `<span>${eq ? 'SELECIONADO' : 'SELECIONAR'}</span>`; a1.disabled = eq; a1.onclick = () => this.equipItem(cat, i.id); a2.hidden = false; a2.innerHTML = `<span>VER ANIMAÇÃO</span>`; a2.onclick = () => { Audio.play('click'); this.app.menu.playEmote(CHARACTERS[i.id].anim); }; }
      else if (eq) { a1.innerHTML = `<span>DESEQUIPAR</span>`; a1.disabled = i.id === 0; a1.onclick = () => this.unequipItem(cat); a2.hidden = true; if (i.id === 0) a1.innerHTML = '<span>PADRÃO</span>'; }
      else { a1.innerHTML = `<span>EQUIPAR</span>`; a1.onclick = () => this.equipItem(cat, i.id); a2.hidden = true; }
    } else {
      if (i.src === 'shop') { a1.innerHTML = `${ICON.shop}<span>COMPRAR NA LOJA</span>`; a1.onclick = () => { this.shopFocus = { tab: cat, id: i.id }; go('shop'); }; }
      else if (i.src === 'free') { const f = i.extra, can = levelInfo().lvl >= f.lvl; a1.innerHTML = `<span>${can ? 'RESGATAR GRÁTIS' : 'NÍVEL ' + f.lvl + ' PARA LIBERAR'}</span>`; a1.disabled = !can; a1.onclick = () => this.claimFreeItem(i.key); }
      else if (i.src === 'pass') { a1.innerHTML = `${ICON.star}<span>VER NO PASSE</span>`; a1.onclick = () => go('pass'); }
      else if (i.src === 'event') { a1.innerHTML = `${ICON.flag}<span>VER EVENTOS</span>`; a1.onclick = () => go('events'); }
      else if (i.src === 'bundle') { a1.innerHTML = `${ICON.gift}<span>VER PACOTES</span>`; a1.onclick = () => { this.tab.shop = 'bundles'; go('shop'); }; }
      else a1.hidden = true;
      a2.hidden = true;
      if (cat === 'char') { a2.hidden = false; a2.innerHTML = `<span>VER ANIMAÇÃO</span>`; a2.onclick = () => { Audio.play('click'); this.app.menu.playEmote(CHARACTERS[i.id].anim); }; }
    }
  };
  P.equipItem = function (cat, id) {
    if (!E.equip(cat, id)) { Audio.play('deny'); return; }
    Audio.play('click'); this.afterEquip(cat, id);
  };
  P.unequipItem = function (cat) { E.unequip(cat); Audio.play('click'); this.afterEquip(cat, 0); };
  P.afterEquip = function (cat, id) {
    this.app.menu.celebrate(false); if (cat === 'char') this.app.menu.playEmote(CHARACTERS[id].anim);
    this.sel.inv[cat] = SAVE[CATS[cat].eq]; this.renderCustom(); this.refreshMenu();
    const r = $('pc-act').getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, 'green');
  };
  P.toggleEmoteSlot = function (id) {
    if (E.isEquipped('emote', id)) { if (!E.unequipEmote(id)) { this.toast('Deixe pelo menos 1 emote na roda'); Audio.play('deny'); return; } }
    else { const full = SAVE.emoteSlots.length >= EMOTE_SLOTS; E.equipEmote(id, full ? SAVE.emoteSlots.length - 1 : undefined); if (full) this.toast('Roda cheia: substituiu o último emote'); }
    Audio.play('click'); this.renderCustom();
  };

  // ---------- Loja ----------
  P.enterShop = function (o = {}) {
    if (o.tab && (CAT_ORDER.includes(o.tab) || o.tab === 'bundles' || o.tab === 'free')) this.tab.shop = o.tab; else if (!this.tab.shop || !(CAT_ORDER.includes(this.tab.shop) || this.tab.shop === 'bundles' || this.tab.shop === 'free')) this.tab.shop = 'char';
    this.filter.shop = 'all'; this.sel.shop = {};
    if (this.shopFocus) { this.tab.shop = this.shopFocus.tab; this.sel.shop[this.shopFocus.tab] = this.shopFocus.id; this.shopFocus = null; }
  };
  P.renderShop = function () {
    const cat = this.tab.shop, box = $('cards-shop'), panel = $('shop-panel');
    document.querySelectorAll('#tabs-shop button').forEach((b) => b.classList.toggle('on', b.dataset.tab === cat));
    const special = cat === 'bundles' || cat === 'free'; panel.classList.toggle('wide', special); $('plate-shop').hidden = special; $('shop-filter').hidden = special; box.classList.toggle('list', special); this.fitChar();
    if (cat === 'bundles') return this.renderBundles(); if (cat === 'free') return this.renderFree();
    const st = box.scrollTop, flt = this.filter.shop || 'all', tok = ++this.thTok; box.innerHTML = '';
    let items = allItems(cat).filter((i) => i.src === 'shop'); const own = items.filter((i) => E.owns(cat, i.id)).length;
    $('shop-title').textContent = TITLE[cat]; $('shop-count').textContent = `${own} / ${items.length} seus`;
    document.querySelectorAll('#shop-filter .fchip').forEach((b) => b.classList.toggle('on', b.dataset.f === flt));
    const all = items; items = items.filter((i) => flt === 'all' || (flt === 'own' && E.owns(cat, i.id)) || (flt === 'lock' && !E.owns(cat, i.id)) || (flt === 'can' && !E.owns(cat, i.id) && E.canAfford(i.price)));
    if (this.sel.shop[cat] == null || !all.some((i) => i.id === this.sel.shop[cat])) this.sel.shop[cat] = (all.find((i) => !E.owns(cat, i.id)) || all[0] || {}).id;
    const sel = this.sel.shop[cat];
    if (!items.length) box.innerHTML = '<p class="empty">Nenhum item neste filtro.</p>';
    for (const i of items) box.appendChild(this.itemCard(i, sel === i.id, () => { this.sel.shop[cat] = i.id; Audio.play('click'); this.renderShop(); }));
    box.scrollTop = st; this.previewShop(); fillThumbs(box, this.th(), tok);
  };
  P.previewShop = function () { const cat = this.tab.shop, id = this.sel.shop[cat]; if (id != null) this.previewItem(cat, id); this.updateBuy(); };
  P.updateBuy = function () {
    const cat = this.tab.shop, id = this.sel.shop[cat], b = $('btn-buy'); if (id == null) return; const i = info(cat, id); if (!i) return;
    const owned = E.owns(cat, id), eq = E.isEquipped(cat, id), have = E.bal(i.price.cur), left = have - i.price.n, isE = cat === 'emote';
    $('shop-name').textContent = i.name; $('shop-rar').innerHTML = `<span class="rar r-${i.rar.k}">${i.rar.n}</span>` + (eq && !isE ? '<span class="rar r-eq">EQUIPADO</span>' : '');
    $('shop-desc').textContent = cat === 'char' ? CHARACTERS[id].role + ' · ' + ABIL(id) + '. ' + CHARACTERS[id].story.split('. ')[0] + '.' : i.desc;
    $('shop-sub').textContent = `${CATS[cat].one} · ${owned ? 'você já tem' : n2(i.price.n) + ' ' + curName(i.price.cur)}`;
    $('shop-cur').className = i.price.cur === 'd' ? 'gem' : 'coin'; $('shop-price').textContent = owned ? 'SEU' : n2(i.price.n);
    const p = $('plate-shop'); p.classList.toggle('owned', owned); p.classList.toggle('poor', !owned && left < 0);
    $('shop-bal').textContent = owned ? '' : left >= 0 ? `Sobram ${n2(left)}` : `Faltam ${n2(-left)}`;
    const alt = $('shop-alt'); alt.hidden = owned || left >= 0;
    if (!alt.hidden) {
      const gem = i.price.cur === 'd'; $('shop-alt-t').textContent = gem ? 'Faltam diamantes. Ganhe mais:' : 'Falta ouro. Ganhe mais:';
      $('shop-alt-b').innerHTML = gem ? `<button class="btn small" data-go="pass">${ICON.star}<span>Passe</span></button><button class="btn small" data-go="gifts" data-tab="login">${ICON.gift}<span>Login</span></button><button class="btn small" data-go="profile" data-tab="missions">${ICON.target}<span>Missões</span></button>` : `<button class="btn small" data-go="profile" data-tab="missions">${ICON.target}<span>Missões</span></button><button class="btn small" data-go="vault">${ICON.chest}<span>Cofre</span></button><button class="btn small" data-go="shop" data-tab="free">${ICON.star}<span>Grátis</span></button>`;
    }
    b.disabled = owned && (isE ? E.isEquipped('emote', id) : eq);
    b.innerHTML = `<span>${owned ? (isE ? (eq ? 'NA RODA' : 'COLOCAR NA RODA') : eq ? 'EQUIPADO' : cat === 'char' ? 'SELECIONAR' : 'EQUIPAR') : 'COMPRAR · ' + n2(i.price.n)}</span>`;
  };
  P.buyOrEquip = function () {
    const cat = this.tab.shop, id = this.sel.shop[cat], i = info(cat, id), btn = $('btn-buy'), p = $('plate-shop'); if (!i) return;
    if (E.owns(cat, id)) { E.equip(cat, id); Audio.play('click'); this.stampShop(false); return; }
    const r = E.buy(cat, id);
    if (!r.ok) { this.toast(r.short ? (r.cur === 'd' ? 'Diamantes insuficientes. ' + r.err : 'Ouro insuficiente. ' + r.err) : r.err); Audio.play('deny'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); return; }
    Audio.play('buy'); this.toast(i.name + ' desbloqueado!'); this.stampShop(true);
  };
  P.stampShop = function (bought) {
    this.coins(); this.refreshRewards(); this.refreshMenu(); this.renderShop();
    const btn = $('btn-buy'), r = btn.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, bought ? 'gold' : 'green'); this.app.menu.celebrate(bought);
    const p = $('plate-shop'); p.classList.remove('stamp'); void p.offsetWidth; p.classList.add('stamp');
  };

  // ---- pacotes ----
  P.renderBundles = function () {
    const box = $('cards-shop'); box.innerHTML = ''; $('shop-title').textContent = 'PACOTES'; $('shop-count').textContent = 'Kits e ouro';
    this.app.menu.frameFor('custom');
    for (const b of BUNDLES) {
      const s = E.bundleState(b), d = document.createElement('div'); d.className = 'offer' + (s.locked ? ' done' : '');
      const chips = b.items ? b.items.map((k) => { const { cat, id } = parseKey(k), i = info(cat, id), own = E.owns(cat, id); return `<span class="ichip r-${i.rar.k}${own ? ' own' : ''}"><i style="background:${swatch(cat, id)[0]}"></i>${i.name}${own ? ' ✓' : ''}</span>`; }).join('') : b.r.map(rewMini).join('');
      d.innerHTML = `<div class="of-main"><b>${b.name}</b><small>${b.desc}${b.once ? '' : ' · pode comprar várias vezes'}</small><div class="of-items">${chips}</div></div><div class="of-buy"><span class="pr">${curIcon(b.price.cur)}${n2(b.price.n)}</span><button class="btn small ${s.locked ? '' : 'primary'}" data-bundle="${b.id}" ${s.locked ? 'disabled' : ''}><span>${s.bought ? 'COMPRADO' : s.all ? 'JÁ TEM TUDO' : 'COMPRAR'}</span></button></div>`;
      box.appendChild(d);
    }
    box.querySelectorAll('[data-bundle]').forEach((el) => el.addEventListener('click', () => this.buyBundle(el.dataset.bundle)));
  };
  P.buyBundle = function (id) {
    const r = E.buyBundle(id); if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; }
    this.coins(); this.refreshRewards(); this.refreshMenu(); this.renderBundles(); this.showRewards(r.b.name, r.res, 'COMPRA CONCLUÍDA');
  };

  // ---- grátis ----
  P.renderFree = function () {
    const box = $('cards-shop'); box.innerHTML = ''; $('shop-title').textContent = 'ITENS GRÁTIS'; $('shop-count').textContent = 'Sem custo';
    this.app.menu.frameFor('custom'); const lvl = levelInfo().lvl, now = Date.now(), W = 20 * 3600 * 1000;
    const row = (cls, main, btn) => { const d = document.createElement('div'); d.className = 'offer ' + cls; d.innerHTML = `<div class="of-main">${main}</div><div class="of-buy">${btn}</div>`; box.appendChild(d); return d; };
    const dl = W - (now - (SAVE.daily || 0)), dok = dl <= 0;
    row(dok ? '' : 'done', `<b>Recompensa diária</b><small>+100 de ouro a cada 20 horas</small>`, `<button class="btn small ${dok ? 'gold' : ''}" id="btn-daily" ${dok ? '' : 'disabled'}><span id="daily-t">${dok ? 'RESGATAR +100' : 'EM ' + fmtHM(dl)}</span></button>`);
    const cl = W - (now - (SAVE.crateAt || 0)), cok = cl <= 0;
    row(cok ? '' : 'done', `<b>Cofre diário</b><small>Um cofre grátis a cada 20 horas</small>`, `<button class="btn small ${cok ? 'primary' : ''}" data-go="vault"><span>${cok ? 'ABRIR' : 'EM ' + fmtHM(cl)}</span></button>`);
    const ls = E.loginState(); row(ls.done ? 'done' : '', `<b>Login diário</b><small>Calendário de 7 dias com ouro e diamantes</small>`, `<button class="btn small ${ls.done ? '' : 'primary'}" data-go="gifts" data-tab="login"><span>${ls.done ? 'VER' : 'RESGATAR'}</span></button>`);
    for (const f of FREE_ITEMS) {
      const s = E.freeState(f), { cat, id } = parseKey(f.k), i = info(cat, id), got = s.owned || s.got;
      row(got ? 'done' : '', `<b>${i.name}</b><small>${CATS[cat].one} · <span class="rar r-${i.rar.k}">${i.rar.n}</span> · Nível ${f.lvl}</small>`, `<button class="btn small ${got || !s.can ? '' : 'primary'}" data-free="${f.k}" ${got || !s.can ? 'disabled' : ''}><span>${got ? 'RESGATADO' : s.can ? 'RESGATAR' : 'NÍVEL ' + f.lvl}</span></button>`);
    }
    const bd = $('btn-daily'); if (bd) bd.addEventListener('click', () => this.claimDaily());
    box.querySelectorAll('[data-free]').forEach((el) => el.addEventListener('click', () => this.claimFreeItem(el.dataset.free)));
  };
  P.claimFreeItem = function (k) {
    const r = E.claimFree(k); if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; }
    this.coins(); this.refreshRewards(); if (this.cur === 'shop') this.renderShop(); if (this.cur === 'custom') this.renderCustom(); this.showRewards('Item grátis!', r.res, 'RESGATADO');
  };
  P.claimDaily = function () {
    const now = Date.now(), last = SAVE.daily || 0, wait = 20 * 3600 * 1000;
    if (now - last < wait) { this.toast('Próxima recompensa em ' + fmtHM(wait - (now - last))); Audio.play('deny'); return; }
    SAVE.daily = now; E.earn('g', 100); this.coins(); this.refreshRewards(); Audio.play('buy'); this.toast('+100 de ouro!');
    if (this.cur === 'shop') this.renderShop();
  };
}
