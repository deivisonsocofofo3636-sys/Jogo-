// Teste do servidor com vários clientes simulados (rodar: node test/run.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { startServer } from '../src/index.js';
import { TIMES } from '../src/game.js';
import { decodeSnap, WIDS } from '../../src/net/shared.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uz-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0; const ok = (c, m) => { assert.ok(c, m); passed++; console.log('  ok', m); };

function client(port) {
  return new Promise((resolve) => {
    const ws = new WebSocket('ws://127.0.0.1:' + port), inbox = [], waiters = [];
    const c = {
      ws, inbox, snaps: [], closed: false, rid: 0,
      send(m) { ws.send(JSON.stringify(m)); },
      wait(t, pred = () => true, ms = 4000) {
        const i = inbox.findIndex((m) => m.t === t && pred(m)); if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
        return new Promise((res, rej) => { const w = { t, pred, res }; waiters.push(w); setTimeout(() => { const k = waiters.indexOf(w); if (k >= 0) { waiters.splice(k, 1); rej(new Error('sem resposta: ' + t + ' | caixa: ' + inbox.map((m) => m.t).join(','))); } }, ms); });
      },
      async req(t, data = {}) {
        const rid = ++c.rid; c.send({ t, rid, ...data });
        const r = await Promise.race([c.wait('ok', (m) => m.rid === rid, 8000), c.wait('err', (m) => m.rid === rid, 8000)]);
        return r;
      },
      clear() { inbox.length = 0; c.snaps.length = 0; },
      close() { ws.close(); },
    };
    ws.on('message', (data, bin) => {
      if (bin) { c.snaps.push(decodeSnap(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))); if (c.snaps.length > 50) c.snaps.shift(); return; }
      const m = JSON.parse(data); const i = waiters.findIndex((w) => w.t === m.t && w.pred(m));
      if (i >= 0) waiters.splice(i, 1)[0].res(m); else inbox.push(m);
    });
    ws.on('close', () => (c.closed = true));
    ws.on('open', () => resolve(c));
  });
}

const env = { DATA_FILE: path.join(dir, 'data.json'), MAP_FILE: path.resolve('map.json'), DATABASE_URL: process.env.DATABASE_URL };
let srv = await startServer({ env, port: 0, quiet: true });
const port = srv.port;
TIMES.zoneStart = 3600; TIMES.countdown = 1500;

console.log('contas');
const A = await client(port), B = await client(port), C = await client(port);
await A.wait('hello');
let r = await A.req('register', { u: 'ana', p: '123456' });
ok(r.t === 'ok' && r.token && /^\w{4}-\w{4}-\w{4}$/.test(r.recovery) && /^UZ\d{8}$/.test(r.profile.id) && !('pass' in r.profile), 'cadastro cria conta com ID e código de recuperação');
const recA = r.recovery, tokA = r.token, idA = r.profile.id;
ok((await B.req('register', { u: 'ANA', p: '123456' })).t === 'err', 'nome repetido (maiúsculas) é recusado');
ok((await B.req('register', { u: 'bo', p: '123456' })).t === 'err', 'nome curto é recusado');
ok((await B.req('register', { u: 'bruno', p: '123' })).t === 'err', 'senha curta é recusada');
ok((await B.req('quick', { mode: 'solo' })).t === 'err', 'sem login não entra em partida');
ok((await B.req('register', { u: 'bruno', p: 'segredo1' })).t === 'ok', 'segunda conta criada');
ok((await C.req('login', { u: 'ana', p: 'errada00' })).t === 'err', 'senha errada é recusada');
const saved = env.DATABASE_URL ? await (async () => { const { default: pg } = await import('pg'); const db = new pg.Client({ connectionString: env.DATABASE_URL }); await db.connect(); const q = await db.query('select data::text as d from uz_users union all select hash || uid from uz_sessions'); await db.end(); assert.ok(q.rows.length >= 3); return q.rows.map((x) => x.d).join(); })() : fs.readFileSync(env.DATA_FILE, 'utf8');
ok(!saved.includes('123456') && !saved.includes('segredo1') && !saved.includes(recA.replace(/-/g, '')) && !saved.includes(tokA), 'banco não guarda senha, código nem token em texto');
r = await C.req('resume', { token: tokA });
ok(r.t === 'ok' && r.profile.id === idA, 'token retoma a sessão');
ok((await A.wait('kicked')) && true, 'aparelho antigo é desconectado quando a conta entra em outro');
C.close(); await sleep(100);
const A2 = await client(port);
r = await A2.req('recover', { u: 'ana', code: recA.toLowerCase(), p: 'novasenha' });
ok(r.t === 'ok' && r.recovery && r.recovery !== recA, 'recuperação troca a senha e gera novo código');
ok((await (await client(port)).req('resume', { token: tokA })).t === 'err', 'sessões antigas caem após recuperar');
ok((await (await client(port)).req('login', { u: 'ana', p: '123456' })).t === 'err', 'senha antiga não entra mais');
ok((await A2.req('photo', { data: 'data:image/png;base64,iVBORw0KGgo=' })).profile.photo.startsWith('data:image/png'), 'foto de perfil salva');
ok((await A2.req('photo', { data: 'data:text/html;base64,AAAA' })).t === 'err', 'foto que não é imagem é recusada');
ok((await A2.req('cloudPut', { data: JSON.stringify({ gold: 42 }) })).t === 'ok', 'progresso enviado para a nuvem');
ok(JSON.parse((await A2.req('cloudGet')).data).gold === 42, 'progresso baixado da nuvem');
const tokA2 = r.token;
ok((await A2.req('profile' in {} ? 'x' : 'me')).profile.name === 'ana', 'perfil');

