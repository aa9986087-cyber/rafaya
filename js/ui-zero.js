// «ساعة الصفر»: the wars of al-Jouf open for everyone at the same moment, set on the server. Until then a
// countdown (days of al-Jouf, and the real clock to the second) shows in the town; at zero a grand official
// announcement opens the war. The general-truce trailer plays when opening the game.
import { $, ar, arrange, sheetFor, store, worldMode, worldNow, worldDate } from "./main.js";
import { maybeWhatsNew, wnSeen } from "./ui-whatsnew.js";
import { JOUF_DAY } from "./war.js";
import { sfx, warSfx, warMusic } from "./sound.js";
import { warGuide } from "./ui-warguide.js";
import { WARX } from "./ui-war.js";
import { warCardSheet } from "./ui-warcard.js";

export const ZERO = { at: 0, timer: 0, shown: false };
const INTRO = "rafaya-war-intro-v1", SEEN = "rafaya-war-open-seen-";
const pad2 = (n) => String(n).padStart(2, "0");
/** The time left, split for the display: days of al-Jouf, and the real hours, minutes and seconds. */
function left(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { jouf: Math.ceil(ms / JOUF_DAY), h: Math.floor(s / 3600), m: Math.floor(s / 60) % 60, s: s % 60 };
}
const clock = (l) => ar(`${pad2(l.h)}:${pad2(l.m)}:${pad2(l.s)}`);

/** The server's zero hour (from the world clock or the war state). */
export function setWarOpen(at) {
  at = Number(at) || 0;
  if (at === ZERO.at) return;
  ZERO.at = at;
  zeroChip();
}
/** «نهاية الهدنة» (the owner, 7 Dec 2026): a small countdown in the town until the general truce ends. */
const TRUCE = { at: 0, timer: 0 };
export function setTruceEnd(at) {
  at = Number(at) || 0;
  if (at === TRUCE.at) return;
  TRUCE.at = at; truceChip();
}
function truceChip() {
  let el = $("truceChip");
  clearInterval(TRUCE.timer);
  if (!(TRUCE.at > worldNow())) { el?.remove(); return; }
  if (!el) {
    el = document.createElement("div"); el.id = "truceChip"; el.className = "zero-chip truce-chip";
    const goal = document.getElementById("goal");
    if (goal) goal.after(el); else document.body.append(el);
  }
  const draw = () => {
    const ms = TRUCE.at - worldNow();
    if (ms <= 0) { TRUCE.at = 0; truceChip(); return; }
    el.hidden = !worldMode;
    el.innerHTML = `<i>🕊️</i><span><small>نهاية الهدنة</small><b>${clock(left(ms))}</b></span>`;
  };
  draw(); TRUCE.timer = setInterval(draw, 1000);
}
/** Right after entering one's town: its notices, then the countdown or the announcement. */
export function zeroEnter() {
  if (!worldMode || globalThis.RAFAYA_TRIAL_QUIET) return; // the trial: the notices stay in their menus
  const next = () => friendsNotice(() => clockNotice(() => warNotice(() => milNotice(() => { if (ZERO.at > worldNow()) zeroSheet(); else { maybeAnnounce(); updatesOnEnter(); } }))));
  if (globalThis.RAFAYA_PREVIEW && !store.get(INTRO)) { store.set(INTRO, "1"); playIntro(next); } else next();
}

/**
 * The owner (28 Nov 2026): what changed shows by itself, once per update, when the player comes into the world
 * («النشرة ← التحديثات», the same list), after any announcement on the screen has been closed.
 */
function updatesOnEnter(tries = 0) {
  if (!worldMode || wnSeen("world") || tries > 20) return;
  if (arrange || document.querySelector(".zero-ann") || $("introVid") || WARX.scene || (sheetFor && !["warroom", "war", "inspect"].includes(sheetFor))) { setTimeout(() => updatesOnEnter(tries + 1), 1500); return; }
  maybeWhatsNew(); // the update's explainer pages first (when it has them), then what changed
}

