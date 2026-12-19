// «دوري أبطال الجوف» in the game's war (the owner, 18 Dec 2026): «تخرب مدنهم فعلا ولكن بعد نهايه الحرب النظام يصلحها»,
// «نهايه المواجهه كل شي يرجع طبيعي قبل حربهم الا خسائرهم بالفلوس والدنانير والؤلو», and the missiles and interceptors they
// used stay used («ماترجع»); «يافزو على تيم معين يجيهم 3 دنانير من فوزهم».
// A match's strikes are ordinary strikes of the war server (plan/resolve in js/warserver.js), let through by the cup
// (world.cupGate): no war declared, no shield or «غايب» in the way. Inside the match all is as in a war: repairs, clearing
// rubble and building (the owner: «خله طبيعي يقدر يشيل ركام ويبني اللي يبي واذا انتهت الحرب وعنده ركام اللعبه ترجع الركام»). When a match starts, each of its towns' war damage rows
// are kept (cupBegin); the score is each town's harm from this match's strikes, counted as in an ordinary war (cupScore);
// when it ends the damage rows are put back as they were (cupEnd) and each winning town gets its dinars.
import { worthOf, MOSQUES } from "./war.js";

export const CUP_DINARS = 3; // each town of the winning alliance, for every match it wins
const DMG_ALL = 10000;
// «عملة التحالف» (the owner, 19 Dec 2026): bought in the Telegram bot and put in by the developer (the control panel's player
// card, like the dinar); spent on the alliance's two upgrades («زيادة نسبة هجوم ٢٪ بـ١٥ عملة … ٤ بـ٣٠ … ٦ بـ٦٠ … ٨ بـ١٢٠ …
// ١٠ بـ٢٤٠ … والدفاع زي الهجوم») or on riyals («المليون بـ٢٠ عملة»). Attack adds, defence takes off, a share of the damage of a
// match's strikes only (ordinary wars never see it).
export const ALLY_COIN = { up: [15, 30, 60, 120, 240], step: 2, moneyCost: 20, money: 1000000, founder: 50 }; // founder: «ابي 50 عمله تكون للمؤسس»

