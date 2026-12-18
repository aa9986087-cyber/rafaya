// The TRIAL copy only (scripts/bundle.mjs --preview): a practice world of al-Jouf that lives inside the
// page, so the owner can try «صراع الجوف» from one file before anything goes live. It answers the
// game's /api/world/* calls itself, with the same war server (js/warserver.js) the live site runs,
// shorter waits, and three rival towns played by simple bots. Nothing here is ever sent anywhere.
const PV_KEY = "rafaya-visual-preview-v7"; // v7: the state update, everything open (v6: the 100 × 100 map)
globalThis.RAFAYA_PREVIEW_STORAGE = "rafaya-visual-preview-v7:";
globalThis.RAFAYA_TRIAL_QUIET = true; // the owner (7 Dec 2026): nothing pops up by itself in the trial; the notices stay in their menus
globalThis.RAFAYA_PORT_TRIAL = true; // js/port-trial.js: the port beside the city, only in this trial
PORT_CLOCK.min = 1000; PORT_CLOCK.navy = 0.1; // the port in the trial: a minute of its rules is a second (trips, the yard, the protection); the warships: an hour is 6 seconds
Object.assign(PORT_RAID, { mins: 12, compMins: 15 }); // a robbery: 12 s to catch the thief, 15 s to pay (as the port's own trial had them)
const PV_CFG = { ...fastWar(20), ghostRoam: 45000 }; // «B-52» roams 45 s in the trial (3 minutes live)
Object.assign(WAR, PV_CFG); // the game shows the same short waits the trial server uses
// The state update in the trial (the owner, 29 Nov 2026: "everything allowed"): its days are minutes.
Object.assign(JOUF, { cycleMs: 10 * 60000, winAgainMs: 10 * 60000, allyCool: 2 * 60000, voteMs: 3 * 60000, runMs: 3 * 60000, electMs: 3 * 60000, termMs: 12 * 60000, hourMs: 5000, dayMs: 10 * 60000 });
for (const d of COUNCIL_DECISIONS) d.ms = 10 * 60000;
const pvLoad = () => { try { return JSON.parse(localStorage.getItem(PV_KEY) || "null"); } catch { return null; } };
const pvState = pvLoad() || { players: {}, plots: {}, comments: [], war: {}, bots: false, made: Date.now() };
/** The trial's made-up players are always "playing": a trial opened again days later never finds their towns asleep (protected). */
const pvWake = () => { for (const p of Object.values(pvState.players)) if (p.bot && p.plot != null && pvState.plots[p.plot]) pvState.plots[p.plot].updated = Date.now(); };
pvWake(); setInterval(pvWake, 60000);
globalThis.__ROOM = () => ROOM; // the trial's checks look at the war room's map
globalThis.__AIR = { run: (id) => pvRun(id), sheet: () => airbaseSheet(), room: () => warRoom("air"), tap: (x, y) => targetTap(x, y), tg: () => WARX.targeting, st: () => WARX.st, buy: (id) => warApi("air", { req: warReq(), kind: "buy", plane: id }), go: (plane) => startTargeting(pvBot("enemy").plot, { plane }), bld: () => { const i = S.tiles.findIndex((t) => t.b && t.b.id !== "decopart" && !["asphalt", "road"].includes(t.b.id) && canTarget(t.b.id)); return i < 0 ? null : [i % MAP_SIZE, Math.floor(i / MAP_SIZE)]; }, ghostTo: () => startTargeting(pvBot("enemy").plot, { plane: "b52" }), fire: () => fireStrike(), calm: () => { globalThis.__QUIET = 1; } }; // the trial's checks: the airport
globalThis.__RUBBLE = () => { const out = []; S.tiles.forEach((t, i) => { if (t.b?.flat) out.push({ x: i % MAP_SIZE, y: Math.floor(i / MAP_SIZE), id: t.b.id }); }); return out; }; // the trial's checks: the rubble on the town
globalThis.__PUT = (id, x, y, lvl = 0) => { const t = S.tiles[idx(x, y)]; t.t = "sand"; t.b = { id, lvl, res: 0, cond: 100 }; if (B[id].span) { t.b.span = B[id].span; for (let dy = 0; dy < B[id].span; dy++) for (let dx = 0; dx < B[id].span; dx++) if (dx || dy) S.tiles[idx(x + dx, y + dy)].b = { id: "decopart", of: idx(x, y), cond: 100 }; } world.sync(S); }; // the trial's checks: a building, as is
globalThis.__INSPECT = (x, y, z = 0, yaw = null, pitch = null) => { world.focus(x, y); if (z) world.view.zoom = z; if (pitch != null) world.view.pitch = pitch; if (yaw != null) { world.view.yaw = yaw; world.view.yawTarget = yaw; } world.updateCamera(); inspect(x, y); };
globalThis.__OPS = () => pvDb.list("op", {}).map((o) => ({ id: o.id, to: o.to, status: o.status, x: o.x, y: o.y, load: o.load, res: o.result && { flat: o.result.flat, blocked: o.result.blocked, hits: o.result.hits, area: (o.result.area || []).length } }));
const pvSave = () => { try { localStorage.setItem(PV_KEY, JSON.stringify({ ...pvState, war: pvDb.dump() })); } catch { /* full: the trial still runs */ } };
const pvDb = memWarDb(pvState.war);
const pvWorld = {
  portTowns: () => Object.values(pvState.players).filter((p) => p.bot && p.plot != null).map((p) => p.plot),
  town: (plot) => { const t = pvState.plots[plot]; return t ? { ...t } : null; },
  player: (name) => pvState.players[name] || null,
  foodStarterUntil: (name, until) => {
    const player = pvState.players[name];
    if (player && until && !player.foodStarterUntil) player.foodStarterUntil = until;
    return player?.foodStarterUntil || 0;
  },
  news: (kind, text, plot) => pvNews(kind, text, plot),
  ghost: (g) => setTimeout(() => ghostLive(g), 0), // «B-52»: the live socket's word, as the live world sends it
  ghostHit: (h) => setTimeout(() => ghostHitLive(h), 0),
  shownOpenAt: () => pvZero(), // what the countdown shows
  openAt: () => (pvState.zeroLock ? pvState.zeroAt || 0 : 0) // the trial shows the countdown but keeps the war open for its scenarios (only «ساعة الصفر» locks it)
};
/** The trial's world bulletin, like the live one (src/worker.js news()). */
function pvNews(kind, text, plot = null, n = null) {
  pvState.news ||= [];
  if (n != null && pvState.news.some((x) => x.kind === kind && x.plot === plot && x.n === n)) return;
  pvState.news.push({ id: (pvState.news[pvState.news.length - 1]?.id || 0) + 1, kind, plot, n, text, at: Date.now() });
  pvState.news = pvState.news.filter((x, i, all) => Date.now() - x.at < 48 * 3600000 || i >= all.length - 300).slice(-1500); // like the live one: two days
}
const pvWar = new WarServer(pvDb, pvWorld, { cfg: PV_CFG });
const pvHour = () => Math.floor((Date.now() - Date.UTC(2026, 10, 1)) / 50000) + 3;

/** A rival town with roads, homes, a power station, factories and a military base. */
function pvTown(name, plot, owner, era, mil) {
  const s = newGame(plot * 13 + 7, { site: "world", name, terrain: "plain" });
  s.day = pvHour(); s.world = { plot, owner, start: s.day }; s.era = era; s.money = 400000; s.pop = era >= 2 ? 1600 : 400; s.war = { seq: 0 };
  const put = (x, y, id, lvl = 0) => { const t = s.tiles[idx(x, y)]; t.t = "sand"; t.b = { id, lvl, res: id === "house" ? 8 : 0, cond: 100 }; };
  for (let x = 18; x < 54; x++) { put(x, 30, "asphalt"); put(x, 38, "road"); }
  for (let y = 30; y < 39; y++) put(36, y, "road");
  for (let x = 19; x < 52; x += 2) { if (x === 35 || x === 37) continue; put(x, 31, "house", x % 3 ? 3 : 2); put(x, 37, "house", x % 4 ? 2 : 4); }
  put(22, 29, "mosque"); put(30, 29, "school"); put(26, 29, "clinic"); put(34, 29, "park");
  put(40, 29, "generator"); put(43, 29, "factory"); put(46, 29, "workshop"); put(49, 29, "tank"); put(38, 39, "datefactory"); put(41, 39, "mall");
  mil(put);
  return s;
}
function pvMakeBots() {
  if (pvState.bots) return;
  const bots = [
    { name: "أبو_مشعل", town: "هجرة الشعيب", at: [24, 12], era: 2, mood: "enemy", mil: (put) => { put(22, 39, "milhq", 1); put(25, 39, "dronebase", 1); put(28, 39, "missilepad", 1); put(31, 39, "radar", 1); put(33, 39, "airdef", 1); put(44, 39, "airdef"); } },
    { name: "أبو_تركي", town: "النبك", at: [16, 18], era: 2, mood: "calm", mil: (put) => { put(22, 39, "milhq"); put(25, 39, "radar"); put(28, 39, "airdef"); } },
    { name: "سالم_الحربي", town: "الخضراء", at: [27, 19], era: 1, mood: "loud", mil: (put) => { put(22, 39, "milhq"); put(25, 39, "dronebase"); } }
  ];
  for (const b of bots) {
    const plot = worldPlot(b.at[0], b.at[1]);
    const s = pvTown(b.town, plot, b.name, b.era, b.mil);
    pvState.players[b.name] = { name: b.name, plot, created: Date.now() - 3 * 86400000, bot: b.mood };
    pvState.plots[plot] = { plot, owner: b.name, town: b.town, terrain: "plain", pop: s.pop, happy: 62, money: s.money, era: b.era, updated: Date.now(), snapshot: pack(s) };
    const a = pvWar.acct(plot);
    a.arsenal = { drone: b.mood === "enemy" ? 4 : 1, drone2: 0, missile: b.mood === "enemy" ? 2 : 0, missile2: 0, intc: b.mood === "loud" ? 0 : 6 };
    a.settings = { repair: true, refill: true, budget: 20000 };
    pvWar.saveAcct(plot, a);
  }
  pvState.bots = true;
  pvSave();
}

/** The bots: the enemy declares war once you have a command centre and strikes now and then; the others answer offers. */
/** The trial opens on the state update: dinars for everything, a state and cities around to ally with and to vote. */
function pvJoufSetup(me) {
  if (pvState.joufReady || !me) return;
  pvState.joufReady = true;
  pvWar.addDinar(me.plot, 300, "تجربة: دنانير تجرب فيها كل شي", null, false);
  pvWar.note(me.plot, "dinar", "🧪 التجربة على التحديث الجديد: معك ٣٠ مليون و٣٠٠ دينار. اضغط «👑 السيادة» بالقائمة: أعلن دولتك، ابنِ المباني السيادية، اعرض تحالف من خريطة الجوف (يردون عليك)، وصوّت بالمجلس. أيام التحديث هنا دقايق.", {}, false);
  const flags = [{ c1: "#b3132b", c2: "#ffffff", pat: "stripes", em: "swords" }];
  const enemy = pvBot("enemy"), calm = pvBot("calm"), loud = pvBot("loud");
  if (enemy) { pvSetEra(enemy, 5); const a = pvWar.acct(enemy.plot); a.state = { flag: flags[0], title: "سلطان", motto: "القوة للجوف", at: Date.now() }; a.dinar = 30; pvWar.saveAcct(enemy.plot, a); }
  if (calm) pvSetEra(calm, 3);
  if (loud) pvSetEra(loud, 2);
  for (const b of [enemy, calm, loud].filter(Boolean)) { const t = pvState.plots[b.plot]; try { const o = JSON.parse(t.snapshot); o.money = 3000000; t.snapshot = JSON.stringify(o); t.money = 3000000; } catch { /* an old save */ } }
  pvSave();
}
/** The bots of the state update: they answer alliance offers, vote, run for the council and talk in it. */
function pvJoufBots(me) {
  const now = Date.now(), bots = Object.values(pvState.players).filter((p) => p.bot);
  for (const o of pvDb.list("aoffer", { k1: String(me.plot) })) {
    const bot = bots.find((b) => b.plot === o.to);
    if (bot && now - o.at > 8000) pvWar.handle("ally", { req: `pa${now}${bot.plot}`, act: bot.bot === "enemy" && Math.random() < 0.5 ? "reject" : "accept", from: me.plot }, bot);
  }
  for (const p of pvDb.list("cprop", {}).filter((x) => x.status === "open")) for (const bot of bots) {
    if (!p.yes.includes(bot.plot) && !p.no.includes(bot.plot) && Math.random() < 0.5) pvWar.handle("council", { req: `pv${now}${bot.plot}${p.id}`, act: "vote", id: p.id, yes: Math.random() < 0.7 }, bot);
  }
  const pr = pvWar.presRow(now), phase = pvWar.presPhase(pr, now), st = bots.find((b) => pvWar.isState(b.plot));
  if (phase === "run" && st && !pr.cands.includes(st.plot)) { pvWar.addDinar(st.plot, 1, "تجربة", null, false); pvWar.handle("council", { req: `pr${now}`, act: "run" }, st); }
  if (phase === "vote" && pr.cands.length) for (const bot of bots) if (pr.votes[bot.plot] == null && Math.random() < 0.5) pvWar.handle("council", { req: `pe${now}${bot.plot}`, act: "elect", cand: pr.cands[Math.floor(Math.random() * pr.cands.length)] }, bot);
  if (Math.random() < 0.08 && st) { const lines = ["نبي هدنة عامة يا جماعة 🕊️", "إنعاش الاقتصاد ينفعنا كلنا", "اللي يضرب الصغار لازم عقوبات", "صوّتوا لي بالرئاسة 👑"]; pvWar.handle("council", { req: `ps${now}`, act: "say", text: lines[Math.floor(Math.random() * lines.length)] }, st); }
  if (Math.random() < 0.05 && st && !pvDb.list("cprop", { k1: String(st.plot) }).some((x) => x.status === "open")) { const a = pvWar.acct(st.plot); a.dinar = Math.max(a.dinar || 0, 4); pvWar.saveAcct(st.plot, a); pvWar.handle("council", { req: `pp${now}`, act: "propose", kind: ["truce", "boom", "rebuild", "noheavy"][Math.floor(Math.random() * 4)] }, st); }
  // the alliance's private chat: the ally answers now and then
  const al = pvWar.allyOf(me.plot), bot = al && bots.find((b) => b.plot === al.other);
  if (bot && (al.chat || []).slice(-1)[0]?.by === me.plot && Math.random() < 0.5) pvWar.handle("ally", { req: `pc${now}`, act: "say", text: ["أبشر يا خوي 🤝", "معك لآخر شي", "إذا أحد ضربك علمني", "تمام، نتفق"][Math.floor(Math.random() * 4)] }, bot);
}
const PV_LOADED = Date.now();
function pvBots() {
  const me = Object.values(pvState.players).find((p) => !p.bot && p.plot != null);
  if (!me || !pvState.plots[me.plot]?.snapshot) return;
  pvJoufSetup(me);
  try { pvJoufBots(me); } catch (e) { console.warn(e); }
  const mine = snapBuildings(pvState.plots[me.plot].snapshot);
  const hasHQ = mine.list.some((b) => b.id === "milhq");
  for (const bot of Object.values(pvState.players).filter((p) => p.bot)) {
    const rel = relNow(pvDb.get("rel", bot.plot < me.plot ? `${bot.plot}:${me.plot}` : `${me.plot}:${bot.plot}`), Date.now(), PV_CFG);
    const act = (a, extra = {}) => pvWar.handle("rel", { req: `bot${Date.now()}${Math.random()}`, other: me.plot, act: a, ...extra }, bot);
    // answering offers: truces always after a little while, peace from the calm ones (the enemy rarely)
    if (rel.offer && rel.offer.by === me.plot && Date.now() - rel.offer.at > 15000) {
      const yes = rel.offer.kind === "truce" || bot.bot !== "enemy" || Math.random() < 0.3;
      act(yes ? "accept" : "reject");
      continue;
    }
    if (bot.bot === "loud" && hasHQ && rel.state === "peace" && Math.random() < 0.3) act("threat", { text: Math.floor(Math.random() * 6) });
    if (bot.bot !== "enemy" || !hasHQ || (mine.era || 0) < 1) continue;
    if (rel.state === "peace" || rel.state === "tension") act("hostile");
    else if (rel.state === "hostile") act("war");
    else if (rel.state === "war") {
      const last = pvState.lastStrike || 0;
      if (Date.now() - last < 150000 || Date.now() - PV_LOADED < 240000) continue; // the owner (7 Dec 2026): a calm start to try things
      if (WARX.targeting || globalThis.RAFAYA_FILM || WARX.scene) continue; // not while he aims or watches
      const targets = mine.list.filter((b) => canTarget(b.id) && !(b.build > 0)).filter(pvFree(me.plot));
      if (!targets.length) continue;
      const pref = targets.filter((b) => ["generator", "powerplant", "factory", "airdef", "radar", "dronebase", "missilepad", "milhq"].includes(b.id));
      const t = (pref.length ? pref : targets)[Math.floor(Math.random() * (pref.length || targets.length))];
      const a = pvWar.acct(bot.plot);
      a.arsenal.drone = Math.max(a.arsenal.drone, 2); a.arsenal.missile = Math.max(a.arsenal.missile, 1); pvWar.saveAcct(bot.plot, a);
      const load = Math.random() < 0.35 ? { missile: 1 } : { drone: Math.random() < 0.5 ? 2 : 1 };
      const r = pvWar.handle("launch", { op: `bot${Date.now()}`, to: me.plot, x: t.x, y: t.y, load }, bot);
      if (r.ok) pvState.lastStrike = Date.now();
    }
  }
  pvSave();
}