// ---------- the owner's word from the heart (5 Dec 2026): the game stays in the game, once for every player ----------
const FRIENDS_NOTICE = "rafaya-notice-friends-v1";
function friendsNotice(done) {
  if (store.get(FRIENDS_NOTICE) || !worldMode) { done?.(); return; }
  store.set(FRIENDS_NOTICE, "1");
  const el = document.createElement("div");
  el.className = "zero-ann notice"; el.id = "friendsNotice";
  el.innerHTML = `<div class="za-card"><div class="za-seal"><b>🤍</b></div><small class="za-kicker">من إدارة الجوف</small>
      <h2>كلمة من القلب</h2>
      <p>يا شباب الجوف،<br>الرافعية لعبة، وانسوت عشان <b>نضحك ونستانس ونسولف</b> مع بعض.</p>
      <p>الحروب والمكافآت والمطلوبين والاستسلام كلها حماس ومقالب داخل اللعبة. اللي يهزمك اليوم ممكن يصير حليفك بكرة، واللي حط على راسك مكافأة يمكن هو اللي يفزع لك بالحرب الجاية. هذي حلاوتها.</p>
      <p>بس اللي برا اللعبة أغلى من أي مدينة ومن أي وسام: <b>أخوك وولد عمك وخويك وجارك</b>. ما يصير صاروخ وهمي يخرب علاقة حقيقية، ولا دينار من دنانير الجوف يسوى زعل أحد.</p>
      <div class="nt-box"><b>فخلونا نتفق:</b><p>• <b>اللي يصير بالجوف يبقى بالجوف.</b> هاوش بالشات، هدد بغرفة العمليات، حط مكافأة على راس خصمك… وإذا طلعت من اللعبة ارجع أخو وصاحب.<br>• <b>الخسارة بالحرب مو إهانة.</b> حتى أكبر الدول تنهزم، وكل حرب لها جولة ثانية.<br>• <b>إذا زعلت من أحد،</b> طلّعها بالحرب ونتقابل بالميدان، مو برا.<br>• <b>اضحكوا على أنفسكم قبل غيركم.</b> المدينة اللي تطيح تنبني من جديد، بس القلوب إذا زعلت صعب ترجع.</p></div>
      <p>اللعبة بتستمر وفيها أشياء حلوة جاية، وودنا نكمل كلنا مع بعض بالضحك والسوالف.</p>
      <p class="za-wish">الله يحفظكم ويديم المحبة بينكم 🤍</p>
      <div class="za-acts"><button class="btn go" type="button" id="fnOk">أبشر 🤝</button></div></div>`;
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add("on"));
  try { sfx.event(); } catch { /* sound off */ }
  el.querySelector("#fnOk").addEventListener("click", () => { sfx.tap(); el.classList.remove("on"); setTimeout(() => { el.remove(); done?.(); }, 350); });
}

