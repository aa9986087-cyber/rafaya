// The war server: every military action of «صراع الجوف» is checked and decided here, never in a
// player's browser. It runs inside the Durable Object of src/worker.js (with SQLite) and, for the trial
// copy only, inside js/preview.js (in memory). Storage is a small table interface:
//   db.get(tbl, id) → row | null      db.put(tbl, id, row, { k1, k2, at })      db.del(tbl, id)
//   db.list(tbl, { k1?, k2?, either?, upTo?, since?, limit? }) → rows, newest first (by at)
// world: { town(plot) → { plot, owner, town, era, pop, updated, snapshot } | null, player(name) → { name, plot, created } | null }
//
// Tables: acct (one per town: arsenal, reloads, charge counter, deputy settings), charge (money the town
// owes for war: the game takes each one off its budget once, by seq), rel (two towns), op (an attack),
// fly (attacks still in the air, by arrival), dmg (war damage on one building), hit (landed hits, for the
// caps), note (a town's military notifications), req (answers to requests already done: a request sent
// twice is answered twice the same, never done twice).
import { B, ERAS, DEV_PLOT } from "./data.js";
import {
  WAR, WEAPONS, WEAPON_IDS, TARGETS, canTarget, milProfile, capacity, weaponBlocker, interceptChance, stopMax, detects, flightMs,
  hitDamage, repairCostOf, repairMsOf, isHeavy, kindSum, weaponPrice, weaponFee, rubbleCostOf, rubbleMsOf, relNow, relActions, conflictBlocker, minutesText, snapBuildings, milStat, THREATS, REL_NAMES, damageState,
  MOSQUES, blastArea, shieldPrice, tributeMax, casualties, economic, SPOILS, MEDALS, worthOf, ruinOf, warPrize, demotedEra, deputyBudget, SURRENDER_AT
} from "./war.js";
import { joufMixin, JOUF_ACTIONS } from "./jouf-server.js";
import { airMixin } from "./airforce-server.js";
import { portMixin } from "./port-server.js";
import { portRaidMixin } from "./port-raid-server.js";
import { portNavyMixin } from "./port-navy-server.js";
import { SOV, JOUF } from "./jouf.js";
import { marketMixin } from "./jouf-market-server.js";
import { spyMixin } from "./spy-server.js";
import { cupWarMixin } from "./cup-war.js";

const SALVO_MAX = 6; // targets in one «دفعة»
/**
 * Penalties of the owner on towns that cheat the war (each for two days, in the world's time). In its two days a punished
 * town declares no war, asks no tribute and sends no threat; anyone may declare on it and it fights back. A war declared
 * in those two days: if it wins it takes nothing (no prize, no dinars); whoever beats it gets dinars only above 45% of its
 * harm. Its shield neither protects it nor may be raised in those days.
 * - «عقوبة الحزم والاول» (the owner, 12 Dec 2026: «تلاعب بنتائج الحرب والتحايل على النظام»): from the end of «هدنة الجوف».
 * - «عقوبة الجحيم وخوعا» (the owner, 16 Dec 2026: «التحالف»; خوعا held الجحيم's second war with a war of no strike while
 *   striking its enemy): from the first moment the server sees it (from: 0), or the end of a council truce then running.
 */
