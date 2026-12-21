'use strict';
const { authed, send, COLLS } = require('../../../lib/common');
const store = require('../../../lib/store');
module.exports = async (req, res) => {
  try {
    if (!authed(req)) return send(res, 401, { error: 'auth' });
    const { coll, id } = req.query || {};
    if (!COLLS.has(coll) || !/^[A-Za-z0-9_\-.]{1,80}$/.test(id || '')) return send(res, 404, { error: 'nf' });
    if (req.method === 'PUT') {
      let d = req.body;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return send(res, 400, { error: 'json' }); } }
      if (!d || typeof d !== 'object' || Array.isArray(d)) return send(res, 400, { error: 'obj' });
      await store.put(coll, id, JSON.stringify(d));
      return send(res, 200, { ok: true });
    }
    if (req.method === 'DELETE') { await store.del(coll, id); return send(res, 200, { ok: true }); }
    send(res, 405, { error: 'method' });
  } catch (e) { console.error(e); send(res, 500, { error: 'server' }); }
};
