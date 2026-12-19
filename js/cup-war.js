// «دوري أبطال الجوف» in the game's war (the owner, 18 Dec 2026): «تخرب مدنهم فعلا ولكن بعد نهايه الحرب النظام يصلحها»,
// «نهايه المواجهه كل شي يرجع طبيعي قبل حربهم الا خسائرهم بالفلوس والدنانير والؤلو», and the missiles and interceptors they
// used stay used («ماترجع»); «يافزو على تيم معين يجيهم 3 دنانير من فوزهم».
// A match's strikes are ordinary strikes of the war server (plan/resolve in js/warserver.js), let through by the cup
// (world.cupGate): no war declared, no shield or «غايب» in the way. Inside the match all is as in a war: repairs, clearing
// rubble and building (the owner: «خله طبيعي يقدر يشيل ركام ويبني اللي يبي واذا انتهت الحرب وعنده ركام اللعبه ترجع الركام»). When a match starts, each of its towns' war damage rows
// are kept (cupBegin); the score is each town's harm from this match's strikes over what stood at the start (cupScore);
// when it ends the damage rows are put back as they were (cupEnd) and each winning town gets its dinars.
import { worthOf, MOSQUES } from "./war.js";

export const CUP_DINARS = 3; // each town of the winning alliance, for every match it wins
const DMG_ALL = 10000;

