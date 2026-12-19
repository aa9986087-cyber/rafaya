import { helpButton, helpHeading } from "./ui-help.js";
// «غرفة العمليات»: everything of a war in one screen. Up top a live strip of every operation in the air
// (ours and theirs, with their countdowns) and a small map of the front; below, five tabs: a batch attack on
// several targets at once, defence and refilling, the enemies, negotiation, and the log with the damage to
// repair. Alerts never throw the mayor out of it; a scene they choose to watch brings them back after.
import { $, S, ar, closeSheet, money, sheet, sheetAt, sheetFor, visiting, world, worldMode, worldDate } from "./main.js";
import { WARX, sceneMode, setSceneMode, weaponIcon, warApi, warNow, warPoll, warReq, warSyncNow, secLeft, fmtLeft, relTimer, weaponsText, replayOp, replayFeed, warDefenseScene, warSalvoScene, salvoOf, followTown, launcherTimes, warRepairAt, warSheet, startTargeting, stateTag, warTownKey, stateGapText, netFailSheet } from "./ui-war.js";
import { LIVE, api, me } from "./ui-online.js";
import { ZERO } from "./ui-zero.js";
import { row, toast } from "./ui-build.js";
import { sfx } from "./sound.js";
import { unpack } from "./sim.js";
import { B, DEV_PLOT, ERAS, GREATER_CITY_STAGE, WORLD, worldXY } from "./data.js";
import { SURRENDER_AT, HEAVY_ON, medalId, WAR, WEAPONS, WEAPON_IDS, weaponBlocker, relActions, REL_NAMES, REL_ICONS, canTarget, TARGETS, flightMs, damageState, tributeMax, eraGap, kindSum, weaponPrice, repairCostOf, rubbleCostOf } from "./war.js";
import { medalSvg, devMapMark } from "./icons.js";
import { warGuide } from "./ui-warguide.js";
import { withFlags, joufSheet, allyOfferSheet } from "./ui-jouf.js";
import { bountySheet, onMeHtml, bindBounty } from "./ui-bounty.js";
import { WNEWS } from "./ui-news.js";
import { JOUF } from "./jouf.js";
import { airTab, bindAirTab, navyTab, bindNavyTab, ghostSvg, ghostsSeen } from "./ui-air.js";
import { spyCard, bindSpy } from "./ui-spy.js";
const JOUF_ALLY_OFF = JOUF.allyOff; // alliances are off (the owner, 6 Dec 2026)

export const ROOM = { tab: "attack", enemy: null, talk: null, sel: null, form: "", pick: {}, towns: new Map(), tick: null, back: false };
// four tabs (the owner, 28 Nov 2026: clear and short); «الترتيب» lives in الجوف, «سجل الجوف» in السجل
const TABS = [["attack", "⚔️ الحرب"], ["air", "✈️ الطيران"], ["navy", "🚢 البحرية"], ["world", "🗺️ الجوف"], ["def", "🛡️ الدفاع"], ["log", "📜 السجل"]];
const DEF_VIEWS = [["mine", "🛡️ دفاعي"], ["arsenal", "📦 الترسانة"]], WORLD_VIEWS = [["map", "🗺️ الخريطة والتفاوض"], ["rank", "🏆 الترتيب"]], LOG_VIEWS = [["mine", "📜 سجلّي"], ["feed", "📡 سجل الجوف"]];
/**
 * Before a command centre stands (the owner, 28 Nov 2026): the war room's own look, with the three steps to get
 * ready, each ticked as it is done, and a button that opens the military buildings to build the next one.
 */
