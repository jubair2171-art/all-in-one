const { getPages, buildSources, auth } = require("./_meta");

// fast list of every page / Instagram account, so the app can load them one by one
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!auth(req, res)) return;
  try {
    const src = buildSources(await getPages());
    res.status(200).json(src.map(s => ({ key: s.key, label: s.label, ch: s.ch })));
  } catch (e) {
    res.status(500).json({ error: e.message, limit: !!e.limit });
  }
};
