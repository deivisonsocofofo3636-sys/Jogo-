// test/server.test.mjs
import assert from "node:assert/strict";
import fs3 from "node:fs";
import os from "node:os";
import path2 from "node:path";
import WebSocket from "ws";

// src/index.js
import http from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { WebSocketServer } from "ws";

// src/db.js
import fs from "node:fs";
async function openStore(env2 = process.env) {
  if (env2.DATABASE_URL) return pgStore(env2.DATABASE_URL);
  if (env2.RENDER) throw new Error("Falta a vari\xE1vel DATABASE_URL (banco Neon). Sem ela as contas seriam apagadas a cada rein\xEDcio.");
  return fileStore(env2.DATA_FILE || "./data.json");
}
async function pgStore(url) {
  const { default: pg } = await import("pg");
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const pool = new pg.Pool({ connectionString: url, max: 4, ssl: local ? false : { rejectUnauthorized: true }, idleTimeoutMillis: 3e4, connectionTimeoutMillis: 15e3 });
  pool.on("error", (e) => console.error("banco:", e.message));
  await pool.query("CREATE TABLE IF NOT EXISTS uz_users (id text PRIMARY KEY, lname text UNIQUE NOT NULL, data jsonb NOT NULL)");
  await pool.query("CREATE TABLE IF NOT EXISTS uz_sessions (hash text PRIMARY KEY, uid text NOT NULL, exp bigint NOT NULL)");
  const one = async (sql, args) => (await pool.query(sql, args)).rows[0];
  return {
    kind: "postgres",
    async userByName(l) {
      const r2 = await one("SELECT data FROM uz_users WHERE lname=$1", [l]);
      return r2 ? r2.data : null;
    },
    async userById(id) {
      const r2 = await one("SELECT data FROM uz_users WHERE id=$1", [id]);
      return r2 ? r2.data : null;
    },
    async insertUser(u) {
      const r2 = await pool.query("INSERT INTO uz_users (id, lname, data) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [u.id, u.lname, u]);
      return r2.rowCount === 1;
    },
    async saveUser(u) {
      await pool.query("UPDATE uz_users SET data=$2 WHERE id=$1", [u.id, u]);
    },
    async putSession(hash, uid, exp) {
      await pool.query("INSERT INTO uz_sessions (hash, uid, exp) VALUES ($1,$2,$3)", [hash, uid, exp]);
    },
    async session(hash) {
      const r2 = await one("SELECT uid, exp FROM uz_sessions WHERE hash=$1", [hash]);
      return r2 ? { uid: r2.uid, exp: Number(r2.exp) } : null;
    },
    async dropSession(hash) {
      await pool.query("DELETE FROM uz_sessions WHERE hash=$1", [hash]);
    },
    async dropUserSessions(uid) {
      await pool.query("DELETE FROM uz_sessions WHERE uid=$1", [uid]);
    },
    async close() {
      await pool.end();
    }
  };
}
function fileStore(path3) {
  let db = { users: {}, sessions: {} };
  try {
    db = JSON.parse(fs.readFileSync(path3, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const flush = () => {
    fs.writeFileSync(path3 + ".tmp", JSON.stringify(db));
    fs.renameSync(path3 + ".tmp", path3);
  };
  const copy = (o) => o ? JSON.parse(JSON.stringify(o)) : null;
  return {
    kind: "arquivo",
    async userByName(l) {
      return copy(Object.values(db.users).find((u) => u.lname === l));
    },
    async userById(id) {
      return copy(db.users[id]);
    },
    async insertUser(u) {
      if (db.users[u.id] || Object.values(db.users).some((x) => x.lname === u.lname)) return false;
      db.users[u.id] = copy(u);
      flush();
      return true;
    },
    async saveUser(u) {
      db.users[u.id] = copy(u);
      flush();
    },
    async putSession(hash, uid, exp) {
      db.sessions[hash] = { uid, exp };
      flush();
    },
    async session(hash) {
      return copy(db.sessions[hash]);
    },
    async dropSession(hash) {
      delete db.sessions[hash];
      flush();
    },
    async dropUserSessions(uid) {
      for (const [h, s] of Object.entries(db.sessions)) if (s.uid === uid) delete db.sessions[h];
      flush();
    },
    async close() {
    }
  };
}

// src/accounts.js
import crypto from "node:crypto";
import { promisify } from "node:util";
var scrypt = promisify(crypto.scrypt);
var SESSION_DAYS = 90;
var MAX_CLOUD = 12e4;
var MAX_PHOTO = 4e4;
var UserError = class extends Error {
};
var fail = (m) => {
  throw new UserError(m);
};
async function hashSecret(s) {
  const salt = crypto.randomBytes(16), key = await scrypt(s, salt, 32);
  return salt.toString("base64") + ":" + key.toString("base64");
}
async function checkSecret(s, stored) {
  const [salt, key] = String(stored).split(":");
  if (!key) return false;
  const a = Buffer.from(key, "base64"), b = await scrypt(s, Buffer.from(salt, "base64"), 32);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
var sha = (s) => crypto.createHash("sha256").update(s).digest("base64url");
var ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var randomCode = (n) => Array.from({ length: n }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join("");
var normRec = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
var str = (v) => typeof v === "string" ? v : "";
function validName(u) {
  u = str(u).trim();
  if (!/^[A-Za-z0-9_]{3,14}$/.test(u)) fail("Usu\xE1rio: 3 a 14 letras, n\xFAmeros ou _ (sem espa\xE7os nem acentos).");
  return u;
}
function validPass(p) {
  p = str(p);
  if (p.length < 6 || p.length > 64) fail("A senha precisa ter de 6 a 64 caracteres.");
  return p;
}
var emptyStats = () => ({ matches: 0, wins: 0, kills: 0, dmg: 0, top3: 0 });
var levelOf = (xp) => {
  let l = 1, rest = xp || 0;
  while (rest >= 120 + 60 * (l - 1)) {
    rest -= 120 + 60 * (l - 1);
    l++;
  }
  return l;
};
var profile = (u) => ({ id: u.id, name: u.name, photo: u.photo || "", xp: u.xp || 0, level: levelOf(u.xp), stats: { ...emptyStats(), ...u.stats }, cloudAt: u.cloudAt || 0 });
var Accounts = class {
  constructor(store) {
    this.store = store;
    this.tries = /* @__PURE__ */ new Map();
    this.locks = /* @__PURE__ */ new Map();
  }
  // fila por conta: evita que duas gravações simultâneas se apaguem
  async update(id, fn) {
    const prev = this.locks.get(id) || Promise.resolve();
    const next = prev.catch(() => {
    }).then(async () => {
      const u = await this.store.userById(id);
      if (!u) fail("Conta n\xE3o encontrada.");
      const out = await fn(u);
      await this.store.saveUser(u);
      return out === void 0 ? u : out;
    });
    this.locks.set(id, next);
    try {
      return await next;
    } finally {
      if (this.locks.get(id) === next) this.locks.delete(id);
    }
  }
  // no máximo n tentativas por chave a cada 10 minutos
  limit(key, n = 8) {
    const now = Date.now();
    if (this.tries.size > 5e3) this.tries.clear();
    const list = (this.tries.get(key) || []).filter((t) => now - t < 6e5);
    if (list.length >= n) fail("Muitas tentativas. Espere alguns minutos.");
    list.push(now);
    this.tries.set(key, list);
  }
  async session(u) {
    const token = crypto.randomBytes(24).toString("base64url");
    await this.store.putSession(sha(token), u.id, Date.now() + SESSION_DAYS * 864e5);
    return token;
  }
  async register(m, ip) {
    const name = validName(m.u), pass = validPass(m.p), lname = name.toLowerCase();
    this.limit("reg:" + ip, 10);
    if (await this.store.userByName(lname)) fail("Esse nome de usu\xE1rio j\xE1 existe.");
    const rec = randomCode(12);
    const u = { id: "", name, lname, pass: await hashSecret(pass), rec: await hashSecret(rec), photo: "", xp: 0, stats: emptyStats(), cloud: "", cloudAt: 0, created: Date.now() };
    let ok2 = false;
    for (let i = 0; i < 5 && !ok2; i++) {
      u.id = "UZ" + String(crypto.randomInt(1e8)).padStart(8, "0");
      ok2 = await this.store.insertUser(u);
    }
    if (!ok2) fail("N\xE3o deu para criar a conta. Tente outro nome.");
    return { user: u, token: await this.session(u), recovery: rec.match(/.{4}/g).join("-") };
  }
  async login(m, ip) {
    const lname = str(m.u).trim().toLowerCase();
    this.limit("ip:" + ip, 30);
    this.limit("log:" + lname + ":" + ip, 8);
    const u = lname && await this.store.userByName(lname);
    if (!u || !await checkSecret(str(m.p), u.pass)) fail("Usu\xE1rio ou senha incorretos.");
    this.tries.delete("log:" + lname + ":" + ip);
    return { user: u, token: await this.session(u) };
  }
  async resume(token) {
    const s = token && await this.store.session(sha(str(token)));
    if (!s || s.exp < Date.now()) fail("Sua sess\xE3o acabou. Entre de novo.");
    const u = await this.store.userById(s.uid);
    if (!u) fail("Conta n\xE3o encontrada.");
    return { user: u };
  }
  async logout(token) {
    if (token) await this.store.dropSession(sha(str(token)));
  }
  async recover(m, ip) {
    const lname = str(m.u).trim().toLowerCase();
    this.limit("rec:" + ip, 10);
    this.limit("rec:" + lname, 8);
    const pass = validPass(m.p), u = lname && await this.store.userByName(lname);
    if (!u || !await checkSecret(normRec(m.code), u.rec)) fail("Usu\xE1rio ou c\xF3digo de recupera\xE7\xE3o incorretos.");
    const rec = randomCode(12), ph = await hashSecret(pass), rh = await hashSecret(rec);
    const user = await this.update(u.id, (x) => {
      x.pass = ph;
      x.rec = rh;
    });
    await this.store.dropUserSessions(u.id);
    return { user, token: await this.session(user), recovery: rec.match(/.{4}/g).join("-") };
  }
  async setPhoto(id, data) {
    data = str(data);
    if (data && (data.length > MAX_PHOTO || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(data))) fail("Foto inv\xE1lida ou grande demais.");
    return this.update(id, (u) => {
      u.photo = data;
    });
  }
  async cloudPut(id, data) {
    data = str(data);
    if (!data || data.length > MAX_CLOUD) fail("Progresso grande demais para a nuvem.");
    try {
      if (typeof JSON.parse(data) !== "object") throw 0;
    } catch (e) {
      fail("Progresso inv\xE1lido.");
    }
    return this.update(id, (u) => {
      u.cloud = data;
      u.cloudAt = Date.now();
    });
  }
  async cloudGet(id) {
    const u = await this.store.userById(id);
    return { data: u.cloud || "", at: u.cloudAt || 0 };
  }
  // resultado de uma partida online (só o servidor chama)
  async record(id, r2) {
    return this.update(id, (u) => {
      const s = u.stats = { ...emptyStats(), ...u.stats };
      s.matches++;
      s.kills += r2.kills;
      s.dmg += Math.round(r2.dmg);
      if (r2.win) s.wins++;
      if (r2.place <= 3) s.top3++;
      u.xp = (u.xp || 0) + r2.xp;
    });
  }
};

// ../src/net/shared.js
var PROTO = 1;
var MAX_PLAYERS = 50;
var ONLINE_MODES = { solo: { id: "solo", name: "Solo", team: 1 }, duo: { id: "duo", name: "Duplas", team: 2 }, squad: { id: "squad", name: "Esquadr\xE3o", team: 4 } };
var WIDS = ["viper", "zumbido", "aurora", "trovao", "pioneiro", "corvo", "ceifador", "falcao"];
var F = { crouch: 1, prone: 2, reload: 4, slide: 8, heal: 16, air: 32, away: 64 };
var REC = 13;
var i16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));
function encodeSnap(time, list) {
  const b = new ArrayBuffer(6 + list.length * REC), d = new DataView(b);
  d.setUint8(0, 1);
  d.setUint8(1, list.length);
  d.setUint32(2, time >>> 0);
  list.forEach((p, i) => {
    const o = 6 + i * REC;
    d.setUint8(o, p.id);
    d.setInt16(o + 1, i16(p.x * 10));
    d.setInt16(o + 3, i16(p.y * 20));
    d.setInt16(o + 5, i16(p.z * 10));
    d.setUint8(o + 7, Math.round((p.yaw % 6.283185 + 6.283185) % 6.283185 / 6.283185 * 256) & 255);
    d.setInt8(o + 8, Math.max(-127, Math.min(127, Math.round(p.pitch * 50))));
    d.setUint8(o + 9, p.st);
    d.setUint8(o + 10, p.fl);
    d.setUint8(o + 11, p.w);
    d.setUint8(o + 12, Math.max(0, Math.min(255, Math.round(p.spd * 10))));
  });
  return b;
}
function decodeSnap(buf) {
  const d = new DataView(buf);
  if (d.getUint8(0) !== 1) return null;
  const n = d.getUint8(1), out = { time: d.getUint32(2), list: [] };
  for (let i = 0; i < n; i++) {
    const o = 6 + i * REC;
    out.list.push({ id: d.getUint8(o), x: d.getInt16(o + 1) / 10, y: d.getInt16(o + 3) / 20, z: d.getInt16(o + 5) / 10, yaw: d.getUint8(o + 7) / 256 * 6.283185, pitch: d.getInt8(o + 8) / 50, st: d.getUint8(o + 9), fl: d.getUint8(o + 10), w: d.getUint8(o + 11), spd: d.getUint8(o + 12) / 10 });
  }
  return out;
}

// ../src/config.js
var MAP = { size: 2048, half: 1024, seg: 256, coast: 850, playR: 960 };
var WEAPONS = {
  viper: { name: "V\xEDbora P9", type: "Pistola", ammo: "light", dmg: 20, rof: 0.26, mag: 12, reload: 1.3, spread: 0.01, range: 110, auto: false, pellets: 1, rarity: 0, snd: "pistol", zoom: 1.35, rank: 1 },
  zumbido: { name: "Zumbido SX", type: "Submetralhadora", ammo: "light", dmg: 13, rof: 0.07, mag: 30, reload: 1.8, spread: 0.028, range: 80, auto: true, pellets: 1, rarity: 0, snd: "smg", zoom: 1.35, rank: 2 },
  aurora: { name: "Aurora AR-7", type: "Fuzil de assalto", ammo: "medium", dmg: 21, rof: 0.1, mag: 30, reload: 2.1, spread: 0.016, range: 180, auto: true, pellets: 1, rarity: 1, snd: "rifle", zoom: 1.6, rank: 4 },
  trovao: { name: "Trov\xE3o 12", type: "Escopeta", ammo: "shell", dmg: 11, rof: 0.8, mag: 6, reload: 2.4, spread: 0.075, range: 42, auto: false, pellets: 8, rarity: 1, snd: "shotgun", zoom: 1.3, rank: 3 },
  pioneiro: { name: "Pioneiro R-44", type: "Rev\xF3lver", ammo: "heavy", dmg: 46, rof: 0.55, mag: 6, reload: 2.2, spread: 8e-3, range: 130, auto: false, pellets: 1, rarity: 1, snd: "revolver", zoom: 1.35, rank: 3 },
  corvo: { name: "Corvo DM-9", type: "Fuzil de precis\xE3o", ammo: "medium", dmg: 38, rof: 0.38, mag: 10, reload: 2.3, spread: 5e-3, range: 300, auto: false, pellets: 1, rarity: 1, snd: "dmr", zoom: 2.4, rank: 4 },
  ceifador: { name: "Ceifador LMG", type: "Metralhadora", ammo: "medium", dmg: 19, rof: 0.09, mag: 60, reload: 4.4, spread: 0.032, range: 170, auto: true, pellets: 1, rarity: 2, snd: "lmg", zoom: 1.4, rank: 4.5 },
  falcao: { name: "Falc\xE3o S-50", type: "Sniper", ammo: "heavy", dmg: 82, rof: 1.4, mag: 5, reload: 3, spread: 2e-3, range: 450, auto: false, pellets: 1, rarity: 2, snd: "sniper", zoom: 3.4, rank: 5 }
};
var AMMO = {
  light: { name: "Muni\xE7\xE3o leve", pack: 30, max: 180, color: "#f2c230" },
  medium: { name: "Muni\xE7\xE3o m\xE9dia", pack: 30, max: 150, color: "#e8903a" },
  shell: { name: "Cartuchos", pack: 8, max: 40, color: "#d9534f" },
  heavy: { name: "Muni\xE7\xE3o pesada", pack: 5, max: 30, color: "#9a7bd9" }
};
var ARMOR = {
  vest: [null, { name: "Colete Nv.1", abs: 0.3, dur: 50 }, { name: "Colete Nv.2", abs: 0.45, dur: 80 }, { name: "Colete Nv.3", abs: 0.6, dur: 110 }],
  helmet: [null, { name: "Capacete Nv.1", red: 0.15 }, { name: "Capacete Nv.2", red: 0.3 }, { name: "Capacete Nv.3", red: 0.45 }]
};
var CONSUMABLES = {
  bandage: { name: "Bandagem", time: 2.2, heal: 15, cap: 75, max: 8, color: "#e8e8e8" },
  medkit: { name: "Kit m\xE9dico", time: 4.5, heal: 100, cap: 100, max: 3, color: "#e0463c" },
  energy: { name: "Energ\xE9tico", time: 1.8, heal: 0, cap: 100, max: 4, color: "#2de2c4" },
  grenade: { name: "Granada", time: 0, heal: 0, cap: 100, max: 4, color: "#ff9a2e" },
  ice: { name: "Parede de Gelo", time: 0, heal: 0, cap: 100, max: 6, color: "#7fe9ff" }
};
var ZONE_PHASES = [
  { wait: 110, shrink: 60, r: 600, dmg: 1.5 },
  { wait: 50, shrink: 50, r: 360, dmg: 3 },
  { wait: 40, shrink: 40, r: 200, dmg: 5 },
  { wait: 30, shrink: 35, r: 100, dmg: 8 },
  { wait: 25, shrink: 30, r: 40, dmg: 12 },
  { wait: 20, shrink: 25, r: 6, dmg: 20 }
];
var ABILITIES = [
  { name: "Corrida T\xE1tica", desc: "+7% de velocidade ao andar e correr", spd: 1.07 },
  { name: "Passo Sombrio", desc: "Tiros e passos 40% mais silenciosos para os inimigos", quiet: 0.6 },
  { name: "Pele de Ferro", desc: "Recebe 10% menos dano", armor: 0.9 },
  { name: "M\xE3os R\xE1pidas", desc: "Recarrega 20% mais r\xE1pido", reload: 0.8 },
  { name: "Regenera\xE7\xE3o", desc: "Recupera vida sozinho ap\xF3s 6 s sem levar dano", regen: 0.5 },
  { name: "Primeiros Socorros", desc: "Usa bandagem e kit m\xE9dico 25% mais r\xE1pido", heal: 0.75 },
  { name: "M\xE3o Firme", desc: "Tiros 15% mais precisos (menos espalhamento)", spread: 0.85 },
  { name: "Faro de Saque", desc: "Abre ba\xFAs, cofres e suprimentos 40% mais r\xE1pido", loot: 0.6 }
];
var ATTACH = {
  silencer: { name: "Silenciador", color: "#9aa3b0", desc: "Tiro 70% mais silencioso, sem clar\xE3o. -8% de dano.", ok: (d) => !["shotgun", "sniper", "revolver"].includes(d.snd) },
  sight: { name: "Mira hologr\xE1fica", color: "#3fe0ff", desc: "Mira em 2\xD7 e 22% menos espalhamento.", ok: (d) => d.snd !== "sniper" },
  mag: { name: "Carregador ampliado", color: "#f2c230", desc: "+50% de capacidade do carregador.", ok: (d) => d.snd !== "revolver" }
};
var ICE = { w: 2.8, h: 2.3, t: 0.3, hp: 650, life: 28, grow: 0.32, reach: 2.3, max: 3, cd: 0.9 };
var NADE = { G: 17, FUSE: 2.5, RADIUS: 11, MAXDMG: 135 };

// ../src/lootroll.js
var WLIST = { 0: ["viper", "zumbido", "pioneiro"], 1: ["aurora", "trovao", "corvo"], 2: ["falcao", "ceifador"] };
function rollItem(r2, tier) {
  const x = r2();
  if (x < 0.28) {
    const y = r2() * (1 + tier), rar = y > 1.55 + (1 - tier) * 0.4 ? 2 : y > 0.85 ? 1 : 0, list = WLIST[rar];
    return { kind: "weapon", id: list[Math.floor(r2() * list.length)] };
  }
  if (x < 0.52) {
    const t2 = r2(), type = t2 < 0.34 ? "light" : t2 < 0.64 ? "medium" : t2 < 0.86 ? "shell" : "heavy";
    return { kind: "ammo", type, n: AMMO[type].pack };
  }
  if (x < 0.61) {
    const l = r2() < 0.6 - tier * 0.2 ? 1 : r2() < 0.7 ? 2 : 3;
    return { kind: "vest", lvl: l };
  }
  if (x < 0.69) {
    const l = r2() < 0.6 - tier * 0.2 ? 1 : r2() < 0.7 ? 2 : 3;
    return { kind: "helmet", lvl: l };
  }
  if (x < 0.77) return { kind: "att", id: ["silencer", "sight", "mag"][Math.floor(r2() * 3)] };
  const t = r2();
  if (t < 0.4) return { kind: "cons", id: "bandage", n: 3 };
  if (t < 0.54) return { kind: "cons", id: "medkit", n: 1 };
  if (t < 0.7) return { kind: "cons", id: "grenade", n: 2 };
  if (t < 0.84) return { kind: "cons", id: "ice", n: 1 + (r2() < 0.35 ? 1 : 0) };
  return { kind: "cons", id: "energy", n: 1 };
}

// ../src/util.js
var clamp = (v, a, b) => v < a ? a : v > b ? b : v;
var TAU = Math.PI * 2;
function mulberry32(a) {
  return function() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function rayAABB(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  let tmin = -Infinity, tmax = Infinity;
  if (Math.abs(dx) < 1e-9) {
    if (ox < x0 || ox > x1) return Infinity;
  } else {
    let a = (x0 - ox) / dx, b = (x1 - ox) / dx;
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    if (a > tmin) tmin = a;
    if (b < tmax) tmax = b;
  }
  if (Math.abs(dy) < 1e-9) {
    if (oy < y0 || oy > y1) return Infinity;
  } else {
    let a = (y0 - oy) / dy, b = (y1 - oy) / dy;
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    if (a > tmin) tmin = a;
    if (b < tmax) tmax = b;
  }
  if (Math.abs(dz) < 1e-9) {
    if (oz < z0 || oz > z1) return Infinity;
  } else {
    let a = (z0 - oz) / dz, b = (z1 - oz) / dz;
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    if (a > tmin) tmin = a;
    if (b < tmax) tmax = b;
  }
  if (tmin > tmax) return Infinity;
  return tmin >= 0 ? tmin : Infinity;
}
function rayCyl(ox, oy, oz, dx, dy, dz, cx, cz, r2, y0, y1) {
  const px = ox - cx, pz = oz - cz, a = dx * dx + dz * dz;
  if (a < 1e-9) return Infinity;
  const b = px * dx + pz * dz, c = px * px + pz * pz - r2 * r2, disc = b * b - a * c;
  if (disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0) return Infinity;
  const y = oy + dy * t;
  return y < y0 || y > y1 ? Infinity : t;
}

// src/game.js
var PLANE_ALT = 430;
var PLANE_SPEED = 50;
var PLANE_L = 1100;
var PLANE = 0;
var FALL = 1;
var CHUTE = 2;
var GROUND = 3;
var DEAD = 4;
var VMAX = [0, 80, 42, 20, 0];
var TIMES = { ready: 45e3, zoneStart: 50, lost: 45e3, countdown: 25e3 };
var fin = Number.isFinite;
var vec = (a) => Array.isArray(a) && a.length === 3 && a.every(fin);
var r1 = (v) => Math.round(v * 10) / 10;
var Game = class {
  // members: [{ conn, user, look }] — conn.send(obj) e conn.bin(buffer)
  constructor(world, mode, members, onResult) {
    this.world = world;
    this.mode = ONLINE_MODES[mode] || ONLINE_MODES.solo;
    this.onResult = onResult || (() => {
    });
    this.col = world.colliders();
    this.started = false;
    this.over = false;
    this.created = Date.now();
    this.time = 0;
    this.n = 0;
    this.players = members.map((m, i) => this.newPlayer(i + 1, Math.floor(i / this.mode.team), m));
    this.teams = new Set(this.players.map((p) => p.team)).size;
    this.loot = /* @__PURE__ */ new Map();
    this.lootId = 1;
    this.walls = /* @__PURE__ */ new Map();
    this.wallId = 1;
    this.nades = /* @__PURE__ */ new Map();
    this.nadeId = 1;
    this.zone = { ph: -1, st: "idle", t: 0, cur: { x: 0, z: 0, r: 1020 }, from: { x: 0, z: 0, r: 1020 }, to: { x: 0, z: 0, r: 1020 }, dmg: 0 };
    for (const p of this.players) this.send(p, { t: "prepare", mode: this.mode.id });
  }
  newPlayer(pid, team, m) {
    const look = m.look;
    return {
      pid,
      team,
      conn: m.conn,
      uid: m.user.id,
      name: m.user.name,
      look,
      ab: ABILITIES[look.ci] || {},
      ready: false,
      alive: true,
      ended: false,
      st: PLANE,
      x: 0,
      y: PLANE_ALT,
      z: 0,
      yaw: 0,
      pitch: 0,
      fl: 0,
      spd: 0,
      budget: 40,
      moved: 0,
      hp: 100,
      vest: 0,
      vestDur: 0,
      helmet: 0,
      weapons: [null, null],
      cur: 0,
      ammo: { light: 0, medium: 0, shell: 0, heavy: 0 },
      items: { bandage: 0, medkit: 0, energy: 0, grenade: 0, ice: 2 },
      kills: 0,
      dmg: 0,
      lastHit: null,
      lastHitT: -99,
      use: null,
      reload: null,
      nextShot: 0,
      iceAt: 0,
      zoneAcc: 0,
      lostAt: 0
    };
  }
  byPid(id) {
    return this.players[id - 1] || null;
  }
  byUid(uid) {
    return this.players.find((p) => p.uid === uid) || null;
  }
  send(p, m) {
    if (p && p.conn) p.conn.send(m);
  }
  cast(m, except) {
    for (const p of this.players) if (p !== except) this.send(p, m);
  }
  near(m, x, z2, except, r2 = 600) {
    for (const p of this.players) if (p !== except && p.conn && (!p.alive || Math.hypot(p.x - x, p.z - z2) < r2)) p.conn.send(m);
  }
  aliveCount() {
    let n = 0;
    for (const p of this.players) if (p.alive) n++;
    return n;
  }
  aliveTeams() {
    return new Set(this.players.filter((p) => p.alive).map((p) => p.team));
  }
  ready(p) {
    p.ready = true;
    if (!this.started && this.players.every((q) => q.ready || !q.conn)) this.begin();
  }
  begin() {
    if (this.started || this.over) return;
    this.started = true;
    this.time = 0;
    this.last = Date.now();
    const ang = Math.random() * Math.PI * 2, lat = (Math.random() - 0.5) * 420, dx = Math.cos(ang), dz = Math.sin(ang);
    this.plane = { ang, lat, x0: -dx * PLANE_L - dz * lat, z0: -dz * PLANE_L + dx * lat, dx, dz, len: PLANE_L * 2 };
    this.wx = (() => {
      const r2 = Math.random();
      return r2 < 0.6 ? "clear" : r2 < 0.8 ? "fog" : "rain";
    })();
    this.populate();
    for (const p of this.players) this.send(p, this.startMsg(p));
  }
  populate() {
    const r2 = mulberry32(Math.random() * 1e9 | 0), boost = this.players.length >= 40 ? 0.9 : this.players.length >= 20 ? 0.45 : 0.1;
    for (const pt of this.world.loot) {
      const n = (pt.bld ? r2() < 0.55 ? 2 : 1 : r2() < 0.7 ? 1 : 0) + (r2() < boost ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const j = pt.bld ? 0.8 : 1.8, q = { x: pt.x + (r2() - 0.5) * j, z: pt.z + (r2() - 0.5) * j };
        this.col.resolve(q, 0.3, this.world.height(q.x, q.z), 0.5);
        this.addLoot(rollItem(r2, Math.min(1, pt.tier)), q.x, q.z, void 0, false);
      }
    }
  }
  addLoot(def, x, z2, y, tell = true) {
    if (this.loot.size >= 1500) return;
    const it = { id: this.lootId++, def, x: r1(x), z: r1(z2), y: r1(y == null ? this.world.height(x, z2) : y) };
    this.loot.set(it.id, it);
    if (tell) this.cast({ t: "loot+", l: [[it.id, def, it.x, it.z, it.y]] });
  }
  startMsg(p, rejoin = false) {
    return {
      t: "start",
      you: p.pid,
      mode: this.mode.id,
      rejoin,
      time: this.time,
      wx: this.wx,
      plane: { ang: this.plane.ang, lat: this.plane.lat },
      players: this.players.map((q) => ({ id: q.pid, name: q.name, team: q.team, ...q.look, alive: q.alive, st: q.st, x: r1(q.x), y: r1(q.y), z: r1(q.z) })),
      loot: [...this.loot.values()].map((it) => [it.id, it.def, it.x, it.z, it.y]),
      walls: [...this.walls.values()].map((w) => this.wallDef(w)),
      zone: this.zoneMsg(),
      inv: this.invMsg(p),
      hp: p.hp,
      kills: p.kills
    };
  }
  invMsg(p) {
    return { t: "inv", w: p.weapons.map((w) => w ? { id: w.id, mag: w.mag, att: w.att } : null), c: p.cur, a: { ...p.ammo }, i: { ...p.items }, v: p.vest, vd: Math.round(p.vestDur), h: p.helmet };
  }
  sendInv(p) {
    this.send(p, this.invMsg(p));
  }
  zoneMsg() {
    const z2 = this.zone;
    return { t: "zone", ph: z2.ph, st: z2.st, left: z2.t, cur: z2.cur, from: z2.from, to: z2.to, dmg: z2.dmg };
  }
  wallDef(w) {
    return { id: w.id, o: w.o, x: w.x, z: w.z, yaw: w.yaw, y0: w.y0, hp: w.hp, age: this.time - w.born };
  }
  planeAt(t) {
    const P2 = this.plane, s = PLANE_SPEED * t;
    return { x: P2.x0 + P2.dx * s, z: P2.z0 + P2.dz * s, s };
  }
  jump(p) {
    if (!this.started || p.st !== PLANE || !p.alive) return;
    const q = this.planeAt(this.time);
    p.st = FALL;
    p.x = q.x;
    p.y = PLANE_ALT;
    p.z = q.z;
    p.budget = 60;
    p.moved = Date.now();
  }
  // ---------- mensagens do jogador ----------
  handle(p, m) {
    if (m.t === "ready") return this.ready(p);
    if (m.t === "quit") return this.quit(p);
    if (!this.started || this.over) return;
    if (m.t === "resync") return this.send(p, this.startMsg(p, true));
    if (!p.alive) return;
    switch (m.t) {
      case "jump":
        return this.jump(p);
      case "fall":
        if (p.st === GROUND && fin(m.d) && m.d > 0) this.hurt(p, Math.min(m.d, 120), null, false, "queda", true);
        return;
      case "drop":
        return this.dropSlot(p, m.s);
      case "mv":
        return this.move(p, m);
      case "shot":
        return this.shot(p, m);
      case "reload":
        return this.startReload(p);
      case "switch":
        if ((m.s === 0 || m.s === 1) && p.weapons[m.s] && p.cur !== m.s) {
          p.cur = m.s;
          p.reload = null;
          p.nextShot = Math.max(p.nextShot, this.time + 0.3);
        }
        return;
      case "use":
        return this.startUse(p, m.id);
      case "cancel":
        p.use = null;
        return;
      case "pick":
        return this.pick(p, m);
      case "ice":
        return this.ice(p, m);
      case "nade":
        return this.nade(p, m);
      case "boom":
        return this.boom(p, m);
      case "emote":
        return this.near({ t: "emote", p: p.pid, e: typeof m.e === "string" ? m.e.slice(0, 12) : null }, p.x, p.z, p, 200);
      default:
    }
  }
  move(p, m) {
    if (!vec(m.p) || p.st === PLANE) return;
    const [x, y, z2] = m.p, st = [FALL, CHUTE, GROUND].includes(m.s) ? m.s : p.st;
    if (st < p.st) return;
    const now = Date.now(), dt = Math.min(2, Math.max(0, (now - p.moved) / 1e3));
    p.moved = now;
    p.budget = Math.min(p.budget + VMAX[p.st] * dt, VMAX[p.st] * 1.5 + 8);
    const d = Math.hypot(x - p.x, y - p.y, z2 - p.z);
    if (d > p.budget + 1.5 || y < this.world.height(x, z2) - 2.5 || Math.hypot(x, z2) > 1500) return this.send(p, { t: "pos", p: [p.x, p.y, p.z], s: p.st });
    p.budget = Math.max(0, p.budget - d);
    p.x = x;
    p.y = y;
    p.z = z2;
    p.st = st;
    if (fin(m.r)) p.yaw = m.r;
    if (fin(m.pt)) p.pitch = clamp(m.pt, -1.5, 1.5);
    p.fl = (m.f | 0) & (F.crouch | F.prone | F.reload | F.slide | F.heal | F.air);
    p.spd = clamp(+m.v || 0, 0, 80);
    if ((m.c === 0 || m.c === 1) && m.c !== p.cur && p.weapons[m.c]) {
      p.cur = m.c;
      p.reload = null;
    }
  }
  eye(p) {
    return p.y + (p.fl & F.prone ? 0.5 : p.fl & F.crouch ? 1.15 : 1.55);
  }
  sight(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz);
    if (d < 1.5) return true;
    return this.col.raycast(ax, ay, az, dx / d, dy / d, dz / d, d) > d - 1.2;
  }
  shot(p, m) {
    const w = p.weapons[p.cur], def = w && WEAPONS[w.id];
    if (!def || p.st !== GROUND || WIDS[m.w - 1] !== w.id || !vec(m.o)) return;
    if (p.reload) {
      if (p.reload.t - this.time > 0.45) return;
      this.finishReload(p);
    }
    if (w.mag <= 0 || this.time < p.nextShot - 0.15) return;
    p.nextShot = Math.max(p.nextShot, this.time - 0.25) + def.rof * 0.92;
    w.mag--;
    p.use = null;
    const silent = !!w.att.silencer, o = m.o;
    if (Math.hypot(o[0] - p.x, o[2] - p.z) > 12 || Math.abs(o[1] - p.y) > 12) return;
    const ends = (Array.isArray(m.e) ? m.e : []).filter(vec).slice(0, 4);
    this.near({ t: "shot", p: p.pid, w: m.w, s: silent ? 1 : 0, e: ends }, p.x, p.z, p);
    const hits = (Array.isArray(m.h) ? m.h : []).slice(0, def.pellets), total = /* @__PURE__ */ new Map();
    for (const h of hits) {
      const q = Array.isArray(h) && this.byPid(h[0]);
      if (!q || q === p || !q.alive || q.team === p.team || q.st === PLANE) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
      if (d > def.range + 8) continue;
      const ey = this.eye(p);
      if (!this.sight(p.x, ey, p.z, q.x, q.y + 1, q.z) && !this.sight(p.x, ey, p.z, q.x, this.eye(q), q.z) && !this.sight(o[0], o[1], o[2], q.x, this.eye(q), q.z)) continue;
      const head = !!h[1], fall = def.pellets > 1 ? Math.max(0.15, 1 - d / def.range) : 1 - 0.3 * Math.min(1, d / def.range);
      const dmg = def.dmg * fall * (head ? 2 : 1) * (silent ? 0.92 : 1), t = total.get(q) || { dmg: 0, head: false, list: [] };
      t.list.push([dmg, head]);
      total.set(q, t);
    }
    for (const [q, t] of total) for (const [dmg, head] of t.list) {
      if (!q.alive) break;
      p.dmg += this.hurt(q, dmg, p, head, def.name);
    }
    for (const id of (Array.isArray(m.wl) ? m.wl : []).slice(0, def.pellets)) {
      const wl = this.walls.get(id);
      if (!wl || Math.hypot(wl.x - p.x, wl.z - p.z) > def.range + 4) continue;
      this.hurtWall(wl, def.dmg * (silent ? 0.92 : 1));
    }
  }
  hurtWall(w, dmg) {
    w.hp -= dmg;
    if (w.hp <= 0) this.dropWall(w);
    else this.cast({ t: "wall", id: w.id, hp: Math.round(w.hp) });
  }
  dropWall(w) {
    this.col.removeDyn(w.c);
    this.walls.delete(w.id);
    this.cast({ t: "wall-", id: w.id });
  }
  hurt(p, dmg, src, head, weapon, raw = false) {
    if (!p.alive) return 0;
    if (!raw) {
      if (p.ab.armor) dmg *= p.ab.armor;
      if (head && p.helmet) dmg *= 1 - ARMOR.helmet[p.helmet].red;
      if (p.vest) {
        const abs = Math.min(dmg * ARMOR.vest[p.vest].abs, p.vestDur);
        p.vestDur -= abs;
        dmg -= abs;
        if (p.vestDur <= 0.01) p.vest = 0;
      }
      p.use = null;
    }
    const done = Math.min(dmg, p.hp);
    p.hp -= dmg;
    if (src && src !== p) {
      p.lastHit = src;
      p.lastHitT = this.time;
    }
    this.send(p, { t: "hp", hp: Math.max(0, r1(p.hp)), v: p.vest, vd: Math.round(p.vestDur), d: r1(dmg), src: src && src !== p ? src.pid : null, z: raw ? 1 : 0 });
    if (p.hp <= 1e-3) {
      p.hp = 0;
      this.kill(p, src, weapon);
    }
    return done;
  }
  startReload(p) {
    const w = p.weapons[p.cur], d = w && WEAPONS[w.id];
    if (!d || p.reload || p.ammo[d.ammo] <= 0 || w.mag >= this.cap(w)) return;
    p.reload = { t: this.time + d.reload * (p.ab.reload || 1), w };
  }
  cap(w) {
    return Math.round(WEAPONS[w.id].mag * (w.att.mag ? 1.5 : 1));
  }
  finishReload(p) {
    const rl = p.reload;
    p.reload = null;
    if (!rl) return;
    const w = rl.w, d = WEAPONS[w.id];
    const take = Math.min(this.cap(w) - w.mag, p.ammo[d.ammo]);
    if (take > 0) {
      w.mag += take;
      p.ammo[d.ammo] -= take;
    }
  }
  startUse(p, id) {
    const c = CONSUMABLES[id];
    if (!c || id === "grenade" || id === "ice" || p.items[id] <= 0 || p.use || id !== "energy" && p.hp >= c.cap) return this.sendInv(p);
    p.reload = null;
    p.use = { id, t: this.time + (id === "energy" ? c.time : c.time * (p.ab.heal || 1)) };
  }
  finishUse(p) {
    const { id } = p.use, c = CONSUMABLES[id];
    p.use = null;
    if (p.items[id] <= 0) return;
    p.items[id]--;
    if (id !== "energy") p.hp = Math.min(c.cap, p.hp + c.heal);
    this.send(p, { t: "hp", hp: r1(p.hp), v: p.vest, vd: Math.round(p.vestDur), d: 0, src: null, z: 0 });
    this.sendInv(p);
  }
  // mesmas regras de coleta do jogo offline
  pick(p, m) {
    const it = this.loot.get(m.l);
    if (!it) return this.send(p, { t: "loot-", l: m.l });
    if (p.st !== GROUND || Math.hypot(it.x - p.x, it.z - p.z) > 4.5 || Math.abs(it.y - p.y) > 4) return;
    const d = it.def, auto = !!m.auto;
    let ok2 = false, drop = null;
    if (d.kind === "weapon") {
      const slot = p.weapons[0] ? p.weapons[1] ? -1 : 1 : 0, fresh = { id: d.id, mag: WEAPONS[d.id].mag, att: {} };
      if (slot >= 0) {
        p.weapons[slot] = fresh;
        if (!p.weapons[p.cur]) p.cur = slot;
        ok2 = true;
      } else if (!auto) {
        drop = p.weapons[p.cur];
        p.weapons[p.cur] = fresh;
        p.reload = null;
        ok2 = true;
      }
    } else if (d.kind === "att") {
      for (const w of [p.weapons[p.cur], p.weapons[1 - p.cur]]) if (w && ATTACH[d.id].ok(WEAPONS[w.id]) && !w.att[d.id]) {
        w.att = { ...w.att, [d.id]: true };
        ok2 = true;
        break;
      }
    } else if (d.kind === "ammo") {
      const t = Math.min(AMMO[d.type].max - p.ammo[d.type], d.n);
      if (t > 0) {
        p.ammo[d.type] += t;
        ok2 = true;
      }
    } else if (d.kind === "vest") {
      if (d.lvl > p.vest) {
        p.vest = d.lvl;
        p.vestDur = ARMOR.vest[d.lvl].dur;
        ok2 = true;
      }
    } else if (d.kind === "helmet") {
      if (d.lvl > p.helmet) {
        p.helmet = d.lvl;
        ok2 = true;
      }
    } else if (d.kind === "cons") {
      const t = Math.min(CONSUMABLES[d.id].max - p.items[d.id], d.n);
      if (t > 0) {
        p.items[d.id] += t;
        ok2 = true;
      }
    }
    if (!ok2) return this.sendInv(p);
    this.loot.delete(it.id);
    this.cast({ t: "loot-", l: it.id, by: p.pid });
    if (drop) this.dropWeapon(drop, p.x + 0.8, p.z + 0.8, p.y);
    this.sendInv(p);
  }
  dropSlot(p, s) {
    const w = (s === 0 || s === 1) && p.weapons[s];
    if (!w || p.st !== GROUND) return this.sendInv(p);
    p.weapons[s] = null;
    p.reload = null;
    if (p.cur === s && p.weapons[1 - s]) p.cur = 1 - s;
    this.dropWeapon(w, p.x - Math.sin(p.yaw) * 1.2, p.z - Math.cos(p.yaw) * 1.2, p.y);
    this.sendInv(p);
  }
  dropWeapon(w, x, z2, y) {
    this.addLoot({ kind: "weapon", id: w.id }, x, z2, y);
    let i = 0;
    for (const k of Object.keys(w.att)) if (w.att[k]) {
      this.addLoot({ kind: "att", id: k }, x + Math.cos(2 + i) * 0.9, z2 + Math.sin(2 + i) * 0.9, y);
      i++;
    }
  }
  ice(p, m) {
    if (p.st !== GROUND || p.items.ice <= 0 || this.time < p.iceAt || ![m.x, m.z, m.yaw, m.y0].every(fin) || Math.hypot(m.x - p.x, m.z - p.z) > 4.5 || Math.abs(m.y0 - p.y) > 3) return this.sendInv(p);
    const mine = [...this.walls.values()].filter((w2) => w2.o === p.pid);
    if (mine.length >= ICE.max) this.dropWall(mine[0]);
    p.items.ice--;
    p.iceAt = this.time + ICE.cd * 0.8;
    p.reload = null;
    p.use = null;
    const w = { id: this.wallId++, o: p.pid, x: m.x, z: m.z, yaw: m.yaw, y0: m.y0, hp: ICE.hp, born: this.time };
    w.c = this.col.addDyn({ x: w.x, z: w.z, yaw: w.yaw, hw: ICE.w / 2, ht: ICE.t / 2, y0: w.y0, y1: w.y0 + ICE.h });
    this.walls.set(w.id, w);
    this.cast({ t: "wall+", w: this.wallDef(w) });
    this.sendInv(p);
  }
  nade(p, m) {
    if (p.st !== GROUND || p.items.grenade <= 0 || !vec(m.o) || !vec(m.d) || Math.hypot(m.o[0] - p.x, m.o[2] - p.z) > 4) return this.sendInv(p);
    p.items.grenade--;
    const n = this.nadeId++;
    this.nades.set(n, { p, t: this.time, o: m.o, ref: m.n });
    this.near({ t: "nade", p: p.pid, o: m.o, d: m.d, s: clamp(+m.sp || 25, 1, 30) }, p.x, p.z, p);
    this.sendInv(p);
  }
  boom(p, m) {
    let key = null, nd = null;
    for (const [k, v] of this.nades) if (v.p === p && v.ref === m.n) {
      key = k;
      nd = v;
      break;
    }
    if (!nd || !vec(m.p) || this.time - nd.t < NADE.FUSE - 0.4 || Math.hypot(m.p[0] - nd.o[0], m.p[2] - nd.o[2]) > 75) return;
    this.nades.delete(key);
    const [gx, gy, gz] = m.p, R = NADE.RADIUS;
    for (const w of [...this.walls.values()]) {
      const d = Math.hypot(w.x - gx, w.z - gz) - 1.2;
      if (d <= R) this.hurtWall(w, NADE.MAXDMG * 1.3 * Math.pow(1 - clamp(d, 0, R) / R, 1.2));
    }
    for (const q of this.players) {
      if (!q.alive || q.st === PLANE || q !== p && q.team === p.team) continue;
      const cy = q.y + (q.fl & F.prone ? 0.3 : q.fl & F.crouch ? 0.7 : 1), d = Math.hypot(q.x - gx, cy - gy, q.z - gz);
      if (d > R) continue;
      if (d > 2.2 && !this.sight(gx, gy + 0.2, gz, q.x, cy, q.z)) continue;
      const dmg = NADE.MAXDMG * Math.pow(1 - d / R, 1.35);
      if (dmg < 1) continue;
      const done = this.hurt(q, dmg, p, false, "Granada");
      if (q !== p) p.dmg += done;
    }
  }
  kill(v, killer, weapon) {
    if (!v.alive) return;
    v.alive = false;
    v.st = DEAD;
    v.use = v.reload = null;
    if (killer && killer !== v) killer.kills++;
    let n = 0;
    const drop = (def) => {
      const i = n++;
      this.addLoot(def, v.x + Math.cos(i * 1.7) * 1.1, v.z + Math.sin(i * 1.7) * 1.1, Math.max(this.world.height(v.x, v.z), v.y > this.world.height(v.x, v.z) + 6 ? 0 : v.y));
    };
    for (const w of v.weapons) if (w) {
      drop({ kind: "weapon", id: w.id });
      for (const k of Object.keys(w.att)) if (w.att[k]) drop({ kind: "att", id: k });
    }
    for (const t of Object.keys(v.ammo)) if (v.ammo[t] > 0) drop({ kind: "ammo", type: t, n: Math.min(v.ammo[t], AMMO[t].pack) });
    if (v.vest) drop({ kind: "vest", lvl: v.vest });
    if (v.helmet) drop({ kind: "helmet", lvl: v.helmet });
    for (const k of Object.keys(v.items)) if (v.items[k] > 0) drop({ kind: "cons", id: k, n: Math.min(2, v.items[k]) });
    this.cast({ t: "die", v: v.pid, k: killer && killer !== v ? killer.pid : null, w: weapon || "zona", alive: this.aliveCount() });
    this.checkEnd(v.team);
  }
  checkEnd(team) {
    const left = this.aliveTeams();
    if (!left.has(team)) this.finishTeam(team, left.size + 1);
    if (left.size === 1 && this.teams > 1) this.finishTeam([...left][0], 1);
    if (left.size === 0 || left.size === 1 && this.teams > 1) this.over = true;
  }
  finishTeam(team, place2) {
    for (const p of this.players) if (p.team === team && !p.ended) this.finish(p, place2);
  }
  finish(p, place2) {
    p.ended = true;
    const win2 = place2 === 1 && this.teams > 1, time = Math.round(this.time);
    const xp = Math.round(40 + p.kills * 25 + (win2 ? 150 : place2 <= 3 && this.teams > 3 ? 60 : 0) + Math.min(20, time / 60) * 8);
    const r2 = { win: win2, place: place2, total: this.teams, kills: p.kills, dmg: Math.round(p.dmg), time, xp };
    this.send(p, { t: "end", ...r2 });
    this.onResult(p.uid, r2);
  }
  quit(p) {
    if (this.over) {
      p.conn = null;
      return;
    }
    p.quit = true;
    if (!this.started) {
      this.drop(p);
      p.lostAt = 1;
      return;
    }
    p.conn = null;
    if (p.alive) this.kill(p, p.lastHit && this.time - p.lastHitT < 10 ? p.lastHit : null, "saiu");
    if (!p.ended) this.finish(p, this.aliveTeams().size + 1);
  }
  drop(p) {
    p.conn = null;
    p.lostAt = Date.now();
    if (!this.started) {
      p.ready = true;
      if (this.players.every((q) => q.ready || !q.conn) && this.players.some((q) => q.conn)) this.begin();
    }
  }
  rejoin(p, conn) {
    p.conn = conn;
    p.lostAt = 0;
    if (this.started) this.send(p, this.startMsg(p, true));
    else this.send(p, { t: "prepare", mode: this.mode.id });
  }
  tick(now = Date.now()) {
    if (this.over) return;
    if (!this.started) {
      if (now - this.created > TIMES.ready) this.begin();
      return;
    }
    const dt = Math.min(0.5, (now - this.last) / 1e3);
    this.last = now;
    this.time += dt;
    this.n++;
    if (this.players.every((p) => !p.conn && now - p.lostAt > TIMES.lost)) {
      this.over = true;
      return;
    }
    const q = this.planeAt(this.time);
    for (const p of this.players) if (p.st === PLANE && p.alive) {
      p.x = q.x;
      p.z = q.z;
      if (q.s > this.plane.len - 80) this.jump(p);
    }
    this.updateZone(dt);
    for (const p of this.players) {
      if (!p.alive) continue;
      if (p.lostAt && !p.conn) {
        if (p.st === FALL || p.st === CHUTE) {
          p.st = CHUTE;
          p.y = Math.max(this.world.height(p.x, p.z), p.y - 25 * dt);
          if (p.y <= this.world.height(p.x, p.z) + 0.2) p.st = GROUND;
        }
        if (now - p.lostAt > TIMES.lost) {
          this.kill(p, p.lastHit && this.time - p.lastHitT < 20 ? p.lastHit : null, "desconectado");
          continue;
        }
      }
      if (p.reload && this.time >= p.reload.t) {
        this.finishReload(p);
        this.sendInv(p);
      }
      if (p.use && this.time >= p.use.t) this.finishUse(p);
      if (p.ab.regen && p.hp < 100 && this.time - p.lastHitT > 6) p.hp = Math.min(100, p.hp + p.ab.regen * dt);
      const Z2 = this.zone;
      if (Z2.ph >= 0 && p.st === GROUND && Math.hypot(p.x - Z2.cur.x, p.z - Z2.cur.z) > Z2.cur.r) {
        p.zoneAcc += Z2.dmg * dt;
        if (p.zoneAcc >= 2) {
          const d = Math.floor(p.zoneAcc);
          p.zoneAcc -= d;
          this.hurt(p, d, null, false, "zona", true);
        }
      }
    }
    for (const w of [...this.walls.values()]) if (this.time - w.born > ICE.life) this.dropWall(w);
    for (const [k, v] of this.nades) if (this.time - v.t > 12) this.nades.delete(k);
    this.snapshots();
  }
  updateZone(dt) {
    const Z2 = this.zone;
    if (Z2.st === "idle") {
      if (this.time >= TIMES.zoneStart) this.nextPhase();
      return;
    }
    if (Z2.st === "done") return;
    const P2 = ZONE_PHASES[Z2.ph];
    Z2.t -= dt;
    if (Z2.st === "wait") {
      if (Z2.t <= 0) {
        Z2.st = "shrink";
        Z2.t = P2.shrink;
        Z2.from = { ...Z2.cur };
        this.cast(this.zoneMsg());
      }
      return;
    }
    const k = 1 - Math.max(0, Z2.t) / P2.shrink;
    Z2.cur = { x: Z2.from.x + (Z2.to.x - Z2.from.x) * k, z: Z2.from.z + (Z2.to.z - Z2.from.z) * k, r: Z2.from.r + (Z2.to.r - Z2.from.r) * k };
    if (Z2.t <= 0) {
      Z2.cur = { ...Z2.to };
      this.nextPhase();
    }
  }
  nextPhase() {
    const Z2 = this.zone;
    Z2.ph++;
    if (Z2.ph >= ZONE_PHASES.length) {
      Z2.ph = ZONE_PHASES.length - 1;
      Z2.st = "done";
      this.cast(this.zoneMsg());
      return;
    }
    const P2 = ZONE_PHASES[Z2.ph], c = Z2.cur;
    let tx = c.x, tz = c.z;
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * 6.28, d = Math.random() * Math.max(0, c.r - P2.r) * 0.85, x = c.x + Math.cos(a) * d, z2 = c.z + Math.sin(a) * d;
      if (this.world.height(x, z2) > 1.5) {
        tx = x;
        tz = z2;
        break;
      }
    }
    Z2.from = { ...c };
    Z2.to = { x: tx, z: tz, r: P2.r };
    Z2.st = "wait";
    Z2.t = P2.wait;
    Z2.dmg = P2.dmg;
    this.cast(this.zoneMsg());
  }
  snapshots() {
    const all = this.players.filter((p) => p.alive && p.st !== PLANE).map((p) => ({ id: p.pid, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, st: p.st, fl: p.fl | (p.lostAt ? F.away : 0), w: p.weapons[p.cur] ? WIDS.indexOf(p.weapons[p.cur].id) + 1 : 0, spd: p.spd }));
    for (const v of this.players) {
      if (!v.conn) continue;
      const list = all.filter((o) => o.id !== v.pid && (this.n % 5 === 0 || !v.alive || Math.hypot(o.x - v.x, o.z - v.z) < 450));
      v.conn.bin(encodeSnap(Math.round(this.time * 1e3), list));
    }
  }
};

// src/lobby.js
var fail2 = (m) => {
  throw new UserError(m);
};
var clampInt = (v, max) => Number.isInteger(v) && v >= 0 && v <= max ? v : 0;
var cleanLook = (l = {}) => ({ ci: clampInt(l.ci, 7), oi: clampInt(l.oi, 20), chute: clampInt(l.chute, 13), pack: clampInt(l.pack, 9), wskin: clampInt(l.wskin, 10) });
var cleanText = (t) => String(t || "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
var Lobby = class {
  constructor(world, accounts, log = () => {
  }) {
    this.world = world;
    this.accounts = accounts;
    this.log = log;
    this.rooms = /* @__PURE__ */ new Map();
    this.games = /* @__PURE__ */ new Set();
  }
  stats() {
    return { salas: this.rooms.size, partidas: this.games.size };
  }
  newRoom(mode, priv) {
    let code2;
    do
      code2 = randomCode(5);
    while (this.rooms.has(code2));
    const room2 = { code: code2, mode: ONLINE_MODES[mode] ? mode : "solo", priv, members: [], game: null, startAt: 0 };
    this.rooms.set(code2, room2);
    return room2;
  }
  enter(c, room2, look) {
    if (c.game && !c.game.over && !c.gp.ended) fail2("Voc\xEA ainda est\xE1 em uma partida.");
    this.detach(c);
    this.leave(c);
    if (room2.game) fail2("Essa sala j\xE1 est\xE1 jogando. Espere a partida acabar.");
    if (room2.members.length >= MAX_PLAYERS) fail2("A sala est\xE1 cheia.");
    c.room = room2;
    c.look = cleanLook(look);
    room2.members.push(c);
    this.update(room2);
  }
  quick(c, mode, look) {
    mode = ONLINE_MODES[mode] ? mode : "solo";
    const room2 = [...this.rooms.values()].find((r2) => !r2.priv && r2.mode === mode && !r2.game && r2.members.length < MAX_PLAYERS && r2 !== c.room) || (c.room && !c.room.priv && c.room.mode === mode ? c.room : this.newRoom(mode, false));
    if (room2 !== c.room) this.enter(c, room2, look);
  }
  create(c, mode, look) {
    this.enter(c, this.newRoom(mode, true), look);
  }
  join(c, code2, look) {
    const room2 = this.rooms.get(String(code2 || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));
    if (!room2) fail2("Sala n\xE3o encontrada. Confira o c\xF3digo.");
    if (room2 !== c.room) this.enter(c, room2, look);
  }
  // para de receber a partida anterior (quem já foi eliminado e vai jogar outra)
  detach(c) {
    if (c.gp && c.gp.conn === c && (c.gp.ended || c.game.over)) c.gp.conn = null;
    c.game = c.gp = null;
  }
  leave(c) {
    const room2 = c.room;
    if (!room2) return;
    c.room = null;
    const i = room2.members.indexOf(c);
    if (i >= 0) room2.members.splice(i, 1);
    c.send({ t: "room", room: null });
    if (!room2.members.length && !room2.game) this.rooms.delete(room2.code);
    else this.update(room2);
  }
  setMode(c, mode) {
    const r2 = c.room;
    if (r2 && r2.priv && r2.members[0] === c && !r2.game && ONLINE_MODES[mode]) {
      r2.mode = mode;
      this.update(r2);
    }
  }
  info(room2, c) {
    return {
      code: room2.code,
      mode: room2.mode,
      priv: room2.priv,
      host: room2.members[0] === c,
      max: MAX_PLAYERS,
      playing: !!room2.game,
      cd: room2.startAt ? Math.max(0, Math.ceil((room2.startAt - Date.now()) / 1e3)) : null,
      players: room2.members.map((m, i) => ({ name: m.user.name, level: levelOf(m.user.xp), me: m === c, host: room2.priv && i === 0 }))
    };
  }
  update(room2) {
    if (!room2.priv && !room2.game) {
      if (room2.members.length >= MAX_PLAYERS) return this.startGame(room2);
      if (room2.members.length >= 2) room2.startAt = room2.startAt || Date.now() + TIMES.countdown;
      else room2.startAt = 0;
    }
    for (const m of room2.members) m.send({ t: "room", room: this.info(room2, m) });
  }
  start(c) {
    const r2 = c.room;
    if (!r2 || r2.game) return;
    if (!r2.priv || r2.members[0] !== c) fail2("S\xF3 quem criou a sala pode come\xE7ar.");
    if (r2.members.length > 1 && r2.members.length <= ONLINE_MODES[r2.mode].team) fail2("Todos ficariam no mesmo time. Chame mais gente ou troque para Solo.");
    this.startGame(r2);
  }
  startGame(room2) {
    room2.startAt = 0;
    const members = room2.members.map((m) => ({ conn: m, user: m.user, look: m.look }));
    const game = new Game(this.world, room2.mode, members, (uid, res) => this.accounts.record(uid, res).then((u) => {
      const c = members.find((m) => m.user.id === uid);
      if (c) c.conn.user = u;
      if (c) c.conn.send({ t: "profile", xp: u.xp, stats: u.stats });
    }).catch((e) => this.log("resultado: " + e.message)));
    room2.game = game;
    this.games.add(game);
    game.room = room2;
    game.players.forEach((p, i) => {
      members[i].conn.game = game;
      members[i].conn.gp = p;
    });
    for (const m of room2.members) m.send({ t: "room", room: this.info(room2, m) });
  }
  chat(c, text, team) {
    text = cleanText(text);
    if (!text) return;
    const now = Date.now();
    if (now - (c.chatAt || 0) < 700) return;
    c.chatAt = now;
    const g = c.game;
    if (g && !g.over && c.gp) {
      const msg = { t: "chat", from: c.user.name, text, team: !!team };
      for (const p of g.players) if (p.conn && (!team || p.team === c.gp.team)) p.conn.send(msg);
    } else if (c.room) for (const m of c.room.members) m.send({ t: "chat", from: c.user.name, text, team: false });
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
      if (p && !p.ended && !p.quit) {
        c.game = g;
        c.gp = p;
        if (g.room && !g.room.members.includes(c)) {
          g.room.members.push(c);
          c.room = g.room;
          c.look = p.look;
        }
        g.rejoin(p, c);
        return true;
      }
    }
    return false;
  }
  tick() {
    const now = Date.now();
    for (const g of this.games) {
      try {
        g.tick(now);
      } catch (e) {
        this.log("partida: " + e.stack);
        g.over = true;
        for (const p of g.players) g.send(p, { t: "abort", msg: "A partida teve um erro no servidor." });
      }
      if (g.over) {
        this.games.delete(g);
        const room2 = g.room;
        room2.game = null;
        for (const m of room2.members) {
          if (m.game === g) {
            m.game = null;
            m.gp = null;
          }
        }
        if (!room2.priv) {
          for (const m of [...room2.members]) this.leave(m);
          this.rooms.delete(room2.code);
        } else if (!room2.members.length) this.rooms.delete(room2.code);
        else this.update(room2);
      }
    }
    for (const r2 of this.rooms.values()) {
      if (r2.game || !r2.startAt) continue;
      if (now >= r2.startAt) this.startGame(r2);
      else if (Math.ceil((r2.startAt - now) / 1e3) !== r2.lastCd) {
        r2.lastCd = Math.ceil((r2.startAt - now) / 1e3);
        for (const m of r2.members) m.send({ t: "cd", s: r2.lastCd });
      }
    }
  }
};

// src/world.js
import fs2 from "node:fs";

// ../src/colliders.js
var CS = 8;
var GW = Math.ceil(MAP.size / CS) + 2;
var Colliders = class {
  constructor(terrain) {
    this.terrain = terrain;
    this.cells = new Array(GW * GW);
    this.list = [];
    this.stamp = 0;
    this.dyn = [];
    this.hitDyn = null;
  }
  addDyn(c) {
    c.cs = Math.cos(c.yaw);
    c.sn = Math.sin(c.yaw);
    c.rad = Math.hypot(c.hw, c.ht) + 0.05;
    this.dyn.push(c);
    return c;
  }
  removeDyn(c) {
    const i = this.dyn.indexOf(c);
    if (i >= 0) this.dyn.splice(i, 1);
  }
  clearDyn() {
    this.dyn.length = 0;
    this.hitDyn = null;
  }
  // empurra o círculo para fora das caixas orientadas
  _dynResolve(p, r2, y, hgt) {
    for (const c of this.dyn) {
      if (Math.abs(p.x - c.x) > c.rad + r2 || Math.abs(p.z - c.z) > c.rad + r2 || y + hgt <= c.y0 || y >= c.y1) continue;
      const dx = p.x - c.x, dz = p.z - c.z, u = dx * c.cs - dz * c.sn, v = -dx * c.sn - dz * c.cs;
      const cu = Math.max(-c.hw, Math.min(u, c.hw)), cv = Math.max(-c.ht, Math.min(v, c.ht)), du = u - cu, dv = v - cv, d2 = du * du + dv * dv;
      if (d2 >= r2 * r2) continue;
      let nu, nv;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        nu = cu + du / d * r2;
        nv = cv + dv / d * r2;
      } else if (c.ht - Math.abs(v) < c.hw - Math.abs(u)) {
        nu = u;
        nv = (v < 0 ? -1 : 1) * (c.ht + r2);
      } else {
        nu = (u < 0 ? -1 : 1) * (c.hw + r2);
        nv = v;
      }
      p.x = c.x + nu * c.cs - nv * c.sn;
      p.z = c.z - nu * c.sn - nv * c.cs;
    }
  }
  _dynBlocked(x, z2, r2, y, hgt) {
    for (const c of this.dyn) {
      if (Math.abs(x - c.x) > c.rad + r2 || Math.abs(z2 - c.z) > c.rad + r2 || y + hgt <= c.y0 || y >= c.y1) continue;
      const dx = x - c.x, dz = z2 - c.z, u = dx * c.cs - dz * c.sn, v = -dx * c.sn - dz * c.cs;
      const du = u - Math.max(-c.hw, Math.min(u, c.hw)), dv = v - Math.max(-c.ht, Math.min(v, c.ht));
      if (du * du + dv * dv < r2 * r2) return true;
    }
    return false;
  }
  _rayDyn(c, ox, oy, oz, dx, dy, dz, max) {
    const px = ox - c.x, pz = oz - c.z, ou = px * c.cs - pz * c.sn, ov = -px * c.sn - pz * c.cs, du = dx * c.cs - dz * c.sn, dv = -dx * c.sn - dz * c.cs;
    let t0 = 0, t1 = max;
    for (let k = 0; k < 3; k++) {
      const o = k === 0 ? ou : k === 1 ? ov : oy, d = k === 0 ? du : k === 1 ? dv : dy, lo = k === 0 ? -c.hw : k === 1 ? -c.ht : c.y0, hi = k === 0 ? c.hw : k === 1 ? c.ht : c.y1;
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) return Infinity;
        continue;
      }
      let a = (lo - o) / d, b = (hi - o) / d;
      if (a > b) {
        const q = a;
        a = b;
        b = q;
      }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return Infinity;
    }
    return t0;
  }
  cellOf(x, z2) {
    return Math.floor((x + MAP.half) / CS) + 1;
  }
  _add(c, x0, z0, x1, z1) {
    c.id = this.list.length;
    c.mark = 0;
    this.list.push(c);
    const i0 = this.cellOf(x0), i1 = this.cellOf(x1), j0 = this.cellOf(z0), j1 = this.cellOf(z1);
    for (let j = Math.max(0, j0); j <= Math.min(GW - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(GW - 1, i1); i++) {
      const k = j * GW + i;
      (this.cells[k] || (this.cells[k] = [])).push(c);
    }
    return c;
  }
  addCircle(x, z2, r2, y0, y1) {
    return this._add({ t: 0, x, z: z2, r: r2, y0, y1 }, x - r2, z2 - r2, x + r2, z2 + r2);
  }
  addBox(x0, z0, x1, z1, y0, y1, tag) {
    return this._add({ t: 1, x0, z0, x1, z1, y0, y1, tag }, x0, z0, x1, z1);
  }
  // Empurra o círculo (x,z,r) para fora dos colisores; y = altura dos pés, hgt = altura do corpo.
  resolve(p, r2, y, hgt) {
    if (this.dyn.length) this._dynResolve(p, r2, y, hgt);
    for (let pass = 0; pass < 2; pass++) {
      const i0 = this.cellOf(p.x - r2), i1 = this.cellOf(p.x + r2), j0 = this.cellOf(p.z - r2), j1 = this.cellOf(p.z + r2);
      let hit = false;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const arr = this.cells[j * GW + i];
        if (!arr) continue;
        for (const c of arr) {
          if (c.off || y + hgt <= c.y0 || y >= c.y1) continue;
          if (c.t === 0) {
            const dx = p.x - c.x, dz = p.z - c.z, d2 = dx * dx + dz * dz, rr = r2 + c.r;
            if (d2 < rr * rr) {
              const d = Math.sqrt(d2) || 1e-3;
              p.x = c.x + dx / d * rr;
              p.z = c.z + dz / d * rr;
              hit = true;
            }
          } else {
            const cx = Math.max(c.x0, Math.min(p.x, c.x1)), cz = Math.max(c.z0, Math.min(p.z, c.z1)), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
            if (d2 < r2 * r2) {
              hit = true;
              if (d2 > 1e-8) {
                const d = Math.sqrt(d2);
                p.x = cx + dx / d * r2;
                p.z = cz + dz / d * r2;
              } else {
                const l = p.x - c.x0, rt = c.x1 - p.x, tp = p.z - c.z0, bt = c.z1 - p.z, m = Math.min(l, rt, tp, bt);
                if (m === l) p.x = c.x0 - r2;
                else if (m === rt) p.x = c.x1 + r2;
                else if (m === tp) p.z = c.z0 - r2;
                else p.z = c.z1 + r2;
              }
            }
          }
        }
      }
      if (!hit) break;
    }
  }
  blocked(x, z2, r2, y, hgt) {
    if (this.dyn.length && this._dynBlocked(x, z2, r2, y, hgt)) return true;
    const i0 = this.cellOf(x - r2), i1 = this.cellOf(x + r2), j0 = this.cellOf(z2 - r2), j1 = this.cellOf(z2 + r2);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const arr = this.cells[j * GW + i];
      if (!arr) continue;
      for (const c of arr) {
        if (c.off || y + hgt <= c.y0 || y >= c.y1) continue;
        if (c.t === 0) {
          const dx = x - c.x, dz = z2 - c.z;
          if (dx * dx + dz * dz < (r2 + c.r) * (r2 + c.r)) return true;
        } else {
          const cx = Math.max(c.x0, Math.min(x, c.x1)), cz = Math.max(c.z0, Math.min(z2, c.z1));
          if ((x - cx) ** 2 + (z2 - cz) ** 2 < r2 * r2) return true;
        }
      }
    }
    return false;
  }
  // Raio contra colisores + terreno; retorna distância t (ou Infinity). Direção deve ser normalizada.
  raycast(ox, oy, oz, dx, dy, dz, max) {
    let best = max;
    this.stamp++;
    const half = MAP.half, sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, tdx = Math.abs(dx) > 1e-9 ? CS / Math.abs(dx) : Infinity, tdz = Math.abs(dz) > 1e-9 ? CS / Math.abs(dz) : Infinity;
    let i = this.cellOf(ox), j = this.cellOf(oz);
    let tx = tdx === Infinity ? Infinity : ((sx > 0 ? i : i - 1) * CS - half - ox) / dx, tz = tdz === Infinity ? Infinity : ((sz > 0 ? j : j - 1) * CS - half - oz) / dz;
    for (let n = 0; n < 600; n++) {
      if (i >= 0 && j >= 0 && i < GW && j < GW) {
        const arr = this.cells[j * GW + i];
        if (arr) for (const c of arr) {
          if (c.mark === this.stamp) continue;
          c.mark = this.stamp;
          if (c.off) continue;
          const t = c.t === 0 ? rayCyl(ox, oy, oz, dx, dy, dz, c.x, c.z, c.r, c.y0, c.y1) : rayAABB(ox, oy, oz, dx, dy, dz, c.x0, c.y0, c.z0, c.x1, c.y1, c.z1);
          if (t < best) best = t;
        }
      }
      const exit = Math.min(tx, tz);
      if (exit >= best) break;
      if (tx < tz) {
        i += sx;
        tx += tdx;
      } else {
        j += sz;
        tz += tdz;
      }
    }
    this.hitDyn = null;
    let dynT = Infinity;
    for (const c of this.dyn) {
      const t = this._rayDyn(c, ox, oy, oz, dx, dy, dz, best);
      if (t < best) {
        best = t;
        dynT = t;
        this.hitDyn = c;
      }
    }
    const T = this.terrain;
    let prev = 0, step = 3;
    for (let t = step; t <= best; t += step) {
      const y = oy + dy * t, h = T.getHeight(ox + dx * t, oz + dz * t);
      if (y < h) {
        let a = prev, b = t;
        for (let k = 0; k < 6; k++) {
          const m = (a + b) / 2;
          if (oy + dy * m < T.getHeight(ox + dx * m, oz + dz * m)) b = m;
          else a = m;
        }
        best = Math.min(best, b);
        break;
      }
      prev = t;
      step = Math.min(10, 2 + t * 0.03);
    }
    if (this.hitDyn && best < dynT - 1e-6) this.hitDyn = null;
    return best;
  }
};

