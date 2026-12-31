// Tela ONLINE: servidor, conta, perfil, salas, chat e ligação das mensagens com a partida.
import { NetClient } from './client.js';
import { ONLINE_MODES } from './shared.js';
import { SAVE, save } from '../storage.js';
import { Audio } from '../audio.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAVE_KEY = 'ultimazona.save.v1';
const GAME_MSGS = new Set(['inv', 'zone', 'hp', 'die', 'loot+', 'loot-', 'shot', 'wall+', 'wall', 'wall-', 'nade', 'emote', 'pos', 'end', 'chat', 'war', 'boss', 'dact', 'daim', 'storm', 'wave', 'mounted', 'unmounted', 'mt', 'mfire', 'mis', 'dhit']);
const xpParts = (xp) => { let l = 1, rest = xp || 0; while (rest >= 120 + 60 * (l - 1)) { rest -= 120 + 60 * (l - 1); l++; } return { l, rest, need: 120 + 60 * (l - 1) }; };

export class OnlineUI {
  constructor(app) {
    this.app = app; const net = (this.net = new NetClient());
    this.tab = 'login'; this.mode = 'solo'; this.chat = []; this.cd = null; this.error = ''; this.recovery = ''; this.inbox = null; this.seq = 0; this.busy = false;
    net.on('state', () => this.refresh()); net.on('profile', () => this.refresh());
    net.on('room', () => { if (!net.room) { this.chat = []; this.cd = null; } else if (net.room.cd == null) this.cd = null; else this.cd = net.room.cd; this.refresh(); });
    net.on('cd', (m) => { this.cd = m.s; this.paintCd(); });
    net.on('error', (msg) => this.app.ui.toast(msg));
    net.on('snap', (s) => { const m = this.app.match; if (m && m.online && !this.inbox) m.snap(s); });
    net.on('*', (m) => this.route(m));
    net.on('lost', () => { const m = this.app.match; if (m && m.online && !m.over) m.hud.banner('CONEXÃO PERDIDA', 'Tentando reconectar…', 6000); });
    this.bindChat();
  }

  // ---------- mensagens ----------
  route(m) {
    if (m.t === 'kicked') { this.app.ui.toast('Sua conta entrou em outro aparelho'); this.leaveGame(); return; }
    if (m.t === 'abort') { this.app.ui.toast(m.msg); this.leaveGame(); return; }
    if (m.t === 'prepare') { this.app.prepareOnline().then(() => this.net.send({ t: 'ready' })).catch((e) => { console.error(e); this.app.ui.toast('Erro ao carregar a partida'); this.leaveGame(); }); return; }
    if (m.t === 'start') {
      const seq = ++this.seq; this.inbox = [];
      this.app.startOnline(m, this.net).then((match) => { if (seq !== this.seq) return; const list = this.inbox || []; this.inbox = null; for (const x of list) match.handle(x); })
        .catch((e) => { console.error(e); this.inbox = null; this.app.ui.toast('Erro ao iniciar a partida'); this.leaveGame(); });
      return;
    }
    if (GAME_MSGS.has(m.t)) {
      if (this.inbox) { this.inbox.push(m); return; }
      const match = this.app.match; if (match && match.online) { match.handle(m); return; }
      if (m.t === 'chat') this.addChat(m);
    }
  }

  abandon() { this.seq++; this.inbox = null; this.net.send({ t: 'quit' }); this.net.send({ t: 'leave' }); }
  leaveGame() { this.abandon(); if (this.app.match && this.app.match.online) this.app.toMenu(); else if (this.app.mode === 'loading') this.app.toMenu(); }
  leaveScreen() { if (this.net.room) this.net.send({ t: 'leave' }); this.net.room = null; this.chat = []; }

