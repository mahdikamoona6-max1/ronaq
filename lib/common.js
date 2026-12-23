'use strict';
const crypto = require('crypto');
const PASSWORD = () => process.env.APP_PASSWORD || '';
const SECRET = () => process.env.SESSION_SECRET || PASSWORD() || 'dev';
const token = () => crypto.createHmac('sha256', SECRET()).update('ronaq-session-v1').digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const cookie = req => { const m = /(?:^|;\s*)rq=([a-f0-9]+)/.exec(req.headers.cookie || ''); return m ? m[1] : ''; };
// If APP_PASSWORD is missing the API stays locked (never open by accident).
const authed = req => !!PASSWORD() && safeEq(cookie(req), token());
const send = (res, code, obj, headers = {}) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); for (const k in headers) res.setHeader(k, headers[k]); res.end(JSON.stringify(obj)); };
const COLLS = new Set(['products', 'invoices', 'settings', 'payments']);
module.exports = { PASSWORD, token, safeEq, authed, send, COLLS };