export const PENALTIES = [
  { id: "penalty_1212", plots: [1171, 843], from: 1796868000000, ms: 48 * 3600e3, dinarHurt: 0.45, why: "تلاعب بنتائج الحرب" },
  { id: "penalty_1216", plots: [133, 90], from: 0, ms: 48 * 3600e3, dinarHurt: 0.45, why: "التحالف للتحايل على نظام الحرب" },
  // «عقوبة الرافعيه٢» (the owner, 16 Dec 2026: «وليد الرافعيه2 تعاقبه نفس الجحيم ونفس خوعا بسبب التحالف»): its own two days from its release
  { id: "penalty_1216b", plots: [72], from: 0, ms: 48 * 3600e3, dinarHurt: 0.45, why: "التحالف للتحايل على نظام الحرب" },
  // «الساطي» (the owner, 17 Dec 2026: «بسبب الفتنه والتلاعب … 4 ايام … خل كلامك صارم»): the same terms, four days
  { id: "penalty_1217", plots: [27], from: 0, ms: 96 * 3600e3, dinarHurt: 0.45, why: "إثارة الفتنة والتلاعب" }
];
export const PENALTY = PENALTIES[0];
// every damage row of a town (a 100×100 town has at most 10,000 spots). Reading only the newest 500 (the default) let the
// older rubble of a much-hit town («هجرة شاهر», 8 Dec 2026) stand again as whole buildings, and be hit again.
const DMG_ALL = 10000;
/** In the world's time: from here on a strike's area is read from a town's whole damage (see warHurt). */
const WHOLE_DAMAGE_AT = Date.UTC(2026, 11, 6, 12);
/** The rules a war was declared under: 2 = the war of 28 Nov 2026 (a prize, a stage lost). Wars from before end as they began. */
const WAR_RULES = 2;
const pairId = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
let noteN = 0; // keeps two notes of the same millisecond apart (never uses the dice: results must not depend on it)
const cleanReq = (v) => String(v ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
const nf = (n) => String(Math.round(n).toLocaleString("en-US")).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

/**
 * The developer's town (DEV_PLOT, the owner 9 Dec 2026: «محد يقدر علي يهجم علي او يعلن الحرب او يسرق مني»): no war
 * action of another town may name it (declare, strike, salvo, navy, air, a port robbery, a bounty, sanctions, a fazaa).
 */
export const DEV_SAFE = "👑 هذي ديرة المطوّر: محمية، ما تنهاجم ولا تنعلن عليها حرب ولا تنسرق";
const DEV_ACTS = new Set(["rel", "launch", "salvo", "navy", "air", "port", "portsea", "bounty", "stakes", "enemy", "council", "ally", "spy"]);
export function devShielded(action, body, me) {
  if (!DEV_ACTS.has(action) || me?.plot === DEV_PLOT || !body) return false;
  if (action === "rel" && !["war", "hostile", "threat", "tribute"].includes(body.act)) return false; // a town the developer fights may still give up, answer, pay or talk
  const named = [body.to, body.other, body.enemy, body.target, body.plot, body.sea, ...(Array.isArray(body.targets) ? body.targets.map((t) => t?.to) : [])];
  return named.some((v) => v != null && v !== "" && Math.round(Number(v)) === DEV_PLOT);
}
export class WarServer {
  constructor(db, world, { now = () => Date.now(), rand = Math.random, cfg = WAR } = {}) {
    this.db = db; this.world = world; this.now = now; this.rand = rand; this.cfg = cfg;
  }

  // ---------- small helpers ----------
  acct(plot) {
    const a = this.db.get("acct", String(plot)) || {};
    a.arsenal ||= {}; for (const k of [...WEAPON_IDS, "intc"]) a.arsenal[k] ||= 0;
    a.reload ||= {}; a.seq ||= 0; a.spent ||= { day: 0, amt: 0 };
    a.settings ||= { repair: true, refill: true, budget: this.cfg.autoBudget };
    return a;
  }
  saveAcct(plot, a) { a.plot = Number(plot); this.db.put("acct", String(plot), a, { k1: String(plot), at: this.now() }); }
  /** The war's counts of a town (for the medals): successful strikes, strikes on defences, interceptions, victories. */
  stat(a, k, n = 1) { a.stats ||= { hits: 0, defHits: 0, intc: 0, wins: 0 }; a.stats[k] = (a.stats[k] || 0) + n; this.cycStat(a, k, n); if (a.plot != null) this.allyStatAdd?.(a.plot, k, n); }
  /** Every town's medals: { plot: [{ icon, name, text }] } (kept a minute: everyone's state shows them). */
  medals() {
    const now = this.now();
    if (this.medalCache && now - this.medalCache.at < 60000) return this.medalCache.map;
    const map = this.cycleMedals();
    this.medalCache = { at: now, map };
    return map;
  }
  /** The medals by the counts of all time (the first cycle's starting champions). */
  allTimeMedals() {
    const rows = this.db.list("acct", {}).filter((a) => a.plot != null && a.stats), map = {};
    for (const m of MEDALS) {
      const top = rows.reduce((best, a) => ((a.stats[m.id] || 0) > (best?.stats[m.id] || 0) ? a : best), null);
      if (top && (top.stats[m.id] || 0) >= m.min) (map[top.plot] ||= []).push({ id: m.id, icon: m.icon, name: m.name, text: m.text, n: top.stats[m.id] });
    }
    return map;
  }
  /**
   * How much each side of a war was hurt by the other in it, as a share of its own worth (the owner, 28 Nov 2026):
   * the worth of the damage the other's strikes did (a building's worth × the damage added), over the town's worth.
   * Repairs do not take it back. Returns { [plot]: share 0 … 1 }.
   * Over what still stood for this war (the owner, 18 Dec 2026, «حارة الماوي ⚔️ الجحيم»: «اصفان» flattened a fifth of الجحيم in
   * its own war at the same time, and حارة الماوي stopped at 77.4% with the whole town rubble): the damage on the town now that
   * this war's enemy did not do (an older war, another town, rubble) is left out of the worth, and so are the mosques (never
   * struck); repairing that old damage puts it back in. Destroying all that is left is 100%. A judged war keeps the old count.
   */
  warHurt(r, line = null) {
    const from = (r.warStart || 0) - this.cfg.T.warning, out = {}, meta = {}, judged = r.judged === r.warStart;
    for (const [me, other] of [[r.a, r.b], [r.b, r.a]]) {
      const info = this.townInfo(me), list = info?.snap.list || [];
      const lvlAt = new Map(list.map((b) => [`${b.x}:${b.y}`, b]));
      let total = list.filter((b) => !(b.build > 0)).reduce((n, b) => n + worthOf(b.id, b.lvl), 0), hurt = 0;
      const gone = new Set(), rubble = new Map(); // a spot left as rubble in this war (and when), until its rubble is cleared
      const cleared = new Map(this.db.list("dmg", { k1: String(me), limit: DMG_ALL }).filter((d) => d.flat && d.clr).map((d) => [`${d.x}:${d.y}`, d.clr.start]));
      // every strike of the war, oldest first (only the newest 500 were read: a war of 1,286 strikes on «هجرة شاهر»
      // showed 25%, 8 Dec 2026); a hit on what was already rubble adds nothing (while the server read only the newest
      // 500 damage rows, old rubble looked whole and was struck again)
      const ops = this.db.list("op", { k1: String(other), k2: String(me), since: from - 1, limit: DMG_ALL }).sort((p, q) => (p.arriveAt || 0) - (q.arriveAt || 0));
      const mine = new Map(); // what this war's strikes did to each spot (more than 100 after a repair and a new hit)
      for (const o of ops) {
        if (o.status !== "done" || o.launchAt < from || !(o.result?.dmg > 0)) continue;
        const at = o.arriveAt || o.launchAt || 0;
        for (const a of o.result.area || []) {
          const k0 = `${a.x}:${a.y}`;
          // since the server reads a town's damage whole (8 Dec 2026), a strike's area holds only what stood there: a
          // building raised again on cleared rubble counts like a repaired one (11 Dec 2026, «الارنبية ⚔️ اصفان»: the
          // clearing's record is deleted once done, and every hit on the rebuilt buildings was lost). Older strikes keep
          // the old check (then old rubble could look whole).
          if (at < WHOLE_DAMAGE_AT && rubble.has(k0) && !(cleared.get(k0) < at)) continue;
          if (a.flat) rubble.set(k0, at);
          const b = lvlAt.get(k0), lvl = a.lvl ?? (b && b.id === a.id ? b.lvl : 0), v = worthOf(a.id, lvl);
          hurt += v * Math.min(100, a.dmg || 0) / 100;
          mine.set(k0, (mine.get(k0) || 0) + (a.dmg || 0));
          const k = `${a.x}:${a.y}:${a.id}`;
          // gone since (its rubble cleared): still part of what the town was, but a building raised there since is not
          // counted on top of it: the spot is worth the bigger of the two
          if ((!b || b.id !== a.id) && a.flat && !gone.has(k)) { gone.add(k); total += Math.max(0, v - (b ? worthOf(b.id, b.lvl) : 0)); }
        }
        if (line) (line[me] ||= []).push([at, hurt]);
      }
      let den = total, old = 0;
      if (!judged) {
        const dmg = this.damage(me);
        for (const b of list) {
          if (b.build > 0) continue;
          const v = worthOf(b.id, b.lvl);
          if (!v) continue;
          if (MOSQUES.has(b.id)) { den -= v; continue; }
          const d = dmg.get(`${b.x}:${b.y}`); // a strike sees the damage on the spot, whatever stands there
          if (!d) continue;
          old += v * Math.max(0, (d.flat ? 100 : d.wd || 0) - Math.min(100, mine.get(`${b.x}:${b.y}`) || 0)) / 100;
        }
        den = Math.max(0, den - old);
      }
      out[me] = den > 0 ? Math.min(1, hurt / den) : hurt > 0 ? 1 : 0;
      meta[me] = { hurt, den, old };
      (this.hurtDen ||= new Map()).set(`${pairId(r.a, r.b)}:${r.warStart}:${me}`, den);
      if (this.hurtDen.size > 400) this.hurtDen.clear();
      if (line) line[me] = this.hurtLine(line[me] || [], den, r);
    }
    return this.hurtPeak(r, out, line, meta);
  }
  /**
   * A war looked at closely, for the owner's panel (11 Dec 2026, «صفان صواريخه أكثر ونسبته متعادلة»): for each side,
   * every operation it sent: which weapons, how many got through, how many landed on nothing left to hurt (rubble, or a
   * building at its limit), the destructive weapons, and the harm counted again on a building hit after its repair.
   * Read only: it changes nothing.
   */
  warAudit(a, b, now = this.now()) {
    const r = this.rel(a, b);
    if (!r?.warStart) return { error: "ما صار بينهم حرب" };
    const from = (r.warStart || 0) - this.cfg.T.warning, end = Math.min(now, r.warEnd || now), side = {};
    const hurt = this.hurtNow(r, now);
    for (const [me, other] of [[r.a, r.b], [r.b, r.a]]) {
      const list = this.townInfo(me)?.snap.list || [];
      const total = Math.max(1, list.filter((x) => !(x.build > 0)).reduce((n, x) => n + worthOf(x.id, x.lvl), 0));
      const s = { ops: 0, fired: 0, stopped: 0, landed: 0, empty: 0, emptyShots: 0, heavy: {}, weapons: {}, flat: 0, harm: 0, again: 0, top: [], hurtPct: Math.round((hurt[me] || 0) * 1000) / 10, worth: total };
      const counted = new Map(); // how much of each building this war has counted so far (more than 100 = hit again after a repair)
      const ops = this.db.list("op", { k1: String(other), k2: String(me), since: from - 1, limit: DMG_ALL }).filter((o) => o.status === "done" && o.result && o.launchAt >= from && o.launchAt <= end).sort((p, q) => (p.arriveAt || 0) - (q.arriveAt || 0));
      for (const o of ops) {
        s.ops++;
        const hits = o.result.hits || [], through = hits.filter((h) => !h.intercepted);
        for (const h of hits) { s.fired++; s.weapons[h.w] = (s.weapons[h.w] || 0) + 1; if (h.intercepted) s.stopped++; if (!h.intercepted && isHeavy(h.w)) s.heavy[h.w] = (s.heavy[h.w] || 0) + 1; }
        s.landed += through.length;
        const area = o.result.area || [];
        if (through.length && !area.length && !o.result.blocked) { s.empty++; s.emptyShots += through.length; }
        let v = 0;
        for (const x of area) {
          const w = worthOf(x.id, x.lvl), d = Math.min(100, x.dmg || 0), k = `${x.x}:${x.y}:${x.id}`, before = counted.get(k) || 0;
          v += w * d / 100;
          if (before + d > 100) s.again += w * Math.min(d, before + d - 100) / 100;
          counted.set(k, before + d);
          if (x.flat) s.flat++;
        }
        s.harm += v;
        s.top.push({ at: o.arriveAt || o.launchAt, w: Object.entries(through.reduce((m, h) => ((m[h.w] = (m[h.w] || 0) + 1), m), {})), n: area.length, pct: Math.round(v / total * 1000) / 10 });
      }
      s.top = s.top.sort((p, q) => q.pct - p.pct).slice(0, 8);
      s.harmPct = Math.round(s.harm / total * 1000) / 10; s.againPct = Math.round(s.again / total * 1000) / 10;
      delete s.harm; delete s.again;
      side[me] = s;
    }
    const town = (p) => ({ plot: p, town: this.townInfo(p)?.town || "مدينة" });
    return { a: town(r.a), b: town(r.b), warStart: r.warStart, warEnd: r.warEnd, side };
  }
  /**
   * The harm never goes down (the owner, 11 Dec 2026): it is the strikes over what the town is worth now, so a town
   * that built or upgraded during the war saw its percent fall by itself. Each side keeps its highest percent of the
   * war; once the war is judged its numbers stay as they were.
   */
  hurtPeak(r, out, line, meta = null) {
    if (!r?.warStart || r.a == null || r.b == null) return out;
    const id = `${pairId(r.a, r.b)}:${r.warStart}`, pk = this.db.get("hpeak", id) || {};
    let up = false;
    for (const me of [r.a, r.b]) {
      const was = pk[me] || 0, now = out[me] || 0, m = meta?.[me], pm = pk.m?.[me];
      if (now > was && r.judged !== r.warStart) { pk[me] = now; if (m) (pk.m ||= {})[me] = m; up = true; }
      else if (r.judged !== r.warStart && was > now && m && pm && m.old < pm.old - 0.5) {
        // old damage (not this war's) repaired since the peak: it is back in the worth, and the peak comes down by it alone
        // (building more during the war still does not lower it; the owner, 18 Dec 2026)
        const d = pm.den + (pm.old - m.old), v = Math.max(now, d > 0 ? Math.min(1, pm.hurt / d) : 0);
        pk[me] = v; pk.m[me] = { hurt: pm.hurt, den: d, old: m.old }; out[me] = v; up = true;
      }
      else if (was > now || (r.judged === r.warStart && pk[me] != null)) out[me] = was;
      // the line ends on the war's own number (17 Dec 2026, «الجحيم ⚔️ حارة الضبع»: a judged war's line was drawn over
      // the town's worth now and showed 100% while the result was 92.3%): the whole line is scaled to it
      if (line?.[me]) {
        let m = 0; line[me] = line[me].map((v) => (m = Math.max(m, v)));
        const top = Math.round((out[me] || 0) * 1000) / 10, L = line[me], end = L[L.length - 1];
        if (L.length && end > 0 && end !== top) line[me] = L.map((v, i) => (i === L.length - 1 ? top : Math.round(v * top / end * 10) / 10));
        else if (L.length) L[L.length - 1] = top;
      }
    }
    if (up) this.db.put("hpeak", id, pk, { k1: String(r.a), k2: String(r.b), at: this.now() });
    return out;
  }
  /**
   * «📈 مجرى الحرب» (the owner, 10 Dec 2026): a side's harm hour by hour from the war's start to its end (or now), in
   * percent with one decimal, from the strikes as they landed ([at, harm so far], oldest first) over the town's worth.
   */
  hurtLine(points, total, r) {
    const start = r.warStart || 0, end = Math.min(this.now(), r.warEnd || this.now()), H = 3600e3;
    const n = Math.max(1, Math.min(48, Math.ceil((end - start) / H)));
    const out = [0];
    let i = 0, last = 0;
    for (let k = 1; k <= n; k++) {
      const t = k === n ? end : start + k * H;
      while (i < points.length && points[i][0] <= t) last = points[i++][1];
      out.push(total ? Math.round(Math.min(1, last / total) * 1000) / 10 : 0);
    }
    return out;
  }
  /** How hurt each side of a running war is so far (kept a minute: both sides' panels poll it). */
  hurtNow(r, now) {
    this.hurtCache ||= new Map();
    const k = `${pairId(r.a, r.b)}:${r.warStart}`, c = this.hurtCache.get(k);
    if (c && now - c.at < 60000) return c.v;
    const v = this.warHurt(r);
    this.hurtCache.set(k, { at: now, v });
    if (this.hurtCache.size > 200) this.hurtCache.clear();
    return v;
  }
  /** What is out of action in a town now (disabled or rubble), by worth: { total, out, share }. */
  ruinNow(plot) {
    const info = this.townInfo(plot);
    return info ? ruinOf(info.snap.list, this.damage(plot), this.cfg) : { total: 0, out: 0, share: 0 };
  }
  /**
   * A war is over. how: "time" (its day ran out: judged), or "agreed" / "shield" (a truce, peace or a shield: no
   * winner, nobody pays, no stage lost). Judged: the town hurt more (by the share of its own worth) loses and pays the
   * other cfg.prize of its budget; with no strike landed either way, or the same, a draw. Then any side with half its
   * worth or more out of action drops a stage (one at a time). Once per war. Returns the relation as it should be stored.
   */
  /**
   * Once (the owner, 28 Nov 2026): wars declared before the new rules kept their old length (about two hours) and
   * then the new day of waiting. Every one of them still inside a day from its start is a war again until that day
   * ends (judged then, with the new rules). Returns how many.
   */
  extendOldWars() {
    const now = this.now(); let n = 0;
    for (const r of this.db.list("rel", {})) {
      if (!r.warStart || (r.rules || 0) >= WAR_RULES || !["war", "warning"].includes(r.state)) continue; // a truce, a peace or a shield ended it: left alone
      const end = r.warStart + this.cfg.T.war;
      if (end <= now || (r.warEnd || 0) >= end) continue;
      const out = { ...r, warEnd: end, rules: WAR_RULES };
      delete out.judged; delete out.warCool;
      this.saveRel(r.a, r.b, out); n++;
    }
    return n;
  }
  /**
   * Once more (the owner, 28 Nov 2026): the old wars that had already run out (about two hours) and were judged just
   * before extendOldWars came were left out of it, and sat in a day of waiting. Every war of the old rules that
   * started within the last day and ended by its time (not a truce, a peace, a tribute or a shield) is a war again
   * until a full day from its start; its early victory is taken back (one win less), and it is judged then. Returns how many.
   */
  reopenOldWars() {
    const now = this.now(), ENDED_BY_HAND = new Set(["truce", "peace", "paid", "shield"]); let n = 0;
    for (const r of this.db.list("rel", {})) {
      if (!r.warStart || (r.rules || 0) >= WAR_RULES || r.judged !== r.warStart || relNow(r, now, this.cfg).state !== "hostile") continue;
      const end = r.warStart + this.cfg.T.war;
      if (end <= now) continue;
      const after = (r.hist || []).filter((h) => h.at >= r.warStart);
      if (after.some((h) => ENDED_BY_HAND.has(h.kind))) continue;
      const won = [...after].reverse().find((h) => h.kind === "victory");
      if (won) { const wa = this.acct(won.by); if ((wa.stats?.wins || 0) > 0) { wa.stats.wins -= 1; this.saveAcct(won.by, wa); this.allyStatAdd?.(won.by, "wins", -1); } this.medalCache = null; }
      const out = { ...r, state: "war", warEnd: end, rules: WAR_RULES, hist: (r.hist || []).filter((h) => h !== won) };
      delete out.judged; delete out.warCool; delete out.result;
      this.saveRel(r.a, r.b, out); n++;
      const an = this.townInfo(r.a)?.town || "مدينة", bn = this.townInfo(r.b)?.town || "مدينة";
      for (const [p, o] of [[r.a, bn], [r.b, an]]) this.note(p, "war", `⚔️ الحرب مع «${o}» رجعت: الحروب صارت يوم كامل، وتخلص بعد ${minutesText(end - now)}.`, { from: p === r.a ? r.b : r.a });
    }
    return n;
  }
  /** «بطاقة الحرب» (the owner, 4 Dec 2026): the numbers of one war for both sides, kept on its end notes so each
   * town can share its card: what each side fired, what got through, what its defence stopped, the toll. */
  warCard(r, now, hurt = this.warHurt(r)) {
    const from = (r.warStart || 0) - this.cfg.T.warning, side = {};
    for (const [me, other] of [[r.a, r.b], [r.b, r.a]]) {
      const s = { fired: 0, landed: 0, stopped: 0, bhit: 0, flat: 0, dead: 0, hurt: 0, weapons: {}, hurtPct: Math.round((hurt[me] || 0) * 1000) / 10 };
      for (const o of this.db.list("op", { k1: String(me), k2: String(other), since: from - 1, limit: DMG_ALL })) {
        if (o.status !== "done" || o.launchAt < from || o.launchAt > now || !o.result) continue;
        const res = o.result;
        for (const h of res.hits || []) { s.fired++; s.weapons[h.w] = (s.weapons[h.w] || 0) + 1; if (h.intercepted) s.stopped++; else if (h.dmg > 0) s.landed++; }
        if (res.dmg > 0) { s.bhit += (res.area || []).length; s.flat += res.flat || 0; s.dead += res.dead || 0; s.hurt += res.hurt || 0; }
      }
      side[me] = s;
    }
    const town = (p) => ({ plot: p, town: this.townInfo(p)?.town || "مدينة" });
    return { a: town(r.a), b: town(r.b), start: r.warStart, end: now, side };
  }
  /**
   * «📊 نتيجة الحرب» (the owner, 8 Dec 2026): the numbers of the last war between two towns for anyone reading the
   * bulletin: each side's harm (what judges the war), what it fired, what landed and what its defence stopped.
   */
  warScore(a, b, now = this.now()) {
    if (a == null || b == null || a === b) return { error: "ما لقيت الحرب" };
    const r = this.rel(a, b);
    if (!r?.warStart) return { error: "ما صار بينهم حرب" };
    const v = relNow(r, now, this.cfg), key = `${pairId(a, b)}:${r.warStart}`;
    const state = v.state === "war" ? "war" : v.state === "warning" ? "soon" : "over";
    this.scoreCache ||= new Map();
    const c = this.scoreCache.get(key);
    if (c && now - c.at < 60000 && c.v.state === state) return c.v;
    if (state === "war") { const done = this.koScan(r, this.hurtNow(r, now), now); if (done) return this.warScore(a, b, now); } // 100% with nothing left to strike: over now
    const end = Math.min(now, r.warEnd || now), hurt = this.hurtNow(r, now), card = this.warCard(r, end, hurt);
    let line = null; try { line = {}; this.warHurt(r, line); } catch { line = null; } // «📈 مجرى الحرب»: never in the way of the score
    const last = (r.hist || []).filter((h) => h.at >= r.warStart - this.cfg.T.warning).pop()?.kind || "";
    const judged = r.judged === r.warStart, ko = r.ko?.warStart === r.warStart ? r.ko.by : null, gaveUp = r.surrender?.warStart === r.warStart ? r.surrender.by : ko;
    const how = state !== "over" ? "" : r.calm?.warStart === r.warStart ? "calm" : ko != null ? "knockout" : gaveUp != null ? "surrender" : judged && r.result ? "time" : judged ? "draw" : ["truce", "peace"].includes(last) ? last : "judging";
    const out = { ...card, line, state, warStart: r.warStart, warEnd: r.warEnd, now, how, restart: how === "knockout" && !!r.ko?.restart, winner: how === "surrender" || how === "knockout" ? (gaveUp === r.a ? r.b : r.a) : how === "time" ? r.result?.winner ?? null : null, gaveUp };
    this.scoreCache.set(key, { at: now, v: out });
    if (this.scoreCache.size > 200) this.scoreCache.clear();
    return out;
  }
  cardSafe(r, now, hurt, extra = {}) { try { return { ...this.warCard(r, now, hurt), ...extra }; } catch { return null; } }
  judge(r, now, how = "time") {
    if (!r?.warStart || r.judged === r.warStart) return r;
    const out = { ...r, judged: r.warStart };
    out.result = null; // a result belongs to its own war: one ended in a truce, a peace or a draw has none (an old loss gave a new war «نقاهة»)
    if (how !== "time") return out;
    const hurt = this.warHurt(r), ha = hurt[r.a] || 0, hb = hurt[r.b] || 0;
    const an = this.townInfo(r.a)?.town || "مدينة", bn = this.townInfo(r.b)?.town || "مدينة";
    const pct = (v) => `${nf(Math.round(v * 100))}٪`;
    const ko = r.ko?.warStart === r.warStart ? r.ko.by : null; // «💥 الضربة القاضية»: a town at 100% harm loses at once
    const gaveUp = r.surrender?.warStart === r.warStart ? r.surrender.by : ko; // «🏳️ استسلم»: its enemy wins, whatever the harm
    if (gaveUp == null && Math.abs(ha - hb) < 0.0005) {
      out.hist = [...(r.hist || []), { at: now, by: r.a, kind: "draw", text: "تعادل" }].slice(-30);
      const card = this.cardSafe(r, now, hurt);
      for (const [p, o] of [[r.a, bn], [r.b, an]]) this.note(p, "draw", `🤝 انتهت الحرب مع «${o}» بالتعادل: ${ha + hb ? "تضررتوا نفس الشي" : "ما أحد ضرب الثاني"}. ما أحد دفع شي.`, { from: p === r.a ? r.b : r.a, card });
      this.news("draw", `🤝 انتهت الحرب بين «${an}» و«${bn}» بالتعادل`, r.b);
    } else {
      const [w, l, hw, hl] = gaveUp != null ? (gaveUp === r.a ? [r.b, r.a, hb, ha] : [r.a, r.b, ha, hb]) : ha < hb ? [r.a, r.b, ha, hb] : [r.b, r.a, hb, ha];
      const wn = w === r.a ? an : bn, ln = l === r.a ? an : bn, li = this.townInfo(l), la = this.acct(l);
      const penWin = this.penaltyWar(r, w), penLow = !penWin && this.penaltyWar(r, l) && !(hl > PENALTY.dinarHurt);
      const prize = !penWin && li && r.rules >= WAR_RULES ? warPrize(this.available(li, la), this.cfg) : 0; // a war from before the new rules: no prize
      if (prize > 0) {
        this.charge(l, la, prize, `خسارة الحرب مع «${wn}»`); this.saveAcct(l, la);
        const wa0 = this.acct(w); this.charge(w, wa0, -prize, `جائزة النصر على «${ln}»`); this.saveAcct(w, wa0);
      }
      if (!penWin) { const wa = this.acct(w); this.stat(wa, "wins"); this.saveAcct(w, wa); this.medalCache = null; } // a punished town's win counts for nothing
      let dw = null; try { if (!penWin && !penLow) dw = this.joufWin(w, l, hl, now, r); } catch { /* the dinar never stops the war */ }
      const hrs = dw?.wait > 0 ? Math.max(1, Math.ceil(dw.wait / 3600e3)) : 0;
      const noDinar = penWin ? " ⚖️ مدينتك تحت عقوبة الإدارة: النصر ما يجيب لك جايزة ولا دنانير." : penLow ? ` 🪙 ما انحسبت لك دنانير: «${ln}» تحت عقوبة الإدارة، ودنانيرها للنصر اللي ضررها فيه فوق ٤٥٪ (ضررها ${pct(hl)}).` : dw?.low ? ` 🪙 ما انحسبت لك دنانير: ضرر «${ln}» ${pct(hl)} بس، والدنانير للنصر اللي ضرر الخصم فيه فوق ١٥٪.` : hrs ? ` 🪙 ما انحسبت لك دنانير هالمرة: فزت على «${ln}» قبل أقل من ٣ أيام، والدنانير منها مرة كل ٣ أيام. تقدر تاخذها منها بعد ${nf(hrs)} ساعة.` : "";
      out.hist = [...(r.hist || []), { at: now, by: w, kind: "victory", text: "انتصار", prize }].slice(-30);
      out.result = { winner: w, prize, hurt: { [w]: Math.round(hw * 1000) / 1000, [l]: Math.round(hl * 1000) / 1000 } };
      if (!penWin) try { const bn = this.bountyClaim?.({ from: w, to: l, dmg: hl }, now); if (bn) out.result.bounty = bn; } catch { /* the bounty never stops the war */ } // «صيد الرؤوس»: the winner of the war takes the head's price
      const card = this.cardSafe(r, now, hurt, { winner: w, prize });
      this.note(w, "victory", `🏆 النصر لمدينتك! «${ln}» تضررت ${pct(hl)} ومدينتك ${pct(hw)}.${prize ? ` 💰 جائزة النصر: ${nf(prize)} ريال وصلت ميزانيتك.` : ""}${noDinar}`, { from: l, enemy: ln, amount: prize, card });
      this.note(l, "defeat", `🏳️ خسرت الحرب أمام «${wn}»: مدينتك تضررت ${pct(hl)} و«${wn}» ${pct(hw)}.${prize ? ` 💸 دفعت ${nf(prize)} ريال (${nf(this.cfg.prize * 100)}٪ من ميزانيتك).` : ""}`, { from: w, amount: prize, card });
      const lines = [
        `🏆 نصرٌ مؤزّر لمدينة «${wn}»! أخضعت مدينة «${ln}» ورفعت راية النصر فوق الجوف`,
        `⚔️ مدينة «${wn}» تكسر شوكة مدينة «${ln}» وتخرج من الحرب منتصرة مرفوعة الراس`,
        `🦅 الجوف تشهد: مدينة «${wn}» تنتصر على مدينة «${ln}» بعد حرب طاحنة`,
        `🏰 سقطت دفاعات مدينة «${ln}» وانتهت الحرب بنصر مدينة «${wn}»`
      ];
      this.news("victory", ko != null && r.ko?.restart ? `🔄🏆 «${ln}» بدأت من جديد وهي داخل الحرب مع «${wn}»: تنحسب ضربة قاضية، وانتهت الحرب بنصر «${wn}»` : ko != null ? `💥🏆 ضربة قاضية! «${wn}» دمّرت «${ln}» عن بكرة أبيها: ضرر «${ln}» وصل ١٠٠٪، وانتهت الحرب بنصر «${wn}»` : gaveUp != null ? `🏳️ «${ln}» رفعت الراية البيضاء واستسلمت لـ«${wn}»: انتهت الحرب بنصر «${wn}»` : lines[(r.a * 7 + r.b * 13 + Math.floor(r.warStart / 1000)) % lines.length], l);
    }
    try { this.bountyHeld?.(r, out.result?.winner ?? null, hurt); } catch { /* the bounty never stops the war */ }
    // half a town or more out of action at the war's end: it drops a stage (wars declared under the new rules)
    if (r.rules >= WAR_RULES) for (const p of [r.a, r.b]) this.demoteIfRuined(p, now, p === r.a ? bn : an);
    return out;
  }
  /** A town at its war's end with cfg.ruin or more of its worth out of action drops one stage (not twice while down). */
  demoteIfRuined(plot, now, enemy) {
    const info = this.townInfo(plot);
    if (!info) return;
    const a = this.acct(plot), era = info.snap.era || info.era || 0;
    if (a.demote || era <= 0 || a.state) return; // a state never drops a stage (its damaged buildings just stop until repaired)
    const ruin = this.ruinNow(plot);
    if (ruin.share < this.cfg.ruin) return;
    const to = demotedEra(era);
    a.demote = { era: to, from: era, at: now, by: enemy };
    this.saveAcct(plot, a);
    this.note(plot, "demote", `📉 مدينتك نزلت إلى «${ERAS[to].name}»: انتهت الحرب و${nf(Math.round(ruin.share * 100))}٪ منها خراب (معطّل أو ركام). صلّح المعطّل وشيل الركام كله وترجع «${ERAS[era].name}» على طول.`, { era: to, from: era });
    // no word on al-Jouf of a drop (the owner, 5 Dec 2026): the town alone is told
  }
  /** A town that dropped a stage and has nothing left out of action (all repaired, the rubble cleared) gets it back. */
  restoreIfRepaired(plot, a, now) {
    if (!a.demote) return false;
    const ruin = this.ruinNow(plot), info = this.townInfo(plot);
    if (ruin.out > 0 || !info) return false;
    const d = a.demote;
    delete a.demote;
    this.note(plot, "restore", `📈 رجعت مدينتك «${ERAS[d.from].name}»! صلّحت الخراب كله.`, { era: d.from });
    void now;
    return true;
  }
  /** «🏳️ استسلم»: a town hurt SURRENDER_AT or more in a running war gives it up: the war ends now, its enemy wins
   *  (the prize, the bounty, the medals, as a war won), and no more strikes land. */
  surrender(stored, plot, other, now) {
    const r = stored && relNow(stored, now, this.cfg);
    if (!r || r.state !== "war" || !r.warStart || r.judged === r.warStart) return { error: "ما فيه حرب شغالة بينكم" };
    const hurt = this.warHurt(stored)[plot] || 0;
    if (hurt < SURRENDER_AT) return { error: `الاستسلام ينفتح إذا تضررت مدينتك ${nf(Math.round(SURRENDER_AT * 100))}٪ (الحين ${nf(Math.round(hurt * 100))}٪)` };
    // a town under the administration's penalty can't give up until it is hurt beyond the dinars' line (the owner, 17 Dec 2026)
    const pn = this.penaltyNow(plot, now), pAt = pn?.P.dinarHurt ?? PENALTY.dinarHurt;
    if (pn && !(hurt > pAt)) return { error: `⚖️ مدينتك تحت عقوبة الإدارة: ما تقدر تستسلم إلا إذا تجاوز ضررك ${nf(Math.round(pAt * 100))}٪ (الحين ${nf(Math.round(hurt * 100))}٪)` };
    const ended = { ...stored, warEnd: now, surrender: { by: plot, warStart: stored.warStart, at: now, until: stored.warEnd } }; // until: the war's own end
    const out = { ...this.judge(ended, now), state: "hostile", since: now, warCool: now + this.cfg.T.warCool, offer: null };
    this.saveRel(stored.a, stored.b, out);
    return { ok: true, cool: out.warCool };
  }
  /**
   * «💥 الضربة القاضية» (the owner, 8 Dec 2026): a town whose harm in a war reaches 100% loses it at once, and its enemy
   * wins as at the war's end (the prize, the dinars). The war keeps its place among each side's two wars until its own
   * day is over, as a surrender does: no third war in its place.
   */
  knockout(op, now) {
    const stored = this.rel(op.from, op.to), r = stored && relNow(stored, now, this.cfg);
    if (!r || r.state !== "war" || !r.warStart || r.judged === r.warStart) return;
    // no delay (the owner, 8 Dec 2026): the whole count is made at most once a minute for a war, and each strike in between
    // adds its own share to it (a spot may count twice there: never less than the truth); near 100%, the whole count decides
    const key = `${pairId(stored.a, stored.b)}:${stored.warStart}:${op.to}`;
    this.koCache ||= new Map();
    let c = this.koCache.get(key);
    if (c && now - c.at < 60000 && c.seen !== op.id) {
      const total = c.total || (c.total = this.hurtDen?.get(key) || 0); // what still stood for this war (warHurt)
      c.v += total ? (op.result.area || []).reduce((n, x) => n + worthOf(x.id, x.lvl) * Math.min(100, x.dmg || 0) / 100, 0) / total : 0;
      c.seen = op.id;
    } else { c = { at: now, v: this.warHurt(stored)[op.to] || 0, seen: op.id, total: this.hurtDen?.get(key) || 0 }; this.koCache.set(key, c); }
    if (this.koCache.size > 400) this.koCache.clear();
    if (c.v < 0.9995) return;
    const exact = this.warHurt(stored)[op.to] || 0;
    c.at = now; c.v = exact; c.total = this.hurtDen?.get(key) || 0;
    if (exact < 0.9995) return;
    this.koEnd(stored, op.to, now);
    this.koCache.delete(key);
  }
  /** The war ends at once by «💥 الضربة القاضية»: «by» is the town knocked out (its enemy wins). */
  koEnd(stored, by, now, restart = false) {
    // restart: the town started again from nothing mid-war, its harm short of 100% (the owner, 13 Dec 2026: the lines said «100%»)
    const ended = { ...stored, warEnd: now, ko: { by, warStart: stored.warStart, at: now, until: stored.warEnd, ...(restart ? { restart: true } : {}) } };
    const out = { ...this.judge(ended, now), state: "hostile", since: now, warCool: now + this.cfg.T.warCool, offer: null };
    this.saveRel(stored.a, stored.b, out);
    const k2 = `${pairId(stored.a, stored.b)}:${stored.warStart}`;
    this.hurtCache?.delete(k2); this.scoreCache?.delete(k2);
    return out;
  }
  /**
   * A war at 100% harm with no strike left to land (the owner, 9 Dec 2026: «هجرة الرافعية» started again mid-war and sat at
   * 100% with the war still on): whoever reads its numbers ends it by a knockout. hurt: { plot: share } already counted.
   */
  koScan(stored, hurt, now) {
    if (!stored?.warStart || stored.judged === stored.warStart || relNow(stored, now, this.cfg).state !== "war") return null;
    const ha = hurt?.[stored.a] || 0, hb = hurt?.[stored.b] || 0;
    if (Math.max(ha, hb) < 0.9995 || ha === hb) return null;
    const exact = this.warHurt(stored), ea = exact[stored.a] || 0, eb = exact[stored.b] || 0;
    if (Math.max(ea, eb) < 0.9995 || ea === eb) return null;
    return this.koEnd(stored, ea > eb ? stored.a : stored.b, now);
  }
  /** A town starts again from nothing while at war: it is a knockout, its enemy wins now (before its save is wiped). */
  restartKO(plot, now = this.now()) {
    plot = Number(plot);
    for (const r of this.db.list("rel", { either: String(plot) })) {
      const v = relNow(this.lapse(r, now), now, this.cfg);
      if (v.state === "war" && r.warStart && r.judged !== r.warStart) try { this.koEnd(r, plot, now, true); } catch { /* the restart never waits on a war */ }
    }
  }
  /** A stored war whose time ran out since: judge it now (once). */
  judgeEnded(r, now) {
    if (!r?.warStart || r.judged === r.warStart || !["war", "warning"].includes(r.state)) return r;
    if (["war", "warning"].includes(relNow(r, now, this.cfg).state)) return r;
    const out = this.judge(r, now);
    this.saveRel(r.a, r.b, out);
    return out;
  }
  townInfo(plot) {
    const t = this.world.town(plot);
    if (!t) return null;
    const p = this.world.player(t.owner);
    // a town's save read once until it changes (19 Dec 2026: a war poll read the same 170 KB save many times over)
    const raw = t.snapshot || "", memo = (this.snapMemo ||= new Map()), was = memo.get(plot);
    let snap = was && was.raw === raw ? was.snap : null;
    if (!snap) { snap = snapBuildings(raw); memo.set(plot, { raw, snap }); if (memo.size > 24) memo.delete(memo.keys().next().value); } // (a few: a big town's list is ~1 MB, the object has 128 MB)
    return { ...t, created: p?.created || 0, snap };
  }
  /** War damage rows of a town, with repairs counted to now: Map "x:y" → { x, y, bid, wd, rep }. */
  damage(plot, now = this.now()) {
    const out = new Map();
    for (const r of this.db.list("dmg", { k1: String(plot), limit: DMG_ALL })) {
      if (r.flat) { if (!this.rubbleDone(r, now)) out.set(`${r.x}:${r.y}`, r); continue; } // rubble stays at 100 until cleared
      const wd = this.wdNow(r, now);
      if (wd <= 0) { this.db.del("dmg", `${plot}:${r.x}:${r.y}`); continue; }
      out.set(`${r.x}:${r.y}`, { ...r, wd });
    }
    return out;
  }
  /** Rubble whose clearing has finished: the land is empty (the town's game takes the building off). */
  rubbleDone(r, now) { return !!(r.flat && r.clr && now >= r.clr.end); }
  /**
   * The spots cleared of rubble that the town's own save may still show a building on: { x, y, bid }.
   * Gone once the save no longer has that building there (or after three days).
   */
  cleared(plot, snapList = null) {
    const now = this.now(), out = [];
    // the town's buildings by spot and kind, looked up once (19 Dec 2026: a search of the whole list for every damage row cost
    // ~70 ms per war poll for a town of 8,700 buildings and 6,000 damaged spots, the biggest part of the server's load in wars)
    const at = snapList && new Map(snapList.map((b) => [`${b.x}:${b.y}:${b.id}`, b]));
    for (const r of this.db.list("dmg", { k1: String(plot), limit: DMG_ALL })) {
      const b = at && at.get(`${r.x}:${r.y}:${r.bid}`);
      if (!r.flat && snapList && !b) { this.db.del("dmg", `${plot}:${r.x}:${r.y}`); continue; } // the damaged building is gone (taken down by its town): its damage goes with it
      if (!this.rubbleDone(r, now)) continue;
      const still = snapList ? !!b && !(b.build > 0) : true;
      if ((snapList && !still) || now - r.clr.end > 3 * 24 * 3600000) { this.db.del("dmg", `${plot}:${r.x}:${r.y}`); continue; }
      out.push({ x: r.x, y: r.y, bid: r.bid, lvl: r.lvl, end: r.clr.end }); // end: the town's game razes the spot once for it, never a new building put there after
    }
    return out;
  }
  wdNow(r, now) {
    if (!r.rep) return r.wd;
    const k = Math.min(1, (now - r.rep.start) / Math.max(1, r.rep.end - r.rep.start));
    return k >= 1 ? 0 : Math.max(0, Math.round(r.rep.from * (1 - k) * 10) / 10);
  }
  profileOf(info, now = this.now()) {
    const dmg = new Map([...this.damage(info.plot, now)].map(([k, r]) => [k, r.wd]));
    const p = milProfile(info.snap.list, dmg);
    p.era = info.snap.era || info.era || 0;
    p.fortUp = this.acct(info.plot).fortUp || 0; // «منظومة الحصن»'s upgrades against «الطوفان»/«النيزك»
    return p;
  }
  /** Money the town can still spend: its last synced budget, less war charges it has not applied yet. */
  available(info, a) {
    const pending = this.db.list("charge", { k1: String(info.plot) }).filter((c) => c.seq > info.snap.seq).reduce((n, c) => n + c.amount, 0);
    return info.snap.money - pending;
  }
  charge(plot, a, amount, why) {
    a.seq += 1;
    const c = { seq: a.seq, amount: Math.round(amount), why, at: this.now() };
    this.db.put("charge", `${plot}:${a.seq}`, c, { k1: String(plot), at: c.at });
    return c;
  }
  /**
   * The mayor starts the town again: its war account (weapons, bills, damage, hits, notes) goes; its
   * relations with other towns stay (a fresh start is no way out of a war). Operations in flight still land.
   */
  resetTown(plot) {
    const k = String(plot);
    try { const b = this.db.get("bounty", k); if (b?.pot > 0) this.bountyEnd?.(b, (p, n) => p !== plot && this.addDinar?.(p, n, "المدينة اللي حطيت عليها مكافأة راحت: رجعت لك")); } catch { /* fine */ }
    for (const tbl of ["acct", "charge", "dmg", "hit", "note", "food", "stall", "lay", "spy"]) this.db.delK1(tbl, k);
  }
  /** Is anything of this town in the air (its own attack, or one coming at it)? A town does not move then. */
  inFlight(plot) { return this.db.list("op", { either: String(plot), limit: 500 }).some((o) => o.status === "flying"); }
  /**
   * The town moves to another plot of land: everything of its war goes with it (weapons, bills, damage, hits,
   * notes, its relations with every town, its operations' history). Other towns' rows that name it follow too.
   */
  moveTown(from, to) {
    this.updateMedalPlot(from, to);
    const F = String(from), T = String(to), num = (v) => (v === from || v === F ? (typeof v === "number" ? to : T) : v);
    const fix = (row) => {
      for (const k of ["a", "b", "from", "to", "by", "plot", "other"]) if (k in row) row[k] = num(row[k]);
      if (Array.isArray(row.hist)) for (const h of row.hist) if (h && "by" in h) h.by = num(h.by);
      if (row.offer && "by" in row.offer) row.offer.by = num(row.offer.by);
      if (row.lastThreat && F in row.lastThreat) { row.lastThreat[T] = row.lastThreat[F]; delete row.lastThreat[F]; }
      return row;
    };
    for (const r of this.db.rowsOf(F)) {
      const row = fix(r.row);
      this.db.del(r.tbl, r.id);
      if (r.tbl === "rel") {
        this.db.del("due", `end:${r.id}`);
        if (row.a > row.b) [row.a, row.b] = [row.b, row.a];
        this.saveRel(row.a, row.b, row);
        continue;
      }
      const id = r.id === F ? T : r.id.startsWith(F + ":") ? T + r.id.slice(F.length) : r.id;
      this.db.put(r.tbl, id, row, { k1: r.k1 === F ? T : r.k1, k2: r.k2 === F ? T : r.k2, at: r.at });
    }
    for (const r of this.db.rowsNaming(from)) this.db.put(r.tbl, r.id, fix(r.row), { k1: r.k1, k2: r.k2, at: r.at }); // other towns' damage and hits that it made
    const ready = this.db.get("due", `ready:${F}`);
    if (ready) {
      this.db.del("due", ready.id);
      const id = `ready:${T}`;
      this.db.put("due", id, { ...ready, id, plot: to }, { at: ready.at });
    }
    for (const b of this.db.list("bounty", {})) {
      let changed = false;
      for (const key of ["by", "wins", "tried"]) {
        if (!b[key] || !Object.hasOwn(b[key], from)) continue;
        b[key][to] = b[key][from];
        delete b[key][from];
        changed = true;
      }
      if (b.wait?.includes(from)) { b.wait = b.wait.map(num); changed = true; }
      if (changed) this.db.put("bounty", String(b.to), b, { k1: String(b.to), at: b.at });
    }
    { const m = this.db.get("allym", T), al = m && this.db.get("ally", m.aid); if (al?.members) { al.members = al.members.map((p) => (p === from ? to : p)); this.db.put("ally", al.id, al, { at: al.since }); } } // its alliance names it
  }
  /**
   * The town's map grew and the town moved by `off` tiles each way (72 → 100 on 29 Nov 2026: 14): everything of its
   * war that names a spot in it moves with it: damage and rubble, the hits, the strikes on it (target and blast area),
   * its own launchers (reloads and their heat, the pads drawn in its strikes) and its notes. Returns how many rows.
   */
  shiftTown(plot, off) {
    const P = String(plot), mv = (v) => (Number.isFinite(v) ? v + off : v), key = (k) => k.replace(/^([bp])(\d+):(\d+)$/, (m, c, x, y) => `${c}${Number(x) + off}:${Number(y) + off}`);
    let n = 0;
    for (const r of this.db.list("dmg", { k1: P, limit: DMG_ALL })) { this.db.del("dmg", `${P}:${r.x}:${r.y}`); const row = { ...r, x: r.x + off, y: r.y + off }; this.db.put("dmg", `${P}:${row.x}:${row.y}`, row, { k1: P, at: r.at || this.now() }); n++; }
    // the other rows, with their ids, from the town's raw rows
    for (const r of this.db.rowsOf(P)) {
      const row = r.row;
      if (r.tbl === "hit" && r.k1 === P) { row.x = mv(row.x); row.y = mv(row.y); }
      else if (r.tbl === "op" && r.k2 === P) { row.x = mv(row.x); row.y = mv(row.y); for (const a of row.result?.area || []) { a.x = mv(a.x); a.y = mv(a.y); } }
      else if (r.tbl === "op" && r.k1 === P) { row.pads = (row.pads || []).map(([x, y]) => [x + off, y + off]); row.bases = (row.bases || []).map(([x, y]) => [x + off, y + off]); }
      else if (r.tbl === "note" && r.k1 === P && Number.isFinite(row.x)) { row.x = mv(row.x); row.y = mv(row.y); }
      else if (r.tbl === "acct" && r.k1 === P) {
        row.reload = Object.fromEntries(Object.entries(row.reload || {}).map(([k, v]) => [key(k), v]));
        row.fired = Object.fromEntries(Object.entries(row.fired || {}).map(([k, v]) => [key(k), v]));
      } else continue;
      this.db.put(r.tbl, r.id, row, { k1: r.k1, k2: r.k2, at: r.at }); n++;
    }
    return n;
  }
  /** Take back money a town should not have (the game pays it like a war bill, once), with a note saying why. */
  fine(plot, amount, why, text, kind = "fine", extra = {}) {
    const a = this.acct(plot), c = this.charge(plot, a, amount, why);
    this.saveAcct(plot, a);
    this.note(plot, kind, text, extra);
    return c;
  }
  /** A layout the owner asked for (js/layouts.js): the town's game lays it once, by its key. */
  setLayout(plot, key, steps) {
    this.db.put("lay", String(plot), { key, steps, at: this.now() }, { k1: String(plot), at: this.now() });
  }
  note(plot, kind, text, extra = {}, notify = true) {
    const at = this.now();
    this.db.put("note", `${plot}:${at}:${(noteN = (noteN + 1) % 1e6)}`, { at, kind, text, ...extra }, { k1: String(plot), at });
    if (notify) try { this.world?.ping?.(Number(plot)); this.world?.notify?.(Number(plot), kind, text); } catch { /* live hints never stop the war */ }
  }
  /** A line for the world's bulletin (everyone reads it): only wars, truces, peace and strikes, never who is online. */
  news(kind, text, plot) { try { this.world?.news?.(kind, text, plot); } catch { /* the bulletin never stops the war */ } }
  rel(a, b) { const r = this.db.get("rel", pairId(a, b)); return r ? this.judgeEnded(this.lapse(r, this.now()), this.now()) : r; }
  /** A demand of tribute left without an answer past its day: the war it promised is stored, and both are told (once). */
  lapse(r, now) {
    if (!(r?.tribute && now >= r.tribute.until)) return r;
    const t = r.tribute, v = relNow(r, now, this.cfg), by = t.by, other = r.a === by ? r.b : r.a;
    const out = { ...r, state: "warning", since: t.until, warStart: v.warStart, warEnd: v.warEnd, tribute: null, offer: null, rules: WAR_RULES, calm5: 1 };
    out.hist = [...(r.hist || []), { at: t.until, by: other, kind: "lapse", text: "ما رد على الجزية" }].slice(-30);
    const bn = this.townInfo(by)?.town || "مدينة", on = this.townInfo(other)?.town || "مدينة";
    this.note(by, "war", `⏳ «${on}» ما ردت على الجزية: الحرب بينكم ${now >= v.warStart ? "بدأت" : `تبدأ بعد ${minutesText(v.warStart - now)}`}.`, { from: other });
    this.note(other, "war", `⏳ ما رديت على جزية «${bn}»: الحرب بينكم ${now >= v.warStart ? "بدأت" : `تبدأ بعد ${minutesText(v.warStart - now)}`}.`, { from: by });
    this.news("war", `⚔️ «${on}» ما دفعت جزية «${bn}»: حرب`, other);
    this.saveRel(r.a, r.b, out);
    return out;
  }
  /**
   * The owner's word (11 Dec 2026, «وينترفيل» on «حاره ابو النار»: declared by mistake): a running war (or one about to
   * start) is taken back as if never declared: peace, its declaration out of the log and the notes, its end timer gone,
   * and both free to declare again. Nothing in the bulletin. Strikes already landed stay (their repairs are as any).
   * Returns true when a war was taken back.
   */
  /**
   * «🕵️ حروب مشكوك فيها» (the owner, 11 Dec 2026): a war declared only to fill a town's two wars, so nobody else may
   * declare on it for a day. Nothing is judged here: each war of the last days with its signs, for the owner to decide.
   */
  suspectWars(now = this.now(), days = 3) {
    const H = 3600e3, out = [];
    const rels = this.db.list("rel", { since: now - (days + 2) * 24 * H, limit: 3000 }).filter((r) => r.warStart && r.warStart >= now - days * 24 * H && r.warStart <= now);
    const price = (w) => WEAPONS[w]?.price || 0;
    for (const r of rels) {
      const from = r.warStart - this.cfg.T.warning, end = Math.min(now, r.warEnd || now);
      const decl = (r.hist || []).find((h) => h.kind === "war" && h.at >= from - 60000 && h.at <= r.warStart + 60000);
      const by = decl?.by === r.a || decl?.by === r.b ? decl.by : null, to = by == null ? null : by === r.a ? r.b : r.a;
      const side = (me, other) => {
        const s = { fired: 0, landed: 0, spent: 0, first3: 0 };
        for (const o of this.db.list("op", { k1: String(me), k2: String(other), since: from - 1, limit: 5000 })) {
          if (o.status !== "done" || o.launchAt < from || o.launchAt > end || !o.result) continue;
          for (const h of o.result.hits || []) { s.fired++; s.spent += price(h.w); if (!h.intercepted && h.dmg > 0) s.landed++; if (o.launchAt < r.warStart + 3 * H) s.first3++; }
        }
        return s;
      };
      const A = side(r.a, r.b), Bs = side(r.b, r.a);
      let hurt = {}; try { hurt = this.warHurt(r); } catch { hurt = {}; }
      const after = (r.hist || []).filter((h) => h.at >= r.warStart);
      const ended = after.find((h) => ["truce", "peace", "shield"].includes(h.kind));
      const pairWars = (r.hist || []).filter((h) => h.kind === "war" && h.at >= now - 14 * 24 * H).length;
      const atk = by == null ? null : by === r.a ? A : Bs, live = ["warning", "war"].includes(relNow(r, now, this.cfg).state);
      const flags = [];
      if (atk && atk.fired === 0) flags.push("المعلن ما أطلق ولا ضربة");
      else if (atk && atk.first3 === 0 && now - r.warStart > 3 * H) flags.push("أول ٣ ساعات بدون ضربات من المعلن");
      if (atk && atk.fired > 0 && atk.spent < 15000) flags.push("صرف المعلن قليل");
      if (A.fired + Bs.fired === 0) flags.push("ما أحد ضرب الثاني");
      if (to != null && (hurt[to] || 0) < 0.01 && now - r.warStart > 3 * H) flags.push("ضرر الهدف أقل من ١٪");
      if (ended && ended.at - r.warStart < 6 * H) flags.push(ended.kind === "shield" ? "انتهت بدرع خلال ساعات" : `انتهت ب${ended.kind === "peace" ? "صلح" : "هدنة"} خلال ساعات`);
      if (pairWars >= 2) flags.push(`${pairWars} حروب بينهم بأسبوعين`);
      if (flags.length && to != null && live && this.warsOf(to, now) >= this.cfg.maxWars) flags.push("الهدف داخل حربين الحين: ما أحد يقدر يعلن عليه"); // the motive: only beside another sign (a real second war fills it too)
      out.push({ a: r.a, b: r.b, by, warStart: r.warStart, warEnd: r.warEnd, live, sideA: A, sideB: Bs, hurtA: Math.round((hurt[r.a] || 0) * 1000) / 10, hurtB: Math.round((hurt[r.b] || 0) * 1000) / 10, ended: ended ? { kind: ended.kind, at: ended.at } : null, flags });
    }
    return out.sort((x, y) => y.flags.length - x.flags.length || y.warStart - x.warStart);
  }
  cancelWar(a, b) {
    const r = this.db.get("rel", pairId(a, b)), now = this.now();
    if (!r?.warStart || !["warning", "war"].includes(relNow(r, now, this.cfg).state) || r.judged === r.warStart) return false;
    const from = (r.warStart || now) - this.cfg.T.warning - 1000;
    const out = { ...r, state: "peace", since: now, offer: null, tribute: null };
    for (const k of ["warStart", "warEnd", "rules", "fazaa", "ko", "surrender", "lapsed", "warCool"]) delete out[k];
    out.hist = (r.hist || []).filter((h) => !(h.kind === "war" && h.at >= from));
    this.saveRel(a, b, out);
    for (const [me, other] of [[a, b], [b, a]]) {
      for (const n of this.db.rowsOf(String(me))) if (n.tbl === "note" && n.k1 === String(me) && n.row.kind === "war" && n.row.at >= from && Number(n.row.from) === other) this.db.del("note", n.id);
    }
    for (const o of this.db.list("op", { k1: String(a), k2: String(b), since: from, limit: 500 }).concat(this.db.list("op", { k1: String(b), k2: String(a), since: from, limit: 500 }))) {
      if (o.status === "flying" || o.status === "queued") { o.status = "done"; o.doneAt = now; o.result = { blocked: "truce", hits: [], area: [], dmg: 0 }; this.db.put("op", o.id, o, { k1: String(o.from), k2: String(o.to), at: o.launchAt || now }); this.db.del("fly", o.id); }
    }
    const key = pairId(a, b); this.hurtCache?.delete?.(key); this.scoreCache?.clear?.(); this.koCache?.delete?.(key);
    try { this.world?.ping?.(Number(a)); this.world?.ping?.(Number(b)); } catch { /* the phones ask again anyway */ }
    return true;
  }
  /** Something the war log shows changed (a strike launched or landed, a war declared, ended or settled): the cached
   * log goes and every open game is told at once, so the log, the ranking and «تابع» follow without asking every few seconds. */
  feedChanged(...plots) {
    this.feedCache = null;
    try { this.world?.feed?.(plots.map(Number).filter(Number.isFinite)); } catch { /* live hints never stop the war */ }
  }
  saveRel(a, b, r) {
    this.feedChanged(a, b); // the world's war log and «تابع» show it at once (the owner, 11 Dec 2026)
    this.db.put("rel", pairId(a, b), r, { k1: String(Math.min(a, b)), k2: String(Math.max(a, b)), at: this.now() });
    // a war running: the server wakes at its end to judge it then (who won, the prize, a ruined town's stage)
    const live = ["warning", "war"].includes(r.state) && r.warEnd && r.judged !== r.warStart;
    if (live) this.db.put("due", `end:${pairId(a, b)}`, { id: `end:${pairId(a, b)}`, kind: "end", a: Math.min(a, b), b: Math.max(a, b), at: r.warEnd }, { at: r.warEnd });
    else this.db.del("due", `end:${pairId(a, b)}`);
    // «حرب بلا ضرب»: a war declared from 12 Dec 2026 is looked at cfg.calm.after in (an hour since 16 Dec; calmCheck)
    const calmAt = (r.warStart || 0) + (this.cfg.calm?.after || 0);
    if (live && r.calm5 && this.cfg.calm && calmAt < r.warEnd) this.db.put("due", `calm:${pairId(a, b)}`, { id: `calm:${pairId(a, b)}`, kind: "calm", a: Math.min(a, b), b: Math.max(a, b), warStart: r.warStart, at: calmAt }, { at: calmAt });
    else this.db.del("due", `calm:${pairId(a, b)}`);
  }
  /** Timers that came due: wars that ran out (judged now) and launchers ready again (the mayor is told). */
  settleDue(d, now) {
    this.db.del("due", d.id);
    if (d.kind === "end") { const r = this.db.get("rel", pairId(d.a, d.b)); if (r) this.judgeEnded(this.lapse(r, now), now); }
    else if (d.kind === "calm") this.calmCheck(d, now);
    else if (d.kind === "ready" && this.warsOf(d.plot, now)) this.readyNote(d.plot, now);
  }
  /**
   * «حرب بلا ضرب» (the owner, 12 Dec 2026; an hour since 16 Dec): cfg.calm.after into a war, neither side hurt 5%: it ends now, a draw. Nobody wins
   * or pays, no dinars, and it leaves each side's two wars (unlike a surrender or a knockout, which keep their place).
   * The usual day before the same two may go to war again stays. Returns the ended row, or null.
   */
  calmCheck(d, now) {
    const stored = this.db.get("rel", pairId(d.a, d.b));
    if (!stored?.calm5 || stored.warStart !== d.warStart || stored.judged === stored.warStart) return null;
    if (relNow(stored, now, this.cfg).state !== "war") return null;
    const hurt = this.warHurt(stored), ha = hurt[stored.a] || 0, hb = hurt[stored.b] || 0, below = this.cfg.calm.below;
    if (ha >= below || hb >= below) return null;
    const ended = { ...stored, warEnd: now, calm: { warStart: stored.warStart, at: now } };
    const out = { ...this.judge(ended, now, "calm"), state: "hostile", since: now, warCool: now + this.cfg.T.warCool, offer: null };
    out.hist = [...(stored.hist || []), { at: now, by: stored.a, kind: "draw", text: "تعادل: حرب بلا ضرب" }].slice(-30);
    this.saveRel(stored.a, stored.b, out);
    const an = this.townInfo(stored.a)?.town || "مدينة", bn = this.townInfo(stored.b)?.town || "مدينة";
    const pct = (v) => `${nf(Math.round(v * 1000) / 10)}٪`, lim = nf(Math.round(below * 100)), hrs0 = Math.round(this.cfg.calm.after / 3600e3), hrs = hrs0 === 1 ? "ساعة" : `${nf(hrs0)} ساعات`;
    for (const [p, o, mine, theirs] of [[stored.a, bn, ha, hb], [stored.b, an, hb, ha]]) this.note(p, "draw", `🤝 انتهت الحرب مع «${o}» تعادل: مرّت ${hrs} وما وصل ضرر أحد ${lim}٪ (مدينتك ${pct(mine)}، «${o}» ${pct(theirs)}). ما أحد فاز ولا دفع شي، وما تنحسب من حروبك.`, { from: p === stored.a ? stored.b : stored.a });
    this.news("draw", `🤝 انتهت الحرب بين «${an}» و«${bn}» تعادل: ${hrs} بدون ضرر يذكر`, stored.b);
    const k2 = `${pairId(stored.a, stored.b)}:${stored.warStart}`;
    this.hurtCache?.delete(k2); this.scoreCache?.delete(k2); this.koCache?.delete(k2);
    return out;
  }
  /** A request already answered (the same request id sent again) gives back the same answer. */
  once(plot, req, fn) {
    const id = cleanReq(req);
    if (!id) return { error: "no request id" };
    const key = `${plot}:${id}`, old = this.db.get("req", key);
    if (old) return old.res;
    const res = fn();
    if (!res.error) this.db.put("req", key, { res }, { k1: String(plot), at: this.now() });
    return res;
  }
  /** The shield the mayor bought (a week of al-Jouf, once a month): nothing lands on the town. Returns the end time or 0. */
  shieldUntil(info, now = this.now()) {
    const sh = this.acct(info.plot).shield;
    if (!(sh && sh.until > now) || this.penaltyNow(info.plot, now)) return 0; // a punished town's shield protects nothing in its two days
    return sh.until;
  }
  /** The bought shield as the town's own panel shows it. */
  shieldView(info, a, now) {
    const sh = a.shield || null, era = info ? info.snap.era || info.era || 0 : 0;
    return { until: sh && sh.until > now ? sh.until : 0, next: sh ? sh.at + this.cfg.T.shieldEvery : 0, price: shieldPrice(era, this.cfg), last: this.cfg.T.shieldLast };
  }
  buyShield(body, me) {
    const now = this.now(), info = this.townInfo(me.plot);
    if (!info?.snap.list.length) return { error: "زامن مدينتك أول (افتحها شوي)" };
    const a = this.acct(me.plot);
    { const pn = this.penaltyNow(me.plot, now); if (pn) return { error: `⚖️ مدينتك تحت عقوبة الإدارة (${pn.P.why}): ما تقدر ترفع درع الحماية لين ${minutesText(pn.end - now)}، والدرع اللي عندك ما يحميك بهالفترة.` }; }
    if (a.shield && a.shield.until > now) return { error: `الدرع شغال: باقي ${minutesText(a.shield.until - now)}` };
    if (a.shield && now < a.shield.at + this.cfg.T.shieldEvery) return { error: `الدرع ينفتح لك بعد ٤ أيام من نهايته: تقدر بعد ${minutesText(a.shield.at + this.cfg.T.shieldEvery - now)}` };
    const price = shieldPrice(info.snap.era || info.era || 0, this.cfg);
    if (this.available(info, a) < price) return { error: "ما يكفي المال" };
    a.shield = { at: now, until: now + this.cfg.T.shieldLast };
    const c = this.charge(me.plot, a, price, "درع الحماية");
    this.saveAcct(me.plot, a);
    this.note(me.plot, "shield", `🛡️ رفعت درع الحماية: ما ينضرب فيك شي لمدة ${minutesText(this.cfg.T.shieldLast)} (٣ أيام). إذا هاجمت أحد ينكسر.`, {}, false);
    // a shield ends every war of the town at once (the owner, 28 Nov 2026): no winner and no loser, nobody pays.
    // The other side may declare a new war once the shield is down (not before), and only by declaring it again.
    for (const r0 of this.db.list("rel", { either: String(me.plot) })) {
      const r = this.lapse(r0, now), v = relNow(r, now, this.cfg), other = r.a === me.plot ? r.b : r.a;
      if (!["warning", "war"].includes(v.state)) continue;
      const out = { ...this.judge({ ...r, ...v }, now, "shield"), state: "hostile", since: now, warEnd: now, warCool: a.shield.until, offer: null };
      out.hist = [...(r.hist || []), { at: now, by: me.plot, kind: "shield", text: "رفع الدرع: انتهت الحرب بدون فوز ولا خسارة" }].slice(-30);
      this.saveRel(r.a, r.b, out);
      const on = this.townInfo(other)?.town || "مدينة";
      this.note(other, "shield", `🛡️ «${info.town}» رفعت درع الحماية: انتهت الحرب بينكم بدون فوز ولا خسارة. تقدر تعلن عليها حرب جديدة بعد ما يخلص الدرع (باقي ${minutesText(a.shield.until - now)}).`, { from: me.plot });
      this.note(me.plot, "shield", `🛡️ انتهت حربك مع «${on}» بدون فوز ولا خسارة، لأنك رفعت الدرع.`, { from: other }, false);
    }
    this.news("shield", `🛡️ «${info.town}» رفعت درع الحماية`, me.plot);
    return { ok: true, shield: this.shieldView(info, a, now), charge: c };
  }
  /** ساعة الصفر: before it, no war is declared, no tribute asked, no strike launched. Why not, or "". */
  notOpen(now) {
    const at = this.world?.openAt?.() || 0;
    return now < at ? `⏳ الحرب ما بدأت: ساعة الصفر بعد ${minutesText(at - now)}` : "";
  }
  /** «هدنة عامة»: a truce for everyone (after a maintenance): no new war, tribute, threat or strike until it ends. */
  calm(now) {
    const at = this.world?.calmUntil?.() || 0;
    return now < at ? `🕊️ هدنة عامة بعد الصيانة: ما فيه حرب ولا ضربات، تنتهي بعد ${minutesText(at - now)}` : "";
  }
  /** «هدنة عامة» until the owner lifts it: no new war of any kind; the wars already running go on to their end. */
  /** A penalty's two days: { start, end }, waiting: true while a council truce still runs (then they move with it). */
  penaltyWindow(now = this.now(), P = PENALTY) {
    const row = this.db.get("jmeta", P.id);
    if (row?.start) return { start: row.start, end: row.start + P.ms };
    let from = P.from || row?.from;
    if (!from) { from = now; this.db.put("jmeta", P.id, { from }, { at: now }); } // «from now»: the moment the server first looks
    const truceEnd = Math.max(from, ...this.db.list("cprop", {}).filter((p) => p.kind === "truce" && p.status === "passed" && p.effectEnd > from).map((p) => p.effectEnd));
    if (now < truceEnd || this.councilOn?.("truce", now)) return { start: truceEnd, end: truceEnd + P.ms, waiting: true };
    this.db.put("jmeta", P.id, { start: truceEnd }, { at: now }); // the truce is over: the two days are fixed from its end
    return { start: truceEnd, end: truceEnd + P.ms };
  }
  /** The penalty a town is serving now ({ P, end }), or null. */
  penaltyNow(plot, now = this.now()) {
    for (const P of PENALTIES) {
      if (!P.plots.includes(Number(plot))) continue;
      const w = this.penaltyWindow(now, P);
      if (!w.waiting && now >= w.start && now < w.end) return { P, end: w.end };
    }
    return null;
  }
  /** A punished town, in its two days: why it may not start a war, or "". */
  penaltyBlock(plot, now = this.now()) {
    const pn = this.penaltyNow(plot, now);
    return pn ? `⚖️ مدينتك تحت عقوبة الإدارة (${pn.P.why}): ما تقدر تعلن حرب ولا تطلب إتاوة لين ${minutesText(pn.end - now)}. اللي يعلن عليك تقدر تهجم عليه.` : "";
  }
  /** Was this war declared in the two days of a penalty of this town (any punished town of the war when plot is left out)? */
  penaltyWar(r, plot = null) {
    if (!r?.warStart) return false;
    const declared = r.warStart - this.cfg.T.warning;
    return PENALTIES.some((P) => {
      if (!(plot == null ? P.plots.includes(r.a) || P.plots.includes(r.b) : P.plots.includes(Number(plot)))) return false;
      const w = this.penaltyWindow(this.now(), P);
      return !w.waiting && declared >= w.start && declared < w.end;
    });
  }
  truceAll() {
    if (!this.world?.truceAll?.()) return "";
    const end = this.world.truceEnd?.() || 0;
    return end ? `🕊️ هدنة عامة: ما فيه حروب جديدة لين تخلص الهدنة، بعد ${minutesText(Math.max(60000, end - this.now()))}.` : "🕊️ هدنة عامة: ما فيه حروب جديدة لين يعلن المطور نهايتها. الحروب المفتوحة تكمل لين تخلص.";
  }
  /** Wars (and declared warnings) a town is in now. */
  // a war given up («🏳️ استسلم») still counts among the town's wars until its own end (the owner, 5 Dec 2026): the winner
  // does not free a place for a new war on someone else
  /** «صامد»: wars on this town that the other side started (a war this town declared does not count). */
  besieged(plot, now) {
    const n = this.db.list("rel", { either: String(plot) }).filter((r) => ["warning", "war"].includes(relNow(this.lapse(r, now), now, this.cfg).state)).filter((r) => { const s = this.starterOf(r); return s != null && s !== plot; }).length;
    return n >= (this.cfg.besieged?.from || 99);
  }
  /**
   * «🛠️ أصلح المدينة» (the owner's panel, 9 Dec 2026): war damage off the server's copy (the buildings stand again), rubble cleared
   * (the land empty), and a note the game reads to mend the wear (cond back to 100). Refused while the town is in a war.
   */
  adminFix(plot, opts = {}, text = "", now = this.now()) {
    plot = Number(plot);
    if (!this.townInfo(plot)) return { error: "ما لقيت المدينة" };
    // at war: the owner is asked first (the owner, 9 Dec 2026), then sends it again with force
    const foes = this.db.list("rel", { either: String(plot) }).filter((r) => ["warning", "war"].includes(relNow(this.lapse(r, now), now, this.cfg).state)).map((r) => this.townInfo(r.a === plot ? r.b : r.a)?.town || "مدينة");
    if (foes.length && !opts.force) return { atWar: foes };
    const wear = !!opts.wear, war = !!opts.war, rubble = !!opts.rubble;
    if (!wear && !war && !rubble) return { error: "اختر وش ينصلح" };
    let hits = 0, piles = 0;
    for (const r of this.db.list("dmg", { k1: String(plot), limit: DMG_ALL })) {
      if (r.flat ? !rubble : !war) continue;
      if (r.flat) { // rubble: cleared at once, as if paid for (the game razes it: the land is empty, the owner 9 Dec 2026)
        if (this.rubbleDone(r, now)) continue;
        this.db.put("dmg", `${plot}:${r.x}:${r.y}`, { ...r, clr: { start: now - 1, end: now } }, { k1: String(plot), at: r.at || now });
        piles++;
      } else { this.db.del("dmg", `${plot}:${r.x}:${r.y}`); hits++; }
    }
    this.scoreCache?.clear?.();
    const what = [wear && "التآكل", war && "ضرر الحرب", rubble && "الركام"].filter(Boolean).join(" و");
    const a = this.acct(plot);
    if (a.demote) { try { if (this.restoreIfRepaired(plot, a, now)) this.saveAcct(plot, a); } catch { /* lifted on its next visit */ } }
    this.fine(plot, 0, `🛠️ تصليح من إدارة الجوف: ${what}`, `🛠️ إدارة الجوف صلّحت مدينتك (${what})${text ? ` · «${text}»` : ""}`, "fixtown", { wear, war, rubble, text });
    return { ok: true, town: this.townInfo(plot)?.town || "", hits, piles };
  }
  warsOf(plot, now) { return this.db.list("rel", { either: String(plot) }).filter((r) => ["warning", "war"].includes(relNow(this.lapse(r, now), now, this.cfg).state) || r.surrender?.until > now || r.ko?.until > now).length; }
  /**
   * حماية الغايب: an owner away (no game open for a while) takes only so many hits in a window, unless the town
   * attacked someone itself in that time. Returns why a strike stops here, or "".
   */
  awayBlock(info, now) {
    if (!this.cfg.awayOn) return ""; // off since 28 Nov 2026 (the owner): the defences and the deputy fight for the owner away
    if (now - (info.updated || 0) <= this.cfg.away) return "";
    if (now - (this.acct(info.plot).lastAttack || 0) < this.cfg.caps.awayWindow) return "";
    const hits = this.db.list("hit", { k1: String(info.plot) }).filter((h) => now - h.at < this.cfg.caps.awayWindow);
    return hits.length >= this.cfg.caps.awayMax ? "صاحب المدينة غايب وأخذت حدها من الضربات: محمية لين يرجع" : "";
  }
  /** A launcher fired: its next ready time, longer for every launch it made in the last hour (no endless barrage). */
  profileFast(plot) { const l = this.sovLevel(plot, "defmin"); return l ? 1 - SOV.defmin.reload[l - 1] : 1; }
  reloadAfter(a, key, minutes, now) {
    a.fired ||= {};
    const recent = (a.fired[key] || []).filter((t) => now - t < this.cfg.T.heat);
    recent.push(now); a.fired[key] = recent;
    const fast = a.plot != null ? this.profileFast(a.plot) : 1; // وزارة الدفاع: launchers ready sooner
    return now + minutes * 60000 * fast * (1 + 0.5 * Math.min(this.cfg.heatMax ?? Infinity, recent.length - 1));
  }
  /**
   * Weapons ready again: a note in the log always; on the phone only when the mayor is out of the game (no sync for
   * a few minutes) and at most once an hour, with the time left of the war that ends first (the owner, 28 Nov 2026).
   */
  readyNote(plot, now) {
    const info = this.townInfo(plot), a = this.acct(plot), away = info && now - (info.updated || 0) > 3 * 60000, push = away && now - (a.readyPush || 0) >= 3600000;
    const ends = this.db.list("rel", { either: String(plot) }).map((r) => relNow(r, now, this.cfg)).filter((v) => v.state === "war" && v.warEnd > now).map((v) => v.warEnd);
    const left = ends.length ? ` وحربك باقي لها ${minutesText(Math.min(...ends) - now)}.` : "";
    if (push) { a.readyPush = now; this.saveAcct(plot, a); }
    this.note(plot, "ready", `🚀 أسلحتك جاهزة: منصاتك وقواعدك تقدر تطلق الحين.${left}`, {}, push);
  }
  /** Once every launcher that fired is ready again, the mayor is told (one reminder per town, the latest). */
  remindReady(plot, a, now) {
    const at = Math.max(0, ...Object.values(a.reload || {}).filter((t) => t > now));
    if (at > now) this.db.put("due", `ready:${plot}`, { id: `ready:${plot}`, kind: "ready", plot: Number(plot), at }, { at });
  }
  /** Attacking breaks the attacker's own shield (a shield is for staying out of the fight). */
  breakShield(plot, a, now) {
    a.lastAttack = now; // and ends the town's protection while away
    if (!(a.shield && a.shield.until > now)) return;
    const until = a.shield.until;
    a.shield.until = now;
    this.note(plot, "shield", "🛡️ انكسر درعك لأنك هاجمت.", {}, false);
    // the wars the shield ended may be declared again now (they waited for the shield's end)
    for (const r of this.db.list("rel", { either: String(plot) })) if (r.warCool === until) this.saveRel(r.a, r.b, { ...r, warCool: now });
  }


  // ---------- the entry point ----------
  /** me: the signed-in player { name, plot, created }. Returns a plain object (sent as JSON). */
  handle(action, body, me) {
    this.settle();
    if (me.plot == null) return { error: "no town" };
    if (devShielded(action, body, me)) return { error: DEV_SAFE };
    switch (action) {
      case "state": return this.state(body, me);
      case "trade": return this.tradeMarket(body, me);
      case "ally": case "jstate": case "spend": case "mine": case "council": case "councilview": case "dinarlog": case "tg": case "fac": case "market": case "mbuy": case "fortup": case "bounty": return this.joufHandle(action, body, me);
      case "buy": return this.once(me.plot, body.req, () => this.buy(body, me));
      case "rel": return this.once(me.plot, body.req, () => this.relAct(body, me));
      case "launch": return this.once(me.plot, body.op, () => this.launch(body, me));
      case "salvo": return this.once(me.plot, body.op, () => this.salvo(body, me));
      case "navy": return this.once(me.plot, body.op, () => this.navyFire(body, me));
      case "portsea": return this.portSea(body, me);
      case "port": return this.once(me.plot, body.req, () => this.portAct(body, me));
      case "air": return body.kind === "sortie" ? this.once(me.plot, body.op, () => this.airAct(body, me)) : this.once(me.plot, body.req, () => this.airAct(body, me));
      case "spy": return this.once(me.plot, body.req, () => this.spyAct(body, me));
      case "op": return this.opView(String(body.op || ""), me);
      case "repair": return this.once(me.plot, body.req, () => this.repair(body, me));
      case "clear": return this.once(me.plot, body.req, () => this.clearRubble(body, me));
      case "settings": return this.settings(body, me);
      case "shield": return this.once(me.plot, body.req, () => this.buyShield(body, me));
      case "stakes": return this.stakes(Math.round(Number(body.other)), me);
      case "feed": return this.feed();
      case "opwatch": return this.opWatch(String(body.op || ""));
      case "enemy": return { view: this.enemyView(me, Math.round(Number(body.plot))) };
      case "watch": return this.watch(Math.round(Number(body.plot)), me);
      case "aim": return this.aim(Math.round(Number(body.to)), me);
      default: return { error: "not found" };
    }
  }

  /**
   * The fronts of al-Jouf for everyone (the world map shows them): only who fights whom, since when and how many
   * strikes landed each way. Never budgets, weapons or defences.
   */
  fronts() {
    this.settle();
    const now = this.now(), out = [];
    for (const r0 of this.db.list("rel", {})) {
      const r = this.judgeEnded(this.lapse(r0, now), now), v = relNow(r, now, this.cfg);
      if (!["warning", "war", "truce"].includes(v.state) && !r.tribute) continue;
      const landed = (from, to) => this.db.list("op", { k1: String(from), k2: String(to), limit: 200 }).filter((o) => o.status === "done" && o.launchAt >= (v.warStart || 0) - this.cfg.T.warning && o.result?.dmg > 0).length;
      const started = [...(r.hist || [])].reverse().find((h) => ["war", "refuse", "lapse"].includes(h.kind));
      out.push({ a: r.a, b: r.b, state: v.state, by: started?.kind === "war" ? started.by : null, tribute: !!r.tribute, warStart: v.warStart || 0, warEnd: v.warEnd || 0, truceEnd: v.truceEnd || 0, hitsA: landed(r.a, r.b), hitsB: landed(r.b, r.a) });
    }
    return out;
  }

  /** Every attack in the air over al-Jouf, for the map (public, like the fronts): who at whom, when it left and lands, what kind. */
  flights() {
    const now = this.now(), out = [];
    for (const f of this.db.list("fly", { since: now, limit: 200 })) {
      const o = this.db.get("op", f.id);
      if (!o || o.status !== "flying" || o.anon) continue; // «B-52»: never on anyone's map
      const ws = Object.keys(o.load || {});
      out.push({ id: o.id, from: o.from, to: o.to, launchAt: o.launchAt, arriveAt: o.arriveAt, kind: ws.some((w) => WEAPONS[w]?.kind === "missile") ? "missile" : "drone", heavy: ws.some(isHeavy) });
    }
    return out;
  }
  /**
   * «🧾 حساب التعويض» (the owner, 8 Dec 2026): the strikes of one town on another that were aimed at a spot its earlier
   * strikes (or anyone's) had already left as rubble. While a town had more than 500 damage rows the oldest rubble was
   * read as whole buildings, so the attacker saw it standing and struck it again. Read only: the owner sends the gift.
   */
  compAudit(from, to) {
    const ops = this.db.list("op", { k2: String(to), limit: DMG_ALL }).filter((o) => o.status === "done" && o.result).sort((p, q) => (p.arriveAt || 0) - (q.arriveAt || 0));
    const cleared = new Map(this.db.list("dmg", { k1: String(to), limit: DMG_ALL }).filter((r) => r.flat && r.clr).map((r) => [`${r.x}:${r.y}`, r.clr.start]));
    const rubble = new Map(), list = [], era = this.townInfo(from)?.era || 0;
    let strikes = 0, cost = 0, weapons = {}, splash = 0;
    for (const o of ops) {
      const at = o.arriveAt || o.launchAt || 0, k = `${o.x}:${o.y}`, area = o.result.area || [];
      const gone = (key) => rubble.has(key) && !(cleared.has(key) && cleared.get(key) < at);
      if (o.from === from) {
        strikes++;
        splash += area.filter((a) => `${a.x}:${a.y}` !== k && gone(`${a.x}:${a.y}`)).length;
        if (gone(k)) {
          const c = Math.round(Object.entries(o.load || {}).reduce((n, [w, q]) => n + (WEAPONS[w] ? (q || 0) * (weaponPrice(w, era) + weaponFee(w, era)) : 0), 0)); // the weapon and its launch fee, at the attacker's stage
          for (const [w, q] of Object.entries(o.load || {})) if (q) weapons[w] = (weapons[w] || 0) + q;
          cost += c;
          list.push({ id: o.id, at, x: o.x, y: o.y, bname: o.bname || "", load: Object.fromEntries(Object.entries(o.load || {}).filter(([, q]) => q).map(([w, q]) => [WEAPONS[w]?.name || w, q])), cost: c, since: rubble.get(k) });
        }
      }
      for (const a of area) if (a.flat && !rubble.has(`${a.x}:${a.y}`)) rubble.set(`${a.x}:${a.y}`, at);
    }
    const names = Object.fromEntries(Object.entries(weapons).map(([w, q]) => [WEAPONS[w]?.name || w, q]));
    return { from, to, fromTown: this.townInfo(from)?.town || "", toTown: this.townInfo(to)?.town || "", strikes, wasted: list.length, cost, weapons: names, splash, list: list.reverse().slice(0, 300) };
  }
  /**
   * «سجل حروب الجوف» (the owner, 28 Nov 2026): every town sees the strikes between all towns, newest first, and the
   * wars declared and ended. Only what the bulletin and «تابع» already show anyone: towns, weapons, the target, the
   * result and the dead; never budgets, fees or launchers. Kept 15 seconds (everyone's open log asks for it).
   */
  feed() {
    const now = this.now();
    if (this.feedCache && now - this.feedCache.at < 15000) return this.feedCache.res;
    const ops = this.db.list("op", { limit: 120 }).filter((o) => o.from != null && o.to != null).slice(0, 80).map((o) => this.anonOp(o)).map((o) => ({
      kind: "op", at: o.status === "done" ? o.doneAt || o.arriveAt : o.launchAt, id: o.id, salvo: o.salvo || null, from: o.from, to: o.to, fromTown: o.fromTown, toTown: o.toTown,
      bname: o.bname, load: o.load, status: o.status, launchAt: o.launchAt, arriveAt: o.arriveAt,
      result: o.status === "done" && o.result ? { dmg: o.result.dmg || 0, blocked: o.result.blocked || "", flat: o.result.flat || 0, n: (o.result.area || []).length, dead: o.result.dead || 0, hurt: o.result.hurt || 0, stopped: (o.result.hits || []).filter((h) => h.intercepted).length, shots: (o.result.hits || []).length } : null
    }));
    const KINDS = new Set(["war", "victory", "draw", "shield", "truce", "peace", "refuse", "lapse", "paid"]), events = [];
    for (const r of this.db.list("rel", {})) {
      const name = (p) => this.townInfo(p)?.town || "مدينة";
      for (const h of (r.hist || []).slice(-10)) if (KINDS.has(h.kind) && now - h.at < 7 * 24 * 3600000) {
        const by = h.by, other = by === r.a ? r.b : r.a;
        events.push({ kind: h.kind, at: h.at, by, other, byTown: name(by), otherTown: name(other), prize: h.kind === "victory" ? h.prize ?? r.result?.prize ?? 0 : 0 });
      }
    }
    const items = [...ops, ...events].sort((x, y) => y.at - x.at).slice(0, 100);
    const res = { now, items };
    this.feedCache = { at: now, res };
    return res;
  }

  /**
   * «🎬 شوف الضربة» from the war log: one strike that has landed (and the rest of its salvo), for anyone, with what
   * the scene needs (the same public fields as «تابع»: never fees, launchers or budgets).
   */
  opWatch(id) {
    const o = this.db.get("op", id);
    if (!o || o.status !== "done" || !o.result) return { error: "الضربة ما عادت موجودة بالسجل" };
    const pub = (x) => ({
      id: x.id, salvo: x.salvo || null, from: x.from, to: x.to, fromTown: x.fromTown, toTown: x.toTown, x: x.x, y: x.y, bname: x.bname, load: x.load,
      launchAt: x.launchAt, arriveAt: x.arriveAt, doneAt: x.doneAt || 0, status: x.status, detected: x.detected, side: "watch",
      result: { hits: x.result.hits, area: x.result.area, dmg: x.result.dmg, blocked: x.result.blocked, before: x.result.before, after: x.result.after, state: x.result.state, flat: x.result.flat || 0,
        displaced: x.result.displaced || 0, dead: x.result.dead || 0, hurt: x.result.hurt || 0, airdef: x.result.airdef || 0 }
    });
    const ops = o.salvo ? this.db.list("op", { k1: String(o.from), k2: String(o.to), limit: 80 }).filter((x) => x.salvo === o.salvo && x.status === "done" && x.result) : [o];
    return { op: pub(this.anonOp(o)), ops: ops.sort((p, q) => (p.id < q.id ? -1 : 1)).map((x) => pub(this.anonOp(x))), now: this.now() };
  }

  /**
   * «تابع»: the strikes landing on a town at war, for anyone watching from outside (what the scene needs, the
   * same as any visitor could see of the damage): the last half hour, and those still in the air.
   */
  watch(plot, me) {
    const info = this.townInfo(plot);
    if (!info) return { error: "ما لقيت المدينة" };
    const now = this.now();
    const ops = this.db.list("op", { k2: String(plot), limit: 60 }).filter((o) => o.status === "flying" || now - (o.doneAt || 0) < 30 * 60000).map((o) => this.anonOp(o, me.plot)).map((o) => ({
      id: o.id, salvo: o.salvo || null, from: o.from, to: o.to, fromTown: o.fromTown, toTown: o.toTown, x: o.x, y: o.y, bname: o.bname, load: o.load,
      launchAt: o.launchAt, arriveAt: o.arriveAt, doneAt: o.doneAt || 0, status: o.status, detected: o.detected, side: "watch",
      result: o.status === "done" ? { hits: o.result.hits, area: o.result.area, dmg: o.result.dmg, blocked: o.result.blocked, displaced: o.result.displaced || 0, dead: o.result.dead || 0, hurt: o.result.hurt || 0, airdef: o.result.airdef || 0 } : null
    }));
    const war = this.db.list("rel", { either: String(plot) }).some((r) => ["warning", "war"].includes(relNow(this.lapse(r, now), now, this.cfg).state));
    return { town: info.town, war, ops, now, mine: plot === me.plot };
  }

  // ---------- reading ----------
  /**
   * Before declaring war: what the war is worth to each side as things stand (the owner, 28 Nov 2026): what this town
   * takes if the other is hurt more, and what it pays if it is. Only these two amounts, never the other's budget.
   */
  stakes(other, me) {
    const mine = this.townInfo(me.plot), them = this.townInfo(other);
    if (!mine || !them || other === me.plot) return { error: "ما لقيت المدينة" };
    return { win: warPrize(this.available(them, this.acct(other)), this.cfg), lose: warPrize(this.available(mine, this.acct(me.plot)), this.cfg), share: this.cfg.prize, hours: Math.round(this.cfg.T.war / 3600000), ruin: this.cfg.ruin, dinarWait: this.dinarWait(me.plot, other) };
  }
  /** How long (ms) before a win over `other` gives dinars again (JOUF.winAgainMs after the last one; 0 = it gives them now). */
  dinarWait(plot, other, now = this.now()) {
    const last = this.acct(plot).dwin?.[other] || 0, again = JOUF.winAgainMs || 0;
    return last && again ? Math.max(0, last + again - now) : 0;
  }
  /**
   * «وقت الهجوم» (the owner, 13 Dec 2026): while an enemy is in my town choosing targets, or his strikes fly to it,
   * my military buildings can't be stored, moved or torn down. His game says so every 30 s while it targets.
   */
  aim(to, me) {
    if (!Number.isFinite(to) || to === me.plot) return { error: "bad" };
    const now = this.now(), r = this.db.get("rel", pairId(me.plot, to));
    if (!r || relNow(r, now, this.cfg).state !== "war") return { ok: false };
    this.db.put("aim", `${to}:${me.plot}`, { to, by: me.plot, until: now + (this.cfg.aimHold || 75000) }, { k1: String(to), at: now });
    this.world?.ping?.(to); // his game learns at once, and keeps the lock while the aiming goes on
    return { ok: true };
  }
  /** Until when this town is under attack (0: it is not): someone aiming at it, or strikes on their way. */
  underAttack(plot, now) {
    let until = 0;
    for (const a of this.db.list("aim", { k1: String(plot) })) {
      if (a.until > now) until = Math.max(until, a.until);
      else this.db.del("aim", `${a.to}:${a.by}`);
    }
    for (const o of this.db.list("op", { k2: String(plot), since: now - 6 * 3600e3, limit: 200 })) if ((o.status === "flying" || o.status === "queued") && o.arriveAt > now) until = Math.max(until, o.arriveAt);
    return until;
  }
  state(body, me) {
    // what this town's game has applied (the bills and gifts up to this number): the owner's panel shows a gift as arrived
    { const a0 = this.acct(me.plot), seen = Math.round(Number(body.seq) || 0); if (seen > (a0.seenSeq || 0)) { a0.seenSeq = seen; this.saveAcct(me.plot, a0); } }
    const now = this.now(), info = this.townInfo(me.plot), a = this.acct(me.plot);
    if (a.demote && this.restoreIfRepaired(me.plot, a, now)) this.saveAcct(me.plot, a);
    const p = info ? this.profileOf(info) : milProfile([]);
    const rels = this.db.list("rel", { either: String(me.plot) }).map((r0) => {
      const r = this.judgeEnded(this.lapse(r0, now), now), other = r.a === me.plot ? r.b : r.a, o = this.townInfo(other), v = relNow(r, now, this.cfg);
      let live = ["warning", "war"].includes(v.state) ? this.hurtNow(r, now) : null;
      if (live && v.state === "war") { const done = this.koScan(r, live, now); if (done) return { other, town: o?.town || "مدينة", owner: o?.owner || "", era: o?.era || 0, money: undefined, ...relNow(done, now, this.cfg), hist: (done.hist || []).slice(-20), chat: (done.chat?.lines || []).slice(-40), chatOpen: !!done.chat?.open, lastSay: undefined, lastThreat: undefined, hurt: null, result: done.result || null }; }
      return { other, town: o?.town || "مدينة", owner: o?.owner || "", era: o?.era || 0, money: undefined, ...v, hist: (r.hist || []).slice(-20), chat: (r.chat?.lines || []).slice(-40), chatOpen: !!r.chat?.open, lastSay: undefined, lastThreat: undefined,
        hurt: live ? { me: live[me.plot] || 0, them: live[other] || 0 } : null, result: r.result || null, dinarWait: this.dinarWait(me.plot, other, now) };
    }).filter((r) => r.state !== "peace" || r.hist.length || r.chat.length);
    for (const c of this.cupRels(me.plot)) { const i = rels.findIndex((r) => r.other === c.other); if (i >= 0) rels.splice(i, 1); rels.push(c); } // a live cup match: its towns as wars
    const ops = this.db.list("op", { either: String(me.plot), limit: 40 }).map((o) => this.opPublic(o, me));
    const notes = this.db.list("note", { k1: String(me.plot), limit: 60 }); // the newest 60 (the game knows which it has seen)
    const charges = this.db.list("charge", { k1: String(me.plot) }).filter((c) => c.seq > (Number(body.seq) || 0)).sort((x, y) => x.seq - y.seq);
    const dmg = [...this.damage(me.plot).values()], cleared = this.cleared(me.plot, info?.snap.list || null);
    const food = this.foodTown(info, true, body.foodStarter === true);
    return {
      now, arsenal: a.arsenal, caps: capacity(p), settings: { ...a.settings, budget: deputyBudget(a.settings, info?.snap.era || info?.era || 0, this.cfg) }, reload: a.reload, seq: a.seq,
      profile: { hq: p.hq, bases: p.bases, pads: p.pads, radars: p.radars, airdefs: p.airdefs, forts: p.forts, armory: p.armory, airbase: p.airbase, era: p.era },
      openAt: (this.world?.shownOpenAt || this.world?.openAt)?.() || 0, truceAll: !!this.world?.truceAll?.(), truceEnd: this.world?.truceEnd?.() || 0, medals: this.medals(), cycleDone: this.lastCycle?.() || null, rels, ops, notes, charges, damage: dmg.map(({ by, ...d }) => d), cleared, shield: info ? this.shieldUntil(info, now) : 0, shieldBuy: this.shieldView(info, a, now),
      cityMilestoneSeq: a.cityMilestoneSeq || 0,
      cupBack: this.cupBack(me.plot),
      foodCoverage: food?.coverage ?? 100,
      foodStats: this.foodStats(food, a),
      foodBonus: this.marketFoodBonus(me.plot),
      layout: (({ key, steps } = {}) => key ? { key, steps } : null)(this.db.get("lay", String(me.plot)) || {}),
      size: info?.snap.n || 0, // the map the server's copy of the town is on: the game places damage only when it is the same
      demote: a.demote || null, ruin: info ? Math.round(this.ruinNow(me.plot).share * 1000) / 1000 : 0, ruinAt: this.cfg.ruin, prizeShare: this.cfg.prize,
      besieged: this.besieged(me.plot, now), attacked: this.underAttack(me.plot, now),
      intercept: (() => { const plus = this.allyRadarBonus(me.plot) + this.intelBonus(me.plot) + (this.besieged(me.plot, now) ? this.cfg.besieged.intc : 0); return Object.fromEntries(WEAPON_IDS.map((w) => [w, interceptChance(p, w) ? Math.min(stopMax(w, 0.97), interceptChance(p, w) + plus) : 0])); })(),
      jouf: this.joufState(me, now), air: this.airState(me), port: this.portState(me), spy: this.spyState(me, now)
    };
  }
  /** War damage of any town (for visitors and the town itself). */
  publicDamage(plot) {
    this.settle();
    return [...this.damage(plot).values()].map((r) => ({ x: r.x, y: r.y, bid: r.bid, wd: r.wd, rep: r.rep || null, flat: !!r.flat, clr: r.clr || null }))
      .concat(this.cleared(plot).map((r) => ({ ...r, wd: 0, gone: true })));
  }
  opPublic(o, me) {
    const mine = o.from === me.plot;
    return { ...this.anonOp(o, me.plot), side: mine ? "out" : "in", result: o.status === "done" ? o.result : null };
  }
  opView(id, me) {
    const o = this.db.get("op", id);
    if (!o || (o.from !== me.plot && o.to !== me.plot)) return { error: "no such operation" };
    return { op: this.opPublic(o, me), now: this.now() };
  }
  /** What another town looks like to my command (for the strike panel): defence known only with a good radar. */
  enemyView(me, plot) {
    const info = this.townInfo(plot);
    if (!info) return null;
    const myInfo = this.townInfo(me.plot), mp = myInfo ? this.profileOf(myInfo) : milProfile([]);
    const p = this.profileOf(info);
    const radar = mp.radars.filter((r) => r.wd < 85).sort((x, y) => y.lvl - x.lvl)[0];
    return { known: !!radar && radar.lvl >= 1, airdefs: p.airdefs.length, bestAirdef: p.airdefs.reduce((n, x) => Math.max(n, x.lvl + 1), 0), radar: p.radars.length > 0 };
  }

  // ---------- buying ----------
  buy(body, me) {
    const info = this.townInfo(me.plot);
    if (!info?.snap.list.length) return { error: "زامن مدينتك أول (افتحها شوي)" };
    const a = this.acct(me.plot), p = this.profileOf(info);
    if (!p.hq) return { error: "ابنِ مركز القيادة العسكرية أول" };
    if (p.hq.wd >= 85) return { error: "مركز القيادة متعطل: أصلحه أول" };
    const kind = String(body.kind || ""), n = Math.max(1, Math.min(12, Math.round(Number(body.n) || 1)));
    const caps = capacity(p);
    let price, room;
    if (kind === "intc") {
      if (!p.airdefs.length && !p.forts.length) return { error: "تحتاج بطارية دفاع جوي أو منظومة الحصن" };
      price = this.cfg.interceptor.price; room = caps.intc - a.arsenal.intc;
    } else {
      if (WEAPONS[kind]?.plane) return { error: "قنابل الطيارات ما تنباع: تطلع مع الطيارة" };
      if (WEAPONS[kind]?.navy) return { error: "صواريخ الميناء الحربي ما تنباع: تطلقها سفنه" };
      if (WEAPONS[kind]?.state) { const no = this.stateShopBlocker(me.plot, a, kind); if (no) return { error: no }; } // a state with its factory (the owner, 4 Dec 2026)
      const why = weaponBlocker(p, kind);
      if (why) return { error: why };
      price = weaponPrice(kind, p.era);
      const drones = kindSum(a.arsenal, "drone"), missiles = kindSum(a.arsenal, "missile");
      room = WEAPONS[kind].kind === "drone" ? caps.drones - drones : caps.missiles - missiles;
    }
    if (room < n) return { error: room > 0 ? `المكان يكفي ${nf(room)} بس` : kind !== "intc" && caps.open ? `وصلت الحد: ${nf(WEAPONS[kind].kind === "drone" ? caps.drones : caps.missiles)} ${WEAPONS[kind].kind === "drone" ? "مسيّرة" : "صاروخ"}` : "المخزن مليان: طوّر أو ابنِ مستودع ذخائر" };
    const cost = price * n, dn = kind !== "intc" && WEAPONS[kind].state ? (WEAPONS[kind].dinar || 0) * n : 0;
    if (this.available(info, a) < cost) return { error: "ما يكفي المال" };
    if ((a.dinar || 0) < dn) return { error: `تحتاج ${nf(dn)} دينار (عندك ${nf(a.dinar || 0)})` };
    a.arsenal[kind] = (a.arsenal[kind] || 0) + n;
    const c = this.charge(me.plot, a, cost, `شراء ${nf(n)} ${kind === "intc" ? this.cfg.interceptor.name : WEAPONS[kind].name}`);
    if (dn) this.addDinar(me.plot, -dn, `شراء ${nf(n)} ${WEAPONS[kind].name}`, a, false);
    this.saveAcct(me.plot, a);
    return { ok: true, arsenal: a.arsenal, charge: c };
  }

  settings(body, me) {
    const a = this.acct(me.plot);
    a.settings = { repair: !!body.repair, refill: !!body.refill, budget: Math.max(0, Math.min(200000, Math.round(Number(body.budget) || 0))), set: true };
    this.saveAcct(me.plot, a);
    return { ok: true, settings: a.settings };
  }

  // ---------- relations ----------
  relAct(body, me) {
    const other = Math.round(Number(body.other)), act = String(body.act || ""), now = this.now();
    const mine = this.townInfo(me.plot), them = this.townInfo(other);
    if (!mine || !them || other === me.plot) return { error: "ما لقيت المدينة" };
    const mineEra = { ...mine, era: mine.snap.era || mine.era, created: me.created || mine.created };
    const themEra = { ...them, era: them.snap.era || them.era };
    const stored = this.rel(me.plot, other);
    const block = conflictBlocker(mineEra, themEra, now, this.cfg, stored ? relNow(stored, now, this.cfg) : null);
    const r = { a: Math.min(me.plot, other), b: Math.max(me.plot, other), hist: [], lastThreat: {}, ...relNow(stored, now, this.cfg) };
    r.hist ||= []; r.lastThreat ||= {};
    if (act === "surrender") return this.surrender(stored, me.plot, other, now);
    const allowed = relActions(stored ? r : null, me.plot, now, block, this.cfg);
    if (!(act in allowed)) return { error: "طلب غير معروف" };
    // before zero hour nothing that leads to a war: no declaration, no tribute, no threats or talk, no hostility
    if (["war", "tribute", "say", "endchat", "threat", "hostile"].includes(act) && this.notOpen(now)) return { error: this.notOpen(now) };
    if (["war", "tribute", "threat", "hostile"].includes(act) && this.calm(now)) return { error: this.calm(now) };
    if (["war", "tribute", "threat", "hostile"].includes(act) && this.truceAll()) return { error: this.truceAll() };
    if (["war", "tribute", "threat"].includes(act)) { const pb = this.penaltyBlock(me.plot, now); if (pb) return { error: pb }; }
    if (["war", "tribute", "threat", "hostile"].includes(act)) { const cg = this.cupGateOf(me.plot, other); if (cg?.block) return { error: cg.block }; }
    // a town under its shield: no war and no tribute on it until the shield is down (it ended its wars, 28 Nov 2026)
    if (["war", "tribute"].includes(act)) { const sh = this.shieldUntil(them, now); if (sh) return { error: `«${them.town}» عليها درع حماية: تقدر بعد ${minutesText(sh - now)}` }; }
    if (allowed[act]) return { error: allowed[act] };
    { const jb = this.joufWarBlock(me.plot, other, act, now); if (jb) return { error: jb }; }
    if (act === "war" || act === "tribute") { const bt = this.bountyTried?.(me.plot, other, now); if (bt) return { error: bt }; } // «صيد الرؤوس»: one try per head
    const myName = mine.town, theirName = them.town;
    const log = (kind, text) => { r.hist.push({ at: now, by: me.plot, kind, text }); r.hist = r.hist.slice(-30); };
    const declare = (why) => {
      r.state = "warning"; r.since = now; r.warStart = now + this.cfg.T.warning; r.warEnd = r.warStart + this.cfg.T.war; r.offer = null; r.tribute = null; r.rules = WAR_RULES; r.calm5 = 1;
      if (r.chat) r.chat.open = false;
      log("war", why);
      const soon = this.cfg.T.warning > 0 ? `أول ضربة ممكنة بعد ${minutesText(this.cfg.T.warning)}` : "الضربات ممكنة من الحين";
      this.note(other, "war", `⚔️ مدينة «${myName}» أعلنت عليك الحرب! ${soon}، والحرب تطول ${minutesText(this.cfg.T.war)}. جهّز دفاعاتك.`, { from: me.plot });
      this.note(me.plot, "war", `⚔️ أعلنت الحرب على «${theirName}». ${soon}، والحرب تطول ${minutesText(this.cfg.T.war)}.`, { from: other });
      this.news("war", `⚔️ «${myName}» أعلنت الحرب على «${theirName}»`, other);
      besiegedNote = true;
    };
    let besiegedNote = false;
    if (act === "threat") {
      const text = THREATS[Math.max(0, Math.min(THREATS.length - 1, Math.round(Number(body.text) || 0)))];
      if (r.state === "peace") { r.state = "tension"; r.since = now; }
      r.lastThreat[me.plot] = now;
      log("threat", text);
      this.note(other, "threat", `😠 تهديد من «${myName}»: ${text}`, { from: me.plot });
    } else if (act === "hostile") {
      r.state = "hostile"; r.since = now; r.offer = null;
      log("hostile", "إعلان عداوة");
      this.note(other, "hostile", `⚔️ «${myName}» أعلنت عليك العداوة!`, { from: me.plot });
    } else if (act === "war") {
      if (this.warsOf(me.plot, now) >= this.cfg.maxWars) return { error: `عندك ${nf(this.cfg.maxWars)} حروب: هذا الحد` };
      if (this.warsOf(other, now) >= this.cfg.maxWars) return { error: `«${theirName}» داخلة ${nf(this.cfg.maxWars)} حروب: هذا الحد` };
      declare("إعلان حرب");
    } else if (act === "tribute") {
      if (this.warsOf(me.plot, now) >= this.cfg.maxWars) return { error: `عندك ${nf(this.cfg.maxWars)} حروب: هذا الحد` };
      if (this.warsOf(other, now) >= this.cfg.maxWars) return { error: `«${theirName}» داخلة ${nf(this.cfg.maxWars)} حروب: هذا الحد` };
      // a demand of money: paid, a month of peace; refused or left without an answer for a day of al-Jouf, war
      const most = tributeMax(them.snap.money, this.cfg), amount = Math.round(Number(body.amount) || 0);
      if (most < this.cfg.tribute.min) return { error: "ميزانيتهم ما تكفي لجزية" };
      if (!(amount >= this.cfg.tribute.min && amount <= most)) return { error: `الجزية من ${nf(this.cfg.tribute.min)} إلى ${nf(most)} ريال (${nf(this.cfg.tribute.share * 100)}٪ من ميزانيتهم)` };
      r.tribute = { by: me.plot, amount, at: now, until: now + this.cfg.T.tributeAnswer };
      if (r.state === "peace") { r.state = "tension"; r.since = now; }
      log("tribute", `طلب جزية ${nf(amount)} ريال`);
      this.note(other, "tribute", `🪙 «${myName}» تطالبك بجزية ${nf(amount)} ريال. إذا دفعت: سلام شهر بالجوف. إذا رفضت أو ما رديت خلال ${minutesText(this.cfg.T.tributeAnswer)}: حرب.`, { from: me.plot, amount });
      this.news("tribute", `🪙 «${myName}» تطالب «${theirName}» بالجزية`, other);
    } else if (act === "pay") {
      const t = r.tribute;
      if (this.available(mine, this.acct(me.plot)) < t.amount) return { error: "ما يكفي المال للجزية" };
      const ma = this.acct(me.plot); this.charge(me.plot, ma, t.amount, `جزية لـ«${theirName}»`); this.saveAcct(me.plot, ma);
      const ta = this.acct(other); this.charge(other, ta, -t.amount, `جزية من «${myName}»`); this.saveAcct(other, ta);
      r.tribute = null; r.state = "peace"; r.since = now; r.tributePeace = now + this.cfg.T.tributePeace; r.offer = null;
      log("paid", `دفع الجزية ${nf(t.amount)} ريال`);
      this.note(other, "paid", `🪙 «${myName}» دفعت الجزية: ${nf(t.amount)} ريال وصلت ميزانيتك. سلام بينكم ${minutesText(this.cfg.T.tributePeace)} (شهر بالجوف).`, { from: me.plot, amount: t.amount });
      this.note(me.plot, "paid", `🪙 دفعت الجزية لـ«${theirName}» (${nf(t.amount)} ريال): سلام ${minutesText(this.cfg.T.tributePeace)} (شهر بالجوف).`, { from: other }, false);
      this.news("paid", `🪙 «${myName}» دفعت الجزية لـ«${theirName}»`, other);
    } else if (act === "refuse") {
      r.tribute = null;
      log("refuse", "رفض الجزية");
      // the refusal is the war the demand promised: declared in the name of the one who asked
      r.state = "warning"; r.since = now; r.warStart = now + this.cfg.T.warning; r.warEnd = r.warStart + this.cfg.T.war; r.offer = null; r.rules = WAR_RULES; r.calm5 = 1;
      const when = this.cfg.T.warning > 0 ? `تبدأ بعد ${minutesText(this.cfg.T.warning)}` : "بدأت";
      this.note(other, "war", `✋ «${myName}» رفضت الجزية: الحرب بينكم ${when}.`, { from: me.plot });
      this.note(me.plot, "war", `✋ رفضت الجزية: الحرب مع «${theirName}» ${when}. جهّز دفاعاتك.`, { from: other }, false);
      this.news("war", `⚔️ «${myName}» رفضت جزية «${theirName}»: حرب`, other);
    } else if (act === "say") {
      // a talk between the two mayors (the threat, in their own words): both may answer, either may end it with war
      const text = String(body.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
      if (!text) return { error: "اكتب شي" };
      if (this.world?.badText?.(text)) return { error: "الكلام هذا ما يصلح" };
      r.chat ||= { lines: [], open: true }; r.chat.open = true;
      r.chat.lines.push({ by: me.plot, at: now, text }); r.chat.lines = r.chat.lines.slice(-40);
      r.lastSay = { ...(r.lastSay || {}), [me.plot]: now };
      if (r.state === "peace") { r.state = "tension"; r.since = now; }
      this.note(other, "say", `💬 «${myName}»: ${text}`, { from: me.plot });
    } else if (act === "endchat") {
      const why = relActions(stored ? r : null, me.plot, now, block, this.cfg).war;
      if (why) { r.chat.open = false; log("endchat", "إنهاء المحادثة"); this.note(other, "say", `💬 «${myName}» أنهت المحادثة.`, { from: me.plot }); }
      else declare("أنهى المحادثة وأعلن الحرب");
    } else if (act === "truce" || act === "peace") {
      r.offer = { kind: act, by: me.plot, at: now };
      log(act + "Offer", act === "truce" ? "عرض هدنة" : "عرض صلح");
      this.note(other, act + "Offer", act === "truce" ? `🏳️ «${myName}» تعرض عليك هدنة ${minutesText(this.cfg.T.truce)}.` : `🤝 «${myName}» تعرض عليك الصلح.`, { from: me.plot });
    } else if (act === "accept") {
      const kind = r.offer.kind, wasWar = ["war", "warning"].includes(r.state); r.offer = null;
      if (wasWar) Object.assign(r, this.judge(r, now, "agreed")); // agreed by both: no winner, nobody pays
      if (kind === "truce") {
        r.state = "truce"; r.since = now; r.truceEnd = now + this.cfg.T.truce;
        log("truce", "هدنة");
        for (const [p, o] of [[me.plot, theirName], [other, myName]]) this.note(p, "truce", `🏳️ هدنة مع «${o}» لمدة ${minutesText(this.cfg.T.truce)}: ما فيه ضربات.`, { from: p === me.plot ? other : me.plot });
        this.news("truce", `🏳️ هدنة بين «${myName}» و«${theirName}»`, other);
      } else {
        r.state = "peace"; r.since = now; r.cool = now + this.cfg.T.peaceCool;
        log("peace", "صلح");
        const ended = wasWar ? "انتهت الحرب" : "انتهت العداوة"; // a peace after the enmity a war left is no new war (11 Dec 2026)
        for (const p of [me.plot, other]) this.note(p, "peace", `🕊️ ${ended} بين «${myName}» و«${theirName}».`, { from: p === me.plot ? other : me.plot });
        this.news("peace", `🕊️ صلح بين «${myName}» و«${theirName}»: ${ended}`, other);
      }
    } else if (act === "reject") {
      const kind = r.offer.kind; r.offer = null;
      log("reject", kind === "truce" ? "رفض الهدنة" : "رفض الصلح");
      this.note(other, "reject", `✋ «${myName}» رفضت ${kind === "truce" ? "الهدنة" : "الصلح"}.`, { from: me.plot });
    }
    this.saveRel(me.plot, other, r);
    if (besiegedNote && this.besieged(other, now)) { // the second town to declare on it: it stands its ground
      const B2 = this.cfg.besieged;
      this.note(other, "war", `🛡️ مدينتين أعلنوا عليك الحرب: صرت «صامد». دفاعك الجوي يعترض أكثر (+${nf(B2.intc * 100)}٪)، وضرباتهم تسوي ضرر أقل (−${nf((1 - B2.dmg) * 100)}٪)، لين تخلص وحدة من الحربين.`, { from: me.plot });
      this.news("war", `🛡️ «${theirName}» صامدة قدام مدينتين أعلنوا عليها الحرب`, other);
    }
    return { ok: true, rel: relNow(r, now, this.cfg) };
  }

  // ---------- attacking ----------
  /** Everything that stops this launch, before anything is spent. Returns { error } or the plan. */
  plan(body, me, opt = {}) {
    const now = this.now(), to = Math.round(Number(body.to)), x = Math.round(Number(body.x)), y = Math.round(Number(body.y));
    const mine = this.townInfo(me.plot), them = this.townInfo(to);
    if (!mine?.snap.list.length) return { error: "زامن مدينتك أول" };
    if (!them) return { error: "ما لقيت المدينة" };
    const r = relNow(this.rel(me.plot, to), now, this.cfg);
    // «هجمة وحدة» (the owner, 7 Dec 2026): a bigger town that caught this one robbing its ships answers with one attack, no war
    const pass = this.revengeOf?.(me.plot, to, now) || null;
    // «دوري أبطال الجوف»: the two towns of a live match strike each other with no war; a town in the cup is out of every other fight
    const cup = this.cupGateOf(me.plot, to), inCup = !!cup?.match;
    if (cup?.block) return { error: cup.block };
    const block = pass || inCup ? "" : conflictBlocker({ ...mine, era: mine.snap.era || mine.era, created: me.created || mine.created }, { ...them, era: them.snap.era || them.era }, now, this.cfg, r);
    if (block) return { error: block };
    if (!inCup && this.notOpen(now)) return { error: this.notOpen(now) };
    if (!inCup && this.calm(now)) return { error: this.calm(now) };
    // «B-52» (the owner, 17 Dec 2026): it may hit any town, no war needed, but never one in a war now (nobody steps
    // between two at war) nor an ally; with a war between them it is an ordinary strike of that war
    const ghost = !!opt.ghost && !pass && !inCup && r.state !== "war";
    if (ghost) {
      if (this.db.list("rel", { either: String(to) }).some((x) => ["warning", "war"].includes(relNow(this.lapse(x, now), now, this.cfg).state))) return { error: `«${them.town}» في حرب الحين: ما تقدر تضربها لين تخلص حربها` };
      try { if (this.allyOf?.(to)?.members?.includes(me.plot)) return { error: "هذا حليفك" }; } catch { /* no alliances here */ }
    }
    if (!pass && !ghost && !inCup && r.state === "warning") return { error: `الحرب تبدأ بعد ${minutesText(r.warStart - now)}` };
    if (!pass && !ghost && !inCup && r.state !== "war") return { error: r.state === "truce" ? "فيه هدنة: ما يصير تضرب" : "ما فيه حرب مع هالمدينة" };
    // the sea (js/port-navy-server.js): his port, or one of his fishing ships out at sea
    const sea = body.sea == null || body.sea === "" ? null : body.sea === "port" ? "port" : Math.round(Number(body.sea));
    let target;
    if (sea != null) {
      target = this.portTarget(to, sea, now);
      if (target.error) return target;
      const shield = inCup ? 0 : this.shieldUntil(them, now);
      if (shield) return { error: `المدينة عليها درع حماية: باقي ${minutesText(shield - now)}` };
      const away = inCup ? "" : this.awayBlock(them, now);
      if (away) return { error: away };
    } else {
    // a spot in the town: whatever stands there and around it is hit (never a mosque)
    if (!(x >= 0 && y >= 0 && x < 120 && y < 120)) return { error: "اختر مكان داخل المدينة" };
    const at = them.snap.list.find((b) => b.x === x && b.y === y);
    { const r0 = at && this.db.get("dmg", `${to}:${x}:${y}`); if (r0?.rep && now < r0.rep.end && r0.bid === at.id) return { error: `${B[at.id]?.name || "المبنى"} يتصلح الحين: محمي لين يخلص إصلاحه (باقي ${minutesText(r0.rep.end - now)})` }; }
    if (at && MOSQUES.has(at.id)) return { error: "المساجد محمية: ما تنقصف" };
    const near = at || them.snap.list.filter((b) => canTarget(b.id)).map((b) => ({ ...b, d: Math.hypot(b.x - x, b.y - y) })).sort((p, q) => p.d - q.d)[0];
    if (!near || Math.hypot(near.x - x, near.y - y) > 3) return { error: "المكان بعيد عن مباني المدينة" };
    target = at ? { ...at, name: B[at.id].name } : { x, y, id: null, lvl: 0, name: `موقع قرب ${B[near.id].name}` };
    const shield = inCup ? 0 : this.shieldUntil(them, now);
    if (shield) return { error: `المدينة عليها درع حماية: باقي ${minutesText(shield - now)}` };
    const away = inCup ? "" : this.awayBlock(them, now);
    if (away) return { error: away };
    const fixed = this.db.get("fix", `${to}:${x}:${y}`)?.at || 0; // a repair starts the count again (the owner, 8 Dec 2026: the HQ, fixed at once, stood «محمي»)
    const rehits = this.db.list("hit", { k1: String(to) }).filter((h) => h.x === x && h.y === y && now - h.at < this.cfg.caps.rehitWindow && h.at > fixed);
    if (rehits.length >= this.cfg.caps.rehitMax) return { error: "هالمكان انضرب كثير: محمي فترة" };
    }
    // what is sent
    const a = this.acct(me.plot), p = this.profileOf(mine);
    if (!p.hq) return { error: "تحتاج مركز القيادة العسكرية" };
    if (p.hq.wd >= 85) return { error: "مركز القيادة متعطل" };
    const load = {};
    let total = 0;
    for (const w of WEAPON_IDS) { const n = Math.max(0, Math.min(8, Math.round(Number(body.load?.[w]) || 0))); if (n) { load[w] = n; total += n; } }
    if (!total) return { error: "اختر سلاح" };
    for (const [w, n] of Object.entries(load)) {
      if (!opt.jet && a.arsenal[w] < n) return { error: `ما عندك ${nf(n)} ${WEAPONS[w].name}` };
      if (!opt.jet && WEAPONS[w].navy) return { error: "هذا صاروخ الميناء الحربي: يطلع من البارجة أو الغواصة" };
      if (!opt.jet && WEAPONS[w].plane) return { error: "هذي قنابل طيارة: تطلع مع طلعتها من «القيادة»" };
      const why = weaponBlocker(p, w);
      if (why) return { error: why };
    }
    // the destructive weapons: one at a time, a town fires one every 6 hours and is the target of one every 12
    const heavyN = Object.entries(load).reduce((n, [w, k]) => n + (isHeavy(w) ? k : 0), 0);
    if (heavyN && this.councilOn("noheavy", now)) return { error: "🚫 مجلس دول الجوف حاظر الأسلحة المدمّرة الحين" };
    if (heavyN) {
      if (heavyN > 1) return { error: "سلاح مدمّر واحد بس بالعملية" };
      const D = this.cfg.heavyDay, from = this.cfg.heavyFrom || 0, mine0 = (a.heavyLog || []).filter((t) => now - t < D && t >= from).sort((p, q) => p - q);
      if (mine0.length >= this.cfg.heavyOut) return { error: `أطلقت ${nf(this.cfg.heavyOut)} أسلحة مدمّرة باليوم: تقدر بعد ${minutesText(D - (now - mine0[0]))}` };
      const onThem = this.db.list("op", { k2: String(to), since: now - D, limit: 500 }).filter((o) => Object.keys(o.load || {}).some(isHeavy) && o.launchAt >= from).map((o) => o.launchAt).sort((p, q) => p - q);
      if (onThem.length >= this.cfg.heavyIn) return { error: `«${this.townName(to)}» تحمّلت ${nf(this.cfg.heavyIn)} أسلحة مدمّرة اليوم (من الكل): ما تنضرب بسلاح مدمّر لين بعد ${minutesText(D - (now - onThem[0]))}. تقدر تضربها بالأسلحة العادية.` }; // a town bears 4 a day from everyone together (the owner, 30 Nov 2026)
    }
    const drones = kindSum(load, "drone"), missiles = kindSum(load, "missile");
    const readyBases = p.bases.filter((b) => b.wd < 85 && (a.reload[`b${b.x}:${b.y}`] || 0) <= now);
    const readyPads = p.pads.filter((b) => b.wd < 85 && (a.reload[`p${b.x}:${b.y}`] || 0) <= now);
    // مركز الاستخبارات of the target: the attack is seen far out, so it takes longer to arrive (an earlier warning)
    const intelL = this.sovLevel(to, "intel"), slowest = Math.round(Object.keys(load).reduce((n, w) => Math.max(n, flightMs(me.plot, to, w, this.cfg)), 0) * (intelL ? 1 + SOV.intel.warn[intelL - 1] : 1));
    if (opt.batch) return { now, to, x: target.x, y: target.y, target, load, pass, ghost, sea, a, p, mine, them, readyBases, readyPads, drones, missiles, flight: slowest, fee: Math.round(Object.entries(load).reduce((n, [w, k]) => n + weaponFee(w, p.era) * k, 0) * (this.councilOn("sanction", now, me.plot) ? 1.3 : 1)), value: Object.entries(load).reduce((n, [w, k]) => n + weaponPrice(w, p.era) * k, 0) };
    if (drones) {
      if (!readyBases.length) return { error: `قواعد المسيّرات تتجهز: باقي ${minutesText(Math.min(...p.bases.map((b) => a.reload[`b${b.x}:${b.y}`] || now)) - now)}` };
      const salvo = Math.max(...readyBases.map((b) => milStat("dronebase", b.lvl).salvo));
      if (drones > salvo) return { error: `القاعدة تطلق ${nf(salvo)} مسيّرات بالعملية الوحدة` };
    }
    if (missiles) {
      const room = readyPads.reduce((n, b) => n + milStat("missilepad", b.lvl).cap, 0);
      if (!readyPads.length) return { error: `المنصات تتجهز: باقي ${minutesText(Math.min(...p.pads.map((b) => a.reload[`p${b.x}:${b.y}`] || now)) - now)}` };
      if (missiles > room) return { error: `المنصات الجاهزة تطلق ${nf(room)} صواريخ بس` };
    }
    const ops = milStat("milhq", p.hq.lvl).ops;
    if (this.flying({ k1: String(me.plot) }) >= ops) return { error: `القيادة تدير ${nf(ops)} عملية بالجو بس` };
    if (this.flying({ k2: String(to) }) >= this.cfg.caps.inFlightTo) return { error: "الجو فوق المدينة زحمة عمليات: جرّب بعد شوي" };
    const fee = Math.round(Object.entries(load).reduce((n, [w, k]) => n + weaponFee(w, p.era) * k, 0) * (this.councilOn("sanction", now, me.plot) ? 1.3 : 1)); // the council's sanctions: +30%
    if (this.available(mine, a) < fee) return { error: "ما يكفي المال لتشغيل العملية" };
    return { now, to, x: target.x, y: target.y, target, load, pass, sea, fee, a, p, mine, them, readyBases, readyPads, drones, missiles, flight: slowest, value: Object.entries(load).reduce((n, [w, k]) => n + weaponPrice(w, p.era) * k, 0) };
  }

  /** Operations in the air (a salvo counts once: it was launched as one). */
  flying(q) {
    const list = this.db.list("op", { ...q, limit: 80 }).filter((o) => o.status === "flying");
    return new Set(list.map((o) => o.salvo || o.id)).size;
  }

  /**
   * «دفعة»: several targets in one town, each with its own weapons, launched together. The whole batch is
   * checked first (ammunition, ready launchers, money, the operations in the air) and nothing is spent unless
   * all of it can go. It counts as one operation in the air; each target is its own result.
   */
  salvo(body, me) {
    const id = cleanReq(body.op);
    if (!id) return { error: "no operation id" };
    const list = (Array.isArray(body.targets) ? body.targets : []).slice(0, SALVO_MAX);
    if (!list.length) return { error: "اختر هدف واحد على الأقل" };
    const seen = new Set(), plans = [];
    for (const [i, t] of list.entries()) {
      const key = `${Math.round(Number(t.x))}:${Math.round(Number(t.y))}`;
      if (seen.has(key)) return { error: "نفس الهدف مكرر بالدفعة" };
      seen.add(key);
      const pl = this.plan({ to: body.to, x: t.x, y: t.y, load: t.load }, me, { batch: true });
      // which spot it was (8 Dec 2026: «فندق يتصلح الحين» among six spots, two of them hotels: the mayor could not tell which)
      if (pl.error) return list.length > 1 ? { error: `المكان رقم ${nf(i + 1)}: ${pl.error}`, spot: i } : { error: pl.error, spot: i };
      plans.push(pl);
    }
    const { now, to, a, p, mine, them, readyBases, readyPads, pass } = plans[0];
    if (plans.some((pl) => pl.sea != null) && plans.length > 1) return { error: "البحر هدف لحاله: اضربه بعملية وحدها" };
    const need = {};
    for (const pl of plans) for (const [w, n] of Object.entries(pl.load)) need[w] = (need[w] || 0) + n;
    if (Object.entries(need).reduce((n, [w, k]) => n + (isHeavy(w) ? k : 0), 0) > 1) return { error: "سلاح مدمّر واحد بس بالدفعة" };
    for (const [w, n] of Object.entries(need)) if (a.arsenal[w] < n) return { error: `الدفعة تحتاج ${nf(n)} ${WEAPONS[w].name} وعندك ${nf(a.arsenal[w])}` };
    const drones = plans.reduce((n, pl) => n + pl.drones, 0), missiles = plans.reduce((n, pl) => n + pl.missiles, 0);
    const droneRoom = readyBases.reduce((n, b) => n + milStat("dronebase", b.lvl).salvo, 0), padRoom = readyPads.reduce((n, b) => n + milStat("missilepad", b.lvl).cap, 0);
    if (drones && !readyBases.length) return { error: "قواعد المسيّرات تتجهز" };
    if (drones > droneRoom) return { error: `القواعد الجاهزة تطلق ${nf(droneRoom)} مسيّرات بالدفعة` };
    if (missiles && !readyPads.length) return { error: "المنصات تتجهز" };
    if (missiles > padRoom) return { error: `المنصات الجاهزة تطلق ${nf(padRoom)} صواريخ بالدفعة` };
    const ops = milStat("milhq", p.hq.lvl).ops;
    if (this.flying({ k1: String(me.plot) }) >= ops) return { error: `القيادة تدير ${nf(ops)} عملية بالجو بس` };
    if (this.flying({ k2: String(to) }) >= this.cfg.caps.inFlightTo) return { error: "الجو فوق المدينة زحمة عمليات: جرّب بعد شوي" };
    const fee = plans.reduce((n, pl) => n + pl.fee, 0);
    if (this.available(mine, a) < fee) return { error: "ما يكفي المال لتشغيل الدفعة" };
    if (pass) this.revengeUse(a, to, mine, them);
    // spend: the ammunition, and the launchers that fired (only as many as the batch needed)
    for (const [w, n] of Object.entries(need)) a.arsenal[w] -= n;
    if (Object.keys(need).some(isHeavy)) a.heavyLog = [...(a.heavyLog || []).filter((t) => now - t < this.cfg.heavyDay), now];
    let left = drones;
    for (const b of readyBases.sort((q, r) => r.lvl - q.lvl)) { if (left <= 0) break; left -= milStat("dronebase", b.lvl).salvo; a.reload[`b${b.x}:${b.y}`] = this.reloadAfter(a, `b${b.x}:${b.y}`, milStat("dronebase", b.lvl).reload, now); }
    left = missiles;
    for (const b of readyPads.sort((q, r) => r.lvl - q.lvl)) { if (left <= 0) break; left -= milStat("missilepad", b.lvl).cap; a.reload[`p${b.x}:${b.y}`] = this.reloadAfter(a, `p${b.x}:${b.y}`, milStat("missilepad", b.lvl).reload, now); }
    this.breakShield(me.plot, a, now); this.remindReady(me.plot, a, now);
    const ch = this.charge(me.plot, a, fee, `دفعة على «${them.town}» (${nf(plans.length)} أهداف)`);
    this.saveAcct(me.plot, a);
    const ghostOnly = plans.every((pl) => Object.keys(pl.load).every((w) => WEAPONS[w].stealth)); // «الشبح»: unseen unless the intelligence centre is at its top
    const detected = ghostOnly ? this.sovLevel(to, "intel") >= 3 : detects(this.profileOf(them)) || this.sovLevel(to, "intel") > 0; // مركز الاستخبارات sees even without a radar
    const out = plans.map((pl, i) => {
      const op = {
        id: `${id}-${i}`, salvo: id, from: me.plot, to, fromTown: mine.town, toTown: them.town, x: pl.x, y: pl.y, bid: pl.target.id, blvl: pl.target.lvl, bname: pl.target.name,
        load: pl.load, launchAt: now, arriveAt: now + pl.flight, status: "flying", fee: pl.fee, value: pl.value, detected, ...(pass ? { revenge: true } : {}), ...(pl.sea != null ? { sea: pl.sea } : {}),
        pads: readyPads.map((b) => [b.x, b.y]).slice(0, 2), bases: readyBases.map((b) => [b.x, b.y]).slice(0, 1)
      };
      this.db.put("op", op.id, op, { k1: String(me.plot), k2: String(to), at: now }); this.feedChanged(me.plot, to);
      this.db.put("fly", op.id, { id: op.id, at: op.arriveAt }, { at: op.arriveAt });
      return op;
    });
    if (detected) {
      const da = this.acct(to); if (da.settings.refill) this.deputy(them, da, now, true);
      const first = Math.min(...out.map((o) => o.arriveAt));
      this.note(to, "incoming", `🚨 إنذار عسكري: دفعة من ${nf(out.length)} ضربات من «${mine.town}» متجهة نحو مدينتك! أولها يوصل بعد ${minutesText(first - now)}.`, { op: out[0].id, from: me.plot });
    }
    return { ok: true, ops: out.map((o) => this.opPublic(o, me)), charge: ch, arsenal: a.arsenal, now };
  }

  launch(body, me) {
    const id = cleanReq(body.op);
    if (!id) return { error: "no operation id" };
    const pl = this.plan(body, me);
    if (pl.error) return pl;
    const { now, to, x, y, target, load, fee, a, mine, them, readyBases, readyPads, drones, missiles, flight, pass, sea } = pl;
    if (pass) this.revengeUse(a, to, mine, them);
    for (const [w, n] of Object.entries(load)) a.arsenal[w] -= n;
    if (Object.keys(load).some(isHeavy)) a.heavyLog = [...(a.heavyLog || []).filter((t) => now - t < this.cfg.heavyDay), now];
    if (drones) { const b = readyBases.sort((p, q) => q.lvl - p.lvl)[0]; a.reload[`b${b.x}:${b.y}`] = this.reloadAfter(a, `b${b.x}:${b.y}`, milStat("dronebase", b.lvl).reload, now); }
    if (missiles) { let left = missiles; for (const b of readyPads.sort((p, q) => q.lvl - p.lvl)) { if (left <= 0) break; left -= milStat("missilepad", b.lvl).cap; a.reload[`p${b.x}:${b.y}`] = this.reloadAfter(a, `p${b.x}:${b.y}`, milStat("missilepad", b.lvl).reload, now); } }
    this.breakShield(me.plot, a, now); this.remindReady(me.plot, a, now);
    const ch = this.charge(me.plot, a, fee, `تشغيل عملية على «${them.town}»`);
    this.saveAcct(me.plot, a);
    const theirP = this.profileOf(them);
    const ghostOnly = Object.keys(load).every((w) => WEAPONS[w].stealth); // «الشبح»: unseen unless the intelligence centre is at its top
    const seen = ghostOnly ? this.sovLevel(to, "intel") >= 3 : detects(theirP) || this.sovLevel(to, "intel") > 0; // مركز الاستخبارات sees even without a radar
    const op = {
      id, from: me.plot, to, fromTown: mine.town, toTown: them.town, x, y, bid: target.id, blvl: target.lvl, bname: target.name,
      load, launchAt: now, arriveAt: now + flight, status: "flying", fee, value: pl.value, detected: seen, ...(pass ? { revenge: true } : {}), ...(sea != null ? { sea } : {}),
      pads: pl.readyPads.map((b) => [b.x, b.y]).slice(0, 2), bases: pl.readyBases.map((b) => [b.x, b.y]).slice(0, 1)
    };
    this.db.put("op", id, op, { k1: String(me.plot), k2: String(to), at: now }); this.feedChanged(me.plot, to);
    this.db.put("fly", id, { id, at: op.arriveAt }, { at: op.arriveAt });
    // the defender's deputy fills the batteries when the attack is seen coming (within the owner's budget)
    if (seen) { const da = this.acct(to); if (da.settings.refill) this.deputy(them, da, now, true); }
    if (seen) this.note(to, "incoming", `🚨 إنذار عسكري: تم رصد هجوم من «${mine.town}» متجه نحو مدينتك! يوصل بعد ${minutesText(flight)}.${this.sovLevel(to, "intel") ? ` 📡 الاستخبارات: ${Object.entries(load).map(([w, n]) => `${nf(n)} ${WEAPONS[w].name}`).join(" + ")} على ${target.name}.` : ""}`, { op: id, from: me.plot });
    return { ok: true, op: this.opPublic(op, me), charge: ch, arsenal: a.arsenal, now };
  }

  /** Decide every attack whose time has come (called on every request; each attack is decided once). */
  /** When the next operation in flight arrives (for the server's alarm), or 0. */
  nextArrival() {
    const all = [...this.db.list("fly", {}), ...this.db.list("due", {})];
    try { // the state update: the medal cycle's end, council votes, the presidency's phases (future ones only)
      const nowT = this.now(), j = [];
      const c = this.db.get("jmeta", "cycle"); if (c) j.push(c.end);
      for (const b of this.db.list("bounty", {})) if (b.pot > 0) j.push(b.until);
      for (const p of this.db.list("cprop", {})) if (p.status === "open") j.push(p.end);
      const pr = this.db.get("jmeta", "pres"); if (pr) j.push(pr.start + JOUF.runMs + JOUF.electMs, pr.start + JOUF.termMs);
      for (const at of j) if (at > nowT) all.push({ at });
    } catch { /* the war's own timers still wake it */ }
    return all.length ? Math.min(...all.map((f) => f.at)) : 0;
  }
  settle() {
    const now = this.now();
    try { this.allySweep?.(); } catch { /* the next settle */ }
    const timers = [...this.db.list("due", { upTo: now }), ...this.db.list("fly", { upTo: now })];
    timers.sort((a, b) => a.at - b.at); // an alarm can wake after both the impact and the war's deadline
    for (const t of timers) {
      if (t.kind === "spy") { try { this.spyLand(t, t.at); } catch { this.db.del("due", t.id); } continue; }
      if (t.kind === "end" || t.kind === "ready" || t.kind === "calm") {
        try { this.settleDue(t, t.at); } catch { /* the next request can still read the relation */ }
        continue;
      }
      const op = this.db.get("op", t.id);
      this.db.del("fly", t.id);
      if (!op || op.status !== "flying") continue;
      this.resolve(op, t.at);
      try { const d = this.db.get("op", t.id); if (d?.status === "done" && d.result?.dmg > 0) this.knockout(d, t.at); } catch { /* the war ends at its time then */ }
    }
    this.joufSettle(now);
  }

  resolve(op, now) {
    if (op.sea != null) return this.portResolve(op, now);
    const them = this.townInfo(op.to), res = { hits: [], dmg: 0, intcUsed: 0, before: 0, after: 0, blocked: "" };
    const da = this.acct(op.to);
    const weapons = WEAPON_IDS.flatMap((w) => Array(op.load[w] || 0).fill(w)).sort((p, q) => WEAPONS[p].kind === WEAPONS[q].kind ? 0 : WEAPONS[p].kind === "missile" ? -1 : 1);
    const key = `${op.to}:${op.x}:${op.y}`, row = this.db.get("dmg", key);
    const before = row ? this.wdNow(row, now) : 0;
    res.before = before;
    // «دوري أبطال الجوف»: a strike landing in its match's time is the match's (no shield, no «غايب»); outside it the cup protects
    const cup = this.cupGateOf(op.from, op.to);
    if (cup?.match) { op.cup = cup.match; this.cupBegin({ id: cup.match, a: cup.a, b: cup.b }); }
    const cm = op.cup ? Math.max(0.1, (1 + (cup.atk || 0) / 100) * (1 - (cup.def || 0) / 100)) : 1; // «عملة التحالف»: the alliances' attack and defence
    if (!them) res.blocked = "gone";
    else if (cup?.block) res.blocked = "cup";
    else if (!op.cup && this.shieldUntil(them, now)) res.blocked = "shield";
    else if (!op.cup && this.awayBlock(them, now)) res.blocked = "away";
    else if (!op.revenge && !op.ghost && !op.cup && relNow(this.db.get("rel", pairId(op.from, op.to)), now, this.cfg).state !== "war") res.blocked = "truce";
    const p = them ? this.profileOf(them, now) : null, half = this.strikeFactor(op.from, op.to), stand = them ? this.besieged(op.to, now) : false, intcPlus = them ? this.allyRadarBonus(op.to) + this.intelBonus(op.to) + (stand ? this.cfg.besieged.intc : 0) : 0;
    // every weapon that gets through bursts on the spot: the buildings in its radius take a share of its damage
    const dmgMap = this.damage(op.to, now), area = new Map(), list = them ? them.snap.list.filter((b) => !(b.build > 0)) : [];
    const wdOf = (b) => { const k = `${b.x}:${b.y}`; if (!area.has(k)) { const r0 = dmgMap.get(k); area.set(k, { x: b.x, y: b.y, id: b.id, lvl: b.lvl || 0, before: r0 ? (r0.flat ? 100 : this.wdNow(r0, now)) : 0, wasFlat: !!r0?.flat, guarded: !!(r0?.rep && now < r0.rep.end), dmg: 0 }); } return area.get(k); };
    for (const w of weapons) {
      const h = { w, intercepted: false, tried: false, dmg: 0, chance: 0, reach: 0 };
      if (!res.blocked && p) {
        const chance0 = interceptChance(p, w), chance = chance0 ? Math.min(stopMax(w, 0.97), chance0 + intcPlus) : 0, need = isHeavy(w) ? (WEAPONS[w].intc || this.cfg.heavyIntc) : 1;
        if (chance > 0 && da.arsenal.intc >= need) {
          h.tried = true; h.chance = Math.round(chance * 100); da.arsenal.intc -= need; res.intcUsed += need;
          if (this.rand() < chance) h.intercepted = true;
        }
        if (!h.intercepted && WEAPONS[w].core && half === 1) { // «الكاسر»: the middle falls, the rest of its wide reach is damaged
          const base = Math.round(hitDamage(w, this.rand()) * (op.boost || 1) * cm);
          const W0 = WEAPONS[w];
          // «B-52» (fall): a building counts by its nearest tile, so a big tower beside the spot is in the middle too
          const near = (b) => { const s = B[b.id]?.span || 1, dx = Math.max(b.x - op.x, 0, op.x - (b.x + s - 1)), dy = Math.max(b.y - op.y, 0, op.y - (b.y + s - 1)); return { ...b, d: Math.hypot(dx, dy) }; };
          const reach = W0.fall ? blastArea(list, op.x, op.y, W0.blast + 3).map(near).filter((b) => b.d <= W0.blast + 0.01) : blastArea(list, op.x, op.y, W0.blast);
          for (const b of reach) {
            const a = wdOf(b); if (a.guarded || a.flat || a.wasFlat) continue;
            if (b.d <= W0.core && B[b.id]?.cat !== "road") { a.flat = true; a.dmg = Math.max(a.dmg, 100 - a.before, 1); h.reach++; continue; }
            // «B-52» (fall): high just outside the middle, less the farther out (the owner, 17 Dec 2026); «الكاسر»: 60% or more
            const f = W0.fall ? 1 - 0.6 * Math.min(1, Math.max(0, (b.d - W0.core) / Math.max(0.1, W0.blast - W0.core))) : Math.max(0.6, b.f);
            const add = Math.max(0, Math.min(this.cfg.caps.building - a.before - a.dmg, Math.round(base * f))); a.dmg += add; if (add) h.reach++;
          }
          h.dmg = base; h.heavy = true;
        } else if (!h.intercepted && (isHeavy(w) || WEAPONS[w].flatAll) && half === 1) { // everything in its reach falls to rubble
          for (const b of blastArea(list, op.x, op.y, WEAPONS[w].blast)) { if (B[b.id]?.cat === "road") continue; const a = wdOf(b); if (a.guarded || a.flat || a.before >= 100 && a.wasFlat) continue; a.flat = true; a.dmg = Math.max(a.dmg, 100 - a.before, 1); h.reach++; }
          h.dmg = 100; h.heavy = true;
        } else if (!h.intercepted) {
          const base = Math.round(hitDamage(w, this.rand()) * half * (op.boost || 1) * cm * (stand ? this.cfg.besieged.dmg : 1)); // «حق الفزعة»: half; «صامد»: less
          for (const b of blastArea(list, op.x, op.y, WEAPONS[w].blast || 0.7)) {
            const a = wdOf(b);
            if (a.guarded) continue; // under repair: protected until its repair is done (the owner, 29 Nov 2026)
            // a building already out of action when the strike came falls to rubble (the owner, 28 Nov 2026), never a road
            if (!a.wasFlat && a.before >= (this.cfg.flatAt ?? 101) && B[b.id]?.cat !== "road") { if (!a.flat) { a.flat = true; a.dmg = Math.max(a.dmg, 100 - a.before, 1); h.reach++; } continue; }
            if (a.flat || a.wasFlat) continue;
            const room = Math.min(this.cfg.caps.perOp - a.dmg, this.cfg.caps.building - a.before - a.dmg);
            const add = Math.max(0, Math.min(room, Math.round(base * b.f)));
            a.dmg += add; if (add) h.reach++;
          }
          h.dmg = base;
        }
      }
      res.hits.push(h);
    }
    const hurt = [...area.values()].filter((a) => a.dmg > 0 && !a.wasFlat).map((a) => ({ ...a, after: a.flat ? 100 : Math.min(this.cfg.caps.building, a.before + a.dmg) })).sort((p, q) => q.dmg - p.dmg);
    const centre = hurt.find((a) => a.x === op.x && a.y === op.y) || hurt[0];
    const dmg = hurt.length ? hurt[0].dmg : 0;
    res.area = hurt.map(({ x, y, id, lvl, dmg: d, before: b0, after, flat }) => ({ x, y, id, lvl, dmg: d, before: b0, after, ...(flat ? { flat: true } : {}) }));
    res.flat = hurt.filter((a) => a.flat).length; // buildings left as rubble
    res.dmg = dmg; res.before = centre ? centre.before : before; res.after = centre ? centre.after : before;
    // the people of the houses hit leave them until they are repaired (in the game's numbers)
    res.displaced = them ? hurt.filter((a) => a.id === "house").reduce((n, a) => { const t = them.snap.list.find((b) => b.x === a.x && b.y === a.y); return n + Math.round((t?.res || 0) * Math.min(1, a.dmg / 85)); }, 0) : 0;
    // the dead and the injured: the people of every building reached, by its damage (fewer when the sirens warned them)
    if (them) {
      let dead = 0, hurtN = 0;
      for (const a of hurt) { const t = them.snap.list.find((b) => b.x === a.x && b.y === a.y) || { id: a.id }; const c = casualties(t, a.dmg, op.detected, this.cfg); dead += c.dead; hurtN += c.hurt; }
      res.dead = Math.round(dead); res.hurt = Math.round(hurtN);
    }
    // spoils of war per strike: none since 28 Nov 2026 (SPOILS = 0): the money is the war's prize at its end
    res.spoils = Math.round(hurt.filter((a) => economic(a.id)).reduce((n, a) => n + repairCostOf(a.id, a.dmg, this.cfg), 0) * SPOILS);
    if (res.spoils > 0) { const fa = this.acct(op.from); this.charge(op.from, fa, -res.spoils, `غنيمة حرب من «${op.toTown}»`); this.saveAcct(op.from, fa); }
    // the counts for the medals
    { const fa = this.acct(op.from), def = hurt.filter((a) => a.id === "airdef" || a.id === "radar").length;
      if (dmg > 0) { this.stat(fa, "hits"); if (def) this.stat(fa, "defHits", def); this.saveAcct(op.from, fa); this.medalCache = null; }
      const stopped = res.hits.filter((h) => h.intercepted).length; if (stopped) this.stat(da, "intc", stopped); }
    res.airdef = p ? p.airdefs.filter((x) => x.wd < 85).length : 0; // working batteries (to tell "no defence" from "no interceptors")
    res.intcValue = res.intcUsed * this.cfg.interceptor.price;
    if (dmg > 0) {
      for (const a of hurt) this.db.put("dmg", `${op.to}:${a.x}:${a.y}`, { x: a.x, y: a.y, bid: a.id, wd: a.after, by: op.from, at: now, ...(a.flat ? { flat: true, lvl: a.lvl } : {}), ...(op.cup ? { cup: op.cup } : {}) }, { k1: String(op.to), at: now });
      this.db.put("hit", op.id, { x: op.x, y: op.y, at: now, from: op.from, dmg: hurt.reduce((n, a) => n + a.dmg, 0) }, { k1: String(op.to), at: now });
    }
    res.state = damageState(res.after).name;
    op.status = "done"; op.result = res; op.doneAt = now;
    this.db.put("op", op.id, op, { k1: String(op.from), k2: String(op.to), at: op.launchAt }); this.feedChanged(op.from, op.to);
    if (op.anon && op.id === `${op.salvo}-0`) { // «B-52» landed: every open game gets «🎬 شوف ضربة الشبح» (the town that sent it stays secret)
      try { this.world?.ghostHit?.({ id: op.salvo, op: op.id, to: op.to, toTown: op.toTown, blocked: res.blocked || "" }); } catch { /* live hints never stop the war */ }
    }
    // notifications for both sides
    const intercepted = res.hits.filter((h) => h.intercepted).length, total = res.hits.length;
    if (res.blocked) {
      const why = { cup: "المدينة في «دوري أبطال الجوف» (خارج وقت المواجهة)", gone: "الهدف ما عاد موجود", shield: "المدينة دخلت درع الحماية", truce: "دخلت الهدنة قبل الوصول", away: "صاحبها غايب وأخذت حدها من الضربات" }[res.blocked];
      this.note(op.from, "result", `📋 عمليتك على «${op.toTown}» ما أصابت: ${why}.`, { op: op.id });
      this.note(op.to, "result", `🛡️ هجوم «${op.fromTown}» ما وصل: ${why}.`, { op: op.id });
    } else if (dmg > 0) {
      const many = res.flat ? ` وصار ${nf(res.flat)} ${res.flat === 1 ? "مبنى" : "مباني"} ركام` : res.area.length > 1 ? ` وتضرر ${nf(res.area.length)} مباني حوله` : "", gone = res.displaced ? `، ونزح ${nf(res.displaced)} ساكن من بيوتهم` : "";
      const toll = res.dead || res.hurt ? ` ⚰️ ${nf(res.dead)} وفاة و🤕 ${nf(res.hurt)} إصابة.` : "";
      this.note(op.to, "hit", `💥 ضربة عسكرية من «${op.fromTown}» على ${op.bname}${many} (أكبر ضرر ${nf(dmg)}٪)${gone}.${toll}${intercepted ? ` (دفاعك اعترض ${nf(intercepted)} من ${nf(total)})` : ""}`, { op: op.id, x: op.x, y: op.y });
      this.note(op.from, "result", `🎯 إصابة ناجحة على ${op.bname} في «${op.toTown}»${many} (أكبر ضرر ${nf(dmg)}٪).${toll}${res.spoils ? ` 💰 غنيمة ${nf(res.spoils)} ريال.` : ""}`, { op: op.id });
      this.news("hit", `${res.flat ? `🌋 «${op.fromTown}» سوّت ${nf(res.flat)} ${res.flat === 1 ? "مبنى" : "مباني"} بالأرض` : `💥 «${op.fromTown}» ضربت ${op.bname}`} في «${op.toTown}»${res.dead || res.hurt ? `: ${nf(res.dead)} وفاة و${nf(res.hurt)} إصابة` : ""}`, op.to);
    } else {
      this.note(op.to, "intercept", `🛡️ دفاعاتك نجحت في اعتراض هجوم «${op.fromTown}».`, { op: op.id });
      this.note(op.from, "result", `🛡️ دفاع «${op.toTown}» اعترض عمليتك.`, { op: op.id });
      this.news("intercept", `🛡️ دفاع «${op.toTown}» صدّ هجوم «${op.fromTown}»`, op.to);
    }
    try { this.tellAlly(op, res); } catch { /* the alliance never stops the war */ }
    // the deputy: repairs and interceptors within the owner's daily budget
    if (them) this.deputy(them, da, now);
    else this.saveAcct(op.to, da);
    if (op.cup) { try { this.world?.cupScored?.(op.cup); } catch { /* the cup never stops the war */ } }
  }

  deputy(info, a, now, refillOnly = false) {
    const day = Math.floor(now / (24 * 3600000));
    if (a.spent.day !== day) a.spent = { day, amt: 0 };
    const budget = deputyBudget(a.settings, info.snap?.era || info.era || 0, this.cfg), left = () => budget - a.spent.amt;
    if (a.settings.refill) {
      const p = this.profileOf(info), room = capacity(p).intc - a.arsenal.intc;
      const n = Math.min(room, Math.floor(left() / this.cfg.interceptor.price), Math.floor(this.available(info, a) / this.cfg.interceptor.price));
      if (n > 0) {
        a.arsenal.intc += n; a.spent.amt += n * this.cfg.interceptor.price;
        this.charge(info.plot, a, n * this.cfg.interceptor.price, `النائب اشترى ${nf(n)} صواريخ اعتراضية`);
        this.note(info.plot, "deputy", `🧑‍💼 النائب عبّى الدفاع الجوي بـ${nf(n)} صواريخ اعتراضية (${nf(n * this.cfg.interceptor.price)} ريال).`);
      }
    }
    if (a.settings.repair && !refillOnly) {
      for (const r of [...this.damage(info.plot).values()].sort((p, q) => q.wd - p.wd)) {
        if (r.rep || r.flat) continue;
        const cost = Math.round(repairCostOf(r.bid, r.wd, this.cfg, info.snap.era || info.era, this.hqLvl(info, r)) * (r.bid === "milhq" ? 1 : this.repairFactor(info.plot)));
        if (cost > left() || cost > this.available(info, a)) continue;
        this.startRepair(info.plot, r, a, cost, now, true);
        a.spent.amt += cost;
      }
    }
    this.saveAcct(info.plot, a);
  }

  startRepair(plot, r, a, cost, now, byDeputy) {
    const ms = Math.round(repairMsOf(r.wd, this.cfg, r.bid) * this.repairFactor(plot));
    this.db.put("dmg", `${plot}:${r.x}:${r.y}`, { x: r.x, y: r.y, bid: r.bid, wd: r.wd, by: r.by, at: r.at, rep: { start: now, end: now + ms, from: r.wd } }, { k1: String(plot), at: now });
    this.db.put("fix", `${plot}:${r.x}:${r.y}`, { at: now }, { k1: String(plot), at: now });
    this.charge(plot, a, cost, `${byDeputy ? "النائب بدأ " : ""}إصلاح ${B[r.bid]?.name || "مبنى"}`);
    this.note(plot, "repair", ms ? `🔧 ${byDeputy ? "النائب بدأ " : "بدأ "}إصلاح ${B[r.bid]?.name || "مبنى"} (${nf(cost)} ريال)، يخلص بعد ${minutesText(ms)}.` : `🔧 ${byDeputy ? "النائب صلّح " : "تصلّح "}${B[r.bid]?.name || "مبنى"} على طول (${nf(cost)} ريال).`, { x: r.x, y: r.y });
    return ms;
  }

  /** The level of the damaged HQ (its price goes by it), from the town's save. */
  hqLvl(info, r) {
    if (r?.bid !== "milhq" || !info) return 0;
    try { return this.profileOf(info)?.hq?.lvl || 0; } catch { return 0; }
  }
  repair(body, me) {
    const x = Math.round(Number(body.x)), y = Math.round(Number(body.y)), now = this.now();
    const info = this.townInfo(me.plot), r = this.damage(me.plot).get(`${x}:${y}`);
    if (!r) return { error: "ما فيه ضرر هنا" };
    if (r.flat) return { error: "هذا ركام: ما يتصلح، شيله وابنِ من جديد" };
    if (r.rep) return { error: "يتصلح الحين" };
    const a = this.acct(me.plot), cost = Math.round(repairCostOf(r.bid, r.wd, this.cfg, info?.snap.era || info?.era, this.hqLvl(info, r)) * (r.bid === "milhq" ? 1 : this.repairFactor(me.plot)));
    if (this.available(info, a) < cost) return { error: "ما يكفي المال" };
    const ms = this.startRepair(me.plot, r, a, cost, now, false);
    this.saveAcct(me.plot, a);
    return { ok: true, ms, charge: this.db.get("charge", `${me.plot}:${a.seq}`) };
  }
  /** Clear the rubble a destructive weapon left: paid now, done after a while; then the land is empty to build on. */
  clearRubble(body, me) {
    const x = Math.round(Number(body.x)), y = Math.round(Number(body.y)), now = this.now();
    const info = this.townInfo(me.plot), key = `${me.plot}:${x}:${y}`, r = this.db.get("dmg", key);
    if (!r?.flat) return { error: "ما فيه ركام هنا" };
    if (r.clr) return { error: now >= r.clr.end ? "انشال الركام" : "يتشال الحين" };
    const a = this.acct(me.plot), cost = Math.round(rubbleCostOf(r.bid, r.lvl, this.cfg, info?.snap.era || info?.era || 0) * this.repairFactor(me.plot)), name = r.bid === "house" ? "مبنى سكني" : B[r.bid]?.name || "مبنى";
    if (!info || this.available(info, a) < cost) return { error: "ما يكفي المال" };
    const ms = Math.round(rubbleMsOf(this.cfg, r.bid) * this.repairFactor(me.plot));
    this.db.put("dmg", key, { ...r, clr: { start: now, end: now + ms } }, { k1: String(me.plot), at: now });
    this.charge(me.plot, a, cost, `شيل ركام ${name}`);
    this.saveAcct(me.plot, a);
    this.note(me.plot, "repair", `🧹 بدأ شيل ركام ${name} (${nf(cost)} ريال)، يخلص بعد ${minutesText(ms)}، وبعدها تقدر تبني مكانه.`, { x, y });
    return { ok: true, ms, charge: this.db.get("charge", `${me.plot}:${a.seq}`) };
  }
}

/** Storage for the war tables in a SQLite Durable Object (one generic table, rows kept as JSON). */
export function sqlWarDb(sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS war (tbl TEXT, id TEXT, k1 TEXT, k2 TEXT, at INTEGER, data TEXT, PRIMARY KEY (tbl, id))`);
  sql.exec(`CREATE INDEX IF NOT EXISTS war_k1 ON war (tbl, k1, at)`);
  sql.exec(`CREATE INDEX IF NOT EXISTS war_k2 ON war (tbl, k2, at)`);
  sql.exec(`CREATE INDEX IF NOT EXISTS war_at ON war (tbl, at)`);
  const rows = (cur) => cur.toArray().map((r) => JSON.parse(r.data));
  // A town's whole damage (every "dmg" row of one k1) kept in memory until one of its rows is written (19 Dec 2026: a war poll
  // read and parsed the same thousands of rows four or five times over, and every open game in a war polls). Each read gets
  // its own copies, so a caller that changes a row changes nothing kept. The world object's own SQL that deletes war rows,
  // and a transaction that fails, call forget().
  const memo = new Map(), whole = (tbl, q) => tbl === "dmg" && q.k1 != null && q.k2 == null && q.either == null && q.upTo == null && q.since == null;
  const copy = (r) => { const o = { ...r }; for (const k in o) { const v = o[k]; if (v && typeof v === "object") o[k] = Array.isArray(v) ? v.slice() : { ...v }; } return o; };
  const drop = (tbl, k1) => { if (tbl === "dmg") memo.delete(String(k1)); };
  return {
    forget: () => memo.clear(),
    get: (tbl, id) => { const r = sql.exec("SELECT data FROM war WHERE tbl = ? AND id = ?", tbl, id).toArray()[0]; return r ? JSON.parse(r.data) : null; },
    put: (tbl, id, row, k = {}) => { drop(tbl, k.k1 ?? String(id).split(":")[0]); sql.exec("INSERT OR REPLACE INTO war (tbl, id, k1, k2, at, data) VALUES (?, ?, ?, ?, ?, ?)", tbl, id, k.k1 ?? null, k.k2 ?? null, k.at ?? 0, JSON.stringify(row)); },
    del: (tbl, id) => { drop(tbl, String(id).split(":")[0]); sql.exec("DELETE FROM war WHERE tbl = ? AND id = ?", tbl, id); },
    delK1: (tbl, k1) => { drop(tbl, k1); sql.exec("DELETE FROM war WHERE tbl = ? AND k1 = ?", tbl, k1); },
    rowsOf: (k) => sql.exec("SELECT tbl, id, k1, k2, at, data FROM war WHERE k1 = ? OR k2 = ?", k, k).toArray().map((r) => ({ ...r, row: JSON.parse(r.data) })),
    rowsNaming: (plot) => sql.exec("SELECT tbl, id, k1, k2, at, data FROM war WHERE tbl IN ('dmg', 'hit') AND k1 != ?", String(plot)).toArray()
      .map((r) => ({ ...r, row: JSON.parse(r.data) })).filter((r) => r.row.by === plot || r.row.from === plot),
    list: (tbl, q = {}) => {
      const lim = Math.max(1, Math.min(10000, q.limit || 500));
      if (whole(tbl, q)) {
        const k = String(q.k1);
        let all = memo.get(k);
        if (!all || (all.length >= all.lim && lim > all.lim)) {
          all = rows(sql.exec(`SELECT data FROM war WHERE tbl = ? AND k1 = ? ORDER BY at DESC LIMIT ${lim}`, tbl, k)); all.lim = lim;
          memo.set(k, all); if (memo.size > 64) memo.delete(memo.keys().next().value);
        }
        return all.slice(0, lim).map(copy);
      }
      const where = ["tbl = ?"], args = [tbl];
      if (q.k1 != null) { where.push("k1 = ?"); args.push(q.k1); }
      if (q.k2 != null) { where.push("k2 = ?"); args.push(q.k2); }
      if (q.either != null) { where.push("(k1 = ? OR k2 = ?)"); args.push(q.either, q.either); }
      if (q.upTo != null) { where.push("at <= ?"); args.push(q.upTo); }
      if (q.since != null) { where.push("at > ?"); args.push(q.since); }
      return rows(sql.exec(`SELECT data FROM war WHERE ${where.join(" AND ")} ORDER BY at DESC LIMIT ${Math.max(1, Math.min(10000, q.limit || 500))}`, ...args));
    }
  };
}

/** The same storage in memory (the trial copy and the tests). */
export function memWarDb(seed) {
  const t = seed || {};
  const key = (tbl) => (t[tbl] ||= {});
  return {
    dump: () => t,
    get: (tbl, id) => (key(tbl)[id] ? JSON.parse(JSON.stringify(key(tbl)[id].row)) : null),
    put: (tbl, id, row, k = {}) => { key(tbl)[id] = { row: JSON.parse(JSON.stringify(row)), k1: k.k1 ?? null, k2: k.k2 ?? null, at: k.at ?? 0 }; },
    del: (tbl, id) => { delete key(tbl)[id]; },
    delK1: (tbl, k1) => { for (const [id, r] of Object.entries(key(tbl))) if (r.k1 === k1) delete key(tbl)[id]; },
    rowsOf: (k) => Object.entries(t).flatMap(([tbl, rows]) => Object.entries(rows).filter(([, r]) => r.k1 === k || r.k2 === k).map(([id, r]) => ({ tbl, id, k1: r.k1, k2: r.k2, at: r.at, row: JSON.parse(JSON.stringify(r.row)) }))),
    rowsNaming: (plot) => ["dmg", "hit"].flatMap((tbl) => Object.entries(key(tbl)).filter(([, r]) => r.k1 !== String(plot) && (r.row.by === plot || r.row.from === plot)).map(([id, r]) => ({ tbl, id, k1: r.k1, k2: r.k2, at: r.at, row: JSON.parse(JSON.stringify(r.row)) }))),
    list: (tbl, q = {}) => Object.values(key(tbl))
      .filter((r) => (q.k1 == null || r.k1 === q.k1) && (q.k2 == null || r.k2 === q.k2) && (q.either == null || r.k1 === q.either || r.k2 === q.either)
        && (q.upTo == null || r.at <= q.upTo) && (q.since == null || r.at > q.since))
      .sort((a, b) => b.at - a.at).slice(0, Math.max(1, Math.min(10000, q.limit || 500))).map((r) => JSON.parse(JSON.stringify(r.row)))
  };
}

Object.assign(WarServer.prototype, joufMixin, marketMixin);
Object.assign(WarServer.prototype, airMixin, spyMixin);
Object.assign(WarServer.prototype, portMixin, portRaidMixin, portNavyMixin);
Object.assign(WarServer.prototype, cupWarMixin);
