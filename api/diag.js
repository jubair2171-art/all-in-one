const { G } = require("./_meta");

// Health check page: shows exactly where Meta says no. Never prints tokens.
// Open  /diag   (add  ?k=YOUR_PASSWORD  if the app has a password)
async function call(path, token) {
  try {
    const r = await fetch(G + path + (path.includes("?") ? "&" : "?") + "access_token=" + token);
    const j = await r.json();
    if (j.error) return { ok: false, http: r.status, code: j.error.code, sub: j.error.error_subcode, type: j.error.type, msg: j.error.message };
    return { ok: true, j };
  } catch (e) { return { ok: false, msg: String(e.message || e) }; }
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const key = process.env.APP_KEY;
  if (key && req.query.k !== key) return res.status(401).send("Add ?k=YOUR_PASSWORD to the link");
  const out = { time: new Date().toISOString(), env: { META_USER_TOKEN: !!process.env.META_USER_TOKEN, APP_KEY: !!key, SESSION_SECRET: !!process.env.SESSION_SECRET }, steps: [] };
  const tok = process.env.META_USER_TOKEN;
  if (!tok) { out.steps.push({ step: "token", result: "META_USER_TOKEN is missing in Vercel" }); return res.status(200).json(out); }
  const me = await call("/me?fields=id,name", tok);
  out.steps.push({ step: "1. who is the token", result: me.ok ? { name: me.j.name } : me });
  const perm = await call("/me/permissions", tok);
  out.steps.push({ step: "2. permissions", result: perm.ok ? perm.j.data.map(p => p.permission + ":" + p.status).join(", ") : perm });
  const acc = await call("/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=50", tok);
  if (!acc.ok) { out.steps.push({ step: "3. pages list", result: acc }); return res.status(200).json(out); }
  const pages = acc.j.data || [];
  out.steps.push({ step: "3. pages list", result: pages.length + " pages: " + pages.map(p => p.name + (p.instagram_business_account ? " (+IG)" : "")).join(", ") });
  const rows = await Promise.all(pages.map(async p => {
    const c = await call("/" + p.id + "/conversations?limit=1&fields=id,updated_time", p.access_token);
    const row = { page: p.name, facebook: c.ok ? "ok (" + ((c.j.data || []).length ? "latest " + c.j.data[0].updated_time : "no chats") + ")" : c };
    if (p.instagram_business_account) {
      const i = await call("/" + p.id + "/conversations?platform=instagram&limit=1&fields=id,updated_time", p.access_token);
      row.instagram = i.ok ? "ok (" + ((i.j.data || []).length ? "latest " + i.j.data[0].updated_time : "no chats") + ")" : i;
    }
    return row;
  }));
  out.steps.push({ step: "4. each page", result: rows });
  res.status(200).json(out);
};
