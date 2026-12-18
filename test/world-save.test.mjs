import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { register } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { newGame, pack, unpack, worldWallTime } from "../js/sim.js";
import { rememberPendingSave, townSaveWriter } from "../js/save-version.js";
import { CITY_MILESTONE } from "../js/data.js";
import { JOUF } from "../js/jouf.js";

const workerLoader = `export function resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers") return {
    shortCircuit: true,
    url: "data:text/javascript,export class DurableObject { constructor(ctx) { this.ctx = ctx; } }"
  };
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(workerLoader)}`);
const { default: worker, Board } = await import("../src/worker.js");

test("the opening trailer switches at the actual Riyadh truce deadline", async (t) => {
  const deadline = Date.parse("2026-12-08T06:45:00+03:00");
  const now = t.mock.method(Date, "now", () => deadline - 1);
  const request = () => new Request("https://rafaya.test/api/truce-trailer");
  const before = await worker.fetch(request(), {});
  assert.deepEqual(await before.json(), { variant: "countdown" });
  assert.equal(before.headers.get("cache-control"), "no-store");
  now.mock.mockImplementation(() => deadline);
  const after = await worker.fetch(request(), {});
  assert.deepEqual(await after.json(), { variant: "open" });
});

function worldFixture(t, clockMeta = {}) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  if (Object.keys(clockMeta).length) {
    db.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)");
    const put = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
    for (const [key, value] of Object.entries(clockMeta)) put.run(key, String(value));
  }
  const messages = [];
  const board = new Board({
    storage: {
      sql: { exec(query, ...args) {
        const rows = db.prepare(query).all(...args);
        return { toArray: () => rows };
      }},
      transactionSync(action) {
        db.exec("BEGIN");
        try {
          const result = action();
          db.exec("COMMIT");
          return result;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      },
      getAlarm: async () => null,
      setAlarm: async () => {}
    },
    getWebSockets: () => [{ send: (data) => messages.push(JSON.parse(data)), deserializeAttachment: () => ({}) }]
  }, { WAR_TEST: "1" });

  async function request(path, body) {
    const response = await board.fetch(new Request(`https://example.test/api/world/${path}`, body && {
      method: "POST", body: JSON.stringify(body)
    }));
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    return data;
  }
  return { db, board, messages, request };
}

test("the new citizen support round credits cities based on gross hourly income once", async (t) => {
  const { db, board, request } = worldFixture(t);
  const now = Date.now();
  const pastRound = db.prepare("INSERT INTO citizen_support (day, due, closes, paid_at, round) VALUES (?, ?, ?, ?, ?)");
  ["c1", "c2", "c3", "c4", "c5"].forEach((round, i) => pastRound.run(i + 1, now - 1000, now - 1, now - 1, round));
  const player = db.prepare("INSERT INTO players (name, plot, banned) VALUES (?, ?, ?)");
  const town = db.prepare("INSERT INTO plots (plot, owner, town, money, snapshot, ledger) VALUES (?, ?, ?, ?, ?, ?)");
  const balances = () => db.prepare("SELECT money FROM plots ORDER BY plot").all().map(({ money }) => money);
  const hourly = (shops, tax = 400, farms = 599) => JSON.stringify({ hour: { shops, tax, farms, net: 20 } });
  const add = (plot, balance, ledger, { banned = 0, snapshot = "{}" } = {}) => {
    const owner = `Mayor${plot}`;
    player.run(owner, plot, banned);
    town.run(plot, owner, `City ${plot}`, balance, snapshot, ledger);
  };
  add(1, 20000, hourly(2000)); // 2,999 income despite the large existing balance
  add(2, 500, hourly(2001)); // exactly 3,000
  add(3, 0, hourly(2600)); // above the limit despite low net income
  add(4, 10, JSON.stringify({ hour: null, log: [
    { kind: "hour", operating: { income: 3400 } }, { kind: "hour", operating: { income: 700 } }, { kind: "gift", amount: 9000 }
  ] }));
  add(5, 0, "not a ledger");
  add(6, 0, hourly(0, 0, 0), { banned: 1 });
  add(7, 0, null, { snapshot: "" });
  add(8, 10, hourly(0, 0, 0));
  add(9, 5, null, { snapshot: pack(newGame(19, { site: "world" })) });
  db.prepare("INSERT INTO pushsubs (k, plot) VALUES (?, ?), (?, ?)").run("qualifyingPhone", 1, "otherPhone", 2);

  await request("clock");
  assert.deepEqual(balances(), [26866, 500, 0, 6876, 0, 0, 6866, 6876, 6871]);
  assert.equal(db.prepare("SELECT recipients FROM citizen_support WHERE round = 'c6'").get().recipients, 5);
  const credits = db.prepare("SELECT data FROM war WHERE tbl = 'charge'").all().map(({ data }) => JSON.parse(data));
  assert.equal(credits.length, 5);
  assert.ok(credits.every(({ why, amount }) => why === "citizenSupport" && amount === -6866));
  assert.deepEqual(db.prepare("SELECT k FROM citizen_support_push").all().map(({ k }) => k), ["qualifyingPhone"]);
  assert.equal((await request("news")).items.filter(({ kind, text }) => kind === "citizenSupport" && text.includes("٦٬٨٦٦")).length, 1);

  await request("clock");
  board.payCitizenSupport(now + 3600000);
  assert.deepEqual(balances(), [26866, 500, 0, 6876, 0, 0, 6866, 6876, 6871]);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM citizen_support WHERE round = 'c6'").get().count, 1);
});

