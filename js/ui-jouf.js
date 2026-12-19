import { helpButton, helpCard, helpHeading } from "./ui-help.js";
// The state update on the game's side (docs/STATE_PLAN.md): the «🪙 دينار الجوف» chip on the top bar, and one
// sheet with four tabs: الدينار والأوسمة · التحالف · الدولة · مجلس دول الجوف. Everything here asks the server
// (js/jouf-server.js); the game only shows what it answers.
import { $, S, ar, closeSheet, money, sheet, sheetFor, store, visiting, worldMode, worldDate } from "./main.js";
import { WARX, warApi, warPoll, warReq, warNow, fmtLeft, netFailSheet } from "./ui-war.js";
import { ROOM, warRoom } from "./ui-warroom.js";
import { me, api } from "./ui-online.js";
import { row, toast } from "./ui-build.js";
import { sfx } from "./sound.js";
import { B, ERAS, GREATER_CITY_STAGE, PLOTS } from "./data.js";
import { MEDALS, WEAPONS } from "./war.js";
import { medalSvg } from "./icons.js";
import { emblemSvg } from "./jouf.js";
import {
  DINAR, JOUF, allyFee, ALLY_COLORS, ALLY_BADGES, FLAG_COLORS, FLAG_PATTERNS, FLAG_EMBLEMS, RULER_TITLES, flagSvg, cleanFlag,
  SOV, SOV_IDS, sovCost, sovMax, MINE, RESEARCH, COUNCIL_DECISIONS, statePlotPrice, tradeBonusOf
} from "./jouf.js";