  // ---------- tela ----------
  enter() {
    this.body = $('on-body'); if (!this.bound) { this.bound = true; this.bind(); }
    this.view = ''; this.error = ''; this.refresh();
    if (this.net.url && this.net.state === 'off') this.connect();
  }
  async connect() {
    this.error = ''; this.refresh();
    try { await this.net.connect(); } catch (e) { if (e.message !== 'cancelado') { this.error = e.message; this.refresh(); } }
  }
  pick() {
    const n = this.net;
    if (!n.url) return 'url';
    if (n.state === 'connecting') return 'wait';
    if (n.state !== 'on') return 'off';
    if (this.recovery) return 'code';
    if (!n.profile) return 'auth-' + this.tab;
    return n.room ? 'room' : 'home';
  }
  refresh() {
    if (!this.body || this.app.ui.cur !== 'online') return;
    const n = this.net, st = $('net-st'); st.className = 'net-st ' + n.state; st.querySelector('b').textContent = n.state === 'on' ? (n.profile ? n.profile.name : 'conectado') : n.state === 'connecting' ? 'conectando…' : 'desconectado';
    const v = this.pick(); if (v !== this.view) { this.view = v; this.body.innerHTML = this.build(v); this.body.scrollTop = 0; }
    if (v === 'off') $('on-err').textContent = this.error || 'Sem conexão com o servidor.';
    if (v === 'home') this.paintHome();
    if (v === 'room') this.paintRoom();
  }
  modeChips() { return `<div class="fchips on-modes">${Object.values(ONLINE_MODES).map((m) => `<button class="fchip${this.mode === m.id ? ' on' : ''}" data-om="${m.id}">${m.name}</button>`).join('')}</div>`; }
  build(v) {
    const change = '<button class="btn small" data-on="change">TROCAR SERVIDOR</button>';
    if (v === 'url') return `<div class="on-card narrow"><h3>SERVIDOR</h3><p>Digite o endereço do servidor do jogo. Você só precisa fazer isso uma vez.</p><form data-form="url" autocomplete="off"><input name="url" placeholder="seu-servidor.onrender.com" autocapitalize="off" spellcheck="false" inputmode="url" required><button class="btn primary" type="submit"><span>CONECTAR</span></button></form></div>`;
    if (v === 'wait') return `<div class="on-card narrow center"><div class="spin-ring"></div><h3>CONECTANDO…</h3><p>O servidor grátis dorme quando ninguém joga. A primeira conexão pode levar até 1 minuto.</p>${change}</div>`;
    if (v === 'off') return `<div class="on-card narrow center"><h3>SEM CONEXÃO</h3><p id="on-err"></p><p class="mut">${esc(this.net.url)}</p><button class="btn primary" data-on="retry"><span>TENTAR DE NOVO</span></button>${change}</div>`;
    if (v === 'code') return `<div class="on-card narrow center"><h3>GUARDE SEU CÓDIGO</h3><p>É a única forma de recuperar a conta se você esquecer a senha. Anote ou copie agora.</p><div class="bigcode seltext">${esc(this.recovery)}</div><button class="btn" data-on="copyrec">COPIAR</button><button class="btn primary" data-on="gotrec"><span>JÁ ANOTEI</span></button></div>`;
    if (v.startsWith('auth')) {
      const t = this.tab, tabs = [['login', 'ENTRAR'], ['register', 'CRIAR CONTA'], ['recover', 'ESQUECI A SENHA']];
      return `<div class="on-card narrow"><div class="fchips">${tabs.map(([id, n]) => `<button class="fchip${t === id ? ' on' : ''}" data-tabon="${id}">${n}</button>`).join('')}</div>
        <form data-form="${t}" autocomplete="off"><input name="u" placeholder="Usuário" maxlength="14" autocapitalize="off" spellcheck="false" required>
        ${t === 'recover' ? '<input name="code" placeholder="Código de recuperação" maxlength="20" autocapitalize="characters" spellcheck="false" required>' : ''}
        <input name="p" type="password" placeholder="${t === 'recover' ? 'Nova senha' : 'Senha'} (6 ou mais)" maxlength="64" required>
        <button class="btn primary" type="submit"><span>${t === 'login' ? 'ENTRAR' : t === 'register' ? 'CRIAR CONTA' : 'TROCAR SENHA'}</span></button></form>${change}</div>`;
    }
    if (v === 'home') return `<div class="on-grid"><div class="on-card"><div class="oprof"><button class="photo" data-on="photo" aria-label="Trocar foto" id="on-photo"></button><div><b id="on-name"></b><small id="on-id" class="seltext"></small><small id="on-lvl"></small><div class="xpbar slim"><i id="on-xp"></i></div></div></div>
        <div class="ostats" id="on-stats"></div><div class="on-row"><button class="btn small" data-on="cloudput">SALVAR NA NUVEM</button><button class="btn small" data-on="cloudget">BAIXAR DA NUVEM</button></div><small class="mut" id="on-cloud"></small>
        <div class="on-row"><button class="btn small" data-on="logout">SAIR DA CONTA</button>${change}</div><input type="file" accept="image/*" id="on-file" hidden></div>
      <div class="on-card"><h3>JOGAR ONLINE</h3><div id="on-modes"></div><button class="btn primary big" data-on="quick"><span>PARTIDA RÁPIDA</span></button><button class="btn" data-on="create">CRIAR SALA COM AMIGOS</button>
        <form data-form="join" class="join" autocomplete="off"><input name="code" placeholder="CÓDIGO" maxlength="5" autocapitalize="characters" spellcheck="false" required><button class="btn" type="submit">ENTRAR NA SALA</button></form></div></div>`;
    if (v === 'room') return `<div class="on-grid"><div class="on-card"><div class="rhead"><div><small id="rm-kind"></small><div class="bigcode seltext" id="rm-code"></div></div><button class="btn small" data-on="copycode" id="rm-copy">COPIAR</button></div><div id="rm-modes"></div><div class="rcount"><b id="rm-count"></b><span id="rm-cd"></span></div><ul class="plist" id="rm-list"></ul><div class="on-row"><button class="btn primary" data-on="start" id="rm-start"><span>COMEÇAR</span></button><button class="btn danger" data-on="leave">SAIR DA SALA</button></div></div>
      <div class="on-card chatpane"><h3>CHAT</h3><div class="msgs" id="rm-chat"></div><form data-form="chat" class="say" autocomplete="off"><input name="text" id="rm-inp" maxlength="120" placeholder="Mensagem"><button class="btn small" type="submit">ENVIAR</button></form></div></div>`;
    return '';
  }
  paintHome() {
    const p = this.net.profile, x = xpParts(p.xp), s = p.stats, ph = $('on-photo');
    ph.textContent = ''; if (/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p.photo || '')) ph.style.backgroundImage = `url(${p.photo})`; else { ph.style.backgroundImage = ''; ph.textContent = p.name[0].toUpperCase(); }
    $('on-name').textContent = p.name; $('on-id').textContent = 'ID ' + p.id; $('on-lvl').textContent = `Nível online ${x.l} · ${x.rest}/${x.need} XP`; $('on-xp').style.width = Math.round((x.rest / x.need) * 100) + '%';
    $('on-stats').innerHTML = [['Partidas', s.matches], ['Vitórias', s.wins], ['Top 3', s.top3], ['Abates', s.kills], ['Dano', s.dmg]].map(([k, v]) => `<div><b>${Number(v) || 0}</b><small>${k}</small></div>`).join('');
    $('on-cloud').textContent = p.cloudAt ? 'Progresso na nuvem: ' + new Date(p.cloudAt).toLocaleString('pt-BR') : 'Progresso ainda não salvo na nuvem.';
    $('on-modes').innerHTML = this.modeChips();
  }
  paintRoom() {
    const r = this.net.room; this.mode = r.mode;
    $('rm-kind').textContent = r.priv ? 'CÓDIGO DA SALA' : 'PARTIDA RÁPIDA'; $('rm-code').textContent = r.priv ? r.code : ONLINE_MODES[r.mode].name; $('rm-copy').hidden = !r.priv;
    $('rm-modes').innerHTML = r.priv && r.host && !r.playing ? this.modeChips() : `<small class="mut">Modo: ${ONLINE_MODES[r.mode].name}</small>`;
    $('rm-count').textContent = `${r.players.length}/${r.max} jogadores`;
    $('rm-list').innerHTML = r.players.map((q) => `<li class="${q.me ? 'me' : ''}"><i>${esc(q.name[0].toUpperCase())}</i><span>${esc(q.name)}</span><small>${q.host ? 'dono · ' : ''}nível ${q.level}</small></li>`).join('');
    const b = $('rm-start'); b.hidden = !(r.priv && r.host && !r.playing); this.paintCd(); this.paintChat();
  }
  paintCd() {
    const e = $('rm-cd'), r = this.net.room; if (!e || !r) return;
    e.textContent = r.playing ? 'Partida em andamento…' : r.priv ? (r.host ? 'Toque em COMEÇAR quando todos entrarem' : 'Esperando o dono começar') : r.players.length < 2 ? 'Esperando pelo menos mais 1 jogador…' : this.cd != null ? `Começa em ${this.cd} s` : '';
  }
  addChat(m) { this.chat.push(m); if (this.chat.length > 40) this.chat.shift(); this.paintChat(); }
  paintChat() {
    const box = $('rm-chat'); if (!box) return; box.textContent = '';
    for (const m of this.chat) { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = m.from + ': '; p.append(b, document.createTextNode(m.text)); box.append(p); }
    box.scrollTop = box.scrollHeight;
  }

  // ---------- ações ----------
  bind() {
    const b = this.body;
    b.addEventListener('keydown', (e) => e.stopPropagation());
    b.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; this.submit(f.dataset.form, Object.fromEntries(new FormData(f)), f); });
    b.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tabon]'), m = e.target.closest('[data-om]'), a = e.target.closest('[data-on]');
      if (t) { Audio.play('click'); this.tab = t.dataset.tabon; this.refresh(); }
      else if (m) { Audio.play('click'); this.mode = m.dataset.om; if (this.net.room) this.net.req('mode', { mode: this.mode }).catch((x) => this.app.ui.toast(x.message)); m.parentElement.querySelectorAll('[data-om]').forEach((c) => c.classList.toggle('on', c === m)); }
      else if (a) { Audio.unlock(); Audio.play('click'); this.action(a.dataset.on).catch((x) => this.app.ui.toast(x.message)); }
    });
    b.addEventListener('change', (e) => { if (e.target.id === 'on-file' && e.target.files[0]) this.sendPhoto(e.target.files[0]).catch((x) => this.app.ui.toast(x.message)); });
  }
  look() { return { ci: SAVE.char, oi: SAVE.outfit, chute: SAVE.chute, pack: SAVE.pack, wskin: SAVE.wskin }; }
  async submit(kind, d, form) {
    const net = this.net, ui = this.app.ui;
    if (kind === 'chat') { if (d.text.trim()) net.req('chat', { text: d.text }, 3000).catch(() => {}); form.reset(); return; }
    if (this.busy) return; this.busy = true; const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    try {
      if (kind === 'url') { if (!net.setUrl(d.url)) throw new Error('Endereço inválido.'); this.connect(); }
      else if (kind === 'join') { this.app.fullscreen(); this.chat = []; await net.req('join', { code: d.code, look: this.look() }); }
      else { const r = await net.auth(kind, { u: d.u, p: d.p, code: d.code }); if (r.recovery) this.recovery = r.recovery; this.tab = 'login'; this.refresh(); }
    } catch (e) { ui.toast(e.message); } finally { this.busy = false; btn.disabled = false; }
  }
  async action(a) {
    const net = this.net, ui = this.app.ui;
    if (a === 'change') { net.forgetUrl(); this.error = ''; return this.refresh(); }
    if (a === 'retry') return this.connect();
    if (a === 'gotrec') { this.recovery = ''; return this.refresh(); }
    if (a === 'copyrec' || a === 'copycode') { const text = a === 'copyrec' ? this.recovery : net.room.code; try { await navigator.clipboard.writeText(text); ui.toast('Copiado'); } catch (e) { ui.toast('Anote: ' + text); } return; }
    if (a === 'quick' || a === 'create') { this.app.fullscreen(); this.chat = []; return net.req(a, { mode: this.mode, look: this.look() }); }
    if (a === 'start') { this.app.fullscreen(); return net.req('start'); }
    if (a === 'leave') { await net.req('leave'); this.chat = []; return; }
    if (a === 'logout') { if (await ui.confirm('Sair da conta?', 'Para voltar você vai precisar do usuário e da senha.')) await net.logout(); return; }
    if (a === 'photo') return $('on-file').click();
    if (a === 'cloudput') { save(); const r = await net.req('cloudPut', { data: JSON.stringify(SAVE) }); net.profile = { ...net.profile, cloudAt: r.at }; ui.toast('Progresso salvo na nuvem'); return this.refresh(); }
    if (a === 'cloudget') {
      const r = await net.req('cloudGet'); if (!r.data) return ui.toast('Ainda não há progresso salvo na nuvem');
      const d = JSON.parse(r.data); if (typeof d.coins !== 'number' || !d.stats) return ui.toast('O progresso da nuvem está inválido');
      if (!(await ui.confirm('Trocar o progresso deste aparelho?', 'O ouro, itens e nível daqui serão substituídos pelo que está na nuvem. O jogo vai reiniciar.'))) return;
      for (const k of Object.keys(SAVE)) delete SAVE[k]; Object.assign(SAVE, d); try { localStorage.setItem(SAVE_KEY, r.data); } catch (e) { return ui.toast('Este aparelho não deixou salvar'); }
      location.reload();
    }
  }
  async sendPhoto(file) {
    const url = URL.createObjectURL(file), img = new Image();
    try {
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Não consegui abrir essa imagem.')); img.src = url; });
      const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'), s = Math.min(img.width, img.height);
      g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 96, 96);
      const r = await this.net.req('photo', { data: c.toDataURL('image/jpeg', 0.82) }); this.net.profile = r.profile; this.app.ui.toast('Foto atualizada'); this.refresh();
    } finally { URL.revokeObjectURL(url); }
  }

  // chat durante a partida
  bindChat() {
    const form = $('chat-form'), inp = $('chat-inp'), say = (text) => {
      const m = this.app.match; if (!m || !m.online || !text.trim()) return;
      this.net.req('chat', { text, team: m.teamSize > 1 && $('chat-team').checked }, 3000).catch(() => {}); m.hud.closeOverlays();
    };
    inp.addEventListener('keydown', (e) => e.stopPropagation()); inp.addEventListener('keyup', (e) => e.stopPropagation());
    form.addEventListener('submit', (e) => { e.preventDefault(); say(inp.value); inp.value = ''; inp.blur(); });
    $('chat-quick').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) say(b.textContent); });
  }
}