// ---------- the owner's notice before the war: once for every player, on the screen ----------
const NOTICE = "rafaya-notice-war-move-v1";
function warNotice(done) {
  if (store.get(NOTICE) || !worldMode) { done?.(); return; }
  store.set(NOTICE, "1");
  const el = document.createElement("div");
  el.className = "zero-ann notice"; el.id = "warNotice";
  el.innerHTML = `<div class="za-card"><div class="za-seal"><b>📢</b></div><small class="za-kicker">إعلان من الإدارة</small>
      <h2>⚔️ تنبيه لأهل الجوف</h2>
      <p>ساعة الصفر <b>فجر السبت الساعة ٢</b>، وبعدها تنفتح الحرب للكل 🔥</p>
      <div class="nt-box"><b>📍 انتبهوا للجيران!</b><p>كل ما كانت المدينة قريبة منك، ضرباتها توصلك أسرع:<br>🚀 صاروخ الجار يوصلك بـ<b>١٢ ثانية</b> بس<br>🛩️ والمسيّرة بـ<b>٢٥ ثانية</b></p></div>
      <div class="nt-box"><b>🚚 عشان كذا عطيناكم نقلة ببلاش قبل الحرب</b><p>حتى اللي نقل قبل، صار عنده نقلة وحدة جديدة.<br>افتح <b>خريطة الجوف</b> ← اضغط أي أرض فاضية ← <b>«انقل مدينتك هنا»</b>، وكل شي ينتقل معك.<br>واللي مرتاح بديرته، يبقى فيها بكيفه 👍</p></div>
      <div class="nt-box"><b>🛡️ جهّزوا من الحين:</b><p>١. مركز القيادة العسكرية وبطارية دفاع جوي ورادار<br>٢. عبّوا الصواريخ الاعتراضية<br>٣. فعّلوا النائب يعبّي ويصلّح لا غبتوا<br>٤. درع الحماية يحميكم ٣ أيام (وإذا خلص ينفتح لكم بعد ٤ أيام)</p></div>
      <p>📖 كل القوانين في زر «الدليل» تحت «القيادة»</p>
      <p class="za-wish">بالتوفيق للجميع 🤝🏆</p>
      <div class="za-acts"><button class="btn go" type="button" id="ntMap">🗺️ افتح خريطة الجوف</button><button class="btn" type="button" id="ntOk">تمام</button></div></div>`;
  document.body.append(el); warMusic.play(); // the war's message comes with the war theme (the owner)
  requestAnimationFrame(() => el.classList.add("on"));
  try { sfx.event(); } catch { /* sound off */ }
  const close = (then) => { el.classList.remove("on"); setTimeout(() => { el.remove(); then?.(); }, 350); };
  el.querySelector("#ntOk").addEventListener("click", () => { sfx.tap(); close(done); });
  el.querySelector("#ntMap").addEventListener("click", () => { sfx.tap(); close(() => document.getElementById("worldBtn")?.click()); });
}

// ---------- the owner's notice: the clock cheaters' accounts deleted (27 Nov 2026), once for every player ----------
const CLOCK_NOTICE = "rafaya-notice-clock-ban-v1";
const CLOCK_NAMES = [["المندوب1", "دوله الشقيق العظمى 2"], ["هجرة الشيخ موسى", "الرافعيه"], ["مندوب", "هجرة الشيخ يزيد طايس"], ["ابو نخله", "هجرة ابو نخله"], ["المندوب", "دوله الشقيق العظمى"],
  ["محمد خالد الشمري", "الشيخ محمد خالد الشم"], ["هجره الشيخ زياد", "هجره الشيخ زياد مقبل"], ["Waleed", "الرافعيه١"], ["Waleed1", "الرافعيه٠"]];
function clockNotice(done) {
  if (store.get(CLOCK_NOTICE) || !worldMode) { done?.(); return; }
  store.set(CLOCK_NOTICE, "1");
  const el = document.createElement("div");
  el.className = "zero-ann notice"; el.id = "clockNotice";
  el.innerHTML = `<div class="za-card"><div class="za-seal"><b>⛔</b></div><small class="za-kicker">إعلان من الإدارة</small>
      <h2>حذف حسابات المتلاعبين</h2>
      <p>تم حذف حسابات ومدن هؤلاء، لأنهم قدّموا ساعة الجوال عشان ياخذون فلوس بغير حق:</p>
      <div class="nt-box"><p>${CLOCK_NAMES.map(([n, t]) => `• <b>${n}</b> («${t}»)`).join("<br>")}</p></div>
      <div class="nt-box"><b>🔒 الثغرة انسدت</b><p>وقت الجوف صار من السيرفر، وتغيير ساعة الجوال ما يجيب ولا ريال.<br>وكل من يحاول التلاعب باللعبة ينحذف حسابه.</p></div>
      <p class="za-wish">اللعب النظيف هو اللي يرفع مدينتك 🤝</p>
      <div class="za-acts"><button class="btn go" type="button" id="cnOk">تمام</button></div></div>`;
  document.body.append(el); warMusic.play(); // the war's message comes with the war theme (the owner)
  requestAnimationFrame(() => el.classList.add("on"));
  try { sfx.event(); } catch { /* sound off */ }
  el.querySelector("#cnOk").addEventListener("click", () => { sfx.tap(); el.classList.remove("on"); setTimeout(() => { el.remove(); done?.(); }, 350); });
}

