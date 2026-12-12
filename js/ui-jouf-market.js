import { $, A, ar, fine, money, sheet, sheetFor, worldMode, visiting, openMarketFarms } from "./main.js";
import { HOURS } from "./data.js";
import { FOOD, FOOD_IDS, FOOD_STORE, foodDaily, foodDayGap, marketQuantityLimit, FOOD_PEOPLE_PER_UNIT } from "./jouf-market.js";
import { helpButton, helpHeading } from "./ui-help.js";
import { marketSheet } from "./ui-arms.js";
import { warApi, warReq, warSyncNow, warPoll } from "./ui-war.js";
import { toast } from "./ui-build.js";
import { sfx } from "./sound.js";

const JM = { generation: 0, page: "food", filter: "food", item: "wheat", sellGroup: "food", busy: false, queuedPage: null };
const jmEsc = (text) => String(text).replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
const jmTabs = () => `<div class="jm-tabs" aria-label="أقسام السوق">${[["food", "🌾 أكل السكان"], ["arms", "⚔️ التسليح"], ["sell", "🧾 عروضي"]].map(([id, label]) => `<button type="button" data-jm-page="${id}" aria-pressed="${JM.page === id}">${label}</button>`).join("")}</div>`;
const jmBody = () => `<div class="jm-shell"><header class="jm-hero">${helpHeading("سوق الجوف", "trade", "سوق الجوف")}<p>تجارة المدن ومخزون أهلك</p></header>${jmTabs()}<div class="jm-content" id="jmContent"><div class="jm-card">نحمّل السوق…</div></div></div>`;

export function marketFoodHud(stats) {
  if (!worldMode || visiting) return;
  for (const [id, value] of [["foodNeed", stats?.need], ["foodProduction", stats?.production], ["foodStock", stats?.stock]]) {
    const field = $(id), text = Number.isFinite(value) ? money(value) + (id === "foodStock" && stats?.full ? " (مليان)" : "") : "—";
    if (field.textContent !== text) field.textContent = text;
  }
  $("foodAlert").classList.toggle("food-short", stats?.gap > 0);
  // «🏚️ مخزن الأكل مليان» (the owner, 10 Dec 2026: الصالحية never knew his pantry was full, so his catch could not reach
  // the market): the stock turns red, and once each time it fills a note says what is lost and where to make room
  $("foodAlert").classList.toggle("food-full", !!stats?.full);
  if (stats?.full && !pantryFullSaid) {
    pantryFullSaid = true;
    toast("🏚️ مخزن الأكل مليان: الحصاد الزايد يروح، وسمك الميناء ما يدخل السوق. فضّه من «السوق ← أكل السكان ← 🗑️ تخلّص من أكل» أو بع منه، أو كبّره بالصوامع", "bad");
  } else if (stats && !stats.full) pantryFullSaid = false;
  if (stats && Number.isFinite(stats.starterMs)) starterEnd = stats.starterMs > 0 ? Date.now() + stats.starterMs : 0;
  starterTick();
}
let pantryFullSaid = false;
// The developer's 24-hour food support: a live countdown under the food strip, gone when it ends.
let starterEnd = 0, starterTimer = 0;
function starterTick() {
  const left = starterEnd - Date.now(), box = $("foodStarter");
  if (!worldMode || visiting || left <= 0) { box.hidden = true; clearInterval(starterTimer); starterTimer = 0; return; }
  const sec = Math.floor(left / 1000), two = (n) => String(n).padStart(2, "0");
  const text = ar(`${Math.floor(sec / 3600)}:${two(Math.floor(sec / 60) % 60)}:${two(sec % 60)}`);
  if ($("foodStarterLeft").textContent !== text) $("foodStarterLeft").textContent = text;
  box.hidden = false;
  if (!starterTimer) starterTimer = setInterval(starterTick, 1000);
}