const jEsc = (t) => String(t ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
const jHome = () => (visiting ? visiting.home : S);
const jSt = () => WARX.st?.jouf || null;
const jDn = (n) => `${ar(n)} ${DINAR.icon}`;
const jCost = (c) => `${money(c.money)} ريال${c.dinar ? ` + ${jDn(c.dinar)}` : ""}`;
let JTAB = "dinar", JFLAG = null;

/** The chip on the top bar: the town's dinars (al-Jouf only). Tapping it opens the sheet. */
export function joufHud(j) {
  const el = $("statDinar");
  if (!el) return;
  el.hidden = !worldMode || !j;
  if (j) {
    $("sDinar").textContent = ar(j.dinar || 0);
    $("dinarDot").hidden = !(j.mine?.full || j.mine?.store);
    if ($("sovDot")) $("sovDot").hidden = !((j.offers?.in || []).length || (j.canVote && j.council?.open) || j.ally?.incoming?.length || j.ally?.wars?.some((w) => !w.joined));
  }
}
/** «👑 السيادة»: three cards (the state, the alliance, the council), each with its state of things and a dot when something waits. */
export async function sovHub() {
  if (!worldMode) return;
  if (!WARX.st) { sheet(`<h2>👑 السيادة</h2><p class="hint">نحمّل…</p>`, "jouf-hub"); await warPoll(true); }
  const j = jSt();
  if (!j) { netFailSheet("👑 السيادة", "jouf-hub", sovHub); return; }
  const h = jHome(), a = j.ally, c = j.council || {};
  const card = (tab, icon, title, line, dot, accent = "") => helpCard(`<button type="button" class="sov-card ${accent}" data-sov="${tab}"><span class="sov-ic">${icon}</span><span class="sov-txt"><b>${title}</b><small>${line}</small></span>${dot ? '<i class="sov-dot"></i>' : ""}<span class="sov-go">‹</span></button>`, "topic", tab === "ally" ? "alliance" : tab === "council" ? "state-council" : "state", title);
  const stateLine = j.state ? `${jEsc(j.state.title)} · ${ar(Object.values(SOV).filter((d, i) => h.tiles.some((t) => t.b?.id === SOV_IDS[i])).length)} من ${ar(SOV_IDS.length)} مبنى سيادي` : (h.era || 0) >= GREATER_CITY_STAGE ? "جاهز: أعلن مدينتك دولة" : `تفتح من «${ERAS[GREATER_CITY_STAGE].name}»`;
  const allyLine = a ? `${a.badge} «${jEsc(a.name)}» مع ${a.members.filter((m) => !m.me).map((m) => `«${jEsc(m.town)}»`).join(" و")}${a.wars.length ? ` · ⚔️ حليفك بحرب` : ""}` : (j.offers.in || []).length ? `🔔 ${ar(j.offers.in.length)} عرض تحالف ينتظرك` : "ما عندك تحالف: اعرضه من خريطة الجوف";
  const councilLine = `${c.open ? `🗳️ ${ar(c.open)} تصويت ينتظر صوتك` : "ما فيه تصويت ينتظرك"}${(c.effects || []).length ? ` · ${ar(c.effects.length)} قرار شغّال` : ""}`;
  sheet(`<h2>👑 السيادة</h2><p class="hint">${JOUF.allyOff ? "دولتك وصوتك بالجوف." : "دولتك، حلفك، وصوتك بالجوف."}</p>
    <div class="sov-cards">
      ${card("state", j.state ? flagSvg(j.state.flag, 44) : "👑", "الدولة", stateLine, !j.state && (h.era || 0) >= GREATER_CITY_STAGE, j.state ? "gold" : "")}
      ${JOUF.allyOff && !a ? "" : card("ally", a ? `<span class="sov-ally" style="--ally:${a.color}">${a.badge}</span>` : "🤝", "التحالف", allyLine, (j.offers.in || []).length || a?.wars.some((w) => !w.joined) || a?.incoming.length, a ? "ally" : "")}
      ${card("council", "🏛️", "مجلس دول الجوف", councilLine, !!c.open && j.canVote)}
    </div>
    ${helpCard(`<button type="button" class="sov-dinar" id="sovDinar">${DINAR.icon} رصيدك <b>${ar(j.dinar)}</b> ${DINAR.name} · الأوسمة والسجل</button>`, "topic", "dinar", DINAR.name)}`, "jouf-hub");
  $("sheetBody").querySelectorAll("[data-sov]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); joufSheet(b.dataset.sov); }));
  $("sovDinar").addEventListener("click", () => { sfx.tap(); joufSheet("dinar"); });
}
export function bindJoufHud() {
  $("sovBtn")?.addEventListener("click", () => { sfx.tap(); sovHub(); }); $("statDinar")?.addEventListener("click", () => { sfx.tap(); joufSheet("dinar"); }); }

async function jAct(action, body, ok) {
  const r = await warApi(action, { req: warReq(), ...body });
  if (r.error) { toast(r.error, "bad"); sfx.deny(); return null; }
  sfx.goal?.();
  if (ok) toast(ok, "goal");
  await warPoll(true);
  return r;
}
const jLeft = (at) => fmtLeft(at - warNow());
const jName = (f) => `${f.flag ? flagSvg(f.flag, 20) + " " : ""}«${jEsc(f.town)}»`;

/** «افزع لحليفك» (the owner, 30 Nov 2026): straight to the enemy's town in the war room, its card open to strike. */
function jFight(enemy) {
  sfx.tap();
  ROOM.sel = enemy; ROOM.focusSel = true; ROOM.form = "";
  warRoom("world");
}
export async function joufSheet(tab = JTAB) {
  JTAB = tab;
  if (!worldMode) return;
  if (!WARX.st) { sheet(`<h2>${DINAR.icon} عالم الجوف</h2><p class="hint">نحمّل…</p>`, "jouf"); await warPoll(true); }
  const j = jSt();
  if (!j) { netFailSheet(`${DINAR.icon} عالم الجوف`, "jouf", () => joufSheet(tab)); return; }
  let body = "";
  if (tab === "dinar") body = j_dinarTab(j);
  else if (tab === "ally") body = j_allyTab(j);
  else if (tab === "state") body = j_stateTab(j);
  else body = await j_councilTab(j);
  if (sheetFor && sheetFor !== "jouf" && JTAB !== tab) return;
  // the dinar opens alone (from the chip); the state, the alliance and the council open from «👑 السيادة», with a way back
  const head = tab === "dinar" ? helpHeading(`${DINAR.icon} ${DINAR.name}`, "dinar", DINAR.name) : `<div class="jf-head"><button type="button" class="jf-back" id="jfBack">→ السيادة</button><h2>${tab === "council" ? "🏛️ مجلس دول الجوف" : tab === "state" ? "👑 الدولة" : "🤝 التحالف"}</h2></div>`;
  sheet(`${head}${body}`, "jouf");
  $("jfBack")?.addEventListener("click", () => { sfx.tap(); sovHub(); });
  const sb = $("sheetBody");
  j_bindTab(tab, j, sb);
}

// ---------- the dinar and the medals ----------
function j_dinarTab(j) {
  const c = j.cycle;
  const race = MEDALS.map((m) => {
    const top = c.race[m.id] || [], champ = c.champs?.[m.id];
    return `<div class="jf-medal"><span class="medal">${medalSvg(m.id, 30)}</span><span><b>${m.name}</b><small>${m.text} (أقل شي ${ar(m.min)})</small>
      <small>${top.length ? top.map((t, i) => `${["🥇", "🥈", "🥉"][i]} «${jEsc(t.town)}» ${ar(t.n)}`).join(" · ") : "ما أحد بدأ للحين"}</small>
      ${champ ? `<small class="plus">البطل الحالي: «${jEsc(champ.town)}»${champ.plot === me()?.plot ? " · مدينتك 🎉" : ""}</small>` : ""}</span><b>${ar(c.mine?.[m.id] || 0)}</b></div>`;
  }).join("");
  return `<div class="jf-balance"><b>${ar(j.dinar)}</b><span>${DINAR.icon} ${DINAR.name}</span><small>عملة نادرة لعالم الجوف، والسيرفر يحفظها ويحسبها</small></div>
    ${j.mine ? j_mineCard(j.mine) : ""}
    <h3>🏅 دورة الأوسمة ${ar(c.id)} · تخلص بعد ${jLeft(c.end)}</h3>
    <p class="hint">كل ٣ أيام: بطل لكل وسام (الأعلى بفئته) ياخذ ${jDn(JOUF.medalDinar)}، وبعدها يتصفر العداد للكل. الرقم يمين كل وسام هو رقمك بهالدورة.</p>
    <div class="rows">${race}</div>
    <h3>من وين يجي الدينار؟</h3>
    <div class="rows">${row("🏆 النصر بحرب ضرر خصمك فيها فوق ١٥٪", jDn(JOUF.winDinar))}${row("🤝 فزعتك لحليف وانتصر", jDn(JOUF.fazaaDinar))}${row("🏅 بطل وسام بالدورة", jDn(JOUF.medalDinar))}${row("⛏️ منجم الدينار (للدول)", "كل ٢٤ ساعة أو أسرع")}</div>
    <p class="hint">دنانير النصر بس لا كان ضرر خصمك فوق ١٥٪، ونفس المدينة ما تعطيك دنانير نصر مرتين خلال ٣ أيام.</p>
    <h3>السجل</h3>
    ${j.dlog.length ? `<div class="rows">${j.dlog.map((l) => `<div class="row"><span>${jEsc(l.why)}<small>${worldDate(l.at).toLocaleString("ar-SA", { weekday: "short", hour: "numeric", minute: "2-digit" })}</small></span><b class="${l.n > 0 ? "plus" : "minus"}">${l.n > 0 ? "+" : "−"}${ar(Math.abs(l.n))}</b></div>`).join("")}</div>` : `<p class="hint">ما فيه حركة للحين.</p>`}`;
}
function j_mineCard(m) {
  return `<div class="jf-card"><div class="jf-top"><b>⛏️ ${jEsc(m.name)}</b><small>${m.hurt ? "متضرر: وقف التعدين لين تصلحه" : m.full ? "المخزن مليان: وقف لين تجمع" : `الدينار الجاي بعد ${fmtLeft(m.next)}`}</small></div>
    <div class="rows">${row("بالمخزن", `${ar(m.store)} من ${ar(m.cap)} ${DINAR.icon}`)}</div>
    <button class="btn go block" type="button" id="jfMine" ${m.store ? "" : "disabled"}>اجمع ${m.store ? jDn(m.store) : ""}</button></div>`;
}

// ---------- the alliance ----------
function j_allyTab(j) {
  const h = jHome(), a = j.ally;
  const offersIn = (j.offers.in || []).map((o) => `<div class="jf-card" style="--ally:${o.color}"><div class="jf-top"><b>${o.badge} تحالف «${jEsc(o.name)}»</b><small>${o.aid ? `دعوة تنضم من «${jEsc(o.town)}»` : `عرض من «${jEsc(o.town)}»`}</small></div>
    <div class="rows">${row("رسوم مرحلتك", jCost(o.fee))}</div>
    <div class="sheet-actions keep"><button class="btn go" type="button" data-aaccept="${o.from}">🤝 اقبل</button><button class="btn" type="button" data-areject="${o.from}">✋ ارفض</button></div></div>`).join("");
  if (!a) {
    return `${offersIn}
      ${(j.offers.out || []).map((o) => `<div class="need ok">أرسلت عرض تحالف «${jEsc(o.name)}» لـ«${jEsc(o.town)}»: ننتظر ردهم. <button class="btn" type="button" id="jfCancel">اسحب العرض</button></div>`).join("")}
      ${j.allyCool ? `<div class="need">فكّيت تحالف: تقدر تدخل تحالف جديد بعد ${jLeft(j.allyCool.until)}.</div>` : ""}
      <p>التحالف لين <b>٣ مدن</b>، من مرحلة «${ERAS[1].name}» وفوق. من خريطة الجوف أو «القيادة» اضغط أي مدينة واختر <b>«🤝 اعرض تحالف»</b>.</p>
      <h3>وش يعطيك التحالف؟</h3>
      <div class="rows">${row("⚔️ الفزعة", "لو أحد حارب حليفك، تقدر تدخل معه الحرب")}${row("🛡️ رادار مشترك", "+٥٪ تصدي لو رادار حليفك شغّال")}${row("🚀 دعم اعتراضيات", `ترسل له لين ${ar(JOUF.allyIntcDay)} باليوم`)}${row("🔧 فزعة الإعمار", "مرة باليوم: ربع وقت إصلاحه ينختصر")}${row("📈 خط تجارة", "+١٠٪ دخل التجارة والزوار للثنين")}${row("📡 شات خاص وإنذار", "تنبيه لو انضرب حليفك")}${row(`${DINAR.icon} دينار الفزعة`, "فزعت وانتصر: ١ لك")}</div>
      <h3>الرسوم (كل طرف يدفع رسوم مرحلته وقت القبول بس)</h3>
      <div class="rows">${[1, 2, 3, 4, 5].map((e) => row(ERAS[e].name, jCost(allyFee(e, false)))).join("")}${row("دولة", jCost(allyFee(0, true)))}</div>
      <p class="hint">مدينتك الحين: ${h.state ? "دولة" : ERAS[h.era || 0].name}.</p>`;
  }
  const many = a.others.length > 1, allies = a.members.filter((m) => !m.me);
  const wars = a.wars.map((w) => `<div class="row"><span><b>⚔️ «${jEsc(w.town)}»${many ? ` ضد «${jEsc(w.allyTown)}»` : ""}</b><small>${w.starter === w.enemy ? "هي اللي بدأت" : "حليفك بدأ"} · تخلص بعد ${jLeft(w.warEnd)}</small></span>${w.joined ? `<button class="btn danger" type="button" data-fight="${w.enemy}">⚔️ روح لديرته</button>` : `<button class="btn danger" type="button" data-fazaa="${w.enemy}">افزع لحليفك</button>`}</div>`).join("");
  return `${offersIn}<div class="jf-card ally" style="--ally:${a.color}"><div class="jf-top"><b>${a.badge} تحالف «${jEsc(a.name)}»</b><small>مع ${allies.map((m) => `«${jEsc(m.town)}» (${jEsc(m.owner)})`).join(" و")} · من ${worldDate(a.since).toLocaleDateString("ar-SA", { month: "short", day: "numeric" })}</small></div>
    <div class="rows">${row("📈 خط التجارة", `+${ar(Math.round(tradeBonusOf(j.fm) * 100))}٪ تجارة وزوار`)}${row("🛡️ رادار حليفك", a.radar ? "شغّال: +٥٪ تصدي لك" : "ما عنده رادار شغّال")}</div></div>
    ${a.full ? "" : `<div class="need ok">➕ تقدر تدعو <b>مدينة ثالثة</b> لتحالفكم: من خريطة الجوف أو «القيادة» اضغط المدينة ← «🤝 ادعُها للتحالف». هي بس تدفع رسوم مرحلتها.</div>`}
    ${a.incoming.length ? `<div class="need">🚨 ضربات بالجو على ${many ? "حلفائك" : "حليفك"}: ${a.incoming.map((o) => `${many ? `على «${jEsc(o.allyTown)}» ` : ""}من «${jEsc(o.from)}» على ${jEsc(o.bname)} (بعد ${fmtLeft(o.arriveAt - warNow())})`).join(" · ")}</div>` : ""}
    <h3>⚔️ حروب حليفك</h3>
    ${wars ? `<div class="rows">${wars}</div><p class="hint">الفزعة تدخلك الحرب على المعتدي (بقواعد تكافؤ المراحل). لو المعتدي أصغر منك وهو اللي بدأ على حليفك: <b>حق الفزعة</b>، تدخل وتضربه بنص الضرر.</p>` : `<p class="hint">حليفك مو بحرب الحين.</p>`}
    <h3>🤲 ساعده</h3>
    ${allies.map((m) => `<div class="sheet-actions keep">${many ? `<b class="jf-who">«${jEsc(m.town)}»</b>` : ""}<button class="btn go block" type="button" data-rebuild="${m.plot}" ${a.rebuildToday ? "disabled" : ""}>🔧 ساعده بالإعمار${a.rebuildToday ? "<small>ساعدت اليوم</small>" : "<small>ربع وقت إصلاحه وإزالة ركامه</small>"}</button>
      <button class="btn block" type="button" data-intc="${m.plot}" ${a.intcLeft && WARX.st.arsenal?.intc ? "" : "disabled"}>🚀 أرسل ٥ اعتراضيات<small>باقي لك اليوم ${ar(a.intcLeft)} · عندك ${ar(WARX.st.arsenal?.intc || 0)}</small></button></div>`).join("")}
    <h3>📡 الشات الخاص</h3>
    <div class="jf-chat">${a.chat.length ? a.chat.map((l) => `<p class="${l.by === me()?.plot ? "me" : ""}"><b>${l.by === me()?.plot ? "أنت" : `«${jEsc(a.members.find((m) => m.plot === l.by)?.town || a.town)}»`}</b> ${jEsc(l.text)}</p>`).join("") : `<p class="hint">ما فيه كلام للحين.</p>`}</div>
    <div class="jf-say"><input type="text" id="jfSay" maxlength="200" placeholder="اكتب لحليفك…"><button class="btn go" type="button" id="jfSend">أرسل</button></div>
    <button class="btn danger block" type="button" id="jfLeave">💔 ${many ? "اطلع من التحالف" : "فك التحالف"}<small>بعدها ٢٤ ساعة بلا تحالف جديد وبلا حرب على حلفائك</small></button>`;
}
/** From a town's card on the map of al-Jouf: offer it an alliance (a name, a colour, a badge). */
export function allyOfferSheet(plot, town) {
  const j = jSt();
  if (j?.ally?.full) { toast(`تحالفكم كامل: ${ar(j.ally.max)} مدن بالكثير`, "bad"); return; }
  if (j?.ally) { // an invitation into our alliance: its name and colours stay
    sheet(`<h2>🤝 ادعُ «${jEsc(town)}» لتحالف «${jEsc(j.ally.name)}»</h2>
      <p>تنضم لكم وتصيرون ${ar(j.ally.members.length + 1)} مدن. كل الحلفاء يوصلهم خبرها.</p>
      <div class="rows">${row("رسوم الانضمام", "تدفعها هي بس، حسب مرحلتها، لو قبلت")}</div>
      <button class="btn go block" type="button" id="aSend">🤝 أرسل الدعوة</button>`, "jouf-offer");
    $("aSend").addEventListener("click", async () => { $("aSend").disabled = true; const r = await jAct("ally", { act: "offer", to: plot }, `✓ أرسلنا الدعوة لـ«${town}»`); if (r) joufSheet("ally"); else $("aSend").disabled = false; });
    return;
  }
  let color = ALLY_COLORS[0], badge = ALLY_BADGES[0];
  const fee = allyFee(jHome().era, !!jHome().state);
  sheet(`<h2>🤝 تحالف مع «${jEsc(town)}»</h2>
    <p>اختر اسم التحالف وشارته. يطلع بجنب أسمائكم وخط بينكم على خريطة الجوف.</p>
    <input type="text" id="aName" maxlength="24" placeholder="اسم التحالف (مثل: درع الشمال)">
    <h3>اللون</h3><div class="jf-pick" id="aColors">${ALLY_COLORS.map((c, i) => `<button type="button" class="sw ${i ? "" : "on"}" data-c="${c}" style="background:${c}"></button>`).join("")}</div>
    <h3>الشارة</h3><div class="jf-pick" id="aBadges">${ALLY_BADGES.map((b, i) => `<button type="button" class="${i ? "" : "on"}" data-b="${b}">${b}</button>`).join("")}</div>
    <div class="rows">${row("رسوم مرحلتك (لو قبلوا)", jCost(fee))}</div>
    <button class="btn go block" type="button" id="aSend">🤝 أرسل العرض</button>
    <p class="hint">ما ينخصم شي لين يقبلون. لو رفضوا ما تدفع.</p>`, "jouf-offer");
  const pick = (box, attr, set) => $(box).querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { $(box).querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); set(b.dataset[attr]); sfx.tap(); }));
  pick("aColors", "c", (v) => { color = v; }); pick("aBadges", "b", (v) => { badge = v; });
  $("aSend").addEventListener("click", async () => {
    const name = $("aName").value.trim();
    if (name.length < 2) { toast("اكتب اسم التحالف", "bad"); return; }
    $("aSend").disabled = true;
    const r = await jAct("ally", { act: "offer", to: plot, allyName: name, color, badge }, `✓ أرسلنا عرض التحالف لـ«${town}»`);
    if (r) joufSheet("ally"); else $("aSend").disabled = false;
  });
}

