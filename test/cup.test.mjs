import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { register } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { newGame, pack } from "../js/sim.js";

const loader = `export function resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers") return { shortCircuit: true, url: "data:text/javascript,export class DurableObject { constructor(ctx) { this.ctx = ctx; } }" };
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(loader)}`);
const { Board } = await import("../src/worker.js");

// «دوري أبطال الجوف» on the game's server (the owner, 18 Dec 2026): real towns, hidden until the owner opens it
test("the cup on the server: real towns, hidden from players, payment from the control panel, invite and join", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const sql = (q, ...a) => db.prepare(q).all(...a);
  const board = new Board({
    storage: { sql: { exec(q, ...a) { const rows = sql(q, ...a); return { toArray: () => rows }; } },
      transactionSync(f) { db.exec("BEGIN"); try { const r = f(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } },
      getAlarm: async () => null, setAlarm: async () => {} },
    getWebSockets: () => []
  }, { WAR_TEST: "1" });
  const h = (v) => createHash("sha256").update(v).digest("hex"), now = Date.now(), tok = "cup-owner";
  sql("INSERT INTO admintokens (token, at) VALUES (?, ?)", h(tok), now);
  for (const [name, plot, town] of [["Dev", 714, "الايطريه"], ["Khalid", 90, "خوعا"], ["Stranger", 91, "بعيدة"]]) {
    sql("INSERT INTO players (name, secret, plot, banned, created) VALUES (?, ?, ?, 0, ?)", name, h("s-" + name), plot, now);
    const s = newGame(plot, { name: town, site: "world", terrain: "plain" });
    s.tiles[5].b = { id: "missilepad", lvl: 1 };
    sql("INSERT INTO plots (plot, owner, town, pop, era, money, updated, snapshot) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", plot, name, town, 60000, 4, 1e6, now, pack(s));
  }
  const world = async (name, req) => (await board.fetch(new Request("https://x.test/api/world/cup", { method: "POST", body: JSON.stringify({ name, secret: "s-" + name, req }) }))).json();
  const admin = async (body) => (await board.fetch(new Request("https://x.test/api/admin/cup", { method: "POST", headers: { "x-admin": tok }, body: JSON.stringify(body) }))).json();
  const state = async (name) => (await world(name, { method: "GET", path: "/api/state" })).reply.state;
  const act = async (name, action, body) => {
    const s = name ? await state(name) : (await admin({ req: { method: "GET", path: "/api/state" } })).reply.state;
    const req = { method: "POST", path: "/api/action", text: JSON.stringify({ action, body, epoch: s.epoch, requestId: crypto.randomUUID() }) };
    return name ? world(name, req) : admin({ req });
  };

  const dev0 = await world("Dev", null);
  assert.equal(dev0.open, true); // the developer's town sees it, with the two dates its buttons count down to
  assert.deepEqual(dev0.dates, { coins: Date.UTC(2026, 11, 26, 17), ally: Date.UTC(2026, 11, 27, 17), draw: Date.UTC(2026, 11, 29, 17) }); // coins Sat 26, alliances Sun 27, draw Tue 29 Dec, 8 PM Saudi time
  assert.deepEqual(await world("Khalid", null), { open: false }); // nobody else, yet
  assert.equal((await world("Khalid", { method: "GET", path: "/api/state" })).reply, undefined);

  let s = await state("Dev");
  assert.equal(s.me, "u714"); assert.equal(s.teams.length, 0); assert.equal(s.admin, false);
  assert.deepEqual(s.players.map((p) => p.city), ["الايطريه"]); // real towns only, no made-up ones
  assert.equal((await act("Dev", "teamPaid", { player: "u714", paid: true })).status, 403); // a player can't confirm himself
  assert.equal((await act(null, "teamPaid", { player: "u714", paid: true })).status, 200); // the owner does, from the panel
  const club = { name: "عقبان النفود", color: "#2f7d5a", crest: 3, flag: { pat: "halves", em: "horse", c1: "#0f6b3a", c2: "#ffffff" } };
  assert.equal((await act("Dev", "teamCreate", club)).status, 200);

  assert.deepEqual((await admin({ access: { mode: "list", names: ["Khalid"] } })).access, { mode: "list", names: ["Khalid"] });
  // the game's light look (its «أنشئ تحالفك» button, every 30 s): the button's few facts, not the whole cup page; it puts his town in
  const look = await world("Khalid", null);
  assert.equal(look.open, true);
  assert.deepEqual(look.gate, { city: "خوعا", paid: false, members: 0, bot: "https://t.me/GamesVamosbot" });
  assert.deepEqual((await world("Dev", null)).gate, { city: "الايطريه", paid: true, members: 1, bot: "https://t.me/GamesVamosbot" });
  assert.deepEqual(await world("Stranger", null), { open: false });
  await state("Khalid"); // he comes in with his town
  const rec = async () => JSON.parse(sql("SELECT v FROM cup WHERE k = 'season'")[0].v).players.find((p) => p.id === "u90");
  assert.equal((await rec()).buildings.length, 0, "a town in no alliance is kept light (no buildings) in the season");
  assert.equal((await act("Dev", "teamInvite", { player: "u90" })).status, 200);
  const team = (await state("Khalid")).teams[0];
  // alliances open on their day: before it a player can't join or make one (the developer's town could, above)
  const later = Date.now() + 86400000;
  assert.deepEqual((await admin({ dates: { ally: later, draw: later + 3600000 } })).dates, { coins: later - 86400000, ally: later, draw: later + 3600000 });
  const early = await act("Khalid", "teamJoin", { team: team.id });
  assert.equal(early.status, 403); assert.match(early.reply.error, /إنشاء التحالفات يفتح/);
  assert.equal((await admin({ dates: { ally: 0, draw: 1 } })).error, "راجع التواريخ");
  await admin({ dates: { ally: Date.now() - 60000, draw: later } });
  assert.equal((await act("Khalid", "teamJoin", { team: team.id })).status, 200);
  assert.equal((await world("Khalid", null)).gate.members, 2); // the alliance is whole: the button goes
  assert.ok((await rec()).buildings.length > 0, "joining an alliance brings his whole record");
  s = await state("Dev");
  assert.deepEqual(s.teams[0].members, ["u714", "u90"]);
  assert.equal(s.players.find((p) => p.id === "u90").city, "خوعا");
  const panel = (await admin({ req: { method: "GET", path: "/api/state" } })).reply.state;
  assert.equal(panel.admin, true); assert.deepEqual(panel.paidList, ["u714"]);

  // the match's map: a cup town's whole plan (its buildings, ground and the war's damage); never a town outside the cup
  const plan = await world("Dev", { method: "GET", path: "/api/plan", query: "plot=90" });
  assert.equal(plan.status, 200);
  const D = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", r = plan.reply, c = r.tiles.substr(5 * 3, 3);
  assert.equal(r.tiles.length, r.size * r.size * 3); assert.equal(r.terr.length, r.size * r.size);
  assert.equal(r.ids[D.indexOf(c[0]) * 64 + D.indexOf(c[1]) - 1], "missilepad"); assert.equal(c[2], "1");
  assert.deepEqual(r.dmg, []);
  assert.equal((await world("Dev", { method: "GET", path: "/api/plan", query: "plot=91" })).status, 404);
  assert.equal((await admin({ req: { method: "GET", path: "/api/plan", query: "plot=714" } })).status, 200);

  // «عملة التحالف»: the owner puts coins in from the player's card; a member spends them on his alliance or on riyals
  const coinOf = async (name) => (await world(name, null)).coin;
  const spend = async (name, coin) => (await board.fetch(new Request("https://x.test/api/world/cup", { method: "POST", body: JSON.stringify({ name, secret: "s-" + name, coin }) }))).json();
  let k = await coinOf("Dev");
  assert.equal(k.n, 50); assert.equal(k.team.name, "عقبان النفود"); assert.deepEqual([k.team.atk, k.team.def], [0, 0]);
  assert.deepEqual(k.up, [15, 30, 60, 120, 240]); assert.equal(k.moneyCost, 20); assert.equal(k.money, 1000000);
  assert.equal(board.war.allyCoinFounder(714), false); // the founder's 50 came once, with his alliance
  assert.equal((await coinOf("Khalid")).n, 0); // he joined, he didn't found it
  const give = await (await board.fetch(new Request("https://x.test/api/admin/acoin", { method: "POST", headers: { "x-admin": tok }, body: JSON.stringify({ plot: 714, n: 100, text: "شراء من البوت" }) }))).json();
  assert.equal(give.acoin, 150);
  const nowhere = await (await board.fetch(new Request("https://x.test/api/admin/acoin", { method: "POST", headers: { "x-admin": tok }, body: JSON.stringify({ plot: 4242, n: 5 }) }))).json();
  assert.equal(nowhere.error, "ما لقينا المدينة"); // no town there: nothing given
  assert.equal((await spend("Dev", "atk")).coin.team.atk, 1);
  k = (await spend("Dev", "atk")).coin; assert.equal(k.n, 105); assert.equal(k.team.atk, 2);
  assert.equal((await coinOf("Khalid")).team.atk, 2); // the whole alliance's
  assert.equal((await spend("Khalid", "def")).error, "تحتاج 15 عملة، عندك 0");
  const money0 = sql("SELECT money FROM plots WHERE plot = 714")[0].money;
  const m = await spend("Dev", "money");
  assert.equal(m.coin.n, 85); assert.equal(sql("SELECT money FROM plots WHERE plot = 714")[0].money, money0 + 1000000);
  assert.deepEqual(await spend("Stranger", "atk"), { open: false }); // the cup hidden from him: no coins either

  // the alliances' chat for the owner: each line kept for good, even after a member leaves (the season drops its chat then)
  assert.equal((await act("Khalid", "teamChat", { text: "نضرب بكرة الساعة ٩" })).status, 200);
  assert.equal((await act("Dev", "teamChat", { text: "تمام" })).status, 200);
  assert.equal((await act("Khalid", "teamLeave", {})).status, 200);
  assert.equal((await state("Dev")).allianceChat.length, 0);
  const chats = (await (await board.fetch(new Request("https://x.test/api/admin/allychat", { headers: { "x-admin": tok } }))).json()).cup;
  assert.equal(chats.length, 1); assert.equal(chats[0].name, "عقبان النفود");
  assert.deepEqual(chats[0].lines.map((l) => [l.town, l.owner, l.text]), [["خوعا", "Khalid", "نضرب بكرة الساعة ٩"], ["الايطريه", "Dev", "تمام"]]);
  assert.deepEqual(chats[0].members.map((m) => m.town).sort(), ["الايطريه", "خوعا"]);

  // the matches' scores: at most every 15 s from the players' pages (the centre asks every 4 s); a strike scores only its own match
  const sweeps = [], sweep0 = board.cupSweep.bind(board);
  board.cupSweep = (only) => { sweeps.push(only ? [...only] : "all"); return sweep0(only); };
  board.cupSweptAt = Date.now(); await state("Dev"); await world("Dev", null);
  assert.deepEqual(sweeps, []);
  board.cupSweptAt = Date.now() - 16000; await state("Dev"); await state("Dev");
  assert.deepEqual(sweeps, ["all"]);
  board.war.world.cupScored("m1"); board.war.world.cupScored("m1"); board.war.world.cupScored("m2");
  await Promise.resolve();
  assert.deepEqual(sweeps, ["all", ["m1", "m2"]]); // a salvo's strikes together, once
});
