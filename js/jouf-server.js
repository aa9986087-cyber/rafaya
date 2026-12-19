// The state update on the server (docs/STATE_PLAN.md): «🪙 دينار الجوف», the medal cycle of three days, the
// alliance of two towns, the stage «دولة», the dinar mine, the permits of the sovereign buildings and the land of
// the state, the research, and «مجلس دول الجوف». Mixed into WarServer (js/warserver.js), so it runs on the live
// Durable Object and in the trial copy (js/preview.js) alike. Every number a player has here is the server's.
//
// Tables (same store as the war): ally (an alliance, by the pair), aoffer (an offer from → to), jmeta (one-off rows:
// the medal cycle, the council's chat and presidency), cprop (a council decision put to the vote).
import { B, ERAS, GREATER_CITY_STAGE, PLOTS, DEV_PLOT } from "./data.js";
import { MEDALS, relNow, conflictBlocker, eraGap, minutesText, capacity, milProfile, WEAPONS, weaponBlocker, kindSum, FORT_UP, weaponPrice, priceRange, dinarRange } from "./war.js";
import {
  JOUF, DINAR, allyFee, ALLY_MIN_ERA, ALLY_COLORS, ALLY_BADGES, cleanFlag, RULER_TITLES, SOV, sovCost, sovMax, MINE, RESEARCH,
  statePlotPrice, COUNCIL_DECISIONS, canVoteEra, allyIntcDay, FACTORY, factoryMakes, BOUNTY
} from "./jouf.js";

const jPair = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
const jNf = (n) => String(Math.round(n).toLocaleString("en-US")).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const jClean = (v, n) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const jDay = (now) => Math.floor(now / JOUF.dayMs);

export const JOUF_ACTIONS = new Set(["bounty", "ally", "jstate", "spend", "mine", "council", "councilview", "dinarlog", "fac", "market", "mbuy", "fortup"]);

