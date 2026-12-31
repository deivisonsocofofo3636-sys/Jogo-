// Salas e partida rápida, chat e entrada na partida.
import { ONLINE_MODES, MAX_PLAYERS } from '../../src/net/shared.js';
import { Game, TIMES } from './game.js';
import { randomCode, levelOf, UserError } from './accounts.js';

const fail = (m) => { throw new UserError(m); };
const clampInt = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
export const cleanLook = (l = {}) => ({ ci: clampInt(l.ci, 7), oi: clampInt(l.oi, 20), chute: clampInt(l.chute, 13), pack: clampInt(l.pack, 9), wskin: clampInt(l.wskin, 10) });
export const cleanText = (t) => String(t || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

export class Lobby {
  constructor(world, accounts, log = () => {}, opts = {}) { this.opts = opts; this.world = world; this.accounts = accounts; this.log = log; this.rooms = new Map(); this.games = new Set(); }

  stats() { return { salas: this.rooms.size, partidas: this.games.size }; }

  newRoom(mode, priv) {
    let code; do code = randomCode(5); while (this.rooms.has(code));
    const room = { code, mode: ONLINE_MODES[mode] ? mode : 'solo', priv, members: [], game: null, startAt: 0 }; this.rooms.set(code, room); return room;
  }

  enter(c, room, look) {
    if (c.game && !c.game.over && !c.gp.ended) fail('Você ainda está em uma partida.');
    this.detach(c); this.leave(c);
    if (room.game) fail('Essa sala já está jogando. Espere a partida acabar.');
    if (room.members.length >= MAX_PLAYERS) fail('A sala está cheia.');
    c.room = room; c.look = cleanLook(look); room.members.push(c); this.update(room);
  }

  quick(c, mode, look) {
    mode = ONLINE_MODES[mode] ? mode : 'solo';
    const room = [...this.rooms.values()].find((r) => !r.priv && r.mode === mode && !r.game && r.members.length < MAX_PLAYERS && r !== c.room) || (c.room && !c.room.priv && c.room.mode === mode ? c.room : this.newRoom(mode, false));
    if (room !== c.room) this.enter(c, room, look);
  }
  create(c, mode, look) { this.enter(c, this.newRoom(mode, true), look); }
  join(c, code, look) {
    const room = this.rooms.get(String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')); if (!room) fail('Sala não encontrada. Confira o código.');
    if (room !== c.room) this.enter(c, room, look);
  }

  // para de receber a partida anterior (quem já foi eliminado e vai jogar outra)
  detach(c) {
    if (c.gp && c.gp.conn === c && (c.gp.ended || c.game.over)) c.gp.conn = null;
    c.game = c.gp = null;
  }

  leave(c) {
    const room = c.room; if (!room) return; c.room = null;
    const i = room.members.indexOf(c); if (i >= 0) room.members.splice(i, 1);
    c.send({ t: 'room', room: null });
    if (!room.members.length && !room.game) this.rooms.delete(room.code); else this.update(room);
  }

  setMode(c, mode) { const r = c.room; if (r && r.priv && r.members[0] === c && !r.game && ONLINE_MODES[mode]) { r.mode = mode; this.update(r); } }

  info(room, c) {
    return {
      code: room.code, mode: room.mode, priv: room.priv, host: room.members[0] === c, max: MAX_PLAYERS, playing: !!room.game,
      cd: room.startAt ? Math.max(0, Math.ceil((room.startAt - Date.now()) / 1000)) : null,
      players: room.members.map((m, i) => ({ name: m.user.name, level: levelOf(m.user.xp), me: m === c, host: room.priv && i === 0 })),
    };
  }

  update(room) {
    if (!room.priv && !room.game) {
      if (room.members.length >= MAX_PLAYERS) return this.startGame(room);
      if (room.members.length >= 2) room.startAt = room.startAt || Date.now() + TIMES.countdown; else room.startAt = 0;
    }
    for (const m of room.members) m.send({ t: 'room', room: this.info(room, m) });
  }

  start(c) {
    const r = c.room; if (!r || r.game) return;
    if (!r.priv || r.members[0] !== c) fail('Só quem criou a sala pode começar.');
    if (r.members.length > 1 && r.members.length <= ONLINE_MODES[r.mode].team) fail('Todos ficariam no mesmo time. Chame mais gente ou troque para Solo.');
    this.startGame(r);
  }

  startGame(room) {
    room.startAt = 0;
    const members = room.members.map((m) => ({ conn: m, user: m.user, look: m.look }));
    const game = new Game(this.world, room.mode, members, (uid, res) => this.accounts.record(uid, res).then((u) => { const c = members.find((m) => m.user.id === uid); if (c) c.conn.user = u; if (c) c.conn.send({ t: 'profile', xp: u.xp, stats: u.stats }); }).catch((e) => this.log('resultado: ' + e.message)), this.opts);
    room.game = game; this.games.add(game); game.room = room;
    game.players.forEach((p, i) => { members[i].conn.game = game; members[i].conn.gp = p; });
    for (const m of room.members) m.send({ t: 'room', room: this.info(room, m) });
  }

  chat(c, text, team) {
    text = cleanText(text); if (!text) return;
    const now = Date.now(); if (now - (c.chatAt || 0) < 700) return; c.chatAt = now;
    const g = c.game;
    if (g && !g.over && c.gp) {
      const msg = { t: 'chat', from: c.user.name, text, team: !!team };
      for (const p of g.players) if (p.conn && (!team || p.team === c.gp.team)) p.conn.send(msg);
    } else if (c.room) for (const m of c.room.members) m.send({ t: 'chat', from: c.user.name, text, team: false });
  }

  // conexão caiu: sai da sala; na partida o personagem espera a volta
  disconnect(c) {
    if (c.game && !c.game.over && c.gp.conn === c) c.game.drop(c.gp);
    this.leave(c);
  }

  // conta voltou com outra conexão: retoma a partida em andamento
  rejoin(c) {
    for (const g of this.games) {
      const p = !g.over && g.byUid(c.user.id);
      if (p && !p.ended && !p.quit) { c.game = g; c.gp = p; if (g.room && !g.room.members.includes(c)) { g.room.members.push(c); c.room = g.room; c.look = p.look; } g.rejoin(p, c); return true; }
    }
    return false;
  }

  tick() {
    const now = Date.now();
    for (const g of this.games) {
      try { g.tick(now); } catch (e) { this.log('partida: ' + e.stack); g.over = true; for (const p of g.players) g.send(p, { t: 'abort', msg: 'A partida teve um erro no servidor.' }); }
      if (g.over) {
        this.games.delete(g); const room = g.room; room.game = null;
        for (const m of room.members) { if (m.game === g) { m.game = null; m.gp = null; } }
        if (!room.priv) { for (const m of [...room.members]) this.leave(m); this.rooms.delete(room.code); }
        else if (!room.members.length) this.rooms.delete(room.code); else this.update(room);
      }
    }
    for (const r of this.rooms.values()) {
      if (r.game || !r.startAt) continue;
      if (now >= r.startAt) this.startGame(r); else if (Math.ceil((r.startAt - now) / 1000) !== r.lastCd) { r.lastCd = Math.ceil((r.startAt - now) / 1000); for (const m of r.members) m.send({ t: 'cd', s: r.lastCd }); }
    }
  }
}
