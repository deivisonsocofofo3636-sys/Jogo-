// src/index.js
import http from "node:http";
import fs3 from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { WebSocketServer } from "ws";

// src/db.js
import fs from "node:fs";
async function openStore(env = process.env) {
  if (env.DATABASE_URL) return pgStore(env.DATABASE_URL);
  if (env.RENDER) throw new Error("Falta a variável DATABASE_URL (banco Neon). Sem ela as contas seriam apagadas a cada reinício.");
  return fileStore(env.DATA_FILE || "./data.json");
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
      const r = await one("SELECT data FROM uz_users WHERE lname=$1", [l]);
      return r ? r.data : null;
    },
    async userById(id) {
      const r = await one("SELECT data FROM uz_users WHERE id=$1", [id]);
      return r ? r.data : null;
    },
    async insertUser(u) {
      const r = await pool.query("INSERT INTO uz_users (id, lname, data) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [u.id, u.lname, u]);
      return r.rowCount === 1;
    },
    async saveUser(u) {
      await pool.query("UPDATE uz_users SET data=$2 WHERE id=$1", [u.id, u]);
    },
    async putSession(hash, uid, exp) {
      await pool.query("INSERT INTO uz_sessions (hash, uid, exp) VALUES ($1,$2,$3)", [hash, uid, exp]);
    },
    async session(hash) {
      const r = await one("SELECT uid, exp FROM uz_sessions WHERE hash=$1", [hash]);
      return r ? { uid: r.uid, exp: Number(r.exp) } : null;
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
function fileStore(path2) {
  let db = { users: {}, sessions: {} };
  try {
    db = JSON.parse(fs.readFileSync(path2, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const flush = () => {
    fs.writeFileSync(path2 + ".tmp", JSON.stringify(db));
    fs.renameSync(path2 + ".tmp", path2);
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
  if (!/^[A-Za-z0-9_]{3,14}$/.test(u)) fail("Usuário: 3 a 14 letras, números ou _ (sem espaços nem acentos).");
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
      if (!u) fail("Conta não encontrada.");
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
    if (await this.store.userByName(lname)) fail("Esse nome de usuário já existe.");
    const rec = randomCode(12);
    const u = { id: "", name, lname, pass: await hashSecret(pass), rec: await hashSecret(rec), photo: "", xp: 0, stats: emptyStats(), cloud: "", cloudAt: 0, created: Date.now() };
    let ok = false;
    for (let i = 0; i < 5 && !ok; i++) {
      u.id = "UZ" + String(crypto.randomInt(1e8)).padStart(8, "0");
      ok = await this.store.insertUser(u);
    }
    if (!ok) fail("Não deu para criar a conta. Tente outro nome.");
    return { user: u, token: await this.session(u), recovery: rec.match(/.{4}/g).join("-") };
  }
  async login(m, ip) {
    const lname = str(m.u).trim().toLowerCase();
    this.limit("ip:" + ip, 30);
    this.limit("log:" + lname + ":" + ip, 8);
    const u = lname && await this.store.userByName(lname);
    if (!u || !await checkSecret(str(m.p), u.pass)) fail("Usuário ou senha incorretos.");
    this.tries.delete("log:" + lname + ":" + ip);
    return { user: u, token: await this.session(u) };
  }
  async resume(token) {
    const s = token && await this.store.session(sha(str(token)));
    if (!s || s.exp < Date.now()) fail("Sua sessão acabou. Entre de novo.");
    const u = await this.store.userById(s.uid);
    if (!u) fail("Conta não encontrada.");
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
    if (!u || !await checkSecret(normRec(m.code), u.rec)) fail("Usuário ou código de recuperação incorretos.");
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
    if (data && (data.length > MAX_PHOTO || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(data))) fail("Foto inválida ou grande demais.");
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
      fail("Progresso inválido.");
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
  async record(id, r) {
    return this.update(id, (u) => {
      const s = u.stats = { ...emptyStats(), ...u.stats };
      s.matches++;
      s.kills += r.kills;
      s.dmg += Math.round(r.dmg);
      if (r.win) s.wins++;
      if (r.place <= 3) s.top3++;
      u.xp = (u.xp || 0) + r.xp;
    });
  }
};

// ../src/net/shared.js
var PROTO = 2;
var MAX_PLAYERS = 50;
var ONLINE_MODES = { solo: { id: "solo", name: "Solo", team: 1 }, duo: { id: "duo", name: "Duplas", team: 2 }, squad: { id: "squad", name: "Esquadrão", team: 4 } };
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

// ../src/config.js
var MAP = { size: 2048, half: 1024, seg: 256, coast: 850, playR: 960 };
var WEAPONS = {
  viper: { name: "Víbora P9", type: "Pistola", ammo: "light", dmg: 20, rof: 0.26, mag: 12, reload: 1.3, spread: 0.01, range: 110, auto: false, pellets: 1, rarity: 0, snd: "pistol", zoom: 1.35, rank: 1 },
  zumbido: { name: "Zumbido SX", type: "Submetralhadora", ammo: "light", dmg: 13, rof: 0.07, mag: 30, reload: 1.8, spread: 0.028, range: 80, auto: true, pellets: 1, rarity: 0, snd: "smg", zoom: 1.35, rank: 2 },
  aurora: { name: "Aurora AR-7", type: "Fuzil de assalto", ammo: "medium", dmg: 21, rof: 0.1, mag: 30, reload: 2.1, spread: 0.016, range: 180, auto: true, pellets: 1, rarity: 1, snd: "rifle", zoom: 1.6, rank: 4 },
  trovao: { name: "Trovão 12", type: "Escopeta", ammo: "shell", dmg: 11, rof: 0.8, mag: 6, reload: 2.4, spread: 0.075, range: 42, auto: false, pellets: 8, rarity: 1, snd: "shotgun", zoom: 1.3, rank: 3 },
  pioneiro: { name: "Pioneiro R-44", type: "Revólver", ammo: "heavy", dmg: 46, rof: 0.55, mag: 6, reload: 2.2, spread: 8e-3, range: 130, auto: false, pellets: 1, rarity: 1, snd: "revolver", zoom: 1.35, rank: 3 },
  corvo: { name: "Corvo DM-9", type: "Fuzil de precisão", ammo: "medium", dmg: 38, rof: 0.38, mag: 10, reload: 2.3, spread: 5e-3, range: 300, auto: false, pellets: 1, rarity: 1, snd: "dmr", zoom: 2.4, rank: 4 },
  ceifador: { name: "Ceifador LMG", type: "Metralhadora", ammo: "medium", dmg: 19, rof: 0.09, mag: 60, reload: 4.4, spread: 0.032, range: 170, auto: true, pellets: 1, rarity: 2, snd: "lmg", zoom: 1.4, rank: 4.5 },
  falcao: { name: "Falcão S-50", type: "Sniper", ammo: "heavy", dmg: 82, rof: 1.4, mag: 5, reload: 3, spread: 2e-3, range: 450, auto: false, pellets: 1, rarity: 2, snd: "sniper", zoom: 3.4, rank: 5 }
};
var AMMO = {
  light: { name: "Munição leve", pack: 30, max: 180, color: "#f2c230" },
  medium: { name: "Munição média", pack: 30, max: 150, color: "#e8903a" },
  shell: { name: "Cartuchos", pack: 8, max: 40, color: "#d9534f" },
  heavy: { name: "Munição pesada", pack: 5, max: 30, color: "#9a7bd9" }
};
var ARMOR = {
  vest: [null, { name: "Colete Nv.1", abs: 0.3, dur: 50 }, { name: "Colete Nv.2", abs: 0.45, dur: 80 }, { name: "Colete Nv.3", abs: 0.6, dur: 110 }],
  helmet: [null, { name: "Capacete Nv.1", red: 0.15 }, { name: "Capacete Nv.2", red: 0.3 }, { name: "Capacete Nv.3", red: 0.45 }]
};
var CONSUMABLES = {
  bandage: { name: "Bandagem", time: 2.2, heal: 15, cap: 75, max: 8, color: "#e8e8e8" },
  medkit: { name: "Kit médico", time: 4.5, heal: 100, cap: 100, max: 3, color: "#e0463c" },
  energy: { name: "Energético", time: 1.8, heal: 0, cap: 100, max: 4, color: "#2de2c4" },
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
  { name: "Corrida Tática", desc: "+7% de velocidade ao andar e correr", spd: 1.07 },
  { name: "Passo Sombrio", desc: "Tiros e passos 40% mais silenciosos para os inimigos", quiet: 0.6 },
  { name: "Pele de Ferro", desc: "Recebe 10% menos dano", armor: 0.9 },
  { name: "Mãos Rápidas", desc: "Recarrega 20% mais rápido", reload: 0.8 },
  { name: "Regeneração", desc: "Recupera vida sozinho após 6 s sem levar dano", regen: 0.5 },
  { name: "Primeiros Socorros", desc: "Usa bandagem e kit médico 25% mais rápido", heal: 0.75 },
  { name: "Mão Firme", desc: "Tiros 15% mais precisos (menos espalhamento)", spread: 0.85 },
  { name: "Faro de Saque", desc: "Abre baús, cofres e suprimentos 40% mais rápido", loot: 0.6 }
];
var ATTACH = {
  silencer: { name: "Silenciador", color: "#9aa3b0", desc: "Tiro 70% mais silencioso, sem clarão. -8% de dano.", ok: (d) => !["shotgun", "sniper", "revolver"].includes(d.snd) },
  sight: { name: "Mira holográfica", color: "#3fe0ff", desc: "Mira em 2× e 22% menos espalhamento.", ok: (d) => d.snd !== "sniper" },
  mag: { name: "Carregador ampliado", color: "#f2c230", desc: "+50% de capacidade do carregador.", ok: (d) => d.snd !== "revolver" }
};
var ICE = { w: 2.8, h: 2.3, t: 0.3, hp: 650, life: 28, grow: 0.32, reach: 2.3, max: 3, cd: 0.9 };
var NADE = { G: 17, FUSE: 2.5, RADIUS: 11, MAXDMG: 135 };

// ../src/lootroll.js
var WLIST = { 0: ["viper", "zumbido", "pioneiro"], 1: ["aurora", "trovao", "corvo"], 2: ["falcao", "ceifador"] };
function rollItem(r, tier) {
  const x = r();
  if (x < 0.28) {
    const y = r() * (1 + tier), rar = y > 1.55 + (1 - tier) * 0.4 ? 2 : y > 0.85 ? 1 : 0, list = WLIST[rar];
    return { kind: "weapon", id: list[Math.floor(r() * list.length)] };
  }
  if (x < 0.52) {
    const t2 = r(), type = t2 < 0.34 ? "light" : t2 < 0.64 ? "medium" : t2 < 0.86 ? "shell" : "heavy";
    return { kind: "ammo", type, n: AMMO[type].pack };
  }
  if (x < 0.61) {
    const l = r() < 0.6 - tier * 0.2 ? 1 : r() < 0.7 ? 2 : 3;
    return { kind: "vest", lvl: l };
  }
  if (x < 0.69) {
    const l = r() < 0.6 - tier * 0.2 ? 1 : r() < 0.7 ? 2 : 3;
    return { kind: "helmet", lvl: l };
  }
  if (x < 0.77) return { kind: "att", id: ["silencer", "sight", "mag"][Math.floor(r() * 3)] };
  const t = r();
  if (t < 0.4) return { kind: "cons", id: "bandage", n: 3 };
  if (t < 0.54) return { kind: "cons", id: "medkit", n: 1 };
  if (t < 0.7) return { kind: "cons", id: "grenade", n: 2 };
  if (t < 0.84) return { kind: "cons", id: "ice", n: 1 + (r() < 0.35 ? 1 : 0) };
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
function rayCyl(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1) {
  const px = ox - cx, pz = oz - cz, a = dx * dx + dz * dz;
  if (a < 1e-9) return Infinity;
  const b = px * dx + pz * dz, c = px * px + pz * pz - r * r, disc = b * b - a * c;
  if (disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0) return Infinity;
  const y = oy + dy * t;
  return y < y0 || y > y1 ? Infinity : t;
}

// ../src/war/layout.js
var WAR = { DECK: 14, CDECK: 18, FLOOR: -40, TIME: 300, LIMIT: 640, SEA_R: 3e3 };
var PLATFORM = { x0: -270, x1: 270, z0: -150, z1: 150 };
var CARRIER = { x0: -160, x1: 170, z0: 205, z1: 268 };
var BRIDGES = [-80, 80].map((x) => ({ x, hw: 7, z0: PLATFORM.z1, z1: CARRIER.z0 }));
var ISLAND = { x0: 30, x1: 74, z0: 250, z1: 266, h: 20 };
var HANGARS = [-205, -135, 135, 205].map((x) => ({ x, z0: 62, z1: 108, hw: 26, h: 13 }));
var TOWERS = [{ x: -62, z: 92, h: 40 }, { x: 62, z: 92, h: 40 }];
var HQ = { x: 0, z: 114, hw: 20, hd: 13, h: 10 };
var BLOCKS = [
  [-100, 24, 12, 5, 5, 0],
  [-97, 30, 12, 5, 5, 1],
  [-100, 24, 12, 5, 10, 2],
  [102, 22, 12, 5, 5, 3],
  [106, -12, 5, 12, 5, 0],
  [-152, -14, 5, 12, 5, 1],
  [152, -14, 12, 5, 5, 2],
  [-44, -44, 12, 5, 5, 3],
  [46, -48, 12, 5, 5, 1],
  [0, 48, 12, 5, 5, 0],
  [-232, 28, 5, 12, 5, 2],
  [232, 32, 5, 12, 5, 3],
  [-172, 128, 12, 5, 5, 0],
  [176, 130, 12, 5, 5, 1],
  [-52, -12, 5, 5, 3, 4],
  [58, 6, 5, 5, 3, 4],
  [-124, -48, 5, 5, 3, 4],
  [128, 44, 5, 5, 3, 4]
];
var TURRETS = [[-250, -136], [250, -136], [-252, 42], [252, 44], [-142, 253], [150, 222]].map(([x, z]) => ({ x, z }));
var JETS = [{ x: -222, z: -112 }, { x: -222, z: -88 }, { x: -118, z: 232 }, { x: -52, z: 232 }].map((j) => ({ ...j, yaw: -Math.PI / 2 }));
var JEEPS = [{ x: -30, z: -30, yaw: 0 }, { x: 30, z: -30, yaw: 0 }, { x: -186, z: 22, yaw: -Math.PI / 2 }, { x: 186, z: 22, yaw: Math.PI / 2 }];
var DRAGON_START = { x: 0, z: -380, yaw: Math.PI };
var M = 2.5;
function surfaceAt(x, z) {
  const P = PLATFORM, C = CARRIER;
  if (x >= P.x0 - M && x <= P.x1 + M && z >= P.z0 - M && z <= P.z1 + M) return WAR.DECK;
  if (x >= C.x0 - M && x <= C.x1 + M && z >= C.z0 - M && z <= C.z1 + M) return WAR.CDECK;
  for (const b of BRIDGES) if (Math.abs(x - b.x) <= b.hw + M && z > b.z0 && z < b.z1) return WAR.DECK + (z - b.z0) / (b.z1 - b.z0) * (WAR.CDECK - WAR.DECK);
  return WAR.FLOOR;
}
var arenaTerrain = { getHeight: surfaceAt, slope: () => 0 };
function arenaBoxes() {
  const out = [], P = PLATFORM, C = CARRIER, D = WAR.DECK, CD = WAR.CDECK, t = 0.4;
  const add = (x0, z0, x1, z1, y0, y1) => out.push([x0, z0, x1, z1, y0, y1]);
  const gaps = (z, x0, x1, y) => {
    let a = x0;
    for (const b of BRIDGES) {
      add(a, z - t / 2, b.x - b.hw, z + t / 2, y, y + 1.15);
      a = b.x + b.hw;
    }
    add(a, z - t / 2, x1, z + t / 2, y, y + 1.15);
  };
  add(P.x0, P.z0 - t / 2, P.x1, P.z0 + t / 2, D, D + 1.15);
  gaps(P.z1, P.x0, P.x1, D);
  add(P.x0 - t / 2, P.z0, P.x0 + t / 2, P.z1, D, D + 1.15);
  add(P.x1 - t / 2, P.z0, P.x1 + t / 2, P.z1, D, D + 1.15);
  gaps(C.z0, C.x0, C.x1, CD);
  add(C.x0, C.z1 - t / 2, C.x1, C.z1 + t / 2, CD, CD + 1.15);
  add(C.x0 - t / 2, C.z0, C.x0 + t / 2, C.z1, CD, CD + 1.15);
  add(C.x1 - t / 2, C.z0, C.x1 + t / 2, C.z1, CD, CD + 1.15);
  for (const b of BRIDGES) for (const s of [-1, 1]) add(b.x + s * b.hw - t / 2, b.z0, b.x + s * b.hw + t / 2, b.z1, D, CD + 1.15);
  for (const h of HANGARS) {
    add(h.x - h.hw, h.z1 - 1, h.x + h.hw, h.z1, D, D + h.h);
    add(h.x - h.hw, h.z0, h.x - h.hw + 1, h.z1, D, D + h.h);
    add(h.x + h.hw - 1, h.z0, h.x + h.hw, h.z1, D, D + h.h);
  }
  for (const w of TOWERS) add(w.x - 4.5, w.z - 4.5, w.x + 4.5, w.z + 4.5, D, D + w.h + 8);
  add(HQ.x - HQ.hw, HQ.z - HQ.hd, HQ.x + HQ.hw, HQ.z + HQ.hd, D, D + HQ.h);
  for (const [x, z, w, d, h] of BLOCKS) add(x - w / 2, z - d / 2, x + w / 2, z + d / 2, D, D + h);
  add(ISLAND.x0, ISLAND.z0, ISLAND.x1, ISLAND.z1, CD, CD + ISLAND.h);
  return out;
}
function spawnPoints() {
  const out = [];
  for (const z of [4, -16, 24]) for (let i = 0; i < 16; i++) out.push({ x: -90 + i * 12, z, yaw: 0 });
  for (let i = 0; i < 6; i++) out.push({ x: -30 + i * 12, z: 222, yaw: 0 });
  return out;
}
var bossMax = (n) => 14e3 + 2200 * n;
var ARMOR_K = 0.35;
var DMG = { turret: 34, jet: 26, missile: 450 };
var DRAGON_K = 0.3;
var AREA_K = { tail: 0.48, roar: 0.55, land: 0.6 };
var JET_HP = 160;
var TURRET_HP = 220;
var JET_BACK = 20;
var TURRET_BACK = 25;
var STORM = { cd: 14, strikes: 9, spread: 55, radius: 16, delay: 1.5, dmg: 45 };
var WAVE = { cd: 24, delay: 1.3, speed: 110, half: 85, range: 760, dmg: 35, push: 22 };
var SPOT = { x: -717, z: 391, radius: 70, chance: 1e-3 };
var ATK = {
  cd: { bite: 2, tail: 5, roar: 12 },
  dur: { bite: 1.5, tail: 1.8, roar: 2.5, jump: 0.9, land: 1.1 },
  bite: { at: 0.62, ahead: 170, r: 68, dmg: 160 },
  tail: { at: 0.95, r: 360, dmg: 90, knock: 45 },
  roar: { at: 0.7, r: 470, dmg: 30, knock: 55 },
  land: { r: 170, dmg: 85, knock: 40 },
  step: { every: 0.65, r: 55, dmg: 45 },
  breath: { every: 0.15, dmg: 12, max: 5, range: 900 }
};
var CINE = { transform: 11.4, freeze: 3.1, intro: 10.5, end: 4.5 };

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
  _dynResolve(p, r, y, hgt) {
    for (const c of this.dyn) {
      if (Math.abs(p.x - c.x) > c.rad + r || Math.abs(p.z - c.z) > c.rad + r || y + hgt <= c.y0 || y >= c.y1) continue;
      const dx = p.x - c.x, dz = p.z - c.z, u = dx * c.cs - dz * c.sn, v = -dx * c.sn - dz * c.cs;
      const cu = Math.max(-c.hw, Math.min(u, c.hw)), cv = Math.max(-c.ht, Math.min(v, c.ht)), du = u - cu, dv = v - cv, d2 = du * du + dv * dv;
      if (d2 >= r * r) continue;
      let nu, nv;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        nu = cu + du / d * r;
        nv = cv + dv / d * r;
      } else if (c.ht - Math.abs(v) < c.hw - Math.abs(u)) {
        nu = u;
        nv = (v < 0 ? -1 : 1) * (c.ht + r);
      } else {
        nu = (u < 0 ? -1 : 1) * (c.hw + r);
        nv = v;
      }
      p.x = c.x + nu * c.cs - nv * c.sn;
      p.z = c.z - nu * c.sn - nv * c.cs;
    }
  }
  _dynBlocked(x, z, r, y, hgt) {
    for (const c of this.dyn) {
      if (Math.abs(x - c.x) > c.rad + r || Math.abs(z - c.z) > c.rad + r || y + hgt <= c.y0 || y >= c.y1) continue;
      const dx = x - c.x, dz = z - c.z, u = dx * c.cs - dz * c.sn, v = -dx * c.sn - dz * c.cs;
      const du = u - Math.max(-c.hw, Math.min(u, c.hw)), dv = v - Math.max(-c.ht, Math.min(v, c.ht));
      if (du * du + dv * dv < r * r) return true;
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
  cellOf(x, z) {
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
  addCircle(x, z, r, y0, y1) {
    return this._add({ t: 0, x, z, r, y0, y1 }, x - r, z - r, x + r, z + r);
  }
  addBox(x0, z0, x1, z1, y0, y1, tag) {
    return this._add({ t: 1, x0, z0, x1, z1, y0, y1, tag }, x0, z0, x1, z1);
  }
  // Empurra o círculo (x,z,r) para fora dos colisores; y = altura dos pés, hgt = altura do corpo.
  resolve(p, r, y, hgt) {
    if (this.dyn.length) this._dynResolve(p, r, y, hgt);
    for (let pass = 0; pass < 2; pass++) {
      const i0 = this.cellOf(p.x - r), i1 = this.cellOf(p.x + r), j0 = this.cellOf(p.z - r), j1 = this.cellOf(p.z + r);
      let hit = false;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const arr = this.cells[j * GW + i];
        if (!arr) continue;
        for (const c of arr) {
          if (c.off || y + hgt <= c.y0 || y >= c.y1) continue;
          if (c.t === 0) {
            const dx = p.x - c.x, dz = p.z - c.z, d2 = dx * dx + dz * dz, rr = r + c.r;
            if (d2 < rr * rr) {
              const d = Math.sqrt(d2) || 1e-3;
              p.x = c.x + dx / d * rr;
              p.z = c.z + dz / d * rr;
              hit = true;
            }
          } else {
            const cx = Math.max(c.x0, Math.min(p.x, c.x1)), cz = Math.max(c.z0, Math.min(p.z, c.z1)), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
            if (d2 < r * r) {
              hit = true;
              if (d2 > 1e-8) {
                const d = Math.sqrt(d2);
                p.x = cx + dx / d * r;
                p.z = cz + dz / d * r;
              } else {
                const l = p.x - c.x0, rt = c.x1 - p.x, tp = p.z - c.z0, bt = c.z1 - p.z, m = Math.min(l, rt, tp, bt);
                if (m === l) p.x = c.x0 - r;
                else if (m === rt) p.x = c.x1 + r;
                else if (m === tp) p.z = c.z0 - r;
                else p.z = c.z1 + r;
              }
            }
          }
        }
      }
      if (!hit) break;
    }
  }
  blocked(x, z, r, y, hgt) {
    if (this.dyn.length && this._dynBlocked(x, z, r, y, hgt)) return true;
    const i0 = this.cellOf(x - r), i1 = this.cellOf(x + r), j0 = this.cellOf(z - r), j1 = this.cellOf(z + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const arr = this.cells[j * GW + i];
      if (!arr) continue;
      for (const c of arr) {
        if (c.off || y + hgt <= c.y0 || y >= c.y1) continue;
        if (c.t === 0) {
          const dx = x - c.x, dz = z - c.z;
          if (dx * dx + dz * dz < (r + c.r) * (r + c.r)) return true;
        } else {
          const cx = Math.max(c.x0, Math.min(x, c.x1)), cz = Math.max(c.z0, Math.min(z, c.z1));
          if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true;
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
var arena = null;
function arenaColliders() {
  if (!arena) {
    arena = new Colliders(arenaTerrain);
    for (const b of arenaBoxes()) arena.addBox(b[0], b[1], b[2], b[3], b[4], b[5]);
  }
  return ownColliders(arena);
}
function ownColliders(base) {
  const c = Object.create(base);
  c.dyn = [];
  c.hitDyn = null;
  Object.defineProperty(c, "stamp", { get: () => base.stamp, set: (v) => {
    base.stamp = v;
  } });
  return c;
}
function loadWorld(path2) {
  const d = JSON.parse(fs2.readFileSync(path2, "utf8"));
  const i162 = (b) => {
    const u = Buffer.from(b, "base64");
    return new Int16Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength));
  };
  const H = i162(d.h), B = i162(d.boxes), N = d.n, half = d.size / 2, cell = d.size / N, W = N + 1;
  const terrain = {
    getHeight(x, z) {
      const gx = (x + half) / cell, gz = (z + half) / cell;
      if (gx < 0 || gz < 0 || gx >= N || gz >= N) return -9;
      const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j;
      const h00 = H[j * W + i] / 100, h10 = H[j * W + i + 1] / 100, h01 = H[(j + 1) * W + i] / 100, h11 = H[(j + 1) * W + i + 1] / 100;
      return fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
    }
  };
  const boxes = [];
  for (let i = 0; i < B.length; i += 6) boxes.push([B[i] / 20, B[i + 1] / 20, B[i + 2] / 20, B[i + 3] / 20, B[i + 4] / 20, B[i + 5] / 20]);
  const loot = d.loot.map(([x, z, bld, tier]) => ({ x, z, bld, tier }));
  const base = new Colliders(terrain);
  for (const b of boxes) base.addBox(b[0], b[1], b[2], b[3], b[4], b[5]);
  const colliders = () => ownColliders(base);
  return { terrain, colliders, loot, height: (x, z) => terrain.getHeight(x, z) };
}

// src/dragonwar.js
var GROUND = 3;
var CHUTE = 2;
var MOUNT = 5;
var DRAGON_TEAM = 99;
var HEAVY = ["Torreta antiaérea", "Canhão do caça", "Míssil"];
var VMAX = { turret: 12, jet: 150, jeep: 45, dragon: 190, foot: 25, chute: 45 };
var fin = Number.isFinite;
var vec = (a) => Array.isArray(a) && a.length === 3 && a.every(fin);
var r1 = (v) => Math.round(v * 10) / 10;
var DragonWar = class {
  constructor(game, dragon) {
    this.g = game;
    this.dragon = dragon;
    this.phase = "transform";
    this.t = 0;
    this.elapsed = 0;
    this.order = [];
    this.boss = { hp: 1, max: 1 };
    this.sentHp = 1;
    this.cd = { bite: 0, tail: 0, roar: 2, storm: 0, wave: 0 };
    this.act = null;
    this.hits = [];
    this.pending = [];
    this.wave = null;
    this.aim = null;
    this.heat = ATK.breath.max;
    this.breathT = 0;
    this.stepT = 0;
    this.regenT = 0;
    this.result = null;
    this.col = null;
    this.dead = [];
    const mk = (kind, x, z, max, back) => ({ kind, x, z, hx: x, hz: z, hp: max, max, back, user: null, down: 0, bump: 0 });
    this.mounts = [...TURRETS.map((t) => mk("turret", t.x, t.z, TURRET_HP, TURRET_BACK)), ...JETS.map((j) => mk("jet", j.x, j.z, JET_HP, JET_BACK)), ...JEEPS.map((j) => mk("jeep", j.x, j.z, 1, 0))];
    dragon.ward = false;
    game.cast({ t: "war", ph: "transform", dragon: dragon.pid });
  }
  height(x, z) {
    return this.col ? surfaceAt(x, z) : this.g.world.height(x, z);
  }
  get busy() {
    return this.phase !== "fight";
  }
  fighters() {
    return this.g.players.filter((p) => p.alive && p !== this.dragon);
  }
  // ---------- roteiro ----------
  toOcean() {
    const g = this.g, pts = spawnPoints();
    this.phase = "intro";
    this.t = 0;
    this.col = arenaColliders();
    g.col = this.col;
    g.walls.clear();
    g.nades.clear();
    g.loot.clear();
    this.order = this.fighters().map((p) => p.pid);
    this.boss.max = this.boss.hp = this.sentHp = bossMax(this.order.length);
    const d = this.dragon;
    d.team = DRAGON_TEAM;
    d.st = GROUND;
    d.x = DRAGON_START.x;
    d.y = -5;
    d.z = DRAGON_START.z;
    d.yaw = DRAGON_START.yaw;
    d.fl = 0;
    d.spd = 0;
    d.hp = 100;
    d.use = d.reload = null;
    d.mount = null;
    d.moved = Date.now();
    d.budget = 10;
    this.order.forEach((pid, i) => {
      const p = g.byPid(pid), s = pts[i % pts.length];
      p.team = 0;
      p.st = GROUND;
      p.x = s.x;
      p.y = surfaceAt(s.x, s.z);
      p.z = s.z;
      p.yaw = s.yaw;
      p.pitch = 0;
      p.fl = 0;
      p.spd = 0;
      p.mount = null;
      p.safeT = 0;
      p.moved = Date.now();
      p.budget = 10;
      p.weapons = [{ id: "ceifador", mag: WEAPONS.ceifador.mag, att: {} }, { id: "aurora", mag: WEAPONS.aurora.mag, att: {} }];
      p.cur = 0;
      p.reload = p.use = null;
      p.nextShot = 0;
      for (const k in p.ammo) p.ammo[k] = 999;
      p.items.medkit = 2;
      p.items.bandage = 5;
      p.items.energy = 2;
      p.items.grenade = 2;
      p.items.ice = 2;
      p.hp = 100;
      p.vest = 2;
      p.vestDur = 150;
      p.helmet = 2;
      p.lastHit = null;
      p.lastHitT = -99;
    });
    g.cast({ t: "war", ph: "intro", dragon: d.pid, order: this.order, max: this.boss.max });
    for (const p of this.fighters()) {
      g.sendInv(p);
      g.send(p, { t: "hp", hp: 100, v: p.vest, vd: p.vestDur, d: 0, src: null, z: 0 });
    }
  }
  fight() {
    this.phase = "fight";
    this.t = 0;
    this.elapsed = 0;
    this.g.cast({ t: "war", ph: "fight", left: WAR.TIME });
    this.check();
  }
  check() {
    if (this.phase === "end") return;
    const alive = this.fighters().length;
    if (!this.dragon.alive || this.boss.hp <= 0) return this.finishWar(false, "hp");
    if (this.phase !== "fight") {
      if (!alive) this.finishWar(true, "wipe");
      return;
    }
    if (!alive) return this.finishWar(true, "wipe");
    if (this.elapsed >= WAR.TIME) this.finishWar(this.boss.hp / this.boss.max >= alive / Math.max(1, this.order.length), "time");
  }
  finishWar(dragonWon, why) {
    this.phase = "end";
    this.t = 0;
    this.result = { dragonWon, why };
    this.pending.length = 0;
    this.hits.length = 0;
    this.wave = null;
    this.g.cast({ t: "war", ph: "end", won: dragonWon, why });
  }
  // fim: o dragão de um lado, todos os outros do outro
  settle() {
    const g = this.g, won = this.result.dragonWon;
    for (const p of g.players) if (!p.ended) g.finish(p, (p === this.dragon ? won : !won) ? 1 : 2, 2);
    g.over = true;
  }
  // ---------- movimento ----------
  move(p, m) {
    if (this.phase !== "fight" || !vec(m.p)) return;
    const [x, y, z] = m.p, dragon = p === this.dragon, mt = p.mount != null ? this.mounts[p.mount] : null;
    let st = dragon ? GROUND : mt ? MOUNT : m.s === CHUTE || m.s === 1 ? CHUTE : m.s === GROUND ? GROUND : p.st === MOUNT ? GROUND : p.st;
    const vmax = dragon ? VMAX.dragon : mt ? VMAX[mt.kind] : p.st === CHUTE ? VMAX.chute : VMAX.foot;
    const now = Date.now(), dt = Math.min(2, Math.max(0, (now - p.moved) / 1e3));
    p.moved = now;
    p.budget = Math.min(p.budget + vmax * dt, vmax * 1.5 + 8);
    const d = Math.hypot(x - p.x, y - p.y, z - p.z);
    if (d > p.budget + 2 || Math.hypot(x, z) > 1e3 || y > 500 || !dragon && y < surfaceAt(x, z) - 3) {
      if (!dragon && !mt) this.g.send(p, { t: "pos", p: [p.x, p.y, p.z], s: p.st });
      return;
    }
    p.budget = Math.max(0, p.budget - d);
    p.x = x;
    p.y = y;
    p.z = z;
    p.st = st;
    if (fin(m.r)) p.yaw = m.r;
    if (fin(m.pt)) p.pitch = clamp(m.pt, -1.5, 1.5);
    p.fl = (m.f | 0) & (F.crouch | F.prone | F.reload | F.slide | F.heal | F.air);
    p.spd = clamp(+m.v || 0, 0, 25);
    if (mt && mt.kind !== "turret") {
      mt.x = x;
      mt.z = z;
    }
    if (!mt && !dragon && (m.c === 0 || m.c === 1) && m.c !== p.cur && p.weapons[m.c]) {
      p.cur = m.c;
      p.reload = null;
    }
  }
  // ---------- torretas, caças e jipes ----------
  mount(p, m) {
    const i = m.i | 0, mt = this.mounts[i];
    const reach = mt && (mt.kind === "jet" ? 12 : mt.kind === "turret" ? 8 : 8);
    if (this.phase !== "fight" || p === this.dragon || !mt || p.mount != null || mt.user != null || mt.down > 0 || p.st !== GROUND || Math.hypot(mt.x - p.x, mt.z - p.z) > reach) return this.g.send(p, { t: "unmounted", p: p.pid, i });
    mt.user = p.pid;
    p.mount = i;
    p.st = MOUNT;
    p.use = p.reload = null;
    p.budget = 12;
    p.moved = Date.now();
    p.misT = 0;
    p.missiles = [];
    this.g.cast({ t: "mounted", p: p.pid, i });
  }
  unmount(p, m) {
    const forced = p.forced && this.g.time - p.forced < 4;
    if (p.mount == null && !forced) return;
    const mt = p.mount != null ? this.mounts[p.mount] : null;
    if (mt) this.release(p, mt.kind === "jet" && p.y > surfaceAt(mt.hx, mt.hz) + 8);
    p.forced = 0;
    if (vec(m.p) && Math.abs(m.p[0]) <= 290 && m.p[2] >= -170 && m.p[2] <= 290 && m.p[1] < p.y + 60 && m.p[1] >= surfaceAt(m.p[0], m.p[2]) - 3) {
      p.x = m.p[0];
      p.y = m.p[1];
      p.z = m.p[2];
    }
    p.st = m.s === CHUTE ? CHUTE : GROUND;
    if (p.st === CHUTE) p.safeT = this.g.time + 1.5;
    p.budget = 12;
    p.moved = Date.now();
  }
  // libera o veículo (flying = caça abandonado no ar: cai e demora para voltar)
  release(p, flying = false) {
    const i = p.mount;
    if (i == null) return;
    const mt = this.mounts[i];
    p.mount = null;
    mt.user = null;
    if (p.st === MOUNT) p.st = GROUND;
    if (mt.kind === "jet") {
      if (flying) {
        mt.hp = 0;
        mt.down = 4 + mt.back;
      }
      mt.x = mt.hx;
      mt.z = mt.hz;
    }
    this.g.cast({ t: "unmounted", p: p.pid, i }, p);
  }
  mountHurt(i, dmg, src) {
    const mt = this.mounts[i];
    if (!mt || mt.kind === "jeep" || mt.hp <= 0) return 0;
    mt.hp -= dmg;
    if (mt.hp > 0) {
      this.g.cast({ t: "mt", i, hp: Math.round(mt.hp) });
      return dmg;
    }
    mt.hp = 0;
    mt.down = mt.back;
    const p = mt.user != null ? this.g.byPid(mt.user) : null;
    this.g.cast({ t: "mt", i, hp: 0 });
    if (p) {
      p.mount = null;
      mt.user = null;
      p.forced = this.g.time;
      p.budget = 12;
      p.moved = Date.now();
      if (mt.kind === "jet") {
        p.st = CHUTE;
        p.x = clamp(p.x, -250, 250);
        p.z = clamp(p.z, -130, 130);
        p.y = Math.max(p.y, WAR.DECK + 45);
      } else p.st = GROUND;
      this.g.hurt(p, 25, src, false, "explosão", true);
    }
    mt.x = mt.hx;
    mt.z = mt.hz;
    return dmg;
  }
  // ---------- dano ----------
  // devolve null quando o dano segue as regras normais do jogo
  hurt(p, dmg, src, weapon) {
    if (this.phase !== "fight") return 0;
    if (p === this.dragon) return this.bossHurt(dmg, src, weapon);
    if (this.g.time < (p.safeT || 0)) return 0;
    if (p.mount != null && this.mounts[p.mount].kind !== "jeep") {
      p.lastHitT = this.g.time;
      return this.mountHurt(p.mount, dmg, src);
    }
    return null;
  }
  bossHurt(dmg, src, weapon) {
    const d = this.dragon;
    if (!d.alive) return 0;
    if (!HEAVY.includes(weapon)) dmg *= ARMOR_K;
    dmg = Math.min(dmg, this.boss.hp);
    this.boss.hp -= dmg;
    d.hp = 100 * this.boss.hp / this.boss.max;
    if (src) {
      d.lastHit = src;
      d.lastHitT = this.g.time;
    }
    if (this.boss.hp <= 0.5) {
      this.boss.hp = 0;
      this.sentHp = 0;
      this.g.cast({ t: "boss", hp: 0 });
      this.g.kill(d, src, weapon);
    }
    return dmg;
  }
  whit(p) {
    const mt = p.mount != null && this.mounts[p.mount];
    if (!mt || mt.kind === "jeep" || this.phase !== "fight") return;
    p.whit = Math.min(4, (p.whit == null ? 4 : p.whit) + (this.g.time - (p.whitAt || 0)) * 12);
    p.whitAt = this.g.time;
    if (p.whit < 1) return;
    p.whit--;
    const d = this.dragon, dx = d.x - p.x, dz = d.z - p.z, flat = Math.hypot(dx, dz);
    if (flat > 960) return;
    if (flat > 90 && Math.abs(Math.atan2(Math.sin(Math.atan2(-dx, -dz) - p.yaw), Math.cos(Math.atan2(-dx, -dz) - p.yaw))) > Math.atan(75 / flat) + 0.45) return;
    const turret = mt.kind === "turret";
    p.dmg += this.bossHurt(turret ? DMG.turret : DMG.jet, p, turret ? HEAVY[0] : HEAVY[1]);
  }
  missile(p, m) {
    const mt = p.mount != null && this.mounts[p.mount];
    if (!mt || mt.kind !== "jet" || this.phase !== "fight" || !vec(m.o) || !vec(m.d) || this.g.time < (p.misT || 0)) return;
    p.misT = this.g.time + 5.5;
    (p.missiles || (p.missiles = [])).push(this.g.time);
    this.g.cast({ t: "mis", p: p.pid, o: m.o, d: m.d }, p);
  }
  missileHit(p) {
    const l = p.missiles;
    if (!l || this.phase !== "fight") return;
    while (l.length && this.g.time - l[0] > 8) l.shift();
    if (l.length) {
      l.shift();
      p.dmg += this.bossHurt(DMG.missile, p, HEAVY[2]);
    }
  }
  // ---------- o dragão ----------
  action(p, m) {
    const a = m.a;
    if (p !== this.dragon || this.phase !== "fight" || !ATK.dur[a]) return;
    if (ATK.cd[a]) {
      if (this.cd[a] > 0.25) return;
      this.cd[a] = ATK.cd[a];
      this.hits.push({ t: ATK[a].at, a });
    } else if (a === "land") this.hits.push({ t: 0, a });
    this.g.cast({ t: "dact", a }, p);
  }
  aimAt(p, m) {
    if (p !== this.dragon || !vec(m.a) || Math.hypot(m.a[0] - p.x, m.a[2] - p.z) > ATK.breath.range) return;
    this.aim = m.a;
    this.g.cast({ t: "daim", a: m.a }, p);
  }
  // golpe do dragão num combatente, com as proteções dele
  strike(q, dmg, name) {
    const g = this.g, before = q.alive, done = g.hurt(q, dmg, this.dragon, false, name);
    if (done <= 0) return 0;
    this.dragon.dmg += done;
    this.sum += done;
    if (before && !q.alive) this.killed = true;
    return done;
  }
  report() {
    if (this.sum > 0) this.g.send(this.dragon, { t: "dhit", d: r1(this.sum), k: this.killed ? 1 : 0 });
    this.sum = 0;
    this.killed = false;
  }
  push(q, dx, dz, dist) {
    if (!q.alive || q.mount != null || q.st !== GROUND) return;
    const l = Math.hypot(dx, dz) || 1, to = { x: q.x + dx / l * dist, z: q.z + dz / l * dist };
    if (surfaceAt(to.x, to.z) <= 0) return;
    this.col.resolve(to, 0.4, surfaceAt(to.x, to.z), 1.8);
    q.x = to.x;
    q.z = to.z;
    q.y = surfaceAt(to.x, to.z);
    q.moved = Date.now();
    q.budget = 8;
    this.g.send(q, { t: "pos", p: [r1(q.x), r1(q.y), r1(q.z)], s: GROUND });
  }
  area(x, z, radius, dmg, name, knock = 0) {
    const d = this.dragon;
    for (const q of this.fighters()) {
      const dist = Math.hypot(q.x - x, q.z - z);
      if (dist >= radius) continue;
      if (q.mount != null ? q.y - d.y > 220 : q.y - surfaceAt(q.x, q.z) > 9) continue;
      this.strike(q, dmg * DRAGON_K * (1 - dist / radius * 0.4), name);
      if (knock) this.push(q, q.x - x, q.z - z, knock * (1 - dist / radius * 0.6));
    }
    for (const w of [...this.g.walls.values()]) if (Math.hypot(w.x - x, w.z - z) < radius * 0.8) this.g.dropWall(w);
  }
  impact(a) {
    const d = this.dragon, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);
    if (a === "bite") this.area(d.x + fx * ATK.bite.ahead, d.z + fz * ATK.bite.ahead, ATK.bite.r, ATK.bite.dmg, "Mordida do dragão");
    else if (a === "tail") this.area(d.x, d.z, ATK.tail.r * AREA_K.tail, ATK.tail.dmg, "Cauda do dragão", ATK.tail.knock);
    else if (a === "roar") this.area(d.x, d.z, ATK.roar.r * AREA_K.roar, ATK.roar.dmg, "Rugido do dragão", ATK.roar.knock);
    else if (a === "land") this.area(d.x, d.z, ATK.land.r * AREA_K.land, ATK.land.dmg, "Pisão do dragão", ATK.land.knock);
  }
  breath(dt) {
    const d = this.dragon, on = !!(d.fl & F.crouch) && this.aim;
    this.heat = on && this.heat > 0 ? this.heat - dt : Math.min(ATK.breath.max, this.heat + dt * 1.4);
    if (!on || this.heat <= 0) {
      this.breathT = 0.2;
      return;
    }
    this.breathT -= dt;
    if (this.breathT > 0) return;
    this.breathT += ATK.breath.every;
    const ox = d.x - Math.sin(d.yaw) * 90, oy = d.y + 150, oz = d.z - Math.cos(d.yaw) * 90, [ax, ay, az] = this.aim;
    let vx = ax - ox, vy = ay - oy, vz = az - oz;
    const len = Math.hypot(vx, vy, vz) || 1;
    vx /= len;
    vy /= len;
    vz /= len;
    for (const q of this.fighters()) {
      const x = q.x - ox, y = q.y + 0.9 - oy, z = q.z - oz, along = x * vx + y * vy + z * vz, side = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along));
      if (along > 0 && along < len + 12 && side < 6 + along * 0.06 || Math.hypot(q.x - ax, q.z - az) < 35 && Math.abs(q.y - ay) < 20) this.strike(q, ATK.breath.dmg * DRAGON_K, "Sopro do dragão");
    }
    for (const w of [...this.g.walls.values()]) if (Math.hypot(w.x - ax, w.z - az) < 6) this.g.hurtWall(w, 90);
  }
  storm(p, m) {
    if (p !== this.dragon || this.phase !== "fight" || this.cd.storm > 0.25 || !fin(m.x) || !fin(m.z)) return;
    this.cd.storm = STORM.cd;
    let x = m.x, z = m.z;
    if (surfaceAt(x, z) <= 0) {
      x = clamp(x, PLATFORM.x0 + 8, PLATFORM.x1 - 8);
      z = clamp(z, PLATFORM.z0 + 8, PLATFORM.z1 - 8);
    }
    const list = [];
    for (let i = 0; i < STORM.strikes; i++) {
      const a = Math.random() * 6.283, r = i ? Math.sqrt(Math.random()) * STORM.spread : 0;
      list.push([r1(x + Math.cos(a) * r), r1(z + Math.sin(a) * r), STORM.delay + i * 0.11]);
    }
    for (const [sx, sz, t] of list) this.pending.push({ x: sx, z: sz, t });
    this.g.cast({ t: "storm", l: list });
  }
  castWave(p, m) {
    if (p !== this.dragon || this.phase !== "fight" || this.cd.wave > 0.25 || !fin(m.yaw)) return;
    this.cd.wave = WAVE.cd;
    const dx = -Math.sin(m.yaw), dz = -Math.cos(m.yaw), x = p.x + dx * 60, z = p.z + dz * 60;
    this.wave = { t: -WAVE.delay, x, z, dx, dz, hit: /* @__PURE__ */ new Set() };
    this.g.cast({ t: "wave", x: r1(x), z: r1(z), yaw: m.yaw });
  }
  updateStorm(dt) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const s = this.pending[i];
      s.t -= dt;
      if (s.t > 0) continue;
      this.pending.splice(i, 1);
      const y = Math.max(surfaceAt(s.x, s.z), 0);
      for (const q of this.fighters()) if (Math.hypot(q.x - s.x, q.z - s.z) < STORM.radius && Math.abs(q.y - y) < 40) this.strike(q, STORM.dmg, "Tempestade do dragão");
      this.mounts.forEach((mt, k) => {
        if (mt.user == null && Math.hypot(mt.x - s.x, mt.z - s.z) < STORM.radius) this.mountHurt(k, STORM.dmg, this.dragon);
      });
    }
  }
  updateWave(dt) {
    const w = this.wave;
    if (!w) return;
    w.t += dt;
    if (w.t < 0) return;
    const front = w.t * WAVE.speed;
    const inside = (x, y, z) => {
      const rx = x - w.x, rz = z - w.z, along = rx * w.dx + rz * w.dz, side = Math.abs(rx * -w.dz + rz * w.dx);
      return along > 0 && along <= front && along > front - 24 && side < WAVE.half && y < WAR.DECK + 26;
    };
    for (const q of this.fighters()) if (!w.hit.has(q) && inside(q.x, q.y, q.z)) {
      w.hit.add(q);
      this.push(q, w.dx, w.dz, WAVE.push);
      this.strike(q, WAVE.dmg, "Onda gigante");
    }
    this.mounts.forEach((mt, k) => {
      if (mt.user == null && !w.hit.has(mt) && inside(mt.x, surfaceAt(mt.x, mt.z), mt.z)) {
        w.hit.add(mt);
        this.mountHurt(k, WAVE.dmg * 2, this.dragon);
      }
    });
    if (front > WAVE.range) this.wave = null;
  }
  // ---------- quadro a quadro ----------
  tick(dt) {
    const g = this.g;
    this.t += dt;
    if (this.phase === "transform") {
      if (this.t >= CINE.transform) this.toOcean();
      else this.check();
      return;
    }
    if (this.phase === "intro") {
      if (this.t >= CINE.freeze + CINE.intro) this.fight();
      else this.check();
      return;
    }
    if (this.phase === "end") {
      if (this.t >= CINE.end) this.settle();
      return;
    }
    this.elapsed += dt;
    this.sum = 0;
    this.killed = false;
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      h.t -= dt;
      if (h.t <= 0) {
        this.hits.splice(i, 1);
        this.impact(h.a);
      }
    }
    this.updateStorm(dt);
    this.updateWave(dt);
    const d = this.dragon;
    if (d.alive) {
      this.breath(dt);
      this.stepT -= dt;
      if (this.stepT <= 0 && !(d.fl & F.air) && d.spd > 4) {
        this.stepT = ATK.step.every;
        this.area(d.x, d.z, ATK.step.r, ATK.step.dmg, "Pisão do dragão");
      }
    }
    this.mounts.forEach((mt, i) => {
      if (mt.down > 0) {
        mt.down -= dt;
        if (mt.down <= 0) {
          mt.hp = mt.max;
          g.cast({ t: "mt", i, hp: mt.hp });
        }
      }
      mt.bump -= dt;
      if (mt.kind === "jet" && mt.user != null && mt.bump <= 0 && d.alive) {
        const p = g.byPid(mt.user);
        if (Math.hypot(p.x - d.x, p.z - d.z) < 62 && p.y > d.y && p.y < d.y + 185) {
          mt.bump = 0.9;
          this.mountHurt(i, 35, d);
        }
      }
    });
    this.regenT -= dt;
    const tell = this.regenT <= 0;
    if (tell) this.regenT = 0.5;
    for (const p of this.fighters()) {
      if (p.hp < 100 && g.time - p.lastHitT > 4) {
        p.hp = Math.min(100, p.hp + 6 * dt);
        if (tell) g.send(p, { t: "hp", hp: r1(p.hp), v: p.vest, vd: Math.round(p.vestDur), d: 0, src: null, z: 0 });
      }
      if (p.mount == null && p.y <= 2 && surfaceAt(p.x, p.z) <= 0) this.rescue(p);
    }
    this.report();
    if (Math.ceil(this.boss.hp) !== this.sentHp) {
      this.sentHp = Math.ceil(this.boss.hp);
      g.cast({ t: "boss", hp: this.sentHp });
    }
    this.check();
  }
  rescue(p) {
    const near = (R, pad) => ({ x: clamp(p.x, R.x0 + pad, R.x1 - pad), z: clamp(p.z, R.z0 + pad, R.z1 - pad) });
    const a = near(PLATFORM, 8), b = near(CARRIER, 6), q = Math.hypot(a.x - p.x, a.z - p.z) <= Math.hypot(b.x - p.x, b.z - p.z) ? a : b;
    this.col.resolve(q, 0.6, surfaceAt(q.x, q.z), 1.8);
    p.x = q.x;
    p.z = q.z;
    p.y = surfaceAt(q.x, q.z);
    p.st = GROUND;
    p.moved = Date.now();
    p.budget = 8;
    this.g.send(p, { t: "pos", p: [r1(p.x), r1(p.y), r1(p.z)], s: GROUND, sea: 1 });
    this.g.hurt(p, 10, null, false, "o mar", true);
  }
  // tudo o que quem volta para a partida precisa saber
  state(p) {
    const d = this.dragon, stage = this.phase === "end" ? "fight" : this.phase;
    return {
      t: "war",
      ph: "sync",
      stage,
      dragon: d.pid,
      order: this.order,
      max: this.boss.max,
      hp: Math.ceil(this.boss.hp),
      left: Math.max(0, WAR.TIME - this.elapsed),
      dp: stage === "transform" ? [r1(d.x), r1(d.y), r1(d.z), d.yaw] : [r1(d.x), r1(d.y), r1(d.z), d.yaw],
      me: [r1(p.x), r1(p.y), r1(p.z)],
      dead: this.order.filter((id) => !this.g.byPid(id).alive),
      mhp: this.mounts.map((mt, i) => [i, Math.round(mt.hp)]).filter(([i]) => this.mounts[i].hp < this.mounts[i].max && this.mounts[i].kind !== "jeep"),
      users: this.mounts.map((mt, i) => [mt.user, i]).filter(([u]) => u != null),
      jeeps: this.mounts.map((mt, i) => mt.kind === "jeep" ? [i, r1(mt.x), r1(mt.z)] : null).filter(Boolean)
    };
  }
};
function watchSecret(g, p) {
  if (g.war || g.over || p.st !== GROUND || !p.alive) return;
  const d = Math.hypot(p.x - SPOT.x, p.z - SPOT.z);
  if (d > SPOT.radius + 50) {
    p.armed = true;
    return;
  }
  if (d >= SPOT.radius || p.armed === false) return;
  p.armed = false;
  if (g.aliveCount() > 1 && Math.random() < g.chance) g.war = new DragonWar(g, p);
}

// src/game.js
var PLANE_ALT = 430;
var PLANE_SPEED = 50;
var PLANE_L = 1100;
var PLANE = 0;
var FALL = 1;
var CHUTE2 = 2;
var GROUND2 = 3;
var DEAD = 4;
var MOUNT2 = 5;
var VMAX2 = [0, 80, 42, 20, 0];
var TIMES = { ready: 45e3, zoneStart: 50, lost: 45e3, countdown: 25e3 };
var fin2 = Number.isFinite;
var vec2 = (a) => Array.isArray(a) && a.length === 3 && a.every(fin2);
var r12 = (v) => Math.round(v * 10) / 10;
var Game = class {
  // members: [{ conn, user, look }] — conn.send(obj) e conn.bin(buffer)
  constructor(world, mode, members, onResult, opts = {}) {
    this.chance = opts.dragonChance ?? SPOT.chance;
    this.war = null;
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
      lostAt: 0,
      mount: null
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
  near(m, x, z, except, r = 600) {
    for (const p of this.players) if (p !== except && p.conn && (!p.alive || Math.hypot(p.x - x, p.z - z) < r)) p.conn.send(m);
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
      const r = Math.random();
      return r < 0.6 ? "clear" : r < 0.8 ? "fog" : "rain";
    })();
    this.populate();
    for (const p of this.players) this.send(p, this.startMsg(p));
  }
  populate() {
    const r = mulberry32(Math.random() * 1e9 | 0), boost = this.players.length >= 40 ? 0.9 : this.players.length >= 20 ? 0.45 : 0.1;
    for (const pt of this.world.loot) {
      const n = (pt.bld ? r() < 0.55 ? 2 : 1 : r() < 0.7 ? 1 : 0) + (r() < boost ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const j = pt.bld ? 0.8 : 1.8, q = { x: pt.x + (r() - 0.5) * j, z: pt.z + (r() - 0.5) * j };
        this.col.resolve(q, 0.3, this.world.height(q.x, q.z), 0.5);
        this.addLoot(rollItem(r, Math.min(1, pt.tier)), q.x, q.z, void 0, false);
      }
    }
  }
  addLoot(def, x, z, y, tell = true) {
    if (this.loot.size >= 1500) return;
    const it = { id: this.lootId++, def, x: r12(x), z: r12(z), y: r12(y == null ? this.height(x, z) : y) };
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
      players: this.players.map((q) => ({ id: q.pid, name: q.name, team: q.team, ...q.look, alive: q.alive, st: q.st, x: r12(q.x), y: r12(q.y), z: r12(q.z) })),
      loot: [...this.loot.values()].map((it) => [it.id, it.def, it.x, it.z, it.y]),
      walls: [...this.walls.values()].map((w) => this.wallDef(w)),
      zone: this.zoneMsg(),
      inv: this.invMsg(p),
      hp: p.hp,
      kills: p.kills,
      war: this.war ? this.war.state(p) : null
    };
  }
  invMsg(p) {
    return { t: "inv", w: p.weapons.map((w) => w ? { id: w.id, mag: w.mag, att: w.att } : null), c: p.cur, a: { ...p.ammo }, i: { ...p.items }, v: p.vest, vd: Math.round(p.vestDur), h: p.helmet };
  }
  sendInv(p) {
    this.send(p, this.invMsg(p));
  }
  zoneMsg() {
    const z = this.zone;
    return { t: "zone", ph: z.ph, st: z.st, left: z.t, cur: z.cur, from: z.from, to: z.to, dmg: z.dmg };
  }
  height(x, z) {
    return this.war ? this.war.height(x, z) : this.world.height(x, z);
  }
  wallDef(w) {
    return { id: w.id, o: w.o, x: w.x, z: w.z, yaw: w.yaw, y0: w.y0, hp: w.hp, age: this.time - w.born };
  }
  planeAt(t) {
    const P = this.plane, s = PLANE_SPEED * t;
    return { x: P.x0 + P.dx * s, z: P.z0 + P.dz * s, s };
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
    const W = this.war;
    if (W) {
      switch (m.t) {
        case "mv":
          return W.move(p, m);
        case "mount":
          return W.mount(p, m);
        case "unmount":
          return W.unmount(p, m);
        case "whit":
          return W.whit(p);
        case "mis":
          return W.missile(p, m);
        case "mishit":
          return W.missileHit(p);
        case "mfire":
          return p.mount != null ? this.cast({ t: "mfire", p: p.pid, on: m.on ? 1 : 0 }, p) : void 0;
        case "dact":
          return W.action(p, m);
        case "daim":
          return W.aimAt(p, m);
        case "dstorm":
          return W.storm(p, m);
        case "dwave":
          return W.castWave(p, m);
        case "emote":
          break;
        default:
          if (W.busy || p === W.dragon || p.mount != null) return;
      }
    }
    switch (m.t) {
      case "jump":
        return this.jump(p);
      case "fall":
        if (p.st === GROUND2 && fin2(m.d) && m.d > 0) this.hurt(p, Math.min(m.d, 120), null, false, "queda", true);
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
    if (!vec2(m.p) || p.st === PLANE) return;
    const [x, y, z] = m.p, st = [FALL, CHUTE2, GROUND2].includes(m.s) ? m.s : p.st;
    if (st < p.st) return;
    const now = Date.now(), dt = Math.min(2, Math.max(0, (now - p.moved) / 1e3));
    p.moved = now;
    p.budget = Math.min(p.budget + VMAX2[p.st] * dt, VMAX2[p.st] * 1.5 + 8);
    const d = Math.hypot(x - p.x, y - p.y, z - p.z);
    if (d > p.budget + 1.5 || y < this.world.height(x, z) - 2.5 || Math.hypot(x, z) > 1500) return this.send(p, { t: "pos", p: [p.x, p.y, p.z], s: p.st });
    p.budget = Math.max(0, p.budget - d);
    p.x = x;
    p.y = y;
    p.z = z;
    p.st = st;
    if (fin2(m.r)) p.yaw = m.r;
    if (fin2(m.pt)) p.pitch = clamp(m.pt, -1.5, 1.5);
    p.fl = (m.f | 0) & (F.crouch | F.prone | F.reload | F.slide | F.heal | F.air);
    p.spd = clamp(+m.v || 0, 0, 80);
    if ((m.c === 0 || m.c === 1) && m.c !== p.cur && p.weapons[m.c]) {
      p.cur = m.c;
      p.reload = null;
    }
    watchSecret(this, p);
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
    if (!def || p.st !== GROUND2 || WIDS[m.w - 1] !== w.id || !vec2(m.o)) return;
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
    const ends = (Array.isArray(m.e) ? m.e : []).filter(vec2).slice(0, 4);
    this.near({ t: "shot", p: p.pid, w: m.w, s: silent ? 1 : 0, e: ends }, p.x, p.z, p);
    const hits = (Array.isArray(m.h) ? m.h : []).slice(0, def.pellets), total = /* @__PURE__ */ new Map(), W = this.war;
    for (const h of hits) {
      const q = Array.isArray(h) && this.byPid(h[0]);
      if (!q || q === p || !q.alive || q.team === p.team || q.st === PLANE) continue;
      const boss = W && q === W.dragon, range = W ? Math.max(def.range, 520) : def.range;
      const d = boss ? Math.max(0, Math.hypot(q.x - p.x, q.z - p.z) - 62) : Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
      if (d > range + 8) continue;
      const ey = this.eye(p);
      if (!boss && !this.sight(p.x, ey, p.z, q.x, q.y + 1, q.z) && !this.sight(p.x, ey, p.z, q.x, this.eye(q), q.z) && !this.sight(o[0], o[1], o[2], q.x, this.eye(q), q.z)) continue;
      const head = !!h[1] && !boss, fall = def.pellets > 1 ? Math.max(0.15, 1 - d / range) : 1 - 0.3 * Math.min(1, d / range);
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
    if (this.war) {
      const r = this.war.hurt(p, dmg, src, weapon);
      if (r !== null) return r;
    }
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
    this.send(p, { t: "hp", hp: Math.max(0, r12(p.hp)), v: p.vest, vd: Math.round(p.vestDur), d: r12(dmg), src: src && src !== p ? src.pid : null, z: raw ? 1 : 0 });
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
    this.send(p, { t: "hp", hp: r12(p.hp), v: p.vest, vd: Math.round(p.vestDur), d: 0, src: null, z: 0 });
    this.sendInv(p);
  }
  // mesmas regras de coleta do jogo offline
  pick(p, m) {
    const it = this.loot.get(m.l);
    if (!it) return this.send(p, { t: "loot-", l: m.l });
    if (p.st !== GROUND2 || Math.hypot(it.x - p.x, it.z - p.z) > 4.5 || Math.abs(it.y - p.y) > 4) return;
    const d = it.def, auto = !!m.auto;
    let ok = false, drop = null;
    if (d.kind === "weapon") {
      const slot = p.weapons[0] ? p.weapons[1] ? -1 : 1 : 0, fresh = { id: d.id, mag: WEAPONS[d.id].mag, att: {} };
      if (slot >= 0) {
        p.weapons[slot] = fresh;
        if (!p.weapons[p.cur]) p.cur = slot;
        ok = true;
      } else if (!auto) {
        drop = p.weapons[p.cur];
        p.weapons[p.cur] = fresh;
        p.reload = null;
        ok = true;
      }
    } else if (d.kind === "att") {
      for (const w of [p.weapons[p.cur], p.weapons[1 - p.cur]]) if (w && ATTACH[d.id].ok(WEAPONS[w.id]) && !w.att[d.id]) {
        w.att = { ...w.att, [d.id]: true };
        ok = true;
        break;
      }
    } else if (d.kind === "ammo") {
      const t = Math.min(AMMO[d.type].max - p.ammo[d.type], d.n);
      if (t > 0) {
        p.ammo[d.type] += t;
        ok = true;
      }
    } else if (d.kind === "vest") {
      if (d.lvl > p.vest) {
        p.vest = d.lvl;
        p.vestDur = ARMOR.vest[d.lvl].dur;
        ok = true;
      }
    } else if (d.kind === "helmet") {
      if (d.lvl > p.helmet) {
        p.helmet = d.lvl;
        ok = true;
      }
    } else if (d.kind === "cons") {
      const t = Math.min(CONSUMABLES[d.id].max - p.items[d.id], d.n);
      if (t > 0) {
        p.items[d.id] += t;
        ok = true;
      }
    }
    if (!ok) return this.sendInv(p);
    this.loot.delete(it.id);
    this.cast({ t: "loot-", l: it.id, by: p.pid });
    if (drop) this.dropWeapon(drop, p.x + 0.8, p.z + 0.8, p.y);
    this.sendInv(p);
  }
  dropSlot(p, s) {
    const w = (s === 0 || s === 1) && p.weapons[s];
    if (!w || p.st !== GROUND2) return this.sendInv(p);
    p.weapons[s] = null;
    p.reload = null;
    if (p.cur === s && p.weapons[1 - s]) p.cur = 1 - s;
    this.dropWeapon(w, p.x - Math.sin(p.yaw) * 1.2, p.z - Math.cos(p.yaw) * 1.2, p.y);
    this.sendInv(p);
  }
  dropWeapon(w, x, z, y) {
    this.addLoot({ kind: "weapon", id: w.id }, x, z, y);
    let i = 0;
    for (const k of Object.keys(w.att)) if (w.att[k]) {
      this.addLoot({ kind: "att", id: k }, x + Math.cos(2 + i) * 0.9, z + Math.sin(2 + i) * 0.9, y);
      i++;
    }
  }
  ice(p, m) {
    if (p.st !== GROUND2 || p.items.ice <= 0 || this.time < p.iceAt || ![m.x, m.z, m.yaw, m.y0].every(fin2) || Math.hypot(m.x - p.x, m.z - p.z) > 4.5 || Math.abs(m.y0 - p.y) > 3) return this.sendInv(p);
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
    if (p.st !== GROUND2 || p.items.grenade <= 0 || !vec2(m.o) || !vec2(m.d) || Math.hypot(m.o[0] - p.x, m.o[2] - p.z) > 4) return this.sendInv(p);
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
    if (!nd || !vec2(m.p) || this.time - nd.t < NADE.FUSE - 0.4 || Math.hypot(m.p[0] - nd.o[0], m.p[2] - nd.o[2]) > 75) return;
    this.nades.delete(key);
    const [gx, gy, gz] = m.p, R = NADE.RADIUS;
    for (const w of [...this.walls.values()]) {
      const d = Math.hypot(w.x - gx, w.z - gz) - 1.2;
      if (d <= R) this.hurtWall(w, NADE.MAXDMG * 1.3 * Math.pow(1 - clamp(d, 0, R) / R, 1.2));
    }
    for (const q of this.players) {
      if (!q.alive || q.st === PLANE || q !== p && q.team === p.team) continue;
      const boss = this.war && q === this.war.dragon;
      const cy = boss ? clamp(gy, q.y, q.y + 160) : q.y + (q.fl & F.prone ? 0.3 : q.fl & F.crouch ? 0.7 : 1), d = boss ? Math.max(0, Math.hypot(q.x - gx, q.z - gz) - 62) : Math.hypot(q.x - gx, cy - gy, q.z - gz);
      if (d > R) continue;
      if (!boss && d > 2.2 && !this.sight(gx, gy + 0.2, gz, q.x, cy, q.z)) continue;
      const dmg = NADE.MAXDMG * Math.pow(1 - d / R, 1.35);
      if (dmg < 1) continue;
      const done = this.hurt(q, dmg, p, false, "Granada");
      if (q !== p) p.dmg += done;
    }
  }
  kill(v, killer, weapon) {
    if (!v.alive) return;
    v.alive = false;
    if (this.war && v.mount != null) this.war.release(v, v.st === MOUNT2);
    v.st = DEAD;
    v.use = v.reload = null;
    if (killer && killer !== v) killer.kills++;
    if (this.war) {
      this.cast({ t: "die", v: v.pid, k: killer && killer !== v ? killer.pid : null, w: weapon || "zona", alive: this.aliveCount() });
      return this.war.check();
    }
    let n = 0;
    const drop = (def) => {
      const i = n++;
      this.addLoot(def, v.x + Math.cos(i * 1.7) * 1.1, v.z + Math.sin(i * 1.7) * 1.1, Math.max(this.height(v.x, v.z), v.y > this.height(v.x, v.z) + 6 ? 0 : v.y));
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
  finishTeam(team, place) {
    for (const p of this.players) if (p.team === team && !p.ended) this.finish(p, place);
  }
  finish(p, place, total = this.teams) {
    p.ended = true;
    const win = place === 1 && total > 1, time = Math.round(this.time);
    const xp = Math.round(40 + p.kills * 25 + (win ? 150 : place <= 3 && total > 3 ? 60 : 0) + Math.min(20, time / 60) * 8);
    const r = { win, place, total, kills: p.kills, dmg: Math.round(p.dmg), time, xp };
    this.send(p, { t: "end", ...r });
    this.onResult(p.uid, r);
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
    if (!p.ended) {
      if (this.war) this.finish(p, 2, 2);
      else this.finish(p, this.aliveTeams().size + 1);
    }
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
    const q = this.planeAt(this.time), W = this.war;
    if (!W) {
      for (const p of this.players) if (p.st === PLANE && p.alive) {
        p.x = q.x;
        p.z = q.z;
        if (q.s > this.plane.len - 80) this.jump(p);
      }
      this.updateZone(dt);
    }
    for (const p of this.players) {
      if (!p.alive) continue;
      if (p.lostAt && !p.conn) {
        if (!W && (p.st === FALL || p.st === CHUTE2)) {
          p.st = CHUTE2;
          p.y = Math.max(this.world.height(p.x, p.z), p.y - 25 * dt);
          if (p.y <= this.world.height(p.x, p.z) + 0.2) p.st = GROUND2;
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
      const Z = this.zone;
      if (!W && Z.ph >= 0 && p.st === GROUND2 && Math.hypot(p.x - Z.cur.x, p.z - Z.cur.z) > Z.cur.r) {
        p.zoneAcc += Z.dmg * dt;
        if (p.zoneAcc >= 2) {
          const d = Math.floor(p.zoneAcc);
          p.zoneAcc -= d;
          this.hurt(p, d, null, false, "zona", true);
        }
      }
    }
    for (const w of [...this.walls.values()]) if (this.time - w.born > ICE.life) this.dropWall(w);
    for (const [k, v] of this.nades) if (this.time - v.t > 12) this.nades.delete(k);
    if (W) W.tick(dt);
    this.snapshots();
  }
  updateZone(dt) {
    const Z = this.zone;
    if (Z.st === "idle") {
      if (this.time >= TIMES.zoneStart) this.nextPhase();
      return;
    }
    if (Z.st === "done") return;
    const P = ZONE_PHASES[Z.ph];
    Z.t -= dt;
    if (Z.st === "wait") {
      if (Z.t <= 0) {
        Z.st = "shrink";
        Z.t = P.shrink;
        Z.from = { ...Z.cur };
        this.cast(this.zoneMsg());
      }
      return;
    }
    const k = 1 - Math.max(0, Z.t) / P.shrink;
    Z.cur = { x: Z.from.x + (Z.to.x - Z.from.x) * k, z: Z.from.z + (Z.to.z - Z.from.z) * k, r: Z.from.r + (Z.to.r - Z.from.r) * k };
    if (Z.t <= 0) {
      Z.cur = { ...Z.to };
      this.nextPhase();
    }
  }
  nextPhase() {
    const Z = this.zone;
    Z.ph++;
    if (Z.ph >= ZONE_PHASES.length) {
      Z.ph = ZONE_PHASES.length - 1;
      Z.st = "done";
      this.cast(this.zoneMsg());
      return;
    }
    const P = ZONE_PHASES[Z.ph], c = Z.cur;
    let tx = c.x, tz = c.z;
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * 6.28, d = Math.random() * Math.max(0, c.r - P.r) * 0.85, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      if (this.world.height(x, z) > 1.5) {
        tx = x;
        tz = z;
        break;
      }
    }
    Z.from = { ...c };
    Z.to = { x: tx, z: tz, r: P.r };
    Z.st = "wait";
    Z.t = P.wait;
    Z.dmg = P.dmg;
    this.cast(this.zoneMsg());
  }
  snapshots() {
    const all = this.players.filter((p) => p.alive && p.st !== PLANE).map((p) => ({ id: p.pid, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, st: p.st, fl: p.fl | (p.lostAt ? F.away : 0), w: p.mount != null ? p.mount + 1 : p.weapons[p.cur] ? WIDS.indexOf(p.weapons[p.cur].id) + 1 : 0, spd: p.spd }));
    for (const v of this.players) {
      if (!v.conn) continue;
      const list = all.filter((o) => o.id !== v.pid && (this.war || this.n % 5 === 0 || !v.alive || Math.hypot(o.x - v.x, o.z - v.z) < 450));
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
  }, opts = {}) {
    this.opts = opts;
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
    let code;
    do
      code = randomCode(5);
    while (this.rooms.has(code));
    const room = { code, mode: ONLINE_MODES[mode] ? mode : "solo", priv, members: [], game: null, startAt: 0 };
    this.rooms.set(code, room);
    return room;
  }
  enter(c, room, look) {
    if (c.game && !c.game.over && !c.gp.ended) fail2("Você ainda está em uma partida.");
    this.detach(c);
    this.leave(c);
    if (room.game) fail2("Essa sala já está jogando. Espere a partida acabar.");
    if (room.members.length >= MAX_PLAYERS) fail2("A sala está cheia.");
    c.room = room;
    c.look = cleanLook(look);
    room.members.push(c);
    this.update(room);
  }
  quick(c, mode, look) {
    mode = ONLINE_MODES[mode] ? mode : "solo";
    const room = [...this.rooms.values()].find((r) => !r.priv && r.mode === mode && !r.game && r.members.length < MAX_PLAYERS && r !== c.room) || (c.room && !c.room.priv && c.room.mode === mode ? c.room : this.newRoom(mode, false));
    if (room !== c.room) this.enter(c, room, look);
  }
  create(c, mode, look) {
    this.enter(c, this.newRoom(mode, true), look);
  }
  join(c, code, look) {
    const room = this.rooms.get(String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));
    if (!room) fail2("Sala não encontrada. Confira o código.");
    if (room !== c.room) this.enter(c, room, look);
  }
  // para de receber a partida anterior (quem já foi eliminado e vai jogar outra)
  detach(c) {
    if (c.gp && c.gp.conn === c && (c.gp.ended || c.game.over)) c.gp.conn = null;
    c.game = c.gp = null;
  }
  leave(c) {
    const room = c.room;
    if (!room) return;
    c.room = null;
    const i = room.members.indexOf(c);
    if (i >= 0) room.members.splice(i, 1);
    c.send({ t: "room", room: null });
    if (!room.members.length && !room.game) this.rooms.delete(room.code);
    else this.update(room);
  }
  setMode(c, mode) {
    const r = c.room;
    if (r && r.priv && r.members[0] === c && !r.game && ONLINE_MODES[mode]) {
      r.mode = mode;
      this.update(r);
    }
  }
  info(room, c) {
    return {
      code: room.code,
      mode: room.mode,
      priv: room.priv,
      host: room.members[0] === c,
      max: MAX_PLAYERS,
      playing: !!room.game,
      cd: room.startAt ? Math.max(0, Math.ceil((room.startAt - Date.now()) / 1e3)) : null,
      players: room.members.map((m, i) => ({ name: m.user.name, level: levelOf(m.user.xp), me: m === c, host: room.priv && i === 0 }))
    };
  }
  update(room) {
    if (!room.priv && !room.game) {
      if (room.members.length >= MAX_PLAYERS) return this.startGame(room);
      if (room.members.length >= 2) room.startAt = room.startAt || Date.now() + TIMES.countdown;
      else room.startAt = 0;
    }
    for (const m of room.members) m.send({ t: "room", room: this.info(room, m) });
  }
  start(c) {
    const r = c.room;
    if (!r || r.game) return;
    if (!r.priv || r.members[0] !== c) fail2("Só quem criou a sala pode começar.");
    if (r.members.length > 1 && r.members.length <= ONLINE_MODES[r.mode].team) fail2("Todos ficariam no mesmo time. Chame mais gente ou troque para Solo.");
    this.startGame(r);
  }
  startGame(room) {
    room.startAt = 0;
    const members = room.members.map((m) => ({ conn: m, user: m.user, look: m.look }));
    const game = new Game(this.world, room.mode, members, (uid, res) => this.accounts.record(uid, res).then((u) => {
      const c = members.find((m) => m.user.id === uid);
      if (c) c.conn.user = u;
      if (c) c.conn.send({ t: "profile", xp: u.xp, stats: u.stats });
    }).catch((e) => this.log("resultado: " + e.message)), this.opts);
    room.game = game;
    this.games.add(game);
    game.room = room;
    game.players.forEach((p, i) => {
      members[i].conn.game = game;
      members[i].conn.gp = p;
    });
    for (const m of room.members) m.send({ t: "room", room: this.info(room, m) });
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
        const room = g.room;
        room.game = null;
        for (const m of room.members) {
          if (m.game === g) {
            m.game = null;
            m.gp = null;
          }
        }
        if (!room.priv) {
          for (const m of [...room.members]) this.leave(m);
          this.rooms.delete(room.code);
        } else if (!room.members.length) this.rooms.delete(room.code);
        else this.update(room);
      }
    }
    for (const r of this.rooms.values()) {
      if (r.game || !r.startAt) continue;
      if (now >= r.startAt) this.startGame(r);
      else if (Math.ceil((r.startAt - now) / 1e3) !== r.lastCd) {
        r.lastCd = Math.ceil((r.startAt - now) / 1e3);
        for (const m of r.members) m.send({ t: "cd", s: r.lastCd });
      }
    }
  }
};

// src/index.js
async function startServer(opts = {}) {
  const env = opts.env || process.env, port = opts.port ?? (+env.PORT || 8080);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const world = loadWorld(env.MAP_FILE || [path.join(here, "map.json"), path.join(here, "..", "map.json")].find((f) => fs3.existsSync(f)));
  const store = await openStore(env), accounts = new Accounts(store);
  const log = opts.quiet ? () => {
  } : (m) => console.log((/* @__PURE__ */ new Date()).toISOString(), m);
  const chance = env.DRAGON_CHANCE != null && env.DRAGON_CHANCE !== "" ? +env.DRAGON_CHANCE : void 0;
  const lobby = new Lobby(world, accounts, log, { dragonChance: chance });
  const clients = /* @__PURE__ */ new Set();
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "access-control-allow-origin": "*" });
    res.end(`Última Zona: servidor no ar.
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
  const GAME = /* @__PURE__ */ new Set(["ready", "jump", "fall", "drop", "mv", "shot", "reload", "switch", "use", "cancel", "pick", "ice", "nade", "boom", "emote", "resync", "mount", "unmount", "whit", "mis", "mishit", "mfire", "dact", "daim", "dstorm", "dwave"]);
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
    const ok = (d = {}) => c.send({ t: "ok", rid: m.rid, ...d });
    switch (m.t) {
      case "ping":
        return ok();
      case "register":
      case "login":
      case "recover": {
        const r = await accounts[m.t](m, c.ip);
        lobby.leave(c);
        signIn(c, r.user, r.token);
        ok({ token: r.token, recovery: r.recovery, profile: profile(r.user) });
        lobby.rejoin(c);
        return;
      }
      case "resume": {
        const r = await accounts.resume(m.token);
        signIn(c, r.user, m.token);
        ok({ profile: profile(r.user) });
        lobby.rejoin(c);
        return;
      }
      case "logout": {
        need(c);
        if (c.game && c.gp) c.game.quit(c.gp);
        lobby.leave(c);
        await accounts.logout(c.token);
        c.user = c.token = c.game = c.gp = null;
        return ok();
      }
      case "me": {
        c.user = await store.userById(need(c)) || c.user;
        return ok({ profile: profile(c.user) });
      }
      case "photo":
        c.user = await accounts.setPhoto(need(c), m.data);
        return ok({ profile: profile(c.user) });
      case "cloudPut":
        c.user = await accounts.cloudPut(need(c), m.data);
        return ok({ at: c.user.cloudAt });
      case "cloudGet":
        return ok(await accounts.cloudGet(need(c)));
      case "quick":
        need(c);
        lobby.quick(c, m.mode, m.look);
        return ok();
      case "create":
        need(c);
        lobby.create(c, m.mode, m.look);
        return ok();
      case "join":
        need(c);
        lobby.join(c, m.code, m.look);
        return ok();
      case "mode":
        need(c);
        lobby.setMode(c, m.mode);
        return ok();
      case "leave":
        lobby.leave(c);
        return ok();
      case "start":
        need(c);
        lobby.start(c);
        return ok();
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
  await new Promise((res) => server.listen(port, res));
  log(`servidor na porta ${server.address().port} (banco: ${store.kind})`);
  return {
    port: server.address().port,
    lobby,
    store,
    async close() {
      clearInterval(loop);
      clearInterval(beat);
      for (const c of clients) c.ws.terminate();
      await new Promise((r) => wss.close(r));
      await new Promise((r) => server.close(r));
      await store.close();
    }
  };
}

// src/main.js
startServer().catch((e) => {
  console.error("Não deu para iniciar:", e.message);
  process.exit(1);
});