// src/world.js
function loadWorld(path3) {
  const d = JSON.parse(fs2.readFileSync(path3, "utf8"));
  const i162 = (b) => {
    const u = Buffer.from(b, "base64");
    return new Int16Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength));
  };
  const H = i162(d.h), B3 = i162(d.boxes), N = d.n, half = d.size / 2, cell = d.size / N, W = N + 1;
  const terrain = {
    getHeight(x, z2) {
      const gx = (x + half) / cell, gz = (z2 + half) / cell;
      if (gx < 0 || gz < 0 || gx >= N || gz >= N) return -9;
      const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j;
      const h00 = H[j * W + i] / 100, h10 = H[j * W + i + 1] / 100, h01 = H[(j + 1) * W + i] / 100, h11 = H[(j + 1) * W + i + 1] / 100;
      return fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
    }
  };
  const boxes = [];
  for (let i = 0; i < B3.length; i += 6) boxes.push([B3[i] / 20, B3[i + 1] / 20, B3[i + 2] / 20, B3[i + 3] / 20, B3[i + 4] / 20, B3[i + 5] / 20]);
  const loot = d.loot.map(([x, z2, bld, tier]) => ({ x, z: z2, bld, tier }));
  const base = new Colliders(terrain);
  for (const b of boxes) base.addBox(b[0], b[1], b[2], b[3], b[4], b[5]);
  const colliders = () => {
    const c = Object.create(base);
    c.dyn = [];
    c.hitDyn = null;
    Object.defineProperty(c, "stamp", { get: () => base.stamp, set: (v) => {
      base.stamp = v;
    } });
    return c;
  };
  return { terrain, colliders, loot, height: (x, z2) => terrain.getHeight(x, z2) };
}

