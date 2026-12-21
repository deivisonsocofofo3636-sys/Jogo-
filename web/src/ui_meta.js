// Passe de Temporada, Eventos, Presentes (login, correio, códigos), missões semanais/especiais e janela de prêmios. Misturado em UI.prototype.
import { SAVE, save } from './storage.js';
import { ICON } from './templates.js';
import { Audio } from './audio.js';
import * as E from './economy.js';
import * as PS from './pass.js';
import * as EV from './events.js';
import * as Q from './quests.js';
import { PASS_LEVELS, PASS_PREMIUM_COST, PASS_LEVEL_COST, passRewards } from './passdata.js';
import { info, parseKey } from './catalog.js';
import { burst } from './menukit.js';
import { fillThumbs } from './menukit.js';
import { $, rewTile, rewMini, mergeRes, n2, curIcon, thFor, card } from './uikit.js';

export function mixMeta(UI) {
  const P = UI.prototype;

  // ---------- janela de prêmio (compras de kit, passe, login, correio, códigos...) ----------
  P.showRewards = function (title, res, sub = 'RECOMPENSA') {
    const list = mergeRes(res); if (!list.length) return;
    $('rp-title').textContent = title; $('rp-sub').textContent = sub; $('rp-grid').innerHTML = list.map((r, i) => rewTile(r, '" style="animation-delay:' + (0.08 + i * 0.07) + 's')).join('');
    $('rewardpop').classList.add('show'); Audio.play('buy'); fillThumbs($('rp-grid'), this.th(), ++this.thTok);
    const c = $('rp-grid').getBoundingClientRect(); burst(c.left + c.width / 2, c.top + 20, 'gold'); this.app.menu.celebrate && this.app.menu.celebrate(true);
  };
  P.claimToast = function (res, title) {
    const m = mergeRes(res), simple = m.length === 1 && m[0].t !== 'item';
    if (simple) { const d = E.describe(m[0]); this.toast(`${d.title} ${d.sub}`); Audio.play('buy'); } else this.showRewards(title, res);
  };
  P.afterClaim = function () { this.coins(); this.refreshRewards(); this.refreshMenu(); };

  // ---------- Passe de Temporada ----------
  P.renderPass = function () {
    const I = PS.passInfo(), head = $('pass-head'), wrap = $('pass-wrap'), keep = wrap.querySelector('.pass-scroll'), sx = keep ? keep.scrollLeft : null;
    $('pass-season').textContent = `${I.season} · termina em ${E.fmtLeft(I.left)}`;
    const cnt = PS.claimableCount();
    head.innerHTML = `<div class="lv-ring pass-ring" style="--p:${I.max ? 100 : Math.round((I.cur / I.need) * 100)}"><em>${I.lvl}</em></div>
      <div class="ph-main"><b>${I.max ? 'Nível máximo!' : `Nível ${I.lvl} de ${PASS_LEVELS}`}</b><div class="xpbar"><i style="width:${I.max ? 100 : (I.cur / I.need) * 100}%"></i></div><small>${I.max ? 'Você completou o passe' : `${I.cur} / ${I.need} XP para o nível ${I.lvl + 1}`} · XP vem de partidas e missões</small></div>
      <div class="ph-btns">${I.premium ? '<span class="premtag">★ PREMIUM ATIVO</span>' : `<button class="btn small primary" id="pass-prem"><span>PREMIUM</span><span class="pr">${curIcon('d')}${PASS_PREMIUM_COST}</span></button>`}
        <button class="btn small" id="pass-lvl" ${I.max ? 'disabled' : ''}><span>+1 NÍVEL</span><span class="pr">${curIcon('d')}${PASS_LEVEL_COST}</span></button>
        <button class="btn small gold" id="pass-all" ${cnt ? '' : 'disabled'}><span>RESGATAR TUDO${cnt ? ' (' + cnt + ')' : ''}</span></button></div>`;
    let cols = '';
    for (let l = 1; l <= PASS_LEVELS; l++) cols += `<div class="pc${l <= I.lvl ? ' reached' : ''}${l === I.lvl + 1 ? ' next' : ''}"><i class="pc-n">${l}</i>${this.passTile(l, 'free')}${this.passTile(l, 'prem')}</div>`;
    wrap.innerHTML = `<div class="pass-labels"><span></span><span>GRÁTIS</span><span class="prem">PREMIUM</span></div><div class="pass-scroll" id="pass-scroll">${cols}</div>`;
    const sc = $('pass-scroll'); requestAnimationFrame(() => { sc.scrollLeft = sx != null ? sx : Math.max(0, (Math.min(I.lvl, PASS_LEVELS) - 1) * 76 - 60); });
    wrap.querySelectorAll('[data-pl]').forEach((b) => b.addEventListener('click', () => this.claimPass(+b.dataset.pl, b.dataset.pt)));
    const pr = $('pass-prem'); if (pr) pr.addEventListener('click', () => this.buyPremium());
    $('pass-lvl').addEventListener('click', () => this.buyPassLevel()); $('pass-all').addEventListener('click', () => this.claimAllPass());
    fillThumbs(wrap, this.th(), ++this.thTok);
  };
  P.passTile = function (l, tr) {
    const s = PS.passState(l, tr), rw = passRewards(l, tr), st = s.got ? 'got' : s.can ? 'can' : s.locked && s.reached ? 'plock' : s.reached ? 'ok' : 'fut';
    const inner = rw.map((r) => (r.t === 'item' ? rewTile(r) : `<div class="pm">${rewMini(r)}</div>`)).join('');
    return `<button class="pt ${tr} ${st}" data-pl="${l}" data-pt="${tr}" aria-label="Nível ${l}, trilha ${tr === 'prem' ? 'premium' : 'grátis'}">${inner}${s.got ? `<span class="pt-ok">${ICON.check}</span>` : s.locked ? `<span class="pt-lk">${ICON.lock}</span>` : ''}</button>`;
  };
  P.claimPass = function (l, tr) {
    const r = PS.claimLevel(l, tr);
    if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; }
    this.afterClaim(); this.renderPass(); this.claimToast(r.res, `Passe · nível ${l}`);
  };
  P.claimAllPass = function () { const res = PS.claimAllPass(); if (!res.length) return; this.afterClaim(); this.renderPass(); this.showRewards('Recompensas do passe', res, 'RESGATADO'); };
  P.buyPremium = async function () {
    if (!(await this.confirm('Comprar Passe Premium?', `Custa ${PASS_PREMIUM_COST} diamantes e libera a trilha premium desta temporada.`))) return;
    const r = PS.buyPremium(); if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; }
    Audio.play('buy'); this.toast('Passe Premium ativado!'); this.afterClaim(); this.renderPass();
  };
  P.buyPassLevel = function () {
    const r = PS.buyLevels(1); if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; }
    Audio.play('buy'); this.toast(`Passe no nível ${r.lvl}!`); this.afterClaim(); this.renderPass();
  };

  // ---------- Eventos ----------
  P.renderEvents = function () {
    const c = EV.ensureEvent(), ev = c.ev, tab = this.tab.ev || 'ch', body = $('ev-body');
    $('ev-tok').textContent = n2(SAVE.ev.tok); $('ev-tokn').textContent = ev.tok; $('ev-tokchip').style.setProperty('--tc', ev.color);
    $('ev-banner').style.setProperty('--tc', ev.color); $('ev-banner').innerHTML = `<div><b>${ev.name}</b><small>${ev.sub}</small></div><div class="evr"><span>Termina em</span><b>${E.fmtLeft(c.left)}</b></div><div class="evr"><span>${ev.tok} no total</span><b>${n2(SAVE.ev.earned || 0)}</b></div>`;
    document.querySelectorAll('#tabs-ev button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const tok = `<span class="tok"></span>`;
    if (tab === 'ch') {
      body.innerHTML = EV.challenges().map((ch) => `<div class="offer ${ch.claimed ? 'done' : ''}"><div class="of-main"><b>${ch.txt}</b><div class="xpbar"><i style="width:${(ch.prog / ch.goal) * 100}%"></i></div><small>${ch.prog} / ${ch.goal} · ${ch.r.map(rewMini).join(' ')}</small></div><div class="of-buy">${ch.claimed ? `<span class="okmark">${ICON.check}</span>` : `<button class="btn small ${ch.done ? 'primary' : ''}" data-ch="${ch.id}" ${ch.done ? '' : 'disabled'}><span>RESGATAR</span></button>`}</div></div>`).join('') + `<p class="evnote">As partidas dão fichas: 3 por partida, +1 por abate (até 5), +10 por vitória. Fichas que sobrarem viram ouro quando o evento acabar.</p>`;
      body.querySelectorAll('[data-ch]').forEach((b) => b.addEventListener('click', () => { const r = EV.claimChallenge(b.dataset.ch); if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; } this.afterClaim(); this.renderEvents(); this.claimToast(r.res, 'Desafio concluído'); }));
    } else if (tab === 'track') {
      const T = EV.track(), max = T[T.length - 1].at, e = SAVE.ev.earned || 0;
      body.innerHTML = `<div class="trackbar"><div class="xpbar gold"><i style="width:${Math.min(100, (e / max) * 100)}%"></i></div><small>${n2(e)} / ${max} ${ev.tok} acumuladas</small></div><div class="ms-row">${T.map((t) => `<button class="ms ${t.claimed ? 'got' : t.reached ? 'can' : ''}" data-ms="${t.i}"><i>${t.at}</i><div class="ms-r">${t.r.map((r) => (r.t === 'item' ? rewTile(r) : `<div class="pm">${rewMini(r)}</div>`)).join('')}</div><em>${t.claimed ? 'Resgatado' : t.reached ? 'RESGATAR' : 'Bloqueado'}</em></button>`).join('')}</div>`;
      body.querySelectorAll('[data-ms]').forEach((b) => b.addEventListener('click', () => { const r = EV.claimTrack(+b.dataset.ms); if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; } this.afterClaim(); this.renderEvents(); this.claimToast(r.res, 'Recompensa do evento'); }));
      fillThumbs(body, this.th(), ++this.thTok);
    } else if (tab === 'shop') {
      body.innerHTML = `<div class="evshop">${EV.shopList().map((s) => { const rr = s.k ? [{ t: 'item', k: s.k }] : s.r; return `<div class="exc ${s.soldOut ? 'done' : ''}">${rr.map((r) => rewTile(r)).join('')}<span class="pr"><span class="tok"></span>${s.cost}</span><small>${s.limit ? `Trocas: ${s.n}/${s.limit}` : s.owned ? 'Você já tem' : 'Item exclusivo'}</small><button class="btn small ${s.soldOut || !s.afford ? '' : 'primary'}" data-sh="${s.id}" ${s.soldOut ? 'disabled' : ''}><span>${s.soldOut ? (s.owned ? 'TEM' : 'ESGOTADO') : s.afford ? 'TROCAR' : 'FALTAM ' + (s.cost - SAVE.ev.tok)}</span></button></div>`; }).join('')}</div>`;
      body.querySelectorAll('[data-sh]').forEach((b) => b.addEventListener('click', () => { const r = EV.buyShop(b.dataset.sh); if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; } this.afterClaim(); this.renderEvents(); this.claimToast(r.res, 'Troca concluída'); }));
      fillThumbs(body, this.th(), ++this.thTok);
    } else {
      body.innerHTML = EV.offers().map((o) => { const rr = o.items ? o.items.map((k) => ({ t: 'item', k })) : o.r; return `<div class="offer big ${o.locked ? 'done' : ''}"><div class="of-main"><b>${o.name} <em class="limited">OFERTA LIMITADA</em></b><small>${o.desc}</small><div class="of-rt">${rr.map((r) => rewTile(r)).join('')}</div><small class="cd">Termina em ${E.fmtLeft(o.left)} · compra única</small></div><div class="of-buy"><span class="pr">${curIcon(o.price.cur)}${n2(o.price.n)}</span><button class="btn small ${o.locked ? '' : 'primary'}" data-of="${o.id}" ${o.locked ? 'disabled' : ''}><span>${o.bought ? 'COMPRADO' : o.all ? 'JÁ TEM TUDO' : 'COMPRAR'}</span></button></div></div>`; }).join('');
      body.querySelectorAll('[data-of]').forEach((b) => b.addEventListener('click', () => { const r = EV.buyOffer(b.dataset.of); if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; } this.afterClaim(); this.renderEvents(); this.showRewards(r.o.name, r.res, 'COMPRA CONCLUÍDA'); }));
      fillThumbs(body, this.th(), ++this.thTok);
    }
  };

  // ---------- Presentes ----------
  P.renderGifts = function () {
    const tab = this.tab.gifts || 'login', body = $('gifts-body');
    document.querySelectorAll('#tabs-gifts button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const mc = E.unclaimedMail(), bt = $('bdg-mailtab'); bt.textContent = mc || ''; bt.classList.toggle('on', !!mc);
    if (tab === 'login') {
      const s = E.loginState();
      body.innerHTML = `<div class="logincal">${s.cal.map((d) => `<div class="day ${d.state}"><i>DIA ${d.day}</i><div class="dr">${d.rewards.map((r) => `<div class="pm">${rewMini(r)}</div>`).join('')}</div><em>${d.state === 'done' ? '✓' : d.state === 'today' ? 'HOJE' : ''}</em></div>`).join('')}</div>
        <div class="loginact"><small>Sequência atual: <b>${s.streak}</b> ${s.streak === 1 ? 'dia' : 'dias'}. Faltou um dia? A sequência recomeça no dia 1.</small><button class="btn primary" id="btn-login" ${s.done ? 'disabled' : ''}><span>${s.done ? 'JÁ RESGATADO HOJE' : 'RESGATAR DIA ' + s.day}</span></button></div>`;
      $('btn-login').addEventListener('click', () => { const r = E.claimLogin(); if (!r) { this.toast('Você já resgatou hoje'); Audio.play('deny'); return; } this.afterClaim(); this.renderGifts(); this.claimToast(r.res, `Login diário · dia ${r.day}`); });
    } else if (tab === 'mail') {
      const list = SAVE.mail;
      body.innerHTML = (mc ? `<button class="btn small gold mailall" id="mail-all"><span>RESGATAR TUDO (${mc})</span></button>` : '') + (list.length ? list.map((m) => { const has = m.rewards && m.rewards.length; return `<div class="offer mail ${m.claimed || !has ? 'done' : ''}"><div class="of-main"><b>${m.title}</b><small>${m.body}</small>${has ? `<div class="of-items">${m.rewards.map(rewMini).join('')}</div>` : ''}</div><div class="of-buy">${has && !m.claimed ? `<button class="btn small primary" data-mail="${m.id}"><span>RESGATAR</span></button>` : `<button class="btn small" data-del="${m.id}"><span>${m.claimed ? 'APAGAR' : 'LER'}</span></button>`}</div></div>`; }).join('') : '<p class="empty">Nenhuma mensagem. Presentes de eventos e do passe chegam aqui.</p>');
      body.querySelectorAll('[data-mail]').forEach((b) => b.addEventListener('click', () => { const r = E.claimMail(b.dataset.mail); if (!r) { this.toast('Já resgatado'); return; } this.afterClaim(); this.renderGifts(); this.claimToast(r, 'Presente do correio'); }));
      body.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { Audio.play('click'); E.deleteMail(b.dataset.del); this.renderGifts(); this.refreshRewards(); }));
      const all = $('mail-all'); if (all) all.addEventListener('click', () => { const r = E.claimAllMail(); this.afterClaim(); this.renderGifts(); this.showRewards('Correio', r, 'RESGATADO'); });
    } else if (tab === 'codes') {
      const used = Object.keys(SAVE.codes);
      body.innerHTML = `<div class="pcard codebox"><h4>CÓDIGO DE PRESENTE</h4><p>Digite um código para ganhar ouro, diamantes e outros prêmios. Cada código vale uma vez.</p><div class="coderow"><input id="inp-code" maxlength="24" autocomplete="off" spellcheck="false" placeholder="Ex.: ULTIMAZONA" aria-label="Código de presente"><button class="btn primary" id="btn-code"><span>RESGATAR</span></button></div><small id="code-msg"></small>${used.length ? `<small class="usedc">Códigos já usados: ${used.join(', ')}</small>` : ''}</div>`;
      const inp = $('inp-code'); inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('btn-code').click(); });
      $('btn-code').addEventListener('click', () => { const r = E.redeem(inp.value); const m = $('code-msg'); if (!r.ok) { m.textContent = r.err; m.className = 'bad'; Audio.play('deny'); return; } m.textContent = ''; this.afterClaim(); this.renderGifts(); this.showRewards('Código ' + r.code, r.res, 'CÓDIGO RESGATADO'); });
    } else {
      body.innerHTML = `<div class="pcard"><h4>COMO GANHAR OURO</h4><p>Partidas (por abate, posição e vitória), missões diárias, semanais e especiais, Cofre diário, recompensa diária e subir de nível.</p></div>
        <div class="pcard"><h4>COMO GANHAR DIAMANTES</h4><p>Passe de Temporada, primeira vitória do dia (+5), calendário de login, a cada 5 níveis, conquistas, missões semanais e especiais, desafios de evento e códigos de presente. Os diamantes são ganhos só jogando: não há compra com dinheiro real neste jogo.</p></div>
        <div class="pcard"><h4>COMO GANHAR XP DO PASSE</h4><p>Cada partida rende XP do passe, e as missões diárias dão mais. Vitórias dão bônus.</p></div>`;
    }
  };

  // ---------- Perfil: missões diárias / semanais / especiais ----------
  P.renderMissions = function (el, ms) {
    const tab = this.tab.mis || 'day', tabs = `<div class="tabs rk-tabs">${[['day', 'Diárias'], ['week', 'Semanais'], ['special', 'Especiais']].map(([k, t]) => `<button data-mis="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    let h = '';
    const row = (txt, shown, goal, rw, done, claimed, attr, idx) => { const pct = Math.min(100, (shown / goal) * 100); return `<div class="mis ${done ? 'done' : ''} ${claimed ? 'got' : ''}"><div class="mt"><b>${txt}</b><small>${claimed ? 'Resgatada' : n2(shown) + ' / ' + n2(goal)}</small><div class="mrw">${rw}</div><div class="xpbar"><i style="width:${pct}%"></i></div></div>${claimed ? `<span class="okmark">${ICON.check}</span>` : `<button class="btn ${done ? 'primary' : ''}" ${attr}="${idx}" ${done ? '' : 'disabled'}>RESGATAR</button>`}</div>`; };
    if (tab === 'day') {
      const rd = ms.list.filter((m) => m.prog >= m.g && !m.claimed).length;
      h = `<div class="pcard"><h4>MISSÕES DO DIA${rd ? ` · ${rd} PRONTA${rd > 1 ? 'S' : ''}` : ''} · renovam em ${E.fmtLeft(E.msToNextDay())}</h4>${ms.list.map((m, i) => { const d = this.POOLREF.find((p) => p.id === m.id), shown = m.id === 'time' || m.id === 'dmg' ? Math.floor(m.prog) : Math.round(m.prog); return row(d.txt(m.g), shown, m.g, `<span class="rm"><span class="coin"></span><b>${m.reward}</b></span><span class="rm"><span class="ci">${ICON.bolt}</span><b>40</b><small>XP</small></span><span class="rm"><span class="ci">${ICON.star}</span><b>60</b><small>XP passe</small></span>`, m.prog >= m.g, m.claimed, 'data-claim', i); }).join('')}</div>`;
    } else if (tab === 'week') {
      const W = Q.ensureWeekly(), rd = Q.readyWeekly();
      h = `<div class="pcard"><h4>MISSÕES DA SEMANA${rd ? ` · ${rd} PRONTA${rd > 1 ? 'S' : ''}` : ''} · renovam em ${E.fmtLeft(E.msToNextWeek())}</h4>${W.list.map((m, i) => row(Q.weeklyText(m), Math.floor(m.prog), m.g, m.rw.map(rewMini).join(''), m.prog >= m.g, m.claimed, 'data-wk', i)).join('')}</div>`;
    } else {
      const L = Q.specialList(), rd = L.filter((s) => s.done && !s.claimed).length;
      h = `<div class="pcard"><h4>MISSÕES ESPECIAIS${rd ? ` · ${rd} PRONTA${rd > 1 ? 'S' : ''}` : ''}</h4>${L.map((s) => row(s.txt, s.cur, s.goal, s.rw.map(rewMini).join(''), s.done, s.claimed, 'data-sp', s.id)).join('')}</div>`;
    }
    el.innerHTML = tabs + h;
    el.querySelectorAll('[data-mis]').forEach((b) => b.addEventListener('click', () => { Audio.play('click'); this.tab.mis = b.dataset.mis; this.renderProfile(); }));
    el.querySelectorAll('[data-wk]').forEach((b) => b.addEventListener('click', () => { const r = Q.claimWeekly(+b.dataset.wk); if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; } this.afterClaim(); this.renderProfile(); this.claimToast(r.res, 'Missão semanal'); }));
    el.querySelectorAll('[data-sp]').forEach((b) => b.addEventListener('click', () => { const r = Q.claimSpecial(b.dataset.sp); if (!r.ok) { this.toast(r.err); Audio.play('deny'); return; } this.afterClaim(); this.renderProfile(); this.claimToast(r.res, 'Missão especial'); }));
  };
}
