'use strict';
// Postgres (Neon) storage for serverless. RONAQ_MEMORY=1 is only for local tests.
let pool, ready, mem;
function getPool() {
  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false }, max: 1 });
  }
  return pool;
}
async function init() {
  if (process.env.RONAQ_MEMORY === '1') { mem = mem || new Map(); return; }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  if (!ready) ready = getPool().query('CREATE TABLE IF NOT EXISTS kv (coll text NOT NULL, id text NOT NULL, data text NOT NULL, PRIMARY KEY (coll,id))');
  await ready;
}
module.exports = {
  async all() { await init(); if (mem) return [...mem.entries()].map(([k, data]) => { const [coll, id] = k.split('/'); return { coll, id, data }; }); return (await getPool().query('SELECT coll,id,data FROM kv')).rows; },
  async put(c, i, d) { await init(); if (mem) { mem.set(c + '/' + i, d); return; } await getPool().query('INSERT INTO kv(coll,id,data) VALUES($1,$2,$3) ON CONFLICT (coll,id) DO UPDATE SET data=EXCLUDED.data', [c, i, d]); },
  async del(c, i) { await init(); if (mem) { mem.delete(c + '/' + i); return; } await getPool().query('DELETE FROM kv WHERE coll=$1 AND id=$2', [c, i]); },
};