// src/index.js
async function startServer(opts = {}) {
  const env2 = opts.env || process.env, port2 = opts.port ?? (+env2.PORT || 8080);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const world = loadWorld(env2.MAP_FILE || path.join(here, "map.json"));
  const store = await openStore(env2), accounts = new Accounts(store);
  const log = opts.quiet ? () => {
  } : (m) => console.log((/* @__PURE__ */ new Date()).toISOString(), m);
  const lobby = new Lobby(world, accounts, log);
  const clients = /* @__PURE__ */ new Set();
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "access-control-allow-origin": "*" });
    res.end(`\xDAltima Zona: servidor no ar.
Jogadores conectados: ${clients.size}
Partidas: ${lobby.games.size}
`);
  });
  const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });
  wss.on("connection", (ws, req) => {
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
    const c = {
      ws,
      ip,
      user: null,
      token: null,
      room: null,
      game: null,
      gp: null,
      look: null,
      budget: 120,
      last: Date.now(),
      alive: true,
      queue: Promise.resolve(),
      send(m) {
        if (ws.readyState === 1) ws.send(JSON.stringify(m));
      },
      bin(b) {
        if (ws.readyState === 1 && ws.bufferedAmount < 65536) ws.send(b);
      }
      // rede lenta: descarta a foto em vez de acumular
    };
    clients.add(c);
    ws.on("pong", () => c.alive = true);
    ws.on("message", (data, isBinary) => {
      if (isBinary) return;
      const now = Date.now();
      c.budget = Math.min(120, c.budget + (now - c.last) * 0.06);
      c.last = now;
      if (--c.budget < 0) return;
      let m;
      try {
        m = JSON.parse(data);
      } catch (e) {
        return;
      }
      if (!m || typeof m.t !== "string") return;
      const fail3 = (e) => {
        if (!(e instanceof UserError)) log("erro em " + m.t + ": " + (e.stack || e));
        c.send({ t: "err", rid: m.rid, for: m.t, msg: e instanceof UserError ? e.message : "Erro no servidor. Tente de novo." });
      };
      if (GAME.has(m.t)) {
        try {
          if (c.game && c.gp && c.gp.conn === c) c.game.handle(c.gp, m);
        } catch (e) {
          fail3(e);
        }
        return;
      }
      c.queue = c.queue.then(() => route(c, m)).catch(fail3);
    });
    ws.on("close", () => {
      clients.delete(c);
      try {
        lobby.disconnect(c);
      } catch (e) {
        log(e.stack);
      }
    });
    ws.on("error", () => {
    });
    c.send({ t: "hello", v: PROTO });
  });
  const GAME = /* @__PURE__ */ new Set(["ready", "jump", "fall", "drop", "mv", "shot", "reload", "switch", "use", "cancel", "pick", "ice", "nade", "boom", "emote", "resync"]);
  function signIn(c, user, token) {
    for (const o of clients) if (o !== c && o.user && o.user.id === user.id) {
      o.send({ t: "kicked" });
      lobby.disconnect(o);
      o.user = null;
      o.game = null;
      o.ws.close();
    }
    c.user = user;
    c.token = token;
  }
  const need = (c) => {
    if (!c.user) throw new UserError("Entre na sua conta primeiro.");
    return c.user.id;
  };
  async function route(c, m) {
    const ok2 = (d = {}) => c.send({ t: "ok", rid: m.rid, ...d });
    switch (m.t) {
      case "ping":
        return ok2();
      case "register":
      case "login":
      case "recover": {
        const r2 = await accounts[m.t](m, c.ip);
        lobby.leave(c);
        signIn(c, r2.user, r2.token);
        ok2({ token: r2.token, recovery: r2.recovery, profile: profile(r2.user) });
        lobby.rejoin(c);
        return;
      }
      case "resume": {
        const r2 = await accounts.resume(m.token);
        signIn(c, r2.user, m.token);
        ok2({ profile: profile(r2.user) });
        lobby.rejoin(c);
        return;
      }
      case "logout": {
        need(c);
        if (c.game && c.gp) c.game.quit(c.gp);
        lobby.leave(c);
        await accounts.logout(c.token);
        c.user = c.token = c.game = c.gp = null;
        return ok2();
      }
      case "me": {
        c.user = await store.userById(need(c)) || c.user;
        return ok2({ profile: profile(c.user) });
      }
      case "photo":
        c.user = await accounts.setPhoto(need(c), m.data);
        return ok2({ profile: profile(c.user) });
      case "cloudPut":
        c.user = await accounts.cloudPut(need(c), m.data);
        return ok2({ at: c.user.cloudAt });
      case "cloudGet":
        return ok2(await accounts.cloudGet(need(c)));
      case "quick":
        need(c);
        lobby.quick(c, m.mode, m.look);
        return ok2();
      case "create":
        need(c);
        lobby.create(c, m.mode, m.look);
        return ok2();
      case "join":
        need(c);
        lobby.join(c, m.code, m.look);
        return ok2();
      case "mode":
        need(c);
        lobby.setMode(c, m.mode);
        return ok2();
      case "leave":
        lobby.leave(c);
        return ok2();
      case "start":
        need(c);
        lobby.start(c);
        return ok2();
      case "chat":
        need(c);
        lobby.chat(c, m.text, m.team);
        return;
      case "quit":
        if (c.game && c.gp) {
          c.game.quit(c.gp);
          c.game = c.gp = null;
        }
        return;
      default:
        return;
    }
  }
  const loop = setInterval(() => lobby.tick(), 100);
  const beat = setInterval(() => {
    for (const c of clients) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      c.ws.ping();
    }
  }, 15e3);
  await new Promise((res) => server.listen(port2, res));
  log(`servidor na porta ${server.address().port} (banco: ${store.kind})`);
  return {
    port: server.address().port,
    lobby,
    store,
    async close() {
      clearInterval(loop);
      clearInterval(beat);
      for (const c of clients) c.ws.terminate();
      await new Promise((r2) => wss.close(r2));
      await new Promise((r2) => server.close(r2));
      await store.close();
    }
  };
}