// ---------- the owner's notice of the military count by stage: once for every player ----------
const MIL_NOTICE = "rafaya-notice-mil-slots-v1";
function milNotice(done) {
  if (store.get(MIL_NOTICE) || !worldMode) { done?.(); return; }
  store.set(MIL_NOTICE, "1");
  const el = document.createElement("div");
  el.className = "zero-ann notice"; el.id = "milNotice";
  el.innerHTML = `<div class="za-card"><div class="za-seal"><b>🎖️</b></div><small class="za-kicker">إعلان من الإدارة</small>
      <h2>كم مبنى عسكري تقدر تبني؟</h2>
      <div class="nt-box"><p>🏘️ البلدة: <b>٤ مباني</b><br>🏙️ المدينة: <b>٦ مباني</b><br>🏛️ المحافظة: <b>٩ مباني</b><br>🌆 الحاضرة: <b>١٢ مبنى</b><br>👑 الحاضرة الكبرى: <b>١٥ مبنى</b></p></div>
      <div class="nt-box"><b>🎯 وأنت تختار وش تبني</b><p>تبي كلها منصات صواريخ؟ لك.<br>تبي كلها دفاع جوي؟ لك.<br>تبي تخلط؟ لك.<br>(مركز القيادة والمستودع ما ينحسبون)</p></div>
      <p>اللي كان عنده أكثر من عدده، شلنا الزايد ورجّعنا له قيمته <b>ومرة ونص</b> 💰</p>
      <p>💪 كبّر مدينتك يزيد عددك</p>
      <div class="za-acts"><button class="btn go" type="button" id="mnOk">تمام</button></div></div>`;
  document.body.append(el); warMusic.play(); // the war's message comes with the war theme (the owner)
  requestAnimationFrame(() => el.classList.add("on"));
  try { sfx.event(); } catch { /* sound off */ }
  el.querySelector("#mnOk").addEventListener("click", () => { sfx.tap(); el.classList.remove("on"); setTimeout(() => { el.remove(); done?.(); }, 350); });
}

// ---------- the chip in the town: always ticking ----------
function zeroChip() {
  let el = $("zeroChip");
  if (!(ZERO.at > worldNow())) { el?.remove(); clearInterval(ZERO.timer); if (ZERO.at && worldMode) maybeAnnounce(); return; }
  if (!el) {
    el = document.createElement("button"); el.id = "zeroChip"; el.type = "button"; el.className = "zero-chip";
    el.addEventListener("click", () => { sfx.tap(); zeroSheet(); });
    // in the town's top card, under the stage line: it never covers the build bar, its cards or the map
    const goal = document.getElementById("goal");
    if (goal) goal.after(el); else document.body.append(el); warMusic.play(); // the war's message comes with the war theme (the owner)
  }
  const draw = () => {
    const ms = ZERO.at - worldNow();
    if (ms <= 0) { zeroChip(); return; }
    el.hidden = !worldMode;
    const l = left(ms);
    el.innerHTML = `<i>⚔️</i><span><small>ساعة الصفر</small><b>${ar(l.jouf)} يوم · ${clock(l)}</b></span>`;
    const big = $("zeroBig"); // the countdown sheet, if open, ticks too
    if (big) { big.querySelector("[data-z=d]").textContent = ar(l.jouf); big.querySelector("[data-z=h]").textContent = ar(pad2(l.h)); big.querySelector("[data-z=m]").textContent = ar(pad2(l.m)); big.querySelector("[data-z=s]").textContent = ar(pad2(l.s)); }
  };
  draw();
  clearInterval(ZERO.timer); ZERO.timer = setInterval(draw, 1000);
}

