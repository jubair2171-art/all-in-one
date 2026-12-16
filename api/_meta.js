const G = "https://graph.facebook.com/v21.0";
let cache = null;

// Meta call-limit protection: when Meta says "too many calls", stop asking for 15 minutes
const LIMIT_CODES = [4, 17, 32, 613];
const isLimit = e => !!e && (LIMIT_CODES.includes(e.code) || (e.code >= 80000 && e.code < 80100));
let pausedUntil = 0, pausedMsg = "";
function limitHit(e) {
  pausedUntil = Date.now() + 15 * 60000;
  pausedMsg = "Meta limit reached (" + e.message + " [code " + e.code + "]). Paused 15 min, it will resume by itself.";
}
function checkPause() {
  if (Date.now() < pausedUntil) {
    const err = new Error(pausedMsg + " Resumes in " + Math.ceil((pausedUntil - Date.now()) / 60000) + " min.");
    err.limit = true;
    throw err;
  }
}
function metaErr(e) {
  if (isLimit(e)) limitHit(e);
  const err = new Error(e.message + " [code " + e.code + (e.error_subcode ? "/" + e.error_subcode : "") + "]");
  err.limit = isLimit(e);
  return err;
}

async function g(path, token, opts) {
  checkPause();
  const sep = path.includes("?") ? "&" : "?";
  const r = await fetch(G + path + (opts && opts.body ? "" : sep + "access_token=" + token), opts);
  const j = await r.json();
  if (j.error) throw metaErr(j.error);
  return j;
}

// All pages (and linked Instagram accounts) the token owner manages
async function getPages() {
  if (cache && Date.now() - cache.t < 3600000) return cache.v;
  if (cache && Date.now() < pausedUntil) return cache.v;
  checkPause();
  const tok = process.env.META_USER_TOKEN;
  if (!tok) throw new Error("META_USER_TOKEN missing");
  let url = G + "/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100&access_token=" + tok;
  const out = [];
  while (url) {
    const j = await (await fetch(url)).json();
    if (j.error) throw metaErr(j.error);
    out.push(...(j.data || []));
    url = j.paging && j.paging.next ? j.paging.next : null;
  }
  cache = { t: Date.now(), v: out };
  return out;
}

function ago(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return Math.max(1, Math.floor(s / 60)) + "m";
  if (s < 86400) return Math.floor(s / 3600) + "h";
  return Math.floor(s / 86400) + "d";
}
function clock(iso) {
  const d = new Date(iso), tz = "Asia/Qatar";
  const t = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz });
  const day = x => x.toLocaleDateString("en-GB", { timeZone: tz });
  if (day(d) === day(new Date())) return t;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: tz }) + " " + t;
}

const MSG_FIELDS = "id,message,from,created_time,reply_to,attachments.limit(50){mime_type,name,image_data,video_data,file_url}";

// one Graph message -> list of bubbles (every attachment becomes its own item, then the text)
function mapMsg(m, selfIds) {
  const d = m.from && selfIds.includes(m.from.id) ? "out" : "in";
  const at = clock(m.created_time);
  const res = [];
  const list = (m.attachments && m.attachments.data) || [];
  for (const a of list) {
    let media;
    if (a.image_data) media = { type: "image", url: a.image_data.url };
    else if (a.video_data) media = { type: "video", url: a.video_data.url };
    else if (a.file_url) media = { type: /video/.test(a.mime_type || "") ? "video" : "image", url: a.file_url };
    if (media) res.push({ d, t: "", at, media });
  }
  if (m.message) res.push({ d, t: m.message, at });
  if (res.length) { res[0].mid = m.id; if (m.reply_to && m.reply_to.mid) res[0].rt = m.reply_to.mid; }
  return res;
}

const profCache = new Map();
const SETS = ["first_name,last_name,profile_pic,locale,timezone,gender,last_ad_referral", "name,profile_pic"];
let goodSet = 0;
async function profile(id, token) {
  const hit = profCache.get(id);
  if (hit && Date.now() - hit.t < (hit.v.pic || hit.v.name ? 86400000 : 1800000)) return hit.v;
  let v = {};
  if (Date.now() >= pausedUntil) {
    for (let i = goodSet; i < SETS.length; i++) {
      try {
        const r = await fetch(G + "/" + id + "?fields=" + SETS[i] + "&access_token=" + token);
        const j = await r.json();
        if (j.error) { if (isLimit(j.error)) { limitHit(j.error); break; } continue; }
        goodSet = i;
        v = {
          name: j.name || [j.first_name, j.last_name].filter(Boolean).join(" ") || j.username || "",
          pic: j.profile_pic || "", gender: j.gender || "", locale: j.locale || "", tz: j.timezone,
          ad: j.last_ad_referral || null
        };
        break;
      } catch (e) {}
    }
  }
  profCache.set(id, { t: Date.now(), v });
  return v;
}

const adCache = new Map();
async function adInfo(adId) {
  if (adCache.has(adId)) return adCache.get(adId);
  let v = { id: adId };
  if (Date.now() < pausedUntil) return v;
  try {
    const tok = process.env.META_USER_TOKEN;
    const r = await fetch(G + "/" + adId + "?fields=name,creative{thumbnail_url,image_url,title,body}&access_token=" + tok);
    const j = await r.json();
    if (j.error && isLimit(j.error)) { limitHit(j.error); return v; }
    if (!j.error) {
      const c = j.creative || {};
      v = { id: adId, name: j.name || c.title || "", img: c.image_url || c.thumbnail_url || "", text: c.body || "" };
    }
  } catch (e) {}
  adCache.set(adId, v);
  return v;
}

const crypto = require("crypto");
const b64 = s => Buffer.from(s).toString("base64url");
function sign(email, days) {
  const p = b64(JSON.stringify({ e: email, x: Date.now() + days * 864e5 }));
  const s = crypto.createHmac("sha256", process.env.SESSION_SECRET || "").update(p).digest("base64url");
  return p + "." + s;
}
function verifyTok(t) {
  try {
    const [p, s] = String(t || "").split(".");
    const good = crypto.createHmac("sha256", process.env.SESSION_SECRET || "").update(p).digest("base64url");
    if (!p || !s || s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return null;
    const o = JSON.parse(Buffer.from(p, "base64url").toString());
    return o.x > Date.now() ? o : null;
  } catch (e) { return null; }
}
// Lock is ON when SESSION_SECRET is set (Gmail login). APP_KEY (old PIN) still works as a fallback.
function auth(req, res) {
  const secret = process.env.SESSION_SECRET, k = process.env.APP_KEY;
  if (!secret && !k) return true;
  const h = String(req.headers.authorization || "").replace(/^Bearer /, "");
  if (secret && verifyTok(h)) return true;
  if (k && req.headers["x-key"] === k) return true;
  res.status(401).json({ error: "locked" });
  return false;
}

function buildSources(pages) {
  const out = [];
  for (const p of pages) {
    out.push({ key: p.id + ":fb", p, ch: "fb", label: p.name, self: [p.id], q: "" });
    const ig = p.instagram_business_account;
    if (ig) out.push({ key: p.id + ":ig", p, ch: "ig", label: "@" + (ig.username || p.name), self: [ig.id, p.id], q: "&platform=instagram" });
  }
  return out;
}

module.exports = { isLimit, limitHit, checkPause, sign, buildSources, G, g, getPages, ago, clock, MSG_FIELDS, mapMsg, profile, adInfo, auth };
