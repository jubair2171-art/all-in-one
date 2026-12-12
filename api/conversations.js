const { g, getPages, ago, clock } = require("./_meta");

const FIELDS = "id,updated_time,unread_count,participants,messages.limit(15){id,message,from,created_time,attachments{mime_type,image_data,video_data,file_url}}";

function mapConv(c, pageName, ch, selfIds) {
  const other = ((c.participants && c.participants.data) || []).find(p => !selfIds.includes(p.id)) || {};
  const list = ((c.messages && c.messages.data) || []).slice().reverse().map(m => {
    const out = m.from && selfIds.includes(m.from.id);
    const a = m.attachments && m.attachments.data && m.attachments.data[0];
    let media;
    if (a) {
      if (a.image_data) media = { type: "image", url: a.image_data.url };
      else if (a.video_data) media = { type: "video", url: a.video_data.url };
      else if (a.file_url) media = { type: /video/.test(a.mime_type || "") ? "video" : "image", url: a.file_url };
    }
    const o = { d: out ? "out" : "in", t: m.message || "", at: clock(m.created_time) };
    if (media) o.media = media;
    return o;
  });
  const last = list[list.length - 1];
  return {
    id: c.id, name: other.name || other.username || "Customer", ch, page: pageName,
    unread: (c.unread_count || 0) > 0 || (ch === "ig" && last && last.d === "in" && false),
    time: ago(c.updated_time), msgs: list, _u: c.updated_time
  };
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  try {
    const pages = await getPages();
    const jobs = [];
    for (const p of pages) {
      jobs.push(g("/" + p.id + "/conversations?fields=" + encodeURIComponent(FIELDS) + "&limit=20", p.access_token)
        .then(j => (j.data || []).map(c => mapConv(c, p.name, "fb", [p.id]))).catch(() => []));
      const ig = p.instagram_business_account;
      if (ig) jobs.push(g("/" + p.id + "/conversations?platform=instagram&fields=" + encodeURIComponent(FIELDS) + "&limit=20", p.access_token)
        .then(j => (j.data || []).map(c => mapConv(c, "@" + (ig.username || p.name), "ig", [ig.id, p.id]))).catch(() => []));
    }
    const all = (await Promise.all(jobs)).flat().sort((a, b) => new Date(b._u) - new Date(a._u));
    all.forEach(x => delete x._u);
    res.status(200).json(all);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
