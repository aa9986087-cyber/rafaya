// «🛸 مسيّرة تجسس» on the server (the owner, 11 Dec 2026): a town with «مركز الاستخبارات» sends a drone over another
// town from «القيادة» (no war needed). It circles over that town SPY.hover (5 minutes), then brings back a report: the
// money, dinars, pearls, income, people, every weapon and defence by number (never where they stand) and the shield.
// The town under it is never told; its mayor sees it only by being in the town, and may tap it and shoot it down:
// then no report, the bulletin says who was caught, and the sender's drones stay home SPY.lock (a day).
// Two drones a day, and the same town once a day. Mixed into WarServer (js/warserver.js): the live server and the trial.
import { WEAPONS, WEAPON_IDS, PLANES, minutesText } from "./war.js";
import { NAVY, PORT_SHIPS } from "./port.js";
import { analyze, unpack } from "./sim.js";

const SPY_DAY = 24 * 3600000;
export const SPY = { price: 250000, hover: 5 * 60000, perDay: 2, day: SPY_DAY, lock: SPY_DAY };
const spyNf = (n) => String(Math.round(n).toLocaleString("en-US")).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

export const spyMixin = {
  spyOf(a, now) {
    a.spy ||= {};
    a.spy.sent = (a.spy.sent || []).filter((t) => now - t < SPY.day); // the sorties of the last day
    a.spy.to ||= {};
    for (const [k, t] of Object.entries(a.spy.to)) if (now - t >= SPY.day) delete a.spy.to[k];
    return a.spy;
  },
  /** What «القيادة» shows: may this town send, how many are left, the drones out and the reports; and the drones over it. */
  spyState(me, now = this.now()) {
    const a = this.acct(me.plot), s = this.spyOf({ ...a, spy: a.spy ? JSON.parse(JSON.stringify(a.spy)) : undefined }, now);
    const mine = this.db.list("spy", { k2: String(me.plot), limit: 30 }), over = this.db.list("spy", { k1: String(me.plot), limit: 20 });
    return {
      intel: this.sovLevel(me.plot, "intel") > 0, price: SPY.price, perDay: SPY.perDay, hover: SPY.hover,
      left: Math.max(0, SPY.perDay - s.sent.length), lock: s.lock > now ? s.lock : 0,
      next: s.sent.length >= SPY.perDay ? Math.min(...s.sent) + SPY.day : 0, // when one more may go
      to: { ...s.to },
      out: mine.map((r) => ({ id: r.id, to: r.to, town: r.town, at: r.at, end: r.end, status: r.status, report: r.status === "done" ? r.report : null })),
      over: over.filter((r) => r.status === "over" && r.end > now).map((r) => ({ id: r.id, at: r.at, end: r.end, seed: r.seed })) // never who sent it
    };
  },
  spyAct(body, me) {
    if (body.kind === "send") return this.spySend(body, me);
    if (body.kind === "down") return this.spyDown(body, me);
    return { error: "طلب غير معروف" };
  },
  spySend(body, me) {
    const now = this.now(), to = Math.round(Number(body.to)), info = this.townInfo(me.plot), them = this.townInfo(to);
    if (!info?.snap.list.length) return { error: "زامن مدينتك أول" };
    if (!them || to === me.plot) return { error: "اختر مدينة ثانية" };
    if (!(this.sovLevel(me.plot, "intel") > 0)) return { error: "المسيّرة تطلع من «مركز الاستخبارات»: ابنه أول (وإذا متضرر صلّحه)" };
    const a = this.acct(me.plot), s = this.spyOf(a, now);
    if (s.lock > now) return { error: `🛸 مسيّرتك انكشفت: ما تطلع لين ${minutesText(s.lock - now)}` };
    if (s.sent.length >= SPY.perDay) return { error: `🛸 طلّعت مسيّرتين اليوم: الجاية بعد ${minutesText(Math.min(...s.sent) + SPY.day - now)}` };
    if (s.to[to]) return { error: `🛸 أرسلت على «${them.town}» اليوم: تقدر بعد ${minutesText(s.to[to] + SPY.day - now)}` };
    if (this.available(info, a) < SPY.price) return { error: `المسيّرة بـ${spyNf(SPY.price)} ريال` };
    const ch = this.charge(me.plot, a, SPY.price, `مسيّرة تجسس على «${them.town}»`);
    s.sent.push(now); s.to[to] = now;
    this.saveAcct(me.plot, a);
    const id = `spy:${me.plot}:${now}`, end = now + SPY.hover;
    this.db.put("spy", id, { id, from: me.plot, to, town: them.town, mine: info.town, at: now, end, status: "over", seed: Math.floor(this.rand() * 1e6) }, { k1: String(to), k2: String(me.plot), at: now });
    this.db.put("due", id, { id, kind: "spy", at: end }, { at: end });
    try { this.world?.ping?.(to); } catch { /* its state is read again soon anyway */ } // silent: the town's game only reads its state again (no message), so a mayor at home sees it come
    return { ok: true, charge: ch, spy: this.spyState(me, now) };
  },
  /** The mayor under it taps the drone: down it comes, and everyone hears whose it was. */
  spyDown(body, me) {
    const now = this.now(), r = this.db.get("spy", String(body.id || ""));
    if (!r || r.to !== me.plot) return { error: "ما لقيت المسيّرة" };
    if (r.status !== "over" || now >= r.end) return { error: "المسيّرة راحت" };
    r.status = "down"; r.downAt = now;
    this.db.put("spy", r.id, r, { k1: String(r.to), k2: String(r.from), at: r.at });
    this.db.del("due", r.id);
    const a = this.acct(r.from), s = this.spyOf(a, now);
    s.lock = now + SPY.lock;
    this.saveAcct(r.from, a);
    const mine = this.townInfo(r.from)?.town || r.mine, here = this.townInfo(r.to)?.town || r.town;
    this.note(r.from, "spy", `💥 مسيّرتك انكشفت فوق «${here}» وتدمرت. ما فيه تقرير، ومسيّراتك ما تطلع ${minutesText(SPY.lock)}.`);
    this.note(r.to, "spy", `💥 دمّرت مسيّرة تجسس فوق ديرتك: كانت من «${mine}».`, {}, false);
    this.news("spy", `🛸 «${here}» لقت استخبارات «${mine}» بديرتها ودمّرت مسيّرتها`, r.to);
    return { ok: true, from: mine };
  },
  /** The five minutes are over: the report is written (as the town is now) and the sender is told. */
  spyLand(t, now) {
    this.db.del("due", t.id);
    const r = this.db.get("spy", t.id);
    if (!r || r.status !== "over") return;
    r.status = "done"; r.report = this.spyReport(r.to, now);
    this.db.put("spy", r.id, r, { k1: String(r.to), k2: String(r.from), at: r.at });
    this.note(r.from, "spy", `🛸 رجعت مسيّرتك من «${r.town}» بالتقرير: افتحه من «القيادة ← 🛸 مسيّرة تجسس».`, { spy: r.id });
  },
  spyReport(plot, now) {
    const info = this.townInfo(plot);
    if (!info) return null;
    const a = this.acct(plot), p = this.profileOf(info, now), sh = this.shieldView(info, a, now);
    let income = null, net = null;
    try { const A = analyze(unpack(info.snapshot)); income = Math.round((A.income || 0) + (A.farmIncome || 0) + (A.tax || 0)); net = Math.round(A.net || 0); } catch { /* an unreadable save: no income line */ }
    const weapons = WEAPON_IDS.filter((w) => (a.arsenal?.[w] || 0) > 0).map((w) => ({ name: WEAPONS[w].name, icon: WEAPONS[w].icon || "", n: a.arsenal[w] }));
    const port = a.port || {};
    const ships = Object.entries(port.ships || {}).filter(([, v]) => v).map(([i]) => PORT_SHIPS[i]?.name || "سفينة");
    const navy = Object.entries(port.navy || {}).filter(([k, v]) => v && k !== "base" && NAVY[k]).map(([k]) => NAVY[k].name);
    const count = (arr) => arr.filter((b) => b.wd < 85).length;
    return {
      town: info.town, at: now, money: Math.round(this.available(info, a)), dinar: a.dinar || 0, pearl: Math.floor(a.pearl || 0), income, net, pop: info.pop || 0,
      defence: { airdefs: count(p.airdefs), radars: count(p.radars), forts: count(p.forts), intc: a.arsenal?.intc || 0 },
      attack: { pads: count(p.pads), bases: count(p.bases), airbase: !!p.airbase, weapons, planes: Object.keys(a.air?.planes || {}).filter((k) => a.air.planes[k] && PLANES[k]).map((k) => PLANES[k].name), navy, navyBase: !!port.navy?.base },
      ships,
      shield: sh.until > now ? { on: sh.until - now } : sh.next > now ? { wait: sh.next - now } : { can: true }
    };
  }
};