function startRoom(home) {
  const has = (...ids) => home.tiles.some((t) => t.b && ids.includes(t.b.id) && !(t.b.build > 0));
  const steps = [
    [(home.era || 0) >= WAR.minEra, `مدينتك «${ERAS[WAR.minEra].name}» أو أكبر`, (home.era || 0) >= WAR.minEra ? "تقدر تدخل الحروب" : `كبّرها لين ${money(ERAS[WAR.minEra].pop)} ساكن`],
    [has("milhq"), "ابنِ مركز القيادة العسكرية", "البناء ← الدفاع والعسكرية"],
    [has("missilepad", "dronebase"), "منصة صواريخ أو قاعدة مسيّرات", "عشان تهاجم"],
    [has("airdef") && has("radar"), "بطارية دفاع جوي ورادار", "عشان تتصدى"]
  ];
  const next = steps.findIndex(([done]) => !done);
  sheet(`<div class="wr-head wr-head2"><span class="wr-radar"><i></i></span><div><h2>غرفة العمليات</h2><small>جهّز مدينتك للحرب</small></div>${helpButton("topic", "warroom", "غرفة العمليات")}</div>
    <div class="wr-steps">${steps.map(([done, t, sub], i) => `<div class="wr-step ${done ? "done" : i === next ? "now" : ""}"><i>${done ? "✓" : ar(i)}</i><span><b>${t}</b><small>${sub}</small></span>${i === next && i > 0 ? `<button class="btn go" type="button" data-wrbuild>ابنه</button>` : ""}</div>`).join("")}</div>
    <button class="btn block" type="button" data-help="topic:arsenal" aria-haspopup="dialog">ⓘ دليل الأسلحة</button>
    <button class="btn block" type="button" id="wrRules">📖 قواعد الحرب باختصار</button>`, "warroom");
  $("sheet").classList.add("warroom");
  $("wrGuide")?.addEventListener("click", () => { sfx.tap(); warGuide(); });
  $("sheetBody").querySelector("[data-wrbuild]")?.addEventListener("click", () => { sfx.tap(); closeSheet(); document.querySelector('#cats [data-cat="mil"]')?.click(); });
  $("wrRules")?.addEventListener("click", () => { sfx.tap(); warGuide("rules"); });
}
/** The deputy's orders in the war room's own look (the owner, 28 Nov 2026): two switches and the most it spends a day. */
function deputyRoom(st) {
  const o = { ...st.settings }, steps = [...new Set([0, 5000, 20000, 50000, 80000, 150000, 200000, o.budget || 0])].sort((x, y) => x - y);
  const draw = () => {
    sheet(`<div class="wr-head wr-head2"><span class="wr-radar"><i></i></span><span><h2>أوامر النائب</h2><small>وأنت برا، يدافع عنك بس: ما يعلن حرب ولا يهاجم</small></span></div>
      <div class="wr-steps">
        <button type="button" class="wr-step ${o.repair ? "done" : ""}" data-dep="repair"><i>${o.repair ? "✓" : "✕"}</i><span><b>🔧 يصلّح الأضرار بنفسه</b><small>${o.repair ? "شغال" : "موقف"}</small></span></button>
        <button type="button" class="wr-step ${o.refill ? "done" : ""}" data-dep="refill"><i>${o.refill ? "✓" : "✕"}</i><span><b>🛡️ يعبّي الصواريخ الاعتراضية</b><small>${o.refill ? "شغال" : "موقف"}</small></span></button>
      </div>
      <h3>💰 أقصى صرف باليوم</h3>
      <div class="wr-budget">${steps.map((v) => `<button type="button" class="${o.budget === v ? "on" : ""}" data-depb="${v}">${v ? money(v) : "ولا ريال"}</button>`).join("")}</div>
      <p class="hint">يصرف من ميزانية مدينتك، وما يتعدى هالحد باليوم.</p>
      <div class="sheet-actions keep"><button class="btn go block" type="button" id="depSave">حفظ</button><button class="btn block" type="button" id="depBack">رجوع للدفاع</button></div>`, "warroom");
    $("sheet").classList.add("warroom");
    const q = (sel) => $("sheetBody").querySelectorAll(sel);
    q("[data-dep]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); o[b.dataset.dep] = !o[b.dataset.dep]; draw(); }));
    q("[data-depb]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); o.budget = Number(b.dataset.depb); draw(); }));
    $("depBack").addEventListener("click", () => { sfx.tap(); warRoom("def"); });
    $("depSave").addEventListener("click", async () => {
      const r = await warApi("settings", { repair: !!o.repair, refill: !!o.refill, budget: o.budget || 0 });
      if (r.error) { toast(r.error, "bad"); sfx.deny(); return; }
      WARX.st.settings = r.settings; toast("✓ حفظنا أوامر النائب", "goal"); warRoom("def");
    });
  };
  draw();
}
/** A small switch at the top of a tab between its two views. */
const subTabs = (key, cur, items) => `<div class="wr-sub">${items.map(([k, n]) => `<button type="button" class="${cur === k ? "on" : ""}" data-wrsub="${key}:${k}">${n}</button>`).join("")}</div>`;

/** The operations to show in the strip: in the air, and those that landed in the last three minutes. */
function liveOps(st) {
  const now = warNow();
  return (st?.ops || []).filter((o) => o.status === "flying" || (o.doneAt && now - o.doneAt < 3 * 60000))
    .sort((a, b) => (a.status === "flying" ? 0 : 1) - (b.status === "flying" ? 0 : 1) || a.arriveAt - b.arriveAt);
}
function chip(o) {
  const out = o.side === "out", r = o.result, now = warNow();
  const what = o.status === "flying" ? (o.arriveAt - now > 500 ? `⏱ ${secLeft(o.arriveAt - now)}` : "💥 يوصل الحين") : r?.blocked ? "ما أصابت" : r?.dmg ? `💥 ${ar(r.area?.length || 1)} · ${ar(r.dmg)}٪` : "🛡️ انعترضت";
  return `<button type="button" class="wr-chip ${out ? "out" : "in"} ${o.status === "flying" ? "fly" : "done"}" data-wrop="${o.id}"><small>${o.bname}</small><span>${weaponsText(o.load)}</span><i>${what}</i></button>`;
}
function stripHtml(st) {
  const list = liveOps(st);
  if (!list.length) return `<p class="wr-quiet">◉ الأجواء هادية · ما فيه عمليات بالجو</p>`;
  // grouped: every town attacking us, then our own operations by target, so several attackers stay readable
  const groups = new Map();
  for (const o of list) { const k = `${o.side}:${o.side === "in" ? o.from : o.to}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); }
  return [...groups.values()].sort((a, b) => (a[0].side === "in" ? 0 : 1) - (b[0].side === "in" ? 0 : 1)).map((g) => {
    const o = g[0], flying = g.filter((x) => x.status === "flying"), next = flying.sort((a, b) => a.arriveAt - b.arriveAt)[0];
    return `<div class="wr-group ${o.side}"><div class="wr-gh"><b>${o.side === "in" ? `⬅️ من «${o.fromTown}»` : `➡️ على «${o.toTown}»`}</b><small>${ar(g.length)} ${g.length > 1 ? "ضربات" : "ضربة"}${next && next.arriveAt - warNow() > 500 ? ` · أقربها ${secLeft(next.arriveAt - warNow())}` : ""}</small></div>
      <div class="wr-gl">${g.map(chip).join("")}</div></div>`;
  }).join("");
}
/** The own town on every war map: its real name with a pin (a town elsewhere may well be called «مدينتي»). */
const myLabel = (town) => `📍 ${town || (visiting ? visiting.home : S)?.name || "مدينتك"}`; // the map's name first: it follows a rename
/** A front between two towns: a gentle arc (so two fronts from one town part), thicker the more strikes it saw. */
function frontPath(ax, ay, bx, by, f, cls) {
  const d = Math.hypot(bx - ax, by - ay) || 1, lift = Math.min(18, d * 0.12), cx = (ax + bx) / 2 + (by - ay) / d * lift, cy = (ay + by) / 2 - (bx - ax) / d * lift;
  const w = 1.6 + Math.min(2.4, ((f.hitsA || 0) + (f.hitsB || 0)) * 0.25);
  return `<path d="M${ax},${ay} Q${cx},${cy} ${bx},${by}" class="wm-front ${f.state} ${cls}" style="stroke-width:${cls === "ours" ? w + 1.2 : w * 0.6}px"/>`;
}
/**
 * The front, drawn as a plan (not to scale, so names never overlap): our town on the right, the towns we are
 * in conflict with spread down the left, and every operation in the air on its own curved path.
 */
function mapHtml(st) {
  const mine = me()?.plot, rels = (st?.rels || []).filter((r) => r.state !== "peace");
  const others = [...new Set([...rels.map((r) => r.other), ...liveOps(st).flatMap((o) => [o.from, o.to]).filter((p) => p !== mine)])];
  const W = 340, H = Math.max(120, 46 + others.length * 40);
  const me0 = [W - 62, H / 2];
  const pos = new Map(others.map((p, i) => [p, [70, others.length === 1 ? H / 2 : 30 + i * ((H - 60) / Math.max(1, others.length - 1))]]));
  pos.set(mine, me0);
  const name = (p) => p === mine ? myLabel() : rels.find((r) => r.other === p)?.town || liveOps(st).find((o) => o.from === p)?.fromTown || liveOps(st).find((o) => o.to === p)?.toTown || "";
  const flying = liveOps(st).filter((o) => o.status === "flying");
  const lines = flying.map((o, i) => {
    const [ax, ay] = pos.get(o.from) || me0, [bx, by] = pos.get(o.to) || me0;
    // incoming arc above, outgoing below, and each one a little apart from the others
    const lift = (o.side === "in" ? -1 : 1) * (18 + (i % 4) * 9), cx = (ax + bx) / 2, cy = (ay + by) / 2 + lift;
    return `<path d="M${ax},${ay} Q${cx},${cy} ${bx},${by}" class="wr-line ${o.side}"/><circle r="4.5" class="wr-dot ${o.side}" data-a="${ax},${ay}" data-c="${cx},${cy}" data-b="${bx},${by}" data-t0="${o.launchAt}" data-t1="${o.arriveAt}" cx="${ax}" cy="${ay}"/>`;
  }).join("");
  const towns = [...pos].map(([p, [x, y]]) => { const rel = rels.find((r) => r.other === p), in_ = flying.filter((o) => o.from === p).length, out = flying.filter((o) => o.to === p).length;
    return `<g class="wr-town ${p === mine ? "me" : rel?.state || ""}"><circle cx="${x}" cy="${y}" r="${p === mine ? 10 : 8}"/><text x="${x}" y="${y + (p === mine ? 24 : 21)}">${name(p)}</text>${in_ || out ? `<text class="wr-count" x="${x}" y="${y - 13}">${in_ ? `🔴${ar(in_)}` : ""}${out ? ` 🟢${ar(out)}` : ""}</text>` : ""}</g>`; }).join("");
  return `<svg class="wr-map" viewBox="0 0 ${W} ${H}" style="height:${Math.round(H * 0.95)}px" role="img" aria-label="خريطة الجبهة">${lines}${towns}</svg>`;
}
/**
 * The attacks in the air, on the real map of al-Jouf (the same look as «الجوف والتفاوض»): every town a faint
 * dot, ours in gold, the towns we fight in red and named, and each operation on its own arc with a moving dot.
 * The view frames the towns involved (or all of al-Jouf when it is quiet).
 */
function frontMap(map, st) {
  if (!map?.plots?.length) return mapHtml(st);
  const mine = me()?.plot, cell = 10, xy = (p) => { const [x, y] = worldXY(p); return [x * cell + cell / 2, y * cell + cell / 2]; };
  const rels = (st?.rels || []).filter((r) => r.state !== "peace"), flying = liveOps(st).filter((o) => o.status === "flying");
  const involved = new Set([mine, ...rels.map((r) => r.other), ...flying.flatMap((o) => [o.from, o.to])].filter((p) => p != null));
  const all = map.plots.map((t) => xy(t.plot));
  const x0 = Math.max(0, Math.min(...all.map((a) => a[0])) - 30), x1 = Math.min(WORLD.cols * cell, Math.max(...all.map((a) => a[0])) + 30);
  const y0 = Math.max(0, Math.min(...all.map((a) => a[1])) - 22), y1 = Math.min(WORLD.rows * cell, Math.max(...all.map((a) => a[1])) + 22);
  // the view starts on the towns in the war (all of al-Jouf when it is quiet); then it is the mayor's to move
  const Z = (ROOM.fz ||= {}); Z.full = [x0, y0, x1 - x0, y1 - y0];
  const pts = [...involved].map(xy);
  if (pts.length > 1) {
    let a0 = Math.min(...pts.map((p) => p[0])) - 40, a1 = Math.max(...pts.map((p) => p[0])) + 40, b0 = Math.min(...pts.map((p) => p[1])) - 30, b1 = Math.max(...pts.map((p) => p[1])) + 30;
    const w = Math.max(a1 - a0, (b1 - b0) / (Z.full[3] / Z.full[2]), Z.full[2] / 4);
    Z.start = [(a0 + a1) / 2 - w / 2, (b0 + b1) / 2 - w * Z.full[3] / Z.full[2] / 2, w, w * Z.full[3] / Z.full[2]];
  } else Z.start = null;
  const v = Z.mv && Z.mvFull === Z.full.join() ? Z.mv : Z.start || Z.full;
  const places = WORLD.places.map((p) => `<text x="${p.x * cell + cell / 2}" y="${p.y * cell + cell / 2}" class="wm-pl">${p.name}</text>`).join("");
  const byPop = [...map.plots].sort((a, b) => (b.pop || 0) - (a.pop || 0)), rank = new Map(byPop.map((t, i) => [t.plot, i]));
  // my fronts, always (not only while something flies): one arc to each town I am at war with or warned
  const myFronts = rels.filter((r) => ["war", "warning", "hostile"].includes(r.state) && map.plots.some((t) => t.plot === r.other)).map((r) => {
    const f = (map.fronts || []).find((x) => (x.a === mine && x.b === r.other) || (x.b === mine && x.a === r.other)) || { state: r.state };
    const [ax, ay] = xy(mine), [bx, by] = xy(r.other); return frontPath(ax, ay, bx, by, { ...f, state: r.state === "hostile" ? "warning" : r.state }, "ours");
  }).join("");
  const lines = myFronts + flying.map((o, i) => {
    const [ax, ay] = xy(o.from), [bx, by] = xy(o.to), d = Math.hypot(bx - ax, by - ay) || 1;
    const lift = (o.side === "in" ? 1 : -1) * (0.22 * d + (i % 3) * 4), cx = (ax + bx) / 2 + (by - ay) / d * lift, cy = (ay + by) / 2 - (bx - ax) / d * lift;
    return `<path d="M${ax},${ay} Q${cx},${cy} ${bx},${by}" class="wr-line ${o.side}"/><circle r="4" data-r="4" class="wr-dot ${o.side}" data-a="${ax},${ay}" data-c="${cx},${cy}" data-b="${bx},${by}" data-t0="${o.launchAt}" data-t1="${o.arriveAt}" cx="${ax}" cy="${ay}"/>`;
  }).join("");
  const towns = map.plots.map((t) => {
    const [x, y] = xy(t.plot), on = involved.has(t.plot), rel = rels.find((r) => r.other === t.plot), state = t.plot === mine ? "me" : rel?.state || "peace";
    const inN = flying.filter((o) => o.from === t.plot).length, outN = flying.filter((o) => o.to === t.plot).length;
    const pri = (t.plot === mine ? 5e6 : 0) + (on ? 3e6 : 0) + (1e5 - (rank.get(t.plot) || 0)), quiet = !on && (t.era || 0) < 1;
    if (t.plot === DEV_PLOT) return `<g class="wm-t dev ${state}">${devMapMark(x, y, 1.6)}<text x="${x}" y="${y - 14}" data-y="${y}" data-pri="${pri + 4.5e6}" class="wm-name">👑 ${t.town}</text>${t.plot === mine ? "" : `<circle cx="${x}" cy="${y}" r="9" data-r="9" class="wm-hit" data-wrsel="${t.plot}"/>`}</g>`; // the developer's town
    return `<g class="wm-t ${state} ${on ? "on" : ""} ${quiet ? "quiet" : ""}"><circle cx="${x}" cy="${y}" r="${on ? 5 : 3.2}" data-r="${on ? 5 : 3.2}"/><text x="${x}" y="${y - 8}" data-y="${y}" data-pri="${pri}" class="wm-name ${quiet ? "quiet" : ""}">${t.plot === mine ? myLabel(t.town) : t.town}${inN ? ` 🔴${ar(inN)}` : ""}${outN ? ` 🟢${ar(outN)}` : ""}</text>${t.plot === mine ? "" : `<circle cx="${x}" cy="${y}" r="9" data-r="9" class="wm-hit" data-wrsel="${t.plot}"/>`}</g>`;
  }).join("");
  return `<div class="wr-world-box"><svg class="wr-world wr-front" id="wrFront" viewBox="${v.join(" ")}" role="img" aria-label="خريطة الجبهة">${places}${lines}${towns}</svg>
    <div class="wr-zoom" data-for="wrFront"><button type="button" data-wrzoom="1.6" aria-label="قرّب">＋</button><button type="button" data-wrzoom="0.625" aria-label="بعّد">－</button><button type="button" data-wrzoom="0" aria-label="كل الجوف">⤢</button></div></div>`;
}
/** Every second while the room is open: the countdowns and the dots move (the tabs are left alone). */
function tick() {
  if (sheetFor !== "warroom") { clearInterval(ROOM.tick); ROOM.tick = null; $("sheet").classList.remove("warroom"); return; }
  const strip = $("wrStrip"); if (strip) { strip.innerHTML = stripHtml(WARX.st); bindStrip(); }
  const times = WARX.st?.profile ? new Map(launcherTimes(WARX.st).map((x) => [x.key, x])) : new Map();
  document.querySelectorAll(".wr-launcher").forEach((el) => {
    const x = times.get(el.dataset.key); if (!x) return;
    el.className = `wr-launcher ${x.broken ? "broken" : x.left ? "wait" : "ready"}`;
    el.querySelector("i").textContent = x.broken ? "متعطلة: صلّحها" : x.left ? `⏳ ${secLeft(x.left)}` : "✓ جاهزة";
    el.querySelector(".bar span").style.width = `${x.left ? Math.max(4, 100 - x.left / 6000) : 100}%`;
  });
  const now = warNow();
  document.querySelectorAll(".wr-fixing[data-t1]").forEach((el) => { const left = Number(el.dataset.t1) - now; el.textContent = left > 0 ? `⏳ ${fmtLeft(left)}` : "✓ خلص"; });
  document.querySelectorAll(".wr-dot, .cs-army").forEach((d) => {
    const [ax, ay] = d.dataset.a.split(",").map(Number), [cx, cy] = d.dataset.c.split(",").map(Number), [bx, by] = d.dataset.b.split(",").map(Number), t0 = Number(d.dataset.t0), t1 = Number(d.dataset.t1);
    const k = Math.max(0, Math.min(1, (now - t0) / Math.max(1, t1 - t0))), q = 1 - k;
    d.setAttribute("cx", q * q * ax + 2 * q * k * cx + k * k * bx); d.setAttribute("cy", q * q * ay + 2 * q * k * cy + k * k * by);
  });
  if (liveOps(WARX.st).some((o) => o.status === "flying" && o.arriveAt < now - 1500) && !ROOM.polling) { ROOM.polling = true; warPoll(true).then(() => { ROOM.polling = false; if (sheetFor === "warroom") warRoom(ROOM.tab); }); }
}
function bindStrip() {
  document.querySelectorAll("[data-wrop]").forEach((b) => b.addEventListener("click", () => { const o = WARX.st?.ops.find((x) => x.id === b.dataset.wrop); if (o) watch(o); }));
}
/** Watch one operation; the room opens again when the scene is over. */
function watch(o) {
  sfx.tap();
  ROOM.back = true;
  if (o.status === "flying" && o.side === "out") warSalvoScene(salvoOf(o), false);
  else if (o.status === "flying") { toast(`🚨 ${o.bname}: يوصل بعد ${secLeft(o.arriveAt - warNow())}. تشوف المشهد لا وصل`, ""); ROOM.back = false; }
  else if (o.side === "in") warDefenseScene(o, true);
  else replayOp(o);
}
/** Called when a war scene ends: back to the room if the mayor came from it. */
export function roomAfterScene() {
  if (!ROOM.back) return;
  ROOM.back = false;
  setTimeout(() => warRoom(ROOM.tab), 400);
}

/** The enemy town's buildings that may be struck (from its saved copy on the server). */
async function enemyTargets(plot) {
  const c = ROOM.towns.get(plot);
  if (c && Date.now() - c.at < 30000) return c.list;
  try {
    const d = await api(`/world/town/${plot}`), s = unpack(d.town.snapshot), N = Math.round(Math.sqrt(s.tiles.length));
    const dmg = new Map((d.damage || []).map((x) => [`${x.x}:${x.y}`, x.wd]));
    const list = [];
    s.tiles.forEach((t, i) => { if (t.b && !(t.b.build > 0) && canTarget(t.b.id)) list.push({ x: i % N, y: Math.floor(i / N), id: t.b.id, lvl: t.b.lvl || 0, wd: dmg.get(`${i % N}:${Math.floor(i / N)}`) || 0 }); });
    list.sort((a, b) => (TARGET_ORDER.indexOf(a.id) + 1 || 99) - (TARGET_ORDER.indexOf(b.id) + 1 || 99));
    ROOM.towns.set(plot, { at: Date.now(), list });
    return list;
  } catch { return null; }
}
const TARGET_ORDER = ["milhq", "airdef", "radar", "missilepad", "dronebase", "armory", "powerplant", "generator", "solar", "windfarm", "desal", "tank", "factory"];

/** Every pad and drone base with its countdown until it can fire again. */
function launchersHtml(st) {
  const list = launcherTimes(st);
  if (!list.length) return `<div class="need">ما عندك منصات ولا قواعد مسيّرات: ابنها من «البناء ← الدفاع والعسكرية».</div>`;
  return `<p class="hint">كل إطلاق خلال ساعة يطوّل تجهيز المنصة نفسها (٤ دقايق ثم ٦ ثم ٨…): وزّع ضرباتك واختر أهدافك صح.</p><div class="wr-launchers">${list.map((x) => `<div class="wr-launcher ${x.broken ? "broken" : x.left ? "wait" : "ready"}" data-left="${x.left}" data-key="${x.key}">
    <b>${x.kind === "missilepad" ? "🚀" : "🛩️"} ${x.name}</b><i>${x.broken ? "متعطلة: صلّحها" : x.left ? `⏳ ${secLeft(x.left)}` : "✓ جاهزة"}</i><span class="bar"><span style="width:${x.left ? Math.max(4, 100 - x.left / 6000) : 100}%"></span></span></div>`).join("")}</div>`;
}
async function attackTab(st) {
  const wars = st.rels.filter((r) => r.state === "war");
  const ars = st.arsenal, p = st.profile;
  const stock = WEAPON_IDS.filter((w) => !WEAPONS[w].plane && !WEAPONS[w].navy && !weaponBlocker(p, w)).map((w) => `<span class="wr-stock ch-corner">${weaponIcon(w)} ${WEAPONS[w].name} <b>${ar(ars[w])}</b><small>مدى ${ar(WEAPONS[w].blast)}</small>${helpButton("weapon", w, WEAPONS[w].name, { plot: ROOM.enemy ?? undefined })}</span>`).join("");
  const spy = spyCard(st, (await worldMap())?.plots || []);
  if (!wars.length) return `${spy}<h3>🚀 جاهزية المنصات</h3>${launchersHtml(st)}<p class="hint">ما فيه حرب الحين. الهجوم يفتح لا صار بينك وبين مدينة حرب: من «🗺️ الجوف والتفاوض» اضغط أي مدينة وأعلن عليها الحرب أو طالبها بجزية.</p>`;
  if (!wars.some((r) => r.other === ROOM.enemy)) ROOM.enemy = wars[0].other;
  const enemy = wars.find((r) => r.other === ROOM.enemy);
  return `<div class="wr-enemies">${wars.map((r) => `<button type="button" class="${r.other === enemy.other ? "on" : ""}" data-wrenemy="${r.other}">${r.cup ? "🏆" : "🔥"} «${r.town}»<small>${relTimer(r).replace(/^\s*·\s*/, "")}</small></button>`).join("")}</div>
    ${warScore(st, enemy, enemy.town)}
    <div class="wr-aim"><b>🎯 اختر أماكن الضربة على «${enemy.town}»</b><small>تدخل على مدينتهم، وتضغط أي مكان: الضربة تنزل عليه وعلى اللي حوله حسب مدى السلاح. لين ٦ أماكن بالدفعة، ولكل مكان سلاحه. المساجد محمية.</small>
      <button class="btn go block" type="button" id="wrMapTarget">🎯 افتح مدينة «${enemy.town}» واختر الأماكن</button></div>
    <h3>🚀 جاهزية المنصات</h3>${launchersHtml(st)}
    <h3>📦 الذخيرة</h3><div class="wr-stocks">${stock || "—"}</div>${spy}`;
}
/** al-Jouf's towns and fronts (the public map), kept a short while. */
export async function worldMap(force) {
  if (!force && ROOM.map && Date.now() - ROOM.map.at < (ROOM.map.flights?.length ? 8000 : 20000)) return ROOM.map;
  try { const d = await api("/world/map"); ROOM.map = { at: Date.now(), plots: d.plots || [], fronts: d.fronts || [], flights: d.flights || [] }; ghostsSeen(d.ghosts); WNEWS.wanted = d.wanted || WNEWS.wanted || []; } catch { /* the last one, or none */ }
  return ROOM.map;
}
/** Why a relation action is closed for this town (the same rules the server checks). */
function relBlock(r, era, plot) {
  const home = visiting ? visiting.home : S;
  return (home.era || 0) < WAR.minEra ? `مدينتك لازم تصير ${ERAS[WAR.minEra].name} أول` : (era || 0) < WAR.minEra ? "القرى محمية من الحروب"
    : !["hostile", "warning", "war"].includes(r.state) ? eraGap(home.era, era) || stateGapText(me()?.plot, home.era, plot, era) : "";
}
/** The map of al-Jouf in the room: every town, the fronts between them; a tap opens that town's panel below. */
function worldSvg(map, st, legend = "") {
  const mine = me()?.plot, cell = 10, plots = map.plots;
  const xy = (p) => { const [x, y] = worldXY(p); return [x * cell + cell / 2, y * cell + cell / 2]; };
  const all = plots.map((t) => xy(t.plot));
  const x0 = Math.max(0, Math.min(...all.map((a) => a[0])) - 30), x1 = Math.min(WORLD.cols * cell, Math.max(...all.map((a) => a[0])) + 30);
  const y0 = Math.max(0, Math.min(...all.map((a) => a[1])) - 22), y1 = Math.min(WORLD.rows * cell, Math.max(...all.map((a) => a[1])) + 22);
  const rel = (p) => st.rels.find((r) => r.other === p);
  // everyone's fronts pale, mine on top in full colour
  const ours = (f) => f.a === mine || f.b === mine;
  const fronts = [...(ROOM.allFronts ? map.fronts.filter((f) => !ours(f)) : []), ...map.fronts.filter(ours)].map((f) => { const [ax, ay] = xy(f.a), [bx, by] = xy(f.b);
    return frontPath(ax, ay, bx, by, f, ours(f) ? "ours" : "theirs"); }).join("");
  const places = WORLD.places.map((p) => `<text x="${p.x * cell + cell / 2}" y="${p.y * cell + cell / 2}" class="wm-pl">${p.name}</text>`).join("");
  // what is in the air now: mine (from the war state, at once) and everyone's (from the map), each on its curved path
  const now = warNow(), mineOps = (st.ops || []).filter((o) => o.status === "flying").map((o) => ({ ...o, kind: Object.keys(o.load || {}).some((w) => WEAPONS[w]?.kind === "missile") ? "missile" : "drone", heavy: Object.keys(o.load || {}).some((w) => WEAPONS[w]?.heavy) }));
  const air = [...mineOps, ...(map.flights || []).filter((f) => !mineOps.some((o) => o.id === f.id))].filter((o) => o.arriveAt > now - 1000 && plots.some((t) => t.plot === o.from) && plots.some((t) => t.plot === o.to));
  const flights = air.map((o, i) => {
    const [ax, ay] = xy(o.from), [bx, by] = xy(o.to), d = Math.hypot(bx - ax, by - ay) || 1, side = o.to === mine ? "in" : o.from === mine ? "out" : "other";
    const lift = (side === "in" ? 1 : -1) * (0.22 * d + (i % 3) * 3), cx = (ax + bx) / 2 + (by - ay) / d * lift, cy = (ay + by) / 2 - (bx - ax) / d * lift;
    return `<path d="M${ax},${ay} Q${cx},${cy} ${bx},${by}" class="wr-line ${side}"/><circle r="${o.heavy ? 4.5 : 3.2}" data-r="${o.heavy ? 4.5 : 3.2}" class="wr-dot ${side} ${o.kind} ${o.heavy ? "heavy" : ""}" data-a="${ax},${ay}" data-c="${cx},${cy}" data-b="${bx},${by}" data-t0="${o.launchAt}" data-t1="${o.arriveAt}" cx="${ax}" cy="${ay}"/>`;
  }).join("");
  // every town has its name; which names show is decided on the screen (zoom in for more): the most
  // important first (mine, the chosen one, enemies, towns at war, the biggest), never one over another
  const byPop = [...plots].sort((a, b) => (b.pop || 0) - (a.pop || 0)), rank = new Map(byPop.map((t, i) => [t.plot, i]));
  const towns = plots.map((t) => {
    const [x, y] = xy(t.plot), r = rel(t.plot), state = t.plot === mine ? "me" : r?.state || "peace", sel = ROOM.sel === t.plot, atWar = map.fronts.some((f) => (f.a === t.plot || f.b === t.plot) && f.state !== "truce");
    const pri = (t.plot === mine ? 5e6 : 0) + (sel ? 4e6 : 0) + (r && r.state !== "peace" ? 3e6 : 0) + (atWar ? 2e6 : 0) + (1e5 - (rank.get(t.plot) || 0));
    const quiet = !sel && !atWar && t.plot !== mine && (!r || r.state === "peace") && (t.era || 0) < 1; // a village at peace: a small dot, its name when zoomed in
    if (t.plot === DEV_PLOT) return `<g class="wm-t dev ${state} ${sel ? "sel" : ""}">${devMapMark(x, y, 1.6)}<text x="${x}" y="${y - 14}" data-y="${y}" data-pri="${pri + 4.5e6}" class="wm-name">👑 ${t.town}</text><circle cx="${x}" cy="${y}" r="9" data-r="9" class="wm-hit" data-wrsel="${t.plot}"/></g>`; // the developer's town: still tappable (its panel says it is protected)
    return `<g class="wm-t ${state} ${sel ? "sel" : ""} ${atWar ? "fire" : ""} ${quiet ? "quiet" : ""}">${sel ? `<circle cx="${x}" cy="${y}" r="9" class="wm-ring" data-r="9"/>` : ""}<circle cx="${x}" cy="${y}" r="${t.plot === mine ? 5 : 3.6}" data-r="${t.plot === mine ? 5 : 3.6}"/><text x="${x}" y="${y - 8}" data-y="${y}" data-pri="${pri}" class="wm-name ${quiet ? "quiet" : ""}">${t.plot === mine ? myLabel(t.town) : t.town}</text><circle cx="${x}" cy="${y}" r="9" data-r="9" class="wm-hit" data-wrsel="${t.plot}"/></g>`;
  }).join("");
  const Z = (ROOM.wz ||= {}); Z.full = [x0, y0, x1 - x0, y1 - y0];
  const v = Z.mv && Z.mvFull === Z.full.join() ? Z.mv : Z.full;
  Z.mvFull = Z.full.join();
  return `<div class="wr-world-box"><svg class="wr-world" id="wrWorld" data-gbox="${Z.full.join(",")}" viewBox="${v.join(" ")}" role="img" aria-label="خريطة الجوف">${places}${fronts}${towns}${flights}${ghostSvg(Z.full, 8)}</svg>
    <div class="wr-zoom" data-for="wrWorld"><button type="button" data-wrzoom="1.6" aria-label="قرّب">＋</button><button type="button" data-wrzoom="0.625" aria-label="بعّد">－</button><button type="button" data-wrzoom="0" aria-label="كل الخريطة">⤢</button></div>
    <button type="button" class="wr-allfronts ${ROOM.allFronts ? "on" : ""}" data-wrall>${ROOM.allFronts ? "🔥 أخفِ حروب غيرك" : `🔥 شوف كل حروب الجوف (${ar(map.fronts.filter((f) => !ours(f)).length)})`}</button>
    ${legend}</div>`;
}
async function worldTab(st) {
  const map = await worldMap();
  if (!map) return `<div class="need">ما قدرت أحمّل خريطة الجوف.</div>`;
  const mine = me()?.plot, t = map.plots.find((x) => x.plot === ROOM.sel);
  const legend = `<div class="wm-legend"><span class="me">📍 مدينتك</span><span class="war">حرب</span><span class="hostile">توتر</span><span class="truce">هدنة</span><span class="front">جبهتك</span><span class="front theirs">جبهات غيرك</span></div>`;
  return `${worldSvg(map, st, legend)}${t ? diploPanel(st, map, t) : `<p class="hint">اضغط أي مدينة بالخريطة: تطالبها بجزية، تكلّمها، أو تعلن عليها الحرب.</p>${frontsList(map, null)}`}`;
}
/** The wars of al-Jouf in words (everyone can read them): who fights whom, and how many strikes landed. */
function frontsList(map, plot) {
  const mine = me()?.plot, name = (p) => { const n = map.plots.find((x) => x.plot === p)?.town || "مدينة"; return p === mine ? myLabel(n) : n; }, list = map.fronts.filter((f) => plot == null || f.a === plot || f.b === plot);
  if (!list.length) return plot == null ? `<p class="hint">🕊️ ما فيه حروب بالجوف الحين.</p>` : "";
  return `<h3>🔥 جبهات الجوف</h3><div class="rows">${list.map((f) => { const first = f.by === f.b ? f.b : f.a, second = first === f.a ? f.b : f.a, hf = first === f.a ? f.hitsA : f.hitsB, hs = first === f.a ? f.hitsB : f.hitsA;
    return row(`${REL_ICONS[f.state] || "⚔️"} «${name(first)}» ⟵ «${name(second)}»`, f.state === "war" ? `ضربات ${ar(hf)} مقابل ${ar(hs)}` : f.state === "warning" ? "إنذار حرب" : f.state === "truce" ? "هدنة" : "طلب جزية"); }).join("")}</div>`;
}
/** One town: what stands between us, and everything we can do with it (tribute, war, talk, truce, peace). */
function diploPanel(st, map, t) {
  const mine = me()?.plot, now = warNow();
  if (t.plot === mine) {
    const sb = st.shieldBuy || {};
    return `<div class="dp-card"><div class="dp-top"><b>📍 مدينتك «${t.town}»</b><small>${ERAS[t.era || 0].name}</small></div>
      ${onMeHtml(st.jouf?.bounty)}${sb.until > now ? `<p class="dp-shield">🛡️ درعك شغال · باقي ${fmtLeft(sb.until - now)}</p>` : `<p class="hint">ما عليك درع. ترفعه من «🛡️ الدفاع والدرع».</p>`}</div>${frontsList(map, t.plot)}`;
  }
  const r = st.rels.find((x) => x.other === t.plot) || { state: "peace", hist: [], chat: [] };
  if (r.cup) return cupCard(st, r, t);
  const block = relBlock(r, t.era, t.plot);
  const acts = relActions(r.state === "peace" && !r.hist?.length && !r.chat?.length ? null : { ...r, a: Math.min(mine, t.plot), b: Math.max(mine, t.plot) }, mine, now, block);
  // ساعة الصفر: before it, the buttons say when they open (the server refuses them too)
  const zeroLeft = ZERO.at - now;
  if (zeroLeft > 0) for (const k of ["war", "tribute", "say", "endchat"]) acts[k] = `⏳ تنفتح بساعة الصفر: بعد ${fmtLeft(zeroLeft)}`;
  const most = tributeMax(t.money);
  const big = (act, icon, label, sub, cls = "") => `<button type="button" class="dp-act ${cls}" data-dp="${act}" ${acts[act] ? `data-why="${acts[act]}" aria-disabled="true"` : ""}><i>${icon}</i><b>${label}</b><small>${acts[act] || sub}</small></button>`;
  const ask = r.tribute && r.tribute.by !== mine ? `<div class="dp-alert"><b>🪙 يطالبونك بجزية ${money(r.tribute.amount)} ريال</b><small>ادفع: سلام شهر بالجوف · ارفض أو لا ترد خلال ${fmtLeft(r.tribute.until - now)}: حرب</small>
      <div class="dp-row"><button class="btn go" type="button" data-dpdo="pay">🪙 ادفع ${money(r.tribute.amount)}</button><button class="btn danger" type="button" data-dpdo="refuse">✋ ارفض (حرب)</button></div></div>`
    : r.tribute ? `<div class="dp-wait">🪙 طلبت جزية ${money(r.tribute.amount)} ريال · ينتظر ردهم ${fmtLeft(r.tribute.until - now)}، بعدها حرب</div>` : "";
  const offer = r.offer && r.offer.by !== mine ? `<div class="dp-alert calm"><b>${r.offer.kind === "truce" ? "🏳️ يعرضون هدنة" : "🤝 يعرضون صلح"}</b><div class="dp-row"><button class="btn go" type="button" data-dpdo="accept">✓ اقبل</button><button class="btn" type="button" data-dpdo="reject">✋ ارفض</button></div></div>` : "";
  let form = "";
  if (ROOM.form === "tribute" && !acts.tribute) {
    const v = Math.min(most, Math.max(WAR.tribute.min, ROOM.amount || Math.round(most / 2 / 500) * 500));
    form = `<div class="dp-form"><b>🪙 كم تطلب من «${t.town}»؟</b>
      <div class="dp-amount"><output id="dpAmt">${money(v)}</output><small>ريال</small></div>
      <input type="range" id="dpRange" min="${WAR.tribute.min}" max="${most}" step="500" value="${v}">
      <div class="dp-scale"><small>${money(WAR.tribute.min)}</small><small>الحد ${money(most)} (${ar(Math.round(WAR.tribute.share * 100))}٪ من ميزانيتهم)</small></div>
      <p class="hint">إذا دفعوا: يوصلك المبلغ، وسلام بينكم شهر بالجوف (${fmtLeft(WAR.T.tributePeace)}). إذا رفضوا أو ما ردوا خلال يوم بالجوف (${fmtLeft(WAR.T.tributeAnswer)}): الحرب تنعلن لحالها.</p>
      <div class="dp-row"><button class="btn go" type="button" data-dpdo="tribute">أرسل الطلب</button><button class="btn" type="button" data-dpform="">إلغاء</button></div></div>`;
  } else if (ROOM.form === "war" && !acts.war) {
    // before the war: what it is worth, as things stand (the owner, 28 Nov 2026), and its rules in three lines
    const k = ROOM.stakes && ROOM.stakes.other === t.plot ? ROOM.stakes : null;
    form = `<div class="dp-form dp-stakes"><b>⚔️ قبل لا تعلن الحرب على «${t.town}»</b>
      ${k ? `<div class="dp-bet"><div class="win"><small>لو فزت تاخذ</small><b>+${money(k.win)}</b><small>ريال</small></div><div class="lose"><small>لو خسرت تدفع</small><b>−${money(k.lose)}</b><small>ريال</small></div></div>` : `<p class="hint">نحسب…</p>`}
      <div class="dp-how"><b>📊 الحرب ما تنحسب بعدد الصواريخ</b><ul><li>تنحسب بقيمة اللي ينكسر من مدينتك، كنسبة من قيمة مدينتك كلها.</li><li>المباني الغالية (الأبراج العالية والفنادق والمولات) تكسر نسبة أكبر لو انضربت.</li><li>المبنى اللي تصلّحه وينضرب مرة ثانية، ينحسب ضرره من جديد.</li></ul>
        <small>مثال: مدينة قيمتها ١٠٠ مليون وانكسر منها ٥٠ مليون = ٥٠٪. ممكن تطلق صواريخ أكثر من خصمك وتخسر، لو مبانيك أغلى.</small></div>
      <ul class="dp-rules"><li>الحرب تبدأ على طول وتطول ${fmtLeft(WAR.T.war)}.</li><li>بنهايتها: اللي تضررت مدينته أكثر (بالنسبة لحجمها) يخسر ويدفع ${ar(Math.round(WAR.prize * 100))}٪ من فلوسه.</li><li>واللي نص مدينته أو أكثر خراب بنهايتها تنزل درجة.</li></ul>
      <p class="hint">المبالغ تقريبية حسب فلوسكم الحين، وتنحسب بنهاية الحرب.</p>
      ${k?.dinarWait > 0 ? `<div class="need dinar-wait">${dinarWaitText(t.town, k.dinarWait)}</div>` : ""}
      <div class="dp-row"><button class="btn danger" type="button" data-dpdo="war" ${k ? "" : "disabled"}>⚔️ أعلن الحرب</button><button class="btn" type="button" data-dpform="">تراجع</button></div></div>`;
  } else if (ROOM.form === "chat") {
    const lines = r.chat || [];
    form = `<div class="dp-chat"><div class="dp-lines" id="dpLines">${lines.length ? lines.map((l) => `<p class="${l.by === mine ? "me" : "them"}"><span>${escapeHtml(l.text)}</span><small>${worldDate(l.at).toLocaleTimeString("ar-SA", { hour: "numeric", minute: "2-digit" })}</small></p>`).join("") : `<p class="dp-empty">اكتب تهديدك أو شروطك. يوصلهم إشعار ويقدرون يردون هنا.</p>`}</div>
      <div class="dp-send"><input id="wrSay" type="text" maxlength="200" placeholder="اكتب رسالتك…" enterkeyhint="send"><button class="btn go" type="button" data-dpdo="say">إرسال</button></div>
      ${r.chatOpen ? `<button class="btn danger block" type="button" data-dpdo="endchat">⚔️ أنهِ المحادثة${acts.war ? "" : " وابدأ الحرب"}</button>` : ""}</div>`;
  }
  const watchable = map.fronts.some((f) => (f.a === t.plot || f.b === t.plot) && f.state !== "truce" && f.a !== mine && f.b !== mine);
  const med = st.medals?.[t.plot] || [];
  return `<div class="dp-card"><div class="dp-top"><b>${REL_ICONS[r.state]} «${t.town}»${med.map((x) => ` <span class="medal" title="${x.name}">${medalSvg(medalId(x), 24)}</span>`).join("")}</b><small>${t.owner ? `العمدة ${t.owner} · ` : ""}${ERAS[t.era || 0].name}${med.length ? ` · ${med.map((x) => x.name).join(" · ")}` : ""}</small></div>
      <div class="dp-state ${r.state}">${REL_NAMES[r.state]}${relTimer(r)}</div>
      ${warScore(st, r, t.town)}${ask}${offer}
      ${r.state === "war" ? `<button class="btn go block dp-go" type="button" data-dpdo="attack">🎯 هاجم «${t.town}» الحين</button>` : ""}
      ${r.state === "war" && (r.hurt?.me || 0) >= SURRENDER_AT ? `<button class="btn danger block dp-surrender" type="button" data-dpdo="surrender">🏳️ استسلم وأنهِ الحرب<small>مدينتك تضررت ${ar(Math.round(r.hurt.me * 100))}٪: الحرب تخلص الحين بفوز «${t.town}»، تدفع جائزة الحرب، وتسلم من باقي الضربات</small></button>` : ""}
      <div class="dp-acts">${big("tribute", "🪙", "طالب بجزية", most >= WAR.tribute.min ? `لين ${money(most)} ريال` : "ميزانيتهم ما تكفي")}${big("war", "⚔️", "أعلن الحرب", WAR.T.warning > 0 ? `تبدأ بعد ${fmtLeft(WAR.T.warning)}` : `تبدأ على طول · ${fmtLeft(WAR.T.war)}`, "danger")}
        ${big("say", "💬", "محادثة", r.chatOpen ? `${ar((r.chat || []).length)} رسالة` : "تهديد أو شروط بكلامك")}${["warning", "war"].includes(r.state) ? big("truce", "🏳️", "اعرض هدنة", "توقف الضربات فترة") : ""}${r.state !== "peace" ? big("peace", "🤝", "اقترح صلح", "تنتهي الحرب") : ""}</div>
      ${st.jouf?.ally?.others?.includes(t.plot) ? `<div class="dp-wait">🤝 حليفك: تحالف «${escapeHtml(st.jouf.ally.name)}»</div>` : !JOUF_ALLY_OFF && !st.jouf?.ally?.full && !["warning", "war", "hostile"].includes(r.state) ? `<button class="btn block" type="button" id="dpAlly" data-town="${escapeHtml(t.town)}">${st.jouf?.ally ? `🤝 ادعُ «${escapeHtml(t.town)}» للتحالف` : `🤝 اعرض تحالف على «${escapeHtml(t.town)}»`}</button>` : ""}
      <button class="btn block bn-room" type="button" id="dpBounty" data-town="${escapeHtml(t.town)}">🎯 حطه مطلوب<small>${(WNEWS.wanted || []).find((w) => w.plot === t.plot) ? `على راسه ${ar((WNEWS.wanted || []).find((w) => w.plot === t.plot).pot)} دينار` : "مكافأة سرية على راسه"}</small></button>
      ${form}${watchable ? `<button class="btn block" type="button" id="dpFollow">${WARX.follow?.plot === t.plot ? "👁️ أوقف المتابعة" : "👁️ تابع حربها: تشوف كل ضربة تنزل عليها"}</button>` : ""}</div>${frontsList(map, t.plot)}`;
}
/**
 * A war running: how hurt each side is so far (the town hurt more, for its size, loses at the end), and how much of
 * my town is out of action now (half or more at the end: a stage lost). The server's numbers, a minute old at most.
 */
/**
 * «دوري أبطال الجوف» (the owner, 19 Dec 2026: the gaps «اشتغل عليها وخلصها»): a cup opponent is no war of words: no tribute,
 * talk, truce, peace or surrender; only the attack, the match's score (each alliance's loss) and its clock.
 */
function cupCard(st, r, t) {
  return `<div class="dp-card dp-cup"><div class="dp-top"><b>🏆 «${t.town}»</b><small>${t.owner ? `العمدة ${t.owner} · ` : ""}${ERAS[t.era || 0].name}</small></div>
    <div class="dp-state war">مواجهة «دوري أبطال الجوف»${relTimer(r)}</div>
    ${warScore(st, r, t.town)}
    <button class="btn go block dp-go" type="button" data-dpdo="attack">🎯 هاجم «${t.town}» الحين</button>
    <p class="hint">ما تحتاج تعلن حرب، والدرع والغياب ما يحمون أحد في المواجهة. بعد ما تخلص ترجع المدن مثل ما كانت، إلا الفلوس والصواريخ والاعتراضات اللي انصرفت.</p></div>`;
}
function warScore(st, r, town) {
  if (r.cup && r.cupLoss) {
    const { me: a = 0, them: b = 0 } = r.cupLoss, w = (v) => `${Math.min(100, v)}%`, pc = (v) => `${ar(Math.round(v * 10) / 10)}٪`;
    const ahead = Math.abs(a - b) < 0.05 ? (a + b ? "متعادلين الحين" : "ما أحد ضرب للحين") : a < b ? "🏆 تحالفك متقدم الحين" : "⚠️ خصمك متقدم الحين";
    return `<div class="dp-score"><div class="bars"><small>تحالفك «${escapeHtml(r.cupTeams?.me || "")}» خسر</small><i><i style="width:${w(a)}"></i></i><b>${pc(a)}</b>
      <small>«${escapeHtml(r.cupTeams?.them || town)}» خسر</small><i><i style="width:${w(b)}"></i></i><b>${pc(b)}</b></div><b>${ahead}</b>
      <small class="tip">اللي يوصل ١٠٠٪ يخسر علطول، وبنهاية الوقت يفوز الأقل خسارة.</small></div>`;
  }
  if (!r.hurt || !["warning", "war"].includes(r.state)) return "";
  const pc = (v) => `${ar(Math.round((v || 0) * 100))}٪`, w = (v) => `${Math.round(Math.min(1, v || 0) * 100)}%`;
  const ahead = Math.abs(r.hurt.me - r.hurt.them) < 0.0005 ? (r.hurt.me + r.hurt.them ? "متعادلين الحين" : "ما أحد ضرب للحين: لو خلصت كذا تعادل") : r.hurt.me < r.hurt.them ? "🏆 أنت متقدم الحين" : "⚠️ خصمك متقدم الحين";
  const ruin = st.ruin || 0, at = st.ruinAt || 0.5;
  return `<div class="dp-score"><div class="bars"><small>مدينتك تضررت</small><i><i style="width:${w(r.hurt.me)}"></i></i><b>${pc(r.hurt.me)}</b>
      <small>«${town}» تضررت</small><i><i style="width:${w(r.hurt.them)}"></i></i><b>${pc(r.hurt.them)}</b></div>
    <b>${ahead}</b>
    <small class="tip">🏚️ الخراب بمدينتك الحين ${pc(ruin)}${ruin >= at ? ` — لو خلصت الحرب كذا تنزل درجة! صلّح المعطّل وشيل الركام` : ` (لو وصل ${pc(at)} بنهاية الحرب تنزل درجة)`}</small></div>`;
}
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function shieldCard(st) {
  const sb = st.shieldBuy, now = warNow();
  if (!sb) return "";
  if (sb.until > now) return `<div class="dp-shieldcard on ch-corner"><b>🛡️ درع الحماية شغال</b><small>باقي ${fmtLeft(sb.until - now)} · ما ينضرب فيك شي. إذا هاجمت أحد ينكسر.</small>${helpButton("topic", "shield", "درع الحماية")}</div>`;
  const wait = sb.next > now ? sb.next - now : 0;
  return `<div class="dp-shieldcard ch-corner">${helpButton("topic", "shield", "درع الحماية")}<b>🛡️ درع الحماية</b><small>يحميك ٣ أيام (${fmtLeft(sb.last)}). لو رفعته وأنت بحرب، تنتهي الحرب على طول بدون فوز ولا خسارة، وخصمك يقدر يعلن عليك حرب جديدة بعد ما يخلص. إذا خلص، ما ترفعه مرة ثانية إلا بعد ٤ أيام. إذا هاجمت وأنت عليه ينكسر.</small>
    <button class="btn go block" type="button" id="wrShield" ${wait ? `data-why="الدرع ينفتح لك بعد ٤ أيام من نهايته: تقدر بعد ${fmtLeft(wait)}" aria-disabled="true"` : ""}>${wait ? `متاح بعد ${fmtLeft(wait)}` : `ارفع الدرع · ${money(sb.price)} ريال`}</button></div>`;
}
function defTab(st) {
  const p = st.profile, ars = st.arsenal, caps = st.caps, home = visiting ? visiting.home : S;
  const drones = kindSum(ars, "drone"), missiles = kindSum(ars, "missile");
  const room = (w) => w === "intc" ? caps.intc - ars.intc : WEAPONS[w].kind === "drone" ? caps.drones - drones : caps.missiles - missiles;
  const line = (w, name, icon, price, why) => `<div class="war-arm ch-corner ${why ? "locked" : ""}">${helpButton("weapon", w, name, { lock: why })}<b class="ic">${icon}</b><span><b>${name}</b><small>${why || `عندك <b>${ar(ars[w])}</b> · السعر ${money(price)}${WEAPONS[w]?.state ? ` و${ar(WEAPONS[w].dinar)} دينار` : ""}`}</small></span>
    ${why ? "" : w !== "intc" && caps.open
      ? `<span class="wr-buy"><button class="btn" type="button" data-wrbuy="${w}" data-n="1" ${home.money < price ? "disabled" : ""}>+١</button><button class="btn go" type="button" data-wrbuy="${w}" data-n="5" ${home.money < price * 5 ? "disabled" : ""}>+٥</button></span>`
      : `<span class="wr-buy"><button class="btn" type="button" data-wrbuy="${w}" data-n="1" ${room(w) <= 0 || home.money < price ? "disabled" : ""}>+١</button><button class="btn go" type="button" data-wrbuy="${w}" data-n="${Math.max(0, room(w))}" ${room(w) <= 0 ? "disabled" : ""}>عبّي (${ar(Math.max(0, room(w)))})</button></span>`}</div>`;
  // two views (the owner, 28 Nov 2026): «دفاعي» (chances, refill, shield, deputy) and «الترسانة» (what you hold and buy)
  if ((ROOM.defView || "mine") === "arsenal") return `${subTabs("def", "arsenal", DEF_VIEWS)}${helpHeading("دليل الأسلحة", "arsenal")}<div class="war-grid">
      <div><b>${ar(drones)}<small>/${ar(caps.drones)}</small></b><span>🛩️ مسيّرات</span></div><div><b>${ar(missiles)}<small>/${ar(caps.missiles)}</small></b><span>🚀 صواريخ</span></div>
      <div><b>${ar(ars.intc)}<small>/${ar(caps.intc)}</small></b><span>🛡️ اعتراضية</span></div><div><b>${ar(Math.round(st.intercept.missile * 100))}٪</b><span>صدّ الصواريخ</span></div></div>
    <div class="wr-types">${WEAPON_IDS.filter((w) => ars[w] > 0).map((w) => `<span class="ch-corner">${weaponIcon(w)}<small>${WEAPONS[w].name}</small><b>${ar(ars[w])}</b>${helpButton("weapon", w, WEAPONS[w].name)}</span>`).join("") || `<small class="hint">ما عندك صواريخ ولا مسيّرات للحين</small>`}</div>
    <div class="rows">${p.airdefs.length || (p.forts || []).length ? line("intc", WAR.interceptor.name, weaponIcon("intc"), WAR.interceptor.price, "") : line("intc", WAR.interceptor.name, weaponIcon("intc"), WAR.interceptor.price, "ابنِ بطارية دفاع جوي أول")}
      ${WEAPON_IDS.filter((w) => !WEAPONS[w].plane && !WEAPONS[w].navy && (!WEAPONS[w].state || st.jouf?.fac?.makes?.includes(w))).map((w) => line(w, WEAPONS[w].name, weaponIcon(w), weaponPrice(w, home.era), weaponBlocker(p, w))).join("")}</div>
    <button class="btn block arms-market-btn" type="button" data-armsmarket>🏭 سوق صواريخ الدول: الطوفان، البرق، الشبح، الرعد، الحرّة</button>`;
  return `${subTabs("def", "mine", DEF_VIEWS)}${guardHtml(st)}
    <div class="sheet-actions keep"><button class="btn go block" type="button" id="wrFillAll">${caps.open ? `⚡ عبّي الاعتراضية (${ar(ars.intc)}/${ar(caps.intc)})` : "⚡ عبّي كل شي مرة وحدة"}</button></div>
    ${shieldCard(st)}
    <div class="rows">${row(`📡 الرادار ${p.radars.some((r) => r.wd < 85) ? "✓" : "✕"} · 🛡️ البطاريات ${ar(p.airdefs.length)}${HEAVY_ON ? ` · 🏰 الحصن ${ar((p.forts || []).length)}` : ""}`, "")}
      ${row("🧑‍💼 النائب", st.settings.refill || st.settings.repair ? `✓ لين ${money(st.settings.budget)} باليوم` : "✕ موقف")}</div>
    <button class="btn block" type="button" id="wrDeputy">⚙️ أوامر النائب والقيادة التفصيلية</button>
    <details class="wr-more"><summary>🎬 عرض الهجمات عليك</summary>
    <div class="wr-modes">${[["full", "مشاهد كاملة", "كل الهجمات بمشهد واحد"], ["fast", "مشاهد سريعة", "نفس المشهد بضعف السرعة"], ["off", "التقرير بس", "بدون مشاهد"]].map(([k, n, t]) => `<button type="button" class="${sceneMode() === k ? "on" : ""}" data-wrmode="${k}"><b>${n}</b><small>${t}</small></button>`).join("")}</div>
    <p class="hint">كل اللي يوصلك من هجمات، من مدينة وحدة أو أكثر، ينعرض مرة وحدة مع بعض، وبعده تقرير واحد.</p>
    </details>`;
}
/** One damaged building: its state, and a button that becomes the time left once its repair (or rubble clearing) runs. */
function fixRowHtml({ x, y, b }, home) {
  const k = `${x}:${y}`, run = b.flat ? world.fx?.clearing?.get(k) : world.fx?.repairs?.get(k);
  const cost = b.flat ? rubbleCostOf(b.id, b.lvl, WAR, home.era) : repairCostOf(b.id, b.wd, WAR, home.era, b.lvl);
  const btn = run ? `<span class="btn wr-fixing" data-t1="${run.end}">⏳ ${fmtLeft(run.end - warNow())}</span>`
    : `<button class="btn go" type="button" data-wrfix="${k}" data-flat="${b.flat ? 1 : ""}" ${home.money < cost ? "disabled" : ""}>${b.flat ? "🧹 شيل" : "صلّح"}<small>${money(cost)}</small></button>`;
  return `<div class="row" data-wrrow="${k}"><span><b>${b.flat ? `🧱 ركام ${B[b.id].name}` : B[b.id].name}</b><small>${b.flat ? "انهدم: شيله وابنِ من جديد" : stateTag(b.wd)}</small></span>${btn}</div>`;
}
/** What «صلّح الكل» / «شيل كل الركام» would do now: the damaged (or the rubble) not yet being worked on, the worst first. */
function fixTodo(hurt, flat) {
  return hurt.filter(({ x, y, b }) => !!b.flat === flat && !(flat ? world.fx?.clearing?.get(`${x}:${y}`) : world.fx?.repairs?.get(`${x}:${y}`)));
}
const fixCost = (b, home) => (b.flat ? rubbleCostOf(b.id, b.lvl, WAR, home.era) : repairCostOf(b.id, b.wd, WAR, home.era, b.lvl));
/** «🔧 صلّح الكل» and «🧹 شيل كل الركام»: each for one total; when the money is short, the worst go first. */
function fixAllHtml(hurt, home) {
  const btn = (flat, label) => { const todo = fixTodo(hurt, flat); if (!todo.length) return ""; const total = todo.reduce((n, { b }) => n + fixCost(b, home), 0);
    return `<button class="btn ${flat ? "" : "go"} block" type="button" data-wrfixall="${flat ? "flat" : "fix"}">${label} (${ar(todo.length)}) · ${money(total)} ريال</button>${home.money < total ? `<p class="hint">فلوسك ما تكفي الكل: يبدأ بالأهم لين تخلص الفلوس.</p>` : ""}`; };
  const html = btn(false, "🔧 صلّح الكل") + btn(true, "🧹 شيل كل الركام");
  return html ? `<div class="sheet-actions keep">${html}</div>` : "";
}
function logTab(st) {
  const home = visiting ? visiting.home : S, N = Math.round(Math.sqrt(home.tiles.length));
  const hurt = []; home.tiles.forEach((t, i) => { if (t.b?.wd > 0) hurt.push({ x: i % N, y: Math.floor(i / N), b: t.b }); });
  hurt.sort((a, b) => b.b.wd - a.b.wd);
  const ops = (st.ops || []).filter((o) => o.status === "done").slice(0, 20);
  const filter = ROOM.logFilter || "all";
  const shown = ops.filter((o) => filter === "all" || (filter === "in" ? o.side === "in" : o.side === "out"));
  return `<h3>🔧 الأضرار (${ar(hurt.length)})</h3>
    ${hurt.length ? `${fixAllHtml(hurt, home)}<div class="rows">${hurt.map((h) => fixRowHtml(h, home)).join("")}</div>` : `<p class="hint">ما فيه أضرار. ✓</p>`}
    <h3>📜 العمليات</h3><div class="wr-enemies">${[["all", "الكل"], ["in", "الوارد"], ["out", "الصادر"]].map(([k, n]) => `<button type="button" class="${filter === k ? "on" : ""}" data-wrlog="${k}">${n}</button>`).join("")}</div>
    ${shown.length ? `<div class="rows">${shown.map((o) => { const r = o.result, out = o.side === "out"; return `<button class="row link" type="button" data-wrop="${o.id}"><span><b>${out ? "➡️ على" : "⬅️ من"} «${out ? o.toTown : o.fromTown}»</b><small>${o.bname} · ${weaponsText(o.load)}</small></span><b class="${r?.dmg ? (out ? "plus" : "minus") : out ? "minus" : "plus"}">${r?.blocked ? "ما أصابت" : r?.dmg ? `إصابة ${ar(r.dmg)}٪` : "انعترضت"} ▶️</b></button>`; }).join("")}</div>` : `<p class="hint">ما فيه عمليات للحين.</p>`}`;
}

/**
 * The town's own chances against each weapon, on top of the room (the server's numbers), and the one thing
 * that would raise them most.
 */
function guardHtml(st) {
  const p = st.profile || {}, ok = (it) => it && it.wd < 85, ads = (p.airdefs || []).filter(ok), radar = (p.radars || []).some(ok);
  const best = Math.max(-1, ...ads.map((a) => a.lvl || 0)), eraNow = (visiting ? visiting.home : S).era || 0;
  const tip = !ads.length ? "🛡️ ما عندك دفاع جوي شغال: ابنِ بطارية عشان تتصدى" : !radar ? "📡 ما عندك رادار شغال: ابنِه ويرتفع تصديك تقريبًا للضعف"
    : best < 1 && eraNow >= 2 ? "⬆️ طوّر البطارية لـ«متوسط المدى» يرتفع تصديك" : best < 2 && eraNow >= 3 ? "⬆️ طوّر البطارية لـ«متقدم» يرتفع تصديك"
    : ads.length < 3 ? "➕ كل بطارية زيادة (لين ٣) ترفع تصديك شوي" : HEAVY_ON && !(p.forts || []).some(ok) ? "🏰 ابنِ «منظومة الحصن»: بدونها صاروخ الزلزال والإعصار يخلون مبانيك ركام" : "✓ دفاعك بأعلى ما يقدر";
  // one short row (the owner, 28 Nov 2026): the best chance against drones, missiles and (when on) the destructive ones
  const bestOf = (kind) => Math.max(0, ...WEAPON_IDS.filter((w) => WEAPONS[w].kind === kind && !WEAPONS[w].heavy && !WEAPONS[w].navy).map((w) => st.intercept?.[w] || 0));
  const heavy = WEAPON_IDS.filter((w) => WEAPONS[w].heavy && !WEAPONS[w].state), cells = [["🛩️", "المسيّرات", bestOf("drone")], ["🚀", "الصواريخ", bestOf("missile")], ...(heavy.length ? [["🧱", "المدمّرة", Math.max(...heavy.map((w) => st.intercept?.[w] || 0))]] : []),
    ...WEAPON_IDS.filter((w) => WEAPONS[w].heavy && WEAPONS[w].state).map((w) => [WEAPONS[w].icon, WEAPONS[w].name.replace(/^صاروخ /, ""), st.intercept?.[w] || 0])]; // «الطوفان» and «النيزك»: 0 until the fort is upgraded
  const forts = (st.profile?.forts || []).length;
  return `<div class="wr-guard wr-guard2 ch-corner"><b>🛡️ تصدّيك</b>${helpButton("topic", "defense", "أرقام الدفاع الجوي")}<div>${cells.map(([i, n, v]) => `<span><small>${i} ${n}</small><b>${ar(Math.round(v * 100))}٪</b></span>`).join("")}</div><small>${tip}</small>${forts ? `<button class="btn block arms-market-btn" type="button" data-armsfort>🛡️ تطوير منظومة الحصن ضد الطوفان والنيزك</button>` : ""}</div>`;
}
/** Open the war room (or draw it again) on a tab. */
export async function warRoom(tab = ROOM.tab) {
  if (!worldMode) return;
  const draw = ROOM.draw = (ROOM.draw || 0) + 1;
  if (tab === "talk" || tab === "enemies") { if (ROOM.talk != null) ROOM.sel = ROOM.talk; tab = "world"; }
  if (tab === "feed") { ROOM.logView = "feed"; tab = "log"; }
  if (tab === "rank") { ROOM.worldView = "rank"; tab = "world"; }
  if (tab === "world" && ROOM.sel != null && ROOM.focusSel) ROOM.worldView = "map";
  ROOM.tab = tab;
  const draft = $("wrSay")?.value || "", typing = document.activeElement?.id === "wrSay";
  const home = visiting ? visiting.home : S;
  if (!home.tiles.some((t) => t.b?.id === "milhq")) { startRoom(home); return; } // no command centre yet: three steps to start
  if (!WARX.st) sheet(`<h2>⚔️ غرفة العمليات</h2><p class="hint">نحمّل…</p>`, "warroom");
  const openedAt = sheetAt, openedFrom = sheetFor;
  const stillOpen = () => worldMode && draw === ROOM.draw && sheetAt === openedAt && sheetFor === openedFrom;
  if (!WARX.st) await warPoll(true);
  else if ((WARX.syncTown !== home || WARX.syncKey !== warTownKey(home)) && ROOM.synced !== warTownKey(home)) { ROOM.synced = warTownKey(home); await warSyncNow(false); await warPoll(true); } // a military building just built: the server sees it now (no reopening; tried once per change)
  if (!stillOpen()) return;
  const st = WARX.st;
  if (!st) { netFailSheet("⚔️ غرفة العمليات", "warroom", () => warRoom(tab)); return; } // with «حاول مرة ثانية», never a dead end
  const body = tab === "attack" ? await attackTab(st) : tab === "air" ? airTab(st) : tab === "navy" ? navyTab(st) : tab === "def" ? defTab(st) : tab === "world" ? (ROOM.worldView === "rank" ? subTabs("world", "rank", WORLD_VIEWS) + rankHtml(await worldMap(), "room") : subTabs("world", "map", WORLD_VIEWS) + await worldTab(st))
    : ROOM.logView === "feed" ? subTabs("log", "feed", LOG_VIEWS) + feedHtml(await warFeed()) : subTabs("log", "mine", LOG_VIEWS) + logTab(st);
  if (!stillOpen()) return;
  const mine = me()?.plot, asks = st.rels.filter((r) => (r.tribute && r.tribute.by !== mine) || (r.offer && r.offer.by !== mine) || (r.chatOpen && r.chat?.at(-1)?.by === r.other));
  const wars = st.rels.filter((r) => ["war", "warning"].includes(r.state)).length, inc = st.ops.filter((o) => o.side === "in" && o.status === "flying"), incoming = inc.length, attackers = new Set(inc.map((o) => o.from)).size;
  const keep = $("sheetBody").querySelector(".wr-body")?.scrollTop || 0;
  // the top: one head (the town, its stage, three numbers), then only what needs the mayor now
  sheet(`<div class="wr-head wr-head2"><span class="wr-radar"><i></i></span><div class="ch-room-name"><h2>غرفة العمليات</h2><small>«${escapeHtml(home.name || "مدينتك")}» · ${home.state ? "👑 دولة" : ERAS[home.era || 0].name}</small></div>${helpButton("topic", "warroom", "غرفة العمليات")}<button type="button" class="wr-guide" id="wrGuide">📖 الدليل</button></div>
    <div class="wr-kpis wr-kpis3"><div class="${wars ? "hot" : ""}"><b>${ar(wars)}</b><span>🔥 حروب</span></div><div class="${incoming ? "hot" : ""}"><b>${ar(incoming)}</b><span>🚨 ${attackers > 1 ? `هجوم من ${ar(attackers)} مدن` : "هجوم جاي"}</span></div>
      <div><b>${home.money >= 1e6 ? `${ar((home.money / 1e6).toFixed(1))} م` : money(home.money)}</b><span>💰 الميزانية</span></div></div>
    ${st.besieged ? `<div class="wr-stand">🛡️ <b>صامد</b> قدام مدينتين: دفاعك يعترض أكثر (+${ar(WAR.besieged.intc * 100)}٪) وضرباتهم أضعف (−${ar((1 - WAR.besieged.dmg) * 100)}٪)</div>` : ""}
    ${st.truceAll ? `<div class="dp-alert calm" style="margin-bottom:8px"><b>🕊️ هدنة عامة</b><small>${st.truceEnd > warNow() ? `تنتهي الهدنة وتنفتح الحرب بعد ${fmtLeft(st.truceEnd - warNow())}.` : wars ? "ما فيه إعلان حروب جديدة، والحروب المفتوحة تكمل لين تخلص." : "ما فيه حروب الحين. الهدنة مستمرة لين يعلن المطور نهايتها."}</small></div>` : ""}
    <div class="wr-strip" id="wrStrip" ${liveOps(st).length ? "" : "hidden"}>${stripHtml(st)}</div>
    ${(st.jouf?.ally?.incoming || []).length ? `<button type="button" class="wr-ask ally-in" id="wrAllyIn" style="--ally:${st.jouf.ally.color}">🚨 ${st.jouf.ally.badge} حليفك «${escapeHtml(st.jouf.ally.town)}» عليه ${ar(st.jouf.ally.incoming.length)} ${st.jouf.ally.incoming.length === 1 ? "ضربة" : "ضربات"} بالجو: أولها بعد ${fmtLeft(Math.min(...st.jouf.ally.incoming.map((o) => o.arriveAt)) - warNow())} · افزع له ←</button>` : ""}
    ${asks.filter((r) => !(tab === "world" && ROOM.sel === r.other)).map((r) => `<button type="button" class="wr-ask" data-wrask="${r.other}">${r.tribute && r.tribute.by !== mine ? `🪙 «${r.town}» تطالبك بجزية ${money(r.tribute.amount)} · باقي ${fmtLeft(r.tribute.until - warNow())}` : r.offer && r.offer.by !== mine ? `${r.offer.kind === "truce" ? "🏳️" : "🤝"} «${r.town}» تعرض ${r.offer.kind === "truce" ? "هدنة" : "صلح"}` : `💬 رسالة من «${r.town}»`}<b>افتح ←</b></button>`).join("")}
    <div class="war-tabs wr-tabs">${TABS.map(([k, n]) => `<button type="button" class="${k === tab ? "on" : ""}" data-wrtab="${k}">${n}${k === "world" && asks.length ? " 🔴" : ""}</button>`).join("")}</div>
    <div class="wr-body">${body}</div>`, "warroom");
  $("sheet").classList.add("warroom");
  $("wrGuide")?.addEventListener("click", () => { sfx.tap(); warGuide(); });
  $("wrAllyIn")?.addEventListener("click", () => { sfx.tap(); joufSheet("ally"); });
  clearTimeout(ROOM.feedRT); if (tab === "log" && ROOM.logView === "feed") ROOM.feedRT = setTimeout(() => { if (sheetFor === "warroom" && ROOM.tab === "log" && ROOM.logView === "feed") warRoom("log"); }, LIVE.ok ? 60000 : 15000); // the world's log stays fresh
  const wb = $("sheetBody").querySelector(".wr-body"); if (wb && tab === ROOM.lastTab) wb.scrollTop = keep;
  ROOM.lastTab = tab;
  clearInterval(ROOM.tick); ROOM.tick = setInterval(tick, 1000);
  bind(st);
  if (tab === "attack") bindSpy(st, () => warRoom("attack"));
  if (tab === "air") bindAirTab(() => warRoom("air"));
  if (tab === "navy") bindNavyTab(() => warRoom("navy"));
  const say = $("wrSay"); if (say) { say.value = draft; if (typing) say.focus(); }
  const lines = $("dpLines"); if (lines) lines.scrollTop = lines.scrollHeight;
}
function bind(st) {
  const q = (sel) => $("sheetBody").querySelectorAll(sel);
  bindStrip();
  q("[data-wrtab]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); warRoom(b.dataset.wrtab); }));
  q("[data-wrenemy]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); ROOM.enemy = Number(b.dataset.wrenemy); warRoom("attack"); }));
  q("[data-wrattack]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); ROOM.enemy = Number(b.dataset.wrattack); warRoom("attack"); }));
  q("[data-wrtalk]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); ROOM.talk = Number(b.dataset.wrtalk); warRoom("talk"); }));
  q("[data-wrtalkto]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); ROOM.talk = Number(b.dataset.wrtalkto); warRoom("talk"); }));
  q("[data-wrlog]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); ROOM.logFilter = b.dataset.wrlog; warRoom("log"); }));
  feedBind(() => warRoom("feed"), "room");
  q("[data-wrsub]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); const [k, v] = b.dataset.wrsub.split(":"); if (k === "log") ROOM.logView = v; else if (k === "def") ROOM.defView = v; else { ROOM.worldView = v; ROOM.focusSel = false; } warRoom(k); }));
  rankGo();
  q("[data-wrall]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); ROOM.allFronts = !ROOM.allFronts; warRoom("world"); }));
  q("[data-rkonly]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); ROOM.rankOnly = b.dataset.rkonly === "1"; warRoom("rank"); }));
  // al-Jouf and diplomacy
  worldZoom();
  q("[data-wrsel]").forEach((c) => c.addEventListener("click", () => { if (ROOM.dragged) return; sfx.tap(); const p = Number(c.dataset.wrsel); ROOM.sel = ROOM.sel === p ? null : p; ROOM.form = ""; const pick = ROOM.sel; Promise.resolve(warRoom("world")).then(() => { if (pick != null) setTimeout(() => $("sheetBody")?.querySelector(".dp-card")?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60); }); }));
  q("[data-wrask]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); ROOM.sel = Number(b.dataset.wrask); ROOM.focusSel = true; const r = st.rels.find((x) => x.other === ROOM.sel); ROOM.form = r?.chatOpen && !r.tribute && !r.offer ? "chat" : ""; warRoom("world"); }));
  q("[data-dpform]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); ROOM.form = b.dataset.dpform; warRoom("world"); }));
  $("dpAlly")?.addEventListener("click", (e) => { sfx.tap(); allyOfferSheet(ROOM.sel, e.currentTarget.dataset.town); }); // an alliance from the war room too (most mayors live here)
  q("[data-dp]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.why) { toast(b.dataset.why, "bad"); sfx.deny(); return; }
    sfx.tap();
    const act = b.dataset.dp;
    if (act === "tribute" || act === "say") { ROOM.form = act === "say" ? "chat" : ROOM.form === "tribute" ? "" : "tribute"; ROOM.amount = 0; warRoom("world"); return; }
    if (act === "war") { // first what the war is worth: the amounts (asked first, drawn once), then the button that declares it
      const other = ROOM.sel; b.querySelector("small").textContent = "نحسب…";
      warApi("stakes", { other }).then((k) => { if (ROOM.sel !== other) return; if (k.error) { toast(k.error, "bad"); sfx.deny(); return; } ROOM.stakes = { ...k, other }; ROOM.form = "war"; warRoom("world"); });
      return;
    }
    relDo(act);
  }));
  $("dpBounty")?.addEventListener("click", (e) => { sfx.tap(); bountySheet(ROOM.sel, e.currentTarget.dataset.town, () => warRoom("world")); });
  bindBounty($("sheetBody"), () => warRoom("world"));
  $("dpFollow")?.addEventListener("click", () => { const t = ROOM.map?.plots.find((x) => x.plot === ROOM.sel); if (t) { followTown(t.plot, t.town); warRoom("world"); } });
  $("dpRange")?.addEventListener("input", (e) => { ROOM.amount = Number(e.target.value); $("dpAmt").textContent = money(ROOM.amount); });
  q("[data-dpdo]").forEach((b) => b.addEventListener("click", () => {
    const act = b.dataset.dpdo;
    if (act === "attack") { closeSheet(); startTargeting(ROOM.sel); return; }
    if (["refuse", "endchat", "surrender"].includes(act) && !b.dataset.sure) { b.dataset.sure = "1"; b.textContent = act === "refuse" ? "متأكد؟ الرفض = حرب" : act === "surrender" ? "متأكد؟ خصمك يفوز وياخذ جائزة الحرب" : "متأكد؟ اضغط مرة ثانية"; return; }
    if (act === "say") { const text = $("wrSay").value.trim(); if (!text) return; relDo("say", { text }); return; }
    if (act === "tribute") { relDo("tribute", { amount: ROOM.amount || Number($("dpRange").value) }); return; }
    relDo(act);
  }));
  $("wrSay")?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("sheetBody").querySelector('[data-dpdo="say"]')?.click(); } });
  $("wrShield")?.addEventListener("click", async (e) => {
    const b = e.currentTarget;
    if (b.dataset.why) { toast(b.dataset.why, "bad"); sfx.deny(); return; }
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = `متأكد؟ ${money(st.shieldBuy.price)} ريال`; return; }
    b.disabled = true; await warSyncNow();
    const r = await warApi("shield", { req: warReq() });
    if (r.error) { toast(r.error, "bad"); sfx.deny(); b.disabled = false; return; }
    sfx.goal(); toast(`🛡️ رفعت درع الحماية (−${money(r.charge.amount)} ريال)`, "goal");
    await warPoll(true); warRoom("def");
  });
  $("wrMapTarget")?.addEventListener("click", () => { closeSheet(); startTargeting(ROOM.enemy); });
  // defence and refilling
  const buy = async (kind, n) => { const r = await warApi("buy", { req: warReq(), kind, n }); if (r.error) { toast(r.error, "bad"); sfx.deny(); return false; } return r; };
  q("[data-wrbuy]").forEach((b) => b.addEventListener("click", async () => {
    const n = Number(b.dataset.n); if (!n) return;
    b.disabled = true; await warSyncNow();
    const r = await buy(b.dataset.wrbuy, n);
    if (r) { sfx.coin(); toast(`✓ ${r.charge.why} (−${money(r.charge.amount)} ريال)`, "goal"); }
    await warPoll(true); warRoom("def");
  }));
  $("wrFillAll")?.addEventListener("click", async () => {
    $("wrFillAll").disabled = true; await warSyncNow();
    const p = st.profile, ars = st.arsenal, caps = st.caps;
    let spent = 0, got = 0;
    const kinds = [...(p.airdefs.length || (p.forts || []).length ? ["intc"] : []), ...(caps.open ? [] : WEAPON_IDS.filter((w) => !WEAPONS[w].state && !WEAPONS[w].plane && !WEAPONS[w].navy && !weaponBlocker(p, w)))]; // open war: no store to fill, the interceptors only
    let drones = kindSum(ars, "drone"), missiles = kindSum(ars, "missile");
    for (const w of kinds) {
      const room = w === "intc" ? caps.intc - ars.intc : WEAPONS[w].kind === "drone" ? caps.drones - drones : caps.missiles - missiles;
      if (room <= 0) continue;
      const r = await warApi("buy", { req: warReq(), kind: w, n: room });
      if (r.error) continue;
      spent += r.charge.amount; got += room;
      if (w !== "intc") { if (WEAPONS[w].kind === "drone") drones += room; else missiles += room; }
    }
    if (got) { sfx.coin(); toast(`⚡ تعبّت الترسانة: ${ar(got)} قطعة بـ${money(spent)} ريال`, "goal"); } else toast("الترسانة مليانة أو ما تكفي الفلوس", "bad");
    await warPoll(true); warRoom("def");
  });
  $("wrDeputy")?.addEventListener("click", () => { sfx.tap(); deputyRoom(st); });
  q("[data-wrmode]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); setSceneMode(b.dataset.wrmode); toast({ full: "🎬 المشاهد كاملة", fast: "⏩ المشاهد سريعة", off: "📋 التقرير بس، بدون مشاهد" }[b.dataset.wrmode], "goal"); warRoom("def"); }));
  // repairs and replays
  // a repair (or a rubble clearing) starts: its button becomes the time left, in place (no redraw, no blink)
  const fixOne = async (b) => {
    const [x, y] = b.dataset.wrfix.split(":").map(Number), flat = !!b.dataset.flat, label = b.innerHTML;
    b.disabled = true; b.textContent = "…";
    const r = flat ? await warApi("clear", { req: warReq(), x, y }) : await warRepairAt(x, y, true);
    if (r?.error) { if (flat) { toast(r.error, "bad"); sfx.deny(); } b.disabled = false; b.innerHTML = label; return false; }
    const end = warNow() + (r.ms || 0);
    const left = Object.assign(document.createElement("span"), { className: "btn wr-fixing", textContent: `⏳ ${fmtLeft(end - warNow())}` });
    left.dataset.t1 = String(end); // (an element's dataset cannot be assigned: iOS threw «Attempted to assign to readonly property» here)
    b.replaceWith(left);
    return true;
  };
  q("[data-wrfix]").forEach((b) => b.addEventListener("click", () => fixOne(b)));
  // all at once: straight to the server one by one (no redraw in between, which used to lose the rest), then one redraw
  q("[data-wrfixall]").forEach((btn) => btn.addEventListener("click", async () => {
    // what the server holds (never what is on screen, which a scene may be redrawing): not yet being worked on, the worst first
    const flat = btn.dataset.wrfixall === "flat";
    const todo = (WARX.st?.damage || []).filter((r) => !!r.flat === flat && !(flat ? r.clr : r.rep)).sort((p, q2) => q2.wd - p.wd);
    q("[data-wrfixall]").forEach((x) => { x.disabled = true; }); btn.textContent = flat ? "🧹 نشيل…" : "🔧 نصلّح…";
    let n = 0, spent = 0, why = "";
    for (const { x, y } of todo) {
      const r = await warApi(flat ? "clear" : "repair", { req: warReq(), x, y });
      if (r.error) { why = r.error; break; }
      n++; spent += r.charge?.amount || 0;
    }
    if (n) { sfx.build(); toast(`${flat ? "🧹 بدأ شيل" : "🔧 بدأ إصلاح"} ${ar(n)} ${flat ? "ركام" : "مباني"} (${money(spent)} ريال)${why ? ` · وقف: ${why}` : ""}`, "goal"); }
    else { sfx.deny(); toast(why || "ما فيه شي", "bad"); }
    await warPoll(true); if (sheetFor === "warroom") warRoom(ROOM.tab);
  }));
}

/**
 * The map of al-Jouf zooms and pans (two fingers to pinch, one to drag, or the buttons). Dots and names keep
 * their size on the screen, and a name shows only where it does not cover another (more show as you zoom in).
 */
function worldZoom() { zoomable($("wrWorld"), ROOM.wz); zoomable($("wrFront"), ROOM.fz); }
function zoomable(svg, Z) {
  if (!svg || !Z?.full) return;
  // the view keeps the box's own shape (the owner, 28 Nov 2026: a bigger map): a box taller than the map shows its full
  // height and part of its width, opening on my town, and a finger drags it sideways
  const [fx, fy, fw, fh] = Z.full, box = svg.getBoundingClientRect(), ratio = box.width > 0 && box.height > 0 ? box.height / box.width : fh / fw, maxW = fw, fitW = Math.min(fw, fh / ratio);
  let v = Z.mv && Z.mvFull === Z.full.join() ? [...Z.mv] : [...(Z.start || Z.full)];
  if (!(Z.mv && Z.mvFull === Z.full.join()) && fitW < fw) { const me0 = svg.querySelector(".wm-t.me circle"), cx = me0 ? Number(me0.getAttribute("cx")) : fx + fw / 2; v = [cx - fitW / 2, fy, fitW, fitW * ratio]; }
  Z.mvFull = Z.full.join();
  const apply = () => {
    v[2] = Math.min(maxW, Math.max(fw / 10, v[2])); v[3] = v[2] * ratio;
    // zoomed all the way out: the whole of al-Jouf, centred (the owner: «خلني أشوف كل الخريطة»)
    v[0] = v[2] >= fw ? fx + (fw - v[2]) / 2 : Math.min(fx + fw - v[2], Math.max(fx, v[0])); v[1] = v[3] >= fh ? fy + (fh - v[3]) / 2 : Math.min(fy + fh - v[3], Math.max(fy, v[1]));
    Z.mv = [...v];
    svg.setAttribute("viewBox", v.join(" "));
    const k = v[2] / fw, px = v[2] / Math.max(1, svg.clientWidth); // user units in one screen pixel
    svg.dataset.k = k;
    // towns sit 10 units apart: a dot, however important, never reaches its neighbour, and each town's tap area is its own half
    svg.querySelectorAll("[data-r]").forEach((c) => {
      const r = Number(c.dataset.r) * Math.max(0.35, Math.sqrt(k));
      c.setAttribute("r", c.classList.contains("wm-hit") ? 4.9 : c.classList.contains("wm-ring") ? Math.min(r, 6.5) : Math.min(r, 4.4));
    });
    svg.querySelectorAll(".wm-name").forEach((t) => { t.style.fontSize = `${11 * px}px`; t.setAttribute("y", Number(t.dataset.y) - 9 * px); t.style.strokeWidth = `${2.6 * px}px`; });
    svg.querySelectorAll(".wm-pl").forEach((t) => { t.style.fontSize = `${9 * px}px`; });
    declutter();
  };
  let pending = 0;
  const declutter = () => { if (pending) return; pending = requestAnimationFrame(() => {
    pending = 0;
    const box = svg.getBoundingClientRect(), placed = [];
    const labels = [...svg.querySelectorAll(".wm-name")].sort((a, b) => Number(b.dataset.pri) - Number(a.dataset.pri));
    const close = Number(svg.dataset.k || 1) < 0.4; // the quiet villages' names only once zoomed well in
    for (const t of labels) {
      t.style.display = "";
      if (t.classList.contains("quiet") && !close) { t.style.display = "none"; continue; }
      const r = t.getBoundingClientRect();
      const out = r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom;
      const hit = placed.some((p) => r.left < p.right + 3 && r.right > p.left - 3 && r.top < p.bottom + 1 && r.bottom > p.top - 1);
      if (out || hit) t.style.display = "none"; else placed.push(r);
    }
  }); };
  const zoomAt = (f, cx = v[0] + v[2] / 2, cy = v[1] + v[3] / 2) => { const w = v[2] / f; v[0] = cx - (cx - v[0]) * (w / v[2]); v[1] = cy - (cy - v[1]) * (w / v[2]); v[2] = w; apply(); };
  const toUser = (e) => { const r = svg.getBoundingClientRect(); return [v[0] + (e.clientX - r.left) / r.width * v[2], v[1] + (e.clientY - r.top) / r.height * v[3]]; };
  const pts = new Map(); let start = null;
  svg.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); ROOM.dragged = false; start = { v: [...v], pts: new Map([...pts].map(([k, p]) => [k, { ...p }])) }; });
  svg.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId) || !start) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = svg.getBoundingClientRect(), s = start.v[2] / r.width;
    const now = [...pts.values()], was = [...start.pts.values()];
    if (now.length >= 2 && was.length >= 2) { // pinch: the spread between the fingers sets the zoom, around their middle
      const d0 = Math.hypot(was[0].x - was[1].x, was[0].y - was[1].y), d1 = Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y);
      const mx = (was[0].x + was[1].x) / 2 - r.left, my = (was[0].y + was[1].y) / 2 - r.top;
      const cx = start.v[0] + mx * s, cy = start.v[1] + my * s, w = start.v[2] * d0 / Math.max(10, d1);
      v = [cx - (cx - start.v[0]) * (w / start.v[2]), cy - (cy - start.v[1]) * (w / start.v[2]), w, w * ratio];
      ROOM.dragged = true; apply();
    } else if (now.length === 1 && was.length === 1) {
      const dx = now[0].x - was[0].x, dy = now[0].y - was[0].y;
      if (!ROOM.dragged && Math.hypot(dx, dy) < 6) return; // a tap stays a tap
      ROOM.dragged = true;
      v = [start.v[0] - dx * s, start.v[1] - dy * s, start.v[2], start.v[3]]; apply();
    }
  });
  const up = (e) => { pts.delete(e.pointerId); start = pts.size ? { v: [...v], pts: new Map([...pts].map(([k, p]) => [k, { ...p }])) } : null; if (!pts.size && ROOM.dragged) setTimeout(() => { ROOM.dragged = false; }, 50); };
  svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up); svg.addEventListener("pointerleave", up);
  svg.addEventListener("wheel", (e) => { e.preventDefault(); const [cx, cy] = toUser(e); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, cx, cy); }, { passive: false });
  $("sheetBody").querySelectorAll(`[data-for="${svg.id}"] [data-wrzoom]`).forEach((b) => b.addEventListener("click", () => { sfx.tap(); const f = Number(b.dataset.wrzoom); if (!f) { v = [...Z.full]; apply(); } else zoomAt(f); }));
  // a town chosen from outside the map (an alert, the world map): bring it into view
  if (svg.id === "wrWorld" && ROOM.sel != null && ROOM.focusSel) { ROOM.focusSel = false; const c = svg.querySelector(`[data-wrsel="${ROOM.sel}"]`); if (c) { const cx = Number(c.getAttribute("cx")), cy = Number(c.getAttribute("cy")); v[2] = Math.min(v[2], fw / 3); v[3] = v[2] * ratio; v[0] = cx - v[2] / 2; v[1] = cy - v[3] / 2; } }
  apply();
}
// ---------- «الترتيب»: every town of al-Jouf, and who may fight whom ----------
/**
 * The ranking (stage, then people) and, for the one reading it, whether each town is within reach of a war:
 * the same rules as the server (villages are protected; two stages apart or more, neither side may start).
 * Read from the public map, so it is always as fresh as the map (every 20 s while it is open).
 */
export function rankHtml(map, where = "sheet") {
  if (!map?.plots?.length) return `<div class="need">ما قدرت أحمّل مدن الجوف.</div>`;
  const mine = me()?.plot, home = visiting ? visiting.home : S, my = map.plots.find((t) => t.plot === mine), myEra = my ? my.era || 0 : home?.era || 0;
  const list = map.plots.filter((t) => t.plot !== DEV_PLOT || t.plot === mine).sort((a, b) => (b.era || 0) - (a.era || 0) || (b.pop || 0) - (a.pop || 0)); // the developer's town: not in the ranking
  const tags = WARX.st?.jouf?.tags || map.tags || {}, stateOf = (t) => !!tags[t.plot]; // a state shows as one, not as a greater city (the owner, 8 Dec 2026)
  const iState = my ? stateOf(my) : false;
  // the same rules as the server: villages, two stages apart, and a state fights only states and الحاضرة الكبرى (both ways)
  const why = (t) => t.plot === mine ? ["me", iState ? "📍 دولتك" : "📍 مدينتك"] : (t.era || 0) < WAR.minEra ? ["safe", "🛡️ قرية محمية"] : myEra < WAR.minEra ? ["safe", "🛡️ أنت قرية"]
    : eraGap(myEra, t.era) ? ["no", eraGap(myEra, t.era).startsWith("مدينتك أكبر") ? "🚫 أصغر منك بكثير" : "🚫 أكبر منك بكثير"]
    : stateGapText(mine, myEra, t.plot, t.era, tags) ? ["no", iState ? "🚫 الدولة ما تحاربها" : "👑 دولة: ما تحاربها"] : ["ok", "⚔️ تقدر تحاربها"];
  const nStates = list.filter(stateOf).length;
  const only = ROOM.rankOnly && where === "room";
  const rows = list.map((t, i) => { const [k, w] = why(t); if (only && k !== "ok") return ""; return `<div class="rk-row ${k}"><span class="rk-n">${ar(i + 1)}</span><span class="rk-t"><b>${t.town}</b><small>${stateOf(t) ? "👑 دولة" : ERAS[t.era || 0].name} · ${money(t.pop || 0)} ساكن</small></span><span class="rk-w">${w}</span>${k === "ok" ? `<button type="button" class="rk-go" data-rkgo="${t.plot}">🗺️ روح لها</button>` : ""}</div>`; }).join("");
  const stages = [...ERAS.slice(WAR.minEra).map((e) => e.id), "state"];
  const top = (e) => Math.min(e, ERAS.length - 2); // the greater city counts as a حاضرة
  const label = (e) => e === "state" ? "👑 دولة" : ERAS[e].name;
  const can = (a, b) => a === "state" || b === "state" ? (a === "state" || a === GREATER_CITY_STAGE) && (b === "state" || b === GREATER_CITY_STAGE) : Math.abs(top(a) - top(b)) < WAR.bully;
  const mineCol = !my ? null : iState ? "state" : myEra;
  const grid = `<div class="rk-grid" style="grid-template-columns: 82px repeat(${stages.length}, 1fr)"><span></span>${stages.map((e) => `<b class="${e === mineCol ? "me" : ""}">${label(e)}</b>`).join("")}
    ${stages.map((a) => `<b class="${a === mineCol ? "me" : ""}">${label(a)}</b>${stages.map((b) => `<i class="${can(a, b) ? "ok" : "no"}${a === mineCol ? " me" : ""}">${can(a, b) ? "⚔️" : "🚫"}</i>`).join("")}`).join("")}</div>`;
  const count = list.filter((t) => why(t)[0] === "ok").length, byEra = ERAS.map((e) => list.filter((t) => (t.era || 0) === e.id).length);
  return `<div class="rk">
    <div class="rk-head"><b>🏆 ترتيب مدن الجوف</b><small>يتحدث لحاله · ${ar(list.length)} مدينة · ${ERAS.map((e, i) => byEra[i] ? `${ERAS[i].name} ${ar(byEra[i])}` : "").filter(Boolean).join(" · ")}${nStates ? ` · منها 👑 ${ar(nStates)} ${nStates === 1 ? "دولة" : "دول"}` : ""}</small></div>
    ${my ? `<div class="rk-me">${iState ? "دولتك" : "مدينتك"} «${my.town}» ${iState ? "👑 دولة" : ERAS[myEra].name}: تقدر تحارب <b>${ar(count)}</b> ${count === 1 ? "مدينة" : "مدن"}${myEra < WAR.minEra ? " (لا صرت بلدة تدخل الحروب)" : ""}</div>` : ""}
    <h3>⚔️ مين يقدر يحارب مين</h3>${grid}
    <p class="hint">صفّك مظلل بالذهبي. القرى محمية من الحروب. والفرق مستويين أو أكثر: ولا وحدة تبدأ على الثانية. الحاضرة الكبرى تنحسب حاضرة. 👑 الدولة تحارب الدول والحاضرة الكبرى بس، وما يبدأ عليها غيرهم.</p>
    <h3>📋 الترتيب</h3>
    ${where === "room" ? `<div class="wr-enemies"><button type="button" class="${only ? "" : "on"}" data-rkonly="0">الكل</button><button type="button" class="${only ? "on" : ""}" data-rkonly="1">⚔️ اللي أقدر أحاربهم</button></div>` : ""}
    <div class="rk-list">${rows || `<p class="hint">ما فيه مدن تقدر تحاربها الحين.</p>`}</div></div>`;
}
/** «روح لها»: the al-Jouf map in the war room, zoomed on that town with its panel open (attack, tribute, talk). */
function rankGo() {
  $("sheetBody").querySelectorAll("[data-rkgo]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); clearInterval(ROOM.rankT); ROOM.sel = Number(b.dataset.rkgo); ROOM.focusSel = true; ROOM.form = ""; warRoom("world"); }));
}
// ---------- «سجل حروب الجوف»: everyone sees the strikes between all towns (the owner, 28 Nov 2026) ----------

/** The world's war log from the server (kept 15 s there): { now, items } or null. */
export async function warFeed() {
  const r = await warApi("feed", {});
  if (r.error || !Array.isArray(r.items)) return null;
  ROOM.feed = r;
  return r;
}
const FEED_FILTERS = [["all", "الكل"], ["op", "💥 الضربات"], ["wars", "⚔️ الحروب"], ["mine", "📍 مدينتي"]];
const feedName = (w) => WEAPONS[w]?.name || "سلاح";
const feedLoad = (load) => Object.entries(load || {}).map(([w, n]) => `${weaponIcon(w)}${n > 1 ? `×${ar(n)}` : ""}`).join(" ");
/** One line of the log: what happened, between whom, how it ended. */
function feedItem(it, now, mine) {
  const ago = `قبل ${fmtLeft(Math.max(0, now - it.at))}`, me = (p) => (p === mine ? " me" : "");
  if (it.kind === "op") {
    const r = it.result, who = withFlags(`«${it.fromTown}» ← «${it.toTown}»`);
    let icon = "🚀", what = `بالجو على ${it.bname} · توصل بعد ${fmtLeft(Math.max(0, it.arriveAt - now))}`, cls = "fly";
    if (r) {
      if (r.blocked) { icon = "🛡️"; what = `ما أصابت (${{ shield: "عليها درع", truce: "صارت هدنة", gone: "الهدف ما عاد موجود", away: "صاحبها غايب" }[r.blocked] || "انلغت"})`; cls = "miss"; }
      else if (r.dmg > 0) { icon = r.flat ? "🧱" : "💥"; what = `${r.flat ? `هدمت ${r.flat === 1 ? "مبنى" : `${ar(r.flat)} مباني`} (ركام)` : `إصابة ${ar(r.dmg)}٪`} على ${it.bname}${r.n > 1 ? ` و${ar(r.n - 1)} حوله` : ""}${r.stopped ? ` · انعترض ${ar(r.stopped)} من ${ar(r.shots)}` : ""}${r.dead ? ` · ⚰️ ${ar(r.dead)}` : ""}`; cls = "hit"; }
      else { icon = "🛡️"; what = `دفاع «${it.toTown}» اعترضها كلها (${ar(r.shots)})`; cls = "miss"; }
    }
    const act = r ? `data-wfplay="${it.id}"` : `data-wffollow="${it.to}" data-wftown="${it.toTown}"`;
    return `<button type="button" class="wf-item ${cls}${me(it.from)}${me(it.to)}" ${act}><i>${icon}</i><span><b>${who}</b><small>${feedLoad(it.load)} ${Object.keys(it.load || {}).map(feedName).join(" + ")}</small><small>${what}</small></span><em>${ago}<br>${r ? "🎬 شوفها" : "👁️ تابع"}</em></button>`;
  }
  const a = withFlags(`«${it.byTown}»`), b = withFlags(`«${it.otherTown}»`);
  const text = {
    war: ["⚔️", `${a} أعلنت الحرب على ${b}`], victory: ["🏆", `${a} انتصرت على ${b}${it.prize ? ` وأخذت ${money(it.prize)} ريال` : ""}`],
    draw: ["🤝", `انتهت الحرب بين ${a} و${b} بالتعادل`], shield: ["🛡️", `${a} رفعت الدرع: انتهت حربها مع ${b} بدون فوز ولا خسارة`],
    truce: ["🏳️", `هدنة بين ${a} و${b}`], peace: ["🕊️", `صلح بين ${a} و${b}`], refuse: ["✋", `${a} رفضت جزية ${b}: حرب`],
    lapse: ["⏳", `${b} ما ردت على جزية ${a}: حرب`], paid: ["🪙", `${a} دفعت الجزية لـ${b}`]
  }[it.kind] || ["⚔️", `${a} و${b}`];
  return `<div class="wf-item ev ${it.kind}${me(it.by)}${me(it.other)}"><i>${text[0]}</i><span><b>${text[1]}</b></span><em>${ago}</em></div>`;
}
/** The log: filters, then the lines (anyone can open it; a strike's line follows the town it fell on). */
export function feedHtml(feed) {
  if (!feed) return `<div class="need">ما قدرت أجيب السجل. جرّب بعد شوي.</div>`;
  const mine = me()?.plot, f = ROOM.feedFilter || "all";
  const items = feed.items.filter((it) => f === "all" || (f === "op" ? it.kind === "op" : f === "wars" ? it.kind !== "op" : [it.from, it.to, it.by, it.other].includes(mine)));
  return `<div class="wf"><p class="hint">كل اللي صاير بين مدن الجوف: الضربات والحروب، أول بأول. اضغط أي ضربة وصلت وتشوف مشهدها من جديد، واللي بالجو تتابعها لين توصل.</p>
    <div class="wr-enemies">${FEED_FILTERS.map(([k, n]) => `<button type="button" class="${f === k ? "on" : ""}" data-wffilter="${k}">${n}</button>`).join("")}</div>
    ${items.length ? `<div class="wf-list">${items.map((it) => feedItem(it, feed.now, mine)).join("")}</div>` : `<p class="hint">ما فيه شي للحين.</p>`}</div>`;
}
/** The log's buttons: a filter draws it again; a strike follows the town it fell on. */
function feedBind(redraw, back = "sheet") {
  const b = $("sheetBody");
  b.querySelectorAll("[data-wfplay]").forEach((x) => x.addEventListener("click", () => { sfx.tap(); clearInterval(ROOM.feedT); clearTimeout(ROOM.feedRT); replayFeed(x.dataset.wfplay, back); }));
  b.querySelectorAll("[data-wffilter]").forEach((x) => x.addEventListener("click", () => { sfx.tap(); ROOM.feedFilter = x.dataset.wffilter; redraw(); }));
  b.querySelectorAll("[data-wffollow]").forEach((x) => x.addEventListener("click", () => {
    sfx.tap(); const plot = Number(x.dataset.wffollow);
    if (plot === me()?.plot) { toast("هذي مدينتك: الضربات عليها تشوفها لحالها", ""); return; }
    if (WARX.follow?.plot !== plot) followTown(plot, x.dataset.wftown); closeSheet();
  }));
}
/** The log on its own (from the world map: anyone, with or without a command centre), fresh every 15 seconds. */
export async function feedSheet() {
  sheet(`<h2>📡 سجل حروب الجوف</h2><p class="hint">نحمّل…</p>`, "feed");
  const draw = async () => {
    if (sheetFor !== "feed") { clearInterval(ROOM.feedT); return; }
    ROOM.feedAt = Date.now();
    const feed = await warFeed(); if (sheetFor !== "feed") return;
    const keep = $("sheetBody").scrollTop;
    sheet(`${helpHeading("📡 سجل حروب الجوف", "feed", "سجل حروب الجوف")}${feedHtml(feed)}`, "feed"); $("sheetBody").scrollTop = keep;
    feedBind(draw);
  };
  ROOM.feedDraw = draw;
  await draw();
  // the server says when the log changes (the owner, 11 Dec 2026): it follows at once; asked every 15 s only without the live socket
  clearInterval(ROOM.feedT); ROOM.feedT = setInterval(() => { if (!LIVE.ok || Date.now() - (ROOM.feedAt || 0) > 60000) draw(); }, 15000);
}
/** The same table on its own (from the world map; anyone, with or without a command centre). */
export async function rankSheet() {
  sheet(`<h2>🏆 الترتيب ومين يحارب مين</h2><p class="hint">نحمّل…</p>`, "rank");
  const draw = async () => { if (sheetFor !== "rank") { clearInterval(ROOM.rankT); return; } ROOM.rankAt = Date.now(); const map = await worldMap(true); if (sheetFor !== "rank") return; const keep = $("sheetBody").scrollTop; sheet(`${helpHeading("🏆 الترتيب ومين يحارب مين", "rank", "الترتيب ومين يحارب مين")}${rankHtml(map)}`, "rank"); $("sheetBody").scrollTop = keep; rankGo(); };
  ROOM.rankDraw = draw;
  await draw();
  // wars follow at once and the towns' sizes within 10 s, from the server's hints (the owner, 11 Dec 2026); asked every 20 s only without the live socket
  clearInterval(ROOM.rankT); ROOM.rankT = setInterval(() => { if (!LIVE.ok || Date.now() - (ROOM.rankAt || 0) > 60000) draw(); }, 20000);
}
/** Before a war on a town beaten less than 3 days ago (the owner, 9 Dec 2026): a win now gives no dinars; when it will. */
export function dinarWaitText(town, ms) {
  const h = Math.max(1, Math.ceil(ms / 3600e3));
  return `🪙 تنبيه: فزت على «${town}» قبل أقل من ٣ أيام. لو فزت عليها الحين تاخذ جائزة الريال بس، وما تنحسب لك دنانير. الدنانير منها ترجع بعد ${ar(h)} ساعة.`;
}
/** One relation action with the selected town, then the room again (with the talk kept open for a message). */
async function relDo(act, extra = {}) {
  const other = ROOM.sel;
  await warSyncNow();
  const res = await warApi("rel", { req: warReq(), other, act, ...extra });
  if (res.error) { toast(res.error, "bad"); sfx.deny(); return; }
  if (act === "say") { const say = $("wrSay"); if (say) say.value = ""; }
  else { ROOM.form = ""; toast({ surrender: "🏳️ استسلمت: انتهت الحرب", tribute: "🪙 وصلهم طلب الجزية", pay: "🪙 دفعت الجزية: سلام شهر", refuse: "✋ رفضت: بدأت الحرب", war: "⚔️ أعلنت الحرب", endchat: "⚔️ انتهت المحادثة", truce: "🏳️ أرسلت عرض الهدنة", peace: "🤝 أرسلت عرض الصلح", accept: "✓ قبلت", reject: "رفضت العرض" }[act] || "✓", ["war", "refuse", "endchat"].includes(act) ? "bad" : "goal"); }
  (["war", "refuse", "endchat"].includes(act) ? sfx.deny : sfx.goal)();
  await warPoll(true);
  if (act === "say") ROOM.form = "chat";
  warRoom("world");
}
/** The war button: red and pulsing while there is a war or an attack on its way. */
export function warRoomBadge(st) {
  const btn = $("warBtn"); if (!btn || !st) return;
  const hot = st.rels?.some((r) => ["war", "warning"].includes(r.state)) || st.ops?.some((o) => o.side === "in" && o.status === "flying");
  btn.classList.toggle("wr-hot", !!hot);
  // the room is drawn again only when something it shows changed (relations, operations, ammunition, damage)
  const sig = JSON.stringify([st.rels?.map((r) => [r.other, r.state, r.offer?.at, r.tribute?.at, r.chat?.length, r.chatOpen, r.hurt?.me, r.hurt?.them]), st.ruin, st.demote?.era, st.shieldBuy?.until, st.ops?.map((o) => [o.id, o.status]), st.arsenal, (visiting ? visiting.home : S)?.tiles.reduce((n, t) => n + (t.b?.wd ? 1 : 0), 0)]);
  if (sig === ROOM.sig) return;
  ROOM.sig = sig;
  if (sheetFor === "warroom" && !ROOM.redrawing) { ROOM.redrawing = true; setTimeout(() => { ROOM.redrawing = false; if (document.activeElement?.id === "wrSay") { ROOM.sig = null; return; } /* typing a message: drawn on the next change, not under the keyboard */ if (sheetFor === "warroom" && !document.activeElement?.closest?.(".wr-body select")) warRoom(ROOM.tab); }, 300); }
}
