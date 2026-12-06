import { $, ar, money, sheet, sheetFor, worldMode, visiting } from "./main.js";
import { FOOD, FOOD_IDS, MARKET_MAX_QUANTITY } from "./jouf-market.js";
import { helpButton, helpHeading } from "./ui-help.js";
import { marketSheet } from "./ui-arms.js";
import { warApi, warReq, warSyncNow, warPoll } from "./ui-war.js";
import { toast } from "./ui-build.js";
import { sfx } from "./sound.js";

const JM = { generation: 0, page: "food", filter: "food", item: "wheat", busy: false, queuedPage: null };
const jmEsc = (text) => String(text).replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
const jmRatio = ({ total, need, support }) => need > support ? Math.floor(total / (need - support)) : null;
const jmTabs = () => `<div class="jm-tabs" aria-label="أقسام السوق">${[["food", "🌾 أكل السكان"], ["arms", "⚔️ التسليح"], ["sell", "🧾 عروضي"]].map(([id, label]) => `<button type="button" data-jm-page="${id}" aria-pressed="${JM.page === id}">${label}</button>`).join("")}</div>`;
const jmBody = (body) => `<div class="jm-shell"><header class="jm-hero">${helpHeading("سوق الجوف", "trade", "سوق الجوف")}<p>تجارة المدن ومخزون أهلك</p></header>${jmTabs()}${body}</div>`;

function jmBindTabs() {
  $("sheetBody").querySelectorAll("[data-jm-page]").forEach(b => b.addEventListener("click", () => joufMarketSheet(b.dataset.jmPage)));
}

function jmFood(food) {
  const time = jmRatio(food), sum = FOOD_IDS.reduce((n, id) => n + food.production[id], 0);
  return `<section class="jm-card"><h3>مخزون مدينتك</h3><div class="jm-overview">
    <div><small>يكفي بدون إنتاج</small><strong>${time == null ? "الدعم يكفي" : ar(time) + " ساعة"}</strong></div>
    <div><small>الإنتاج بالساعة</small><strong>${ar(sum)} حصة</strong></div>
    <div><small>احتياج الأهالي بالساعة</small><strong>${ar(food.need)} حصة</strong></div>
    </div><div class="jm-stock">${FOOD_IDS.map(id => `<span>${FOOD[id].icon} ${FOOD[id].name} <b>${ar(food.stock[id])}</b></span>`).join("")}</div>
    <p class="hint">${food.support ? `دعم أساسي ${ar(food.support)} حصة بالساعة. ` : ""}${food.coverage < 100 ? `تغطية آخر فترة ${ar(food.coverage)}٪. نقص الأكل ينقص الرضا تدريجيًا.` : "الأكل يُصرف للأهالي تلقائيًا. الأوقات محسوبة بساعات اللعبة."}</p></section>`;
}
function jmShop(data) {
  const food = JM.page === "food";
  const options = Object.entries(data.items).filter(([id]) => FOOD_IDS.includes(id) === food);
  return `${food ? jmFood(data.food) : '<button class="btn block" type="button" id="jmFactory">🏭 عروض مصانع صواريخ الدول</button>'}
    <div class="jm-section"><label for="jmFilter">عروض السوق</label><select id="jmFilter">
    <option value="${food ? "food" : "arms"}">${food ? "كل الأكل" : "كل التسليح"}</option>
    ${options.map(([id, item]) => `<option value="${id}" ${JM.filter === id ? "selected" : ""}>${jmEsc(item.name)}</option>`).join("")}</select></div>
    ${data.list.length ? data.list.map((offer, i) => {
      const item = data.items[offer.id];
      return `<form class="jm-offer" data-jm-buy="${i}"><div class="jm-offer-head"><i>${item.icon}</i><span><b>${jmEsc(item.name)}</b><small>${jmEsc(offer.town)} · متوفر ${ar(offer.n)}</small></span>
        ${food ? "" : helpButton("weapon", offer.id, item.name, { price: offer.price })}<strong>${money(offer.price)} <small>ريال للوحدة</small></strong></div>
        <div class="jm-order"><label>الكمية <input name="quantity" type="number" inputmode="numeric" min="1" max="${offer.n}" value="1" required></label><button class="btn go" type="submit">اشترِ · <span>${money(offer.price)}</span> ريال</button></div></form>`;
    }).join("") : '<div class="jm-card jm-empty">ما فيه عروض لهالصنف الحين.</div>'}`;
}
function jmSales(data) {
  const item = data.items[JM.item], own = data.own.find(o => o.id === JM.item);
  const available = (own?.n || 0) + item.have;
  const isFood = FOOD_IDS.includes(JM.item);
  return `<form class="jm-card jm-list-form" id="jmSell"><h3>اعرض من مخزونك</h3>
    <label>الصنف<select id="jmItem">${Object.entries(data.items).map(([id, def]) => `<option value="${id}" ${id === JM.item ? "selected" : ""}>${jmEsc(def.name)}</option>`).join("")}</select></label>
    <p class="hint">عندك ${ar(available)} وحدة لهالعرض. السعر من ${money(item.min)} إلى ${money(item.max)} ريال.${isFood ? " خلك محتفظ بأكل يكفي أهلك ١٢ ساعة." : ""}</p>
    <div class="jm-order"><label>الكمية <input name="quantity" type="number" inputmode="numeric" value="${own?.n ?? 1}" min="1" max="${Math.min(MARKET_MAX_QUANTITY, Math.max(1, available))}" required></label>
    <label>سعر الوحدة <input name="price" type="number" inputmode="numeric" value="${own?.price ?? item.price}" min="${item.min}" max="${item.max}" required></label></div>
    <button class="btn go block" type="submit" ${available ? "" : "disabled"}>${own ? "احفظ العرض" : "اعرض للبيع"}</button>
    </form><h3>عروضي الحالية</h3>${data.own.map((o, i) => `<div class="jm-card jm-my-offer"><span><b>${jmEsc(data.items[o.id].name)}</b><small>${ar(o.n)} وحدة · ${money(o.price)} ريال للوحدة</small></span><button class="btn" type="button" data-jm-cancel="${i}">إلغاء العرض</button></div>`).join("") || '<p class="hint">ما عندك عروض منشورة.</p>'}`;
}