function jmBindTabs() {
  $("sheetBody").querySelectorAll("[data-jm-page]").forEach(b => b.addEventListener("click", () => joufMarketSheet(b.dataset.jmPage)));
}

function jmFood(food, daily, gap, request, quote) {
  const local = food.specialty ? FOOD[food.specialty].name : "محاصيل أساسية";
  const starterLeft = food.starterMs >= 3600000 ? `${ar(Math.ceil(food.starterMs / 3600000))} ساعة` : `${ar(Math.ceil(food.starterMs / 60000))} دقيقة`;
  const asked = request?.items || (request ? [{ item: request.item, quantity: request.quantity }] : []);
  const ask = request && !request.done ? `<section class="jm-card jm-local"><small>طلب الأهالي · باقي ${ar(request.left)} ساعة باللعبة</small>
    ${asked.map(r => `<b>${FOOD[r.item].icon} ${FOOD[r.item].name} · ${money(r.quantity)} <small>(عندك ${money(food.stock[r.item] || 0)})</small></b>`).join("<br>")}
    <p>وفّر الطلب كامل ويزيد الرضا ${ar(request.points || 3)} نقاط ليوم باللعبة.</p><div class="jm-actions">
    <button class="btn" type="button" id="jmFindFood">شف عروض ${asked.length > 1 ? "أول صنف ناقص" : "الصنف"}</button>
    <button class="btn go" type="button" id="jmGiveFood" ${asked.some(r => (food.stock[r.item] || 0) < r.quantity) ? "disabled" : ""}>وفّر الطلب</button></div></section>`
    : request?.done ? '<div class="jm-card jm-local">✓ وفّرت طلب الأهالي لهالفترة.</div>' : "";
  return `<section class="jm-card"><h3>أكل مدينتك في اليوم</h3>
    <p class="jm-region">قرب ${jmEsc(food.region)} · ${jmEsc(local)}</p>
    ${food.starterMs ? `<p class="hint"><b>إمداد البداية شغّال</b> · باقي ${starterLeft} بالوقت الحقيقي. جهّز إنتاجك أو مخزونك قبل ينتهي.</p>` : ""}
    <div class="jm-food-status${gap ? " jm-gap" : ""}"><span>${gap ? "باقي لأكل يوم كامل" : "أكل يوم كامل متوفّر"}</span><strong data-jm-daily="gap"><bdi>${gap ? money(gap) : "✓"}</bdi></strong></div>
    <div class="jm-overview">
    <div><small>احتياج الأهالي باليوم</small><strong data-jm-daily="need"><bdi>${money(daily.need)}</bdi></strong></div>
    <div><small>إنتاجك باليوم</small><strong data-jm-daily="production"><bdi>${money(daily.production)}</bdi></strong></div>
    <div><small>بالمخزون الحين</small><strong data-jm-daily="stock"><bdi>${money(food.total)}</bdi></strong></div>
    </div><div class="jm-stock">${FOOD_IDS.filter(id => !FOOD[id].region || food.stock[id] || id === food.specialty).map(id => `<span>${FOOD[id].icon} ${FOOD[id].name} <b>${money(food.stock[id])}</b></span>`).join("")}</div>
    ${jmStore(food)}
    ${food.coverage < 100 ? gap ? `<p class="jm-shortage">الأكل ما كفى الأهالي الساعة اللي راحت. إذا استمر النقص، ينزل الرضا وتقل مبيعات المحلات.</p>` : '<p class="hint">أثر نقص الأكل على الرضا يخف تدريجيًا بعد ما وفّرت الأكل.</p>' : ""}
    ${A.shopMoodLoss >= 1 ? `<p class="hint">مبيعات المحلات أقل بـ${fine(A.shopMoodLoss)} ريال بالساعة بسبب الرضا.</p>` : ""}
    <details class="jm-food-math"><summary>كيف نحسب أكل الأهالي؟</summary><p>كل ${ar(FOOD_PEOPLE_PER_UNIT)} ساكن يحتاجون ${ar(HOURS)} باليوم داخل اللعبة. نحسب إنتاج مزارعك والأكل اللي عندك بالمخزون. اللي يبقى هو اللي تحتاج توفّره.${daily.support ? " إمداد البداية محسوب تلقائيًا." : ""}</p></details>
    <div class="jm-actions"><button type="button" class="btn" id="jmFarms">🌱 ابنِ مصدر أكل</button>
    ${quote ? `<button type="button" class="btn go" id="jmCover" data-offer="${quote.i}" data-quantity="${quote.n}">${quote.n === quote.gap ? "جهّز أكل اليوم" : "غطّ جزء من العجز"}</button>` : ""}</div></section>${ask}`;
}
/** The pantry: one store for every kind of food together, how full it is, and what the silos add. */
function jmStore(food) {
  if (!Number.isFinite(food.cap)) return "";
  const pct = Math.min(100, Math.round(food.total / food.cap * 100)), silos = food.silos || [];
  return `<div class="jm-store${food.total >= food.cap ? " full" : ""}"><div class="jm-store-top"><span>🏚️ مخزن الأكل ${helpButton("topic", "foodstore", "مخزن الأكل")}</span><b><bdi>${money(food.total)}</bdi> من <bdi>${money(food.cap)}</bdi></b></div>
    <div class="jm-store-bar"><i style="width:${pct}%"></i></div>
    <small>${food.total >= food.cap ? "المخزن مليان: الإنتاج الزايد يروح. بيع من أكلك بالسوق أو كبّر المخزن." : `فاضي فيه <bdi>${money(food.cap - food.total)}</bdi>، وكل الأصناف تتخزن فيه مع بعض`}</small>
    <p class="hint">المخزن يبدأ بـ<bdi>${money(FOOD_STORE.base)}</bdi>. كل «صوامع ومطحنة» تبنيها (من «زراعة وصناعة») تزيده <bdi>${money(FOOD_STORE.perLevel)}</bdi>، وكل تطوير لها يزيده <bdi>${money(FOOD_STORE.perLevel)}</bdi> زيادة.${silos.length ? ` صوامعك: ${silos.map((l) => `مستوى ${ar(l)} تزيده <bdi>${money(l * FOOD_STORE.perLevel)}</bdi>`).join("، ")}.` : " ما عندك صوامع للحين."}</p>
    ${jmDiscard(food)}</div>`;
}
/** «🗑️ تخلّص من أكل» (the owner, 9 Dec 2026): throw away some of one kind to make room in the pantry. */
function jmDiscard(food) {
  const kinds = FOOD_IDS.filter(id => food.stock[id] > 0);
  if (!kinds.length) return "";
  const first = kinds.includes(JM.discard) ? JM.discard : kinds[0];
  return `<details class="jm-discard"${food.total >= food.cap || JM.discard ? " open" : ""}><summary>🗑️ تخلّص من أكل وفضّ المخزن</summary>
    <form id="jmDiscard"><p class="hint">اختر الصنف واكتب كم تبي تتلف منه. اللي تتلفه يروح نهائي، ويفضى مكانه للسمك والحصاد الجديد. يبقى لمدينتك أكل نص يوم على الأقل.</p>
    <div class="jm-order"><label>الصنف <select name="food">${kinds.map(id => `<option value="${id}"${id === first ? " selected" : ""}>${FOOD[id].icon} ${jmEsc(FOOD[id].name)} (${ar(food.stock[id])})</option>`).join("")}</select></label>
    <label>الكمية <input name="quantity" type="number" inputmode="numeric" min="1" max="${food.stock[first]}" value="${Math.min(food.stock[first], Math.max(1, Math.round(food.cap / 10)))}" required></label></div>
    <button class="btn block jm-discard-go" type="button" id="jmDiscardGo">🗑️ أتلف الكمية</button></form></details>`;
}
/** «الشراء الغالي» (js/jouf-market-server.js): the limit, the fair multiple, and what was paid today to each town. */
const jmDear = (data) => data.dear || { limit: 100000, x: 3, used: {} };
/** «📋 الأسعار الطبيعية»: each item's price and its highest fair price, folded. */
function jmFairCard(options, data) {
  return `<details class="jm-card jm-fair"><summary>📋 الأسعار الطبيعية</summary><table><tr><th>الصنف</th><th>السعر الأساسي</th><th>أعلى سعر طبيعي</th></tr>
    ${options.map(([, it]) => `<tr><td>${it.icon || ""} ${jmEsc(it.name)}</td><td>${money(it.price)}</td><td>${money(it.fair)}</td></tr>`).join("")}</table>
    <p class="hint">بهالأسعار أو أقل: اشترِ بدون حد. فوقها: حدك ${money(jmDear(data).limit)} ريال باليوم من كل مدينة.</p></details>`;
}
function jmShop(data) {
  const food = JM.page === "food";
  const preview = !!globalThis.RAFAYA_PREVIEW;
  const options = Object.entries(data.items).filter(([id]) => FOOD_IDS.includes(id) === food);
  const daily = food ? foodDaily(data.food) : null;
  const gap = food ? foodDayGap(daily, data.food.total) : 0;
  let quote;
  if (gap) for (const [i, offer] of data.list.entries()) {
    const n = Math.min(gap, offer.n, marketQuantityLimit(offer.id), data.food.cap - data.food.total, Math.floor(data.money / offer.price));
    if (n > 0 && (!quote || n > quote.n)) quote = { i, n, gap };
    if (n === gap) break;
  }
  return `${food ? jmFood(data.food, daily, gap, data.request, quote) : '<button class="btn block" type="button" id="jmFactory">🏭 عروض مصانع صواريخ الدول</button>'}
    <h3>${preview ? "عروض تجريبية" : "عروض اللاعبين"}</h3>${preview ? '<p class="hint">هذي عروض للتجربة. في اللعبة البيع والشراء بين اللاعبين.</p>' : ""}
    <p class="hint jm-dear-rule">💡 السعر الطبيعي بدون حد. الغالي: ${money(jmDear(data).limit)} باليوم من كل مدينة.</p>${jmFairCard(options, data)}<div class="jm-filters" aria-label="تصفية العروض">
    ${[[food ? "food" : "arms", { name: "الكل" }], ...options].map(([id, item]) => `<button type="button" data-jm-filter="${id}" aria-pressed="${JM.filter === id}">${item.icon || ""} ${jmEsc(item.name)}</button>`).join("")}</div>
    ${data.list.length ? data.list.map((offer, i) => {
      const item = data.items[offer.id];
      const dear = offer.price > item.fair, left = Math.max(0, jmDear(data).limit - (jmDear(data).used[offer.plot] || 0));
      return `<form class="jm-offer${dear ? " dear" : ""}" data-jm-buy="${i}"><div class="jm-offer-head"><i>${item.icon}</i><span><b>${jmEsc(item.name)}${dear ? ' <em class="jm-dear">🔺 غالي</em>' : ""}</b><small>${jmEsc(offer.town)} · متوفر ${money(offer.n)}${dear ? ` · باقي لك منها اليوم ${money(left)} ريال` : ""}</small></span>
        ${food ? "" : helpButton("weapon", offer.id, item.name, { price: offer.price })}<strong>${money(offer.price)} <small>ريال للوحدة</small></strong></div>
        <div class="jm-order"><label>الكمية <input name="quantity" type="number" inputmode="numeric" min="1" max="${Math.min(offer.n, marketQuantityLimit(offer.id))}" value="1" required></label><button class="btn go" type="submit">اشترِ · <span>${money(offer.price)}</span> ريال</button></div></form>`;
    }).join("") : `<div class="jm-card jm-empty">${preview ? "ما فيه عروض تجريبية لهالصنف." : "ما فيه عروض من اللاعبين لهالصنف الحين."}</div>`}`;
}
function jmSales(data) {
  const item = data.items[JM.item], own = data.own.find(o => o.id === JM.item);
  const available = (own?.n || 0) + item.sellable;
  const isFood = FOOD_IDS.includes(JM.item);
  const cards = Object.entries(data.items).filter(([id]) => FOOD_IDS.includes(id) === (JM.sellGroup === "food"));
  return `<section class="jm-card jm-picker"><h3>وش تبي تبيع؟</h3>
    <div class="jm-sell-tabs">${[["food", "🌾 أكل"], ["arms", "⚔️ تسليح"]].map(([id, name]) => `<button type="button" data-jm-group="${id}" aria-pressed="${JM.sellGroup === id}">${name}</button>`).join("")}</div>
    ${isFood ? `<p class="jm-balance">بيع الأكل اليوم <bdi id="foodSales">${money(data.foodStats.sales)} ريال</bdi></p>` : ""}
    <div class="jm-wares">${cards.map(([id, def]) => `<button type="button" data-jm-item="${id}" aria-pressed="${JM.item === id}">
      <i aria-hidden="true">${def.icon}</i><b>${jmEsc(def.name)}</b><small>متاح ${ar(def.sellable + (data.own.find(o => o.id === id)?.n || 0))}</small></button>`).join("")}</div></section>
    <form class="jm-card jm-list-form" id="jmSell"><h3>${item.icon} ${jmEsc(item.name)}</h3>
    <p class="hint">${JM.item === "fish" && !available ? "🐟 السمك يجيك من «⚓ الميناء ← تبويب الميناء»: بجدول «اللي بالمخزن» اضغط «للسوق» جنب كل نوع. إذا مخزن أكلك مليان ما يدخل، فضّه أول من «أكل السكان ← مخزن الأكل ← 🗑️ تخلّص من أكل». " : ""}المتاح للبيع ${money(available)}. السعر من ${money(item.min)} ريال وفوق، على كيفك.${isFood ? " حسبنا أكل أهلك قبل تحديد الفائض للبيع." : ""}</p>
    <div class="jm-order"><label>الكمية <input name="quantity" type="number" inputmode="numeric" value="${own?.n ?? 1}" min="1" max="${Math.min(marketQuantityLimit(JM.item), Math.max(1, available))}" required></label>
    <label>سعر الوحدة <input name="price" type="number" inputmode="numeric" value="${own && own.price >= item.min && own.price <= item.max ? own.price : item.price}" min="${item.min}" max="${item.max}" required></label></div>
    <p class="hint jm-dear-warn" id="jmDearWarn" ${(own?.price || item.price) > item.fair ? "" : "hidden"}>🔺 سعرك فوق الطبيعي (${money(item.fair)} ريال): المشتري الواحد ما يقدر يشتري منك فوق ${money(jmDear(data).limit)} ريال باليوم.</p>
    <button class="btn go block" type="submit" ${available ? "" : "disabled"}>${own ? "احفظ العرض" : "اعرض للبيع"}</button>
    </form><h3>عروضي الحالية</h3>${data.own.map((o, i) => `<div class="jm-card jm-my-offer"><span><b>${jmEsc(data.items[o.id].name)}</b><small>${ar(o.n)} وحدة · ${money(o.price)} ريال للوحدة</small></span><button class="btn" type="button" data-jm-cancel="${i}">إلغاء العرض</button></div>`).join("") || '<p class="hint">ما عندك عروض منشورة.</p>'}`;
}

