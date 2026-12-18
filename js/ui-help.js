// Context help reads the same definitions and prices as the cards. It never changes the town or the active tool.
import { $, A, S, ar, fine, money, visiting, worldMode } from "./main.js";
import { B, BIZ_LEVELS, CHAINS, CATS, ERAS, FILL_COST, HOURS, LOANS, MAT, MIL, TECH, VAULT, bizLevel, greaterCityUpgrade } from "./data.js";
import { BOUNTY, FACTORY, JOUF, MINE, RESEARCH, SOV, allyIntcDay, sovCost, tradeBonusOf } from "./jouf.js";
import { FORT_UP, SURRENDER_AT, WAR, WEAPONS, WEAPON_IDS, flightMs, hitDamage, reloadText, shieldPrice, weaponFee, weaponPrice } from "./war.js";
import { housePrice, levelName, loanPer, moneyCap, priceOf, upgradePrice, baseBuildingIncome } from "./sim.js";
import { WARX } from "./ui-war.js";
import { FOOD, FOOD_FARMS, FOOD_STORE, foodPlace } from "./jouf-market.js";
import { AIRBASE_PRICE, PLANES, PLANE_IDS } from "./war.js";
import { NAVY, NAVY_SHOT, PORT_BUILD, PORT_LEVELS, PORT_PROTECT, PORT_RAID } from "./port.js";
import { me } from "./ui-online.js";
import { sfx } from "./sound.js";

const helpEsc = (value) => String(value).replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
const helpCash = (n, d = 0) => `${fine(n)} ريال${d ? ` + ${ar(d)} دينار` : ""}`;
const helpTime = (n) => n >= HOURS && n % HOURS === 0 ? `${ar(n / HOURS)} يوم باللعبة` : `${ar(n)} ساعة باللعبة`;
const helpPct = (n) => `${ar(Math.round(n * 1000) / 10)}٪`;
const helpHome = () => visiting?.home ?? S;
const helpStats = (rows) => rows.length ? `<dl class="ch-stats">${rows.map(([label, value]) => `<div><dt>${helpEsc(label)}</dt><dd>${helpEsc(value)}</dd></div>`).join("")}</dl>` : "";
const helpLevels = (items) => items.length > 1 ? `<details class="ch-levels"><summary>المستويات وش يفرق بينها؟</summary><ol>${items.map(([name, info]) => `<li><b>${helpEsc(name)}</b><span>${helpEsc(info)}</span></li>`).join("")}</ol></details>` : "";
const helpView = (title, summary, rows = [], note = "", extra = "") => ({ title, summary, rows, note, extra });

export function helpButton(type, id, title, { lvl, lock, price, dinar, plot } = {}) {
  const data = { lvl, lock, price, dinar, plot };
  const attrs = Object.entries(data).map(([key, value]) => value === undefined || value === "" ? "" : ` data-${key}="${helpEsc(value)}"`).join("");
  return `<button class="ch-trigger" data-help="${type}:${helpEsc(id)}"${attrs} type="button" aria-label="شرح ${helpEsc(title)}" aria-haspopup="dialog"><span aria-hidden="true">!</span></button>`;
}
export function helpCard(html, type, id, title, data) {
  return `<div class="ch-card">${html}${helpButton(type, id, title, data)}</div>`;
}
export const helpHeading = (title, id, label = title) => `<div class="ch-heading"><h2>${title}</h2>${helpButton("topic", id, label)}</div>`;

function helpTool(id) {
  if (id === "fill") return helpView("ردم الوادي", "حوّل مربع وادي إلى أرض عادية. السيل ما يمر عليه بعد الردم، وتروح خصوبته.", [["تكلفة المربع", helpCash(FILL_COST)]]);
  if (id === "roadup") return helpView("تطوير الطرق", "اضغط على طريق موجود عشان تطوّره. الطريق المطوّر يشيل سيارات أكثر، ويفيد الأماكن اللي تزحم وقت الدوام.", [["ترابي", `${ar(B.road.cap)} سعة أساسية`], ["مسفلت", `${ar(B.asphalt.cap)} سعة أساسية`], ["شارع رئيسي", `${ar(B.avenue.cap)} سعة أساسية`]], "التقاطعات والزحمة والبحوث تأثر على السعة خلال اللعب.");
  const cat = CATS.find((c) => c.id === id)?.name ?? "البناء";
  if (id === "home") return helpView("تطوير البيوت", "طوّر البيت الموجود عشان يسكن فيه عدد أكبر. اضغط على البيت وتشوف وش ناقصه قبل التطوير.", [],
    "إذا فتحت مستوى من قبل، تلقى بطاقة تبنيه مباشرة متى ما كانت ظاهرة في السكن.",
    helpLevels(B.house.levels.map((l, i) => [l.name, `${ar(l.cap)} ساكن قبل أثر بحث الخرسانة${i ? ` · تطويره ${helpCash(l.cost)} قبل المواد` : ""}`])));
  return helpView(`تطوير ${cat}`, "اختَر مبنى من نفس القسم عشان تشوف تطويره الجاي. التطوير يرفع فائدته وقد يرفع مصاريفه.", [],
    "السعر والمواد والمتطلبات تظهر في تفاصيل المبنى. إذا ناقصك مواد، تشوف تكلفة شرائها قبل ما تعتمد التطوير.");
}