export const cupWarMixin = {
  allyCoins(plot) { return this.acct(plot).acoin || 0; },
  /** Coins in (n > 0) or out (n < 0) of a town's account, logged (the last 30). */
  addAllyCoin(plot, n, why, notify = true) {
    const a = this.acct(plot);
    a.acoin = Math.max(0, (a.acoin || 0) + n);
    a.aclog = [...(a.aclog || []), { at: this.now(), n, why }].slice(-30);
    this.saveAcct(plot, a);
    if (notify && n > 0) this.note(plot, "acoin", `وصلك ${n.toLocaleString("en-US")} من «عملة التحالف»: ${why}`);
    return a.acoin;
  },
  /** The founder's gift when his alliance is made: once a town, ever (a second alliance later gets nothing). */
  allyCoinFounder(plot) {
    const a = this.acct(plot);
    if (a.acoinStart) return false;
    a.acoinStart = this.now(); this.saveAcct(plot, a);
    this.addAllyCoin(plot, ALLY_COIN.founder, "هدية تأسيس التحالف");
    return true;
  },
  /** The control panel's «عملات التحالف» on a player's card: give (or take with a minus). */
  adminAllyCoin(plot, n, why) {
    if (!this.townRow(plot)) return { error: "ما لقينا المدينة" }; // (townName says «مدينة» for any number)
    return { acoin: this.addAllyCoin(plot, n, why || (n > 0 ? "من إدارة الجوف" : "تعديل من إدارة الجوف")) };
  },
  /** 20 coins become a million riyals as a gift charge (src/worker.js adds them to the town's money in the same transaction). */
  allyCoinMoney(plot) {
    const P = ALLY_COIN;
    if (this.allyCoins(plot) < P.moneyCost) return { error: `تحتاج ${P.moneyCost} عملة` };
    this.addAllyCoin(plot, -P.moneyCost, "مليون ريال");
    this.fine(plot, -P.money, "gift", `عملة التحالف: ${P.money.toLocaleString("en-US")} ريال`, "gift", { amount: P.money, title: "مليون ريال", text: `بدّلت ${P.moneyCost} من «عملة التحالف»` });
    return { money: P.money };
  },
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
  /**
   * A town's harm in the match (0–1), counted as in an ordinary war (warHurt in js/warserver.js; the owner, 19 Dec 2026:
   * «ابي نفس قوانين الحرب العاديه»): the worth of what this match's strikes broke, over what still stood for the match. Damage
   * the town had that the match did not do is left out of the worth (repairing it puts it back), and so are the mosques; a
   * building whose rubble was cleared still counts (a building raised on its spot is not counted on top of it: the spot is
   * worth the bigger of the two). cupScore keeps each town's highest percent, so building during a match never lowers it.
   */
  cupHurt(m, snap, plot, enemies) {
    const info = this.townInfo(plot), list = info?.snap.list || [];
    const lvlAt = new Map(list.map((b) => [`${b.x}:${b.y}`, b]));
    let total = list.filter((b) => !(b.build > 0)).reduce((n, b) => n + worthOf(b.id, b.lvl), 0), hurt = 0, stops = 0;
    const ops = [];
    // (a strike is listed by its launch, before the match's first look; only this match's strikes count)
    for (const e of enemies) for (const o of this.db.list("op", { k1: String(e), k2: String(plot), since: snap.at - 24 * 3600000, limit: DMG_ALL })) {
      if (o.cup === m.id && o.status === "done") ops.push(o);
    }
    ops.sort((p, q) => (p.arriveAt || 0) - (q.arriveAt || 0));
    const mine = new Map(), gone = new Set();
    for (const o of ops) {
      stops += (o.result?.hits || []).filter((h) => h.intercepted).length;
      for (const a of o.result?.area || []) {
        const k0 = `${a.x}:${a.y}`, b = lvlAt.get(k0), lvl = a.lvl ?? (b && b.id === a.id ? b.lvl : 0), v = worthOf(a.id, lvl);
        hurt += v * Math.min(100, a.dmg || 0) / 100;
        mine.set(k0, (mine.get(k0) || 0) + (a.dmg || 0));
        const k = `${k0}:${a.id}`;
        if ((!b || b.id !== a.id) && a.flat && !gone.has(k)) { gone.add(k); total += Math.max(0, v - (b ? worthOf(b.id, b.lvl) : 0)); }
      }
    }
    let den = total, old = 0;
    const dmg = this.damage(plot);
    for (const b of list) {
      if (b.build > 0) continue;
      const v = worthOf(b.id, b.lvl);
      if (!v) continue;
      if (MOSQUES.has(b.id)) { den -= v; continue; }
      const d = dmg.get(`${b.x}:${b.y}`);
      if (!d) continue;
      old += v * Math.max(0, (d.flat ? 100 : d.wd || 0) - Math.min(100, mine.get(`${b.x}:${b.y}`) || 0)) / 100;
    }
    den = Math.max(0, den - old);
    return { hurt: den > 0 ? Math.min(1, hurt / den) : hurt > 0 ? 1 : 0, stops, m: { hurt, den, old } };
  },
  /**
   * Each town keeps its highest percent of the match (hurtPeak in js/warserver.js): building or upgrading never lowers it;
   * damage from before the match repaired since the peak is back in the worth, and the peak comes down by it alone.
   */
  cupPeak(m, plot, r) {
    const pk = this.db.get("cuppeak", m.id) || {}, was = pk[plot] || 0, pm = pk.m?.[plot];
    let v = r.hurt, up = false;
    if (v > was) { pk[plot] = v; (pk.m ||= {})[plot] = r.m; up = true; }
    else if (was > v && pm && r.m.old < pm.old - 0.5) {
      const d = pm.den + (pm.old - r.m.old);
      v = Math.max(v, d > 0 ? Math.min(1, pm.hurt / d) : 0);
      pk[plot] = v; pk.m[plot] = { hurt: pm.hurt, den: d, old: r.m.old }; up = true;
    } else v = Math.max(v, was);
    if (up) this.db.put("cuppeak", m.id, pk, { at: this.now() });
    return v;
  },
  /** The match's score: each side's loss (0–100, the average of its towns) and its successful interceptions. */
  cupScore(m) {
    this.cupBegin(m);
    const snap = this.db.get("cupsnap", m.id);
    const towns = {};
    const side = (mine, other) => {
      const rows = mine.map((p) => { const r = this.cupHurt(m, snap, p, other); r.hurt = this.cupPeak(m, p, r); towns[p] = 100 * r.hurt; return r; });
      return { loss: rows.length ? 100 * rows.reduce((n, r) => n + r.hurt, 0) / rows.length : 0, stops: rows.reduce((n, r) => n + r.stops, 0) };
    };
    const A = side(m.a, m.b), B = side(m.b, m.a);
    return { loss: [A.loss, B.loss], stops: [A.stops, B.stops], towns, shots: this.cupShots(m, snap) };
  },
  /** The match's newest strikes, for its map on the cup's page (oldest first): who fired at whom, how many, stopped, buildings hit. */
  cupShots(m, snap) {
    const out = [], all = [...m.a, ...m.b];
    for (const p of all) for (const o of this.db.list("op", { k1: String(p), since: (snap?.at || this.now()) - 24 * 3600000, limit: 300 })) {
      if (o.cup !== m.id || o.status !== "done" || !all.includes(o.to)) continue;
      const hits = o.result?.hits || [], area = o.result?.area || [];
      // where it came down (the middle of what it hit, else its aim), never where it was fired from
      const pts = area.length ? area : Number.isFinite(o.x) ? [o] : [];
      const spot = pts.length ? { x: Math.round(pts.reduce((a, q) => a + q.x, 0) / pts.length), y: Math.round(pts.reduce((a, q) => a + q.y, 0) / pts.length) } : {};
      out.push({ id: o.id, at: o.arriveAt || o.launchAt || 0, from: o.from, to: o.to, n: hits.length, stop: hits.filter((h) => h.intercepted).length, hit: area.length, ...spot });
    }
    return out.sort((x, y) => x.at - y.at).slice(-30);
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
      this.db.del("cuppeak", m.id);
    }
    const won = m.winner === m.teams?.[0] ? m.a : m.winner === m.teams?.[1] ? m.b : [];
    for (const p of won) this.addDinar(p, CUP_DINARS, `فوز في «دوري أبطال الجوف»`);
    this.feedChanged?.(...[...m.a, ...m.b]);
    return { restored, prize: won.length ? { dinars: CUP_DINARS, towns: won } : null };
  },
  /**
   * A prize of the season's end (the developer sets them; the owner, 19 Dec 2026: «جائزه البطل انا احدده»): riyals, dinars and
   * pearls put in one town, once by its key (a second call does nothing). Returns the riyals the town's save must get too.
   */
  cupPrize(o) {
    const key = String(o.key || ""), plot = Number(o.plot);
    if (!key || !Number.isInteger(plot) || this.db.get("cupprize", key)) return { done: true, money: 0 };
    const money = Math.max(0, Math.round(o.money || 0)), dinar = Math.max(0, Math.round(o.dinar || 0)), pearl = Math.max(0, Math.round(o.pearl || 0));
    const why = `${o.title || "جائزة"} في «دوري أبطال الجوف»`;
    // the title by his name in the chat and on the map (the owner, 19 Dec 2026: «ابي يكون بطل الجوف 1 كذا»): kept for good
    const tag = String(o.tag || "").replace(/[<>&"'`]/g, "").trim().slice(0, 34), tier = [0, 1, 2].includes(o.rank) ? o.rank : 2;
    this.db.put("cupprize", key, { plot, money, dinar, pearl, tag, tier, at: this.now() }, { k1: String(plot), at: this.now() });
    if (money) this.fine(plot, -money, "gift", `🏆 ${why}: ${money.toLocaleString("en-US")} ريال`, "gift", { amount: money, title: `🏆 ${o.title || "جائزة البطولة"}`, text: `جائزتك من «دوري أبطال الجوف»${o.season ? ` · ${o.season}` : ""}` });
    if (dinar) this.addDinar(plot, dinar, why);
    if (pearl) { const a = this.acct(plot); a.pearl = Math.round(((a.pearl || 0) + pearl) * 10) / 10; this.saveAcct(plot, a); this.note(plot, "pearl", `🏆 وصلك ${pearl.toLocaleString("en-US")} لولو: ${why}`); }
    return { done: true, money };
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