// ---------- the countdown, big ----------
export function zeroSheet() {
  const ms = ZERO.at - worldNow();
  if (ms <= 0) { maybeAnnounce(true); return; }
  const l = left(ms);
  $("zeroFull")?.remove();
  const box = document.createElement("div");
  box.id = "zeroFull"; box.className = "zero-full";
  box.innerHTML = `<button type="button" class="zero-x" aria-label="إغلاق">✕</button><div class="zero" id="zeroBig">
      <div class="zero-seal"><i></i><b>⚔️</b></div>
      <h2>صراع الجوف</h2><p class="zero-sub">العد التنازلي لساعة الصفر</p>
      <div class="zero-days"><b data-z="d">${ar(l.jouf)}</b><span>يوم بالجوف</span></div>
      <div class="zero-clock">${[["h", "ساعة", l.h], ["m", "دقيقة", l.m], ["s", "ثانية", l.s]].map(([k, t, v]) => `<div><b data-z="${k}">${ar(pad2(v))}</b><small>${t}</small></div>`).join("<i>:</i>")}</div>
      <p class="zero-when">الحرب تفتح للكل بنفس اللحظة: ${worldDate(ZERO.at).toLocaleString("ar-SA", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}</p>
      <div class="zero-now"><b>وش تسوي الحين؟</b><ul><li>🏗️ ابنِ مركز القيادة والمباني الحربية</li><li>🚀 اشترِ سلاحك وعبّ دفاعك</li><li>📖 اقرأ قوانين الحرب وخطط لأهدافك</li></ul><small>قبل ساعة الصفر: ما فيه إعلان حرب ولا جزية ولا ضربات.</small></div>
      <div class="sheet-actions keep"><button class="btn go block" type="button" id="zGuide">📖 دليل الحرب وقوانينها</button><button class="btn block" type="button" id="zIntro">🎬 شوف إعلان الحرب</button></div>
    </div>`;
  document.body.append(box);
  requestAnimationFrame(() => box.classList.add("on"));
  const close = () => { box.classList.remove("on"); setTimeout(() => box.remove(), 300); };
  box.querySelector(".zero-x").addEventListener("click", () => { sfx.tap(); close(); });
  $("zGuide").addEventListener("click", () => { sfx.tap(); close(); warGuide(); });
  $("zIntro").addEventListener("click", () => { sfx.tap(); close(); playIntro(() => zeroSheet()); });
}

// ---------- the official announcement, at zero ----------
function maybeAnnounce(force) {
  if (!ZERO.at || ZERO.shown || (globalThis.RAFAYA_TRIAL_QUIET && !force)) return; // the trial shows it only when its countdown runs out
  const late = worldNow() - ZERO.at;
  if (!force && (store.get(SEEN + ZERO.at) || late > 3 * JOUF_DAY)) return; // once; and not days later
  if (WARX.scene || $("introVid")) { setTimeout(() => maybeAnnounce(force), 4000); return; }
  ZERO.shown = true; store.set(SEEN + ZERO.at, "1");
  const el = document.createElement("div");
  el.className = "zero-ann"; el.id = "zeroAnn";
  el.innerHTML = `<div class="za-rays"></div><div class="za-card">
      <div class="za-seal"><b>⚔️</b></div>
      <small class="za-kicker">بيان رسمي</small>
      <h2>بدأ صراع الجوف</h2>
      <p>بسم الله الرحمن الرحيم</p>
      <p>إلى أهالي الجوف ومدنها الكرام،<br>نعلن رسميًا أن ساعة الصفر حلّت، وأن أبواب الحرب صارت مفتوحة من هذه اللحظة: إعلان الحرب، والجزية، والضربات، وفق قوانين الحرب.</p>
      <p>احموا مدنكم، وخطّطوا لأهدافكم، والتزموا بالأنظمة. والقائد الحق من يعرف متى يضرب ومتى يصالح.</p>
      <p class="za-wish">مع تمنياتنا لكم بالتوفيق والسلام</p>
      <small class="za-sign">إدارة عالم الجوف</small>
      <div class="za-acts"><button class="btn go" type="button" id="zaGo">⚔️ إلى غرفة العمليات</button><button class="btn" type="button" id="zaRules">📖 القوانين</button><button class="btn" type="button" id="zaOk">تمام</button></div>
    </div>`;
  document.body.append(el); warMusic.play(); // the war's message comes with the war theme (the owner)
  requestAnimationFrame(() => el.classList.add("on"));
  try { warSfx.boom(); setTimeout(() => sfx.era(), 700); } catch { /* sound off */ }
  const close = () => { el.classList.remove("on"); setTimeout(() => el.remove(), 400); };
  el.querySelector("#zaOk").addEventListener("click", () => { sfx.tap(); close(); });
  el.querySelector("#zaRules").addEventListener("click", () => { sfx.tap(); close(); warGuide(); });
  el.querySelector("#zaGo").addEventListener("click", () => { sfx.tap(); close(); document.getElementById("warBtn")?.click(); });
}