test("the owner's panel sends a citizen account round by hourly income and amount, once per tap", async (t) => {
  const { db, board, request } = worldFixture(t);
  await request("clock");
  db.prepare("UPDATE citizen_support SET paid_at = ?, recipients = 0").run(Date.now()); // the rounds in the code were all paid long ago
  const player = db.prepare("INSERT INTO players (name, plot, banned) VALUES (?, ?, ?)");
  const town = db.prepare("INSERT INTO plots (plot, owner, town, money, snapshot, ledger) VALUES (?, ?, ?, ?, ?, ?)");
  const hourly = (shops) => JSON.stringify({ hour: { shops, tax: 0, farms: 0, net: 0 } });
  [[1, 500], [2, 4999], [3, 5000], [4, 90000]].forEach(([plot, income]) => { player.run(`M${plot}`, plot, 0); town.run(plot, `M${plot}`, `T${plot}`, 100, "{}", hourly(income)); });
  const token = "test-owner-citizen";
  db.prepare("INSERT INTO admintokens (token, at) VALUES (?, ?)").run(createHash("sha256").update(token).digest("hex"), Date.now());
  const admin = async (route, body) => (await board.fetch(new Request(`https://example.test/api/admin/${route}`, { method: body ? "POST" : "GET", headers: { "x-admin": token }, body: body && JSON.stringify(body) }))).json();
  assert.deepEqual(await admin("citizencheck", { lim: 5000, amount: 300 }), { n: 2, towns: 4 });
  assert.equal((await admin("citizencheck", { all: true })).n, 4);
  player.run("M5", 5, 0); town.run(5, "M5", "T5", 100, "not a save", "not a ledger"); // its income cannot be read
  assert.equal((await admin("citizencheck", { all: true })).n, 5, "«لكل مدن الجوف» pays a town whose income cannot be read too");
  assert.equal((await admin("citizencheck", { lim: 5000, amount: 300 })).n, 2);
  db.prepare("DELETE FROM plots WHERE plot = 5").run(); db.prepare("DELETE FROM players WHERE name = 'M5'").run();
  const sent = await admin("citizen", { lim: 5000, amount: 300, text: "دعم الشتاء" });
  assert.deepEqual(sent, { ok: true, n: 2 });
  assert.deepEqual(db.prepare("SELECT money FROM plots ORDER BY plot").all().map(({ money }) => money), [400, 400, 100, 100]);
  assert.ok((await admin("citizen", { lim: 5000, amount: 300 })).error, "a second tap within the minute pays nothing");
  assert.deepEqual(db.prepare("SELECT money FROM plots ORDER BY plot").all().map(({ money }) => money), [400, 400, 100, 100]);
  const notes = db.prepare("SELECT data FROM war WHERE tbl = 'note'").all().map(({ data }) => JSON.parse(data)).filter((x) => x.kind === "citizenSupport");
  assert.equal(notes.length, 2); assert.ok(notes.every((x) => x.text.includes("دعم الشتاء")));
  assert.equal((await request("news")).items.filter(({ kind, text }) => kind === "citizenSupport" && text.includes("٣٠٠") && text.includes("٥٬٠٠٠")).length, 1);
  const list = (await admin("citizen")).list.filter((r) => r.n);
  assert.equal(list[0].amount, 300); assert.equal(list[0].lim, 5000);
});

test("market starter begins in the city and stays with the same player across device handoff", async (t) => {
  const { db, request } = worldFixture(t);
  const plot = 17, name = "starterMayor", town = "Starter town";
  const first = await request("join", { name });
  assert.ok((await request("claim", { ...first, plot, town })).ok);
  const snapshot = newGame(5, { name: town, site: "world" });
  snapshot.world = { plot, owner: name };
  assert.ok((await request("sync", { ...first, pop: snapshot.pop, happy: snapshot.happy, era: 0, money: snapshot.money, snapshot: pack(snapshot) })).ok);
  const deadline = () => db.prepare("SELECT food_starter_until AS until FROM players WHERE name = ?").get(name).until;
  await request("war/state", first);
  assert.equal(deadline(), 0);
  const start = Date.now();
  await request("war/state", { ...first, foodStarter: true });
  const expires = deadline();
  assert.ok(expires >= start + 86400000 && expires <= Date.now() + 86400000);
  const { code } = await request("handoff", first);
  const second = await request("handoff/claim", { code });
  const market = () => request("war/trade", { ...second, act: "view", foodStarter: true });
  assert.ok((await market()).food.starterMs > 0);
  assert.equal(deadline(), expires);
  const past = start - 1;
  db.prepare("UPDATE players SET food_starter_until = ? WHERE name = ?").run(past, name);
  assert.equal((await market()).food.starterMs, 0);
  assert.equal(deadline(), past);
});

test("world saves preserve newer progress across device handoffs and retries", async (t) => {
  const { request } = worldFixture(t);
  const plot = 17, name = "auditMayor", town = "Audit town";
  const first = await request("join", { name });
  assert.ok((await request("claim", { ...first, plot, town })).ok);
  const { code } = await request("handoff", first);
  const second = await request("handoff/claim", { code });
  assert.notEqual(first.secret, second.secret);
  const original = newGame(16, { name: town, site: "world" });
  original.world = { plot, owner: name, restartAt: 0 };
  original.money = 1000;
  const sync = (device, s, revision) => request("sync", {
    name, secret: device.secret, pop: 9, happy: 55, era: 0, money: s.money,
    restartAt: s.world.restartAt, warSeq: 0, snapshot: pack(s), ...revision
  });
  const read = async () => (await request(`town/${plot}`, { name, secret: first.secret })).town; // the owner reads his whole save with his key
  const write = (saveVersion, pendingWrites = []) => ({ saveVersion, saveWrite: crypto.randomUUID(), pendingWrites });

  const legacy = await sync(first, original);
  const newerLegacy = await sync(first, original);
  assert.equal((await sync(second, original, write(legacy.saveVersion))).conflict, true);
  const latest = unpack((await read()).snapshot);
  const build = latest.tiles.findIndex(({ b, t }) => !b && t === "sand");
  latest.tiles[build].b = { id: "house", lvl: 0, cond: 100 };
  latest.money = 975;
  const accepted = write(newerLegacy.saveVersion);
  assert.equal((await sync(first, latest, accepted)).saveVersion, accepted.saveWrite);
  assert.equal((await sync(second, original, write(newerLegacy.saveVersion))).conflict, true);
  assert.equal((await sync(second, original)).conflict, true);
  const server = await read();
  assert.equal(server.money, 975);
  assert.equal(unpack(server.snapshot).tiles[build].b.id, "house");

  const pending = write(accepted.saveWrite);
  const next = write(accepted.saveWrite, [pending.saveWrite]);
  assert.ok((await sync(first, latest, pending)).ok);
  latest.money = 1100;
  assert.ok((await sync(first, latest, next)).ok, "the previous save response can be lost");
  assert.ok((await sync(first, original, next)).ok, "retrying an accepted write returns its confirmation");
  assert.equal((await sync(first, original, pending)).conflict, true, "the older request cannot be applied a second time");
  assert.equal((await read()).money, 1100);

  const restarted = await request("restart", first);
  assert.ok(restarted.ok && restarted.saveVersion !== next.saveWrite);
  const obsolete = await sync(second, original, next);
  assert.equal(obsolete.restarted, restarted.restarted);
  assert.equal(obsolete.hasSave, false);
  original.world.restartAt = restarted.restarted;
  assert.equal((await sync(second, original)).conflict, true, "restarting does not let old clients bypass protected saves");
  assert.ok((await sync(first, original, write(restarted.saveVersion))).ok);
  const oldTown = await sync(second, latest, next);
  assert.equal(oldTown.hasSave, true);

  const base = (await read()).saveVersion;
  const sameSession = townSaveWriter();
  const background = sameSession();
  original.money = 1200;
  assert.ok((await sync(first, original, { saveVersion: base, saveWrite: background })).ok);
  let unconfirmed = [background];
  // Several closing/reconnecting attempts receive no answer, but the first attempt was accepted.
  for (let i = 0; i < 20; i++) unconfirmed = rememberPendingSave(unconfirmed, sameSession());
  assert.equal(unconfirmed.length, 1);
  assert.notEqual(unconfirmed[0], background);
  original.money = 1350;
  const resumed = sameSession();
  assert.equal((await sync(first, original, { saveVersion: base, saveWrite: resumed, pendingWrites: unconfirmed })).saveVersion, resumed);
  assert.equal((await sync(first, original, { saveVersion: base, saveWrite: background, pendingWrites: [] })).conflict, true);
  const differentSession = townSaveWriter();
  assert.equal((await sync(second, original, { saveVersion: base, saveWrite: differentSession(), pendingWrites: [differentSession()] })).conflict, true);
  assert.equal((await read()).money, 1350);
});

