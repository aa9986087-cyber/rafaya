// «دوري أبطال الجوف» inside the real game (the owner, 18 Dec 2026: «ابي اشوف شلون اللعبه فعلا عشان اعرف وش ناقص»): the season
// lives on the game's server (src/cup, POST /api/world/cup) with real towns only. main.js loads this module only when the server
// says the cup is open to this player (the developer's town, or whoever the owner opens it to from the control panel).
// The tournament centre (cup/center.html) asks through cupServe below. cup/ comes from trials/jouf/site.mjs (its branch).
import { $, S, sheet, worldMode, visiting, playing, worldNow, leaveVisit } from "./main.js";
import { WARX, warPoll, startTargeting, stopFollow, followTown, feedLive } from "./ui-war.js";
import { NAME_KEEP, toast } from "./ui-build.js";
import { newGame, idx, pack } from "./sim.js";
import { B } from "./data.js";
import { sfx } from "./sound.js";
import { me, api } from "./ui-online.js";

const BASE = "cup/";
const TOKEN = "static";
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// the centre's /api/… calls go to the game's server as this player (his name and key)
globalThis.CUP_POLL = 4000;
globalThis.cupServe = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url, location.href), id = me();
  const req = { method: (init.method || "GET").toUpperCase(), path: url.pathname.slice(url.pathname.indexOf("/api/")), query: url.search.slice(1), text: init.body || "" };
  let r;
  try { r = await api("/world/cup", { name: id?.name, secret: id?.secret, req }); } catch { r = { error: "ما قدرت أوصل للسيرفر" }; }
  const reply = r?.reply ?? { error: r?.error || (r?.open === false ? "البطولة مقفلة" : "ما زبط") };
  return new Response(JSON.stringify(reply), { status: r?.status || (r?.open === false ? 403 : 503), headers: { "content-type": "application/json" } });
};
const serve = async (path, body) => {
  const r = await globalThis.cupServe(path, body ? { method: "POST", headers: { "content-type": "application/json", "x-jouf-session": TOKEN }, body: JSON.stringify(body) } : { headers: { "x-jouf-session": TOKEN } });
  return r.json();
};

const css = document.createElement("link");
css.rel = "stylesheet"; css.href = BASE + "city.css";
document.head.append(css);
NAME_KEEP.add("joufCup"); NAME_KEEP.add("joufCenter"); NAME_KEEP.add("joufMake");

const cup = document.createElement("button");
cup.id = "joufCup"; cup.type = "button";
cup.setAttribute("aria-label", "دوري أبطال الجوف");
cup.innerHTML = `<img src="${BASE}mark.svg" alt="">البطولة`;
$("game").append(cup);

// the centre over the town; only the attack goes back to the game («ادخل ديرتها وهاجم»)
const center = document.createElement("div");
center.id = "joufCenter"; center.hidden = true;
center.innerHTML = '<iframe title="دوري أبطال الجوف" src="about:blank"></iframe>';
document.body.append(center);
const frame = center.querySelector("iframe");
function openCenter() {
  if (!worldMode || visiting || !playing) return;
  if (!frame.src.includes("embed")) frame.src = BASE + "center.html?embed=1#embed";
  center.hidden = false;
  document.body.classList.add("cup-open");
}
function unzoom() {
  const v = document.querySelector("meta[name=viewport]");
  if (!v || !globalThis.visualViewport || visualViewport.scale < 1.01) return;
  const c = v.content; v.content = c + ", minimum-scale=1"; requestAnimationFrame(() => { v.content = c; });
}
function closeCenter() { center.hidden = true; document.body.classList.remove("cup-open"); unzoom(); readGate(); }
cup.onclick = () => { sfx.tap(); openCenter(); };