// test/server.test.mjs
var dir = fs3.mkdtempSync(path2.join(os.tmpdir(), "uz-"));
var sleep = (ms) => new Promise((r2) => setTimeout(r2, ms));
var passed = 0;
var ok = (c, m) => {
  assert.ok(c, m);
  passed++;
  console.log("  ok", m);
};
function client(port2) {
  return new Promise((resolve) => {
    const ws = new WebSocket("ws://127.0.0.1:" + port2), inbox = [], waiters = [];
    const c = {
      ws,
      inbox,
      snaps: [],
      closed: false,
      rid: 0,
      send(m) {
        ws.send(JSON.stringify(m));
      },
      wait(t, pred = () => true, ms = 4e3) {
        const i = inbox.findIndex((m) => m.t === t && pred(m));
        if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
        return new Promise((res, rej) => {
          const w = { t, pred, res };
          waiters.push(w);
          setTimeout(() => {
            const k = waiters.indexOf(w);
            if (k >= 0) {
              waiters.splice(k, 1);
              rej(new Error("sem resposta: " + t + " | caixa: " + inbox.map((m) => m.t).join(",")));
            }
          }, ms);
        });
      },
      async req(t, data = {}) {
        const rid = ++c.rid;
        c.send({ t, rid, ...data });
        const r2 = await Promise.race([c.wait("ok", (m) => m.rid === rid, 8e3), c.wait("err", (m) => m.rid === rid, 8e3)]);
        return r2;
      },
      clear() {
        inbox.length = 0;
        c.snaps.length = 0;
      },
      close() {
        ws.close();
      }
    };
    ws.on("message", (data, bin) => {
      if (bin) {
        c.snaps.push(decodeSnap(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)));
        if (c.snaps.length > 50) c.snaps.shift();
        return;
      }
      const m = JSON.parse(data);
      const i = waiters.findIndex((w) => w.t === m.t && w.pred(m));
      if (i >= 0) waiters.splice(i, 1)[0].res(m);
      else inbox.push(m);
    });
    ws.on("close", () => c.closed = true);
    ws.on("open", () => resolve(c));
  });
}
var env = { DATA_FILE: path2.join(dir, "data.json"), MAP_FILE: path2.resolve("map.json"), DATABASE_URL: process.env.DATABASE_URL };
var srv = await startServer({ env, port: 0, quiet: true });
var port = srv.port;
TIMES.zoneStart = 3600;
TIMES.countdown = 1500;
console.log("contas");
var A = await client(port);
var B = await client(port);
var C = await client(port);
await A.wait("hello");
var r = await A.req("register", { u: "ana", p: "123456" });
ok(r.t === "ok" && r.token && /^\w{4}-\w{4}-\w{4}$/.test(r.recovery) && /^UZ\d{8}$/.test(r.profile.id) && !("pass" in r.profile), "cadastro cria conta com ID e c\xF3digo de recupera\xE7\xE3o");
var recA = r.recovery;
var tokA = r.token;
var idA = r.profile.id;
ok((await B.req("register", { u: "ANA", p: "123456" })).t === "err", "nome repetido (mai\xFAsculas) \xE9 recusado");
ok((await B.req("register", { u: "bo", p: "123456" })).t === "err", "nome curto \xE9 recusado");
ok((await B.req("register", { u: "bruno", p: "123" })).t === "err", "senha curta \xE9 recusada");
ok((await B.req("quick", { mode: "solo" })).t === "err", "sem login n\xE3o entra em partida");
ok((await B.req("register", { u: "bruno", p: "segredo1" })).t === "ok", "segunda conta criada");
ok((await C.req("login", { u: "ana", p: "errada00" })).t === "err", "senha errada \xE9 recusada");
var saved = env.DATABASE_URL ? await (async () => {
  const { default: pg } = await import("pg");
  const db = new pg.Client({ connectionString: env.DATABASE_URL });
  await db.connect();
  const q = await db.query("select data::text as d from uz_users union all select hash || uid from uz_sessions");
  await db.end();
  assert.ok(q.rows.length >= 3);
  return q.rows.map((x) => x.d).join();
})() : fs3.readFileSync(env.DATA_FILE, "utf8");
ok(!saved.includes("123456") && !saved.includes("segredo1") && !saved.includes(recA.replace(/-/g, "")) && !saved.includes(tokA), "banco n\xE3o guarda senha, c\xF3digo nem token em texto");
r = await C.req("resume", { token: tokA });
ok(r.t === "ok" && r.profile.id === idA, "token retoma a sess\xE3o");
ok(await A.wait("kicked") && true, "aparelho antigo \xE9 desconectado quando a conta entra em outro");
C.close();
await sleep(100);
var A2 = await client(port);
r = await A2.req("recover", { u: "ana", code: recA.toLowerCase(), p: "novasenha" });
ok(r.t === "ok" && r.recovery && r.recovery !== recA, "recupera\xE7\xE3o troca a senha e gera novo c\xF3digo");
ok((await (await client(port)).req("resume", { token: tokA })).t === "err", "sess\xF5es antigas caem ap\xF3s recuperar");
ok((await (await client(port)).req("login", { u: "ana", p: "123456" })).t === "err", "senha antiga n\xE3o entra mais");
ok((await A2.req("photo", { data: "data:image/png;base64,iVBORw0KGgo=" })).profile.photo.startsWith("data:image/png"), "foto de perfil salva");
ok((await A2.req("photo", { data: "data:text/html;base64,AAAA" })).t === "err", "foto que n\xE3o \xE9 imagem \xE9 recusada");
ok((await A2.req("cloudPut", { data: JSON.stringify({ gold: 42 }) })).t === "ok", "progresso enviado para a nuvem");
ok(JSON.parse((await A2.req("cloudGet")).data).gold === 42, "progresso baixado da nuvem");
var tokA2 = r.token;
ok((await A2.req("profile" in {} ? "x" : "me")).profile.name === "ana", "perfil");
console.log("sala, chat e in\xEDcio");
ok((await A2.req("create", { mode: "solo", look: { ci: 1, oi: 2, wskin: 3 } })).t === "ok", "sala privada criada");
var room = (await A2.wait("room", (m) => m.room)).room;
ok(room.code.length === 5 && room.priv && room.host, "sala tem c\xF3digo e dono");
ok((await B.req("join", { code: "XXXXX" })).t === "err", "c\xF3digo inexistente \xE9 recusado");
ok((await B.req("join", { code: room.code.toLowerCase(), look: { ci: 99 } })).t === "ok", "segundo jogador entra pelo c\xF3digo");
room = (await A2.wait("room", (m) => m.room && m.room.players.length === 2)).room;
ok(room.players.map((p) => p.name).join() === "ana,bruno", "lista de jogadores atualizada");
B.send({ t: "chat", text: "  oi <b> ana  " });
ok((await A2.wait("chat")).text === "oi b ana", "chat da sala chega limpo");
ok((await B.req("start")).t === "err", "s\xF3 o dono come\xE7a");
ok((await A2.req("start")).t === "ok", "dono come\xE7a a partida");
await A2.wait("prepare");
await B.wait("prepare");
A2.send({ t: "ready" });
B.send({ t: "ready" });
var sa = await A2.wait("start");
var sb = await B.wait("start");
ok(sa.you === 1 && sb.you === 2 && sa.players.length === 2 && sa.loot.length > 300, `partida come\xE7ou com ${sa.loot.length} itens`);
ok(sa.players[0].ci === 1 && sa.players[0].wskin === 3 && sa.players[1].ci === 0, "visual dos personagens sincronizado (valores inv\xE1lidos viram 0)");
ok(sa.plane.ang === sb.plane.ang && sa.wx === sb.wx, "avi\xE3o e clima iguais para todos");
var G = [...srv.lobby.games][0];
var pa = G.byPid(1);
var pb = G.byPid(2);
console.log("movimento");
A2.send({ t: "jump" });
B.send({ t: "jump" });
await sleep(150);
ok(pa.st === 1 && pb.st === 1, "os dois saltaram");
A2.send({ t: "mv", p: [pa.x + 500, pa.y, pa.z], s: 1 });
ok((await A2.wait("pos")).p.length === 3 && Math.abs(pa.x) < 1400, "teletransporte \xE9 recusado");
for (let i = 0; i < 4; i++) {
  await sleep(100);
  A2.send({ t: "mv", p: [pa.x, pa.y - 6, pa.z], s: 1, r: 1.5 });
}
await sleep(200);
ok(pa.y < 410 && pa.yaw === 1.5, "queda em velocidade normal \xE9 aceita");
await sleep(250);
ok(B.snaps.length && B.snaps.at(-1).list.some((p) => p.id === 1 && p.st === 1), "o outro jogador recebe a posi\xE7\xE3o (foto bin\xE1ria)");
console.log("loot e combate");
var spot = (() => {
  for (let x = -600; x < 600; x += 23) for (let z2 = -600; z2 < 600; z2 += 31) {
    const h = G.world.height(x, z2), h2 = G.world.height(x + 10, z2);
    if (h > 3 && Math.abs(h - h2) < 0.4 && G.col.raycast(x, h + 1.4, z2, 1, 0, 0, 30) >= 30 && G.col.raycast(x - 2, h + 1, z2, 1, 0, 0, 30) >= 30) return { x, z: z2, h };
  }
  throw new Error("sem ponto plano");
})();
var place = (p, x, z2) => Object.assign(p, { x, z: z2, y: G.world.height(x, z2), st: 3, budget: 5, moved: Date.now() });
place(pa, spot.x, spot.z);
place(pb, spot.x + 10, spot.z);
G.addLoot({ kind: "weapon", id: "aurora" }, pa.x + 0.5, pa.z);
var li = (await A2.wait("loot+")).l[0];
B.send({ t: "pick", l: li[0] });
await sleep(120);
ok(G.loot.has(li[0]), "longe demais n\xE3o pega o item");
A2.send({ t: "pick", l: li[0] });
var inv = await A2.wait("inv", (m) => m.w[0]);
ok(inv.w[0].id === "aurora" && (await B.wait("loot-", (m) => m.l === li[0])).by === 1, "item pego some para todos");
var WI = WIDS.indexOf("aurora") + 1;
var shoot = (c, me, tgt, extra = {}) => c.send({ t: "shot", w: WI, o: [me.x, me.y + 1.4, me.z], e: [[tgt.x, tgt.y + 1, tgt.z]], h: [[tgt.pid, false]], ...extra });
A2.clear();
B.clear();
shoot(A2, pa, pb);
var hp = await B.wait("hp");
ok(hp.src === 1 && hp.hp < 100 && hp.d > 5, `tiro tira vida (${hp.d})`);
ok((await B.wait("shot")).p === 1, "o alvo v\xEA e ouve o tiro");
var hpAfter = pb.hp;
shoot(A2, pa, pb);
shoot(A2, pa, pb);
await sleep(60);
ok(hpAfter - pb.hp <= 45, "tiros r\xE1pidos demais s\xE3o ignorados");
await sleep(400);
B.send({ t: "ice", x: pb.x - 2.3, z: pb.z, yaw: Math.PI / 2, y0: pb.y });
var wall = (await A2.wait("wall+")).w;
ok(wall.o === 2 && await B.wait("inv", (m) => m.i.ice === 1), "parede de gelo aparece para todos");
var before = pb.hp;
await sleep(300);
shoot(A2, pa, pb, { wl: [wall.id] });
ok((await A2.wait("wall", (m) => m.id === wall.id)).hp < 650 && pb.hp === before, "gelo segura o tiro e perde vida");
G.dropWall(G.walls.get(wall.id));
ok((await A2.wait("wall-")).id === wall.id, "parede quebrada some");
console.log("granada");
pa.items.grenade = 1;
pb.hp = 100;
var hpG = pb.hp;
A2.send({ t: "nade", o: [pa.x, pa.y + 1.4, pa.z], d: [1, 0.3, 0], sp: 20, n: 7 });
ok((await B.wait("nade")).p === 1, "granada aparece para o outro");
A2.send({ t: "boom", n: 7, p: [pb.x + 6, pb.y + 0.2, pb.z] });
await sleep(100);
ok(pb.hp === hpG, "explos\xE3o antes da hora \xE9 recusada");
await sleep(2200);
B.clear();
A2.send({ t: "boom", n: 7, p: [pb.x + 6, pb.y + 0.2, pb.z] });
ok((await B.wait("hp", (m) => m.src === 1)).hp < hpG, "granada causa dano");
console.log("queda de conex\xE3o");
B.close();
await sleep(150);
ok(pb.conn === null && pb.alive, "personagem continua na partida");
var B2 = await client(port);
r = await B2.req("login", { u: "bruno", p: "segredo1" });
var back = await B2.wait("start");
ok(back.rejoin && back.you === 2 && Math.abs(back.hp - pb.hp) < 0.2 && back.players.length === 2, "volta para a mesma partida com a mesma vida");
console.log("vit\xF3ria e estat\xEDsticas");
A2.clear();
B2.clear();
for (let i = 0; i < 20 && pb.alive; i++) {
  await sleep(330);
  if (pa.weapons[0].mag < 3) pa.weapons[0].mag = 30;
  shoot(A2, pa, pb);
}
ok(!pb.alive, "elimina\xE7\xE3o");
var die = await A2.wait("die");
ok(die.v === 2 && die.k === 1 && die.alive === 1, "aviso de abate para todos");
var eb = await B2.wait("end");
var ea = await A2.wait("end");
ok(ea.win && ea.place === 1 && ea.kills === 1 && !eb.win && eb.place === 2, "vencedor e coloca\xE7\xE3o");
ok(await B2.wait("loot+") && true, "eliminado deixa os itens no ch\xE3o");
var prof = await A2.wait("profile");
ok(prof.stats.matches === 1 && prof.stats.wins === 1 && prof.stats.kills === 1 && prof.xp === ea.xp, "estat\xEDsticas gravadas na conta");
await sleep(300);
ok(srv.lobby.games.size === 0 && (await A2.wait("room", (m) => m.room && !m.room.playing)).room.players.length === 2, "sala privada volta ao lobby");
console.log("partida r\xE1pida em duplas");
var D = await client(port);
var E = await client(port);
var F2 = await client(port);
for (const [c, n] of [[D, "duda"], [E, "edu"], [F2, "fabi"]]) assert.equal((await c.req("register", { u: n, p: "abcdef" })).t, "ok");
await A2.req("leave");
await B2.req("leave");
var quickies = [A2, B2, D, E];
for (const c of quickies) {
  c.clear();
  await c.req("quick", { mode: "duo" });
}
ok((await A2.wait("cd", () => true, 3e3)).s >= 0, "contagem regressiva aparece");
for (const c of quickies) await c.wait("prepare", () => true, 5e3);
for (const c of quickies) c.send({ t: "ready" });
var starts = [];
for (const c of quickies) starts.push(await c.wait("start"));
ok(starts[0].players.map((p) => p.team).join() === "0,0,1,1", "duplas formadas");
var G2 = [...srv.lobby.games][0];
var P = G2.players;
P.forEach((p, i) => place(p, spot.x + i * 3, spot.z));
P[0].weapons[0] = { id: "aurora", mag: 30, att: {} };
shoot(A2, P[0], P[1]);
await sleep(100);
ok(P[1].hp === 100, "sem fogo amigo");
A2.send({ t: "chat", text: "time", team: true });
ok((await B2.wait("chat")).team === true, "chat do time");
await sleep(80);
ok(!D.inbox.some((m) => m.t === "chat"), "o outro time n\xE3o l\xEA");
TIMES.lost = 600;
D.close();
E.close();
var win = await A2.wait("end", () => true, 6e3);
ok(win.win && (await B2.wait("end")).win, "quem some perde; a dupla que ficou vence");
await sleep(300);
ok(srv.lobby.games.size === 0 && !srv.lobby.rooms.size || [...srv.lobby.rooms.values()].every((q) => q.priv), "sala r\xE1pida \xE9 fechada");
console.log("zona");
TIMES.zoneStart = 0.2;
TIMES.lost = 45e3;
A2.clear();
B2.clear();
await A2.req("create", { mode: "solo" });
var code = (await A2.wait("room", (m) => m.room)).room.code;
await B2.req("join", { code });
await A2.req("start");
A2.send({ t: "ready" });
B2.send({ t: "ready" });
await A2.wait("start");
var z = await A2.wait("zone", (m) => m.st === "wait");
ok(z.ph === 0 && z.to.r < z.cur.r, "zona anunciada");
var G3 = [...srv.lobby.games][0];
place(G3.byPid(1), 1200, 0);
place(G3.byPid(2), G3.zone.cur.x, G3.zone.cur.z);
G3.zone.cur.r = 500;
G3.zone.dmg = 30;
ok((await A2.wait("hp", (m) => m.z === 1)).hp < 100, "fora da zona perde vida");
A2.send({ t: "quit" });
ok((await B2.wait("end")).win, "desist\xEAncia d\xE1 a vit\xF3ria ao outro");
console.log("rein\xEDcio do servidor");
await srv.close();
srv = await startServer({ env, port: 0, quiet: true });
var Z = await client(srv.port);
r = await Z.req("resume", { token: tokA2 });
ok(r.t === "ok" && r.profile.stats.matches >= 1, "conta, sess\xE3o e estat\xEDsticas continuam depois de reiniciar");
await srv.close();
console.log(`
${passed} verifica\xE7\xF5es OK`);
fs3.rmSync(dir, { recursive: true, force: true });
process.exit(0);
