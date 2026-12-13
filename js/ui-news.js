import { helpButton, helpHeading } from "./ui-help.js";
// نشرة الرافعية (solo) and نشرة الجوف (the world bulletin).
// Moved out of js/main.js as it was (nothing changed in it); main.js and the modules import each other's names.
import { $, A, HOUR_MS, S, ar, arrange, closeSheet, inspect, money, quartersSheet, refresh, save, sheet, sheetFor, store, tool, visitTown, world, worldMapSheet, worldMode, worldNow } from "./main.js";
import { showWhatsNewDot, wnMarkAll, wnUnseen } from "./ui-whatsnew.js";
import { statePlotPay, withFlags, updateGuide } from "./ui-jouf.js";
import { statePlotPrice, JOUF } from "./jouf.js";
import { plotPriceOf, buyPlot, plotBlocker, dayOf, decide, districtName, districtOf, hourOf, hoursToElection, optionCost, owns, plotAt, plotPrice, seasonOf, startResearch, voteShare, worldEventsAt } from "./sim.js";
import { FIX_HINT, answerPost, decisionReaction, followUps, moodOf, replyOptions, topicName, writePosts } from "./news.js";
import { B, DEV_PLOT, DECISIONS, ELECTION_GRANT, ERAS, HOURS, MAP_SIZE as N, PLOTS, PRAYERS, SEASONS, SEASON_DAYS, TECH } from "./data.js";
import { floatAt, row, toast } from "./ui-build.js";
import { LIVE, api } from "./ui-online.js";
import { WHATS_NEW } from "./whats-new.js";
import { sfx } from "./sound.js";
import { MEDALS } from "./war.js";
import { medalSvg } from "./icons.js";
import { warNow, fmtLeft, WARX, warPoll } from "./ui-war.js";
import { regionSheet } from "./ui-region.js";
import { wantedBoardHtml, onMeHtml, bindBounty } from "./ui-bounty.js";

export function addPosts(posts) {
  if (!posts.length) return;
  // the town's own bulletin keeps a whole day (the owner, 29 Nov 2026): every post of the last 24 hours, at least the last 50
  const now = Date.now(), fresh = posts.map((x) => ({ ...x, at: x.at || now }));
  S.news = [...fresh, ...(S.news || [])].filter((x, i) => i < 50 || now - (x.at || 0) < 24 * 3600000).slice(0, 400);
  S.newsUnread = (S.newsUnread || 0) + posts.length;
  showNewsCount();
  if (sheetFor === "news") newsSheet();
}
export function showNewsCount() {
  const n = (S.newsUnread || 0) + (worldMode ? wnewsUnread() : 0) + (() => { try { return wnUnseen(worldMode ? "world" : "solo").length; } catch { return 0; } })(); // (before the updates list is set up: none)
  $("newsCount").hidden = !n;
  $("newsCount").textContent = ar(Math.min(n, 9)) + (n > 9 ? "+" : "");
}
export function hourNews(msgs) {
  const season = seasonOf(S.day);
  const big = msgs.some((m) => ["event", "season"].includes(m.kind));
  const posts = followUps(S, A, season);
  // People speak up twice a day (morning and evening), a little more in a big city; big news brings one more.
  const hour = hourOf(S.day);
  if (hour === 9 || hour === 19) posts.push(...writePosts(S, A, season, Math.min(2, 1 + Math.floor(S.pop / 1500))));
  else if (big) posts.push(...writePosts(S, A, season, 1));
  addPosts(posts);
}
export const moodTag = (m) => (m < 0 ? `<i class="mood bad">زعلان</i>` : m > 0 ? `<i class="mood good">مبسوط</i>` : `<i class="mood ask">يطالب</i>`);
/** Who wrote a post (old saves only have the kind of person). */
export const personOf = (p) => p.person || { name: "واحد من الأهالي", role: "", area: "" };
/**
 * «📍 وين؟» buttons for the quarters a text names (the longest names first, so «الحارة الشمالية
 * الغربية» is not also read as «الحارة الشمالية»).
 */
