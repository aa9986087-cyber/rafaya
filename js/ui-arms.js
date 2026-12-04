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
import { flagSvg, FACTORY, DINAR } from "./jouf.js";

const ARMS = { n: {}, busy: false, towns: null, picking: false };
const armsEsc = (t) => String(t ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
const ARMS_LINE = { cruise: "يطير واطي ودقيق", thunder: "انفجاره يغطي مساحة كبيرة", ghost: "ما يكشفه الرادار: بدون إنذار", hyper: "يوصل بربع الوقت وصعب ينصاد", flood: "مدمّر: أقوى من الإعصار ويخليها ركام", meteor: "الأقوى بالجوف: ضعف مساحة الإعصار، ما ينباع" };
/** One missile's card head: its picture, its name and what it is good at. */
const armsHead = (w) => `<span class="arms-pic arms-${w}">${weaponIcon(w)}</span><span class="arms-name"><b>${WEAPONS[w].name}</b><small>${ARMS_LINE[w] || ""} · القوة ${ar(WEAPONS[w].power)} · تشغيل ${money(WEAPONS[w].fee)}</small></span>`;

/** The market: every state selling now, and what it sells. Anyone in al-Jouf may buy. */
export async function marketSheet() {
  if (!worldMode) return;
  sheet(`<h2>🏭 سوق صواريخ الدول</h2><p class="hint">نحمّل…</p>`, "arms-market");
  const r = await warApi("market", {});
  if (sheetFor !== "arms-market") return;
  if (r.error) { sheet(`<h2>🏭 سوق صواريخ الدول</h2><div class="need">${armsEsc(r.error)}</div>`, "arms-market"); return; }
  const list = r.market || [];
  const body = list.length ? list.map((s) => `<div class="arms-state"><div class="arms-seller">${flagSvg(s.flag, 34)}<span><b>${armsEsc(s.title)} «${armsEsc(s.town)}»</b><small>${s.me ? `مصنعك: تاخذ منه من صفحة المصنع${s.only ? " · 🎯 تبيع لمدن معينة" : ""}` : s.only ? "🎯 عرض خاص لك: تبيع لمدن معينة بس" : "دولة تبيع من مصنعها"}</small></span></div>
      ${s.items.map((it) => { const k = `${s.plot}:${it.w}`, n = Math.min(it.n, ARMS.n[k] || 1);
        return `<div class="arms-item">${armsHead(it.w)}<div class="arms-buy"><span class="arms-price">${money(it.price)}${it.dinar ? ` <i class="arms-dn">+ ${ar(it.dinar)} ${DINAR.icon}</i>` : ""}<small>ريال${it.dinar ? ` و${ar(it.dinar)} دينار` : ""} للصاروخ · باقي ${ar(it.n)}</small></span>
          ${s.me ? "" : `<span class="arms-step"><button type="button" data-armsn="${k}" data-d="-1" ${n <= 1 ? "disabled" : ""}>−</button><b>${ar(n)}</b><button type="button" data-armsn="${k}" data-d="1" ${n >= Math.min(12, it.n) ? "disabled" : ""}>+</button></span>
          <button class="btn go" type="button" data-armsbuy="${k}" data-price="${it.price}" data-n="${n}">اشترِ ${ar(n)} · ${money(it.price * n)}${it.dinar ? ` + ${ar(it.dinar * n)} ${DINAR.icon}` : ""}</button>`}</div></div>`; }).join("")}</div>`).join("")
    : `<div class="arms-empty"><b>🏭 ما فيه دولة تبيع الحين</b><small>الصواريخ الجديدة تنصنع بمصانع الدول بس. لما تحط دولة صواريخها للبيع تطلع هنا.</small></div>`;
  sheet(`<h2>🏭 سوق صواريخ الدول</h2><p class="hint">صواريخ ما تنباع بالمتجر: تصنعها الدول وتحدد سعرها. كل صاروخ له سعر بالريال ومعه دينار يروح للدولة. تحتاج منصة صواريخ مطوّرة ومكان بمخزنك.</p>${body}`, "arms-market");
  const sb = $("sheetBody");
  sb.querySelectorAll("[data-armsn]").forEach((b) => b.addEventListener("click", () => {
    sfx.tap(); const k = b.dataset.armsn, max = list.find((s) => `${s.plot}` === k.split(":")[0])?.items.find((i) => i.w === k.split(":")[1])?.n || 1;
    ARMS.n[k] = Math.max(1, Math.min(12, max, (ARMS.n[k] || 1) + Number(b.dataset.d))); marketSheet();
  }));
  sb.querySelectorAll("[data-armsbuy]").forEach((b) => b.addEventListener("click", async () => {
    if (ARMS.busy) return; ARMS.busy = true; b.disabled = true;
    const [from, w] = b.dataset.armsbuy.split(":");
    const r2 = await warApi("mbuy", { req: warReq(), from: Number(from), w, n: Number(b.dataset.n), price: Number(b.dataset.price) });
    ARMS.busy = false;
    if (r2.error) { toast(r2.error, "bad"); sfx.deny(); marketSheet(); return; }
    sfx.goal?.(); toast(`🚀 وصلتك ${ar(Number(b.dataset.n))} ${WEAPONS[w].name}`, "goal");
    await warPoll(true); marketSheet();
  }));
}

/** The ruler's factory: what it makes now, its store, the prices and what is for sale, and taking some for itself. */
export async function factorySheet() {
  if (!worldMode) return;
  if (sheetFor !== "arms-fac") sheet(`<h2>🏭 مصنع صواريخ الدولة</h2><p class="hint">نحمّل…</p>`, "arms-fac");
  const r0 = await warApi("fac", { req: warReq() }), f = r0.fac; // always fresh from the server: the store fills while you wait
  if (sheetFor !== "arms-fac") return;
  if (!f) { sheet(`<h2>🏭 مصنع صواريخ الدولة</h2><div class="need">${armsEsc(r0.error || "ابنِ «مصنع صواريخ الدولة» أول (من البناء ← الدولة).")}</div>`, "arms-fac"); return; }
  const next = f.hurt ? "متضرر: وقف لين تصلحه" : f.full ? "المخزن مليان: بع أو خذ منه" : f.short ? "ينتظر فلوس: تكلفة الصناعة أكثر من ميزانيتك" : `الصاروخ الجاي بعد ${fmtLeft(f.next)}`;
  const lines = f.makes.map((w) => { const r = f.range[w], keep = WEAPONS[w].noSell;
    return `<div class="arms-item ${f.make === w ? "on" : ""} ${WEAPONS[w].heavy ? "arms-heavy" : ""}">${armsHead(w)}
      <div class="arms-fac-row"><button type="button" class="arms-make ${f.make === w ? "on" : ""}" data-armsmake="${w}">${f.make === w ? "⚙️ يتصنع الحين" : "اصنعه"}</button><small>تكلفة الصناعة ${money(f.makeCost[w])}${f.makeDinar?.[w] ? ` و${ar(f.makeDinar[w])} دينار` : ""} · كل ${ar(f.hours?.[w] || 0)} ساعات · بالمخزن <b>${ar(f.store[w] || 0)}</b></small></div>
      ${keep ? `<div class="arms-fac-row"><small class="arms-keep">🔒 للدولة بس: ما ينباع ولا ينعرض بالسوق</small><button type="button" class="btn" data-armstake="${w}" ${(f.store[w] || 0) ? "" : "disabled"}>خذ واحد لترسانتك</button></div>` : `<div class="arms-fac-row"><label>سعر البيع <input type="number" inputmode="numeric" min="${r.min}" max="${r.max}" step="500" value="${f.price[w]}" data-armsprice="${w}"></label><small>من ${money(r.min)} إلى ${money(r.max)} · والمشتري يدفع معه ${ar(FACTORY.dinar[w] || 0)} دينار لك</small></div>
      <div class="arms-fac-row"><button type="button" class="arms-sell ${f.sell[w] ? "on" : ""}" data-armssell="${w}">${f.sell[w] ? "✓ معروض بالسوق" : "اعرضه للبيع"}</button>
        <button type="button" class="btn" data-armstake="${w}" ${(f.store[w] || 0) ? "" : "disabled"}>خذ واحد لترسانتك</button></div>`}</div>`; }).join("");
  const locked = Object.keys(FACTORY.base).filter((w) => !f.makes.includes(w)).map((w) => `<span class="arms-lock">${weaponIcon(w)} ${WEAPONS[w].name}: يفتح مع تطوير المصنع</span>`).join("");
  sheet(`<h2>🏭 ${["مصنع الصواريخ", "مصنع الصواريخ المتقدم", "مجمّع الصناعات الصاروخية"][f.lvl]}</h2>
    <div class="arms-gauge"><div><b>${ar(f.held)}<small>/${ar(f.cap)}</small></b><span>بالمخزن</span></div><div><b>${ar(FACTORY.hours[f.lvl])}<small> ساعات</small></b><span>لكل صاروخ</span></div><div><b>${f.make ? weaponIcon(f.make) : ""}</b><span>${next}</span></div></div>
    ${lines}${locked ? `<div class="arms-locks">${locked}</div>` : ""}
    ${toBox(f)}
    <button class="btn go block" type="button" id="armsSave">احفظ الأسعار</button>
    <button class="btn block" type="button" data-armsmarket>🏭 شوف السوق</button>
    <p class="hint">المصنع يصنع صاروخ وحد كل فترة من النوع اللي تختاره، وتنخصم تكلفة صناعته من ميزانيتك. اللي تعرضه يطلع بالسوق للكل أو للمدن اللي تختارها، وفلوس البيع تدخل ميزانيتك على طول.</p>`, "arms-fac");
  const act = async (body, ok) => { const r = await warApi("fac", { req: warReq(), ...body }); if (r.error) { toast(r.error, "bad"); sfx.deny(); return false; } sfx.goal?.(); if (ok) toast(ok, "goal"); await warPoll(true); factorySheet(); return true; };
  const sb = $("sheetBody");
  sb.querySelectorAll("[data-armsmake]").forEach((b) => b.addEventListener("click", () => act({ sub: "set", make: b.dataset.armsmake }, `⚙️ المصنع يصنع ${WEAPONS[b.dataset.armsmake].name}`)));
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
  $("armsSave").addEventListener("click", () => { const price = {}; sb.querySelectorAll("[data-armsprice]").forEach((i) => { price[i.dataset.armsprice] = Number(i.value); }); act({ sub: "set", price }, "✓ انحفظت الأسعار"); });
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
    return `<div class="arms-item ${done ? "on" : ""}"><span class="arms-pic arms-fort">${u.icon}</span><span class="arms-name"><b>${u.name}</b><small>${u.text}</small></span>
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
