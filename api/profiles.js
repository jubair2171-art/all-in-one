const { getPages, profile, auth } = require("./_meta");

// batch of customer profile pictures: ?items=[{"id":"..","page":".."}]
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!auth(req, res)) return;
  try {
    let items = [];
    try { items = JSON.parse(req.query.items || "[]").slice(0, 40); } catch (e) {}
    const pages = await getPages();
    const out = {};
    await Promise.all(items.map(async it => {
      const nm = String(it.page || "").replace(/^@/, "");
      const p = pages.find(x => x.name === nm || (x.instagram_business_account && x.instagram_business_account.username === nm));
      if (!p || !it.id) return;
      const pr = await profile(it.id, p.access_token);
      out[it.id] = { pic: pr.pic || "", ad: pr.ad && pr.ad.ad_id ? pr.ad.ad_id : "" };
    }));
    res.status(200).json(out);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