// ---------- the state ----------
function j_flagForm(f, title, motto) {
  JFLAG = cleanFlag(f || {});
  return `<div class="jf-flag" id="jfFlag">${flagSvg(JFLAG, 150)}</div>
    <h3>اللون الأول</h3><div class="jf-pick" id="fC1">${FLAG_COLORS.map((c) => `<button type="button" class="sw ${c === JFLAG.c1 ? "on" : ""}" data-v="${c}" style="background:${c}"></button>`).join("")}</div>
    <h3>اللون الثاني</h3><div class="jf-pick" id="fC2">${FLAG_COLORS.map((c) => `<button type="button" class="sw ${c === JFLAG.c2 ? "on" : ""}" data-v="${c}" style="background:${c}"></button>`).join("")}</div>
    <h3>التشكيلة</h3><div class="jf-pick" id="fPat">${FLAG_PATTERNS.map(([k, n]) => `<button type="button" class="jf-em ${k === JFLAG.pat ? "on" : ""}" data-v="${k}">${flagSvg({ ...JFLAG, pat: k }, 42)}<span>${n}</span></button>`).join("")}</div>
    <h3>الشعار بالنص</h3><div class="jf-pick" id="fEm">${FLAG_EMBLEMS.map(([k, n]) => `<button type="button" class="jf-em ${k === JFLAG.em ? "on" : ""}" data-v="${k}">${emblemSvg(k, 22)}<span>${n}</span></button>`).join("")}</div>
    <p class="hint jf-credit">الشعارات من game-icons.net (Lorc وDelapouite، رخصة CC BY 3.0)</p>
    <h3>لقب الحاكم</h3><div class="jf-pick" id="fTitle">${RULER_TITLES.map((t) => `<button type="button" class="${t === (title || RULER_TITLES[0]) ? "on" : ""}" data-v="${t}">${t}</button>`).join("")}</div>
    <h3>شعار الدولة</h3><input type="text" id="fMotto" maxlength="60" value="${jEsc(motto || "")}" placeholder="جملة قصيرة يشوفها الزوار (اختياري)">`;
}
function j_bindFlag(sb) {
  for (const [box, key] of [["fC1", "c1"], ["fC2", "c2"], ["fPat", "pat"], ["fEm", "em"]]) sb.querySelector(`#${box}`)?.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    JFLAG[key] = b.dataset.v; sb.querySelector(`#${box}`).querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    $("jfFlag").innerHTML = flagSvg(JFLAG, 150); sfx.tap();
    sb.querySelector("#fPat")?.querySelectorAll("button").forEach((x) => { x.querySelector("svg")?.remove(); x.insertAdjacentHTML("afterbegin", flagSvg({ ...JFLAG, pat: x.dataset.v }, 42)); });
  }));
  sb.querySelector("#fTitle")?.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { sb.querySelector("#fTitle").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); sfx.tap(); }));
}
const jFlagValue = () => ({ flag: JFLAG, title: $("fTitle")?.querySelector(".on")?.dataset.v || RULER_TITLES[0], motto: $("fMotto")?.value || "" });
function j_stateTab(j) {
  const h = jHome(), P = JOUF.statePrice;
  if (!j.state) {
    const can = (h.era || 0) >= GREATER_CITY_STAGE;
    return `<p>«الدولة» أعلى مرحلة بالجوف: علم وهوية، ${ar(SOV_IDS.length)} مبنى سيادي (منها مصنع صواريخ)، منجم دينار، وأراضي الدولة (حلقتين حول المدينة).</p>
      <div class="rows">${row("الشرط", `مدينتك «${ERAS[GREATER_CITY_STAGE].name}»`, can ? "plus" : "minus")}${row("السعر", jCost(P))}${row("عندك", `${money(h.money)} ريال · ${jDn(j.dinar)}`)}</div>
      <h3>قواعد الحرب للدولة</h3>
      <div class="rows">${row("📉 النزول", "الدولة ما تنزل درجة أبدًا")}${row("⚔️ من تحارب", "الدول والحاضرة الكبرى بس")}${row("🛡️ حق الفزعة", "لو أصغر منك هجم على حليفك: تضربه بنص الضرر (لأي حليف أكبر)")}</div>
      ${can ? `<h3>🚩 صمّم علمك</h3>${j_flagForm(null)}<button class="btn go block" type="button" id="jfDeclare" ${h.money >= P.money && j.dinar >= P.dinar ? "" : "disabled"}>👑 أعلن الدولة (${jCost(P)})</button>` : `<div class="need">كبّر مدينتك لين «${ERAS[GREATER_CITY_STAGE].name}» وبعدها تقدر تعلنها دولة.</div>`}`;
  }
  const st = j.state, built = new Map(h.tiles.filter((t) => t.b && SOV[t.b.id]).map((t) => [t.b.id, t.b]));
  const sov = SOV_IDS.map((id) => {
    const d = SOV[id], b = built.get(id), lvl = b ? (b.lvl || 0) + 1 : 0, next = lvl < sovMax(id) ? sovCost(id, lvl) : null;
    return `<div class="row"><span><b>${d.icon} ${b ? d.levels[b.lvl || 0] : d.name}${d.span ? ` (${ar(d.span)}×${ar(d.span)})` : ""}</b><small>${d.text}</small></span><b>${b ? (b.build > 0 ? "تحت البناء" : `م${ar(lvl)}`) : next ? `<small>${jCost(next)}</small>` : ""}</b></div>`;
  }).join("");
  return `<div class="jf-card state"><div class="jf-top"><b>${flagSvg(st.flag, 42)} دولة «${jEsc(h.name || "")}»</b><small>${jEsc(st.title)} ${jEsc(me()?.name || "")}${st.motto ? ` · «${jEsc(st.motto)}»` : ""}</small></div></div>
    <h3>🏛️ المباني السيادية</h3>
    <p class="hint">من «البناء ← الدولة». كل مبنى واحد بس، وكل بناء وتطوير بريال + دينار (ينخصم الدينار وقت ما تبني أو تطوّر).</p>
    <div class="rows">${sov}</div>
    ${j.fac ? `<button type="button" class="sov-card gold arms-fac-card" data-armsfactory><span class="sov-ic">🏭</span><span class="sov-txt"><b>مصنع صواريخ الدولة</b><small>بمخزن البيع ${ar(j.fac.held)} من ${ar(j.fac.cap)}${Object.values(j.fac.sell || {}).some(Boolean) ? " · معروض بالسوق" : ""}</small></span></button>` : `<p class="hint">🏭 «مصنع صواريخ الدولة» يفتح لك صواريخ الحرّة والرعد والشبح والبرق والطوفان والنيزك بالتسليح، وتبيعها بالسعر اللي تحدده.</p>`}
    ${built.get("research") ? j_researchHtml(j) : `<p class="hint">🔬 الأبحاث الشاملة تفتح مع «مركز أبحاث الدولة».</p>`}
    <h3>🗺️ أراضي الدولة</h3>
    <div class="rows">${row("اشتريت", `${ar(j.plots.length)} من ${ar(PLOTS.filter((p) => p.state).length)}`)}${j.plots.length < 16 ? row("القطعة الجاية", jCost(statePlotPrice(j.plots.length))) : ""}</div>
    <p class="hint">اضغط الأرض المقفلة حول مدينتك تشتريها.</p>
    <details><summary>🚩 عدّل العلم والشعار</summary>${j_flagForm(st.flag, st.title, st.motto)}<button class="btn go block" type="button" id="jfEdit">احفظ</button></details>`;
}
function j_researchHtml(j) {
  return `<h3>🔬 أبحاث الدولة</h3><div class="rows">${RESEARCH.map((r) => `<div class="row ch-corner">${helpButton("state-research", r.id, r.name)}<span><b>${r.name}</b><small>${r.text}</small></span>${j.research[r.id] ? `<b class="plus">✓ خلص</b>` : `<button class="btn go" type="button" data-research="${r.id}"><small>${jCost(r)}</small></button>`}</div>`).join("")}</div>`;
}
/** A sovereign building, or its next level: the dinars are paid on the server first (once), then fn() builds it. */
export async function sovPay(id, lvl, fn) {
  const j = jSt(), c = sovCost(id, lvl);
  if (!j?.state) { toast("هذا للدول بس", "bad"); sfx.deny(); return; }
  if ((j.perm?.[id] || 0) > lvl || !c?.dinar) { if (!c?.dinar && (j.perm?.[id] || 0) <= lvl) await warApi("spend", { req: warReq(), kind: "build", id, lvl }); fn(); return; }
  sheet(`<h2>${SOV[id].icon} ${SOV[id].levels[lvl]}</h2><p>${SOV[id].text}</p>
    <div class="rows">${row("السعر", jCost(c))}${row("عندك", `${money(jHome().money)} ريال · ${jDn(j.dinar)}`)}</div>
    <button class="btn go block" type="button" id="sovGo" ${j.dinar >= c.dinar && jHome().money >= c.money ? "" : "disabled"}>${lvl ? "طوّر" : "ابنِ"} (${jCost(c)})</button>
    <p class="hint">الدينار ينخصم مرة وحدة: لو ما زبط المكان تقدر تبنيه بعدين بدون ما تدفعه مرة ثانية.</p>`, "jouf-sov");
  $("sovGo").addEventListener("click", async () => {
    $("sovGo").disabled = true;
    const r = await jAct("spend", { kind: "build", id, lvl });
    if (!r) { $("sovGo").disabled = false; return; }
    closeSheet(); fn();
  });
}
/** A plot of the state's land: its dinars first, then the game buys it with riyals. */
export async function statePlotPay(id, fn) {
  const j = jSt();
  if (!j?.state) { toast("هالأرض للدولة بس: تنفتح لما تصير مدينتك دولة", "bad"); sfx.deny(); return; }
  if (j.plots.includes(id)) { fn(); return; }
  const c = statePlotPrice(j.plots.length);
  if (j.dinar < c.dinar) { toast(`تحتاج ${ar(c.dinar)} ${DINAR.name}`, "bad"); sfx.deny(); return; }
  if (jHome().money < c.money) { toast("ما يكفي المال", "bad"); sfx.deny(); return; }
  const r = await jAct("spend", { kind: "plot", id });
  if (r) fn();
}

