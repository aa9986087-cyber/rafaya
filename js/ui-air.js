// «المطار العسكري» in the game (the owner, 6 Dec 2026): the building's dinars before it is placed, the three planes
// on its card (bought once each), and «✈️ الطيران» in «غرفة العمليات»: pick a plane, then a town at war, then tap
// the spots on that town (js/ui-war.js startTargeting with { plane }). The server decides everything (js/airforce-server.js).
import { $, S, ar, closeSheet, money, sheet, visiting } from "./main.js";
import { WARX, warApi, warPoll, warReq, warNow, secLeft, startTargeting, netFailSheet, replayFeed } from "./ui-war.js";
import { row, toast } from "./ui-build.js";
import { sfx, warSfx } from "./sound.js";
import { PLANES, PLANE_IDS, AIRBASE_PRICE, PEARL_ON, planePearl, WEAPONS } from "./war.js";
import { NAVY_ERA } from "./port.js";
import { DINAR } from "./jouf.js";
import { helpButton, helpHeading } from "./ui-help.js";
import { worldMap } from "./ui-warroom.js";
import { me } from "./ui-online.js";
import { worldMapSheet } from "./main.js";

/** Each plane drawn from above (inline SVG, coloured by what it sits in). */
const PLANE_SVG = {
  spit: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 4c2 0 3 4 3 9v9l22 4c3 1 3 6 0 6l-22 2v14l8 4v4l-11-2-11 2v-4l8-4V34l-22-2c-3 0-3-5 0-6l22-4v-9c0-5 1-9 3-9z"/><rect x="24" y="3" width="16" height="2" rx="1"/></svg>',
  f15: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 2l3 10 1 12 18 14v5l-18-5-1 12 7 6v4l-8-3-2 4-2-4-8 3v-4l7-6-1-12-18 5v-5l18-14 1-12z"/></svg>',
  b52: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 14l30 22-5 4-5-3-5 4-5-3-5 4-5-3-5 4-5-3-5 4-5-3-5 3-5-4z"/></svg>'
};
export const planeIcon = (id) => `<i class="air-ico">${PLANE_SVG[id] || ""}</i>`;

const airHome = () => (visiting ? visiting.home : S);
const airSt = () => WARX.st?.air || { permit: 0, planes: {}, ready: {}, base: null };
const airDinar = () => WARX.st?.jouf?.dinar || 0;
// the parts side by side with «+» (a «·» beside Arabic digits reads as a zero: «٥ ·» looked like ٥٠)
const priceText = (P) => `<bdi>${money(P.money)} ريال</bdi> + <bdi>${ar(P.dinar)} ${DINAR.icon}</bdi>${planePearl(P, airHome()?.era) ? ` + <bdi>${ar(planePearl(P, airHome()?.era))} 🦪</bdi>` : ""}`;

/** Placing the airport: its 3 dinars on the server first (once), then fn() builds it with the riyals. */
export async function airPermit(fn) {
  if (!WARX.st) await warPoll(true);
  if (airSt().permit) { fn(); return; }
  const home = airHome(), d = airDinar();
  sheet(`<h2>${planeIcon("f15")} المطار العسكري</h2><p>مدرج وثلاث حظائر محصّنة لطيارات الحرب: سبيتفاير وF-15 وB-52.</p>
    <div class="rows">${row("السعر", `${money(AIRBASE_PRICE.money)} ريال + ${ar(AIRBASE_PRICE.dinar)} ${DINAR.name}`)}${row("عندك", `${money(home.money)} ريال، و${ar(d)} ${DINAR.icon}`)}</div>
    <button class="btn go block" type="button" id="airPermitGo" ${d >= AIRBASE_PRICE.dinar && home.money >= AIRBASE_PRICE.money ? "" : "disabled"}>ابنِ المطار</button>
    <p class="hint">الدينار ينخصم مرة وحدة: لو ما زبط المكان تبنيه بعدين بدون ما تدفعه مرة ثانية.</p>`, "air-permit");
  $("airPermitGo").addEventListener("click", async () => {
    $("airPermitGo").disabled = true;
    const r = await warApi("air", { req: warReq(), kind: "permit" });
    if (r.error) { toast(r.error, "bad"); sfx.deny(); $("airPermitGo").disabled = false; return; }
    if (WARX.st) WARX.st.air = r.air;
    closeSheet(); fn();
  });
}