// ---------- the trailer ----------
// The owner (8 Dec 2026): right after entering one's own town, once per player (never again once seen), with sound.
const TRAILER_SEEN = "rafaya-truce-trailer-seen";
let primed = null; // a video unlocked by the tap that opened the town, so the trailer may play with its sound
const trailerMedia = (variant) => variant === "countdown" || variant === "open" ? `media/truce-trailer-${variant}.mp4` : null;
const trailerOff = () => globalThis.RAFAYA_PREVIEW || location.protocol === "file:" || !!store.get(TRAILER_SEEN) || document.body.dataset.truceTrailer === "off";
/** The trailer the page was served with (the worker writes it on the page), or null to ask the server. */
function trailerNow() {
  const config = document.body.dataset;
  if (!trailerMedia(config.truceTrailer)) return null;
  const nav = performance.getEntriesByType("navigation")[0], t0 = nav?.responseStart;
  const ended = config.truceLeft && t0 && performance.now() - t0 >= Number(config.truceLeft);
  return trailerMedia(ended ? "open" : config.truceTrailer);
}
// «صراع الجو والبحر» (the owner, 11 Dec 2026) and «دوري أبطال الجوف» (the owner, 18 Dec 2026): each once per player
// on entering one's own town, no skip, before the truce trailer (which waits for the next entry). The newest first;
// one film an entry. Two halves each (the site serves files up to 25 MB), played back to back.
const FILMS = [
  { seen: "rafaya-league-teaser-seen", files: ["media/league-teaser-1.mp4", "media/league-teaser-2.mp4"] },
  { seen: "rafaya-airsea-trailer-seen", files: ["media/air-sea-1.mp4", "media/air-sea-2.mp4"] },
];
const filmNow = () => globalThis.RAFAYA_PREVIEW || location.protocol === "file:" || document.body.dataset.truceTrailer === "off" ? null : FILMS.find((f) => !store.get(f.seen)) || null;
const airseaOff = () => !filmNow();
const primeVideo = (src) => {
  const v = document.createElement("video");
  v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", ""); v.preload = "auto";
  if (src) v.src = src;
  try { const p = v.play(); v.pause(); p?.catch?.(() => {}); } catch { /* fine */ }
  return v;
};
let primedAir = null;
/** Call in the tap that enters the town: a phone lets a video play with sound only after a tap. */
export function primeTrailer() {
  if (!airseaOff()) { if (!primedAir) primedAir = filmNow().files.map(primeVideo); return; } // both halves, so the second plays with its sound too
  if (primed || trailerOff()) return;
  const v = document.createElement("video");
  v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", ""); v.preload = "auto";
  const src = trailerNow();
  if (src) v.src = src;
  try { const p = v.play(); v.pause(); p?.catch?.(() => {}); } catch { /* fine */ }
  primed = v;
}
/** After entering one's own town: the trailer once, then `done`. */
export function playTruceTrailer(done) {
  if (!airseaOff()) {
    const film = filmNow(), [first, second] = primedAir || [];
    primedAir = null;
    playIntro(done, { portrait: true, video: first || null, next: second || film.files[1], seen: () => store.set(film.seen, "1"), load: () => film.files[0] });
    return;
  }
  if (trailerOff()) { done?.(); return; }
  playIntro(done, { portrait: true, video: primed, seen: () => store.set(TRAILER_SEEN, "1"), load: async () => {
    const src = trailerNow();
    if (src) return src;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch("/api/truce-trailer", { cache: "no-store", signal: controller.signal });
      if (!res.ok) return null;
      const { variant } = await res.json();
      return trailerMedia(variant);
    } finally { clearTimeout(timer); }
  } });
  primed = null;
}

