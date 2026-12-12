const { g, getPages, ago, MSG_FIELDS, mapMsg, auth } = require("./_meta");

const FIELDS = "id,updated_time,unread_count,participants,messages.limit(2){" + MSG_FIELDS + "}";
const PER = 20;

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!auth(req, res)) return;
  try {
    let cursors = {};
    try { cursors = JSON.parse(req.query.cursors || "{}"); } catch (e) {}
    const first = !req.query.cursors;
    const pages = await getPages();
    const sources = [];
    for (const p of pages) {
      sources.push({ key: p.id + ":fb", p, ch: "fb", label: p.name, self: [p.id], q: "" });
      const ig = p.instagram_business_account;
      if (ig) sources.push({ key: p.id + ":ig", p, ch: "ig", label: "@" + (ig.username || p.name), self: [ig.id, p.id], q: "&platform=instagram" });
    }
    const next = {};
    const jobs = sources.map(async s => {
      if (!first && !cursors[s.key]) return [];
      const after = cursors[s.key] ? "&after=" + encodeURIComponent(cursors[s.key]) : "";
      try {
        const j = await g("/" + s.p.id + "/conversations?fields=" + encodeURIComponent(FIELDS) + "&limit=" + PER + s.q + after, s.p.access_token);
        next[s.key] = j.paging && j.paging.next && j.paging.cursors ? j.paging.cursors.after : null;
        return (j.data || []).map(c => {
          const other = ((c.participants && c.participants.data) || []).find(x => !s.self.includes(x.id)) || {};
          const last = ((c.messages && c.messages.data) || []).slice().reverse().map(m => mapMsg(m, s.self)).flat();
          return { id: c.id, uid: other.id || "", name: other.name || other.username || "Customer", ch: s.ch, page: s.label,
            unread: (c.unread_count || 0) > 0, time: ago(c.updated_time), msgs: last, _u: c.updated_time };
        });
      } catch (e) { next[s.key] = null; return []; }
    });
    const items = (await Promise.all(jobs)).flat().sort((a, b) => new Date(b._u) - new Date(a._u));
    items.forEach(x => delete x._u);
    res.status(200).json({ items, cursors: next, more: Object.values(next).some(Boolean) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
