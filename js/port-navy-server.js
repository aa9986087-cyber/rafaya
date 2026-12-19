// War on the sea (the owner, 6–7 Dec 2026; docs/PORT_PLAN.md «War» and «الميناء الحربي»): missiles on a town's port or
// on its fishing ships at sea, the repairs, «الميناء الحربي» with its submarine and battleship, their missiles
// «توماهوك» and «الكاسر» fired from «القيادة», and «هجمة وحدة» (a bigger town's one answer to a caught thief, no war).
// Mixed into WarServer (js/warserver.js): the live server and the trial copy run the same code.
import { WEAPONS, WEAPON_IDS, interceptChance, stopMax, isHeavy, detects, minutesText, milStat, relNow } from "./war.js";
import { PORT_FISH, PORT_SHIPS, PORT_HURT, PORT_BURN, NAVY, NAVY_ERA, NAVY_UP, NAVY_SHOT, portAtSea, portHurtOf, portHurtMs, portFixPrice, navyHoursMs, navyBoost, navyReloadMs } from "./port.js";

const navyNf = (n) => String(Math.round(n * 10) / 10).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]).replace(".", "٫");
const navyReq = (v) => String(v ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
const navyCost = (c) => [c.pearl ? `${navyNf(c.pearl)} لولو` : "", ...Object.entries(c.fish || {}).map(([k, n]) => `${navyNf(n)} ${PORT_FISH[k]?.name || k}`), c.money ? `${navyNf(c.money)} ريال` : ""].filter(Boolean).join(" + ");

export const portNavyMixin = {
  // ---------- «هجمة وحدة» ----------
  revengeOf(plot, to, now = this.now()) { return (this.acct(plot).revenge || []).find((x) => x.to === to && x.until > now) || null; },
  /** The one attack is spent (the launch saves the account). */
  revengeUse(a, to, mine, them) {
    a.revenge = (a.revenge || []).filter((x) => x.to !== to);
    this.note(to, "incoming", `⚔️ «${mine.town}» ردّ على سرقتك بهجمة وحدة (مو حرب).`);
    this.news("hit", `⚔️ «${mine.town}» ردّ على «${them.town}» بهجمة وحدة بسبب سرقة سفنه`, to);
  },

  // ---------- the sea as a target ----------
  /** His port, or one of his ships at sea, as a strike's target (the plan's checks). */
  portTarget(to, sea, now) {
    const port = this.db.get("acct", String(to))?.port;
    if (!port || port.built === false) return { error: "ما عنده ميناء" };
    if (sea === "port") return { x: -1, y: -1, id: null, lvl: 0, name: "الميناء" };
    const s = port.ships?.[sea];
    if (!s || s.state !== "sea") return { error: "السفينة مو بالبحر" };
    if (port.prot > now) return { error: "ميناءه عليه حماية: سفنه بالبحر محمية" };
    return { x: -1, y: -1, id: null, lvl: 0, name: `سفينة «${PORT_SHIPS[sea].name}»` };
  },
  /** A strike on the sea lands: the defence tries as on the town; what gets through damages the port or the ship. */
  portResolve(op, now) {
    const them = this.townInfo(op.to), da = this.acct(op.to), port = this.portOf(da);
    const res = { sea: op.sea, hits: [], dmg: 0, intcUsed: 0, before: 0, after: 0, area: [], flat: 0, blocked: "" };
    // «دوري أبطال الجوف»: a strike on the sea in its match's time is the match's (the port is put back at its end, js/cup-war.js)
    const cup = this.cupGateOf?.(op.from, op.to);
    if (cup?.match) { op.cup = cup.match; this.cupBegin({ id: cup.match, a: cup.a, b: cup.b }); }
    if (!them) res.blocked = "gone";
    else if (cup?.block) res.blocked = "cup";
    else if (!op.cup && this.shieldUntil(them, now)) res.blocked = "shield";
    else if (!op.cup && this.awayBlock(them, now)) res.blocked = "away";
    else if (!op.revenge && !op.cup && relNow(this.rel(op.from, op.to), now, this.cfg).state !== "war") res.blocked = "truce";
    else if (op.sea !== "port" && port.prot > now) res.blocked = "prot";
    const p = them ? this.profileOf(them, now) : null, plus = them ? this.allyRadarBonus(op.to) + this.intelBonus(op.to) : 0;
    let tier = -1;
    for (const w of WEAPON_IDS.flatMap((x) => Array(op.load[x] || 0).fill(x))) {
      const h = { w, intercepted: false, tried: false, chance: 0 };
      if (!res.blocked && p) {
        const c0 = interceptChance(p, w), chance = c0 ? Math.min(stopMax(w, 0.97), c0 + plus) : 0, need = isHeavy(w) ? (WEAPONS[w].intc || this.cfg.heavyIntc) : 1;
        if (chance > 0 && da.arsenal.intc >= need) { h.tried = true; h.chance = Math.round(chance * 100); da.arsenal.intc -= need; res.intcUsed += need; if (this.rand() < chance) h.intercepted = true; }
        if (!h.intercepted) tier = Math.max(tier, portHurtOf(WEAPONS[w]));
      }
      res.hits.push(h);
    }
    const hurt = (s) => { if (!s.dmg || s.dmg.tier < tier) s.dmg = { tier, until: 0 }; else if (s.dmg.until) s.dmg.until = 0; }; // a repair under way starts over
    const what = op.sea === "port" ? "الميناء" : `«${PORT_SHIPS[op.sea]?.name || "السفينة"}»`;
    if (tier >= 0) {
      res.tier = tier; res.dmg = 100; res.state = PORT_HURT[tier].name;
      if (op.sea === "port") {
        const moored = Object.values(port.ships).filter((s) => s.state === "dock"); moored.forEach(hurt); res.ships = moored.length;
        res.burned = {}; for (const [f, n] of Object.entries(port.wh)) { const b = Math.floor(n * PORT_BURN); if (b) { port.wh[f] -= b; res.burned[f] = b; } }
        if (!port.down || port.down.tier < tier) port.down = { tier, until: 0 }; else port.down.until = 0;
      } else {
        const s = port.ships[op.sea];
        if (s) {
          if (s.state === "sea") { // half its catch burns; it comes home with the rest, damaged
            const sea = portAtSea(op.sea, s, now); res.burned = {}; const home = {};
            for (const [f, n] of Object.entries(sea.load)) { res.burned[f] = Math.ceil(n / 2); home[f] = n - res.burned[f]; }
            this.portStore(port, home);
            for (const k of ["at", "roll", "lost", "pearls", "robbed"]) delete s[k];
            s.state = "dock";
          }
          if (s.state !== "yard") hurt(s);
        }
      }
    }
    op.status = "done"; op.result = res; op.doneAt = now;
    this.db.put("op", op.id, op, { k1: String(op.from), k2: String(op.to), at: op.launchAt });
    this.saveAcct(op.to, da);
    const stopped = res.hits.filter((h) => h.intercepted).length;
    if (res.blocked) {
      const why = { cup: "المدينة في «دوري أبطال الجوف» (خارج وقت المواجهة)", gone: "الهدف ما عاد موجود", shield: "المدينة دخلت درع الحماية", truce: "دخلت الهدنة قبل الوصول", away: "صاحبها غايب وأخذت حدها من الضربات", prot: "ميناءه دخل الحماية" }[res.blocked];
      this.note(op.from, "result", `📋 ضربتك على ${what} في «${op.toTown}» ما أصابت: ${why}.`, { op: op.id });
    } else if (tier >= 0) {
      const fa = this.acct(op.from); this.stat(fa, "hits"); this.saveAcct(op.from, fa); this.medalCache = null;
      const how = `ضرر ${PORT_HURT[tier].name}${op.sea === "port" ? `، احترق ${Math.round(PORT_BURN * 100)}٪ من المخزن${res.ships ? ` وتضررت ${res.ships} سفن راسية` : ""}، والميناء ما يطلّع سفن لين يتصلّح` : "، احترق نص صيدها ورجعت للميناء متضررة"}`;
      this.note(op.to, "hit", `💥 «${op.fromTown}» ضرب ${what}: ${how}. صلّحه من الميناء.${stopped ? ` (دفاعك اعترض ${stopped} من ${res.hits.length})` : ""}`, { op: op.id });
      this.note(op.from, "result", `🎯 أصبت ${what} في «${op.toTown}»: ${how}.`, { op: op.id });
      this.news("hit", `🌊 «${op.fromTown}» ضرب ${what} في «${op.toTown}»`, op.to);
    } else {
      this.note(op.to, "intercept", `🛡️ دفاعاتك اعترضت ضربة «${op.fromTown}» على ${what}.`, { op: op.id });
      this.note(op.from, "result", `🛡️ دفاع «${op.toTown}» اعترض ضربتك على ${what}.`, { op: op.id });
    }
  },
  /** Repairs: a damaged ship or the port, paid by stage, then their time by how bad the hit was. */
  portFix(body, me, { a, port, info, era, now, kind }) {
    const it = kind === "fixPort" ? port.down : port.ships[Number(body.ship)]?.dmg;
    if (!it) return { error: kind === "fixPort" ? "الميناء سليم" : "السفينة سليمة" };
    if (it.until > now) return { error: `يتصلّح: باقي ${minutesText(it.until - now)}` };
    const price = portFixPrice(kind === "fixPort" ? "port" : "ship", era);
    if (this.available(info, a) < price) return { error: `التصليح بـ${navyNf(price)} ريال` };
    const ch = this.charge(me.plot, a, price, kind === "fixPort" ? "تصليح الميناء" : `تصليح ${PORT_SHIPS[Number(body.ship)].name}`);
    it.until = now + portHurtMs(it.tier);
    return { charge: ch };
  },

  // ---------- «الميناء الحربي» ----------
  navyOf(port) { port.navy ||= {}; return port.navy; },
  navySettle(port, now) {
    for (const v of Object.values(port.navy || {})) if (v.state === "yard" && now >= v.end) { v.state = "done"; delete v.end; }
  },
  navyView(a, port, era, now) {
    const nv = this.navyOf(port);
    return {
      open: era >= NAVY_ERA, pearl: a.pearl || 0,
      ...Object.fromEntries(Object.entries(NAVY).map(([k, d]) => { const v = nv[k]; return [k, { name: d.name, cost: { pearl: d.pearl, fish: d.fish, money: d.money }, ms: navyHoursMs(d.hours), state: v?.state || "none", end: v?.end || 0, up: v?.up || 0,
        ...(d.fire ? { fire: d.fire, ready: v?.ready || 0, upCost: v && (v.up || 0) < NAVY_UP.length ? NAVY_UP[v.up || 0] : null, shot: NAVY_SHOT[d.fire], reload: navyReloadMs(d.fire, v?.up || 0), boost: navyBoost(v?.up || 0) } : {}) }]; }))
    };
  },
  navyPay(a, port, info, c, why) {
    if ((a.pearl || 0) < (c.pearl || 0)) return { error: `تحتاج ${navyCost(c)} (عندك ${navyNf(a.pearl || 0)} لولو)` };
    for (const [k, n] of Object.entries(c.fish || {})) if ((port.wh[k] || 0) < n) return { error: `تحتاج ${navyCost(c)}` };
    if (this.available(info, a) < (c.money || 0)) return { error: `تحتاج ${navyCost(c)}` };
    a.pearl = Math.round(((a.pearl || 0) - (c.pearl || 0)) * 10) / 10;
    for (const [k, n] of Object.entries(c.fish || {})) port.wh[k] -= n;
    return { charge: c.money ? this.charge(info.plot, a, c.money, why) : null };
  },
  /** The base first, then the submarine and the battleship from it (one in the yard at a time). */
  navyBuild(body, me, { a, port, info, era, now }) {
    const k = String(body.k || ""), d = NAVY[k], nv = this.navyOf(port);
    if (!d) return { error: "غير معروف" };
    if (era < NAVY_ERA) return { error: "الميناء الحربي ينفتح في «الحاضرة الكبرى»" };
    if (nv[k]) return { error: nv[k].state === "yard" ? `${d.name} تنبني` : `عندك ${d.name}` };
    if (k !== "base" && nv.base?.state !== "done") return { error: "ابنِ الميناء الحربي أول" };
    if (k !== "base" && Object.values(nv).some((v) => v.state === "yard")) return { error: "الميناء الحربي يبني شي ثاني الحين" };
    const r = this.navyPay(a, port, info, d, `بناء ${d.name}`); if (r.error) return r;
    nv[k] = { state: "yard", end: now + navyHoursMs(d.hours), up: 0, ready: 0 };
    return r;
  },
  navyUpgrade(body, me, { a, port, info }) {
    const k = String(body.k || ""), v = this.navyOf(port)[k];
    if (!NAVY[k]?.fire || v?.state !== "done") return { error: "ابنها أول" };
    if ((v.up || 0) >= NAVY_UP.length) return { error: "مطوّرة لآخر شي" };
    const r = this.navyPay(a, port, info, NAVY_UP[v.up || 0], `تطوير ${NAVY[k].name}`); if (r.error) return r;
    v.up = (v.up || 0) + 1;
    return r;
  },
  /** «توماهوك» from the battleship or «الكاسر» from the submarine, from «القيادة»: on a spot of his town or on the sea. */
  navyFire(body, me) {
    const id = navyReq(body.op), w = String(body.w || ""), S = NAVY_SHOT[w];
    if (!id) return { error: "no operation id" };
    if (!S) return { error: "صاروخ غير معروف" };
    const now = this.now(), a = this.acct(me.plot), port = this.portOf(a); this.portSettle(port, now);
    const v = this.navyOf(port)[S.ship], name = NAVY[S.ship].name;
    if (v?.state !== "done") return { error: `ما عندك ${name}: ابنها من الميناء الحربي` };
    if ((v.ready || 0) > now) return { error: `${name} تجهز صاروخها: باقي ${minutesText(v.ready - now)}` };
    const pl = this.plan({ to: body.to, x: body.x, y: body.y, sea: body.sea, load: { [w]: 1 } }, me, { batch: true, jet: true });
    if (pl.error) return pl;
    const { to, p, mine, them } = pl;
    const ops = milStat("milhq", p.hq.lvl).ops;
    if (this.flying({ k1: String(me.plot) }) >= ops) return { error: `القيادة تدير ${ops} عملية بالجو بس` };
    if (this.flying({ k2: String(to) }) >= this.cfg.caps.inFlightTo) return { error: "الجو فوق المدينة زحمة عمليات: جرّب بعد شوي" };
    if ((a.pearl || 0) < S.pearl) return { error: `الطلقة تحتاج ${navyNf(S.pearl)} لولو (عندك ${navyNf(a.pearl || 0)})` };
    if (this.available(mine, a) < S.money) return { error: `الطلقة بـ${navyNf(S.money)} ريال` };
    a.pearl = Math.round(((a.pearl || 0) - S.pearl) * 10) / 10;
    v.ready = now + navyReloadMs(w, v.up);
    if (pl.pass) this.revengeUse(a, to, mine, them);
    this.breakShield(me.plot, a, now);
    const ch = this.charge(me.plot, a, S.money, `إطلاق ${WEAPONS[w].name} على «${them.town}»`);
    this.saveAcct(me.plot, a);
    const detected = detects(this.profileOf(them)) || this.sovLevel(to, "intel") > 0;
    const op = {
      id, from: me.plot, to, fromTown: mine.town, toTown: them.town, x: pl.x, y: pl.y, bid: pl.target.id, blvl: pl.target.lvl, bname: pl.target.name,
      load: { [w]: 1 }, launchAt: now, arriveAt: now + pl.flight, status: "flying", fee: 0, value: 0, detected, navy: S.ship, boost: navyBoost(v.up),
      pads: [], bases: [], ...(pl.pass ? { revenge: true } : {}), ...(pl.sea != null ? { sea: pl.sea } : {})
    };
    this.db.put("op", id, op, { k1: String(me.plot), k2: String(to), at: now });
    this.db.put("fly", id, { id, at: op.arriveAt }, { at: op.arriveAt });
    if (detected) this.note(to, "incoming", `🚨 إنذار: ${WEAPONS[w].name} من «${mine.town}» متجه ${pl.sea != null ? `نحو ${pl.target.name}` : "نحو مدينتك"}! يوصل بعد ${minutesText(pl.flight)}.`, { op: id, from: me.plot });
    return { ok: true, op: this.opPublic(op, me), charge: ch, now };
  }
};