/** Full screen, to its end (no skip), sound on when the phone allows (else a button for it); then `done`. */
export function playIntro(done, { load = () => globalThis.RAFAYA_WAR_INTRO || "media/war-intro.mp4", portrait = false, video = null, seen = null, next = null } = {}) {
  if ($("introVid")) return;
  if ($("gameLock")) { done?.(); return; } // the owner locked the game on this player: no film over the lock
  const el = document.createElement("dialog");
  el.className = portrait ? "intro-vid portrait" : "intro-vid"; el.id = "introVid";
  el.setAttribute("aria-label", "مقطع صراع الجوف");
  el.innerHTML = `<i class="iv-wait" aria-hidden="true"></i>${video ? "" : `<video playsinline webkit-playsinline disablepictureinpicture disableremoteplayback preload="auto"></video>`}<button type="button" class="iv-start" hidden>▶ شغّل المقطع</button><button type="button" class="iv-sound" hidden>🔊 شغّل الصوت</button>`;
  el.addEventListener("cancel", (event) => event.preventDefault());
  document.body.append(el);
  if (el.showModal) el.showModal(); else el.setAttribute("open", "");
  if (!portrait) warMusic.play();
  if (video) { video.setAttribute("disablepictureinpicture", ""); video.setAttribute("disableremoteplayback", ""); el.querySelector(".iv-wait").after(video); }
  let v = el.querySelector("video");
  // a second half (a long film in two files): loaded behind the first and started the moment the first ends
  let later = null;
  if (next) {
    later = typeof next === "string" ? primeVideoless(next) : next;
    later.setAttribute("disablepictureinpicture", ""); later.setAttribute("disableremoteplayback", ""); later.preload = "auto";
    later.classList.add("iv-later", "iv-next"); v.after(later);
  }
  const start = el.querySelector(".iv-start"), snd = el.querySelector(".iv-sound");
  let ended = false, timer, position = 0;
  const watch = () => {
    clearTimeout(timer);
    if (!document.hidden && start.hidden) timer = setTimeout(end, 15000);
  };
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", visibility);
    for (const x of [v, later]) if (x) { x.pause(); x.removeAttribute("src"); x.load(); }
    el.classList.add("out");
    setTimeout(() => { el.close?.(); el.remove(); done?.(); }, 350);
  };
  const play = async () => {
    if (ended || document.hidden || !v.getAttribute("src")) return;
    start.hidden = true;
    watch();
    try { await v.play(); }
    catch (error) {
      if (ended || document.hidden) return;
      if (error.name !== "NotAllowedError") { end(); return; }
      if (!v.muted) { v.muted = true; void play(); return; }
      clearTimeout(timer);
      start.hidden = false;
    }
  };
  const visibility = () => {
    if (document.hidden) { clearTimeout(timer); v.pause(); }
    else if (start.hidden) void play();
  };
  v.muted = false; // with its sound at once (the owner, 8 Dec 2026); a phone that refuses: muted, with «🔊 شغّل الصوت»
  const bind = (x) => {
    x.addEventListener("ended", () => {
      if (x !== v || !later) { end(); return; }
      // the first half ended: the second takes its place at once (same sound setting), the first goes
      const first = v; v = later; later = null; position = 0;
      v.muted = first.muted; v.classList.remove("iv-later");
      first.pause(); first.removeAttribute("src"); first.load(); first.remove();
      void play();
    });
    x.addEventListener("playing", () => { if (x !== v) return; seen?.(); el.classList.add("live"); snd.hidden = !v.muted; watch(); });
    x.addEventListener("timeupdate", () => {
      if (x === v && v.currentTime > position) { position = v.currentTime; watch(); }
    });
    x.addEventListener("error", () => { if (x === v) end(); else later = null; }); // a second half that cannot load: the film ends with the first
  };
  bind(v); if (later) bind(later);
  start.addEventListener("click", () => { v.muted = false; void play(); });
  snd.addEventListener("click", () => { v.muted = false; if (later) later.muted = false; snd.hidden = true; void play(); });
  document.addEventListener("visibilitychange", visibility);
  Promise.resolve().then(load).then((src) => {
    if (!src) { end(); return; }
    if (v.getAttribute("src") !== src) v.src = src;
    void play();
  }).catch(end);
}

