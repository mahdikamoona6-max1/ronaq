'use strict';
const { authed, send } = require('../lib/common');
const store = require('../lib/store');
module.exports = async (req, res) => {
  try {
    if (!authed(req)) return send(res, 401, { error: 'auth' });
    const out = { products: {}, invoices: {}, settings: {}, payments: {}, expenses: {} };
    for (const r of await store.all()) { if (out[r.coll]) { try { out[r.coll][r.id] = JSON.parse(r.data); } catch (e) {} } }
    send(res, 200, out);
  } catch (e) { console.error(e); send(res, 500, { error: 'server' }); }
};
