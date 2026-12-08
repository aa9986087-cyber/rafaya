// «📐 مخططاتي» in the layout editor (the owner, 8 Dec 2026: «احفظ مخطط اعدل عليه واذا تعبت احفظه وارجع اكمل بعدين»):
// three plans of one's own, kept on this phone. Half-done work saves as it is (the store too), and opens again later
// in the editor to go on with it; ✕ leaves the town as it was, the plan stays saved.
import { $, S, ar, arrSync, arrange, closeSheet, sheet, store } from "./main.js";
import { arrPush, arrRender } from "./ui-arrange.js";
import { toast } from "./ui-build.js";
import { sfx } from "./sound.js";
import { layoutApply, layoutOf } from "./plans.js";

const PL_SLOTS = 3;
const plSlotKey = () => `rafaya-plans-${S.world ? "w" + S.world.plot : "solo"}`;
const plSlots = () => { try { const v = JSON.parse(store.get(plSlotKey()) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const plSaveSlots = (v) => { try { store.set(plSlotKey(), JSON.stringify(v)); return true; } catch { return false; } };
const plWhen = (t) => { const d = new Date(t); return `${ar(d.getDate())}/${ar(d.getMonth() + 1)} ${ar(String(d.getHours()).padStart(2, "0"))}:${ar(String(d.getMinutes()).padStart(2, "0"))}`; };

/** The plans sheet (from the editor). */
export function plansSheet() {
  if (!arrange) return;
  const mine = plSlots();
  sheet(`<h2>📐 مخططاتي</h2>
    <p class="hint">تعبت من الترتيب؟ احفظ شغلك هنا مثل ما هو (حتى لو المخزن فيه مباني)، واطلع بـ✕ وترجع مدينتك مثل ما كانت. بعدين افتح ✏️ تعديل ← 📐 مخططاتي واضغط «كمّل» وترجع لنفس الترتيب تكمل عليه. ما ينخصم ريال، وما تتغير مستويات المباني.</p>
    <div class="pl-slots">${Array.from({ length: PL_SLOTS }, (_, k) => { const p = mine[k]; return `<div class="pl-slot">
      <b>مخطط ${ar(k + 1)}</b><small>${p ? `انحفظ ${plWhen(p.at)} · ${ar(p.n || 0)} مبنى${p.store ? ` · ${ar(p.store)} بالمخزن` : ""}` : "فاضية"}</small>
      <div class="pl-acts"><button type="button" class="btn" data-plsave="${k}">💾 احفظ هنا</button>${p ? `<button type="button" class="btn go" data-pluse="${k}">📂 كمّل</button>` : ""}</div></div>`; }).join("")}</div>`, "plans");
  const body = $("sheetBody");
  body.querySelectorAll("[data-plsave]").forEach((b) => b.addEventListener("click", () => plSaveSlot(Number(b.dataset.plsave))));
  body.querySelectorAll("[data-pluse]").forEach((b) => b.addEventListener("click", () => plUseSlot(Number(b.dataset.pluse))));
}
/** What is in the hand goes back first (to its tile, or to the store), so it is counted and nothing is lost. */
function plStow() {
  const h = arrange.held;
  if (!h) return;
  arrange.held = null;
  if (h.from >= 0 && !S.tiles[h.from].b) S.tiles[h.from].b = h.b; else arrange.tray.push(h.b);
}
function plSaveSlot(k) {
  const all = plSlots();
  if (all[k] && !confirm(`«مخطط ${ar(k + 1)}» فيه شغل محفوظ. تحفظ فوقه؟`)) return;
  plStow(); arrSync(); arrRender();
  const text = layoutOf(S), n = text ? text.split(";").length : 0;
  all[k] = { at: Date.now(), text, n, store: arrange.tray.length };
  if (!plSaveSlots(all)) { toast("ما قدرت أحفظ بالجوال (المساحة مليانة)", "bad"); return; }
  sfx.build(); toast(`💾 انحفظ شغلك في «مخطط ${ar(k + 1)}». تقدر تطلع بـ✕ وترجع تكمل بعدين`, "goal"); plansSheet();
}
function plUseSlot(k) {
  const p = plSlots()[k];
  if (!p) return;
  arrPush(); plStow();
  // the buildings on the land and in the store all find their place in the plan; what has none waits in the store
  const loose = arrange.tray.splice(0);
  const { tiles, tray } = layoutApply(S, p.text, loose);
  S.tiles.forEach((t, i) => { t.b = tiles[i]; });
  arrange.tray.push(...tray); arrange.sel = null;
  arrSync(); arrRender(); sfx.build(); closeSheet();
  toast(tray.length ? `📂 رجعت لـ«مخطط ${ar(k + 1)}». باقي ${ar(tray.length)} بالمخزن تكمل عليها` : `📂 رجعت لـ«مخطط ${ar(k + 1)}». كمّل، ولما تخلص ✓ احفظ`, "goal");
}