export const joufMixin = {
  // ---------- the dinar ----------
  dinarOf(plot) { return this.acct(plot).dinar || 0; },
  /** Dinars in (n > 0) or out (n < 0) of a town's account, logged. Saves the account given or the town's own. */
  addDinar(plot, n, why, a = null, notify = true) {
    const own = !a; a ||= this.acct(plot);
    a.dinar = Math.max(0, (a.dinar || 0) + n);
    a.dlog = [...(a.dlog || []), { at: this.now(), n, why }].slice(-30);
    if (own) this.saveAcct(plot, a);
    if (notify && n > 0) this.note(plot, "dinar", `${DINAR.icon} وصلك ${jNf(n)} ${DINAR.name}: ${why}`);
    return a;
  },
  isState(plot) { return !!this.acct(plot).state; },
  /** A state plot paid for whose state plot before it is not the town's (the game used to take the dinars first and only then
   *  refuse «اشترِ … أول»; the owner, 7 Dec 2026, الصالحية): the dinars go back and the plot is unpaid again. Saves when it changes. */
  plotsHeal(plot, a) {
    const list = a.plots || [], keep = []; let back = 0;
    list.forEach((id, i) => { const need = PLOTS.find((x) => x.id === id)?.needs, np = need && PLOTS.find((x) => x.id === need);
      if (np?.state && !list.includes(need)) back += statePlotPrice(i).dinar; else keep.push(id); });
    if (keep.length === list.length) return false;
    a.plots = keep; this.addDinar(plot, back, "رجعت لك دنانير أرض ما انشرت (اللي قبلها مو لك)", a); this.saveAcct(plot, a);
    return true;
  },
  /** A town's row without reading its save (cheap: names and stages for lists). */
  townRow(plot) { return this.world.townLite?.(plot) ?? this.world.town(plot); },
  eraOf(plot) { return this.townRow(plot)?.era || 0; },
  townName(plot) { return this.townRow(plot)?.town || "مدينة"; },

  // ---------- the medal cycle (three real days) ----------
  cycleNow(now = this.now()) {
    let c = this.db.get("jmeta", "cycle");
    if (!c) {
      // the first cycle: the medals as they stand (all time) are its starting champions
      const champs = {};
      for (const [plot, list] of Object.entries(this.allTimeMedals())) for (const m of list) champs[m.id] = { plot: Number(plot), n: m.n };
      c = { id: 1, start: now, end: now + JOUF.cycleMs, champs, past: [] };
      this.db.put("jmeta", "cycle", c, { at: now });
    }
    return c;
  },
  /** The counts of this cycle (stat() adds to both the all-time counts and these). */
  cycStat(a, k, n) {
    const c = this.cycleNow();
    if (a.cyc?.id !== c.id) a.cyc = { id: c.id };
    a.cyc[k] = (a.cyc[k] || 0) + n;
  },
  raceOf(c) {
    const rows = this.db.list("acct", {}).filter((a) => a.plot != null && a.plot !== DEV_PLOT && a.cyc?.id === c.id); // the developer's town is in no record (the owner, 9 Dec 2026)
    const out = {};
    for (const m of MEDALS) out[m.id] = rows.filter((a) => (a.cyc[m.id] || 0) > 0).sort((p, q) => q.cyc[m.id] - p.cyc[m.id] || p.plot - q.plot).slice(0, 3).map((a) => ({ plot: a.plot, town: this.townName(a.plot), n: a.cyc[m.id] }));
    return out;
  },
  /** The cycle's end: one champion a medal (the top of its count, at least its minimum), 3 dinars each, a new race. */
  closeCycle(now) {
    const c = this.cycleNow(now);
    if (now < c.end) return false;
    const race = this.raceOf(c), champs = {}, lines = [];
    for (const m of MEDALS) {
      const top = race[m.id][0];
      if (!top || top.n < m.min) continue;
      champs[m.id] = { plot: top.plot, n: top.n };
      this.addDinar(top.plot, JOUF.medalDinar, `بطل وسام «${m.name}»`);
      lines.push(`${m.icon} ${m.name}: «${top.town}»`);
    }
    this.news("medals", lines.length ? `🏅 أبطال دورة الأوسمة: ${lines.join(" · ")}` : "🏅 انتهت دورة الأوسمة بدون أبطال: الدورة الجاية مفتوحة للكل", null);
    const next = { id: c.id + 1, start: now, end: now + JOUF.cycleMs, champs: Object.keys(champs).length ? champs : c.champs, past: [...(c.past || []), { id: c.id, end: c.end, champs }].slice(-6) };
    this.db.put("jmeta", "cycle", next, { at: now });
    this.medalCache = null;
    return true;
  },
  /** An awarded medal follows the town when it moves and cannot be inherited on a vacant plot. */
  updateMedalPlot(from, to = null) {
    const c = this.db.get("jmeta", "cycle");
    if (!c) return;
    const refs = [c, ...(c.past || [])];
    let changed = false;
    for (const cycle of refs) for (const [id, medal] of Object.entries(cycle.champs || {})) {
      if (medal.plot !== from) continue;
      if (to == null) delete cycle.champs[id];
      else medal.plot = to;
      changed = true;
    }
    if (changed) this.db.put("jmeta", "cycle", c, { at: this.now() });
    this.medalCache = null;
  },
  /** Every town's medals: the champions of the last cycle (the first cycle: as they stood). */
  cycleMedals() {
    const c = this.cycleNow(), map = {};
    for (const m of MEDALS) { const ch = c.champs?.[m.id]; if (ch) (map[ch.plot] ||= []).push({ id: m.id, icon: m.icon, name: m.name, text: m.text, n: ch.n }); }
    return map;
  },

  /** «سجل الأوسمة» (the owner, 3 Dec 2026): who holds each medal right now in this cycle, and the champions of the
   * last cycles. Town names only (the same as the bulletin's boards); hidden towns are left out. */
  medalBoard(hidden = new Set()) {
    const c = this.cycleNow(), race = this.raceOf(c), named = (ch) => (ch && !hidden.has(ch.plot) ? { plot: ch.plot, town: this.townName(ch.plot), n: ch.n } : null);
    const now = Object.fromEntries(MEDALS.map((m) => [m.id, (race[m.id] || []).filter((t) => !hidden.has(t.plot)).slice(0, 3)]));
    const past = (c.past || []).slice(-4).reverse().map((p) => ({ id: p.id, end: p.end, champs: Object.fromEntries(MEDALS.map((m) => [m.id, named(p.champs?.[m.id])]).filter(([, v]) => v)) }));
    return { id: c.id, start: c.start, end: c.end, now, past };
  },
  /** The last closed cycle's champions (each phone shows them once, when it sees a new one). */
  lastCycle() {
    const c = this.cycleNow(), p = (c.past || []).at(-1);
    if (!p) return null;
    return { id: p.id, champs: Object.fromEntries(Object.entries(p.champs || {}).map(([k, v]) => [k, { plot: v.plot, town: this.townName(v.plot), n: v.n }])) };
  },

  // ---------- after a war is judged ----------
  /** The winner of a war with real strikes gets 3 dinars (JOUF.winDinar) (not again from the same town within 3 days, and only above 15% harm); its helper 1. */
  joufWin(w, l, hl, now, war = null) {
    if (!(hl > 0)) return null;
    // «فوق ١٥٪» (the owner, 11 Dec 2026): a war declared since the rule (jmeta «dinar15», set when the server took it) gives
    // dinars only when the beaten town's harm is above 15%; an older war keeps the rule it began under
    const rule = this.db.get("jmeta", "dinar15")?.at ?? 0, declared = war?.warStart ? war.warStart - this.cfg.T.warning : now;
    if (declared >= rule && !(hl > JOUF.winMinHurt)) return { low: true };
    const wa = this.acct(w);
    wa.dwin ||= {};
    let out;
    if ((wa.dwin[l] || 0) + JOUF.winAgainMs <= now) {
      wa.dwin[l] = now;
      this.addDinar(w, JOUF.winDinar, `النصر على «${this.townName(l)}»`, wa);
      out = { dinar: JOUF.winDinar };
    } else out = { wait: wa.dwin[l] + JOUF.winAgainMs - now }; // the winner is told why no dinar came (the owner, 9 Dec 2026)
    this.saveAcct(w, wa);
    // an ally who came to help against the same enemy (an alliance may have three towns)
    for (const helper of this.allyOf(w)?.others || []) {
      const hr = this.db.get("rel", jPair(helper, l));
      const sameWar = hr?.fazaa && (!war?.warStart || (hr.fazaa.at >= war.warStart - 1000 && hr.fazaa.at <= (war.warEnd || now))); // a fazaa of this war, not an old one
      if (hr?.fazaa?.by === helper && hr.fazaa.for === w && sameWar) this.addDinar(helper, JOUF.fazaaDinar, `فزعتك لحليفك «${this.townName(w)}» انتصرت`);
    }
    return out;
  },

  // ---------- the alliance (up to JOUF.allyMax towns, the owner 29 Nov 2026) ----------
  /** Alliances made before there could be three (rows by the pair «a:b»): moved once to the new rows. */
  allyMigrate() {
    if (this.allyMig || this.db.get("jmeta", "ally_v2")) { this.allyMig = true; return; }
    for (const r of this.db.list("ally", {})) {
      if (r.members || r.a == null) continue;
      this.db.del("ally", jPair(r.a, r.b));
      this.allyCreate([r.a, r.b], r.name, r.color, r.badge, r.since, r.chat || []);
    }
    this.db.put("jmeta", "ally_v2", { at: this.now() }, { at: this.now() });
    this.allyMig = true;
  },
  /** The alliance of a town: { id, members, name, color, badge, since, chat, others: the other members, other: the first }. */
  allyOf(plot) {
    this.allyMigrate();
    const m = this.db.get("allym", String(plot)), r = m && this.db.get("ally", m.aid);
    if (!r) return null;
    const others = r.members.filter((p) => p !== Number(plot));
    return { ...r, others, other: others[0] };
  },
  allyCreate(members, name, color, badge, since = this.now(), chat = []) {
    const id = `al${members.join("_")}_${since.toString(36)}`;
    const row = { id, members: members.map(Number), name, color, badge, since, chat };
    this.allySave(row);
    for (const p of row.members) this.db.put("allym", String(p), { plot: p, aid: id }, { k1: String(p), at: since });
    return row;
  },
  allySave(row) { this.db.put("ally", row.id, row, { at: row.since }); },
  /** «أقوى تحالف»: the alliance's own war record, from the day it formed (what its towns did before does not count). */
  allyStatAdd(plot, k, n) {
    if (!["wins", "hits", "intc"].includes(k)) return;
    const m = this.db.get("allym", String(plot)), r = m && this.db.get("ally", m.aid);
    if (!r?.members) return;
    r.wstat ||= { wins: 0, hits: 0, intc: 0 };
    r.wstat[k] = Math.max(0, (r.wstat[k] || 0) + n);
    if (k === "wins" && n > 0) r.wstat.winAt = this.now(); // a tie goes to the one that got there first
    this.allySave(r);
  },
  /** The bulletin's «أقوى تحالف» board (the owner, 30 Nov 2026): by victories alone, only alliances that have won. */
  allyBoard(hidden = new Set()) {
    if (JOUF.allyOff) return [];
    return this.db.list("ally", {}).filter((r) => r.members && r.wstat?.wins > 0).map((r) => ({
      name: r.name, color: r.color, badge: r.badge, towns: r.members.filter((p) => !hidden.has(p)).map((p) => ({ plot: p, town: this.townName(p) })),
      wins: r.wstat.wins, hits: r.wstat.hits || 0, intc: r.wstat.intc || 0, winAt: r.wstat.winAt || 0
    })).filter((a) => a.towns.length).sort((a, b) => b.wins - a.wins || a.winAt - b.winAt).slice(0, 3);
  },
  /**
   * Alliances off (the owner, 6 Dec 2026): no new alliance; an alliance whose towns are at war keeps its benefits until
   * their wars end, then it ends; every other one ends at once. Its towns are told why. Pending offers are dropped.
   * Run at the start and as the wars settle (at most once a minute).
   */
  allySweep(force = false) {
    if (!JOUF.allyOff) return 0;
    const now = this.now();
    if (!force && now - (this.allySweptAt || 0) < 60000) return 0;
    this.allySweptAt = now;
    let n = 0;
    for (const r of this.db.list("ally", {})) {
      const members = r.members || [r.a, r.b].filter((x) => x != null);
      if (members.some((p) => this.warsOf(p, now) > 0)) continue; // at war: kept until the wars end
      for (const p of members) {
        this.note(p, "allyEnd", `🤝 انتهى تحالف «${r.name || "تحالفك"}»: الإدارة أوقفت التحالفات باللعبة، لأنها غيّرت موازين القوى بين المدن.`, {}, false);
        this.db.del("allym", String(p));
      }
      this.db.del("ally", r.id || jPair(r.a, r.b)); n++;
    }
    for (const o of this.db.list("aoffer", {})) this.db.del("aoffer", `${o.from}>${o.to}`);
    return n;
  },
  allyAct(body, me) {
    if (JOUF.allyOff && ["offer", "accept", "reject", "cancel"].includes(String(body.act || ""))) return { error: "🤝 التحالفات موقوفة حالياً: غيّرت موازين القوى باللعبة" };
    const now = this.now(), act = String(body.act || ""), a = this.acct(me.plot), mine = this.townInfo(me.plot);
    if (!mine) return { error: "زامن مدينتك أول" };
    const myName = mine.town, cur = this.allyOf(me.plot);
    const fresh = (plot) => (this.acct(plot).allyCool?.until || 0) > now;
    const full = (al) => al && al.members.length >= JOUF.allyMax;
    if (act === "offer") {
      const to = Math.round(Number(body.to)), them = this.townInfo(to);
      if (!them || to === me.plot) return { error: "ما لقيت المدينة" };
      if ((mine.snap.era || 0) < ALLY_MIN_ERA && !a.state) return { error: `التحالف يفتح من «${ERAS[ALLY_MIN_ERA].name}»` };
      if ((them.snap.era || 0) < ALLY_MIN_ERA && !this.isState(to)) return { error: `«${them.town}» للحين ${ERAS[them.snap.era || 0].name}: التحالف من «${ERAS[ALLY_MIN_ERA].name}»` };
      if (cur?.members.includes(to)) return { error: "هي معك بالتحالف" };
      if (full(cur)) return { error: `تحالفكم كامل: ${jNf(JOUF.allyMax)} مدن بالكثير` };
      if (this.allyOf(to)) return { error: `«${them.town}» عندها تحالف` };
      if (fresh(me.plot)) return { error: `فكّيت تحالف قريب: تقدر بعد ${minutesText(a.allyCool.until - now)}` };
      if (fresh(to)) return { error: `«${them.town}» فكّت تحالف قريب` };
      for (const p of [me.plot, ...(cur?.others || [])]) {
        const r = relNow(this.rel(p, to), now, this.cfg);
        if (["hostile", "warning", "war"].includes(r.state)) return { error: p === me.plot ? "بينكم عداوة أو حرب: التحالف بعد ما تنتهي" : `«${them.town}» بينها وبين «${this.townName(p)}» حرب أو عداوة` };
      }
      let name, color, badge;
      if (cur) ({ name, color, badge } = cur); // an invitation into our alliance: its own name and colours
      else {
        name = jClean(body.allyName, 24); // (not «name»: that field is the player's own name, the request's signature)
        if (name.length < 2) return { error: "اكتب اسم التحالف" };
        if (this.world?.badText?.(name)) return { error: "الاسم هذا ما يصلح" };
        color = ALLY_COLORS.includes(body.color) ? body.color : ALLY_COLORS[0]; badge = ALLY_BADGES.includes(body.badge) ? body.badge : ALLY_BADGES[0];
      }
      for (const o of this.db.list("aoffer", { k1: String(me.plot) })) this.db.del("aoffer", `${o.from}>${o.to}`); // one offer out at a time
      this.db.put("aoffer", `${me.plot}>${to}`, { from: me.plot, to, name, color, badge, aid: cur?.id || null, at: now }, { k1: String(me.plot), k2: String(to), at: now });
      const fee = allyFee(them.snap.era, this.isState(to));
      this.note(to, "allyOffer", cur ? `🤝 «${myName}» تدعوك تنضم لتحالف «${name}» (${cur.members.map((p) => `«${this.townName(p)}»`).join(" و")}). لو قبلت تدفع رسوم مرحلتك ${jNf(fee.money)} ريال${fee.dinar ? ` و${jNf(fee.dinar)} ${DINAR.name}` : ""}.`
        : `🤝 «${myName}» تعرض عليك تحالف «${name}». لو قبلت تدفع رسوم مرحلتك ${jNf(fee.money)} ريال${fee.dinar ? ` و${jNf(fee.dinar)} ${DINAR.name}` : ""}.`, { from: me.plot });
      return { ok: true };
    }
    if (act === "cancel") { for (const o of this.db.list("aoffer", { k1: String(me.plot) })) this.db.del("aoffer", `${o.from}>${o.to}`); return { ok: true }; }
    if (act === "reject") {
      const from = Math.round(Number(body.from)), o = this.db.get("aoffer", `${from}>${me.plot}`);
      if (!o) return { error: "العرض انتهى" };
      this.db.del("aoffer", `${from}>${me.plot}`);
      this.note(from, "allyReject", `✋ «${myName}» رفضت ${o.aid ? "الانضمام للتحالف" : "التحالف"}.`, { from: me.plot });
      return { ok: true };
    }
    if (act === "accept") {
      const from = Math.round(Number(body.from)), o = this.db.get("aoffer", `${from}>${me.plot}`), them = this.townInfo(from);
      if (!o || !them) return { error: "العرض انتهى" };
      const theirs = this.allyOf(from);
      if (cur) { this.db.del("aoffer", `${from}>${me.plot}`); return { error: "عندك تحالف" }; }
      if (o.aid ? theirs?.id !== o.aid : !!theirs) { this.db.del("aoffer", `${from}>${me.plot}`); return { error: "تغيّر حالهم: العرض انتهى" }; }
      if (o.aid && full(theirs)) { this.db.del("aoffer", `${from}>${me.plot}`); return { error: "تحالفهم صار كامل" }; }
      for (const p of [from, ...(theirs?.others || [])]) if (["hostile", "warning", "war"].includes(relNow(this.rel(me.plot, p), now, this.cfg).state)) return { error: `بينك وبين «${this.townName(p)}» حرب أو عداوة` };
      const feeMe = allyFee(mine.snap.era, !!a.state);
      if (this.available(mine, a) < feeMe.money) return { error: `تحتاج ${jNf(feeMe.money)} ريال لرسوم التحالف` };
      if ((a.dinar || 0) < feeMe.dinar) return { error: `تحتاج ${jNf(feeMe.dinar)} ${DINAR.name}` };
      let fa = null, feeThem = null;
      if (!o.aid) { // a new alliance: both pay; joining one: the newcomer only
        fa = this.acct(from); feeThem = allyFee(them.snap.era, !!fa.state);
        if (this.available(them, fa) < feeThem.money || (fa.dinar || 0) < feeThem.dinar) return { error: `«${them.town}» ما عندها رسوم التحالف الحين` };
      }
      this.charge(me.plot, a, feeMe.money, `رسوم تحالف «${o.name}»`); if (feeMe.dinar) this.addDinar(me.plot, -feeMe.dinar, `رسوم تحالف «${o.name}»`, a);
      this.saveAcct(me.plot, a);
      if (fa) { this.charge(from, fa, feeThem.money, `رسوم تحالف «${o.name}»`); if (feeThem.dinar) this.addDinar(from, -feeThem.dinar, `رسوم تحالف «${o.name}»`, fa); this.saveAcct(from, fa); }
      for (const x of this.db.list("aoffer", { either: String(me.plot) })) this.db.del("aoffer", `${x.from}>${x.to}`);
      let row;
      if (o.aid) {
        row = { ...this.db.get("ally", o.aid) }; row.members = [...row.members, me.plot]; this.allySave(row);
        this.db.put("allym", String(me.plot), { plot: me.plot, aid: row.id }, { k1: String(me.plot), at: now });
        for (const p of row.members) if (p !== me.plot) this.note(p, "ally", `🤝 «${myName}» انضمت لتحالفكم «${row.name}»: صرتوا ${jNf(row.members.length)} مدن.`, { from: me.plot });
        this.note(me.plot, "ally", `🤝 انضميت لتحالف «${row.name}» مع ${row.members.filter((p) => p !== me.plot).map((p) => `«${this.townName(p)}»`).join(" و")}.`, { from: from }, false);
        this.news("ally", `🤝 «${myName}» انضمت لتحالف «${row.name}» مع ${row.members.filter((p) => p !== me.plot).map((p) => `«${this.townName(p)}»`).join(" و")}`, me.plot);
      } else {
        for (const x of this.db.list("aoffer", { either: String(from) })) this.db.del("aoffer", `${x.from}>${x.to}`);
        row = this.allyCreate([from, me.plot], o.name, o.color, o.badge, now);
        for (const [p, n] of [[me.plot, them.town], [from, myName]]) this.note(p, "ally", `🤝 تحالف «${o.name}» قام بينك وبين «${n}». تجارة مشتركة +١٠٪، رادار مشترك، فزعة، وشات خاص. وتقدرون تدعون مدينة ثالثة.`, { from: p === me.plot ? from : me.plot });
        this.news("ally", `🤝 تحالف جديد بالجوف: «${o.name}» بين «${them.town}» و«${myName}»`, from);
      }
      return { ok: true };
    }
    if (!cur) return { error: "ما عندك تحالف" };
    const pick = Math.round(Number(body.to)), other = cur.others.includes(pick) ? pick : cur.other; // which ally (an alliance of three has two)
    const them = this.townInfo(other), theirName = them?.town || "حليفك";
    if (act === "leave") {
      const row = this.db.get("ally", cur.id), left = row.members.filter((p) => p !== me.plot);
      this.db.del("allym", String(me.plot));
      if (left.length < 2) { this.db.del("ally", row.id); for (const p of left) this.db.del("allym", String(p)); }
      else this.allySave({ ...row, members: left });
      a.allyCool = { until: now + JOUF.allyCool, ex: left }; this.saveAcct(me.plot, a);
      for (const p of left) { const x = this.acct(p); x.allyCool = { until: now + JOUF.allyCool, ex: [me.plot] }; this.saveAcct(p, x); }
      for (const p of left) this.note(p, "allyEnd", `💔 «${myName}» طلعت من تحالف «${cur.name}»${left.length < 2 ? " وانفك التحالف" : ""}. ما فيه حرب بينكم ولا تحالف جديد معها ${minutesText(JOUF.allyCool)}.`, { from: me.plot });
      this.note(me.plot, "allyEnd", `💔 طلعت من تحالف «${cur.name}».`, { from: other }, false);
      this.news("allyEnd", left.length < 2 ? `💔 انفك تحالف «${cur.name}» بين «${myName}» و«${theirName}»` : `💔 «${myName}» طلعت من تحالف «${cur.name}»`, other);
      return { ok: true };
    }
    if (act === "say") {
      const text = jClean(body.text, 200);
      if (!text) return { error: "اكتب شي" };
      if (this.world?.badText?.(text)) return { error: "الكلام هذا ما يصلح" };
      const row = this.db.get("ally", cur.id);
      row.chat = [...(row.chat || []), { by: me.plot, at: now, text }].slice(-60);
      this.allySave(row);
      // the owner's watch (admin «💬 شات التحالفات»): every line kept, even after the alliance ends
      this.db.put("allylog", `${cur.id}:${now}:${me.plot}`, { ally: cur.id, name: cur.name, by: me.plot, at: now, text }, { k1: cur.id, at: now });
      for (const p of cur.others) this.note(p, "allySay", `💬 حليفك «${myName}»: ${text}`, { from: me.plot });
      return { ok: true };
    }
    if (act === "rebuild") {
      a.help ||= {};
      if (a.help.rebuild === jDay(now)) return { error: "ساعدته اليوم: بكرة مرة ثانية" };
      let n = 0;
      for (const r of this.db.list("dmg", { k1: String(other), limit: 10000 })) {
        const key = `${other}:${r.x}:${r.y}`;
        if (r.rep && now < r.rep.end) { r.rep.end = now + Math.round((r.rep.end - now) * (1 - JOUF.rebuildCut)); this.db.put("dmg", key, r, { k1: String(other), at: r.at }); n++; }
        else if (r.clr && now < r.clr.end) { r.clr.end = now + Math.round((r.clr.end - now) * (1 - JOUF.rebuildCut)); this.db.put("dmg", key, r, { k1: String(other), at: r.at }); n++; }
      }
      if (!n) return { error: `ما عند «${theirName}» إصلاح أو إزالة ركام شغالة الحين` };
      a.help.rebuild = jDay(now); this.saveAcct(me.plot, a);
      this.note(other, "allyHelp", `🔧 حليفك «${myName}» فزع لك بالإعمار: ${jNf(n)} ${n === 1 ? "شغلة" : "شغلات"} إصلاح وركام اختصرت ربع وقتها.`, { from: me.plot });
      return { ok: true, n };
    }
    if (act === "intc") {
      const n = Math.max(1, Math.min(50, Math.round(Number(body.n) || 0)));
      a.help ||= {};
      if (a.help.intcDay !== jDay(now)) { a.help.intcDay = jDay(now); a.help.intc = 0; }
      const left = allyIntcDay(this.sovLevel(me.plot, "foreignmin")) - a.help.intc;
      if (left <= 0) return { error: "وصلت حد الدعم اليوم" };
      if (n > left) return { error: `باقي لك اليوم ${jNf(left)} بس` };
      if (a.arsenal.intc < n) return { error: `ما عندك ${jNf(n)} صواريخ اعتراضية` };
      const ta = this.acct(other), room = capacity(them ? this.profileOf(them) : milProfile([])).intc - ta.arsenal.intc;
      if (room < n) return { error: room > 0 ? `مخزن حليفك يشيل ${jNf(room)} بس` : "مخزن حليفك مليان" };
      a.arsenal.intc -= n; a.help.intc += n; this.saveAcct(me.plot, a);
      ta.arsenal.intc += n; this.saveAcct(other, ta);
      this.note(other, "allyHelp", `🛡️ حليفك «${myName}» أرسل لك ${jNf(n)} صواريخ اعتراضية.`, { from: me.plot });
      return { ok: true };
    }
    if (act === "fazaa") return this.fazaa(Math.round(Number(body.enemy)), me, cur, now);
    return { error: "طلب غير معروف" };
  },
  /** Who declared the war between two towns (the one who attacked first), from its history, or null. */
  starterOf(r) {
    const h = [...(r?.hist || [])].reverse().find((x) => ["war", "refuse", "lapse"].includes(x.kind) && x.at >= (r.since || 0) - 1000);
    if (!h) return null;
    return h.kind === "war" ? h.by : r.tribute?.by ?? (h.by === r.a ? r.b : r.a);
  },
  /**
   * «افزع لحليفك»: the ally is at war with an enemy; I enter the war against it (stage rules apply). «حق الفزعة» (the
   * owner, 29 Nov 2026): an ally bigger than the attacker may strike it, if it attacked first, at half the damage.
   */
  fazaa(enemy, me, cur, now) {
    const ally = cur.others.find((o) => ["war", "warning"].includes(relNow(this.rel(o, enemy), now, this.cfg).state)) ?? cur.other; // the ally at war with it
    const er = this.rel(ally, enemy), v = relNow(er, now, this.cfg);
    if (!er || !["war", "warning"].includes(v.state)) return { error: "حليفك مو بحرب مع هالمدينة" };
    if (enemy === me.plot) return { error: "هذي مدينتك" };
    const mine = this.townInfo(me.plot), them = this.townInfo(enemy);
    if (!mine || !them) return { error: "ما لقيت المدينة" };
    const r0 = this.rel(me.plot, enemy), v0 = relNow(r0, now, this.cfg);
    if (["war", "warning"].includes(v0.state)) return { error: "أنت بحرب معها من قبل" };
    if (v0.state === "truce") return { error: `بينك وبين «${this.townName(enemy)}» هدنة` };
    if ((r0?.tributePeace || 0) > now) return { error: `بينك وبين «${this.townName(enemy)}» سلام الجزية` };
    if ((r0?.cool || 0) > now) return { error: `تصالحت مع «${this.townName(enemy)}» قريب: ما فيه حرب ${minutesText(r0.cool - now)}` };
    if (this.allyOf(enemy)?.members.includes(me.plot)) return { error: "هذا حليفك" };
    if (this.shieldUntil(them, now)) return { error: `«${them.town}» عليها درع حماية` };
    if (this.notOpen(now)) return { error: this.notOpen(now) };
    if (this.truceAll?.()) return { error: this.truceAll() };
    const block = conflictBlocker({ ...mine, era: mine.snap.era || mine.era, created: me.created || mine.created }, { ...them, era: them.snap.era || them.era }, now, this.cfg, null);
    const sBlock = this.stateBlock(me.plot, enemy);
    let half = false;
    // «حق الفزعة» lifts only the size rules (a smaller town, a state's matches), never a protection (a new player, an
    // absent owner, a village): those stop the fazaa like any war
    const gap = eraGap(mine.snap.era || mine.era, them.snap.era || them.era, this.cfg);
    if (block && block !== gap) return { error: block };
    if (block || sBlock) {
      // «حق الفزعة» (the owner, 29 Nov 2026): any ally BIGGER than the attacker (a state or not) may come in against the
      // town that attacked its ally first, at half the damage. A smaller helper never takes on a much bigger attacker.
      const starter = this.starterOf(er), mineE = mine.snap.era || mine.era || 0, themE = them.snap.era || them.era || 0;
      const bigger = this.isState(me.plot) ? !this.isState(enemy) : mineE > themE;
      if (!bigger || starter !== enemy || themE < this.cfg.minEra) return { error: block || sBlock };
      if (sBlock && !this.isState(me.plot)) return { error: sBlock };
      half = true; // حق الفزعة
    }
    if (this.warsOf(me.plot, now) >= this.cfg.maxWars) return { error: `عندك ${jNf(this.cfg.maxWars)} حروب: هذا الحد` };
    const r = { a: Math.min(me.plot, enemy), b: Math.max(me.plot, enemy), hist: [], lastThreat: {}, ...relNow(r0, now, this.cfg) };
    r.hist ||= [];
    r.state = "warning"; r.since = now; r.warStart = now + this.cfg.T.warning; r.warEnd = r.warStart + this.cfg.T.war; r.offer = null; r.tribute = null; r.rules = 2;
    r.fazaa = { by: me.plot, for: ally, half, at: now };
    r.hist.push({ at: now, by: me.plot, kind: "war", text: half ? "حق الفزعة" : "فزعة لحليفه" }); r.hist = r.hist.slice(-30);
    this.saveRel(me.plot, enemy, r);
    const an = this.townName(ally);
    this.note(enemy, "war", `⚔️ «${mine.town}» فزعت لحليفها «${an}» ودخلت الحرب عليك${half ? " (حق الفزعة: بنص الضرر)" : ""}!`, { from: me.plot });
    this.note(ally, "allyHelp", `⚔️ حليفك «${mine.town}» فزع لك ودخل الحرب على «${them.town}»!`, { from: me.plot });
    this.note(me.plot, "war", `⚔️ فزعت لحليفك «${an}» على «${them.town}»${half ? ": حق الفزعة، ضرباتك بنص الضرر" : ""}.`, { from: enemy }, false);
    this.news("war", `🛡️ «${mine.town}» تفزع لحليفها «${an}» وتدخل الحرب على «${them.town}»`, enemy);
    return { ok: true, half };
  },
  /** The radar of an ally (working) adds to my interception. */
  allyRadarBonus(plot) {
    const al = this.allyOf(plot);
    if (!al) return 0;
    return al.others.some((o) => { const info = this.townInfo(o); return info && this.profileOf(info).radars.some((r) => r.wd < 85); }) ? JOUF.radarBonus : 0; // any ally's radar
  },
  intelBonus(plot) { const l = this.sovLevel(plot, "intel"); return l ? SOV.intel.detect[l - 1] : 0; },
  /** Damage factor of a strike from → to: «حق الفزعة» halves it. */
  strikeFactor(from, to) { const r = this.db.get("rel", jPair(from, to)); return r?.fazaa?.half && r.fazaa.by === from && r.fazaa.at >= (r.warStart || 0) - 1000 ? JOUF.fazaaHalf : 1; },
  /** The ally hears of a strike on its ally. */
  tellAlly(op, res) {
    const al = this.allyOf(op.to);
    if (al && res.dmg > 0) for (const o of al.others) this.note(o, "allyHit", `🚨 حليفك «${op.toTown}» انضرب من «${op.fromTown}»! تقدر تفزع له من «🤝 التحالف».`, { ...(op.anon ? {} : { from: op.from }), op: op.id }); // a B-52: who sent it stays hidden from his allies too
  },
  /** War limits of the state update: allies, the cooling after an alliance, a state's matches, the council's truce. */
  joufWarBlock(me, other, act, now) {
    if (!["war", "tribute"].includes(act)) return "";
    const al = this.allyOf(me);
    if (al?.members.includes(other)) return "هذا حليفك";
    const cool = this.acct(me).allyCool;
    if ([].concat(cool?.ex ?? []).includes(other) && cool.until > now) return `كنتم حلفاء: ما فيه حرب ${minutesText(cool.until - now)}`;
    const sb = this.stateBlock(me, other);
    if (sb) return sb;
    if (this.councilOn("truce", now)) return "🕊️ هدنة الجوف العامة: ما فيه إعلان حروب جديدة الحين";
    return "";
  },
  /** A state fights only states and الحاضرة الكبرى (both ways). */
  stateBlock(me, other) {
    const sa = this.isState(me), sb = this.isState(other);
    if (!sa && !sb) return "";
    if (sa && sb) return "";
    if (sa && this.eraOf(other) >= GREATER_CITY_STAGE) return "";
    if (sb && this.eraOf(me) >= GREATER_CITY_STAGE) return "";
    return sa ? "الدولة تحارب الدول والحاضرة الكبرى بس" : "هذي دولة: تحاربها الدول والحاضرة الكبرى بس";
  },

  // ---------- the state ----------
  sovLevel(plot, id) {
    // the town's sovereign buildings, read once per sync of the town (its save is big)
    this.sovCache ||= new Map();
    const row = this.townRow(plot), key = `${row?.updated || 0}`;
    let c = this.sovCache.get(plot);
    if (!c || c.key !== key) {
      const info = this.townInfo(plot);
      c = { key, list: (info?.snap.list || []).filter((x) => SOV[x.id] && !(x.build > 0)) };
      this.sovCache.set(plot, c);
      if (this.sovCache.size > 500) this.sovCache.clear();
    }
    const b = c.list.find((x) => x.id === id);
    if (!b) return 0;
    const d = this.damage(plot).get(`${b.x}:${b.y}`);
    return d && (d.flat || d.wd >= 85) ? 0 : (b.lvl || 0) + 1;
  },
  stateAct(body, me) {
    const now = this.now(), a = this.acct(me.plot), info = this.townInfo(me.plot), act = String(body.act || "");
    if (!info) return { error: "زامن مدينتك أول" };
    const flag = cleanFlag(body.flag || {}), title = RULER_TITLES.includes(body.title) ? body.title : RULER_TITLES[0];
    const motto = jClean(body.motto, 60);
    if (motto && this.world?.badText?.(motto)) return { error: "الشعار هذا ما يصلح" };
    if (act === "edit") {
      if (!a.state) return { error: "مدينتك مو دولة" };
      a.state = { ...a.state, flag, title, motto };
      this.saveAcct(me.plot, a);
      return { ok: true };
    }
    if (act !== "declare") return { error: "طلب غير معروف" };
    if (a.state) return { error: "مدينتك دولة من قبل" };
    if ((info.snap.era || 0) < GREATER_CITY_STAGE) return { error: `الدولة تحتاج مدينتك تصير «${ERAS[GREATER_CITY_STAGE].name}»` };
    const P = JOUF.statePrice;
    if (this.available(info, a) < P.money) return { error: `تحتاج ${jNf(P.money)} ريال` };
    if ((a.dinar || 0) < P.dinar) return { error: `تحتاج ${jNf(P.dinar)} ${DINAR.name} (عندك ${jNf(a.dinar || 0)})` };
    this.charge(me.plot, a, P.money, "إعلان الدولة");
    this.addDinar(me.plot, -P.dinar, "إعلان الدولة", a);
    a.state = { flag, title, motto, at: now };
    this.saveAcct(me.plot, a);
    this.note(me.plot, "state", `👑 أعلنت «${info.town}» دولة! ${title} «${info.town}» يرفع علمه فوق الجوف.`);
    this.news("state", `👑 إعلان رسمي: «${info.town}» صارت دولة بالجوف، وحاكمها ${title} ${info.owner}${motto ? ` · «${motto}»` : ""}`, me.plot);
    return { ok: true };
  },
  /** Dinars for a permit: a sovereign building (or its next level), a plot of the state's land, a research. */
  spend(body, me) {
    const a = this.acct(me.plot), info = this.townInfo(me.plot), kind = String(body.kind || "");
    if (!a.state) return { error: "هذا للدول بس" };
    if (kind === "build") {
      const id = String(body.id || ""), lvl = Math.max(0, Math.round(Number(body.lvl) || 0));
      if (!SOV[id] || lvl >= sovMax(id)) return { error: "طلب غير معروف" };
      a.perm ||= {};
      if ((a.perm[id] || 0) > lvl) return { ok: true, paid: 0 };
      if ((a.perm[id] || 0) < lvl) return { error: "طوّر المستوى اللي قبله أول" };
      const c = sovCost(id, lvl);
      if ((a.dinar || 0) < c.dinar) return { error: `تحتاج ${jNf(c.dinar)} ${DINAR.name} (عندك ${jNf(a.dinar || 0)})` };
      if (c.dinar) this.addDinar(me.plot, -c.dinar, `${lvl ? "تطوير" : "بناء"} ${SOV[id].levels[lvl]}`, a);
      a.perm[id] = lvl + 1;
      this.saveAcct(me.plot, a);
      return { ok: true, paid: c.dinar };
    }
    if (kind === "plot") {
      const id = String(body.id ?? ""), p = PLOTS.find((x) => x.id === id); // the ids are names like «n4a» (a number never matched one: no state could buy land)
      if (!p?.state) return { error: "هالأرض مو من أراضي الدولة" };
      a.plots ||= [];
      if (a.plots.includes(id)) return { ok: true, paid: 0 };
      const need = PLOTS.find((x) => x.id === p.needs);
      if (need?.state && !a.plots.includes(need.id)) return { error: `اشترِ «${need.name}» أول` };
      const price = statePlotPrice(a.plots.length);
      if ((a.dinar || 0) < price.dinar) return { error: `تحتاج ${jNf(price.dinar)} ${DINAR.name}` };
      this.addDinar(me.plot, -price.dinar, "أرض للدولة", a);
      a.plots.push(id);
      this.saveAcct(me.plot, a);
      return { ok: true, paid: price.dinar };
    }
    if (kind === "research") {
      const r = RESEARCH.find((x) => x.id === body.id);
      if (!r) return { error: "طلب غير معروف" };
      if (!this.sovLevel(me.plot, "research")) return { error: "ابنِ «مركز أبحاث الدولة» أول (وخله شغّال)" };
      a.research ||= {};
      if (a.research[r.id]) return { error: "خلصت هالبحث" };
      if (this.available(info, a) < r.money) return { error: `تحتاج ${jNf(r.money)} ريال` };
      if ((a.dinar || 0) < r.dinar) return { error: `تحتاج ${jNf(r.dinar)} ${DINAR.name}` };
      this.charge(me.plot, a, r.money, `بحث «${r.name}»`);
      this.addDinar(me.plot, -r.dinar, `بحث «${r.name}»`, a);
      a.research[r.id] = this.now();
      this.saveAcct(me.plot, a);
      this.note(me.plot, "research", `🔬 خلص بحث «${r.name}»: ${r.text}.`);
      return { ok: true };
    }
    return { error: "طلب غير معروف" };
  },
  /** The dinar mine: one dinar every so many hours while its store has room and it stands undamaged (server time). */
  mineTick(plot, a, now) {
    const info = this.townInfo(plot), b = a.state && info?.snap.list.find((x) => x.id === "dinarmine" && !(x.build > 0));
    a.mine ||= { at: now, store: 0, prog: 0 };
    if (!b) { a.mine.at = now; a.mine.prog = 0; return null; }
    const lvl = Math.min(MINE.length - 1, b.lvl || 0), m = MINE[lvl], per = m.hours * JOUF.hourMs * (a.research?.mining ? 0.9 : 1);
    const d = this.damage(plot).get(`${b.x}:${b.y}`), hurt = !!d && (d.flat || d.wd > 0);
    if (hurt || a.mine.store >= m.store) { a.mine.at = now; if (a.mine.store >= m.store) a.mine.prog = 0; }
    else {
      a.mine.prog = (a.mine.prog || 0) + Math.max(0, now - (a.mine.at || now)); a.mine.at = now;
      while (a.mine.prog >= per && a.mine.store < m.store) { a.mine.store++; a.mine.prog -= per; }
      if (a.mine.store >= m.store) a.mine.prog = 0;
    }
    return { lvl, name: m.name, store: a.mine.store, cap: m.store, per, next: hurt || a.mine.store >= m.store ? 0 : per - a.mine.prog, hurt, full: a.mine.store >= m.store };
  },
  mineAct(body, me) {
    const now = this.now(), a = this.acct(me.plot), v = this.mineTick(me.plot, a, now);
    if (!v) { this.saveAcct(me.plot, a); return { error: "ما عندك منجم دينار" }; }
    if (!a.mine.store) { this.saveAcct(me.plot, a); return { error: "المخزن فاضي للحين" }; }
    const n = a.mine.store; a.mine.store = 0; a.mine.at = now;
    this.addDinar(me.plot, n, "من منجم الدينار", a, false);
    this.saveAcct(me.plot, a);
    return { ok: true, n };
  },
  // ---------- «مصنع صواريخ الدولة» and its market (the owner, 3 Dec 2026) ----------
  /** The factory of a state (the owner, 4 Dec 2026): it unlocks the state missiles in the arms shop at their shop price
   * (money and dinars, ready at once: nothing is made over time), and holds a sale store the ruler fills the same way
   * and sells from at a price of its own, within limits. Only what the ruler put in this store is ever for sale: what
   * anyone holds in an arsenal (bought here, from a market, or from the shop) never goes back on sale.
   * Returns its view, or null without a state or a finished factory. */
  facTick(plot, a) {
    const info = this.townInfo(plot), b = a.state && info?.snap.list.find((x) => x.id === "missilefac" && !(x.build > 0));
    a.fac ||= { store: {}, price: {}, sell: {} };
    const f = a.fac; f.store ||= {}; f.price ||= {}; f.dprice ||= {}; f.sell ||= {}; f.to ||= { mode: "all", plots: [] };
    if (!b) return null;
    const lvl = Math.min(FACTORY.makes.length - 1, b.lvl || 0), makes = factoryMakes(lvl), cap = FACTORY.store[lvl], era = info.snap.era || info.era || 0;
    const d = this.damage(plot).get(`${b.x}:${b.y}`), hurt = !!d && (d.flat || d.wd >= 85);
    const held = Object.values(f.store).reduce((n, k) => n + (k || 0), 0);
    const per = (fn) => Object.fromEntries(makes.map((w) => [w, fn(w)]));
    return { lvl, makes, store: { ...f.store }, held, cap, full: held >= cap, hurt,
      cost: per((w) => ({ money: weaponPrice(w, era), dinar: WEAPONS[w].dinar || 0 })),
      price: per((w) => this.facPrice(f, w)), dprice: per((w) => this.facDinar(f, w)), sell: per((w) => !!f.sell[w] && !WEAPONS[w].noSell),
      range: per((w) => priceRange(w)), drange: per((w) => dinarRange(w)),
      to: { mode: f.to.mode, plots: f.to.plots.map((p) => ({ plot: p, town: this.townName(p) })) } };
  },
  facPrice(f, w) { const r = priceRange(w); return Math.max(r.min, Math.min(r.max, Math.round(f.price?.[w] || WEAPONS[w].price))); },
  facDinar(f, w) { const r = dinarRange(w); return Math.max(r.min, Math.min(r.max, Math.round(f.dprice?.[w] || WEAPONS[w].dinar || 1))); },
  /** Can this state buy weapon w from the shop (its factory unlocks it)? "" if so. */
  stateShopBlocker(plot, a, w) {
    if (!a.state) return "هذا الصاروخ للدول اللي عندها «مصنع صواريخ الدولة»: غيرها يشتريه من سوق الدول";
    const v = this.facTick(plot, a);
    if (!v) return "ابنِ «مصنع صواريخ الدولة» أول (من البناء ← الدولة)";
    return v.makes.includes(w) ? "" : "طوّر «مصنع صواريخ الدولة» عشان ينفتح هالصاروخ";
  },
  /** The ruler: the sale prices, what is for sale and to whom; fill the sale store; or take from it for itself. */
  facAct(body, me) {
    const a = this.acct(me.plot);
    if (!a.state) return { error: "هذا للدول بس" };
    const v = this.facTick(me.plot, a);
    if (!v) { this.saveAcct(me.plot, a); return { error: "ابنِ «مصنع صواريخ الدولة» أول" }; }
    const f = a.fac, sub = String(body.sub || "");
    if (sub === "set") {
      for (const w of v.makes) {
        if (body.price?.[w] != null) { const r = priceRange(w), p = Math.round(Number(body.price[w]) || 0); if (p < r.min || p > r.max) return { error: `سعر ${WEAPONS[w].name} لازم يكون بين ${jNf(r.min)} و${jNf(r.max)}` }; f.price[w] = p; }
        if (body.dprice?.[w] != null) { const r = dinarRange(w), p = Math.round(Number(body.dprice[w]) || 0); if (p < r.min || p > r.max) return { error: `دنانير ${WEAPONS[w].name} لازم تكون بين ${jNf(r.min)} و${jNf(r.max)}` }; f.dprice[w] = p; }
        if (body.sell?.[w] != null) f.sell[w] = !!body.sell[w] && !WEAPONS[w].noSell; // «النيزك» is never sold
      }
      if (body.to != null) { // who may buy (the owner, 4 Dec 2026): everyone, or only the towns the ruler picks
        const mode = body.to.mode === "pick" ? "pick" : "all", plots = [];
        for (const x of Array.isArray(body.to.plots) ? body.to.plots : []) {
          const p = Math.round(Number(x));
          if (!Number.isFinite(p) || p === me.plot || plots.includes(p)) continue;
          if (!this.townRow(p)) return { error: "هالمدينة مو موجودة" };
          plots.push(p);
        }
        if (plots.length > FACTORY.pickMax) return { error: `أكثر شي ${jNf(FACTORY.pickMax)} مدينة` };
        f.to = { mode, plots };
      }
      this.saveAcct(me.plot, a);
      return { ok: true, fac: this.facTick(me.plot, a) };
    }
    if (sub === "stock") { // into the sale store, at the shop price (money and dinars), ready at once
      const w = String(body.w || ""), n = Math.max(1, Math.min(30, Math.round(Number(body.n) || 1)));
      if (!v.makes.includes(w)) return { error: "المصنع ما يفتح هالصاروخ للحين: طوّره" };
      if (WEAPONS[w].noSell) return { error: "هالصاروخ للدولة بس: ما ينباع" };
      if (v.hurt) return { error: "المصنع متضرر: أصلحه أول" };
      if (v.held + n > v.cap) return { error: v.cap > v.held ? `مخزن البيع يكفي ${jNf(v.cap - v.held)} بس` : "مخزن البيع مليان: طوّر المصنع أو بع اللي فيه" };
      const info = this.townInfo(me.plot), cost = v.cost[w].money * n, dn = v.cost[w].dinar * n;
      if (this.available(info, a) < cost) return { error: "ما يكفي المال" };
      if ((a.dinar || 0) < dn) return { error: `تحتاج ${jNf(dn)} ${DINAR.name} (عندك ${jNf(a.dinar || 0)})` };
      this.charge(me.plot, a, cost, `${jNf(n)} ${WEAPONS[w].name} لمخزن البيع`);
      if (dn) this.addDinar(me.plot, -dn, `${jNf(n)} ${WEAPONS[w].name} لمخزن البيع`, a, false);
      f.store[w] = (f.store[w] || 0) + n;
      this.saveAcct(me.plot, a);
      return { ok: true, fac: this.facTick(me.plot, a), dinar: a.dinar || 0 };
    }
    if (sub === "take") { // from the sale store into the state's own arsenal (one way: an arsenal never goes back on sale)
      const w = String(body.w || ""), n = Math.max(1, Math.min(30, Math.round(Number(body.n) || 1)));
      if (!WEAPONS[w]?.state || (f.store[w] || 0) < n) { this.saveAcct(me.plot, a); return { error: "ما فيه بالمخزن هالعدد" }; }
      const info = this.townInfo(me.plot), why = this.armsRoom(info, a, w, n);
      if (why) { this.saveAcct(me.plot, a); return { error: why }; }
      f.store[w] -= n; a.arsenal[w] = (a.arsenal[w] || 0) + n;
      this.saveAcct(me.plot, a);
      return { ok: true, fac: this.facTick(me.plot, a), arsenal: a.arsenal };
    }
    this.saveAcct(me.plot, a);
    return { ok: true, fac: v };
  },
  /** Can this town hold n more of weapon w (its command centre up, the launchers it needs, room in its store)? "" if so. */
  armsRoom(info, a, w, n) {
    if (!info?.snap.list.length) return "زامن مدينتك أول (افتحها شوي)";
    const p = this.profileOf(info);
    if (!p.hq) return "ابنِ مركز القيادة العسكرية أول";
    if (p.hq.wd >= 85) return "مركز القيادة متعطل: أصلحه أول";
    const why = weaponBlocker(p, w); if (why) return why;
    const caps = capacity(p), room = caps.missiles - kindSum(a.arsenal, "missile");
    return room < n ? (room > 0 ? `المكان يكفي ${jNf(room)} بس` : "مخزن الصواريخ مليان: طوّر المنصات أو ابنِ مستودع ذخائر") : "";
  },
  /** Every state selling now: its flag, and each missile it sells with how many and the price (all of al-Jouf sees it). */
  market(me) {
    const now = this.now(), out = [];
    for (const row of this.db.list("acct", {})) {
      if (!row.state || row.plot == null || !row.fac) continue;
      const a = this.acct(row.plot), v = this.facTick(row.plot, a);
      if (!v) continue;
      const items = v.makes.filter((w) => v.sell[w] && !WEAPONS[w].noSell && (v.store[w] || 0) > 0).map((w) => ({ w, n: v.store[w], price: v.price[w], dinar: v.dprice[w] }));
      const only = a.fac.to?.mode === "pick", mine = row.plot === me.plot;
      if (only && !mine && !a.fac.to.plots.includes(me.plot)) continue; // a private sale: only the towns it picked see it
      if (items.length) out.push({ plot: row.plot, town: this.townName(row.plot), flag: a.state.flag, title: a.state.title, items, me: mine, only });
    }
    return { market: out.sort((x, y) => Math.min(...x.items.map((i) => i.price)) - Math.min(...y.items.map((i) => i.price))) };
  },
  /** Buy n of a state missile from a state: the buyer pays the state's price, the state is paid, the missiles move. */
  mbuy(body, me) {
    const now = this.now(), from = Math.round(Number(body.from)), w = String(body.w || ""), n = Math.max(1, Math.min(12, Math.round(Number(body.n) || 1)));
    if (!WEAPONS[w]?.state) return { error: "طلب غير معروف" };
    if (from === me.plot) return { error: "هذا مصنعك: خذ من مخزنه مباشرة" };
    const sa = this.acct(from);
    if (!sa.state) return { error: "هذي مو دولة" };
    const v = this.facTick(from, sa);
    if (!v || !v.sell[w] || WEAPONS[w].noSell) { this.saveAcct(from, sa); return { error: "الدولة ما تبيع هالصاروخ" }; }
    if (sa.fac.to?.mode === "pick" && !sa.fac.to.plots.includes(me.plot)) { this.saveAcct(from, sa); return { error: "هالدولة تبيع لمدن معينة بس" }; }
    if ((v.store[w] || 0) < n) { this.saveAcct(from, sa); return { error: v.store[w] ? `باقي عندهم ${jNf(v.store[w])} بس` : "خلص من مخزنهم" }; }
    const price = v.price[w], cost = price * n;
    if (body.price != null && Math.round(Number(body.price)) !== price) { this.saveAcct(from, sa); return { error: `تغيّر السعر: صار ${jNf(price)} للصاروخ`, price }; }
    const info = this.townInfo(me.plot), a = this.acct(me.plot), why = this.armsRoom(info, a, w, n);
    if (why) { this.saveAcct(from, sa); return { error: why }; }
    if (this.available(info, a) < cost) { this.saveAcct(from, sa); return { error: "ما يكفي المال" }; }
    const dn = v.dprice[w] * n; // each also costs dinars (one at least): they go to the state
    if ((a.dinar || 0) < dn) { this.saveAcct(from, sa); return { error: `تحتاج ${jNf(dn)} ${DINAR.name} (عندك ${jNf(a.dinar || 0)})` }; }
    sa.fac.store[w] -= n;
    const seller = this.townName(from), buyer = info.town;
    this.charge(from, sa, -cost, `بيع ${jNf(n)} ${WEAPONS[w].name} لـ«${buyer}»`);
    if (dn) this.addDinar(from, dn, `بيع ${jNf(n)} ${WEAPONS[w].name} لـ«${buyer}»`, sa, false);
    this.saveAcct(from, sa);
    a.arsenal[w] = (a.arsenal[w] || 0) + n;
    const c = this.charge(me.plot, a, cost, `شراء ${jNf(n)} ${WEAPONS[w].name} من «${seller}»`);
    if (dn) this.addDinar(me.plot, -dn, `شراء ${jNf(n)} ${WEAPONS[w].name} من «${seller}»`, a, false);
    this.saveAcct(me.plot, a);
    this.note(from, "sale", `🏭 «${buyer}» اشترت ${jNf(n)} ${WEAPONS[w].name} من مصنعك بـ${jNf(cost)} ريال${dn ? ` و${jNf(dn)} ${DINAR.name}` : ""}.`);
    return { ok: true, charge: c, arsenal: a.arsenal, dinar: a.dinar || 0 };
  },
  /** «منظومة الحصن»'s next upgrade against «الطوفان» then «النيزك»: money and dinars, a working fort needed. */
  fortUp(body, me) {
    const a = this.acct(me.plot), cur = a.fortUp || 0, up = FORT_UP[cur];
    if (!up) return { error: "منظومة الحصن مطوّرة لآخر تطوير" };
    if (body.lvl != null && Number(body.lvl) !== cur + 1) return { error: "طوّر اللي قبله أول" };
    const info = this.townInfo(me.plot);
    if (!info || !info.snap.list.some((b) => b.id === "fortdef" && !(b.build > 0))) return { error: "ابنِ «منظومة الحصن» أول" };
    if (this.available(info, a) < up.money) return { error: "ما يكفي المال" };
    if ((a.dinar || 0) < up.dinar) return { error: `تحتاج ${jNf(up.dinar)} ${DINAR.name} (عندك ${jNf(a.dinar || 0)})` };
    this.charge(me.plot, a, up.money, `تطوير منظومة الحصن: ${up.name}`);
    this.addDinar(me.plot, -up.dinar, `تطوير منظومة الحصن: ${up.name}`, a, false);
    a.fortUp = cur + 1;
    this.saveAcct(me.plot, a);
    return { ok: true, fortUp: a.fortUp, dinar: a.dinar };
  },
  /** Repairs of war damage cost less and go faster with «هندسة الطوارئ» and the council's «دعم الإعمار». */
  repairFactor(plot) {
    let f = 1;
    if (this.acct(plot).research?.emergency) f -= 0.2;
    if (this.councilOn("rebuild", this.now())) f -= 0.3;
    return Math.max(0.3, f);
  },

  // ---------- «مجلس دول الجوف» ----------
  councilEffects(now = this.now()) {
    const out = [];
    for (const p of this.db.list("cprop", {})) if (p.status === "passed" && p.effectEnd > now) out.push(p);
    return out;
  },
  councilOn(kind, now = this.now(), target = null) {
    return this.councilEffects(now).some((p) => p.kind === kind && (target == null || p.target === target));
  },
  canVote(plot) { const t = this.townRow(plot); return !!t && canVoteEra(t.era, this.isState(plot)); },
  presRow(now) {
    let p = this.db.get("jmeta", "pres");
    if (!p) { p = { id: 1, start: now, cands: [], votes: {}, president: null, termEnd: 0, veto: false, free: false, last: null }; this.db.put("jmeta", "pres", p, { at: now }); }
    return p;
  },
  /** Phases of the week: candidacy (a day), voting (a day), then the rest of the week. A new week starts after. */
  presPhase(p, now) { const t = now - p.start; return t < JOUF.runMs ? "run" : t < JOUF.runMs + JOUF.electMs ? "vote" : "term"; },
  settleCouncil(now) {
    // decisions whose vote ended
    for (const p of this.db.list("cprop", {})) {
      if (p.status !== "open" || now < p.end) continue;
      const yes = p.yes.length, no = p.no.length, D = COUNCIL_DECISIONS.find((d) => d.id === p.kind);
      const tn = p.target != null ? ` على «${this.townName(p.target)}»` : "";
      if (yes > no) {
        p.status = "passed"; p.effectEnd = p.end + D.ms;
        this.news("council", `🏛️ المجلس أقر «${D.icon} ${D.name}»${tn} (${jNf(yes)} موافق مقابل ${jNf(no)}): يبدأ الحين ويطول ${minutesText(D.ms)}`, p.by);
      } else { p.status = "failed"; this.news("council", `🏛️ المجلس رفض «${D.name}»${tn} (${jNf(yes)} موافق مقابل ${jNf(no)})`, p.by); }
      this.db.put("cprop", p.id, p, { at: p.at });
    }
    // the presidency
    const pr = this.presRow(now);
    if (this.presPhase(pr, now) === "term" && !pr.done) {
      const tally = {};
      for (const c of Object.values(pr.votes)) tally[c] = (tally[c] || 0) + 1;
      const win = pr.cands.map((c) => ({ c, n: tally[c] || 0 })).sort((x, y) => y.n - x.n || x.c - y.c)[0];
      pr.done = true;
      if (win) {
        pr.last = pr.president; pr.president = win.c; pr.termEnd = pr.start + JOUF.termMs + JOUF.runMs + JOUF.electMs; pr.veto = false; pr.free = false;
        this.note(win.c, "council", `👑 صرت رئيس مجلس دول الجوف لأسبوع: لك فيتو واحد وقرار مجاني واحد.`);
        this.news("council", `👑 «${this.townName(win.c)}» رئيس مجلس دول الجوف الجديد (${jNf(win.n)} صوت)`, win.c);
      } else if (pr.termEnd <= now) { pr.last = pr.president; pr.president = null; }
      this.db.put("jmeta", "pres", pr, { at: now });
    }
    if (now - pr.start >= JOUF.termMs) {
      const next = { id: pr.id + 1, start: now, cands: [], votes: {}, president: pr.president, termEnd: pr.termEnd, veto: pr.veto, free: pr.free, last: pr.last };
      this.db.put("jmeta", "pres", next, { at: now });
      this.news("council", "🗳️ فتح الترشح لرئاسة مجلس دول الجوف (٢٤ ساعة): الدول تقدر تترشح", null);
    }
  },
  councilAct(body, me) {
    const now = this.now(), act = String(body.act || ""), a = this.acct(me.plot), info = this.townInfo(me.plot);
    if (!info) return { error: "زامن مدينتك أول" };
    const pr = this.presRow(now), phase = this.presPhase(pr, now), isPres = pr.president === me.plot && pr.termEnd > now;
    if (act === "propose") {
      if (!a.state) return { error: "طرح القرارات للدول بس" };
      const D = COUNCIL_DECISIONS.find((d) => d.id === body.kind);
      if (!D) return { error: "اختر القرار" };
      let target = null;
      if (D.target) { target = Math.round(Number(body.target)); if (!this.isState(target)) return { error: "العقوبات على دولة بس" }; if (target === me.plot) return { error: "هذي دولتك" }; }
      if (this.db.list("cprop", { k1: String(me.plot) }).some((p) => p.status === "open")) return { error: "عندك قرار مطروح للتصويت: انتظر نهايته" };
      const free = isPres && !pr.free;
      if (!free && (a.dinar || 0) < JOUF.proposeFee) return { error: `طرح القرار بـ${jNf(JOUF.proposeFee)} ${DINAR.name}` };
      if (free) { pr.free = true; this.db.put("jmeta", "pres", pr, { at: now }); }
      else this.addDinar(me.plot, -JOUF.proposeFee, `طرح «${D.name}» بالمجلس`);
      const id = `${now.toString(36)}${me.plot}`;
      this.db.put("cprop", id, { id, by: me.plot, kind: D.id, target, at: now, end: now + JOUF.voteMs, yes: [me.plot], no: [], status: "open" }, { k1: String(me.plot), at: now });
      this.news("council", `🗳️ «${info.town}» طرحت بالمجلس «${D.icon} ${D.name}»${target != null ? ` على «${this.townName(target)}»` : ""}: التصويت ٢٤ ساعة`, me.plot);
      for (const x of this.db.list("acct", {})) if (x.plot != null && x.plot !== me.plot && this.canVote(x.plot)) this.note(x.plot, "council", `🏛️ تصويت جديد بمجلس دول الجوف: «${D.icon} ${D.name}»${target != null ? ` على «${this.townName(target)}»` : ""}. صوّت من «👑 السيادة ← 🏛️ المجلس».`);
      return { ok: true };
    }
    if (act === "vote") {
      if (!this.canVote(me.plot)) return { error: "التصويت للدول والمدن من «مدينة» وفوق" };
      const p = this.db.get("cprop", String(body.id || ""));
      if (!p || p.status !== "open" || now >= p.end) return { error: "التصويت انتهى" };
      if (p.yes.includes(me.plot) || p.no.includes(me.plot)) return { error: "صوّت من قبل" };
      (body.yes ? p.yes : p.no).push(me.plot);
      this.db.put("cprop", p.id, p, { k1: String(p.by), at: p.at });
      return { ok: true };
    }
    if (act === "veto") {
      if (!isPres) return { error: "الفيتو لرئيس المجلس بس" };
      if (pr.veto) return { error: "استخدمت الفيتو هالأسبوع" };
      const p = this.db.get("cprop", String(body.id || ""));
      if (!p || !(p.status === "open" || (p.status === "passed" && p.effectEnd > now))) return { error: "ما فيه قرار يتوقف" };
      p.status = "vetoed"; p.effectEnd = now;
      this.db.put("cprop", p.id, p, { k1: String(p.by), at: p.at });
      pr.veto = true; this.db.put("jmeta", "pres", pr, { at: now });
      const D = COUNCIL_DECISIONS.find((d) => d.id === p.kind);
      this.news("council", `✋ رئيس المجلس «${info.town}» استخدم الفيتو على «${D.name}»`, me.plot);
      return { ok: true };
    }
    if (act === "run") {
      if (!a.state) return { error: "الترشح للدول بس" };
      if (phase !== "run") return { error: "الترشح مقفل الحين" };
      if (pr.cands.includes(me.plot)) return { error: "مترشح من قبل" };
      if (pr.president === me.plot && pr.termEnd > now) return { error: "الرئيس الحالي يرتاح أسبوع قبل ما يترشح مرة ثانية" };
      if ((a.dinar || 0) < JOUF.runFee) return { error: `الترشح بـ${jNf(JOUF.runFee)} ${DINAR.name}` };
      this.addDinar(me.plot, -JOUF.runFee, "الترشح لرئاسة المجلس");
      pr.cands.push(me.plot); this.db.put("jmeta", "pres", pr, { at: now });
      this.news("council", `🗳️ «${info.town}» ترشحت لرئاسة مجلس دول الجوف`, me.plot);
      return { ok: true };
    }
    if (act === "elect") {
      if (phase !== "vote") return { error: "التصويت على الرئاسة مو مفتوح الحين" };
      if (!this.canVote(me.plot)) return { error: "التصويت للدول والمدن من «مدينة» وفوق" };
      const c = Math.round(Number(body.cand));
      if (!pr.cands.includes(c)) return { error: "اختر مترشح" };
      if (pr.votes[me.plot] != null) return { error: "صوّت من قبل" };
      pr.votes[me.plot] = c; this.db.put("jmeta", "pres", pr, { at: now });
      return { ok: true };
    }
    if (act === "say") {
      if (!this.canVote(me.plot)) return { error: "قاعة النقاش لكل من يحق له التصويت (مدينة وفوق)" };
      const text = jClean(body.text, 200);
      if (!text) return { error: "اكتب شي" };
      if (this.world?.badText?.(text)) return { error: "الكلام هذا ما يصلح" };
      const ch = this.db.get("jmeta", "cchat") || { lines: [] };
      const mine = ch.lines.filter((l) => l.by === me.plot && now - l.at < 60000).length;
      if (mine >= 4) return { error: "شوي شوي: انتظر دقيقة" };
      ch.lines = [...ch.lines, { by: me.plot, at: now, text }].slice(-80);
      this.db.put("jmeta", "cchat", ch, { at: now });
      return { ok: true };
    }
    return { error: "طلب غير معروف" };
  },
  /** The face of a town in the council: name, flag, title. */
  face(plot) { const a = this.acct(plot), t = this.townRow(plot); return { plot, town: t?.town || "مدينة", owner: t?.owner || "", flag: a.state?.flag || null, title: a.state?.title || "", era: t?.era || 0, state: !!a.state }; },
  councilView(me) {
    const now = this.now(), pr = this.presRow(now), phase = this.presPhase(pr, now);
    const props = this.db.list("cprop", {}).slice(0, 30).map((p) => ({ ...p, yes: p.yes.length, no: p.no.length, mine: p.yes.includes(me.plot) ? "yes" : p.no.includes(me.plot) ? "no" : "", by: this.face(p.by), target: p.target != null ? this.face(p.target) : null }));
    const tally = {};
    for (const c of Object.values(pr.votes)) tally[c] = (tally[c] || 0) + 1;
    const chat = (this.db.get("jmeta", "cchat")?.lines || []).slice(-60).map((l) => ({ ...l, who: this.face(l.by), pres: l.by === pr.president }));
    const states = this.db.list("acct", {}).filter((a) => a.state && a.plot != null).map((a) => this.face(a.plot));
    return {
      now, props, chat, states, canVote: this.canVote(me.plot), isState: this.isState(me.plot),
      pres: { phase, start: pr.start, runEnd: pr.start + JOUF.runMs, voteEnd: pr.start + JOUF.runMs + JOUF.electMs, weekEnd: pr.start + JOUF.termMs, president: pr.president != null && pr.termEnd > now ? this.face(pr.president) : null, termEnd: pr.termEnd, veto: pr.veto, free: pr.free,
        cands: pr.cands.map((c) => ({ ...this.face(c), n: phase === "vote" ? undefined : tally[c] || 0 })), voted: pr.votes[me.plot] ?? null, me: pr.president === me.plot && pr.termEnd > now, last: pr.last }
    };
  },

  // ---------- what a town sees ----------
  // ---------- «صيد الرؤوس»: secret bounties on a town's head ----------
  /** The live bounties (one row a wanted town; who put what stays on the server, never sent to anyone else). */
  bounties(now = this.now()) {
    return this.db.list("bounty", {}).filter((b) => b.pot > 0 && (b.until > now || b.wins || this.bountyAtWar(b.to, now)));
  },
  /** The board of «المطلوبين» for everyone: the town, the pot, how many want it, until when. Never who. */
  wantedBoard(hidden = new Set()) {
    const now = this.now();
    return this.bounties(now).filter((b) => !hidden.has(b.to)).sort((x, y) => y.pot - x.pot || x.at - y.at).slice(0, BOUNTY.board)
      .map((b) => ({ plot: b.to, town: this.townName(b.to), pot: b.pot, hunters: Object.keys(b.by).length, until: b.until, at: b.at, waiting: !!b.wins || b.until <= now }));
  },
  /** What one town sees: the bounty on its own head (no names) and the ones it put (its own stakes only). */
  bountyView(plot) {
    const now = this.now(), active = this.bounties(now), on = active.find((b) => b.to === plot);
    return {
      onMe: on ? { pot: on.pot, hunters: Object.keys(on.by).length, until: on.until, ransom: on.pot * BOUNTY.ransom,
        held: !!on.held, waiting: !!on.wins || on.until <= now, ransomOpen: !on.wins && on.until > now && !this.bountyAtWar(plot, now) } : null,
      mine: active.filter((b) => b.by[plot]).map((b) => ({ to: b.to, town: this.townName(b.to), n: b.by[plot], pot: b.pot, until: b.until })),
      min: BOUNTY.min, max: BOUNTY.max, ransomK: BOUNTY.ransom, ms: BOUNTY.ms
    };
  },
  /** Why a town can not be put on the board by me (null: it can). */
  bountyBlock(me, to) {
    const t = this.townRow(to);
    if (!t || to === me) return to === me ? "ما تقدر تحط مكافأة على راسك" : "ما لقيت المدينة";
    if ((t.era || 0) < 1) return "القرى محمية: ما ينحط عليها مكافأة";
    if (this.allyOf(me)?.members.includes(to)) return "هذا حليفك";
    return null;
  },
  bountyAct(body, me) {
    const now = this.now(), sub = body.sub;
    if (sub === "put") {
      const to = Math.round(Number(body.to)), n = Math.round(Number(body.n));
      const no = this.bountyBlock(me.plot, to); if (no) return { error: no };
      if (!(n >= BOUNTY.min && n <= BOUNTY.max)) return { error: `المكافأة من ${jNf(BOUNTY.min)} إلى ${jNf(BOUNTY.max)} ${DINAR.name}` };
      const a = this.acct(me.plot);
      if ((a.dinar || 0) < n) return { error: `دنانيرك ما تكفي (عندك ${jNf(a.dinar || 0)})` };
      let b = this.db.get("bounty", String(to));
      if (b?.wins) return { error: "هذا انهزم بحرب وراسه انصاد: المكافأة تنتظر تخلص حروبه" };
      if (b?.pot > 0 && b.until <= now && this.bountyAtWar(to, now)) return { error: "مدة المكافأة خلصت وهي تنتظر نهاية الحرب" };
      if (!(b?.pot > 0 && b.until > now)) b = { to, pot: 0, by: {}, at: now, until: now + BOUNTY.ms };
      const fresh = !b.pot;
      this.addDinar(me.plot, -n, `مكافأة سرية على راس «${this.townName(to)}»`, a); this.saveAcct(me.plot, a);
      b.by[me.plot] = (b.by[me.plot] || 0) + n; b.pot += n;
      this.db.put("bounty", String(to), b, { k1: String(to), at: b.at });
      const town = this.townName(to);
      this.note(to, "wanted", fresh
        ? `🎯 أحد حاقد عليك وحط على راسك ${jNf(b.pot)} ${DINAR.name}. من هو؟ سر… والجوف كله يشوفك الحين: اللي يهزمك بحرب يقبضها. اصمد، ولا ادفع فديتك.`
        : `🎯 المكافأة على راسك زادت وصارت ${jNf(b.pot)} ${DINAR.name}. ${Object.keys(b.by).length > 1 ? `فيه ${jNf(Object.keys(b.by).length)} حاقدين عليك الحين.` : "نفس الحاقد رجع وزاد."}`);
      this.news("wanted", fresh ? `🎯 مطلوب: على راس «${town}» ${jNf(b.pot)} ${DINAR.name}. اللي حطها؟ سر. اللي يهزمه بحرب يقبضها`
        : `🎯 المكافأة على راس «${town}» صارت ${jNf(b.pot)} ${DINAR.name}`, to);
      return { ok: true, pot: b.pot };
    }
    if (sub === "ransom") {
      const b = this.db.get("bounty", String(me.plot));
      if (!(b?.pot > 0)) return { error: "ما على راسك شي" };
      if (b.wins) return { error: "انهزمت بالحرب وانصاد راسك: المكافأة تنتظر تخلص حروبك وتروح لصاحب أكبر ضرر" };
      if (this.bountyAtWar(me.plot, now)) return { error: "وأنت بحرب ما تقدر تفتدي نفسك: اصمد لين تخلص الحرب" };
      if (b.until <= now) return { error: "انتهت مدة المكافأة" };
      const cost = b.pot * BOUNTY.ransom, a = this.acct(me.plot);
      if ((a.dinar || 0) < cost) return { error: `الفدية ${jNf(cost)} ${DINAR.name} (عندك ${jNf(a.dinar || 0)})` };
      this.addDinar(me.plot, -cost, "فدية: شلت المكافأة عن راسك", a); this.saveAcct(me.plot, a);
      const town = this.townName(me.plot);
      this.bountyEnd(b, (p, n) => this.addDinar(p, n, `«${town}» دفع فديته: رجعت لك مكافأتك`), "ransom");
      this.news("wanted", `💸 «${town}» دفع فديته ${jNf(cost)} ${DINAR.name} وشال المكافأة عن راسه`, me.plot);
      return { ok: true, cost };
    }
    return { error: "طلب غير معروف" };
  },
  /** Close a bounty: each stake to `pay(plot, n)` (or nobody), the row gone. */
  bountyEnd(b, pay = null, how = "gone", hunter = null) {
    try { // the owner's panel only: the last bounties, with who put them (never sent to players)
      const log = this.db.get("jmeta", "bountylog") || { list: [] };
      log.list.unshift({ to: b.to, town: this.townName(b.to), pot: b.pot, by: b.by, at: b.at, end: this.now(), how, hunter });
      log.list = log.list.slice(0, 60); this.db.put("jmeta", "bountylog", log);
    } catch { /* the log never stops the bounty */ }
    if (pay) for (const [p, n] of Object.entries(b.by)) { try { pay(Number(p), n); } catch { /* one stake never stops the rest */ } }
    this.db.del("bounty", String(b.to));
  },
  /** Is the town in a war (or its warning) right now? Its bounty waits for the war's end. */
  bountyAtWar(plot, now) { return this.db.list("rel", { either: String(plot) }).some((r) => ["war", "warning"].includes(relNow(r, now, this.cfg).state)); },
  /** A war was won against the wanted town (called from judge): the winner takes the whole pot. */
  /** The towns in a war with this one right now, or whose war with it ended and is not judged yet. */
  bountyFoes(plot, now) {
    return this.db.list("rel", { either: String(plot) }).filter((r) => ["war", "warning"].includes(relNow(r, now, this.cfg).state) || (r.warStart && r.warStart <= now && r.judged !== r.warStart))
      .map((r) => (r.a === plot ? r.b : r.a));
  },
  /** A war was won against the wanted town (called from judge, `op.dmg` the harm the winner did it). The head goes to
   *  the winner who harmed it the most (the owner, 4 Dec 2026), not the fastest: the first win closes the hunt to the
   *  wars running at that moment, and once they all end the biggest harm takes the pot (equal harm: shared). */
  bountyClaim(op, now) {
    const b = this.db.get("bounty", String(op.to));
    if (!(b?.pot > 0)) return null;
    const hunter = op.from;
    if (hunter === op.to || b.by[hunter] || this.allyOf(op.to)?.members.includes(hunter)) return null;
    if (b.wins && !b.wait?.includes(hunter)) return null; // the hunt closed before this war: too late for this head
    if (!b.wins) { b.wins = {}; b.wait = this.bountyFoes(op.to, now).filter((p) => p !== hunter); }
    b.wins[hunter] = Math.max(b.wins[hunter] || 0, Math.round((op.dmg || 0) * 1e6) / 1e6);
    b.wait = (b.wait || []).filter((p) => p !== hunter);
    this.db.put("bounty", String(op.to), b, { k1: String(op.to), at: b.at });
    if (b.wait.length) {
      const town = this.townName(op.to);
      this.note(hunter, "bounty", `🎯 هزمت «${town}» بالحرب! بس فيه حروب ثانية عليه للحين: لما تخلص، اللي ضرره أكبر ياخذ المكافأة ${jNf(b.pot)} ${DINAR.name}.`);
    }
    return this.bountyAward(b, now);
  },
  /** The hunt is over when none of the wars it waits for is still running: the biggest harm takes the pot. */
  bountyAward(b, now) {
    if (!b?.wins) return null;
    const waiting = b.wait || [];
    if (waiting.length && this.bountyFoes(b.to, now).some((p) => waiting.includes(p))) return null;
    const ws = Object.entries(b.wins).map(([p, d]) => [Number(p), d]);
    if (!ws.length) { delete b.wins; delete b.wait; this.db.put("bounty", String(b.to), b, { k1: String(b.to), at: b.at }); return null; }
    const top = Math.max(...ws.map(([, d]) => d)), best = ws.filter(([, d]) => top - d < 1e-6).map(([p]) => p);
    const pot = b.pot, town = this.townName(b.to), share = Math.floor(pot / best.length), names = best.map((p) => `«${this.townName(p)}»`).join(" و");
    this.bountyEnd(b, null, "claim", best[0]);
    best.forEach((p, k) => {
      const n = share + (k === 0 ? pot - share * best.length : 0);
      this.addDinar(p, n, `صدت راس «${town}»`, null, false);
      this.note(p, "bounty", best.length > 1 ? `💰 صدت راس «${town}» مع ${names}: ضرركم متساوي، فتقاسمتوا المكافأة. نصيبك ${jNf(n)} ${DINAR.name} فوق جائزة الحرب!` : `💰 صدت راس «${town}»: ضربك عليه كان الأكبر، وقبضت المكافأة كلها ${jNf(n)} ${DINAR.name} فوق جائزة الحرب!`);
    });
    for (const [p] of ws) if (!best.includes(p)) this.note(p, "bounty", `🎯 فزت على «${town}» بس غيرك ضرره كان أكبر: راحت المكافأة لـ${names}.`);
    this.note(b.to, "wanted", `💀 انصاد راسك: ${names} ${best.length > 1 ? "قبضوا" : "قبض"} ${jNf(pot)} ${DINAR.name} اللي كانت عليك.`);
    for (const p of Object.keys(b.by)) this.note(Number(p), "bounty", `🎯 انصاد «${town}» اللي حطيت على راسه: ${names} ${best.length > 1 ? "هزموه وتقاسموا" : "هزمه وقبض"} المكافأة. ومحد يدري إنك أنت.`);
    this.news("bounty", best.length > 1 ? `💀 ${names} هزموا «${town}» بنفس الضرر وتقاسموا المكافأة ${jNf(pot)} ${DINAR.name}` : `💀 ${names} صاد راس «${town}»: أكبر ضرر عليه بالحرب، وقبض ${jNf(pot)} ${DINAR.name} مكافأة فوق جائزة الحرب`, b.to);
    return pot;
  },
  /** Unclaimed past their time: every dinar back to who put it. */
  /** A war of a wanted town ended (judge) and it was struck but not beaten: it held, so the pot is its own when the time ends. */
  bountyHeld(r, winner, hurt) {
    for (const p of [r.a, r.b]) { // the town that fought a wanted town and did not win it (lost or a draw) never tries that head again
      const o = p === r.a ? r.b : r.a, b = this.db.get("bounty", String(p));
      if (b?.pot > 0 && winner !== o && !b.tried?.[o]) { b.tried = { ...(b.tried || {}), [o]: this.now() }; this.db.put("bounty", String(p), b, { k1: String(p), at: b.at }); }
    }
    for (const p of [r.a, r.b]) {
      if (winner != null && winner !== p) continue; // it lost: bountyClaim took the pot
      if (!((hurt?.[p] || 0) > 0)) continue; // never struck: a war in name only does not count
      const b = this.db.get("bounty", String(p));
      if (!(b?.pot > 0) || b.held || b.wins) continue; // beaten in another war: no holding
      b.held = this.now(); this.db.put("bounty", String(p), b, { k1: String(p), at: b.at });
      this.note(p, "wanted", `🛡️ صمدت بالحرب وما انهزمت! إذا خلصت مدة المكافأة وأنت ما انصدت، الـ${jNf(b.pot)} ${DINAR.name} اللي على راسك تصير لك.`);
    }
  },
  /** «صيد الرؤوس»: I fought this wanted town and did not win: no new war on it while this bounty stands. */
  bountyTried(me, other, now) {
    const b = this.db.get("bounty", String(other));
    if (!(b?.pot > 0) || !b.tried?.[me]) return null;
    return `جربت حظك مع «${this.townName(other)}» وما صدته… المكافأة هذي مو لك. تقدر تعلن عليه بعد ما تخلص المكافأة اللي على راسه`;
  },
  settleBounties(now) {
    for (const b of this.db.list("bounty", {})) {
      if (b.wins) { this.bountyAward(b, now); continue; } // it lost a war: the hunt ends with its wars, never by its time
      if (b.until > now || (b.pot > 0 && this.bountyAtWar(b.to, now))) continue; // a war of it still running: the bounty waits for its end
      const town = this.townName(b.to);
      if (b.pot > 0 && b.held) { // it held a war and was never beaten: the pot is its own, the haters lose it
        this.bountyEnd(b, (p) => this.note(p, "wanted", `💸 «${town}» صمد ونجا: المكافأة اللي حطيتها عليه راحت له`), "held");
        this.addDinar(b.to, b.pot, "صمدت ونجيت: المكافأة اللي على راسك صارت لك", null, false);
        this.note(b.to, "wanted", `🏆 صمدت ونجيت! المكافأة اللي على راسك صارت لك: ${jNf(b.pot)} ${DINAR.name}`);
        this.news("wanted", `🏆 «${town}» صمد بالحرب ونجا: قبض المكافأة اللي حطوها على راسه ${jNf(b.pot)} ${DINAR.name}… والحاقدين خسروها`, b.to);
      } else if (b.pot > 0) {
        this.bountyEnd(b, (p, n) => this.addDinar(p, n, `محد صاد «${town}»: رجعت لك مكافأتك`), "expired");
        this.note(b.to, "wanted", `😮‍💨 نجيت! خلصت المكافأة اللي على راسك وما أحد قدر يصيدك.`);
        this.news("wanted", `😮‍💨 «${town}» نجا: خلصت المكافأة اللي على راسه وما أحد صاده`, b.to);
      } else this.db.del("bounty", String(b.to));
    }
  },
  joufState(me, now) {
    const a = this.acct(me.plot), c = this.cycleNow(now), al = this.allyOf(me.plot);
    this.plotsHeal(me.plot, a);
    const mine = this.mineTick(me.plot, a, now);
    const fac = this.facTick(me.plot, a);
    // «قناة التلجرام» (the owner, 30 Nov 2026): 2 dinars once, a quarter of an hour after the link was opened
    if (a.tg?.at && !a.tg.paid && now >= a.tg.at + JOUF.tgWait) { a.tg.paid = now; this.addDinar(me.plot, JOUF.tgDinar, "شكراً لاشتراكك بقناة الرافعية بالتلجرام", a); }
    this.saveAcct(me.plot, a);
    const offers = { in: this.db.list("aoffer", { k2: String(me.plot) }).map((o) => ({ ...o, town: this.townName(o.from), fee: allyFee(this.eraOf(me.plot), !!a.state) })), out: this.db.list("aoffer", { k1: String(me.plot) }).map((o) => ({ ...o, town: this.townName(o.to) })) };
    let ally = null;
    if (al) {
      const wars = [], incoming = [];
      for (const o of al.others) {
        for (const r of this.db.list("rel", { either: String(o) })) {
          if (!["war", "warning"].includes(relNow(r, now, this.cfg).state)) continue;
          const enemy = r.a === o ? r.b : r.a;
          if (enemy === me.plot || al.members.includes(enemy)) continue;
          const mineRel = this.db.get("rel", jPair(me.plot, enemy));
          wars.push({ ally: o, allyTown: this.townName(o), enemy, town: this.townName(enemy), starter: this.starterOf(r), warEnd: r.warEnd, joined: ["war", "warning"].includes(relNow(mineRel, now, this.cfg).state) });
        }
        for (const op of this.db.list("op", { k2: String(o), limit: 20 })) if (op.status === "flying") incoming.push({ id: op.id, ally: o, allyTown: this.townName(o), from: op.fromTown, arriveAt: op.arriveAt, bname: op.bname });
      }
      const help = a.help || {};
      a.help = help;
      ally = { id: al.id, other: al.other, town: this.townName(al.other), owner: this.townRow(al.other)?.owner || "", name: al.name, color: al.color, badge: al.badge, since: al.since, chat: (al.chat || []).slice(-40), wars, incoming,
        members: al.members.map((p) => ({ plot: p, town: this.townName(p), owner: this.townRow(p)?.owner || "", me: p === me.plot })), others: al.others, max: JOUF.allyMax, full: al.members.length >= JOUF.allyMax,
        rebuildToday: help.rebuild === jDay(now), intcLeft: Math.max(0, allyIntcDay(this.sovLevel(me.plot, "foreignmin")) - (help.intcDay === jDay(now) ? help.intc || 0 : 0)), radar: this.allyRadarBonus(me.plot) > 0 };
    }
    const effects = this.councilEffects(now).map((p) => ({ kind: p.kind, target: p.target, end: p.effectEnd }));
    const pr = this.presRow(now);
    return {
      tg: { at: a.tg?.at || 0, paid: a.tg?.paid || 0, wait: JOUF.tgWait },
      dinar: a.dinar || 0, dlog: (a.dlog || []).slice(-15).reverse(),
      cycle: { id: c.id, end: c.end, race: this.raceOf(c), champs: Object.fromEntries(Object.entries(c.champs || {}).map(([k, v]) => [k, { ...v, town: this.townName(v.plot) }])), mine: a.cyc?.id === c.id ? a.cyc : {} },
      ally, offers, allyCool: a.allyCool?.until > now ? a.allyCool : null,
      state: a.state || null, perm: a.perm || {}, plots: a.plots || [], research: a.research || {}, mine, fac, fortUp: a.fortUp || 0,
      fm: this.sovLevel(me.plot, "foreignmin"),
      council: { effects, sanctioned: effects.some((e) => e.kind === "sanction" && e.target === me.plot), open: this.db.list("cprop", {}).filter((p) => p.status === "open" && !p.yes.includes(me.plot) && !p.no.includes(me.plot)).length, president: pr.president != null && pr.termEnd > now ? pr.president : null },
      canVote: this.canVote(me.plot), bounty: this.bountyView(me.plot),
      tags: this.mapTags() // every state's flag and alliance's badge (the chat shows them by the names)
    };
  },
  /** For the map of al-Jouf: each state's flag and title, each alliance's colour and badge. */
  mapTags() {
    const out = {};
    for (const a of this.db.list("acct", {})) if (a.state && a.plot != null) out[a.plot] = { flag: a.state.flag, title: a.state.title, motto: a.state.motto || "", town: this.townName(a.plot) };
    this.allyMigrate();
    for (const r of this.db.list("ally", {})) if (r.members) for (const p of r.members) out[p] = { ...(out[p] || {}), ally: { with: r.members.find((x) => x !== p), withAll: r.members.filter((x) => x !== p), name: r.name, color: r.color, badge: r.badge } };
    const pr = this.db.get("jmeta", "pres");
    if (pr?.president != null && pr.termEnd > this.now()) out[pr.president] = { ...(out[pr.president] || {}), pres: true };
    for (const b of this.bounties()) out[b.to] = { ...(out[b.to] || {}), wanted: b.pot };
    // the cup's titles («بطل الجوف S1»), newest first; the best one (champion over runner-up) shows by the name
    for (const r of this.db.list("cupprize", {}).filter((r) => r.tag).sort((a, b) => a.tier - b.tier || b.at - a.at)) {
      const o = (out[r.plot] = out[r.plot] || {});
      (o.cup = o.cup || []).push({ t: r.tag, tier: r.tier });
    }
    return out;
  },
  joufSettle(now) {
    try { this.closeCycle(now); } catch (e) { /* the next request settles it */ }
    try { this.settleCouncil(now); } catch (e) { /* the next request settles it */ }
    try { this.settleBounties(now); } catch (e) { /* the next request settles it */ }
  },
  /** The owner's panel: every state (flag, title, dinars), every alliance, the council and who holds the most dinars. */
  /** The owner only: every alliance's chat, the live ones and the ended ones, newest talk first. */
  adminAllyChat() {
    const face = (p) => ({ plot: p, town: this.townName(p), owner: this.townRow(p)?.owner || "" });
    const groups = new Map();
    for (const r of this.db.list("ally", {}).filter((r) => r.members)) {
      groups.set(r.id, { id: r.id, name: r.name, color: r.color, badge: r.badge, since: r.since, live: true, members: r.members.map(face), lines: (r.chat || []).map((l) => ({ ...l })) });
    }
    for (const l of this.db.list("allylog", {})) {
      let g = groups.get(l.ally);
      if (!g) groups.set(l.ally, (g = { id: l.ally, name: l.name, live: false, members: [], lines: [] }));
      if (!g.lines.some((x) => x.at === l.at && x.by === l.by)) g.lines.push({ by: l.by, at: l.at, text: l.text });
    }
    const out = [...groups.values()].map((g) => {
      g.lines.sort((a, b) => a.at - b.at);
      if (!g.live) g.members = [...new Set(g.lines.map((l) => l.by))].map(face);
      g.lines = g.lines.map((l) => ({ ...l, ...face(l.by) }));
      g.last = g.lines.at(-1)?.at || g.since || 0;
      return g;
    });
    return { allies: out.sort((a, b) => b.last - a.last) };
  },
  adminView() {
    const now = this.now(), accts = this.db.list("acct", {}).filter((a) => a.plot != null);
    const states = accts.filter((a) => a.state).map((a) => ({ plot: a.plot, town: this.townName(a.plot), owner: this.townRow(a.plot)?.owner || "", flag: a.state.flag, title: a.state.title, motto: a.state.motto || "", at: a.state.at, dinar: a.dinar || 0 }));
    this.allyMigrate();
    const allies = this.db.list("ally", {}).filter((r) => r.members).map((r) => ({ members: r.members, towns: r.members.map((p) => this.townName(p)), townA: this.townName(r.members[0]), townB: r.members.slice(1).map((p) => this.townName(p)).join(" + "), name: r.name, color: r.color, badge: r.badge, since: r.since, chat: (r.chat || []).length }));
    const props = this.db.list("cprop", {}).slice(0, 20).map((p) => ({ kind: p.kind, by: this.townName(p.by), target: p.target != null ? this.townName(p.target) : "", status: p.status === "passed" && p.effectEnd > now ? "live" : p.status, yes: p.yes.length, no: p.no.length, at: p.at, end: p.end, effectEnd: p.effectEnd || 0 }));
    const pr = this.db.get("jmeta", "pres");
    const dinars = accts.filter((a) => a.dinar || a.dlog?.length).sort((x, y) => (y.dinar || 0) - (x.dinar || 0)).map((a) => ({ plot: a.plot, town: this.townName(a.plot), dinar: a.dinar || 0, log: (a.dlog || []).slice().reverse() })); // the owner: everyone with dinars, the whole log
    const c = this.db.get("jmeta", "cycle");
    const who = (by) => Object.entries(by || {}).map(([p, n]) => ({ town: this.townName(Number(p)), owner: this.townRow(Number(p))?.owner || "", n }));
    const bounties = { live: this.bounties(now).map((b) => ({ plot: b.to, town: this.townName(b.to), owner: this.townRow(b.to)?.owner || "", pot: b.pot, at: b.at, until: b.until, by: who(b.by) })),
      past: (this.db.get("jmeta", "bountylog")?.list || []).map((x) => ({ town: x.town, pot: x.pot, at: x.at, end: x.end, how: x.how, hunter: x.hunter != null ? this.townName(x.hunter) : "", by: who(x.by) })) };
    return { states, allies, props, bounties, pres: pr ? { president: pr.president != null && pr.termEnd > now ? this.townName(pr.president) : "", cands: pr.cands.map((x) => this.townName(x)) } : null, dinars, cycle: c ? { id: c.id, end: c.end } : null };
  },
  /** The owner's panel: take a bounty off a town's head, every stake back to who put it (no names to anyone). */
  /**
   * The developer's town (DEV_PLOT, the owner 9 Dec 2026): a state with every permit at its top, every state land and
   * research, a million dinars; any war, hostility or bounty on it ends quietly (no news, nothing in any record).
   */
  devCrown(plot, dinar = 1000000) {
    const now = this.now(), a = this.acct(plot);
    a.state ||= { flag: cleanFlag({}), title: RULER_TITLES[0], motto: "", at: now };
    a.perm ||= {}; for (const id of Object.keys(SOV)) a.perm[id] = Math.max(a.perm[id] || 0, sovMax(id));
    a.plots = [...new Set([...(a.plots || []), ...PLOTS.filter((p) => p.state).map((p) => p.id)])];
    a.research ||= {}; for (const r of RESEARCH) a.research[r.id] ||= now;
    a.dinar = dinar;
    this.saveAcct(plot, a);
    const b = this.db.get("bounty", String(plot));
    if (b?.pot > 0) this.bountyEnd(b, (p, n) => { this.addDinar(p, n, "رجعت لك مكافأتك"); }, "admin");
    return a;
  },
  adminBountyCancel(plot) {
    const b = this.db.get("bounty", String(plot));
    if (!(b?.pot > 0)) return { error: "ما على راسه مكافأة" };
    const town = this.townName(plot);
    this.bountyEnd(b, (p, n) => { this.addDinar(p, n, `الإدارة شالت المكافأة عن راس «${town}»: رجعت لك مكافأتك`); }, "admin");
    this.note(plot, "wanted", `🛡️ الإدارة شالت المكافأة اللي كانت على راسك. ما عاد أحد يصيدك عليها.`);
    this.news("wanted", `🛡️ الإدارة شالت المكافأة عن راس «${town}»، ورجعت الدنانير لأصحابها`, plot);
    return { ok: true, pot: b.pot };
  },
  /** The owner's panel: give or take dinars (logged). */
  adminDinar(plot, n, why) {
    if (!this.townInfo(plot)) return { error: "ما لقيت المدينة" };
    const a = this.addDinar(plot, Math.round(n), why || (n > 0 ? "هدية من إدارة الجوف" : "تعديل من إدارة الجوف"));
    return { ok: true, dinar: a.dinar };
  },
  joufHandle(action, body, me) {
    switch (action) {
      case "ally": return this.once(me.plot, body.req, () => this.allyAct(body, me));
      case "jstate": return this.once(me.plot, body.req, () => this.stateAct(body, me));
      case "spend": return this.once(me.plot, body.req, () => this.spend(body, me));
      case "mine": return this.once(me.plot, body.req, () => this.mineAct(body, me));
      case "council": return this.once(me.plot, body.req, () => this.councilAct(body, me));
      case "councilview": return { council: this.councilView(me) };
      case "fac": return this.once(me.plot, body.req, () => this.facAct(body, me));
      case "market": return this.market(me);
      case "mbuy": return this.once(me.plot, body.req, () => this.mbuy(body, me));
      case "fortup": return this.once(me.plot, body.req, () => this.fortUp(body, me));
      case "bounty": return body.sub === "view" ? { bounty: this.bountyView(me.plot) } : this.once(me.plot, body.req, () => this.bountyAct(body, me));
      case "dinarlog": return { dlog: (this.acct(me.plot).dlog || []).slice().reverse() };
      case "tg": { // the Telegram channel was opened: the reward is due in a quarter of an hour (once a town)
        const a = this.acct(me.plot), now = this.now();
        if (!a.tg?.at) { a.tg = { at: now }; this.saveAcct(me.plot, a); }
        return { ok: true, at: a.tg.at, paid: a.tg.paid || 0, wait: JOUF.tgWait };
      }
    }
    return { error: "طلب غير معروف" };
  }
};