/** A video for a second half that no tap primed (it may then need «🔊 شغّل الصوت» on some phones). */
function primeVideoless(src) {
  const v = document.createElement("video");
  v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", ""); v.src = src;
  return v;
}

// ---------- a war won ----------
/** The winner's moment: full screen, the banner, the town celebrating (fireworks drawn in CSS, no 3D work). */
export function victoryScreen(enemy, card = null) {
  if ($("victoryBox")) return;
  if (WARX.scene || $("introVid")) { setTimeout(() => victoryScreen(enemy, card), 4000); return; }
  const el = document.createElement("div");
  el.className = "zero-ann win"; el.id = "victoryBox";
  el.innerHTML = `<div class="za-rays"></div>${Array.from({ length: 10 }, (_, i) => `<i class="fw" style="--x:${8 + (i * 37) % 84}%;--y:${10 + (i * 23) % 40}%;--d:${(i * 0.37) % 2.4}s;--c:${["#f2d48a", "#ff8a7d", "#7fe3b0", "#bfe0ff"][i % 4]}"></i>`).join("")}
    <div class="za-card"><div class="za-seal"><b>🏆</b></div><small class="za-kicker">انتهت الحرب</small>
      <h2>النصر لمدينتك!</h2>
      <p>كسرت مدينتك شوكة «${enemy || "العدو"}» وانتهت الحرب بانتصارها.</p>
      <p>رايتها ترفرف فوق الجوف، والنشرة تعلن نصرها للكل، وأهلها يحتفلون. 🎉</p>
      <p class="za-wish">الرضا +١٠ من الفخر · 🎖️ انتصار جديد بسجل مدينتك</p>
      <div class="za-acts"><button class="btn go" type="button" id="vOk">الحمدلله 🏆</button>${card ? `<button class="btn" type="button" id="vCard">📊 بطاقة الحرب</button>` : ""}</div></div>`;
  document.body.append(el); warMusic.play(); // the war's message comes with the war theme (the owner)
  requestAnimationFrame(() => el.classList.add("on"));
  try { sfx.era(); setTimeout(() => sfx.goal(), 900); } catch { /* sound off */ }
  const close = () => { el.classList.remove("on"); setTimeout(() => el.remove(), 400); };
  el.querySelector("#vOk").addEventListener("click", () => { sfx.tap(); close(); });
  el.querySelector("#vCard")?.addEventListener("click", () => { sfx.tap(); close(); warCardSheet(card); });
  setTimeout(() => el.querySelectorAll(".fw").forEach((f) => f.remove()), 9000); // the fireworks stop (no endless work)
}
