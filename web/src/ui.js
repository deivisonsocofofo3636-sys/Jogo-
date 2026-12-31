// Telas e navegação: menu, personalizar, loja, configurações, carregamento, resultado. Transições suaves.
import { CHARACTERS, TIPS, QUALITY, MODES, MODE_LIST, ABILITIES } from './config.js';
import { SAVE, save, resetSave } from './storage.js';
import { ICON } from './templates.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { fmtTime } from './util.js';
import { XH_STYLES, XH_COLORS, XH_HTML, applyXhair } from './xhair.js';
import { levelInfo, ensureMissions, claimMission, POOL, ACH, achDone, addXp } from './progress.js';
import { rankOf, rankBadge, rewards, affordable, installRipple, burst, floatText, Thumbs, fillThumbs } from './menukit.js';
import { mixItems } from './ui_items.js';
import { mixMeta } from './ui_meta.js';
import { $, wait, fmtHM, ago, card, setThumbs, n2, rewMini } from './uikit.js';
import { allItems, swatch } from './catalog.js';
import * as E from './economy.js';
import * as EVN from './events.js';
import { unclaimedMail } from './economy.js';

const ALL = ['boot', 'menu', 'custom', 'shop', 'vault', 'profile', 'pass', 'events', 'gifts', 'online', 'settings', 'loading', 'game', 'result'];

