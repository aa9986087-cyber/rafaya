import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { register } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const loader = `export function resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers") return {
    shortCircuit: true,
    url: "data:text/javascript,export class DurableObject { constructor(ctx) { this.ctx = ctx; } }"
  };
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(loader)}`);
const { Board } = await import("../src/worker.js");

test("the owner's panel: player file, counts, trend, action log, truce, maintenance and scheduled notices", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const sql = (query, ...args) => db.prepare(query).all(...args);
  const sent = [];
  const board = new Board({
    storage: { sql: { exec(query, ...args) { const rows = sql(query, ...args); return { toArray: () => rows }; } } },
    getWebSockets: () => [{ send: (m) => sent.push(JSON.parse(m)), deserializeAttachment: () => ({}) }]
  }, {});
  const hash = (v) => createHash("sha256").update(v).digest("hex");
  const now = Date.now(), tok = "local-test-owner";
  sql("INSERT INTO admintokens (token, at) VALUES (?, ?)", hash(tok), now);
  sql("INSERT INTO players (name, plot, created, banned, device) VALUES (?, ?, ?, 0, ?)", "Mayor", 20, now, "dev1");
  sql("INSERT INTO players (name, plot, created, banned, device) VALUES (?, ?, ?, 0, ?)", "Twin", 21, now, "dev1");
  sql("INSERT INTO plots (plot, owner, town, pop, era, money, updated) VALUES (?, ?, ?, ?, ?, ?, ?)", 20, "Mayor", "Town A", 37, 0, 1234, now);
  sql("INSERT INTO reports (plot, by, reason, at) VALUES (?, ?, ?, ?)", 20, "Reporter", "bad words", now);
  sql("INSERT INTO chat (name, plot, town, text, at) VALUES (?, ?, ?, ?, ?)", "Mayor", 20, "Town A", "hello", now);
  const ask = async (route, body) => {
    const res = await board.fetch(new Request(`https://x.test/api/admin/${route}`, { method: body ? "POST" : "GET", headers: { "x-admin": tok }, body: body && JSON.stringify(body) }));
    return res.json();
  };

  const file = await ask("profile?name=Mayor");
  assert.equal(file.player.town, "Town A");
  assert.equal(file.reports[0].reason, "bad words");
  assert.equal(file.chat[0].text, "hello");
  assert.deepEqual(file.same.map((x) => x.name), ["Twin"]);

  // «🌑 الشبح»: the owner sees who sent it and on whom
  const gop = (i) => JSON.stringify({ id: `g7-${i}`, salvo: "g7", plane: "b52", anon: true, from: 21, to: 20, fromTown: "؟", realTown: "Twin Town", toTown: "Town A", launchAt: now, arriveAt: now, status: "done", load: { b52b: 1 }, result: { hits: [{ w: "b52b" }], area: [[1, 1, 100, 1], [2, 2, 40]], flat: 1 } });
  for (const i of [0, 1]) sql("INSERT INTO war (tbl, id, k1, k2, at, data) VALUES ('op', ?, '21', '20', ?, ?)", `g7-${i}`, now, gop(i));
  sql("INSERT INTO war (tbl, id, k1, k2, at, data) VALUES ('acct', '21', '21', '', ?, ?)", now, JSON.stringify({ plot: 21, air: { planes: { b52: 1 }, ready: { b52: now + 3600000 } } }));
  sql("INSERT INTO war (tbl, id, k1, k2, at, data) VALUES ('acct', '20', '20', '', ?, ?)", now, JSON.stringify({ plot: 20, air: { planes: { b52: 0, f15: 1 }, ready: {} } }));
  const gh = await ask("ghosts");
  assert.deepEqual(gh.owners.map((o) => [o.plot, o.n]), [[21, 1]]);
  assert.ok(gh.owners[0].last > 0 && gh.owners[0].ready > now);
  assert.equal(gh.list.length, 1);
  assert.equal(gh.list[0].fromTown, "Twin Town");
  assert.equal(gh.list[0].toTown, "Town A");
  assert.equal(gh.list[0].toOwner, "Mayor");
  assert.equal(gh.list[0].flat, 2);
  assert.equal(gh.list[0].bombs, 2);

  const waiting = await ask("pending");
  assert.equal(waiting.reports, 1);
  assert.equal((await ask("trend")).days.length, 30);

  assert.ok((await ask("rename", { plot: 20, town: "Town B" })).ok !== false);
  const log = await ask("adminlog");
  assert.equal(log.list[0].act, "rename");
  assert.equal(log.list[0].target, "Town B");
  assert.match(log.list[0].detail, /Town B/);

  const calm = await ask("calm", { hours: 5 });
  assert.ok(calm.calmUntil > 0);
  assert.ok((await ask("control")).calmUntil > 0);
  await ask("calm", { hours: 0 });
  assert.equal((await ask("control")).calmUntil, 0);

  await ask("maint", { on: true });
  assert.ok(sent.some((m) => m.t === "maint"));
  const m = await board.fetch(new Request("https://x.test/api/maint")).then((r) => r.json());
  assert.equal(m.on, true);
  await ask("maint", { on: false });

  assert.ok((await ask("sched", { text: "soon", at: Date.now() + 3600000 })).ok);
  assert.ok((await ask("sched", { text: "past", at: Date.now() - 3600000 })).error);
  sql("UPDATE sched SET at = ?", Date.now() - 1000);
  board.schedAt = 0;
  await ask("control");
  assert.equal((await ask("control")).sched[0].done, 1);
  assert.ok(sql("SELECT 1 FROM chat WHERE text = 'soon'").length);

  assert.equal((await ask("health")).needKey, true);
  assert.deepEqual((await ask("wars?q=Town")).list, []);
  assert.ok(Array.isArray((await ask("wars")).list));
  assert.deepEqual((await ask("waraudit?q=Town")).list, []);
  // the helper's key reads everything the panel shows, and changes nothing
  sql("INSERT OR REPLACE INTO meta (key, value) VALUES ('helper_token', ?)", hash("helper-key"));
  const helper = (route, body) => board.fetch(new Request(`https://x.test/api/admin/${route}`, { method: body ? "POST" : "GET", headers: { authorization: "Bearer helper-key" }, body: body && JSON.stringify(body) })).then(async (r) => ({ status: r.status, data: await r.json() }));
  for (const route of ["wars", "ghosts", "waraudit?q=Town", "profile?name=Mayor", "pending", "trend", "adminlog", "control", "suspectwars", "jouf"]) assert.equal((await helper(route)).status, 200, route);
  assert.equal((await helper("maint", { on: true })).status, 403);
  assert.equal((await helper("reports?clear=1")).status, 403);
  assert.equal((await ask("control")).maint, false);
});