// ---------- the council ----------
async function j_councilTab(j) {
  const r = await warApi("councilview", {});
  if (r.error) return `<div class="need">${jEsc(r.error)}</div>`;
  const c = r.council, now = warNow(), pr = c.pres;
  const open = c.props.filter((p) => p.status === "open");
  const live = c.props.filter((p) => p.status === "passed" && p.effectEnd > now);
  const past = c.props.filter((p) => p.status !== "open" && !(p.status === "passed" && p.effectEnd > now)).slice(0, 8);
  const D = (k) => COUNCIL_DECISIONS.find((d) => d.id === k);
  const card = (p) => {
    const d = D(p.kind), total = p.yes + p.no || 1;
    return `<div class="jf-vote"><div class="jf-top"><b>${d.icon} ${d.name}${p.target ? ` على ${jName(p.target)}` : ""}</b><small>طرحته ${jName(p.by)} · باقي ${jLeft(p.end)}</small></div>
      <small>${d.text}</small>
      <div class="jf-bar"><i style="width:${Math.round(p.yes / total * 100)}%"></i></div>
      <div class="jf-tally"><span>✅ موافق ${ar(p.yes)}</span><span>❌ رافض ${ar(p.no)}</span></div>
      ${p.mine ? `<small class="plus">صوّتت ${p.mine === "yes" ? "موافق" : "رافض"} ✓</small>` : c.canVote ? `<div class="sheet-actions keep"><button class="btn go" type="button" data-vote="${p.id}" data-yes="1">✅ موافق</button><button class="btn" type="button" data-vote="${p.id}" data-yes="">❌ رافض</button></div>` : ""}
      ${pr.me && !pr.veto ? `<button class="btn danger block" type="button" data-veto="${p.id}">✋ فيتو الرئيس</button>` : ""}</div>`;
  };
  const phaseText = pr.phase === "run" ? `الترشح مفتوح (باقي ${jLeft(pr.runEnd)})` : pr.phase === "vote" ? `التصويت على الرئاسة (باقي ${jLeft(pr.voteEnd)})` : `الانتخاب الجاي بعد ${jLeft(pr.weekEnd)}`;
  return `<div class="war-tabs jf-sub">${[["vote", "🗳️ التصويت والقرارات"], ["talk", "💬 قاعة النقاش"], ["pres", "👑 الرئاسة"]].map(([k, n]) => `<button type="button" class="${k === (WARX.cTab || "vote") ? "on" : ""}" data-ctab="${k}">${n}</button>`).join("")}</div>
    <div data-cpane="vote" ${WARX.cTab && WARX.cTab !== "vote" ? "hidden" : ""}>
      ${live.length ? `<h3>🟢 قرارات شغّالة</h3><div class="rows">${live.map((p) => row(`${D(p.kind).icon} ${D(p.kind).name}${p.target ? ` على «${jEsc(p.target.town)}»` : ""}`, `باقي ${jLeft(p.effectEnd)}`, "plus")).join("")}</div>` : ""}
      <h3>🗳️ مطروح للتصويت</h3>
      ${open.length ? open.map(card).join("") : `<p class="hint">ما فيه قرار مطروح الحين.</p>`}
      ${c.isState ? `<h3>📜 اطرح قرار ${pr.me && !pr.free ? "(مجانًا: قرار الرئيس)" : `(${jDn(JOUF.proposeFee)})`}</h3>
        <div class="rows">${COUNCIL_DECISIONS.map((d) => `<button class="row link" type="button" data-propose="${d.id}"><span><b>${d.icon} ${d.name}</b><small>${d.text}</small></span><b>←</b></button>`).join("")}</div>` : `<p class="hint">طرح القرارات للدول بس. التصويت لكل الدول والمدن من «${ERAS[2].name}» وفوق، صوت واحد للكل.</p>`}
      ${past.length ? `<h3>📚 قرارات سابقة</h3><div class="rows">${past.map((p) => row(`${D(p.kind).icon} ${D(p.kind).name}`, { passed: "انتهى ✓", failed: "انرفض", vetoed: "فيتو ✋" }[p.status] || "")).join("")}</div>` : ""}
    </div>
    <div data-cpane="talk" ${WARX.cTab === "talk" ? "" : "hidden"}>
      <div class="jf-chat council">${c.chat.length ? c.chat.map((l) => `<p class="${l.by === me()?.plot ? "me" : ""}"><b>${l.pres ? "👑 " : ""}${l.who.flag ? flagSvg(l.who.flag, 18) + " " : ""}${l.who.title ? jEsc(l.who.title) + " " : ""}«${jEsc(l.who.town)}»</b> ${jEsc(l.text)}</p>`).join("") : `<p class="hint">القاعة هادية. ابدأ النقاش.</p>`}</div>
      ${c.canVote ? `<div class="jf-say"><input type="text" id="cSay" maxlength="200" placeholder="اكتب بقاعة النقاش…"><button class="btn go" type="button" id="cSend">أرسل</button></div>` : `<p class="hint">الكتابة لكل من يحق له التصويت (مدينة وفوق).</p>`}
    </div>
    <div data-cpane="pres" ${WARX.cTab === "pres" ? "" : "hidden"}>
      <div class="jf-card"><div class="jf-top"><b>👑 رئيس المجلس</b><small>${phaseText}</small></div>
        ${pr.president ? `<p>${jName(pr.president)} لين ${worldDate(pr.termEnd).toLocaleDateString("ar-SA", { weekday: "long" })} · الفيتو ${pr.veto ? "انستخدم" : "باقي"} · القرار المجاني ${pr.free ? "انستخدم" : "باقي"}</p>` : `<p class="hint">ما فيه رئيس الحين.</p>`}</div>
      <h3>المترشحين</h3>
      ${pr.cands.length ? `<div class="rows">${pr.cands.map((x) => `<div class="row"><span>${jName(x)}</span>${pr.phase === "vote" && c.canVote && pr.voted == null ? `<button class="btn go" type="button" data-elect="${x.plot}">صوّت</button>` : pr.voted === x.plot ? `<b class="plus">صوتك ✓</b>` : x.n != null && pr.phase !== "run" ? `<b>${ar(x.n)} صوت</b>` : ""}</div>`).join("")}</div>` : `<p class="hint">ما أحد مترشح للحين.</p>`}
      ${pr.phase === "run" && c.isState ? `<button class="btn go block" type="button" id="cRun">🗳️ ترشح (${jDn(JOUF.runFee)})</button>` : ""}
      <p class="hint">كل أسبوع: يوم ترشح (للدول)، يوم تصويت (كل الدول والمدن من «مدينة» وفوق، صوت واحد)، والفايز رئيس أسبوع: شارة 👑، فيتو واحد، وقرار مجاني واحد. الرئيس ما يترشح أسبوعين ورا بعض.</p>
    </div>`;
}
function j_proposeSheet(kind, c) {
  const d = COUNCIL_DECISIONS.find((x) => x.id === kind);
  const go = async (target) => { const r = await jAct("council", { act: "propose", kind, target }, "✓ انطرح القرار للتصويت ٢٤ ساعة"); if (r) joufSheet("council"); };
  if (!d.target) { go(null); return; }
  sheet(`<h2>${d.icon} ${d.name}</h2><p>${d.text}. اختر الدولة:</p>
    <div class="rows keep">${c.states.filter((s) => s.plot !== me()?.plot).map((s) => `<button class="row link" type="button" data-tgt="${s.plot}"><span>${jName(s)}</span><b>←</b></button>`).join("") || `<p class="hint">ما فيه دول ثانية.</p>`}</div>`, "jouf-prop");
  $("sheetBody").querySelectorAll("[data-tgt]").forEach((b) => b.addEventListener("click", () => go(Number(b.dataset.tgt))));
}