export function districtLinks(...texts) {
  let text = texts.filter(Boolean).join(" ");
  const names = Array.from({ length: 9 }, (_, d) => ({ d, name: districtName(S, d) })).sort((p, q) => q.name.length - p.name.length);
  const found = [];
  for (const { d, name } of names) if (text.includes(name)) { found.push({ d, name }); text = text.split(name).join(" "); }
  return found.map(({ d, name }) => `<button class="home-btn" type="button" data-district="${d}">📍 وين ${name}؟</button>`).join("");
}
/** Show a quarter on the map: the camera goes there and its land lights up for a few seconds. */
export function showDistrict(d) {
  closeSheet();
  const values = new Float32Array(N * N);
  let sx = 0, sy = 0, n = 0, hx = 0, hy = 0, homes = 0;
  for (let i = 0; i < N * N; i++) {
    if (districtOf(i) !== d || !owns(S, i % N, Math.floor(i / N))) continue;
    values[i] = 1; sx += i % N; sy += Math.floor(i / N); n++;
    if (S.tiles[i].b?.id === "house") { hx += i % N; hy += Math.floor(i / N); homes++; }
  }
  if (!n) return;
  const cx = Math.round(homes ? hx / homes : sx / n), cy = Math.round(homes ? hy / homes : sy / n);
  world.setOverlay(values, "#ff8a00", 0.55);
  world.focus(cx, cy); world.view.zoom = Math.min(world.view.zoom, 0.8); world.updateCamera();
  setTimeout(() => floatAt(cx, cy, `📍 ${districtName(S, d)}`, "up"), 300);
  toast(`📍 هذي ${districtName(S, d)}: المربعات المضيئة`, "");
  clearTimeout(showDistrict.t);
  showDistrict.t = setTimeout(() => { if (!tool && !arrange) world.setOverlay(null); }, 8000);
}
export function postHtml(p) {
  const r = personOf(p);
  const when = `اليوم ${ar(dayOf(p.day))} · ${ar(hourOf(p.day))}:٠٠`;
  return `<article class="post" data-post="${p.id}">
    <div class="post-head"><div><b>${r.name}</b><small>${[r.role, r.area, when].filter(Boolean).join(" · ")}</small></div>${moodTag(p.mood)}</div>
    <p>${p.text}</p>
    ${p.ref ? refHtml(p) : p.mood < 0 && FIX_HINT[p.topic] && !p.answered ? `<div class="pfix">💡 وش يبي: ${FIX_HINT[p.topic]}</div>` : ""}
    ${(p.replies || []).map((m) => `<div class="reply ${m.from}"><b>${m.from === "mayor" ? "العمدة" : m.person ? m.person.name : r.name}</b>${m.person?.role ? `<small> (${m.person.role})</small>` : ""} ${m.text}</div>`).join("")}
    ${p.person?.home != null && S.tiles[p.person.home]?.b?.id === "house" ? `<button class="home-btn" type="button" data-home="${p.person.home}">📍 بيته</button>` : ""}${districtLinks(p.text, p.ref?.asked)}
    <div class="post-foot"><span>👥 ${ar(p.likes || 1)} ${(p.likes || 1) > 10 ? "من الأهالي" : ""} يوافقونه</span>${p.answered ? `<span class="answered ${p.change > 0 ? "up" : p.change < 0 ? "down" : ""}">${p.change > 0 ? "الناس ارتاحوا" : p.change < 0 ? "الناس زعلوا" : "بيرجع لك بكرة"}</span>` : ""}</div>
    ${p.answered || p.id.startsWith("d-") ? "" : `<div class="answers">${replyOptions(p).map((o) => `<button type="button" class="ans ${o.tone || o.kind}" data-post="${p.id}" data-kind="${o.kind}">${o.label}</button>`).join("")}</div>`}
  </article>`;
}
/** The promise (or the "we'll see") a follow-up post is about: what they asked, what the mayor said, and when. */
export function refHtml(p) {
  const r = p.ref, when = r.day != null ? `اليوم ${ar(dayOf(r.day))} · ${ar(hourOf(r.day))}:٠٠` : "";
  return `<div class="pref">
    ${r.asked ? `<div><small>طلبهم ${when ? `(${when})` : ""}</small><q>${r.asked}</q></div>` : ""}
    <div><small>${r.calm ? "رديت عليهم" : "وعدك لهم"}</small><b>«${r.said}»</b></div>
    ${p.mood < 0 && FIX_HINT[p.topic] ? `<div class="pfix">🛠️ عشان توفي: ${FIX_HINT[p.topic]}</div>` : ""}
  </div>`;
}
/** Promises the mayor has made that are still open, and people waiting for a real answer. */
export function promisesHtml() {
  const open = (S.promises || []).map((p) => {
    const left = 48 - (S.day - p.day), name = p.person?.name || "واحد من الأهالي";
    return `<div class="prom ${left <= 0 ? "late" : ""}"><div class="prom-top"><b>${topicName(p.topic)}</b><small>${left > 0 ? `باقي ${ar(left)} ساعة قبل لا يذكّرونك` : "تأخرت عليهم!"}</small></div>
      <small>وعدت ${name}${p.person?.area ? ` ${p.person.area}` : ""}: «${p.said}»</small>
      ${FIX_HINT[p.topic] ? `<div class="pfix">🛠️ ${FIX_HINT[p.topic]}</div>` : ""}${districtLinks(p.asked, p.text, p.person?.area)}</div>`;
  });
  const waiting = (S.comebacks || []).map((c) => `<div class="prom calm"><div class="prom-top"><b>${topicName(c.topic)}</b><small>بيرجعون لك بعد ${ar(Math.max(1, c.at - S.day))} ساعة</small></div><small>قلت لـ${c.person?.name || "واحد من الأهالي"}: «إن شاء الله، نشوف»</small></div>`);
  if (!open.length && !waiting.length) return "";
  return `<details class="proms" open><summary>🤝 وعودك (${ar(open.length)})${waiting.length ? ` · ينتظرون جواب (${ar(waiting.length)})` : ""}</summary>${open.join("")}${waiting.join("")}</details>`;
}
export function newsSheet() {
  if (WNEWS.tab === "updates") { updatesNewsSheet(); return; }
  if (worldMode && WNEWS.tab === "world") { worldNewsSheet(); return; }
  if (worldMode && WNEWS.tab === "records") { recordsSheet(); return; }
  S.newsUnread = 0; showNewsCount();
  const posts = S.news || [];
  const trust = Math.round(moodOf(S, null));
  sheet(`${newsTabs("town")}<div class="news-head"><h2>نشرة الرافعية</h2><p>وش يقولون أهل الرافعية عن بلدهم. اختار ردك: الوعد يريّحهم بس لازم توفي، و«نشوف» يرجعون لك بعدها، والرفض يزعّلهم. الثقة تنزل شوي كل يوم لحالها، والشكوى اللي تبقى يوم بلا رد تنقصها.</p>
    <div class="trust"><span>ثقة الأهالي بالعمدة</span><i class="bar"><i style="width:${trust}%" class="${trust < 45 ? "low" : ""}"></i></i><b>${ar(trust)}٪</b></div></div>
    ${promisesHtml()}
    <div class="feed">${posts.length ? posts.slice(0, WNEWS.townShow || 40).map(postHtml).join("") : `<p class="empty">للحين ما أحد كتب شي. الناس يتكلمون كل كم ساعة.</p>`}</div>
    ${posts.length > (WNEWS.townShow || 40) ? `<button type="button" class="btn block" id="postsMore">📰 منشورات أقدم (${ar(posts.length - (WNEWS.townShow || 40))})</button>` : ""}`, "news");
  $("postsMore")?.addEventListener("click", () => { sfx.tap(); WNEWS.townShow = (WNEWS.townShow || 40) + 40; newsSheet(); });
  bindNewsTabs();
  $("sheetBody").querySelectorAll("[data-kind]").forEach((b) => b.addEventListener("click", () => answer(b.dataset.post, b.dataset.kind)));
  $("sheetBody").querySelectorAll("[data-home]").forEach((b) => b.addEventListener("click", () => {
    const i = Number(b.dataset.home);
    closeSheet(); world.focus(i % N, Math.floor(i / N)); world.view.zoom = Math.max(world.view.zoom, 1.4); world.updateCamera();
    setTimeout(() => { inspect(i % N, Math.floor(i / N)); }, 350);
  }));
}
export const WNEWS = { items: [], polled: 0, busy: false, tab: "town", map: null };
export const wnewsSeen = () => Number(store.get("rafaya-wnews-seen") || 0);
export const wnewsUnread = () => WNEWS.items.filter((x) => x.id > wnewsSeen() && x.plot !== S.world?.plot).length;
export async function wnewsPoll(force) {
  if (!worldMode || WNEWS.busy || (!force && Date.now() - WNEWS.polled < (LIVE.ok ? 600000 : 60000))) return; // live: the server tells us
  WNEWS.busy = true; WNEWS.polled = Date.now();
  try { const r = await api("/world/news"); WNEWS.items = r.items || []; } catch { /* the next time */ }
  WNEWS.busy = false;
  showNewsCount();
}
/** The news sheet's tabs: the town's news, al-Jouf's (world only) and the game's updates. */
export function newsTabs(on) {
  const mode = worldMode ? "world" : "solo", n = worldMode ? wnewsUnread() : 0, up = wnUnseen(mode).length;
  const tabs = [
    ["town", "📰", worldMode ? "مدينتي" : "القرية", S.newsUnread],
    ...(worldMode ? [["world", "🌍", "الجوف", n], ["records", "🏆", "السجلات", 0]] : []),
    ["updates", "✨", "التحديثات", up],
  ];
  return `<div class="wn-tabs" style="--news-tabs:${tabs.length}">${tabs.map(([key, icon, name, unread]) =>
    `<button type="button" class="btn${on === key ? " go" : ""}" data-ntab="${key}"><span aria-hidden="true">${icon}</span><span class="wn-tab-label">${name}</span>${unread && on !== key ? '<i class="dot"></i>' : ""}</button>`
  ).join("")}</div>`;
}
/** The updates tab: what changed in the game for this mode, newest first (the new ones marked). */
export function updatesNewsSheet() {
  const mode = worldMode ? "world" : "solo", fresh = new Set(wnUnseen(mode).map(([, , t]) => t));
  const list = WHATS_NEW.items.filter(([m]) => m === mode || m === "both");
  wnMarkAll(mode); showWhatsNewDot(); showNewsCount();
  sheet(`${newsTabs("updates")}<div class="news-head"><h2>✨ التحديثات</h2><p>وش تغيّر ${mode === "world" ? "بعالم الجوف" : "باللعب الفردي"}، الأحدث فوق.</p></div>
    <div class="rows">${list.map(([, icon, title, text, guide]) => `<div class="row wn"><b class="wn-i">${icon}</b><span><b>${title}${fresh.has(title) ? ' <small class="new-tag">جديد</small>' : ""}</b><small>${text}</small>${guide ? `<button class="btn go wn-guide" type="button" data-guide="${guide}">📖 الشرح الكامل</button>` : ""}</span></div>`).join("")}</div>`, "news-up");
  bindNewsTabs();
  $("sheetBody").querySelectorAll("[data-guide]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); updateGuide(b.dataset.guide, updatesNewsSheet); })); // the explainer, any time
}
export function bindNewsTabs() {
  $("sheetBody").querySelectorAll("[data-ntab]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); WNEWS.tab = b.dataset.ntab; newsSheet(); }));
}
/** The weather and the calendar are the same for every town in al-Jouf: what is on now and what comes in the next two days. */
export function worldForecast() {
  const h = S.day, now = worldEventsAt(h), seen = new Set(now.map((e) => `${e.id}:${e.start}`)), soon = [];
  for (let k = 1; k <= 48; k++) for (const e of worldEventsAt(h + k)) {
    const key = `${e.id}:${e.start}`;
    if (!seen.has(key)) { seen.add(key); soon.push({ ...e, in: k }); }
  }
  const icon = (id) => ({ rain: "🌧️", dust: "🌪️", heat: "🔥", cold: "❄️", locust: "🦗", drought: "🏜️", dates: "🌴", ramadan: "🌙", eid: "🎉", adha: "🐑" })[id] || "📅";
  const left = (e) => e.end - h;
  return `${now.length ? now.map((e) => row(`${icon(e.id)} ${e.name} (الحين)`, `باقي ${ar(left(e))} ساعة`)).join("") : row("☀️ الجو", "هادي ما فيه شي")}
    ${soon.length ? soon.map((e) => row(`${icon(e.id)} ${e.name}`, `بعد ${ar(e.in)} ساعة`)).join("") : `<p class="hint">ما فيه شي متوقع بالـ٤٨ ساعة الجاية.</p>`}`;
}
export function agoText(at) {
  // World bulletin timestamps use the server's clock, which pauses during maintenance.
  const m = Math.max(0, Math.round((worldNow() - at) / 60000));
  return m < 1 ? "الحين" : m < 60 ? `قبل ${ar(m)} دقيقة` : m < 1440 ? `قبل ${ar(Math.round(m / 60))} ساعة` : `قبل ${ar(Math.round(m / 1440))} يوم`;
}
// ---------- the strikes of one war in one card (the owner, 28 Nov 2026): no line lost, the list kept short ----------

const DIG = (t) => String(t).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
/** A strike line of the bulletin: { a (attacker), b (hit), hit, dead, hurt } or null for any other news. */
function strikeOf(x) {
  const t = String(x.text);
  if (x.kind === "intercept") { const m = t.match(/دفاع «(.+?)» صدّ هجوم «(.+?)»/); return m ? { a: m[2], b: m[1], hit: 0 } : null; }
  if (x.kind !== "hit") return null;
  const m = t.match(/«(.+?)» (?:ضربت .+? في|سوّت .+? بالأرض في) «(.+?)»/); if (!m) return null;
  const n = DIG(t).match(/(\d+) وفاة و(\d+) إصابة/);
  return { a: m[1], b: m[2], hit: 1, dead: n ? Number(n[1]) : 0, hurt: n ? Number(n[2]) : 0 };
}
// Localize the counts in the bulletin while leaving town names exactly as their owners wrote them.
const worldNewsText = (text) => String(text).replace(/«[^»]*»|\d+/g, (part) => part.startsWith("«") ? part : ar(part));
/** The two towns a war line names (a war, its end, a truce or a peace), for «📊 نتيجة الحرب». */
const WAR_KINDS = new Set(["war", "victory", "draw", "truce", "peace"]);
const warPair = (x) => { if (!WAR_KINDS.has(x.kind)) return null; const n = [...new Set([...String(x.text).matchAll(/«([^»]+)»/g)].map((m) => m[1]))]; return n.length >= 2 ? [n[0], n[1]] : null; };
const scoreBtn = (a, b, at = 0) => `<button type="button" class="ws-btn" data-score="${encodeURIComponent(a)}|${encodeURIComponent(b)}" data-at="${Number(at) || 0}">📊 نتيجة الحرب</button>`;
const newsRow = (x, btn = true) => { const pr = btn && warPair(x); return `<div class="row wnews ${x.id > wnewsSeen() ? "new" : ""}"><span>${withFlags(worldNewsText(x.text))}${pr ? scoreBtn(pr[0], pr[1], x.at) : ""}</span><small>${agoText(x.at)}</small></div>`; };
/** The bulletin's lines, newest first: every war's strikes gathered in one card where its newest strike stands. */
export function newsRows(items) {
  const pairs = new Map();
  for (const x of items) { const st = strikeOf(x); if (!st) continue; const k = [st.a, st.b].sort().join("|"); if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push({ x, st }); }
  const done = new Set();
  return items.map((x) => {
    const st = strikeOf(x);
    if (!st) return newsRow(x);
    const k = [st.a, st.b].sort().join("|");
    if (done.has(k)) return "";
    done.add(k);
    const list = pairs.get(k), fresh = list.some((e) => e.x.id > wnewsSeen());
    // who struck whom: one line for each side that fired (the attacker first, then what came of it)
    const side = (from) => {
      const mine = list.filter((e) => e.st.a === from); if (!mine.length) return "";
      const hits = mine.filter((e) => e.st.hit).length, stopped = mine.length - hits, dead = mine.reduce((n, e) => n + (e.st.dead || 0), 0), hurt = mine.reduce((n, e) => n + (e.st.hurt || 0), 0);
      const to = mine[0].st.b;
      return `<small class="wn-side"><b>🚀 ${withFlags(`«${from}» ← «${to}»`)}</b> ${ar(mine.length)} ${mine.length === 1 ? "ضربة" : "ضربات"}: ${[hits ? `💥 ${ar(hits)} أصابت` : "", stopped ? `🛡️ ${ar(stopped)} انصدّت` : "", dead ? `⚰️ ${ar(dead)} وفاة` : "", hurt ? `🤕 ${ar(hurt)} إصابة` : ""].filter(Boolean).join(" · ")}</small>`;
    };
    const first = list[list.length - 1].st.a, other = first === list[list.length - 1].st.a ? list[list.length - 1].st.b : first;
    return `<details class="row wnews wn-war ${fresh ? "new" : ""}"><summary><span><b>🔥 ${withFlags(`حرب «${first}» على «${other}»`)}</b>${side(first)}${side(other)}</span>
        <small class="wn-meta">آخر ضربة ${agoText(list[0].x.at)} · <em>▾ ${ar(list.length)} ${list.length === 1 ? "خبر" : "أخبار"}</em></small>${scoreBtn(first, other, list[0].x.at)}</summary>
      <div class="wn-list">${list.map((e) => newsRow(e.x, false)).join("")}</div></details>`;
  }).join("");
}
/** «أقوى تحالف» (the owner, 30 Nov 2026): the top ranking of al-Jouf, above the two others and grander than them.
 * Only alliances that have fought are on it; until then the first place waits for them. */
function allyBoard() {
  if (JOUF.allyOff) return ""; // alliances are off (the owner, 6 Dec 2026)
  const list = WNEWS.allies || [], medal = ["🥇", "🥈", "🥉"];
  const towns = (a) => a.towns.map((t) => `<button type="button" class="linkish" data-goplot="${t.plot}">${t.town}</button>`).join(" · ");
  return `<div class="wn-board wn-ally"><div class="wa-crown" aria-hidden="true">⚔️</div><b class="wa-title">أقوى تحالف في الجوف</b>
    ${list.length ? `<ol>${list.map((a, i) => `<li class="wa-${i + 1}"><span class="wa-medal">${medal[i]}</span><span class="wa-body"><b><span class="wa-badge" style="--ac:${a.color || "#e0bd72"}">${a.badge || "🤝"}</span> «${a.name}»</b><small>${towns(a)}</small></span><span class="wa-wins"><b>${ar(a.wins)}</b><small>${a.wins === 1 ? "انتصار" : a.wins === 2 ? "انتصارين" : a.wins <= 10 ? "انتصارات" : "انتصار"}</small><em>💥 ${ar(a.hits || 0)} ضربة</em><em>🛡️ ${ar(a.intc || 0)} صد</em></span></li>`).join("")}</ol>`
      : `<p class="wa-wait">🥇 المركز الأول ينتظر أول تحالف يدخل الحرب وينتصر.</p>`}
  </div>`;
}
/** «سجل الأوسمة» (the owner, 3 Dec 2026): who holds each medal right now (this cycle's race), how long until it closes,
 * and the champions of the last cycles. When a cycle closes its champions take the medals and a new race starts. */
function medalBoard() {
  // simple (the owner, 4 Dec 2026: «حسيته معقد»): who holds each medal now, the time left, and who won before
  const b = WNEWS.medals;
  if (!b) return "";
  const mine = S.world?.plot, town = (t) => `<button type="button" class="linkish" data-goplot="${t.plot}">${t.town}</button>`;
  const cards = MEDALS.map((m) => {
    const top = (b.now?.[m.id] || [])[0], ok = top && top.n >= m.min, me = ok && top.plot === mine;
    return `<div class="mb-card ${ok ? "on" : ""} ${me ? "me" : ""}">${me ? `<i class="mb-tag">مدينتك</i>` : ""}${medalSvg(m.id, 46)}<b>${m.name}</b><small>${m.text}</small>
      ${ok ? `<span class="mb-who">${town(top)}</span><em>${ar(top.n)}</em>` : `<span class="mb-who off">مفتوح</span><em class="off">يحتاج ${ar(m.min)}</em>`}</div>`;
  }).join("");
  const past = (b.past || []).slice(0, 3).map((c) => `<div class="mb-prow"><span class="mb-cyc">الدورة ${ar(c.id)}</span><div>${MEDALS.map((m) => { const ch = c.champs?.[m.id]; return `<span class="mb-pc">${medalSvg(m.id, 22)}${ch ? town(ch) : "<i>—</i>"}</span>`; }).join("")}</div></div>`).join("");
  return `<div class="wn-board wn-medals"><div class="mb-top"><b class="wa-title">🏅 سجل الأوسمة</b><span class="mb-clock">🕒 باقي ${fmtLeft(b.end - warNow())}</span></div>
    <p class="mb-left">كل ٣ أيام: اللي ماسك الوسام بالنهاية ياخذه، وبعدها تبدأ دورة جديدة.</p>
    <div class="mb-grid">${cards}</div>${past ? `<div class="mb-hist"><b>🏆 فازوا قبل</b>${past}</div>` : ""}</div>`;
}
/** The map's tables (towns, alliances, medals) for the records tab: fetched with the news. */
const loadWorldMap = () => api("/world/map").then((r) => { WNEWS.map = r.plots || []; WNEWS.allies = r.allies || []; WNEWS.medals = r.medals || null; WNEWS.wanted = r.wanted || []; }).catch(() => {});
const goPlotLinks = () => { const mine = S.world?.plot; $("sheetBody").querySelectorAll("[data-goplot]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); const p = Number(b.dataset.goplot); if (p === mine) closeSheet(); else visitTown(p); })); };
/** The Jouf tab: the weather, then the news (the records moved to their own tab: the owner, 4 Dec 2026, the list got too long). */
export async function worldNewsSheet(refreshed) {
  sheet(`${newsTabs("world")}<div class="news-head">${helpHeading("🌍 نشرة الجوف", "news", "النشرة")}<p>اللي يصير بأرض الجوف كلها: الأجواء، والمدن، والحروب.</p></div>
    <div class="wn-weather"><b>🌦️ أجواء الجوف</b><div class="rows">${worldForecast()}</div></div>
    <h3>📰 الأخبار</h3>
    <div class="rows">${WNEWS.items.length ? newsRows(WNEWS.items.slice(0, WNEWS.show || 80)) : `<p class="hint">${refreshed ? "للحين ما صار شي بالجوف." : "نحمّل…"}</p>`}</div>
    ${WNEWS.items.length > (WNEWS.show || 80) ? `<button type="button" class="btn block" id="wnMore">📰 أخبار أقدم (${ar(WNEWS.items.length - (WNEWS.show || 80))})</button>` : ""}`, "wnews");
  $("wnMore")?.addEventListener("click", () => { sfx.tap(); WNEWS.show = (WNEWS.show || 80) + 80; worldNewsSheet(true); }); // the newest 80 first: the whole day at once was heavy on phones
  bindNewsTabs(); goPlotLinks();
  $("sheetBody").querySelectorAll("[data-score]").forEach((b) => b.addEventListener("pointerdown", () => { const [x, y] = b.dataset.score.split("|").map(decodeURIComponent); wsFetch(x, y); }, { passive: true })); // asked as the finger lands
  setTimeout(wsPrefetch, 400);
  $("sheetBody").querySelectorAll("[data-score]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); sfx.tap(); const [x, y] = b.dataset.score.split("|").map(decodeURIComponent); warScoreSheet(x, y, false, Number(b.dataset.at) || 0); }));
  if (WNEWS.items.length) store.set("rafaya-wnews-seen", String(WNEWS.items[0].id));
  showNewsCount();
  if (!refreshed) {
    await Promise.all([wnewsPoll(true), loadWorldMap()]);
    if (sheetFor === "wnews") worldNewsSheet(true);
  }
}
/**
 * «📊 نتيجة الحرب» (the owner, 8 Dec 2026): a war between two towns as the server judges it, for anyone reading the
 * bulletin: each side's harm (the less hurt wins), what each fired, what landed and what its defence stopped.
 */
/** A war's result asked ahead (the owner, 11 Dec 2026: the card waited on the trip to the server): kept a minute. */
const WS_CACHE = new Map();
function wsFetch(a, b) {
  const key = `${a}|${b}`, c = WS_CACHE.get(key);
  if (c && Date.now() - c.at < 60000) return c.p;
  const p = api(`/world/warscore/${encodeURIComponent(a)}/${encodeURIComponent(b)}`).catch(() => null);
  WS_CACHE.set(key, { at: Date.now(), p });
  p.then((r) => { if (!r || r.error) WS_CACHE.delete(key); });
  if (WS_CACHE.size > 40) WS_CACHE.delete(WS_CACHE.keys().next().value);
  return p;
}
/** The bulletin opened: the results of its newest wars are fetched quietly, so a tap shows one at once. */
function wsPrefetch() {
  const seen = new Set();
  for (const b of $("sheetBody")?.querySelectorAll("[data-score]") || []) {
    if (seen.size >= 6) break;
    if (seen.has(b.dataset.score)) continue;
    seen.add(b.dataset.score);
    const [x, y] = b.dataset.score.split("|").map(decodeURIComponent);
    wsFetch(x, y);
  }
}
async function warScoreSheet(a, b, again = false, lineAt = 0) {
  const key = `${a}|${b}`;
  if (again) WS_CACHE.delete(key); // a running war's minute refresh: fresh numbers
  const p = wsFetch(a, b);
  if (!again) { warScoreSheet.key = key; sheet(`<div class="ws"><div class="ws-load">📊 نجيب نتيجة الحرب…</div></div>`, "warscore"); }
  const r = await p;
  if (sheetFor !== "warscore" || warScoreSheet.key !== key) return; // closed, or another war opened meanwhile
  const back = `<button type="button" class="btn block" id="wsBack">↩️ رجوع للنشرة</button>`;
  if (!r || r.error) { sheet(`<div class="ws"><div class="ws-load">${r?.error || "ما قدرنا نجيب النتيجة، جرّب بعد شوي"}</div></div>${back}`, "warscore"); $("wsBack").addEventListener("click", () => { sfx.tap(); worldNewsSheet(true); }); return; }
  const mine = S.world?.plot, A0 = r.a, B0 = r.b, sa = r.side?.[A0.plot] || {}, sb = r.side?.[B0.plot] || {};
  const pa = sa.hurtPct || 0, pb = sb.hurtPct || 0;
  const lead = r.state === "over" ? r.winner : pa === pb ? null : pa < pb ? A0.plot : B0.plot;
  const pct = (n) => `${ar(Math.round(n * 10) / 10)}٪`;
  const old = r.state === "over" && lineAt > (r.warEnd || 0) + 3600000; // a peace after a long enmity: the war it shows is an old one (11 Dec 2026)
  const state = r.state === "war" ? `<span class="ws-state live">🔴 الحرب شغالة · باقي ${fmtLeft(r.warEnd - r.now)}</span>`
    : r.state === "soon" ? `<span class="ws-state soon">⏳ تبدأ بعد ${fmtLeft(r.warStart - r.now)}</span>`
    : `<span class="ws-state over">🏁 انتهت الحرب</span>`;
  const town = (t) => `<div class="ws-town ${lead === t.plot ? "lead" : ""}"><span class="ws-crown">${lead === t.plot ? (r.state === "over" ? "🏆" : "👑") : ""}</span><b>${withFlags(`«${t.town}»`)}</b>${t.plot === mine ? "<small>مدينتك</small>" : ""}</div>`;
  const bar = (t, v) => `<div class="ws-bar ${lead === t.plot ? "lead" : ""}"><span>${withFlags(`«${t.town}»`)}</span><i><em style="width:${Math.max(v ? 2 : 0, Math.min(100, v))}%"></em></i><b>${pct(v)}</b></div>`;
  const rowOf = (ic, label, x, y) => `<div class="ws-row"><b>${ar(x)}</b><span>${ic} ${label}</span><b>${ar(y)}</b></div>`;
  const winName = r.winner === A0.plot ? A0.town : r.winner === B0.plot ? B0.town : "";
  const result = r.state !== "over" ? (lead ? `👑 متقدمة الحين: «${lead === A0.plot ? A0.town : B0.town}» (ضررها أقل)` : "⚖️ متعادلين للحين")
    : r.how === "knockout" && r.restart ? `🔄 «${r.winner === A0.plot ? B0.town : A0.town}» بدأت من جديد وهي داخل الحرب: تنحسب ضربة قاضية، النصر لـ«${winName}»`
    : r.how === "knockout" ? `💥 ضربة قاضية: ضرر «${r.winner === A0.plot ? B0.town : A0.town}» وصل ١٠٠٪، النصر لـ«${winName}»`
    : r.how === "surrender" ? `🏳️ استسلمت «${r.gaveUp === A0.plot ? A0.town : B0.town}»: النصر لـ«${winName}»`
    : r.how === "time" ? `🏆 النصر لـ«${winName}»`
    : { calm: "🤝 تعادل: ٥ ساعات وضرر الطرفين تحت ٥٪", draw: "🤝 انتهت بالتعادل", truce: "🏳️ انتهت بهدنة", peace: "🕊️ انتهت بصلح", judging: "⏳ نحسب النتيجة…" }[r.how] || "🏁 انتهت";
  sheet(`<div class="ws">
      <div class="ws-top"><small>📊 نتيجة الحرب</small>${state}</div>
      <div class="ws-when">🗓️ بدت ${agoText(r.warStart)}${r.state === "over" ? ` · انتهت ${agoText(Math.min(r.warEnd || r.now, r.now))}` : ""}</div>
      ${old ? `<div class="ws-old">⚠️ ما صار بينهم حرب جديدة وقت هالخبر. هذي <b>آخر حرب</b> بينهم، وكانت قبله بوقت.</div>` : ""}
      <div class="ws-vs">${town(A0)}<div class="ws-x">VS</div>${town(B0)}</div>
      <div class="ws-sec"><h4>💥 نسبة الضرر</h4><small>الأقل ضرر هو الفايز</small>${bar(A0, pa)}${bar(B0, pb)}
        <details class="ws-how"><summary>❓ شلون تنحسب نسبة الضرر؟</summary><ul>
          <li>كل مبنى بالمدينة له <b>قيمة</b>: سعره مع تطويراته. الشوارع ما تنحسب.</li>
          <li>كل ضربة تصيب مبنى، ينحسب ضررها <b>من قيمته</b>: مبنى قيمته ١٠٠ ألف وتضرر ٥٠٪ = ٥٠ ألف ضرر، ولو صار ركام = قيمته كاملة.</li>
          <li><b>النسبة</b> = كل الضرر من بداية الحرب ÷ قيمة المدينة كلها.</li>
          <li>عشان كذا ضرب المباني الغالية (القصور والأبراج والمنشآت الكبيرة) يرفع النسبة أكثر بواجد من ضرب البيوت والخيام.</li>
          <li><b>الإصلاح ما ينقصها</b>: الضربة اللي وصلت تبقى محسوبة حتى لو تصلّح المبنى.</li>
          <li>الصاروخ اللي يصدّه الدفاع ما يحسب شي، والضربة على ركام ما تزيد شي.</li>
          <li>لا خلص وقت الحرب (يوم كامل): <b>الأقل نسبة يفوز</b>. ولو وصلت مدينة ٣٠٪ تقدر تستسلم وتنهي الحرب لعدوها.</li>
          <li><b>🤝 حرب بلا ضرب:</b> إذا مرّت <b>٥ ساعات</b> من بداية الحرب وضرر المدينتين كل وحدة تحت <b>٥٪</b>، تنتهي الحرب تعادل: ما أحد يفوز ولا يدفع، وما تنحسب من حروبك.</li>
          <li><b>🔒 وقت الهجوم:</b> إذا خصمك داخل مدينتك يحدد أهدافه أو ضرباته بالجو رايحة لك، مبانيك العسكرية ما تنشال ولا تنقل ولا تنهد لين يخلص الهجوم.</li>
          <li><b>💥 الضربة القاضية:</b> لو وصل ضرر مدينة <b>١٠٠٪</b> تنتهي الحرب على طول، وخصمها يفوز وياخذ جايزته ودنانيره.</li>
          <li><b>تذكير:</b> كل مدينة لها <b>حربين بس</b> بنفس الوقت. والحرب اللي تنتهي بدري (ضربة قاضية أو استسلام) تبقى محسوبة من الحربين لين يخلص يومها (٢٤ ساعة من بدايتها)، فما تقدر تعلن حرب ثالثة بمكانها.</li>
        </ul></details></div>
      ${warLineHtml(r, A0, B0, lead)}
      <div class="ws-sec ws-nums"><div class="ws-row ws-head"><b>${withFlags(`«${A0.town}»`)}</b><span></span><b>${withFlags(`«${B0.town}»`)}</b></div>
        ${rowOf("🚀", "أطلقت", sa.fired || 0, sb.fired || 0)}${rowOf("🎯", "أصابت", sa.landed || 0, sb.landed || 0)}${rowOf("🛡️", "صدّت", sb.stopped || 0, sa.stopped || 0)}</div>
      <div class="ws-result">${withFlags(result)}</div>
    </div>${back}`, "warscore");
  $("wsBack").addEventListener("click", () => { sfx.tap(); worldNewsSheet(true); });
  clearTimeout(warScoreSheet.t);
  if (r.state !== "over") warScoreSheet.t = setTimeout(() => { if (sheetFor === "warscore" && warScoreSheet.key === key) warScoreSheet(a, b, true, lineAt); }, 60000); // a running war: its numbers again each minute
}
/**
 * «📈 مجرى الحرب» (the owner, 10 Dec 2026): each side's harm hour by hour, two lines on one chart (the leader in gold),
 * so a war can be read as it went: who was ahead when, and when a town fell.
 */
function warLineHtml(r, A0, B0, lead) {
  const la = r.line?.[A0.plot], lb = r.line?.[B0.plot];
  if (!Array.isArray(la) || !Array.isArray(lb) || la.length < 2) return "";
  const n = Math.max(la.length, lb.length) - 1, W = 300, H = 120, L = 26, T = 8, R = 8, Bm = 20;
  const x = (k) => L + (W - L - R) * (k / n), y = (v) => T + (H - T - Bm) * (1 - Math.min(100, v) / 100);
  const path = (list) => list.map((v, k) => `${k ? "L" : "M"}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const col = (t) => (lead === t.plot || (lead == null && t === A0) ? "#f3d68a" : "#ff7a5c"); // the leader in gold
  const grid = [0, 50, 100].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="wl-grid"/><text x="${L - 4}" y="${y(v) + 3.5}" text-anchor="end" class="wl-t">${ar(v)}٪</text>`).join("");
  const hours = [0, Math.round(n / 2), n].filter((v, i, a) => a.indexOf(v) === i).map((k) => `<text x="${x(k)}" y="${H - 5}" text-anchor="middle" class="wl-t">${ar(k)}س</text>`).join("");
  const dot = (list, t) => `<circle cx="${x(list.length - 1)}" cy="${y(list[list.length - 1])}" r="3.5" fill="${col(t)}"/>`;
  const key = (t) => `<span><i style="background:${col(t)}"></i>${withFlags(`«${t.town}»`)}${lead === t.plot ? " 👑" : ""}</span>`;
  return `<details class="ws-sec ws-line"><summary>📈 مجرى الحرب <small>ضرر كل مدينة ساعة بساعة</small></summary>
    <svg class="wl-chart" viewBox="0 0 ${W} ${H}" dir="ltr" role="img" aria-label="ضرر المدينتين ساعة بساعة">${grid}${hours}
      <path d="${path(la)}" fill="none" stroke="${col(A0)}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
      <path d="${path(lb)}" fill="none" stroke="${col(B0)}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
      ${dot(la, A0)}${dot(lb, B0)}</svg>
    <div class="wl-key">${key(A0)}${key(B0)}</div></details>`;
}
/** The records tab: the strongest alliances, the medal record, the biggest and happiest towns. */
export async function recordsSheet(refreshed) {
  const ranked = (WNEWS.map || []).filter((t) => t.plot !== DEV_PLOT); // the developer's town is in no record (the owner, 9 Dec 2026)
  const big = ranked.slice().sort((p, q) => q.pop - p.pop).slice(0, 5), happy = ranked.filter((t) => t.pop >= 30).sort((p, q) => q.happy - p.happy).slice(0, 3);
  const mine = S.world?.plot;
  const town = (t) => `<button type="button" class="linkish" data-goplot="${t.plot}">«${t.town}»${t.plot === mine ? " (مدينتك)" : ""}</button>`;
  const mini = (list, val) => list.map((t, i) => `<li><span>${list.length > 1 ? `${ar(i + 1)}. ` : ""}${town(t)}</span><b>${val(t)}</b></li>`).join("");
  const boards = `${onMeHtml(WARX.st?.jouf?.bounty)}${wantedBoardHtml(WNEWS.wanted, mine)}${allyBoard()}${medalBoard()}
    ${big.length || happy.length ? `<div class="wn-boards">
      ${big.length ? `<div class="wn-board"><b>🏆 أكبر المدن</b><ol>${mini(big, (t) => `${money(t.pop)}<small>${ERAS[t.era]?.name || ""}</small>`)}</ol></div>` : ""}
      ${happy.length ? `<div class="wn-board"><b>😊 أسعد المدن</b><ol>${mini(happy, (t) => `${ar(t.happy)}٪`)}</ol></div>` : ""}</div>` : ""}`;
  sheet(`${newsTabs("records")}<div class="news-head">${helpHeading("🏆 السجلات", "bounty", "المطلوبين وصيد الرؤوس")}<p>المطلوبين، وأقوى التحالفات، وسجل الأوسمة، وأكبر المدن وأسعدها.</p></div>
    ${boards}`, "wrecords");
  bindNewsTabs(); goPlotLinks(); bindBounty($("sheetBody"), () => recordsSheet(true));
  if (!refreshed) { await Promise.all([loadWorldMap(), warPoll(true).catch(() => {})]); if (sheetFor === "wrecords") recordsSheet(true); }
}
/** The mayor answers a post with one of the offered replies. */
export function answer(id, kind) {
  const post = (S.news || []).find((p) => p.id === id);
  if (!post || post.answered) return;
  const label = replyOptions(post).find((o) => o.kind === kind)?.label;
  const r = answerPost(S, A, seasonOf(S.day), post, kind);
  post.replies = [...(post.replies || []), { from: "mayor", text: label }, { from: "res", who: post.who, text: r.text }];
  post.answered = kind; post.change = r.change;
  (r.change > 0 ? sfx.coin : r.change < 0 ? sfx.deny : sfx.tap)();
  refresh(); save();
  newsSheet();
}
/** A choice for the mayor: the story, and a button per option with what it costs and does. */
export function decisionSheet() {
  const d = DECISIONS.find((x) => x.id === S.decision?.id);
  if (!d) return;
  sfx.event();
  sheet(`<div class="decision"><span class="badge">قرار</span><h2>${d.title}</h2><p>${typeof d.text === "function" ? d.text(S, seasonOf(S.day)) : d.text}</p>
    <div class="choices">${d.options.map((o, i) => { const c = optionCost(S, A, o), poor = c > 0 && S.money < c; return `<button type="button" class="choice ${i === 0 ? "first" : ""}" data-choice="${i}" ${poor ? "disabled" : ""}>
      <b>${o.label}</b><small>${o.note}${o.costPer ? ` (${money(c)} ريال)` : ""}${poor ? " · ما يكفي المال" : ""}</small></button>`; }).join("")}</div></div>`, "decision");
  $("sheetClose").hidden = true;
  $("sheetBody").querySelectorAll("[data-choice]").forEach((b) => b.addEventListener("click", () => {
    const choice = Number(b.dataset.choice), decided = S.decision?.id;
    const r = decide(S, choice);
    if (r.error) { toast(r.error, "bad"); sfx.deny(); return; }
    sfx.coin();
    $("sheetClose").hidden = false;
    closeSheet();
    if (r.built) { world.sync(S); toast(`انحفر ${B[r.built].name} جديد قرب البلد`, "goal"); }
    if (r.lost) { world.sync(S); toast(`احترق ${r.lost} 🔥`, "bad"); }
    if (r.ok) { const re = decisionReaction(S, A, decided, choice); if (re) addPosts([re]); }
    refresh(); save();
  }));
}
/** Land outside the town: what it is, what it costs, and a button to buy it. */
export function plotSheet(id) {
  const plot = PLOTS.find((p) => p.id === id), price = plotPriceOf(S, id), sp = plot.state ? statePlotPrice(PLOTS.filter((p) => p.state && S.owned[p.id]).length) : null;
  let wadi = 0, fayda = 0, rocks = 0, size = 0;
  S.tiles.forEach((t, i) => { if (plotAt(i % N, Math.floor(i / N)) !== id) return; size++; if (t.t === "wadi") wadi++; else if (t.t === "fayda") fayda++; else if (t.t === "rock") rocks++; });
  const bought = PLOTS.filter((p) => S.owned[p.id]).length;
  sheet(`<h2>${plot.name} للبيع</h2><p>أرض جديدة تكبر فيها الرافعية. كل ما اشتريت أرض، اللي بعدها تصير أغلى.</p>
    <div class="rows">
      ${row("المساحة", `${ar(size)} مربع`)}
      ${wadi ? row("أرض الوادي (خصبة)", `${ar(wadi)} مربع`, "plus") : ""}
      ${fayda ? row("فيضة", `${ar(fayda)} مربع`, "plus") : ""}
      ${rocks ? row("صخور", `${ar(rocks)}`) : ""}
      ${row("السعر", `${money(price)} ريال${sp ? ` + ${ar(sp.dinar)} 🪙 دينار` : ""}`, S.money >= price ? "" : "minus")}
      ${plot.state ? row("أرض الدولة", S.state ? "مفتوحة لدولتك" : "تنفتح لما تصير مدينتك دولة", S.state ? "plus" : "minus") : ""}
      ${row("اشتريت", `${ar(bought)} من ${ar(PLOTS.length)}`)}
    </div>
    <div class="sheet-actions"><button class="btn go block" id="buyPlot" type="button" ${S.money < price ? "disabled" : ""}>${S.money < price ? `تحتاج ${money(price - S.money)} ريال زيادة` : `اشترِ الأرض بـ${money(price)} ريال`}</button></div>`, "plot");
  $("buyPlot").addEventListener("click", () => {
    if (plot.state) { const no = plotBlocker(S, id); if (no) { toast(no, "bad"); sfx.deny(); return; } statePlotPay(id, () => { const why = buyPlot(S, id); if (why) { toast(why, "bad"); sfx.deny(); return; } sfx.era(); closeSheet(); toast(`صارت ${plot.name} لدولتك!`, "goal"); world.sync(S); refresh(); save(); }); return; }
    const why = buyPlot(S, id);
    if (why) { toast(why, "bad"); sfx.deny(); return; }
    sfx.era(); closeSheet(); toast(`صارت ${plot.name} لك!`, "goal");
    world.sync(S); refresh(); save();
  });
}
export function council() {
  const list = Object.entries(TECH).map(([id, t], i) => {
    const done = S.tech[id], going = S.research?.id === id, locked = t.era > S.era;
    const pct = going ? Math.round((1 - S.research.left / t.days) * 100) : 0;
    return `<div class="tech ch-corner ${done ? "done" : going ? "going" : ""} ${locked ? "locked" : ""}" style="--i:${i}"><div class="tech-top"><b>${t.name}</b>
      ${done ? "<span class='ok'>تم ✓</span>" : going ? `<span>باقي ${ar(S.research.left)} ساعة</span>` : locked ? `<span class="lock">يفتح في ${ERAS[t.era].name}</span>` : `<button class="btn go" data-tech="${id}" type="button" ${S.research || S.money < t.cost ? "disabled" : ""}>${money(t.cost)} ريال · ${ar(t.days)} ساعة</button>`}
      </div><p>${t.text}</p>${helpButton("research", id, t.name)}${going ? `<i class="prog"><i style="width:${pct}%"></i></i>` : ""}</div>`;
  }).join("");
  const vote = Math.round(voteShare(S) * 100), days = Math.ceil(hoursToElection(S) / 24), last = S.elections?.[S.elections.length - 1];
  const elect = S.pop >= 30 ? `<h3>🗳️ الانتخابات</h3><div class="rows">
      ${row("الانتخابات الجاية", days === 1 ? "بكرة" : days === 2 ? "بعد يومين" : `بعد ${ar(days)} ${days <= 10 ? "أيام" : "يوم"}`)}
      ${row("لو صارت اليوم", `${ar(vote)}٪ ${vote >= 50 ? "تفوز" : "تخسر"}`, vote >= 50 ? "plus" : "minus")}
      ${row("وعود وفيت فيها هالسنة", ar(S.record?.kept || 0), "plus")}${S.record?.broken ? row("وعود ما وفيت فيها", ar(S.record.broken), "minus") : ""}
      ${last ? row(`آخر انتخابات`, `${ar(last.share)}٪ ${last.won ? "فزت ✓" : "خسرت"}`, last.won ? "plus" : "minus") : ""}
      <p class="hint">الأصوات تجي من رضا الناس وثقتهم فيك والوعود اللي وفيت فيها. الفوز يجيب دعم ${money(ELECTION_GRANT[S.era])} ريال من المحافظة، والخسارة تضاعف رسوم المحافظة السنة الجاية.</p></div>` : "";
  sheet(`${helpHeading("المجلس البلدي", "council")}${elect}
    <div class="sheet-actions"><button class="btn block" id="openQuarters" type="button">🏘️ حارات الرافعية</button></div>
    <h3>الأبحاث</h3><p>أبحاث تطوّر الرافعية. بحث واحد في كل مرة، ويبقى للأبد.</p><div class="rows">${list}</div>`, "council");
  $("openQuarters").addEventListener("click", () => { sfx.tap(); quartersSheet(); });
  $("sheetBody").querySelectorAll("[data-tech]").forEach((b) => b.addEventListener("click", () => {
    const why = startResearch(S, b.dataset.tech);
    if (why) { toast(why, "bad"); sfx.deny(); } else { toast(`بدأ بحث «${TECH[b.dataset.tech].name}»`); sfx.coin(); }
    refresh(); council();
  }));
}
/** What the season, the hour and the town's stage mean, and what comes next. */
/** «بعد يومين», «بعد ٣ أيام», «بعد ١٢ يوم». */
export const afterDays = (d) => (d <= 1 ? "بكرة" : d === 2 ? "بعد يومين" : `بعد ${ar(d)} ${d <= 10 ? "أيام" : "يوم"}`);
export const SEASON_NOTES = {
  spring: ["الفيضة تخضر إذا الشتاء كان ممطر، والناس يكشتون", "الحلال يرعى بالفياض ببلاش", "يجي جراد أحيانًا ويضر المزارع", "مطر الربيع خفيف"],
  summer: ["ما فيه مطر أبد", "الحر يزيد طلب الماء والكهرب (المكيفات)", "موجات حر وغبار", "الناس يقيّلون الظهر والشوارع تفضى"],
  autumn: ["الصِّرام: التمر يجيب دخل زيادة", "يبدأ الوسم وتجي أول الأمطار", "السيول تبدأ بالوادي"],
  winter: ["أكثر وقت للمطر والسيول", "موجات برد: الناس يبون تدفئة وكهرب", "الليل طويل", "مطر الشتاء هو اللي يخضّر الربيع الجاي"]
};
export function whenSheet() {
  const se = seasonOf(S.day), next = SEASONS[(se.i + 1) % 4], h = hourOf(S.day), D = se.daylight * HOURS;
  const era = ERAS[S.era], nextEra = ERAS[S.era + 1]?.worldOnly && !worldMode ? null : ERAS[S.era + 1];
  const prayers = PRAYERS.map((p) => ({ ...p, h: p.at(D) % HOURS }));
  const upcoming = prayers.map((p) => ({ ...p, in: (p.h - h + HOURS) % HOURS || HOURS })).sort((a, b) => a.in - b.in)[0];
  const toElect = hoursToElection(S);
  sheet(`${helpHeading("🌤️ الوقت والموسم", "when")}
    <div class="vote"><b>${se.name}</b><span>اليوم ${ar(se.dayIn)} من ${ar(SEASON_DAYS)} · السنة ${ar(se.year)} · ${h < D ? "نهار ☀️" : "ليل 🌙"}</span></div>
    <h3>وش يصير ب${se.name}</h3>
    <div class="rows">${SEASON_NOTES[se.id].map((t) => `<div class="row"><span>• ${t}</span></div>`).join("")}</div>
    <div class="rows">
      ${row("بعده", `${next.name} ${afterDays(Math.ceil(se.left))}`)}
      ${row("طول النهار", `${ar(Math.round(D))} ساعة من ${ar(HOURS)}`)}
      ${upcoming ? row("الصلاة الجاية", `${upcoming.name} بعد ${ar(upcoming.in)} ساعة`) : ""}
      ${toElect != null ? row("الانتخابات", afterDays(Math.ceil(toElect / HOURS))) : ""}
    </div>
    <h3>🏘️ ${S.name && S.site && S.site !== "main" ? S.name : "الرافعية"}: ${era.name}</h3>
    ${nextEra ? `<div class="rows">${row(`عشان تصير ${nextEra.name}`, `${money(S.pop)} من ${money(nextEra.pop)} نسمة`, S.pop >= nextEra.pop ? "plus" : "")}</div>
      <i class="bar wide"><i style="width:${Math.min(100, Math.round((S.pop / nextEra.pop) * 100))}%"></i></i>` : `<div class="need ok">وصلت أعلى مرحلة 👏</div>`}
    <p class="hint">كل ساعة باللعبة = ${ar(Math.round(HOUR_MS / 1000))} ثانية. ${worldMode ? "بعالم الجوف الوقت ماشي للكل حتى وانت طالع." : "اللعبة توقف وانت طالع منها."}</p>
    <div class="sheet-actions keep"><button class="btn block" id="whenMap" type="button">${worldMode ? "🌍 خريطة الجوف" : "🗺️ خريطة المنطقة"}</button></div>`, "when");
  $("whenMap")?.addEventListener("click", () => { sfx.tap(); if (worldMode) worldMapSheet(); else regionSheet(); });
}
