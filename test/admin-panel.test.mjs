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

  // «⚓ البارجة والغواصة»: who has a battleship or a submarine
  sql("INSERT INTO war (tbl, id, k1, k2, at, data) VALUES ('acct', '22', '22', '', ?, ?)", now, JSON.stringify({ plot: 22, port: { navy: { base: { state: "done" }, bs: { state: "done", up: 2, ready: 0 }, sub: { state: "yard", end: now + 3600000, up: 0 } } } }));
  sql("INSERT INTO war (tbl, id, k1, k2, at, data) VALUES ('acct', '23', '23', '', ?, ?)", now, JSON.stringify({ plot: 23, port: { navy: { base: { state: "done" } } } }));
  const nvy = await ask("navy");
  assert.deepEqual(nvy.list.map((o) => [o.plot, o.bs?.state, o.sub?.state, o.bs?.up]), [[22, "done", "yard", 2]]);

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
  for (const route of ["wars", "ghosts", "navy", "waraudit?q=Town", "profile?name=Mayor", "pending", "trend", "adminlog", "control", "suspectwars", "jouf"]) assert.equal((await helper(route)).status, 200, route);
  assert.equal((await helper("maint", { on: true })).status, 403);
  assert.equal((await helper("reports?clear=1")).status, 403);
  assert.equal((await ask("control")).maint, false);
});
