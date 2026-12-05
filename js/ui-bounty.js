// «صيد الرؤوس» (the owner, 4 Dec 2026): put dinars on a town's head in secret; whoever wins a war against it
// takes them all, on top of the war's prize. Every rule and number is the server's (js/jouf-server.js: bountyAct, bountyClaim, wantedBoard);
// the game only shows and asks. Who put a bounty is never sent to anyone but themselves.
import { $, ar, sheet, sheetFor, worldMode } from "./main.js";
import { api, me } from "./ui-online.js";
import { WNEWS } from "./ui-news.js";
import { WARX, warApi, warNow, warPoll, warReq, fmtLeft } from "./ui-war.js";
import { toast } from "./ui-build.js";
import { sfx } from "./sound.js";

const BNT = { n: 0, q: "", opening: 0, busy: false };
const bntEsc = (t) => String(t ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
const bntDn = (n) => `${ar(n)} دينار`;
const bntHunters = (n) => (n === 1 ? "حاقد واحد" : n === 2 ? "حاقدين" : `${ar(n)} حاقدين`);
const bntTime = (w) => w.waiting || w.until <= warNow() ? "بانتظار نهاية الحرب" : `باقي ${fmtLeft(w.until - warNow())}`;

/** The board of «المطلوبين» (the records tab): the posters, the richest first; my own head marked. */
export function wantedBoardHtml(list, mine) {
  const rows = (list || []).map((w, i) => `<div class="bn-row ${w.plot === mine ? "me" : ""}">
      <span class="bn-rank">${ar(i + 1)}</span>
      <span class="bn-who"><button type="button" class="linkish" data-goplot="${w.plot}">«${bntEsc(w.town)}»</button><small>${bntHunters(w.hunters)} · ${bntTime(w)}</small></span>
      <b class="bn-pot">${bntDn(w.pot)}</b>
      ${w.plot === mine ? `<span class="bn-tag">راسك</span>` : w.waiting ? "" : `<button type="button" class="btn bn-add" data-bounty="${w.plot}" data-town="${bntEsc(w.town)}">زِد</button>`}
    </div>`).join("");
  return `<div class="wn-board bn-board"><div class="bn-head"><b class="wa-title">🎯 المطلوبين</b><button type="button" class="btn go bn-new" data-bountynew>🎯 حط مكافأة</button></div>
    <p class="bn-line">حط دنانير على راس أي مدينة، واسمك سر. اللي يهزمها بحرب يقبضها كلها فوق جائزة الحرب.</p>
    ${rows || `<p class="bn-empty">ما على أحد مكافأة الحين… كن أول حاقد.</p>`}</div>`;
}
/** The bounty on my own head (the records tab and the war room): how much, how many, and the ransom. */
export function onMeHtml(b) {
  const o = b?.onMe; if (!o) return "";
  return `<div class="bn-onme"><b>🎯 على راسك ${bntDn(o.pot)}</b><small>${o.hunters === 1 ? "حاقد واحد عليك، واسمه سر." : `${bntHunters(o.hunters)} عليك، وأسماءهم سر.`} اللي يهزمك بحرب يقبضها. ${bntTime(o)}</small>
    <p class="bn-held ${o.held ? "ok" : ""}">${o.held ? "🛡️ صمدت بحرب وما انهزمت: إذا خلصت المدة وأنت ما انصدت، المكافأة كلها لك." : "🛡️ اصمد بحرب وحدة وما تنهزم: إذا خلصت المدة وأنت ما انصدت، المكافأة كلها تصير لك."}</p>
    ${o.ransomOpen === false ? '<small>الفدية تتوقف وقت الحرب.</small>' : `<button type="button" class="btn danger block" data-bountyransom="${bntDn(o.ransom)}">💸 ادفع فديتك: ${bntDn(o.ransom)}</button>`}</div>`;
}
/** The buttons of the board and of the ransom, wherever they are drawn; `redraw` after a change. */
export function bindBounty(root, redraw) {
  root.querySelectorAll("[data-bounty]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); bountySheet(Number(b.dataset.bounty), b.dataset.town, redraw); }));
  root.querySelectorAll("[data-bountynew]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); BNT.q = ""; pickSheet(redraw); }));
  root.querySelectorAll("[data-bountyransom]").forEach((b) => b.addEventListener("click", async () => {
    if (b.disabled) return;
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = `متأكد؟ تدفع ${b.dataset.bountyransom}`; return; }
    b.disabled = true;
    const from = sheetFor;
    const r = await warApi("bounty", { req: warReq(), sub: "ransom" });
    if (r.error) { toast(r.error, "bad"); sfx.deny(); b.disabled = false; delete b.dataset.sure; b.textContent = `💸 ادفع فديتك: ${b.dataset.bountyransom}`; return; }
    sfx.goal?.(); toast(`💸 دفعت فديتك وشلت المكافأة عن راسك`, "goal");
    await warPoll(true); if (sheetFor === from && b.isConnected) redraw?.();
  }));
}

/** Pick a town to put on the board (towns of the map, villages left out). */
async function pickSheet(redraw) {
  const mine = me()?.plot, ally = WARX.st?.jouf?.ally?.others || [];
  const list = (WNEWS.map || []).filter((t) => t.plot !== mine && (t.era || 0) >= 1 && !ally.includes(t.plot)).sort((x, y) => x.town.localeCompare(y.town, "ar"));
  sheet(`<h2>🎯 على راس مين؟</h2><p class="hint">اختر المدينة. اسمك ما يطلع لها ولا لأحد.</p>
    <input id="bnQ" class="bn-q" type="search" placeholder="اكتب اسم المدينة" autocomplete="off" value="${bntEsc(BNT.q)}">
    <div class="bn-pick">${list.map((t) => `<button type="button" data-bounty="${t.plot}" data-town="${bntEsc(t.town)}">${bntEsc(t.town)}</button>`).join("") || `<small>ما فيه مدن</small>`}</div>`, "bounty");
  const filter = () => { const q = $("bnQ").value.trim(); BNT.q = q; document.querySelectorAll("#sheetBody [data-bounty]").forEach((b) => { b.hidden = !!q && !b.textContent.includes(q); }); };
  $("bnQ").addEventListener("input", filter); filter();
  bindBounty($("sheetBody"), redraw);
}

/** The poster: put (or add to) a secret bounty on one town. */
export async function bountySheet(plot, town, back = null) {
  if (!worldMode) return;
  const opening = ++BNT.opening, from = sheetFor, previous = $("sheetBody").firstElementChild;
  const st = await warPoll(true) || WARX.st, b = st?.jouf?.bounty || { min: 1, max: 500, ms: 0, mine: [] };
  if (!worldMode || opening !== BNT.opening || sheetFor !== from || $("sheetBody").firstElementChild !== previous) return;
  const w = (WNEWS.wanted || []).find((x) => x.plot === plot), have = st?.jouf?.dinar || 0;
  const waiting = w && (w.waiting || w.until <= warNow());
  const mineN = b.mine?.find((x) => x.to === plot)?.n || 0;
  const top = Math.max(b.min, Math.min(b.max, have));
  BNT.n = Math.max(b.min, Math.min(top, BNT.n || Math.min(top, 20)));
  sheet(`<div class="bn-poster">
      <span class="bn-pin" aria-hidden="true"></span>
      <small class="bn-kicker">إعلان سري</small>
      <h2 class="bn-title">مطلوب</h2>
      <div class="bn-face">🎯</div>
      <b class="bn-town">«${bntEsc(town)}»</b>
      ${w ? `<div class="bn-now"><span>على راسه الحين</span><b>${bntDn(w.pot)}</b><small>${bntHunters(w.hunters)} · ${bntTime(w)}</small></div>` : `<div class="bn-now"><span>ما على راسه شي للحين</span><small>كن أول واحد</small></div>`}
      ${mineN ? `<p class="bn-mine">حطيت عليه ${bntDn(mineN)} قبل</p>` : ""}
      <div class="bn-amount"><output id="bnAmt">${ar(BNT.n)}</output><small>دينار</small></div>
      <input type="range" id="bnRange" min="${b.min}" max="${top}" step="1" value="${BNT.n}" ${waiting || have < b.min ? "disabled" : ""}>
      <div class="bn-scale"><small>${ar(b.min)}</small><small>عندك ${bntDn(have)}</small></div>
      <button type="button" class="btn go block bn-put" id="bnPut" ${waiting || have < b.min ? "disabled" : ""}>${waiting ? "بانتظار نهاية الحرب" : have < b.min ? `تحتاج ${bntDn(b.min)} على الأقل` : "🎯 حط المكافأة على راسه"}</button>
      <ul class="bn-rules"><li>🔒 اسمك سر: ما يطلع له ولا لأحد أبد.</li><li>💀 اللي يهزمه بحرب يقبض المكافأة كلها فوق جائزة الحرب، إلا هو وحلفاه واللي حطوها. ولو هزمه أكثر من واحد بحروب شغالة سوا، ياخذها صاحب أكبر ضرر عليه، مو الأسرع.</li><li>🎲 لك فرصة وحدة: إذا حاربته وما فزت (خسرت أو تعادلتوا) ما تقدر تعلن عليه مرة ثانية لين تخلص مكافأته.</li>
        <li>⏳ إذا خلصت ${fmtLeft(b.ms || 0)} وما انصاد: لو انضرب بحرب وصمد، المكافأة تصير له وتخسرها. ولو محد حاربه، ترجع لك دنانيرك.</li><li>💸 يقدر يفتدي نفسه بضعف المكافأة وهو مو بحرب، وترجع لك دنانيرك. وإذا عليه حرب، المكافأة تنتظر لين تخلص.</li></ul>
    </div>`, "bounty");
  $("bnRange")?.addEventListener("input", (e) => { BNT.n = Number(e.target.value); $("bnAmt").textContent = ar(BNT.n); });
  $("bnPut")?.addEventListener("click", async (e) => {
    const button = e.currentTarget;
    if (button.disabled || BNT.busy) return;
    BNT.busy = button.disabled = true;
    const r = await warApi("bounty", { req: warReq(), sub: "put", to: plot, n: BNT.n });
    BNT.busy = false;
    if (r.error) { toast(r.error, "bad"); sfx.deny(); button.disabled = false; return; }
    sfx.goal?.(); toast(`🎯 تم. على راس «${town}» الحين ${bntDn(r.pot)}… ومحد يدري إنه أنت`, "goal");
    await warPoll(true);
    try { const m = await api("/world/map"); WNEWS.wanted = m.wanted || []; } catch { /* the board refreshes later */ }
    if (sheetFor === "bounty" && button.isConnected) (back || (() => bountySheet(plot, town)))();
  });
}