function helpBuildingStats(id, lvl, rows) {
  const level = MIL[id]?.[lvl];
  if (!level) return;
  if (level.ops) rows.push(["عمليات بالجو مع بعض", ar(level.ops)], ["دفعة لدقة الاعتراض", helpPct(level.guard)]);
  if (level.reload) rows.push(["وقت التجهيز بعد الإطلاق", reloadText(level.reload)]);
  if (level.cap) rows.push(["السعة الأساسية", ar(level.cap)]);
  if (level.salvo) rows.push(["مسيّرات بالعملية", ar(level.salvo)]);
  if (level.detect) rows.push(["معامل دقة الدفاع", `×${ar(level.detect)}`]);
  if (level.vsDrone) rows.push(["تصدي أساسي للمسيّرات", helpPct(level.vsDrone)], ["تصدي أساسي للصواريخ", helpPct(level.vsMissile)]);
  if (level.vsHeavy) rows.push(["تصدي أساسي للمدمّرة", helpPct(level.vsHeavy)]);
  if (level.intc) rows.push(["سعة الاعتراضيات", ar(level.intc)]);
  if (level.store) rows.push(["زيادة سعة التخزين", helpPct(level.store - 1)]);
}

function helpBuilding(id, data) {
  const d = B[id], h = S;
  if (!d) return null;
  const tile = data.plot == null ? null : h.tiles[Number(data.plot)]?.b;
  const built = tile?.id === id, lvl = built ? tile.lvl || 0 : Number(data.lvl) || 0;
  const b = { id, lvl }, up = bizLevel(b), sov = SOV[id];
  const rows = [], notes = [], title = id === "house" || built || lvl ? levelName(b) : d.name;
  const helpCost = sov && sovCost(id, lvl);
  if (!built) rows.push(["تكلفة البناء", helpCost ? helpCash(helpCost.money, helpCost.dinar) : helpCash(lvl && id === "house" ? housePrice(h, lvl).total : priceOf(h, id))]);
  if (!built && id === "house" && lvl) rows.push(["الجاهزية", "جاهز على طول"]);
  else if (d.buildHours && !built) rows.push(["مدة البناء", helpTime(d.buildHours)]);
  if (d.income) rows.push(["دخل أساسي بالساعة", helpCash(baseBuildingIncome(S, d, up.income))]);
  if (d.upkeep) rows.push(["تشغيل أساسي بالساعة", helpCash(d.upkeep * up.upkeep)]);
  if (d.jobs) rows.push(["وظائف", ar(Math.round(d.jobs * up.jobs))]);
  const farm = FOOD_FARMS.get(id);
  if (worldMode && farm && (!FOOD[farm.id].region || FOOD[farm.id].region === foodPlace(h.world?.plot))) {
    rows.push(["إنتاج الأكل باليوم", money(Math.round(farm.rate * up.income) * HOURS) + " · " + FOOD[farm.id].name]);
    notes.push("الإنتاج يروح لمخزون السكان. تقدر تبيع الفائض في سوق الجوف.");
  } else if (worldMode && farm) notes.push("صنف السوق المحلي ينتج قرب " + FOOD[farm.id].region + ".");
  if (id === "house") {
    const { cap, needs } = d.levels[lvl];
    rows.push(["السعة", `${ar(Math.round(cap * (h.tech?.concrete ? 1.25 : 1)))} ساكن`]);
    if (!built && lvl) rows.push(["مواد البناء ضمن السعر", ar(housePrice(h, lvl).mats)]);
    const req = ["طريق جنب البيت", "ماء يوصله", ...(needs?.power ? ["كهرباء"] : []), ...(needs?.happy ? [`رضا ${ar(needs.happy)}٪`] : []), ...(needs?.services ? [`${ar(needs.services)} أنواع خدمات قريبة`] : [])];
    notes.push(needs ? `متطلبات ترقية البيت لهالمستوى ${req.join("، ")}.` : "عشان يجيك سكان، خل الخيمة جنب طريق والماء يوصل لها.");
  }
  if (d.water > 0) rows.push(["إنتاج الماء الأساسي", `${ar(Math.round(d.water * (up.capacity || 1)))} وحدة`]);
  if (d.power > 0) rows.push(["إنتاج الكهرباء الأساسي", `${ar(Math.round(d.power * (up.capacity || 1)))} وحدة`]);
  if (d.water < 0) rows.push(["استهلاك الماء", `${ar(-d.water)} وحدة`]);
  if (d.power < 0) rows.push(["استهلاك الكهرباء", `${ar(-d.power)} وحدة`]);
  if (d.reach) rows.push(["مدى الشبكة", `${ar(d.reach)} مربعات`]);
  if (d.radius && (d.happy || d.pollute)) rows.push(["مدى التأثير حوله", `${ar(d.radius + (up.radius || 0))} مربعات`]);
  if (d.happy) rows.push(["أثر الرضا الأساسي", `+${ar(Math.round(d.happy * (up.happy || 1) * 10) / 10)} نقطة`]);
  if (d.pollute) rows.push(["أثر الإزعاج أو التلوّث", `${ar(d.pollute)} نقطة`]);
  if (d.cap && d.cat === "road") rows.push(["سعة الطريق الأساسية", ar(Math.round(d.cap * (up.capacity || 1)))]);
  if (d.span) rows.push(["مساحة المبنى", `${ar(d.span)} × ${ar(d.span)} مربعات`]);
  if (d.unique || d.max) rows.push(["حد البناء", ar(d.unique ? 1 : d.max)]);
  if (d.era) rows.push(["يفتح في", ERAS[d.era].name]);
  if (d.tech) rows.push(["البحث المطلوب", TECH[d.tech].name]);
  if (d.worldOnly && !sov) rows.push(["متاح في", "عالم الجوف"]);
  if (id === "vault") {
    rows.push(["سعة تضاف للبلدية", helpCash(VAULT[lvl].cap)], ["سعة مدينتك الحين", helpCash(moneyCap(h))]);
    notes.push("إذا امتلأت الخزنة، الدخل الدوري ما يزيد الرصيد. دفعات مثل الهدايا والمكافآت تقدر تتجاوز السعة.");
  }
  const chain = CHAINS.find((c) => c.to === id && id !== "livestock");
  if (chain) rows.push(["الإمداد للتشغيل الكامل", `${ar(chain.need)} من «${B[chain.from].name}» بطريق`]);
  if (id === "quarry" || id === "blockfactory") rows.push(["إنتاج مواد البناء الأساسي", `${ar(id === "quarry" ? MAT.quarry : MAT.block)} بالساعة`]);
  if (sov) {
    rows.push(["متاح للدول", "من قائمة البناء · الدولة"]);
    if (sov.vault) rows.push(["زيادة سعة الخزنة", helpCash(sov.vault[lvl])], ["تخفيف الرسوم والمصاريف", helpPct(sov.fees[lvl])]);
    if (sov.slots) rows.push(["مبانٍ عسكرية إضافية", ar(sov.slots[lvl])], ["زيادة حد الذخائر", ar(sov.arms[lvl])], ["خفض وقت التجهيز", helpPct(sov.reload[lvl])]);
    if (sov.police) rows.push(["خفض مصاريف الشرطة", helpPct(sov.police[lvl])]);
    if (sov.jam) rows.push(["تخفيف الزحمة", helpPct(sov.jam[lvl])]);
    if (sov.shop) rows.push(["زيادة دخل التجارة", helpPct(sov.shop[lvl])]);
    if (sov.detect) rows.push(["زيادة فرصة التصدي الأساسية", helpPct(sov.detect[lvl])], ["زيادة وقت الإنذار", helpPct(sov.warn[lvl])]);
    if (id === "foreignmin") rows.push(["اعتراضيات دعم للحليف باليوم", ar(allyIntcDay(lvl + 1))], ["فائدة خط التجارة", helpPct(tradeBonusOf(lvl + 1))]);
    if (id === "dinarmine") rows.push(["وقت إنتاج الدينار الأساسي", `${ar(MINE[lvl].hours)} ساعة حقيقية`], ["سعة مخزن المنجم", `${ar(MINE[lvl].store)} دينار`]);
    if (id === "missilefac") rows.push(["سعة مخزن البيع", ar(FACTORY.store[lvl])], ["اللي يفتحه", FACTORY.makes[lvl].map(w => WEAPONS[w].name).join("، ")]);
  }
  helpBuildingStats(id, lvl, rows);
  if (MIL[id]) notes.push("السعة والتصدي الفعليين يتغيّرون حسب حالة المباني والرادار والذخيرة. شوف أرقام مدينتك في الدفاع.");
  if (d.income) notes.push("الدخل الفعلي يتغيّر حسب طلب السوق وحالة المبنى والخدمات اللي توصله.");
  if (data.lock) notes.push(data.lock);
  const levels = id === "house" ? d.levels.map(l => [l.name, `${ar(Math.round(l.cap * (h.tech?.concrete ? 1.25 : 1)))} ساكن`]) :
    id === "vault" ? VAULT.map(l => [l.name, `${helpCash(l.cap)} سعة إضافية${l.up ? ` · تطوير ${helpCash(l.up)}` : ""}`]) :
    MIL[id] ? MIL[id].map((l, i) => {
      const values = [["المرحلة", ERAS[l.era].name]];
      const price = i ? upgradePrice(h, { id, lvl: i - 1 }) : null;
      if (price) values.push(["التطوير", helpCash(price.total ?? price.money)]);
      helpBuildingStats(id, i, values);
      return [l.name, values.map(([label, value]) => `${label} ${value}`).join(" · ")];
    }) :
    (sov?.levels ?? BIZ_LEVELS[id] ?? []).map((name, i) => {
      const p = sov ? sovCost(id, i) : i > 0 ? upgradePrice(h, {id, lvl:i-1}) : null;
      return [name, p ? `التكلفة ${helpCash(p.total ?? p.money, p.dinar)}` : "المستوى الأول"];
    });
  const extra = greaterCityUpgrade(b);
  if (extra) notes.push(`في الحاضرة الكبرى يفتح تطوير «${extra.name}».`);
  return helpView(title, sov?.text || d.text, rows, notes.join(" "), helpLevels(levels));
}

