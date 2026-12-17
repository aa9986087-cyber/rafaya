// «المطار العسكري» on the server (the owner, 6 Dec 2026): the building's dinars, buying the three planes and
// their sorties. A sortie is a salvo of the plane's own bombs (WEAPONS spitb / f15m / b52b in js/war.js) on up to
// PLANES[id].targets spots, decided by the same resolve() as every other strike; the plane itself is never spent,
// it rests PLANES[id].rest hours after it lands. «B-52» (anon) hides the town that sent it from everyone else.
// Mixed into WarServer (js/warserver.js), so it runs on the live server and in the trial copy alike.
import { PLANES, AIRBASE_PRICE, ANON_TOWN, PEARL_ON, planePearl, detects, minutesText, milStat } from "./war.js";
import { DINAR } from "./jouf.js";

const airNf = (n) => String(Math.round(n).toLocaleString("en-US")).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const airReq = (v) => String(v ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
const AIR_HOUR = 3600000;
/** «B-52» over the map (the owner, 17 Dec 2026): everyone is warned and it roams al-Jouf this long, then it strikes. */
export const GHOST_ROAM = 3 * 60000;

export const airMixin = {
  /** The town's airport on the server: the dinars paid for the building, the planes owned and when each is ready. */
  airOf(a) { a.air ||= {}; a.air.planes ||= {}; a.air.ready ||= {}; return a.air; },
  airState(me) {
    const a = this.acct(me.plot), air = this.airOf(a), info = this.townInfo(me.plot), p = info ? this.profileOf(info) : null;
    return { permit: !!air.permit, planes: { ...air.planes }, ready: { ...air.ready }, base: p?.airbase ? { x: p.airbase.x, y: p.airbase.y, wd: p.airbase.wd } : null, pearlOn: PEARL_ON };
  },
  airAct(body, me) {
    const kind = String(body.kind || "");
    if (kind === "permit") return this.airPermit(me);
    if (kind === "buy") return this.airBuy(body, me);
    if (kind === "sortie") return this.airSortie(body, me);
    return { error: "طلب غير معروف" };
  },
  /** The building's 3 dinars, once (the riyals are paid in the game when it is placed). */
  airPermit(me) {
    const a = this.acct(me.plot), air = this.airOf(a);
    if (air.permit) return { ok: true, paid: 0, air: this.airState(me) };
    if ((a.dinar || 0) < AIRBASE_PRICE.dinar) return { error: `المطار العسكري يحتاج ${airNf(AIRBASE_PRICE.dinar)} ${DINAR.name} (عندك ${airNf(a.dinar || 0)})` };
    this.addDinar(me.plot, -AIRBASE_PRICE.dinar, "بناء المطار العسكري", a);
    air.permit = this.now();
    this.saveAcct(me.plot, a);
    return { ok: true, paid: AIRBASE_PRICE.dinar, air: this.airState(me) };
  },
  airBuy(body, me) {
    const id = String(body.plane || ""), P = PLANES[id];
    if (!P) return { error: "طيارة غير معروفة" };
    const a = this.acct(me.plot), air = this.airOf(a), info = this.townInfo(me.plot);
    if (!info?.snap.list.length) return { error: "زامن مدينتك أول" };
    const p = this.profileOf(info);
    if (!p.airbase) return { error: "ابنِ «المطار العسكري» أول" };
    if (!air.permit) return { error: "ادفع رسوم «المطار العسكري» أول (٣ دنانير)" }; // the building's dinars: never skipped by a changed game
    if (air.planes[id]) return { error: `عندك ${P.name} بالحظيرة` };
    if (this.available(info, a) < P.money) return { error: `${P.name} بـ${airNf(P.money)} ريال` };
    if ((a.dinar || 0) < P.dinar) return { error: `${P.name} تحتاج ${airNf(P.dinar)} ${DINAR.name} (عندك ${airNf(a.dinar || 0)})` };
    const pearl = planePearl(P, info.snap.era ?? info.era);
    if ((a.pearl || 0) < pearl) return { error: `${P.name} تحتاج ${airNf(pearl)} لولو (عندك ${airNf(Math.floor(a.pearl || 0))})` };
    const ch = this.charge(me.plot, a, P.money, `شراء طيارة ${P.name}`);
    this.addDinar(me.plot, -P.dinar, `شراء طيارة ${P.name}`, a);
    if (pearl) a.pearl = (a.pearl || 0) - pearl;
    air.planes[id] = 1; air.ready[id] = 0;
    this.saveAcct(me.plot, a);
    this.note(me.plot, "air", `✈️ وصلت ${P.name} لحظيرة المطار العسكري: جاهزة تطير من «القيادة».`);
    return { ok: true, charge: ch, air: this.airState(me) };
  },
  /** A sortie: the plane flies to one town and drops its bombs on up to its number of spots, all as one salvo. */
  airSortie(body, me) {
    const id = airReq(body.op), plane = String(body.plane || ""), P = PLANES[plane];
    if (!id) return { error: "no operation id" };
    if (!P) return { error: "طيارة غير معروفة" };
    const now = this.now(), a = this.acct(me.plot), air = this.airOf(a);
    if (!air.planes[plane]) return { error: `ما عندك ${P.name}: اشترها من المطار العسكري` };
    if ((air.ready[plane] || 0) > now) return { error: `${P.name} ترتاح بالحظيرة: تجهز بعد ${minutesText(air.ready[plane] - now)}` };
    const list = (Array.isArray(body.targets) ? body.targets : []).slice(0, P.targets);
    if (!list.length) return { error: "اختر الهدف" };
    const seen = new Set(), plans = [];
    for (const t of list) {
      const key = `${Math.round(Number(t.x))}:${Math.round(Number(t.y))}`;
      if (seen.has(key)) return { error: "نفس الهدف مكرر" };
      seen.add(key);
      const pl = this.plan({ to: body.to, x: t.x, y: t.y, load: { [P.bomb]: P.per } }, me, { batch: true, jet: true, ghost: !!P.anon });
      if (pl.error) return { error: pl.error };
      plans.push(pl);
    }
    const { to, p, mine, them, pass, ghost } = plans[0];
    if (!p.airbase) return { error: "ابنِ «المطار العسكري» أول" };
    if (!air.permit) return { error: "ادفع رسوم «المطار العسكري» أول (٣ دنانير)" };
    if (p.airbase.wd >= 85) return { error: "المطار العسكري متعطل: أصلحه أول" };
    const ops = milStat("milhq", p.hq.lvl).ops;
    if (this.flying({ k1: String(me.plot) }) >= ops) return { error: `القيادة تدير ${airNf(ops)} عملية بالجو بس` };
    if (this.flying({ k2: String(to) }) >= this.cfg.caps.inFlightTo) return { error: "الجو فوق المدينة زحمة عمليات: جرّب بعد شوي" };
    const fee = plans.reduce((n, pl) => n + pl.fee, 0);
    if (this.available(mine, a) < fee) return { error: `ما يكفي المال لتشغيل الطلعة (${airNf(fee)} ريال)` };
    const flight = Math.max(...plans.map((pl) => pl.flight));
    air.ready[plane] = now + (P.every ? P.every * AIR_HOUR : flight * 2 + P.rest * AIR_HOUR); // there, back, and its rest («B-52»: once a day from its launch)
    this.breakShield(me.plot, a, now);
    if (pass) this.revengeUse(a, to, mine, them); // «هجمة وحدة»: the sortie is the one strike it gives
    const ch = this.charge(me.plot, a, fee, `طلعة ${P.name} على «${P.anon ? "هدف سري" : them.town}»`);
    this.saveAcct(me.plot, a);
    const detected = P.anon ? this.sovLevel(to, "intel") >= 3 : detects(this.profileOf(them)) || this.sovLevel(to, "intel") > 0;
    // «B-52»: it roams the map 3 minutes where everyone sees it (nowhere near telling where it goes), then strikes
    const roam = this.cfg.ghostRoam ?? GHOST_ROAM, arrive = (pl) => now + (P.anon ? Math.max(pl.flight, roam + 5000) : pl.flight);
    const out = plans.map((pl, i) => {
      const op = {
        id: `${id}-${i}`, salvo: id, plane, anon: !!P.anon, from: me.plot, to, fromTown: P.anon ? ANON_TOWN : mine.town, realTown: mine.town, toTown: them.town,
        x: pl.x, y: pl.y, bid: pl.target.id, blvl: pl.target.lvl, bname: pl.target.name, load: pl.load, launchAt: now, arriveAt: arrive(pl),
        status: "flying", fee: pl.fee, value: 0, detected, pads: [], bases: [], base: [p.airbase.x, p.airbase.y], ...(pass ? { revenge: true } : {}), ...(ghost ? { ghost: true } : {})
      };
      this.db.put("op", op.id, op, { k1: String(me.plot), k2: String(to), at: now });
      this.db.put("fly", op.id, { id: op.id, at: op.arriveAt }, { at: op.arriveAt });
      return op;
    });
    if (P.anon) {
      const g = { id, at: now, until: now + roam, seed: Math.floor(this.rand() * 1e9) };
      this.db.put("roam", id, g, { at: g.until });
      try { this.world?.ghost?.(g); } catch { /* live hints never stop the war */ }
      this.news("ghost", "🌑 الشبح B-52 يحوم فوق الجوف! محد يدري منين طار ولا وين بيضرب", null);
    }
    if (detected) {
      const da = this.acct(to); if (da.settings.refill) this.deputy(them, da, now, true);
      this.note(to, "incoming", `🚨 إنذار جوي: طيارة ${P.name} من «${out[0].fromTown}» متجهة نحو مدينتك! توصل بعد ${minutesText(flight)}.`, { op: out[0].id });
    }
    return { ok: true, ops: out.map((o) => this.opPublic(o, me)), charge: ch, arsenal: a.arsenal, air: this.airState(me), now };
  },
  /** «B-52» roaming the map now (public: no town in it, only when and a seed for its path). */
  ghosts() {
    const now = this.now(), out = [];
    for (const g of this.db.list("roam", {})) { if (g.until > now) out.push({ id: g.id, at: g.at, until: g.until, seed: g.seed }); else this.db.del("roam", g.id); }
    return out;
  },
  /** «B-52»: everyone but the town that sent it sees «مهاجم مجهول» and no town on the map. */
  anonOp(o, viewer) {
    if (!o?.anon) return o;
    if (viewer != null && o.from === viewer) return { ...o, fromTown: o.realTown || o.fromTown };
    const { realTown, base, ...rest } = o;
    return { ...rest, from: -1, fromTown: ANON_TOWN };
  }
};
