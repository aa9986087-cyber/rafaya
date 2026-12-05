// The public chat of al-Jouf.
// Moved out of js/main.js as it was (nothing changed in it); main.js and the modules import each other's names.
import { $, S, ar, chatSheet, sheet, sheetFor, store, visiting, worldMode } from "./main.js";
import { LIVE, api, me } from "./ui-online.js";
import { toast } from "./ui-build.js";
import { sfx } from "./sound.js";
import { WARX, fmtLeft, relTimer, warNow } from "./ui-war.js";
import { REL_ICONS, REL_NAMES } from "./war.js";

export const CHAT = { msgs: [], last: 0, polled: 0, busy: false, deletedDuringPoll: new Set() };
export const chatSeen = () => Number(store.get("rafaya-chat-seen") || 0);
export function mergeChat(messages) {
  const byId = new Map(CHAT.msgs.map((m) => [m.id, m]));
  for (const m of messages) {
    CHAT.last = Math.max(CHAT.last, m.id);
    if (!CHAT.deletedDuringPoll.has(m.id)) byId.set(m.id, m);
  }
  CHAT.msgs = [...byId.values()].sort((a, b) => a.id - b.id).slice(-120);
}
export function removeChat(ids) {
  const removed = new Set(ids);
  if (CHAT.busy) for (const id of ids) CHAT.deletedDuringPoll.add(id);
  CHAT.msgs = CHAT.msgs.filter((m) => !removed.has(m.id));
}
export async function chatPoll(force) {
  if (!worldMode || CHAT.busy || (!force && Date.now() - CHAT.polled < (LIVE.ok ? 300000 : sheetFor === "chat" ? 4000 : 20000))) return; // live: messages arrive by themselves
  CHAT.busy = true; CHAT.polled = Date.now();
  try {
    const r = await api(`/world/chat${CHAT.last ? `?after=${CHAT.last}` : ""}`);
    if (r.messages?.length) {
      mergeChat(r.messages);
      if (sheetFor === "chat") chatSheet(true);
    }
  } catch { /* the next time */ }
  finally { CHAT.busy = false; CHAT.deletedDuringPoll.clear(); }
  chatCount();
}
export function chatCount() {
  const mine = me()?.name, n = CHAT.msgs.filter((m) => m.id > chatSeen() && m.name !== mine).length;
  $("chatCount").hidden = !n || sheetFor === "chat";
  $("chatCount").textContent = ar(Math.min(n, 9)) + (n > 9 ? "+" : "");
}
export function developerNoteSheet(id, chatDraft) {
  sheet(`<h2>ملاحظة خاصة للمطور</h2>
    <p>المطور يشوف ملاحظتك واسمك في اللعبة. الملاحظة تبقى خاصة وما تظهر في الشات العام.</p>
    <form id="developerNoteForm">
      <label for="developerNoteText">ملاحظتك</label>
      <textarea id="developerNoteText" maxlength="600" placeholder="اكتب اقتراحك أو وصف المشكلة"></textarea>
      <input type="file" id="developerNoteFile" accept="image/*" hidden>
      <button class="btn block dn-pick" id="developerNotePick" type="button">📷 أرفق صورة (تبيّن الخطأ أو التعديل اللي تبيه)</button>
      <div class="dn-shot" id="developerNoteShot" hidden><img id="developerNoteImg" alt="الصورة المرفقة"><button class="btn" id="developerNoteDrop" type="button">شيل الصورة</button></div>
      <div class="sheet-actions keep">
        <button class="btn go block" id="developerNoteSend" type="submit">إرسال للمطور فقط</button>
        <button class="btn block" id="developerNoteBack" type="button">رجوع للشات</button>
      </div>
    </form>`, "developer-note");
  const form = $("developerNoteForm");
  let img = "";
  const file = $("developerNoteFile"), pick = $("developerNotePick");
  pick.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files?.[0]; file.value = "";
    if (!f) return;
    pick.disabled = true; pick.textContent = "لحظة، نجهّز الصورة…";
    try { img = await smallPicture(f); $("developerNoteImg").src = img; $("developerNoteShot").hidden = false; pick.hidden = true; }
    catch { toast("ما قدرنا نفتح الصورة، جرّب صورة ثانية", "bad"); }
    finally { pick.disabled = false; pick.textContent = "📷 أرفق صورة (تبيّن الخطأ أو التعديل اللي تبيه)"; }
  });
  $("developerNoteDrop").addEventListener("click", () => { img = ""; $("developerNoteShot").hidden = true; pick.hidden = false; });
  $("developerNoteBack").addEventListener("click", () => chatSheet(false, chatDraft));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = $("developerNoteText").value.trim(), send = $("developerNoteSend");
    if (send.disabled) return;
    if (!text && !img) { toast("اكتب ملاحظتك أو أرفق صورة", "bad"); return; }
    send.disabled = true; send.textContent = img ? "جاري رفع الصورة…" : "جاري الإرسال…";
    let result;
    try {
      result = await api("/world/feedback", { name: id.name, secret: id.secret, text, ...(img ? { img } : {}) }, { wait: img ? 90000 : 20000 });
    } catch (error) {
      result = { error: error.message === "maintenance" ? "عالم الجوف تحت الصيانة" : "ما وصلت الملاحظة، جرّب مرة ثانية" };
    } finally {
      send.disabled = false; send.textContent = "إرسال للمطور فقط";
    }
    if (!result.ok) {
      toast(result.error || "ما وصلت الملاحظة، جرّب مرة ثانية", "bad");
      sfx.deny();
      return;
    }
    toast(img ? "وصلت ملاحظتك وصورتها للمطور" : "وصلت ملاحظتك للمطور", "goal");
    sfx.tap();
    if (sheetFor === "developer-note" && form.isConnected) chatSheet(false, chatDraft);
  });
}
/** A picture from the phone made small enough to send with a note: at most 1600 px on its long side, as JPEG. */
async function smallPicture(f) {
  const url = URL.createObjectURL(f);
  try {
    const pic = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    for (const [side, q] of [[1400, 0.72], [1200, 0.65], [1000, 0.6], [800, 0.5]]) {
      const k = Math.min(1, side / Math.max(pic.naturalWidth, pic.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(pic.naturalWidth * k)); c.height = Math.max(1, Math.round(pic.naturalHeight * k));
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(pic, 0, 0, c.width, c.height);
      const data = c.toDataURL("image/jpeg", q);
      if (data.length <= 450000) return data;
    }
    throw new Error("big");
  } finally { URL.revokeObjectURL(url); }
}
/** The military part of another town's card on the al-Jouf map. */
export function warCardHtml(plot) {
  if (!worldMode) return "";
  const r = WARX.st?.rels.find((x) => x.other === plot), state = r?.state || "peace";
  const home = visiting ? visiting.home : S;
  const why = !home.tiles.some((t) => t.b?.id === "milhq") ? "تحتاج مركز القيادة العسكرية" : state === "warning" ? `الحرب تبدأ بعد ${fmtLeft(r.warStart - warNow())}` : state !== "war" ? (state === "truce" ? "فيه هدنة" : "لازم تكون بينكم حرب: من العلاقات العسكرية") : "";
  return `<div class="row"><span>العلاقة</span><b>${REL_ICONS[state]} ${REL_NAMES[state]}${r ? relTimer(r) : ""}</b></div>
    <button class="btn block" id="wmRel" type="button">⚔️ العلاقات العسكرية</button>
    <button class="btn ${why ? "" : "danger"} block" id="wmTarget" type="button" ${why ? `data-why="${why}"` : ""}>🎯 استهداف المدينة${why ? `<small>${why}</small>` : ""}</button>`;
}