function helpWeapon(id, data) {
  const h = helpHome(), w = WEAPONS[id];
  const have = WARX.st?.arsenal?.[id];
  const rows = [];
  if (id === "intc") {
    rows.push(["سعر الاعتراضية", helpCash(WAR.interceptor.price)]);
    if (have != null) rows.push(["في ترسانتك", ar(have)], ["سعة مدينتك", ar(WARX.st.caps?.intc || 0)]);
    return helpView(WAR.interceptor.name, "ذخيرة للدفاع الجوي. البطارية أو الحصن يستهلك منها عند محاولة الاعتراض، وتحتاج تعبّيها إذا خلصت.", rows, ["كل محاولة عادية تستهلك واحدة. بعض الصواريخ المدمّرة تحتاج أكثر.", data.lock].filter(Boolean).join(" "));
  }
  if (!w) return null;
  const price = data.price == null ? null : Number(data.price);
  rows.push(["القوة الأساسية باللعبة", ar(w.power)], ["نطاق الضرر من نقطة الضربة", `${ar(w.blast)} مربع`]);
  if (!w.heavy) rows.push(["الضرر الأساسي عند الإصابة", `${ar(hitDamage(id, 0))}–${ar(hitDamage(id, 1))}`]);
  else rows.push(["أثر الإصابة", "ركام للمباني اللي يوصلها الضرر"]);
  rows.push([price == null ? "السعر الأساسي" : "سعر العرض للصاروخ", helpCash(price ?? weaponPrice(id, h.era), price == null ? w.dinar : Number(data.dinar) || 0)],
    ["رسوم الإطلاق لكل قطعة", helpCash(weaponFee(id, h.era))], ["المنصة أو القاعدة المطلوبة", MIL[w.needs[0]][w.needs[1]].name]);
  if (w.minEra) rows.push(["المرحلة المطلوبة", ERAS[w.minEra].name]);
  if (have != null) rows.push(["في ترسانتك", ar(have)]);
  if (w.speed && w.speed !== 1) rows.push(["مدة الرحلة مقابل العادي", helpPct(w.speed)]);
  const from = me()?.plot, to = Number(data.plot);
  if (from != null && data.plot != null && Number.isInteger(to)) rows.push(["وقت الوصول لهذا الهدف", `${ar(Math.round(flightMs(from, to, id) / 1000))} ثانية`]);
  if (w.heavy) rows.push(["اعتراضيات تستهلكها المحاولة", ar(w.intc || WAR.heavyIntc)]);
  if (w.stopMax) rows.push(["أعلى احتمال تصدٍّ باللعبة", helpPct(w.stopMax)]);
  const notes = [w.heavy ? "المساجد محمية. من المباني المتأثرة، اللي تحت الإصلاح محمية لين يخلص." : "القوة رقم للمقارنة. الضرر الفعلي يتأثر بالتصدي وبُعد المبنى عن نقطة الضربة وحدود الضرر في اللعبة."];
  if (w.state) notes.push(w.noSell ? "خاص بالدولة اللي تنتجه." : "يتوفر من المصنع للدول اللي فتحته، أو من عروض السوق بأسعارها.");
  if (data.lock) notes.push(data.lock);
  const summary = id === "missile2" ? "صاروخ قوي يصعب اعتراضه. يحتاج مجمّع صواريخ جاهز." : id === "storm" ? "صاروخ مدمّر يخلي المباني اللي يوصلها ركام. منظومة الحصن تقدر تحاول تصدّه." : w.text;
  return helpView(w.name, summary, rows, notes.join(" "));
}

