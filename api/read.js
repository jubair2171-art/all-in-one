const { auth } = require("./_meta");
module.exports = (req, res) => { if (!auth(req, res)) return; res.status(200).json({ ok: true }); };