test("«🔒 قفل اللعبة»: the owner locks the game on one player (by name and phone), for hours or until opened", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const sql = (query, ...args) => db.prepare(query).all(...args);
  const sent = [];
  const board = new Board({
    storage: { sql: { exec(query, ...args) { const rows = sql(query, ...args); return { toArray: () => rows }; } }, transactionSync: (f) => f() },
    getWebSockets: () => [{ send: (m) => sent.push(JSON.parse(m)), deserializeAttachment: () => ({ name: "Mayor" }) }]
  }, { WAR_TEST: "1" });
  const hash = (v) => createHash("sha256").update(v).digest("hex");
  const now = Date.now(), tok = "local-test-owner", phone = "0123456789abcdef0123";
  sql("INSERT INTO admintokens (token, at) VALUES (?, ?)", hash(tok), now);
  sql("INSERT INTO players (name, plot, created, banned, device) VALUES (?, ?, ?, 0, ?)", "Mayor", 20, now, hash("d:" + phone));
  sql("INSERT INTO plots (plot, owner, town, pop, era, money, updated) VALUES (?, ?, ?, ?, ?, ?, ?)", 20, "Mayor", "Town A", 37, 0, 1234, now);
  const ask = async (route, body) => (await board.fetch(new Request(`https://x.test/api/admin/${route}`, { method: body ? "POST" : "GET", headers: { "x-admin": tok }, body: body && JSON.stringify(body) }))).json();
  const check = async (body) => { const res = await board.fetch(new Request("https://x.test/api/world/lockcheck", { method: "POST", body: JSON.stringify(body) })); return { status: res.status, body: await res.json() }; };

  assert.deepEqual((await check({ name: "Mayor", device: phone })).body, { ok: true });
  const r = await ask("lock", { name: "Mayor", on: true, hours: 2, msg: "راجع الإدارة" });
  assert.ok(r.until > now + 7100000 && r.until < now + 7300000);
  assert.deepEqual(sent.at(-1), { t: "locked", lock: { until: r.until, msg: "راجع الإدارة" } }, "his open game is told at once");
  for (const body of [{ name: "Mayor" }, { device: phone }, { name: "Other", device: phone }]) {
    const got = await check(body);
    assert.equal(got.status, 403); assert.equal(got.body.error, "locked"); assert.equal(got.body.lock.msg, "راجع الإدارة");
  }
  assert.ok((await ask("profile?name=Mayor")).player.locked > now, "the player's file shows the lock");
  assert.equal(sql("SELECT plot FROM plots WHERE owner = 'Mayor'").length, 1, "his town is kept");

  await ask("lock", { name: "Mayor", on: true, hours: 0 });
  assert.equal((await check({ name: "Mayor" })).body.lock.until, 0, "0 hours: until the owner opens it");
  await ask("lock", { name: "Mayor", on: false });
  assert.deepEqual(sent.at(-1), { t: "unlocked" });
  assert.deepEqual((await check({ name: "Mayor", device: phone })).body, { ok: true });

  sql("UPDATE players SET locked_until = ? WHERE name = 'Mayor'", now - 1000);
  assert.deepEqual((await check({ name: "Mayor" })).body, { ok: true }, "a lock whose time is up opens by itself");
});

