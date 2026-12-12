const G = "https://graph.facebook.com/v21.0";
let cache = null;

async function g(path, token, opts) {
  const sep = path.includes("?") ? "&" : "?";
  const r = await fetch(G + path + (opts && opts.body ? "" : sep + "access_token=" + token), opts);
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j;
}

// All pages (and linked Instagram accounts) the token owner manages
async function getPages() {
  if (cache && Date.now() - cache.t < 600000) return cache.v;
  const tok = process.env.META_USER_TOKEN;
  if (!tok) throw new Error("META_USER_TOKEN missing");
  let url = G + "/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100&access_token=" + tok;
  const out = [];
  while (url) {
    const j = await (await fetch(url)).json();
    if (j.error) throw new Error(j.error.message);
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

const MSG_FIELDS = "id,message,from,created_time,attachments.limit(50){mime_type,name,image_data,video_data,file_url}";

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
  return res;
}

const profCache = new Map();
async function profile(id, token) {
  const hit = profCache.get(id);
  if (hit && Date.now() - hit.t < 3600000) return hit.v;
  let v = {};
  for (const f of ["name,profile_pic", "name,username,profile_pic", "name"]) {
    try {
      const r = await fetch(G + "/" + id + "?fields=" + f + "&access_token=" + token);
      const j = await r.json();
      if (!j.error) { v = { name: j.name || j.username || "", pic: j.profile_pic || "" }; break; }
    } catch (e) {}
  }
  profCache.set(id, { t: Date.now(), v });
  return v;
}

module.exports = { G, g, getPages, ago, clock, MSG_FIELDS, mapMsg, profile };
