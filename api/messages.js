const { G, g, getPages, MSG_FIELDS, mapMsg, auth, isLimit, limitHit, checkPause } = require("./_meta");
const quoteCache = new Map(); // replied-to messages never change, so ask Meta for each one only once

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!auth(req, res)) return;
  try {
    const id = req.query.id, name = String(req.query.page || "").replace(/^@/, "");
    const pages = await getPages();
    const p = pages.find(x => x.name === name || (x.instagram_business_account && x.instagram_business_account.username === name));
    if (!p) throw new Error("Page not found");
    const self = [p.id, p.instagram_business_account && p.instagram_business_account.id].filter(Boolean);
    const after = req.query.after ? ".after(" + req.query.after + ")" : "";
    const j = await g("/" + id + "?fields=" + encodeURIComponent("messages.limit(50)" + after + "{" + MSG_FIELDS + "}"), p.access_token);
    const raw = (j.messages && j.messages.data) || [];
    const nextTok = j.messages && j.messages.paging && j.messages.paging.next && j.messages.paging.cursors ? j.messages.paging.cursors.after : null;
    const msgs = raw.slice().reverse().map(m => mapMsg(m, self)).flat();

    // resolve "replied to" quotes
    const byMid = {};
    msgs.forEach(m => { if (m.mid) byMid[m.mid] = m; });
    const need = [...new Set(msgs.filter(m => m.rt && !byMid[m.rt]).map(m => m.rt))];
    need.forEach(mid => { if (quoteCache.has(mid)) byMid[mid] = quoteCache.get(mid); });
    const ask = need.filter(mid => !byMid[mid]).slice(0, 6);
    await Promise.all(ask.map(async mid => {
      try {
        checkPause();
        const r = await fetch(G + "/" + mid + "?fields=" + encodeURIComponent(MSG_FIELDS) + "&access_token=" + p.access_token).then(x => x.json());
        if (r.error) { if (isLimit(r.error)) limitHit(r.error); return; }
        const mm = mapMsg(r, self); if (mm.length) { byMid[mid] = mm[0]; quoteCache.set(mid, mm[0]); }
      } catch (e) {}
    }));
    msgs.forEach(m => {
      if (m.rt && byMid[m.rt]) {
        const q = byMid[m.rt];
        m.q = { d: q.d, t: q.t || "", media: q.media || null };
      }
      delete m.rt;
    });
    res.status(200).json({ msgs, next: nextTok });
  } catch (e) {
    res.status(e.limit ? 429 : 500).json({ error: e.message, limit: !!e.limit });
  }
};