test("the 80th eligible city credits all current towns once and announces it in chat and news", async (t) => {
  const { db, board, messages, request } = worldFixture(t);
  const { goal, amount, title, thanks, signature } = CITY_MILESTONE;
  const sql = (query, ...args) => db.prepare(query).all(...args);
  const now = Date.now();
  const player = sql.bind(null, "INSERT INTO players (name, secret, plot, banned, created) VALUES (?, ?, ?, ?, ?)");
  const town = sql.bind(null, "INSERT INTO plots (plot, owner, town, money, updated, snapshot) VALUES (?, ?, ?, ?, ?, ?)");
  const secret = "test-city-milestone";
  const secretHash = createHash("sha256").update(secret).digest("hex");
  const save = newGame(31, { name: "City first", site: "world" });
  save.money = 5000;
  save.world = { plot: 1, owner: "Mayor1" };
  for (let plot = 1; plot < goal; plot++) {
    player(`Mayor${plot}`, secretHash, plot, 0, now);
    town(plot, `Mayor${plot}`, `City ${plot}`, 5000, now, plot === 1 ? pack(save) : "");
  }
  player("BannedMayor", secretHash, 100, 1, now);
  town(100, "BannedMayor", "Banned city", 5000, now, "");
  player("FutureMayor", secretHash, null, 0, now);
  player("LaterMayor", secretHash, null, 0, now);
  const charges = () => sql("SELECT data FROM war WHERE tbl = 'charge'").map(({ data }) => JSON.parse(data));
  const claim = { name: "FutureMayor", secret, plot: 80, town: "City new" };
  const hasAnnouncement = (entry) => entry.text.includes(title) && entry.text.includes(thanks) && entry.text.endsWith(`— ${signature}`);
  assert.equal(charges().length, 0);
  assert.equal((await request("chat")).messages.some(hasAnnouncement), false);
  assert.equal((await request("news")).items.some(hasAnnouncement), false);

  db.exec(`CREATE TRIGGER fail_celebration BEFORE INSERT ON chat
    BEGIN SELECT RAISE(ABORT, 'temporary failure writing chat'); END`);
  const failed = await board.fetch(new Request("https://example.test/api/world/claim", {
    method: "POST", body: JSON.stringify(claim)
  }));
  assert.equal(failed.status, 400);
  assert.equal(charges().length, 0);
  assert.equal(sql("SELECT 1 FROM plots WHERE plot = 80").length, 0);
  assert.equal(messages.length, 0);
  db.exec("DROP TRIGGER fail_celebration");

  assert.equal((await request("claim", claim)).ok, true);
  const milestone = charges().filter(({ why }) => why === "cityMilestone"); // (the founder's own welcome gift is a bill of its own)
  assert.equal(milestone.length, goal);
  assert.ok(milestone.every(({ amount: value }) => value === -amount));
  assert.ok(charges().every(({ why }) => why === "cityMilestone" || why === "gift"));
  assert.equal(sql("SELECT money FROM plots WHERE plot = 80")[0].money, amount, "the founding city gets the gift with everyone else");
  assert.equal(sql("SELECT money FROM plots WHERE plot = 100")[0].money, 5000);
  assert.equal((await request("chat")).messages.filter(hasAnnouncement).length, 1);
  assert.equal((await request("news")).items.filter(hasAnnouncement).length, 1);
  assert.deepEqual(messages.map((message) => message.t), ["chat", "news", "war"]);

  const auth = { name: "Mayor1", secret };
  assert.ok((await request("sync", { ...auth, money: 5000, warSeq: 0, snapshot: pack(save) })).ok);
  assert.equal((await request("town/1", auth)).town.money, 5000 + amount, "an earlier saved balance keeps its new credit");
  const state = await request("war/state", { ...auth, seq: 0 });
  assert.equal(state.cityMilestoneSeq, state.charges[0].seq);
  save.money = 5000 + amount;
  save.war = { seq: state.cityMilestoneSeq };
  assert.ok((await request("sync", { ...auth, money: save.money, warSeq: save.war.seq, snapshot: pack(save) })).ok);
  assert.equal((await request("town/1", auth)).town.money, save.money);
  { const seen = (await request("town/1")).town; assert.equal(seen.money, 0, "a visitor never reads the money"); assert.equal(JSON.parse(seen.snapshot).money, 0); }
  const seen = await request("war/state", { ...auth, seq: save.war.seq });
  assert.equal(seen.charges.length, 0);
  assert.equal(seen.cityMilestoneSeq, save.war.seq, "the on-screen announcement is independent of later ledger requests");

  sql("DELETE FROM plots WHERE plot = 80");
  assert.equal((await request("claim", { ...claim, name: "LaterMayor", plot: 81, town: "City later" })).ok, true);
  assert.equal(sql("SELECT money FROM plots WHERE plot = 81")[0].money, 0, "reaching 80 again does not give a second gift");
  assert.equal(charges().filter(({ why }) => why === "cityMilestone").length, goal);
  assert.equal(charges().filter(({ why }) => why === "gift").length, 2, "the two new towns: one welcome each");
  assert.equal((await request("chat")).messages.filter(hasAnnouncement).length, 1);
  assert.equal((await request("news")).items.filter(hasAnnouncement).length, 1);
});

