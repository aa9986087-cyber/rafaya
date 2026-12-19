// «دوري أبطال الجوف» inside the real game (the owner, 18 Dec 2026: «ابي اشوف شلون اللعبه فعلا عشان اعرف وش ناقص»): the season
// lives on the game's server (src/cup, POST /api/world/cup) with real towns only. main.js loads this module only when the server
// says the cup is open to this player (the developer's town, or whoever the owner opens it to from the control panel).
// The tournament centre (cup/center.html) asks through cupServe below. cup/ comes from trials/jouf/site.mjs (its branch).
import { $, S, sheet, closeSheet, worldMode, visiting, playing, worldNow, leaveVisit } from "./main.js";
import { WARX, warPoll, startTargeting, stopFollow, followTown, feedLive } from "./ui-war.js";
import { NAME_KEEP, toast } from "./ui-build.js";
import { newGame, idx, pack } from "./sim.js";
import { B, DEV_PLOT } from "./data.js";
import { sfx } from "./sound.js";
import { me, api } from "./ui-online.js";
import { ICON_PATHS } from "./icons.js";

const BASE = "cup/";
const TOKEN = "static";
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// gold line icons for the hub, the guide and the chips (the owner, 19 Dec 2026: «بدل الفيسات با ايقونات فخمه»): the game's own
// icons (js/icons.js) stroked with one gold gradient; the three it lacks are drawn here
const MORE = {
  dice: '<rect width="12" height="12" x="2" y="10" rx="2"/><path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6"/><path d="M6 18h.01M10 14h.01M15 6h.01M18 9h.01"/>',
  tree: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8"/>',
  send: '<path d="M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.63l-19 6.5a.5.5 0 0 0-.02.93l7.93 3.18a2 2 0 0 1 1.11 1.11z"/><path d="m21.85 2.15-10.94 10.94"/>',
  eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
};
const ic = (k, cls = "gi") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="url(#cupGold)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MORE[k] ?? ICON_PATHS[k] ?? ""}</svg>`;
const GOLD = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="cupGold" gradientUnits="userSpaceOnUse" x1="4" y1="2" x2="20" y2="22">
  <stop offset="0" stop-color="#fff3c4"/><stop offset=".45" stop-color="#f4c36a"/><stop offset="1" stop-color="#b07a22"/></linearGradient></defs></svg>`;
// «عملة التحالف»'s own coin (the owner, 19 Dec 2026: «تحط ايقونه للعملات تكون واضحه»): a navy coin with a gold rim and a gold shield
// (the dinar is all gold with «د»); each drawing has its own gradient ids
let coinN = 0;
function coinSvg(cls = "coinIc") {
  const k = "ac" + ++coinN;
  return `<svg class="${cls}" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="${k}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2bd"/><stop offset=".5" stop-color="#e9b949"/><stop offset="1" stop-color="#a4701c"/></linearGradient>
    <radialGradient id="${k}b" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#4069b0"/><stop offset="1" stop-color="#12234a"/></radialGradient></defs>
    <circle cx="16" cy="16" r="15" fill="url(#${k}g)" stroke="#8a5d15" stroke-width=".8"/><circle cx="16" cy="16" r="12" fill="url(#${k}b)" stroke="#7a5212" stroke-width=".8"/>
    <path d="M16 7.3l6.2 2.3v4.9c0 4.5-2.7 7.2-6.2 8.7-3.5-1.5-6.2-4.2-6.2-8.7V9.6z" fill="url(#${k}g)" stroke="#7a5212" stroke-width=".6"/>
    <path d="M16 10.9l1.15 2.35 2.6.35-1.9 1.8.47 2.55L16 16.75l-2.32 1.2.47-2.55-1.9-1.8 2.6-.35z" fill="#14254a"/></svg>`;
}
const li = (k, html) => `<li>${ic(k, "gi li")}<span>${html}</span></li>`;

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
cup.innerHTML = `<img src="${BASE}mark.svg" alt="">البطولة<span class="cupClock" hidden></span>`;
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
  try { frame.contentDocument?.dispatchEvent(new Event("visibilitychange")); } catch { /* not loaded yet */ } // it asks at once (it rests while closed)
}
function unzoom() {
  const v = document.querySelector("meta[name=viewport]");
  if (!v || !globalThis.visualViewport || visualViewport.scale < 1.01) return;
  const c = v.content; v.content = c + ", minimum-scale=1"; requestAnimationFrame(() => { v.content = c; });
}
function closeCenter() { center.hidden = true; document.body.classList.remove("cup-open"); unzoom(); readGate(); }
cup.onclick = () => { sfx.tap(); hub("cup"); };

// «أنشئ تحالفك» under the cup until the alliance is complete: pay in the Telegram bot, the developer confirms it
const make = document.createElement("button");
make.id = "joufMake"; make.type = "button"; make.hidden = true;
make.innerHTML = '<span class="makeText">أنشئ تحالفك</span><span class="cupClock" hidden></span>';
$("game").append(make);

// ---------- the two dates on the buttons (the owner, 19 Dec 2026: «أيقونة البطولة وأيقونة أنشئ فريقك أبي يكون عليهم وقت … بالأيام
// وبساعات»; «بداية القرعة يوم الثلوث، القرعة وتقفل التسجيل»): «أنشئ تحالفك» counts down to the day alliances open, «البطولة» to the
// draw (registration closes then); the server's cupDates ----------
let dates = null, skew = 0; // {coins, ally, draw}; the server's clock minus the phone's
let coin = null; // «عملة التحالف»: {n, team: {name, atk, def} | null, up: [prices], step, moneyCost, money, bot}
const nowMs = () => Date.now() + skew;
const AR = (n) => Number(n).toLocaleString("ar-EG");
const days = (d) => (d === 1 ? "يوم" : d === 2 ? "يومين" : d <= 10 ? `${AR(d)} أيام` : `${AR(d)} يوم`);
const hours = (h) => (h === 1 ? "ساعة" : h === 2 ? "ساعتين" : h <= 10 ? `${AR(h)} ساعات` : `${AR(h)} ساعة`);
function left(ms, long = false) { // the chip: «٨ أيام ٥س», «٥س ١٢د», «١٢:٠٥»; long: «٨ أيام و٥ ساعات»
  const m = Math.max(0, Math.floor(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mi = m % 60;
  if (long) return d ? `${days(d)}${h ? ` و${hours(h)}` : ""}` : h ? `${hours(h)}${mi ? ` و${AR(mi)} دقيقة` : ""}` : `${AR(Math.max(1, mi))} دقيقة`;
  if (d) return `${days(d)}${h ? ` ${AR(h)}س` : ""}`;
  if (h) return `${AR(h)}س ${AR(mi)}د`;
  const sec = Math.max(0, Math.floor(ms / 1000) % 60);
  return `${AR(mi)}:${String(sec).padStart(2, "0").replace(/\d/g, (x) => AR(+x))}`;
}
const day = (at) => new Date(at).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
const dayOnly = (at) => new Date(at).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long" });
const timeOnly = (at) => "الساعة " + new Date(at).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh", hour: "numeric", minute: "2-digit" });
const early = () => !!dates && nowMs() < dates.ally && me()?.plot !== DEV_PLOT; // before alliances open (the developer's town tries early)
function clocks() {
  if (!dates) return;
  const t = nowMs(), put = (btn, at, label) => {
    const c = btn.querySelector(".cupClock"), on = at > t;
    c.hidden = !on; if (on) { c.innerHTML = `${ic("⏳", "gi clk")}${left(at - t)}`; c.title = `${label} ${day(at)}`; }
    btn.classList.toggle("ticking", on);
  };
  put(cup, dates.draw, "القرعة");
  put(make, dates.ally, "يفتح إنشاء التحالفات");
  if (sheetOpen("cupHub") || sheetOpen("cupCoin")) document.querySelectorAll("#cupHub [data-left], #cupCoin [data-left]").forEach((e) => { const at = +e.dataset.left; e.textContent = at > t ? `باقي ${left(at - t, true)}` : e.dataset.done; });
  if (sheetOpen("cupCoin") && dates.coins && !document.querySelector("#cupCoin .coinBuy.off") !== t >= dates.coins) coinSheet(); // the link lights up on its time
  setTimeout(clocks, [dates.coins, dates.ally, dates.draw].some((at) => at > t && at - t < 3600000) ? 1000 : 30000);
}
const sheetOpen = (id) => !!document.getElementById(id) && !$("sheet").hidden;

// ---------- the small screen behind both buttons (the owner, 19 Dec 2026: «اللي يضغط على أيقونة البطولة أو أيقونة إنشاء التحالف،
// تطلع له … خيار التعليمات للبطولة»): the two dates, the guide, and the way in ----------
function dateCards() {
  if (!dates) return "";
  const t = nowMs(), card = (icon, name, at, done) => `<div class="hubDate ${at > t ? "" : "done"}"><i>${icon}</i><b>${name}</b><span>${dayOnly(at)}</span><small>${timeOnly(at)}</small>
    <em data-left="${at}" data-done="${done}">${at > t ? `باقي ${left(at - t, true)}` : done}</em></div>`;
  return `<div class="hubDates">${dates.coins ? card(coinSvg("coinIc"), "يفتح شراء عملة التحالف", dates.coins, "✓ مفتوح الحين") : ""}${card(ic("🛡"), "يفتح إنشاء التحالفات", dates.ally, "✓ مفتوح الحين")}${card(ic("dice"), "تقفل التسجيل وتبدأ القرعة", dates.draw, "✓ صارت")}</div>`;
}
function hub(from) {
  const lock = early(), pay = from === "make" && gate && !gate.paid && !lock;
  sheet(`<div id="cupHub">${GOLD}<div class="hubTop"><img src="${BASE}mark.svg" alt=""><div><h2>دوري أبطال الجوف</h2><small>تحالفين يتواجهون بحرب حقيقية… واللي يصمد يتأهل</small></div></div>
    ${dateCards()}
    ${lock ? `<p class="hubNote">${ic("⏳")}<span>للحين ما فتح إنشاء التحالفات. جهّز ديرتك ودفاعاتها من الحين، واتفق مع اللي بيلعب معك.</span></p>` : ""}
    <div class="hubActs">
      <button type="button" class="hubGuide" id="hubGuide"><b>${ic("📖")}شرح البطولة</b><small>كل شي ببساطة: دقيقتين وتفهمها</small></button>
      ${lock ? "" : pay ? `<button type="button" class="hubGo" id="hubPay">${ic("🛡", "gi dark")}أنشئ تحالفك</button>` : `<button type="button" class="hubGo" id="hubIn">${ic("🏆", "gi dark")}ادخل البطولة</button>`}
    </div></div>`, "cupHub");
  $("hubGuide").onclick = () => { sfx.tap(); guide(); };
  if ($("hubIn")) $("hubIn").onclick = () => { sfx.tap(); closeSheet(); openCenter(); };
  if ($("hubPay")) $("hubPay").onclick = () => { sfx.tap(); paySheet(); };
}
NAME_KEEP.add("cupHub"); NAME_KEEP.add("cupGuide");
// «تشرح فيها جميع التفاصيل … القوائم، الأزرار، كل شيء … بشكل بسيط ومبسط وسهل وحلو ممتع … يجذبه»
function guide(to) {
  const step = (n, t, d) => `<li><i>${AR(n)}</i><div><b>${t}</b><span>${d}</span></div></li>`;
  const btn = (icon, t, d) => `<div class="gBtn"><i>${ic(icon)}</i><b>${t}</b><span>${d}</span></div>`;
  const sec = (icon, t, body, cls = "", id = "") => `<section class="gSec ${cls}"${id ? ` id="${id}"` : ""}><h3><i>${icon.startsWith("<") ? icon : ic(icon)}</i>${t}</h3>${body}</section>`;
  const C = coin || { up: [15, 30, 60, 120, 240], step: 2, moneyCost: 20, money: 1000000, founder: 50 }, NFg = (n) => Number(n).toLocaleString("ar-EG");
  sheet(`<div id="cupGuide">${GOLD}
    <div class="gHero" style="background-image:linear-gradient(180deg,#0b162a10,#0b162aee),url(${BASE}hero.webp)"><img src="${BASE}mark.svg" alt="">
      <h2>دليل دوري أبطال الجوف</h2><p>كل اللي تحتاجه عشان ترفع الكأس</p></div>

    ${sec("🏆", "وش هي البطولة؟", `<p>بطولة خروج المغلوب بين تحالفات الجوف. كل تحالف <b>ديرتين</b> (أو ديرة وحدة لو تبي تلعب بروحك).
      تتواجهون <b>بحرب حقيقية على دياركم</b> بصواريخكم وطياراتكم وسفنكم، واللي يكسب يتأهل للدور اللي بعده… لين النهائي.</p>`)}

    ${dates ? sec("📅", "المواعيد", dateCards()) : ""}

    ${sec("🛡", "كيف تشارك؟ أربع خطوات", `<ol class="gSteps">
      ${step(1, "اضغط «أنشئ تحالفك»", "يوديك لبوت التلقرام، اكتب فيه اسم ديرتك.")}
      ${step(2, "ادفع رسوم التحالف", "وأول ما يتأكد دفعك يشتغل لك كل شي.")}
      ${step(3, "سمّ تحالفك وصمّم شعاره", "شكل الدرع، الألوان، الرمز، النجوم، وحتى حروف اسمكم. خله يخوّف. وأول ما تنشئه توصلك <b>٥٠ عملة تحالف</b> هدية.")}
      ${step(4, "ادعُ شريكك", "يجيه طلب وينضم معك ببلاش، ما يدفع شي.")}</ol>`)}

    ${sec("dice", "القرعة", `<p>يوم القرعة يقفل التسجيل، وتنفتح <b>شاشة القرعة</b> قدام الكل مباشر: فوق التحالفات، وتحت جدول المواجهات،
      وكل تحالف ينسحب <b>يطير لمكانه</b> بالجدول.</p><p>التحالفات مصنّفة على قوتها، وبالقرعة تشوف «على أي أساس انصنّفتوا؟».
      وإذا العدد فردي، فيه <b>دور تمهيدي</b> قبل الدور الأول.</p>`)}

    ${sec("⚔", "المواجهة", `<p>كل مواجهة لها <b>يوم وساعة ومدة</b>، ويوصلك تنبيه «موعد…» قبلها. أول ما تبدأ:</p>
      <ul class="gList">${li("🎯", "تضرب ديار خصمك <b>بدون إعلان حرب</b>، والدرع ما يحميهم (ولا يحميك).")}
      ${li("🗺", "تشوف «خريطة المواجهة»: دياركم وديار خصمكم بشكلها الحقيقي، والضربات تطير بينكم مباشر.")}
      ${li("🧱", "تقدر تشيل الركام وتبني عادي وقت المواجهة.")}</ul>`)}

    ${sec("📊", "مين يفوز؟", `<p>نفس حساب الحروب العادية بالضبط:</p>
      <ul class="gList">${li("💥", "كل ديرة لها <b>نسبة ضرر</b> من قيمتها، ونسبة التحالف = متوسط ديرتيه.")}
      ${li("⚡", "توصّل خصمك <b>١٠٠٪</b>؟ تفوز على طول.")}
      ${li("⏱", "خلص الوقت؟ يفوز <b>الأقل ضرر</b>.")}
      ${li("🤝", "تعادل؟ <b>١٥ دقيقة زيادة</b>، وبعدها الاعتراضات تحسمها.")}</ul>
      <p class="gTip">${ic("💡")}<span>الحرب ما تنحسب بعدد الصواريخ، تنحسب بالضرر. دافع زين قبل لا تهاجم!</span></p>`)}

    ${sec("🛠", "بعد المواجهة", `<ul class="gList">${li("✨", "<b>كل شي انضرب يرجع مثل ما كان</b> لحاله، حتى الناس اللي راحوا يرجعون.")}
      ${li("💸", "اللي صرفته يروح: الفلوس والصواريخ والذخيرة والدنانير.")}
      ${li("🪙", "كل ديرة بالتحالف الفايز تاخذ <b>٣ دنانير</b> عن كل فوز.")}</ul>`)}

    ${sec("🔒", "حماية المشاركين", `<p>ديرتك مسجلة بالبطولة؟ <b>محد يقدر يهاجمها</b> برا مواجهتها، وانت بعد ما تهاجم أحد برا البطولة.
      تركيزك كله للبطولة، والحماية تفك بعد ٦ ساعات من خروجك منها.</p>`)}

    ${sec(coinSvg("coinIc"), "عملة التحالف", `<p>عملة خاصة بالبطولة، تشوفها فوق جنب الدينار. تطوّر فيها تحالفك وتاخذ فيها فلوس:</p>
      <ul class="gList">${li("🎁", `<b>${NFg(C.founder || 50)} عملة هدية</b> لمؤسس التحالف أول ما ينشئه (مرة وحدة لكل ديرة).`)}
      ${li("send", `تشتريها من <b>بوت التلقرام</b>: اضغط العملة فوق ← «اشترِ عملات»${dates?.coins ? `. الشراء يفتح <b>${dayOnly(dates.coins)}</b>، ليلة قبل فتح التحالفات` : ""}.`)}
      ${li("⚔", `<b>هجوم التحالف</b>: ضربات تحالفك وقت المواجهة تزيد قوتها.`)}
      ${li("🛡", `<b>دفاع التحالف</b>: الضرر اللي يجي تحالفك وقت المواجهة يخف.`)}
      ${li("💰", `<b>${NFg(C.money)} ريال</b> لديرتك بـ<b>${NFg(C.moneyCost)} عملة</b>.`)}</ul>
      <div class="gUp"><div><b>المستوى</b><b>الزيادة</b><b>السعر</b></div>${C.up.map((c, i) => `<div><span>${NFg(i + 1)}</span><span>+${NFg((i + 1) * C.step)}٪</span><span>${coinSvg("coinIc sm")}${NFg(c)}</span></div>`).join("")}</div>
      <p class="gTip">${ic("💡")}<span>الهجوم والدفاع نفس الأسعار. التطوير للتحالف كله: أي عضو يطوّر، ينفع الكل. ويشتغل بمواجهات البطولة بس، مو بالحروب العادية.</span></p>`, "", "gCoin")}

    ${sec("👑", "الجوائز والألقاب", `<p>البطل والوصيف ونص النهائي ياخذون <b>ريالات ودنانير ولولو</b>… وفوقها لقب يلمع جنب ديرتك بالشات طول العمر:</p>
      <div class="gTitles"><span class="cup-title t0">🏆 بطل الجوف S1</span><span class="cup-title t1">🏅 وصيف الجوف S1</span><span class="cup-title t2">🏅 نخبة الجوف S1</span></div>`, "gGold")}

    ${sec("📱", "أزرار مركز البطولة", `<p>تحت بالشريط:</p><div class="gBtns">
      ${btn("🏠", "الرئيسية", "نشرة البطولة، المواعيد، وآخر الأخبار")}
      ${btn("📡", "مباشر", "المواجهات الشغالة الحين وتتابعها")}
      ${btn("🎯", "العمليات", "غرفة عمليات مواجهتك: «ادخل ديرته وهاجم»، «تابعها»، «أصلح الكل»، و«التسليح» تشري وتضيف أسلحتك")}
      ${btn("🛡", "تحالفي", "تحالفك وشعاره وشريكك والدعوات")}
      ${btn("dice", "القرعة", "شاشة القرعة يوم القرعة")}
      ${btn("tree", "الشجرة", "طريقكم للنهائي دور بدور")}</div>
      <p>ومن <b>«المزيد»</b>:</p><div class="gBtns">
      ${btn("👥", "التحالفات", "كل المشاركين وشعاراتهم")}
      ${btn("⚔", "المواجهات", "كل المواجهات ومواعيدها ونتايجها")}
      ${btn("📈", "الإحصائيات", "مين أكثر واحد ضرب ومين أكثر واحد صد")}
      ${btn("eye", "التوقعات", "توقّع مين يفوز قبل كل مواجهة")}
      ${btn("🏅", "الجوائز", "وش ياخذ البطل والوصيف ونص النهائي")}
      ${btn("📜", "سجل الأبطال", "أبطال المواسم اللي فاتت")}
      ${btn("📖", "القوانين", "القوانين كاملة بالتفصيل")}</div>
      <p>وفوق باللعبة جنب الدينار:</p><div class="gBtns">
      <div class="gBtn"><i>${coinSvg("coinIc")}</i><b>عملة التحالف</b><span>رصيدك، الشراء من البوت، وتطوير الهجوم والدفاع والفلوس</span></div></div>`)}

    <div class="gEnd">${ic("🔥", "gi big")}<b>جاهز؟</b><span>جهّز دفاعاتك، اختر شريكك، وخل اسم ديرتك يلمع بالذهبي.</span>
      <button type="button" class="hubGo" id="gBack">تمام، فهمت</button></div>
  </div>`, "cupGuide");
  $("gBack").onclick = () => { sfx.tap(); hub(); };
  if (to) requestAnimationFrame(() => document.getElementById(to)?.scrollIntoView({ block: "start" }));
}
let gate = null; // {city, paid, bot} until his alliance has two members
// The server's light answer (src/worker.js cupWorld without req): the dates, his coins and the button's few facts. It used to ask
// for the whole cup page every 15 s (about 60 KB, and the server scored every match for it).
async function readGate() {
  let r;
  try { r = await api("/world/cup", { name: me()?.name, secret: me()?.secret }); } catch { return; } // keeps what it shows
  if (r?.dates) { const first = !dates; dates = r.dates; skew = r.now ? r.now - Date.now() : 0; if (first) clocks(); }
  if (r?.coin) { const was = JSON.stringify(coin); coin = r.coin; coinHud(); if (JSON.stringify(coin) !== was && sheetOpen("cupCoin")) coinSheet(); }
  if (!r || (r.open !== false && !("gate" in r))) return;
  const g = r.gate;
  gate = g && g.members < 2 ? { city: g.city, paid: !!g.paid, bot: g.bot } : null;
  make.hidden = !gate;
  make.querySelector(".makeText").textContent = gate?.paid ? "كمّل تحالفك" : "أنشئ تحالفك";
}
make.onclick = () => {
  sfx.tap(); if (!gate) return;
  hub("make");
  readGate().then(() => { if (gate?.paid && sheetOpen("cupHub") && $("hubPay")) hub("make"); }); // paid a moment ago: the way in
};
function paySheet() {
  if (gate.paid) { openCenter(); return; }
  sheet(`<div id="joufPay"><h2>أنشئ تحالفك</h2>
    <p>البطولة تنفتح لك بعد ما تنشئ تحالفك:</p>
    <ol><li>اضغط الزر تحت وادخل بوت التلقرام</li><li>اكتب اسم ديرتك هناك: <b>«${esc(gate.city)}»</b></li><li>ادفع رسوم إنشاء التحالف</li>
      <li>بعد ما يتأكد الدفع افتح البطولة: تسمّي تحالفك وتختار شعاره وتدعو عضوك، وتوصلك <b>٥٠ عملة تحالف</b> هدية</li></ol>
    <a class="payGo" href="${esc(gate.bot)}" target="_blank" rel="noopener noreferrer">أنشئ تحالفك عبر التلقرام</a>
    <small>عندك دعوة من تحالف؟ افتح البطولة وانضم بدون دفع.</small></div>`, "cupPay");
}

// ---------- «عملة التحالف» (the owner, 19 Dec 2026: «ابي نضيف عمله اسمه عمله التحالف وابيها تكون له تطويرات … زيادة نسبه الهجوم …
// زيادة نسبه الدفاع … فلوس بعملات التحالف»; «تحط عمله التحالفات عند ايقونه الدينار فوق»; the bot's link «يصير شفاف لين الليله اللي
// قبل انشاء التحالف بيوم»). The coins live on the game's server (src/worker.js cupCoin), the developer puts them in after the bot ----------
const coinBtn = document.createElement("button");
coinBtn.className = "stat acoin"; coinBtn.id = "statCoin"; coinBtn.type = "button"; coinBtn.setAttribute("aria-label", "عملة التحالف");
coinBtn.innerHTML = `${coinSvg()}<b id="sCoin">٠</b>`;
(function placeCoin() {
  const d = $("statDinar");
  if (!d) return;
  const stack = document.createElement("div");
  stack.className = "coinStack";
  d.replaceWith(stack); stack.append(d, coinBtn);
})();
const coinHidden = () => document.body.matches(".at-menu, :not(.world), .visiting");
function coinHud() {
  coinBtn.hidden = coinHidden();
  $("sCoin") && ($("sCoin").textContent = AR(coin?.n || 0));
}
new MutationObserver(coinHud).observe(document.body, { attributes: true, attributeFilter: ["class"] });
coinHud();
coinBtn.onclick = () => { sfx.tap(); coinSheet(); readGate(); };
const NF = (n) => Number(n).toLocaleString("ar-EG");
function coinSheet() {
  if (!coin) { sheet(`<div id="cupCoin">${GOLD}<p class="hubNote">${ic("⏳")}<span>نجيب رصيدك…</span></p></div>`, "cupCoin"); return; }
  const t = nowMs(), open = !dates?.coins || t >= dates.coins, n = coin.n || 0, team = coin.team, P = coin;
  const bar = (k, name, what) => {
    const lvl = team?.[k] || 0, max = P.up.length, cost = P.up[lvl], full = lvl >= max, can = team && !full && n >= cost;
    return `<div class="upCard"><div class="upHead"><i>${ic(k === "atk" ? "⚔" : "🛡")}</i><div><b>${name}</b><small>${what}</small></div><em>+${NF(lvl * P.step)}٪</em></div>
      <div class="upBar">${P.up.map((c, i) => `<span class="${i < lvl ? "on" : ""}"><b>+${NF((i + 1) * P.step)}٪</b><small>${NF(c)}</small></span>`).join("")}</div>
      <button type="button" class="upGo" data-up="${k}" ${can ? "" : "disabled"}>${full ? "✓ وصلت لأعلى مستوى" : !team ? "تحتاج تحالف عشان تطوّره"
        : `طوّر لـ +${NF((lvl + 1) * P.step)}٪ <span class="price">${coinSvg("coinIc sm")}${NF(cost)}</span>`}</button></div>`;
  };
  sheet(`<div id="cupCoin">${GOLD}
    <div class="coinTop">${coinSvg("coinIc big")}<div><h2>عملة التحالف</h2><p><b class="coinN">${NF(n)}</b> عملة عندك</p></div></div>
    ${open ? `<a class="coinBuy" href="${esc(P.bot)}" target="_blank" rel="noopener noreferrer">${ic("send", "gi dark")}اشترِ عملات من بوت التلقرام</a>
      <small class="coinHint">اكتب اسم ديرتك بالبوت، وبعد الدفع توصلك العملات هنا.</small>`
      : `<span class="coinBuy off" aria-disabled="true">${ic("send", "gi dark")}اشترِ عملات من بوت التلقرام</span>
      <small class="coinHint">${ic("⏳")}يفتح الشراء ${day(dates.coins)}<br><b data-left="${dates.coins}" data-done="مفتوح الحين">باقي ${left(dates.coins - t, true)}</b></small>`}
    <h3 class="coinH">${ic("🏆")}طوّر تحالفك${team ? ` <small>«${esc(team.name)}»</small>` : ""}</h3>
    ${team ? "" : `<p class="hubNote">${ic("🔒")}<span>التطويرات للتحالف كله: أنشئ تحالفك (وتاخذ ${NF(P.founder || 50)} عملة هدية) أو انضم لتحالف، وبعدها أي عضو يطوّره بعملاته.</span></p>`}
    ${bar("atk", "هجوم التحالف", "ضربات تحالفك بالمواجهة تزيد قوتها")}
    ${bar("def", "دفاع التحالف", "الضرر اللي يجي تحالفك بالمواجهة يخف")}
    <div class="upCard money"><div class="upHead"><i>${ic("💰")}</i><div><b>فلوس لديرتك</b><small>تنضاف لميزانيتك على طول</small></div></div>
      <button type="button" class="upGo" data-up="money" ${n >= P.moneyCost ? "" : "disabled"}>${NF(P.money)} ريال <span class="price">${coinSvg("coinIc sm")}${NF(P.moneyCost)}</span></button></div>
    <button type="button" class="hubGuide" id="coinGuide"><b>${ic("📖")}شرح البطولة والعملة</b></button>
  </div>`, "cupCoin");
  $("coinGuide").onclick = () => { sfx.tap(); guide("gCoin"); };
  document.querySelectorAll("#cupCoin [data-up]").forEach((b) => (b.onclick = async () => {
    if (!b.classList.contains("sure")) { sfx.tap(); b.classList.add("sure"); b.dataset.was = b.innerHTML; b.innerHTML = "متأكد؟ اضغط مرة ثانية"; setTimeout(() => { if (b.isConnected && b.classList.contains("sure")) { b.classList.remove("sure"); b.innerHTML = b.dataset.was; } }, 3500); return; }
    b.disabled = true;
    try {
      const r = await api("/world/cup", { name: me()?.name, secret: me()?.secret, coin: b.dataset.up }, { readError: true });
      if (r.coin) { coin = r.coin; coinHud(); }
      if (r.error) toast(r.error, "bad");
      else { sfx.coin?.(); toast(b.dataset.up === "money" ? `وصلك ${NF(r.money)} ريال` : "تطوّر تحالفك ✓"); if (r.money) warPoll(true); }
    } catch { toast("ما قدرت أوصل للسيرفر، حاول مرة ثانية", "bad"); }
    if (sheetOpen("cupCoin")) coinSheet();
  }));
}
NAME_KEEP.add("cupCoin");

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
setInterval(() => { if (worldMode && playing && center.hidden && !document.hidden) readGate(); }, 30000);
