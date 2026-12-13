const { sign } = require("./_meta");

// GET  /config -> public info the login screen needs
// POST /login  -> { credential } (Google ID token) -> { token, email } if the Gmail is allowed
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const gid = process.env.GOOGLE_CLIENT_ID || "";
  const pass = !!process.env.APP_KEY;
  const locked = !!(process.env.SESSION_SECRET && gid) || pass;
  if (req.method !== "POST") return res.status(200).json({ gid: process.env.SESSION_SECRET ? gid : "", pass, locked });
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(body.credential || ""));
    const t = await r.json();
    if (!r.ok || t.aud !== gid || String(t.email_verified) !== "true" || Number(t.exp) * 1000 < Date.now()) throw new Error("Google sign-in failed");
    const allowed = (process.env.ALLOWED_EMAILS || "").toLowerCase().split(",").map(x => x.trim()).filter(Boolean);
    if (!allowed.length || !allowed.includes(String(t.email).toLowerCase())) return res.status(403).json({ error: "This Gmail is not allowed" });
    res.status(200).json({ token: sign(String(t.email).toLowerCase(), 30), email: t.email });
  } catch (e) {
    res.status(401).json({ error: e.message });
  }
};