test("maintenance pauses world ages and deadlines but keeps calendar timestamps and push expiry correct", async (t) => {
  const frozenFor = 53 * 3600000, reopenAt = Date.now() - frozenFor - 180000;
  const { board, db, request } = worldFixture(t, {
    frozen_total: frozenFor, calm_reopen_v1: reopenAt + 86400000
  });
  const clock = await request("clock");
  assert.deepEqual(clock.pauses, [[reopenAt, frozenFor]]);
  assert.ok(Math.abs(Date.now() - clock.now - frozenFor) < 2000);
  assert.equal(worldWallTime(reopenAt - 1, clock.pauses), reopenAt - 1);
  assert.equal(worldWallTime(reopenAt + 60000, clock.pauses), reopenAt + frozenFor + 60000);
  assert.equal(worldWallTime(reopenAt + 180000, [...clock.pauses, [reopenAt + 120000, frozenFor + 3600000]]), reopenAt + 180000 + frozenFor + 3600000);
  assert.ok(board.calmAt - clock.now > 23 * 3600000);

  board.news("admin", "Test world bulletin", null, null, false);
  const feed = await request("news");
  const latest = feed.items.find((item) => item.text === "Test world bulletin");
  assert.ok(feed.now - latest.at < 2000, "the bulletin measures the news against world time");

  const token = "test-owner-session";
  db.prepare("INSERT INTO admintokens (token, at) VALUES (?, ?)").run(createHash("sha256").update(token).digest("hex"), clock.now);
  const panel = await board.fetch(new Request("https://example.test/api/admin/stats", { headers: { "x-admin": token } }));
  assert.equal(panel.status, 200);
  assert.deepEqual(JSON.parse(panel.headers.get("x-rafaya-world-pauses")), clock.pauses);
  assert.ok(Math.abs(Number(panel.headers.get("x-rafaya-world-now")) - clock.now) < 2000);

  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  t.mock.method(board, "vapid", async () => ({ key: keys.privateKey, pub: "test-key" }));
  const deliver = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 201 }));
  assert.equal(await board.wake({ endpoint: "https://push.example.test/subscription", k: "test" }, {}, null, "60"), 201);
  const jwt = deliver.mock.calls[0].arguments[1].headers.Authorization.split(/[ .]/)[2];
  const { exp } = JSON.parse(Buffer.from(jwt, "base64url").toString());
  assert.ok(Math.abs(exp - Math.floor(Date.now() / 1000) - 12 * 3600) < 2, "the push token expires in 12 real hours");
});

test("a phone clock pushed ahead does not pay the hours the world has not reached", async (t) => {
  const { request } = worldFixture(t);
  const plot = 23, name = "clockMayor", town = "Clock town";
  const me = await request("join", { name });
  assert.ok((await request("claim", { ...me, plot, town })).ok);
  const s = newGame(16, { name: town, site: "world" });
  s.world = { plot, owner: name, restartAt: 0 };
  const { joufHours } = await import("../js/sim.js");
  const now = Date.now(); // a fresh world: its slow and fast hours both start now
  const hourNow = Math.floor(joufHours(now, { epoch: Date.UTC(2026, 10, 1), slowAt: now, fastAt: now }));
  let version = null;
  const sync = async (money, day) => {
    s.money = money; s.day = day;
    const r = await request("sync", { name, secret: me.secret, pop: 9, happy: 55, era: 1, money, restartAt: 0, warSeq: 0,
      ledger: { log: [], day, start: null, hour: null }, snapshot: pack(s), ...(version ? { saveVersion: version, saveWrite: crypto.randomUUID(), pendingWrites: [] } : {}) });
    if (r.saveVersion) version = r.saveVersion;
    return (await request(`town/${plot}`, { name, secret: me.secret })).town.money;
  };
  assert.equal(await sync(5000, hourNow), 5000, "a normal sync keeps its money");
  assert.equal(await sync(15000, hourNow + 500), 5000, "hours ahead of the world earn nothing");
  assert.equal(await sync(5600, hourNow + 1), 5600, "back on the world's time, it earns again");
});

test("the owner's word from the heart goes to the chat and the bulletin once", async (t) => {
  const { db, board } = worldFixture(t);
  db.prepare("INSERT INTO players (name, secret, created, plot) VALUES ('a', 's', 1, 5)").run();
  db.prepare("DELETE FROM meta WHERE key = 'friends_msg_v1'").run();
  const before = db.prepare("SELECT COUNT(*) n FROM chat").get().n;
  board.friendsMsg("friends_msg_v1");
  board.friendsMsg("friends_msg_v1"); // once only
  const chat = db.prepare("SELECT name, text FROM chat ORDER BY id").all().slice(before);
  assert.equal(chat.length, 5);
  assert.ok(chat.every((r) => r.name === "📢 الإدارة" && r.text.length <= 200));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM wnews WHERE kind = 'admin' AND text LIKE '%كلمة من الإدارة%'").get().n, 1);
});