// ---------- the buttons of each tab ----------
function j_bindTab(tab, j, sb) {
  const on = (sel, fn) => sb.querySelectorAll(sel).forEach((b) => b.addEventListener("click", () => fn(b)));
  $("jfMine")?.addEventListener("click", async () => { const r = await jAct("mine", {}); if (r) { toast(`⛏️ جمعت ${ar(r.n)} ${DINAR.name}`, "goal"); joufSheet(JTAB); } });
  if (tab === "ally") {
    on("[data-aaccept]", async (b) => { b.disabled = true; if (await jAct("ally", { act: "accept", from: Number(b.dataset.aaccept) }, "🤝 قام التحالف!")) joufSheet("ally"); else b.disabled = false; });
    on("[data-areject]", async (b) => { if (await jAct("ally", { act: "reject", from: Number(b.dataset.areject) })) joufSheet("ally"); });
    $("jfCancel")?.addEventListener("click", async () => { if (await jAct("ally", { act: "cancel" })) joufSheet("ally"); });
    on("[data-fazaa]", async (b) => {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "متأكد؟ تدخل الحرب"; return; }
      const r = await jAct("ally", { act: "fazaa", enemy: Number(b.dataset.fazaa) });
      if (r) { toast(r.half ? "⚔️ حق الفزعة: دخلت الحرب، ضرباتك بنص الضرر" : "⚔️ فزعت لحليفك ودخلت الحرب", "goal"); jFight(Number(b.dataset.fazaa)); }
    });
    on("[data-fight]", (b) => jFight(Number(b.dataset.fight)));
    on("[data-rebuild]", async (b) => { const r = await jAct("ally", { act: "rebuild", to: Number(b.dataset.rebuild) }); if (r) { toast(`🔧 فزعت لحليفك بالإعمار (${ar(r.n)})`, "goal"); joufSheet("ally"); } });
    on("[data-intc]", async (b) => { const n = Math.min(5, j.ally.intcLeft, WARX.st.arsenal?.intc || 0); if (await jAct("ally", { act: "intc", n, to: Number(b.dataset.intc) }, `🚀 أرسلت ${ar(n)} اعتراضيات لحليفك`)) joufSheet("ally"); });
    const send = async () => { const t = $("jfSay").value.trim(); if (!t) return; $("jfSend").disabled = true; if (await jAct("ally", { act: "say", text: t })) joufSheet("ally"); else $("jfSend").disabled = false; };
    $("jfSend")?.addEventListener("click", send);
    $("jfSay")?.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
    $("jfLeave")?.addEventListener("click", async (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = "1"; b.querySelector("small").textContent = "متأكد؟ اضغط مرة ثانية"; return; } if (await jAct("ally", { act: "leave" }, "💔 انفك التحالف")) joufSheet("ally"); });
  }
  if (tab === "state") {
    j_bindFlag(sb);
    $("jfDeclare")?.addEventListener("click", async (e) => {
      const b = e.currentTarget;
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "متأكد؟ اضغط مرة ثانية تعلنها دولة"; return; }
      b.disabled = true;
      const r = await jAct("jstate", { act: "declare", ...jFlagValue() });
      if (r) { j_stateCelebration(); joufSheet("state"); } else b.disabled = false;
    });
    $("jfEdit")?.addEventListener("click", async () => { if (await jAct("jstate", { act: "edit", ...jFlagValue() }, "✓ حفظنا العلم والشعار")) joufSheet("state"); });
    on("[data-research]", async (b) => { b.disabled = true; if (await jAct("spend", { kind: "research", id: b.dataset.research }, "🔬 خلص البحث")) joufSheet("state"); else b.disabled = false; });
  }
  if (tab === "council") {
    on("[data-ctab]", (b) => { WARX.cTab = b.dataset.ctab; sb.querySelectorAll("[data-cpane]").forEach((p) => { p.hidden = p.dataset.cpane !== WARX.cTab; }); sb.querySelectorAll("[data-ctab]").forEach((x) => x.classList.toggle("on", x === b)); sfx.tap(); });
    on("[data-vote]", async (b) => { if (await jAct("council", { act: "vote", id: b.dataset.vote, yes: !!b.dataset.yes }, "✓ وصل صوتك")) joufSheet("council"); });
    on("[data-veto]", async (b) => { if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "متأكد؟ الفيتو مرة وحدة بالأسبوع"; return; } if (await jAct("council", { act: "veto", id: b.dataset.veto }, "✋ استخدمت الفيتو")) joufSheet("council"); });
    on("[data-propose]", async (b) => { const r = await warApi("councilview", {}); if (!r.error) j_proposeSheet(b.dataset.propose, r.council); });
    on("[data-elect]", async (b) => { if (await jAct("council", { act: "elect", cand: Number(b.dataset.elect) }, "✓ وصل صوتك")) joufSheet("council"); });
    $("cRun")?.addEventListener("click", async () => { if (await jAct("council", { act: "run" }, "🗳️ ترشحت للرئاسة")) joufSheet("council"); });
    const say = async () => { const t = $("cSay").value.trim(); if (!t) return; $("cSend").disabled = true; WARX.cTab = "talk"; if (await jAct("council", { act: "say", text: t })) joufSheet("council"); else $("cSend").disabled = false; };
    $("cSend")?.addEventListener("click", say);
    $("cSay")?.addEventListener("keydown", (e) => { if (e.key === "Enter") say(); });
  }
}
/** The day a town becomes a state: lights and a banner. */
function j_stateCelebration() {
  const j = jSt();
  const el = document.createElement("div");
  el.className = "jf-celebrate";
  el.innerHTML = `<div>${flagSvg(j?.state?.flag, 120)}<h2>👑 صارت مدينتك دولة!</h2><p>علمك يرفرف فوق الجوف</p></div>`;
  document.body.append(el);
  sfx.goal?.();
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 600); }, 3500);
}
/** For the town card on the map: the flag, title and alliance badge of a town (from the map's tags). */
export function townTagHtml(tag, slim = false) {
  if (!tag) return "";
  // slim (the chat): the alliance shows its badge alone in its colour, not its name (the owner, 19 Dec 2026: «خل التحالف بس يطلع علم له مو اسمه»)
  const ally = tag.ally ? (slim ? `<span class="jf-ally-tag slim" style="--ally:${tag.ally.color}" title="${jEsc(tag.ally.name)}">${tag.ally.badge}</span>` : `<span class="jf-ally-tag" style="--ally:${tag.ally.color}">${tag.ally.badge} ${jEsc(tag.ally.name)}</span>`) : "";
  return `${tag.flag ? flagSvg(tag.flag, 22) + " " : ""}${tag.pres ? "👑 " : ""}${ally}`;
}
/** The cup's title by a name («🏆 بطل الجوف ١»): gold for the champion, silver for the runner-up, bronze for the semi-finals.
 *  all: every title he won (the map card); else only his best. */
