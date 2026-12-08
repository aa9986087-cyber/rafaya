// «📐 المخططات» in the layout editor (the owner, 8 Dec 2026): three plans of one's own, and ready plans worked out on
// the town's own land and buildings, offered only when every number stays the same or gets better (js/plans.js).
import { $, S, ar, arrSync, arrange, closeSheet, money, sheet, store } from "./main.js";
import { arrPush, arrRender } from "./ui-arrange.js";
import { toast } from "./ui-build.js";
import { sfx } from "./sound.js";
import { PLAN_ROWS, PLAN_STYLES, applyPlan, layoutApply, layoutOf, makePlan, planLock, planMetrics, planOk } from "./plans.js";

const PL_SLOTS = 3;
const plSlotKey = () => `rafaya-plans-${S.world ? "w" + S.world.plot : "solo"}`;
const plSlots = () => { try { const v = JSON.parse(store.get(plSlotKey()) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const plSaveSlots = (v) => { try { store.set(plSlotKey(), JSON.stringify(v)); return true; } catch { return false; } };
const plBusy = { on: false };

/** A small drawing of a plan's shape (its roads), for its card. */
function plShapeSvg(id) {
  const L = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`;
  const lines = {
    grid: L("M6 14H58M6 26H58M6 38H58M6 50H58") + L("M32 6V58M14 6V58M50 6V58"),
    rings: L("M32 4V60M4 32H60") + `<rect x="22" y="22" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3"/><rect x="11" y="11" width="42" height="42" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="32" cy="32" r="4" fill="currentColor"/>`,
    avenue: `<path d="M4 30H60M4 35H60" stroke="currentColor" stroke-width="4"/>` + L("M10 6V58M22 6V58M34 6V58M46 6V58M58 6V58"),
    war: L("M6 18H58M6 32H58M6 46H58M32 6V58") + [[14, 12], [50, 24], [20, 52], [46, 52], [32, 32]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" fill="#c0392b"/>`).join(""),
    capital: L("M32 4V60M4 32H60") + `<rect x="17" y="17" width="30" height="30" fill="none" stroke="currentColor" stroke-width="3"/><path d="M25 36l3-8 4 5 4-5 3 8z" fill="#d4a94a"/>`
  };
  return `<svg viewBox="0 0 64 64" class="pl-shape" aria-hidden="true">${lines[id] || ""}</svg>`;
}
const plWhen = (t) => { const d = new Date(t); return `${ar(d.getDate())}/${ar(d.getMonth() + 1)} ${ar(String(d.getHours()).padStart(2, "0"))}:${ar(String(d.getMinutes()).padStart(2, "0"))}`; };

/** The plans sheet (from the editor). */
export function plansSheet() {
  if (!arrange) return;
  const mine = plSlots();
  sheet(`<h2>📐 المخططات</h2>
    <p class="hint">احفظ ترتيب مدينتك في خانة وترجع له بضغطة، أو جرّب مخطط جاهز يترتب على مبانيك وأرضك. ما ينخصم ريال، وما تتغير مستويات المباني، وتقدر ترجّع بـ ✕ أو ↶.</p>
    <h3>💾 مخططاتي</h3>
    <div class="pl-slots">${Array.from({ length: PL_SLOTS }, (_, k) => { const p = mine[k]; return `<div class="pl-slot">
      <b>مخطط ${ar(k + 1)}</b><small>${p ? `انحفظ ${plWhen(p.at)} · ${ar(p.n || 0)} مبنى` : "فاضية"}</small>
      <div class="pl-acts"><button type="button" class="btn" data-plsave="${k}">💾 احفظ هنا</button>${p ? `<button type="button" class="btn go" data-pluse="${k}">📂 طبّق</button>` : ""}</div></div>`; }).join("")}</div>
    <h3>✨ مخططات جاهزة</h3>
    <p class="hint">اللعبة ترتب مبانيك بالشكل اللي تختاره وتحسب كل شي قبل وبعد. ما ينطبق المخطط إلا إذا الدخل والرضا والسكن والوظائف والماء والكهرباء كلها مثل ما هي أو أحسن. والدفاعات تندس بين المباني.</p>
    <div class="pl-cards">${PLAN_STYLES.map((st) => { const lock = planLock(S, st); return `<button type="button" class="pl-card ${lock ? "locked" : ""}" data-plstyle="${st.id}" ${lock ? "disabled" : ""}>
      ${plShapeSvg(st.id)}<b>${st.icon} ${st.name}</b><small>${lock ? `🔒 ${lock}` : st.text}</small></button>`; }).join("")}</div>
    <div id="plBusy" class="pl-busy" hidden></div>`, "plans");
  const body = $("sheetBody");
  body.querySelectorAll("[data-plsave]").forEach((b) => b.addEventListener("click", () => plSaveSlot(Number(b.dataset.plsave))));
  body.querySelectorAll("[data-pluse]").forEach((b) => b.addEventListener("click", () => plUseSlot(Number(b.dataset.pluse))));
  body.querySelectorAll("[data-plstyle]").forEach((b) => b.addEventListener("click", () => plTry(b.dataset.plstyle)));
}
const plHandsFull = () => {
  if (arrange.held || arrange.tray.length) { toast("حط اللي بالمخزن أول، بعدين المخططات", "bad"); sfx.deny(); return true; }
  return false;
};
function plSaveSlot(k) {
  if (plHandsFull()) return;
  const all = plSlots(), text = layoutOf(S);
  all[k] = { at: Date.now(), text, n: text ? text.split(";").length : 0 };
  if (!plSaveSlots(all)) { toast("ما قدرت أحفظ بالجوال (المساحة مليانة)", "bad"); return; }
  sfx.build(); toast(`💾 انحفظ ترتيبك الحالي في «مخطط ${ar(k + 1)}»`, "goal"); plansSheet();
}
function plUseSlot(k) {
  if (plHandsFull()) return;
  const p = plSlots()[k];
  if (!p) return;
  const m0 = planMetrics(S);
  arrPush();
  const { tiles, tray } = layoutApply(S, p.text);
  S.tiles.forEach((t, i) => { t.b = tiles[i]; });
  arrange.tray.push(...tray); arrange.sel = null;
  arrSync(); arrRender(); sfx.build();
  plResult(`📂 مخطط ${ar(k + 1)}`, m0, planMetrics(S), true, tray.length ? `باقي ${ar(tray.length)} ${tray.length === 1 ? "مبنى" : "مباني"} بالمخزن (جديدة أو ما لقت مكانها): حطها بيدك، بعدين ✓ احفظ.` : "");
}
async function plTry(id, more = 0) {
  if (plBusy.on || plHandsFull()) return;
  const st = PLAN_STYLES.find((x) => x.id === id);
  plBusy.on = true;
  const el = $("plBusy");
  if (el) { el.hidden = false; el.innerHTML = `<b>${st.icon} أرتب «${st.name}» وأحسب الأرقام…</b><i class="prog"><i id="plProg" style="width:0%"></i></i><small>لا تسكّر الشاشة، ياخذ ثواني</small>`; }
  $("sheetBody").querySelectorAll("button").forEach((b) => { b.disabled = true; });
  let r;
  try {
    globalThis.RAFAYA_PLAN_BUSY = true;
    try { r = await makePlan(S, id, { budgetMs: more ? 30000 : 15000, seed: 1 + more, tick: (p) => { const bar = $("plProg"); if (bar) bar.style.width = `${Math.round(p * 100)}%`; } }); } finally { globalThis.RAFAYA_PLAN_BUSY = false; }
  } catch (e) { r = { ok: false, why: "صار خطأ بالحساب" }; }
  plBusy.on = false;
  if (!arrange) return;
  if (r.ok) {
    arrPush(); applyPlan(S, r.tiles); arrange.sel = null;
    arrSync(); arrRender(); sfx.era();
    plResult(`${st.icon} ${st.name}`, r.m0, r.m, true, "شف مدينتك: إذا عجبتك اضغط ✓ احفظ، وإذا لا ↶ تراجع يرجعها مثل ما كانت.");
  } else {
    sfx.deny();
    plResult(`${st.icon} ${st.name}`, r.m0, r.m, false, r.m ? "ما طبقته: بعض الأرقام تنقص بهالشكل، ومدينتك بقت مثل ما هي." : `ما طبقته: ${r.why || "ما يناسب مدينتك الحين"}. ومدينتك بقت مثل ما هي.`, id, more);
  }
}
function plResult(title, m0, m, applied, note, retry, more) {
  const fmt = (r, v) => r.pct ? `${ar(Math.round(v))}٪` : money(v);
  const rows = m ? PLAN_ROWS.map((r) => {
    const a = r.round ? Math.round(m0[r.k]) : m0[r.k], b = r.round ? Math.round(m[r.k]) : m[r.k];
    const better = r.less ? b < a : b > a, worse = r.less ? b > a : b < a;
    return `<div class="row"><span>${r.label}</span><b class="${worse ? "minus" : better ? "plus" : ""}">${fmt(r, a)} ← ${fmt(r, b)} ${worse ? "✗" : better ? "⬆" : "✓"}</b></div>`;
  }).join("") : "";
  sheet(`<h2>${title}</h2>
    <div class="need ${applied ? "ok" : ""}">${applied ? (planOk(m0, m) ? "✓ انطبق: كل الأرقام مثل ما هي أو أحسن" : "انطبق مخططك") : "✗ ما يناسب مدينتك الحين"}</div>
    ${rows ? `<h3>قبل ← بعد</h3><div class="rows">${rows}</div>` : ""}
    ${note ? `<p class="hint">${note}</p>` : ""}
    <div class="pl-acts">${applied ? `<button type="button" class="btn go" id="plKeep">👍 تمام</button><button type="button" class="btn" id="plBack">↶ رجّعها</button>` : `${retry && m && !more ? `<button type="button" class="btn go" id="plMore">🔁 حاول أكثر (ياخذ وقت)</button>` : ""}<button type="button" class="btn" id="plList">📐 المخططات</button>`}</div>`, "plans");
  $("plKeep")?.addEventListener("click", () => { sfx.tap(); closeSheet(); });
  $("plBack")?.addEventListener("click", () => { sfx.tap(); closeSheet(); $("arrUndo").click(); });
  $("plList")?.addEventListener("click", () => { sfx.tap(); plansSheet(); });
  $("plMore")?.addEventListener("click", () => { sfx.tap(); plansSheet(); plTry(retry, 1); });
}