console.log('sala, chat e início');
ok((await A2.req('create', { mode: 'solo', look: { ci: 1, oi: 2, wskin: 3 } })).t === 'ok', 'sala privada criada');
let room = (await A2.wait('room', (m) => m.room)).room;
ok(room.code.length === 5 && room.priv && room.host, 'sala tem código e dono');
ok((await B.req('join', { code: 'XXXXX' })).t === 'err', 'código inexistente é recusado');
ok((await B.req('join', { code: room.code.toLowerCase(), look: { ci: 99 } })).t === 'ok', 'segundo jogador entra pelo código');
room = (await A2.wait('room', (m) => m.room && m.room.players.length === 2)).room;
ok(room.players.map((p) => p.name).join() === 'ana,bruno', 'lista de jogadores atualizada');
B.send({ t: 'chat', text: '  oi <b> ana  ' });
ok((await A2.wait('chat')).text === 'oi b ana', 'chat da sala chega limpo');
ok((await B.req('start')).t === 'err', 'só o dono começa');
ok((await A2.req('start')).t === 'ok', 'dono começa a partida');
await A2.wait('prepare'); await B.wait('prepare');
A2.send({ t: 'ready' }); B.send({ t: 'ready' });
const sa = await A2.wait('start'), sb = await B.wait('start');
ok(sa.you === 1 && sb.you === 2 && sa.players.length === 2 && sa.loot.length > 300, `partida começou com ${sa.loot.length} itens`);
ok(sa.players[0].ci === 1 && sa.players[0].wskin === 3 && sa.players[1].ci === 0, 'visual dos personagens sincronizado (valores inválidos viram 0)');
ok(sa.plane.ang === sb.plane.ang && sa.wx === sb.wx, 'avião e clima iguais para todos');
const G = [...srv.lobby.games][0], pa = G.byPid(1), pb = G.byPid(2);

console.log('movimento');
A2.send({ t: 'jump' }); B.send({ t: 'jump' }); await sleep(150);
ok(pa.st === 1 && pb.st === 1, 'os dois saltaram');
A2.send({ t: 'mv', p: [pa.x + 500, pa.y, pa.z], s: 1 });
ok((await A2.wait('pos')).p.length === 3 && Math.abs(pa.x) < 1400, 'teletransporte é recusado');
for (let i = 0; i < 4; i++) { await sleep(100); A2.send({ t: 'mv', p: [pa.x, pa.y - 6, pa.z], s: 1, r: 1.5 }); }
await sleep(200);
ok(pa.y < 410 && pa.yaw === 1.5, 'queda em velocidade normal é aceita');
await sleep(250);
ok(B.snaps.length && B.snaps.at(-1).list.some((p) => p.id === 1 && p.st === 1), 'o outro jogador recebe a posição (foto binária)');