function helpTopic(id, data) {
  const h = helpHome(), st = WARX.st, ars = st?.arsenal;
  const topics = {
    trade: () => helpView("سوق الجوف", "هنا تشتري احتياج أهلك أو تعرض الفائض من مخزونك. حدد سعر الوحدة ضمن النطاق اللي يظهر لك، وفلوس البيع تدخل في ميزانيتك.", [], "الكمية المعروضة تنحجز للبيع. إذا ألغيت عرضك، ترجع لك الكمية المتبقية. الأكل ينصرف تلقائيًا للسكان."),
    budget: () => helpView("قراءة الميزانية", "الرصيد هو اللي تملكه الآن. تقدير الساعة الجاية يبين اللي يدخل واللي يطلع. الصافي هو الفرق بينهم.",
      [["رصيدك", helpCash(S.money)], ["دخول تقديري", helpCash(A.income + A.farmIncome + A.tax)], ["صرف تقديري", helpCash(A.upkeep)], ["سعة الخزنة", worldMode ? helpCash(moneyCap(S)) : "حسب اللعب"]], "«آخر الحركات» تسجّل سبب كل مبلغ ينخصم أو يدخل. الدخل المعتاد يتوقف إذا امتلأت الخزنة."),
    pop: () => helpView("السكان والسعة", "السكان عدد اللي ساكنين عندك. السعة كم يقدر يسكن في البيوت المتوفرة. السكن يحتاج طريق وماء عشان تجي الناس.", [["السكان", ar(S.pop)], ["سعة السكن", ar(A.cap)]]),
    happy: () => helpView("رضا الأهالي", "الرضا يتغيّر شوي شوي. الماء والوظائف والخدمات ترفعه. الزحمة والتلوث والضرائب ممكن تنزّله.", [["رضاك الحين", `${ar(Math.round(S.happy))}٪`], ["الرضا المتوقع", `${ar(Math.round(A.happyTarget))}٪`]]),
    util: () => helpView("الماء والكهرباء", "الشريط يقيس تغطية احتياج المدينة. حتى لو إنتاجك يكفي، المبنى اللي خارج مدى الشبكة ما يستفيد.", [], "افتح عرض الشبكة وشوف الأحمر. قرّب البئر أو وصّل الكهرباء بعمود مرتبط بالشبكة."),
    when: () => helpView("وقت المدينة", "يوم اللعبة فيه ساعات للنهار والليل. المواسم تأثر على المطر والمزارع ومصاريف البلدية."),
    council: () => helpView("المجلس والبحوث", "اختَر بحث عشان يفتح مبنى أو يحسّن شغل المدينة. السعر يُدفع يوم تبدأ، والبحث يكمل بعد عدد الساعات المعروض."),
    bank: () => helpView("القروض", "تاخذ مبلغ الآن وتسدده على أقساط. انخفاض الرصيد ما يوقف القسط. إذا سددت بدري، تدفع المتبقي من أصل الدين."),
    tax: () => helpView("الضريبة", "ترفع دخل البلدية من السكان حسب النسبة اللي تختارها. رفعها زيادة ينقص رضا الأهالي.", [["النسبة الحين", `${ar(S.tax)}٪`], ["دخل الضريبة التقديري", `${helpCash(A.tax)} بالساعة`]]),
    repair: () => helpView("صيانة المباني", "ترجع حالة المباني اللي تآكلت أو تضررت من الجو. زر «صلّح الكل» يدفع المبلغ الظاهر للصيانة دفعة وحدة.", [["كلفة الصيانة الحالية", helpCash(A.repairBill || 0)]], "إصلاح أضرار الحرب له وقت وسعر مستقل في غرفة العمليات."),
    rubble: () => helpView("إزالة الركام", "بعد إزالة الركام تقدر تبني على الأرض من جديد. تكلفة الإزالة تتغيّر حسب نوع المبنى ومستواه.", data.price == null || visiting ? [] : [["تكلفة الإزالة لهذا المبنى", helpCash(Number(data.price))]]),
    deputy: () => helpView("نائب العمدة", "يمشي أمور مدينتك أثناء غيابك. تحدد من أوامره وش يسوي. نائب الدفاع يقدر يصلّح ويعبّي الاعتراضيات ضمن ميزانيته."),
    defense: () => helpView("الدفاع الجوي", "البطارية تحاول تصد الهجمات العادية. الحصن يحاول مع الأنواع المدمّرة. لازم تكون عندك اعتراضيات ومباني شغّالة.",
      ars ? [["الاعتراضيات عندك", ar(ars.intc)], ["السعة الحالية", ar(st.caps?.intc || 0)], ["احتمال صد طويق عندك", helpPct(st.intercept?.missile || 0)], ["احتمال صد شاهين عندك", helpPct(st.intercept?.drone || 0)]] : [], "الاحتمال يتغيّر مع نوع الهجوم وحالة البطارية والرادار."),
    shield: () => helpView("درع الحماية", "يرفع حماية على مدينتك وينهي حروبها الحالية بدون جائزة حرب. مدته على الوقت الحقيقي.",
      [["سعره لمدينتك", helpCash(st?.shieldBuy?.price ?? shieldPrice(h.era))], ["مدته", `${ar(WAR.T.shieldLast / 86400000)} أيام حقيقية`], ["ينفتح الشراء مرة ثانية", `بعد ${ar((WAR.T.shieldEvery - WAR.T.shieldLast) / 86400000)} أيام من نهايته`]]),
    warroom: () => helpView("غرفة العمليات", "منها تدير الحروب وتتأكد من ترسانتك ودفاعك. تبويب الجوف للعلاقات، والسجل للنتائج والمباني المتضررة.",
      [["الحد المتزامن للحروب", ar(WAR.maxWars)], ["مدة الحرب", `${ar(WAR.T.war / 3600000)} ساعة حقيقية`], ["الاستسلام متاح عند ضرر", helpPct(SURRENDER_AT)]], "الضرر المعروض للحرب يختلف عن حالة مبنى واحد. تقدر تراجع خصمك ونتيجة كل عملية بالسجل."),
    arsenal: () => helpView("دليل الأسلحة", "اضغط على اسم أي سلاح عشان تشوف قوته ونطاقه وتكلفة شرائه وإطلاقه. البطاقة موجودة حتى لو ما تملكه.",
      [], "", `<div class="ch-index">${["intc", ...WEAPON_IDS.filter((w) => !WEAPONS[w].navy)].map(w => `<button type="button" data-help="weapon:${w}">${helpEsc(w === "intc" ? WAR.interceptor.name : WEAPONS[w].name)} <span>!</span></button>`).join("")}</div>`),
    targeting: () => helpView("اختيار السلاح والهدف", "اختَر السلاح أول ثم النقطة على الخريطة. الدائرة تبين نطاق الأثر داخل اللعبة. زر الإطلاق يعرض عدد الأسلحة والأهداف المحددة قبل الإرسال.", [], "النقطة على الخريطة مجرد اختيار. اضغط «!» على قطعة السلاح لشرحها."),
    alliance: () => helpView("التحالف", "تتعاون مع مدن ثانية بالتجارة أو الرادار أو دعم الذخيرة. تقدر تفزع لحليفك إذا تعرض لهجوم.",
      [["دعم اعتراضيات باليوم", ar(JOUF.allyIntcDay)], ["زيادة التجارة الأساسية", helpPct(JOUF.tradeBonus)]]),
    bounty: () => helpView("صيد الرؤوس", "مكافأة بالدنانير على مدينة. إذا فاز عليها لاعب مؤهل بالحرب، يحسم الجوف لمن تروح المكافأة.",
      [["الحد لكل إضافة", `${ar(BOUNTY.min)}–${ar(BOUNTY.max)} دينار`], ["مدة المكافأة", `${ar(BOUNTY.ms / 86400000)} أيام حقيقية`]], "إذا انتهت المدة والحرب مستمرة، تبقى المكافأة محفوظة بانتظار النتيجة."),
    state: () => helpView("السيادة", "الدولة تفتح علمًا ومباني سيادية وبحوثًا خاصة. دينار الجوف عملة ثانية تستخدمها في الدولة والتحالف والتجارة العسكرية."),
    "state-council": () => helpView("مجلس دول الجوف", "الدول تقدر تصوّت على القرارات المطروحة وتشارك بانتخابات رئاسة المجلس. افتح القرار عشان تشوف أثره والوقت اللي باقي عليه."),
    dinar: () => helpView("دينار الجوف", "عملة تستخدمها للمباني السيادية وصواريخ الدول والتحالفات. الرصيد ينسجّل بالسيرفر وتلقاه في سجل الدنانير.",
      [["بطل دورة الأوسمة", `${ar(JOUF.medalDinar)} دينار`], ["الفوز بحرب مؤهلة", `${ar(JOUF.winDinar)} دينار`]]),
    world: () => helpView("خريطة الجوف", "اضغط مدينة لزيارة مدينتها أو تشوف علاقتك معها. الأراضي الفاضية للتأسيس أو النقل إذا الشروط تسمح. كبّر الخريطة لتوضح لك الأراضي."),
    news: () => helpView("النشرة", "«مدينتي» لأخبار الأهالي وطلباتهم. «الجوف» لأخبار العالم. «السجلات» فيها التصنيفات والأوسمة والمطلوبون. «التحديثات» توضح وش تغيّر باللعبة."),
    goals: () => helpView("المهام والترقيات", "المهمة الحالية تقرّبك من ترقية المدينة وتبيّن الخطوة المطلوبة. مشاريع الحاضرة الكبرى لها شروطها الخاصة."),
    arrange: () => helpView("ترتيب المدينة", "تقدر تنقل المباني السليمة للمخزن وتعيد وضعها. التراجع يرجع آخر حركة، وحفظ الترتيب يثبّت مواقع المباني."),
    airbase: () => helpView("المطار العسكري", "تبنيه من «البناء ← الدفاع والعسكرية» بعد «مركز القيادة العسكرية» (من مرحلة «محافظة»)، وتدفع رسومه مرة وحدة. بعدها تشتري طيارات، كل نوع مرة وحدة، وتطلّعها بغارات من «القيادة ← الطيران» على مدينة أنت بحرب معها. الطيارة ما تنباع، وترتاح بعد كل غارة.",
      [["البناء", helpCash(AIRBASE_PRICE.money, AIRBASE_PRICE.dinar)], ...PLANE_IDS.map((id) => [PLANES[id].name.replace(/[\u2068\u2069]/g, ""), `${helpCash(PLANES[id].money, PLANES[id].dinar)} + ${ar(PLANES[id].pearl)} لولو · ترتاح ${ar(PLANES[id].rest)} ساعات`])],
      "اللولو يجيك من «سفينة صيد عملاقة» بالميناء. إذا تضرر المطار كثير (٨٥٪ أو أكثر) ما تطلع منه طيارة لين تصلّحه.",
      `<details class="ch-levels"><summary>وش تسوي كل طيارة؟</summary><ol>${PLANE_IDS.map((id) => `<li><b>${helpEsc(PLANES[id].name)}</b><span>${helpEsc(PLANES[id].text)}</span></li>`).join("")}</ol></details>`),
    port: () => helpView("الميناء", "ميناء صيد على بحر مدينتك، ينفتح من «محافظة». سفنك تطلع تصيد وأنت برا، وترجع تفرّغ صيدها بمخزن السمك. تبيع السمك أو تنقله لمخزن أكل مدينتك، وتطوّر الميناء والسفن بالسمك نفسه.",
      [["بناء الميناء", `${helpCash(PORT_BUILD.money)} · ${ar(PORT_BUILD.mins)} دقيقة`], ["السفن", `لين ${ar(Math.max(...PORT_LEVELS.map((l) => l.ships)))} سفن`], ["مخزن السمك", PORT_LEVELS.map((l) => ar(l.wh)).join(" ← ")], ["الحماية", `${ar(PORT_PROTECT.hours)} ساعات بلا سرقة، مرة كل ${ar(PORT_PROTECT.everyHours)} ساعة`]],
      `السرقة: تقدر تسرق لين ${ar(PORT_RAID.take * 100)}٪ من صيد سفينة لاعب ثاني بالبحر، والسرقة تاخذ ${ar(PORT_RAID.mins)} دقايق. وإذا كشفك ترجع سفينتك فاضية، ويحق له يرد عليك. السفينة المليانة اللي تتأخر بالبحر يخرب صيدها شوي شوي.`),
    navyport: () => helpView("الميناء الحربي", "ينفتح بـ«الحاضرة الكبرى». تبنيه من الميناء ← «الحربي»، وبعده تبني «البارجة» و«الغواصة». الإطلاق كله من «القيادة ← البحرية» على مدينة أنت بحرب معها: تضرب مدينته أو ميناءه أو سفن صيده بالبحر.",
      [["الميناء الحربي", `${helpCash(NAVY.base.money)} + ${ar(NAVY.base.pearl)} لولو`], ["البارجة ← «توماهوك»", `${helpCash(NAVY.bs.money)} + ${ar(NAVY.bs.pearl)} لولو · الطلقة ${helpCash(NAVY_SHOT.toma.money)} + نص لولوة`], ["الغواصة ← «الكاسر»", `${helpCash(NAVY.sub.money)} + ${ar(NAVY.sub.pearl)} لولو · الطلقة ${helpCash(NAVY_SHOT.kasir.money)} + لولوة`]],
      "«توماهوك» يطير فوق السطوح ويضرب هدف واحد بدقة. «الكاسر» أقوى: يغطي منطقة، الوسط يطيح والباقي يتضرر. البارجة تتعبّى بين طلقة وطلقة وتطويرها يقوّي ضربتها ويقصّر وقت التعبئة؛ والغواصة تطلق مرة كل ٢٤ ساعة، وتطويرها يقوّي ضربتها بس."),
    foodstore: () => helpView("مخزن الأكل", "مخزن واحد لكل أكل مدينتك مع بعض: قمح وخضار ولحوم وأسماك وصنف منطقتك. إذا امتلى، اللي تنتجه مزارعك زيادة يروح، والشراء من السوق ونقل السمك من الميناء يوقف لين يصير فيه مكان.",
      [["بدون صوامع", money(FOOD_STORE.base)], ["كل «صوامع ومطحنة»", `+${money(FOOD_STORE.perLevel)}`], ["كل تطوير للصوامع", `+${money(FOOD_STORE.perLevel)} زيادة`], ["صوامع بالمستوى ٤", `+${money(FOOD_STORE.perLevel * 4)}`]],
      "تبني الصوامع من «زراعة وصناعة». الصوامع اللي تنبني أو المتعطلة من ضربة ما تحسب لين تشتغل. والأكل اللي عندك ما ينقص لو صار أكثر من المخزن، بس ما يزيد."),
    feed: () => helpView("سجل حروب الجوف", "كل اللي صار بحروب الجوف قدام الكل: مين أعلن حرب على مين، والضربات ونتايجها، والاستسلام والهدنات. تقدر تشوف إعادة الضربة من السجل.", [], "اللي يضرب بـ«B-52» اسمه ما يطلع: ينكتب «مهاجم مجهول»."),
    rank: () => helpView("الترتيب ومين يحارب مين", "ترتيب مدن الجوف، وجدول يوضح مين يقدر يعلن الحرب على مين. القرى محمية من الحروب، وإذا الفرق بين مدينتين مرحلتين أو أكثر ما تقدر وحدة تبدأ حرب على الثانية. الحاضرة الكبرى تنحسب حاضرة.", [], "المدينة النايمة (صاحبها غايب من زمان) محمية، وكذلك اللي عليها درع حماية."),
    settings: () => helpView("الإعدادات", "منها تتحكم بالصوت والجودة والتنبيهات. حساب قوقل يربط مدينتك عشان ترجع لها من جهاز ثاني.")
  };
  return topics[id]?.();
}