// «أنشئ تحالفك» under the cup until the alliance is complete: pay in the Telegram bot, the developer confirms it
const make = document.createElement("button");
make.id = "joufMake"; make.type = "button"; make.hidden = true; make.textContent = "أنشئ تحالفك";
$("game").append(make);
let gate = null; // {city, paid, bot}
async function readGate() {
  try {
    const s = (await serve("/api/state")).state;
    const p = s?.players.find((x) => x.id === s.me), t = p && s.teams.find((x) => x.members.includes(p.id));
    gate = p && !(t && t.members.length >= 2) ? { city: p.city, paid: !!s.allyPaid, bot: s.payBot } : null;
  } catch { gate = null; }
  make.hidden = !gate;
  make.textContent = gate?.paid ? "كمّل تحالفك" : "أنشئ تحالفك";
}
make.onclick = () => {
  sfx.tap();
  if (!gate) return;
  if (gate.paid) { openCenter(); return; }
  sheet(`<div id="joufPay"><h2>أنشئ تحالفك</h2>
    <p>البطولة تنفتح لك بعد ما تنشئ تحالفك:</p>
    <ol><li>اضغط الزر تحت وادخل بوت التلقرام</li><li>اكتب اسم ديرتك هناك: <b>«${esc(gate.city)}»</b></li><li>ادفع رسوم إنشاء التحالف</li>
      <li>بعد ما يتأكد الدفع افتح البطولة: تسمّي تحالفك وتختار شعاره وتدعو عضوك</li></ol>
    <a class="payGo" href="${esc(gate.bot)}" target="_blank" rel="noopener noreferrer">أنشئ تحالفك عبر التلقرام</a>
    <small>عندك دعوة من تحالف؟ افتح البطولة وانضم بدون دفع.</small></div>`, "cupPay");
};

