// «🛸 مسيّرة تجسس» in the game (the owner, 11 Dec 2026). The rules are the server's (js/spy-server.js):
// - «القيادة ← ⚔️ الحرب»: the card to send one on any town (no war needed) and the reports that came back;
// - the town under one: the drone wanders over it (never parked in one spot) for its five minutes. Nobody tells the
//   mayor; if he is in his town and sees it, a tap on it and «💥 دمّرها» shoots it down.
import * as THREE from "three";
import { $, S, ar, money, sheet, closeSheet, visiting, world, worldMode } from "./main.js";
import { WARX, warApi, warReq, warNow, warPoll, fmtLeft } from "./ui-war.js";
import { me } from "./ui-online.js";
import { toast } from "./ui-build.js";
import { sfx } from "./sound.js";
import { tileCenter } from "./world3d.js";
import { MAP_SIZE } from "./data.js";

const spyEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SPYX = { pick: null, flyers: new Map(), hit: null, gone: new Set() };

/** The card on «⚔️ الحرب»: how many drones are left, where to send one, and what came back. */
export function spyCard(st, plots = []) {
  const s = st.spy;
  if (!s) return "";
  const now = warNow(), mine = me()?.plot;
  const towns = plots.filter((t) => t.plot !== mine && t.town).sort((a, b) => a.town.localeCompare(b.town, "ar"));
  if (SPYX.pick == null || !towns.some((t) => t.plot === SPYX.pick)) SPYX.pick = towns[0]?.plot ?? null;
  const waitTo = (plot) => s.to?.[plot] ? s.to[plot] + 24 * 3600000 - now : 0;
  const why = !s.intel ? "ابنِ «مركز الاستخبارات» أول (من «البناء ← الدولة»)" : s.lock > now ? `💥 مسيّرتك انكشفت: ترجع تطلع بعد ${fmtLeft(s.lock - now)}`
    : !s.left ? `طلّعت مسيّرتين اليوم: الجاية بعد ${fmtLeft(s.next - now)}` : SPYX.pick != null && waitTo(SPYX.pick) > 0 ? `أرسلت على هالمدينة اليوم: تقدر بعد ${fmtLeft(waitTo(SPYX.pick))}` : "";
  const out = (s.out || []).slice(0, 6).map((o) => {
    const when = o.status === "over" ? `🛸 فوقها الحين · التقرير بعد ${fmtLeft(o.end - now)}` : o.status === "down" ? "💥 انكشفت وتدمرت: ما فيه تقرير" : "📄 التقرير وصل";
    return `<div class="spy-row ${o.status}"><span><b>«${spyEsc(o.town)}»</b><small>${when}</small></span>${o.status === "done" && o.report ? `<button class="btn" type="button" data-spyrep="${spyEsc(o.id)}">📄 افتح</button>` : ""}</div>`;
  }).join("");
  return `<section class="spy-card"><h3>🛸 مسيّرة تجسس <small>${s.intel ? `${ar(s.left)}/${ar(s.perDay)} اليوم` : "🔒"}</small></h3>
    <p class="hint">تحوم فوق مدينته ${ar(Math.round(s.hover / 60000))} دقايق وتجيب لك: فلوسه، دنانيره، دخله، سكانه، وكل أعداد دفاعه وهجومه، وإذا يقدر يرفع الحماية. ما يجيه تنبيه، بس إذا شافها بديرته يقدر يدمرها ويطلع اسمك بالنشرة. بدون إعلان حرب.</p>
    <div class="spy-send"><select id="spyTo" aria-label="المدينة">${towns.map((t) => `<option value="${t.plot}" ${t.plot === SPYX.pick ? "selected" : ""}>${spyEsc(t.town)}</option>`).join("")}</select>
      <button class="btn go" type="button" id="spyGo" ${why || SPYX.pick == null ? "disabled" : ""}>🛸 أرسل بـ${money(s.price)}</button></div>
    ${why ? `<p class="hint spy-why">${why}</p>` : ""}${out ? `<div class="spy-list">${out}</div>` : ""}</section>`;
}
export function bindSpy(st, redraw) {
  const q = (sel) => $("sheetBody").querySelectorAll(sel);
  $("spyTo")?.addEventListener("change", (e) => { SPYX.pick = Number(e.target.value); redraw(); });
  $("spyGo")?.addEventListener("click", async (e) => {
    const to = SPYX.pick, town = $("spyTo").selectedOptions[0]?.textContent || "";
    if (to == null || !confirm(`ترسل مسيّرة تجسس على «${town}» بـ${money(st.spy.price)} ريال؟`)) return;
    e.currentTarget.disabled = true; sfx.tap();
    const r = await warApi("spy", { req: warReq(), kind: "send", to });
    if (r.error) { toast(r.error, "bad"); sfx.deny(); redraw(); return; }
    sfx.drone?.("drone"); toast(`🛸 طارت المسيّرة على «${town}»: التقرير بعد ٥ دقايق`, "goal");
    await warPoll(true); redraw();
  });
  q("[data-spyrep]").forEach((b) => b.addEventListener("click", () => { sfx.tap(); const o = (st.spy?.out || []).find((x) => x.id === b.dataset.spyrep); if (o?.report) spyReport(o.report, redraw); }));
}
/** The report: the numbers only, never where anything stands. */
export function spyReport(r, back) {
  const now = warNow(), line = (icon, name, v) => `<div class="spy-n"><i>${icon}</i><span>${name}</span><b>${v}</b></div>`;
  const shield = r.shield?.on ? `🛡️ الدرع شغال: باقي ${fmtLeft(r.shield.on - (now - r.at))}` : r.shield?.wait ? `⏳ ما يقدر يرفع الحماية: باقي ${fmtLeft(r.shield.wait - (now - r.at))}` : "✅ يقدر يرفع الحماية الحين";
  const at = r.attack || {}, d = r.defence || {};
  sheet(`<h2>📄 تقرير المسيّرة: «${spyEsc(r.town)}»</h2><p class="hint">قبل ${fmtLeft(now - r.at)} · الأرقام بس، بدون أماكن</p>
    <h3>💰 الفلوس والناس</h3><div class="spy-grid">${line("💰", "الفلوس", `${money(r.money)} ريال`)}${line("🪙", "الدنانير", ar(r.dinar))}${line("⚪", "اللولو", ar(r.pearl || 0))}
      ${r.income != null ? line("📈", "الدخل بالساعة", `${money(r.income)} ريال`) + line("🧮", "الصافي بالساعة", `${r.net < 0 ? "−" : ""}${money(Math.abs(r.net))} ريال`) : ""}${line("👥", "السكان", ar(r.pop))}</div>
    <h3>🛡️ الدفاع</h3><div class="spy-grid">${line("🛡️", "بطاريات الدفاع الجوي", ar(d.airdefs || 0))}${line("🎯", "صواريخ الاعتراض", ar(d.intc || 0))}${line("📡", "الرادارات", ar(d.radars || 0))}${line("🏰", "منظومة الحصن", ar(d.forts || 0))}</div>
    <h3>⚔️ الهجوم</h3><div class="spy-grid">${line("🚀", "منصات الصواريخ", ar(at.pads || 0))}${line("🛸", "قواعد المسيّرات", ar(at.bases || 0))}
      ${(at.weapons || []).map((w) => line(w.icon || "💣", spyEsc(w.name), ar(w.n))).join("")}
      ${line("✈️", "الطيارات", at.planes?.length ? at.planes.map(spyEsc).join("، ") : "ما عنده")}${line("⚓", "البحرية", at.navy?.length ? at.navy.map(spyEsc).join("، ") : "ما عنده")}</div>
    ${r.ships?.length ? `<p class="hint">🚢 سفن الصيد: ${ar(r.ships.length)}</p>` : ""}
    <div class="spy-shield">${shield}</div>
    <div class="sheet-actions"><button class="btn block" type="button" id="spyBack">رجوع</button></div>`, "spy-report");
  $("spyBack")?.addEventListener("click", () => { sfx.tap(); back ? back() : closeSheet(); });
}