export const cupWarMixin = {
  /** {match, a, b} = the two towns face each other now; {block} = the cup protects one of them; null = no say. */
  cupGateOf(from, to) {
    try { return this.world?.cupGate?.(Number(from), Number(to)) || null; } catch { return null; }
  },
  /** At a match's first look: keep every town's damage as it stands (once). */
  cupBegin(m) {
    if (this.db.get("cupsnap", m.id)) return;
    const towns = {}, ports = {};
    for (const p of [...m.a, ...m.b]) {
      towns[p] = this.db.list("dmg", { k1: String(p), limit: DMG_ALL });
      const port = this.db.get("acct", String(p))?.port; // the port and its ships' damage (a strike on the sea is the match's too)
      if (port) ports[p] = { down: port.down || null, ships: Object.fromEntries(Object.entries(port.ships || {}).map(([i, sh]) => [i, sh.dmg || null])) };
    }
    this.db.put("cupsnap", m.id, { at: this.now(), a: m.a, b: m.b, towns, ports }, { at: this.now() });
  },
  /** A town's harm in the match (0–1): this match's strikes on it, over its worth less the damage it already had. */
  cupHurt(m, snap, plot, enemies) {
    const info = this.townInfo(plot), list = info?.snap.list || [];
    const lvlAt = new Map(list.map((b) => [`${b.x}:${b.y}`, b]));
    let den = 0;
    const old = new Map((snap.towns[plot] || []).map((d) => [`${d.x}:${d.y}`, d.flat ? 100 : this.wdNow(d, snap.at)]));
    for (const b of list) {
      if (b.build > 0 || MOSQUES.has(b.id)) continue;
      den += worthOf(b.id, b.lvl) * (1 - Math.min(100, old.get(`${b.x}:${b.y}`) || 0) / 100);
    }
    let hurt = 0, stops = 0;
    for (const e of enemies) {
      // (a strike is listed by its launch, before the match's first look; only this match's strikes count)
      for (const o of this.db.list("op", { k1: String(e), k2: String(plot), since: snap.at - 24 * 3600000, limit: DMG_ALL })) {
        if (o.cup !== m.id || o.status !== "done") continue;
        stops += (o.result?.hits || []).filter((h) => h.intercepted).length;
        for (const a of o.result?.area || []) {
          const b = lvlAt.get(`${a.x}:${a.y}`), lvl = a.lvl ?? (b && b.id === a.id ? b.lvl : 0);
          hurt += worthOf(a.id, lvl) * Math.min(100, a.dmg || 0) / 100;
        }
      }
    }
    return { hurt: den > 0 ? Math.min(1, hurt / den) : hurt > 0 ? 1 : 0, stops };
  },
  /** The match's score: each side's loss (0–100, the average of its towns) and its successful interceptions. */
  cupScore(m) {
    this.cupBegin(m);
    const snap = this.db.get("cupsnap", m.id);
    const towns = {};
    const side = (mine, other) => {
      const rows = mine.map((p) => { const r = this.cupHurt(m, snap, p, other); towns[p] = 100 * r.hurt; return r; });
      return { loss: rows.length ? 100 * rows.reduce((n, r) => n + r.hurt, 0) / rows.length : 0, stops: rows.reduce((n, r) => n + r.stops, 0) };
    };
    const A = side(m.a, m.b), B = side(m.b, m.a);
    return { loss: [A.loss, B.loss], stops: [A.stops, B.stops], towns };
  },
  /**
   * The match is over: every town's damage goes back to what it was at the start (what the match broke is whole again,
   * its rubble gone; what was already broken before stays as it was), and each town of the winner gets its dinars.
   * Money, dinars and pearls spent in the match, and the weapons and interceptors used, stay spent.
   */
  cupEnd(m) {
    const snap = this.db.get("cupsnap", m.id), restored = [];
    if (snap) {
      for (const p of [...snap.a, ...snap.b]) {
        const before = snap.towns[p] || [], keep = new Set(before.map((d) => `${d.x}:${d.y}`));
        let fixed = 0;
        // rubble its town started clearing in the match stays its town's choice: the clearing goes on and the spot is his to build
        const clearing = new Set();
        for (const d of this.db.list("dmg", { k1: String(p), limit: DMG_ALL })) {
          if (d.flat && d.clr) { clearing.add(`${d.x}:${d.y}`); continue; }
          if (keep.has(`${d.x}:${d.y}`)) continue;
          this.db.del("dmg", `${p}:${d.x}:${d.y}`); fixed++;
        }
        for (const d of before) if (!clearing.has(`${d.x}:${d.y}`)) this.db.put("dmg", `${p}:${d.x}:${d.y}`, d, { k1: String(p), at: d.at || snap.at });
        // the port and its ships as they were (the fish and goods that burned are spent, like the money)
        const was = snap.ports?.[p];
        if (was) {
          const a = this.acct(p), port = a.port;
          if (port) {
            if (was.down) port.down = was.down; else delete port.down;
            for (const [i, sh] of Object.entries(port.ships || {})) { const d = was.ships?.[i]; if (d) sh.dmg = d; else delete sh.dmg; }
            this.saveAcct(p, a);
          }
        }
        // the people the match's strikes killed or sent to hospital come back (the phone adds them once: cupBack in state)
        let pop = 0;
        for (const e of [...snap.a, ...snap.b]) for (const o of this.db.list("op", { k1: String(e), k2: String(p), since: snap.at - 24 * 3600000, limit: DMG_ALL })) {
          if (o.cup === m.id && o.status === "done") pop += (o.result?.dead || 0) + Math.round((o.result?.hurt || 0) / 2);
        }
        if (pop) this.db.put("cupback", `${m.id}:${p}`, { id: m.id, pop }, { k1: String(p), at: this.now() });
        restored.push({ plot: p, city: this.townInfo(p)?.town || "مدينة", buildings: fixed, pop });
        this.note(p, "repair", `🏆 انتهت مواجهة «دوري أبطال الجوف»: رجعت مدينتك مثل ما كانت قبلها (${fixed} مبنى تصلّح${pop ? `، ورجع ${pop} من أهلها` : ""}). المصاريف والصواريخ اللي استخدمتها ما ترجع.`);
      }
      this.db.del("cupsnap", m.id);
    }
    const won = m.winner === m.teams?.[0] ? m.a : m.winner === m.teams?.[1] ? m.b : [];
    for (const p of won) this.addDinar(p, CUP_DINARS, `فوز في «دوري أبطال الجوف»`);
    this.feedChanged?.(...[...m.a, ...m.b]);
    return { restored, prize: won.length ? { dinars: CUP_DINARS, towns: won } : null };
  },
  /** The people a finished match gives back to this town (the phone adds each once, by its id). */
  cupBack(plot) {
    try { return this.db.list("cupback", { k1: String(plot), since: this.now() - 7 * 24 * 3600000, limit: 20 }).map((r) => ({ id: r.id, pop: r.pop })); } catch { return []; }
  },
  /** Live cup opponents shown to the war room as wars (so their towns can be aimed at). */
  cupRels(plot) {
    let list = [];
    try { list = this.world?.cupMatches?.() || []; } catch { return []; }
    const out = [];
    for (const m of list) {
      if (m.status !== "live") continue;
      const i = m.a.includes(plot) ? 0 : m.b.includes(plot) ? 1 : -1;
      if (i < 0) continue;
      const loss = m.loss || [0, 0], names = m.names || [], left = Math.max(0, (m.endAt || 0) - Date.now()); // the cup keeps wall time
      for (const other of i ? m.a : m.b) {
        const o = this.townInfo(other);
        out.push({ other, town: o?.town || "مدينة", owner: o?.owner || "", era: o?.era || 0, state: "war", cup: m.id, cupName: names.join(" × "),
          cupLoss: { me: loss[i] || 0, them: loss[1 - i] || 0 }, cupTeams: { me: names[i] || "", them: names[1 - i] || "" },
          warStart: this.now(), warEnd: this.now() + left, hist: [], chat: [], chatOpen: false, hurt: null, result: null });
      }
    }
    return out;
  }
};
