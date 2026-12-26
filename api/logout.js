'use strict';
const { send } = require('../lib/common');
module.exports = (req, res) => send(res, 200, { ok: true }, { 'Set-Cookie': 'rq=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure' });