export function cupTitleHtml(tag, all = false) {
  const list = tag?.cup || [];
  return (all ? list : list.slice(0, 1)).map((c) => `<span class="cup-title t${c.tier}">${c.tier ? "🏅" : "🏆"} ${jEsc(c.t)}</span>`).join("");
}
/** Every state's name in a line of text (the bulletin, the war log) gets its small flag in front of it. */
export function withFlags(html) {
  const tags = WARX.st?.jouf?.tags;
  if (!tags || !html) return html;
  for (const t of Object.values(tags)) if (t.flag && t.town) html = String(html).split(`«${t.town}»`).join(`${flagSvg(t.flag, 16)}«${t.town}»`);
  return html;
}

// ---------- «📖 شرح تحديث الدولة»: pages shown once after the update, and kept in «النشرة ← التحديثات» ----------
const GUIDE_ALL = [
  ["👑", "تحديث الدولة", "أكبر تحديث بالجوف: مدينتك تقدر تصير <b>دولة</b> بعلم ومباني سيادية، وتتحالف، وتصوّت بمجلس الجوف.", [["🪙", "دينار الجوف", "عملة نادرة"], ["🤝", "التحالف", "لين ٣ مدن"], ["👑", "الدولة", "علم و١٢ مبنى"], ["🏛️", "المجلس", "قرارات ورئيس"]]],
  ["🪙", "دينار الجوف", "عملة نادرة جنب ميزانيتك فوق. السيرفر يحفظها، وتحتاجها للدولة ومبانيها.", [["🏆", "نصر بحرب ضرر خصمك فيها فوق ١٥٪", "٣ دنانير"], ["🤝", "فزعتك لحليف وانتصر", "١ دينار"], ["🏅", "بطل وسام", "٣ لكل وسام"], ["⛏️", "منجم الدينار", "للدول"]], "نفس المدينة ما تعطيك دنانير نصر إلا مرة كل ٣ أيام."],
  ["🏅", "الأوسمة كل ٣ أيام", "الأوسمة الأربعة صارت سباق يتجدد كل ٣ أيام.", [["🎯", "القائد الذكي", "أكثر ضربات"], ["💥", "قاهر الدفاعات", "ضرب الدفاعات"], ["🛡️", "حامي الجوف", "أكثر اعتراضات"], ["🏆", "بطل الجوف", "أكثر انتصارات"]], "بنهاية الدورة: البطل ياخذ ٣ دنانير لكل وسام، ويتصفر العداد للكل."],
  ["🤝", "التحالف", "تحالف لين ٣ مدن، من «بلدة» وفوق. اعرضه من خريطة الجوف أو «القيادة» ← اضغط المدينة ← «🤝 اعرض تحالف».", [["📈", "تجارة مشتركة", "+١٠٪"], ["🛡️", "رادار الحليف", "+٥٪ تصدي"], ["🚀", "اعتراضيات لحليفك", "١٥ باليوم"], ["🔧", "فزعة الإعمار", "ربع الوقت"]], "الرسوم حسب مرحلتك (١٠ آلاف للبلدة لين ٣٥٠ ألف للحاضرة الكبرى) وتنخصم بس لو قبلوا. وفيه شات خاص وتنبيه لو انضرب حليفك."],
  ["⚔️", "الفزعة", "لو أحد أعلن الحرب على حليفك، يطلع لك زر <b>«افزع لحليفك»</b> وتدخل الحرب معه.", [["⚖️", "قريب من حجمك", "مثل أي حرب"], ["💪", "حق الفزعة", "لو أنت أكبر"], ["½", "بنص الضرر", "على المعتدي بس"], ["🪙", "انتصر حليفك", "دينار لك"]], "حق الفزعة: لو حليفك صغير وانهجم، وأنت أكبر من المعتدي، تقدر تدخل وتضربه بنص الضرر، بس على اللي بدأ."],
  ["👑", "الدولة", "الحاضرة الكبرى تقدر تعلن نفسها دولة بـ<b>٤ مليون + ١٠ دنانير</b>.", [["🚩", "علم تصممه", "٨ أشكال و١٣ شعار"], ["📉", "ما تنزل درجة", "أبد"], ["⚔️", "تحارب", "الدول والحاضرة الكبرى"], ["🗺️", "أراضي الدولة", "١٦ قطعة جديدة"]], "علمك يرفرف فوق قصرك، ويطلع جنب اسمك بالخريطة والشات والنشرة، ومدينتك تتزين ٣ أيام."],
  ["🏛️", "المباني السيادية", "١٢ مبنى للدول بس، كل واحد مرة، و٣ مستويات (المنجم ٤). من «البناء ← الدولة».", [["🏛️", "قصر الحكم", "رضا واستقرار"], ["🏦", "البنك المركزي", "خزنة أكبر"], ["🛰️", "وزارة الدفاع", "سلاح ومباني أكثر"], ["🔬", "مركز الأبحاث", "٥ أبحاث"]], "وفيه: ساحة العلم، المحكمة، الخارجية، القطار السريع، المطار الدولي، الاستخبارات، الجامع الكبير، ومنجم الدينار. الأسعار ريال + دينار."],
  ["🗳️", "مجلس دول الجوف", "الدول تطرح قرارات، والكل من «مدينة» وفوق يصوّت بصوت واحد ٢٤ ساعة.", [["🕊️", "هدنة عامة", "يوم بلا حروب"], ["📈", "إنعاش الاقتصاد", "+١٥٪ تجارة"], ["🚫", "حظر المدمّرة", "٣ أيام"], ["👑", "رئيس كل أسبوع", "فيتو واحد"]], "وفيه قاعة نقاش لكل من يصوّت."],
  ["🗺️", "وأشياء ثانية", "أرض مدينتك صارت ١٠٠×١٠٠، وتقدر تبعّد الكاميرا وتشوفها كلها.", [["🔄", "اللف والسحب", "يكمل ويهدأ"], ["📖", "دليل الحرب", "داخل القيادة"], ["🔥", "الجوال", "أبرد"], ["🪙", "اضغط الدينار", "الأوسمة والسجل"]], "كل شي تلقاه بزر <b>«👑 السيادة»</b> بالقائمة."]
];
const GUIDE = GUIDE_ALL.filter((g) => !(JOUF.allyOff && g[1] === "التحالف")); // alliances are off: no page for them
/** The explainer of the state update, page by page (from the updates' list too, any time). */
// ---------- «📖 شرح تحديث البحر والسماء» (the owner, 7 Dec 2026): the market, the airport and the port, page by page ----------
const SEA_GUIDE = [
  ["🌊", "تحديث البحر والسماء", "أكبر تحديث للجوف بعد الدولة: <b>سوق</b> تبيع وتشتري فيه، <b>مطار عسكري</b> بطيارات حرب، و<b>ميناء</b> على بحر مدينتك.",
    [["🛒", "سوق الجوف", "أكل وتسليح"], ["🍽️", "أكل الأهالي", "إمداد ٢٤ ساعة"], ["✈️", "المطار", "٣ طيارات"], ["⚓", "الميناء", "من المحافظة"], ["🦪", "اللولو", "عملة البحر"], ["🚢", "الميناء الحربي", "الحاضرة الكبرى"]],
    "تقدر ترجع لهالشرح أي وقت من «النشرة ← التحديثات»."],
  ["🛒", "سوق الجوف", "زر «السوق» بالشاشة: تجارة بين المدن الحقيقية، وكل عرض فيه سعر وكمية.",
    [["🌾", "أكل السكان", "قمح، خضار، لحوم، سمك، تمور، بطاطس، زيتون"], ["⚔️", "التسليح", "بيع وشراء الأسلحة"], ["🧾", "عروضي", "اعرض وعدّل وسحّب"], ["📍", "منتجات المناطق", "تمور سكاكا، بطاطس القريات، زيتون دومة"]],
    "السعر له حد أدنى وأعلى لكل صنف، وفلوس البيع توصلك على طول."],
  ["🍽️", "أكل الأهالي", "كل ٢٥ ساكن يحتاجون وحدة أكل بالساعة. إذا نقص الأكل ينزل الرضا وتقل مبيعات المحلات.",
    [["🛟", "إمداد البداية", "٢٤ ساعة مرة وحدة"], ["🚜", "ازرع", "مزارع وحقول"], ["⬆️", "طوّر المزارع", "٣ تطويرات"], ["🛒", "اشترِ", "من السوق"]],
    "اضغط شريط الأكل تحت الماء والكهرباء وتشوف احتياجك وإنتاجك ومخزونك، وزر «جهّز أكل اليوم» يشتري لك الناقص."],
  ["✈️", "المطار العسكري", "من «البناء ← الدفاع والعسكرية»، من المحافظة وفوق، وتحتاج «مركز القيادة» قبله. يكلف <b>٥ مليون + ٣ دنانير</b>.",
    [["🛩️", "سبيتفاير", "٦ مليون + ٥ دنانير"], ["🚀", "F-15", "٨ مليون + ١٠ دنانير"], ["🥷", "B-52 الشبح", "١٠ مليون + ١٥ دينار"]],
    "بالحاضرة الكبرى يزيد على سعرها لولو 🦪: ٥ لسبيتفاير، ١٠ لـF-15، ٢٠ لـB-52. سبيتفاير ترمي ٣ قنابل متفرقة، وF-15 تضرب لين ٣ أهداف مرة وحدة، وB-52 الرادار ما يشوفها واسمك ما يطلع. لما ترسلها من «القيادة» تشوفها تقلع وتطير، وتختار: تسوقها بنفسك 🎮 أو تخليها تقصف لحالها 🤖. تشتري كل طيارة مرة وحدة، وما تنصرف: ترجع لحظيرتها ترتاح وتطير مرة ثانية. الهجوم من «غرفة العمليات ← ✈️ الطيران»."],
  ["⚓", "ميناء مدينتك", "من «المحافظة» يطلع بحر شمال مدينتك. ابنِ الميناء بـ<b>٥٠٠ ألف ريال وساعة</b> ويجيك معه «قارب تجديف». اضغط علامة ⚓ «الميناء» فوق البحر.",
    [["🚣", "٣ سفن", "تختارها من ٦: من قارب تجديف لسفينة صيد عملاقة"], ["🎣", "تصيد وأنت طالع", "الرحلة من ربع ساعة لساعة"], ["🔨", "حوض السفن", "ابنِ سفن أكبر بالسمك والفلوس"], ["⬆️", "طوّر", "كل تطوير +٢٠٪ صيد"]],
    "إذا خلّصت السفينة وتركتها بالبحر أكثر من ساعة، يخرب ١٠٪ من صيدها كل ساعة لين النص. رجّعها بوقتها."],
  ["🐟", "السمك والمخزن واللولو", "صيدك ينحفظ بمخزن الميناء. طوّر الميناء (٥ مستويات) ويكبر المخزن ويزيد عدد السفن.",
    [["💰", "بيع السمك", "بالريال، أو للسوق كأكل"], ["🏗️", "ابنِ وطوّر", "السفن والميناء بالسمك"], ["🦪", "اللولو", "من سفينة الصيد العملاقة"], ["🚢", "اللولو للحربي والطيارات", "بالحاضرة الكبرى"]],
    "السفينة العملاقة تجيب لولو بـ٢٥٪ من رحلاتها، ويزيد مع تطويرها لين ٤٠٪."],
  ["🏴‍☠️", "السرقة والحماية", "اللاعبين يقدرون يدخلون مدينتك ويسرقون <b>٣٠٪</b> من صيد سفينة وهي بالبحر. السرقة تاخذ ٣ دقايق.",
    [["👀", "اكشف السارق", "اضغطه وترجعه فاضي + مكافأة"], ["⚔️", "حقك عليه", "ساعة وحدة"], ["🛡️", "الحماية", "٨ ساعات، مرة باليوم"], ["🎣", "اسرق أنت", "من تبويب «السرقة»"]],
    "حقك على اللي كشفته: هجمة وحدة على مدينته بكل اللي تقدر تطلقه (مو حرب)، أو تدمّر سفينته، أو تطالبه بتعويض ضعف اللي حاول ياخذه. إذا ما دفع خلال ربع ساعة، تقدر تعلن عليه الحرب."],
  ["🚢", "الحرب البحرية", "بالحرب تنضرب سفنك وهي بالبحر والميناء نفسه. ما تتدمر: تتضرر وتتصلّح بفلوس ووقت.",
    [["🔥", "السفينة", "يحترق نص صيدها"], ["🏚️", "الميناء", "يحترق ٢٠٪ من المخزن ويوقف"], ["🏗️", "الميناء الحربي", "الحاضرة الكبرى"], ["🚀", "توماهوك", "من البارجة"], ["🌊", "الكاسر", "من الغواصة"]],
    "الميناء الحربي والبارجة والغواصة تنبني باللولو والسمك والفلوس. توماهوك: صاروخ كروز واطي صعب يعترضونه، والطلقة لولو و٣٠٠ ألف. الكاسر: بالستي ينفتح على دائرة كبيرة، والطلقة نص لولو و١٥٠ ألف. تطلقها من «الميناء ← الحربي ← افتح القيادة»."]
];
function guideShow(pages, page, onDone, again, doneText) {
  const g = pages[page], last = page === pages.length - 1;
  sheet(`<div class="sg">
      <div class="sg-dots">${pages.map((_, i) => `<i class="${i === page ? "on" : i < page ? "done" : ""}"></i>`).join("")}</div>
      <div class="sg-hero"><span>${g[0]}</span><h2>${g[1]}</h2><p>${g[2]}</p></div>
      <div class="sg-grid">${g[3].map(([ic, t, v]) => `<div><b>${ic}</b><span>${t}</span><small>${v}</small></div>`).join("")}</div>
      ${g[4] ? `<p class="sg-note">${g[4]}</p>` : ""}
      <div class="sheet-actions two keep">${page ? `<button class="btn" type="button" id="sgBack">→ السابق</button>` : `<button class="btn" type="button" id="sgSkip">تخطَّ</button>`}<button class="btn go" type="button" id="sgNext">${last ? doneText : "التالي ←"}</button></div>
    </div>`, "stateguide");
  $("sgNext").addEventListener("click", () => { sfx.tap(); if (last) { closeSheet(); onDone?.(); } else again(page + 1, onDone); });
  $("sgBack")?.addEventListener("click", () => { sfx.tap(); again(page - 1, onDone); });
  $("sgSkip")?.addEventListener("click", () => { sfx.tap(); closeSheet(); onDone?.(); });
}
export function stateGuide(page = 0, onDone = null) { guideShow(GUIDE, page, onDone, stateGuide, "يلا نبدأ 👑"); }
/** The explainer of the sea and sky update (the market, the airport, the port). */
export function seaGuide(page = 0, onDone = null) { guideShow(SEA_GUIDE, page, onDone, seaGuide, "يلا نبحر ⚓"); }
/** The explainer an update's line names (its fifth field). */
export const updateGuide = (key, onDone) => (key === "sea" ? seaGuide : stateGuide)(0, onDone);