console.log('loot e combate');
const spot = (() => { // um ponto plano e sem construções entre os dois
  for (let x = -600; x < 600; x += 23) for (let z = -600; z < 600; z += 31) {
    const h = G.world.height(x, z), h2 = G.world.height(x + 10, z);
    if (h > 3 && Math.abs(h - h2) < 0.4 && G.col.raycast(x, h + 1.4, z, 1, 0, 0, 30) >= 30 && G.col.raycast(x - 2, h + 1.0, z, 1, 0, 0, 30) >= 30) return { x, z, h };
  }
  throw new Error('sem ponto plano');
})();
const place = (p, x, z) => Object.assign(p, { x, z, y: G.world.height(x, z), st: 3, budget: 5, moved: Date.now() });
place(pa, spot.x, spot.z); place(pb, spot.x + 10, spot.z);
G.addLoot({ kind: 'weapon', id: 'aurora' }, pa.x + 0.5, pa.z);
const li = (await A2.wait('loot+')).l[0];
B.send({ t: 'pick', l: li[0] }); await sleep(120);
ok(G.loot.has(li[0]), 'longe demais não pega o item');
A2.send({ t: 'pick', l: li[0] });
let inv = await A2.wait('inv', (m) => m.w[0]);
ok(inv.w[0].id === 'aurora' && (await B.wait('loot-', (m) => m.l === li[0])).by === 1, 'item pego some para todos');
const WI = WIDS.indexOf('aurora') + 1;
const shoot = (c, me, tgt, extra = {}) => c.send({ t: 'shot', w: WI, o: [me.x, me.y + 1.4, me.z], e: [[tgt.x, tgt.y + 1, tgt.z]], h: [[tgt.pid, false]], ...extra });
A2.clear(); B.clear(); shoot(A2, pa, pb);
let hp = await B.wait('hp');
ok(hp.src === 1 && hp.hp < 100 && hp.d > 5, `tiro tira vida (${hp.d})`);
ok((await B.wait('shot')).p === 1, 'o alvo vê e ouve o tiro');
const hpAfter = pb.hp; shoot(A2, pa, pb); shoot(A2, pa, pb); await sleep(60);
ok(hpAfter - pb.hp <= 45, 'tiros rápidos demais são ignorados');

await sleep(400);
B.send({ t: 'ice', x: pb.x - 2.3, z: pb.z, yaw: Math.PI / 2, y0: pb.y });
const wall = (await A2.wait('wall+')).w;
ok(wall.o === 2 && (await B.wait('inv', (m) => m.i.ice === 1)), 'parede de gelo aparece para todos');
const before = pb.hp; await sleep(300); shoot(A2, pa, pb, { wl: [wall.id] });
ok((await A2.wait('wall', (m) => m.id === wall.id)).hp < 650 && pb.hp === before, 'gelo segura o tiro e perde vida');
G.dropWall(G.walls.get(wall.id)); ok((await A2.wait('wall-')).id === wall.id, 'parede quebrada some');

console.log('granada');
pa.items.grenade = 1; pb.hp = 100; const hpG = pb.hp;
A2.send({ t: 'nade', o: [pa.x, pa.y + 1.4, pa.z], d: [1, 0.3, 0], sp: 20, n: 7 });
ok((await B.wait('nade')).p === 1, 'granada aparece para o outro');
A2.send({ t: 'boom', n: 7, p: [pb.x + 6, pb.y + 0.2, pb.z] }); await sleep(100);
ok(pb.hp === hpG, 'explosão antes da hora é recusada');
await sleep(2200); B.clear(); A2.send({ t: 'boom', n: 7, p: [pb.x + 6, pb.y + 0.2, pb.z] });
ok((await B.wait('hp', (m) => m.src === 1)).hp < hpG, 'granada causa dano');

console.log('queda de conexão');
B.close(); await sleep(150);
ok(pb.conn === null && pb.alive, 'personagem continua na partida');
const B2 = await client(port);
r = await B2.req('login', { u: 'bruno', p: 'segredo1' });
const back = await B2.wait('start');
ok(back.rejoin && back.you === 2 && Math.abs(back.hp - pb.hp) < 0.2 && back.players.length === 2, 'volta para a mesma partida com a mesma vida');