test("the clock cheaters' accounts are deleted once, and the bulletin names them", async (t) => {
  const { db, board } = worldFixture(t);
  db.prepare("INSERT INTO players (name, secret, created, plot) VALUES (?, 's', 1, 5), (?, 's', 1, 6)").run("Waleed", "honestMayor");
  db.prepare("DELETE FROM meta WHERE key = 'clock_ban_v1'").run();
  board.clockBan();
  board.clockBan(); // once only
  const gone = db.prepare("SELECT name FROM players WHERE purged = 1").all().map((r) => r.name);
  assert.deepEqual(gone, ["Waleed"]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM banned_devices").get().n, 0, "the phone is not banned");
  const lines = db.prepare("SELECT text FROM wnews WHERE kind = 'admin' AND text LIKE '%تم حذف حسابات%'").all();
  assert.equal(lines.length, 1);
  assert.ok(lines[0].text.includes("Waleed") && !lines[0].text.includes("honestMayor"));
});

test("money taken back after the server stopped is given back once", async (t) => {
  const { db, board } = worldFixture(t);
  db.prepare("INSERT INTO plots (plot, owner, town, money, updated) VALUES (7, 'nightMayor', 'Night town', 1000, ?)").run(Date.now());
  const at = Date.UTC(2026, 10, 27, 21, 30);
  db.prepare("INSERT INTO awayfix (plot, owner, town, before, after, cap, taken, at) VALUES (7, 'nightMayor', 'Night town', 0, 0, -1, 88000, ?), (7, 'nightMayor', 'Night town', 0, 0, 80000, 236256, ?)").run(at, at);
  db.prepare("INSERT INTO awayfix (plot, owner, town, before, after, cap, taken, at) VALUES (7, 'nightMayor', 'Night town', 0, 0, 80000, 500, ?)").run(Date.UTC(2026, 10, 27, 12));
  db.prepare("DELETE FROM meta WHERE key = 'refund_outage_v1'").run();
  board.outageRefund();
  board.outageRefund(); // once only
  assert.equal(db.prepare("SELECT money FROM plots WHERE plot = 7").get().money, 1000 + 88000 + 236256, "both fines of the night come back, not the one before");
});

test("the fortress and destructive weapons bought at the first prices are taken off once, every riyal back, with a notice", async (t) => {
  const { db, board } = worldFixture(t);
  const { idx } = await import("../js/sim.js");
  const s = newGame(31, { site: "world", name: "Fort town" }); s.era = 5;
  s.tiles[idx(30, 30)].b = { id: "fortdef", lvl: 1, res: 0, cond: 100 };
  db.prepare("INSERT INTO players (name, secret, created, plot) VALUES ('fortMayor', 's', 1, 31)").run();
  db.prepare("INSERT INTO plots (plot, owner, town, money, updated, snapshot) VALUES (31, 'fortMayor', 'Fort town', 1000, 1, ?)").run(pack(s));
  const a = board.war.acct(31); a.arsenal.quake = 2; board.war.saveAcct(31, a);
  db.prepare("DELETE FROM meta WHERE key = 'heavy_reset_v1'").run();
  board.heavyReset(); board.heavyReset(); // once only
  const { B } = await import("../js/data.js");
  const refund = B.fortdef.cost * 2.5 + 2 * 150000; // what was paid: its price (after the game's price factor) and one upgrade
  assert.equal(board.war.acct(31).arsenal.quake, 0);
  assert.equal(db.prepare("SELECT money FROM plots WHERE plot = 31").get().money, 1000 + refund);
  const notes = board.war.db.list("note", { k1: "31" }).filter((n) => n.kind === "miltrim" && n.reset);
  assert.equal(notes.length, 1);
  assert.deepEqual(notes[0].trim, [{ x: 30, y: 30, id: "fortdef", lvl: 1 }]);
  assert.equal(notes[0].amount, refund);
});

test("rubble given back once: the rows go, cleared spots come back to the phone, clearing fees refunded quietly", async (t) => {
  const { db, board } = worldFixture(t);
  db.prepare("INSERT INTO players (name, secret, created, plot) VALUES ('hurtMayor', 's', 1, 41)").run();
  db.prepare("INSERT INTO plots (plot, owner, town, money, updated, snapshot) VALUES (41, 'hurtMayor', 'الرافعية', 500, 1, '')").run();
  const w = board.war.db, now = Date.now();
  w.put("dmg", "41:5:5", { x: 5, y: 5, bid: "house", wd: 100, flat: true, lvl: 2 }, { k1: "41", at: now });
  w.put("dmg", "41:6:5", { x: 6, y: 5, bid: "factory", wd: 100, flat: true, lvl: 0, clr: { start: now - 2000, end: now - 1000 } }, { k1: "41", at: now });
  w.put("dmg", "41:7:5", { x: 7, y: 5, bid: "mall", wd: 40 }, { k1: "41", at: now });
  const a = board.war.acct(41); board.war.charge(41, a, 900, "شيل ركام مصنع"); board.war.saveAcct(41, a);
  db.prepare("DELETE FROM meta WHERE key = 'rubble_restore_v1'").run();
  board.rubbleRestore("rubble_restore_v1", ["الرافعية"]); board.rubbleRestore("rubble_restore_v1", ["الرافعية"]);
  const left = w.list("dmg", { k1: "41" });
  assert.deepEqual(left.map((r) => r.bid), ["mall"], "only the ordinary damage stays");
  assert.equal(db.prepare("SELECT money FROM plots WHERE plot = 41").get().money, 1400);
  const note = w.list("note", { k1: "41" }).find((n) => n.kind === "rubbleback");
  assert.deepEqual(note.put, [{ x: 6, y: 5, id: "factory", lvl: 0 }]);
  assert.equal(w.list("note", { k1: "41" }).filter((n) => n.kind === "apology").length, 0, "no apology");
});

test("half of the stock refund is taken back once, quietly", async (t) => {
  const { db, board } = worldFixture(t);
  db.prepare("INSERT INTO players (name, secret, created, plot) VALUES ('richMayor', 's', 1, 51)").run();
  db.prepare("INSERT INTO plots (plot, owner, town, money, updated, snapshot) VALUES (51, 'richMayor', 'Rich', 1000000, 1, '')").run();
  const a = board.war.acct(51); board.war.saveAcct(51, a);
  board.war.note(51, "miltrim", "x", { amount: 600000, reset: true, title: "حد المخزون الجديد", trim: [] }, false);
  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('stock_trim_v1', '1')").run();
  db.prepare("DELETE FROM meta WHERE key = 'stock_trim_half_v1'").run();
  board.stockTrimHalf(); board.stockTrimHalf();
  assert.equal(db.prepare("SELECT money FROM plots WHERE plot = 51").get().money, 700000);
  const c = board.war.db.list("charge", { k1: "51" }).find((x) => x.why.startsWith("تصحيح"));
  assert.equal(c.amount, 300000);
});

test("the welcome gift: a new town gets 10,000 once, and never again for the same player", async (t) => {
  const { request } = worldFixture(t);
  const first = await request("join", { name: "welcomeMayor" });
  assert.ok((await request("claim", { ...first, plot: 31, town: "Welcome town" })).ok);
  const st = await request("war/state", { ...first, since: 0, seq: 0 });
  const gifts = st.charges.filter((c) => c.why === "gift");
  assert.equal(gifts.length, 1);
  assert.equal(gifts[0].amount, -10000);
  assert.ok(st.notes.some((n) => n.kind === "gift" && /حيّاك الله/.test(n.title || "")));
});

test("an alliance offer goes through the live server (its name never takes the player's «name»)", async (t) => {
  JOUF.allyOff = false; t.after(() => { JOUF.allyOff = true; }); // alliances are off in the game for now; their path stays tested
  const { request } = worldFixture(t);
  const a = await request("join", { name: "allyA" }), b = await request("join", { name: "allyB" });
  await request("claim", { ...a, plot: 40, town: "Ally A" }); await request("claim", { ...b, plot: 41, town: "Ally B" });
  for (const [id, plot, town] of [[a, 40, "Ally A"], [b, 41, "Ally B"]]) {
    const s = newGame(plot, { name: town, site: "world" }); s.era = 2; s.world = { plot, owner: id.name }; s.money = 900000;
    await request("sync", { ...id, money: s.money, warSeq: 0, snapshot: pack(s) });
  }
  assert.equal((await request("war/ally", { ...a, req: "o1", act: "offer", to: 41, allyName: "عيال الحصان", color: "#3d3d3d", badge: "🐎" })).ok, true);
  assert.equal((await request("war/ally", { ...b, req: "o2", act: "accept", from: 40 })).ok, true);
});

test("the owner's panel: «شيلها» reaches the server (bountycancel) and answers in Arabic, never «not found»", async (t) => {
  const { board, db, request } = worldFixture(t, {});
  const clock = await request("clock");
  const token = "test-owner-session-b";
  db.prepare("INSERT INTO admintokens (token, at) VALUES (?, ?)").run(createHash("sha256").update(token).digest("hex"), clock.now);
  const r = await board.fetch(new Request("https://example.test/api/admin/bountycancel", { method: "POST", headers: { "x-admin": token, "content-type": "application/json" }, body: JSON.stringify({ plot: 5 }) }));
  const j = await r.json();
  console.log("BC", r.status, JSON.stringify(j));
  assert.notEqual(j.error, "not found");
});

test("a developer note can carry a picture; only the owner's panel sees it", async (t) => {
  const { board, db, request } = worldFixture(t, {});
  const clock = await request("clock");
  const id = await request("join", { name: "picMayor" });
  const pic = "data:image/jpeg;base64," + "A".repeat(2000);
  assert.equal((await request("feedback", { ...id, text: "", img: pic })).ok, true);
  assert.ok((await request("feedback", { ...id, text: "x", img: "data:text/html;base64,AAAA" })).error, "only pictures");
  assert.ok((await request("feedback", { ...id, text: "x", img: "data:image/png;base64," + "A".repeat(1000001) })).error, "not too big");
  const token = "test-owner-session-img";
  db.prepare("INSERT INTO admintokens (token, at) VALUES (?, ?)").run(createHash("sha256").update(token).digest("hex"), clock.now);
  const admin = async (path) => (await board.fetch(new Request("https://example.test/api/admin/" + path, { headers: { "x-admin": token } }))).json();
  const { list } = await admin("feedback");
  assert.equal(list.length, 1);
  assert.equal(list[0].img, 1);
  assert.equal((await admin("feedbackimg?id=" + list[0].id)).data, pic);
  const plain = await board.fetch(new Request("https://example.test/api/admin/feedbackimg?id=" + list[0].id));
  assert.equal(plain.status, 401);
});

test("the owner's panel shows hours played (today, 7 days, all) and who is online, to the owner only", async (t) => {
  const { board, db, request } = worldFixture(t, {});
  const clock = await request("clock");
  const id = await request("join", { name: "hoursMayor" });
  db.prepare("UPDATE players SET played = 7200 WHERE name = ?").run(id.name);
  board.playDay(id.name, 1800);
  board.playDay(id.name, 600);
  const token = "test-owner-session-play";
  db.prepare("INSERT INTO admintokens (token, at) VALUES (?, ?)").run(createHash("sha256").update(token).digest("hex"), clock.now);
  const r = await (await board.fetch(new Request("https://example.test/api/admin/playtime?sort=today", { headers: { "x-admin": token } }))).json();
  const me = r.list.find((p) => p.name === id.name);
  assert.equal(me.today, 2400); assert.equal(me.week, 2400); assert.equal(me.total, 7200);
  assert.equal(r.todayPlayers, 1); assert.ok(Array.isArray(r.online));
  assert.equal((await board.fetch(new Request("https://example.test/api/admin/playtime"))).status, 401);
});

test("the owner gives a player who lost their number a new recovery number; the old one stops (6 Dec 2026)", async (t) => {
  const { board, db, request } = worldFixture(t, {});
  const clock = await request("clock");
  const id = await request("join", { name: "lostMayor" });
  const token = "test-owner-session-code";
  db.prepare("INSERT INTO admintokens (token, at) VALUES (?, ?)").run(createHash("sha256").update(token).digest("hex"), clock.now);
  const r = await (await board.fetch(new Request("https://example.test/api/admin/newcode", { method: "POST", headers: { "x-admin": token, "content-type": "application/json" }, body: JSON.stringify({ name: "lostMayor" }) }))).json();
  assert.equal(r.ok, true); assert.ok(r.recovery && r.recovery !== id.recovery);
  assert.ok((await request("recover", { name: "lostMayor", recovery: r.recovery })).secret, "the new number opens the account");
  await assert.rejects(request("recover", { name: "lostMayor", recovery: id.recovery }), "the old one no longer does");
});

test("the owner makes a player a 6-digit entry code («كنت ألعب من سفاري»), good once (6 Dec 2026)", async (t) => {
  const { board, db, request } = worldFixture(t, {});
  const clock = await request("clock");
  await request("join", { name: "safariMayor" });
  const token = "test-owner-session-hand";
  db.prepare("INSERT INTO admintokens (token, at) VALUES (?, ?)").run(createHash("sha256").update(token).digest("hex"), clock.now);
  const r = await (await board.fetch(new Request("https://example.test/api/admin/handoffcode", { method: "POST", headers: { "x-admin": token, "content-type": "application/json" }, body: JSON.stringify({ name: "safariMayor" }) }))).json();
  assert.equal(r.ok, true); assert.match(r.code, /^\d{6}$/);
  const got = await request("handoff/claim", { code: r.code });
  assert.equal(got.name, "safariMayor"); assert.ok(got.secret);
  assert.ok((await request("handoff/claim", { code: r.code })).error, "once only");
});

test("the developer's town is laid out once as his state, crowned, and no other town may attack or rob it", async (t) => {
  const { db, board } = worldFixture(t);
  const { DEV_PLOT } = await import("../js/data.js");
  const { devShielded, DEV_SAFE } = await import("../js/warserver.js");
  const s0 = newGame(7, { name: "الايطريه", site: "world", terrain: "plain" }); s0.world = { plot: DEV_PLOT, owner: "ابراهيم" };
  db.prepare("INSERT INTO players (name, plot, banned) VALUES (?, ?, 0)").run("ابراهيم", DEV_PLOT);
  db.prepare("INSERT INTO plots (plot, owner, town, money, era, snapshot, save_version) VALUES (?, ?, ?, ?, ?, ?, ?)").run(DEV_PLOT, "ابراهيم", "الايطريه", 0, 0, pack(s0), "11111111-1111-1111-1111-111111111111");
  db.prepare("DELETE FROM meta WHERE key = 'devtown_v1'").run();
  board.devTownOnce("devtown_v1");
  const row = db.prepare("SELECT snapshot, pop, era, save_version AS v FROM plots WHERE plot = ?").get(DEV_PLOT);
  const s = unpack(row.snapshot);
  assert.equal(row.era, 5); assert.ok(row.pop > 23000);
  assert.notEqual(row.v, "11111111-1111-1111-1111-111111111111"); assert.match(row.v, /^[a-f0-9-]{36}$/);
  for (const id of ["devmonument", "devfountain", "devgate", "devflag", "palace", "grandmosque"]) assert.ok(s.tiles.some((x) => x.b?.id === id), id);
  const a = board.war.acct(DEV_PLOT);
  assert.equal(a.dinar, 1000000); assert.ok(a.state);
  board.devTownOnce("devtown_v1"); // once only
  assert.equal(db.prepare("SELECT save_version AS v FROM plots WHERE plot = ?").get(DEV_PLOT).v, row.v);
  const other = { plot: 5, name: "x" };
  assert.ok(devShielded("rel", { other: DEV_PLOT, act: "war" }, other));
  assert.ok(devShielded("salvo", { to: DEV_PLOT, targets: [{ x: 1, y: 1 }] }, other));
  assert.ok(devShielded("port", { kind: "raid", to: String(DEV_PLOT) }, other));
  assert.ok(devShielded("bounty", { to: DEV_PLOT }, other));
  assert.ok(!devShielded("rel", { other: 5 }, { plot: DEV_PLOT }), "he can still act himself");
  assert.ok(!devShielded("trade", { from: DEV_PLOT }, other), "the market stays open");
  assert.equal(board.war.handle("rel", { req: "r1", other: DEV_PLOT, act: "war" }, other).error, DEV_SAFE);
});

test("«📱 نفس الجوال»: the owner sees accounts sharing one phone, never the phone's number; others see nothing (11 Dec 2026)", async (t) => {
  const { board, db, request } = worldFixture(t, {});
  const clock = await request("clock");
  db.prepare("INSERT INTO players (name, secret, created, plot, device) VALUES ('twinA','s',1,NULL,'dev1'), ('twinB','s',2,NULL,'dev1'), ('alone','s',3,NULL,'dev2'), ('gone','s',4,NULL,'dev3'), ('gone2','s',5,NULL,'dev3')").run();
  db.prepare("UPDATE players SET purged = 1 WHERE name = 'gone2'").run();
  const token = "test-owner-session-dev";
  db.prepare("INSERT INTO admintokens (token, at) VALUES (?, ?)").run(createHash("sha256").update(token).digest("hex"), clock.now);
  const r = await (await board.fetch(new Request("https://example.test/api/admin/samedevice", { headers: { "x-admin": token } }))).json();
  assert.equal(r.groups.length, 1);
  assert.deepEqual(r.groups[0].map((p) => p.name).sort(), ["twinA", "twinB"]);
  assert.ok(!JSON.stringify(r).includes("dev1"));
  assert.equal((await board.fetch(new Request("https://example.test/api/admin/samedevice"))).status, 401);
});

test("the mistaken war 75/985 is cancelled once, quietly; the 15% dinar rule is announced once in the bulletin and the chat", async (t) => {
  const { board, db } = worldFixture(t);
  db.prepare("INSERT INTO players (name, secret, created, plot) VALUES ('a', 's', 1, 5)").run();
  const rule = () => db.prepare("SELECT COUNT(*) n FROM wnews WHERE kind = 'admin' AND text LIKE '%فوق ١٥٪%'").get().n;
  db.prepare("DELETE FROM meta WHERE key LIKE 'dinar15_v1%'").run();
  db.prepare("DELETE FROM wnews WHERE text LIKE '%فوق ١٥٪%'").run();
  db.prepare("DELETE FROM chat WHERE text LIKE '%فوق ١٥٪%'").run();
  board.dinarRuleOnce("dinar15_v1"); board.dinarRuleOnce("dinar15_v1");
  assert.equal(rule(), 1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM chat WHERE text LIKE '%فوق ١٥٪%'").get().n, 1);
  assert.ok(board.war.db.get("jmeta", "dinar15")?.at > 0);
  assert.doesNotThrow(() => board.cancelWarOnce("cancel_test_v1", 75, 985)); // no war there: nothing happens, no news
  assert.equal(db.prepare("SELECT COUNT(*) n FROM wnews WHERE text LIKE '%إلغاء%'").get().n, 0);
});

test("the two bulletin lines of the cancelled war go, once, and nothing else", async (t) => {
  const { board, db } = worldFixture(t);
  const ins = db.prepare("INSERT INTO wnews (kind, plot, text, at) VALUES (?, ?, ?, ?)");
  ins.run("war", 985, "⚔️ «وينترفيل» أعلنت الحرب على «حاره ابو النار»", 1796763276588);
  ins.run("war", 985, "🛡️ «حاره ابو النار» صامدة قدام مدينتين أعلنوا عليها الحرب", 1796763276588);
  ins.run("war", 985, "⚔️ «وينترفيل» أعلنت الحرب على «حاره ابو النار»", 1796763276588 + 5 * 3600000);
  ins.run("war", 7, "⚔️ «أ» أعلنت الحرب على «ب»", 1796763276588);
  db.prepare("DELETE FROM meta WHERE key = 'drop_t'").run();
  board.dropNewsOnce("drop_t", 985, ["⚔️ «وينترفيل» أعلنت الحرب على «حاره ابو النار»", "🛡️ «حاره ابو النار» صامدة قدام مدينتين"], 1796763276588);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM wnews WHERE at BETWEEN 1796763276588 - 3600000 AND 1796763276588 + 3600000 AND plot = 985").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM wnews WHERE plot IN (7, 985) AND (text LIKE '%«ب»%' OR at > 1796763276588 + 3600000)").get().n, 2);
});

