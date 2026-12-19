import { helpButton, helpCard, helpHeading } from "./ui-help.js";
// «صراع الجوف» on the game's side: the command, relations, targeting, scenes, war damage.
// Moved out of js/main.js as it was (nothing changed in it); main.js and the modules import each other's names.
import { ROOM, feedSheet, roomAfterScene, warRoom, warRoomBadge, dinarWaitText } from "./ui-warroom.js";
import { LIVE, api, me, saveRequests, worldSync } from "./ui-online.js";
import { $, A, S, ar, arrange, closeSheet, fine, heavyTown, inspect, launchStage, leaveVisit, money, playing, setTool, sheet, sheetFor, showVisit, store, visitRedraw, visitTown, visiting, warApply, world, worldMode, syncWorldTime, worldNow, worldDate } from "./main.js";
import { NAVY_SHOT } from "./port.js";
import { HEAVY_ON, reloadText, REL_ICONS, REL_NAMES, TARGETS, THREATS, WAR, WEAPONS, WEAPON_IDS, blastArea, canTarget, damageState, eraGap, flightMs, milStat, minutesText, relActions, repairCostOf, repairMsOf, targetText, warFactor, weaponBlocker, kindSum, rubbleCostOf, rubbleMsOf, isHeavy, weaponPrice, weaponFee, PLANES } from "./war.js";
import { filmSound, filmAudioEnd, sfx, warSfx } from "./sound.js";
import { crumb } from "./crumbs.js";
import { namefixSheet, townRemoved } from "./ui-account.js";
import { FIX, floatAt, row, toast } from "./ui-build.js";
import { addPosts, recordsSheet, WNEWS } from "./ui-news.js";
import { MEDALS } from "./war.js";
import { medalSvg } from "./icons.js";
import { JOUF } from "./jouf.js";
import { planeIcon } from "./ui-air.js";
import { warCardSheet } from "./ui-warcard.js";
import { B, DEV_PLOT, CITY_MILESTONE, ERAS, GREATER_CITY_STAGE, MAP_SIZE as N, MIL, WORLD, worldXY } from "./data.js";
import { WAR_LOCK, idx, levelName } from "./sim.js";

/**
 * «الدولة تحارب الدول والحاضرة الكبرى بس» (the server's stateBlock, js/jouf-server.js), read from al-Jouf's states:
 * why a war cannot be started between these two, or "".
 */