test("200 players: 3 dinars and 1,000,000 riyals to every town, once, with the share button", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const sql = (query, ...args) => db.prepare(query).all(...args);
  const board = new Board({
    storage: { sql: { exec(query, ...args) { const rows = sql(query, ...args); return { toArray: () => rows }; } }, transactionSync: (f) => f() },
    getWebSockets: () => []
  }, {});
  const now = Date.now();
  const add = (i) => { sql("INSERT INTO players (name, plot, created, banned) VALUES (?, ?, ?, 0)", `P${i}`, i, now); sql("INSERT INTO plots (plot, owner, town, pop, era, money, updated) VALUES (?, ?, ?, 1, 0, 0, ?)", i, `P${i}`, `T${i}`, now); };
  for (let i = 1; i <= 199; i++) add(i);
  board.thanks200("thanks_200_test");
  assert.equal(board.war.acct(1).dinar || 0, 0, "nothing under 200");
  add(200);
  board.thanks200("thanks_200_test");
  board.thanks200("thanks_200_test"); // once only
  for (const plot of [1, 200]) {
    const a = board.war.acct(plot);
    assert.equal(a.dinar, 3);
    const charges = sql("SELECT data FROM war WHERE tbl = 'charge' AND k1 = ?", String(plot)).map((r) => JSON.parse(r.data));
    assert.deepEqual(charges.map((c) => [c.amount, c.why]), [[-1000000, "gift"]]);
    const notes = sql("SELECT data FROM war WHERE tbl = 'note' AND k1 = ?", String(plot)).map((r) => JSON.parse(r.data)).filter((n) => n.kind === "dinargift");
    assert.equal(notes.length, 1); assert.equal(notes[0].share, true); assert.equal(notes[0].amount, 1000000); assert.equal(notes[0].n, 3);
  }
  assert.equal(sql("SELECT COUNT(*) n FROM chat WHERE text LIKE '%٢٠٠ لاعب%'")[0].n, 1);
});

test("the cup's countdown opens to everyone once the world passes 200 towns, once, with a box for each town", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const sql = (query, ...args) => db.prepare(query).all(...args);
  const board = new Board({
    storage: { sql: { exec(query, ...args) { const rows = sql(query, ...args); return { toArray: () => rows }; } }, transactionSync: (f) => f() },
    getWebSockets: () => []
  }, {});
  const now = Date.now();
  const add = (i) => { sql("INSERT INTO players (name, plot, created, banned) VALUES (?, ?, ?, 0)", `P${i}`, i, now); sql("INSERT INTO plots (plot, owner, town, pop, era, money, updated) VALUES (?, ?, ?, 1, 0, 0, ?)", i, `P${i}`, `T${i}`, now); };
  for (let i = 1; i <= 199; i++) add(i);
  board.cupLaunch("cup_launch_test");
  assert.equal(board.cupAccess().mode, "dev", "under 200 nothing changes");
  add(200);
  board.cupLaunch("cup_launch_test");
  board.cupLaunch("cup_launch_test"); // once only
  assert.equal(board.cupAccess().mode, "all");
  for (const plot of [1, 200]) {
    const notes = sql("SELECT data FROM war WHERE tbl = 'note' AND k1 = ?", String(plot)).map((r) => JSON.parse(r.data)).filter((n) => n.kind === "cuphype");
    assert.equal(notes.length, 1); assert.ok(notes[0].ally > 0 && notes[0].draw > notes[0].ally); assert.match(notes[0].title, /العد التنازلي/);
  }
  assert.equal(sql("SELECT COUNT(*) n FROM chat WHERE text LIKE '%العد التنازلي%'")[0].n, 1);
  sql("UPDATE meta SET value = ? WHERE key = 'cup_access'", JSON.stringify({ mode: "dev", names: [] }));
  board.cupLaunch("cup_launch_test");
  assert.equal(board.cupAccess().mode, "dev", "the owner can close it again; the launch never reopens it");
});
