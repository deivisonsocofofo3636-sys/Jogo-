// Servidor da Última Zona: HTTP (teste de vida) + WebSocket (contas, salas, chat e partidas).
import http from 'node:http';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { openStore } from './db.js';
import { Accounts, UserError, profile } from './accounts.js';
import { Lobby } from './lobby.js';
import { loadWorld } from './world.js';
import { PROTO } from '../../src/net/shared.js';

export async function startServer(opts = {}) {
  const env = opts.env || process.env, port = opts.port ?? (+env.PORT || 8080);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const world = loadWorld(env.MAP_FILE || [path.join(here, 'map.json'), path.join(here, '..', 'map.json')].find((f) => fs.existsSync(f)));
  const store = await openStore(env), accounts = new Accounts(store);
  const log = opts.quiet ? () => {} : (m) => console.log(new Date().toISOString(), m);
  const chance = env.DRAGON_CHANCE != null && env.DRAGON_CHANCE !== '' ? +env.DRAGON_CHANCE : undefined; // teste: 1 = o dragão sempre desperta
  const lobby = new Lobby(world, accounts, log, { dragonChance: chance });
  const clients = new Set();

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' });
    res.end(`Última Zona: servidor no ar.\nJogadores conectados: ${clients.size}\nPartidas: ${lobby.games.size}\n`);
  });
  const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });

  wss.on('connection', (ws, req) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const c = {
      ws, ip, user: null, token: null, room: null, game: null, gp: null, look: null, budget: 120, last: Date.now(), alive: true, queue: Promise.resolve(),
      send(m) { if (ws.readyState === 1) ws.send(JSON.stringify(m)); },
      bin(b) { if (ws.readyState === 1 && ws.bufferedAmount < 65536) ws.send(b); }, // rede lenta: descarta a foto em vez de acumular
    };
    clients.add(c);
    ws.on('pong', () => (c.alive = true));
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const now = Date.now(); c.budget = Math.min(120, c.budget + (now - c.last) * 0.06); c.last = now; if (--c.budget < 0) return; // ~60 mensagens/s
      let m; try { m = JSON.parse(data); } catch (e) { return; }
      if (!m || typeof m.t !== 'string') return;
      const fail = (e) => { if (!(e instanceof UserError)) log('erro em ' + m.t + ': ' + (e.stack || e)); c.send({ t: 'err', rid: m.rid, for: m.t, msg: e instanceof UserError ? e.message : 'Erro no servidor. Tente de novo.' }); };
      // mensagens da partida são tratadas na hora; as de conta/sala entram em fila (uma de cada vez)
      if (GAME.has(m.t)) { try { if (c.game && c.gp && c.gp.conn === c) c.game.handle(c.gp, m); } catch (e) { fail(e); } return; }
      c.queue = c.queue.then(() => route(c, m)).catch(fail);
    });
    ws.on('close', () => { clients.delete(c); try { lobby.disconnect(c); } catch (e) { log(e.stack); } });
    ws.on('error', () => {});
    c.send({ t: 'hello', v: PROTO });
  });

  const GAME = new Set(['ready', 'jump', 'fall', 'drop', 'mv', 'shot', 'reload', 'switch', 'use', 'cancel', 'pick', 'ice', 'nade', 'boom', 'emote', 'resync', 'mount', 'unmount', 'whit', 'mis', 'mishit', 'mfire', 'dact', 'daim', 'dstorm', 'dwave']);

  // a mesma conta só fica conectada em um aparelho por vez
  function signIn(c, user, token) {
    for (const o of clients) if (o !== c && o.user && o.user.id === user.id) { o.send({ t: 'kicked' }); lobby.disconnect(o); o.user = null; o.game = null; o.ws.close(); }
    c.user = user; c.token = token;
  }
  const need = (c) => { if (!c.user) throw new UserError('Entre na sua conta primeiro.'); return c.user.id; };

  async function route(c, m) {
    const ok = (d = {}) => c.send({ t: 'ok', rid: m.rid, ...d });
    switch (m.t) {
      case 'ping': return ok();
      case 'register': case 'login': case 'recover': {
        const r = await accounts[m.t](m, c.ip); lobby.leave(c); signIn(c, r.user, r.token);
        ok({ token: r.token, recovery: r.recovery, profile: profile(r.user) }); lobby.rejoin(c); return;
      }
      case 'resume': {
        const r = await accounts.resume(m.token); signIn(c, r.user, m.token);
        ok({ profile: profile(r.user) }); lobby.rejoin(c); return;
      }
      case 'logout': { need(c); if (c.game && c.gp) c.game.quit(c.gp); lobby.leave(c); await accounts.logout(c.token); c.user = c.token = c.game = c.gp = null; return ok(); }
      case 'me': { c.user = (await store.userById(need(c))) || c.user; return ok({ profile: profile(c.user) }); }
      case 'photo': c.user = await accounts.setPhoto(need(c), m.data); return ok({ profile: profile(c.user) });
      case 'cloudPut': c.user = await accounts.cloudPut(need(c), m.data); return ok({ at: c.user.cloudAt });
      case 'cloudGet': return ok(await accounts.cloudGet(need(c)));
      case 'quick': need(c); lobby.quick(c, m.mode, m.look); return ok();
      case 'create': need(c); lobby.create(c, m.mode, m.look); return ok();
      case 'join': need(c); lobby.join(c, m.code, m.look); return ok();
      case 'mode': need(c); lobby.setMode(c, m.mode); return ok();
      case 'leave': lobby.leave(c); return ok();
      case 'start': need(c); lobby.start(c); return ok();
      case 'chat': need(c); lobby.chat(c, m.text, m.team); return;
      case 'quit': if (c.game && c.gp) { c.game.quit(c.gp); c.game = c.gp = null; } return;
      default: return;
    }
  }

  const loop = setInterval(() => lobby.tick(), 100);
  const beat = setInterval(() => { for (const c of clients) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; c.ws.ping(); } }, 15000);
  await new Promise((res) => server.listen(port, res));
  log(`servidor na porta ${server.address().port} (banco: ${store.kind})`);
  return {
    port: server.address().port, lobby, store,
    async close() { clearInterval(loop); clearInterval(beat); for (const c of clients) c.ws.terminate(); await new Promise((r) => wss.close(r)); await new Promise((r) => server.close(r)); await store.close(); },
  };
}