export function stateGapText(myPlot, myEra, plot, era, tags = WARX.st?.jouf?.tags || {}) {
  const sa = !!tags[myPlot], sb = !!tags[plot];
  if (sa === sb || sa && (era || 0) >= GREATER_CITY_STAGE || sb && (myEra || 0) >= GREATER_CITY_STAGE) return "";
  return sa ? "الدولة تحارب الدول والحاضرة الكبرى بس" : "هذي دولة: تحاربها الدول والحاضرة الكبرى بس";
}
export const WARX = {
  st: null,          // the last state from the server
  polled: 0,         // when it was asked (ms)
  busy: false,
  targeting: null,   // { plot, town, owner, era, list, sel } while choosing a building in an enemy town
  scene: null,       // { op, kind } while a war scene plays
  watched: new Set(), // operations whose result was already shown
  filmSkip: new Set() // a plane or warship film skipped before it landed: only its report when it lands
};
export const warKey = (k) => `rafaya-war-${k}-${me()?.plot ?? "x"}`;
export const warSeen = () => Number(store.get(warKey("seen")) || 0);
export const warPlayed = () => new Set(JSON.parse(store.get(warKey("played")) || "[]"));
export const markPlayed = (id) => { const s = warPlayed(); s.add(id); store.set(warKey("played"), JSON.stringify([...s].slice(-80))); };
export const warReq = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e8).toString(36)}`;
export const warNow = () => worldNow();
export const fmtLeft = (ms) => minutesText(Math.max(1000, ms));
export const secLeft = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 90 ? minutesText(s * 1000) : `${ar(s)} ث`; };
/** What a war request answers when the phone got no answer at all (no net, or none within 20 s). */
export const NET_ERR = "ما قدرت أوصل للسيرفر: جرّب بعد شوي";
/** A sheet that could not load its state: says why, with a button to try again (`retry` opens the sheet again). */
export function netFailSheet(title, key, retry) {
  sheet(`<h2>${title}</h2><div class="need">ما قدرت أوصل للسيرفر: يا النت انقطع لحظة، يا الخادم تأخر بالرد.</div>
    <div class="sheet-actions keep"><button class="btn go block" type="button" id="netRetry">حاول مرة ثانية</button></div>`, key);
  $("netRetry")?.addEventListener("click", () => { sfx.tap(); retry(); });
}
/** A war request to the server (always as you, with your secret). Returns the answer ({ error } when refused). */
export async function warApi(action, body = {}) {
  const id = me();
  if (!id || id.plot == null) return { error: "سجّل وأسس مدينتك بعالم الجوف أول" };
  if (action !== "state" && worldMode && (visiting?.home ?? S).world?.syncConflict) return { error: "مدينتك قيد المزامنة، جرّب بعد شوي" };
  try { return await api(`/world/war/${action}`, { name: id.name, secret: id.secret, ...body }); } catch (e) { return { error: e.message === "maintenance" ? "عالم الجوف تحت الصيانة" : NET_ERR }; }
}
/** The buildings as the server last saw them: when they (or the money) changed, send the town before any war action (the server only trusts what it has). */
export const warTownKey = (s) => `${s.era}|${s.tiles.map(({ t, b }) => b
  ? [t, b.id, b.lvl, b.build > 0 ? "b" : "", b.rot || 0, b.n || 1, b.monument || ""].join(":") : t[0]).join(",")}`;
export async function warSyncNow(money = true) {
  const home = visiting ? visiting.home : S, id = me();
  if (!worldMode || arrange || id?.plot == null || home?.world?.plot !== id.plot) return;
  // the server pays from the budget it last saw: send the town again when the buildings or the money changed
  const sent = () => WARX.syncTown === home && warTownKey(home) === WARX.syncKey && (!money || Math.round(home.money) === WARX.syncMoney);
  if (sent()) return;
  // a send already on its way (entering the town sends it): wait for it, and send again only if the town changed since
  // (12 Dec 2026: a second full send was queued behind the first at every entry, and the war's state waited for both)
  const busy = saveRequests.get(home);
  if (busy) { await (busy.next ?? busy.task); if (sent()) return; }
  await worldSync(true);
}
/** An apology in the middle of the screen: what went wrong (our mistake) and what was given back. 30 seconds, or «تمام». */
export function apologyBox(n, onClose) {
  document.getElementById("apology")?.remove();
  const el = document.createElement("div");
  el.id = "apology"; el.className = "apology";
  const milestone = n.kind === "cityMilestone";
  if (milestone) {
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", CITY_MILESTONE.title);
  }
  el.innerHTML = n.kind === "miltrim" && n.reset ? `<div class="apology-card"><div class="apology-ic">${n.title ? "🎖️" : "🏰"}</div><h2>${n.title || "الأسعار الجديدة للأسلحة المدمّرة والحصن"}</h2>
    <p>${n.text}</p>
    <div class="apology-back">رجّعنا لك كل اللي دفعته<b>+${money(n.amount || 0)} ريال</b></div>` : n.kind === "miltrim" ? `<div class="apology-card"><div class="apology-ic">🎖️</div><h2>النظام العسكري الجديد</h2>
    <p>صار لكل مرحلة عدد مباني عسكرية: البلدة ٣، المدينة ٥، المحافظة ٧، الحاضرة ٩، والحاضرة الكبرى ١١.</p>
    <p>مدينتك ${ERAS[n.era]?.name || ""} وكان عندها أكثر من ${ar(n.max || 0)}، فشلنا الزايد: <b>${(n.trim || []).map((b) => B[b.id]?.name).join("، ")}</b></p>
    <div class="apology-back">رجّعنا لك قيمته ومرة ونص<b>+${money(n.amount || 0)} ريال</b></div>
    <p class="hint">وتقدر تختار وش تبني بعدده: منصات، قواعد، رادارات، بطاريات… وكبّر مدينتك يزيد عددك 💪</p>` : milestone || n.kind === "gift" ? `<div class="apology-card"><div class="apology-ic">${milestone ? "🎉" : "🎁"}</div><h2>${milestone ? CITY_MILESTONE.title : n.title || "هدية من إدارة الجوف"}</h2>
    <div class="apology-back">وصلتك هدية<b>+${money(n.amount || 0)} ريال</b></div>
    ${n.text ? `<p>«${n.text.replace(/[<>]/g, "")}»</p>` : ""}
    ${milestone ? `<p><bdi>— ${CITY_MILESTONE.signature}</bdi></p>` : n.sign ? `<p><bdi>— ${String(n.sign).replace(/[<>]/g, "")}</bdi></p>` : ""}` : n.kind === "dinargift" ? `<div class="apology-card"><div class="apology-ic">🎉</div><h2>${String(n.title || "").replace(/[<>]/g, "")}</h2>
    <p>${String(n.text || "").replace(/[<>]/g, "")}</p>
    <div class="apology-back">وصلتك هدية<b>+${ar(n.n || 0)} 🪙 دينار</b>${n.amount ? `<b>+${money(n.amount)} ريال</b>` : ""}</div>
    ${n.sign ? `<p><bdi>— ${String(n.sign).replace(/[<>]/g, "")}</bdi></p>` : ""}
    ${n.share ? '<button class="btn block share-game" type="button">📤 انشر اللعبة</button>' : ""}` : n.kind === "cuphype" ? cupHypeCard(n) : n.kind === "shipgone" ? `<div class="apology-card"><div class="apology-ic">⚓</div><h2>رسالة من إدارة الجوف</h2>
    <p>انشالت «${String(n.ship || "").replace(/[<>]/g, "")}» من مينائك.</p>
    ${n.text ? `<p>«${String(n.text).replace(/[<>]/g, "")}»</p>` : ""}` : n.kind === "fixtown" ? `<div class="apology-card"><div class="apology-ic">🛠️</div><h2>إدارة الجوف صلّحت مدينتك</h2>
    <p>${[n.wear && "رجّعنا كل مبانيك سليمة ١٠٠٪ والخربانة صارت تشتغل", n.war && "شلنا ضرر الحرب عن مبانيك", n.rubble && "شلنا الركام والأرض صارت فاضية تبني عليها"].filter(Boolean).join("، ")}.</p>
    ${n.text ? `<p>«${String(n.text).replace(/[<>]/g, "")}»</p>` : ""}` : `<div class="apology-card"><div class="apology-ic">🙏</div><h2>نعتذر منك</h2>
    <p>صار <b>خطأ من عندنا</b> ببرمجة اللعبة بحساب خصم الغياب، وانخصم من مدينتك مبلغ ما كان المفروض ينخصم.</p>
    <div class="apology-back">رجّعنا لك حقك كامل<b>+${money(n.amount || 0)} ريال</b></div>
    <p class="hint">السموحة منك، وشكرًا على صبرك 🌹</p>`;
  const stay = milestone || n.share || n.kind === "cuphype"; // these wait for «تمام»
  el.innerHTML += `${stay ? "" : '<i class="apology-bar"></i>'}<button class="btn go block" type="button">تمام</button>`;
  el.querySelector(".apology-card").append(...el.querySelectorAll(":scope > .apology-bar, :scope > button")); // the bar and «تمام» for both kinds
  document.body.append(el);
  sfx.coin?.();
  const close = () => { onClose?.(); el.classList.add("out"); setTimeout(() => el.remove(), 300); };
  const answer = el.querySelector("button.go");
  answer.addEventListener("click", close);
  if (milestone) answer.focus({ preventScroll: true });
  const share = el.querySelector(".share-game"); // «📤 انشر اللعبة» (the 200 players' gift): the box stays until «تمام»
  if (share) share.addEventListener("click", () => import("./ui-share.js").then((m) => m.shareGameCard()).catch(() => toast("ما قدرنا نفتح بطاقة النشر", "bad")));
  const cupGo = el.querySelector(".cup-hype-go"); // «🏆 شوف البطولة»: the cup's own screen (js/cup.js), when it is open to him
  if (cupGo) cupGo.addEventListener("click", () => { close(); setTimeout(() => document.getElementById("joufCup")?.click(), 320); });
  if (!stay) setTimeout(close, 30000);
}
/** «بدأ العد التنازلي لدوري أبطال الجوف» (the owner, 19 Dec 2026: «علمهم … قدامهم ان بدا عداد البطوله وحمسهم له 🔥»): once for every town. */
function cupHypeCard(n) {
  const clean = (v) => String(v ?? "").replace(/[<>]/g, "");
  // whole days and hours, as the cup's buttons count them («٧ أيام ٢٣س»), not days rounded up
  const now = Date.now(), left = (at, what) => {
    if (!(at > now)) return "";
    const h = Math.floor((at - now) / 3600000), d = Math.floor(h / 24), r = h % 24;
    const [big, unit] = d ? [d, d === 1 ? "يوم" : d === 2 ? "يومين" : d <= 10 ? "أيام" : "يوم"] : [Math.max(1, h), h <= 1 ? "ساعة" : h === 2 ? "ساعتين" : h <= 10 ? "ساعات" : "ساعة"];
    return `<span><b>${ar(big)}</b><small>${unit}${d && r ? ` و${ar(r)}س` : ""}</small><em>${what}</em></span>`;
  };
  return `<div class="apology-card cup-hype"><div class="cup-hype-hero"><img src="cup/mark.svg" alt=""></div>
    <h2>${clean(n.title)}</h2>
    <div class="cup-hype-left">${left(n.ally, "ويفتح إنشاء التحالفات")}${left(n.draw, "وتبدأ القرعة")}</div>
    <p>${clean(n.text)}</p>
    <button class="btn block cup-hype-go" type="button">🏆 شوف البطولة</button>`;
}

export function cityMilestonePopup(st) {
  const home = visiting?.home ?? S;
  if (!worldMode || document.hidden || sheetFor === "update" || $("apology") || !st?.cityMilestoneSeq) return;
  if (!home.world || home.world.plot !== me()?.plot || home.world.syncConflict || (home.war?.seq ?? 0) < st.cityMilestoneSeq) return;
  const key = warKey(`city-milestone-${CITY_MILESTONE.goal}`);
  if (store.get(key)) return;
  apologyBox({ kind: "cityMilestone", amount: CITY_MILESTONE.amount, text: CITY_MILESTONE.thanks }, () => store.set(key, "1"));
}
/** Ask the server how things stand, and bring the town up to date (money, damage, notes, attacks). */
export async function warPoll(force) {
  // a hint while a poll runs: ask again right after (a gift or a strike is never left waiting), and whoever asked waits for
  // the answer on its way (16 Dec 2026: the war room opened while the entry's poll ran got nothing and said «ما قدرت أوصل للسيرفر»)
  if (force && WARX.busy) { WARX.again = true; return WARX.running ?? WARX.st; }
  if (!worldMode || (!force && Date.now() - WARX.polled < (LIVE.ok ? 180000 : 25000))) return WARX.st; // live: pushed at once, this is only a safety net
  if (WARX.busy) return WARX.running ?? WARX.st;
  WARX.busy = true; WARX.polled = Date.now();
  const run = WARX.running = warPollRun(force).finally(() => { WARX.busy = false; if (WARX.running === run) WARX.running = null; });
  return run;
}
async function warPollRun(force) {
  if (force) await warSyncNow(false).catch(() => {});
  const ask = () => warApi("state", { since: warSeen(), seq: (visiting ? visiting.home : S).war?.seq || 0, foodStarter: playing && !visiting && !S.world?.syncConflict });
  let st = await ask();
  if (st.error === NET_ERR) { await new Promise((ok) => setTimeout(ok, 1500)); st = await ask(); } // a moment without net: once more by itself
  syncWorldTime(st.now);
  if (st.noTown && worldMode) { townRemoved(st.namefix); return WARX.st; }
  if (st.namefix) namefixSheet(st.namefix);
  else if (FIX.ask && !st.error) { FIX.ask = null; if (sheetFor === "namefix") closeSheet(); } // the owner took the request back
  if (st.error) return WARX.st;
  WARX.st = st;
  WAR_LOCK.until = st.attacked > st.now ? Date.now() + (st.attacked - st.now) : 0; // «وقت الهجوم»: someone aims at this town
  for (const f of WARX.hooks || []) try { f(st); } catch (e) { console.warn(e); } // js/ui-spy.js: the drones over the town
  if (!(visiting?.home ?? S).world?.syncConflict) warApply(st);
  cycleWinners(st.cycleDone);
  if (WARX.again) { WARX.again = false; setTimeout(() => warPoll(true), 50); }
  return st;
}
/** A medal cycle has closed (every 3 days): each phone shows its champions once, then the new race is on. */
function cycleWinners(c) {
  if (!c?.id || !worldMode || visiting) return;
  const key = "rafaya-medal-cycle-seen";
  if (Number(store.get(key) || 0) >= c.id) return;
  if (arrange || sheetFor || WARX.scene || WARX.targeting || document.querySelector(".zero-ann") || $("introVid")) return; // shown at the next poll, when nothing else is on
  store.set(key, String(c.id));
  const mine = me()?.plot, won = MEDALS.filter((m) => c.champs?.[m.id]?.plot === mine);
  const list = MEDALS.map((m) => { const ch = c.champs?.[m.id]; return `<div class="cw-row ${ch?.plot === mine ? "me" : ""}">${medalSvg(m.id, 40)}<span><small>${m.name}</small><b>${ch ? ch.town : "ما أحد أخذه"}</b></span>${ch?.plot === mine ? `<i class="mb-tag">مدينتك</i>` : ""}</div>`; }).join("");
  (won.length ? sfx.era : sfx.event)();
  sheet(`<div class="cycle-win"><div class="cw-crown">${medalSvg("wins", 64)}</div><h2>فايزين الأوسمة</h2>
    <p>${won.length ? `مبروك! مدينتك أخذت ${won.length === 1 ? "وسام" : `${ar(won.length)} أوسمة`} و${ar(JOUF.medalDinar * won.length)} 🪙 دينار.` : "انتهت الدورة، وهذولي اللي أخذوا الأوسمة."}</p>
    <div class="cw-list">${list}</div>
    <p class="hint">بدأت دورة جديدة الحين: ٣ أيام.</p>
    <div class="sheet-actions"><button class="btn go block" type="button" id="cwLog">📜 سجل الأوسمة</button></div></div>`, "cycle-win");
  $("cwLog")?.addEventListener("click", () => { sfx.tap(); WNEWS.tab = "records"; recordsSheet(); });
}
/** Results to show: an attack on us that just landed (played here if the mayor is home), our own that just landed. */
export function warWatch(st) {
  const played = warPlayed();
  for (const o of st.ops || []) {
    if (o.status !== "done" || played.has(o.id) || WARX.watched.has(o.id)) continue;
    if (o.salvo && (st.ops || []).some((x) => x.salvo === o.salvo && x.status === "flying")) continue; // a salvo plays once all of it has landed
    if (warNow() - o.doneAt > 15 * 60000) { markPlayed(o.id); continue; } // old news: in the log only
    if (WARX.scene || sheetFor === "war-report") continue; // a scene or its report is on: this one plays after (next poll)
    // another attack on us lands within half a minute: wait for it, so they play together (but never more than 45 s)
    if (o.side === "in" && warNow() - o.doneAt < 45000 && (st.ops || []).some((x) => x.side === "in" && x.status === "flying" && x.arriveAt - warNow() < 30000)) { clearTimeout(WARX.gatherT); WARX.gatherT = setTimeout(() => warPoll(true), 4000); continue; }
    // it plays at once, wherever the mayor is (the report then has the way back to the war room); only choosing targets,
    // a decision to answer or another scene make it wait (it plays right after them)
    if (WARX.targeting || WARX.scene || sheetFor === "decision") continue;
    // a big town (the owner, 8 Dec 2026, «حاره ابو النار»: the page started again as strikes on his town pulled him home from
    // another town): an attack on it waits while he looks at another town, and plays once he is home (main.js leaveVisit)
    if (o.side === "in" && visiting && heavyTown(visiting.home)) {
      WARX.heldIn ||= new Set();
      if (!WARX.heldIn.has(o.id)) { WARX.heldIn.add(o.id); if (Date.now() - (WARX.heldSaid || 0) > 60000) { WARX.heldSaid = Date.now(); toast(`🚨 انضربت مدينتك من «${o.fromTown}»: المشهد يشتغل لا رجعت لمدينتك`, "bad"); } }
      continue;
    }
    WARX.watched.add(o.id);
    if (o.side === "in") warDefenseScene(o);
    else { for (const x of salvoOf(o)) { markPlayed(x.id); WARX.watched.add(x.id); } resultScene(o); }
  }
  // an attack on its way: a countdown at the top
  const incoming = (st.ops || []).filter((o) => o.side === "in" && o.status === "flying" && o.detected).sort((a, b) => a.arriveAt - b.arriveAt)[0];
  clearTimeout(WARX.arriveTimer);
  const next = (st.ops || []).filter((o) => o.status === "flying").sort((a, b) => a.arriveAt - b.arriveAt)[0];
  if (next) WARX.arriveTimer = setTimeout(() => warPoll(true), Math.max(1500, next.arriveAt - warNow() + 1500));
  warAlertBar(incoming);
  warRoomBadge(st);
}
export function warAlertBar(op) {
  const bar = $("warAlert");
  clearInterval(WARX.alertTick);
  if (!op) { bar.hidden = true; return; }
  bar.hidden = false;
  const draw = () => { const left = op.arriveAt - warNow(); bar.innerHTML = `🚨 هجوم من «${op.fromTown}» على ${op.bname} · يوصل بعد <b>${secLeft(left)}</b>`; if (left <= 0) { clearInterval(WARX.alertTick); bar.hidden = true; } };
  draw(); WARX.alertTick = setInterval(draw, 1000);
}
/** What the residents say about the war (local templates only). */
export function warNews(notes) {
  const hour = S.day, posts = [];
  // "d-": a post the mayor does not answer (no promise to keep); a complaint still shows «💡 وش يبي»
  const say = (kind, text, mood) => posts.push({ id: `d-war${Date.now()}${posts.length}`, day: hour, kind: "war", person: { name: ["أبو سعد", "أم فهد", "أبو ناصر", "مشاري", "أبو خالد", "نوف"][Math.floor(Math.random() * 6)], role: "من الأهالي", area: "" }, text, mood, topic: "war" });
  for (const n of notes) {
    if (n.kind === "hit") say("hit", `${n.text.replace(/^💥 /, "")} الأهالي ينتظرون الإصلاح.`, -1);
    if (n.kind === "intercept") say("intercept", "دفاعات المدينة نجحت في اعتراض هجوم جوي، والحمد لله ما صار ضرر.", 1);
    if (n.kind === "war") say("war", n.text.includes("أعلنت الحرب على") ? "العمدة أعلن الحرب! الله يستر، والناس يسألون عن المصاريف." : "أعلنوا علينا الحرب! نبي دفاع جوي يحمينا.", -1);
    if (n.kind === "repair" && n.text.startsWith("🔧 النائب")) say("repair", "شفنا عمال الإصلاح عند المبنى المضروب، الله يعطيهم العافية.", 1);
    if (n.kind === "peace") say("peace", "انتهت العداوة بين المدينتين، والأهالي يأملون ترجع الأمور طبيعية.", 1);
    if (n.kind === "truce") say("truce", "هدنة! الناس ارتاحوا شوي.", 1);
  }
  if (posts.length) addPosts(posts.slice(0, 3));
}
export const WAR_TABS = [["home", "نظرة عامة"], ["arms", "الترسانة"], ["def", "الدفاع"], ["ops", "العمليات"], ["rels", "العلاقات"], ["log", "السجل"], ["deputy", "النائب"]];
export const stateTag = (wd) => { const d = damageState(wd); return `<i class="wd-tag ${d.cls}">${d.name}${wd ? ` ${ar(Math.round(wd))}٪` : ""}</i>`; };
export async function warSheet(tab = "home") {
  WARX.tab = tab;
  if (!worldMode) return;
  const home = visiting ? visiting.home : S;
  const hasHQ = home.tiles.some((t) => t.b?.id === "milhq");
  if (!WARX.st) { sheet(`<h2>⚔️ القيادة العسكرية</h2><p class="hint">نحمّل…</p>`, "war"); await warPoll(true); }
  const st = WARX.st;
  if (!st) { netFailSheet("⚔️ القيادة العسكرية", "war", () => warSheet(tab)); return; }
  if (!hasHQ) {
    sheet(`<h2>⚔️ القيادة العسكرية — عالم الجوف</h2>
      <p>بعالم الجوف تقدر تبني قوة عسكرية: صواريخ ومسيّرات تضرب فيها منشآت الخصوم وقت الحرب، ورادار ودفاع جوي يحمي مدينتك.</p>
      <div class="rows">${row("تبدأ من", `${ERAS[WAR.minEra].name} (${ar(ERAS[WAR.minEra].pop)} ساكن)`)}${row("أول خطوة", "ابنِ «مركز القيادة العسكرية»")}${row("وين؟", "البناء ← الدفاع والعسكرية")}</div>
      <div class="need ok">الضربة تنزل على مكان، وكل اللي حوله يتضرر حسب قوة السلاح، إلا المساجد: ما تنقصف ولا تتضرر. والضرر ينصلح وما يمسح شي.</div>
      ${home.era < WAR.minEra ? `<div class="need">مدينتك للحين ${ERAS[home.era].name}: القرى ما تهاجم ولا تنهاجم.</div>` : ""}`, "war");
    return;
  }
  const tabs = `<div class="war-tabs">${WAR_TABS.map(([k, n]) => `<button type="button" class="${k === tab ? "on" : ""}" data-wtab="${k}">${n}</button>`).join("")}</div>`;
  const p = st.profile, ars = st.arsenal, caps = st.caps;
  const drones = kindSum(ars, "drone"), missiles = kindSum(ars, "missile");
  const list = (items, id) => items.length ? items.map((it) => row(`${milStat(id, it.lvl).name}`, stateTag(it.wd))).join("") : "";
  let body = "";
  if (tab === "home") {
    const flying = st.ops.filter((o) => o.status === "flying");
    body = `<div class="war-grid">
        <div><b>${ar(drones)}${caps.open ? "" : `<small>/${ar(caps.drones)}</small>`}</b><span>🛩️ مسيّرات</span></div>
        <div><b>${ar(missiles)}${caps.open ? "" : `<small>/${ar(caps.missiles)}</small>`}</b><span>🚀 صواريخ</span></div>
        <div><b>${ar(ars.intc)}<small>/${ar(caps.intc)}</small></b><span>🛡️ اعتراضية</span></div>
        <div><b>${ar(flying.length)}</b><span>✈️ عمليات بالجو</span></div></div>
      <div class="rows">
        ${p.hq ? row("مركز القيادة", `${milStat("milhq", p.hq.lvl).name} ${stateTag(p.hq.wd)}`) : ""}
        ${row("قواعد المسيّرات", ar(p.bases.length))}${row("منصات الصواريخ", ar(p.pads.length))}
        ${row("الرادار", p.radars.length ? `${ar(p.radars.length)} ${p.radars.some((r) => r.wd < 85) ? "✓ يرصد" : "✕ متعطل"}` : "✕ ما فيه")}
        ${row("الدفاع الجوي", p.airdefs.length ? `${ar(p.airdefs.length)} بطارية` : "✕ ما فيه")}
        ${row("فرصة اعتراض مسيّرة", `${ar(Math.round(st.intercept.drone * 100))}٪`)}${row("فرصة اعتراض صاروخ", `${ar(Math.round(st.intercept.missile * 100))}٪`)}
        ${row("المصروف العسكري بالساعة", `−${fine(A.costs.military || 0)}`, "minus")}
        ${st.shield ? row("🛡️ درع الحماية", `باقي ${fmtLeft(st.shield - warNow())}`, "plus") : ""}
        ${row("علاقات متوترة", ar(st.rels.filter((r) => r.state !== "peace").length))}
      </div>
      ${!p.airdefs.length ? `<div class="need">💡 مدينتك بلا دفاع جوي: أي هجوم يوصل. ابنِ بطارية دفاع جوي ورادار، واشترِ صواريخ اعتراضية.</div>` : !ars.intc ? `<div class="need">💡 الدفاع الجوي بلا ذخيرة: اشترِ صواريخ اعتراضية من «الدفاع».</div>` : ""}
      <p class="hint">للهجوم: افتح خريطة الجوف، اختر مدينة بينك وبينها حرب، واضغط «🎯 استهداف المدينة».</p>`;
  } else if (tab === "arms") {
    body = `${helpHeading("التسليح", "arsenal")}<p class="hint">الأسعار من ميزانية مدينتك. المسيّرات تنحفظ بالقاعدة، والصواريخ على المنصات.</p><button class="btn block arms-market-btn" type="button" data-armsmarket>🏭 سوق صواريخ الدول: الطوفان، البرق، الشبح، الرعد، الحرّة</button><div class="rows">` + WEAPON_IDS.filter((w) => !WEAPONS[w].plane && !WEAPONS[w].navy && (!WEAPONS[w].state || st.jouf?.fac?.makes?.includes(w))).map((w) => { // the state missiles: a state with its factory (the owner, 4 Dec 2026)
      const W = WEAPONS[w], why = weaponBlocker(p, w), kind = W.kind === "drone" ? "drones" : "missiles", room = caps[kind] - (W.kind === "drone" ? drones : missiles);
      return `<div class="war-arm ch-corner ${why ? "locked" : ""}">${helpButton("weapon", w, W.name, { lock: why })}<b class="ic">${weaponIcon(w)}</b><span><b>${W.name}</b><small>${W.text}</small><small>القوة ${ar(W.power)}، السعر ${money(weaponPrice(w, home.era))} ريال${W.state ? ` و${ar(W.dinar)} دينار` : ""} · تشغيل ${money(weaponFee(w, home.era))} · عندك <b>${ar(ars[w])}</b></small>${why ? `<small class="minus">${why}</small>` : ""}</span>
        ${why ? "" : `<button class="btn go" type="button" data-buy="${w}" ${room <= 0 || home.money < weaponPrice(w, home.era) ? "disabled" : ""}>+١</button>`}</div>`;
    }).join("") + `</div><p class="hint">${caps.open ? "⚔️ الحرب مفتوحة: خزّن اللي تبي من المسيّرات والصواريخ. المنصة والقاعدة تحددان كم ينطلق بكل تجهيز." : `مكان للمسيّرات: ${ar(Math.max(0, caps.drones - drones))}، للصواريخ: ${ar(Math.max(0, caps.missiles - missiles))}`}</p>`;
  } else if (tab === "def") {
    body = `${helpHeading("الدفاع الجوي", "defense")}<div class="rows">${list(p.airdefs, "airdef") || row("بطاريات الدفاع الجوي", "✕ ما فيه")}${list(p.radars, "radar") || row("الرادار", "✕ ما فيه")}
        ${row("صواريخ اعتراضية", `${ar(ars.intc)} من ${ar(caps.intc)}`)}
        ${row("ضد المسيّرة الأساسية", `${ar(Math.round(st.intercept.drone * 100))}٪`)}${row("ضد المسيّرة المتطورة", `${ar(Math.round(st.intercept.drone2 * 100))}٪`)}
        ${row("ضد الصاروخ العادي", `${ar(Math.round(st.intercept.missile * 100))}٪`)}${row("ضد الصاروخ المتقدم", `${ar(Math.round(st.intercept.missile2 * 100))}٪`)}
        ${HEAVY_ON ? `${list(p.forts || [], "fortdef") || row("منظومة الحصن", "✕ ما فيه")}${row("ضد صاروخ الزلزال", `${ar(Math.round((st.intercept.quake || 0) * 100))}٪`, st.intercept.quake ? "" : "minus")}${row("ضد صاروخ الإعصار", `${ar(Math.round((st.intercept.storm || 0) * 100))}٪`, st.intercept.storm ? "" : "minus")}` : ""}</div>
      ${HEAVY_ON && !(p.forts || []).length ? `<div class="need">💡 الأسلحة المدمّرة (الزلزال والإعصار) تخلي المباني ركام، والدفاع الجوي العادي ما يقدر عليها. بس «منظومة الحصن» تعترضها.</div>` : ""}
      ${p.airdefs.length || (p.forts || []).length ? `<div class="sheet-actions keep"><button class="btn go block" type="button" data-buy="intc" ${ars.intc >= caps.intc || home.money < WAR.interceptor.price ? "disabled" : ""}>اشترِ صاروخ اعتراضي (${money(WAR.interceptor.price)} ريال)</button>
        <button class="btn block" type="button" data-buy="intcfill" ${ars.intc >= caps.intc ? "disabled" : ""}>عبّها كلها (${money((caps.intc - ars.intc) * WAR.interceptor.price)} ريال)</button></div>` : ""}
      <p class="hint">كل محاولة اعتراض تستهلك صاروخ اعتراضي. الرادار يرفع الدقة ويعطيك إنذار قبل الوصول، وبدونه الدفاع شبه أعمى. والضرر على الرادار أو البطارية يضعف الحماية.</p>`;
  } else if (tab === "ops") {
    body = st.ops.length ? `<div class="rows">${st.ops.map((o) => {
      const r = o.result, out = o.side === "out", when = worldDate(o.launchAt).toLocaleTimeString("ar-SA", { hour: "numeric", minute: "2-digit" });
      const what = o.status === "flying" ? `بالجو · يوصل بعد ${secLeft(o.arriveAt - warNow())}` : r.blocked ? "ما أصابت" : r.dmg ? `إصابة ${ar(r.dmg)}٪` : "انعترضت";
      return `<button class="row link" type="button" data-op="${o.id}"><span><b>${out ? "➡️ على" : "⬅️ من"} «${out ? o.toTown : o.fromTown}»</b><small>${o.bname} · ${weaponsText(o.load)} · ${when}</small></span><b class="${o.status === "flying" ? "" : r.dmg ? (out ? "plus" : "minus") : out ? "minus" : "plus"}">${what}</b></button>`;
    }).join("")}</div>` : `<p class="hint">ما فيه عمليات للحين.</p>`;
  } else if (tab === "rels") {
    body = st.rels.length ? `<div class="rows">${st.rels.map((r) => `<button class="row link" type="button" data-rel="${r.other}"><span><b>${REL_ICONS[r.state]} «${r.town}»</b><small>العمدة ${r.owner} · ${ERAS[r.era || 0].name}${r.offer && r.offer.by !== me()?.plot ? ` · <b class="plus">${r.offer.kind === "truce" ? "يعرض هدنة" : "يعرض صلح"}</b>` : ""}</small></span><b>${REL_NAMES[r.state]}${relTimer(r)}</b></button>`).join("")}</div>`
      : `<p class="hint">ما بينك وبين أحد شي. من خريطة الجوف اضغط أي مدينة وتشوف «⚔️ العلاقات العسكرية».</p>`;
  } else if (tab === "log") {
    const notes = (st.notes || []).slice(0, 40);
    body = notes.length ? `<div class="rows">${notes.map((n) => `<div class="row ol-com"><span><small>${worldDate(n.at).toLocaleString("ar-SA", { weekday: "short", hour: "numeric", minute: "2-digit" })}</small></span><p>${n.text}</p>${n.card ? `<button class="btn" type="button" data-wcard="${n.at}">📊 بطاقة الحرب</button>` : ""}</div>`).join("")}</div>` : `<p class="hint">السجل فاضي.</p>`;
  } else if (tab === "deputy") {
    const o = st.settings;
    body = `<p>وأنت طالع، النائب يتصرف بالدفاع بس: ما يعلن حرب ولا يهاجم ولا يشتري أسلحة هجومية.</p>
      <div class="rows"><label class="row toggle"><span>يصلح الأضرار العسكرية بنفسه</span><input type="checkbox" id="wdRepair" ${o.repair ? "checked" : ""}></label>
        <label class="row toggle"><span>يعبي الصواريخ الاعتراضية</span><input type="checkbox" id="wdRefill" ${o.refill ? "checked" : ""}></label>
        <div class="row"><span>أقصى صرف له باليوم</span><select id="wdBudget">${[...new Set([0, 5000, 20000, 50000, 80000, 150000, 200000, o.budget])].sort((x, y) => x - y).map((v) => `<option value="${v}" ${o.budget === v ? "selected" : ""}>${money(v)}</option>`).join("")}</select></div></div>
      <p class="hint">يصرف من ميزانية مدينتك، وما يتعدى الحد اللي حددته.</p>`;
  }
  sheet(`<h2>⚔️ القيادة العسكرية — عالم الجوف</h2>${tabs}${body}`, "war");
  $("sheetBody").querySelectorAll("[data-wtab]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); warSheet(b.dataset.wtab); }));
  $("sheetBody").querySelectorAll("[data-wcard]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); const n = (st.notes || []).find((x) => String(x.at) === b.dataset.wcard); if (n?.card) warCardSheet(n.card); }));
  $("sheetBody").querySelectorAll("[data-buy]").forEach((b) => b.addEventListener("click", async () => {
    const kind = b.dataset.buy === "intcfill" ? "intc" : b.dataset.buy, n = b.dataset.buy === "intcfill" ? caps.intc - ars.intc : 1;
    b.disabled = true;
    await warSyncNow();
    const r = await warApi("buy", { req: warReq(), kind, n });
    if (r.error) { toast(r.error, "bad"); sfx.deny(); b.disabled = false; return; }
    sfx.coin(); toast(`✓ ${r.charge.why} (−${money(r.charge.amount)} ريال)`, "goal");
    await warPoll(true);
    warSheet(tab);
  }));
  $("sheetBody").querySelectorAll("[data-op]").forEach((b) => b.addEventListener("click", () => { const o = st.ops.find((x) => x.id === b.dataset.op); if (o) opReport(o); }));
  $("sheetBody").querySelectorAll("[data-rel]").forEach((b) => b.addEventListener("click", () => relSheet(Number(b.dataset.rel))));
  const setDeputy = async () => { const r = await warApi("settings", { repair: $("wdRepair").checked, refill: $("wdRefill").checked, budget: Number($("wdBudget").value) }); if (r.error) toast(r.error, "bad"); else { WARX.st.settings = r.settings; toast("✓ حفظنا أوامر النائب", "goal"); } };
  for (const k of ["wdRepair", "wdRefill", "wdBudget"]) $(k)?.addEventListener("change", setDeputy);
}
export const weaponsText = (load) => Object.entries(load || {}).map(([w, n]) => `${n > 1 ? `${ar(n)}× ` : ""}${WEAPONS[w].name}`).join(" + ");
export function relTimer(r) {
  const now = warNow();
  if (r.state === "warning") return ` · تبدأ بعد ${fmtLeft(r.warStart - now)}`;
  if (r.state === "war") return ` · تخلص بعد ${fmtLeft(r.warEnd - now)}`;
  if (r.state === "truce") return ` · باقي ${fmtLeft(r.truceEnd - now)}`;
  return "";
}
export async function relSheet(plot) {
  // with a command centre: the town opens in the war room's map (tribute, war, talk, truce, peace)
  if ((visiting ? visiting.home : S).tiles.some((t) => t.b?.id === "milhq")) { ROOM.sel = plot; ROOM.form = ""; ROOM.focusSel = true; warRoom("world"); return; }
  const st = await warPoll(true) || WARX.st;
  let r = st?.rels.find((x) => x.other === plot);
  let info = r ? { town: r.town, owner: r.owner, era: r.era } : null;
  if (!info) { try { const d = await api(`/world/town/${plot}`); info = { town: d.town.town, owner: d.town.owner, era: d.town.era }; } catch { toast("ما لقيت المدينة", "bad"); return; } }
  r ||= { state: "peace", hist: [] };
  const mine = me()?.plot, home = visiting ? visiting.home : S;
  const block = plot === DEV_PLOT && mine !== DEV_PLOT ? "👑 ديرة المطوّر محمية: ما تنهاجم" : (home.era || 0) < WAR.minEra ? `مدينتك لازم تصير ${ERAS[WAR.minEra].name} أول` : (info.era || 0) < WAR.minEra ? "القرى محمية من الحروب" : !["hostile", "warning", "war"].includes(r.state) ? eraGap(home.era, info.era) || stateGapText(mine, home.era, plot, info.era) : "";
  const acts = relActions(r.state === "peace" && !r.hist?.length ? null : { ...r, a: Math.min(mine, plot), b: Math.max(mine, plot) }, mine, warNow(), block);
  const btn = (act, label, cls = "") => `<button class="btn block ${cls}" type="button" data-act="${act}" ${acts[act] ? `data-why="${acts[act]}"` : ""} ${acts[act] ? "aria-disabled=true" : ""}>${label}${acts[act] ? `<small>${acts[act]}</small>` : ""}</button>`;
  sheet(`<h2>⚔️ العلاقات العسكرية</h2>
    <div class="rg-card"><div class="rg-top"><b>${REL_ICONS[r.state]} «${info.town}»</b><small>العمدة ${info.owner} · ${ERAS[info.era || 0].name}</small></div>
      <div class="rows">${row("الحالة", `${REL_NAMES[r.state]}${relTimer(r)}`)}${r.offer ? row("عرض", `${r.offer.kind === "truce" ? "هدنة" : "صلح"} من ${r.offer.by === mine ? "عندك" : `«${info.town}»`}`) : ""}</div></div>
    <div class="war-acts keep">
      ${r.offer && r.offer.by !== mine ? `${btn("accept", r.offer.kind === "truce" ? "🏳️ اقبل الهدنة" : "🤝 اقبل الصلح", "go")}${btn("reject", "✋ ارفض")}` : ""}
      ${btn("threat", "😠 أرسل تهديد")}${btn("hostile", "⚔️ إعلان عداوة")}${btn("war", "🔥 إعلان حرب", "danger")}${btn("truce", "🏳️ اعرض هدنة")}${btn("peace", "🤝 اقترح صلح")}
      ${r.state === "war" ? `<button class="btn go block" type="button" id="relTarget">🎯 استهداف المدينة</button>` : ""}
    </div>
    <h3>تاريخ النزاع</h3>
    ${r.hist?.length ? `<div class="rows">${r.hist.slice().reverse().map((h) => `<div class="row"><span>${h.by === mine ? "أنت" : `«${info.town}»`}: ${h.text}</span><b><small>${worldDate(h.at).toLocaleDateString("ar-SA", { month: "short", day: "numeric" })}</small></b></div>`).join("")}</div>` : `<p class="hint">ما بينكم شي للحين.</p>`}
    <p class="hint">${WAR.T.warning > 0 ? `بعد إعلان الحرب فيه إنذار ${minutesText(WAR.T.warning)}، و` : "بعد إعلان الحرب الضربات تبدأ على طول، و"}الحرب تدوم ${minutesText(WAR.T.war)}. للجزية والمحادثة ابنِ مركز القيادة العسكرية.</p>`, "war-rel");
  $("relTarget")?.addEventListener("click", () => startTargeting(plot));
  $("sheetBody").querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.why) { toast(b.dataset.why, "bad"); sfx.deny(); return; }
    const act = b.dataset.act;
    if (act === "threat") { threatSheet(plot, info); return; }
    if ((act === "war" || act === "hostile") && !b.dataset.sure) { b.dataset.sure = "1"; b.querySelector("small")?.remove(); b.insertAdjacentHTML("beforeend", `<small>${act === "war" && r.dinarWait > 0 ? `${dinarWaitText(info.town, r.dinarWait)} ` : ""}متأكد؟ اضغط مرة ثانية</small>`); return; }
    const res = await warApi("rel", { req: warReq(), other: plot, act });
    if (res.error) { toast(res.error, "bad"); sfx.deny(); return; }
    (act === "war" ? warSfx.alarm : sfx.goal)();
    await warPoll(true);
    relSheet(plot);
  }));
}
export function threatSheet(plot, info) {
  sheet(`<h2>😠 تهديد لـ«${info.town}»</h2><p>اختر الرسالة (تنرسل باسم مدينتك):</p>
    <div class="rows keep">${THREATS.map((t, i) => `<button class="row link" type="button" data-threat="${i}"><span>${t}</span><b>←</b></button>`).join("")}</div>`, "war-rel");
  $("sheetBody").querySelectorAll("[data-threat]").forEach((b) => b.addEventListener("click", async () => {
    const res = await warApi("rel", { req: warReq(), other: plot, act: "threat", text: Number(b.dataset.threat) });
    if (res.error) { toast(res.error, "bad"); return; }
    toast("وصل التهديد 😠", ""); relSheet(plot);
  }));
}
/** «وقت الهجوم»: while I choose targets in his town, the server holds his military buildings in place (every 30 s). */
function aimBeat(plot) {
  clearInterval(WARX.aimTick);
  const beat = () => { if (WARX.targeting && WARX.targeting.plot !== plot) { clearInterval(WARX.aimTick); return; } warApi("aim", { to: plot }).catch(() => {}); };
  beat();
  WARX.aimTick = setInterval(() => { if (!WARX.targeting) { clearInterval(WARX.aimTick); return; } beat(); }, 30000);
}
export async function startTargeting(plot, opt = {}) {
  if (opt.navy && !NAVY_SHOT[opt.navy]) return;
  const st = WARX.st || await warPoll(true);
  const r = st?.rels.find((x) => x.other === plot);
  const once = (st?.port?.raids?.revenge || []).some((x) => x.to === plot && x.until > warNow()); // «هجمة وحدة» after a caught robbery: no war needed
  const ghost = !!PLANES[opt.plane]?.anon; // «B-52»: any town, no war needed (the server says no to a town at war)
  if (!once && !ghost && (!r || r.state !== "war")) { toast(r?.state === "warning" ? `الحرب تبدأ بعد ${fmtLeft(r.warStart - warNow())}` : "لازم تكون بينكم حرب", "bad"); return; }
  if (!(visiting ? visiting.home : S).tiles.some((t) => t.b?.id === "milhq")) { toast("تحتاج مركز القيادة العسكرية", "bad"); return; }
  await visitTown(plot, { target: true });
  if (!visiting) return;
  const list = [];
  S.tiles.forEach((t, i) => { if (t.b && !(t.b.build > 0)) list.push({ x: i % N, y: Math.floor(i / N), id: t.b.id, lvl: t.b.lvl || 0, span: t.b.span || 1 }); });
  aimBeat(plot);
  WARX.targeting = { plot, town: visiting.info.name, owner: visiting.info.mayor, era: visiting.info.era, list, points: [], sel: -1, plane: PLANES[opt.plane] ? opt.plane : null, navy: opt.navy || null };
  document.body.classList.add("targeting");
  if (list.length) { // look at his buildings (the trial's port may have drawn the camera out to sea)
    const cx = list.reduce((n, t) => n + t.x, 0) / list.length, cy = list.reduce((n, t) => n + t.y, 0) / list.length;
    Object.assign(world.view, { x: cx - N / 2 + 0.5, z: cy - N / 2 + 0.5 }); world.updateCamera();
  }
  world.fx.showTargets(null);
  strikeView();
  targetBar();
  if (WARX.targeting.navy) { toast(`🚢 اضغط على المدينة مكان ضربة ${WEAPONS[opt.navy].name}`, ""); return; }
  toast(WARX.targeting.plane ? `✈️ اضغط على المدينة مكان ${PLANES[opt.plane].targets > 1 ? `الأهداف (لين ${ar(PLANES[opt.plane].targets)})` : "الهدف"}` : "🎯 اضغط أي مكان بالمدينة: الضربة تنزل عليه وعلى اللي حوله (المساجد محمية)", "");
}
/** The weapons ready for this town's attack, best first (missiles before drones). */
const readyWeapons = () => { const st = WARX.st, p = st?.profile; return p ? ["meteor", "flood", "storm", "quake", "hyper", "thunder", "ghost", "cruise", "missile2", "missile", "drone2", "drone"].filter((w) => !weaponBlocker(p, w) && st.arsenal[w] > 0) : []; };

/** Each weapon drawn in its own shape (inline SVG, coloured by the button it sits in). */
const WEAPON_SVG = {
  // «الطوفان»: a long deep-blue body, a white wave band and a teal warhead
  flood: `<svg viewBox="0 0 64 24" aria-hidden="true"><defs><linearGradient id="wgF" x1="0" x2="1"><stop offset="0" stop-color="#0d2f4a"/><stop offset="1" stop-color="#1b6f8f"/></linearGradient></defs><path d="M6 12 L13 3 H44 L63 12 L44 21 H13 Z" fill="url(#wgF)"/><path d="M44 3 L63 12 L44 21 Z" fill="#7fe0e6"/><path d="M20 12 q3 -4 6 0 t6 0 t6 0" stroke="#fff" stroke-width="2.2" fill="none"/><path d="M6 12 L2 4 H10 Z M6 12 L2 20 H10 Z" fill="#0a2236"/></svg>`,
  // «النيزك»: black and gold, a burning nose, a fiery tail
  meteor: `<svg viewBox="0 0 64 24" aria-hidden="true"><defs><radialGradient id="wgM" cx=".2" cy=".5" r=".9"><stop offset="0" stop-color="#fff1b8"/><stop offset=".4" stop-color="#ff9a2a"/><stop offset="1" stop-color="#b3261e"/></radialGradient></defs><path d="M2 12 L12 7 L10 12 L12 17 Z" fill="#ff7a1a" opacity=".85"/><path d="M10 12 L16 3 H44 L63 12 L44 21 H16 Z" fill="#17181b"/><path d="M44 3 L63 12 L44 21 Z" fill="url(#wgM)"/><rect x="24" y="3" width="3" height="18" fill="#d9a540"/><rect x="36" y="3" width="2" height="18" fill="#d9a540"/></svg>`,
  // the state missiles (the owner, 3 Dec 2026): each its own look
  // كروز «الحرّة»: long and slim, small straight wings, a tail fin, sand with a gold band
  cruise: `<svg viewBox="0 0 64 24" aria-hidden="true"><path d="M4 12 L10 9 H52 Q60 10 62 12 Q60 14 52 15 H10 Z" fill="#d8c9a3"/><path d="M52 9 Q60 10 62 12 Q60 14 52 15 Z" fill="#6b5a3a"/><path d="M26 15 L34 15 L30 21 L24 21 Z M26 9 L34 9 L30 3 L24 3 Z" fill="#a88f5c"/><path d="M4 12 L9 5 H12 L10 9 Z M4 12 L9 19 H12 L10 15 Z" fill="#8a7448"/><rect x="40" y="9" width="3" height="6" fill="#d9a540"/><path d="M14 12 H48" stroke="#fff6" stroke-width="1"/></svg>`,
  // صاروخ «الرعد»: thick and dark, its warhead glowing red, two orange bands
  thunder: `<svg viewBox="0 0 64 24" aria-hidden="true"><defs><radialGradient id="wgT" cx=".3" cy=".5" r=".8"><stop offset="0" stop-color="#ffd27a"/><stop offset=".5" stop-color="#e2542b"/><stop offset="1" stop-color="#7a1a10"/></radialGradient></defs><path d="M8 12 L14 3 H44 L62 12 L44 21 H14 Z" fill="#2f2c2a"/><path d="M44 3 L62 12 L44 21 Z" fill="url(#wgT)"/><rect x="34" y="3" width="3" height="18" fill="#e2802b"/><rect x="28" y="3" width="2" height="18" fill="#e2802b"/><path d="M8 12 L3 2 H10 L14 8 Z M8 12 L3 22 H10 L14 16 Z" fill="#4a4440"/><path d="M16 7 H42" stroke="#fff3" stroke-width="1.2"/></svg>`,
  // صاروخ «الشبح»: faceted and flat, matte black, edges catching the light
  ghost: `<svg viewBox="0 0 64 24" aria-hidden="true"><path d="M4 12 L14 5 L40 4 L62 12 L40 20 L14 19 Z" fill="#23272b"/><path d="M14 5 L40 4 L62 12 L40 12 Z" fill="#33393f"/><path d="M4 12 L14 5 L40 4 L62 12 L40 20 L14 19 Z" fill="none" stroke="#8fa3b3" stroke-width=".8" stroke-opacity=".7"/><path d="M20 12 L12 2 H18 L28 10 Z M20 12 L12 22 H18 L28 14 Z" fill="#2b3035" stroke="#8fa3b3" stroke-width=".6" stroke-opacity=".6"/><path d="M44 12 L54 12" stroke="#7fd3ff" stroke-width="1" stroke-opacity=".6"/></svg>`,
  // صاروخ «البرق»: a white-gold wedge, its nose glowing blue-hot
  hyper: `<svg viewBox="0 0 64 24" aria-hidden="true"><defs><linearGradient id="wgH" x1="0" x2="1"><stop offset="0" stop-color="#f4ead2"/><stop offset=".7" stop-color="#e9c46a"/><stop offset="1" stop-color="#fff"/></linearGradient><radialGradient id="wgH2" cx=".9" cy=".5" r=".5"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="#8fe3ff"/><stop offset="1" stop-color="#8fe3ff00"/></radialGradient></defs><path d="M4 9 L52 10 L63 12 L52 14 L4 15 L8 12 Z" fill="url(#wgH)"/><path d="M6 9 L14 3 L22 9 Z M6 15 L14 21 L22 15 Z" fill="#c9a24e"/><path d="M10 12 H50" stroke="#a8741c" stroke-width=".8"/><circle cx="60" cy="12" r="6" fill="url(#wgH2)"/></svg>`,
  // صاروخ طويق: a slim missile, pointed nose, four fins
  missile: `<svg viewBox="0 0 64 24" aria-hidden="true"><path d="M6 12 L16 7 H50 L60 12 L50 17 H16 Z" fill="#e9e4d6"/><path d="M50 7 L60 12 L50 17 Z" fill="#c8463a"/><rect x="22" y="7" width="3" height="10" fill="#8a7a55"/><path d="M8 12 L2 3 L12 7 Z M8 12 L2 21 L12 17 Z" fill="#8a8f8c"/><path d="M6 10 H0 V14 H6 Z" fill="#ffb347"/></svg>`,
  // صاروخ النفود: heavy, thick body, red band, big fins
  missile2: `<svg viewBox="0 0 64 24" aria-hidden="true"><path d="M8 12 L16 5 H48 L62 12 L48 19 H16 Z" fill="#d9d2c0"/><path d="M48 5 L62 12 L48 19 Z" fill="#8a2a22"/><rect x="30" y="5" width="5" height="14" fill="#c8463a"/><path d="M10 12 L1 1 L16 5 Z M10 12 L1 23 L16 19 Z" fill="#6f746f"/><path d="M8 9 H0 V15 H8 Z" fill="#ff8a2a"/></svg>`,
  // مسيّرة شاهين: a delta wing seen from above
  drone: `<svg viewBox="0 0 48 32" aria-hidden="true"><path d="M44 16 L6 2 L12 16 L6 30 Z" fill="#c9c2b0"/><rect x="10" y="14" width="30" height="4" rx="2" fill="#8a8f8c"/><path d="M8 11 L4 16 L8 21 Z" fill="#5a5f5c"/><circle cx="6" cy="16" r="3.5" fill="none" stroke="#5a5f5c" stroke-width="1.5"/></svg>`,
  // مسيّرة صقر: long swept wings and a tail, like a falcon
  drone2: `<svg viewBox="0 0 48 32" aria-hidden="true"><path d="M40 16 L22 15 L14 2 L10 2 L15 15 L6 15 L2 10 H0 L3 16 L0 22 H2 L6 17 L15 17 L10 30 L14 30 L22 17 Z" fill="#b8b2a0"/><path d="M40 16 L46 16 L40 13 Z" fill="#c8463a"/><rect x="18" y="14" width="24" height="4" rx="2" fill="#7a7f7c"/></svg>`,
  // صاروخ الزلزال: a fat black-and-yellow warhead, striped like a warning
  quake: `<svg viewBox="0 0 64 24" aria-hidden="true"><path d="M8 12 L15 4 H46 L62 12 L46 20 H15 Z" fill="#3b3a36"/><path d="M46 4 L62 12 L46 20 Z" fill="#f2b632"/><path d="M22 4 h4 v16 h-4 Z M30 4 h4 v16 h-4 Z M38 4 h4 v16 h-4 Z" fill="#f2b632"/><path d="M10 12 L1 0 L17 4 Z M10 12 L1 24 L17 20 Z" fill="#55534d"/><path d="M8 8 H0 V16 H8 Z" fill="#ff6a1a"/></svg>`,
  // صاروخ الإعصار: the biggest, dark red with a white nose and a swirl
  storm: `<svg viewBox="0 0 64 24" aria-hidden="true"><path d="M8 12 L14 3 H44 L63 12 L44 21 H14 Z" fill="#6e1c18"/><path d="M44 3 L63 12 L44 21 Z" fill="#f1ede4"/><path d="M20 12 a5 5 0 1 1 10 0 a3 3 0 1 1 -6 0" fill="none" stroke="#f1ede4" stroke-width="1.6"/><path d="M10 12 L0 0 L17 3 Z M10 12 L0 24 L17 21 Z" fill="#3a3a3a"/><path d="M8 7 H0 V17 H8 Z" fill="#ff4a12"/></svg>`,
  // صاروخ اعتراضي: a slim white dart
  intc: `<svg viewBox="0 0 64 24" aria-hidden="true"><path d="M8 12 L14 9 H54 L62 12 L54 15 H14 Z" fill="#f4f6f2"/><path d="M54 9 L62 12 L54 15 Z" fill="#2c6fb0"/><path d="M12 12 L6 5 L16 9 Z M12 12 L6 19 L16 15 Z" fill="#2c6fb0"/><path d="M8 10.5 H2 V13.5 H8 Z" fill="#ffd27a"/></svg>`
};
export const weaponIcon = (w) => `<i class="w-ic w-ic-${w}">${WEAPON_SVG[w] || ""}</i>`;
/** What each chosen spot would reach, drawn on the town. */
function strikeView() {
  const tg = WARX.targeting; if (!tg) return;
  const hit = new Map();
  tg.points.forEach((p) => { for (const b of blastArea(tg.list, p.x, p.y, WEAPONS[p.w].blast)) hit.set(`${b.x}:${b.y}`, { x: b.x, y: b.y, f: Math.max(b.f, hit.get(`${b.x}:${b.y}`)?.f || 0) }); });
  world.fx.showStrike(tg.points.map((p, i) => ({ x: p.x, y: p.y, r: WEAPONS[p.w].blast, on: tg.sel < 0 || i === tg.sel })), [...hit.values()]);
  return hit;
}
/** Counts said the Arabic way: one, two, then the number. */
const spotsText = (n) => (n === 1 ? "مكان واحد" : n === 2 ? "مكانين" : `${ar(n)} ${n <= 10 ? "أماكن" : "مكان"}`);
const hitsText = (n) => (n === 1 ? "ضربة وحدة" : n === 2 ? "ضربتين" : `${ar(n)} ${n <= 10 ? "ضربات" : "ضربة"}`);
const W_POWER = { flood: "أقوى من الإعصار", meteor: "الأقوى بالجوف", drone: "ضرر خفيف", drone2: "ضرر متوسط", missile: "ضرر قوي", missile2: "ضرر كبير", quake: "يخليها ركام", storm: "يمسح حارة ركام", cruise: "دقيق وواطي", thunder: "انفجار ضخم", ghost: "بدون إنذار", hyper: "فرط صوتي" };
/** The air strike panel: the plane, its spots on the town, and one button (its fee, when it lands, and its rest after). */
function planeBar(tg, bar) {
  const P = PLANES[tg.plane], W = WEAPONS[P.bomb], fee = weaponFee(P.bomb, (visiting ? visiting.home : S).era) * P.per * Math.max(1, tg.points.length);
  const eta = P.anon ? Math.max(flightMs(me().plot, tg.plot, P.bomb), (WAR.ghostRoam ?? 180000) + 5000) : flightMs(me().plot, tg.plot, P.bomb), hit = strikeView(); // «B-52» roams the map first
  bar.innerHTML = `<div class="tb-strike tb-air">
    <div class="tb-head"><b>${planeIcon(tg.plane)} طلعة ${P.name} على «${tg.town}»</b><button type="button" class="tb-close" id="tbX" aria-label="إلغاء الهجوم">✕</button></div>
    <small class="tb-hint">${P.anon ? "🌑 الرادار ما يشوفها، واسمك ما يطلع لهم. " : ""}${P.targets > 1 ? `اضغط على المدينة لين ${ar(P.targets)} أهداف: كل هدف ${W.name}.` : `اضغط على المدينة مكان الهدف: ${ar(P.per)} × ${W.name} تنزل عليه وعلى اللي حوله.`}</small>
    ${tg.points.length ? `<div class="tb-list">${tg.points.map((p, i) => `<div class="tb-row"><span class="tb-num">${ar(i + 1)}</span><span class="tb-what"><b>${(() => { const near = blastArea(tg.list, p.x, p.y, W.blast); return near[0] && near[0].d < 0.5 ? B[near[0].id].name : "أرض"; })()}</b><small>${ar(p.n)} × ${W.name}</small></span><button type="button" class="tb-bin" data-del="${i}" aria-label="شيل الهدف">✕</button></div>`).join("")}</div>` : ""}
    <button class="tb-fire" type="button" id="tbGo" ${tg.points.length ? "" : "disabled"}><b>${tg.points.length ? `✈️ أرسل ${P.name}` : "اضغط على المدينة مكان الهدف"}</b>
      ${tg.points.length ? `<small>الطلعة ${money(fee)} ريال · توصل خلال ${secLeft(eta)} · ${ar(hit?.size || 0)} مبنى بالمدى · ترتاح ${ar(P.rest)} ${P.rest > 10 ? "ساعة" : "ساعات"} بعدها</small>` : ""}</button></div>`;
  bar.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => { tg.points.splice(Number(b.dataset.del), 1); sfx.tap(); targetBar(); }));
  $("tbGo")?.addEventListener("click", () => fireStrike());
  $("tbX").addEventListener("click", () => { sfx.tap(); stopTargeting(); });
}
/** «الميناء الحربي»'s missile (js/port-navy-server.js): one spot, its price in pearls and riyals, when it lands. */
function navyBar(tg, bar) {
  const W = WEAPONS[tg.navy], shot = NAVY_SHOT[tg.navy], eta = flightMs(me().plot, tg.plot, tg.navy), hit = strikeView();
  bar.innerHTML = `<div class="tb-strike tb-air">
    <div class="tb-head"><b>${W.icon} ${W.name} على «${tg.town}»</b><button type="button" class="tb-close" id="tbX" aria-label="إلغاء الهجوم">✕</button></div>
    <small class="tb-hint">${W.text}</small>
    <button class="tb-fire" type="button" id="tbGo" ${tg.points.length ? "" : "disabled"}><b>${tg.points.length ? `🚀 أطلق ${W.name}` : "اضغط على المدينة مكان الهدف"}</b>
      ${tg.points.length ? `<small>الطلقة ${shot.pearl < 1 ? "نص لولو" : `${ar(shot.pearl)} لولو`} و${money(shot.money)} ريال · يوصل خلال ${secLeft(eta)} · ${ar(hit?.size || 0)} مبنى بالمدى</small>` : ""}</button></div>`;
  $("tbGo")?.addEventListener("click", () => fireStrike());
  $("tbX").addEventListener("click", () => { sfx.tap(); stopTargeting(); });
}
/**
 * The attack panel, in two plain steps: pick the weapon (big cards with what is left), then tap the town where
 * it falls. Every spot is a row (what is there, how many buildings it reaches, how many weapons) with − + and a
 * bin; the launch button says exactly what goes, what it costs and when it lands.
 */
export function targetBar() {
  const tg = WARX.targeting, bar = $("targetBar");
  if (!tg) { bar.hidden = true; return; }
  bar.hidden = false;
  if (tg.plane) { planeBar(tg, bar); return; }
  if (tg.navy) { navyBar(tg, bar); return; }
  const st = WARX.st, ars = st?.arsenal || {}, weapons = readyWeapons(), hit = strikeView();
  const used = (w, skip) => tg.points.reduce((n, p) => n + (p !== skip && p.w === w ? p.n : 0), 0);
  const sel = tg.points[tg.sel];
  if (!tg.w || !weapons.includes(tg.w)) tg.w = sel?.w || weapons[0];
  const brush = sel ? sel.w : tg.w;
  const need = {}; let fee = 0, eta = 0, total = 0;
  for (const p of tg.points) { need[p.w] = (need[p.w] || 0) + p.n; fee += weaponFee(p.w, (visiting ? visiting.home : S).era) * p.n; total += p.n; eta = Math.max(eta, flightMs(me().plot, tg.plot, p.w)); }
  const short = Object.entries(need).find(([w, n]) => (ars[w] || 0) < n);
  const waits = (st?.profile ? launcherTimes(st) : []).filter((x) => x.left > 0);
  const spotName = (p) => { const near = blastArea(tg.list, p.x, p.y, WEAPONS[p.w].blast); return { name: near[0] && near[0].d < 0.5 ? B[near[0].id].name : "أرض", n: near.length }; };
  // folded: only a slim bar (the town, the spots, the launch), so the whole town can be seen and aimed at
  if (tg.min) {
    bar.innerHTML = `<div class="tb-strike tb-min"><div class="tb-head"><button type="button" class="tb-fold" id="tbFold" aria-label="افتح القائمة">▴</button><b>🎯 «${tg.town}»: ${spotsText(tg.points.length)}</b><button type="button" class="tb-close" id="tbX" aria-label="إلغاء الهجوم">✕</button></div>
      <button class="tb-fire" type="button" id="tbGo" ${!tg.points.length || short ? "disabled" : ""}><b>${short ? `ما يكفي ${WEAPONS[short[0]].name}` : tg.points.length ? `🚀 أطلق ${hitsText(total)}` : "اضغط على المدينة مكان الضربة"}</b></button></div>`;
    $("tbFold").addEventListener("click", () => { sfx.tap(); tg.min = false; targetBar(); });
    $("tbGo")?.addEventListener("click", () => fireStrike());
    $("tbX").addEventListener("click", () => { sfx.tap(); stopTargeting(); });
    return;
  }
  bar.innerHTML = `<div class="tb-strike">
    <div class="tb-head"><button type="button" class="tb-fold" id="tbFold" aria-label="صغّر القائمة">▾</button><b>🎯 الهجوم على «${tg.town}»</b><button type="button" class="tb-close" id="tbX" aria-label="إلغاء الهجوم">✕</button></div>
    <div class="tb-step"><i>١</i><b>اختر السلاح</b>${helpButton("topic", "targeting", "اختيار السلاح والهدف")}</div>
    ${weapons.length ? `<div class="tb-cards">${weapons.map((w) => { const l = (ars[w] || 0) - used(w, sel); return helpCard(`<button type="button" class="tb-card ${w === brush ? "on" : ""} ${l < 1 ? "out" : ""}" data-tw="${w}">${weaponIcon(w)}<b>${WEAPONS[w].name}</b><small>${W_POWER[w]} · عندك ${ar(Math.max(0, l))}</small></button>`, "weapon", w, WEAPONS[w].name, { plot: tg.plot }); }).join("")}</div>`
      : `<div class="tb-empty">ما عندك ذخيرة جاهزة. اشترِ من «غرفة العمليات ← الدفاع والدرع».</div>`}
    <div class="tb-step ${tg.points.length ? "" : "now"}"><i>٢</i><b>${tg.points.length ? `أماكن الضربة (${ar(tg.points.length)} من ٦)` : "اضغط على المدينة مكان الضربة"}</b></div>
    ${tg.points.length ? `<div class="tb-list">${tg.points.map((p, i) => { const sp = spotName(p); return `<div class="tb-row ${i === tg.sel ? "on" : ""}" data-pt="${i}"><span class="tb-num">${ar(i + 1)}</span>
      <span class="tb-what"><b>${sp.name}</b><small>${WEAPONS[p.w].name} · يوصل لـ${ar(sp.n)} ${sp.n === 1 ? "مبنى" : "مباني"}</small></span>
      <span class="tb-step2"><button type="button" data-dec="${i}" aria-label="أقل">−</button><b>${ar(p.n)}</b><button type="button" data-inc="${i}" aria-label="أكثر">+</button></span>
      <button type="button" class="tb-bin" data-del="${i}" aria-label="شيل المكان">✕</button></div>`; }).join("")}</div>
      <small class="tb-hint">تضيف مكان بالضغط على المدينة · لتغيير سلاح مكان: اضغط صفّه ثم السلاح</small>` : `<small class="tb-hint">المكان ينضرب هو واللي حوله حسب مدى السلاح. المساجد محمية.</small>`}
    ${waits.length ? `<small class="tb-ready">⏳ يتجهز: ${waits.map((x) => `${x.name} ${secLeft(x.left)}`).join(" · ")}</small>` : ""}
    <button class="tb-fire" type="button" id="tbGo" ${!tg.points.length || short ? "disabled" : ""}>
      <b>${short ? `ما يكفي ${WEAPONS[short[0]].name}` : tg.points.length ? `🚀 أطلق ${hitsText(total)} على ${spotsText(tg.points.length)}` : "🚀 أطلق"}</b>
      ${fee && !short ? `<small>التشغيل ${money(fee)} ريال · يوصل خلال ${secLeft(eta)} · ${ar(hit?.size || 0)} مبنى بالمدى</small>` : ""}</button></div>`;
  const left = (w, p) => (ars[w] || 0) - used(w, p);
  bar.querySelectorAll("[data-tw]").forEach((b) => b.addEventListener("click", () => {
    const w = b.dataset.tw; sfx.tap();
    if (sel) { if (left(w, sel) < 1) { toast(`ما بقى ${WEAPONS[w].name}`, "bad"); return; } sel.w = w; sel.n = Math.min(sel.n, left(w, sel)); }
    tg.w = w; targetBar();
  }));
  bar.querySelectorAll("[data-pt]").forEach((r) => r.addEventListener("click", (e) => { if (e.target.closest("button")) return; sfx.tap(); const i = Number(r.dataset.pt); tg.sel = tg.sel === i ? -1 : i; targetBar(); }));
  bar.querySelectorAll("[data-inc]").forEach((b) => b.addEventListener("click", () => { const p = tg.points[Number(b.dataset.inc)]; if (left(p.w, p) <= p.n) { toast(`ما بقى ${WEAPONS[p.w].name}`, "bad"); return; } p.n = Math.min(8, p.n + 1); sfx.tap(); targetBar(); }));
  bar.querySelectorAll("[data-dec]").forEach((b) => b.addEventListener("click", () => { const p = tg.points[Number(b.dataset.dec)]; p.n = Math.max(1, p.n - 1); sfx.tap(); targetBar(); }));
  bar.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => { tg.points.splice(Number(b.dataset.del), 1); tg.sel = -1; sfx.tap(); targetBar(); }));
  $("tbGo")?.addEventListener("click", () => fireStrike());
  $("tbX").addEventListener("click", () => { sfx.tap(); stopTargeting(); });
  $("tbFold").addEventListener("click", () => { sfx.tap(); tg.min = true; targetBar(); });
  // the launchers' countdown runs every second (only this line changes; a launcher that gets ready redraws the panel)
  clearInterval(WARX.tbTick);
  if (waits.length) WARX.tbTick = setInterval(() => {
    const el = bar.querySelector(".tb-ready"), w = WARX.st?.profile ? launcherTimes(WARX.st).filter((x) => x.left > 0) : [];
    if (!WARX.targeting || !el) { clearInterval(WARX.tbTick); return; }
    if (w.length !== waits.length) { targetBar(); return; }
    el.textContent = `⏳ يتجهز: ${w.map((x) => `${x.name} ${secLeft(x.left)}`).join(" · ")}`;
  }, 1000);
}
/** When each launcher of ours is ready again (a pad or a drone base reloading). */
export function launcherTimes(st) {
  const p = st.profile, now = warNow(), out = [];
  for (const [k, list, kind] of [["p", p.pads, "missilepad"], ["b", p.bases, "dronebase"]]) list.forEach((it, i) => {
    const at = st.reload?.[`${k}${it.x}:${it.y}`] || 0;
    out.push({ key: `${k}${it.x}:${it.y}`, kind, name: `${milStat(kind, it.lvl).name}${list.length > 1 ? ` ${ar(i + 1)}` : ""}`, left: it.wd >= 85 ? -1 : Math.max(0, at - now), broken: it.wd >= 85 });
  });
  return out;
}
async function fireStrike() {
  const tg = WARX.targeting; if (!tg?.points.length) return;
  $("tbGo").disabled = true;
  await warSyncNow();
  const op = `${tg.plane ? "air" : "salvo"}${warReq()}`, targets = tg.points.map((p) => ({ x: p.x, y: p.y, load: { [p.w]: p.n } }));
  const send = () => tg.navy ? warApi("navy", { op, w: tg.navy, to: tg.plot, x: tg.points[0].x, y: tg.points[0].y }).then((r) => r.op ? { ...r, ops: [r.op] } : r) : tg.plane ? warApi("air", { op, kind: "sortie", plane: tg.plane, to: tg.plot, targets: targets.map(({ x, y }) => ({ x, y })) }) : warApi("salvo", { op, to: tg.plot, targets });
  let r = await send();
  if (r.error === "ما قدرت أوصل للسيرفر: جرّب بعد شوي") { await new Promise((ok) => setTimeout(ok, 1500)); r = await send(); } // the same id: never twice
  if (r.error) {
    toast(r.error, "bad"); sfx.deny(); if ($("tbGo")) $("tbGo").disabled = false;
    // the spot that cannot be hit is taken off (the others stay ready) and marked where it is
    const bad = Number.isInteger(r.spot) && WARX.targeting === tg ? tg.points[r.spot] : null;
    if (bad) { tg.points.splice(r.spot, 1); tg.sel = -1; world.fx?.badSpot?.(bad.x, bad.y); targetBar(); }
    return;
  }
  const plane = tg.plane, navy = tg.navy, layout = plane || navy ? filmTown(tg) : null;
  if (PLANES[plane]?.anon && r.ops?.[0]?.salvo) (WARX.myGhost ||= new Set()).add(r.ops[0].salvo); // our own B-52: our film tells it, not the banner
  if (layout) try { layout.snap = world.filmSnapshot(); } catch (e) { console.warn("film town", e); } // his town as drawn now (still visiting)
  stopTargeting(!plane && !navy && !WARX.scene); // a salvo keeps the target in hand: its scene shows it again without reading it anew
  // the owner, 7 Dec 2026: a plane or a warship has only its film. The plane takes off (the stick is his if he wants it),
  // the warship fires at sea; the strike lands on his real town when it really does, as the server decided; then the report.
  if (plane || navy) { filmReport(await filmStrike(r.ops, "out", { layout }), true); warPoll(true); return; }
  warSalvoScene(r.ops, true); // ours first; an attack on us that lands meanwhile plays after
  warPoll(true);
}
// ---------- the film is the only scene of a plane or a warship (the owner, 7 Dec 2026) ----------
/** The film a strike plays: { plane } for a plane's bombs, { missile } for a warship's; null for every other weapon. */
export function filmOf(ops) {
  for (const o of ops || []) for (const w of Object.keys(o.load || {})) { const W = WEAPONS[w]; if (W?.plane) return { plane: W.plane }; if (W?.navy) return { missile: w }; }
  return null;
}
/** The server's result as the film reads it: per spot, what was stopped, and every building hit with its damage after it. */
const filmRes = (ops) => ops.map((o) => {
  const r = o.result || {}, hits = r.hits || [], area = r.area || (r.dmg ? [{ x: o.x, y: o.y, after: r.after, flat: r.flat }] : []);
  return { x: o.x, y: o.y, blocked: r.blocked || "", stop: hits.filter((h) => h.intercepted).length, sent: hits.length, area: area.map((a) => [a.x, a.y, Math.round(a.after || 0), a.flat ? 1 : 0]) };
});
/** Waits for the strike to land and the server's result of every spot (null if it never comes). */
async function filmResults(ops) {
  const wait = Math.max(...ops.map((o) => o.arriveAt || 0)) - warNow();
  if (wait > 0) await new Promise((ok) => setTimeout(ok, wait + 300));
  const done = [];
  for (const o of ops) { const d = o.result ? o : await opResult(o); if (!d) return null; done.push(d); }
  return done;
}
/** The town on screen as the film builds it: its tiles and the game's own models, standing as they stood before the strike. */
function filmTownNow(ops) {
  const list = [];
  S.tiles.forEach((t, i) => { if (t.b && !(t.b.build > 0)) list.push({ x: i % N, y: Math.floor(i / N), id: t.b.id, lvl: t.b.lvl || 0, span: t.b.span || 1 }); });
  // a strike that already landed: the hit buildings put back for the picture only, then at once as they stand (saves never see it)
  const landed = ops.filter((o) => o.result), keep = new Map();
  for (const o of landed) for (const a of o.result.area || [{ x: o.x, y: o.y }]) { const t = S.tiles[idx(a.x, a.y)]; if (t?.b) keep.set(`${a.x}:${a.y}`, [t.b.wd, t.b.flat]); }
  if (landed.length) salvoBefore(landed);
  const L = filmTown({ points: ops.map((o) => ({ x: o.x, y: o.y })), list });
  try { L.snap = world.filmSnapshot(); } catch (e) { console.warn("film town", e); }
  if (landed.length) {
    for (const [k, [wd, flat]] of keep) { const [x, y] = k.split(":").map(Number), t = S.tiles[idx(x, y)]; if (!t?.b) continue; if (wd) t.b.wd = wd; else delete t.b.wd; if (flat) t.b.flat = flat; else delete t.b.flat; }
    world.sync(S, { buildings: true });
  }
  return L;
}
/**
 * Plane or warship operations as the film over the town they fall on (the same spots, the server's result).
 * mode "out": ours, in the air now (the hangar, the takeoff; the strike waits for its real landing);
 * "landed": already landed (ours, on us, or watched) and "replay": the short film (no hangar), ending after the sum.
 * Returns the operations with their results, or null (the film skipped before it landed: the report comes with the result).
 */
export async function filmStrike(ops, mode, { layout = null, title = "" } = {}) {
  const f = filmOf(ops); if (!f || !ops.length) return null;
  const mine = !WARX.scene; if (mine) WARX.scene = { op: ops[0], film: true }; // nothing else plays over it
  for (const o of ops) WARX.watched.add(o.id); // ours to show: the poll never plays it again
  // one dark cover from the first film to the last: the game's own town never shows between them or while one loads
  const cover = document.createElement("div"); cover.style.cssText = "position:fixed;inset:0;z-index:399;background:#0b1622"; document.body.append(cover);
  try {
    const first = ops[0];
    if (!layout) { if (!(await sceneTown(first.to))) return ops.every((o) => o.result) ? ops : null; layout = filmTownNow(ops); }
    const live = ops.some((o) => !o.result), out = mode === "out";
    let done = live ? null : ops;
    const feed = live ? async (send) => { done = await filmResults(ops); send({ t: "result", res: done ? filmRes(done) : null }); } : null;
    const go = () => ({ foe: first.toTown, town: layout, real: 1, eta: live ? Math.max(...ops.map((o) => o.arriveAt || 0)) - warNow() : 0, res: live ? null : filmRes(ops), short: !out, title });
    let why = "";
    if (f.plane) why = await filmScene(await filmHtml("air"), "airLaunch", { ...go(), plane: f.plane }, feed);
    else {
      why = await filmScene(await filmHtml("port"), "portLaunch", { w: f.missile === "kasir" ? "sub" : "bs", foe: first.toTown, auto: 1 });
      if (why !== "skip") why = await filmScene(await filmHtml("air"), "airLaunch", { ...go(), missile: f.missile }, feed);
    }
    if (!done) { for (const o of ops) { WARX.watched.delete(o.id); WARX.filmSkip.add(o.id); } return null; } // skipped in the air: its report when it lands
    for (const d of done) { markPlayed(d.id); WARX.watched.add(d.id); }
    return done;
  } finally { cover.remove(); if (mine) WARX.scene = null; }
}
/** After our own film: back home and the report (or, skipped in the air, a word that it comes when it lands). */
function filmReport(done, fresh) {
  if (visiting && !WARX.targeting) leaveVisit();
  if (!done) { toast("✈️ الضربة بالجو: تقريرها يوصلك أول ما توصل", ""); return; }
  if (done.length > 1) salvoReport(done, fresh); else opReport(done[0], fresh);
}
/** His town as the air film builds it: the tiles around the chosen spots, each as a kind (trials/air buildReal). */
function filmTown(tg) {
  const c = [tg.points.reduce((n, p) => n + p.x, 0) / tg.points.length, tg.points.reduce((n, p) => n + p.y, 0) / tg.points.length];
  const KIND = { home: "h", shop: "s", serv: "v", util: "u", mil: "x", proj: "p", state: "p", farm: "f", deco: "d" };
  const kind = (id) => id === "mosque" ? "m" : id === "park" ? "g" : id === "road" ? "r" : B[id]?.cat === "road" ? "a" : KIND[B[id]?.cat] || "h";
  const b = tg.list.filter((t) => B[t.id]?.cat !== "part").slice(0, 4000).map((t) => [t.x, t.y, kind(t.id), t.lvl || 0, t.span || 1]);
  return { c, p: tg.points.map((p) => [p.x, p.y]), b };
}
/** The launch films (trials/air, trials/port/launch): pages kept as strings; the one-file copies carry them inline. */
async function filmHtml(k) {
  try {
    if (k === "air") return typeof AIR_LAUNCH_HTML !== "undefined" ? AIR_LAUNCH_HTML : (await import("./air-launch-scene.js")).AIR_LAUNCH_HTML;
    return typeof PORT_LAUNCH_HTML !== "undefined" ? PORT_LAUNCH_HTML : (await import("./port-launch-scene.js")).PORT_LAUNCH_HTML;
  } catch (e) { console.warn("film", e); return null; }
}
/** One film over the whole screen; it says «ready», gets its orders, and says «end» (or is skipped, or runs out). */
function filmScene(html, tag, go, feed = null) {
  return new Promise((done) => {
    if (!html) { done(); return; }
    const box = document.createElement("div"), fr = document.createElement("iframe"), skip = document.createElement("button");
    box.className = "film-box"; box.style.cssText = "position:fixed;inset:0;z-index:400;background:#0b1622";
    fr.title = "مشهد الإطلاق"; fr.allow = "autoplay"; fr.style.cssText = "width:100%;height:100%;border:0;display:block;opacity:0;transition:opacity .35s"; // shown once it has its orders: its own menus never flash up
    skip.type = "button"; skip.textContent = "تخطّى ⏭";
    skip.style.cssText = "position:absolute;top:calc(env(safe-area-inset-top) + 56px);left:12px;z-index:2;border:1px solid #8a6a3a;border-radius:999px;padding:6px 12px;background:#241c15dd;color:#f3e2bd;font:700 12px Almarai,system-ui";
    let timer = 0, over = false;
    filmSound(true); globalThis.RAFAYA_FILM = true; crumb({ phase: `film:${tag || ""}` });
    const end = (why) => {
      if (over) return; over = true; // ended once only
      filmSound(false); filmAudioEnd(); globalThis.RAFAYA_FILM = false; crumb({ phase: "film-end" }); clearTimeout(timer); removeEventListener("message", on);
      // free the film before it goes: its 3D drawing given back to the phone and its page emptied. A removed frame
      // otherwise keeps its whole town and models in memory a while, and a few films in a war made the phone start the page again.
      try { fr.contentWindow?.document.querySelectorAll("canvas").forEach((c) => { const g = c.getContext("webgl2") || c.getContext("webgl"); g?.getExtension("WEBGL_lose_context")?.loseContext(); }); } catch { /* its own page: fine */ }
      try { fr.removeAttribute("srcdoc"); fr.src = "about:blank"; } catch { /* fine */ }
      box.remove(); done(why);
    };
    const on = (e) => {
      const d = e.data; if (e.source !== fr.contentWindow || !d?.[tag]) return;
      if (d.t === "ready") {
        fr.contentWindow.postMessage({ [tag]: 1, t: "go", ...go }, "*"); setTimeout(() => (fr.style.opacity = 1), 3000); // at the latest
        feed?.((m) => { try { fr.contentWindow?.postMessage({ [tag]: 1, ...m }, "*"); } catch (e) { /* the film is gone */ } }); // later news for it (the server's result)
      }
      else if (d.t === "shown") fr.style.opacity = 1; // its first real picture is up (his town, the camera in place): never a sample town or a half-built one
      else if (d.t === "end" || d.t === "back") end(d.t);
    };
    timer = setTimeout(end, 240000); // a stuck film never holds the game
    addEventListener("message", on); skip.addEventListener("click", () => end("skip"));
    fr.srcdoc = html; box.append(fr, skip); document.body.append(box);
  });
}
export function stopTargeting(keep) {
  WARX.targeting = null; clearInterval(WARX.tbTick);
  document.body.classList.remove("targeting");
  world.fx?.showTargets(null);
  world.fx?.showStrike(null);
  $("targetBar").hidden = true;
  if (visiting && !keep) leaveVisit(); // keep: his salvo plays on the target already drawn (a big home town is not built again for it)
}
/** A tap while targeting: a spot (anywhere but a mosque); tapping a chosen spot selects it. */
export function targetTap(x, y) {
  const tg = WARX.targeting, b = S.tiles[idx(x, y)]?.b;
  if (b && !canTarget(b.id)) { world.fx?.badSpot?.(x, y); toast("المساجد محمية: ما تنقصف", "bad"); sfx.deny(); return; }
  if (b?.repEnd > warNow() && !(b.build > 0)) { world.fx?.badSpot?.(x, y); toast(`${B[b.id]?.name || "المبنى"} يتصلح الحين: محمي لين يخلص إصلاحه (باقي ${minutesText(b.repEnd - warNow())})`, "bad"); sfx.deny(); return; }
  if (!tg.list.some((t) => Math.hypot(t.x - x, t.y - y) <= 3)) { world.fx?.badSpot?.(x, y); toast("اختر مكان قريب من مباني المدينة", "bad"); sfx.deny(); return; }
  const at = tg.points.findIndex((p) => Math.abs(p.x - x) <= 0 && Math.abs(p.y - y) <= 0);
  if (at >= 0) { tg.points.splice(at, 1); tg.sel = -1; sfx.tap(); targetBar(); return; } // a chosen spot tapped again: taken off
  if (tg.navy) { tg.points = [{ x, y, w: tg.navy, n: 1 }]; tg.sel = -1; sfx.tap(); warSfx?.lock?.(); targetBar(); return; }
  if (tg.plane) { // a plane: its own bombs on up to its number of spots
    const P = PLANES[tg.plane];
    if (tg.points.length >= P.targets) { if (P.targets === 1) tg.points = []; else { toast(`${P.name} تضرب ${ar(P.targets)} أهداف بالكثير`, "bad"); sfx.deny(); return; } }
    tg.points.push({ x, y, w: P.bomb, n: P.per }); tg.sel = -1; sfx.tap(); warSfx?.lock?.(); targetBar(); return;
  }
  if (tg.points.length >= 6) { toast("الدفعة ٦ أماكن بالكثير", "bad"); sfx.deny(); return; }
  // the strongest weapon still left after the spots already chosen
  const used = {}; for (const p of tg.points) used[p.w] = (used[p.w] || 0) + p.n;
  const ars = WARX.st?.arsenal || {}, has = (k) => (ars[k] || 0) - (used[k] || 0) >= 1;
  const w = tg.w && has(tg.w) ? tg.w : readyWeapons().find(has); // the weapon picked in step one (or the next one left)
  if (!w) { toast("خلصت الذخيرة الجاهزة: كل اللي عندك موزّع على الأماكن", "bad"); sfx.deny(); return; }
  tg.points.push({ x, y, w, n: 1 }); tg.sel = -1;
  sfx.tap(); warSfx?.lock?.();
  targetBar();
}
/** The screen flashes at a hit: white heat, then red, fading (stronger for heavier weapons). */
function screenFlash(k) {
  let el = document.getElementById("warFlash");
  if (!el) { el = document.createElement("div"); el.id = "warFlash"; document.body.append(el); }
  el.style.setProperty("--k", String(k));
  el.classList.remove("on"); void el.offsetWidth; el.classList.add("on");
  if (navigator.vibrate) try { navigator.vibrate(Math.round(60 + k * 120)); } catch { /* no vibration */ }
}
export function sceneUi(on) {
  const ui = $("warScene");
  if (world.fx) world.fx.onFlash = screenFlash;
  ui.hidden = !on;
  document.body.classList.toggle("war-scene", !!on);
  crumb({ scene: on ? (WARX.scene?.watch ? "watch" : WARX.scene?.replay ? "replay" : "war") : "" });
  if (!on) { $("warBanner").hidden = true; $("warMap").hidden = true; roomAfterScene(); setTimeout(() => { if (!WARX.scene && WARX.st && sheetFor !== "war-report") warWatch(WARX.st); }, 1500); }
}
export function banner(text, cls = "") {
  const b = $("warBanner");
  b.textContent = text; b.className = `war-banner ${cls}`; b.hidden = false;
  clearTimeout(banner.t); banner.t = setTimeout(() => { b.hidden = true; }, 2600);
}
export const fxSfx = () => ({ prep: () => warSfx.prep(), launch: (w) => warSfx.launch(w), drone: (w) => warSfx.drone(w), whoosh: (w) => warSfx.whoosh(w), intercept: () => warSfx.intercept(), airBurst: () => warSfx.airBurst(), boom: (w) => warSfx.boom(w), alarm: () => warSfx.alarm(), radar: () => warSfx.radar() });
/** Where the attack comes from, as a direction on the ground of the target town. */
export function dirFrom(from, to) { const [ax, ay] = worldXY(from), [bx, by] = worldXY(to); const d = Math.hypot(ax - bx, ay - by) || 1; return { x: (ax - bx) / d, z: (ay - by) / d }; }
/** The al-Jouf map with the operation's path and a moving marker, until it arrives (or is skipped). */
export function mapFlight(op, quick) {
  return new Promise((resolve) => {
    const box = $("warMap");
    box.hidden = false;
    const { cols, rows } = WORLD, cell = 5, [ax, ay] = worldXY(op.from), [bx, by] = worldXY(op.to);
    const P = (x, y) => [x * cell + cell / 2, y * cell + cell / 2];
    const [x1, y1] = P(ax, ay), [x2, y2] = P(bx, by), mx = (x1 + x2) / 2, my = Math.min(y1, y2) - Math.hypot(x2 - x1, y2 - y1) * 0.25;
    const missile = Object.keys(op.load).some((w) => WEAPONS[w].kind !== "drone");
    const pad = 22, vx = Math.max(0, Math.min(x1, x2) - pad), vy = Math.max(0, Math.min(y1, y2, my) - pad), vw = Math.min(cols * cell, Math.abs(x2 - x1) + pad * 2), vh = Math.min(rows * cell, Math.abs(Math.max(y1, y2) - Math.min(y1, y2, my)) + pad * 2);
    const labels = WORLD.places.map((p) => `<text x="${p.x * cell + cell / 2}" y="${p.y * cell + cell / 2}" class="wm-place">${p.name}</text>`).join("");
    box.innerHTML = `<div class="wf-head"><b>${missile ? "🚀" : "🛩️"} ${weaponsText(op.load)}</b><small>من «${op.fromTown}» إلى «${op.toTown}» · الهدف: ${op.bname}</small></div>
      <svg viewBox="${vx} ${vy} ${Math.max(vw, 60)} ${Math.max(vh, 40)}" class="wf-map"><rect x="0" y="0" width="${cols * cell}" height="${rows * cell}" fill="#e6cf9c"/>${labels}
        <path d="M${x1},${y1} Q${mx},${my} ${x2},${y2}" class="wf-path ${missile ? "fast" : ""}"/>
        <circle cx="${x1}" cy="${y1}" r="2.4" class="wf-from"/><circle cx="${x2}" cy="${y2}" r="2.6" class="wf-to"/><circle cx="${x2}" cy="${y2}" r="5" class="wf-ping"/>
        <text x="${x1}" y="${y1 - 4}" class="wf-name">${op.fromTown}</text><text x="${x2}" y="${y2 - 5}" class="wf-name">${op.toTown}</text>
        <g id="wfDot"><circle r="2.2" class="wf-dot ${missile ? "fast" : ""}"/></g></svg>
      <div class="wf-foot"><span id="wfLeft"></span></div>`;
    const dot = $("wfDot"), left = $("wfLeft");
    const t0 = op.launchAt, t1 = op.arriveAt, start = performance.now();
    const quickMs = 3200;
    const tick = () => {
      if (WARX.skipFlight) { WARX.skipFlight = false; box.hidden = true; resolve(false); return; }
      const k = quick ? Math.min(1, (performance.now() - start) / quickMs) : Math.max(0, Math.min(1, (warNow() - t0) / Math.max(1, t1 - t0)));
      const q = 1 - k, x = q * q * x1 + 2 * q * k * mx + k * k * x2, y = q * q * y1 + 2 * q * k * my + k * k * y2;
      dot.setAttribute("transform", `translate(${x} ${y})`);
      left.textContent = quick ? "إعادة" : k >= 1 ? "وصل… ننتظر النتيجة" : `⏳ يوصل بعد ${secLeft(t1 - warNow())}`;
      if (k >= 1) { setTimeout(() => { box.hidden = true; resolve(true); }, 400); return; }
      requestAnimationFrame(tick);
    };
    tick();
  });
}
/** Wait for the server's result (it decides at the arrival time). */
export async function opResult(op) {
  for (let i = 0; i < 20; i++) {
    const r = await warApi("op", { op: op.id });
    if (r.op?.status === "done") return r.op;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return null;
}
/** A big town on its way home is built a moment after the town before is let go (main.js leaveVisit): a scene at home waits for it. */
const homeBuilt = () => (world.blankFor ? new Promise((ok) => setTimeout(ok, 400)) : null);
/** Look at a town for a scene (like a visit, without the visit bar). */
export async function sceneTown(plot) {
  if (plot === me()?.plot) { if (visiting) leaveVisit(); await homeBuilt(); return true; }
  await visitTown(plot, { scene: true });
  return !!visiting;
}
export function incomingOpts(op, prof) { return salvoOpts([op], prof); }
/** The scene of one operation or a whole salvo: every spot with its weapons, its blast and what it reached. */
export function salvoOpts(ops, prof) {
  const live = ops.filter((op) => op.result && !op.result.blocked), first = ops[0];
  const town = S; // the blast falls only on the town the scene began in, never on the one shown after it (the owner, 15 Dec 2026)
  return {
    x: first.x, y: first.y, dir: dirFrom(first.from, first.to), detected: ops.some((op) => op.detected),
    strikes: live.map((op) => ({
      x: op.x, y: op.y, dir: dirFrom(op.from, op.to), r: Math.max(...Object.keys(op.load).map((w) => WEAPONS[w].blast || 0.7)),
      weapons: op.result.hits.map((h) => ({ ...h, kind: WEAPONS[h.w].kind === "jet" ? "missile" : WEAPONS[h.w].kind })), area: op.result.area || [{ x: op.x, y: op.y, dmg: op.result.dmg, after: op.result.after }],
      onHit: (dmg) => {
        if (S !== town) return;
        let changed = false;
        for (const a of op.result.area || [{ x: op.x, y: op.y, after: op.result.after }]) { const t = S.tiles[idx(a.x, a.y)]; if (t?.b && (t.b.wd || 0) < a.after) { t.b.wd = Math.min(100, a.after); changed = true; } if (t?.b && a.flat && !t.b.flat) { t.b.flat = true; changed = true; } } // the blast: now it falls
        if (changed) world.sync(S, { buildings: true });
        if (dmg) floatAt(op.x, op.y, `💥 −${ar(op.result.dmg)}٪${(op.result.area?.length || 1) > 1 ? ` · ${ar(op.result.area.length)} مباني` : ""}`, "down");
      }
    })),
    noAmmo: live.some((op) => op.result.airdef > 0 && !op.result.hits.some((h) => h.tried)),
    airdefs: (prof?.airdefs || []).filter((a) => !((a.wd || 0) >= 85)).map((a) => ({ x: a.x, y: a.y })), radars: (prof?.radars || []).map((a) => ({ x: a.x, y: a.y })),
    banner, sfx: fxSfx()
  };
}
/** The buildings a salvo hit, put back as they stood before it (the scene then shows the damage arriving). */
/** A replay: how the struck spots stand now (damage and rubble), to put back after it whatever it showed. */
function keepState(town, ops, keep) {
  for (const o of ops) for (const a of o.result?.area || [{ x: o.x, y: o.y }]) { const t = town.tiles[idx(a.x, a.y)]; if (t?.b) keep.set(`${a.x}:${a.y}`, [t.b, t.b.wd, t.b.flat]); }
}
function putBack(town, keep) {
  for (const [k, [b, wd, flat]] of keep) {
    const [x, y] = k.split(":").map(Number), t = town.tiles[idx(x, y)];
    if (t?.b !== b) continue;
    if (wd) b.wd = wd; else delete b.wd;
    if (flat) b.flat = flat; else delete b.flat;
  }
  if (S === town) world.sync(S, { buildings: true });
}
function salvoBefore(ops) {
  for (const op of ops) for (const a of op.result?.area || []) { const t = S.tiles[idx(a.x, a.y)]; if (t?.b) { if (a.before) t.b.wd = a.before; else delete t.b.wd; if (a.flat) delete t.b.flat; } } // standing until the blast (rubble only after it)
  world.sync(S, { buildings: true });
}
/** How the attacks on us are shown (the mayor's choice, kept on the phone): "full", "fast" or "off" (the report only). */
export const sceneMode = () => store.get("rafaya-war-scenes") || "full";
export const setSceneMode = (m) => store.set("rafaya-war-scenes", m);
/** Every attack on us that landed and was not shown yet (from every town), or just this one's salvo. */
function landedOnUs(op) {
  const played = warPlayed(), st = WARX.st;
  const all = (st?.ops || []).filter((o) => o.side === "in" && o.status === "done" && !played.has(o.id) && !(o.salvo && st.ops.some((x) => x.salvo === o.salvo && x.status === "flying")));
  return all.length ? all.slice(0, 24) : salvoOf(op).filter((o) => o.status === "done");
}
/** The operations launched with this one (a salvo), or just it. */
export const salvoOf = (op) => (op.salvo ? (WARX.st?.ops || []).filter((o) => o.salvo === op.salvo) : [op]);
/** Townsfolk' view of the defending town's defence, for the scene (radars and batteries are on the map). */
/** The missiles the pad's scene fires: up to three, each kind in the load before any repeats, so a mixed salvo shows
 *  its different missiles (the owner, 17 Dec 2026: «تطلق اكثر من صاروخ بالمنصه 3 صواريخ والصواريخ مو وحده اشكال مختلفه»). */
export function salvoIds(load) {
  const kinds = Object.keys(load || {}).filter((w) => WEAPONS[w]?.kind === "missile" && !WEAPONS[w].plane && !WEAPONS[w].navy && load[w] > 0);
  const left = Object.fromEntries(kinds.map((w) => [w, load[w]])), out = [];
  while (out.length < 3 && kinds.some((w) => left[w] > 0)) for (const w of kinds) if (left[w] > 0 && out.length < 3) { out.push(w); left[w]--; }
  return out;
}
export function defenceOf(s) {
  const out = { airdefs: [], radars: [] };
  // only a working battery fires in the scene (17 Dec 2026: interceptors rose from a battery that was rubble; the server
  // stops weapons with working ones only, wd < 85)
  s.tiles.forEach((t, i) => { if (t.b?.id === "airdef" && !(t.b.build > 0) && !t.b.flat && (t.b.wd || 0) < 85) out.airdefs.push({ x: i % N, y: Math.floor(i / N) }); if (t.b?.id === "radar" && !(t.b.build > 0)) out.radars.push({ x: i % N, y: Math.floor(i / N) }); });
  return out;
}
/** Our own operation: the launch at home, the flight on the map, then the result at the target. */
/** A strike on the sea (a port, a ship: js/port-navy-server.js) has no scene in the town: its note tells it. */
const seaOp = (o) => o?.sea != null;
export async function warOpScene(op, launch) {
  if (WARX.scene) return;
  if (seaOp(op)) { toast(`🌊 ${op.bname || "ضربة بحرية"}: ${op.result ? "وصلت، والتقرير بالإشعارات" : "انطلقت"}`, ""); return; }
  WARX.scene = { op };
  sceneUi(true); closeSheet(); setTool(null);
  try {
    if (launch && Object.keys(op.load).some((w) => WEAPONS[w].plane || WEAPONS[w].navy)) { if (visiting) leaveVisit(); } // a plane: it takes off from the airport (no launcher scene)
    else if (launch) {
      if (visiting) leaveVisit();
      const missile = Object.keys(op.load).some((w) => WEAPONS[w].kind !== "drone");
      const wid = Object.keys(op.load).find((w) => WEAPONS[w].kind === (missile ? "missile" : "drone"));
      const at = (missile ? op.pads?.[0] : op.bases?.[0]) || [N / 2, N / 2];
      const d = dirFrom(op.to, op.from);
      await world.fx.playLaunch({ x: at[0], y: at[1], kind: missile ? "missile" : "drone", wid, n: op.load[wid], wids: missile ? salvoIds(op.load) : null, dir: { x: d.x, z: d.z }, sfx: fxSfx() });
      world.fx.clear();
    }
    const arrived = await mapFlight(op, !launch);
    if (!arrived) { toast("العملية مكمّلة بالجو، وتوصلك النتيجة لا وصلت", ""); return; }
    const done = op.result ? op : await opResult(op);
    if (!done) { toast("النتيجة تتأخر: تلقاها بسجل العمليات", ""); return; }
    markPlayed(done.id); WARX.watched.add(done.id);
    if (await sceneTown(done.to)) {
      if (done.result.blocked) banner({ gone: "الهدف ما عاد موجود", shield: "المدينة دخلت درع الحماية", truce: "دخلت الهدنة قبل الوصول" }[done.result.blocked], "bad");
      else await world.fx.playIncoming(incomingOpts(done, defenceOf(S)));
    }
    world.fx.clear();
    if (visiting) leaveVisit(); // back home before the report
    opReport(done, true);
  } finally {
    sceneUi(false); WARX.scene = null; world.fx.clear();
    if (visiting && !WARX.targeting) { const keep = sheetFor; leaveVisit(); if (keep === "war-report") opReport(WARX.lastReport, true); }
  }
}
/** Our operation's result arrived while no scene was on: straight to the target town, the hits, then the report. */
async function resultScene(op) {
  if (WARX.scene || !op.result) return;
  const ops = salvoOf(op).filter((o) => o.result);
  const report = () => { if (ops.length > 1) salvoReport(ops, true); else opReport(op, true); };
  // a big town (the owner, 8 Dec 2026, «حاره ابو النار»): no town is built for a result he was not watching; it plays only on
  // the target he is looking at already, and he stays there
  const heavy = heavyTown(visiting ? visiting.home : S), onIt = !!visiting && String(visiting.code) === String(op.to);
  if (sceneMode() === "off" || (filmOf(ops) && ops.every((o) => WARX.filmSkip.has(o.id))) || (heavy && !onIt)) { report(); return; }
  if (filmOf(ops)) { filmReport(await filmStrike(ops, "landed"), true); return; } // a plane or a warship: its film
  WARX.scene = { op };
  sceneUi(true); closeSheet(); setTool(null);
  world.fx.speed = sceneMode() === "fast" ? 2.2 : 1;
  try {
    banner(`🎯 ضربتك على «${op.toTown}» وصلت`, "");
    if (heavy || await sceneTown(op.to)) {
      salvoBefore(ops);
      if (ops.some((o) => !o.result.blocked)) await world.fx.playIncoming(salvoOpts(ops, defenceOf(S)));
      else banner({ gone: "الهدف ما عاد موجود", shield: "المدينة دخلت درع الحماية", truce: "دخلت الهدنة قبل الوصول" }[op.result.blocked] || "ما أصابت", "bad");
    }
    world.fx.clear();
    if (visiting && !heavy) leaveVisit();
    report();
  } finally {
    sceneUi(false); WARX.scene = null; world.fx.clear();
    if (visiting && !WARX.targeting) { if (heavy) $("visitBar").hidden = false; else leaveVisit(); }
  }
}
/** An attack on us that just landed, played in our own town. */
export async function warDefenseScene(op, replay = false) {
  if (WARX.scene) return;
  if (visiting && !replay) leaveVisit(); // it plays at home, wherever the mayor was looking
  // everything that landed on us plays together in one scene (several towns, many missiles), then one report
  const all = replay ? salvoOf(op).filter((o) => o.status === "done") : landedOnUs(op);
  for (const o of all) { markPlayed(o.id); WARX.watched.add(o.id); }
  const ops = all.filter((o) => !seaOp(o)); if (!ops.length) return;
  const mode = replay ? "full" : sceneMode();
  if (mode === "off") { if (sheetFor !== "warroom") salvoReport(ops, true); else toast(`📋 وصلت ${ar(ops.length)} ضربات: التقرير بالسجل`, "bad"); return; }
  WARX.scene = { op };
  sceneUi(true); closeSheet(); setTool(null);
  world.fx.speed = mode === "fast" ? 2.2 : 1;
  try {
    await homeBuilt();
    const towns = [...new Set(ops.map((o) => o.fromTown))];
    banner(towns.length > 1 ? `🚨 هجمات من ${towns.map((t) => `«${t}»`).join(" و")}!` : ops.length > 1 ? `🚨 ${ar(ops.length)} ضربات من «${towns[0]}»!` : `🚨 هجوم من «${towns[0]}»!`, "bad");
    const keys = ops.flatMap((o) => (o.result.area || [{ x: o.x, y: o.y }]).map((a) => `${a.x}:${a.y}`)), reps = keys.map((k) => [k, world.fx.repairs.get(k)]).filter(([, r]) => r);
    for (const [k] of reps) world.fx.repairs.delete(k); // the deputy's repairs start after the hit, not before
    const plain = ops.filter((o) => !filmOf([o])), films = filmGroups(ops.filter((o) => filmOf([o])));
    if (plain.length) {
      salvoBefore(plain);
      if (reps.length) setTimeout(() => { for (const [k, r] of reps) world.fx.repairs.set(k, r); world.sync(S, { buildings: true }); }, 9000);
      if (plain.some((o) => !o.result.blocked)) await world.fx.playIncoming(salvoOpts(plain, defenceOf(S)));
      world.fx.clear();
    } else if (reps.length) { for (const [k, r] of reps) world.fx.repairs.set(k, r); world.sync(S, { buildings: true }); }
    for (const g of films) await filmStrike(g, "landed", { title: `🚨 «${g[0].fromTown}» يضرب مدينتك` }); // a plane or a warship: its film over our town
    if (ops.length > 1) salvoReport(ops, true); else opReport(op, true);
  } finally { sceneUi(false); WARX.scene = null; world.fx.clear(); }
}
/** Plane and warship strikes in their films, each operation with the rest of its salvo. */
function filmGroups(ops) { const by = new Map(); for (const o of ops) { const k = o.salvo || o.id; if (!by.has(k)) by.set(k, []); by.get(k).push(o); } return [...by.values()]; }
/** Our salvo: the launch at home, the flight on the map, then every spot at the target together. */
/** A town heavy to build on a phone (many buildings): built as few times as can be in a scene. */
/** A short breath between two towns: the phone lets go of the one just taken down before the next is built. */
const breath = () => new Promise((ok) => { try { world.renderer.renderLists.dispose(); } catch { /* fine */ } setTimeout(ok, 250); });
export async function warSalvoScene(ops, launch) {
  ops = (ops || []).filter((o) => !seaOp(o));
  if (WARX.scene || !ops?.length) { if (launch && visiting && !WARX.targeting && !WARX.scene) leaveVisit(); return; } // never left on the target with no way back
  if (filmOf(ops)) { ROOM.back = true; filmReport(await filmStrike(ops, ops.some((o) => !o.result) ? "out" : "landed"), true); return; }
  WARX.scene = { op: ops[0] };
  ROOM.back = true; ROOM.tab = "log";
  sceneUi(true); closeSheet(); setTool(null);
  world.fx.speed = sceneMode() === "fast" ? 2.2 : 1;
  // The target he aimed at is kept as it was read (8 Dec 2026, «حاره ابو النار»: the page started again as his missiles
  // flew): it is not downloaded and unpacked again for the strike, and each town is let go before the next is built.
  const back = launch && visiting && ops.every((o) => String(o.to) === String(visiting.code)) ? { code: visiting.code, info: visiting.info, comments: visiting.comments, town: S } : null;
  // a big town launching from the target (the owner, 8 Dec 2026, «حاره ابو النار»): its launch is seen on the pad's quarter
  // only, and the target stays as read; the whole town is built again only once the scene is over
  let staged = false, stay = false;
  const heavy = heavyTown(visiting ? visiting.home : S);
  try {
    if (launch && ops.some((o) => Object.keys(o.load).some((w) => WEAPONS[w].plane || WEAPONS[w].navy))) { if (visiting) leaveVisit(); }
    else if (launch) {
      const load = {}; for (const o of ops) for (const [w, n] of Object.entries(o.load)) load[w] = (load[w] || 0) + n;
      const missile = Object.keys(load).some((w) => WEAPONS[w].kind === "missile");
      const wid = Object.keys(load).find((w) => WEAPONS[w].kind === (missile ? "missile" : "drone"));
      const at = (missile ? ops[0].pads?.[0] : ops[0].bases?.[0]) || [N / 2, N / 2];
      staged = !!(visiting && heavy); // aimed from another town too: home is never built whole for the launch
      if (staged) { crumb({ phase: "launch-stage" }); await breath(); launchStage(visiting.home, at[0], at[1]); await breath(); }
      else if (visiting) { leaveVisit(); await breath(); }
      crumb({ phase: "launch" });
      const d = dirFrom(ops[0].to, ops[0].from);
      await world.fx.playLaunch({ x: at[0], y: at[1], kind: missile ? "missile" : "drone", wid, n: Math.min(4, load[wid]), wids: missile ? salvoIds(load) : null, dir: { x: d.x, z: d.z }, sfx: fxSfx() });
      world.fx.clear();
    }
    const last = ops.slice().sort((a, b) => b.arriveAt - a.arriveAt)[0];
    crumb({ phase: "map" });
    const arrived = await mapFlight({ ...last, load: ops.reduce((l, o) => { for (const [w, n] of Object.entries(o.load)) l[w] = (l[w] || 0) + n; return l; }, {}), bname: ops.length > 1 ? `${ar(ops.length)} أماكن` : last.bname }, !launch && !!last.result);
    if (!arrived) { toast("الدفعة مكمّلة بالجو، وتوصلك النتيجة لا وصلت", ""); return; }
    crumb({ phase: "result" });
    const done = [];
    for (const o of ops) { const d = o.result ? o : await opResult(o); if (d) done.push(d); }
    if (!done.length) { toast("النتيجة تتأخر: تلقاها بالسجل", ""); return; }
    for (const d of done) { markPlayed(d.id); WARX.watched.add(d.id); }
    let there;
    if (staged && visiting && String(visiting.code) === String(done[0].to)) { await breath(); visitRedraw(); there = true; }
    else if (back && String(back.code) === String(done[0].to) && !visiting) { await breath(); showVisit(back.code, back.info, back.comments, back.town, { scene: true }); there = !!visiting; }
    else there = await sceneTown(done[0].to);
    if (there) {
      salvoBefore(done);
      if (done.every((d) => d.result.blocked)) banner({ gone: "الهدف ما عاد موجود", shield: "المدينة دخلت درع الحماية", truce: "دخلت الهدنة قبل الوصول" }[done[0].result.blocked], "bad");
      else { crumb({ phase: "strike" }); await world.fx.playIncoming(salvoOpts(done, defenceOf(S))); }
    }
    world.fx.clear();
    // a big town stays on the target after its strike (the owner, 8 Dec 2026): home is built once, when he goes back himself
    stay = !!(heavy && there && visiting);
    if (visiting && !stay) leaveVisit();
    crumb({ phase: "report" });
    ROOM.back = false;
    salvoReport(done, true);
  } finally {
    sceneUi(false); WARX.scene = null; world.fx.clear();
    if (visiting && !WARX.targeting) { if (stay) $("visitBar").hidden = false; else leaveVisit(); }
  }
}
// ---------- «تابع»: watching a war from outside ----------
/** Follow a town at war: every strike that lands on it plays here as it lands (a small check every 8 s while the war is on). */
export function followTown(plot, town) {
  if (WARX.follow?.plot === plot) { stopFollow(); return; }
  stopFollow(true);
  WARX.follow = { plot, town, seen: null, t: 0 };
  followPill("");
  toast(`👁️ تتابع «${town}»: أي ضربة تنزل عليها تشوفها لحظتها`, "goal");
  followPoll();
}
export function stopFollow(quiet) {
  if (!WARX.follow) return;
  clearTimeout(WARX.follow.t); clearInterval(WARX.follow.tick); WARX.follow = null;
  $("followPill")?.remove();
  if (!quiet) toast("👁️ وقفت المتابعة", "");
}
function followPill(sub) {
  let el = $("followPill");
  if (!el) { el = document.createElement("button"); el.id = "followPill"; el.type = "button"; el.className = "follow-pill"; el.setAttribute("aria-label", "أوقف المتابعة"); el.addEventListener("click", () => { sfx.tap(); stopFollow(); }); document.body.append(el); }
  el.innerHTML = `<span>👁️ تتابع «${WARX.follow.town}»${sub ? `<small>${sub}</small>` : ""}</span><b>✕</b>`;
}
async function followPoll() {
  const f = WARX.follow; if (!f) return;
  clearTimeout(f.t);
  const next = (ms) => { if (WARX.follow === f) f.t = setTimeout(followPoll, ms); };
  if (document.hidden) { next(20000); return; } // the phone in a pocket: no checks
  const r = await warApi("watch", { plot: f.plot });
  if (WARX.follow !== f) return;
  if (r.error) { next(30000); return; }
  if (r.mine) { stopFollow(true); return; } // your own town: its attacks play anyway
  const done = r.ops.filter((o) => o.status === "done"), flying = r.ops.filter((o) => o.status === "flying").sort((a, b) => a.arriveAt - b.arriveAt);
  if (!f.seen) f.seen = new Set(done.map((o) => o.id)); // what landed before you started following is not played again
  const fresh = done.filter((o) => !f.seen.has(o.id) && !(o.salvo && flying.some((x) => x.salvo === o.salvo)));
  // the countdown runs every second on the phone's own clock (the server is asked only every 20 s)
  f.arrive = flying.length ? performance.now() + (flying[0].arriveAt - r.now) : 0; f.n = flying.length; f.war = r.war;
  const show = () => { if (WARX.follow !== f) return; const left = f.arrive - performance.now(); followPill(f.arrive ? (left > 500 ? `${f.n > 1 ? `${ar(f.n)} ضربات` : "ضربة"} توصلها بعد ${secLeft(left)}` : "💥 توصل الحين") : f.war ? "بانتظار الضربة الجاية" : ""); };
  show();
  clearInterval(f.tick); f.tick = f.arrive ? setInterval(show, 1000) : 0;
  if (fresh.length && !WARX.scene && !WARX.targeting && sheetFor !== "decision") { fresh.forEach((o) => f.seen.add(o.id)); spectateScene(fresh); }
  if (!r.war && !flying.length && !fresh.length) { toast(`🕊️ ما عاد فيه حرب على «${f.town}»: وقفت المتابعة`, ""); stopFollow(true); return; }
  next(flying.length ? Math.max(2500, Math.min(8000, flying[0].arriveAt - r.now + 1500)) : LIVE.ok ? 60000 : r.war ? 8000 : 20000); // a war on: a new launch shows within seconds (the server's hint brings it at once)
}
/** The server: the war log changed (the owner, 11 Dec 2026). «تابع» asks at once when it is about its town; the open log
 * and ranking follow within a second or two, never drawn again more than once every 2.5 s (a salvo is many hints). */
export function feedLive(plots = []) {
  const f = WARX.follow;
  if (f && plots.includes(f.plot)) { clearTimeout(f.t); f.t = setTimeout(followPoll, 300); }
  clearTimeout(feedLive.t);
  feedLive.t = setTimeout(() => {
    feedLive.at = Date.now();
    if (sheetFor === "feed") ROOM.feedDraw?.();
    else if (sheetFor === "rank") ROOM.rankDraw?.();
    else if (sheetFor === "warroom" && ROOM.tab === "log" && ROOM.logView === "feed") warRoom("log");
  }, Math.max(300, 2500 - (Date.now() - (feedLive.at || 0))));
}
/** A town saved (its size may have changed): the open ranking follows within 10 s (every save says so: never each time). */
export function rankTownLive() {
  if (sheetFor !== "rank" || rankTownLive.t) return;
  rankTownLive.t = setTimeout(() => { rankTownLive.t = 0; if (sheetFor === "rank") ROOM.rankDraw?.(); }, Math.max(800, 10000 - (Date.now() - (ROOM.rankAt || 0))));
}
/** A strike between two other towns, seen from the town it lands on (nothing of yours changes). */
async function spectateScene(ops) {
  ops = (ops || []).filter((o) => !seaOp(o));
  if (WARX.scene || !ops.length) return;
  const hurt = ops.reduce((n, o) => n + (o.result?.area?.length || 0), 0), stopped = ops.reduce((n, o) => n + (o.result?.hits || []).filter((h) => h.intercepted).length, 0);
  const dead = ops.reduce((n, o) => n + (o.result?.dead || 0), 0), injured = ops.reduce((n, o) => n + (o.result?.hurt || 0), 0);
  const sum = `👁️ «${ops[0].toTown}»: ${ar(hurt)} مباني تضررت · ${ar(stopped)} انعترض${dead || injured ? ` · ⚰️ ${ar(dead)} وفاة و${ar(injured)} إصابة` : ""}`;
  if (sceneMode() === "off") { toast(sum, ""); return; }
  WARX.scene = { op: ops[0], watch: true };
  sceneUi(true); closeSheet(); setTool(null);
  world.fx.speed = sceneMode() === "fast" ? 2.2 : 1;
  try {
    banner(`👁️ «${[...new Set(ops.map((o) => o.fromTown))].join("» و«")}» تضرب «${ops[0].toTown}»`, "bad");
    const plain = ops.filter((o) => !filmOf([o]));
    if (plain.length && await sceneTown(ops[0].to)) {
      salvoBefore(plain);
      if (plain.some((o) => !o.result.blocked)) await world.fx.playIncoming(salvoOpts(plain, defenceOf(S)));
    }
    for (const g of filmGroups(ops.filter((o) => filmOf([o])))) await filmStrike(g, "landed", { title: `👁️ «${g[0].fromTown}» تضرب «${g[0].toTown}»` });
    world.fx.clear();
    toast(sum, "");
  } finally {
    sceneUi(false); WARX.scene = null; world.fx.clear();
    if (visiting && !WARX.targeting) leaveVisit();
  }
}
/** Watch again everything in a report together (an attack of several towns). */
async function warReplayAll(ops) {
  if (WARX.scene) return;
  WARX.scene = { op: ops[0], replay: true };
  sceneUi(true); closeSheet();
  const keep = new Map();
  try {
    if (visiting) leaveVisit();
    banner("🎬 إعادة للهجمات اللي صارت: ما يتضرر شي بمدينتك", "");
    const town = S;
    keepState(town, ops, keep);
    const plain = ops.filter((o) => !filmOf([o]));
    salvoBefore(plain);
    try {
      if (plain.some((o) => o.result && !o.result.blocked)) await world.fx.playIncoming(salvoOpts(plain.filter((o) => o.result), defenceOf(S)));
      for (const g of filmGroups(ops.filter((o) => o.result && filmOf([o])))) await filmStrike(g, "replay", { title: `🚨 «${g[0].fromTown}» يضرب مدينتك` });
    } finally { putBack(town, keep); }
  } finally { world.fx.clear(); sceneUi(false); WARX.scene = null; salvoReport(ops); }
}
/** The report of a salvo: every spot with what it reached. */
export function salvoReport(ops, fresh) {
  const out = ops[0].side === "out" || ops[0].from === me()?.plot;
  const area = ops.reduce((n, o) => n + (o.result?.area?.length || 0), 0), people = ops.reduce((n, o) => n + (o.result?.displaced || 0), 0);
  const dead = ops.reduce((n, o) => n + (o.result?.dead || 0), 0), hurt = ops.reduce((n, o) => n + (o.result?.hurt || 0), 0), spoils = ops.reduce((n, o) => n + (o.result?.spoils || 0), 0);
  const stopped = ops.reduce((n, o) => n + (o.result?.hits.filter((h) => h.intercepted).length || 0), 0), sent = ops.reduce((n, o) => n + (o.result?.hits.length || 0), 0);
  sheet(`<h2>📋 ${out ? "تقرير الدفعة" : "تقرير الهجمات عليك"}</h2>
    <div class="war-grid"><div><b>${ar(ops.length)}</b><span>📍 أماكن</span></div><div><b>${ar(area)}</b><span>🏚️ مباني تضررت</span></div><div><b>${ar(stopped)}<small>/${ar(sent)}</small></b><span>🛡️ انعترض</span></div><div><b>${ar(people)}</b><span>🧳 نزحوا</span></div></div>
    ${out && spoils ? `<div class="war-spoils">💰 غنيمة الحرب <b>+${money(spoils)}</b> ريال</div>` : ""}
    ${dead || hurt ? `<div class="war-toll"><span>⚰️ <b>${ar(dead)}</b> وفاة</span><span>🤕 <b>${ar(hurt)}</b> إصابة</span></div>` : ""}
    <div class="rows">${row(out ? "المدينة المستهدفة" : ops.length > 1 && new Set(ops.map((o) => o.from)).size > 1 ? "المهاجمين" : "المهاجم", out ? `«${ops[0].toTown}»` : [...new Set(ops.map((o) => o.fromTown))].map((t) => `«${t}»`).join(" · "))}
      ${ops.map((o, i) => { const r = o.result; return row(`${ar(i + 1)}. ${out || new Set(ops.map((x) => x.from)).size === 1 ? "" : `«${o.fromTown}» ← `}${o.bname} · ${weaponsText(o.load)}`, !r ? "بالجو" : r.blocked ? "ما أصابت" : r.dmg ? `💥 ${ar(r.area?.length || 1)} مباني · أكبر ضرر ${ar(r.dmg)}٪` : "🛡️ انعترضت", r?.dmg ? (out ? "plus" : "minus") : ""); }).join("")}</div>
    ${!out && area ? `<div class="need">💡 الإصلاح من «غرفة العمليات ← السجل والأضرار»: كل مبنى وجنبه «صلّح».</div>` : ""}
    <div class="sheet-actions keep">${exploreBtn()}<button class="btn go block" type="button" id="srReplay">🎬 شاهد الإعادة</button><button class="btn block" type="button" id="srRoom">⚔️ غرفة العمليات</button>${fresh ? `<button class="btn block" type="button" id="srOk">تمام</button>` : ""}</div>`, "war-report");
  $("srReplay").addEventListener("click", () => (out ? replayOp(ops[0]) : warReplayAll(ops)));
  bindExplore();
  $("srRoom").addEventListener("click", () => { homeFirst(); warRoom("log"); });
  $("srOk")?.addEventListener("click", closeSheet);
}
/** Watch an operation again from its saved data: nothing is charged or damaged again. */
export async function replayOp(op, list = null) {
  if (WARX.scene || !op.result || seaOp(op)) return;
  const ops = (list || salvoOf(op)).filter((o) => o.result);
  WARX.scene = { op, replay: true };
  sceneUi(true); closeSheet();
  const homeWas = !visiting;
  const keep = new Map();
  try {
    if (filmOf(ops)) { await filmStrike(ops, "replay", { title: op.side === "watch" ? `🎬 «${op.fromTown}» ← «${op.toTown}»` : op.side === "in" ? `🚨 «${op.fromTown}» يضرب مدينتك` : "" }); return; } // a plane or a warship: its film
    await mapFlight(op, true);
    if (await sceneTown(op.to)) {
      banner(`🎬 إعادة لضربة صارت قبل: ما يتضرر شي${op.to === me()?.plot ? " بمدينتك" : ""}`, "");
      // show the buildings as they were before, then the hits arriving, then as they stand now (a replay changes nothing)
      const town = S;
      keepState(town, ops, keep);
      salvoBefore(ops);
      try { if (ops.some((o) => !o.result.blocked)) await world.fx.playIncoming(salvoOpts(ops, defenceOf(S))); }
      finally { putBack(town, keep); }
    }
  } finally {
    world.fx.clear(); sceneUi(false); WARX.scene = null;
    // another town's strike: the mayor stays there after it, free to look around the damage, and goes back from the visit bar
    if (visiting) $("visitBar").hidden = false; void homeWas;
    if (op.side === "watch") watchReport(ops); else if (ops.length > 1) salvoReport(ops); else opReport(op);
  }
}
/**
 * «🎬 شوف الضربة» from «سجل حروب الجوف»: any strike between any two towns, played again in the town it fell on
 * (the server sends its public fields), then a short report and back to the log.
 */
export async function replayFeed(id, back = "sheet") {
  const r = await warApi("opwatch", { op: id });
  if (r.error || !r.op) { toast(r.error || "ما قدرت أجيب الضربة", "bad"); sfx.deny(); return; }
  WARX.feedBack = back;
  await replayOp(r.op, r.ops?.length ? r.ops : [r.op]);
}
/** After a replay in another town: a button to stay and look around it (the sheet closes; «رجوع» on the visit bar goes home). */
const exploreBtn = () => (visiting ? `<button class="btn block" type="button" id="wrExplore">🏙️ تجوّل بـ«${visiting.info?.name || "المدينة"}» وشوف أثر الضربة</button>` : "");
function bindExplore() { $("wrExplore")?.addEventListener("click", () => { closeSheet(); toast("🏙️ تجوّل بحرية وشوف الأضرار. ولا خلصت اضغط «رجوع» فوق", "goal"); }); }
/** Leave the visited town first (a report's way back goes home). */
const homeFirst = () => { if (visiting) leaveVisit(); };
/** What a watched strike did (anyone's): who, where, what landed, the dead; then back to the war log. */
function watchReport(ops) {
  const o = ops[0], dead = ops.reduce((n, x) => n + (x.result?.dead || 0), 0), hurt = ops.reduce((n, x) => n + (x.result?.hurt || 0), 0);
  const stopped = ops.reduce((n, x) => n + (x.result?.hits || []).filter((h) => h.intercepted).length, 0), sent = ops.reduce((n, x) => n + (x.result?.hits || []).length, 0);
  const flat = ops.reduce((n, x) => n + (x.result?.flat || 0), 0), area = ops.reduce((n, x) => n + (x.result?.area?.length || 0), 0);
  const when = worldDate(o.launchAt).toLocaleString("ar-SA", { weekday: "long", hour: "numeric", minute: "2-digit" });
  sheet(`<h2>🎬 «${o.fromTown}» ← «${o.toTown}»</h2>
    <div class="war-grid"><div><b>${ar(ops.length)}</b><span>📍 أماكن</span></div><div><b>${ar(area)}</b><span>🏚️ مباني تضررت</span></div><div><b>${ar(stopped)}<small>/${ar(sent)}</small></b><span>🛡️ انعترض</span></div><div><b>${ar(flat)}</b><span>🧱 ركام</span></div></div>
    ${dead || hurt ? `<div class="war-toll"><span>⚰️ <b>${ar(dead)}</b> وفاة</span><span>🤕 <b>${ar(hurt)}</b> إصابة</span></div>` : ""}
    <div class="rows">${ops.map((x, i) => { const r = x.result; return row(`${ops.length > 1 ? `${ar(i + 1)}. ` : ""}${x.bname} · ${weaponsText(x.load)}`, r.blocked ? "ما أصابت" : r.flat ? `🧱 ${ar(r.flat)} ركام` : r.dmg ? `💥 ${ar(r.area?.length || 1)} مباني · أكبر ضرر ${ar(r.dmg)}٪` : "🛡️ انعترضت"); }).join("")}${row("وقت الضربة", when)}</div>
    <div class="sheet-actions keep">${exploreBtn()}<button class="btn go block" type="button" id="wrAgain">🎬 شوفها مرة ثانية</button><button class="btn block" type="button" id="wrFeedBack">رجوع للسجل</button></div>`, "war-report");
  bindExplore();
  $("wrAgain").addEventListener("click", () => replayOp(o, ops));
  $("wrFeedBack").addEventListener("click", () => { homeFirst(); WARX.feedBack === "room" ? warRoom("feed") : feedSheet(); });
}
export function opReport(op, fresh) {
  WARX.lastReport = op;
  const r = op.result, out = op.side === "out" || op.from === me()?.plot;
  const when = worldDate(op.launchAt).toLocaleString("ar-SA", { weekday: "long", hour: "numeric", minute: "2-digit" });
  const verdict = !r ? `بالجو · يوصل بعد ${secLeft(op.arriveAt - warNow())}` : r.blocked ? "ما أصابت" : r.dmg ? "إصابة ناجحة" : "انعترضت";
  sheet(`<h2>📋 تقرير العملية العسكرية</h2>
    <div class="rows">${row("المدينة المهاجمة", `«${op.fromTown}»`)}${row("المدينة المستهدفة", `«${op.toTown}»`)}${row("السلاح", weaponsText(op.load))}${row("الهدف", op.bname)}
      ${row("النتيجة", verdict, r ? (r.dmg ? (out ? "plus" : "minus") : out ? "minus" : "plus") : "")}
      ${r && !r.blocked ? row("الاعتراض", r.hits.filter((h) => h.tried).length ? r.hits.map((h) => `${weaponIcon(h.w)} ${h.intercepted ? "✅ انعترض" : h.tried ? "❌ فشل الاعتراض" : "ما انعترض"}`).join(" · ") : r.airdef ? "الدفاع الجوي بلا صواريخ اعتراضية" : "ما فيه دفاع جوي") : ""}
      ${!out && r && !r.blocked && r.airdef && !r.hits.some((h) => h.tried) ? `<div class="need">💡 بطاريتك ما ردّت لأن ما عندها صواريخ اعتراضية: اشترِ من «القيادة ← الدفاع»، أو خلّ النائب يعبيها.</div>` : ""}
      ${r?.dmg ? row("الضرر", `${ar(r.dmg)}٪ (صار ${ar(Math.round(r.after))}٪)`, out ? "plus" : "minus") : ""}
      ${r && !r.blocked ? row("الحالة", r.state) : ""}
      ${out && r?.spoils ? row("💰 غنيمة الحرب", `+${money(r.spoils)} ريال`, "plus") : ""}
      ${r?.dmg ? row("⚰️ الوفيات", ar(r.dmg ? r.dead || 0 : 0), out ? "" : "minus") + row("🤕 الإصابات", ar(r.hurt || 0), out ? "" : "minus") + (r.displaced ? row("🧳 نزحوا من بيوتهم", ar(r.displaced)) : "") : ""}
      ${out ? row("تكلفة العملية", `${money(op.fee)} ريال تشغيل + ذخائر بقيمة ${money(op.value)}`) : r?.intcUsed ? row("ذخيرة الدفاع المستخدمة", `${ar(r.intcUsed)} صاروخ اعتراضي (${money(r.intcValue)} ريال)`) : ""}
      ${row("وقت العملية", when)}</div>
    ${!out && r?.dmg ? `<div class="need">💡 اضغط على ${op.bname} بمدينتك واختر «🔧 إصلاح الأضرار العسكرية»، أو خلّ النائب يصلحها (القيادة ← النائب).</div>` : ""}
    <div class="sheet-actions keep">${exploreBtn()}${r ? `<button class="btn go block" type="button" id="opReplay">🎬 مشاهدة إعادة العملية</button>` : ""}<button class="btn block" type="button" id="opBack">${fresh ? "تمام" : "رجوع للعمليات"}</button></div>`, "war-report");
  $("opReplay")?.addEventListener("click", () => replayOp(op));
  bindExplore();
  $("opBack").addEventListener("click", () => { homeFirst(); fresh ? closeSheet() : warSheet("ops"); });
}
export function warDamageHtml(b) {
  if (!worldMode || !b?.wd) return "";
  const d = damageState(b.wd), rep = world.fx?.repairs.get(WARX.inspectAt);
  const home = visiting ? visiting.home : S, cost = repairCostOf(b.id, b.wd, WAR, home?.era, b.lvl), ms = repairMsOf(b.wd, WAR, b.id);
  let html = `<h3>💥 ضرر عسكري</h3><div class="rows">${row("الحالة", `${d.name} · ${ar(Math.round(b.wd))}٪`, "minus")}<i class="prog cond"><i style="width:${100 - b.wd}%" class="low"></i></i>
    ${row("كفاءة المبنى الحين", `${ar(Math.round(warFactor(b.wd) * 100))}٪`, "minus")}${targetText(b.id) ? row("الأثر", targetText(b.id)) : ""}</div>`;
  if (b.wd >= (WAR.flatAt ?? 101) && !rep) html += `<div class="need">⚠️ المبنى معطّل: لو انضرب مرة ثانية <b>ينهدم ويصير ركام</b>، ويحسب من خراب مدينتك. صلّحه بسرعة.</div>`;
  if (visiting) return html;
  if (rep) html += `<div class="need ok">🔧 يتصلح الحين: يخلص بعد ${fmtLeft(rep.end - warNow())} · 🛡️ محمي من الضربات لين يخلص</div>`;
  else html += `<div class="sheet-actions"><button class="btn go block" id="warRepair" type="button" ${S.money < cost ? "disabled" : ""}>🔧 إصلاح الأضرار العسكرية (${money(cost)} ريال)</button></div>
    <p class="hint">${ms ? `يستغرق ${fmtLeft(ms)}، ويرجّع كفاءة المبنى ١٠٠٪ تدريجيًا. ما يحتاج مواد بناء.` : "مركز القيادة يتصلح على طول بالفلوس، وسعره على قد مرحلة مدينتك."}</p>`;
  return html;
}
/** A building a destructive weapon flattened: only rubble is left, to clear (paid on the server) before building again. */
export function warRubbleHtml(b) {
  const clr = world.fx?.clearing?.get(WARX.inspectAt), cost = rubbleCostOf(b.id, b.lvl, WAR, S.era), ms = rubbleMsOf(WAR, b.id);
  let html = `<div class="ins-head rubble-head ch-corner"><b class="rubble-ic">🧱</b><div><h2>ركام ${levelName(b)}</h2><p>هذا المبنى انهدم بالحرب: ما يشتغل ولا يتصلح. شيل الركام، وبعدها الأرض تفضى وتبنيه من جديد من أول مستوى.</p></div>${helpButton("topic", "rubble", "إزالة الركام", { price: cost })}</div>`;
  if (visiting) return html;
  if (clr) html += `<div class="need ok">🧹 يتشال الركام الحين: يخلص بعد ${fmtLeft(clr.end - warNow())}</div><i class="prog"><i style="width:${Math.round(Math.min(1, Math.max(0, (warNow() - clr.start) / Math.max(1, clr.end - clr.start))) * 100)}%"></i></i>`;
  else html += `<div class="sheet-actions"><button class="btn go block" id="warClear" type="button" ${S.money < cost ? "disabled" : ""}>🧹 شيل الركام (${money(cost)} ريال)</button></div>
    <p class="hint">ياخذ ${fmtLeft(ms)}، وبعدها الأرض فاضية.</p>`;
  return html;
}
/** A sheet's button while its request is on the way: it can not be pressed twice and says so; back as it was after. */
function warBusy(id, text) {
  const b = document.getElementById(id); if (!b) return () => {};
  if (b.dataset.busy) return null;
  const was = b.innerHTML; b.dataset.busy = "1"; b.disabled = true; b.textContent = text;
  return () => { delete b.dataset.busy; b.disabled = false; b.innerHTML = was; };
}
export async function warClearAt(x, y) {
  const done = warBusy("warClear", "⏳ نشيل الركام…"); if (!done) return { error: "busy" };
  const r = await warApi("clear", { req: warReq(), x, y });
  if (r.error) { done(); toast(r.error, "bad"); sfx.deny(); return r; }
  sfx.build(); toast(`🧹 بدأ شيل الركام (${money(r.charge?.amount || 0)} ريال)`, "goal");
  await warPoll(true);
  inspect(x, y);
  return r;
}
export async function warRepairAt(x, y, quiet = false) {
  const done = quiet ? () => {} : warBusy("warRepair", "⏳ نبدأ الإصلاح…"); if (!done) return { error: "busy" };
  const r = await warApi("repair", { req: warReq(), x, y });
  if (r.error) { done(); toast(r.error, "bad"); sfx.deny(); return r; }
  sfx.build(); toast(`🔧 بدأ الإصلاح (${money(r.charge?.amount || 0)} ريال)`, "goal");
  await warPoll(true);
  if (!quiet) inspect(x, y); // from the war room the row changes in place instead (no other screen opens)
  return r;
}
/** The levels of a military building and what they do, for its sheet. */
export function milHtml(b) {
  if (!MIL[b.id]) return "";
  const st = milStat(b.id, b.lvl), lines = [];
  if (st.ops) lines.push(row("عمليات بالجو بنفس الوقت", ar(st.ops)));
  if (st.cap && b.id === "dronebase") lines.push(row("سعة المسيّرات", ar(st.cap)), row("مسيّرات بالعملية", ar(st.salvo)), row("وقت التجهيز", reloadText(st.reload)));
  if (st.cap && b.id === "missilepad") lines.push(row("صواريخ عليها", ar(st.cap)), row("وقت التجهيز", reloadText(st.reload)));
  if (st.detect) lines.push(row("يرفع دقة الدفاع", `×${ar(st.detect)}`));
  if (st.vsHeavy) lines.push(row("ضد صاروخ الزلزال والإعصار", `${ar(Math.round(st.vsHeavy * 100))}٪`), row("صواريخ اعتراضية", ar(st.intc)), row("كل محاولة اعتراض", `${ar(WAR.heavyIntc)} صواريخ اعتراضية`), row("ضد الطوفان والنيزك", (WARX.st?.jouf?.fortUp || 0) >= 2 ? "مطوّرة للاثنين" : (WARX.st?.jouf?.fortUp || 0) === 1 ? "الطوفان بس" : "تحتاج تطوير"));
  if (st.vsDrone) lines.push(row("ضد المسيّرات", `${ar(Math.round(st.vsDrone * 100))}٪`), row("ضد الصواريخ", `${ar(Math.round(st.vsMissile * 100))}٪`), row("صواريخ اعتراضية", ar(st.intc)));
  if (st.store) lines.push(row("يزيد التخزين", "٥٠٪"));
  return lines.join("");
}
/** Back in the world town: what happened in the war while you were away (from the server's notes). */
export async function warBack(reportOpen) {
  WARX.st = null; WARX.watched.clear();
  const before = warSeen();
  WARX.quietNotes = true;
  const st = await warPoll(true);
  WARX.quietNotes = false;
  const fresh = (st?.notes || []).filter((n) => n.at > before);
  if (!fresh.length || !before) return;
  const show = () => sheet(`<h2>🎖️ أحداث عسكرية وأنت غايب</h2><div class="rows">${fresh.slice(0, 15).map((n) => `<div class="row ol-com"><p>${n.text}</p></div>`).join("")}</div>
    <div class="sheet-actions keep"><button class="btn go block" type="button" id="wbOps">📋 العمليات والإعادة</button><button class="btn block" type="button" id="wbOk">تمام</button></div>`, "war-back");
  const open = () => { show(); $("wbOps").addEventListener("click", () => warSheet("ops")); $("wbOk").addEventListener("click", closeSheet); };
  if (reportOpen) { const wait = setInterval(() => { if (sheetFor !== "deputyReport" && $("sheet").hidden) { clearInterval(wait); open(); } }, 800); } else open();
}