// ---------- the drone over your own town ----------
/** A small random walk of numbers from the drone's seed: its path is its own. */
function spyRand(seed) { let x = (seed >>> 0) || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
/** Where it may go: over the built part of the town (a few hundred tiles at most are looked at). */
function spyArea(town) {
  const n = Math.round(Math.sqrt(town.tiles.length)) || MAP_SIZE, built = [];
  town.tiles.forEach((t, i) => { if (t.b) built.push([i % n, Math.floor(i / n)]); });
  return built.length ? built : [[n / 2, n / 2]];
}
function spyNext(f) {
  const [x, y] = f.area[Math.floor(f.rand() * f.area.length)];
  f.to = tileCenter(x, y).setY(2.6 + f.rand() * 0.9);
}
function spyMake(o) {
  const fx = world.fx; if (!fx) return null;
  const g = new THREE.Group(), body = fx.mesh("wDrone"), rotor = fx.mesh("wRotor");
  body.add(rotor); body.scale.setScalar(2.4); g.add(body);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: "#ff3b30", toneMapped: false }));
  light.position.y = 0.16; g.add(light);
  const f = { id: o.id, end: o.end, g, body, rotor, light, rand: spyRand(o.seed || 7), area: spyArea(S), t: 0 };
  const [x, y] = f.area[Math.floor(f.rand() * f.area.length)];
  g.position.copy(tileCenter(x, y).setY(3)); spyNext(f);
  world.scene.add(g);
  return f;
}
function spyDrop(f) { world.scene.remove(f.g); f.g.traverse((m) => { if (m === f.light) { m.geometry.dispose(); m.material.dispose(); } }); }
/** Every frame (js/world3d.js onFrame): the drones fly from spot to spot, turning as they go, and the tap ring follows. */
function spyStep(dt) {
  if (!SPYX.flyers.size) return;
  const now = warNow();
  for (const f of SPYX.flyers.values()) {
    if (f.falling) continue;
    if (now >= f.end) { spyDrop(f); SPYX.flyers.delete(f.id); continue; }
    f.t += dt; f.rotor.rotation.y += dt * 40;
    const p = f.g.position, d = f.to.clone().sub(p), dist = d.length();
    if (dist < 0.4) spyNext(f);
    else {
      const v = Math.min(dist, dt * 1.7); d.normalize();
      p.addScaledVector(d, v);
      const want = Math.atan2(d.x, d.z); let turn = want - f.g.rotation.y; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      f.g.rotation.y += turn * Math.min(1, dt * 3);
      f.body.rotation.z = -turn * 0.25; f.body.rotation.x = 0.12;
    }
    f.body.position.y = Math.sin(f.t * 2.2) * 0.05;
    f.light.visible = Math.floor(f.t * 2.5) % 2 === 0;
  }
  spyHitPlace();
}
/** The invisible tap target over the drone (a 3D drone is too small for a finger). */
function spyHitPlace() {
  const f = [...SPYX.flyers.values()].find((x) => !x.falling);
  let el = SPYX.hit;
  if (!f || visiting || !worldMode) { if (el) el.hidden = true; return; }
  if (!el) {
    el = SPYX.hit = Object.assign(document.createElement("button"), { type: "button", className: "spy-hit" });
    el.setAttribute("aria-label", "مسيّرة فوق ديرتك");
    el.addEventListener("click", () => { sfx.tap(); spyAsk(el.dataset.id); });
    document.body.appendChild(el);
  }
  const { sx, sy } = world.project(f.g.position);
  el.dataset.id = f.id;
  el.hidden = !$("sheet").hidden || sx < 0 || sy < 0 || sx > innerWidth || sy > innerHeight;
  el.style.transform = `translate(${Math.round(sx - 30)}px, ${Math.round(sy - 30)}px)`;
}
function spyAsk(id) {
  const f = SPYX.flyers.get(id);
  if (!f) return;
  sheet(`<h2>🛸 مسيّرة غريبة فوق ديرتك!</h2><p>مسيّرة تجسس تحوم فوق مدينتك وتصوّر. إذا دمّرتها ما يوصل لصاحبها تقرير، ويطلع اسمه بالنشرة.</p>
    <div class="sheet-actions"><button class="btn go block" type="button" id="spyDown">💥 دمّرها</button><button class="btn block" type="button" id="spyLeave">خلّها</button></div>`, "spy-ask");
  $("spyLeave").addEventListener("click", () => { sfx.tap(); closeSheet(); });
  $("spyDown").addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    const r = await warApi("spy", { req: warReq(), kind: "down", id });
    if (r.error) { toast(r.error, "bad"); sfx.deny(); closeSheet(); return; }
    closeSheet(); spyShoot(f);
    toast(`💥 دمّرت المسيّرة! كانت من «${r.from}»`, "goal");
    setTimeout(() => warPoll(true), 1500);
  });
}
/** Shot down: a burst in the air and it tumbles to the ground. */
function spyShoot(f) {
  f.falling = true; SPYX.gone.add(f.id); spyHitPlace();
  sfx.airBurst?.();
  try { world.fx.emit("flash", f.g.position.clone(), { size: 1.4, life: 0.3 }); } catch { /* the burst is only a picture */ }
  const from = f.g.position.clone(), t0 = performance.now();
  const fall = () => {
    const k = Math.min(1, (performance.now() - t0) / 1100);
    f.g.position.set(from.x + k * 0.6, from.y * (1 - k * k), from.z + k * 0.3);
    f.g.rotation.z = k * 4; f.g.rotation.x = k * 2;
    if (k < 1) requestAnimationFrame(fall); else { world.puff?.(f.g.position.clone().setY(0.1), 12); spyDrop(f); SPYX.flyers.delete(f.id); }
  };
  requestAnimationFrame(fall);
}
/** From every war state: the drones over my town as the server has them (only drawn while I am home). */
function spyWatch(st) {
  if (world && world.onFrame !== spyStep) world.onFrame = spyStep; // set here, not when the module loads (main.js is not ready then)
  const over = visiting || !worldMode ? [] : (st.spy?.over || []).filter((o) => o.end > warNow() && !SPYX.gone.has(o.id));
  const keep = new Set(over.map((o) => o.id));
  for (const [id, f] of SPYX.flyers) if (!keep.has(id) && !f.falling) { spyDrop(f); SPYX.flyers.delete(id); }
  for (const o of over) if (!SPYX.flyers.has(o.id)) { const f = spyMake(o); if (f) SPYX.flyers.set(o.id, f); }
  spyHitPlace();
}
// after ui-war.js has loaded: on a slow phone it may still be loading when this file runs, even a moment later
// (11 Dec 2026: «Cannot access WARX» on some phones). Tried again every 50 ms until it is there; never throws.
const spyHook = (tries = 0) => { try { (WARX.hooks ||= []).push(spyWatch); if (WARX.st) spyWatch(WARX.st); } catch { if (tries < 600) setTimeout(() => spyHook(tries + 1), 50); } };
setTimeout(spyHook, 0);
/** A visit started or ended: the drones over home show again only at home. */
export function spyRefresh() { if (WARX.st) spyWatch(WARX.st); }
