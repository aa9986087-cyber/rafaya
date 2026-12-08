// «السرقة» between real towns' ports (the owner, 5–7 Dec 2026; docs/PORT_PLAN.md): a docked ship of yours robs another
// town's ship at sea for 3 minutes; its owner can catch it; caught by a bigger town, the thief owes it (one hour to pick:
// sink the thief's ship, twice the fish in 15 minutes, or forgive; unpaid: war or forgive). Decided here, never in the game.
import { PORT_CLOCK, PORT_ERA, PORT_FISH, PORT_LEVELS, PORT_SHIPS, PORT_RAID, portCap, portSum, portAtSea, portRaidMs, portRightMs, portCompMs, portSteal } from "./port.js";

const raidNf = (n) => String(Math.round(n).toLocaleString("en-US")).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const raidFish = (load) => Object.entries(load || {}).filter(([, n]) => n > 0).map(([k, n]) => `${raidNf(n)} ${PORT_FISH[k].name}`).join("، ") || "ولا سمكة";
const raidId = (v) => String(v ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);

export const portRaidMixin = {
  /** Fish into a warehouse, as far as it has room; returns what did not fit. */
  portStore(port, load) {
    let lost = 0;
    for (const [f, c] of Object.entries(load || {})) { const room = Math.max(0, PORT_LEVELS[port.lvl].wh - portSum(port.wh)), put = Math.min(room, c); port.wh[f] = (port.wh[f] || 0) + put; lost += c - put; }
    return lost;
  },
  /** Robberies whose 3 minutes are over: the fish go to the thief, the robbed ship comes home with the rest. */
  portSettleRaids(plot, now = this.now()) {
    for (const r of this.db.list("raid", { either: String(plot), limit: 200 })) {
      if (r.status !== "on" || now < r.end) continue;
      const ta = this.acct(r.from), tp = this.portOf(ta), va = this.acct(r.to), vp = this.portOf(va);
      const vs = vp.ships[r.i], ts = tp.ships[r.j];
      let took = {};
      if (vs?.state === "sea") {
        const sea = portAtSea(r.i, vs, now);
        took = Object.fromEntries(Object.entries(r.take).map(([f, n]) => [f, Math.min(n, sea.load[f] || 0)]));
        vs.lost = { ...(vs.lost || {}) }; for (const [f, n] of Object.entries(took)) vs.lost[f] = (vs.lost[f] || 0) + n;
        const left = portAtSea(r.i, vs, now); // the robbed ship comes home at once with what is left
        this.portStore(vp, left.load);
        if (left.full && vs.pearls) va.pearl = (va.pearl || 0) + vs.pearls;
        for (const k of ["at", "roll", "lost", "pearls", "robbed"]) delete vs[k];
        vs.state = "dock";
      }
      const lost = this.portStore(tp, took);
      if (ts?.state === "raid") ts.state = "dock";
      r.status = "done"; r.took = took;
      this.saveAcct(r.from, ta); this.saveAcct(r.to, va);
      this.db.put("raid", r.id, r, { k1: String(r.from), k2: String(r.to), at: r.start });
      this.note(r.from, "port", `🏴‍☠️ نجحت السرقة من «${r.toTown}»: ${raidFish(took)}${lost ? ` (ما وسعها المخزن: راح ${raidNf(lost)})` : ""}.`);
      this.note(r.to, "port", `🏴‍☠️ «${r.fromTown}» سرق من «${PORT_SHIPS[r.i].name}»: ${raidFish(took)}. رجعت سفينتك للميناء بالباقي.`);
    }
  },
  /** Another town's ships at sea, for a visitor who may rob them. */
  portSea(body, me) {
    const now = this.now();
    if (body.to == null) { // the towns whose ports one may visit (the world names them: js/preview.js, later the live server)
      const me_ = this.townInfo(me.plot), myEra = me_ ? me_.snap.era || me_.era || 0 : 0;
      return { now, towns: (this.world.portTowns?.() || []).filter((p) => p !== me.plot).map((p) => {
        const t = this.townInfo(p), era = t ? t.snap.era || t.era || 0 : 0, port = this.db.get("acct", String(p))?.port;
        return t && era >= PORT_ERA && port && port.built !== false ? { plot: p, town: t.town, owner: t.owner, era, rel: era < myEra ? -1 : era > myEra ? 1 : 0, prot: port?.prot > now, sea: port ? Object.values(port.ships).filter((s) => s.state === "sea").length : 0 } : null;
      }).filter(Boolean) };
    }
    const to = Math.round(Number(body.to));
    if (!Number.isFinite(to) || to === me.plot) return { error: "اختر مدينة ثانية" };
    this.portSettleRaids(to, now);
    const a = this.db.get("acct", String(to)), port = a?.port;
    if (!port) return { ships: [], prot: 0 };
    const busy = new Set(this.db.list("raid", { k2: String(to), limit: 100 }).filter((r) => r.status === "on").map((r) => r.i));
    return {
      prot: port.prot > now ? port.prot : 0, now,
      ships: Object.entries(port.ships).filter(([, s]) => s.state === "sea").map(([i, s]) => { const sea = portAtSea(+i, s, now); return { i: +i, name: PORT_SHIPS[i].name, load: sea.load, full: sea.full, at: s.at, robbed: !!s.robbed || busy.has(+i) }; })
    };
  },
  /** Robberies to show a town: its own, the ones on it, what it may still pick, and what it owes. */
  portRaidView(plot, now = this.now()) {
    const mine = this.db.list("raid", { either: String(plot), limit: 100 }).filter((r) => r.status === "on" || (r.at || r.start) > now - 24 * 60 * 60000);
    const a = this.acct(plot), port = this.portOf(a);
    return {
      out: mine.filter((r) => r.from === plot && r.status === "on").map((r) => ({ id: r.id, to: r.to, toTown: r.toTown, i: r.i, j: r.j, end: r.end, take: r.take })),
      in: mine.filter((r) => r.to === plot && r.status === "on").map((r) => ({ id: r.id, from: r.from, fromTown: r.fromTown, i: r.i, j: r.j, end: r.end })),
      past: mine.filter((r) => r.status !== "on").sort((x, y) => y.start - x.start).slice(0, 12).map((r) => ({ id: r.id, from: r.from, to: r.to, fromTown: r.fromTown, toTown: r.toTown, i: r.i, j: r.j, status: r.status, took: r.took || {} })),
      rights: (port.rights || []).filter((x) => !x.done), debts: (port.debts || []).filter((x) => !x.done),
      revenge: (a.revenge || []).filter((x) => x.until > now) // «هجمة وحدة»: whom this town may strike once, without a war
    };
  },
  portRaid(body, me) {
    const now = this.now(), to = Math.round(Number(body.to)), i = Number(body.ship), j = Number(body.with);
    if (!Number.isFinite(to) || to === me.plot) return { error: "اختر مدينة ثانية" };
    const them = this.townInfo(to); if (!them) return { error: "ما لقيت المدينة" };
    this.portSettleRaids(to, now); this.portSettleRaids(me.plot, now);
    const ta = this.acct(me.plot), tp = this.portOf(ta), va = this.acct(to), vp = this.portOf(va), vs = vp.ships[i], ts = tp.ships[j];
    if (vp.prot > now) return { error: "مدينته عليها حماية: ما أحد يقدر يسرق سفنها" };
    if (!vs || vs.state !== "sea") return { error: "السفينة مو بالبحر" };
    if (vs.robbed) return { error: "هالسفينة انسرقت بهالرحلة" };
    if (!ts || ts.state !== "dock") return { error: "سفينتك لازم تكون راسية بالميناء" };
    if (ts.dmg) return { error: "سفينتك متضررة: صلّحها أول" };
    if (!vp.built) return { error: "ما عنده ميناء" };
    const take = portSteal(portAtSea(i, vs, now).load, portSum(portCap(j, ts.up)));
    if (!portSum(take)) return { error: "ما فيها شي يستاهل" };
    const mine = this.townInfo(me.plot), id = `raid${me.plot}-${raidId(body.req).slice(0, 40)}`; // the raider's own: another town's request can never overwrite it
    if (this.db.get("raid", id)) return { error: "هالطلب انرسل قبل" };
    const r = { id, from: me.plot, to, i, j, start: now, end: now + portRaidMs(), take, status: "on", fromTown: mine?.town || "", toTown: them.town, fromEra: mine ? mine.snap.era || mine.era || 0 : 0, toEra: them.snap.era || them.era || 0 };
    vs.robbed = true; ts.state = "raid";
    this.saveAcct(me.plot, ta); this.saveAcct(to, va);
    this.db.put("raid", id, r, { k1: String(me.plot), k2: String(to), at: now });
    this.note(to, "incoming", `🏴‍☠️ «${r.fromTown}» يسرق سفينتك «${PORT_SHIPS[i].name}» الحين! روح للميناء واضغط على سفينته واكشفه.`, { raid: id });
    return { ok: true, raid: { id, end: r.end, take } };
  },
  /** The robbed town catches the thief in time: nothing is taken, the thief's ship comes home empty; a reward by stage. */
  portCatch(body, me) {
    const now = this.now(), r = this.db.get("raid", raidId(body.raid));
    if (!r || r.to !== me.plot) return { error: "ما لقيت السرقة" };
    if (r.status !== "on" || now >= r.end) { this.portSettleRaids(me.plot, now); return { error: "فاتك: خلصت السرقة" }; }
    const ta = this.acct(r.from), tp = this.portOf(ta), va = this.acct(me.plot), vp = this.portOf(va);
    if (tp.ships[r.j]?.state === "raid") tp.ships[r.j].state = "dock";
    if (vp.ships[r.i]) vp.ships[r.i].robbed = true; // once per trip, caught or not
    r.status = "caught"; r.caughtAt = now;
    // the reward once a day per thief: two towns robbing each other on purpose never make riyals out of nothing
    va.catchPaid ||= {}; for (const [k, t] of Object.entries(va.catchPaid)) if (now - t >= 24 * 60 * PORT_CLOCK.min) delete va.catchPaid[k];
    const reward = va.catchPaid[r.from] ? 0 : PORT_RAID.reward[Math.max(PORT_ERA, Math.min(5, r.toEra))];
    if (reward) va.catchPaid[r.from] = now;
    const ch = reward ? this.charge(me.plot, va, -reward, `مكافأة كشف سارق «${r.fromTown}»`) : null;
    if (r.fromEra <= r.toEra) { vp.rights ||= []; vp.rights.push({ raid: r.id, thief: r.from, thiefTown: r.fromTown, j: r.j, ship: PORT_SHIPS[r.j].name, take: r.take, until: now + portRightMs() }); }
    this.saveAcct(r.from, ta); this.saveAcct(me.plot, va);
    this.db.put("raid", r.id, r, { k1: String(r.from), k2: String(r.to), at: r.start });
    this.note(r.from, "port", `🚨 «${r.toTown}» كشفك وأنت تسرق: رجعت «${PORT_SHIPS[r.j].name}» فاضية.${r.fromEra <= r.toEra ? ` و${r.fromEra < r.toEra ? "هو أكبر منك" : "هو بمرحلتك"}: له حق عليك ساعة.` : ""}`);
    return { ok: true, reward, charge: ch, right: r.fromEra <= r.toEra };
  },
  /** The bigger town picks, within its hour: sink the thief's ship, ask twice the fish, or forgive; unpaid: war or forgive. */
  portRight(body, me) {
    const now = this.now(), va = this.acct(me.plot), vp = this.portOf(va), x = (vp.rights || []).find((y) => y.raid === raidId(body.raid) && !y.done);
    if (!x) return { error: "ما لك حق هنا" };
    const how = String(body.how || ""), ta = this.acct(x.thief), tp = this.portOf(ta);
    if (x.unpaid) {
      if (how === "forgive") { x.done = "سامحته"; }
      else if (how === "war") {
        const r = this.relAct({ req: `pw${raidId(body.req)}`, other: x.thief, act: "war" }, me);
        if (r.error) return r;
        x.done = "أعلنت عليه الحرب";
      } else return { error: "اختر: حرب أو سماح" };
    } else {
      if (now > x.until) { x.done = "خلصت الساعة"; this.saveAcct(me.plot, va); return { error: "خلصت الساعة وما اخترت شي" }; }
      if (how === "sink") {
        if (tp.ships[x.j]) { delete tp.ships[x.j]; this.saveAcct(x.thief, ta); } // at sea too: it sinks with its load (the owner, 8 Dec 2026)
        x.done = "دمّرت سفينته";
        this.note(x.thief, "port", `💥 «${this.townInfo(me.plot)?.town || ""}» دمّر «${x.ship}» حقتك عقاب على السرقة: تبنيها من جديد من الحوض.`);
      } else if (how === "comp") {
        const amount = Object.fromEntries(Object.entries(x.take).map(([f, n]) => [f, n * 2]));
        tp.debts ||= []; tp.debts.push({ raid: x.raid, to: me.plot, toTown: this.townInfo(me.plot)?.town || "", amount, until: now + portCompMs() });
        x.asked = amount; x.compUntil = now + portCompMs();
        this.saveAcct(x.thief, ta);
        this.note(x.thief, "incoming", `⚖️ «${this.townInfo(me.plot)?.town || ""}» يطالبك بتعويض: ${raidFish(amount)} خلال ربع ساعة، وإلا يختار الحرب أو يسامحك.`);
      } else if (how === "attack") { // «هجمة وحدة» (the owner, 7 Dec 2026): into his town from «القيادة», one attack with what this town can launch at once; not a war
        va.revenge = [...(va.revenge || []).filter((y) => y.until > now && y.to !== x.thief), { to: x.thief, town: x.thiefTown, raid: x.raid, until: now + portRightMs() }];
        x.done = "اخترت هجمة وحدة";
        this.note(x.thief, "incoming", `⚔️ «${this.townInfo(me.plot)?.town || ""}» اختار يرد على سرقتك بهجمة وحدة على مدينتك (مو حرب).`);
      } else if (how === "forgive") x.done = "سامحته";
      else return { error: "اختر وش تبي" };
    }
    this.saveAcct(me.plot, va);
    return { ok: true, right: x };
  },
  /** The thief pays the fish it owes (from its warehouse), or refuses. */
  portPay(body, me) {
    const now = this.now(), ta = this.acct(me.plot), tp = this.portOf(ta), d = (tp.debts || []).find((y) => y.raid === raidId(body.raid) && !y.done);
    if (!d) return { error: "ما عليك تعويض" };
    const va = this.acct(d.to), vp = this.portOf(va), x = (vp.rights || []).find((y) => y.raid === d.raid);
    if (body.how === "pay" && now <= d.until) {
      if (!Object.entries(d.amount).every(([f, n]) => (tp.wh[f] || 0) >= n)) return { error: `ما عندك ${raidFish(d.amount)}` };
      for (const [f, n] of Object.entries(d.amount)) tp.wh[f] -= n;
      this.portStore(vp, d.amount);
      d.done = "دفعت"; if (x) x.done = "دفع التعويض";
      this.note(d.to, "port", `⚖️ «${this.townInfo(me.plot)?.town || ""}» دفع التعويض: ${raidFish(d.amount)}.`);
    } else { d.done = "رفضت"; if (x) x.unpaid = true; this.note(d.to, "incoming", `⚖️ «${this.townInfo(me.plot)?.town || ""}» ما دفع التعويض: اختر من الميناء، حرب أو سماح.`); }
    this.saveAcct(me.plot, ta); this.saveAcct(d.to, va);
    return { ok: true };
  },
  /** A debt not paid in its 15 minutes: the bigger town may now pick war or forgive. */
  portDebtsDue(plot, now = this.now()) {
    const a = this.acct(plot), port = this.portOf(a); let changed = false;
    for (const x of port.rights || []) if (!x.done && x.compUntil && now > x.compUntil && !x.unpaid) {
      const ta = this.acct(x.thief), d = (this.portOf(ta).debts || []).find((y) => y.raid === x.raid && !y.done);
      if (d) { d.done = "ما دفع"; this.saveAcct(x.thief, ta); }
      x.unpaid = true; changed = true;
    }
    if (changed) this.saveAcct(plot, a);
  }
};