export class UI {
  constructor(app) {
    this.app = app; this.cur = null; this.stack = []; this.tab = { custom: 'char', shop: 'char', prof: 'stats', rank: 'br', ev: 'ch', gifts: 'login', mis: 'day' }; this.sel = { inv: {}, shop: {} }; this.busy = false; this.POOLREF = POOL;
    this.filter = { shop: 'all', inv: 'all' }; this.thTok = 0; this.shopFocus = null;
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

  lookNow() { return { char: SAVE.char, outfit: SAVE.outfit, pack: SAVE.pack, wskin: SAVE.wskin, chute: SAVE.chute }; }
  // posiciona o personagem na área livre entre a lista (esquerda) e a placa (direita)
  fitChar() {
    const ms = this.app.menu, n = this.cur; if (!ms) return;
    if (n !== 'custom' && n !== 'shop') { ms.setZone(0, 0, 0); return; }
    const el = this.scr(n), panel = el.querySelector('.side-panel'), plate = el.querySelector('.plate'), W = innerWidth;
    if (!panel) { ms.setZone(0, 0, 0); return; }
    const l = panel.offsetLeft + panel.offsetWidth, r = plate && !plate.hidden && plate.offsetParent ? plate.offsetLeft : W - 18;
    ms.setZone(l, r, W);
  }
  onEnter(name, o) {
    const ms = this.app.menu;
    if (name === 'menu') { ms.frameFor('menu'); ms.showBack(false); ms.setLook(this.lookNow()); this.refreshMenu(); }
    if (name === 'custom') { ms.frameFor('custom'); this.tab.custom = o.tab && ['char', 'outfit', 'wskin', 'pack', 'chute', 'emote'].includes(o.tab) ? o.tab : 'char'; this.enterInv(); this.renderTabs('custom'); this.renderCustom(); $('inp-name').value = SAVE.name; this.coins(); }
    this.fitChar();
    if (name === 'shop') { ms.frameFor('shop'); this.enterShop(o); this.renderShop(); this.coins(); }
    if (name === 'profile') { ms.frameFor('menu'); ms.showBack(false); ms.setLook(this.lookNow()); this.tab.prof = o.tab || 'stats'; this.renderTabs('prof'); this.renderProfile(); this.coins(); }
    if (name === 'vault') { ms.frameFor('menu'); this.renderVault(); this.coins(); }
    if (name === 'pass') { ms.frameFor('menu'); ms.showBack(false); ms.setLook(this.lookNow()); this.renderPass(); this.coins(); }
    if (name === 'events') { ms.frameFor('menu'); ms.showBack(false); ms.setLook(this.lookNow()); if (o.tab) this.tab.ev = o.tab; this.renderEvents(); this.coins(); }
    if (name === 'gifts') { ms.frameFor('menu'); ms.showBack(false); ms.setLook(this.lookNow()); this.tab.gifts = o.tab || 'login'; this.renderGifts(); this.coins(); }
    if (name === 'settings') this.renderSettings();
    if (name === 'online') { ms.frameFor('menu'); ms.showBack(false); ms.setLook(this.lookNow()); this.app.online.enter(); }
    if (['menu', 'custom', 'shop', 'settings', 'profile', 'vault', 'pass', 'events', 'gifts', 'online'].includes(name)) this.app.setMode('menu');
  }

  coins() {
    const pc = this._coins, pg = this._gems; this._coins = E.bal('g'); this._gems = E.bal('d');
    document.querySelectorAll('.coins-v').forEach((e) => (e.textContent = n2(this._coins))); document.querySelectorAll('.gems-v').forEach((e) => (e.textContent = n2(this._gems)));
    const fx = (prev, now, sel) => {
      if (prev == null || prev === now) return; const chip = document.querySelector('.screen.show ' + sel); if (!chip) return;
      chip.classList.remove('pop'); void chip.offsetWidth; chip.classList.add('pop'); const r = chip.getBoundingClientRect(), d = now - prev; floatText(r.left + r.width / 2, r.bottom + 4, (d > 0 ? '+' : '') + n2(d), d > 0 ? 'up' : 'down');
    };
    fx(pc, this._coins, '.chip.coins'); fx(pg, this._gems, '.chip.gems');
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
    const rw = rewards(), st = $('rew-stack'), shown = rw.slice(0, 4);
    st.innerHTML = shown.map((r) => `<button class="rew" data-go="${r.go}"${r.tab ? ` data-tab="${r.tab}"` : ''}>${r.ico === 'coin' ? '<span class="coin"></span>' : r.ico === 'token' ? '<span class="tok"></span>' : ICON[r.ico]}<span>${r.label}</span></button>`).join('') + (rw.length > 4 ? `<button class="rew more" data-go="gifts"><span>+${rw.length - 4} recompensas</span></button>` : '');
    const set = (id, v) => { const e = $(id); if (!e) return; e.textContent = v || ''; e.classList.toggle('on', !!v); };
    const has = (id) => rw.some((r) => r.id === id), nn = (id) => (rw.find((r) => r.id === id) || {}).n || '';
    set('bdg-vault', has('crate') ? '!' : ''); set('bdg-miss', nn('miss')); set('bdg-pass', nn('pass')); set('bdg-event', nn('event')); set('bdg-mail', nn('mail'));
    set('bdg-gifts', (nn('mail') || 0) + (has('login') ? 1 : 0) || ''); const aff = affordable(); set('bdg-shop', has('daily') ? '!' : aff || '');
  }

  toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this._t); this._t = setTimeout(() => e.classList.remove('on'), 1900); }

  bind() {
    addEventListener('resize', () => setTimeout(() => this.fitChar(), 80));
    document.addEventListener('click', (e) => {
      const g = e.target.closest('[data-go]'); if (g) { Audio.unlock(); Audio.play('click'); this.go(g.dataset.go, { tab: g.dataset.tab }); return; }
      const mp = e.target.closest('[data-mode]'); if (mp) { Audio.unlock(); Audio.play('click'); const i = MODE_LIST.indexOf(SAVE.mode), n = MODE_LIST.length; SAVE.mode = MODE_LIST[(i + +mp.dataset.mode + n * 2) % n]; save(); this.modeUI(); return; }
      if (e.target.closest('[data-back]')) { Audio.play('back'); if (this.settingsOver) this.closeSettingsOver(); else { if (this.cur === 'online') this.app.online.leaveScreen(); this.back(); } }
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
    for (const t of ['custom', 'shop']) $('tabs-' + t).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; Audio.play('click'); this.tab[t] = b.dataset.tab; this.renderTabs(t); if (t === 'custom') { this.filter.inv = 'all'; this.renderCustom(); } else { this.filter.shop = 'all'; this.renderShop(); } });
    $('shop-filter').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; Audio.play('click'); this.filter.shop = b.dataset.f; this.renderShop(); });
    $('inv-filter').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; Audio.play('click'); this.filter.inv = b.dataset.f; this.renderCustom(); });
    $('tabs-ev').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; Audio.play('click'); this.tab.ev = b.dataset.tab; this.renderEvents(); });
    $('tabs-gifts').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; Audio.play('click'); this.tab.gifts = b.dataset.tab; this.renderGifts(); });
    $('rp-ok').addEventListener('click', () => { Audio.play('click'); $('rewardpop').classList.remove('show'); });
    $('btn-buy').addEventListener('click', () => this.buyOrEquip());
    $('r-again').addEventListener('click', () => { Audio.play('click'); if (this.app.match && this.app.match.online) this.app.backToLobby(); else this.app.startMatch(); });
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

  th() { if (!this._th) { this._th = new Thumbs(this.app.renderer); setThumbs(this._th); } return this._th; }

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
    const MN = { br: 'Battle Royale', squad: 'Squad 4x4', zombie: 'Zumbi' }, MS = { br: 'BR', squad: '4x4', zombie: 'ZB', war: 'GD', train: 'TR', free: 'LV' };
    const histRow = (h, full) => { const md = h.mode || 'br', tag = md === 'zombie' ? 'ONDA ' + (h.wave || 0) : md === 'war' ? (h.win ? '★ VITÓRIA' : '✕ DERROTA') : h.win ? '★ 1º' : '#' + h.place; return `<div class="hrow ${h.win ? 'win' : ''}"><i class="hm">${MS[md] || 'BR'}</i><b class="${h.win ? 'w' : ''}">${tag}</b><span>${MODES[md] ? MODES[md].name : 'Partida'}${h.total ? ' · ' + h.total + (h.total === 1 ? ' jogador' : ' jogadores') : ''} · ${h.kills} ${h.kills === 1 ? 'abate' : 'abates'}</span><small>${fmtTime(h.time)}${full && h.t ? ' · ' + ago(h.t) : ''}</small></div>`; };
    const hist = SAVE.history || [], none = '<small class="empty">Nenhuma partida ainda. Jogue para registrar o histórico.</small>';
    const tab = this.tab.prof;
    if (tab === 'stats') {
      const mx = Math.max(1, ...['br', 'squad', 'zombie', 'war', 'train', 'free'].map((k) => (S.modes || {})[k] || 0));
      const modes = ['br', 'squad', 'zombie', 'war', 'train', 'free'].map((k) => { const v = (S.modes || {})[k] || 0; return `<div class="mbar"><span>${MODES[k].name}</span><div class="xpbar thin"><i style="width:${(v / mx) * 100}%"></i></div><b>${v}</b></div>`; }).join('');
      el.innerHTML = `<div class="pcard"><h4>RESUMO</h4><div class="sgrid g4">${cell(S.matches, 'PARTIDAS')}${cell(S.wins, 'VITÓRIAS')}${cell(wr, 'TAXA DE VITÓRIA')}${cell(S.best ? '#' + S.best : '—', 'MELHOR POSIÇÃO')}</div></div>
        <div class="pcard"><h4>COMBATE</h4><div class="sgrid">${cell(S.kills, 'ABATES')}${cell(S.dmg || 0, 'DANO TOTAL')}${cell(acc, 'PRECISÃO')}${cell(S.heads || 0, 'NA CABEÇA')}${cell(S.shots || 0, 'TIROS')}${cell(tm, 'TEMPO JOGADO')}</div></div>
        <div class="pcard"><h4>PARTIDAS POR MODO</h4><div class="mbars">${modes}</div></div>
        <div class="pcard"><h4>EXTRAS</h4><div class="sgrid">${cell(S.bestWave || 0, 'MELHOR ONDA')}${cell(S.zkills || 0, 'ZUMBIS')}${cell(S.chests || 0, 'BAÚS')}${cell(S.vaults || 0, 'COFRES')}${cell(S.drops || 0, 'SUPRIMENTOS')}${cell(S.emotes || 0, 'EMOTES')}</div></div>
        <div class="pcard"><h4>ÚLTIMAS PARTIDAS</h4><div class="hist">${hist.slice(0, 5).map((h) => histRow(h, false)).join('') || none}</div>${hist.length > 5 ? '<button class="btn small" data-ptab="hist">VER HISTÓRICO COMPLETO</button>' : ''}</div>`;
    } else if (tab === 'missions') {
      this.renderMissions(el, ms);
    } else if (tab === 'ach') {
      const done = ACH.filter(achDone).length;
      el.innerHTML = `<div class="pcard"><h4>CONQUISTAS · ${done} / ${ACH.length}</h4><div class="xpbar gold"><i style="width:${(done / ACH.length) * 100}%"></i></div><div class="achgrid">${ACH.map((a) => { const ok = achDone(a), pr = a.prog ? a.prog() : null, pct = ok ? 100 : pr ? Math.min(100, (pr[0] / pr[1]) * 100) : 0; return `<div class="ach ${ok ? 'ok' : ''}"><span class="am">${ok ? ICON.medal : ICON.lock}</span><div class="at"><b>${a.name}</b><small>${a.desc}</small><div class="xpbar"><i style="width:${pct}%"></i></div><em>${ok ? 'Desbloqueada' : (pr ? Math.min(pr[0], pr[1]) + ' / ' + pr[1] + ' · ' : '') + '+' + a.reward + ' de ouro' + (a.gem ? ' + ' + a.gem + ' diamantes' : '')}</em></div></div>`; }).join('')}</div></div>`;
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
      const r = claimMission(+b.dataset.claim); if (!r) return; Audio.play('buy'); this.toast(`+${r.coins} de ouro · +${r.xp} XP · +${r.pxp} XP do passe` + (r.up ? ` · Nível ${r.lvl}!` : '') + (r.lvlGems ? ` · +${r.lvlGems} diamantes` : '')); const q = b.getBoundingClientRect(); burst(q.left + q.width / 2, q.top + q.height / 2); this.afterClaim(); this.renderProfile();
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
    if (premium ? SAVE.coins < 150 : Date.now() - (SAVE.crateAt || 0) < 20 * 3600 * 1000) { this.toast(premium ? 'Ouro insuficiente' : 'O cofre diário ainda não está pronto'); return; }
    this.crateBusy = true; if (premium) E.spend('g', 150); else SAVE.crateAt = Date.now(); save(); this.coins(); this.renderVault();
    const c = $('crate3d'), res = $('crate-res'); res.innerHTML = '<small>Abrindo…</small>'; c.className = 'crate shake'; Audio.play('click'); await wait(1150); c.className = 'crate open';
    const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1)), r = Math.random();
    const pool = ['outfit', 'chute', 'wskin', 'pack'].flatMap((c) => allItems(c)).filter((i) => i.src === 'shop' && i.price.cur === 'g' && !E.owns(i.cat, i.id));
    const pSkin = premium ? 0.4 : 0.15, pXp = premium ? 0.25 : 0.3; let title, sub = '', sw = null;
    if (r < pSkin && pool.length) { const pk = pool[Math.floor(Math.random() * pool.length)]; E.grant(pk.key); title = pk.cfg ? `${pk.cat === 'outfit' ? 'Skin' : pk.cat === 'chute' ? 'Paraquedas' : pk.cat === 'wskin' ? 'Arma' : 'Mochila'}: ${pk.name}` : pk.name; sub = 'Novo item desbloqueado! Equipe em Inventário.'; sw = swatch(pk.cat, pk.id); }
    else if (r < pSkin + pXp) { const xp = premium ? rnd(80, 200) : rnd(40, 100), o = addXp(xp); title = '+' + xp + ' XP'; sub = o.up ? `Nível ${o.lvl}! +${o.coins} de ouro${o.gems ? ' e +' + o.gems + ' diamantes' : ''}` : 'Experiência para o seu nível'; }
    else { const co = premium ? rnd(120, 320) : rnd(60, 140); SAVE.coins += co; title = '+' + co + ' de ouro'; sub = 'Direto para a sua carteira'; }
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
      ${tgl('music', 'Música', 'Trilha ambiente no menu')}${tgl('aim', 'Auxílio de mira', 'Ajuda leve ao mirar em inimigos')}${tgl('invertY', 'Inverter eixo Y', 'Inverte cima/baixo da câmera')}${tgl('fire2', 'Segundo botão de tiro', 'Botão de atirar também no lado esquerdo')}
      <div class="row-set"><div><b>Movimentos no toque</b><small>Arraste o joystick bem para cima e solte para travar a corrida. Toque em agachar enquanto corre para deslizar.</small></div></div>${tgl('fps', 'Mostrar FPS', 'Contador de quadros na partida')}${SAVE.codes.ADM ? tgl('bossTest', 'Dragão secreto sempre (ADM)', 'Ele desperta com certeza quando você chega ao local secreto, para testar') : ''}
      <div class="xh-sec"><h4>GRÁFICOS</h4>
        ${(() => { const G = S.gfx; const seg = (k, opts) => `<div class="seg" data-gseg="${k}">${opts.map(([v, t]) => `<button data-v="${v}" class="${String(G[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`; const rng = (k, t, d, mn, mx, st) => `<div class="row-set"><div><b>${t}</b><small id="vg-${k}">${d(G[k])}</small></div><input type="range" min="${mn}" max="${mx}" step="${st}" value="${G[k]}" data-grng="${k}"></div>`; return `
        <div class="row-set"><div><b>Sombras</b><small>Desligar ajuda em aparelhos simples</small></div>${seg('shadows', [['auto', 'Auto'], ['off', 'Desligadas'], ['on', 'Ligadas']])}</div>
        <div class="row-set"><div><b>Detalhes do cenário</b><small>Grama, vento nas árvores e ondas na água</small></div>${seg('detail', [['auto', 'Auto'], ['off', 'Desligados'], ['on', 'Ligados']])}</div>
        ${rng('res', 'Resolução', (v) => Math.round(v * 100) + '%', 0.5, 1, 0.05)}${rng('parts', 'Efeitos e partículas', (v) => Math.round(v * 100) + '%', 0.3, 1, 0.1)}${rng('view', 'Distância de visão', (v) => Math.round(v * 100) + '%', 0.6, 1.3, 0.1)}
        <div class="row-set"><div><b>Resolução dinâmica</b><small>Desligada: a nitidez fica sempre igual. Automática: baixa um pouco só se o jogo travar e volta sozinha</small></div>${seg('dynRes', [['off', 'Desligada'], ['auto', 'Automática']])}</div>
        <div class="row-set"><div><b>Limite de FPS</b><small>Menos quadros poupam bateria</small></div>${seg('fps', [[0, 'Livre'], [30, '30'], [45, '45'], [60, '60']])}</div>`; })()}
        <div class="row-set"><div><b>Distância da câmera</b><small>Posição da câmera atrás do personagem</small></div><div class="seg" data-camseg>${[[0.85, 'Perto'], [1, 'Normal'], [1.2, 'Longe']].map(([v, t]) => `<button data-v="${v}" class="${S.camDist === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
        <div class="row-set"><div><b>Botões da tela</b><small>Mova, aumente ou deixe transparente cada botão de toque</small></div><button class="btn small" id="btn-hudedit">PERSONALIZAR</button></div>
      </div>
      <div class="xh-sec"><h4>MIRA</h4>
        <div class="xh-prevs"><div class="xh-prev"><div class="xh" id="xh-p1">${XH_HTML}</div><small>Mira</small></div><div class="xh-prev"><div class="xh" id="xh-p2">${XH_HTML}</div><small>Sobre inimigo</small></div></div>
        <div class="row-set"><div><b>Estilo</b><small>Formato da mira</small></div><div class="seg" id="xh-style">${XH_STYLES.map(([v, t]) => `<button data-v="${v}" class="${S.xStyle === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
        <div class="row-set"><div><b>Cor</b><small>Fica vermelha sobre inimigos</small></div><div class="sws" id="xh-color">${XH_COLORS.map((c) => `<button class="sw ${S.xColor === c ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}</div></div>
        <div class="row-set"><div><b>Tamanho</b><small id="v-xSize">${S.xSize.toFixed(1)}×</small></div><input type="range" min="0.6" max="2" step="0.1" value="${S.xSize}" data-xr="xSize"></div>
        <div class="row-set"><div><b>Opacidade</b><small id="v-xOp">${Math.round(S.xOp * 100)}%</small></div><input type="range" min="0.3" max="1" step="0.05" value="${S.xOp}" data-xr="xOp"></div>
        ${tgl('xDyn', 'Mira dinâmica', 'Abre ao correr, pular e atirar, como o espalhamento real da arma')}${tgl('xEnemy', 'Mira vermelha', 'Muda de cor quando há um inimigo sob a mira')}${tgl('xHit', 'Marcador de acerto', 'X ao acertar e número do dano')}
      </div>
      <div class="keys"><h4>TECLADO E MOUSE</h4><dl>${[['Mover', 'W A S D'], ['Correr', 'Shift'], ['Pular / saltar / paraquedas', 'Espaço'], ['Agachar', 'C ou Ctrl'], ['Atirar', 'Botão esquerdo'], ['Mirar (segurar)', 'Botão direito'], ['Recarregar', 'R'], ['Trocar de arma', '1, 2 ou roda'], ['Pegar item / veículo', 'E ou F'], ['Curar automático', 'Q'], ['Atadura, kit, energia', '3, 4, 5'], ['Granada', 'G'], ['Mochila', 'Tab ou I'], ['Mapa', 'M'], ['Câmera do avião', 'T'], ['Freio de mão (veículo)', 'Espaço'], ['Pausar', 'Esc']].map(([a, k]) => `<div><dt>${a}</dt><dd>${k}</dd></div>`).join('')}</dl></div>
      <div class="row-set"><div><b>Apagar progresso</b><small>Zera ouro, diamantes, itens e estatísticas</small></div><button class="btn danger small" id="btn-reset">APAGAR</button></div>`;
    el.querySelectorAll('[data-tgl]').forEach((t) => t.addEventListener('click', () => { const k = t.dataset.tgl; S[k] = !S[k]; t.classList.toggle('on', S[k]); save(); Audio.play('click'); if (k === 'music') Audio.music(S.music && this.cur !== 'game'); if (this.app.match) this.app.match.aimAssist = S.aim; }));
    el.querySelectorAll('[data-seg]').forEach((g) => g.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S[g.dataset.seg] = b.dataset.v; g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); save(); Audio.play('click'); if (g.dataset.seg === 'quality') this.fx(); if (g.dataset.seg === 'ctrl') Input.applyMode(); else app.applyQuality(); }));
    el.querySelectorAll('[data-rng]').forEach((r) => r.addEventListener('input', () => { const k = r.dataset.rng, v = parseFloat(r.value); S[k] = v; $('v-' + k).textContent = k === 'sens' ? v.toFixed(1) + '×' : Math.round(v * 100) + '%'; if (k === 'volume') Audio.setVolume(v); save(); }));
    el.querySelectorAll('[data-gseg]').forEach((g) => g.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const v = b.dataset.v; S.gfx[g.dataset.gseg] = isNaN(+v) ? v : +v; g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); save(); Audio.play('click'); app.applyQuality(); }));
    el.querySelectorAll('[data-grng]').forEach((r) => r.addEventListener('input', () => { const k = r.dataset.grng, v = parseFloat(r.value); S.gfx[k] = v; $('vg-' + k).textContent = Math.round(v * 100) + '%'; save(); }));
    el.querySelectorAll('[data-grng]').forEach((r) => r.addEventListener('change', () => app.applyQuality()));
    const cs = el.querySelector('[data-camseg]'); cs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.camDist = +b.dataset.v; cs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); save(); Audio.play('click'); });
    $('btn-hudedit').addEventListener('click', () => app.hudEditor.open());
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
    $('btn-reset').addEventListener('click', async () => { if (await this.confirm('Apagar progresso?', 'Isso remove ouro, diamantes, itens comprados, passe e estatísticas.')) { resetSave(); this.renderSettings(); this.toast('Progresso apagado'); this.app.menu.setLook(this.lookNow()); this.coins(); } });
  }

  // ---- carregamento ----
  loading(p, txt) { $('loadbar').style.width = Math.round(p * 100) + '%'; $('loadpct').textContent = Math.round(p * 100) + '%'; if (txt) $('loadtxt').textContent = txt; }
  tip() { $('loadtip').textContent = 'DICA · ' + TIPS[Math.floor(Math.random() * TIPS.length)]; }

  // ---- resultado ----
  result(r) {
    const win = !!r.win; $('res-badge').className = win ? '' : 'lose'; $('res-badge').textContent = r.badge != null ? r.badge : win ? '★' : '#' + r.place;
    $('res-title').textContent = r.title || (win ? 'VITÓRIA!' : 'ELIMINADO'); $('res-sub').textContent = r.sub || '';
    $('r-xp').textContent = '+' + r.xp + ' XP'; $('r-lvl').textContent = r.up ? `NÍVEL ${r.lvl}! +${r.lvlCoins} de ouro${r.lvlGems ? ' e +' + r.lvlGems + ' diamantes' : ''}` : `Nível ${r.lvl}`;
    $('r-place').textContent = r.placeCell != null ? r.placeCell : '#' + r.place; $('r-place-l').textContent = r.placeLbl || 'POSIÇÃO'; $('r-kills').textContent = r.kills; $('r-dmg').textContent = r.dmg; $('r-time').textContent = fmtTime(r.time); $('r-acc').textContent = r.acc == null ? '—' : r.acc + '%'; $('r-coins').textContent = '+' + r.coins;
    const ex = []; if (r.rank && r.rank.pos) ex.push(`<div class="rx"><b>RANKING LOCAL #${r.rank.pos}</b><small>${r.rank.score} pontos</small></div>`);
    for (const a of r.ach || []) ex.push(`<div class="rx gold"><b>CONQUISTA · ${a.name}</b><small>+${a.reward} de ouro${a.gem ? ' e +' + a.gem + ' diamantes' : ''}</small></div>`);
    const m = r.meta;
    if (m) {
      if (m.winGold) ex.push(`<div class="rx gold"><b>BÔNUS DE VITÓRIA</b><small>+${m.winGold} de ouro${m.winGems ? ' · +' + m.winGems + ' diamantes (1ª vitória do dia)' : ''}</small></div>`);
      ex.push(`<div class="rx"><b>PASSE DE TEMPORADA</b><small>+${m.pxp} XP${m.passUp ? ' · subiu para o nível ' + m.passLvl + '!' : ''}</small></div>`);
      ex.push(`<div class="rx"><b>EVENTO</b><small>+${m.tok} ${m.tokName}</small></div>`);
      if (m.mastery && m.mastery.name) ex.push(`<div class="rx${m.mastery.up ? ' gold' : ''}"><b>${m.mastery.name.toUpperCase()} · HABILIDADE</b><small>+${m.mastery.xp} XP${m.mastery.up ? ' · nível ' + m.mastery.lvl + '!' : ''}</small></div>`);
    }
    $('res-extra').innerHTML = ex.join('');
  }
}


mixItems(UI);
mixMeta(UI);
