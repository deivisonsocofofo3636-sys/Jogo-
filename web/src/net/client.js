// Conexão com o servidor: acorda o serviço grátis, entra na conta, pede/recebe mensagens e reconecta sozinho.
import { decodeSnap, PROTO } from './shared.js';

export const DEFAULT_SERVER = ''; // preencha com o endereço do seu servidor para os jogadores não precisarem digitar
const K_URL = 'ultimazona.server', K_TOKEN = 'ultimazona.token';
const read = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
const write = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* sem armazenamento */ } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// aceita "meu-jogo.onrender.com", "https://..." ou "ws://192.168.0.10:8080"
export function normalizeUrl(s) {
  s = String(s || '').trim().replace(/\s+/g, ''); if (!s) return '';
  const local = /^(wss?:\/\/|https?:\/\/)?(localhost|127\.|10\.|192\.168\.)/i.test(s);
  if (/^https:\/\//i.test(s)) s = 'wss://' + s.slice(8); else if (/^http:\/\//i.test(s)) s = 'ws://' + s.slice(7); else if (!/^wss?:\/\//i.test(s)) s = (local ? 'ws://' : 'wss://') + s;
  try { const u = new URL(s); return u.protocol + '//' + u.host; } catch (e) { return ''; }
}

export class NetClient {
  constructor() {
    this.url = read(K_URL) || normalizeUrl(DEFAULT_SERVER); this.token = read(K_TOKEN); this.profile = null; this.room = null;
    this.ws = null; this.state = 'off'; this.rid = 0; this.pending = new Map(); this.subs = new Map(); this.gen = 0; this.retry = 0;
  }
  on(type, fn) { (this.subs.get(type) || this.subs.set(type, new Set()).get(type)).add(fn); return () => this.subs.get(type).delete(fn); }
  emit(type, data) { for (const fn of this.subs.get(type) || []) { try { fn(data); } catch (e) { console.error(e); } } }
  setState(s, info) { this.state = s; this.emit('state', info); }
  setUrl(u) { const n = normalizeUrl(u); if (!n) return false; if (n !== this.url) { this.disconnect(); this.setToken(''); this.url = n; } write(K_URL, n); return true; }
  forgetUrl() { this.disconnect(); this.url = ''; write(K_URL, ''); this.setToken(''); }
  setToken(t) { this.token = t || ''; write(K_TOKEN, this.token); if (!t) this.profile = null; }

  // abre a conexão (tenta por até 100 s: o servidor grátis demora para acordar)
  connect() {
    if (this.state === 'on') return Promise.resolve();
    if (this.opening) return this.opening;
    const gen = ++this.gen; this.setState('connecting');
    this.opening = (async () => {
      const until = Date.now() + 100000;
      try { fetch(this.url.replace(/^ws/, 'http') + '/', { mode: 'no-cors' }).catch(() => {}); } catch (e) { /* só para acordar */ }
      for (;;) {
        try { await this.open(gen); break; } catch (e) {
          if (gen !== this.gen) throw new Error('cancelado');
          if (Date.now() > until || e.fatal) { this.setState('off'); throw e.fatal ? e : new Error('Não consegui falar com o servidor. Confira o endereço e a internet.'); }
          await sleep(3000); if (gen !== this.gen) throw new Error('cancelado');
        }
      }
      this.retry = 0; this.setState('on');
      if (this.token) {
        try { const r = await this.req('resume', { token: this.token }); this.profile = r.profile; this.emit('profile', r.profile); }
        catch (e) { if (this.state === 'on') { this.setToken(''); this.emit('profile', null); } }
      }
    })().finally(() => { this.opening = null; });
    return this.opening;
  }

  open(gen) {
    return new Promise((resolve, reject) => {
      let ws; try { ws = new WebSocket(this.url); } catch (e) { const err = new Error('Endereço inválido.'); err.fatal = true; return reject(err); }
      ws.binaryType = 'arraybuffer'; let ready = false;
      const timer = setTimeout(() => ws.close(), 40000);
      // algumas prévias online proíbem conexões externas: avisa na hora em vez de ficar tentando
      const deny = (e) => { if (!String(e.blockedURI).startsWith('ws')) return; const err = new Error('Esta prévia não deixa o jogo se conectar. Para jogar online, use o APK ou o arquivo HTML.'); err.fatal = true; clearTimeout(timer); reject(err); ws.close(); };
      const doc = typeof document !== 'undefined' ? document : null; if (doc) doc.addEventListener('securitypolicyviolation', deny);
      const unwatch = () => { if (doc) doc.removeEventListener('securitypolicyviolation', deny); };
      ws.onmessage = (ev) => {
        if (gen !== this.gen) return ws.close();
        if (typeof ev.data !== 'string') { const s = decodeSnap(ev.data); if (s) this.emit('snap', s); return; }
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!ready) {
          if (m.t !== 'hello') return; clearTimeout(timer);
          if (m.v !== PROTO) { const err = new Error('O jogo e o servidor estão em versões diferentes. Atualize os dois.'); err.fatal = true; reject(err); return ws.close(); }
          ready = true; this.ws = ws; unwatch(); return resolve();
        }
        this.receive(m);
      };
      ws.onclose = () => {
        clearTimeout(timer); unwatch(); if (!ready) return reject(new Error('sem conexão'));
        if (this.ws !== ws) return; this.ws = null; this.room = null;
        for (const p of this.pending.values()) p.reject(new Error('A conexão caiu.')); this.pending.clear();
        this.setState('off'); this.emit('room', null); this.emit('lost');
        if (gen === this.gen) this.reconnect(gen);
      };
    });
  }

  async reconnect(gen) {
    const wait = Math.min(15000, 1000 * 2 ** this.retry++); await sleep(wait);
    if (gen !== this.gen || this.state !== 'off' || this.retry > 8) return;
    try { await this.connect(); } catch (e) { if (this.state === 'off' && this.retry <= 8) this.reconnect(this.gen); }
  }

  receive(m) {
    if (m.t === 'ok' || m.t === 'err') {
      const p = this.pending.get(m.rid);
      if (p) { this.pending.delete(m.rid); if (m.t === 'ok') p.resolve(m); else p.reject(new Error(m.msg)); return; }
      if (m.t === 'err') this.emit('error', m.msg);
      return;
    }
    if (m.t === 'room') this.room = m.room;
    if (m.t === 'profile' && this.profile) { this.profile = { ...this.profile, xp: m.xp, stats: m.stats }; }
    if (m.t === 'kicked') { this.gen++; this.setToken(''); }
    this.emit(m.t, m); this.emit('*', m);
    if (m.t === 'kicked') { const ws = this.ws; this.ws = null; if (ws) ws.close(); this.setState('off'); }
  }

  send(m) { if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(m)); return true; } return false; }

  req(t, data = {}, ms = 25000) {
    return new Promise((resolve, reject) => {
      const rid = ++this.rid;
      if (!this.send({ ...data, t, rid })) return reject(new Error('Sem conexão com o servidor.'));
      this.pending.set(rid, { resolve, reject });
      setTimeout(() => { if (this.pending.delete(rid)) reject(new Error('O servidor não respondeu.')); }, ms);
    });
  }

  // register / login / recover: guarda a sessão
  async auth(kind, data) {
    const r = await this.req(kind, data); this.setToken(r.token); this.profile = r.profile; this.emit('profile', r.profile); return r;
  }
  async logout() { try { await this.req('logout'); } catch (e) { /* sai mesmo assim */ } this.setToken(''); this.room = null; this.emit('profile', null); }
  disconnect() { this.gen++; const ws = this.ws; this.ws = null; this.room = null; this.opening = null; this.pending.clear(); if (ws) ws.close(); this.setState('off'); }
}
