// «الميناء» on the server (the owner, 7 Dec 2026: «كمّل الميناء»): the ships fish in real time whether the mayor is in
// the game or not, the warehouse, the yard, the upgrades, the protection and the pearls. The rules are js/port.js.
// Mixed into WarServer (js/warserver.js), so the live server and the trial copy run the same code.
import { PORT_ERA, PORT_FISH, PORT_FISH_IDS, PORT_SHIPS, PORT_LEVELS, PORT_PEARL, PORT_PROTECT, PORT_BUILD, PORT_HURT, portBuildPortMs, portHurtMs, portFixPrice, portProtectMs, portProtectEvery, portCap, portSum, portTripMs, portBuildMs, portProtectPrice, portAtSea, NAVY } from "./port.js";

const portNf = (n) => String(Math.round(n).toLocaleString("en-US")).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const portFishText = (cost) => Object.entries(cost).filter(([, n]) => n > 0).map(([k, n]) => `${portNf(n)} ${k === "pearl" ? "لولو" : PORT_FISH[k].name}`).join(" و");

export const portMixin = {
  /** The town's port: made the first time it is asked for, with the rowing boat at its pier. */
  portOf(a) {
    a.port ||= { built: false, lvl: 0, ships: {}, wh: {}, prot: 0, protAt: 0 }; // the town builds it (PORT_BUILD)
    if (a.port.built === undefined) a.port.built = true; // a port from before it had to be built
    a.port.wh ||= {}; a.port.ships ||= {};
    return a.port;
  },
  /** The owner's panel (9 Dec 2026): a town's port, its ships and its war ships, to read. */
  adminPort(plot) {
    const a = this.acct(plot), port = a.port;
    if (!port) return { built: false, ships: [], navy: [] };
    this.portSettle(port, this.now()); this.navySettle?.(port, this.now());
    return {
      built: !!port.built, building: port.building || 0, lvl: port.lvl || 0, down: port.down ? PORT_HURT[port.down.tier]?.name || "متضرر" : null, pearl: a.pearl || 0, wh: { ...port.wh },
      ships: Object.entries(port.ships || {}).filter(([, v]) => v).map(([i, v]) => ({ id: String(i), name: PORT_SHIPS[i]?.name || `سفينة ${i}`, up: v.up || 0, state: v.state, dmg: v.dmg ? PORT_HURT[v.dmg.tier]?.name || "متضررة" : null })),
      navy: Object.entries(port.navy || {}).filter(([k, v]) => v && k !== "base").map(([k, v]) => ({ id: k, name: NAVY[k]?.name || k, up: v.up || 0, state: v.state })),
      base: port.navy?.base ? port.navy.base.state : null
    };
  },
  /** «💣 دمّر السفينة» (the owner's panel): a ship or a war ship is gone, and the town is told why in the owner's words. */
  adminSink(plot, kind, id, text) {
    plot = Number(plot);
    if (!this.townInfo(plot)) return { error: "ما لقيت المدينة" };
    if (!text) return { error: "اكتب له رسالة" };
    const a = this.acct(plot), port = a.port;
    let name = "";
    if (kind === "ship" && port?.ships?.[id]) { name = PORT_SHIPS[id]?.name || "السفينة"; delete port.ships[id]; }
    else if (kind === "navy" && (id === "sub" || id === "bs") && port?.navy?.[id]) { name = NAVY[id].name; delete port.navy[id]; }
    else return { error: "ما لقيت السفينة" };
    this.saveAcct(plot, a);
    this.note(plot, "shipgone", `⚓ إدارة الجوف: انشالت «${name}» من مينائك · «${text}»`, { ship: name, text });
    return { ok: true, name };
  },
  portEra(plot) { const info = this.townInfo(plot); return { info, era: info ? info.snap.era || info.era || 0 : 0 }; },
  /** Ships whose yard time is over come out of it (done whenever the port is looked at or used). */
  portSettle(port, now) {
    if (!port.built && port.building && now >= port.building) { port.built = true; delete port.building; port.ships[0] ||= { up: 0, state: "dock" }; }
    for (const s of Object.values(port.ships)) {
      if (s.state === "yard" && now >= s.end) { s.state = "dock"; delete s.end; }
      if (s.dmg?.until && now >= s.dmg.until) delete s.dmg; // repaired
    }
    if (port.down?.until && now >= port.down.until) delete port.down;
    this.navySettle?.(port, now);
  },
  portState(me) {
    this.portSettleRaids?.(me.plot); this.portDebtsDue?.(me.plot);
    const a = this.acct(me.plot), port = this.portOf(a), now = this.now(), { era } = this.portEra(me.plot);
    this.portSettle(port, now);
    const L = PORT_LEVELS[port.lvl];
    const ships = PORT_SHIPS.map((d, i) => {
      const s = port.ships[i], out = { i, name: d.name, own: !!s, era: d.era, open: era >= d.era, trip: portTripMs(i), cap: portCap(i, s?.up || 0), up: s?.up || 0, upCost: s && s.up < 3 ? d.upg[s.up] : null, cost: { money: d.money, fish: d.fish }, build: portBuildMs(i) };
      if (!s) return out;
      out.state = s.state;
      if (s.state === "yard") out.end = s.end;
      if (s.state === "sea") { const sea = portAtSea(i, s, now); Object.assign(out, { at: s.at, load: sea.load, full: sea.full, spoil: sea.spoil, fullAt: sea.fullAt, roll: s.roll || null, lost: s.lost || null }); } // roll, lost: the town's game counts its own catch as it grows (the same sum as here)
      if (s.dmg) out.dmg = { ...s.dmg, name: PORT_HURT[s.dmg.tier].name, fix: portFixPrice("ship", era) };
      return out;
    });
    return { open: era >= PORT_ERA, built: !!port.built, building: port.building || 0, buildCost: PORT_BUILD.money, buildMs: portBuildPortMs(),
      down: port.down ? { ...port.down, name: PORT_HURT[port.down.tier].name, fix: portFixPrice("port", era) } : null, navy: this.navyView?.(a, port, era, now), lvl: port.lvl, levels: PORT_LEVELS.length, maxShips: L.ships, wh: { ...port.wh }, whCap: L.wh, whUsed: portSum(port.wh),
      next: PORT_LEVELS[port.lvl + 1] ? PORT_LEVELS[port.lvl + 1].cost : null, pearl: a.pearl || 0, prot: port.prot > now ? port.prot : 0,
      protNext: port.protAt ? port.protAt + portProtectEvery() : 0, protPrice: portProtectPrice(era), ships, now, raids: this.portRaidView?.(me.plot, now) };
  },
  portAct(body, me) {
    const kind = String(body.kind || ""), now = this.now();
    this.portSettleRaids?.(me.plot, now); this.portDebtsDue?.(me.plot, now);
    const a = this.acct(me.plot), port = this.portOf(a), { info, era } = this.portEra(me.plot);
    if (!info?.snap.list.length) return { error: "زامن مدينتك أول" };
    if (era < PORT_ERA) return { error: "الميناء ينفتح في «المحافظة»" };
    this.portSettle(port, now);
    if (kind === "buildPort") {
      if (port.built) return { error: "عندك ميناء" };
      if (port.building) return { error: "الميناء ينبني" };
      if (this.available(info, a) < PORT_BUILD.money) return { error: `بناء الميناء بـ${portNf(PORT_BUILD.money)} ريال` };
      const ch = this.charge(me.plot, a, PORT_BUILD.money, "بناء الميناء");
      port.building = now + portBuildPortMs();
      this.saveAcct(me.plot, a);
      return { ok: true, charge: ch, port: this.portState(me) };
    }
    if (!port.built) return { error: port.building ? "الميناء ينبني: انتظر لين يخلص" : "ابنِ الميناء أول" };
    const navyAct = { fix: "portFix", fixPort: "portFix", navy: "navyBuild", navyUp: "navyUpgrade" }[kind];
    if (navyAct) { const r = this[navyAct](body, me, { a, port, info, era, now, kind }); if (r.error) return r; this.saveAcct(me.plot, a); return { ...r, ok: true, port: this.portState(me) }; }
    const raidAct = { raid: "portRaid", catch: "portCatch", right: "portRight", pay: "portPay" }[kind];
    if (raidAct) { const r = this[raidAct](body, me); return r.error ? r : { ...r, port: this.portState(me) }; }
    const id = Number(body.ship), d = PORT_SHIPS[id], s = port.ships[id];
    const done = (extra = {}) => { this.saveAcct(me.plot, a); return { ok: true, ...extra, port: this.portState(me) }; };
    const haveFish = (cost) => Object.entries(cost).every(([k, n]) => (k === "pearl" ? a.pearl || 0 : port.wh[k] || 0) >= n);
    const payFish = (cost) => { for (const [k, n] of Object.entries(cost)) if (k === "pearl") a.pearl = (a.pearl || 0) - n; else port.wh[k] = (port.wh[k] || 0) - n; };
    switch (kind) {
      case "send": case "sendAll": {
        const list = kind === "sendAll" ? Object.keys(port.ships).map(Number) : [id];
        let n = 0;
        for (const i of list) {
          const sh = port.ships[i];
          if (port.down) return { error: "الميناء متعطل من ضربة: صلّحه أول" };
          if (!sh || sh.state !== "dock" || sh.dmg) { if (kind === "send") return { error: !sh ? "ما عندك هالسفينة" : sh.state !== "dock" ? "السفينة مو بالميناء" : "السفينة متضررة: صلّحها أول" }; continue; }
          const cap = portCap(i, sh.up), roll = {};
          for (const [f, c] of Object.entries(cap)) roll[f] = Math.max(0, Math.round(c * (0.9 + this.rand() * 0.2)));
          Object.assign(sh, { state: "sea", at: now, roll, lost: null, robbed: false });
          if (PORT_SHIPS[i].pearls) { const [chance, lo, hi] = PORT_PEARL[sh.up] || PORT_PEARL[0]; sh.pearls = this.rand() < chance ? lo + Math.floor(this.rand() * (hi - lo + 1)) : 0; }
          n++;
        }
        if (!n) return { error: "ما فيه سفينة جاهزة بالميناء" };
        return done({ sent: n });
      }
      case "recall": case "recallAll": {
        const list = kind === "recallAll" ? Object.keys(port.ships).map(Number) : [id];
        let got = {}, lost = 0, pearls = 0, n = 0;
        for (const i of list) {
          const sh = port.ships[i];
          if (!sh || sh.state !== "sea") { if (kind === "recall") return { error: "السفينة مو بالبحر" }; continue; }
          if (this.db.list("raid", { k2: String(me.plot), limit: 100 }).some((r) => r.status === "on" && r.i === i)) { if (kind === "recall") return { error: "فيه أحد يسرقها الحين: اكشفه أول" }; continue; }
          const sea = portAtSea(i, sh, now);
          for (const [f, c] of Object.entries(sea.load)) {
            const room = Math.max(0, PORT_LEVELS[port.lvl].wh - portSum(port.wh)), put = Math.min(room, c);
            port.wh[f] = (port.wh[f] || 0) + put; got[f] = (got[f] || 0) + put; lost += c - put;
          }
          if (sea.full && sh.pearls) { a.pearl = (a.pearl || 0) + sh.pearls; pearls += sh.pearls; }
          Object.assign(sh, { state: "dock" }); delete sh.at; delete sh.roll; delete sh.lost; delete sh.pearls; delete sh.robbed;
          n++;
        }
        if (!n) return { error: "ما فيه سفينة بالبحر" };
        if (pearls) this.note(me.plot, "port", `⚪ سفينة الصيد العملاقة لقت ${portNf(pearls)} لولو!`);
        return done({ got, lost, pearls });
      }
      case "build": {
        if (!d) return { error: "سفينة غير معروفة" };
        if (s) return { error: `عندك ${d.name}` };
        if (era < d.era) return { error: `«${d.name}» تنفتح في مرحلة أعلى` };
        if (Object.keys(port.ships).length >= PORT_LEVELS[port.lvl].ships) return { error: port.lvl < PORT_LEVELS.length - 1 && PORT_LEVELS[port.lvl + 1].ships > PORT_LEVELS[port.lvl].ships ? "الميناء ما يتسع لسفينة ثانية: طوّره أول" : `الحد ${PORT_LEVELS[PORT_LEVELS.length - 1].ships} سفن: فكّ وحدة قبل` };
        if (Object.values(port.ships).some((x) => x.state === "yard")) return { error: "حوض السفن مشغول بسفينة ثانية" };
        if (!haveFish(d.fish)) return { error: `تحتاج ${portFishText(d.fish)}` };
        if (this.available(info, a) < d.money) return { error: `«${d.name}» بـ${portNf(d.money)} ريال` };
        payFish(d.fish);
        const ch = d.money ? this.charge(me.plot, a, d.money, `بناء ${d.name}`) : null;
        port.ships[id] = { up: 0, state: "yard", end: now + portBuildMs(id) };
        return done({ charge: ch });
      }
      case "scrap": { // the owner (7 Dec 2026): three ships at most, so he swaps one for a bigger one; nothing comes back
        if (!s) return { error: "ما عندك هالسفينة" };
        if (s.state !== "dock") return { error: "تنفك وهي راسية بالميناء" };
        if (Object.keys(port.ships).length <= 1) return { error: "لازم تبقى عندك سفينة وحدة على الأقل" };
        delete port.ships[id];
        return done();
      }
      case "upgrade": {
        if (!s) return { error: "ما عندك هالسفينة" };
        if (s.up >= 3) return { error: "السفينة مطوّرة لآخر شي" };
        if (s.state !== "dock") return { error: "طوّرها وهي راسية بالميناء" };
        const cost = d.upg[s.up];
        if (!haveFish(cost)) return { error: `التطوير يحتاج ${portFishText(cost)}` };
        payFish(cost); s.up++;
        return done();
      }
      case "level": {
        const next = PORT_LEVELS[port.lvl + 1];
        if (!next) return { error: "الميناء بآخر مستوى" };
        if (!haveFish(next.cost)) return { error: `التطوير يحتاج ${portFishText(next.cost)}` };
        payFish(next.cost); port.lvl++;
        return done();
      }
      case "protect": {
        if (port.prot > now) return { error: "الحماية شغالة" };
        if (port.protAt && now < port.protAt + portProtectEvery()) return { error: "الحماية مرة كل يوم" };
        const price = portProtectPrice(era);
        if (this.available(info, a) < price) return { error: `الحماية بـ${portNf(price)} ريال` };
        const ch = this.charge(me.plot, a, price, "حماية الميناء ٨ ساعات");
        port.prot = now + portProtectMs(); port.protAt = now;
        return done({ charge: ch });
      }
      case "sell": { // to «سوق الجوف»: the port's fish go into the town's food store as «أسماك», to list for sale there
        const f = String(body.fish || ""), n = Math.floor(Number(body.n));
        if (!PORT_FISH_IDS.includes(f) || f === "whale") return { error: "هالسمك ما ينحط بالسوق" };
        if (!(n > 0)) return { error: "اكتب الكمية" };
        if ((port.wh[f] || 0) < n) return { error: "المخزن ما فيه هالكمية" };
        if (typeof this.importMarketFish !== "function") return { error: "سوق الجوف مسكّر الحين" };
        const r = this.importMarketFish(me.plot, n, `p${String(body.req || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32)}`, (q) => { if ((port.wh[f] || 0) < q) return false; port.wh[f] -= q; return true; });
        if (r.error) return r;
        return done({ fish: r.fish });
      }
    }
    return { error: "طلب غير معروف" };
  }
};