function helpContent(type, id, data) {
  if (type === "build") return helpBuilding(id, data);
  if (type === "tool") return helpTool(id);
  if (type === "weapon") return helpWeapon(id, data);
  if (type === "topic") return helpTopic(id, data);
  if (type === "research" && TECH[id]) {
    const t = TECH[id];
    return helpView(t.name, t.text, [["السعر", helpCash(t.cost)], ["المدة", helpTime(t.days)], ["يفتح في", ERAS[t.era].name]], S.tech?.[id] ? "البحث مكتمل في مدينتك." : "بعد اكتماله تشتغل فائدته تلقائيًا.");
  }
  if (type === "state-research") {
    const r = RESEARCH.find((item) => item.id === id);
    return r && helpView(r.name, r.text, [["السعر", helpCash(r.money, r.dinar)]], "تحتاج مركز أبحاث الدولة.");
  }
  if (type === "fort" && FORT_UP[id]) {
    const f = FORT_UP[id];
    return helpView(f.name, f.text, [["سعر التطوير", helpCash(f.money, f.dinar)]]);
  }
  if (type === "loan") {
    const l = LOANS.find((p) => p.id === id);
    return l && helpView(l.name, "تستلم المبلغ مرة وحدة، ويبدأ خصم القسط كل ساعة داخل اللعبة.",
      [["المبلغ اللي تستلمه", helpCash(l.amount)], ["الفايدة", helpPct(l.rate)], ["القسط بالساعة", helpCash(loanPer(l))], ["المدة", `${ar(l.days)} يوم باللعبة`], ["إجمالي الأقساط", helpCash(loanPer(l) * l.days * HOURS)]], data.lock || "");
  }
  return null;
}