// ---------- the raid and «تابع»: the match's war, answered by the cup's server as the player's own city ----------
let raid = null; // {match, city, token, plot, cities, delta, entering, scene}
let watch = null; // {match, token, city, plot, cities, first}
const cupCall = async (what, body, on = raid) => {
  const data = await serve("/api/game", { what, body: { match: on.match, ...body } });
  if (data.error) throw new Error(data.error);
  return data;
};
const TIMES = ["launchAt", "arriveAt", "doneAt", "at", "until", "ready", "since", "warStart", "reveal"];
function onClock(o, d) {
  if (!o || typeof o !== "object") return o;
  if (Array.isArray(o)) { o.forEach((x) => onClock(x, d)); return o; }
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (TIMES.includes(k) && Number.isFinite(v) && v > 1e12 && v < 8e15) o[k] = v + d;
    else if (v && typeof v === "object") onClock(v, d);
  }
  return o;
}
const timed = (r) => { if (Number.isFinite(r.now)) { const d = worldNow() - r.now; if (raid) raid.delta = d; onClock(r, d); r.now = worldNow(); } return r; };
function townOf(c) {
  const s = newGame(c.plot, { name: c.town, site: "world", terrain: "plain" });
  s.world = { plot: c.plot, owner: c.owner, start: s.day };
  s.era = c.era; s.pop = c.pop;
  for (const t of s.tiles) { t.t = "sand"; delete t.b; } // only the cup city's buildings
  for (const b of c.list) {
    const t = s.tiles[idx(b.x, b.y)];
    if (!t) continue;
    t.b = { id: b.id, lvl: b.lvl || 0, res: b.res || 0, cond: 100, ...(b.wd ? { wd: b.wd } : {}), ...(b.flat ? { flat: true } : {}) };
    const span = B[b.id]?.span || 1;
    if (span > 1) { t.b.span = span; for (let dy = 0; dy < span; dy++) for (let dx = 0; dx < span; dx++) if ((dx || dy) && s.tiles[idx(b.x + dx, b.y + dy)]) s.tiles[idx(b.x + dx, b.y + dy)].b = { id: "decopart", of: idx(b.x, b.y), cond: 100 }; }
  }
  return s;
}
const townReply = (c) => ({
  town: { plot: c.plot, owner: c.owner, town: c.town, terrain: "plain", pop: c.pop, happy: 60, money: 0, era: c.era, updated: Date.now(), snapshot: pack(townOf(c)) }, comments: [],
  damage: c.list.filter((b) => b.wd || b.flat).map((b) => ({ x: b.x, y: b.y, wd: b.flat ? 100 : b.wd, flat: b.flat, bid: b.id })),
});
// api() asks this first (js/ui-online.js); undefined = the game's own server answers
globalThis.RAFAYA_CUP = async (path, body) => {
  if (watch && !raid) {
    if (path === "/world/war/watch" && body?.plot === watch.plot) {
      const r = timed(await cupCall("watch", { city: watch.city }, watch));
      if (watch.first) {
        watch.first = false;
        const done = r.ops.filter((o) => o.status === "done"), lastAt = Math.max(0, ...done.map((o) => o.doneAt || 0)), last = done.find((o) => (o.doneAt || 0) === lastAt);
        if (last) { r.ops = r.ops.filter((o) => !(o === last || (last.salvo && o.salvo === last.salvo))); setTimeout(() => WARX.follow?.plot === watch?.plot && feedLive([watch.plot]), 1500); }
      }
      return r;
    }
    const town = /^\/world\/town\/(\d+)$/.exec(path), c = town && watch.cities.find((x) => x.plot === +town[1]);
    if (c) return townReply(await cupCall("town", { city: c.id, watch: true }, watch));
  }
  if (raid) try {
    const war = /^\/world\/war\/(\w+)/.exec(path)?.[1];
    if (war === "state") return timed(await cupCall("state", {}));
    if (war === "op") return timed(await cupCall("op", { op: body.op }));
    if (["salvo", "air", "navy", "buy"].includes(war)) return timed(await cupCall(war, body));
    if (war === "aim") return { ok: true };
    if (war && war !== "settings") return { error: war === "repair" ? "بالبطولة: إصلاح مدينتك من مركز البطولة" : "بالبطولة: هذا من مركز البطولة" };
    const town = /^\/world\/town\/(\d+)$/.exec(path), c = town && raid.cities?.find((x) => x.plot === +town[1]);
    if (c) return townReply(await cupCall("town", { city: c.id, watch: c.id !== raid.city }));
  } catch (e) { return { error: e.message }; }
  return undefined;
};
async function startWatch({ match, city, token }) {
  if (!worldMode || !playing) return;
  closeCenter();
  if (raid) await endRaid();
  if (visiting) leaveVisit();
  const on = { match, token, city };
  try {
    const st = await cupCall("state", {}, on);
    const c = st.cup.cities.find((x) => x.id === city);
    if (!c) throw new Error("ما لقيت المدينة");
    watch = { ...on, plot: c.plot, cities: st.cup.cities, first: true };
    if (WARX.follow) stopFollow(true);
    followTown(c.plot, c.city);
  } catch (e) { watch = null; toast(e.message, "bad"); }
}
setInterval(() => { if (watch && WARX.follow?.plot !== watch.plot) watch = null; }, 1500);
async function startRaid({ match, city, token }) {
  if (!worldMode || !playing) return;
  closeCenter();
  if (WARX.follow) stopFollow(true);
  if (visiting) leaveVisit();
  raid = { match, city, token, plot: null, delta: 0 };
  try {
    const st = await cupCall("state", {});
    const enemy = st.cup.cities.find((x) => x.id === city);
    if (!enemy) throw new Error("هذي مو مدينة خصمك");
    raid.plot = enemy.plot; raid.cities = st.cup.cities;
    WARX.st = null;
    raid.entering = true;
    await warPoll(true);
    await startTargeting(enemy.plot);
    if (raid) raid.entering = false;
    if (!visiting) throw new Error("ما قدرنا ندخل ديرة الخصم");
    toast(`⚔️ بطولة الجوف: أنت بديرة «${enemy.city}». حدد المباني واطلق`, "");
  } catch (e) { endRaid(); toast(e.message, "bad"); }
}
async function endRaid() {
  if (!raid) return;
  unzoom();
  raid = null;
  WARX.st = null;
  await warPoll(true).catch(() => {});
}
setInterval(() => {
  if (!raid || !raid.plot || raid.entering) return;
  if (WARX.scene || document.body.classList.contains("war-scene")) { raid.scene = true; return; }
  if (visiting || document.body.classList.contains("targeting")) return;
  if (raid.scene) { raid.scene = false; raid.entering = true; const r = raid; startTargeting(raid.plot).catch(() => {}).finally(() => { r.entering = false; }); return; }
  endRaid();
}, 1500);
globalThis.visualViewport?.addEventListener("resize", () => { if (!center.hidden || raid || watch) return; unzoom(); });
addEventListener("message", (e) => {
  if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
  if (e.data?.cupClose) { sfx.tap(); closeCenter(); return; }
  // a real match (the game's own war): «هاجمها» goes into that town to aim, as in any war; «تابعها» follows its strikes
  const hit = e.data?.cupHit, look = e.data?.cupFollow;
  if (hit && Number.isInteger(hit.plot)) { sfx.tap(); closeCenter(); if (visiting) leaveVisit(); WARX.st = null; warPoll(true).catch(() => {}).finally(() => startTargeting(hit.plot).catch((err) => toast(err.message, "bad"))); return; }
  if (look && Number.isInteger(look.plot)) { sfx.tap(); closeCenter(); if (WARX.follow) stopFollow(true); followTown(look.plot, String(look.city || "").slice(0, 40)); return; }
  const r = e.data?.cupRaid;
  if (r && typeof r.match === "string" && typeof r.city === "string" && typeof r.token === "string") startRaid(r);
  const w = e.data?.cupWatch;
  if (w && typeof w.match === "string" && typeof w.city === "string" && typeof w.token === "string") startWatch(w);
});

readGate();
setInterval(() => { if (worldMode && playing && center.hidden) readGate(); }, 15000);