export async function joufMarketSheet(page = JM.page) {
  if (!worldMode || visiting) return;
  if (JM.busy) { JM.queuedPage = page; return; }
  const changed = page !== JM.page;
  JM.page = page;
  if (changed && page !== "sell") JM.filter = page === "food" ? "food" : "arms";
  const gen = ++JM.generation, item = JM.filter;
  if (sheetFor !== "jouf-market" || !$("jmContent")) {
    sheet(jmBody(), "jouf-market");
    jmBindTabs();
  }
  const content = $("jmContent");
  if (!content) return;
  $("sheetBody").querySelectorAll("[data-jm-page]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.jmPage === page)));
  content.setAttribute("aria-busy", "true");
  let data;
  try {
    await warSyncNow();
    data = await warApi("trade", { act: "view", item, foodStarter: true });
  } catch {
    data = { error: "ما قدرت أوصل للسوق. جرّب بعد شوي" };
  }
  if (sheetFor !== "jouf-market" || gen !== JM.generation || $("jmContent") !== content) return;
  content.removeAttribute("aria-busy");
  if (data.foodStats) marketFoodHud(data.foodStats);
  jmRender(content, data, page, gen);
}

function jmRender(content, data, page, gen) {
  const scroll = content.closest(".sheet-box"), pos = scroll.scrollTop;
  content.innerHTML = data.error ? `<p class="need">${jmEsc(data.error)}</p><button class="btn block" type="button" id="jmRetry">حاول مرة ثانية</button>`
    : `<p class="jm-balance">رصيدك المتاح <b>${money(data.money)} ريال</b></p>${page === "sell" ? jmSales(data) : jmShop(data)}`;
  scroll.scrollTop = pos;
  const sb = content;
  $("jmRetry")?.addEventListener("click", () => joufMarketSheet());
  $("jmFactory")?.addEventListener("click", () => marketSheet());
  sb.querySelectorAll("[data-jm-filter]").forEach(b => b.addEventListener("click", () => { JM.filter = b.dataset.jmFilter; joufMarketSheet(); }));
  const selectSale = (id) => {
    if (JM.busy || gen !== JM.generation || JM.item === id) return;
    JM.item = id;
    jmRender(content, data, page, gen);
    content.querySelector(`[data-jm-item="${id}"]`)?.focus({ preventScroll: true });
  };
  sb.querySelectorAll("[data-jm-item]").forEach(b => b.addEventListener("click", () => selectSale(b.dataset.jmItem)));
  sb.querySelectorAll("[data-jm-group]").forEach(b => b.addEventListener("click", () => {
    if (JM.busy || gen !== JM.generation || JM.sellGroup === b.dataset.jmGroup) return;
    JM.sellGroup = b.dataset.jmGroup;
    selectSale(JM.sellGroup === "food" ? "wheat" : "missile");
  }));
  $("jmFarms")?.addEventListener("click", openMarketFarms);
  $("jmFindFood")?.addEventListener("click", () => { const r = data.request, short = (r.items || []).find(x => (data.food.stock[x.item] || 0) < x.quantity); JM.filter = short?.item || r.item; joufMarketSheet(); });
  $("jmCover")?.addEventListener("click", ({ currentTarget: button }) => {
    const form = sb.querySelector(`[data-jm-buy="${button.dataset.offer}"]`);
    form.elements.quantity.value = button.dataset.quantity;
    form.elements.quantity.dispatchEvent(new Event("input"));
    form.scrollIntoView({ block: "nearest" });
    form.querySelector('button[type="submit"]').focus({ preventScroll: true });
  });

  const send = async (request, submit, success) => {
    if (JM.busy || gen !== JM.generation) return;
    JM.busy = true;
    submit.disabled = true;
    const action = { ...request, req: warReq() };
    try {
      if (request.act === "buy") await warSyncNow();
      const pending = await warApi("trade", action);
      const result = pending.error === "ما قدرت أوصل للسيرفر: جرّب بعد شوي" ? await warApi("trade", action) : pending;
      if (result.error) toast(result.error, "bad");
      else {
        sfx.tap();
        const message = Number.isFinite(result.foodGap)
          ? result.foodGap ? "وصل الأكل · باقي " + money(result.foodGap) + " لأكل يوم كامل" : "وصل الأكل · صار يكفي أهلك يوم كامل"
          : success;
        toast(message, "goal");
        if (request.act === "buy" || request.act === "supply") await warPoll(true);
      }
    } catch {
      toast("ما قدرت أوصل للسوق. جرّب بعد شوي", "bad");
    } finally {
      const next = JM.queuedPage ?? JM.page;
      JM.queuedPage = null;
      JM.busy = false;
      submit.disabled = false;
      if (sheetFor === "jouf-market" && gen === JM.generation) joufMarketSheet(next);
    }
  };
  $("jmGiveFood")?.addEventListener("click", e => send({ act: "supply", item: data.request.item, round: data.request.round }, e.currentTarget, "وصل طلب الأهالي وارتفع الرضا"));
  sb.querySelectorAll("[data-jm-buy]").forEach(form => {
    const offer = data.list[Number(form.dataset.jmBuy)], q = form.elements.quantity;
    q.addEventListener("input", () => { form.querySelector("button span").textContent = money(offer.price * (Number(q.value) || 1)); });
    form.addEventListener("submit", e => {
      e.preventDefault();
      send({ act: "buy", from: offer.plot, item: offer.id, rev: offer.rev, price: offer.price, n: q.valueAsNumber }, e.submitter, "وصل طلبك للمخزون");
    });
  });
  // «🔺 سعرك فوق الطبيعي»: shown while the typed price is above the item's fair price
  const sellPrice = $("jmSell")?.elements.price, warn = $("jmDearWarn"), sellItem = data.items[JM.item];
  if (sellPrice && warn && sellItem) sellPrice.addEventListener("input", () => { warn.hidden = !(sellPrice.valueAsNumber > sellItem.fair); });
  $("jmSell")?.addEventListener("submit", e => {
    e.preventDefault();
    const old = data.own.find(o => o.id === JM.item);
    send({ act: "list", item: JM.item, rev: old?.rev ?? null, n: e.currentTarget.elements.quantity.valueAsNumber, price: e.currentTarget.elements.price.valueAsNumber }, e.submitter, "انحفظ عرضك في سوق الجوف");
  });
  // «🗑️ تخلّص من أكل»: a plain button (never a form submit: a submit the page did not catch reloaded it, 9 Dec 2026)
  const discard = $("jmDiscard");
  if (discard) {
    const kind = discard.querySelector('select[name="food"]'), q = discard.querySelector('input[name="quantity"]');
    discard.addEventListener("submit", e => e.preventDefault());
    kind.addEventListener("change", () => { JM.discard = kind.value; const have = data.food.stock[kind.value] || 0; q.max = have; if (q.valueAsNumber > have) q.value = have; });
    $("jmDiscardGo").addEventListener("click", e => {
      const n = q.valueAsNumber, item = kind.value, have = data.food.stock[item] || 0;
      if (!Number.isSafeInteger(n) || n < 1) { toast("اكتب كم تبي تتلف", "bad"); return; }
      if (n > have) { toast(`عندك ${ar(have)} بس من ${FOOD[item].name}`, "bad"); return; }
      if (!confirm(`تبي تتلف ${ar(n)} من ${FOOD[item].name}؟ ما ترجع بعدها.`)) return;
      JM.discard = item;
      send({ act: "discard", item, n }, e.currentTarget, `انتلف ${ar(n)} من ${FOOD[item].name} وفضى مكانه بالمخزن`);
    });
  }
  sb.querySelectorAll("[data-jm-cancel]").forEach(b => b.addEventListener("click", () => {
    const offer = data.own[Number(b.dataset.jmCancel)];
    send({ act: "cancel", item: offer.id, rev: offer.rev }, b, "رجعت الكمية الباقية لمخزونك");
  }));
}