// ---------- war scenarios for the owner's review (trial only) ----------
// Each one puts the owner straight into a case, with the same war server the live site runs.
const pvMe = () => Object.values(pvState.players).find((p) => !p.bot && p.plot != null);
const pvBot = (mood) => Object.values(pvState.players).find((p) => p.bot === mood);
/** The trial's enemy town grows up: most of its houses become apartment blocks and towers, to be seen in the air strike (the owner, 7 Dec 2026). */
function pvTowers(bot) {
  const t = pvState.plots[bot.plot];
  try {
    const o = JSON.parse(t.snapshot); let k = 0;
    if (o.pvTowers) return; o.pvTowers = 1; // once
    o.tiles = o.tiles.map((str) => { const q = String(str).split(":"); if (q[1] === "house" && (k++ % 5) !== 4) q[2] = String([4, 5, 6, 4, 5][k % 5]); return q.join(":"); });
    t.snapshot = JSON.stringify(o);
  } catch { /* it keeps its houses */ }
  if ((t.era || 0) < 5) pvSetEra(bot, 5);
}
/** The trial's enemy town packed around (cx, cy): every free or decor tile in the square becomes an apartment block or tower, roads stay (the owner, 17 Dec 2026: «ابي مدينه مزحومه»). */
function pvDense(bot, cx, cy, r) {
  const t = pvState.plots[bot.plot];
  try {
    const o = JSON.parse(t.snapshot), n = Math.round(Math.sqrt(o.tiles.length)) || MAP_SIZE;
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const i = y * n + x, q = String(o.tiles[i]).split(":"), id = q[1];
      if (q[0] === "water" || (id && B[id] && (B[id].cat !== "deco" || B[id].span || id === "decopart"))) continue;
      o.tiles[i] = `sand:house:${[4, 5, 6, 5, 6][(x * 7 + y * 3) % 5]}:30:0:100:0`;
    }
    t.snapshot = JSON.stringify(o);
  } catch { /* it keeps its land */ }
}
function pvSetEra(bot, era) {
  const t = pvState.plots[bot.plot];
  try {
    const o = JSON.parse(t.snapshot); o.era = era;
    // its command centre grows with it, so it can keep several operations in the air
    o.tiles = o.tiles.map((str) => { const q = String(str).split(":"); if (q[1] === "milhq") q[2] = String(era >= 3 ? 2 : era >= 2 ? 1 : 0); return q.join(":"); });
    t.snapshot = JSON.stringify(o);
  } catch { /* the bot keeps its stage */ }
  t.era = era;
}
/** Put two towns straight into a state (war starts now, no waiting), as if `by` had started it. */
function pvSetRel(by, other, state) {
  const now = Date.now(), a = Math.min(by.plot, other.plot), b = Math.max(by.plot, other.plot);
  const r = { a, b, state, since: now, hist: [{ at: now, by: by.plot, kind: state === "war" ? "war" : state, text: state === "war" ? "إعلان حرب" : state === "hostile" ? "إعلان عداوة" : "صلح" }], lastThreat: {}, offer: null };
  if (state === "war") { r.warStart = now - 1000; r.warEnd = now + PV_CFG.T.war; r.rules = 2; }
  if (state === "peace") { r.hist = []; r.cool = 0; }
  pvWar.saveRel(by.plot, other.plot, r);
}
function pvArm(plot, arsenal) { const a = pvWar.acct(plot); Object.assign(a.arsenal, arsenal); a.reload = {}; pvWar.saveAcct(plot, a); }
/** The owner's arsenal filled for a try (to the store, or a dozen of each in open war). */
function pvFill(me) {
  const st = pvWar.handle("state", { since: 0, seq: 0 }, me);
  if (st.error) return;
  const a = pvWar.acct(me.plot), p = st.profile, c = { ...st.caps };
  if (c.open) { c.drones = Math.min(c.drones, 12); c.missiles = Math.min(c.missiles, 12); } // open war: a good stock to try, not the (unlimited) store
  const can = (w) => !weaponBlocker(p, w);
  const drones = ["drone2", "drone"].filter(can), missiles = ["storm", "quake", "missile2", "missile"].filter(can);
  a.arsenal = { drone: 0, drone2: 0, missile: 0, missile2: 0, quake: 0, storm: 0, intc: p.airdefs.length || (p.forts || []).length ? c.intc : 0 };
  drones.forEach((w, i) => { a.arsenal[w] = i === drones.length - 1 ? c.drones - drones.slice(0, -1).reduce((n, x) => n + a.arsenal[x], 0) : Math.floor(c.drones / drones.length); });
  missiles.forEach((w, i) => { a.arsenal[w] = i === missiles.length - 1 ? c.missiles - missiles.slice(0, -1).reduce((n, x) => n + a.arsenal[x], 0) : Math.floor(c.missiles / missiles.length); });
  a.reload = {}; pvWar.saveAcct(me.plot, a);
}
/** The bot fires a salvo: n spots in the owner's town at once, as the live server allows a player to. */
function pvSalvo(bot, n, w = "missile", to = null) {
  pvLandAll();
  const me = to || pvMe(), mine = snapBuildings(pvState.plots[me.plot].snapshot);
  const spots = mine.list.filter((b) => canTarget(b.id) && !(b.build > 0) && b.id !== "asphalt" && b.id !== "road").filter(pvFree(me.plot)).sort(() => Math.random() - .5).slice(0, n);
  const a = pvWar.acct(bot.plot); a.arsenal = { drone: 8, drone2: 6, missile: 8, missile2: 6, intc: 6 }; a.reload = {}; pvWar.saveAcct(bot.plot, a);
  // its launchers grow for the scenario so the whole salvo can go at once
  const t = pvState.plots[bot.plot];
  try { const o = JSON.parse(t.snapshot); o.tiles = o.tiles.map((str) => { const q = String(str).split(":"); if (q[1] === "missilepad") q[2] = "2"; if (q[1] === "dronebase") q[2] = "2"; return q.join(":"); }); t.snapshot = JSON.stringify(o); } catch { /* as it is */ }
  return pvWar.handle("salvo", { op: `bs${Date.now()}${Math.random()}`, to: me.plot, targets: spots.map((b, i) => ({ x: b.x, y: b.y, load: { [w !== "missile" ? w : i >= 3 ? "drone2" : i % 2 ? "missile2" : "missile"]: 1 } })) }, bot);
}
/** The bot fires one destructive weapon at the thickest block of the owner's town (where most buildings stand). */
function pvHeavy(bot, w = "quake") {
  pvLandAll();
  const me = pvMe(), mine = snapBuildings(pvState.plots[me.plot].snapshot).list.filter((b) => canTarget(b.id) && !(b.build > 0) && !["asphalt", "road"].includes(b.id)).filter(pvFree(me.plot));
  const near = (b) => mine.filter((o) => Math.hypot(o.x - b.x, o.y - b.y) <= WEAPONS[w].blast).length + (b.id === "house" ? 0.5 : 0);
  const spot = mine.filter((b) => !(b.id === "house" && !b.lvl)).sort((p, q) => near(q) - near(p))[0];
  pvArm(bot.plot, { [w]: 2 });
  const t = pvState.plots[bot.plot];
  try { const o = JSON.parse(t.snapshot); o.tiles = o.tiles.map((str) => { const q = String(str).split(":"); if (q[1] === "missilepad") q[2] = "2"; return q.join(":"); }); t.snapshot = JSON.stringify(o); } catch { /* as it is */ }
  return spot ? pvWar.handle("launch", { op: `hv${Date.now()}${Math.random()}`, to: me.plot, x: spot.x, y: spot.y, load: { [w]: 1 } }, bot) : { error: "no target" };
}
/** Everything still in the air lands now (so a new scenario never waits on the last one's flights). */
/** A spot the server takes now: not a building under repair (protected until its repair is done, js/warserver.js). */
const pvFree = (plot) => { const now = pvWar.now(); return (b) => { const r = pvDb.get("dmg", `${plot}:${b.x}:${b.y}`); return !(r?.rep && now < r.rep.end && r.bid === b.id); }; };
function pvLandAll() {
  for (const f of pvDb.list("fly", {})) { const op = pvDb.get("op", f.id); if (op?.status === "flying") { op.arriveAt = Date.now() - 1; pvDb.put("op", op.id, op, { k1: String(op.from), k2: String(op.to), at: op.launchAt }); } pvDb.put("fly", f.id, { id: f.id, at: Date.now() - 1 }, { at: Date.now() - 1 }); }
  pvWar.settle();
}
function pvLaunchFrom(bot, load) {
  const me = pvMe(), mine = snapBuildings(pvState.plots[me.plot].snapshot);
  const t = mine.list.filter((b) => canTarget(b.id) && !(b.build > 0)).filter(pvFree(me.plot)).sort(() => Math.random() - .5)[0];
  pvArm(bot.plot, { drone: 6, drone2: 4, missile: 4, missile2: 2 });
  return t ? pvWar.handle("launch", { op: `sc${Date.now()}${Math.random()}`, to: me.plot, x: t.x, y: t.y, load }, bot) : { error: "no target" };
}
/** The bot fires at the owner's town: n operations at different buildings. Returns how many left. */
function pvStrike(bot, n, load) {
  pvLandAll();
  const me = pvMe(), mine = snapBuildings(pvState.plots[me.plot].snapshot);
  const targets = mine.list.filter((b) => canTarget(b.id) && !(b.build > 0)).filter(pvFree(me.plot)).sort(() => Math.random() - .5);
  let sent = 0, why = "";
  for (const t of targets) {
    if (sent >= n) break;
    pvArm(bot.plot, { drone: 6, drone2: 4, missile: 4, missile2: 2 });
    const r = pvWar.handle("launch", { op: `sc${Date.now()}${Math.random()}`, to: me.plot, x: t.x, y: t.y, load }, bot);
    if (r.ok) sent++; else why = r.error || why;
  }
  return { sent, why };
}
/** The land of «الايطريه» (the developer's town, plot DEV_PLOT): its sand, wadi, lake and fayda, run-length coded. */
const PV_DEV_LAND = "52sr10sr46sr3sr5sr102sr17sr4sr15sf4sr15sr14sr3sr11sr4srsr11sr28s3f25sr22sr25sr22s3f41sr6sr37sr11sf7sr60sr10sr19s2f27sr19sr34sr22s2r12sr65sr51sr17sr19sr17sr4sr3sr4sr13sr20sr2sr9sr8sr8sr9srf68sr27sfs2f12sr40sr10sr30sr5f7s2r20sr6sr33sr24sf2sf9sr9sr86sr119s2f64sr30srs4f6sr6sr53sr13sf14s4f75sr4s2f16sr6sr3sr17sr35sr5sr9s3f13sr13sr11sr7srs2r21sr19sr4s3f19sr12sr66sf2sr44sr29s3f8sr12sr29sr2sr9sr6s2r24s3f43sr3sr4sr44sf26sr19sr76sr41s2r2f32sr12sr26sr22s5f30sr20sr7s6f5sr25srf12sr52sfr14s2r56srsr65sr25sr12sr59sf63sr6sr16w11s3f16sr15sfsr12sr14s24wsr9s3f13sr4sr12s3f9s3w4sr7s28w5sr7sf9sr3sr6sr10s3f7s5w2s3w5s14w16s17w7sr19s3f7s6w2sw4s9w11sr12s25w20s2w4sr5w5sw4s5w8sr19s27ws2l2s11ws11w10s5w21sr13s3f9s11w4l6ws15w14s3f29sr9sr13sr3w4l13w2s5w5sr9s4f2sr22sr2sr12srsr3sf8sw2s2l11sw25sf3sr42s4f5sr41sr29sr14sr4s3f97sf3sr2sr161sr11sr9sr6sr10sf4sr3sr48sr40s2f52sr15sr28s3f47s3fsr12sr21sr9s4f4sr12sr24sr4s2f24sr11sr10srs2f33s2f13sfr16sr13srsr5sr2sr40s2f14sfsr57sr7sr13s3f37sr7sr27sr7sr31s2r62sr53sr27srsr20sr14sr5srsr23sr35sr72sr15sr14s2f6sr90s5f46sr12s2r4sr5srsf5sr18sf54sr11sr5s6f21s2f6sr4sr12sr12s3f4s3fr12sr13sf50sr2sr9s3f2s4f27sr2sr19sr21sr18s3f51sr5sr2sr128sr24srs2r2srs3fr4srsr7sr14sr50sr14s4f12sr22sr21sr21sr12s2r3f5sr45sr7sr33srs3f13sr49srsr9sr21s3f12sr14sr7srsr42sr13sr2s2f14sr10s2f3sr18sr25sr13sr9sf14sr10s2fr55sfsf39s3f39sr3s2r6sr3s3f20srsr16sf37sr20s2f7sr10sr20sf18sr36srs3fr24sf2sr42sr48sr4s4f32sr64sr2f32sr47sr3sr13sf50sr8sr32sr6sf24sr32sr40sr69sr50sr87sr8s3f12sr47sf36sfs2f8sr14sr6sr55sr11s2f12sr40srsr7sr28sr5sf21sr2sr4sr68srf48sr19sr21srsr7sr4s3f5sr16sr6sr66srsf40sr16sr31srsr7s2f11sr5sr22sr10sr8sr13sr2sr8sr8sr2s2f17sr63sr31sr11sr13sr5sr3sr10sr9sr38sr22sr2sr15s2f10sr28sr2sr5s2r10sr23sr2sr11s3f95srs3f4sr18sr2sr8sr26sr14sr18sr5sr20sr17s2r6srsr6sr6sr24sr13sr21sr11sr3sr7sr12sr35sr7srsr28sr2sr34sr15sr6sr11sr15sr4s2r15sr2sr24sr45sr10sr11sr57sr6s";
function pvDevTown(s) {
  const kind = { s: "sand", r: "rock", w: "wadi", l: "lake", f: "fayda" }; let i = 0;
  for (const [, n, c] of PV_DEV_LAND.matchAll(/(\d*)([srwlf])/g)) for (let k = 0; k < (Number(n) || 1); k++) s.tiles[i++].t = kind[c];
  devTown(s); s.state = true; s.name = "الايطريه";
  return s;
}
/** «مركز الاستخبارات» put on empty land of the owner's town (the trial: to send a spy drone at once). */
function pvIntel(s) {
  if (s.tiles.some((t) => t.b?.id === "intel")) return true;
  const n = Math.round(Math.sqrt(s.tiles.length));
  for (let y = 4; y < n - 5; y++) for (let x = 4; x < n - 5; x++) {
    const free = [[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => !s.tiles[idx(x + dx, y + dy)].b && !cantBuild(s, x + dx, y + dy, "park"));
    if (!free) continue;
    s.tiles[idx(x, y)].b = { id: "intel", lvl: 0, res: 0, day: s.day, cond: 100, span: 2 }; placeParts(s, idx(x, y));
    return true;
  }
  return false;
}
const PV_SCENARIOS = [
  ["jspy", "🛸 مسيّرة تجسس: أرسلها على مدينة", "مدينتك دولة وفيها «مركز الاستخبارات» ومعك ٥ ملايين. افتح «القيادة ← ⚔️ الحرب ← 🛸 مسيّرة تجسس»، اختر مدينة وأرسل، وبعد ٥ دقايق يجيك التقرير.", () => {
    S.era = Math.max(S.era, 5); S.state = true; S.money = Math.max(S.money, 5000000);
    if (!pvIntel(S)) throw new Error("ما فيه أرض فاضية للمركز");
    world.sync(S); refresh(); save(); setTimeout(() => worldSync(true), 50);
    return { msg: "🛸 مركز الاستخبارات جاهز: أرسل المسيّرة من القيادة", room: "attack" };
  }],
  ["jspyover", "🛸 مسيّرة غريبة فوق ديرتك", "«هجرة الشعيب» أرسلت مسيّرة تجسس تحوم فوق ديرتك ٥ دقايق. دوّرها بديرتك واضغط عليها ودمّرها: يطلع اسمهم بالنشرة.", () => {
    const me = pvMe(), en = pvBot("enemy"), now = pvWar.now(), id = `spy:${en.plot}:${now}`, end = now + SPY.hover;
    pvWar.db.put("spy", id, { id, from: en.plot, to: me.plot, town: pvState.plots[me.plot].town, mine: pvState.plots[en.plot].town, at: now, end, status: "over", seed: Math.floor(Math.random() * 1e6) }, { k1: String(me.plot), k2: String(en.plot), at: now });
    pvWar.db.put("due", id, { id, kind: "spy", at: end }, { at: end });
    return { msg: "🛸 فيه مسيّرة غريبة تحوم فوق ديرتك: دوّرها واضغط عليها", room: "none" };
  }],
  ["devtown", "👑 ديرتك: الايطريه (دولة المطور)", "مدينتك تصير «الايطريه» بالتصميم الكامل: القصر ونصب المطور ونافورة التاج والبوابات والأعلام، وكل الأرض مبنية.", () => {
    pvDevTown(S); world.newTown(); world.sync(S, { tiles: true, roads: true, buildings: true }); refresh();
    world.focus(49, 49); world.view.zoom = 1.1; world.updateCamera();
    return { msg: "👑 هذي الايطريه. تجوّل فيها", room: "none" };
  }],
  ["devvisit", "👀 زيارة الايطريه (مثل أي لاعب)", "تدخل الايطريه كأنك لاعب ثاني: تشوف الترحيب الملكي وشارة «ديرة المطوّر».", () => {
    const t = pvDevTown(newGame(714, { name: "الايطريه", site: "world", terrain: "plain" })); t.world = { plot: DEV_PLOT, owner: "ابراهيم", start: t.day };
    pvState.plots[DEV_PLOT] = { plot: DEV_PLOT, owner: "ابراهيم", town: "الايطريه", terrain: "plain", pop: t.pop, happy: t.happy, money: 0, era: 5, updated: Date.now(), snapshot: pack(t) };
    pvSave(); setTimeout(() => visitTown(DEV_PLOT), 200);
    return { msg: "👀 تزور الايطريه", room: "none" };
  }],
  ["fullcity", "🏙️ مدينة مليانة (لمخططاتي)", "تتعبى كل أرض مدينتك بمباني وشوارع، عشان تجرب «✏️ تعديل ← 📐 مخططاتي»: رتّب شوي، احفظ، اطلع، وارجع كمّل.", () => {
    pvFullCity(S); S.era = 5; world.sync(S); refresh(); // the numbers at the top show the full town at once
    return { msg: "🏙️ تعبّت المدينة. افتح ✏️ تعديل ← 📐 مخططاتي", room: "none" };
  }],
  // ---------- the state update (docs/STATE_PLAN.md) ----------
  ["jguide", "📖 شرح التحديث (اللي يطلع للاعبين)", "الصفحات اللي تطلع لكل لاعب أول ما يفتح اللعبة بعد التحديث، وتبقى بـ«النشرة ← التحديثات».", () => {
    setTimeout(() => stateGuide(0), 300);
    return { msg: "📖 هذا اللي يشوفه اللاعب أول مرة", room: "none" };
  }],
  ["jbounty", "🎯 صيد الرؤوس: المطلوبين", "«هجرة الشعيب» حطت على راسك مكافأة سرية، و«النبك» مطلوب عليه مكافأة كبيرة وأنت بحرب معه: اهزمه بالحرب واقبضها فوق جائزة الحرب، أو حط أنت مكافأة على أحد، أو ادفع فديتك.", () => {
    const me = pvMe(), en = pvBot("enemy"), calm = pvBot("calm"), loud = pvBot("loud");
    for (const p of [me, en, calm, loud]) pvWar.addDinar(p.plot, 300, "تجربة", null, false);
    for (const b of pvDb.list("bounty", {})) pvDb.del("bounty", String(b.to));
    pvWar.handle("bounty", { req: `pb${Date.now()}a`, sub: "put", to: me.plot, n: 45 }, en);
    pvWar.handle("bounty", { req: `pb${Date.now()}b`, sub: "put", to: calm.plot, n: 90 }, loud);
    pvWar.handle("bounty", { req: `pb${Date.now()}c`, sub: "put", to: calm.plot, n: 60 }, en);
    pvSetRel(me, calm, "war");
    pvArm(me.plot, { missile: 6, missile2: 3 });
    setTimeout(() => { WNEWS.tab = "records"; recordsSheet(); }, 400);
    return { msg: "🎯 على راسك مكافأة! و«" + (pvState.plots[calm.plot]?.town || "") + "» مطلوب بـ١٥٠ دينار: اهزمه بالحرب واقبضها", room: "none" };
  }],
  ["jmedals", "🏅 سجل الأوسمة وأبطال الدورة", "تخلص دورة الأوسمة الحين: يطلع لك مين فاز، وبعدها تشوف بالنشرة «سجل الأوسمة»: مين ماسك كل وسام للحين بالدورة الجديدة.", () => {
    const me = pvMe(), en = pvBot("enemy"), calm = pvBot("calm"), give = (plot, st) => { const a = pvWar.acct(plot); for (const [k, n] of Object.entries(st)) pvWar.stat(a, k, n); pvWar.saveAcct(plot, a); };
    give(me.plot, { hits: 6, wins: 2 }); give(en.plot, { defHits: 3, hits: 4 }); give(calm.plot, { intc: 5 });
    const now = Date.now(), c = pvWar.cycleNow(); c.end = now - 1; pvDb.put("jmeta", "cycle", c, { at: now }); pvWar.closeCycle(now);
    give(en.plot, { hits: 2, intc: 3 }); give(me.plot, { hits: 1, defHits: 2 }); give(calm.plot, { wins: 1 }); pvWar.medalCache = null;
    try { store.set("rafaya-medal-cycle-seen", "0"); } catch { /* fine */ }
    return { msg: "🏅 انتهت دورة الأوسمة: شوف الفائزين، وبعدها «📜 سجل الأوسمة»", room: "none" };
  }],
  ["jwarcard", "📊 بطاقة الحرب بعد نهاية الحرب", "حرب سريعة مع «هجرة الشعيب»: ضربات من الطرفين، وبعدها تخلص الحرب ويطلع لك النصر و«📊 بطاقة الحرب» تشاركها.", () => {
    const me = pvMe(), en = pvBot("enemy");
    pvSetRel(me, en, "war");
    pvArm(me.plot, { missile: 6, missile2: 4, drone2: 4 });
    const theirs = snapBuildings(pvState.plots[en.plot].snapshot).list.filter((b) => canTarget(b.id) && !(b.build > 0) && !["asphalt", "road"].includes(b.id)).filter(pvFree(en.plot)).slice(0, 6);
    const errs = [];
    theirs.forEach((b, i) => { const ac = pvWar.acct(me.plot); ac.reload = {}; pvWar.saveAcct(me.plot, ac); const r = pvWar.handle("launch", { op: `wc${Date.now()}${i}`, to: en.plot, x: b.x, y: b.y, load: { [["missile", "missile2", "drone2"][i % 3]]: 1 } }, me); if (r.error) errs.push(r.error); pvLandAll(); });
    pvSalvo(en, 2, "drone");
    pvLandAll();
    const r = pvWar.rel(me.plot, en.plot); r.warEnd = Date.now() - 1; r.warStart = Math.min(r.warStart, Date.now() - 60000); pvWar.saveRel(me.plot, en.plot, r);
    pvWar.settle(); pvWar.rel(me.plot, en.plot); // its end is judged now
    return { msg: errs.length ? `ما زبط: ${errs[0]}` : "⚔️ خلصت الحرب: شوف النتيجة و«📊 بطاقة الحرب»", room: "none" };
  }],
  ["jair", "✈️ المطار العسكري والطيارات", "يتبنى لك «المطار العسكري» ومعك ٤٠ مليون و٦٠ دينار، و«هجرة الشعيب» بينك وبينها حرب: اضغط المطار واشترِ الطيارات، وبعدها «غرفة العمليات ← ✈️ الطيران» وأرسلها.", () => {
    const me = pvMe(), en = pvBot("enemy"), now = Date.now();
    pvWar.addDinar(me.plot, Math.max(0, 60 - pvWar.dinarOf(me.plot)), "تجربة: دنانير المطار");
    S.era = Math.max(S.era, 3); S.money = Math.max(S.money, 40000000);
    if (!S.tiles.some((t) => t.b?.id === "milhq")) globalThis.__PUT("milhq", 2, 2);
    if (!S.tiles.some((t) => t.b?.id === "airbase")) {
      const free = (x, y) => [0, 1, 2].every((dx) => [0, 1, 2].every((dy) => { const t = S.tiles[idx(x + dx, y + dy)]; return t && !t.b && t.t !== "water" && t.t !== "lake"; }));
      const c = Math.floor(MAP_SIZE / 2); let at = null;
      for (let r = 2; r < c && !at; r++) for (let y = c - r; y <= c + r && !at; y++) for (let x = c - r; x <= c + r && !at; x++) if (x > 0 && y > 0 && x < MAP_SIZE - 3 && y < MAP_SIZE - 3 && free(x, y)) at = [x, y];
      if (at) globalThis.__PUT("airbase", at[0], at[1]);
      const a = pvWar.acct(me.plot); a.air = { ...(a.air || {}), permit: now }; pvWar.saveAcct(me.plot, a); // its dinars: as if paid
    }
    if (pvWar.rel(me.plot, en.plot)?.state !== "war") pvWar.saveRel(me.plot, en.plot, { a: Math.min(me.plot, en.plot), b: Math.max(me.plot, en.plot), state: "war", since: now, warStart: now, warEnd: now + 3600000, rules: 2, hist: [{ at: now, by: me.plot, kind: "war", text: "إعلان حرب" }], lastThreat: {} });
    pvTowers(en);
    refresh(); save(); setTimeout(() => worldSync(true), 50);
    return { msg: "✈️ المطار جاهز: اضغط عليه واشترِ طياراتك، والحرب مع «هجرة الشعيب» شغالة", room: "none" };
  }],
  ["jb52", "🌑 الشبح B-52 يحوم بالخريطة", "يتبنى لك المطار ومعك «الشبح B-52» جاهز: افتح «غرفة العمليات ← ✈️ الطيران» وأطلقه على أي مدينة (بدون حرب). كل اللي فاتحين اللعبة يجيهم إنذار، والشبح يحوم بالخريطة (بالتجربة ٤٥ ثانية بدل ٣ دقايق)، وبعدها يضرب ويطلع للكل زر «🎬 شوف ضربة الشبح».", () => {
    const me = pvMe(), en = pvBot("enemy"), now = Date.now(); PV_SCENARIOS.find((x) => x[0] === "jair")[3]();
    const r = pvWar.rel(me.plot, en.plot); if (r) { r.state = "peace"; r.since = now; r.warEnd = now - 1; pvWar.saveRel(me.plot, en.plot, r); } // no war: the B-52 needs none
    const a = pvWar.acct(me.plot), air = pvWar.airOf(a); air.planes.b52 = 1; air.ready.b52 = 0; a.pearl = Math.max(a.pearl || 0, 60);
    pvWar.saveAcct(me.plot, a); pvSave();
    return { msg: "🌑 الشبح جاهز: «غرفة العمليات ← ✈️ الطيران» وأطلقه", room: "air" };
  }],
  ["jb52see", "👀 واحد أطلق الشبح: وش يشوف الناس", "مثل ما يشوف أي لاعب فاتح اللعبة: واحد مجهول يطلق «الشبح B-52» على أزحم مكان بـ«هجرة الشعيب» (مدينة كبيرة وأبراجها متلاصقة)، يجيك إنذار، والشبح يحوم بالخريطة (بالتجربة ٤٥ ثانية بدل ٣ دقايق)، وبعدها يطلع لك زر «🎬 شوف ضربة الشبح».", () => {
    const me = pvMe(), en = pvBot("enemy"); PV_SCENARIOS.find((x) => x[0] === "jb52")[3]();
    setTimeout(() => { // once its airport reached the server: the sortie goes as if from another phone (this one never fired it)
      // the owner: on the thickest spot of the town (the most buildings side by side under its blast)
      const all = snapBuildings(pvState.plots[en.plot].snapshot).list, ok = all.filter((x) => canTarget(x.id) && !(x.build > 0) && !["asphalt", "road"].includes(x.id));
      const under = (x) => blastArea(all, x.x, x.y, WEAPONS.b52b.blast).filter((y) => !["asphalt", "road"].includes(y.id) && B[y.id]?.cat !== "road").length;
      const b = ok.reduce((best, x) => (!best || under(x) > under(best) ? x : best), null);
      if (b) pvDense(en, b.x, b.y, 7); // the owner: «ابي مدينه مزحومه»: the land around it packed with blocks and towers
      const r = b ? pvWar.handle("air", { op: `airsee${Date.now()}`, kind: "sortie", plane: "b52", to: en.plot, targets: [{ x: b.x, y: b.y }] }, me) : { error: "ما لقيت هدف" };
      if (r.error) toast(`ما زبط: ${r.error}`, "bad"); pvSave();
    }, 4000);
    return { msg: "👀 بعد ثواني يطلع الشبح: خلك بمدينتك أو افتح الخريطة", room: "none" };
  }],
  ["jport", "⚓ الميناء من السيرفر", "مرحلتك «الحاضرة الكبرى» ومعك ٤٠ مليون، والميناء مستوى ٣ وبمخزنه سمك يكفي تبني وتطوّر: اضغط «الميناء» وأرسل السفن (بالتجربة: الدقيقة = ثانية، والسيرفر يحسب الصيد حتى وأنت طالع).", () => {
    const me = pvMe(); S.era = Math.max(S.era, 5); S.money = Math.max(S.money, 40000000);
    const a = pvWar.acct(me.plot), port = pvWar.portOf(a);
    port.built = true; delete port.building; port.ships[0] ||= { up: 0, state: "dock" };
    port.lvl = Math.max(port.lvl, 2);
    for (const [k, n] of Object.entries({ sardine: 420, salmon: 520, tuna: 480, flat: 270, safi: 270, clown: 300, hamour: 400, whale: 12 })) port.wh[k] = Math.max(port.wh[k] || 0, n);
    for (const i of [1, 2]) port.ships[i] ||= { up: 0, state: "dock" };
    pvWar.saveAcct(me.plot, a);
    pvPortBotsSetup();
    refresh(); save(); setTimeout(() => worldSync(true), 50);
    return { msg: "⚓ الميناء جاهز: اضغط «الميناء» وجرّب", room: "none" };
  }],
  ["jnavy", "⚓ الميناء الحربي والحرب البحرية", "مثل «الميناء من السيرفر»، ومعك الميناء الحربي مبني (البارجة والغواصة تشتريها منه) و٤٥ لولو والسمك والفلوس اللي تكفيها، وحرب مع «هجرة الشعيب»: اضرب سفنه بالبحر، وأطلق توماهوك والكاسر على مدينته من «الحربي»، وهو يضرب ميناءك وسفنك.", () => {
    const me = pvMe(), en = pvBot("enemy"), now = Date.now(); PV_SCENARIOS.find((x) => x[0] === "jport")[3]();
    const a = pvWar.acct(me.plot), port = pvWar.portOf(a); a.pearl = Math.max(a.pearl || 0, 45);
    port.navy = { base: { state: "done", up: 0 } }; // the owner: the base comes alone, he buys the ships
    pvTowers(en); // his town with apartment blocks and towers, to see them hit
    for (const [k, n] of Object.entries({ whale: 40, hamour: 1200 })) port.wh[k] = Math.max(port.wh[k] || 0, n); S.money = Math.max(S.money, 30000000);
    a.arsenal.missile = Math.max(a.arsenal.missile || 0, 10); a.arsenal.drone = Math.max(a.arsenal.drone || 0, 10);
    pvWar.saveAcct(me.plot, a);
    if (pvWar.rel(me.plot, en.plot)?.state !== "war") pvWar.saveRel(me.plot, en.plot, { a: Math.min(me.plot, en.plot), b: Math.max(me.plot, en.plot), state: "war", since: now, warStart: now, warEnd: now + 3600000, rules: 2, hist: [{ at: now, by: me.plot, kind: "war", text: "إعلان حرب" }], lastThreat: {} });
    pvSave(); setTimeout(() => worldSync(true), 50);
    return { msg: "⚓ الميناء الحربي مبني: اشترِ البارجة والغواصة منه، وأنت بحرب مع «هجرة الشعيب»", room: "none" };
  }],
  ["jnavyfire", "🚀 الغواصة والبارجة جاهزة: جرّب الإطلاق", "تجربة سريعة: مثل «الميناء الحربي» بس الغواصة والبارجة مشتراة وجاهزة (في اللعبة تشتريها أنت من الميناء الحربي). افتح «القيادة ← 🚢 البحرية» وأطلق على «هجرة الشعيب».", () => {
    const me = pvMe(); PV_SCENARIOS.find((x) => x[0] === "jnavy")[3]();
    const a = pvWar.acct(me.plot), port = pvWar.portOf(a);
    port.navy.sub = { state: "done", up: 0, ready: 0 }; port.navy.bs = { state: "done", up: 0, ready: 0 };
    pvWar.saveAcct(me.plot, a); pvSave();
    return { msg: "🚀 جاهزة: افتح «القيادة ← 🚢 البحرية»", room: "navy" };
  }],
  ["jsea", "🌊 مدينة كاملة: تحديث البحر والسماء", "مدينتك «الحاضرة الكبرى» ومعك ٨٠ مليون و٨٠ دينار و٦٠ لولو: المطار مبني (اشترِ الطيارات)، الميناء مستوى ٥ وفيه ٣ سفن والمخزن مليان، الميناء الحربي مبني (اشترِ البارجة والغواصة)، حرب مع «هجرة الشعيب»، والسوق فيه عروض.", () => {
    const me = pvMe();
    PV_SCENARIOS.find((x) => x[0] === "jair")[3]();
    PV_SCENARIOS.find((x) => x[0] === "jnavy")[3]();
    S.era = Math.max(S.era, 5); S.money = Math.max(S.money, 80000000);
    pvWar.addDinar(me.plot, Math.max(0, 80 - pvWar.dinarOf(me.plot)), "تجربة: دنانير التحديث");
    const a = pvWar.acct(me.plot), port = pvWar.portOf(a);
    a.pearl = Math.max(a.pearl || 0, 60); port.lvl = 4;
    for (const i of Object.keys(port.ships)) if (![0, 2, 5].includes(+i)) delete port.ships[i];
    for (const i of [0, 2, 5]) port.ships[i] ||= { up: 0, state: "dock" };
    port.ships[5].up = Math.max(port.ships[5].up || 0, 3); port.ships[2].up = Math.max(port.ships[2].up || 0, 1);
    for (const [k, n] of Object.entries({ sardine: 1500, salmon: 1500, tuna: 1200, flat: 900, safi: 900, clown: 800, hamour: 900, whale: 30 })) port.wh[k] = Math.max(port.wh[k] || 0, n);
    pvWar.saveAcct(me.plot, a);
    pvWar.handle("port", { req: `sea${Date.now()}`, kind: "sendAll" }, me); // the ships go out: a thief comes for one of them a little later
    refresh(); save(); setTimeout(() => worldSync(true), 50);
    return { msg: "🌊 مدينتك جاهزة: الميناء من زر «⚓ الميناء»، والطيارات والبارجة والغواصة من «القيادة»", room: "none" };
  }],
  ["jseaguide", "📖 شرح تحديث البحر والسماء (اللي يطلع للاعبين)", "الصفحات اللي تطلع لكل لاعب أول ما يدخل الجوف بعد التحديث، وبعدها قائمة «الجديد». وتبقى بـ«النشرة ← التحديثات».", () => {
    setTimeout(() => seaGuide(0, whatsNewSheet), 300);
    return { msg: "📖 هذا اللي يشوفه اللاعب أول مرة", room: "none" };
  }],
  ["jdinar", "🪙 دينار الجوف والأوسمة", "يعطيك ٢٥ دينار، ويحط أرقام بسباق الأوسمة، والدورة تخلص بعد دقيقة: تشوف الأبطال ياخذون ٣ دنانير والعداد يتصفر.", () => {
    const me = pvMe(); pvWar.addDinar(me.plot, 25, "تجربة: دنانير للتجربة");
    const c = pvWar.cycleNow(); c.end = Date.now() + 60000; pvDb.put("jmeta", "cycle", c, { at: Date.now() });
    [[me.plot, { hits: 5, wins: 2 }], [pvBot("enemy").plot, { defHits: 3, hits: 4 }], [pvBot("calm").plot, { intc: 4 }]].forEach(([p, st]) => { const a = pvWar.acct(p); for (const [k, n] of Object.entries(st)) pvWar.stat(a, k, n); pvWar.saveAcct(p, a); });
    return { msg: "🪙 وصلتك ٢٥ دينار، ودورة الأوسمة تخلص بعد دقيقة", room: "none", jouf: "dinar" };
  }],
  ["jallyoffer", "🤝 عرض تحالف يوصلك", "«النبك» تعرض عليك تحالف: اقبل وشوف التحالف (الرسوم، الشات، الإعمار، الاعتراضيات).", () => {
    const me = pvMe(), bot = pvBot("calm");
    for (const p of [me.plot, bot.plot]) { const a = pvWar.acct(p); delete a.allyCool; pvWar.saveAcct(p, a); }
    { const al = pvWar.allyOf(me.plot); if (al) pvWar.handle("ally", { req: `pl${Date.now()}`, act: "leave" }, me); for (const p of [me.plot, bot.plot]) { const a = pvWar.acct(p); delete a.allyCool; pvWar.saveAcct(p, a); } }
    pvWar.saveRel(me.plot, bot.plot, { a: Math.min(me.plot, bot.plot), b: Math.max(me.plot, bot.plot), state: "peace", since: Date.now(), hist: [], lastThreat: {} });
    const r = pvWar.handle("ally", { req: `ao${Date.now()}`, act: "offer", to: me.plot, allyName: "درع الشمال", color: "#2f5f9e", badge: "🛡️" }, bot);
    return { msg: r.error ? `ما زبط: ${r.error}` : "🤝 وصلك عرض تحالف من «النبك»", room: "none", jouf: "ally" };
  }],
  ["jfazaa", "⚔️ حليفك انهجم: افزع له", "تصير حليف «النبك»، و«هجرة الشعيب» تعلن عليها الحرب وتضربها: يطلع لك زر «افزع لحليفك».", () => {
    const me = pvMe(), ally = pvBot("calm"), enemy = pvBot("enemy");
    if (!pvWar.allyOf(me.plot)) pvWar.allyCreate([me.plot, ally.plot], "درع الشمال", "#2f5f9e", "🛡️", Date.now(), [{ by: ally.plot, at: Date.now(), text: "يا خوي لا تخلينا 🙏" }]);
    const now = Date.now(), r = { a: Math.min(ally.plot, enemy.plot), b: Math.max(ally.plot, enemy.plot), state: "war", since: now, warStart: now, warEnd: now + 3600000, rules: 2, hist: [{ at: now, by: enemy.plot, kind: "war", text: "إعلان حرب" }], lastThreat: {} };
    pvWar.saveRel(ally.plot, enemy.plot, r);
    pvWar.note(me.plot, "allyHit", "🚨 حليفك «النبك» انضرب من «هجرة الشعيب»! تقدر تفزع له من «🤝 التحالف».", { from: enemy.plot });
    return { msg: "🚨 «هجرة الشعيب» هجمت على حليفك «النبك»", room: "none", jouf: "ally" };
  }],
  ["jstate", "👑 أعلن دولتك", "مدينتك تصير «الحاضرة الكبرى» ومعك ٥ مليون و٦٠ دينار: صمم علمك وأعلن الدولة، وبعدها ابنِ المباني السيادية من «البناء ← الدولة».", () => {
    const me = pvMe(); pvWar.addDinar(me.plot, Math.max(0, 60 - pvWar.dinarOf(me.plot)), "تجربة: دنانير الدولة");
    S.era = Math.max(S.era, 5); S.money = Math.max(S.money, 5000000); refresh(); save();
    setTimeout(() => worldSync(true), 50);
    return { msg: "👑 جاهز تعلن دولتك: صمم العلم تحت", room: "none", jouf: "state" };
  }],
  ["jfactory", "🏭 مصنع الصواريخ وسوق الدول", "تصير دولة ويتبنى لك «مجمّع الصناعات الصاروخية» ومخزنه فيه صواريخ، و«النبك» دولة تبيع من مصنعها. حدد أسعارك واعرضها، واشترِ من السوق، وبترسانتك واحد من كل نوع تجرب تطلقه.", () => {
    const me = pvMe(), now = Date.now(), bot = pvBot("calm");
    const mine = pvWar.acct(me.plot);
    mine.state ||= { flag: { c1: "#0f5e3c", c2: "#d4a017", pat: "frame", em: "palm" }, title: "ملك", motto: "الجوف أولًا", at: now };
    mine.fac = { store: { cruise: 3, thunder: 2, ghost: 2, hyper: 1, flood: 1 }, price: {}, sell: { cruise: true, flood: true } };
    Object.assign(mine.arsenal, { cruise: 1, thunder: 1, ghost: 1, hyper: 1, flood: 1, meteor: 1 }); mine.reload = {};
    pvWar.saveAcct(me.plot, mine);
    S.era = Math.max(S.era, 5); S.money = Math.max(S.money, 3000000);
    // the works stand in a free 2×2 spot near the middle; the launchers grow to the complex (the hypersonic one needs it)
    S.tiles.forEach((t) => { if (t.b?.id === "missilepad") t.b.lvl = 2; });
    if (!S.tiles.some((t) => t.b?.id === "missilefac")) {
      const free = (x, y) => [0, 1].every((dx) => [0, 1].every((dy) => { const t = S.tiles[idx(x + dx, y + dy)]; return t && !t.b && t.t !== "water"; }));
      const c = Math.floor(MAP_SIZE / 2); let at = null;
      for (let r = 2; r < c && !at; r++) for (let y = c - r; y <= c + r && !at; y++) for (let x = c - r; x <= c + r && !at; x++) if (x > 0 && y > 0 && x < MAP_SIZE - 2 && y < MAP_SIZE - 2 && free(x, y)) at = [x, y];
      if (at) globalThis.__PUT("missilefac", at[0], at[1], 2);
    }
    refresh(); save(); setTimeout(() => worldSync(true), 50);
    // «النبك»: a state whose factory sells now
    const a = pvWar.acct(bot.plot); a.state ||= { flag: { c1: "#1c3f94", c2: "#d4a017", pat: "frame", em: "falcon" }, title: "أمير", motto: "بالعز نبني", at: now };
    a.fac = { store: { cruise: 6, thunder: 4, ghost: 3, flood: 2 }, price: { cruise: 140000, thunder: 290000, ghost: 230000, flood: 3400000 }, sell: { cruise: true, thunder: true, ghost: true, flood: true } };
    pvWar.saveAcct(bot.plot, a);
    const t = pvState.plots[bot.plot];
    try { const o = JSON.parse(t.snapshot); if (!o.tiles.some((x) => String(x).split(":")[1] === "missilefac")) { const i = o.tiles.findIndex((x) => !String(x).split(":")[1]); if (i >= 0) o.tiles[i] = `sand:missilefac:2:0:0`; } t.snapshot = JSON.stringify(o); } catch { /* as it is */ }
    setTimeout(() => factorySheet(), 1800);
    return { msg: "🏭 مصنعك جاهز، و«النبك» تبيع بالسوق", room: "none" };
  }],
  ...["meteor", "flood"].map((w) => [`j${w}`, w === "meteor" ? "🌠 صاروخ النيزك عليك" : "🌊 صاروخ الطوفان عليك", `«هجرة الشعيب» (دولة) تطلق ${WEAPONS[w].name} على أزحم حارة بمدينتك. بدون تطوير «${w === "meteor" ? "درع النيزك" : "درع الطوفان"}» منظومة الحصن ما تقدر عليه: طوّرها من «غرفة العمليات ← الدفاع» وجرب مرة ثانية وشوفها تتصدى.`, () => {
    const me = pvMe(), bot = pvBot("enemy"); pvSetEra(bot, 4); pvSetRel(bot, me, "war");
    const ba = pvWar.acct(bot.plot); ba.state ||= { flag: { c1: "#b3132b", c2: "#ffffff", pat: "stripes", em: "swords" }, title: "سلطان", motto: "القوة للجوف", at: Date.now() }; ba.heavyLog = []; pvWar.saveAcct(bot.plot, ba);
    for (const r of pvDb.list("op", { k2: String(me.plot) })) if (Object.keys(r.load || {}).some((k) => WEAPONS[k]?.heavy)) { r.launchAt = 0; pvDb.put("op", r.id, r, { k1: String(r.from), k2: String(r.to), at: 0 }); } // the trial: the daily cap starts over
    pvArm(me.plot, { intc: 30 });
    { const t = pvState.plots[bot.plot]; try { const o = JSON.parse(t.snapshot); o.money = Math.max(o.money || 0, 50000000); t.snapshot = JSON.stringify(o); } catch { /* as it is */ } } // a state's budget, for the launch fee
    const up = pvWar.acct(me.plot).fortUp || 0, r = pvHeavy(bot, w);
    return { plot: null, room: "none", msg: r.error ? `ما زبط: ${r.error}` : `${WEAPONS[w].icon} ${WEAPONS[w].name} جاي عليك: ${up >= WEAPONS[w].shield ? "منظومة الحصن مطوّرة وبتحاول تصده" : "منظومة الحصن ما تقدر عليه بدون تطوير"}` };
  }]),
  ["j4missiles", "🚀 الصواريخ الأربعة الجديدة عليك", "«هجرة الشعيب» تطلق عليك دفعة: ⚡ البرق، 👻 الشبح، 💥 الرعد، 🎯 الحرّة. كل واحد بشكله وصوته وطيرانه.", () => {
    pvLandAll();
    const me = pvMe(), bot = pvBot("enemy"); pvSetEra(bot, 4); pvSetRel(bot, me, "war");
    const spots = snapBuildings(pvState.plots[me.plot].snapshot).list.filter((b) => canTarget(b.id) && !(b.build > 0) && !["asphalt", "road"].includes(b.id)).filter(pvFree(me.plot)).sort(() => Math.random() - .5).slice(0, 4);
    pvArm(bot.plot, { hyper: 1, ghost: 1, thunder: 1, cruise: 1 });
    const t = pvState.plots[bot.plot];
    try { const o = JSON.parse(t.snapshot); o.tiles = o.tiles.map((str) => { const q = String(str).split(":"); if (q[1] === "missilepad") q[2] = "2"; return q.join(":"); }); t.snapshot = JSON.stringify(o); } catch { /* as it is */ }
    // a salvo of three (the most a salvo takes), and the cruise on its own path a moment later
    const r = pvWar.handle("salvo", { op: `s4${Date.now()}`, to: me.plot, targets: spots.slice(0, 3).map((b, i) => ({ x: b.x, y: b.y, load: { [["hyper", "ghost", "thunder"][i]]: 1 } })) }, bot);
    if (spots[3]) pvWar.handle("launch", { op: `s4c${Date.now()}`, to: me.plot, x: spots[3].x, y: spots[3].y, load: { cruise: 1 } }, bot);
    pvFill(me);
    return { plot: null, room: "none", msg: r.error ? `ما زبط: ${r.error}` : "🚀 أربعة صواريخ دول جاية عليك: البرق يوصل أول" };
  }],
  ["jcouncil", "🏛️ مجلس دول الجوف", "«هجرة الشعيب» و«النبك» يصيرون دول، وفيه قرار مطروح للتصويت، والترشح للرئاسة مفتوح، وكلام بقاعة النقاش.", () => {
    const me = pvMe(), now = Date.now();
    const flags = [{ c1: "#b3132b", c2: "#ffffff", pat: "stripes", em: "swords" }, { c1: "#1c3f94", c2: "#d4a017", pat: "frame", em: "falcon" }];
    ["enemy", "calm"].forEach((k, i) => { const b = pvBot(k), a = pvWar.acct(b.plot); a.state = { flag: flags[i], title: ["سلطان", "أمير"][i], motto: ["القوة للجوف", "بالعز نبني"][i], at: now }; a.dinar = 20; pvWar.saveAcct(b.plot, a); });
    const by = pvBot("enemy");
    if (!pvDb.list("cprop", {}).some((p) => p.status === "open")) pvWar.handle("council", { req: `cp${now}`, act: "propose", kind: "boom" }, by);
    const pr = pvWar.presRow(now); pr.start = now - 1000; pr.cands = []; pr.votes = {}; pr.done = false; pvDb.put("jmeta", "pres", pr, { at: now });
    pvWar.handle("council", { req: `cr${now}`, act: "run" }, pvBot("calm"));
    pvWar.handle("council", { req: `cs${now}`, act: "say", text: "يا جماعة، إنعاش الاقتصاد ينفعنا كلنا: صوّتوا موافق" }, by);
    pvWar.handle("council", { req: `cs2${now}`, act: "say", text: "موافقين، بس نبي هدنة بعدها 🕊️" }, pvBot("calm"));
    if (!pvWar.dinarOf(me.plot)) pvWar.addDinar(me.plot, 10, "تجربة: دنانير المجلس");
    return { msg: "🏛️ المجلس شغّال: صوّت وناقش", room: "none", jouf: "council" };
  }],
  ["jouf", "🔥 كل الجوف بحرب (المدن الحقيقية)", "خريطة الجوف الحالية بأماكن المدن الحقيقية، وكل مدينة تقدر تحارب داخلة حرب مع لين ٣ من جيرانها، ومدينتك معهم: شوف الجبهات بالخريطة، وضربات جاية عليك من ٣ مدن.", () => {
    const me = pvMe(), mine = pvState.plots[me.plot], era = mine?.era || 5, top = (e) => Math.min(e || 0, 4);
    const bots = ["enemy", "loud"].map((k) => pvBot(k)), own = [me.plot, ...bots.map((b) => b.plot)];
    // the trial's own towns (mine and the two that strike) stand on the map too, so every path starts at a town
    const plots = [...PV_JOUF.plots.filter((t) => !own.includes(t.plot)), ...own.map((p) => ({ plot: p, town: pvState.plots[p]?.town || "مدينة", era: p === me.plot ? era : 4, pop: pvState.plots[p]?.pop || 0 }))];
    const [mx, my] = worldXY(me.plot), near = PV_JOUF.plots.filter((t) => (t.era || 0) >= 1 && Math.abs(top(t.era) - top(era)) < 2 && t.plot !== me.plot)
      .sort((a, b) => Math.hypot(worldXY(a.plot)[0] - mx, worldXY(a.plot)[1] - my) - Math.hypot(worldXY(b.plot)[0] - mx, worldXY(b.plot)[1] - my)).slice(0, 1);
    const fronts = [...PV_JOUF.fronts.filter((f) => !own.includes(f.a) && !own.includes(f.b)), ...[...near.map((t) => t.plot), ...bots.map((b) => b.plot)].map((p, i) => ({ a: me.plot, b: p, state: "war", hitsA: i + 1, hitsB: 3 - i }))];
    ROOM.map = { at: Date.now() + 1e9, plots, fronts }; ROOM.wz = {}; ROOM.fz = {};
    pvState.zeroAt = 0; pvState.zeroLock = false; setTimeout(() => setWarOpen(0), 100);
    // and three of the trial's own towns strike us now, so the attack map has paths in the air
    pvFill(me);
    // medals to see: mine for strikes and victories, the two others' for defence and interceptions
    [[me.plot, { hits: 9, wins: 2 }], [bots[0].plot, { defHits: 4 }], [bots[1].plot, { intc: 6 }]].forEach(([p, st]) => { const a = pvWar.acct(p); for (const [k, n] of Object.entries(st)) pvWar.stat(a, k, n); pvWar.saveAcct(p, a); });
    pvWar.medalCache = null;
    bots.forEach((b, i) => { pvSetEra(b, 4); pvSetRel(b, me, "war"); pvStrike(b, 1 + i, { [i ? "drone" : "missile"]: 1 }); });
    return { plot: null, room: "world", msg: `«الجوف والتفاوض»: ${fronts.length} جبهة بين المدن. وفي «هجوم» تشوف الضربات اللي بالجو.` };
  }],
  ["small", "🎯 محافظة تعلن عليك الحرب وتضربك", "«الخضراء» (محافظة، أصغر منك بمستوى) تبدأ الحرب وتضرب. ردّ عليها.", () => {
    const me = pvMe(), bot = pvBot("loud"); pvSetEra(bot, 3); pvSetRel(bot, me, "war");
    const r = pvStrike(bot, 1, { drone: 1 }); pvFill(me);
    return { plot: null, msg: r.sent ? "«الخضراء» أعلنت الحرب وأطلقت مسيّرة عليك. ردّ عليها: «القيادة» ← «الخضراء» ← «استهداف المدينة»." : `أعلنت الحرب (ما قدرت تطلق: ${r.why})` };
  }],
  ["equal", "⚔️ حرب مع مدينة بنفس قوتك", "«هجرة الشعيب» تصير حاضرة وتدخل معك حرب مفتوحة، وتضربك بصاروخ.", () => {
    const me = pvMe(), bot = pvBot("enemy"); pvSetEra(bot, 4); pvSetRel(bot, me, "war");
    const r = pvStrike(bot, 1, { missile: 1 }); pvFill(me);
    return { plot: null, msg: r.sent ? "الحرب بدأت، وصاروخ جاي عليك. ردّ: «القيادة» ← «هجرة الشعيب» ← «استهداف المدينة»." : `الحرب بدأت (ما قدروا يطلقون: ${r.why})` };
  }],
  ["bully", "🛡️ مدينة أصغر منك بكثير", "ترجع «الخضراء» (بلدة) بسلام معك. جرّب تعلن عليها الحرب: اللعبة تمنعك، وتمنعها هي بعد. الحرب بين المدن المتقاربة بس.", () => {
    const me = pvMe(), bot = pvBot("loud"); pvSetEra(bot, 1); pvSetRel(me, bot, "peace");
    return { plot: bot.plot, msg: "«الخضراء» بسلام معك. جرّب «أعلن الحرب» أو «طالب بجزية»." };
  }],
  ["watch", "👁️ تابع حرب بين مدينتين", "«هجرة الشعيب» و«الخضراء» بحرب. تتابعها: كل ضربة تنزل على «الخضراء» تشوفها وأنت مو طرف فيها.", () => {
    const me = pvMe(), a = pvBot("enemy"), b = pvBot("loud"); pvSetEra(a, 4); pvSetEra(b, 3);
    pvSetRel(me, a, "peace"); pvSetRel(me, b, "peace"); pvSetRel(a, b, "war");
    setTimeout(() => { const r = pvSalvo(a, 3, "missile", b); pvSave(); if (!r.ok) toast(`ما انطلقت: ${r.error}`, "bad"); }, 4000);
    return { plot: b.plot, room: "world", follow: true, msg: "تتابع «الخضراء»: بعد ثواني «هجرة الشعيب» تضربها بدفعة، وتشوفها لحظتها." };
  }],
  ["zero", "⏳ ساعة الصفر بعد دقيقة ونص (مع الإعلان)", "يشتغل مقطع الحرب، ثم العداد، ولا وصل صفر يطلع البيان الرسمي وتنفتح الحرب.", () => {
    pvState.zeroAt = Date.now() + 90000; pvState.zeroLock = true;
    store.set("rafaya-war-intro-v1", ""); // the trailer plays again
    setTimeout(() => { setWarOpen(pvState.zeroAt); ZERO.shown = false; zeroEnter(); }, 300);
    return { plot: null, room: "none", msg: "ساعة الصفر بعد دقيقة ونص." };
  }],
  ["open", "🔓 افتح الحرب الحين", "يلغي العداد وتنفتح الحرب.", () => { pvState.zeroAt = 0; pvState.zeroLock = false; setTimeout(() => setWarOpen(0), 100); return { plot: null, msg: "الحرب مفتوحة." }; }],
  ["count100", "⏳ رجّع عداد ١٠٠ يوم", "العداد الأصلي من الحين: ١٠٠ يوم بالجوف (الحرب تبقى مفتوحة بالتجربة عشان السيناريوهات).", () => { pvState.zeroAt = Date.now() + 100 * JOUF_DAY; pvState.zeroLock = false; setTimeout(() => setWarOpen(pvState.zeroAt), 100); return { plot: null, room: "none", msg: "رجع عداد ساعة الصفر: ١٠٠ يوم." }; }],
  ["win", "🏆 جرّب شاشة النصر", "كأنك انتصرت في حرب على «هجرة الشعيب»: شاشة النصر وخبر النشرة.", () => {
    const me = pvMe(), bot = pvBot("enemy");
    pvNews("victory", `🏆 نصرٌ مؤزّر لمدينة «${pvState.plots[me.plot]?.town || "الرافعية"}»! أخضعت مدينة «${pvState.plots[bot.plot]?.town || "هجرة الشعيب"}» ورفعت راية النصر فوق الجوف`, bot.plot);
    setTimeout(() => victoryScreen(pvState.plots[bot.plot]?.town || "هجرة الشعيب"), 600);
    return { plot: null, room: "none", msg: "🏆" };
  }],
  ["tribute", "🪙 مدينة تطالبك بجزية", "«هجرة الشعيب» تطلب منك مبلغ: ادفع وتاخذ سلام شهر، أو ارفض وتصير حرب.", () => {
    const me = pvMe(), bot = pvBot("enemy"); pvSetEra(bot, 4); pvSetRel(me, bot, "peace");
    const most = tributeMax(pvWar.townInfo(me.plot)?.snap.money || 0), amount = Math.max(1000, Math.round(most / 2 / 500) * 500);
    const r = pvWar.handle("rel", { req: `sctr${Date.now()}`, other: me.plot, act: "tribute", amount }, bot);
    return { plot: bot.plot, room: "world", msg: r.ok ? "وصلك طلب جزية: قرر." : `ما وصل: ${r.error}` };
  }],
  ["talk", "💬 مدينة تهددك بالمحادثة", "«الخضراء» تكتب لك تهديد. رد عليها، أو أنهِ المحادثة وتبدأ الحرب.", () => {
    const me = pvMe(), bot = pvBot("loud"); pvSetEra(bot, 3); pvSetRel(me, bot, "peace");
    const r = pvWar.handle("rel", { req: `sctk${Date.now()}`, other: me.plot, act: "say", text: "يا جارنا، الوادي حقنا. ابعد عنه وإلا بتشوف مسيّراتنا فوقك 😠" }, bot);
    return { plot: bot.plot, room: "world", chat: true, msg: r.ok ? "وصلتك رسالة تهديد." : `ما وصلت: ${r.error}` };
  }],
  ["wave", "💥 دفعة: ٣ صواريخ ومسيّرة بنفس الوقت", "«هجرة الشعيب» تطلق دفعة على ٤ أماكن بمدينتك بنفس اللحظة، والدفاع يتصدى.", () => {
    const me = pvMe(), bot = pvBot("enemy"); pvSetEra(bot, 4); pvSetRel(bot, me, "war"); pvFill(me);
    const r = pvSalvo(bot, 4, "missile");
    return { plot: null, room: "attack", msg: r.ok ? "دفعة على ٤ أماكن جاية عليك. تابعها من الشريط، ولا وصلت اضغطها وشوف المشهد." : `ما انطلقت: ${r.error}` };
  }],
  ...(!HEAVY_ON ? [] : [["quake", "🌋 صاروخ الزلزال على مدينتك", "«هجرة الشعيب» تطلق صاروخ الزلزال على أزحم حارة بمدينتك، و«منظومة الحصن» عندك بلا ذخيرة (والنائب موقف التعبئة): المباني تصير ركام. افتح الركام وشيله، وابنِ فوقه من جديد.", () => {
    const me = pvMe(), bot = pvBot("enemy"); pvSetEra(bot, 4); pvSetRel(bot, me, "war"); pvFill(me);
    const r = pvHeavy(bot, "quake"); pvArm(me.plot, { intc: 0 }); // after the last strikes landed (the deputy refills on them)
    { const a = pvWar.acct(me.plot); a.settings = { ...a.settings, refill: false }; pvWar.saveAcct(me.plot, a); } // and it does not refill this time
    return { plot: null, room: "attack", msg: r.ok ? "صاروخ الزلزال جاي عليك! بعد ما يوصل اضغط على الركام ← «🧹 شيل الركام»." : `ما انطلق: ${r.error}` };
  }],
  ["storm", "🌪️ صاروخ الإعصار ومنظومة الحصن تتصدى", "«هجرة الشعيب» تطلق صاروخ الإعصار (يمسح حارة)، و«منظومة الحصن» عندك معبّاة وتحاول تعترضه. كل محاولة تاخذ صاروخين اعتراضيين.", () => {
    const me = pvMe(), bot = pvBot("enemy"); pvSetEra(bot, 4); pvSetRel(bot, me, "war"); pvFill(me);
    const r = pvHeavy(bot, "storm");
    return { plot: null, room: "attack", msg: r.ok ? "صاروخ الإعصار جاي، ومنظومة الحصن بتحاول تصده. إذا وصل، الحارة تصير ركام." : `ما انطلق: ${r.error}` };
  }]]),
  ["ruin", "📉 حرب تخلص ومدينتك نصها خراب", "«هجرة الشعيب» بحرب معك، ونص مدينتك صار معطّل من ضرباتها. الحرب تخلص بعد دقيقة: تخسر، وتدفع ٢٠٪ من فلوسك، وتنزل درجة. بعدها صلّح المعطّل كله وشوف درجتك ترجع.", () => {
    const me = pvMe(), bot = pvBot("enemy"); pvSetEra(bot, 4); pvSetRel(bot, me, "war"); pvLandAll();
    const now = Date.now(), r = pvDb.get("rel", `${Math.min(me.plot, bot.plot)}:${Math.max(me.plot, bot.plot)}`);
    pvWar.saveRel(r.a, r.b, { ...r, warStart: now - 5 * 60000, warEnd: now + 60000 }); // the war ends in a minute
    { const a = pvWar.acct(me.plot); a.settings = { ...a.settings, repair: false, refill: false }; delete a.demote; pvWar.saveAcct(me.plot, a); } // the deputy waits: you repair
    // the most valuable buildings out of action, till more than half the town's worth
    const list = snapBuildings(pvState.plots[me.plot].snapshot).list.filter((b) => canTarget(b.id) && !(b.build > 0) && worthOf(b.id, b.lvl) > 0);
    const total = list.reduce((n, b) => n + worthOf(b.id, b.lvl), 0), area = [];
    let out = 0;
    for (const b of [...list].sort((p, q) => worthOf(q.id, q.lvl) - worthOf(p.id, p.lvl))) {
      if (out >= total * 0.56) break;
      out += worthOf(b.id, b.lvl);
      pvDb.put("dmg", `${me.plot}:${b.x}:${b.y}`, { x: b.x, y: b.y, bid: b.id, wd: 90, by: bot.plot, at: now }, { k1: String(me.plot), at: now });
      area.push({ x: b.x, y: b.y, id: b.id, lvl: b.lvl, dmg: 90, before: 0, after: 90 });
    }
    const id = `ruin${now}`;
    pvDb.put("op", id, { id, from: bot.plot, to: me.plot, fromTown: pvState.plots[bot.plot]?.town || "هجرة الشعيب", toTown: pvState.plots[me.plot]?.town || "الرافعية", x: area[0].x, y: area[0].y, bname: "مدينتك", load: { missile2: 1 }, launchAt: now - 60000, arriveAt: now - 30000, doneAt: now - 30000, status: "done", detected: true, result: { hits: [{ w: "missile2", dmg: 90 }], dmg: 90, area, before: 0, after: 90, blocked: "", dead: 0, hurt: 0, displaced: 0 } }, { k1: String(bot.plot), k2: String(me.plot), at: now - 60000 });
    return { plot: bot.plot, room: "world", msg: `${Math.round(out / total * 100)}٪ من مدينتك معطّل. الحرب تخلص بعد دقيقة: شوف «مدينتك تضررت» بالبطاقة، وبعدها صلّح المباني وترجع درجتك.` };
  }],
  ["flat", "🧱 مبنى معطّل ينضرب مرة ثانية فينهدم", "مبنى عندك معطّل (٩٠٪)، و«هجرة الشعيب» تضربه مرة ثانية ودفاعك بلا ذخيرة: ينهدم ويصير ركام. اضغطه واختر «🧹 شيل الركام».", () => {
    const me = pvMe(), bot = pvBot("enemy"); pvSetEra(bot, 4); pvSetRel(bot, me, "war"); pvLandAll();
    const now = Date.now(), t = snapBuildings(pvState.plots[me.plot].snapshot).list.filter((b) => canTarget(b.id) && !(b.build > 0) && B[b.id]?.cat !== "road" && b.id !== "house" && B[b.id]?.cat !== "mil").filter(pvFree(me.plot)).sort((p, q) => worthOf(q.id, q.lvl) - worthOf(p.id, p.lvl))[0];
    if (!t) return { plot: null, msg: "ما لقيت مبنى" };
    pvDb.put("dmg", `${me.plot}:${t.x}:${t.y}`, { x: t.x, y: t.y, bid: t.id, wd: 90, by: bot.plot, at: now }, { k1: String(me.plot), at: now });
    pvArm(me.plot, { intc: 0 }); { const a = pvWar.acct(me.plot); a.settings = { ...a.settings, repair: false, refill: false }; pvWar.saveAcct(me.plot, a); }
    pvArm(bot.plot, { missile: 2 });
    const r = pvWar.handle("launch", { op: `fl${now}`, to: me.plot, x: t.x, y: t.y, load: { missile: 1 } }, bot);
    return { plot: null, room: "attack", msg: r.ok ? `«${B[t.id].name}» معطّل، وصاروخ جاي عليه. لما يوصل ينهدم: اضغطه بعدها.` : `ما انطلق: ${r.error}` };
  }],
  ["dry", "🔋 دفاعك بدون ذخيرة وجاك هجوم", "تنتهي صواريخ الاعتراض عندك، و«الخضراء» تضربك. تشوف الضرر وتجرب الإصلاح.", () => {
    const me = pvMe(), bot = pvBot("loud"); pvSetEra(bot, 4); pvSetRel(bot, me, "war");
    pvArm(me.plot, { intc: 0 }); const r = pvStrike(bot, 2, { drone: 2 });
    return { plot: null, msg: r.sent ? "ما عندك اعتراض، والضربات جاية. بعد ما توصل افتح المبنى المتضرر وجرّب الإصلاح." : `ما انطلقت: ${r.why}` };
  }],
  ["truce", "🏳️ عدوك يعرض عليك هدنة", "«هجرة الشعيب» بحرب معك وتعرض هدنة. اقبلها أو ارفضها.", () => {
    const me = pvMe(), bot = pvBot("enemy"); pvSetEra(bot, 4); pvSetRel(bot, me, "war");
    pvWar.handle("rel", { req: `sct${Date.now()}`, other: me.plot, act: "truce" }, bot);
    return { plot: bot.plot, msg: "وصلك عرض هدنة. افتح العلاقات واختر." };
  }],
  ["room", "⚔️ غرفة العمليات وسط معركة", "حرب مع «هجرة الشعيب» و«الخضراء»، ضربات جاية عليك، ترسانتك كاملة. جرّب الدفعة والتعبئة والتفاوض.", () => {
    const me = pvMe(), enemy = pvBot("enemy"), loud = pvBot("loud");
    pvSetEra(enemy, 4); pvSetEra(loud, 3); pvSetRel(enemy, me, "war"); pvSetRel(loud, me, "war");
    pvFill(me);
    pvSalvo(enemy, 3, "missile");
    const r2 = pvLaunchFrom(loud, { drone: 2 }); void r2;
    pvWar.handle("rel", { req: `scr${Date.now()}`, other: me.plot, act: "truce" }, loud);
    return { plot: null, room: "attack", msg: "أنت وسط معركة: هجمات جاية عليك، وعدوين بحرب. جرّب كل شي من هنا." };
  }],
  ["arm", "📦 جهّز ترسانتي وزد فلوسي", "مسيّرات وصواريخ واعتراض كاملة، ومليون ريال زيادة.", () => {
    const me = pvMe(); pvFill(me);
    const home = typeof S !== "undefined" ? S : null; if (home) changeMoney(home, 1000000, "gift", "تجربة");
    return { plot: null, msg: "ترسانتك تعبّت لآخر سعة مخازنك وزادت فلوسك مليون." };
  }],
  ["peace", "🕊️ رجّع كل شي سلام", "تنتهي كل الحروب والعداوات مع كل المدن.", () => {
    const me = pvMe(); for (const bot of Object.values(pvState.players).filter((p) => p.bot)) pvSetRel(me, bot, "peace");
    return { plot: null, msg: "رجع السلام مع الكل." };
  }],
];
/** The newest update (the owner: the trial puts him straight into the last thing made, to try it himself). */
const PV_NEW = { key: "b52-5", ids: ["jb52see", "jb52"], first: "jb52see" };
globalThis.RAFAYA_PREVIEW_SCENARIOS = () => {
  const btn = ([id, title, text]) => `<button class="btn block" type="button" data-sc="${id}">${title}<small>${text}</small></button>`;
  sheet(`<h2>🧪 سيناريوهات الحرب</h2><p class="hint">للتجربة بس: كل زر يحطك بحالة. تقدر تجرب وحدة بعد الثانية.</p>
    <h3>🆕 آخر تحديث</h3>${PV_SCENARIOS.filter(([id]) => PV_NEW.ids.includes(id)).map(btn).join("")}
    <h3>كل السيناريوهات</h3>${PV_SCENARIOS.filter(([id]) => !PV_NEW.ids.includes(id)).map(btn).join("")}`, "scenarios");
  document.querySelectorAll("[data-sc]").forEach((b) => b.addEventListener("click", () => pvRun(b.dataset.sc)));
};
/** Put the owner into one scenario. */
async function pvRun(scId) {
  {
    const sc = PV_SCENARIOS.find(([id]) => id === scId);
    let out;
    // a war scenario needs the war open (the live rule): it lifts the trial's countdown (one button brings it back)
    if (!["zero", "count100", "win", "peace"].includes(sc[0]) && pvState.zeroAt > Date.now()) { pvState.zeroAt = 0; pvState.zeroLock = false; setWarOpen(0); }
    try { out = sc[3](); pvSave(); } catch (e) { toast(`ما زبط: ${e.message}`, "bad"); return; }
    closeSheet(); toast(out.msg, "goal");
    await warPoll(true);
    if (out.jouf) { setTimeout(() => joufSheet(out.jouf), 400); return; }
    if (out.plot != null) { ROOM.sel = out.plot; ROOM.form = out.chat ? "chat" : ""; }
    if (out.follow) followTown(out.plot, pvState.plots[out.plot]?.town || "");
    if (out.room !== "none") setTimeout(() => warRoom(out.room || (out.plot != null ? "world" : "log")), 500); // every scenario lands in the war room
  }
}
// the first time this trial opens after an update: straight into the newest thing, ready to try
{
  let calm = 0;
  const go = setInterval(() => {
    if (pvState.newSeen === PV_NEW.key) { clearInterval(go); return; }
    try { store.set("rafaya-tg-seen", "1"); } catch { /* not ready yet */ } // the Telegram page stays out of the way of the new thing
    // once the game is in and the start-up pages (the guide, the news) are closed for a moment
    const busy = document.body.classList.contains("at-menu") || !worldMode || !pvMe() || !WARX.st || !document.getElementById("sheet")?.hidden || document.getElementById("introVid") || document.querySelector(".zero-ann");
    calm = busy ? 0 : calm + 1;
    if (calm < 6) return;
    clearInterval(go); pvState.newSeen = PV_NEW.key; pvSave();
    pvRun(PV_NEW.first);
  }, 1000);
}

/** The trial's zero hour: 100 days of al-Jouf from the first time the trial opens (as the live site does at release). */
function pvZero() { if (pvState.zeroAt === undefined || pvState.zeroAt > Date.now()) { pvState.zeroAt = Date.now() - JOUF_DAY; pvSave(); } return pvState.zeroAt; } // the war is open in the live world: so in the trial too
/** The trial's chat: your messages, and now and then a word from the bots. */
function pvChat(name, plot, text) {
  pvState.chat ||= [];
  const id = (pvState.chat[pvState.chat.length - 1]?.id || 0) + 1;
  pvState.chat.push({ id, name, plot, town: pvState.plots[plot]?.town || "", text, at: Date.now() });
  pvState.chat = pvState.chat.slice(-200);
}
const PV_LINES = ["السلام عليكم يا أهل الجوف", "أحد عنده مسيّرات للبيع؟ 😄", "الهدنة أحسن لنا كلنا", "مدينتي صارت محافظة الحمدلله", "ترى الرادار حقي صاحي", "وش أحسن مكان للمزارع؟", "الله يجمعنا على خير"];
setInterval(() => { const bots = Object.values(pvState.players).filter((p) => p.bot); if (bots.length && Math.random() < 0.25) { const b = bots[Math.floor(Math.random() * bots.length)]; pvChat(b.name, b.plot, PV_LINES[Math.floor(Math.random() * PV_LINES.length)]); pvSave(); } }, 15000);

/** The trial's answer to every /api call the game makes. */
async function pvApi(path, body) {
  await new Promise((r) => setTimeout(r, 60)); // a little like a network
  const p = path.split("/").filter(Boolean); // ["world", ...]
  if (p[0] !== "world") throw new Error("404");
  pvMakeBots();
  const res = pvRoute(p.slice(1), body || null);
  pvSave();
  return res;
}
function pvRoute(p, body) {
  const post = !!body;
  if (post && p[0] === "clientlog") return { ok: true }; // the trial keeps no reports (js/crumbs.js)
  if (!post && p[0] === "clock") return { epoch: Date.UTC(2026, 10, 1), now: Date.now(), gen: 2, slowAt: Date.UTC(2026, 10, 1), fastAt: Date.UTC(2026, 10, 1), warOpenAt: pvZero() };
  if (!post && p[0].startsWith("chat")) {
    const after = Number((p[0].split("after=")[1]) || 0);
    pvState.chat ||= [];
    return { messages: after ? pvState.chat.filter((m) => m.id > after) : pvState.chat.slice(-50), now: Date.now() };
  }
  if (!post && p[0].startsWith("news")) {
    pvState.news ||= [];
    if (!pvState.news.length) for (const t of Object.values(pvState.plots)) pvNews("town", `🏕️ تأسست «${t.town}» بأرض الجوف. حيّاهم الله`, t.plot, 0);
    const day = pvState.news.filter((x) => Date.now() - x.at < 24 * 3600000); // a whole day, like the live one
    return { items: (day.length >= 60 ? day : pvState.news.slice(-60)).slice().reverse(), now: Date.now() };
  }
  if (post && p[0] === "me") { const pl = pvState.players[body?.name]; return { name: body?.name, started: pl?.created || Date.now() - 3 * 86400000, played: pl?.played ?? 4 * 3600 + 25 * 60, renamed: !!pl?.renamed }; } // the trial: the player's own time
  if (!post && p[0] === "map") return { plots: Object.values(pvState.plots).map(({ snapshot, ...t }) => t), fronts: pvWar.fronts(), flights: pvWar.flights(), ghosts: pvWar.ghosts?.() || [], tags: pvWar.mapTags(), allies: pvWar.allyBoard?.() || [], medals: pvWar.medalBoard?.() || null, wanted: pvWar.wantedBoard?.() || [] };
  if (!post && p[0] === "warscore") { // the bulletin's «📊 نتيجة الحرب», like the live one (src/worker.js)
    const plotOf = (v) => { try { v = decodeURIComponent(v || "").trim(); } catch { return null; } if (/^\d+$/.test(v)) return Number(v); return Object.values(pvState.plots).find((t) => t.town === v)?.plot ?? null; };
    const a = plotOf(p[1]), b = plotOf(p[2]);
    return a == null || b == null ? { error: "ما لقيت المدينة" } : pvWar.warScore(a, b);
  }
  if (p[0] === "town" && !p[2]) {
    const t = pvState.plots[Number(p[1])];
    if (!t) throw new Error("404");
    const town = post && t.owner === pvMe()?.name ? t : { ...t, money: 0, snapshot: visitorSnapshot(t.snapshot) }; // a visitor never reads the money; the owner reads it with his key (as src/worker.js)
    return { town, comments: pvState.comments.filter((c) => c.plot === t.plot).slice(-30).reverse(), damage: pvWar.publicDamage(t.plot) };
  }
  if (p[0] === "join") {
    const name = String(body.name || "").trim();
    if (name.length < 3) throw new Error("400");
    if (pvState.players[name]) throw new Error("409");
    pvState.players[name] = { name, secret: "trial", plot: null, created: Date.now() };
    return { name, secret: "trial", recovery: "TRIAL0000000" };
  }
  if (p[0] === "recover") { const pl = pvState.players[body.name]; if (!pl) throw new Error("403"); return { name: pl.name, secret: "trial", plot: pl.plot }; }
  const me = pvState.players[body?.name];
  if (!me) throw new Error("403");
  if (p[0] === "claim") {
    if (me.plot != null) throw new Error("409");
    if (pvState.plots[body.plot]) throw new Error("409");
    if (Object.values(pvState.plots).some((t) => townNameKey(t.town) === townNameKey(body.town))) throw new Error("422");
    me.plot = Number(body.plot);
    pvState.plots[me.plot] = { plot: me.plot, owner: me.name, town: body.town || "هجرة", terrain: body.terrain || "plain", pop: 9, happy: 55, money: 0, era: 0, updated: Date.now(), snapshot: "" };
    pvNews("town", `🏕️ تأسست «${pvState.plots[me.plot].town}» بأرض الجوف. حيّاهم الله`, me.plot, 0);
    if (!me.welcomed) { me.welcomed = true; pvWar.fine(me.plot, -WELCOME.amount, "gift", `🌴 ${WELCOME.title} ${WELCOME.text} — ${WELCOME.sign}`, "gift", { amount: WELCOME.amount, text: WELCOME.text, title: WELCOME.title, sign: WELCOME.sign }); } // the welcome gift, like the live one
    return { ok: true, plot: me.plot };
  }
  if (p[0] === "newname") { // the player's own name, once only (like the live one)
    if (me.renamed) return { error: "غيّرت اسمك قبل، ما يتغير مرة ثانية" };
    const newName = String(body.newName || "").trim().slice(0, 16);
    if (newName.length < 3) return { error: "الاسم ما يصلح. اختر لقب مناسب للعبة (٣ حروف وأكثر)" };
    if (newName === me.name) return { error: "اكتب اسم غير اسمك الحالي" };
    if (pvState.players[newName]) return { error: "هالاسم مأخوذ، اختر غيره" };
    delete pvState.players[me.name];
    const old = me.name; me.name = newName; me.renamed = 1; pvState.players[newName] = me;
    if (me.plot != null && pvState.plots[me.plot]) pvState.plots[me.plot].owner = newName;
    for (const c of pvState.comments) if (c.author === old) c.author = newName;
    pvSave();
    return { ok: true, name: newName };
  }
  if (p[0] === "move") { // like the live one: the whole town to empty land (once only)
    const from = me.plot, to = Number(body.plot), t = pvState.plots[from];
    if (!t) return { error: "ما عندك مدينة تنقلها" };
    if (!(to >= 0 && to < WORLD.cols * WORLD.rows) || to === from) return { error: "اختر أرض ثانية فاضية" };
    if (pvState.plots[to]) return { error: "الأرض انأخذت، اختر غيرها" };
    if (t.moved) return { error: "نقلت مدينتك قبل، النقل مرة وحدة بس" };
    if (pvWar.inFlight(from)) return { error: "فيه عملية حربية بالجو تخص مدينتك، انتظر لين توصل" };
    delete pvState.plots[from];
    pvState.plots[to] = { ...t, plot: to, moved: 1 };
    if (t.snapshot) try { const o = JSON.parse(t.snapshot); o.world.plot = to; pvState.plots[to].snapshot = JSON.stringify(o); } catch { /* kept */ }
    me.plot = to;
    for (const c of pvState.comments) if (c.plot === from) c.plot = to;
    pvWar.moveTown(from, to);
    const was = worldPlace(from), now = worldPlace(to);
    pvNews("move", `🚚 «${me.name}» هاجر بمدينته «${t.town}» من ${was} إلى ${was === now ? `أرض ثانية في ${now}` : now}`, to);
    pvSave();
    return { ok: true, plot: to, from };
  }
  if (p[0] === "sync") {
    const t = pvState.plots[me.plot];
    if (!t) throw new Error("400");
    if (t.restarted && (Number(body.restartAt) || 0) < t.restarted) return { ok: false, restarted: t.restarted, town: t.town };
    if ((body.era || 0) > Math.max(t.era || 0, t.peakEra || 0) && ERAS[body.era]) pvNews("era", `🏙️ «${t.town}» صارت ${ERAS[body.era].name}!`, me.plot, body.era);
    if (t.snapshot) pvWar.settleMarketFood(me.plot);
    Object.assign(t, { pop: body.pop, happy: body.happy, money: body.money, era: body.era, peakEra: Math.max(t.peakEra || 0, t.era || 0, body.era || 0), updated: Date.now() });
    if (body.snapshot) t.snapshot = body.snapshot;
    return { ok: true, town: t.town };
  }
  if (p[0] === "restart") {
    const t = pvState.plots[me.plot];
    if (!t) return { error: "ما عندك مدينة" };
    try { pvWar.restartKO(me.plot); } catch { /* the restart goes on */ } // at war: a knockout, like the live one
    pvWar.resetTown(me.plot);
    Object.assign(t, { pop: 9, happy: 55, money: 0, era: 0, snapshot: "", updated: Date.now() });
    t.restarted = Date.now();
    pvNews("restart", `🔄 «${t.town}» بدأت من جديد. الله يوفقهم`, me.plot);
    return { ok: true, restarted: t.restarted };
  }
  if (p[0] === "rename") {
    const t = pvState.plots[me.plot], town = String(body.town || "").trim().slice(0, 20);
    if (!t) throw new Error("400");
    if (t.renamed) return { error: "غيّرت الاسم قبل، ما يتغير مرة ثانية" };
    if (town.length < 2) return { error: "الاسم ما يصلح" };
    if (townNameKey(town) === townNameKey(t.town)) return { error: "هذا نفس الاسم" };
    if (Object.values(pvState.plots).some((o) => o.plot !== t.plot && townNameKey(o.town) === townNameKey(town))) return { error: "الاسم مأخوذ لمدينة ثانية بالجوف، اختر غيره" };
    pvNews("rename", `✏️ «${t.town}» صار اسمها «${town}»`, t.plot, 0);
    t.town = town; t.renamed = 1;
    return { ok: true, town };
  }
  if (p[0] === "town" && p[2] === "comment") { pvState.comments.push({ plot: Number(p[1]), author: me.name, text: String(body.text || "").slice(0, 200), at: Date.now() }); return { ok: true }; }
  if (p[0] === "chat") {
    const text = String(body.text || "").replace(/[<>]/g, "").trim().slice(0, 200);
    if (!text) return { error: "اكتب شي" };
    pvChat(me.name, me.plot, text);
    return { ok: true };
  }
  if (p[0] === "report") return { ok: true };
  if (p[0] === "war") {
    if (p[1] === "trade" && !pvState.marketSeed) {
      pvState.marketSeed = true;
      const offers = [["calm", "wheat", 240, 2], ["loud", "vegetables", 120, 2], ["calm", "meat", 95, 3]];
      for (const [mood, id, n, price] of offers) {
        const bot = pvBot(mood);
        if (bot) pvDb.put("stall", bot.plot + ":" + id, { plot: bot.plot, id, n, price, rev: crypto.randomUUID(), at: Date.now() }, { k1: String(bot.plot), k2: id, at: Date.now() });
      }
    }
    return pvWar.handle(p[1], body, me);
  }
  throw new Error("404");
}

/** A playable sample with an old quarter, a planted avenue, an oasis and a newer district. */
const PV_SCENES = [
  { title: "الشارع ليلًا", x: 38, y: 35, zoom: 1.54 },
  { title: "الواحة", x: 37, y: 37, zoom: .88 },
  { title: "الدوار", x: 40, y: 35, zoom: 1.54 },
  { title: "السوق والجامع", x: 36, y: 35, zoom: 1.42 },
  { title: "البيوت الأولى", x: 31, y: 37, zoom: 1.47 },
  { title: "الفلل والأبراج", x: 36.5, y: 30, zoom: 1.37 },
  { title: "الخدمات العامة", x: 36, y: 24, zoom: 1.27 },
  { title: "المزارع والحلال", x: 24, y: 33, zoom: 1.21 },
  { title: "المصانع والطاقة", x: 48, y: 35, zoom: 1.22 },
  { title: "المطار والمعالم", x: 26, y: 44, zoom: 1.18 },
  { title: "الأبراج والترفيه", x: 38, y: 48, zoom: 1.16 },
  { title: "الساحة والنوافير", x: 44, y: 27, zoom: 1.28 },
  { title: "المنشآت العسكرية", x: 49, y: 44, zoom: 1.23 },
];

function pvReadyTown(s) {
  for (let y = 25; y <= 45; y++) for (let x = 26; x <= 47; x++) {
    const t = s.tiles[idx(x, y)];
    t.b = null;
    if (t.t === "rock" || t.t === "wadi") t.t = "sand";
  }
  const put = (x, y, id, lvl = 0) => {
    const t = s.tiles[idx(x, y)];
    t.t = "sand";
    const res = id === "house" ? [3, 6, 10, 16, 42, 92, 170, 255][lvl] : 0;
    t.b = { id, lvl, res, cond: 100 };
  };
  for (let x = 29; x <= 44; x++) {
    put(x, 35, x > 31 && x < 41 ? "avenue" : "asphalt");
    if (x <= 42) put(x, 30, "asphalt");
    if (x <= 36) put(x, 39, "road");
  }
  for (const x of [32, 40]) for (let y = 30; y <= 39; y++) put(x, y, x === 32 && y > 35 ? "road" : "asphalt");
  put(32, 35, "signal"); put(40, 35, "roundabout"); put(40, 30, "signal");
  [
    [34,34,"heritage"], [35,34,"souq"], [36,34,"bigmosque"], [37,34,"cafe",1], [38,34,"grocery",1],
    [33,36,"lantern"], [34,36,"cafe"], [35,36,"streetpalm"], [36,36,"bigfountain"], [37,36,"streetpalm"], [38,36,"park"],
    [34,37,"house",1], [35,37,"flowers"], [36,37,"olivetree"], [37,37,"flowers"], [38,37,"house",3],
    [29,36,"house",0], [30,36,"house",0], [31,36,"mosque"], [31,37,"house",1], [31,38,"house",0],
    [33,38,"house",1], [34,38,"house",2], [35,38,"well"],
    [33,31,"house",3], [34,31,"house",4], [35,31,"library"], [36,31,"house",4], [37,31,"school"], [38,31,"clinic"], [39,31,"house",3],
    [34,32,"park"], [36,32,"streetpalm"], [38,32,"park"], [35,33,"flowers"], [37,33,"streetpalm"],
    [30,29,"tank"], [31,29,"windfarm"], [33,29,"desal"], [35,29,"mall"], [37,29,"house",5], [39,29,"hotel"],
    [41,31,"oilpress"], [42,31,"olive"], [41,33,"house",2], [42,34,"palms"], [43,34,"palms"], [44,34,"datefactory"],
    [41,36,"fountain"], [42,36,"house",3], [43,36,"house",4], [44,36,"workshop"], [41,37,"park"], [42,37,"desal"], [43,32,"powerplant"],
    [41,34,"gate"], [43,33,"tower"], [38,38,"house",3], [37,38,"house",2], [28,32,"generator"], [28,33,"windfarm"], [28,35,"marid"], [30,40,"pen"], [32,40,"palms"], [33,41,"palms"],
  ].forEach((args) => put(...args));
  for (let y = 38; y <= 47; y++) for (let x = 36; x <= 47; x++) {
    const t = s.tiles[idx(x, y)];
    if (t.b) continue;
    const d = ((x - 41.0 + (y - 42) * 0.69) / 3.8) ** 2 + ((y - 42) / 2.75) ** 2;
    if (d < 1) t.t = "lake";
    else if (d < 2.1) t.t = "wadi";
  }
  put(44, 40, "dam"); put(40, 39, "palms"); put(39, 39, "olive"); put(43, 38, "palms");
  for (const [x,y] of [[35,41],[36,42],[35,43],[36,43],[37,44],[38,45],[31,42],[32,43],[33,43],[33,45],[45,41],[46,40],[46,41]]) {
    s.tiles[idx(x,y)].t = "rock";
  }
  for (let x = 30; x <= 46; x++) put(x, 24, "asphalt");
  for (let y = 24; y < 30; y++) put(40, y, "asphalt");
  for (let x = 20; x <= 29; x++) put(x, 34, "road");
  put(29, 33, "road");
  for (let x = 45; x <= 51; x++) put(x, 35, "asphalt");
  for (let y = 35; y <= 45; y++) put(47, y, "asphalt");
  for (let y = 39; y <= 48; y++) put(32, y, "asphalt");
  for (let x = 21; x <= 32; x++) put(x, 44, "asphalt");
  for (let x = 32; x <= 42; x++) put(x, 48, x < 35 ? "asphalt" : "avenue");
  for (let x = 47; x <= 52; x++) put(x, 45, "asphalt");
  [
    [32,23,"stadium"], [34,23,"university"], [36,23,"hospital"], [38,23,"library"], [39,25,"civil"],
    [35,25,"police"], [37,25,"parking"], [38,26,"school"], [35,27,"bank",2], [37,27,"clinic"],
    [33,25,"mall",2], [34,27,"mandi",2], [31,25,"vault",3],
    [42,23,"streetpalm"], [43,23,"lantern"], [41,26,"dallah"], [43,26,"fountain"],
    [45,26,"incense"], [42,28,"olivetree"], [44,28,"bigfountain"], [46,28,"flowers"],
    [21,32,"olive"], [23,32,"pivot"], [25,32,"veg"], [27,32,"palms"],
    [21,35,"pen"], [23,35,"livestock"], [25,35,"veg"], [27,35,"well"], [23,36,"olive"],
    [47,34,"quarry"], [49,34,"blockfactory"], [51,34,"mill"], [46,36,"generator"],
    [48,36,"factory"], [49,37,"dairy"], [50,36,"solar"], [51,37,"windfarm"], [46,37,"pole"],
    [48,38,"powerplant"], [51,33,"tank"], [52,35,"desal"],
    [22,43,"airport"], [25,43,"station"], [28,43,"bigstadium"], [26,45,"parking"], [28,45,"mazayen"],
    [34,47,"lantern"], [37,47,"themepark"], [40,47,"skyline"], [35,49,"mandi"], [37,49,"hotel",2],
    [38,49,"streetpalm"], [40,49,"fountain"],
    [48,44,"milhq",2], [50,44,"dronebase",2], [52,44,"radar",2],
    [48,46,"armory"], [50,46,"airdef",2], [52,46,"missilepad",2], ...(HEAVY_ON ? [[52,48,"fortdef",1]] : [])
  ].forEach((args) => put(...args));
  s.tiles[idx(47,34)].t = "rock";
  s.tiles[idx(44,40)].t = "wadi";
  s.lake = 84;
  pvGreaterCity(s, put);
  s.pop = s.tiles.reduce((sum, t) => sum + (t.b?.res || 0), 0);
  s.tech = { ...s.tech, asphalt: true, wind: true, desal: true };
  s.cam = { x: 2, z: -15.5, zoom: innerWidth < 560 ? 0.62 : 0.74, yawTarget: 0.79 };
  return s;
}

/**
 * الحاضرة الكبرى for the owner's review: a district north of the old town with every new landmark and the
 * new towers along a highway, the old landmarks in their big versions, and some left to upgrade by hand
 * (a vault, houses, a desalination and a power plant, the old avenue), with money to do it.
 */
function pvGreaterCity(s, put) {
  for (const p of PLOTS) (s.owned ||= {})[p.id] = true;
  for (let y = 13; y <= 22; y++) for (let x = 23; x <= 50; x++) { const t = s.tiles[idx(x, y)]; t.b = null; if (t.t !== "sand") t.t = "sand"; }
  for (let x = 23; x <= 50; x++) { put(x, 18, "avenue", 1); put(x, 15, "asphalt"); put(x, 21, "asphalt"); }
  for (const x of [23, 30, 40, 50]) for (let y = 15; y <= (x === 40 ? 23 : 22); y++) if (y !== 18) put(x, y, "asphalt");
  [
    [24,16,"house",6], [25,16,"house",7], [26,16,"house",6], [27,16,"house",7], [28,16,"house",6], [29,16,"house",7],
    [24,17,"house",7], [25,17,"streetpalm"], [26,17,"civic_tower"], [27,17,"lantern"], [28,17,"house",6], [29,17,"house",6],
    [31,16,"civic_offices"], [32,16,"house",6], [33,16,"house",7], [34,16,"civic_culture"], [35,16,"house",7], [36,16,"house",6],
    [31,17,"house",7], [32,17,"olivetree"], [33,17,"house",6], [34,17,"flowers"], [35,17,"house",5], [36,17,"house",5],
    [37,16,"civic_expo"], [38,16,"house",6], [39,16,"house",7], [37,17,"house",5], [38,17,"streetpalm"], [39,17,"house",6],
    [41,16,"house",7], [42,16,"house",6], [43,16,"house",7], [44,16,"house",6], [45,16,"house",7], [46,16,"house",6],
    [41,17,"house",6], [42,17,"bigfountain"], [44,17,"house",7], [45,17,"lantern"], [46,17,"house",6],
    [47,16,"house",7], [48,16,"house",6], [49,16,"lantern"], [47,17,"house",6], [48,17,"house",7], [49,17,"house",6],
    [24,19,"vault",5], [25,19,"vault",5], [26,19,"vault",5], [27,19,"vault",5], [28,19,"vault",4],
    [24,20,"mosque"], [25,20,"school"], [26,20,"clinic"], [27,20,"park"], [28,20,"house",5], [29,19,"house",6], [29,20,"police"],
    [31,19,"civic_water"], [33,19,"civic_energy"], [35,19,"civic_freight"], [32,19,"pole"], [34,19,"pole"],
    [31,20,"house",6], [32,20,"house",7], [33,20,"house",6], [34,20,"house",7], [35,20,"house",6], [36,19,"mosque"], [36,20,"house",6],
    [37,19,"school"], [38,19,"clinic"], [39,19,"police"], [37,20,"house",7], [38,20,"house",6], [39,20,"house",7],
    [41,19,"house",6], [42,19,"house",7], [43,19,"house",6], [44,19,"house",7], [45,19,"house",6], [46,19,"house",7],
    [41,20,"house",7], [42,20,"house",6], [43,20,"house",7], [44,20,"house",6], [45,20,"house",7], [46,20,"house",6],
    [47,19,"house",7], [48,19,"house",6], [49,19,"house",7], [47,20,"house",6], [48,20,"house",7], [49,20,"house",6],
    [24,22,"house",6], [25,22,"house",7], [26,22,"house",6], [27,22,"house",7], [28,22,"house",6], [29,22,"house",7],
    [31,22,"house",6], [32,22,"house",7], [33,22,"house",6], [34,22,"house",7], [35,22,"house",6], [36,22,"house",7],
    [41,22,"house",7], [42,22,"house",6], [43,22,"house",7], [44,22,"house",6], [45,22,"house",7], [46,22,"house",6],
  ].forEach((args) => put(...args));
  // the old landmarks in their big versions (left at the old level: one desalination, one power plant, the town's avenue)
  for (const [x, y, id, lvl] of [[33,25,"mall",1], [36,23,"hospital",4], [34,23,"university",1], [22,43,"airport",1], [25,43,"station",1],
    [28,43,"bigstadium",1], [40,47,"skyline",1], [37,47,"themepark",1], [52,35,"desal",1], [48,38,"powerplant",1]]) put(x, y, id, lvl);
  for (let x = 35; x <= 42; x++) put(x, 48, "avenue", 1);
  s.era = 5; s.money = 30000000; // the trial: enough for a state and its buildings
}

/** The plans trial (the owner, 8 Dec 2026: «ابن مدينه كبيره خله تعبي كل الخريطه»): fills every empty sand tile of the city's land (rings 1-3) with a neat dense city: streets every 3 rows, so every lot is on a road. */
function pvFullCity(s, lo = 14, hi = 85) {
  const made = new Set(); const put = (x, y, id, lvl = 0, res = 0) => { made.add(idx(x, y)); s.tiles[idx(x, y)].b = { id, lvl, res, cond: 100 }; };
  const free = (x, y) => { const t = s.tiles[idx(x, y)]; return !t.b && t.t === "sand"; };
  const svc = ["mosque", "school", "clinic", "park", "police", "bigmosque", "hospital", "civil"];
  for (let y = lo; y <= hi; y++) for (let x = lo; x <= hi; x++) {
    if (!free(x, y)) continue;
    const ry = (y - lo) % 3, rx = (x - lo) % 10;
    if (ry === 0 || rx === 0) { put(x, y, (y - lo) % 12 === 0 || (x - lo) % 30 === 0 ? "avenue" : "asphalt", (y - lo) % 12 === 0 || (x - lo) % 30 === 0 ? 1 : 0); continue; }
    const bx = Math.floor((x - lo) / 10), by = Math.floor((y - lo) / 3), kind = (bx * 2 + by) % 3;
    const k = (ry - 1) * 9 + (rx - 1); // 0..17 inside the block
    if (k === 4) { put(x, y, by % 2 ? "desal" : "windfarm", 1); continue; }
    if (kind !== 0) { put(x, y, k % 4 === 1 ? "mall" : "hotel", 2); continue; } // the work streets
    if (k === 13) { put(x, y, svc[(bx + by * 3) % svc.length]); continue; }
    put(x, y, "house", 7, 300);
  }
  // a lot the streets miss (beside the old town) gets a palm or a lantern instead
  const mine = new Set(), road = (x, y) => ["asphalt", "avenue", "road", "roundabout", "signal", "parking", "powerroad", "powerave"].includes(s.tiles[idx(x, y)]?.b?.id);
  for (let y = lo; y <= hi; y++) for (let x = lo; x <= hi; x++) {
    const b = s.tiles[idx(x, y)].b;
    if (!b || !made.has(idx(x, y)) || road(x, y) || ["windfarm", "desal"].includes(b.id)) continue;
    if (!road(x - 1, y) && !road(x + 1, y) && !road(x, y - 1) && !road(x, y + 1)) s.tiles[idx(x, y)].b = { id: (x + y) % 2 ? "streetpalm" : "lantern", lvl: 0, res: 0, cond: 100 };
  }
  s.pop = s.tiles.reduce((sum, t) => sum + (t.b?.res || 0), 0);
}

function pvSample() {
  const name = "عمدة_التجربة", town = "واحة الرافعية", plot = worldPlot(25, 14), secret = "trial";
  const state = pvReadyTown(newGame(89213, { name: town, site: "world", terrain: "plain" }));
  state.day = pvHour();
  state.world = { plot, owner: name, start: state.day };
  pvState.players[name] = { name, plot, secret, created: Date.now() };
  pvState.plots[plot] = { plot, owner: name, town, terrain: state.terrain, pop: state.pop, happy: state.happy, money: state.money, era: state.era, updated: Date.now(), snapshot: pack(state) };
  // Graphics preview only. Seed the isolated sample through the same in-memory
  // account as the port scenarios, before its first poll. Never reset a voyage.
  if (globalThis.RAFAYA_CINEMA && !pvState.cinemaFleet) {
    const a = pvWar.acct(plot), port = pvWar.portOf(a);
    port.built = true; port.lvl = 4; delete port.building;
    port.ships = { 2: { up: 2, state: "dock" }, 4: { up: 2, state: "dock" }, 5: { up: 3, state: "dock" } };
    port.navy = { base: { state: "done", up: 0 }, bs: { state: "done", up: 1, ready: 0 }, sub: { state: "done", up: 1, ready: 0 } };
    Object.assign(port.wh, { sardine: 500, salmon: 500, tuna: 400, flat: 270, safi: 270, clown: 300, hamour: 380, whale: 20 });
    a.pearl = Math.max(a.pearl || 0, 45);
    pvWar.saveAcct(plot, a);
    pvState.cinemaFleet = true;
  }
  pvSave();
  return { id: { name, secret, plot }, town: state };
}

globalThis.RAFAYA_PREVIEW = pvApi;
globalThis.RAFAYA_PREVIEW_TOWN = pvReadyTown;
globalThis.RAFAYA_PREVIEW_SAMPLE = pvSample;
let pvLight = 2;
let pvWeather = 2;
const pvWeatherModes = [
  { label: "مطر", rain: 1, wet: 1 },
  { label: "بعد المطر", rain: 0, wet: 0.7 },
  { label: "صحو", rain: 0, wet: 0 },
];
const pvLighting = [{ label: "العصر", time: 0.62 }, { label: "الغروب", time: 0.735 }, { label: "الليل", time: 0.9 }];
globalThis.RAFAYA_PREVIEW_LIGHT = () => pvLighting[pvLight].time;
globalThis.RAFAYA_PREVIEW_WEATHER = () => pvWeatherModes[pvWeather];
// ---------- the port's rivals (js/port-raid-server.js): the three bot towns get ports of their own; they fish, now and
// then rob one of your ships at sea, catch you robbing them, and pick what a caught thief owes ----------
const PV_PORT_BOTS = [{ mood: "enemy", era: 3, ships: [0, 1, 2] }, { mood: "calm", era: 4, ships: [1, 3, 4] }, { mood: "loud", era: 5, ships: [3, 4, 5] }];
function pvPortBotsSetup() {
  for (const d of PV_PORT_BOTS) {
    const bot = pvBot(d.mood), t = bot && pvState.plots[bot.plot]; if (!t?.snapshot) continue;
    try { const s = unpack(t.snapshot); if ((s.era || 0) < d.era) { s.era = d.era; t.snapshot = pack(s); t.era = d.era; } } catch (e) { console.warn(e); continue; }
    const a = pvWar.acct(bot.plot), port = pvWar.portOf(a); port.lvl = 4; port.built = true; delete port.building;
    for (const i of d.ships) port.ships[i] ||= { up: 0, state: "dock" };
    pvWar.saveAcct(bot.plot, a);
  }
  pvSave();
}
const pvPortSeen = new Set();
function pvPortBots() {
  const me = pvMe(); if (!me?.plot || !pvState.plots[me.plot]?.snapshot) return;
  const now = Date.now(), act = (bot, kind, extra = {}) => pvWar.handle("port", { req: `pb${now}${Math.random()}`, kind, ...extra }, bot);
  for (const d of PV_PORT_BOTS) {
    const bot = pvBot(d.mood); if (!bot) continue;
    if (pvWar.portEra(bot.plot).era < PORT_ERA) continue;
    const st = pvWar.portState(bot);
    const keep = Math.max(...d.ships); // the biggest ship stays at the pier, to rob with
    for (const sh of st.ships) if (sh.own && sh.i !== keep && sh.state === "dock") act(bot, "send", { ship: sh.i });
    for (const sh of st.ships) if (sh.own && sh.state === "sea" && sh.full && Math.random() < 0.3) act(bot, "recall", { ship: sh.i });
    // a robbery of mine on this bot: caught a third of the time
    for (const r of pvDb.list("raid", { k2: String(bot.plot) })) if (r.status === "on" && !pvPortSeen.has(r.id) && now > r.start + 3000) { pvPortSeen.add(r.id); if (Math.random() < 0.35) act(bot, "catch", { raid: r.id }); }
    // its right on me (it is bigger and caught me): sink, compensation or forgive
    for (const x of st.raids.rights) if (!pvPortSeen.has(`r${x.raid}`)) { pvPortSeen.add(`r${x.raid}`); act(bot, "right", { raid: x.raid, how: ["sink", "comp", "forgive"][Math.floor(Math.random() * 3)] }); }
    for (const x of st.raids.rights) if (x.unpaid && !pvPortSeen.has(`u${x.raid}`)) { pvPortSeen.add(`u${x.raid}`); act(bot, "right", { raid: x.raid, how: "forgive" }); }
    // what it owes me: half the time it pays (the trial gives it the fish), half it refuses
    for (const dbt of st.raids.debts) if (!pvPortSeen.has(`d${dbt.raid}`) && now > (dbt.until - 9000)) {
      pvPortSeen.add(`d${dbt.raid}`);
      if (Math.random() < 0.5) { const a = pvWar.acct(bot.plot), port = pvWar.portOf(a); for (const [f, n] of Object.entries(dbt.amount)) port.wh[f] = (port.wh[f] || 0) + n; pvWar.saveAcct(bot.plot, a); act(bot, "pay", { raid: dbt.raid, how: "pay" }); }
      else act(bot, "pay", { raid: dbt.raid, how: "no" });
    }
  }
  // now and then a bot comes to rob one of my ships at sea
  const mine = pvWar.portState(me);
  if (!mine.open || mine.prot || mine.raids.in.length || Date.now() - PV_LOADED < 240000 || WARX.targeting || globalThis.RAFAYA_FILM || Math.random() > 0.04) return; // a calm start, then now and then
  const at = mine.ships.filter((s) => s.state === "sea" && s.at < now - 5000 && Object.values(s.load || {}).some((n) => n > 3));
  const d = PV_PORT_BOTS[Math.floor(Math.random() * PV_PORT_BOTS.length)], bot = pvBot(d.mood);
  if (at.length && bot && pvWar.portEra(bot.plot).era >= PORT_ERA) act(bot, "raid", { to: me.plot, ship: at[Math.floor(Math.random() * at.length)].i, with: Math.max(...d.ships) });
}
// the trial's checks: one round of the bots, or a robbery on one of my ships at sea now
/** «هجرة الشعيب» (at war with me) fires at my port or at one of my ships at sea (the server decides what it does). */
function pvSeaHit(sea) {
  const me = pvMe(), bot = pvBot("enemy"); if (!me || !bot) return { error: "no bot" };
  const mine = pvWar.portState(me), at = mine.ships.find((s) => s.state === "sea");
  const target = sea ?? (at ? at.i : "port");
  const a = pvWar.acct(bot.plot); a.arsenal.missile = Math.max(a.arsenal.missile || 0, 4); a.reload = {}; pvWar.saveAcct(bot.plot, a);
  return pvWar.handle("launch", { op: `ps${Date.now()}${Math.random()}`.replace(".", ""), to: me.plot, sea: target, load: { missile: 1 } }, bot);
}
globalThis.__PORTBOT = { step: pvPortBots, poll: () => warPoll(true), hitMe: pvSeaHit, raidMe: (mood = "loud") => { const me = pvMe(), d = PV_PORT_BOTS.find((x) => x.mood === mood), bot = pvBot(mood), port = pvWar.portOf(pvWar.acct(me.plot)), sh = pvWar.portState(me).ships.find((s) => s.state === "sea" && !port.ships[s.i].robbed); return sh ? pvWar.handle("port", { req: `pr${Date.now()}`, kind: "raid", to: me.plot, ship: sh.i, with: Math.max(...d.ships) }, bot) : { error: "no ship at sea" }; } };
setInterval(() => { try { if (!globalThis.__QUIET) pvPortBots(); } catch (e) { console.warn(e); } }, 2000);
setInterval(() => { try { pvWar.settle(); if (!globalThis.__QUIET) pvBots(); } catch (e) { console.warn(e); } }, 8000); // __QUIET: the trial's checks only
/** Start the trial world again without touching other game saves. */
globalThis.RAFAYA_PREVIEW_RESET = () => {
  try { for (const k of Object.keys(localStorage)) if (k === PV_KEY || k.startsWith(globalThis.RAFAYA_PREVIEW_STORAGE)) localStorage.removeItem(k); } catch { /* storage can be disabled */ }
  location.reload();
};
{
  document.body.classList.add("visual-preview");
  document.querySelector(".menu-eyebrow").textContent = "تجربة الرافعية الجديدة";
  document.querySelector(".menu-sub").textContent = "🆕 الجديد: صاروخ النيزك والطوفان، ومصانع صواريخ الدول";
  document.getElementById("mPlayLabel").dataset.start = "ادخل الحاضرة الكبرى";
  document.getElementById("mPlayHint").dataset.start = "مدينة جاهزة للاستكشاف والبناء • حفظ محلي";
  const scen = document.createElement("button");
  scen.type = "button"; scen.id = "pvScenarios"; scen.textContent = "🧪 سيناريوهات الحرب";
  scen.style.cssText = "position:fixed;z-index:30;left:12px;bottom:calc(96px + env(safe-area-inset-bottom));padding:8px 12px;border-radius:14px;border:0;background:#7a2e2e;color:#fff;font:700 13px Almarai,system-ui;box-shadow:0 2px 8px #0005";
  scen.addEventListener("click", () => globalThis.RAFAYA_PREVIEW_SCENARIOS());
  document.body.append(scen);
  const reset = document.createElement("button");
  reset.type = "button"; reset.className = "pv-reset"; reset.textContent = "أعد التجربة من البداية";
  reset.addEventListener("click", () => { if (confirm("ترجع المدينة التجريبية لبدايتها؟")) globalThis.RAFAYA_PREVIEW_RESET(); });
  document.querySelector(".menu-actions").append(reset);
  const lighting = document.createElement("button");
  lighting.type = "button"; lighting.className = "pv-light";
  lighting.textContent = `الإضاءة · ${pvLighting[pvLight].label}`;
  lighting.addEventListener("click", () => {
    pvLight = (pvLight + 1) % pvLighting.length;
    lighting.textContent = `الإضاءة · ${pvLighting[pvLight].label}`;
  });
  const weather = document.createElement("button");
  weather.type = "button"; weather.className = "pv-light";
  weather.textContent = `الجو · ${pvWeatherModes[pvWeather].label}`;
  weather.addEventListener("click", () => {
    pvWeather = (pvWeather + 1) % pvWeatherModes.length;
    weather.textContent = `الجو · ${pvWeatherModes[pvWeather].label}`;
  });
  const angle = document.createElement("select");
  angle.className = "pv-light pv-scenes";
  angle.setAttribute("aria-label", "مشاهد المدينة");
  angle.append(new Option("المشاهد", "", true, true));
  angle.options[0].disabled = true;
  PV_SCENES.forEach((scene, i) => angle.append(new Option(scene.title, i)));
  angle.addEventListener("change", () => {
    const next = PV_SCENES[Number(angle.value)], world = globalThis.__world;
    if (!world || !next) return;
    world.view.zoom = next.zoom;
    world.focus(next.x, next.y);
    angle.value = "";
  });
  const controls = document.createElement("div");
  controls.className = "pv-controls";
  controls.append(weather, lighting, angle);
  document.body.append(controls);
}
