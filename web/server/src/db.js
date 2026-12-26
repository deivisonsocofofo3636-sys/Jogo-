// Armazenamento: Postgres (produção) ou arquivo JSON (testes no computador).
import fs from 'node:fs';

export async function openStore(env = process.env) {
  if (env.DATABASE_URL) return pgStore(env.DATABASE_URL);
  if (env.RENDER) throw new Error('Falta a variável DATABASE_URL (banco Neon). Sem ela as contas seriam apagadas a cada reinício.');
  return fileStore(env.DATA_FILE || './data.json');
}

async function pgStore(url) {
  const { default: pg } = await import('pg');
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const pool = new pg.Pool({ connectionString: url, max: 4, ssl: local ? false : { rejectUnauthorized: true }, idleTimeoutMillis: 30000, connectionTimeoutMillis: 15000 });
  pool.on('error', (e) => console.error('banco:', e.message)); // conexão ociosa derrubada: o pool abre outra
  await pool.query('CREATE TABLE IF NOT EXISTS uz_users (id text PRIMARY KEY, lname text UNIQUE NOT NULL, data jsonb NOT NULL)');
  await pool.query('CREATE TABLE IF NOT EXISTS uz_sessions (hash text PRIMARY KEY, uid text NOT NULL, exp bigint NOT NULL)');
  const one = async (sql, args) => (await pool.query(sql, args)).rows[0];
  return {
    kind: 'postgres',
    async userByName(l) { const r = await one('SELECT data FROM uz_users WHERE lname=$1', [l]); return r ? r.data : null; },
    async userById(id) { const r = await one('SELECT data FROM uz_users WHERE id=$1', [id]); return r ? r.data : null; },
    async insertUser(u) { const r = await pool.query('INSERT INTO uz_users (id, lname, data) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [u.id, u.lname, u]); return r.rowCount === 1; },
    async saveUser(u) { await pool.query('UPDATE uz_users SET data=$2 WHERE id=$1', [u.id, u]); },
    async putSession(hash, uid, exp) { await pool.query('INSERT INTO uz_sessions (hash, uid, exp) VALUES ($1,$2,$3)', [hash, uid, exp]); },
    async session(hash) { const r = await one('SELECT uid, exp FROM uz_sessions WHERE hash=$1', [hash]); return r ? { uid: r.uid, exp: Number(r.exp) } : null; },
    async dropSession(hash) { await pool.query('DELETE FROM uz_sessions WHERE hash=$1', [hash]); },
    async dropUserSessions(uid) { await pool.query('DELETE FROM uz_sessions WHERE uid=$1', [uid]); },
    async close() { await pool.end(); },
  };
}

function fileStore(path) {
  let db = { users: {}, sessions: {} };
  try { db = JSON.parse(fs.readFileSync(path, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const flush = () => { fs.writeFileSync(path + '.tmp', JSON.stringify(db)); fs.renameSync(path + '.tmp', path); };
  const copy = (o) => (o ? JSON.parse(JSON.stringify(o)) : null);
  return {
    kind: 'arquivo',
    async userByName(l) { return copy(Object.values(db.users).find((u) => u.lname === l)); },
    async userById(id) { return copy(db.users[id]); },
    async insertUser(u) { if (db.users[u.id] || Object.values(db.users).some((x) => x.lname === u.lname)) return false; db.users[u.id] = copy(u); flush(); return true; },
    async saveUser(u) { db.users[u.id] = copy(u); flush(); },
    async putSession(hash, uid, exp) { db.sessions[hash] = { uid, exp }; flush(); },
    async session(hash) { return copy(db.sessions[hash]); },
    async dropSession(hash) { delete db.sessions[hash]; flush(); },
    async dropUserSessions(uid) { for (const [h, s] of Object.entries(db.sessions)) if (s.uid === uid) delete db.sessions[h]; flush(); },
    async close() {},
  };
}