export function bindCardHelp() {
  document.addEventListener("click", (event) => {
    const btn = event.target.closest?.("[data-help]");
    if (!btn) return;
    const [type, id] = btn.dataset.help.split(":");
    const info = helpContent(type, id, btn.dataset);
    if (!info) return;
    event.preventDefault();
    event.stopPropagation(); // help works even while looking at another town
    sfx.tap();
    let dialog = $("cardHelp");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "cardHelp";
      dialog.setAttribute("aria-labelledby", "chTitle");
      dialog.setAttribute("aria-modal", "true");
      dialog.addEventListener("click", (e) => {
        if (e.target !== dialog && !e.target.closest("[data-ch-close]")) return;
        if (dialog.close) dialog.close();
        else dialog.removeAttribute("open");
      });
      document.body.append(dialog);
    }
    const back = dialog.open && type === "weapon" ? `<button class="btn block" data-help="topic:arsenal" type="button">رجوع لدليل الأسلحة</button>` : "";
    dialog.innerHTML = `<div class="ch-body" dir="rtl"><div class="ch-head"><h2 id="chTitle">${helpEsc(info.title)}</h2><button class="ch-close" type="button" aria-label="إغلاق الشرح" data-ch-close>×</button></div>
      <p class="ch-summary">${helpEsc(info.summary)}</p>${helpStats(info.rows)}
      ${info.note ? `<p class="ch-note">${helpEsc(info.note)}</p>` : ""}${info.extra}${back}</div>`;
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    dialog.scrollTop = 0;
    dialog.querySelector("[data-ch-close]")?.focus({preventScroll:true});
  }, true);
}
