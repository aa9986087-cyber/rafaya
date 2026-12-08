import { helpButton, helpHeading } from "./ui-help.js";
import { joufMarketSheet } from "./ui-jouf-market.js";
// «سوق صواريخ الدول» and «مصنع صواريخ الدولة» (the owner, 3 Dec 2026). The four state missiles (⚡ البرق، 👻 الشبح،
// 💥 الرعد، 🎯 الحرّة) are made only in a state's factory. The ruler picks what it makes, sets each price between a
// floor and a ceiling, and puts it up for sale; anyone in al-Jouf (other states too) buys from the market. Every
// number here is the server's (js/jouf-server.js: facAct, market, mbuy); the game only shows and asks.
import { $, ar, money, sheet, sheetFor, worldMode } from "./main.js";
import { api, me } from "./ui-online.js";
import { WARX, warApi, warPoll, warReq, weaponIcon, fmtLeft } from "./ui-war.js";
import { toast } from "./ui-build.js";
import { sfx } from "./sound.js";
import { WEAPONS, FORT_UP } from "./war.js";
import { flagSvg, DINAR } from "./jouf.js";

const ARMS = { n: {}, busy: false, towns: null, picking: false };
const armsEsc = (t) => String(t ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
const ARMS_LINE = { cruise: "يطير واطي ودقيق", thunder: "انفجاره يغطي مساحة كبيرة", ghost: "ما يكشفه الرادار: بدون إنذار", hyper: "يوصل بربع الوقت وصعب ينصاد", flood: "مدمّر: أقوى من الإعصار ويخليها ركام", meteor: "الأقوى بالجوف: ضعف مساحة الإعصار، ما ينباع" };
/** One missile's card head: its picture, its name and what it is good at. */
const armsHead = (w) => `<span class="arms-pic arms-${w}">${weaponIcon(w)}</span><span class="arms-name"><b>${WEAPONS[w].name}</b><small>${ARMS_LINE[w] || ""} · القوة ${ar(WEAPONS[w].power)} · تشغيل ${money(WEAPONS[w].fee)}</small></span>`;

/** The market: every state selling now, and what it sells. Anyone in al-Jouf may buy. */
export async function marketSheet() {
  if (!worldMode) return;
  if (sheetFor !== "arms-market") sheet(`<h2>🏭 سوق صواريخ الدول</h2><p class="hint">نحمّل…</p>`, "arms-market");
  const r = await warApi("market", {});
  if (sheetFor !== "arms-market") return;
  if (r.error) { sheet(`<h2>🏭 سوق صواريخ الدول</h2><div class="need">${armsEsc(r.error)}</div>`, "arms-market"); return; }
  const list = r.market || [];
  const body = list.length ? list.map((s) => `<div class="arms-state"><div class="arms-seller">${flagSvg(s.flag, 34)}<span><b>${armsEsc(s.title)} «${armsEsc(s.town)}»</b><small>${s.me ? `مصنعك: تاخذ منه من صفحة المصنع${s.only ? " · 🎯 تبيع لمدن معينة" : ""}` : s.only ? "🎯 عرض خاص لك: تبيع لمدن معينة بس" : "دولة تبيع من مصنعها"}</small></span></div>
      ${s.items.map((it) => { const k = `${s.plot}:${it.w}`, n = Math.min(it.n, ARMS.n[k] || 1);
        return `<div class="arms-item ch-corner">${armsHead(it.w)}${helpButton("weapon", it.w, WEAPONS[it.w].name, { price: it.price, dinar: it.dinar || 0 })}<div class="arms-buy"><span class="arms-price">${money(it.price)}${it.dinar ? ` <i class="arms-dn">+ ${ar(it.dinar)} ${DINAR.icon}</i>` : ""}<small>ريال${it.dinar ? ` و${ar(it.dinar)} دينار` : ""} للصاروخ · باقي ${ar(it.n)}</small></span>
          ${s.me ? "" : `<span class="arms-step"><button type="button" data-armsn="${k}" data-d="-1" ${n <= 1 ? "disabled" : ""}>−</button><b>${ar(n)}</b><button type="button" data-armsn="${k}" data-d="1" ${n >= Math.min(12, it.n) ? "disabled" : ""}>+</button></span>
          <button class="btn go" type="button" data-armsbuy="${k}" data-price="${it.price}" data-n="${n}">اشترِ ${ar(n)} · ${money(it.price * n)}${it.dinar ? ` + ${ar(it.dinar * n)} ${DINAR.icon}` : ""}</button>`}</div></div>`; }).join("")}</div>`).join("")
    : `<div class="arms-empty"><b>🏭 ما فيه دولة تبيع الحين</b><small>الصواريخ الجديدة عند الدول اللي عندها مصنع. لما تعرض دولة صواريخها للبيع تطلع هنا.</small></div>`;
  sheet(`${helpHeading("🏭 سوق صواريخ الدول", "arsenal", "دليل أسلحة السوق")}<button class="btn block" id="jmGeneralMarket" type="button">سوق الجوف</button><p class="hint">صواريخ ما تنباع بالمتجر: تبيعها الدول وتحدد سعرها. كل صاروخ له سعر بالريال ومعه دينار يروح للدولة. تحتاج منصة صواريخ مطوّرة ومكان بمخزنك.</p>${body}`, "arms-market");
  $("jmGeneralMarket").addEventListener("click", () => joufMarketSheet("arms"));
  const sb = $("sheetBody");
  sb.querySelectorAll("[data-armsn]").forEach((b) => b.addEventListener("click", () => {
    if (ARMS.busy) return;
    const k = b.dataset.armsn, [plot, weapon] = k.split(":");
    const item = list.find(s => String(s.plot) === plot)?.items.find(i => i.w === weapon);
    if (!item) return;
    sfx.tap();
    const max = Math.min(12, item.n);
    const order = b.closest(".arms-buy"), buy = order.querySelector("[data-armsbuy]");
    const n = ARMS.n[k] = Math.max(1, Math.min(max, Number(buy.dataset.n) + Number(b.dataset.d)));
    order.querySelector(".arms-step b").textContent = ar(n);
    order.querySelector('[data-d="-1"]').disabled = n <= 1;
    order.querySelector('[data-d="1"]').disabled = n >= max;
    buy.dataset.n = n;
    buy.textContent = `اشترِ ${ar(n)} · ${money(item.price * n)}${item.dinar ? ` + ${ar(item.dinar * n)} ${DINAR.icon}` : ""}`;

  }));
  sb.querySelectorAll("[data-armsbuy]").forEach((b) => b.addEventListener("click", async () => {
    if (ARMS.busy) return; ARMS.busy = true; b.disabled = true;
    const [from, w] = b.dataset.armsbuy.split(":");
    const r2 = await warApi("mbuy", { req: warReq(), from: Number(from), w, n: Number(b.dataset.n), price: Number(b.dataset.price) });
    ARMS.busy = false;
    if (sheetFor !== "arms-market") return;
    if (r2.error) { toast(r2.error, "bad"); sfx.deny(); marketSheet(); return; }
    sfx.goal?.(); toast(`🚀 وصلتك ${ar(Number(b.dataset.n))} ${WEAPONS[w].name}`, "goal");
    await warPoll(true);
    if (sheetFor === "arms-market") marketSheet();
  }));
}

/** The ruler's factory: what it makes now, its store, the prices and what is for sale, and taking some for itself. */
export async function factorySheet() {
  if (!worldMode) return;
  if (sheetFor !== "arms-fac") sheet(`<h2>🏭 مصنع صواريخ الدولة</h2><p class="hint">نحمّل…</p>`, "arms-fac");
  const r0 = await warApi("fac", { req: warReq() }), f = r0.fac; // always fresh from the server: the store fills while you wait
  if (sheetFor !== "arms-fac") return;
  if (!f) { sheet(`<h2>🏭 مصنع صواريخ الدولة</h2><div class="need">${armsEsc(r0.error || "ابنِ «مصنع صواريخ الدولة» أول (من البناء ← الدولة).")}</div>`, "arms-fac"); return; }
  // the owner (4 Dec 2026): nothing is made over time. The ruler fills the sale store at the shop price, sets its own
  // price (in limits, one dinar at least) and sells; for its own wars it buys in the arms shop like any weapon.
  const lines = f.makes.map((w) => { const r = f.range[w], dr = f.drange[w], keep = WEAPONS[w].noSell, c = f.cost[w], have = f.store[w] || 0;
    return `<div class="arms-item ch-corner ${have ? "on" : ""} ${WEAPONS[w].heavy ? "arms-heavy" : ""}">${armsHead(w)}${helpButton("weapon", w, WEAPONS[w].name)}
      ${keep ? `<div class="arms-fac-row"><small class="arms-keep">🔒 للدولة بس: ما ينباع ولا ينعرض بالسوق. اشتره لحروبك من التسليح.</small></div>` : `
      <div class="arms-fac-row"><small>بمخزن البيع <b>${ar(have)}</b> · السعر ${money(c.money)} و${ar(c.dinar)} دينار</small>
        <button type="button" class="btn go" data-armsstock="${w}" ${f.hurt || f.full ? "disabled" : ""}>+١ لمخزن البيع</button></div>
      <div class="arms-fac-row arms-prices"><label>سعرك بالريال <input type="number" inputmode="numeric" min="${r.min}" max="${r.max}" step="500" value="${f.price[w]}" data-armsprice="${w}"></label>
        <label>والدنانير <input type="number" inputmode="numeric" min="${dr.min}" max="${dr.max}" step="1" value="${f.dprice[w]}" data-armsdprice="${w}"></label>
        <small>الريال من ${money(r.min)} إلى ${money(r.max)} · الدنانير من ${ar(dr.min)} إلى ${ar(dr.max)}</small></div>
      <div class="arms-fac-row"><button type="button" class="arms-sell ${f.sell[w] ? "on" : ""}" data-armssell="${w}">${f.sell[w] ? "✓ معروض بالسوق" : "اعرضه للبيع"}</button>
        <button type="button" class="btn" data-armstake="${w}" ${have ? "" : "disabled"}>خذ واحد لترسانتك</button></div>`}</div>`; }).join("");
  const locked = ["cruise", "thunder", "ghost", "hyper", "flood", "meteor"].filter((w) => !f.makes.includes(w)).map((w) => `<span class="arms-lock ch-corner">${weaponIcon(w)} ${WEAPONS[w].name}: يفتح مع تطوير المصنع${helpButton("weapon", w, WEAPONS[w].name, { lock: "يفتح مع تطوير المصنع" })}</span>`).join("");
  sheet(`<h2>🏭 ${["مصنع الصواريخ", "مصنع الصواريخ المتقدم", "مجمّع الصناعات الصاروخية"][f.lvl]}</h2>
    <div class="arms-gauge"><div><b>${ar(f.held)}<small>/${ar(f.cap)}</small></b><span>بمخزن البيع</span></div><div><b>${ar(f.makes.length)}</b><span>صواريخ مفتوحة لك</span></div><div><b>${f.hurt ? "✕" : "✓"}</b><span>${f.hurt ? "متضرر: أصلحه" : "شغال"}</span></div></div>
    <p class="hint">المصنع يفتح لك الصواريخ الجديدة: لحروبك تشتريها من «التسليح» بسعرها وتجيك على طول. وللبيع حطها هنا بمخزن البيع بنفس السعر، وحدد سعرك.</p>
    ${lines}${locked ? `<div class="arms-locks">${locked}</div>` : ""}
    ${toBox(f)}
    <button class="btn go block" type="button" id="armsSave">احفظ الأسعار</button>
    <button class="btn block" type="button" data-armsmarket>🏭 شوف السوق</button>
    <p class="hint">اللي تعرضه يطلع بالسوق للكل أو للمدن اللي تختارها، وفلوس البيع ودنانيره تدخل لك على طول. واللي يشتري منك ما يقدر يبيعه مرة ثانية.</p>`, "arms-fac");
  const act = async (body, ok) => { const r = await warApi("fac", { req: warReq(), ...body }); if (r.error) { toast(r.error, "bad"); sfx.deny(); return false; } sfx.goal?.(); if (ok) toast(ok, "goal"); await warPoll(true); factorySheet(); return true; };
  const sb = $("sheetBody");
  sb.querySelectorAll("[data-armsstock]").forEach((b) => b.addEventListener("click", () => act({ sub: "stock", w: b.dataset.armsstock, n: 1 }, `🏭 ${WEAPONS[b.dataset.armsstock].name} صار بمخزن البيع`)));
  sb.querySelectorAll("[data-armssell]").forEach((b) => b.addEventListener("click", () => act({ sub: "set", sell: { [b.dataset.armssell]: !f.sell[b.dataset.armssell] } })));
  sb.querySelectorAll("[data-armstake]").forEach((b) => b.addEventListener("click", () => act({ sub: "take", w: b.dataset.armstake, n: 1 }, `🚀 ${WEAPONS[b.dataset.armstake].name} صار بترسانتك`)));
  // who may buy: everyone, or the towns picked (the owner, 4 Dec 2026)
  const setTo = (mode, plots) => act({ sub: "set", to: { mode, plots } }, mode === "all" ? "🌍 صرت تبيع للكل" : "");
  const picked = f.to?.plots?.map((t) => t.plot) || [];
  sb.querySelectorAll("[data-armsto]").forEach((b) => b.addEventListener("click", () => { if (b.dataset.armsto === (f.to?.mode || "all")) return; ARMS.picking = b.dataset.armsto === "pick" && !picked.length; setTo(b.dataset.armsto, picked); }));
  sb.querySelectorAll("[data-armsdel]").forEach((b) => b.addEventListener("click", () => setTo("pick", picked.filter((p) => p !== Number(b.dataset.armsdel)))));
  sb.querySelectorAll("[data-armspick]").forEach((b) => b.addEventListener("click", () => { ARMS.picking = false; setTo("pick", [...picked, Number(b.dataset.armspick)]); }));
  $("armsAdd")?.addEventListener("click", async () => { sfx.tap(); ARMS.picking = !ARMS.picking; if (ARMS.picking && !ARMS.towns) await loadTowns(); factorySheet(); });
  $("armsQ")?.addEventListener("input", (e) => { const q = e.target.value.trim(); sb.querySelectorAll("[data-armspick]").forEach((b) => { b.hidden = !!q && !b.textContent.includes(q); }); });
  if (ARMS.picking && !ARMS.towns) { await loadTowns(); factorySheet(); return; }
  $("armsSave").addEventListener("click", () => { const price = {}; sb.querySelectorAll("[data-armsprice]").forEach((i) => { price[i.dataset.armsprice] = Number(i.value); }); const dprice = {}; sb.querySelectorAll("[data-armsdprice]").forEach((i) => { dprice[i.dataset.armsdprice] = Number(i.value); }); act({ sub: "set", price, dprice }, "✓ انحفظت الأسعار"); });
}

/** The towns of al-Jouf to pick from (names only, from the world map). */
async function loadTowns() {
  try { ARMS.towns = ((await api("/world/map")).plots || []).filter((p) => p.town).map((p) => ({ plot: p.plot, town: p.town })); } catch { ARMS.towns = []; }
}
/** «لمن تبيع؟»: everyone, or only the towns the ruler picks. */
function toBox(f) {
  const mode = f.to?.mode || "all", list = f.to?.plots || [], mine = me()?.plot, have = new Set(list.map((t) => t.plot));
  const pick = ARMS.picking ? `<div class="arms-pickbox"><input id="armsQ" type="search" placeholder="اكتب اسم المدينة" autocomplete="off">
      <div class="arms-picklist">${(ARMS.towns || []).filter((t) => t.plot !== mine && !have.has(t.plot)).sort((a, b) => a.town.localeCompare(b.town, "ar")).map((t) => `<button type="button" data-armspick="${t.plot}">${armsEsc(t.town)}</button>`).join("") || `<small>ما فيه مدن</small>`}</div></div>` : "";
  return `<div class="arms-to"><b>🎯 لمن تبيع؟</b>
    <div class="arms-to-mode"><button type="button" data-armsto="all" class="${mode === "all" ? "on" : ""}">🌍 للكل</button><button type="button" data-armsto="pick" class="${mode === "pick" ? "on" : ""}">🎯 مدن معينة</button></div>
    ${mode === "pick" ? `<div class="arms-chips">${list.map((t) => `<span class="arms-chip">${armsEsc(t.town)}<button type="button" data-armsdel="${t.plot}" aria-label="شيلها">×</button></span>`).join("")}
      <button type="button" class="arms-chip add" id="armsAdd">${ARMS.picking ? "خلاص" : "➕ أضف مدينة"}</button></div>${pick}
      <small>${list.length ? `بس ${list.length === 1 ? "هالمدينة تشوف" : list.length === 2 ? "هالمدينتين يشوفون" : `هالـ${ar(list.length)} مدن يشوفون`} صواريخك بالسوق ويقدرون يشترون.` : "ما اخترت ولا مدينة: محد يشوف صواريخك بالسوق."}</small>`
      : `<small>كل مدن الجوف تشوف صواريخك المعروضة بالسوق وتقدر تشتري.</small>`}</div>`;
}

/** «منظومة الحصن»'s upgrades against «الطوفان» and «النيزك»: without them the fort can't even try. */
export async function fortSheet() {
  if (!worldMode) return;
  await warPoll(true);
  const st = WARX.st, have = st?.jouf?.fortUp || 0, forts = (st?.profile?.forts || []).length;
  const rows = FORT_UP.map((u, i) => { const done = have > i, next = have === i;
    return `<div class="arms-item ch-corner ${done ? "on" : ""}">${helpButton("fort", i, u.name)}<span class="arms-pic arms-fort">${u.icon}</span><span class="arms-name"><b>${u.name}</b><small>${u.text}</small></span>
      <div class="arms-buy"><span class="arms-price">${money(u.money)} <i class="arms-dn">+ ${ar(u.dinar)} ${DINAR.icon}</i><small>ريال و${ar(u.dinar)} دينار</small></span>
      ${done ? `<b class="arms-done">✓ مطوّرة</b>` : `<button class="btn go" type="button" data-fortup="${i + 1}" ${next && forts ? "" : "disabled"}>${next ? "طوّر" : "بعد اللي قبله"}</button>`}</div></div>`; }).join("");
  sheet(`<h2>🛡️ تطوير منظومة الحصن</h2><p class="hint">صاروخ «الطوفان» وصاروخ «النيزك» ما تقدر عليهم «منظومة الحصن» العادية: تحتاج التطوير اللي ضده، وكل محاولة اعتراض تاخذ صواريخ اعتراضية أكثر (الطوفان ٣، النيزك ٤).</p>
    ${forts ? "" : `<div class="need">ابنِ «منظومة الحصن» أول (من البناء ← العسكري).</div>`}${rows}`, "arms-fort");
  $("sheetBody").querySelectorAll("[data-fortup]").forEach((b) => b.addEventListener("click", async () => {
    if (ARMS.busy) return; ARMS.busy = true; b.disabled = true;
    const r = await warApi("fortup", { req: warReq(), lvl: Number(b.dataset.fortup) });
    ARMS.busy = false;
    if (r.error) { toast(r.error, "bad"); sfx.deny(); fortSheet(); return; }
    sfx.goal?.(); toast(`🛡️ ${FORT_UP[Number(b.dataset.fortup) - 1].name}: منظومة الحصن تطوّرت`, "goal"); fortSheet();
  }));
}

/** Any «🏭» button anywhere opens the market or the factory (the shop, the war room, the state). Once, at start. */
export function armsUp() {
  document.addEventListener("click", (e) => {
    const m = e.target.closest?.("[data-armsmarket]"), f = e.target.closest?.("[data-armsfactory]"), t = e.target.closest?.("[data-armsfort]");
    if (m) { sfx.tap(); marketSheet(); } else if (f) { sfx.tap(); factorySheet(); } else if (t) { sfx.tap(); fortSheet(); }
  });
}
