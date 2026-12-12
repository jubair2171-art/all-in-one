const { g, getPages, buildSources, mapMsg, auth } = require("./_meta");

// very light check of ALL pages in one call: newest 6 chats of each page / Instagram
const FIELDS = "id,updated_time,unread_count,participants,messages.limit(1){id,message,from,created_time,attachments.limit(1){mime_type,image_data,video_data,file_url}}";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!auth(req, res)) return;
  try {
    const srcs = buildSources(await getPages());
    const out = await Promise.all(srcs.map(async s => {
      try {
        const j = await g("/" + s.p.id + "/conversations?fields=" + encodeURIComponent(FIELDS) + "&limit=6" + s.q, s.p.access_token);
        return (j.data || []).map(c => {
          const other = ((c.participants && c.participants.data) || []).find(x => !s.self.includes(x.id)) || {};
          const last = ((c.messages && c.messages.data) || []).map(m => mapMsg(m, s.self)).flat();
          return { id: c.id, uid: other.id || "", name: other.name || other.username || "Customer", ch: s.ch, page: s.label,
            unread: (c.unread_count || 0) > 0, ts: new Date(c.updated_time).getTime(), msgs: last };
        });
      } catch (e) { return []; }
    }));
    res.status(200).json({ items: out.flat() });
  } catch (e) {
    res.status(200).json({ items: [], error: e.message });
  }
};