// ---------- «قناة الرافعية بالتلجرام» (the owner, 30 Nov 2026): shown once to every player, and kept in «القائمة» ----------
export const TG_URL = "https://t.me/players_ar";
/** The channel's card: the link, and in al-Jouf the 2 dinars (due a quarter of an hour after the link is opened). */
export function tgSheet() {
  const t = WARX.st?.jouf?.tg || {}, now = warNow(), wait = t.wait || 15 * 60000;
  const state = !worldMode ? "" : t.paid ? `<div class="tg-state ok">✅ استلمت مكافأة القناة: ٢ دينار 🪙</div>`
    : t.at ? `<div class="tg-state">⏳ نتحقق من اشتراكك… الدينارين يوصلونك خلال ${ar(Math.max(1, Math.ceil((t.at + wait - now) / 60000)))} دقيقة</div>` : "";
  sheet(`<div class="tg-card">
    <div class="tg-logo" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21.5 3.6 2.9 10.8c-1.3.5-1.2 1.3-.2 1.6l4.8 1.5 1.8 5.6c.2.6.4.8.9.8.4 0 .6-.2.9-.5l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.3-.5-1.9-1.4-1.5ZM9.6 14.5l8.3-7.5c.4-.3-.1-.5-.6-.2l-10.2 6.4"/></svg></div>
    <h2>قناة الرافعية بالتلجرام</h2>
    <p>كل جديد الألعاب والتحديثات أول بأول، واللي تبون نطوّره، وحصريات ما تنشر بمكان ثاني.</p>
    ${worldMode && !t.paid && !t.at ? `<div class="tg-gift">🎁 ادخل القناة وتوصلك <b>٢ دينار 🪙</b> هدية، مرة وحدة.</div>` : ""}
    ${state}
    <a class="btn go block tg-go" id="tgGo" href="${TG_URL}" target="_blank" rel="noopener">📢 ادخل القناة</a>
    <small class="tg-link" dir="ltr">t.me/players_ar</small>
  </div>`, "tg");
  $("tgGo").addEventListener("click", async () => {
    sfx.tap();
    if (!worldMode || t.at || t.paid) return;
    const r = await warApi("tg", { req: warReq() }).catch(() => null);
    if (r?.ok) { WARX.st.jouf = { ...(WARX.st.jouf || {}), tg: { at: r.at, paid: r.paid, wait: r.wait } }; toast("⏳ نتحقق من اشتراكك… الدينارين يوصلونك خلال ١٥ دقيقة", "goal"); setTimeout(() => { if (sheetFor === "tg") tgSheet(); }, 600); }
  });
}
/** Once per phone, a while after entering the game (after any screen in front closes). */
export function tgOffer(tries = 0) {
  if (store.get("rafaya-tg-seen") === "1" || globalThis.RAFAYA_TRIAL_QUIET) return;
  if (sheetFor || visiting || WARX.scene) { if (tries < 40) setTimeout(() => tgOffer(tries + 1), 15000); return; }
  store.set("rafaya-tg-seen", "1");
  tgSheet();
}
