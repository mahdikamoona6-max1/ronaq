'use strict';
const crypto = require('crypto');
const PASSWORD = () => process.env.APP_PASSWORD || '';
const SECRET = () => process.env.SESSION_SECRET || ('ronaq|' + PASSWORD());
const token = () => crypto.createHmac('sha256', SECRET()).update('ronaq-session-v1').digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const cookie = req => { const m = /(?:^|;\s*)rq=([a-f0-9]+)/.exec(req.headers.cookie || ''); return m ? m[1] : ''; };
// If APP_PASSWORD is missing the API stays locked (never open by accident).
const authed = req => !!PASSWORD() && safeEq(cookie(req), token());
const send = (res, code, obj, headers = {}) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); for (const k in headers) res.setHeader(k, headers[k]); res.end(JSON.stringify(obj)); };
const sameOrigin = req => {
  const h = String(req.headers.host || ''); const o = req.headers.origin || req.headers.referer || '';
  if (!o) return true;
  try { return new URL(o).host === h; } catch (e) { return false; }
};
const buckets = new Map();
const limited = (key, max, windowMs) => {
  const now = Date.now(); const b = buckets.get(key) || { n: 0, t: now };
  if (now - b.t > windowMs) { b.n = 0; b.t = now; }
  b.n++; buckets.set(key, b);
  if (buckets.size > 5000) for (const [k, v] of buckets) if (now - v.t > windowMs) buckets.delete(k);
  return b.n > max;
};
const ipOf = req => String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x';
const COLLS = new Set(['products', 'invoices', 'settings', 'payments', 'expenses']);
module.exports = { PASSWORD, token, safeEq, authed, send, COLLS, sameOrigin, limited, ipOf };
