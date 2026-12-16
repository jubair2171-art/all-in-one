const { g, getPages, buildSources, MSG_FIELDS, mapMsg, auth } = require("./_meta");

// light preview query: only the latest message
const FIELDS = "id,updated_time,unread_count,participants,messages.limit(1){id,message,from,created_time,attachments.limit(1){mime_type,image_data,video_data,file_url}}";

// one page / Instagram account at a time:  ?src=<key>&after=<cursor>
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!auth(req, res)) return;
  try {
    const s = buildSources(await getPages()).find(x => x.key === req.query.src);
    if (!s) throw new Error("Unknown source");
    const after = req.query.after ? "&after=" + encodeURIComponent(req.query.after) : "";
    const j = await g("/" + s.p.id + "/conversations?fields=" + encodeURIComponent(FIELDS) + "&limit=25" + s.q + after, s.p.access_token);
    const next = j.paging && j.paging.next && j.paging.cursors ? j.paging.cursors.after : null;
    const items = (j.data || []).map(c => {
      const other = ((c.participants && c.participants.data) || []).find(x => !s.self.includes(x.id)) || {};
      const last = ((c.messages && c.messages.data) || []).map(m => mapMsg(m, s.self)).flat();
      return { id: c.id, uid: other.id || "", name: other.name || other.username || "Customer", ch: s.ch, page: s.label,
        unread: (c.unread_count || 0) > 0, ts: new Date(c.updated_time).getTime(), msgs: last };
    });
    res.status(200).json({ items, next });
  } catch (e) {
    res.status(200).json({ items: [], next: null, error: e.message, limit: !!e.limit });
  }
};