/** The three planes: what each costs and does, owned or not, and when it is ready. */
function planesHtml(attack) {
  const air = airSt(), home = airHome(), now = warNow(), d = airDinar();
  return `<div class="air-planes">${PLANE_IDS.map((id) => {
    const P = PLANES[id], W = WEAPONS[P.bomb], own = air.planes[id], wait = Math.max(0, (air.ready[id] || 0) - now);
    const can = home.money >= P.money && d >= P.dinar && (WARX.st?.port?.pearl || 0) >= planePearl(P, home.era);
    return `<div class="air-plane ch-corner ${own ? "own" : ""}">${planeIcon(id)}<span><b><bdi>${P.name}</bdi>${P.anon ? " · 🌑 الشبح" : ""}</b><small>${P.text}</small>
      <small>${P.targets > 1 ? `لين ${ar(P.targets)} أهداف` : "هدف واحد"}، ${ar(P.per)} × ${W.name}، ${P.every ? `وتطير مرة كل ${ar(P.every)} ساعة` : `وترتاح ${ar(P.rest)} ساعات بعد كل طلعة`}${P.anon ? "، على أي مدينة بدون حرب" : ""}</small></span>
      ${own ? (wait ? `<b class="air-wait" data-airwait="${id}">⏳ ${secLeft(wait)}</b>` : attack ? `<button class="btn go" type="button" data-airgo="${id}">✈️ هجوم</button>` : `<b class="plus">✓ جاهزة</b>`)
        : `<button class="btn ${can ? "go" : ""}" type="button" data-airbuy="${id}" ${can && air.base ? "" : "disabled"}>اشترِ<small>${priceText(P)}</small></button>`}</div>`;
  }).join("")}</div>`;
}
function bindPlanes(redraw) {
  const q = (sel) => $("sheetBody").querySelectorAll(sel);
  q("[data-airbuy]").forEach((b) => b.addEventListener("click", async () => {
    const id = b.dataset.airbuy, P = PLANES[id];
    b.disabled = true; sfx.tap();
    const r = await warApi("air", { req: warReq(), kind: "buy", plane: id });
    if (r.error) { toast(r.error, "bad"); sfx.deny(); b.disabled = false; return; }
    toast(`✈️ ${P.name} وصلت للحظيرة`, "good"); sfx.ok?.();
    await warPoll(true); redraw();
  }));
  q("[data-airgo]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); pickTown(b.dataset.airgo); }));
  clearInterval(bindPlanes.t);
  bindPlanes.t = setInterval(() => {
    const els = $("sheetBody")?.querySelectorAll("[data-airwait]"); if (!els?.length) { clearInterval(bindPlanes.t); return; }
    els.forEach((el) => { const w = (airSt().ready[el.dataset.airwait] || 0) - warNow(); if (w <= 0) { clearInterval(bindPlanes.t); redraw(); } else el.textContent = `⏳ ${secLeft(w)}`; });
  }, 1000);
}

/** The airport's card: its three planes to buy. */
export async function airbaseSheet() {
  if (!WARX.st) { sheet(`<h2>${planeIcon("f15")} المطار العسكري</h2><p class="hint">نحمّل…</p>`, "airbase"); await warPoll(true); }
  if (!WARX.st) { netFailSheet(`${planeIcon("f15")} المطار العسكري`, "airbase", airbaseSheet); return; }
  const air = airSt();
  sheet(`${helpHeading(`${planeIcon("f15")} المطار العسكري`, "airbase", "المطار العسكري")}
    <div class="rows">${row("عندك", `${money(airHome().money)} ريال، و${ar(airDinar())} ${DINAR.icon}${planePearl(PLANES.spit, airHome().era) ? `، و${ar(Math.floor(WARX.st?.port?.pearl || 0))} 🦪` : ""}`)}${row("بالحظائر", `${ar(Object.keys(air.planes).length)} من ٣ طيارات`)}</div>
    ${air.base ? "" : `<div class="need">المطار للحين ما وصل للسيرفر: انتظر شوي (أو افتح «غرفة العمليات») وارجع.</div>`}
    ${planesHtml(false)}
    <p class="hint">الهجوم بالطيارات من «غرفة العمليات ← ✈️ الطيران».</p>`, "airbase");
  bindPlanes(airbaseSheet);
}

/** «✈️ الطيران» in the operations room. */
export function airTab(st) {
  const air = st.air || airSt();
  if (!air.base && !Object.keys(air.planes).length) return `<div class="air-empty">${planeIcon("b52")}<b>ما عندك مطار عسكري</b>
    <p>ابنِه من «البناء ← الدفاع والعسكرية» (${money(AIRBASE_PRICE.money)} ريال و${ar(AIRBASE_PRICE.dinar)} ${DINAR.name})، وبعدها اشترِ طياراتك من المطار نفسه.</p></div>`;
  const wars = (st.rels || []).filter((r) => r.state === "war").length;
  return `<div style="float:left;margin:0 0 4px 6px">${helpButton("topic", "airbase", "المطار العسكري")}</div><p class="hint">اختر طيارة جاهزة واضغط «✈️ هجوم»، ثم المدينة، ثم مكان الضربة. ${wars ? "" : air.planes.b52 ? "ما بينك وبين أحد حرب الحين: «B-52» بس تقدر تطير، على أي مدينة." : "ما بينك وبين أحد حرب الحين: الطلعات وقت الحرب بس."}</p>${planesHtml(true)}`;
}
export function bindAirTab(redraw) { bindPlanes(redraw); }

// ---------- «🚢 البحرية» in the operations room (the owner, 7 Dec 2026): the submarine and the battleship fire from here ----------
const NAVY_SHOW = [["sub", "🌊"], ["bs", "🚢"]]; // the submarine first: it is the stronger one
const pearlText = (n) => (n < 1 ? "نص لولوة" : n === 1 ? "لولوة" : `${ar(n)} لولو`);
export function navyTab(st) {
  const nv = st.port?.navy, home = airHome(), now = warNow(), wars = (st.rels || []).filter((r) => r.state === "war").length;
  const toPort = `<button class="btn block" type="button" data-navport>⚓ افتح الميناء الحربي</button>`;
  if (!nv || !nv.open || (home?.era || 0) < NAVY_ERA) return `<div class="air-empty"><b>🚢 القوة البحرية</b><p>الميناء الحربي ينفتح في «الحاضرة الكبرى»: فيه الغواصة وصاروخها «الكاسر»، والبارجة وصاروخها «توماهوك».</p></div>`;
  if (nv.base.state !== "done") return `<div class="air-empty"><b>🚢 ما عندك ميناء حربي</b><p>${nv.base.state === "yard" ? `ينبني الحين: باقي ${secLeft(Math.max(0, nv.base.end - now))}.` : "ابنِه من «⚓ الميناء ← الحربي»، وبعدها اشترِ منه الغواصة والبارجة."}</p>${toPort}</div>`;
  const pearl = st.port?.pearl || 0;
  return `<div style="float:left;margin:0 0 4px 6px">${helpButton("topic", "navyport", "الميناء الحربي")}</div><p class="hint">اختر سفينة جاهزة واضغط «🚀 أطلق»، ثم مكان الضربة بمدينتهم. تشوف السفينة تطلق، وتتابع الصاروخ لين يوصل مدينتهم. ${wars ? "" : "ما بينك وبين أحد حرب الحين: الإطلاق وقت الحرب بس."}</p>
    <div class="air-planes">${NAVY_SHOW.map(([k, ico]) => {
      const v = nv[k], W = WEAPONS[v.fire], s = v.shot, wait = Math.max(0, (v.ready || 0) - now), why = pearl < s.pearl ? "ما عندك لولو يكفي" : home.money < s.money ? "ما عندك فلوس" : !wars ? "ما فيه حرب" : "";
      const act = v.state === "done" ? (wait ? `<b class="air-wait" data-navwait="${v.ready}">⏳ ${secLeft(wait)}</b>` : `<button class="btn ${why ? "" : "go"}" type="button" data-navgo="${v.fire}" ${why ? "disabled" : ""}>🚀 أطلق${why ? `<small>${why}</small>` : ""}</button>`)
        : v.state === "yard" ? `<b class="air-wait">🔨 تنبني ${secLeft(Math.max(0, v.end - now))}</b>` : `<button class="btn" type="button" data-navport>اشترها<small>من الميناء الحربي</small></button>`;
      return `<div class="air-plane ch-corner ${v.state === "done" ? "own" : ""}"><i class="air-ico" style="font-size:26px;display:grid;place-items:center;font-style:normal">${ico}</i><span><b>${v.name} · «${W.name}»${v.state === "done" ? ` · م${ar((v.up || 0) + 1)}` : ""}</b><small>${W.text}</small>
        <small>القوة ${ar(W.power)}، الطلقة ${pearlText(s.pearl)} + ${money(s.money)} ريال، وتتعبّى بعدها ${ar(s.hours)} ساعات</small></span>${act}</div>`;
    }).join("")}</div>
    <button class="btn block" type="button" data-navsea>🎣 اضرب سفن صيده وهي بالبحر</button>`;
}
export function bindNavyTab(redraw) {
  const q = (sel) => $("sheetBody").querySelectorAll(sel);
  q("[data-navport]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); closeSheet(); globalThis.RAFAYA_NAVY?.port(); }));
  q("[data-navsea]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); closeSheet(); globalThis.RAFAYA_NAVY?.sea(); }));
  q("[data-navgo]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); pickTown(null, b.dataset.navgo); }));
  clearInterval(bindNavyTab.t);
  bindNavyTab.t = setInterval(() => {
    const els = $("sheetBody")?.querySelectorAll("[data-navwait]"); if (!els?.length) { clearInterval(bindNavyTab.t); return; }
    els.forEach((el) => { const w = Number(el.dataset.navwait) - warNow(); if (w <= 0) { clearInterval(bindNavyTab.t); redraw(); } else el.textContent = `⏳ ${secLeft(w)}`; });
  }, 1000);
}

/** «B-52» (the owner, 17 Dec 2026): any town of al-Jouf, no war needed; the towns at war with us first. */
async function ghostPick(id, wars) {
  const mine = me()?.plot, atWar = new Set(wars.map((r) => r.other));
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const towns = ((await worldMap())?.plots || []).filter((t) => t.plot !== mine && t.town).sort((a, b) => (atWar.has(b.plot) - atWar.has(a.plot)) || a.town.localeCompare(b.town, "ar"));
  if (!towns.length) { toast("ما قدرت أجيب مدن الجوف: حاول مرة ثانية", "bad"); return; }
  sheet(`<h2>${planeIcon(id)} وين ترسل <bdi>${PLANES[id].name}</bdi>؟</h2><p class="hint">🌑 أي مدينة بدون حرب، واسمك ما يطلع لأحد. ما تقدر تضرب مدينة في حرب الحين (إلا اللي أنت تحاربها)، ولا اللي عليها درع.</p>
    <div class="rows"><select id="ghostTo" aria-label="المدينة" style="width:100%;padding:10px;border-radius:10px;font:inherit">${towns.map((t) => `<option value="${t.plot}">${atWar.has(t.plot) ? "🔥 " : ""}${esc(t.town)}</option>`).join("")}</select></div>
    <div class="sheet-actions keep"><button class="btn go block" type="button" id="ghostGo">✈️ افتح المدينة واختر الهدف</button></div>`, "air-pick");
  $("ghostGo").addEventListener("click", () => { sfx.tap(); const to = Number($("ghostTo").value); closeSheet(); startTargeting(to, { plane: id }); });
}
/** A plane (or a warship's missile) is ready: the towns at war with us, then the town itself for the spots. */
function pickTown(id, navy) {
  const P = navy ? { name: WEAPONS[navy].name } : PLANES[id], wars = (WARX.st?.rels || []).filter((r) => r.state === "war"), opt = navy ? { navy } : { plane: id };
  if (!navy && P.anon) { ghostPick(id, wars); return; }
  if (!wars.length) { toast("ما بينك وبين أحد حرب: الهجوم وقت الحرب بس", "bad"); sfx.deny(); return; }
  if (wars.length === 1) { closeSheet(); startTargeting(wars[0].other, opt); return; }
  sheet(`<h2>${navy ? "🚀" : planeIcon(id)} وين ترسل <bdi>${P.name}</bdi>؟</h2><div class="rows">${wars.map((r) => `<button class="row link" type="button" data-airto="${r.other}"><span><b>🔥 «${r.town}»</b><small>العمدة ${r.owner}</small></span><b>✈️</b></button>`).join("")}</div>`, "air-pick");
  $("sheetBody").querySelectorAll("[data-airto]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); closeSheet(); startTargeting(Number(b.dataset.airto), opt); }));
}

// ---------- «B-52» over al-Jouf (the owner, 17 Dec 2026): everyone is warned, and it roams the map 3 minutes ----------
// The server sends { id, at, until, seed } and nothing else: no town, no target. Every phone draws the same path from the
// seed, anywhere over the map, then the plane is gone and its strike lands.
const GHOSTS = new Map();
/** The roaming B-52s the map brought (or the live socket): kept until their 3 minutes are over. */
export function ghostsSeen(list) {
  const now = warNow();
  for (const g of list || []) if (g?.id && g.until > now) GHOSTS.set(g.id, g);
  for (const [k, g] of GHOSTS) if (g.until <= now) GHOSTS.delete(k);
}
/** Where a roaming B-52 is (0 … 1 across the box) and where it heads: one smooth wander per seed. */
function ghostAt(g, now) {
  // the same slow pace whatever its roam (the owner: «مو سريعه … بطه شوي»): under one loop in 3 minutes
  const k = Math.max(0, Math.min(g.until, now) - g.at) / 180000, r = (n) => ((g.seed * (n * 7919 + 13)) % 1000) / 1000;
  const a = 0.55 + r(1) * 0.35, b = 0.7 + r(2) * 0.45, p = r(3) * 6.283, q = r(4) * 6.283, T = 6.283;
  const x = 0.5 + 0.36 * Math.sin(T * a * k + p), y = 0.5 + 0.34 * Math.sin(T * b * k + q);
  const dx = 0.36 * T * a * Math.cos(T * a * k + p), dy = 0.34 * T * b * Math.cos(T * b * k + q);
  return { x, y, deg: Math.atan2(dy, dx) * 180 / Math.PI };
}
/** Its own shape seen from above: the flying wing of the film (nose ahead, the saw-toothed trailing edge). */
function ghostWing(s) {
  const pts = [[1.1, 0], [-0.7, -1.6], [-0.95, -1.2], [-0.7, -0.8], [-0.98, -0.4], [-0.72, 0], [-0.98, 0.4], [-0.7, 0.8], [-0.95, 1.2], [-0.7, 1.6]];
  return `M${pts.map(([x, y]) => `${(x * s).toFixed(2)},${(y * s).toFixed(2)}`).join(" L")} Z`;
}
/** The roaming B-52s drawn on a map (box: the part of the map's own units it may wander in). */
export function ghostSvg(box, size = 6) {
  ghostsSeen([]);
  if (GHOSTS.size) ghostRun(); // moves once the map is on the screen (the next frame)
  return [...GHOSTS.values()].map((g) => `<g class="ghost-b52" data-gid="${g.id}" data-box="${box.join(",")}" data-s="${size}"><circle r="${size * 1.9}" class="ghost-glow"/><path d="${ghostWing(size)}" class="ghost-body"/><text y="${-size * 2.3}" class="ghost-tag">🌑 الشبح</text></g>`).join("");
}
function ghostTick() {
  const els = document.querySelectorAll(".ghost-b52");
  if (!els.length) { ghostTick.on = false; return; }
  const now = warNow();
  els.forEach((el) => {
    const g = GHOSTS.get(el.dataset.gid);
    if (!g || now >= g.until) { el.remove(); return; }
    const [x0, y0, w, h] = el.dataset.box.split(",").map(Number), p = ghostAt(g, now);
    el.setAttribute("transform", `translate(${x0 + p.x * w},${y0 + p.y * h})`);
    el.querySelector(".ghost-body")?.setAttribute("transform", `rotate(${p.deg})`);
  });
  requestAnimationFrame(ghostTick);
}
/** Start moving whatever ghost-b52 the page now has. */
export function ghostRun() { if (!ghostTick.on) { ghostTick.on = true; requestAnimationFrame(ghostTick); } }
/** The red banner on top (one at a time), with one button. */
function ghostBanner(html, ms, go) {
  document.querySelector(".ghost-alert")?.remove();
  const el = document.createElement("div");
  el.className = "ghost-alert";
  el.innerHTML = html;
  document.body.append(el);
  el.querySelector("[data-ghostgo]")?.addEventListener("click", () => { el.remove(); go(); });
  requestAnimationFrame(() => setTimeout(() => el.remove(), ms)); // counts from when it is on the screen (a busy phone draws late)
}
/** The live word that a B-52 landed: everyone but the town it hit (that one sees it at home) gets «🎬 شوف ضربة الشبح». */
export function ghostHitLive(h) {
  if (!h?.op) return;
  GHOSTS.delete(h.id); document.querySelectorAll(`.ghost-b52[data-gid="${h.id}"]`).forEach((el) => el.remove());
  if (h.to === me()?.plot || WARX.myGhost?.has(h.id)) return; // the town it hit sees it at home; the sender has its own film
  ghostBanner(`<b>${h.blocked ? "🌑 الشبح B-52 ما أصاب" : "💥 الشبح B-52 ضرب"} «${h.toTown}»!</b><small>محد يدري مين أرسله.</small><button type="button" class="btn" data-ghostgo>🎬 شوف ضربة الشبح</button>`, 15000, () => replayFeed(h.op));
  try { sfx.tap(); } catch { /* no sound */ }
}
/** The live word that a B-52 took off: a red banner and the siren for every open game, and on any map open now. */
export function ghostLive(g) {
  if (!g?.id || GHOSTS.has(g.id)) return;
  ghostsSeen([g]);
  const ms = g.until - g.at, long = ms >= 60000 ? `${ar(Math.round(ms / 60000))} ${Math.round(ms / 60000) > 2 ? "دقايق" : "دقيقة"}` : `${ar(Math.round(ms / 1000))} ثانية`;
  ghostBanner(`<b>🌑 الشبح B-52 يحوم فوق الجوف!</b><small>محد يدري منين طار ولا وين بيضرب. يحوم ${long} وبعدها يضرب.</small><button type="button" class="btn" data-ghostgo>🗺️ شوفه بالخريطة</button>`, 12000, () => worldMapSheet());
  try { warSfx.alarm(); } catch { /* no sound */ }
  for (const id of ["wmMap", "wrWorld"]) {
    const svg = document.getElementById(id); if (!svg) continue;
    const vb = id === "wmMap" ? svg.getAttribute("viewBox").split(" ").map(Number) : null;
    const box = svg.dataset.gbox ? svg.dataset.gbox.split(",").map(Number) : vb;
    if (box) svg.insertAdjacentHTML("beforeend", ghostSvg(box, id === "wmMap" ? 6 : 8));
  }
  ghostRun();
}
