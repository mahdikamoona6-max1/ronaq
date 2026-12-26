'use strict';
const { PASSWORD, token, safeEq, send, sameOrigin, limited, ipOf } = require('../lib/common');
const fails = new Map();
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  if (!sameOrigin(req)) return send(res, 403, { error: 'origin' });
  if (limited('login:' + ipOf(req), 30, 600000)) return send(res, 429, { error: 'many' });
  if (!PASSWORD()) return send(res, 500, { error: 'APP_PASSWORD is not set' });
  const ip = ipOf(req);
  const f = fails.get(ip) || { n: 0, t: 0 };
  if (f.n >= 8 && Date.now() - f.t < 600000) return send(res, 429, { error: 'many' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  if (safeEq(b.password || '', PASSWORD())) {
    fails.delete(ip);
    return send(res, 200, { ok: true }, { 'Set-Cookie': `rq=${token()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=15552000; Secure` });
  }
  fails.set(ip, { n: f.n + 1, t: Date.now() });
  await new Promise(r => setTimeout(r, 800));
  return send(res, 401, { error: 'bad' });
};