test("«🕵️ حروب مشكوك فيها» is the owner's only", async (t) => {
  const { board, db, request } = worldFixture(t, {});
  const clock = await request("clock");
  const token = "test-owner-session-sus";
  db.prepare("INSERT INTO admintokens (token, at) VALUES (?, ?)").run(createHash("sha256").update(token).digest("hex"), clock.now);
  const r = await (await board.fetch(new Request("https://example.test/api/admin/suspectwars", { headers: { "x-admin": token } }))).json();
  assert.ok(Array.isArray(r.list));
  assert.equal((await board.fetch(new Request("https://example.test/api/admin/suspectwars"))).status, 401);
});

test("the war watch is announced once in the bulletin", async (t) => {
  const { board, db } = worldFixture(t);
  db.prepare("INSERT INTO players (name, secret, created, plot) VALUES ('a', 's', 1, 5)").run();
  db.prepare("DELETE FROM meta WHERE key = 'war_watch_t'").run();
  board.newsOnce("war_watch_t", "🕵️ تجربة مراقبة"); board.newsOnce("war_watch_t", "🕵️ تجربة مراقبة");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM wnews WHERE kind = 'admin' AND text = '🕵️ تجربة مراقبة'").get().n, 1);
});

test("a knockout made by a restart is marked once, and its bulletin line says the town started again", async (t) => {
  const { board, db } = worldFixture(t);
  db.prepare("INSERT INTO plots (plot, owner, town, money, snapshot, ledger) VALUES (?, ?, ?, ?, ?, ?)").run(717, "x", "وادي نايف", 0, "", "[]");
  db.prepare("INSERT INTO plots (plot, owner, town, money, snapshot, ledger) VALUES (?, ?, ?, ?, ?, ?)").run(1251, "y", "الشقيق", 0, "", "[]");
  const at = 1797000000000;
  board.war.db.put("rel", "717:1251", { a: 717, b: 1251, state: "hostile", warStart: at - 3600000, warEnd: at, judged: at - 3600000, ko: { by: 717, warStart: at - 3600000, at, until: at + 3600000 } }, { k1: "717", k2: "1251", at });
  db.prepare("INSERT INTO wnews (kind, plot, text, at) VALUES (?, ?, ?, ?)").run("victory", 717, "💥🏆 ضربة قاضية! «الشقيق» دمّرت «وادي نايف» عن بكرة أبيها: ضرر «وادي نايف» وصل ١٠٠٪، وانتهت الحرب بنصر «الشقيق»", at);
  db.prepare("DELETE FROM meta WHERE key = 'rko_t'").run();
  board.restartKoOnce("rko_t", 717, 1251); board.restartKoOnce("rko_t", 717, 1251);
  assert.equal(board.war.db.get("rel", "717:1251").ko.restart, true);
  const line = db.prepare("SELECT text FROM wnews WHERE plot = 717").get().text;
  assert.match(line, /بدأت من جديد/); assert.doesNotMatch(line, /١٠٠٪/);
});