console.log('vitória e estatísticas');
A2.clear(); B2.clear();
for (let i = 0; i < 20 && pb.alive; i++) { await sleep(330); if (pa.weapons[0].mag < 3) pa.weapons[0].mag = 30; shoot(A2, pa, pb); }
ok(!pb.alive, 'eliminação');
const die = await A2.wait('die');
ok(die.v === 2 && die.k === 1 && die.alive === 1, 'aviso de abate para todos');
const eb = await B2.wait('end'), ea = await A2.wait('end');
ok(ea.win && ea.place === 1 && ea.kills === 1 && !eb.win && eb.place === 2, 'vencedor e colocação');
ok((await B2.wait('loot+')) && true, 'eliminado deixa os itens no chão');
const prof = await A2.wait('profile');
ok(prof.stats.matches === 1 && prof.stats.wins === 1 && prof.stats.kills === 1 && prof.xp === ea.xp, 'estatísticas gravadas na conta');
await sleep(300);
ok(srv.lobby.games.size === 0 && (await A2.wait('room', (m) => m.room && !m.room.playing)).room.players.length === 2, 'sala privada volta ao lobby');

console.log('partida rápida em duplas');
const D = await client(port), E = await client(port), F = await client(port);
for (const [c, n] of [[D, 'duda'], [E, 'edu'], [F, 'fabi']]) assert.equal((await c.req('register', { u: n, p: 'abcdef' })).t, 'ok');
await A2.req('leave'); await B2.req('leave');
const quickies = [A2, B2, D, E];
for (const c of quickies) { c.clear(); await c.req('quick', { mode: 'duo' }); }
ok((await A2.wait('cd', () => true, 3000)).s >= 0, 'contagem regressiva aparece');
for (const c of quickies) await c.wait('prepare', () => true, 5000);
for (const c of quickies) c.send({ t: 'ready' });
const starts = []; for (const c of quickies) starts.push(await c.wait('start'));
ok(starts[0].players.map((p) => p.team).join() === '0,0,1,1', 'duplas formadas');
const G2 = [...srv.lobby.games][0], P = G2.players;
P.forEach((p, i) => place(p, spot.x + i * 3, spot.z));
P[0].weapons[0] = { id: 'aurora', mag: 30, att: {} };
shoot(A2, P[0], P[1]); await sleep(100);
ok(P[1].hp === 100, 'sem fogo amigo');
A2.send({ t: 'chat', text: 'time', team: true });
ok((await B2.wait('chat')).team === true, 'chat do time');
await sleep(80); ok(!D.inbox.some((m) => m.t === 'chat'), 'o outro time não lê');
TIMES.lost = 600;
D.close(); E.close();
const win = await A2.wait('end', () => true, 6000);
ok(win.win && (await B2.wait('end')).win, 'quem some perde; a dupla que ficou vence');
await sleep(300);
ok(srv.lobby.games.size === 0 && !srv.lobby.rooms.size || [...srv.lobby.rooms.values()].every((q) => q.priv), 'sala rápida é fechada');

console.log('zona');
TIMES.zoneStart = 0.2; TIMES.lost = 45000; A2.clear(); B2.clear();
await A2.req('create', { mode: 'solo' }); const code = (await A2.wait('room', (m) => m.room)).room.code;
await B2.req('join', { code }); await A2.req('start'); A2.send({ t: 'ready' }); B2.send({ t: 'ready' });
await A2.wait('start'); const z = await A2.wait('zone', (m) => m.st === 'wait');
ok(z.ph === 0 && z.to.r < z.cur.r, 'zona anunciada');
const G3 = [...srv.lobby.games][0]; place(G3.byPid(1), 1200, 0); place(G3.byPid(2), G3.zone.cur.x, G3.zone.cur.z); G3.zone.cur.r = 500;
G3.zone.dmg = 30;
ok((await A2.wait('hp', (m) => m.z === 1)).hp < 100, 'fora da zona perde vida');
A2.send({ t: 'quit' });
ok((await B2.wait('end')).win, 'desistência dá a vitória ao outro');

console.log('reinício do servidor');
await srv.close();
srv = await startServer({ env, port: 0, quiet: true });
const Z = await client(srv.port);
r = await Z.req('resume', { token: tokA2 });
ok(r.t === 'ok' && r.profile.stats.matches >= 1, 'conta, sessão e estatísticas continuam depois de reiniciar');
await srv.close();
console.log(`\n${passed} verificações OK`);
fs.rmSync(dir, { recursive: true, force: true });
process.exit(0);
