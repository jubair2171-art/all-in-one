const { formidable } = require("formidable");
const fs = require("fs");
const { G, getPages, auth } = require("./_meta");

async function send(token, body) {
  const r = await fetch(G + "/me/messages?access_token=" + token, body);
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j;
}

module.exports = async (req, res) => {
  if (!auth(req, res)) return;
  try {
    const form = formidable({ multiples: true, maxFileSize: 50 * 1024 * 1024 });
    const [fields, files] = await form.parse(req);
    const f = k => (fields[k] || [""])[0];
    const convId = f("id"), pageName = f("page").replace(/^@/, ""), text = f("text");
    const pages = await getPages();
    const p = pages.find(x => x.name === pageName || (x.instagram_business_account && x.instagram_business_account.username === pageName));
    if (!p) throw new Error("Page not found: " + pageName);
    const isIg = f("channel") === "ig";
    const selfIds = [p.id, p.instagram_business_account && p.instagram_business_account.id];
    const cr = await fetch(G + "/" + convId + "?fields=participants&access_token=" + p.access_token).then(r => r.json());
    const to = ((cr.participants && cr.participants.data) || []).find(x => !selfIds.includes(x.id));
    if (!to) throw new Error("Recipient not found");
    const recipient = JSON.stringify({ id: to.id });

    const replyMid = f("reply_to");
    let replyUsed = false;
    // reply quote goes on the text if there is text, otherwise on the first file
    const useReply = isText => {
      if (!replyMid || replyUsed) return false;
      if (isText || !text) { replyUsed = true; return true; }
      return false;
    };
    const list = [].concat(files.file || []);
    for (const fl of list) {
      const type = /^video/.test(fl.mimetype || "") ? "video" : "image";
      const build = withReply => {
        const fd = new FormData();
        fd.append("recipient", recipient);
        fd.append("messaging_type", "RESPONSE");
        fd.append("message", JSON.stringify({ attachment: { type, payload: { is_reusable: false } } }));
        if (withReply) fd.append("reply_to", JSON.stringify({ mid: replyMid }));
        fd.append("filedata", new Blob([fs.readFileSync(fl.filepath)], { type: fl.mimetype }), fl.originalFilename || "file");
        return { method: "POST", body: fd };
      };
      const wr = useReply(false);
      try { await send(p.access_token, build(wr)); }
      catch (e) { if (wr) await send(p.access_token, build(false)); else throw e; }
    }
    if (text) {
      const payload = withReply => ({
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ recipient: { id: to.id }, messaging_type: "RESPONSE", message: { text } }, withReply ? { reply_to: { mid: replyMid } } : {}))
      });
      const wr = useReply(true);
      try { await send(p.access_token, payload(wr)); }
      catch (e) { if (wr) await send(p.access_token, payload(false)); else throw e; }
    }
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};

module.exports.config = { api: { bodyParser: false } };