export async function joufMarketSheet(page = JM.page) {
  if (!worldMode || visiting) return;
  if (JM.busy) { JM.queuedPage = page; return; }
  const changed = page !== JM.page;
  JM.page = page;
  if (changed && page !== "sell") JM.filter = page === "food" ? "food" : "arms";
  const gen = ++JM.generation;
  sheet(jmBody('<div class="jm-card">نحمّل السوق…</div>'), "jouf-market");
  jmBindTabs();
  await warSyncNow();
  const data = await warApi("trade", { act: "view", item: JM.filter });
  if (sheetFor !== "jouf-market" || gen !== JM.generation) return;
  sheet(jmBody(data.error ? `<p class="need">${jmEsc(data.error)}</p><button class="btn block" type="button" id="jmRetry">حاول مرة ثانية</button>`
    : `<p class="jm-balance">رصيدك المتاح <b>${money(data.money)} ريال</b></p>${page === "sell" ? jmSales(data) : jmShop(data)}`), "jouf-market");
  const sb = $("sheetBody");
  jmBindTabs();
  $("jmRetry")?.addEventListener("click", () => joufMarketSheet());
  $("jmFactory")?.addEventListener("click", () => marketSheet());
  $("jmFilter")?.addEventListener("change", e => { JM.filter = e.target.value; joufMarketSheet(); });
  $("jmItem")?.addEventListener("change", e => { JM.item = e.target.value; joufMarketSheet(); });

  const send = async (request, submit, success) => {
    if (JM.busy) return;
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
        toast(success, "goal");
        if (request.act === "buy") await warPoll(true);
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
  sb.querySelectorAll("[data-jm-buy]").forEach(form => {
    const offer = data.list[Number(form.dataset.jmBuy)], q = form.elements.quantity;
    q.addEventListener("input", () => { form.querySelector("button span").textContent = money(offer.price * (Number(q.value) || 1)); });
    form.addEventListener("submit", e => {
      e.preventDefault();
      send({ act: "buy", from: offer.plot, item: offer.id, rev: offer.rev, price: offer.price, n: q.valueAsNumber }, e.submitter, "وصل طلبك للمخزون");
    });
  });
  $("jmSell")?.addEventListener("submit", e => {
    e.preventDefault();
    const old = data.own.find(o => o.id === JM.item);
    send({ act: "list", item: JM.item, rev: old?.rev ?? null, n: e.currentTarget.elements.quantity.valueAsNumber, price: e.currentTarget.elements.price.valueAsNumber }, e.submitter, "انحفظ عرضك في سوق الجوف");
  });
  sb.querySelectorAll("[data-jm-cancel]").forEach(b => b.addEventListener("click", () => {
    const offer = data.own[Number(b.dataset.jmCancel)];
    send({ act: "cancel", item: offer.id, rev: offer.rev }, b, "رجعت الكمية الباقية لمخزونك");
  }));
}
