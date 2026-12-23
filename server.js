'use strict';
// Ronaq invoices - tiny server. Storage: Postgres if DATABASE_URL is set (recommended on Render free),
// otherwise a local SQLite file (needs a persistent disk).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const PASSWORD = process.env.APP_PASSWORD || '';
const SECRET = process.env.SESSION_SECRET || PASSWORD || 'dev';
const PUB = path.join(__dirname, 'public');
const COLLS = new Set(['products', 'invoices', 'settings', 'payments']);

async function makeStore() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false }, max: 4 });
    await pool.query('CREATE TABLE IF NOT EXISTS kv (coll text NOT NULL, id text NOT NULL, data text NOT NULL, PRIMARY KEY (coll,id))');
    return {
      kind: 'postgres',
      async all() { const r = await pool.query('SELECT coll,id,data FROM kv'); return r.rows; },
      async put(c, i, d) { await pool.query('INSERT INTO kv(coll,id,data) VALUES($1,$2,$3) ON CONFLICT (coll,id) DO UPDATE SET data=EXCLUDED.data', [c, i, d]); },
      async del(c, i) { await pool.query('DELETE FROM kv WHERE coll=$1 AND id=$2', [c, i]); },
    };
  }
  const { DatabaseSync } = require('node:sqlite');
  const dir = process.env.DATA_DIR || path.join(__dirname, 'data');
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'ronaq.db'));
  db.exec('CREATE TABLE IF NOT EXISTS kv (coll TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (coll,id))');
  return {
    kind: 'sqlite',
    async all() { return db.prepare('SELECT coll,id,data FROM kv').all(); },
    async put(c, i, d) { db.prepare('INSERT INTO kv(coll,id,data) VALUES(?,?,?) ON CONFLICT(coll,id) DO UPDATE SET data=excluded.data').run(c, i, d); },
    async del(c, i) { db.prepare('DELETE FROM kv WHERE coll=? AND id=?').run(c, i); },
  };
}

const token = () => crypto.createHmac('sha256', SECRET).update('ronaq-session-v1').digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const cookie = req => { const m = /(?:^|;\s*)rq=([a-f0-9]+)/.exec(req.headers.cookie || ''); return m ? m[1] : ''; };
const authed = req => !PASSWORD || safeEq(cookie(req), token());
const fails = new Map();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };

function body(req, max = 3e6) {
  return new Promise((ok, no) => {
    let n = 0; const ch = [];
    req.on('data', c => { n += c.length; if (n > max) { no(new Error('too large')); req.destroy(); } else ch.push(c); });
    req.on('end', () => ok(Buffer.concat(ch).toString('utf8')));
    req.on('error', no);
  });
}
const send = (res, code, obj, extra = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(obj)); };

(async () => {
  const store = await makeStore();
  http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x');
      const p = u.pathname;
      if (p === '/healthz') return send(res, 200, { ok: true });
      if (p === '/api/login' && req.method === 'POST') {
        const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
        const f = fails.get(ip) || { n: 0, t: 0 };
        if (f.n >= 8 && Date.now() - f.t < 600000) return send(res, 429, { error: 'many' });
        let b = {}; try { b = JSON.parse(await body(req, 1e4)); } catch (e) {}
        if (PASSWORD && safeEq(b.password || '', PASSWORD)) {
          fails.delete(ip);
          const secure = (req.headers['x-forwarded-proto'] || '') === 'https' ? '; Secure' : '';
          return send(res, 200, { ok: true }, { 'Set-Cookie': `rq=${token()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}` });
        }
        fails.set(ip, { n: f.n + 1, t: Date.now() });
        return send(res, 401, { error: 'bad' });
      }
      if (p === '/api/logout') return send(res, 200, { ok: true }, { 'Set-Cookie': 'rq=; Path=/; Max-Age=0' });
      if (p.startsWith('/api/')) {
        if (!authed(req)) return send(res, 401, { error: 'auth' });
        if (p === '/api/all' && req.method === 'GET') {
          const out = { products: {}, invoices: {}, settings: {}, payments: {} };
          for (const r of await store.all()) { if (out[r.coll]) { try { out[r.coll][r.id] = JSON.parse(r.data); } catch (e) {} } }
          return send(res, 200, out);
        }
        const m = /^\/api\/doc\/([a-z]+)\/([A-Za-z0-9_\-.]{1,80})$/.exec(p);
        if (m && COLLS.has(m[1])) {
          if (req.method === 'PUT') {
            let d; try { d = JSON.parse(await body(req)); } catch (e) { return send(res, 400, { error: 'json' }); }
            if (!d || typeof d !== 'object' || Array.isArray(d)) return send(res, 400, { error: 'obj' });
            await store.put(m[1], m[2], JSON.stringify(d));
            return send(res, 200, { ok: true });
          }
          if (req.method === 'DELETE') { await store.del(m[1], m[2]); return send(res, 200, { ok: true }); }
        }
        return send(res, 404, { error: 'nf' });
      }
      // static
      let f = p === '/' ? '/index.html' : p;
      const fp = path.normalize(path.join(PUB, f));
      if (!fp.startsWith(PUB) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(fp).pipe(res);
    } catch (e) { console.error(e); try { send(res, 500, { error: 'server' }); } catch (x) {} }
  }).listen(PORT, () => console.log('Ronaq on :' + PORT + ' storage=' + store.kind + (PASSWORD ? '' : ' (NO PASSWORD!)')));
})();
