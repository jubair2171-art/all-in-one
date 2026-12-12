const formidable = require("formidable");
const fs = require("fs");
const { G, getPages } = require("./_meta");

async function send(token, body) {
  const r = await fetch(G + "/me/messages?access_token=" + token, body);
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j;
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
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

    // each file goes as its own message
    const list = [].concat(files.file || []);
    for (const fl of list) {
      const type = /^video/.test(fl.mimetype || "") ? "video" : "image";
      const fd = new FormData();
      fd.append("recipient", recipient);
      fd.append("messaging_type", "RESPONSE");
      fd.append("message", JSON.stringify({ attachment: { type, payload: { is_reusable: false } } }));
      fd.append("filedata", new Blob([fs.readFileSync(fl.filepath)], { type: fl.mimetype }), fl.originalFilename || "file");
      await send(p.access_token, { method: "POST", body: fd });
    }
    if (text) {
      await send(p.access_token, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipient: { id: to.id }, messaging_type: "RESPONSE", message: { text } })
      });
    }
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};

module.exports.config = { api: { bodyParser: false } };
