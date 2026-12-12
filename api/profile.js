const { getPages, profile, adInfo, auth } = require("./_meta");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!auth(req, res)) return;
  try {
    const name = String(req.query.page || "").replace(/^@/, "");
    const pages = await getPages();
    const p = pages.find(x => x.name === name || (x.instagram_business_account && x.instagram_business_account.username === name));
    if (!p) throw new Error("Page not found");
    const pr = await profile(req.query.id, p.access_token);
    let ad = null;
    if (pr.ad && pr.ad.ad_id) ad = await adInfo(pr.ad.ad_id);
    res.status(200).json({ name: pr.name, pic: pr.pic, gender: pr.gender, locale: pr.locale, tz: pr.tz, ad });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
