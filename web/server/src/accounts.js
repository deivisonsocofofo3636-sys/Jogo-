// Contas: cadastro, login, sessão, recuperação, perfil, foto e save na nuvem.
// Senhas e códigos de recuperação nunca são guardados em texto: só o hash scrypt com sal.
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const SESSION_DAYS = 90, MAX_CLOUD = 120000, MAX_PHOTO = 40000;
export class UserError extends Error {}
const fail = (m) => { throw new UserError(m); };

async function hashSecret(s) { const salt = crypto.randomBytes(16), key = await scrypt(s, salt, 32); return salt.toString('base64') + ':' + key.toString('base64'); }
async function checkSecret(s, stored) {
  const [salt, key] = String(stored).split(':'); if (!key) return false;
  const a = Buffer.from(key, 'base64'), b = await scrypt(s, Buffer.from(salt, 'base64'), 32);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('base64url');
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const randomCode = (n) => Array.from({ length: n }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join('');
const normRec = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const str = (v) => (typeof v === 'string' ? v : '');
function validName(u) { u = str(u).trim(); if (!/^[A-Za-z0-9_]{3,14}$/.test(u)) fail('Usuário: 3 a 14 letras, números ou _ (sem espaços nem acentos).'); return u; }
function validPass(p) { p = str(p); if (p.length < 6 || p.length > 64) fail('A senha precisa ter de 6 a 64 caracteres.'); return p; }

export const emptyStats = () => ({ matches: 0, wins: 0, kills: 0, dmg: 0, top3: 0 });
export const levelOf = (xp) => { let l = 1, rest = xp || 0; while (rest >= 120 + 60 * (l - 1)) { rest -= 120 + 60 * (l - 1); l++; } return l; };
export const profile = (u) => ({ id: u.id, name: u.name, photo: u.photo || '', xp: u.xp || 0, level: levelOf(u.xp), stats: { ...emptyStats(), ...u.stats }, cloudAt: u.cloudAt || 0 });

export class Accounts {
  constructor(store) { this.store = store; this.tries = new Map(); this.locks = new Map(); }

  // fila por conta: evita que duas gravações simultâneas se apaguem
  async update(id, fn) {
    const prev = this.locks.get(id) || Promise.resolve();
    const next = prev.catch(() => {}).then(async () => { const u = await this.store.userById(id); if (!u) fail('Conta não encontrada.'); const out = await fn(u); await this.store.saveUser(u); return out === undefined ? u : out; });
    this.locks.set(id, next);
    try { return await next; } finally { if (this.locks.get(id) === next) this.locks.delete(id); }
  }

  // no máximo n tentativas por chave a cada 10 minutos
  limit(key, n = 8) {
    const now = Date.now(); if (this.tries.size > 5000) this.tries.clear();
    const list = (this.tries.get(key) || []).filter((t) => now - t < 600000); if (list.length >= n) fail('Muitas tentativas. Espere alguns minutos.');
    list.push(now); this.tries.set(key, list);
  }

  async session(u) {
    const token = crypto.randomBytes(24).toString('base64url');
    await this.store.putSession(sha(token), u.id, Date.now() + SESSION_DAYS * 864e5);
    return token;
  }

  async register(m, ip) {
    const name = validName(m.u), pass = validPass(m.p), lname = name.toLowerCase();
    this.limit('reg:' + ip, 10); // erro de digitação não conta
    if (await this.store.userByName(lname)) fail('Esse nome de usuário já existe.');
    const rec = randomCode(12);
    const u = { id: '', name, lname, pass: await hashSecret(pass), rec: await hashSecret(rec), photo: '', xp: 0, stats: emptyStats(), cloud: '', cloudAt: 0, created: Date.now() };
    let ok = false;
    for (let i = 0; i < 5 && !ok; i++) { u.id = 'UZ' + String(crypto.randomInt(1e8)).padStart(8, '0'); ok = await this.store.insertUser(u); }
    if (!ok) fail('Não deu para criar a conta. Tente outro nome.');
    return { user: u, token: await this.session(u), recovery: rec.match(/.{4}/g).join('-') };
  }

  async login(m, ip) {
    const lname = str(m.u).trim().toLowerCase(); this.limit('ip:' + ip, 30); this.limit('log:' + lname + ':' + ip, 8);
    const u = lname && (await this.store.userByName(lname));
    if (!u || !(await checkSecret(str(m.p), u.pass))) fail('Usuário ou senha incorretos.');
    this.tries.delete('log:' + lname + ':' + ip);
    return { user: u, token: await this.session(u) };
  }

  async resume(token) {
    const s = token && (await this.store.session(sha(str(token))));
    if (!s || s.exp < Date.now()) fail('Sua sessão acabou. Entre de novo.');
    const u = await this.store.userById(s.uid); if (!u) fail('Conta não encontrada.');
    return { user: u };
  }

  async logout(token) { if (token) await this.store.dropSession(sha(str(token))); }

  async recover(m, ip) {
    const lname = str(m.u).trim().toLowerCase(); this.limit('rec:' + ip, 10); this.limit('rec:' + lname, 8);
    const pass = validPass(m.p), u = lname && (await this.store.userByName(lname));
    if (!u || !(await checkSecret(normRec(m.code), u.rec))) fail('Usuário ou código de recuperação incorretos.');
    const rec = randomCode(12), ph = await hashSecret(pass), rh = await hashSecret(rec);
    const user = await this.update(u.id, (x) => { x.pass = ph; x.rec = rh; });
    await this.store.dropUserSessions(u.id); // quem estava com a senha antiga sai
    return { user, token: await this.session(user), recovery: rec.match(/.{4}/g).join('-') };
  }

  async setPhoto(id, data) {
    data = str(data);
    if (data && (data.length > MAX_PHOTO || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(data))) fail('Foto inválida ou grande demais.');
    return this.update(id, (u) => { u.photo = data; });
  }

  async cloudPut(id, data) {
    data = str(data); if (!data || data.length > MAX_CLOUD) fail('Progresso grande demais para a nuvem.');
    try { if (typeof JSON.parse(data) !== 'object') throw 0; } catch (e) { fail('Progresso inválido.'); }
    return this.update(id, (u) => { u.cloud = data; u.cloudAt = Date.now(); });
  }
  async cloudGet(id) { const u = await this.store.userById(id); return { data: u.cloud || '', at: u.cloudAt || 0 }; }

  // resultado de uma partida online (só o servidor chama)
  async record(id, r) {
    return this.update(id, (u) => {
      const s = (u.stats = { ...emptyStats(), ...u.stats });
      s.matches++; s.kills += r.kills; s.dmg += Math.round(r.dmg); if (r.win) s.wins++; if (r.place <= 3) s.top3++;
      u.xp = (u.xp || 0) + r.xp;
    });
  }
}
