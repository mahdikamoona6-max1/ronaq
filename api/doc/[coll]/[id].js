'use strict';
const { authed, send, COLLS, sameOrigin, limited, ipOf } = require('../../../lib/common');
const store = require('../../../lib/store');
module.exports = async (req, res) => {
  try {
    if (!authed(req)) return send(res, 401, { error: 'auth' });
    if (req.method !== 'GET' && !sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (limited('doc:' + ipOf(req), 600, 60000)) return send(res, 429, { error: 'many' });
    const { coll, id } = req.query || {};
    if (!COLLS.has(coll) || !/^[A-Za-z0-9][A-Za-z0-9_\-.]{0,79}$/.test(id || '')) return send(res, 404, { error: 'nf' });
    if (req.method === 'PUT') {
      let d = req.body;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return send(res, 400, { error: 'json' }); } }
      if (!d || typeof d !== 'object' || Array.isArray(d)) return send(res, 400, { error: 'obj' });
      const body = JSON.stringify(d); if (body.length > 900000) return send(res, 413, { error: 'big' });
      await store.put(coll, id, body);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'DELETE') { await store.del(coll, id); return send(res, 200, { ok: true }); }
    send(res, 405, { error: 'method' });
  } catch (e) { console.error(e); send(res, 500, { error: 'server' }); }
};
