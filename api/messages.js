const { g, getPages, MSG_FIELDS, mapMsg } = require("./_meta");

// Full history of one conversation, newest page first; pass ?after= to go further back
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  try {
    const id = req.query.id, name = String(req.query.page || "").replace(/^@/, "");
    const pages = await getPages();
    const p = pages.find(x => x.name === name || (x.instagram_business_account && x.instagram_business_account.username === name));
    if (!p) throw new Error("Page not found");
    const self = [p.id, p.instagram_business_account && p.instagram_business_account.id].filter(Boolean);
    const after = req.query.after ? ".after(" + req.query.after + ")" : "";
    const j = await g("/" + id + "?fields=" + encodeURIComponent("messages.limit(50)" + after + "{" + MSG_FIELDS + "}"), p.access_token);
    const ms = (j.messages && j.messages.data) || [];
    const nextTok = j.messages && j.messages.paging && j.messages.paging.next && j.messages.paging.cursors ? j.messages.paging.cursors.after : null;
    res.status(200).json({ msgs: ms.slice().reverse().map(m => mapMsg(m, self)).flat(), next: nextTok });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