test("the away cap leaves alone a game that stayed open in front since its last save (the editor sends nothing until ✓)", () => {
  const now = Date.now(), sock = (a) => ({ deserializeAttachment: () => a });
  const front = (list, plot, t) => Board.prototype.inFrontSince.call({ ctx: { getWebSockets: () => list.map(sock) } }, plot, t);
  const lastSave = now - 20 * 60000;
  assert.equal(front([{ plot: 7, seen: now - 10000, since: lastSave - 5000 }], 7, lastSave), true, "in front all along");
  assert.equal(front([{ plot: 7, seen: now - 10000, since: now - 60000 }], 7, lastSave), false, "just came back");
  assert.equal(front([{ plot: 7, seen: now - 120000, since: lastSave - 5000 }], 7, lastSave), false, "not in front now");
  assert.equal(front([{ plot: 8, seen: now - 10000, since: lastSave - 5000 }], 7, lastSave), false, "another town");
  assert.equal(front([], 7, lastSave), false);
});

test("the owner's phone can ask only which save the server holds (on entry), never another player's", async (t) => {
  const { request } = worldFixture(t);
  const plot = 19, name = "versionMayor";
  const me = await request("join", { name });
  assert.ok((await request("claim", { ...me, plot, town: "Version town" })).ok);
  const s = newGame(16, { name: "Version town", site: "world" });
  s.world = { plot, owner: name, restartAt: 0 };
  const write = crypto.randomUUID();
  await request("sync", { name, secret: me.secret, pop: 9, happy: 55, era: 0, money: 0, restartAt: 0, warSeq: 0, snapshot: pack(s), saveVersion: "", saveWrite: write, pendingWrites: [] });
  const { town } = await request(`town/${plot}`, { name, secret: me.secret, only: "version" });
  assert.equal(town.saveVersion, (await request(`town/${plot}`, { name, secret: me.secret })).town.saveVersion);
  assert.equal(town.owner, name);
  assert.equal(town.snapshot, undefined);
  assert.equal(town.money, undefined);
});
