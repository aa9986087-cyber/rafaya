// الرافعية online: the game's files (static assets) plus the API of the world of al-Jouf.
// Everything is kept in one Durable Object with SQLite storage.
// (The old solo «مدن الربع» API — /api/publish, /api/board, /api/town — was removed on 2026-11-23
// at the owner's request; its "towns" table is left in place, unused.)
//
// The world of al-Jouf (one shared map; every player has a name and one plot with their town):
//   GET  /api/world/clock                       → { epoch, now, gen, slowAt }   (the world's shared time: 50 s an hour, but 75 s between slowAt and fastAt)
//   POST /api/world/join     { name }           → { name, secret, recovery }
//   POST /api/world/recover  { name, recovery } → { name, secret }
//   GET  /api/world/map                         → { plots: [...] }  (every claimed plot, no snapshots)
//   POST /api/world/claim    { name, secret, plot, town, terrain } → { ok }
//   POST /api/world/move     { name, secret, plot } → { ok, plot, from } | { error }  (the whole town to empty land, once only)
//   POST /api/world/newname  { name, secret, newName } → { ok, name } | { error }  (the player's own name, once only)
//   POST /api/world/rename   { name, secret, town } → { ok, town } | { error }  (once per town; names are unique in al-Jouf)
//   POST /api/world/sync     { name, secret, pop, happy, money, era, snapshot } → { ok }
//   GET  /api/world/town/PLOT                   → { town, comments }
//   POST /api/world/town/PLOT/comment { name, secret, text } → { ok }
//   POST /api/world/report   { name, secret, plot, reason } → { ok }
//   POST /api/world/handoff { name, secret } → { code } · POST handoff/claim { code } → { name, secret, plot }  (move to the home-screen app)
//   GET  /api/world/push/key · POST push/sub { name, secret, endpoint, keys } · POST push/unsub { endpoint } · GET push/inbox?k=
//        notifications on the phone (encrypted Web Push with VAPID; inbox supports older installations)
//   GET  /api/world/live  (WebSocket)            → hints pushed the moment something changes: chat, war, news, town
//   GET  /api/world/chat?after=ID               → { messages: [...] }  (the public chat, newest 50 or those after ID)
//   POST /api/world/chat     { name, secret, text } → { ok, message }  (one message every 6 s, 200 characters)
//   POST /api/world/feedback { name, secret, text, img? (a small data: picture) } → { ok } (private to /api/admin/feedback)
//   POST /api/world/war/ACTION { name, secret, ... }   → «صراع الجوف», decided here (see js/warserver.js):
//        state · buy · rel · launch · op · repair · settings · enemy
import { DurableObject } from "cloudflare:workers";
import { WarServer, sqlWarDb } from "../js/warserver.js";
import { fastWar, milTrimPlan, milValue, relNow, snapBuildings, stockTrimPlan, visitorSnapshot, WEAPONS } from "../js/war.js";
import { B, CITY_MILESTONE, ERAS, WORLD, WELCOME, worldPlace, townNameKey, MAP_SIZE, DEV_PLOT } from "../js/data.js";
import { devTown } from "../js/devtown.js";
import { AWAY_CAP, analyze, dayOf, joufHours, joufDayStart, worldVirtualTime, pack, unpack } from "../js/sim.js";
import { VERSION, REQUIRED } from "../js/version.js";
import { pendingSaveMatches } from "../js/save-version.js";
import { LAYOUTS, undoSteps } from "../js/layouts.js";
import { encryptPush, pushKeys } from "./web-push.js";
import { createModeration, nameRuleKey } from "./moderation.js";
import { REVIEW_ROUTES, verifyReview } from "./review-access.js";
import { googleSub } from "./google.js";
import { createCore as createCupCore, setModeration as setCupModeration } from "./cup/core.mjs";
import { ALLY_COIN } from "../js/cup-war.js";
const POP_MARKS = [100, 500, 1000, 2500, 5000, 10000, 20000];
// the cup's alliance actions held until alliances open (cupDates), and a date as the players read it (Saudi time)
const CUP_ALLY_ACTIONS = new Set(["teamCreate", "teamInvite", "teamJoin", "teamAccept", "teamRequest", "teamRegister"]);
const cupDay = (at) => new Date(at).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

const MAX_SNAPSHOT = 900_000; // characters of the packed town (the 100 × 100 map: about twice the 72 × 72)
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const clean = (v, max) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const int = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
// The world's clock started here; every town's hour is counted from it (50 seconds an hour).
const WORLD_EPOCH = Date.UTC(2026, 10, 1);
/** The players found pushing their phone's clock ahead for money (27 Nov 2026), banned once by clockBan. */
const CLOCK_CHEATS = ["المندوب1", "هجرة الشيخ موسى", "مندوب", "ابو نخله", "المندوب", "محمد خالد الشمري", "هجره الشيخ زياد", "Waleed", "Waleed1"];
const CITIZEN_AMOUNT = 100, CITIZEN_LIMIT = 1000, CITIZEN_DAYS = 3;
const CITIZEN_TITLE = "حساب المواطن";
const CITIZEN_NOTE = "تم صرف ١٠٠ ريال دعم حساب المواطن في ميزانية مدينتك داخل لعبة الرافعية.";
// The second round (the owner, 2026-11-25): 250 riyals a game week (7 days of al-Jouf) for three weeks, to towns under 1,000; it may be taken back later.
const CITIZEN2_AMOUNT = 250, CITIZEN2_WEEKS = 3;
const CITIZEN2_NOTE = () => "💰 مبروك نزلك حساب مواطن بقيمة ٢٥٠ ريال، ويمكن نسترده بعدين 🏃🏻";
// the third round (the owner, 26 Nov 2026): once, 744 riyals for every town under 1,500
const CITIZEN3_AMOUNT = 744, CITIZEN3_LIMIT = 1500;
const CITIZEN3_NOTE = "💰 مبروك نزلك حساب مواطن بقيمة ٧٤٤ ريال 🏃🏻";
// the fourth round (the owner, 27 Nov 2026): once, 7,664 riyals for every town in al-Jouf
const CITIZEN4_AMOUNT = 7664, CITIZEN4_LIMIT = 1e15;
const CITIZEN4_NOTE = "💰 مبروك نزلك حساب مواطن بقيمة ٧٬٦٦٤ ريال 🏃🏻";
// the fifth round (تعديل أوضاع): 2,500 once to every town whose balance is under 3,000
const CITIZEN5_AMOUNT = 2500, CITIZEN5_LIMIT = 3000;
const CITIZEN5_NOTE = "💰 مبروك نزلك حساب مواطن بقيمة ٢٬٥٠٠ ريال تعديل أوضاع 🏃🏻";
const CITIZEN6_AMOUNT = 6866, CITIZEN6_LIMIT = 3000;
const CITIZEN6_NOTE = "💰 نزل لك ٦٬٨٦٦ ريال من حساب المواطن في ميزانية مدينتك.";
const CITIZEN6_NEWS = "💰 نزل حساب المواطن ٦٬٨٦٦ ريال للمدن اللي دخلها بالساعة أقل من ٣٬٠٠٠ ريال.";
// The rounds the owner sends from the panel (8 Dec 2026, «💰 حساب المواطن»): the towns whose income an hour is under
// what he sets (CITIZEN_ALL: every town) get the amount he sets.
const CITIZEN_ALL = 1e15;
const arNum = (v) => Math.round(v).toLocaleString("ar-SA");
const citizenPanelNote = (amount) => `💰 مبروك نزلك حساب مواطن بقيمة ${arNum(amount)} ريال 🏃🏻`;
const citizenPanelNews = (amount, lim) => lim >= CITIZEN_ALL ? `💰 نزل حساب المواطن ${arNum(amount)} ريال لكل مدن الجوف 🏃🏻` : `💰 نزل حساب المواطن ${arNum(amount)} ريال للمدن اللي دخلها بالساعة أقل من ${arNum(lim)} ريال 🏃🏻`;
// Maintenance switch for the world of al-Jouf: while false, every /api/world/* call answers 503
// { error: "maintenance" } and nothing in the world tables is read or changed. Towns stay saved;
// the solo game keeps working. Set back to true to reopen.
// «الصيانة المجمّدة» (the owner, 1 Dec 2026): while FREEZE is true the world is closed AND its time stands still.
// Every time the server reads (the world clock, wars, shields, truces, repairs, dinars, timers) is a virtual time
// that does not run while frozen: on reopening (FREEZE back to false) everyone carries on from where they were.
// «هدنة عامة» (the owner, 6 Dec 2026): from now no town may start a war (declare, ask a tribute, threaten, turn hostile,
// or a state's war); the wars already running go on to their end. It stays on until the owner
// says «فك الهدنة»: then set it to false.
const TRUCE_ALL = true;
// The owner, 7 Dec 2026: the truce ends by itself 7 hours from then (3:45 UTC = 6:45 in Saudi Arabia, 8 Dec), with a countdown in every town.
const TRUCE_END = Date.UTC(2026, 11, 8, 3, 45);
// TRUCE_END is real time; the game's clock (vnow) runs behind it by the time the world was frozen, so the end is
// compared with the real clock and told to the game on the game's clock.
const truceOn = (now = Date.now()) => TRUCE_ALL && now < TRUCE_END;
const truceEndV = () => (truceOn() ? vnow() + (TRUCE_END - Date.now()) : 0);
const FREEZE = false; // reopened 3 Dec 2026 (the owner: «افتح اللعبة وارسل لهم اشعارات»); frozen for maintenance from 1 Dec
const FROZEN = { at: 0, total: 0, pauses: [] }; // at: when the freeze began (0: running); total: all the frozen time so far
const vnow = () => (FROZEN.at || Date.now()) - FROZEN.total;
const WORLD_OPEN = true; // reopened 2026-11-23 with «صراع الجوف» (owner: «ارفعه ثم تفتح عالم الجوف»)
const trailerVariant = (now) => WORLD_OPEN && !FREEZE ? (truceOn(now) ? "countdown" : "open") : null;
// The world's generation. Raising it wipes the whole world once (every town, player name, world
// comment and report) and tells every phone to forget its old world town. The solo game is never touched.
//   gen 2 (2026-11-23): the owner wiped the world so everyone starts again.
const WORLD_GEN = 2;
// the owner's reasons for asking a player to change a name (the panel picks them; the player reads the text)
const NAMEFIX_REASONS = {
  person: "ممنوع تكتب اسم شخص حقيقي غير اسمك",
  tribe: "ممنوع تكتب اسم أو رمز عائلة أو فخذ أو قبيلة",
  bad: "الاسم فيه كلام ما يصلح",
  fake: "الاسم يوهم إنه من الإدارة أو المطور"
};
// the owner's word to the players (5 Dec 2026): the game is for fun, what happens in it stays in it
const FRIENDS_CHAT = [
  "🤍 كلمة من القلب يا شباب الجوف: الرافعية لعبة، وانسوت عشان نضحك ونستانس ونسولف مع بعض.",
  "الحروب والمكافآت والمطلوبين والاستسلام كلها حماس داخل اللعبة. اللي يهزمك اليوم ممكن يصير حليفك بكرة.",
  "بس اللي برا اللعبة أغلى من أي مدينة ووسام: أخوك وولد عمك وخويك وجارك. ما يصير صاروخ وهمي يخرب علاقة حقيقية.",
  "اللي يصير بالجوف يبقى بالجوف. الخسارة مو إهانة، وإذا زعلت من أحد طلّعها بالميدان مو برا.",
  "اللعبة بتستمر وفيها أشياء حلوة جاية، وودنا نكمل كلنا مع بعض. الله يحفظكم ويديم المحبة بينكم 🤍",
];
/** The date in Riyadh (YYYY-MM-DD) of a moment. */
const riyadhDay = (ms) => new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
const FEED_IMG_MAX = 1000000; // a note's picture, already made small on the phone (about 700 KB at most)
const DEV_NAME = "🛠️ المطور"; // how the owner's messages show in the world's chat
const WAR_OPEN_AT = Date.UTC(2026, 10, 27, 23, 0, 0); // ساعة الصفر: Saturday 28 November 2026, 02:00 in Saudi Arabia
// Before the war: every town gets one more move (owner, 2026-11-26). A town that moved before this moment may
// move once more; one that moves after it has used it.
const MOVE_ROUND_AT = Date.UTC(2026, 10, 26, 8, 5, 0);
const CHAT_MUTE_MS = 10 * 60 * 1000;
const NAME_RE = /^[\u0600-\u06FFA-Za-z0-9_ ]{3,16}$/;
// The owner's control panel (/admin.html): the owner's code is checked against this hash (the code itself is
// never in the repository). A login makes a token for that phone; tokens are kept hashed.
const ADMIN_CODE_HASH = "54906eee335cadf9ae395da8a17a35b2cd6c6695fded1d995d7174970a08218b";
const BAD = ["كلب", "حمار", "زق", "خرا", "سكس", "شرموط", "قحب", "fuck", "shit", "sex"];
const badText = (t) => BAD.some((w) => t.toLowerCase().includes(w));
async function hash(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const makeSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS towns (code TEXT PRIMARY KEY, secret TEXT, name TEXT, mayor TEXT, pop INTEGER, happy INTEGER, money INTEGER, era INTEGER, updated INTEGER, snapshot TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, author TEXT, text TEXT, at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players (name TEXT PRIMARY KEY, secret TEXT, recovery TEXT, created INTEGER, plot INTEGER)`);
    try { this.sql.exec("ALTER TABLE players ADD COLUMN chat_warned INTEGER NOT NULL DEFAULT 0"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE players ADD COLUMN chat_muted_until INTEGER NOT NULL DEFAULT 0"); } catch { /* already there */ }
    this.sql.exec(`CREATE TABLE IF NOT EXISTS plots (plot INTEGER PRIMARY KEY, owner TEXT, town TEXT, terrain TEXT, pop INTEGER, happy INTEGER, money INTEGER, era INTEGER, updated INTEGER, snapshot TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, plot INTEGER, by TEXT, reason TEXT, at INTEGER)`);
    // the public chat of the world (newest 500 kept); it never says who is online, only who wrote what
    this.sql.exec(`CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, plot INTEGER, town TEXT, text TEXT, at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, town TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS feedback_sender ON feedback (name, at DESC)");
    // a picture with the note (the owner, 5 Dec 2026): the player shows the developer the mistake or the change they want
    this.sql.exec(`CREATE TABLE IF NOT EXISTS feedimg (fid INTEGER PRIMARY KEY, data TEXT NOT NULL)`);
    // a page cut off on a player's phone (the owner, 8 Dec 2026): what the game was doing at that moment (js/crumbs.js)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS clientlog (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, town TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL)`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS clientlog_sender ON clientlog (name, at DESC)");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`);
    { // the freeze: begun once when FREEZE is set, and its length added to the total when it is lifted
      const get = (k) => Number(this.sql.exec("SELECT value FROM meta WHERE key = ?", k).toArray()[0]?.value || 0);
      const set = (k, v) => this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", k, String(v));
      let at = get("frozen_at"), total = get("frozen_total");
      let pauses = [];
      try { pauses = JSON.parse(this.sql.exec("SELECT value FROM meta WHERE key = 'world_pauses'").toArray()[0]?.value || "[]"); } catch { /* old world */ }
      // The first reopening saved the virtual start of the 24-hour truce in the same startup.
      const firstReopen = get("calm_reopen_v1");
      if (!pauses.length && total && firstReopen) pauses.push([firstReopen - 86400000, total]);
      if (FREEZE && !at) { at = Date.now(); set("frozen_at", at); }
      if (!FREEZE && at) {
        const resumedAt = Date.now();
        const boundary = at - total;
        total += resumedAt - at;
        pauses.push([boundary, total]);
        this.txn(() => {
          set("frozen_total", total);
          this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('world_pauses', ?)", JSON.stringify(pauses));
          this.sql.exec("DELETE FROM meta WHERE key = 'frozen_at'");
        });
        at = 0;
      }
      FROZEN.at = at; FROZEN.total = total; FROZEN.pauses = pauses;
    }
    const configuredModeration = this.sql.exec("SELECT value FROM meta WHERE key = 'private_moderation'").toArray()[0]?.value;
    this.moderationConfig = configuredModeration ? JSON.parse(configuredModeration) : {};
    this.moderation = createModeration(this.moderationConfig);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS citizen_support (day INTEGER PRIMARY KEY, due INTEGER NOT NULL, closes INTEGER NOT NULL, paid_at INTEGER, recipients INTEGER)`);
    try { this.sql.exec("ALTER TABLE citizen_support ADD COLUMN amount INTEGER"); } catch { /* already there */ } // empty: the first round's 100
    try { this.sql.exec("ALTER TABLE citizen_support ADD COLUMN note TEXT"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE citizen_support ADD COLUMN round TEXT"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE citizen_support ADD COLUMN lim INTEGER"); } catch { /* already there */ } // empty: under 1,000
    this.sql.exec(`CREATE TABLE IF NOT EXISTS citizen_support_push (day INTEGER, plot INTEGER, k TEXT, next_at INTEGER NOT NULL, attempts INTEGER DEFAULT 0, PRIMARY KEY (day, k))`);
    try { this.sql.exec("ALTER TABLE plots ADD COLUMN renamed INTEGER DEFAULT 0"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE plots ADD COLUMN pending TEXT"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE plots ADD COLUMN ledger TEXT"); } catch { /* already there */ } // the town's money moves, as its phone keeps them (the owner's statement)
    try { this.sql.exec("ALTER TABLE players ADD COLUMN banned INTEGER DEFAULT 0"); } catch { /* already there */ }
    // «🔒 قفل اللعبة» (the owner, 18 Dec 2026): the whole game locked on one player (his town kept), for hours or until opened
    try { this.sql.exec("ALTER TABLE players ADD COLUMN locked_until INTEGER DEFAULT 0"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE players ADD COLUMN lock_msg TEXT"); } catch { /* already there */ }
    this.sql.exec("CREATE TABLE IF NOT EXISTS locked_devices (device TEXT PRIMARY KEY, name TEXT, until INTEGER, msg TEXT)");
    try { this.sql.exec("ALTER TABLE players ADD COLUMN welcomed INTEGER NOT NULL DEFAULT 0"); } catch { /* already there */ } // the welcome gift, once per player
    try { this.sql.exec("ALTER TABLE players ADD COLUMN food_starter_until INTEGER NOT NULL DEFAULT 0"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE players ADD COLUMN renamed INTEGER DEFAULT 0"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE players ADD COLUMN device TEXT"); } catch { /* already there */ } // the phone's own random number, hashed: a ban keeps the phone out (no name, no number)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS banned_devices (device TEXT PRIMARY KEY, name TEXT, at INTEGER)`); // the player changed their own name (once only) // stopped by the owner
    try { this.sql.exec("ALTER TABLE players ADD COLUMN played INTEGER NOT NULL DEFAULT 0"); } catch { /* already there */ }
    // time played by day (Riyadh's date), for the owner's panel only (the owner, 5 Dec 2026: «ساعات لعب الأشخاص»)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS playday (name TEXT NOT NULL, day TEXT NOT NULL, secs INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (name, day))`);
    try { this.sql.exec("ALTER TABLE players ADD COLUMN google TEXT"); } catch { /* already there */ } // the linked Google account's number, hashed (never the e-mail)
    try { this.sql.exec("ALTER TABLE plots ADD COLUMN restarted INTEGER DEFAULT 0"); } catch { /* already there */ } // the last fresh start (one a day)
    try { this.sql.exec("ALTER TABLE plots ADD COLUMN save_version TEXT NOT NULL DEFAULT ''"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE players ADD COLUMN ban_reason TEXT"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE players ADD COLUMN purged INTEGER NOT NULL DEFAULT 0"); } catch { /* already there */ }
    this.sql.exec(`CREATE TABLE IF NOT EXISTS admintokens (token TEXT PRIMARY KEY, at INTEGER)`);
    // the owner asks a player to change a name that breaks the rules: player name and/or town (what: "name", "town", "both");
    // not done within a real day, the town is taken off al-Jouf (the request stays until the player changes)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS namefix (name TEXT PRIMARY KEY, what TEXT, reasons TEXT, note TEXT, at INTEGER, due INTEGER, removed INTEGER DEFAULT 0)`);
    this.adminFails = []; // the citizens' unanswered requests (for reminders)
    try { this.sql.exec("ALTER TABLE plots ADD COLUMN reminded INTEGER DEFAULT 0"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE plots ADD COLUMN moved INTEGER DEFAULT 0"); } catch { /* already there */ } // when the town moved to other land (once only)
    // notifications on the phone (Web Push): who asked for them, and what is waiting to be shown
    // moving an account to another app on the same phone (the iPhone's home-screen app keeps its own storage):
    // a 6-digit code made in the old one gives the new one its own key; both keys work
    // the iPhone's home-screen app keeps its own storage: Safari leaves a copy of the game's saves here (gzip,
    // base64) under a random token; the app takes it once on its first launch. Kept 7 days at most.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS moves (token TEXT PRIMARY KEY, data TEXT, at INTEGER)`);
    // backups: a town (gzip, base64) under a short code like K7PM-2QXA to type on any phone; kept 60 days
    this.sql.exec(`CREATE TABLE IF NOT EXISTS backups (code TEXT PRIMARY KEY, data TEXT, at INTEGER)`);
    this.backupFails = [];
    try { this.sql.exec("ALTER TABLE moves ADD COLUMN code TEXT"); } catch { /* already there */ } // 6 digits to type in the app (24 h)
    for (const table of ["moves", "backups"]) {
      try { this.sql.exec(`ALTER TABLE ${table} ADD COLUMN owner TEXT`); } catch { /* already there */ }
    }
    this.moveFails = [];
    this.sql.exec(`CREATE TABLE IF NOT EXISTS handoff (code TEXT PRIMARY KEY, name TEXT, at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS keys (name TEXT, secret TEXT, at INTEGER)`);
    this.handoffFails = [];
    this.sql.exec(`CREATE TABLE IF NOT EXISTS pushsubs (k TEXT PRIMARY KEY, plot INTEGER, endpoint TEXT, created INTEGER, p256dh TEXT, auth TEXT)`);
    try { this.sql.exec("ALTER TABLE pushsubs ADD COLUMN p256dh TEXT"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE pushsubs ADD COLUMN auth TEXT"); } catch { /* already there */ }
    try { this.sql.exec("ALTER TABLE pushsubs ADD COLUMN last_status INTEGER"); } catch { /* already there */ } // the provider's last answer (the owner's panel)
    try { this.sql.exec("ALTER TABLE pushsubs ADD COLUMN last_at INTEGER"); } catch { /* already there */ }
    this.sql.exec("DROP TABLE IF EXISTS pushack"); // the closed-game test is gone
    this.sql.exec(`CREATE TABLE IF NOT EXISTS pushq (id INTEGER PRIMARY KEY AUTOINCREMENT, k TEXT, title TEXT, body TEXT, tag TEXT, at INTEGER)`);
    this.outbox = [];
    // the world's bulletin: new towns, towns growing up, wars, truces, peace and strikes (newest 300 kept)
    // money a town gained while away beyond the cap, taken back (a record, so the owner can see who and how much)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS awayfix (id INTEGER PRIMARY KEY AUTOINCREMENT, plot INTEGER, owner TEXT, town TEXT, before INTEGER, after INTEGER, cap INTEGER, taken INTEGER, at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS wnews (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, plot INTEGER, n INTEGER, text TEXT, at INTEGER)`);
    try { // the bulletin says it once: the Google sign-in is here
      if (!this.sql.exec("SELECT 1 FROM meta WHERE key = 'news_google'").toArray().length) {
        this.news("admin", "🔐 جديد: اربط حسابك بقوقل من «الإعدادات» ← «حسابك وقوقل»، ولو ضاع جوالك أو غيرته ترجع لمدينتك بضغطة من أي جوال: «عالم الجوف» ← «الدخول بحساب قوقل».", null, null, false);
        this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('news_google', ?)", String(vnow()));
      }
    } catch { /* said next time */ }
    // the owner asked (2026-11-25): no town's removal is announced, and the old lines come off the bulletin
    this.sql.exec("DELETE FROM wnews WHERE kind = 'removed'");
    this.sql.exec("DELETE FROM wnews WHERE text LIKE '%نياچ%' OR text LIKE '%نياج%' OR text LIKE '%الخروق%'"); // a foul town name the owner removed
    const warDb = sqlWarDb(this.sql); // creates the war table (new, nothing old is touched)
    const gen = Number(this.sql.exec("SELECT value FROM meta WHERE key = 'world_gen'").toArray()[0]?.value || 1);
    if (gen < WORLD_GEN) {
      this.sql.exec("DELETE FROM plots");
      this.sql.exec("DELETE FROM players");
      this.sql.exec("DELETE FROM reports");
      this.sql.exec("DELETE FROM comments WHERE code GLOB 'w[0-9]*'"); // world towns' comments are "w<plot>"; GLOB is case-sensitive, so the old 6-letter codes stay
      this.sql.exec("DELETE FROM war");
      this.sql.exec("DELETE FROM chat");
      this.sql.exec("DELETE FROM wnews");
      this.sql.exec("DELETE FROM pushsubs"); this.sql.exec("DELETE FROM pushq"); this.sql.exec("DELETE FROM handoff"); this.sql.exec("DELETE FROM keys");
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('world_gen', ?)", String(WORLD_GEN));
    }
    const foodHour = (now) => {
      const timings = Object.fromEntries(this.sql.exec("SELECT key, value FROM meta WHERE key IN ('slow_at','fast_at')").toArray().map(r => [r.key, Number(r.value)]));
      return joufHours(now, { epoch: WORLD_EPOCH, slowAt: timings.slow_at || now, fastAt: timings.fast_at || now });
    };
    this.war = new WarServer(warDb, {
      town: (plot) => this.sql.exec("SELECT plot, owner, town, era, pop, updated, snapshot FROM plots WHERE plot = ?", plot).toArray()[0] || null,
      townLite: (plot) => this.sql.exec("SELECT plot, owner, town, era, pop, updated FROM plots WHERE plot = ?", plot).toArray()[0] || null, // names and stages, without the save
      portTowns: () => { const hid = this.hiddenPlots(); return this.sql.exec("SELECT plot FROM plots WHERE era >= 3 AND owner IS NOT NULL ORDER BY updated DESC LIMIT 200").toArray().map((r) => r.plot).filter((p) => !hid.has(p)); }, // the towns old enough for a port (the war keeps who has built one)
      foodHour,
      foodWallNow: Date.now,
      foodWallHour: (at) => foodHour(worldVirtualTime(at, FROZEN.pauses, FROZEN.at)),
      foodStarterUntil: (name, until) => {
        const prior = this.sql.exec("SELECT food_starter_until AS until FROM players WHERE name = ?", name).toArray()[0];
        if (!prior || prior.until || !until) return prior?.until || 0;
        this.sql.exec("UPDATE players SET food_starter_until = ? WHERE name = ? AND food_starter_until = 0", until, name);
        return until;
      },
      news: (kind, text, plot) => this.news(kind, text, plot),
      badText: (t) => badText(t) || this.moderation.blockedChat(t), // the talk between two mayors goes through the chat's own filter
      openAt: () => this.warOpenAt(), // ساعة الصفر: no war, tribute or strike before it
      calmUntil: () => this.calmAt || 0, // a truce for everyone (after a maintenance): no new war and no strike until then
      truceAll: () => truceOn(), // «هدنة عامة» until TRUCE_END: no new war, the running ones end as they stand
      truceEnd: () => truceEndV(),
      ping: (plot) => this.live({ t: "war" }, plot), // a war note for this town: its game asks for the state now
      feed: (plots) => this.feedHint(plots), // the war log changed: every open game hears it at once
      ghost: (g) => this.live({ t: "ghost", g }), // «B-52» took off: every open game is warned and sees it roam the map
      ghostHit: (h) => this.live({ t: "ghostHit", h }), // «B-52» landed: every open game can watch the strike
      // «دوري أبطال الجوف» (src/cup): who may strike whom in a live match, the matches to look after, a match strike landed
      cupGate: (from, to) => this.cupCore().cupGate(from, to),
      cupMatches: () => this.cupCore().realMatches(),
      cupScored: (id) => { // only the struck matches are scored again (a salvo's strikes together, once)
        if (this.cupDirty) { this.cupDirty.add(id); return; }
        this.cupDirty = new Set([id]);
        queueMicrotask(() => { const only = this.cupDirty; this.cupDirty = null; if (!only?.size) return; try { this.cupSweep(only); } catch (e) { console.warn("cup", e); } });
      },
      notify: (plot, kind, text) => this.push(plot, "⚔️ صراع الجوف", text, `war-${kind}`), // and on the phone, if the game isn't open
      player: (name) => this.sql.exec("SELECT name, plot, created FROM players WHERE name = ?", name).toArray()[0] || null
    }, { now: vnow, ...(env?.WAR_TEST === "1" ? { cfg: fastWar(30) } : {}) }); // the war's time is the virtual one too // WAR_TEST: local testing only (wrangler dev --var WAR_TEST:1), never set on the live site
    this.refundDebtFix();
    this.warMoveNotice();
    this.shieldNoticeFix();
    this.milTrim();
    this.heavyReset();
    if (!this.sql.exec("SELECT 1 FROM meta WHERE key = 'old_wars_v1'").toArray().length) { this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('old_wars_v1', ?)", String(vnow())); try { this.war.extendOldWars(); } catch { /* the war never stops the world */ } }
    if (!this.sql.exec("SELECT 1 FROM meta WHERE key = 'old_wars_v2'").toArray().length) { this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('old_wars_v2', ?)", String(vnow())); try { this.war.reopenOldWars(); } catch { /* the war never stops the world */ } }
    this.stockTrim();
    this.stockTrimHalf();
    this.rubbleRestore("rubble_restore_v1", ["الرافعية", "حي القدس"]);
    this.migrateMap("map100_v1"); // 29 Nov 2026: every town onto the 100 × 100 map, in its middle, with its war
    this.fixEarlyGrown("map100_fix_v1"); // the towns whose new game sent the 100 × 100 town before the server moved: their war too
    this.thanksGift("thanks_100_v1"); // the owner, 29 Nov 2026: 10,000 riyals to every town, for passing 100 players
    this.thanksDinar("thanks_150_v1"); // the owner, 10 Dec 2026: 2 dinars to every town, for passing 150 players
    this.thanks200("thanks_200_v1"); // the owner, 19 Dec 2026: 3 dinars and 1,000,000 riyals to every town, for passing 200 players
    this.cupLaunch("cup_launch_v1"); // the owner, 19 Dec 2026: «ارفع كل شي وعلمهم بالنشره وقدامهم ان بدا عداد البطوله وحمسهم له»
    this.layoutOnce("abunar_def_v1"); // the owner, 10 Dec 2026: حاره ابو النار's defence plan
    this.layoutOnce("abunar_def_v2"); // the owner, 10 Dec 2026: the whole town's defence design (to undo, back to his own: "abunar_def_v2_undo")
    this.welcomeCatchUp("welcome_v1"); // the owner, 29 Nov 2026: a welcome for every new town, and now for those who came after the gift
    this.renameAgain("rename_again_v1", "ابو سعود", "الطويل"); // the owner, 28 Nov 2026: أبو سعود (الطويل) may rename once more, quietly
    this.pushAllOnce("reopen_push_v1", "🎮 رجعت الرافعية!", "اللعبة رجعت تشتغل، ومعها تحديثات جديدة: أسلحة مدمّرة، ومنظومة الحصن، ومباني عسكرية أكثر. ادخل وشوف وش الجديد 🔥");
    this.clockBan();
    this.clockChat();
    this.friendsMsg("friends_msg_v1"); // the owner, 5 Dec 2026: a word from the heart, the game stays in the game
    this.dinarRuleOnce("dinar15_v1"); // the owner, 11 Dec 2026: a war's dinars only above 15% harm, for the wars declared from now on
    this.cancelWarOnce("cancel_war_75_985_v1", 75, 985); // the owner, 11 Dec 2026: «وينترفيل» on «حاره ابو النار» was a mistake: taken back quietly
    this.restartKoOnce("restart_ko_717_1251_v1", 717, 1251); // «وادي نايف» started again mid-war (13 Dec 2026): its card and line said «100%»
    this.restartKoOnce("restart_ko_1099_294_v1", 1099, 294, ["الطربيون", "الصالحية"]); // «الطربيون» started again 10 minutes into the war (14 Dec 2026)
    this.dropNewsOnce("cancel_war_75_985_news_v3", 985, ["⚔️ «وينترفيل» أعلنت الحرب على «حاره ابو النار»", "🛡️ «حاره ابو النار» صامدة قدام مدينتين"], 1796763276588); // its two lines in the bulletin, by their own time
    this.newsOnce("war_watch_v1", "🕵️ تنبيه من الإدارة: من الحين فيه نظام يراقب كل حروب الجوف ٢٤ ساعة. أي حرب وهمية أو اتفاق بين مدن عشان تحمي بعضها أو تتلاعب بالحروب ينكشف، والإدارة بتعاقب المتلاعبين. العبوا بنزاهة"); // the owner, 11 Dec 2026
    this.devTownOnce("devtown_v1"); // the owner, 9 Dec 2026: «الايطريه» becomes the developer's grand state, once
    this.calmStart("calm_reopen_v1");
    this.adminInit();
    if (truceOn()) this.chatOnce("truce_all_v1", "🕊️ هدنة عامة: من الحين ما فيه إعلان حرب ولا جزية ولا تهديد على أحد. الحروب المفتوحة تكمل لين تخلص، وبعدها الجوف كلها بهدنة لين نعلن نهايتها."); // the owner, 3 Dec 2026: after the maintenance, a day of truce for everyone
    if (truceOn()) this.chatOnce("truce_timer_v1", "🕊️ الهدنة العامة تنتهي بعد ٧ ساعات: الساعة ٦:٤٥ الفجر بتوقيت السعودية. بعدها تنفتح الحرب، بالقوانين الجديدة: حربين بالكثير، و«الصامد»، وجائزة النصر ٣ دنانير. تشوف العداد بمدينتك.");
    if (!FREEZE) this.pushAllOnce("reopen_push_v2", "🎮 رجعت الرافعية!", "خلصت الصيانة واللعبة رجعت ✨ شكل جديد فخم، دولاب للقوائم، ومركز القيادة يتصلح على طول. ومعها هدنة عامة ٢٤ ساعة 🕊️ ادخل وشوف الجديد");
    // «التحالفات موقوفة» (the owner, 6 Dec 2026): every alliance ends once, its towns told, and the world told in the chat
    if (!FREEZE) { try { this.war.allySweep?.(true); } catch { /* the next settle ends them */ } this.chatOnce("ally_off_v1", "🤝 إيقاف التحالفات: قررنا نوقف التحالفات باللعبة بالوقت الحالي، لأنها غيّرت موازين القوى بين المدن، وكثر بسببها الكلام والمشاكل. ما فيه تحالف جديد من الحين، والتحالفات اللي ما عندها حرب انتهت. واللي حلفاؤه بحرب الحين تبقى له مميزات تحالفه لين تخلص حروبه، وبعدها ينتهي تحالفه. وإذا رجّعناها بنعلن لكم 🤍"); }
    this.outageRefund();
    this.awayRefundOnce("refund_hazm_edit_v1", 1171, 7311126, "🙏 نعتذر منك: وانت تعدّل مدينتك وتشيل مبانيها، رجعت لك قيمتها، بس السيرفر حسبها غلط «كسب وانت برا» وخصم منك ٧٬٣١١٬١٢٦ ريال. الخطأ من عندنا وانصلح، ورجّعنا لك حقك كامل. السموحة منك."); // the owner, 14 Dec 2026: «صلح الخطا وعوضه»
    // the server was down a while (nothing synced): the towns that were playing just before kept running
    // on their phones, and must not be taken for away (or ahead) when they sync again
    const last = Number(this.sql.exec("SELECT MAX(updated) m FROM plots").toArray()[0]?.m || 0);
    this.gap = last && vnow() - last > 15 * 60000 ? { from: last - 30 * 60000, until: vnow() + 3 * 3600000 } : null;
    this.removeOnce("remove_v2", ["شيخ الخيمه"], "تلاعب باللعبة للحصول على فلوس بغير حق");
  }
  /** Once per key: the owner asked these accounts deleted (account and town; the phone is not banned). */
  removeOnce(key, names, reason) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests)
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    for (const name of names) {
      if (!this.sql.exec("SELECT 1 FROM players WHERE name = ?", name).toArray().length) continue;
      const removed = this.txn(() => this.purgePlayer(name, reason));
      try { for (const ws of this.ctx.getWebSockets?.() || []) if (ws.deserializeAttachment?.()?.name === name) { ws.send('{"t":"banned","purged":true}'); ws.close(1008, "Account removed"); } } catch { /* not connected */ }
      try { if (removed.chatIds.length) this.live({ t: "chatdel", ids: removed.chatIds }); for (const plot of removed.plots) this.live({ t: "town", plot, removed: true }); } catch { /* nobody listening */ }
    }
  }
  /** Once: the same announcement in the world's chat, from «المطور» (the owner asked, 27 Nov 2026). */
  /**
   * «هدنة عامة» (the owner, 3 Dec 2026): when the world opens again after the maintenance, 24 hours in which no town
   * may declare a war, ask a tribute, threaten or strike. Wars already running keep their clock and end as they stand
   * (their winner and spoils by what happened before). Begun once, the first time the world runs unfrozen with this
   * key unset; while frozen it waits. The chat is told.
   */
  /** Once per key: a note from «المطور» in the world's chat. */
  /** Once per key: «الدنانير فوق ١٥٪» starts now (the wars declared from this moment), told in the bulletin and the chat. */
  /** Once: the bulletin says a watch is on the wars (the owner, 11 Dec 2026: how it works stays unsaid). */
  newsOnce(key, text) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests)
    this.news("admin", text, null, null, false);
  }
  dinarRuleOnce(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    const now = vnow();
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(now));
    try { if (!this.war.db.get("jmeta", "dinar15")) this.war.db.put("jmeta", "dinar15", { at: now }, { at: now }); } catch { /* the rule then holds for every war */ }
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests)
    const text = "📢 قرار جديد: دنانير النصر بالحرب ما تنحسب إلا إذا كان ضرر المدينة الخسرانة فوق ١٥٪. أقل من كذا: النصر والجايزة لك، بس بدون دنانير. القرار على الحروب الجديدة من الحين";
    this.news("admin", text, null, null, false);
    this.chatOnce(key + "_chat", text);
  }
  /** Once per key: a war the owner takes back (declared by mistake): peace as if never declared, and its lines out of the bulletin; nothing new announced. */
  /** A knockout made by a restart before 13 Dec 2026 said «100%»: mark it a restart and say so in its bulletin line (once). */
  restartKoOnce(key, loser, winner, names = []) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    try {
      const id = `${Math.min(loser, winner)}:${Math.max(loser, winner)}`, r = this.war.db.get("rel", id);
      if (!r?.ko || r.ko.by !== loser || r.ko.warStart !== r.warStart) return;
      r.ko.restart = true;
      this.war.db.put("rel", id, r, { k1: String(Math.min(loser, winner)), k2: String(Math.max(loser, winner)), at: vnow() });
      this.war.scoreCache?.clear?.();
      const town = (p) => this.sql.exec("SELECT town FROM plots WHERE plot = ?", p).toArray()[0]?.town || "";
      const ln = town(loser) || names[0] || "", wn = town(winner) || names[1] || ""; // a town that started again may have no plot row yet
      if (!ln || !wn) return;
      const old = `💥🏆 ضربة قاضية! «${wn}» دمّرت «${ln}»`, args = [r.ko.at - 3600000, r.ko.at + 3600000, old];
      const n = this.sql.exec("SELECT COUNT(*) n FROM wnews WHERE at BETWEEN ? AND ? AND instr(text, ?) = 1", ...args).toArray()[0].n;
      this.sql.exec("UPDATE wnews SET text = ? WHERE at BETWEEN ? AND ? AND instr(text, ?) = 1", `🔄🏆 «${ln}» بدأت من جديد وهي داخل الحرب مع «${wn}»: تنحسب ضربة قاضية، وانتهت الحرب بنصر «${wn}»`, ...args);
      if (n) this.live({ t: "news" });
    } catch { /* never stops the start */ }
  }
  dropNewsOnce(key, plot, texts, at) { // texts: how each line starts (no LIKE: Cloudflare refuses a long LIKE pattern, 11 Dec 2026)
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    try {
      let gone = 0;
      for (const t of texts) {
        const args = [plot, at - 3600000, at + 3600000, t];
        gone += this.sql.exec("SELECT COUNT(*) n FROM wnews WHERE kind = 'war' AND plot = ? AND at BETWEEN ? AND ? AND instr(text, ?) = 1", ...args).toArray()[0].n;
        this.sql.exec("DELETE FROM wnews WHERE kind = 'war' AND plot = ? AND at BETWEEN ? AND ? AND instr(text, ?) = 1", ...args);
      }
      if (gone) this.live({ t: "news" });
    } catch { /* never stops the start */ }
  }
  cancelWarOnce(key, a, b) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    try {
      const r = this.war.db.get("rel", `${Math.min(a, b)}:${Math.max(a, b)}`), since = (r?.warStart || 0) - this.war.cfg.T.warning - 60000;
      if (!this.war.cancelWar(a, b)) return;
      const town = (p) => this.sql.exec("SELECT town FROM plots WHERE plot = ?", p).toArray()[0]?.town || "";
      for (const [x, y] of [[a, b], [b, a]]) {
        const tx = town(x), ty = town(y);
        if (!tx || !ty) continue;
        this.sql.exec("DELETE FROM wnews WHERE kind = 'war' AND at >= ? AND (text = ? OR instr(text, ?) = 1)", since, `⚔️ «${tx}» أعلنت الحرب على «${ty}»`, `🛡️ «${ty}» صامدة قدام مدينتين`);
      }
      this.live({ t: "news" });
    } catch { /* never stops the start */ }
  }
  chatOnce(key, text) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    const now = vnow(); this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(now));
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests)
    this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, ?, ?, ?, ?)", DEV_NAME, null, "", text, now);
    this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
    try { const message = this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 1").toArray()[0]; this.live({ t: "chat", message }); } catch { /* nobody listening */ }
  }
  calmStart(key) {
    const row = this.sql.exec("SELECT value FROM meta WHERE key = ?", key).toArray()[0];
    if (row) { this.calmAt = Number(row.value) || 0; return; }
    if (FREEZE) return; // it starts when the world opens
    const now = vnow(); this.calmAt = now + 24 * 3600 * 1000;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(this.calmAt));
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests): nothing to say
    this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, ?, ?, ?, ?)", DEV_NAME, null, "", "🕊️ هدنة عامة ٢٤ ساعة بعد الصيانة: ما فيه إعلان حرب ولا ضربات. الحروب المفتوحة تكمل وقتها وتخلص بنتيجتها، وغنايمها توصل لأصحابها.", now);
    this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
    try { const message = this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 1").toArray()[0]; this.live({ t: "chat", message }); } catch { /* nobody listening */ }
  }
  friendsMsg(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests): nothing to say
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    const now = vnow();
    const lines = FRIENDS_CHAT;
    for (const [i, text] of lines.entries()) this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, ?, ?, ?, ?)", "📢 الإدارة", null, "", text.slice(0, 200), now + i);
    this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
    try { this.news("admin", "🤍 كلمة من الإدارة: الرافعية لعبة للضحك والسوالف. اللي يصير بالجوف يبقى بالجوف، وإذا طلعت من اللعبة ارجع أخو وصاحب. ما يسوى دينار زعل أحد 🤝", null, null, false); } catch { /* the bulletin next time */ }
    try { for (const message of this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT ?", lines.length).toArray().reverse()) this.live({ t: "chat", message }); } catch { /* nobody listening */ }
  }
  clockChat() {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = 'clock_chat_v1'").toArray().length) return;
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests): nothing to announce
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('clock_chat_v1', ?)", String(vnow()));
    const now = vnow();
    for (const [i, text] of [`⛔ حذفنا حسابات: ${CLOCK_CHEATS.join("، ")}`, "السبب: تقديم ساعة الجوال لأخذ فلوس بغير حق. الثغرة انسدت، وكل من يتلاعب باللعبة ينحذف حسابه. اللعب النظيف هو اللي يرفع مدينتك 🤝"].entries()) {
      this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, ?, ?, ?, ?)", DEV_NAME, null, "", text.slice(0, 200), now + i);
    }
    this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
    try { for (const message of this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 2").toArray().reverse()) this.live({ t: "chat", message }); } catch { /* nobody listening */ }
  }
  /**
   * Once (the owner's order, 27 Nov 2026): the players who pushed their phone's clock ahead to be paid the away
   * money again and again have their accounts and towns deleted (their phones are not banned: they may start again),
   * and the bulletin names them, as a lesson to others.
   * Found by their towns' hours being far ahead of the world's (from 12 hours to 11 years).
   */
  clockBan() {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = 'clock_ban_v1'").toArray().length) return;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('clock_ban_v1', ?)", String(vnow()));
    const reason = "تلاعب بساعة الجوال للحصول على فلوس بغير حق", done = [];
    for (const name of CLOCK_CHEATS) {
      const p = this.sql.exec("SELECT name, banned FROM players WHERE name = ?", name).toArray()[0];
      if (!p) continue;
      const town = this.sql.exec("SELECT town FROM plots WHERE owner = ?", name).toArray()[0]?.town;
      const removed = this.txn(() => this.purgePlayer(name, reason)); // the account and its town are deleted; the phone is not banned
      try { for (const ws of this.ctx.getWebSockets?.() || []) if (ws.deserializeAttachment?.()?.name === name) { ws.send('{"t":"banned","purged":true}'); ws.close(1008, "Account removed"); } } catch { /* not connected */ }
      try { if (removed.chatIds.length) this.live({ t: "chatdel", ids: removed.chatIds }); for (const plot of removed.plots) this.live({ t: "town", plot, removed: true }); } catch { /* nobody listening */ }
      done.push(town ? `${name} («${town}»)` : name);
    }
    if (done.length) this.news("admin", `📢 إعلان من الإدارة ⛔ تم حذف حسابات: ${done.join("، ")}. السبب: تقديم ساعة الجوال للحصول على فلوس بغير حق. الثغرة انسدت، وكل من يحاول التلاعب باللعبة ينحذف حسابه. اللعب النظيف هو اللي يرفع مدينتك 🤝`, null, null, false);
  }
  /**
   * Once: on 27 Nov 2026 the server stopped (its free daily limit ran out). The towns played on, and when it came back
   * the game took them for away too long, or for a pushed clock, and took money back. Give all of it back.
   */
  outageRefund() {
    const key = "refund_outage_v1";
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    const rows = this.sql.exec("SELECT plot, owner, town, before, after, cap, SUM(taken) taken FROM awayfix WHERE at >= ? AND taken > 0 GROUP BY plot", Date.UTC(2026, 10, 27, 21, 0)).toArray();
    for (const r of rows) {
      if (!r.plot || !this.sql.exec("SELECT 1 FROM plots WHERE plot = ? AND owner IS NOT NULL", r.plot).toArray().length) continue;
      this.war.fine(r.plot, -r.taken, "refund", `🙏 نعتذر منك: السيرفر وقف شوي الليلة، ولما رجع حسب لعبك وقت التوقف غلط وخصم منك ${r.taken.toLocaleString("en-US")} ريال. رجّعنا لك حقك كامل. السموحة منك.`, "apology", { amount: r.taken });
      this.sql.exec("UPDATE plots SET money = money + ? WHERE plot = ?", r.taken, r.plot);
      this.sql.exec("INSERT INTO awayfix (plot, owner, town, before, after, cap, taken, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", r.plot, r.owner, r.town, r.before, r.after, r.cap, -r.taken, vnow());
    }
  }
  /** Once (by its meta key): give a town back money the away cap took by mistake, with an apology on its screen. */
  awayRefundOnce(key, plot, amount, text) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    const r = this.sql.exec("SELECT plot, owner, town, money FROM plots WHERE plot = ? AND owner IS NOT NULL", plot).toArray()[0];
    if (!r) return; // a brand-new world (tests), or the town is gone: nothing to give
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    this.war.fine(plot, -amount, "refund", text, "apology", { amount });
    this.sql.exec("UPDATE plots SET money = money + ? WHERE plot = ?", amount, plot);
    this.sql.exec("INSERT INTO awayfix (plot, owner, town, before, after, cap, taken, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", plot, r.owner, r.town, r.money, r.money + amount, 0, -amount, vnow());
    this.live({ t: "war" }, plot);
  }
  /**
   * Once: towns that left in debt were measured from their debt, so the shield clearing it counted as income
   * and was taken back (الصالحية: 5,000 → −2,475). Give back what was taken beyond the right amount.
   */
  refundDebtFix() {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = 'refund_debtfix_v1'").toArray().length) return;
    for (const r of this.sql.exec("SELECT id, plot, owner, town, before, after, cap, taken FROM awayfix WHERE before < 0 AND taken > 0").toArray()) {
      const right = Math.max(0, r.after - Math.max(0, r.before) - Math.round(r.cap * 1.1)), back = r.taken - right;
      if (back <= 0) continue;
      // shown in the middle of the player's screen (kind "apology"), and kept in their war log
      this.war.fine(r.plot, -back, "refund", `🙏 نعتذر منك: صار خطأ من عندنا ببرمجة اللعبة بحساب خصم الغياب، وانخصم منك ${back.toLocaleString("en-US")} ريال ما كان المفروض ينخصم (درع الغياب سدّد دينك، وهذا مو كسب). رجّعنا لك حقك كامل. السموحة منك.`, "apology", { amount: back });
      this.sql.exec("UPDATE plots SET money = money + ? WHERE plot = ?", back, r.plot);
      this.sql.exec("INSERT INTO awayfix (plot, owner, town, before, after, cap, taken, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", r.plot, r.owner, r.town, r.before, r.after, r.cap, -back, vnow());
    }
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('refund_debtfix_v1', ?)", String(vnow()));
  }

  // ---------- notifications on the phone ----------
  /** The server's own signing keys (VAPID), made once and kept: nothing to set up by hand. */
  async vapid() {
    if (this.vapidKeys) return this.vapidKeys;
    const row = this.sql.exec("SELECT value FROM meta WHERE key = 'vapid'").toArray()[0];
    let v = row ? JSON.parse(row.value) : null;
    if (!v) {
      const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      v = { pub: b64url(await crypto.subtle.exportKey("raw", kp.publicKey)), jwk: await crypto.subtle.exportKey("jwk", kp.privateKey) };
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('vapid', ?)", JSON.stringify(v));
    }
    v.key = await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    return (this.vapidKeys = v);
  }
  /**
   * Has this town's game been open and in front, without a break, since this time? Then the money it brings is not
   * «away» money (the owner, 14 Dec 2026: «الحزم» tore its town down in the editor for over 10 minutes, the editor
   * sends nothing until ✓, and the refund of its buildings was taken back as gained away).
   */
  inFrontSince(plot, t) {
    try {
      const now = vnow();
      return (this.ctx.getWebSockets?.() || []).some((ws) => { const a = ws.deserializeAttachment?.(); return a?.plot === plot && now - (a.seen || 0) < 50000 && (a.since || now) <= t + 60000; });
    } catch { return false; }
  }
  /** Is this town's game open and in front right now (it pinged in the last 50 s)? Then no phone notification. */
  watching(plot) {
    return this.ctx.getWebSockets().some((ws) => { const a = ws.deserializeAttachment(); return a?.plot === plot && vnow() - (a.seen || 0) < 50000; });
  }
  /** Send a notification to a town's phones (see flush). */
  push(plot, title, body, tag = "jouf", force = false) {
    if (plot == null || (!force && this.watching(plot))) return;
    const subs = this.sql.exec("SELECT k, endpoint, p256dh, auth FROM pushsubs WHERE plot = ?", plot).toArray();
    const message = { title, body: String(body).slice(0, 180), tag };
    for (const sub of subs) this.outbox.push(this.sendPush(sub, message));
    this.sql.exec("DELETE FROM pushq WHERE at < ?", vnow() - 3600000);
  }
  async sendPush(sub, message, ttl = "3600") {
    const keys = pushKeys(sub);
    // Existing subscriptions acquire encryption keys the next time a player opens the game.
    const queued = keys ? null : this.sql.exec(
      "INSERT INTO pushq (k, title, body, tag, at) VALUES (?, ?, ?, ?, ?) RETURNING id",
      sub.k, message.title, message.body, message.tag, vnow()
    ).toArray()[0];
    const status = await this.wake(sub, message, keys, ttl);
    if (queued && (status < 200 || status >= 300)) this.sql.exec("DELETE FROM pushq WHERE id = ?", queued.id);
    return status;
  }
  async wake(sub, message, keys, ttl) {
    try {
      const v = await this.vapid(), now = Math.floor(Date.now() / 1000); // push providers validate against real UTC
      const head = b64url(new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
      const body = b64url(new TextEncoder().encode(JSON.stringify({ aud: new URL(sub.endpoint).origin, exp: now + 12 * 3600, sub: "https://rafaya.vamosx.workers.dev" })));
      const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, v.key, new TextEncoder().encode(`${head}.${body}`));
      const headers = { TTL: ttl, Urgency: "high", Authorization: `vapid t=${head}.${body}.${b64url(sig)}, k=${v.pub}` };
      const payload = keys ? await encryptPush(message, keys) : "";
      if (keys) {
        headers["Content-Encoding"] = "aes128gcm";
        headers["Content-Type"] = "application/octet-stream";
      }
      const r = await fetch(sub.endpoint, { method: "POST", body: payload, signal: AbortSignal.timeout(8000), headers }); // (no redirect option set to error: Workers refuse it, and every push failed before leaving)
      if (r.status === 404 || r.status === 410) this.sql.exec("DELETE FROM pushsubs WHERE k = ?", sub.k); // the phone dropped it
      else this.sql.exec("UPDATE pushsubs SET last_status = ?, last_at = ? WHERE k = ?", r.status, vnow(), sub.k);
      return r.status;
    } catch { try { this.sql.exec("UPDATE pushsubs SET last_status = 0, last_at = ? WHERE k = ?", vnow(), sub.k); } catch { /* gone */ } return 0; }
  }
  /**
   * The citizens' important requests: a town whose mayor has been away over an hour, with an unanswered
   * complaint or a decision waiting, gets one reminder on the phone (at most every 8 hours).
   */
  remind() {
    const now = vnow();
    const rows = this.sql.exec("SELECT plot, town, pending, updated, reminded FROM plots WHERE pending IS NOT NULL AND plot IN (SELECT plot FROM pushsubs)").toArray();
    for (const t of rows) {
      let p; try { p = JSON.parse(t.pending); } catch { continue; }
      if (!p || (!(p.n > 0) && !p.decision)) continue;
      const fast = this.env?.WAR_TEST === "1"; // local tests: 10 s away, 30 s between reminders
      if (now - (t.updated || 0) < (fast ? 10000 : 60 * 60000) || now - (t.reminded || 0) < (fast ? 30000 : 8 * 3600000)) continue;
      const body = p.decision ? `قرار ينتظرك: ${p.decision}` : `${p.who ? `${p.who}: ` : ""}«${p.text || "عندنا طلب"}»${p.n > 1 ? ` · و${(p.n - 1).toLocaleString("ar-SA")} طلبات ثانية تنتظر ردك` : ""}`;
      this.push(t.plot, `📰 أهل «${t.town}» يبونك`, body, "citizens");
      this.sql.exec("UPDATE plots SET reminded = ? WHERE plot = ?", now, t.plot);
    }
  }
  async flush() { const out = this.outbox.splice(0); if (out.length) await Promise.allSettled(out); }

  // ---------- the owner's panel (11 Dec 2026): action log, owner alerts, scheduled notices, truce and maintenance ----------
  adminInit() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS adminlog (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, act TEXT, target TEXT, detail TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS sched (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0)");
    const meta = (k) => this.sql.exec("SELECT value FROM meta WHERE key = ?", k).toArray()[0]?.value;
    const calm = Number(meta("calm_admin")) || 0;
    if (calm > (this.calmAt || 0)) this.calmAt = calm;
    this.maint = meta("maint_on") === "1";
    // «عقوبة الحزم والاول» (the owner, 12 Dec 2026): told once in the chat and the news of al-Jouf (PENALTY in js/warserver.js)
    if (!meta("penalty_1212_told") && this.sql.exec("SELECT COUNT(*) AS n FROM plots WHERE plot IN (1171, 843)").toArray()[0]?.n) { // only the live world has them
      try { this.announceNow("⚖️ عقوبة على «الحزم» و«الاول» بسبب التلاعب بنتائج الحرب والتحايل على النظام: يومين من نهاية هدنة الجوف ما يقدرون يعلنون حرب، والكل يقدر يعلن عليهم وهم يردون. لو فازوا ما ياخذون شي، واللي يفوز عليهم ياخذ دنانير بس إذا ضررهم فوق ٤٥٪."); } catch { /* told next start */ }
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('penalty_1212_told', ?)", String(Date.now()));
    }
    // «عقوبة الجحيم وخوعا» (the owner, 16 Dec 2026: «التحالف»): its two days start now (the server's first look), told once
    if (!meta("penalty_1216_told") && this.sql.exec("SELECT COUNT(*) AS n FROM plots WHERE plot IN (133, 90)").toArray()[0]?.n === 2) {
      try { this.war.penaltyNow(133, vnow()); } catch { /* fixed at the next look */ }
      try { this.announceNow("⚖️ عقوبة على «الجحيم» و«خوعا» بسبب التحالف للتحايل على نظام الحرب: لمدة يومين ما يقدرون يعلنون حرب ولا يطلبون إتاوة ولا يرفعون درع حماية، ودرعهم ما يحميهم. الكل يقدر يعلن عليهم وهم يردون. لو فازوا ما ياخذون شي، واللي يفوز عليهم ياخذ دنانير بس إذا ضررهم فوق ٤٥٪."); } catch { /* told next start */ }
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('penalty_1216_told', ?)", String(Date.now()));
    }
    // «عقوبة الرافعيه٢» (the owner, 16 Dec 2026: «التحالف»): the same, its two days from now
    if (!meta("penalty_1216b_told") && this.sql.exec("SELECT COUNT(*) AS n FROM plots WHERE plot = 72").toArray()[0]?.n) {
      try { this.war.penaltyNow(72, vnow()); } catch { /* fixed at the next look */ }
      try { this.announceNow("⚖️ عقوبة على «الرافعيه٢» بسبب التحالف للتحايل على نظام الحرب، نفس عقوبة «الجحيم» و«خوعا»: لمدة يومين ما يقدر يعلن حرب ولا يطلب إتاوة ولا يرفع درع حماية، ودرعه ما يحميه. الكل يقدر يعلن عليه وهو يرد. لو فاز ما ياخذ شي، واللي يفوز عليه ياخذ دنانير بس إذا ضرره فوق ٤٥٪."); } catch { /* told next start */ }
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('penalty_1216b_told', ?)", String(Date.now()));
    }
    // «عقوبة الساطي» (the owner, 17 Dec 2026: «بسبب الفتنه والتلاعب … 4 ايام … خل كلامك صارم»): four days from now
    if (!meta("penalty_1217_told") && this.sql.exec("SELECT COUNT(*) AS n FROM plots WHERE plot = 27").toArray()[0]?.n) {
      try { this.war.penaltyNow(27, vnow()); } catch { /* fixed at the next look */ }
      try { this.announceNow("⚖️ قرار إداري: عقوبة على «الساطي» لمدة أربعة أيام بسبب إثارة الفتنة والتلاعب. ما يقدر يعلن حرب ولا يطلب إتاوة ولا يرفع درع حماية، ودرعه ما يحميه. الكل يقدر يعلن عليه وهو يرد. لو فاز ما ياخذ شي، واللي يفوز عليه ياخذ دنانير بس إذا ضرره فوق ٤٥٪. الإدارة ما تتهاون مع الفتنة والتلاعب، واللي يكررها عقوبته أشد."); } catch { /* told next start */ }
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('penalty_1217_told', ?)", String(Date.now()));
    }
  }
  /** Every change the owner makes from the panel, kept (the newest 500): what, on whom, and the details. */
  adminLog(act, body) {
    if (!body || typeof body !== "object") return;
    let target = typeof body.name === "string" ? body.name : "";
    const plot = Number(body.plot ?? body.dinar ?? body.gift);
    if (!target && Number.isFinite(plot)) target = this.sql.exec("SELECT town FROM plots WHERE plot = ?", plot).toArray()[0]?.town || `#${plot}`;
    const keep = {};
    for (const [k, v] of Object.entries(body)) if (!["name", "code", "token", "secret", "key"].includes(k) && v != null && v !== "") keep[k] = typeof v === "string" ? v.slice(0, 120) : v;
    let detail = ""; try { detail = JSON.stringify(keep).slice(0, 400); } catch { /* none */ }
    this.sql.exec("INSERT INTO adminlog (at, act, target, detail) VALUES (?, ?, ?, ?)", Date.now(), String(act).slice(0, 30), String(target).slice(0, 60), detail);
    this.sql.exec("DELETE FROM adminlog WHERE id NOT IN (SELECT id FROM adminlog ORDER BY id DESC LIMIT 500)");
  }
  /** A note on the owner's own phone (his town's notifications), at most one of a kind every few minutes. */
  ownerAlert(kind, title, body, gapMs = 120000) {
    const now = Date.now(), key = `alert_${kind}`;
    const last = Number(this.sql.exec("SELECT value FROM meta WHERE key = ?", key).toArray()[0]?.value) || 0;
    if (now - last < gapMs) return;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(now));
    try { this.push(DEV_PLOT, title, body, `owner-${kind}`, true); } catch { /* no phone */ }
  }
  /** A public notice from the management: the bulletin, the chat and every open game. */
  announceNow(text) {
    this.news("admin", `📢 إعلان من الإدارة: ${text}`);
    this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, ?, ?, ?, ?)", "📢 الإدارة", null, "", text, vnow());
    const message = this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 1").toArray()[0];
    try { this.live({ t: "chat", message }); } catch { /* nobody listening */ }
  }
  /** Scheduled notices that came due (looked at with the requests, at most every 20 s). */
  schedTick() {
    const now = Date.now();
    if (now - (this.schedAt || 0) < 20000) return;
    this.schedAt = now;
    for (const r of this.sql.exec("SELECT id, text FROM sched WHERE done = 0 AND at <= ? ORDER BY at LIMIT 5", now).toArray()) {
      this.sql.exec("UPDATE sched SET done = 1 WHERE id = ?", r.id);
      this.announceNow(r.text);
    }
  }
  /** Cloudflare's numbers for today (only if the owner added CF_API_TOKEN to the Worker's settings). */
  async cfHealth() {
    const token = this.env?.CF_API_TOKEN;
    if (!token) return { needKey: true };
    const cf = (path, init = {}) => fetch(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } }).then((r) => r.json());
    const acc = this.env?.CF_ACCOUNT_ID || (await cf("/accounts?per_page=1")).result?.[0]?.id;
    if (!acc) return { error: "المفتاح ما يقدر يقرا الحساب" };
    const since = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
    const query = `query($a:String!,$d:Date!){viewer{accounts(filter:{accountTag:$a}){w:workersInvocationsAdaptive(limit:20,filter:{date_geq:$d,scriptName:"rafaya"},orderBy:[date_ASC]){sum{requests errors} dimensions{date}} s:durableObjectsStorageGroups(limit:20,filter:{date_geq:$d},orderBy:[date_ASC]){max{storedBytes} dimensions{date}}}}}`;
    const r = await cf("/graphql", { method: "POST", body: JSON.stringify({ query, variables: { a: acc, d: since } }) });
    const a = r?.data?.viewer?.accounts?.[0];
    if (!a) return { error: r?.errors?.[0]?.message || "ما قدرنا نقرا الأرقام" };
    return { days: a.w.map((x) => ({ day: x.dimensions.date, requests: x.sum.requests, errors: x.sum.errors })), storage: a.s.map((x) => ({ day: x.dimensions.date, bytes: x.max.storedBytes })) };
  }

  // ---------- live: one socket per open game, so news reaches everyone the moment it happens ----------
  // The server pushes small hints ({ t: "chat", message } / { t: "war" } / { t: "news" } / { t: "town", plot });
  // the game then asks the usual routes. Nobody can see who is connected (never shown, never sent).
  liveSocket(request) {
    if (request.headers.get("Upgrade") !== "websocket") return json({ error: "websocket only" }, 426);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  async webSocketMessage(ws, msg) {
    let m; try { m = JSON.parse(String(msg)); } catch { return; }
    if (m.t === "ping") { // the game is open and in front (it only pings while visible)
      const a = ws.deserializeAttachment() || {}, now = vnow();
      // time played: the gap since the last sign of life, at most 45 s (a ping comes every 30 s while in front)
      if (a.name && a.seen) { const gap = Math.min(45, Math.max(0, Math.round((now - a.seen) / 1000))); if (gap) { this.sql.exec("UPDATE players SET played = played + ? WHERE name = ? AND banned = 0", gap, a.name); this.playDay(a.name, gap); } }
      // since: when this unbroken stretch in front began (a gap of over a minute, hidden or offline, starts a new one)
      ws.serializeAttachment({ ...a, seen: now, since: !a.seen || now - a.seen > 60000 ? now : (a.since || now) });
      // the pong carries what every open game used to ask for each minute (a request each, against the daily limit):
      // how many towns are being played, and the release it must run. Socket messages are not counted as requests.
      try { ws.send(JSON.stringify({ t: "pong", n: this.onlineCount(now), v: REQUIRED ?? VERSION })); } catch { /* gone */ }
      return;
    }
    if (m.t === "hello") { // who this socket belongs to (only so war news reaches the right town)
      const row = await this.playerWithKey(clean(m.name, 16), m.secret);
      const ok = !!row && !row.banned;
      ws.serializeAttachment({ plot: ok ? row.plot : null, name: ok ? row.name : null, seen: vnow(), since: vnow() });
      try { ws.send(JSON.stringify({ t: "hi", ok: !!ok })); } catch { /* gone */ }
      const lock = ok && this.lockOf(row.name, null);
      if (lock) try { ws.send(JSON.stringify({ t: "locked", lock })); } catch { /* gone */ }
    }
  }
  /** Seconds played added to today's row (Riyadh's date); rows older than 40 days go. */
  playDay(name, secs) {
    const day = riyadhDay(Date.now());
    this.sql.exec("INSERT INTO playday (name, day, secs) VALUES (?, ?, ?) ON CONFLICT (name, day) DO UPDATE SET secs = secs + excluded.secs", name, day, secs);
    if (this.playPruned !== day) { this.playPruned = day; this.sql.exec("DELETE FROM playday WHERE day < ?", riyadhDay(Date.now() - 40 * 86400000)); }
  }
  /** Who is in the game right now, for the owner's panel only: { name, plot, since }. */
  onlineList(now) {
    const by = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a?.name || now - (a.seen || 0) >= 70000) continue;
      const old = by.get(a.name);
      if (!old || (a.since || a.seen) < old.since) by.set(a.name, { name: a.name, plot: a.plot, since: a.since || a.seen });
    }
    return [...by.values()];
  }
  /** How many towns are being played right now: a number only, never who. */
  onlineCount(now) {
    const plots = new Set();
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.plot != null && now - (a.seen || 0) < 70000) plots.add(a.plot); }
    return plots.size;
  }
  webSocketClose(ws) { try { ws.close(); } catch { /* already */ } }
  webSocketError() { /* the game reconnects by itself */ }
  /** Wake up when the next strike arrives, to settle it then (results and notes go out live). */
  async armWar() {
    const war = this.war.nextArrival(), subs = this.sql.exec("SELECT 1 FROM pushsubs LIMIT 1").toArray().length;
    const due = this.sql.exec("SELECT MIN(due) d FROM namefix WHERE removed = 0").toArray()[0]?.d; // a name request running out
    const support = WORLD_OPEN ? this.sql.exec(`SELECT MIN(at) at FROM (
      SELECT MIN(due) at FROM citizen_support WHERE paid_at IS NULL
      UNION ALL SELECT MIN(next_at) at FROM citizen_support_push
    )`).toArray()[0]?.at : null;
    let cup = Infinity; try { if (this.cupCore().realMatches().length) cup = vnow() + 60000; } catch { /* no cup */ } // a match running or waiting for its repair: look every minute
    const next = Math.min(cup, war || Infinity, due || Infinity, support ?? Infinity, subs ? vnow() + (this.env?.WAR_TEST === "1" ? 5000 : 30 * 60000) : Infinity); // reminders: every half hour while anyone has notifications on
    if (!Number.isFinite(next)) return;
    const cur = await this.ctx.storage.getAlarm();
    if (!FROZEN.at && (!cur || cur > next + FROZEN.total)) await this.ctx.storage.setAlarm(Math.max(Date.now() + 50, next + 200 + FROZEN.total)); // the alarm runs on real time
  }
  /** Start one campaign with the current game day, then the next two shared days at sunrise. */
  startCitizenSupport(clock, now) {
    this.txn(() => {
      if (this.sql.exec("SELECT 1 FROM citizen_support LIMIT 1").toArray().length) return;
      const first = dayOf(Math.floor(joufHours(now, clock)) + 3);
      for (let i = 0; i < CITIZEN_DAYS; i++) {
        const day = first + i;
        this.sql.exec("INSERT INTO citizen_support (day, due, closes) VALUES (?, ?, ?)",
          day, i === 0 ? now : Math.ceil(joufDayStart(day, clock)), Math.ceil(joufDayStart(day + 1, clock)));
      }
    });
  }
  /** The second round: three payments a game week apart (7 days of al-Jouf), the first now. */
  startCitizenSupport2(clock, now) {
    this.txn(() => {
      const rows = this.sql.exec("SELECT day, due, paid_at FROM citizen_support WHERE round = 'c2' ORDER BY due").toArray();
      if (!rows.length) {
        const first = Math.max(dayOf(Math.floor(joufHours(now, clock))), (this.sql.exec("SELECT MAX(day) d FROM citizen_support").toArray()[0]?.d || 0) + 1);
        for (let i = 0; i < CITIZEN2_WEEKS; i++) {
          const day = first + i * 7, due = i ? Math.ceil(joufDayStart(day, clock)) : now;
          this.sql.exec("INSERT INTO citizen_support (day, due, closes, amount, note, round) VALUES (?, ?, ?, ?, ?, 'c2')", day, due, Math.ceil(joufDayStart(day + 1, clock)), CITIZEN2_AMOUNT, CITIZEN2_NOTE(i + 1));
        }
        return;
      }
      // the round first went out a real week apart; the owner wants a week of the game: the payments still to come move closer
      rows.slice(1).forEach((r, i) => {
        if (r.paid_at) return;
        const day = rows[0].day + (i + 1) * 7;
        if (r.day === day) return;
        this.sql.exec("UPDATE citizen_support SET day = ?, due = ?, closes = ? WHERE day = ?", day, Math.ceil(joufDayStart(day, clock)), Math.ceil(joufDayStart(day + 1, clock)), r.day);
      });
    });
  }
  /** Schedule a single payment now, once per round. */
  startCitizenSupport3(now, round = "c3", amount = CITIZEN3_AMOUNT, note = CITIZEN3_NOTE, lim = CITIZEN3_LIMIT) {
    this.txn(() => {
      if (this.sql.exec("SELECT 1 FROM citizen_support WHERE round = ? LIMIT 1", round).toArray().length) return;
      const day = (this.sql.exec("SELECT MAX(day) d FROM citizen_support").toArray()[0]?.d || 0) + 1;
      this.sql.exec("INSERT INTO citizen_support (day, due, closes, amount, note, round, lim) VALUES (?, ?, ?, ?, ?, ?, ?)", day, now, now + 24 * 3600000, amount, note, round, lim);
    });
  }
  citizenIncomePlots(limit) {
    const towns = this.sql.exec(`SELECT t.plot, t.snapshot = '' AS fresh, t.ledger
      FROM plots t JOIN players p ON p.plot = t.plot AND p.name = t.owner
      WHERE p.banned = 0 ORDER BY t.plot`).toArray();
    return towns.filter(({ plot, fresh, ledger }) => {
      if (limit >= CITIZEN_ALL || fresh) return true; // «لكل مدن الجوف»: every town, its income unread too; a fresh town before its first hour of earnings
      let saved, income;
      try { saved = JSON.parse(ledger); } catch { /* try the city save below */ }
      const { tax, shops, farms } = saved?.hour || {};
      if ([tax, shops, farms].every(Number.isFinite)) income = tax + shops + farms;
      // The ledger rounds each component separately. Use the saved city when that could shift it across the cutoff.
      if (!Number.isFinite(income) || income === limit - 1 || income === limit) {
        const { snapshot } = this.sql.exec("SELECT snapshot FROM plots WHERE plot = ?", plot).toArray()[0];
        try {
          const a = analyze(unpack(snapshot));
          const gross = a.income + a.farmIncome + a.tax;
          if (Number.isFinite(gross)) income = gross;
        } catch { /* an old or unreadable save can still have a ledger */ }
      }
      if (!Number.isFinite(income) && Array.isArray(saved?.log)) {
        income = saved.log.findLast((entry) => entry?.kind === "hour" && Number.isFinite(entry.operating?.income))?.operating.income;
      }
      return Number.isFinite(income) && income >= 0 && Math.round(income) < limit;
    }).map(({ plot }) => plot);
  }
  /** Credit balances, save the player notices and queue phone delivery as one SQLite transaction. */
  payCitizenSupport(now) {
    const payout = this.txn(() => {
      // A delayed alarm never catches up multiple payments in the same game day.
      this.sql.exec("UPDATE citizen_support SET paid_at = ?, recipients = 0 WHERE paid_at IS NULL AND closes <= ?", now, now);
      const round = this.sql.exec("SELECT day, amount, note, round, lim FROM citizen_support WHERE paid_at IS NULL AND due <= ? AND closes > ? ORDER BY day LIMIT 1", now, now).toArray()[0];
      if (!round) return null;
      const amount = round.amount || CITIZEN_AMOUNT, note = round.note || CITIZEN_NOTE;
      const panel = /^p\d/.test(round.round || ""); // a round the owner sent from the panel («💰 حساب المواطن»)
      const plots = round.round === "c6" || panel ? this.citizenIncomePlots(round.lim)
        : this.sql.exec("SELECT plot FROM plots WHERE money < ? ORDER BY plot", round.lim || CITIZEN_LIMIT).toArray().map((row) => row.plot);
      for (const plot of plots) {
        const account = this.war.acct(plot);
        this.war.charge(plot, account, -amount, "citizenSupport");
        this.war.saveAcct(plot, account);
        this.war.note(plot, "citizenSupport", note, { amount, day: round.day, round: round.round || "c1" }, false);
        this.sql.exec("UPDATE plots SET money = money + ? WHERE plot = ?", amount, plot);
        this.sql.exec("INSERT OR IGNORE INTO citizen_support_push (day, plot, k, next_at) SELECT ?, plot, k, ? FROM pushsubs WHERE plot = ?", round.day, now, plot);
      }
      this.sql.exec("UPDATE citizen_support SET paid_at = ?, recipients = ? WHERE day = ?", now, plots.length, round.day);
      this.news("citizenSupport", plots.length
        ? (panel ? citizenPanelNews(amount, round.lim) : round.round === "c6" ? CITIZEN6_NEWS : round.round === "c5" ? "💰 نزل حساب المواطن ٢٬٥٠٠ ريال تعديل أوضاع للي رصيدهم أقل من ٣٬٠٠٠ 🏃🏻" : round.round === "c4" ? "💰 نزل حساب المواطن ٧٬٦٦٤ ريال لكل مدن الجوف 🏃🏻" : round.round === "c3" ? "💰 نزل حساب المواطن ٧٤٤ ريال للي رصيدهم أقل من ١٬٥٠٠ 🏃🏻" : round.round === "c2" ? "💰 نزل حساب المواطن للي رصيدهم أقل من ألف 🏃🏻" : "💰 صُرفت دفعة حساب المواطن اليوم للمدن المستحقة في عالم الجوف.")
        : "💰 جرت مراجعة دفعة حساب المواطن اليوم. ما كانت فيه مدن مستحقة.", null, null, false);
      return plots;
    });
    if (!payout) return;
    this.live({ t: "news" });
    const paid = new Set(payout);
    for (const ws of this.ctx.getWebSockets()) if (paid.has(ws.deserializeAttachment()?.plot)) {
      try { ws.send('{"t":"war"}'); } catch { /* the next poll reads the saved credit */ }
    }
  }
  async flushCitizenSupport(now) {
    this.sql.exec(`DELETE FROM citizen_support_push WHERE NOT EXISTS (
      SELECT 1 FROM pushsubs WHERE pushsubs.k = citizen_support_push.k AND pushsubs.plot = citizen_support_push.plot
    )`);
    const rows = this.sql.exec(`SELECT q.day, q.attempts, s.k, s.endpoint, s.p256dh, s.auth, c.note
      FROM citizen_support_push q JOIN pushsubs s ON s.k = q.k LEFT JOIN citizen_support c ON c.day = q.day
      WHERE q.next_at <= ? ORDER BY q.next_at, q.k LIMIT 16`, now).toArray();
    for (const row of rows) this.sql.exec("UPDATE citizen_support_push SET next_at = ?, attempts = attempts + 1 WHERE day = ? AND k = ?", now + 15000, row.day, row.k);
    await Promise.all(rows.map(async (row) => {
      const status = await this.sendPush(row, { title: CITIZEN_TITLE, body: row.note || CITIZEN_NOTE, tag: `citizen-support-${row.day}` }, "86400");
      if (row.attempts >= 2 || (status >= 200 && status < 500 && status !== 429)) {
        this.sql.exec("DELETE FROM citizen_support_push WHERE day = ? AND k = ?", row.day, row.k);
      }
    }));
  }

  /** Run inside the claim or clock transaction so every credit and both announcements commit together. */
  celebrateCityCount(now) {
    const key = `city_milestone_${WORLD_GEN}_${CITY_MILESTONE.goal}`;
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return null;
    const towns = this.sql.exec(`SELECT t.plot FROM plots t JOIN players p ON p.plot = t.plot AND p.name = t.owner
      WHERE p.banned = 0 ORDER BY t.plot`).toArray();
    if (towns.length < CITY_MILESTONE.goal) return null;

    const { title, thanks, amount, signature } = CITY_MILESTONE;
    const text = `🎉 ${title} ${thanks} هديتنا لكم ${amount.toLocaleString("ar-SA")} ريال لكل مدينة داخل اللعبة. — ${signature}`;
    for (const { plot } of towns) {
      const account = this.war.acct(plot);
      const credit = this.war.charge(plot, account, -amount, "cityMilestone");
      account.cityMilestoneSeq = credit.seq;
      this.war.saveAcct(plot, account);
      this.sql.exec("UPDATE plots SET money = COALESCE(money, 0) + ? WHERE plot = ?", amount, plot);
    }
    this.sql.exec("INSERT INTO meta (key, value) VALUES (?, ?)", key, String(now));
    this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, NULL, '', ?, ?)", DEV_NAME, text, now);
    this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
    this.news("cityMilestone", text, null, null, false);
    return this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 1").toArray()[0];
  }
  publishCityMilestone(message) {
    if (!message) return;
    this.live({ t: "chat", message });
    this.live({ t: "news" });
    this.live({ t: "war" });
  }
  /** Name requests past their day: the town leaves al-Jouf (the player stays, and must still change the name). */
  namefixSweep() {
    for (const f of this.sql.exec("SELECT name FROM namefix WHERE removed = 0 AND due <= ?", vnow()).toArray()) {
      const pl = this.sql.exec("SELECT plot FROM players WHERE name = ?", f.name).toArray()[0];
      if (pl?.plot != null) this.removeTown(pl.plot, "ما تغيّر اسمها بالوقت");
      this.sql.exec("UPDATE namefix SET removed = 1 WHERE name = ?", f.name);
    }
  }
  /** Take a town off the map: its land is free again; the player keeps the account and may found a new one. */
  removeTown(plot, why) {
    const t = this.sql.exec("SELECT town FROM plots WHERE plot = ?", plot).toArray()[0];
    this.war.updateMedalPlot(plot);
    this.war.resetTown(plot);
    this.sql.exec("DELETE FROM plots WHERE plot = ?", plot);
    this.sql.exec("UPDATE players SET plot = NULL WHERE plot = ?", plot);
    this.sql.exec("DELETE FROM pushsubs WHERE plot = ?", plot);
    this.sql.exec("DELETE FROM comments WHERE code = ?", `w${plot}`);
    // no line in the bulletin: the owner wants removed towns left unannounced (why stays for the caller)
    this.live({ t: "town", plot });
  }
  /** A packed town as it stands on the current map: an older, smaller one is laid out again in its middle. */
  static grownSnapshot(snapshot) {
    if (!snapshot) return { snapshot, off: 0 };
    let o; try { o = JSON.parse(snapshot); } catch { return { snapshot, off: 0 }; }
    const old = Math.round(Math.sqrt(o?.tiles?.length || 0));
    if (!old || old >= MAP_SIZE) return { snapshot, off: 0 };
    try { return { snapshot: pack(unpack(snapshot)), off: (MAP_SIZE - old) / 2 }; } catch { return { snapshot, off: 0 }; }
  }
  /**
   * Once (by its meta key): the towns' map grew (72 → 100). Every saved town is laid out again in the middle of the
   * new map (the same way the game does it), and everything of its war that names a spot moves with it.
   */
  migrateMap(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    let towns = 0, rows = 0;
    const tx = this.ctx.storage.transactionSync ? (f) => this.txn(f) : (f) => f(); // (the tests' storage runs it straight)
    tx(() => {
      for (const t of this.sql.exec("SELECT plot, snapshot FROM plots WHERE snapshot IS NOT NULL AND snapshot != ''").toArray()) {
        const g = Board.grownSnapshot(t.snapshot);
        if (!g.off) continue;
        this.sql.exec("UPDATE plots SET snapshot = ? WHERE plot = ?", g.snapshot, t.plot);
        rows += this.war.shiftTown(t.plot, g.off); towns++;
      }
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, JSON.stringify({ at: vnow(), towns, rows }));
    });
  }
  /**
   * Once (29 Nov 2026): a town whose game had already updated sent its town on the 100 × 100 map before the server
   * moved the towns, so the move skipped it and its war (damage, rubble, attacks) stayed 14 tiles out. Found by its
   * damage: when it fits the buildings 14 tiles in far better than where it is, the town's war moves with it.
   */
  fixEarlyGrown(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    const fixed = [];
    try {
      for (const t of this.sql.exec("SELECT plot, snapshot FROM plots WHERE snapshot IS NOT NULL AND snapshot != ''").toArray()) {
        const rows = this.war.db.list("dmg", { k1: String(t.plot), limit: 10000 });
        if (rows.length < 3) continue;
        const list = snapBuildings(t.snapshot).list, at = new Map(list.map((b) => [`${b.x}:${b.y}`, b.id]));
        const fit = (off) => rows.filter((r) => at.get(`${r.x + off}:${r.y + off}`) === r.bid).length;
        const here = fit(0), moved = fit(14);
        if (moved >= 3 && moved > here * 3) { this.war.shiftTown(t.plot, 14); fixed.push(t.plot); }
      }
    } catch { /* the town stays as it is */ }
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, JSON.stringify({ at: vnow(), fixed }));
  }
  /**
   * Once (by its meta key, the owner 29 Nov 2026): past 100 players, every town not banned gets 10,000 riyals, with the
   * owner's thanks in the middle of its screen (the gift box), and a word in the chat and the bulletin.
   */
  /**
   * The towns the owner hid (29 Nov 2026, «👻 أخفِ»): gone from everything others see (the map, the bulletin, the chat,
   * the war's log, visits) and out of every war action, until the owner shows them again. Nothing of the town is lost.
   */
  hiddenPlots() {
    const row = this.sql.exec("SELECT value FROM meta WHERE key = 'hidden_plots'").toArray()[0];
    try { return new Set((row ? JSON.parse(row.value) : []).map(Number)); } catch { return new Set(); }
  }
  /** Every war, hostility, demand or offer of a town ends as it stands: no winner, nobody pays, no stage lost (the owner). */
  endWarsOf(plot) {
    const now = vnow(), name = this.sql.exec("SELECT town FROM plots WHERE plot = ?", plot).toArray()[0]?.town || "مدينة";
    for (const r0 of this.war.db.list("rel", { either: String(plot) })) {
      const st = relNow(r0, now, this.war.cfg).state;
      if (!["war", "warning", "hostile", "tension"].includes(st) && !r0.tribute && !r0.offer) continue;
      const r = ["war", "warning"].includes(st) ? this.war.judge(r0, now, "agreed") : { ...r0 };
      Object.assign(r, { state: "peace", since: now, offer: null, tribute: null });
      if (r.chat) r.chat.open = false;
      r.hist = [...(r.hist || []), { at: now, by: plot, kind: "peace", text: "انتهت بقرار إدارة الجوف" }].slice(-30);
      this.war.saveRel(r.a, r.b, r);
      const other = r.a === plot ? r.b : r.a;
      if (["war", "warning"].includes(st)) this.war.note(other, "peace", `🕊️ انتهت حربك مع «${name}» بقرار إدارة الجوف: بدون فوز ولا خسارة، وما أحد دفع شي.`, { from: plot });
    }
  }
  /**
   * Once (by its meta key): the developer's town (DEV_PLOT) laid out as his grand state (js/devtown.js) and crowned
   * (js/jouf-server.js devCrown). A new save version, so his phone takes this town at its next sync. No news.
   */
  devTownOnce(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow())); // first: never twice
    const t = this.sql.exec("SELECT snapshot FROM plots WHERE plot = ?", DEV_PLOT).toArray()[0];
    if (!t?.snapshot) return;
    try {
      const s = devTown(unpack(t.snapshot)); s.state = true;
      this.sql.exec("UPDATE plots SET snapshot = ?, pop = ?, happy = ?, money = ?, era = ?, save_version = ?, updated = ? WHERE plot = ?",
        pack(s), Math.round(s.pop), Math.round(s.happy), Math.round(s.money), s.era, crypto.randomUUID(), vnow(), DEV_PLOT);
      this.war.devCrown(DEV_PLOT);
      this.endWarsOf(DEV_PLOT);
    } catch (e) { console.warn("devtown", e); }
  }
  hiddenNames(hid = this.hiddenPlots()) {
    return hid.size ? this.sql.exec(`SELECT town, owner FROM plots WHERE plot IN (${[...hid].map(Number).join(",")})`).toArray() : [];
  }
  /** The welcome gift (js/data.js WELCOME) to one player's town: once per player, never twice (a fresh start too). */
  welcomeGift(name, plot) {
    const row = this.sql.exec("SELECT welcomed, banned FROM players WHERE name = ?", name).toArray()[0];
    if (!row || row.welcomed || row.banned || plot == null) return false;
    this.sql.exec("UPDATE players SET welcomed = 1 WHERE name = ?", name);
    try { this.war.fine(plot, -WELCOME.amount, "gift", `🌴 ${WELCOME.title} ${WELCOME.text} — ${WELCOME.sign}`, "gift", { amount: WELCOME.amount, text: WELCOME.text, title: WELCOME.title, sign: WELCOME.sign }); } catch { return false; }
    return true;
  }
  /**
   * Once (by its meta key): the players who had the thanks gift count as welcomed; every other town with no gift yet
   * (they came after it) gets the welcome now.
   */
  welcomeCatchUp(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    const thanks = this.sql.exec("SELECT value FROM meta WHERE key = 'thanks_100_v1'").toArray()[0];
    const at = thanks ? (() => { try { return JSON.parse(thanks.value).at || 0; } catch { return 0; } })() : 0;
    if (at) { // the towns that had the 10,000 of the thanks gift (its bills, written in its minute): their owners count as welcomed
      const got = this.sql.exec("SELECT k1, data FROM war WHERE tbl = 'charge' AND at >= ? AND at <= ?", at - 60000, at + 10 * 60000).toArray()
        .filter((r) => { try { const c = JSON.parse(r.data); return c.why === "gift" && c.amount === -10000; } catch { return false; } }).map((r) => Number(r.k1));
      for (const plot of got) this.sql.exec("UPDATE players SET welcomed = 1 WHERE plot = ?", plot);
    }
    for (const p of this.sql.exec("SELECT name, plot FROM players WHERE welcomed = 0 AND banned = 0 AND plot IS NOT NULL").toArray()) this.welcomeGift(p.name, p.plot);
  }
  thanksGift(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    const amount = 10000, title = "تخطّينا ١٠٠ لاعب في الرافعية!", sign = "ابراهيم";
    const thanks = "شكرًا لكل واحد فيكم. وصلنا لشي ما توقعت أوصله، وهذا كله بفضلكم وبفضل كل واحد نشر الرافعية وعزم ربعه عليها. هديتي لكم ١٠٬٠٠٠ ريال لكل مدينة.";
    const towns = this.sql.exec(`SELECT t.plot FROM plots t JOIN players p ON p.plot = t.plot AND p.name = t.owner WHERE p.banned = 0`).toArray();
    const players = this.sql.exec("SELECT COUNT(*) AS n FROM players WHERE banned = 0").toArray()[0]?.n || 0;
    if (Math.max(players, towns.length) < 100) return; // only a world that has passed 100 (a fresh or test world: nothing)
    const now = vnow();
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, JSON.stringify({ at: now, towns: towns.length }));
    for (const { plot } of towns) {
      try { this.war.fine(plot, -amount, "gift", `🎉 ${title} ${thanks} — ${sign}`, "gift", { amount, text: thanks, title, sign }); } catch { /* the next town still gets it */ }
    }
    const text = `🎉 ${title} ${thanks} — ${sign}`;
    this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, NULL, '', ?, ?)", DEV_NAME, text, now);
    this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
    this.news("thanks", text, null, null, false);
  }
  /** Once (by its meta key): a layout from js/layouts.js for its town; «<key>_undo» puts it back. */
  layoutOnce(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    const base = key.replace(/_undo$/, ""), plan = LAYOUTS[base];
    if (!plan || !this.war.townInfo(plan.plot)) return; // only the world it was made for (a fresh or test world: nothing)
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, JSON.stringify({ at: vnow() }));
    try { this.war.setLayout(plan.plot, key, key === base ? plan.steps : plan.undo || undoSteps(plan.steps)); } catch { /* the town is gone */ }
  }
  /** Once (by its meta key): 2 dinars to every town for passing 150 players, in a box, the chat and the bulletin. */
  thanksDinar(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    const n = 2, title = "شكرًا يا أهل الجوف! عدّينا ١٥٠ لاعب", sign = "ابراهيم";
    const thanks = "🔥 رقم والله ما توقعنا نوصله بهالسرعة، وكل هذا بفضلكم وبحماسكم ومنافستكم. هدية بسيطة منا لكل واحد فيكم: 🪙 دينارين وصلت حسابك الحين. والقادم أحلى وأكبر: تحديثات جديدة بالطريق، وحروب أقوى، والجوف بتكبر فيكم 💪 خلّك جاهز، وادعِ ربعك ينضمون للعالم… وبالتوفيق للجميع 🤝🏆";
    const towns = this.sql.exec(`SELECT t.plot FROM plots t JOIN players p ON p.plot = t.plot AND p.name = t.owner WHERE p.banned = 0`).toArray();
    const players = this.sql.exec("SELECT COUNT(*) AS n FROM players WHERE banned = 0").toArray()[0]?.n || 0;
    if (Math.max(players, towns.length) < 150) return; // only a world that has passed 150 (a fresh or test world: nothing)
    const now = vnow();
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, JSON.stringify({ at: now, towns: towns.length }));
    for (const { plot } of towns) {
      try {
        this.war.addDinar(plot, n, "هدية ١٥٠ لاعب من إدارة الجوف", null, false);
        this.war.note(plot, "dinargift", `🎉 ${title} ${thanks} — ${sign}`, { n, title, text: thanks, sign }, false);
      } catch { /* the next town still gets it */ }
    }
    const text = `🎉 ${title} ${thanks} — ${sign}`;
    this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, NULL, '', ?, ?)", DEV_NAME, text, now);
    this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
    try { const message = this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 1").toArray()[0]; this.live({ t: "chat", message }); } catch { /* nobody listening */ }
    this.news("thanks", text);
  }
  /**
   * Once (by its meta key, the owner 19 Dec 2026): passing 200 players: 3 dinars and 1,000,000 riyals to every town, in a
   * box with «📤 انشر اللعبة» (a card with the game's QR to share or keep), the chat and the bulletin.
   */
  thanks200(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    const n = 3, amount = 1000000, title = "عدّينا ٢٠٠ لاعب يا أهل الجوف! 🏆", sign = "ابراهيم";
    const thanks = "والله إنكم فخر 🤍 من أول ١٠٠ لين ١٥٠ والحين ٢٠٠، وكل رقم وصلناه كان بفضلكم: بحماسكم وحروبكم وتحالفاتكم، وبكل واحد فيكم عزم ربعه وجاب معه غيره. هدية ٢٠٠ أكبر من كل اللي قبلها: 🪙 ٣ دنانير و💰 مليون ريال وصلت حسابك الحين. والجوف ما بعد قالت كلمتها: تحديثات أكبر بالطريق ومنافسات أقوى 🔥 وتبي الجوف تكبر أسرع؟ اضغط زر «انشر اللعبة» تحت: بطاقة فيها باركود اللعبة، تنشرها بأي منصة أو تحفظها عندك. كل واحد يدخل من طرفك يقوّي عالمنا، وخلّونا نوصل ٣٠٠ مع بعض 💪";
    const towns = this.sql.exec(`SELECT t.plot FROM plots t JOIN players p ON p.plot = t.plot AND p.name = t.owner WHERE p.banned = 0`).toArray();
    const players = this.sql.exec("SELECT COUNT(*) AS n FROM players WHERE banned = 0").toArray()[0]?.n || 0;
    if (Math.max(players, towns.length) < 200) return; // only a world that has passed 200 (a fresh or test world: nothing)
    const now = vnow();
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, JSON.stringify({ at: now, towns: towns.length }));
    for (const { plot } of towns) {
      try {
        const a = this.war.acct(plot);
        this.war.charge(plot, a, -amount, "gift"); // the riyals reach the town's game like any gift
        this.war.addDinar(plot, n, "هدية ٢٠٠ لاعب من إدارة الجوف", a, false);
        this.war.saveAcct(plot, a);
        this.war.note(plot, "dinargift", `🎉 ${title} ${thanks} — ${sign}`, { n, amount, title, text: thanks, sign, share: true }, false);
      } catch { /* the next town still gets it */ }
    }
    const text = `🎉 ${title} ${thanks.replace("اضغط زر «انشر اللعبة» تحت", "انشر اللعبة من صندوق الهدية")} — ${sign}`;
    this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, NULL, '', ?, ?)", DEV_NAME, text, now);
    this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
    try { const message = this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 1").toArray()[0]; this.live({ t: "chat", message }); } catch { /* nobody listening */ }
    this.news("thanks", text);
  }
  /**
   * «دوري أبطال الجوف» opens to everyone, once (the owner, 19 Dec 2026: «ارفع كل شي وعلمهم بالنشره وقدامهم ان بدا عداد البطوله
   * وحمسهم له 🔥»): the cup's buttons and their countdowns show in every town (the control panel's «مين يشوف البطولة» can still close
   * it), a box in the middle of every screen, a line in the chat and in «نشرة الجوف». Only a world that has passed 200 towns (tests: nothing).
   */
  cupLaunch(key) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    const towns = this.sql.exec(`SELECT t.plot FROM plots t JOIN players p ON p.plot = t.plot AND p.name = t.owner WHERE p.banned = 0`).toArray();
    if (towns.length < 200) return;
    const now = vnow(), was = this.cupAccess(), d = this.cupDates();
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, JSON.stringify({ at: now, towns: towns.length, was }));
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('cup_access', ?)", JSON.stringify({ mode: "all", names: was.names || [] }));
    const title = "بدأ العد التنازلي لدوري أبطال الجوف 🏆";
    const text = `أكبر حدث بتاريخ الجوف وصل! تحالفات تتواجه بحرب حقيقية على دياركم، خروج المغلوب لين النهائي، والبطل ياخذ جوايز ولقب يلمع جنب ديرته بالشات طول العمر 👑 شوف زر «البطولة» بديرتك: عليه العداد، وفيه الشرح كامل. ${cupDay(d.ally)} يفتح إنشاء التحالفات (والمؤسس ياخذ ٥٠ «عملة تحالف» هدية)، و${cupDay(d.draw)} تقفل التسجيل وتبدأ القرعة. جهّز دفاعاتك، اختر شريكك، وخل اسم ديرتك يلمع بالذهبي 🔥`;
    for (const { plot } of towns) {
      try { this.war.note(plot, "cuphype", `🏆 ${title} ${text}`, { title, text, ally: d.ally, draw: d.draw, coins: d.coins }, false); } catch { /* the next town still gets it */ }
    }
    const line = `🏆 ${title} ${text}`;
    this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, NULL, '', ?, ?)", DEV_NAME, line, now);
    this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
    try { const message = this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 1").toArray()[0]; this.live({ t: "chat", message }); } catch { /* nobody listening */ }
    this.news("cup", line);
  }
  /**
   * Once (by its meta key): one player may change his name and his town's name once more (the owner's gift, told to
   * nobody else). Found by both words, in his name or his town's ('ابو' and 'أبو' alike); nothing is done unless
   * exactly one player matches.
   */
  renameAgain(key, who, town) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    const n = (t) => String(t || "").replace(/[أإآ]/g, "ا").replace(/\s+/g, "");
    const rows = this.sql.exec("SELECT p.name, p.plot, t.town FROM players p LEFT JOIN plots t ON t.plot = p.plot").toArray();
    const both = (r) => (n(r.name) + "|" + n(r.town)).includes(n(who)) && (n(r.name) + "|" + n(r.town)).includes(n(town));
    let hit = rows.filter(both);
    if (hit.length !== 1) hit = rows.filter((r) => n(r.name).includes(n(who)));
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, JSON.stringify({ at: vnow(), found: hit.map((r) => r.name) }));
    if (hit.length !== 1) return;
    const r = hit[0];
    this.sql.exec("UPDATE players SET renamed = 0 WHERE name = ?", r.name);
    if (r.plot != null) {
      this.sql.exec("UPDATE plots SET renamed = 0 WHERE plot = ?", r.plot);
      try { this.war.note(r.plot, "rename", "✏️ تقدر تغيّر اسمك واسم مدينتك مرة ثانية: من «القائمة ← الإعدادات ← اسمك ومدينتك وحسابك».", {}); } catch { /* the note is a courtesy */ }
    }
  }
  /** A transaction; if it fails (its writes undone), the war storage forgets what it kept in memory (sqlWarDb's damage rows). */
  txn(f) {
    try { return this.ctx.storage.transactionSync(f); } catch (e) { this.war?.db.forget?.(); throw e; }
  }
  /** Called inside the ban transaction. Keep only the moderator's ban record and linked identity hash. */
  purgePlayer(name, reason) {
    const exec = (query, ...values) => this.sql.exec(query, ...values);
    const towns = exec("SELECT plot, town FROM plots WHERE owner = ?", name).toArray();
    const chat = exec("SELECT id, town FROM chat WHERE name = ?", name).toArray();
    const labels = new Set([name, ...towns.map((t) => t.town), ...chat.map((r) => r.town)]);
    for (const { plot } of towns) {
      this.war.updateMedalPlot(plot);
      const key = String(plot);
      const matchOps = "FROM war WHERE tbl = 'op' AND (k1 = ? OR k2 = ?)";
      for (const row of exec(`SELECT DISTINCT CASE WHEN k1 = ? THEN json_extract(data, '$.fromTown') ELSE json_extract(data, '$.toTown') END AS town ${matchOps}`, key, key, key).toArray()) labels.add(row.town);
      exec(`DELETE FROM war WHERE tbl = 'fly' AND id IN (SELECT id ${matchOps})`, key, key);
      exec(`DELETE FROM war WHERE tbl IN ('note', 'req')
        AND coalesce(json_extract(data, '$.op'), json_extract(data, '$.res.op.id')) IN (SELECT id ${matchOps})`, key, key);
      exec(`DELETE FROM war WHERE k1 = ? OR k2 = ?
        OR (tbl = 'note' AND json_extract(data, '$.from') = ?)
        OR (tbl = 'dmg' AND json_extract(data, '$.by') = ?)
        OR (tbl = 'hit' AND json_extract(data, '$.from') = ?)`, key, key, plot, plot, plot);
      this.war.db.forget?.(); // (rows deleted here, not through the war storage)
      exec("DELETE FROM pushq WHERE k IN (SELECT k FROM pushsubs WHERE plot = ?)", plot);
      for (const table of ["pushsubs", "citizen_support_push", "reports", "wnews"]) exec(`DELETE FROM ${table} WHERE plot = ?`, plot);
      exec("DELETE FROM comments WHERE code = ?", `w${plot}`);
      exec("DELETE FROM plots WHERE plot = ? AND owner = ?", plot, name);
    }
    for (const label of labels) if (label) {
      const mention = `«${label}»`;
      exec("DELETE FROM wnews WHERE kind IN ('town', 'move', 'rename', 'removed', 'era', 'pop', 'restart', 'war', 'truce', 'peace', 'hit', 'intercept') AND instr(text, ?) > 0", mention);
      exec("DELETE FROM pushq WHERE tag GLOB 'war-*' AND instr(body, ?) > 0", mention);
      // Keep other players' charges and their sequence numbers, with the removed town's name stripped.
      exec("UPDATE war SET data = json_set(data, '$.why', ?) WHERE tbl = 'charge' AND json_extract(data, '$.why') = ?", "تشغيل عملية على مدينة محذوفة", `تشغيل عملية على ${mention}`);
    }
    for (const table of ["chat", "feedback", "namefix", "handoff", "keys", "playday"]) exec(`DELETE FROM ${table} WHERE name = ?`, name);
    for (const table of ["moves", "backups", "awayfix"]) exec(`DELETE FROM ${table} WHERE owner = ?`, name);
    exec("DELETE FROM comments WHERE author = ?", name);
    exec("DELETE FROM reports WHERE by = ?", name);
    exec(`UPDATE players SET banned = 1, purged = 1, ban_reason = ?, plot = NULL, secret = NULL,
      recovery = NULL, created = 0, played = 0, renamed = 0, chat_warned = 0, chat_muted_until = 0 WHERE name = ?`, reason, name);
    return { plots: towns.map((t) => t.plot), chatIds: chat.map((r) => r.id) };
  }
  async alarm() {
    if (FROZEN.at) return; // frozen: nothing moves
    try { this.war.settle(); } catch { /* the next request settles it */ }
    if (WORLD_OPEN) {
      const now = vnow();
      this.payCitizenSupport(now);
      await this.flushCitizenSupport(now);
    }
    try { this.remind(); } catch { /* next time */ }
    try { this.namefixSweep(); } catch { /* next time */ }
    try { this.cupSweep(); } catch (e) { console.warn("cup", e); }
    await this.flush();
    await this.armWar();
  }
  /** The war log changed (a strike, a war, its end): one hint to every open game within a second, the towns gathered
   * (a salvo is one hint, not ten). The open log, the ranking and «تابع» ask then, instead of every 15–20 s. Hidden
   * towns are never named. */
  feedHint(plots = []) {
    const f = this.feedSoon || (this.feedSoon = { plots: new Set(), t: 0 });
    for (const p of plots) f.plots.add(p);
    if (f.t) return;
    f.t = setTimeout(() => {
      f.t = 0;
      let hid = new Set(); try { hid = this.hiddenPlots(); } catch { /* none hidden */ }
      const list = [...f.plots].filter((p) => !hid.has(p)); f.plots.clear();
      try { this.live({ t: "feed", plots: list }); } catch { /* nobody listening */ }
    }, 1000);
  }
  /** Tell every open game (or only the town at plot) that something changed. */
  live(msg, plot = null) {
    const text = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (plot != null && ws.deserializeAttachment()?.plot !== plot) continue;
      try { ws.send(text); } catch { /* closing */ }
    }
  }

  /**
   * Every request, timed: a slow one (over 5 s), a failed one or a server error goes to the Worker's log
   * (Cloudflare ← Workers ← rafaya ← Logs) with its path and time only, no body and no headers.
   * Added 12 Dec 2026: a phone got «ما قدرت أوصل للسيرفر» while the server showed no error.
   */
  async fetch(request) {
    const t0 = Date.now();
    let res = null, err = null;
    try { res = await this.serve(request); return res; } catch (e) { err = e; throw e; } finally {
      const ms = Date.now() - t0;
      if (err || ms > 5000 || (res && res.status >= 500)) {
        try { console.warn(JSON.stringify({ slow: new URL(request.url).pathname, ms, status: res ? res.status : 0, err: err ? String(err.message || err).slice(0, 200) : undefined })); } catch { /* the log never stops a request */ }
      }
    }
  }

  async serve(request) {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean); // ["api", ...]
    try { this.schedTick(); } catch { /* next time */ }
    if (parts[1] === "maint") return json({ on: !!this.maint }); // the front asks before serving the game's page
    if (parts[1] === "world" && parts[2] === "live" && ((WORLD_OPEN && !FREEZE) || this.env?.WAR_TEST === "1")) return this.liveSocket(request);
    if (parts[1] === "move") { try { return await this.move(request, parts[2]); } catch (e) { return json({ error: String(e.message || e) }, 500); } }
    if (parts[1] === "admin") {
      try {
        const logBody = request.method === "POST" && !["login", "seen", "helper", "cup"].includes(parts[2]) ? await request.clone().json().catch(() => null) : null;
        const res = await this.admin(request, parts.slice(2));
        if (logBody && res.ok) { const out = await res.clone().json().catch(() => ({})); if (!out.error) try { this.adminLog(parts[2], logBody); } catch { /* the log never stops a change */ } }
        if (res.ok) {
          res.headers.set("x-rafaya-world-now", String(vnow()));
          res.headers.set("x-rafaya-world-pauses", JSON.stringify(FROZEN.pauses));
        }
        await this.flush();
        return res;
      } catch (e) { return json({ error: String(e.message || e) }, 500); }
    }
    try {
      if (parts[1] === "world") { const res = await this.world(request, parts.slice(2)); await this.flush(); if (request.method === "POST") await this.armWar(); return res; }
      return json({ error: "not found" }, 404);
    } catch (e) {
      // logged (16 Dec 2026): a request that broke here reached the phone as «ما قدرت أوصل للسيرفر» and left no trace
      try { console.warn(JSON.stringify({ broke: url.pathname, err: String(e?.stack || e?.message || e).slice(0, 600) })); } catch { /* the log never stops a request */ }
      return json({ error: "bad request" }, 400);
    }
  }

  // ---------- «دوري أبطال الجوف» on the game's server (the owner, 18 Dec 2026: «ابي اشوف شلون اللعبه فعلا عشان اعرف وش ناقص») ----------
  // The season (src/cup, copied from the branch «دوري-أبطال-الجوف») kept in one row; real towns only. Hidden from players until the
  // owner opens it from the control panel («🏆 البطولة» ← مين يشوف البطولة): the developer's town only, some names, or everyone.
  cupCore() {
    if (this.cup) return this.cup;
    this.sql.exec("CREATE TABLE IF NOT EXISTS cup (k TEXT PRIMARY KEY, v TEXT)");
    setCupModeration(this.moderation); // the game's own word filter (building another one takes seconds)
    this.cup = createCupCore({
      initial: { real: true, name: "الموسم الأول", dev: "u" + DEV_PLOT }, // dev: «رجّع ديرتي جديدة» in the console
      load: () => { const r = this.sql.exec("SELECT v FROM cup WHERE k = 'season'").toArray()[0]; try { return r ? JSON.parse(r.v) : null; } catch { return null; } },
      persist: (text) => this.sql.exec("INSERT OR REPLACE INTO cup (k, v) VALUES ('season', ?)", text),
    });
    return this.cup;
  }
  /** The cup's matches in the war: score the running ones (only: just these), and repair and pay the finished ones (once each). */
  cupSweep(only = null) {
    const core = this.cupCore();
    if (!only) this.cupSweptAt = Date.now();
    for (const m of core.realMatches()) {
      if (m.status === "live" && (!only || only.has(m.id))) { const sc = this.war.cupScore(m); core.setLoss(m.id, sc.loss, sc.stops, sc.towns, sc.shots); }
    }
    for (const m of core.realMatches()) {
      if (m.status === "finished") { const info = this.war.cupEnd(m); core.markRepaired(m.id, info); }
    }
    // the season's prizes, each town once (the war server keeps which it paid; the season marks it sent)
    for (const o of core.pendingPayouts()) {
      this.txn(() => {
        const r = this.war.cupPrize(o);
        if (r.money) this.sql.exec("UPDATE plots SET money = money + ? WHERE plot = ?", r.money, o.plot);
        core.markPayout(o.key);
      });
    }
  }
  cupAccess() {
    const row = this.sql.exec("SELECT value FROM meta WHERE key = 'cup_access'").toArray()[0];
    try { const a = JSON.parse(row?.value || "null"); if (a && ["dev", "list", "all"].includes(a.mode)) return { mode: a.mode, names: Array.isArray(a.names) ? a.names : [] }; } catch { /* the default */ }
    return { mode: "dev", names: [] };
  }
  cupOpen(name, plot) {
    if (plot == null) return false;
    if (plot === DEV_PLOT) return true;
    const a = this.cupAccess();
    return a.mode === "all" || (a.mode === "list" && a.names.includes(name));
  }
  /**
   * The cup's two dates (the owner, 19 Dec 2026: «أنشئ تحالفك بيوم … الأحد» and «بداية القرعة يوم الثلوث، القرعة وتقفل التسجيل»): when
   * alliances open (before it only the developer's town can make or join one) and when registration closes and the draw is held (the
   * developer still closes it and draws from the console); both counted down on the game's two buttons.
   * Default: Sunday 27 Dec 2026 and Tuesday 29 Dec 2026, 8:00 PM Saudi time. The control panel changes them (meta `cup_dates`).
   */
  cupDates() {
    const row = this.sql.exec("SELECT value FROM meta WHERE key = 'cup_dates'").toArray()[0];
    const d = { ally: Date.UTC(2026, 11, 27, 17), draw: Date.UTC(2026, 11, 29, 17) };
    let coins = 0;
    try { const a = JSON.parse(row?.value || "null"); if (a?.ally > 0) d.ally = a.ally; if (a?.draw > 0) d.draw = a.draw; if (a?.coins > 0) coins = a.coins; } catch { /* the default */ }
    // «عملة التحالف»: the bot's link lights up the night before alliances open («لين الليله اللي قبل انشاء التحالف بيوم»)
    d.coins = coins || d.ally - 24 * 3600000;
    return d;
  }
  /**
   * A real town as the season sees it: its owner, its numbers, its military buildings (and its biggest others), its war account.
   * light: a town in no alliance (every player who opens the game once the cup is open to all) keeps no buildings, so the season's
   * one row stays small; its whole record comes when it makes, joins or asks to join an alliance, and every 10 minutes after.
   */
  cupRecord(name, plot, light = false) {
    const t = this.sql.exec("SELECT town, pop, era, money, snapshot FROM plots WHERE plot = ?", plot).toArray()[0] || {};
    const a = this.war.acct(plot), list = [];
    if (!light) try {
      const s = unpack(t.snapshot);
      s.tiles.forEach((tile, i) => { const b = tile.b; if (b && b.id !== "decopart" && B[b.id]) list.push({ x: i % MAP_SIZE, y: Math.floor(i / MAP_SIZE), id: b.id, lvl: b.lvl || 0, ...(b.wd ? { wd: b.wd } : {}), ...(b.flat ? { flat: true } : {}) }); });
    } catch { /* a town with no save yet */ }
    const mil = light ? [] : list.filter((b) => B[b.id].cat === "mil"), rest = light ? [] : list.filter((b) => B[b.id].cat !== "mil").sort((x, y) => y.lvl - x.lvl).slice(0, 200);
    const air = a.air?.planes || {}, navy = a.port?.navy || {};
    return { id: "u" + plot, name, city: t.town || name, plot, era: t.era || 0, pop: t.pop || 0, money: Math.max(0, t.money || 0), income: 0,
      buildings: [...mil, ...rest], arsenal: { ...a.arsenal }, planes: { spit: air.spit ? 1 : 0, f15: air.f15 ? 1 : 0, b52: air.b52 ? 1 : 0 },
      navy, fortUp: a.fortUp || 0, victories: a.stats?.wins || 0, defeats: 0 };
  }
  /**
   * «رسمة المواجهة» with the towns' own look (the owner, 19 Dec 2026: «ابي منك شي … حطها بالتجربة»): a cup town's whole layout,
   * as public as /api/world/town/PLOT, packed small: per tile 3 characters (its building in `ids`, 2 base-64 characters, then
   * its level or "_" for none), the ground (`terr`, a letter a tile), and the war's damage as the server has it now (`dmg`).
   */
  cupPlan(plot) {
    const core = this.cupCore();
    if (!core.hasPlayer("u" + plot)) return { status: 404, reply: { error: "مو من مدن البطولة" } };
    const t = this.sql.exec("SELECT updated, snapshot FROM plots WHERE plot = ?", plot).toArray()[0];
    if (!t) return { status: 404, reply: { error: "ما لقينا الديرة" } };
    const memo = (this.cupPlans ||= new Map()), was = memo.get(plot);
    let base = was?.updated === t.updated ? was.base : null;
    if (!base) {
      const D = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", ids = [], at = new Map(), spans = {}, roads = [];
      let tiles = "", terr = "";
      try {
        const s = unpack(t.snapshot);
        for (let i = 0; i < MAP_SIZE * MAP_SIZE; i++) {
          const tile = s.tiles[i] || {}, b = tile.b;
          terr += String(tile.t || "s")[0];
          if (!b || b.id === "decopart" || !B[b.id]) { tiles += "..."; continue; }
          if (!at.has(b.id)) { at.set(b.id, ids.length + 1); ids.push(b.id); if (B[b.id].span > 1) spans[b.id] = B[b.id].span; if (B[b.id].cat === "road") roads.push(b.id); }
          const n = at.get(b.id);
          tiles += D[n >> 6] + D[n & 63] + String(Math.min(9, b.lvl || 0));
        }
      } catch { tiles = ""; }
      base = { size: MAP_SIZE, ids, spans, roads, tiles, terr };
      memo.set(plot, { updated: t.updated, base });
      if (memo.size > 16) memo.delete(memo.keys().next().value);
    }
    const dmg = this.war.db.list("dmg", { k1: String(plot), limit: 10000 }).map((d) => [d.x, d.y, Math.round(d.wd || 0), d.flat ? 1 : 0]);
    return { status: 200, reply: { plot, ...base, dmg, at: Date.now() } };
  }
  cupRequest(req) {
    const post = req?.method === "POST", path = String(req?.path || "");
    return { method: post ? "POST" : "GET", path: ["/api/state", "/api/action", "/api/live"].includes(path) ? path : "/api/none",
      query: new URLSearchParams(String(req?.query || "").slice(0, 400)), type: post ? "application/json" : "", text: String(req?.text || "").slice(0, 24000) };
  }
  /** His town in the season, refreshed every 10 min: light (no buildings) until he is in an alliance or about to be (full). */
  cupSee(name, plot, full) {
    const core = this.cupCore(), id = "u" + plot, seen = (this.cupSeen ||= new Map()), was = seen.get(id);
    full ||= !!core.teamUp(plot);
    if (!core.hasPlayer(id) || !was || Date.now() - was.at > 600000 || (full && was.light)) { core.upsertPlayer(this.cupRecord(name, plot, !full)); seen.set(id, { at: Date.now(), light: !full }); }
  }
  /** A player: { open, dates, coin, gate } on its own; with req, the season's answer as he sees it. */
  cupWorld(name, me, body) {
    if (!this.cupOpen(name, me.plot)) return json({ open: false });
    if (body.coin) return this.cupCoinBuy(me.plot, String(body.coin));
    if (!body.req) { // the game's light look (its buttons, the coins): his town is put in the season too, so alliances find him
      let gate = null; try { this.cupSee(name, me.plot, false); gate = this.cupCore().gateOf(me.plot); } catch (e) { console.warn("cup", e); }
      return json({ open: true, dates: this.cupDates(), now: Date.now(), coin: this.cupCoin(me.plot), gate });
    }
    if (String(body.req.path || "") === "/api/plan") return json(this.cupPlan(+new URLSearchParams(String(body.req.query || "")).get("plot") || 0));
    const core = this.cupCore(), id = "u" + me.plot, rq = this.cupRequest(body.req);
    let a = ""; if (rq.method === "POST") { try { a = JSON.parse(rq.text).action; } catch { /* not an action */ } }
    this.cupSee(name, me.plot, CUP_ALLY_ACTIONS.has(a));
    // the matches' scores: at most every 15 s from the players' pages (the centre asks every 4 s); a strike scores its match at once
    if (Date.now() - (this.cupSweptAt || 0) >= 15000) { try { this.cupSweep(); } catch (e) { console.warn("cup", e); } }
    if (a && me.plot !== DEV_PLOT && Date.now() < this.cupDates().ally) { // alliances open on their day (the developer's town tries before)
      if (CUP_ALLY_ACTIONS.has(a)) return json({ status: 403, reply: { error: "إنشاء التحالفات يفتح " + cupDay(this.cupDates().ally) } });
    }
    const [status, reply] = core.handleAs({ player: id, play: true }, rq);
    if (status === 200 && a === "teamChat") { try { this.cupChatKeep(me.plot); } catch (e) { console.warn("cup chat", e); } } // kept for the owner
    if (status === 200 && a === "teamCreate") { try { this.war.allyCoinFounder(me.plot); } catch (e) { console.warn("cup coin", e); } } // «عملة التحالف»: the founder's 50
    return json({ status, reply });
  }
  /**
   * The cup alliances' chats (the owner, 19 Dec 2026: «اقدر اشوف المحادثات بين المتحالفين صح؟» → «خل الرسايل تنحفظ»): each line a town
   * writes is kept here for good (the season keeps only the last 60 and drops them when a member leaves or a new season starts).
   */
  cupChatTable() { this.sql.exec("CREATE TABLE IF NOT EXISTS cupchat (id INTEGER PRIMARY KEY AUTOINCREMENT, team TEXT, name TEXT, color TEXT, members TEXT, plot INTEGER, text TEXT, target INTEGER, at INTEGER)"); }
  cupChatKeep(plot) {
    const r = this.cupCore().lastChat(plot);
    if (!r) return;
    this.cupChatTable();
    const m = r.msg, target = /^u\d+$/.test(String(m.target || "")) ? +String(m.target).slice(1) : null;
    this.sql.exec("INSERT INTO cupchat (team, name, color, members, plot, text, target, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      r.team.id, r.team.name || "", r.team.color || "", JSON.stringify(r.team.members), plot, String(m.text || "").slice(0, 400), target, m.at || Date.now());
  }
  /** For «🤝 شات التحالفات»: every cup alliance with all its kept lines (and the season's lines from before they were kept). */
  cupChats() {
    this.cupChatTable();
    const face = (p) => ({ plot: p, town: this.war.townName(p) || "", owner: this.war.townRow?.(p)?.owner || this.sql.exec("SELECT owner FROM plots WHERE plot = ?", p).toArray()[0]?.owner || "" });
    const groups = new Map(), seen = new Set();
    const group = (id, name, color, members, live) => {
      if (!groups.has(id)) groups.set(id, { id, name, color, members: new Set(), live, lines: [] });
      const g = groups.get(id); members.forEach((x) => g.members.add(x)); if (live) { g.live = true; g.name = name || g.name; } return g;
    };
    let live = [];
    try { live = this.cupCore().teamChats(); } catch { /* no season */ }
    const liveIds = new Set(live.map((t) => t.id));
    for (const r of this.sql.exec("SELECT * FROM cupchat ORDER BY at").toArray()) {
      let mem = []; try { mem = JSON.parse(r.members) || []; } catch { /* none */ }
      group(r.team, r.name, r.color, mem, false).lines.push({ plot: r.plot, text: r.text, target: r.target, at: r.at });
      seen.add(`${r.plot}:${r.at}`);
    }
    for (const t of live) {
      const g = group(t.id, t.name, t.color, t.members, true);
      for (const m of t.chat) { const plot = +String(m.by).slice(1); if (!Number.isInteger(plot) || seen.has(`${plot}:${m.at}`)) continue;
        g.lines.push({ plot, text: m.text, target: /^u\d+$/.test(String(m.target || "")) ? +String(m.target).slice(1) : null, at: m.at }); }
    }
    return [...groups.values()].map((g) => {
      g.lines.sort((x, y) => x.at - y.at);
      return { id: g.id, name: g.name, color: g.color, live: liveIds.has(g.id), members: [...g.members].map(face), last: g.lines.at(-1)?.at || 0,
        lines: g.lines.map((l) => ({ ...face(l.plot), text: l.text, at: l.at, ...(l.target ? { target: this.war.townName(l.target) || "" } : {}) })) };
    }).sort((x, y) => y.last - x.last);
  }
  /** «عملة التحالف» as a player sees it: his coins, his alliance's two upgrades, the prices, the bot's link. */
  cupCoin(plot) {
    let team = null; try { team = this.cupCore().teamUp(plot); } catch { /* no season */ }
    return { n: this.war.allyCoins(plot), team, ...ALLY_COIN, bot: "https://t.me/GamesVamosbot" };
  }
  /** Spend coins: "atk" / "def" = the alliance's next level, "money" = a million riyals. */
  cupCoinBuy(plot, what) {
    const P = ALLY_COIN, core = this.cupCore(), fail = (error) => json({ error, coin: this.cupCoin(plot) }, 400);
    if (what === "money") {
      if (this.war.allyCoins(plot) < P.moneyCost) return fail(`تحتاج ${P.moneyCost} عملة للمليون`);
      this.txn(() => { const r = this.war.allyCoinMoney(plot); if (r.money) this.sql.exec("UPDATE plots SET money = money + ? WHERE plot = ?", r.money, plot); });
      return json({ ok: true, money: P.money, coin: this.cupCoin(plot) });
    }
    if (what !== "atk" && what !== "def") return fail("وش تبي تطوّر؟");
    const t = core.teamUp(plot);
    if (!t) return fail("أنشئ تحالفك أول، بعدين تطوّره");
    const lvl = t[what];
    if (lvl >= P.up.length) return fail("وصلت لأعلى مستوى");
    const cost = P.up[lvl];
    if (this.war.allyCoins(plot) < cost) return fail(`تحتاج ${cost} عملة، عندك ${this.war.allyCoins(plot)}`);
    this.txn(() => { this.war.addAllyCoin(plot, -cost, `${what === "atk" ? "هجوم" : "دفاع"} التحالف +${(lvl + 1) * P.step}٪`, false); core.raiseUp(plot, what); });
    return json({ ok: true, coin: this.cupCoin(plot) });
  }
  /** The owner's control panel: who sees the cup, and the season as its control room. */
  cupAdmin(body) {
    if (body.dates) {
      const ok = (v) => Number.isFinite(+v) && +v > Date.UTC(2026, 0, 1) && +v < Date.UTC(2030, 0, 1);
      if (!ok(body.dates.ally) || !ok(body.dates.draw) || (body.dates.coins != null && !ok(body.dates.coins))) return json({ error: "راجع التواريخ" }, 400);
      const d = { ally: Math.round(+body.dates.ally), draw: Math.round(+body.dates.draw), ...(body.dates.coins != null ? { coins: Math.round(+body.dates.coins) } : {}) };
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('cup_dates', ?)", JSON.stringify(d));
      try { this.adminLog("cup", { dates: d }); } catch { /* the log never stops a change */ }
      return json({ dates: this.cupDates() });
    }
    if (body.access) {
      const mode = ["dev", "list", "all"].includes(body.access.mode) ? body.access.mode : "dev";
      const names = [...new Set((Array.isArray(body.access.names) ? body.access.names : []).map((n) => clean(n, 16)).filter(Boolean))].slice(0, 200);
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('cup_access', ?)", JSON.stringify({ mode, names }));
      try { this.adminLog("cup", { access: mode, names: names.length }); } catch { /* the log never stops a change */ }
      return json({ access: this.cupAccess() });
    }
    if (String(body.req?.path || "") === "/api/plan") return json(this.cupPlan(+new URLSearchParams(String(body.req.query || "")).get("plot") || 0));
    const req = this.cupRequest(body.req);
    try { this.cupSweep(); } catch (e) { console.warn("cup", e); }
    const [status, reply] = this.cupCore().handleAs({ admin: true, room: true }, req);
    if (req.method === "POST" && status === 200) { try { const a = JSON.parse(req.text); this.adminLog("cup", { action: a.action, player: a.body?.player, team: a.body?.team }); } catch { /* fine */ } }
    return json({ status, reply, access: this.cupAccess(), dates: this.cupDates() });
  }

  /** A player's name changes everywhere it is kept. */
  renamePlayer(name, newName) {
    this.sql.exec("UPDATE players SET name = ? WHERE name = ?", newName, name);
    for (const [tbl, col] of [["plots", "owner"], ["moves", "owner"], ["backups", "owner"], ["awayfix", "owner"], ["keys", "name"], ["handoff", "name"], ["chat", "name"], ["feedback", "name"], ["playday", "name"], ["comments", "author"], ["reports", "by"]]) this.sql.exec(`UPDATE ${tbl} SET ${col} = ? WHERE ${col} = ?`, newName, name);
  }
  /** Is this town name already used in al-Jouf (by another plot)? */
  nameTaken(town, plot = -1) {
    const key = townNameKey(town);
    return this.sql.exec("SELECT plot, town FROM plots").toArray().some((t) => t.plot !== plot && townNameKey(t.town) === key);
  }
  // ---------- moving the game's saves into the iPhone's home-screen app ----------
  async move(request, action) {
    if (request.method !== "POST") return json({ error: "post" }, 405);
    const body = await request.json().catch(() => ({})), now = vnow();
    this.sql.exec("DELETE FROM moves WHERE at < ?", now - 7 * 86400000);
    let owner = null;
    if ((action === "put" || action === "backup") && body.account != null) {
      const player = await this.playerWithKey(clean(body.account.name, 16), body.account.secret);
      if (!player || player.banned) return json({ error: "ما تقدر تسوي نسخة بهالحساب" }, 403);
      owner = player.name;
    }
    if (action === "put") { // Safari: a fresh copy (the old token, if given, is replaced)
      const data = String(body.data || "");
      if (!data || data.length > 1800000) return json({ error: "كبير" }, 413);
      if (body.old) this.sql.exec("DELETE FROM moves WHERE token = ?", String(body.old).replace(/[^a-f0-9]/g, "").slice(0, 32));
      const token = makeSecret();
      let code; do { code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)); } while (this.sql.exec("SELECT 1 FROM moves WHERE code = ?", code).toArray().length);
      this.sql.exec("INSERT INTO moves (token, data, at, code, owner) VALUES (?, ?, ?, ?, ?)", token, data, now, code, owner);
      return json({ token, code });
    }
    if (action === "backup") { // a short code for this town's copy (the same phone asking again replaces its last one)
      const data = String(body.data || "");
      if (!data || data.length > 1800000) return json({ error: "كبير" }, 413);
      const old = String(body.old || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L: easy to read and type
      const code = this.txn(() => {
        this.sql.exec("DELETE FROM backups WHERE at < ?", now - 60 * 86400000);
        let next;
        do { next = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => abc[b % abc.length]).join(""); }
        while (this.sql.exec("SELECT 1 FROM backups WHERE code = ?", next).toArray().length);
        this.sql.exec("INSERT INTO backups (code, data, at, owner) VALUES (?, ?, ?, ?)", next, data, now, owner);
        if (old) this.sql.exec("DELETE FROM backups WHERE code = ?", old);
        return next;
      });
      return json({ code });
    }
    if (action === "restore") { // the copy behind a short code (it stays, so it works again on another phone)
      this.backupFails = this.backupFails.filter((t) => now - t < 60000);
      if (this.backupFails.length > 30) return json({ error: "محاولات كثير، جرّب بعد دقيقة" });
      const code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      const row = code.length === 8 ? this.sql.exec("SELECT data FROM backups WHERE code = ? AND at >= ?", code, now - 60 * 86400000).toArray()[0] : null;
      if (!row) { this.backupFails.push(now); return json({ error: "الكود غلط أو انتهى (يبقى ٦٠ يوم)" }); }
      return json({ data: row.data });
    }
    if (action === "take") { // the home-screen app: the copy, once (by the link's token, or the 6-digit code typed)
      const raw = String(body.token || body.code || ""), byCode = raw.replace(/\D/g, "").length === 6 && raw.length <= 8;
      if (byCode) {
        this.moveFails = this.moveFails.filter((t) => now - t < 60000);
        if (this.moveFails.length > 30) return json({ error: "محاولات كثير، جرّب بعد دقيقة" });
      }
      const row = byCode ? this.sql.exec("SELECT token, data, at FROM moves WHERE code = ?", raw.replace(/\D/g, "")).toArray()[0]
        : this.sql.exec("SELECT token, data, at FROM moves WHERE token = ?", raw.replace(/[^a-f0-9]/g, "").slice(0, 32)).toArray()[0];
      if (!row || (byCode && now - row.at > 86400000)) { if (byCode) this.moveFails.push(now); return json({ error: "gone" }); }
      this.sql.exec("DELETE FROM moves WHERE token = ?", row.token);
      return json({ data: row.data });
    }
    return json({ error: "not found" }, 404);
  }

  /** Once: the owner's notice before the war (too long for the chat), into the bulletin for everyone. */
  warMoveNotice() {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = 'notice_war_move_v1'").toArray().length) return;
    this.news("admin", "📢 إعلان من الإدارة ⚔️ ساعة الصفر فجر السبت الساعة ٢، وبعدها تنفتح الحرب للكل 🔥 • 📍 انتبهوا للجيران: كل ما كانت المدينة قريبة منك ضرباتها توصلك أسرع (صاروخ الجار ١٢ ثانية، والمسيّرة ٢٥ ثانية) • 🚚 عشان كذا عطيناكم نقلة ببلاش قبل الحرب، حتى اللي نقل قبل: افتح خريطة الجوف ← اضغط أي أرض فاضية ← «انقل مدينتك هنا»، وكل شي ينتقل معك. واللي مرتاح بديرته يبقى فيها بكيفه 👍 • 🛡️ جهّزوا من الحين: مركز القيادة العسكرية وبطارية دفاع جوي ورادار، عبّوا الصواريخ الاعتراضية، فعّلوا النائب، ودرع الحماية يحميكم ٣ أيام (وإذا خلص ينفتح لكم بعد ٤ أيام) • 📖 كل القوانين في زر «الدليل» تحت «القيادة». بالتوفيق للجميع 🤝🏆", null, null, false);
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('notice_war_move_v1', '1')");
  }
  /**
   * Once: the military count by stage (بلدة ٣ … الحاضرة الكبرى ١١). The buildings over it go (the town's game removes
   * them when it reads the note) and their worth comes back one and a half times, in the middle of the screen.
   */
  milTrim() {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = 'mil_trim_v1'").toArray().length) return;
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('mil_trim_v1', '1')"); // first: never paid twice
    for (const r of this.sql.exec("SELECT plot, snapshot FROM plots WHERE snapshot != ''").toArray()) {
      const t = snapBuildings(r.snapshot), plan = milTrimPlan(t.list, t.era);
      if (!plan.remove.length) continue;
      const names = plan.remove.map((b) => B[b.id].name).join("، ");
      this.war.fine(r.plot, -plan.refund, "refund", `🎖️ النظام الجديد: ${ERAS[t.era]?.name || ""} تبني ${plan.max} مباني عسكرية. شلنا الزايد (${names}) ورجّعنا لك قيمته ومرة ونص: ${plan.refund.toLocaleString("en-US")} ريال.`, "miltrim", { amount: plan.refund, max: plan.max, era: t.era, trim: plan.remove.map(({ x, y, id, lvl }) => ({ x, y, id, lvl })) });
    }
  }
  /**
   * Once (the owner, 28 Nov 2026): the fortress and the destructive weapons now cost more for bigger towns. Everyone
   * who bought them at the first prices gets them taken off and every riyal back, with a notice, to buy again or not.
   */
  heavyReset() {
    const key = "heavy_reset_v1";
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests)
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow())); // first: never paid twice
    for (const r of this.sql.exec("SELECT plot, snapshot FROM plots WHERE snapshot != ''").toArray()) {
      const t = snapBuildings(r.snapshot), forts = t.list.filter((b) => b.id === "fortdef");
      const a = this.war.acct(r.plot), heavy = ["quake", "storm"].filter((w) => (a.arsenal[w] || 0) > 0);
      if (!forts.length && !heavy.length) continue;
      let refund = forts.reduce((n, b) => n + milValue(b.id, b.lvl), 0);
      const what = [];
      if (forts.length) what.push(`${forts.length > 1 ? `${forts.length} ` : ""}منظومة الحصن`);
      for (const w of heavy) { refund += a.arsenal[w] * WEAPONS[w].price; what.push(`${a.arsenal[w]} ${WEAPONS[w].name}`); a.arsenal[w] = 0; }
      if (heavy.length) this.war.saveAcct(r.plot, a);
      this.war.fine(r.plot, -refund, "refund", `🏰 الأسعار الجديدة: «منظومة الحصن» والأسلحة المدمّرة صار سعرها حسب مرحلة المدينة. شلنا اللي عندك (${what.join("، ")}) ورجّعنا لك كل ريال دفعته: ${refund.toLocaleString("en-US")} ريال. تقدر تشتريها من جديد بالأسعار الجديدة إذا تبي.`, "miltrim", { amount: refund, reset: true, trim: forts.map(({ x, y, id, lvl }) => ({ x, y, id, lvl })) });
      this.sql.exec("UPDATE plots SET money = money + ? WHERE plot = ?", refund, r.plot);
    }
  }
  /**
   * Once (the owner, 28 Nov 2026): at most 150 drones, 150 missiles and 150 interceptors. What is over goes back for
   * its price (the destructive weapons always stay, inside the 150), with a notice on the screen.
   */
  stockTrim() {
    const key = "stock_trim_v1";
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests)
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow())); // first: never paid twice
    const ar = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
    for (const row of this.war.db.list("acct", {})) {
      const plot = Number(row.plot); if (!Number.isFinite(plot)) continue;
      const a = this.war.acct(plot), plan = stockTrimPlan(a.arsenal);
      if (!plan.refund) continue;
      for (const [w, n] of Object.entries(plan.take)) a.arsenal[w] -= n;
      this.war.saveAcct(plot, a);
      const what = Object.entries(plan.take).map(([w, n]) => `${ar(n)} ${w === "intc" ? "صاروخ اعتراضي" : WEAPONS[w].name}`).join("، ");
      this.war.fine(plot, -plan.refund, "refund", `🎖️ صار الحد ١٥٠ صاروخ و١٥٠ مسيّرة و١٥٠ صاروخ اعتراضي (والأسلحة المدمّرة من ضمن الـ١٥٠ وما تنشال). شلنا الزايد (${what}) ورجّعنا لك قيمته كاملة: ${plan.refund.toLocaleString("en-US")} ريال.`, "miltrim", { amount: plan.refund, reset: true, title: "حد المخزون الجديد", trim: [] });
      this.sql.exec("UPDATE plots SET money = money + ? WHERE plot = ?", plan.refund, plot);
    }
  }
  /**
   * Once (the owner, 28 Nov 2026): the money given back for the stock over 150 came to too much for some. Half of it
   * is taken back, quietly (a line in the town's money log, no notice on the screen).
   */
  stockTrimHalf() {
    const key = "stock_trim_half_v1";
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    if (!this.sql.exec("SELECT 1 FROM meta WHERE key = 'stock_trim_v1'").toArray().length) return; // the trim not done here (tests, a new world)
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    for (const row of this.war.db.list("acct", {})) {
      const plot = Number(row.plot); if (!Number.isFinite(plot)) continue;
      const got = this.war.db.list("note", { k1: String(plot) }).filter((n) => n.kind === "miltrim" && n.title === "حد المخزون الجديد").reduce((n, x) => n + (x.amount || 0), 0);
      const half = Math.floor(got / 2);
      if (half <= 0) continue;
      const a = this.war.acct(plot);
      this.war.charge(plot, a, half, "تصحيح: نص مبلغ إرجاع المخزون");
      this.war.saveAcct(plot, a);
      this.sql.exec("UPDATE plots SET money = money - ? WHERE plot = ?", half, plot);
    }
  }
  /** Once per key: a notification on every phone that has them on (the owner's announcement). */
  pushAllOnce(key, title, body) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests)
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    for (const { plot } of this.sql.exec("SELECT DISTINCT plot FROM pushsubs WHERE plot IS NOT NULL").toArray()) this.push(plot, title, body, key, true);
    try { this.ctx.waitUntil(this.flush()); } catch { /* sent with the next request */ }
  }
  /**
   * Once (the owner, 28 Nov 2026): these towns were flattened while the destructive weapons were cheap. Every building
   * that fell to rubble stands again (rubble still there: its row goes; rubble already cleared: the town's game puts the
   * building back on its empty land), and what they paid to clear rubble comes back. Quietly: no apology on screen.
   */
  rubbleRestore(key, towns) {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = ?", key).toArray().length) return;
    if (!this.sql.exec("SELECT 1 FROM players LIMIT 1").toArray().length) return; // a brand-new world (tests)
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, String(vnow()));
    for (const { plot } of this.sql.exec(`SELECT plot FROM plots WHERE town IN (${towns.map(() => "?").join(",")})`, ...towns).toArray()) {
      const back = [];
      for (const r of this.war.db.list("dmg", { k1: String(plot), limit: 10000 })) {
        if (!r.flat) continue;
        if (r.clr && vnow() >= r.clr.end) back.push({ x: r.x, y: r.y, id: r.bid, lvl: r.lvl || 0 }); // cleared: the land is empty now
        this.war.db.del("dmg", `${plot}:${r.x}:${r.y}`);
      }
      const paid = this.war.db.list("charge", { k1: String(plot) }).filter((c) => c.amount > 0 && String(c.why || "").startsWith("شيل ركام")).reduce((n, c) => n + c.amount, 0);
      const a = this.war.acct(plot);
      if (paid > 0) { this.war.charge(plot, a, -paid, "refund"); this.sql.exec("UPDATE plots SET money = money + ? WHERE plot = ?", paid, plot); }
      this.war.saveAcct(plot, a);
      if (back.length) this.war.note(plot, "rubbleback", "🏗️ رجعت مبانيك اللي انهدمت.", { put: back }, false);
      try { this.live({ t: "war" }, plot); } catch { /* not connected */ }
    }
  }
  /** Once: the shield became three real days (then four to rest): the notice already in the bulletin says so too. */
  shieldNoticeFix() {
    if (this.sql.exec("SELECT 1 FROM meta WHERE key = 'notice_shield_v2'").toArray().length) return;
    this.sql.exec("UPDATE wnews SET text = replace(text, 'ودرع الحماية يحميكم أسبوع (مرة كل ٣ أسابيع)', 'ودرع الحماية يحميكم ٣ أيام (وإذا خلص ينفتح لكم بعد ٤ أيام)') WHERE kind = 'admin'");
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('notice_shield_v2', '1')");
  }

  /**
   * ساعة الصفر: when the wars of al-Jouf open, the same moment for everyone. The owner chose Saturday
   * 28 November 2026 at 2 at night, Saudi time (UTC+3); it can be moved (admin: waropen).
   */
  warOpenAt() {
    const at = Number(this.sql.exec("SELECT value FROM meta WHERE key = 'war_open_at'").toArray()[0]?.value || 0);
    return at || WAR_OPEN_AT;
  }

  // ---------- the owner's control panel ----------
  async admin(request, p) {
    const post = request.method === "POST", body = post ? await request.json().catch(() => ({})) : {};
    const now = vnow(), authNow = Date.now();
    if (post && p[0] === "login") {
      this.adminFails = this.adminFails.filter((t) => authNow - t < 600000);
      if (this.adminFails.length >= 10) return json({ error: "محاولات كثير، جرّب بعد ١٠ دقايق" }, 429);
      if ((await hash(String(body.code || "").trim().toUpperCase())) !== ADMIN_CODE_HASH) { this.adminFails.push(authNow); return json({ error: "الرمز غلط" }, 403); }
      const token = makeSecret() + makeSecret();
      this.sql.exec("INSERT INTO admintokens (token, at) VALUES (?, ?)", await hash(token), now);
      return json({ token });
    }
    const tok = request.headers.get("x-admin") || "";
    const one = (q, ...a) => this.sql.exec(q, ...a).toArray()[0];
    const owner = tok && one("SELECT 1 FROM admintokens WHERE token = ?", await hash(tok));
    const reviewKey = this.env?.REVIEW_PUBLIC_KEY;
    // the owner's helper (29 Nov 2026): the admin code as «Authorization: Bearer», for reading only (the review's pages),
    // and only while «وصول المراجعة» is on; a wrong code counts with the login's tries
    const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!owner && bearer) {
      // «🔑 رمز للمساعد»: a key the owner makes in the panel (read only, revoked there), or the admin code itself
      const helper = one("SELECT value FROM meta WHERE key = 'helper_token'"), isHelper = !!helper && (await hash(bearer)) === helper.value;
      if (!isHelper) {
        this.adminFails = this.adminFails.filter((t) => authNow - t < 600000);
        if (this.adminFails.length >= 10) return json({ error: "محاولات كثير، جرّب بعد ١٠ دقايق" }, 429);
        if ((await hash(bearer.toUpperCase())) !== ADMIN_CODE_HASH) { this.adminFails.push(authNow); return json({ error: "الرمز غلط" }, 401); }
        if (one("SELECT 1 FROM meta WHERE key = 'review_access_disabled'")) return json({ error: "وصول المراجعة مقفل من لوحة الإدارة" }, 401);
      }
      // the helper reads everything the panel shows (the owner, 11 Dec 2026: «مفروض عندك صلاحية كاملة»), and changes nothing
      if (request.method !== "GET" || p.length !== 1 || !(REVIEW_ROUTES.has(p[0]) || HELPER_READ.has(p[0]))) return json({ error: "وصول المساعد للقراءة فقط" }, 403);
      if (p[0] === "reports" && new URL(request.url).searchParams.has("clear")) return json({ error: "وصول المساعد للقراءة فقط" }, 403);
    } else if (!owner) {
      if (!request.headers.has("x-rafaya-review-proof")) return json({ error: "سجّل دخول" }, 401);
      if (request.method !== "GET" || p.length !== 1 || !REVIEW_ROUTES.has(p[0])) return json({ error: "وصول المراجعة للقراءة فقط" }, 403);
      const verified = await verifyReview(request, reviewKey, authNow);
      if (!verified || one("SELECT 1 FROM meta WHERE key = 'review_access_disabled'")) return json({ error: "وصول المراجعة غير متاح" }, 401);
    }
    if (p.length === 1 && p[0] === "helper") { // «🔑 رمز للمساعد»: one read-only key at a time, shown once when made
      if (!owner) return json({ error: "للمالك بس" }, 403);
      if (post && body?.action === "make") {
        const key = "rh_" + makeSecret() + makeSecret();
        this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('helper_token', ?)", await hash(key));
        this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('helper_token_at', ?)", String(now));
        return json({ key, at: now });
      }
      if (post && body?.action === "revoke") { this.sql.exec("DELETE FROM meta WHERE key IN ('helper_token', 'helper_token_at')"); return json({ ok: true, exists: false }); }
      const at = one("SELECT value FROM meta WHERE key = 'helper_token_at'");
      return json({ exists: !!one("SELECT 1 FROM meta WHERE key = 'helper_token'"), at: at ? Number(at.value) : 0 });
    }
    if (p.length === 1 && p[0] === "review-access") {
      if (request.method === "GET") {
        const configured = !!reviewKey;
        return json({ configured, enabled: configured && !one("SELECT 1 FROM meta WHERE key = 'review_access_disabled'") });
      }
      if (post && body?.action === "enable" && reviewKey) {
        this.sql.exec("DELETE FROM meta WHERE key = 'review_access_disabled'");
        return json({ configured: true, enabled: true });
      }
      if (post && body?.action === "revoke") {
        this.sql.exec("INSERT OR IGNORE INTO meta (key, value) VALUES ('review_access_disabled', '1')");
        return json({ configured: !!reviewKey, enabled: false });
      }
      return json({ error: "وصول المراجعة يحتاج هوية مهيّأة" }, 400);
    }
    if (p[0] === "stats") {
      return json({
        players: one("SELECT COUNT(*) n FROM players").n, towns: one("SELECT COUNT(*) n FROM plots").n,
        newToday: one("SELECT COUNT(*) n FROM players WHERE created > ?", now - 86400000).n,
        activeToday: one("SELECT COUNT(*) n FROM plots WHERE updated > ?", now - 86400000).n,
        chatToday: one("SELECT COUNT(*) n FROM chat WHERE at > ?", now - 86400000).n,
        reports: one("SELECT COUNT(*) n FROM reports").n, banned: one("SELECT COUNT(*) n FROM players WHERE banned = 1").n,
        pushPhones: one("SELECT COUNT(*) n FROM pushsubs").n,
        pushOk: one("SELECT COUNT(*) n FROM pushsubs WHERE last_status BETWEEN 200 AND 299").n,
        pushFail: one("SELECT COUNT(*) n FROM pushsubs WHERE last_status IS NOT NULL AND (last_status < 200 OR last_status > 299)").n,
        biggest: this.sql.exec("SELECT town, owner, pop, era FROM plots ORDER BY pop DESC LIMIT 5").toArray()
      });
    }
    if (p[0] === "reports") {
      if (post && body.clear) { this.sql.exec("DELETE FROM reports WHERE id = ?", int(body.clear)); return json({ ok: true }); }
      return json({ list: this.sql.exec("SELECT r.id, r.plot, r.by, r.reason, r.at, t.town, t.owner FROM reports r LEFT JOIN plots t ON t.plot = r.plot ORDER BY r.id DESC LIMIT 100").toArray() });
    }
    if (p[0] === "chat") {
      if (post && body.del) { this.sql.exec("DELETE FROM chat WHERE id = ?", int(body.del)); this.live({ t: "chatdel", id: int(body.del) }); return json({ ok: true }); }
      return json({ list: this.sql.exec("SELECT id, name, town, text, at FROM chat ORDER BY id DESC LIMIT 100").toArray() });
    }
    if (request.method === "GET" && p[0] === "comp") { // 🧾 strikes aimed at rubble the server had stopped reading (more than 500 damage rows)
      const q = new URL(request.url).searchParams, plotOf = (v) => { v = String(v || "").trim(); if (/^\d+$/.test(v)) return int(v); return one("SELECT plot FROM plots WHERE town = ?", v)?.plot ?? one("SELECT plot FROM players WHERE name = ?", v)?.plot ?? null; };
      const from = plotOf(q.get("from")), to = plotOf(q.get("to"));
      if (from == null || to == null) return json({ error: "ما لقيت المدينة (اكتب اسم المدينة أو اللاعب)" });
      return json(this.war.compAudit(from, to));
    }
    if (request.method === "GET" && p[0] === "clientlog") { // 🧯 pages cut off on players' phones, newest first
      return json({ list: this.sql.exec("SELECT id, name, town, kind, data, at FROM clientlog ORDER BY id DESC LIMIT 150").toArray() });
    }
    if (request.method === "GET" && p[0] === "feedback") {
      const before = int(new URL(request.url).searchParams.get("before"));
      const rows = before > 0
        ? this.sql.exec("SELECT f.id, f.name, f.town, f.text, f.at, (i.fid IS NOT NULL) AS img FROM feedback f LEFT JOIN feedimg i ON i.fid = f.id WHERE f.id < ? ORDER BY f.id DESC LIMIT 51", before).toArray()
        : this.sql.exec("SELECT f.id, f.name, f.town, f.text, f.at, (i.fid IS NOT NULL) AS img FROM feedback f LEFT JOIN feedimg i ON i.fid = f.id ORDER BY f.id DESC LIMIT 51").toArray();
      const list = rows.slice(0, 50);
      return json({ list, nextBefore: rows.length > 50 ? list[49].id : null });
    }
    if (request.method === "GET" && p[0] === "playtime") { // ⏱️ the owner's panel: who is in now, and hours played
      const now = vnow(), today = riyadhDay(Date.now()), week = riyadhDay(Date.now() - 6 * 86400000);
      const sort = { today: "today", week: "week" }[new URL(request.url).searchParams.get("sort")] || "total";
      const town = (plot) => (plot == null ? null : this.sql.exec("SELECT town, era FROM plots WHERE plot = ?", plot).toArray()[0] || null);
      const online = this.onlineList(now).map((o) => ({ ...o, town: town(o.plot)?.town || "", era: town(o.plot)?.era ?? null })).sort((a, b) => a.since - b.since);
      const list = this.sql.exec(`SELECT p.name, p.played AS total, t.town, t.era, t.updated AS seen,
          COALESCE((SELECT secs FROM playday d WHERE d.name = p.name AND d.day = ?), 0) AS today,
          COALESCE((SELECT SUM(secs) FROM playday d WHERE d.name = p.name AND d.day >= ?), 0) AS week
        FROM players p LEFT JOIN plots t ON t.plot = p.plot WHERE p.purged = 0 AND p.played > 0
        ORDER BY ${sort} DESC, total DESC LIMIT 200`, today, week).toArray();
      const sum = this.sql.exec("SELECT COALESCE(SUM(secs), 0) AS s, COUNT(DISTINCT name) AS n FROM playday WHERE day = ?", today).toArray()[0];
      return json({ now, online, list, todayTotal: sum.s, todayPlayers: sum.n, sort });
    }
    if (request.method === "GET" && p[0] === "feedbackimg") {
      const id = int(new URL(request.url).searchParams.get("id"));
      const row = this.sql.exec("SELECT data FROM feedimg WHERE fid = ?", id).toArray()[0];
      return json(row ? { data: row.data } : { error: "ما فيه صورة" });
    }
    if (!post && p[0] === "suspectwars") { // «🕵️ حروب مشكوك فيها» (the owner, 11 Dec 2026): the signs of each war of the last 3 days; the owner decides
      const list = this.war.suspectWars(vnow(), 3);
      const info = new Map();
      const one = (plot) => {
        if (!info.has(plot)) info.set(plot, this.sql.exec("SELECT t.town, t.owner, p.device FROM plots t LEFT JOIN players p ON p.name = t.owner WHERE t.plot = ?", plot).toArray()[0] || {});
        return info.get(plot);
      };
      for (const w of list) {
        const A = one(w.a), Bt = one(w.b);
        w.townA = A.town || "مدينة"; w.ownerA = A.owner || ""; w.townB = Bt.town || "مدينة"; w.ownerB = Bt.owner || "";
        if (A.device && A.device === Bt.device) w.flags.unshift("الحسابين من نفس الجوال");
      }
      list.sort((x, y) => y.flags.length - x.flags.length || y.warStart - x.warStart);
      return json({ list, now: vnow() });
    }
    if (!post && p[0] === "samedevice") { // «📱 نفس الجوال» (the owner, 11 Dec 2026): accounts last played on one phone (its hashed number), for the owner's eyes only
      const rows = this.sql.exec(`SELECT p.device, p.name, p.plot, p.created, p.banned, p.purged, t.town, t.pop, t.era, t.updated FROM players p LEFT JOIN plots t ON t.plot = p.plot
        WHERE p.device IN (SELECT device FROM players WHERE device IS NOT NULL AND device != '' AND COALESCE(purged, 0) = 0 GROUP BY device HAVING COUNT(*) > 1) AND COALESCE(p.purged, 0) = 0
        ORDER BY p.device, t.pop DESC`).toArray();
      const groups = new Map();
      for (const r of rows) { if (!groups.has(r.device)) groups.set(r.device, []); const { device, ...x } = r; groups.get(r.device).push(x); }
      return json({ groups: [...groups.values()].sort((a, b) => b.length - a.length || Math.max(...b.map((x) => x.pop || 0)) - Math.max(...a.map((x) => x.pop || 0))) });
    }
    if (p[0] === "players") {
      const q = `%${clean(new URL(request.url).searchParams.get("q"), 20)}%`;
      const list = this.sql.exec("SELECT p.name, p.plot, p.created, p.banned, p.ban_reason, p.purged, p.locked_until AS locked, p.lock_msg, t.town, t.pop, t.money, t.era, t.updated FROM players p LEFT JOIN plots t ON t.plot = p.plot WHERE p.name LIKE ? OR t.town LIKE ? ORDER BY t.pop DESC LIMIT 50", q, q).toArray();
      for (const r of list) { // each phone with notifications on: its push service, and the service's last answer (201 = taken)
        r.phones = r.plot == null ? [] : this.sql.exec("SELECT endpoint, created, last_status, last_at, p256dh IS NOT NULL AS keyed FROM pushsubs WHERE plot = ? ORDER BY created DESC", r.plot).toArray()
          .map((x) => { let host = ""; try { host = new URL(x.endpoint).host; } catch { /* blank */ } return { host, created: x.created, status: x.last_status, at: x.last_at, keyed: !!x.keyed }; });
      }
      { const hid = this.hiddenPlots(); for (const r of list) r.hidden = r.plot != null && hid.has(r.plot); }
      return json({ list });
    }
    if (post && p[0] === "waropen") { // ساعة الصفر: { at } (ms), { days } from now, or { open: true } for now
      const at = body.open ? vnow() : body.days ? vnow() + Number(body.days) * 24 * 50000 : Number(body.at) || 0;
      if (!(at > 0)) return json({ error: "وقت غير صحيح" });
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('war_open_at', ?)", String(Math.round(at)));
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('war_open_set', '1')");
      return json({ ok: true, warOpenAt: Math.round(at) });
    }
    if (post && p[0] === "lock") { // «🔒 قفل اللعبة»: { name, on, hours (0 = until opened), msg }
      const nm = clean(body.name, 16);
      const player = one("SELECT name, device FROM players WHERE name = ?", nm);
      if (!player) return json({ error: "ما لقيت اللاعب" });
      const hours = Math.max(0, Math.min(24 * 365, Number(body.hours) || 0));
      const until = body.on ? (hours ? Date.now() + Math.round(hours * 3600000) : -1) : 0, msg = body.on ? clean(body.msg, 200) : "";
      this.txn(() => {
        this.sql.exec("UPDATE players SET locked_until = ?, lock_msg = ? WHERE name = ?", until, msg || null, nm);
        this.sql.exec("DELETE FROM locked_devices WHERE name = ?", nm);
        if (body.on && player.device) this.sql.exec("INSERT OR REPLACE INTO locked_devices (device, name, until, msg) VALUES (?, ?, ?, ?)", player.device, nm, until, msg);
      });
      const said = body.on ? { t: "locked", lock: { until: until < 0 ? 0 : until, msg } } : { t: "unlocked" };
      for (const ws of this.ctx.getWebSockets()) if (ws.deserializeAttachment()?.name === nm) try { ws.send(JSON.stringify(said)); } catch { /* closed */ }
      return json({ ok: true, until: until < 0 ? 0 : until });
    }
    if (post && (p[0] === "ban" || p[0] === "remove")) {
      const nm = clean(body.name, 16);
      const player = one("SELECT purged, device FROM players WHERE name = ?", nm);
      if (!player) return json({ error: "ما لقيت اللاعب" });
      const reason = clean(body.reason, 100);
      if (body.purge === true || p[0] === "remove") {
        if (p[0] === "ban" && body.on !== true) return json({ error: "الحذف لازم يكون مع الحظر" }, 400);
        const removed = this.txn(() => {
          if (player.device) this.sql.exec("INSERT OR REPLACE INTO banned_devices (device, name, at) VALUES (?, ?, ?)", player.device, nm, now);
          return this.purgePlayer(nm, reason);
        });
        for (const ws of this.ctx.getWebSockets()) if (ws.deserializeAttachment()?.name === nm) {
          try { ws.send('{"t":"banned","purged":true}'); ws.close(1008, "Account banned"); } catch { /* already closed */ }
        }
        if (removed.chatIds.length) this.live({ t: "chatdel", ids: removed.chatIds });
        for (const plot of removed.plots) this.live({ t: "town", plot, removed: true });
        this.live({ t: "news" }); this.live({ t: "war" });
        return json({ ok: true, purged: true });
      }
      this.txn(() => {
        if (body.on && player.device) this.sql.exec("INSERT OR REPLACE INTO banned_devices (device, name, at) VALUES (?, ?, ?)", player.device, nm, now);
        if (!body.on) this.sql.exec("DELETE FROM banned_devices WHERE name = ?", nm);
        if (!body.on && player.purged) this.sql.exec("DELETE FROM players WHERE name = ?", nm);
        else this.sql.exec("UPDATE players SET banned = ?, ban_reason = ? WHERE name = ?", body.on ? 1 : 0, reason, nm);
      });
      return json({ ok: true, freshStart: !body.on && !!player.purged });
    }
    if (!post && p[0] === "gifts") { // the gifts sent, and whether each town's game has taken it yet
      const plots = new Map(this.sql.exec("SELECT plot, town, owner FROM plots").toArray().map((t) => [String(t.plot), t]));
      const rows = this.sql.exec("SELECT id, k1, data FROM war WHERE tbl = 'charge' ORDER BY at DESC LIMIT 500").toArray().map((r) => ({ plot: r.k1, c: JSON.parse(r.data) })).filter((r) => r.c.why === "gift").slice(0, 100);
      return json({ list: rows.map(({ plot, c }) => { const a = this.war.acct(Number(plot)), t = plots.get(String(plot)); return { town: t?.town || "؟", owner: t?.owner || "", amount: -c.amount, at: c.at, arrived: (a.seenSeq || 0) >= c.seq }; }) });
    }
    if (!post && p[0] === "citizen") { // «💰 حساب المواطن»: the rounds paid so far
      const rows = this.sql.exec("SELECT day, due, paid_at, recipients, amount, lim, round FROM citizen_support ORDER BY due DESC LIMIT 30").toArray();
      return json({ list: rows.map((r) => ({ at: r.paid_at || r.due, paid: !!r.paid_at, n: r.recipients || 0, amount: r.amount || CITIZEN_AMOUNT, lim: r.lim || CITIZEN_LIMIT, all: (r.lim || 0) >= CITIZEN_ALL, income: r.round === "c6" || /^p\d/.test(r.round || "") })) });
    }
    if (post && p[0] === "citizencheck") { // how many towns would get it, before it is sent
      const lim = body.all ? CITIZEN_ALL : Math.max(1, Math.min(1e9, int(body.lim)));
      const towns = this.sql.exec("SELECT COUNT(*) n FROM plots t JOIN players p ON p.plot = t.plot AND p.name = t.owner WHERE p.banned = 0").toArray()[0]?.n || 0;
      return json({ n: this.citizenIncomePlots(lim).length, towns });
    }
    if (post && p[0] === "citizen") { // send a round now
      const lim = body.all ? CITIZEN_ALL : Math.max(1, Math.min(1e9, int(body.lim)));
      const amount = Math.max(1, Math.min(1000000, int(body.amount)));
      const now = vnow(), last = this.sql.exec("SELECT MAX(due) d FROM citizen_support WHERE round LIKE 'p%'").toArray()[0]?.d || 0;
      if (now - last < 60000) return json({ error: "انتظر دقيقة بين دفعة ودفعة" }); // a double tap never pays twice
      if (this.sql.exec("SELECT 1 FROM citizen_support WHERE paid_at IS NULL AND due <= ? LIMIT 1", now).toArray().length) return json({ error: "فيه دفعة ثانية لسه تنصرف، جرب بعد دقيقة" });
      const msg = clean(body.text, 160);
      this.startCitizenSupport3(now, `p${now}`, amount, msg ? `💰 ${msg}` : citizenPanelNote(amount), lim);
      this.payCitizenSupport(now);
      await this.armWar(); // the phones' notices go out with the alarm
      const r = this.sql.exec("SELECT recipients FROM citizen_support WHERE round = ?", `p${now}`).toArray()[0];
      return json({ ok: true, n: r?.recipients || 0 });
    }
    if (post && p[0] === "gift") {
      const plot = int(body.plot), amount = Math.max(1, Math.min(1000000, int(body.amount)));
      const t = one("SELECT town FROM plots WHERE plot = ?", plot);
      if (!t) return json({ error: "ما لقيت المدينة" });
      const msg = clean(body.text, 120);
      this.war.fine(plot, -amount, "gift", `🎁 هدية من إدارة الجوف: ${amount.toLocaleString("en-US")} ريال${msg ? ` · «${msg}»` : ""}`, "gift", { amount, text: msg });
      this.sql.exec("UPDATE plots SET money = money + ? WHERE plot = ?", amount, plot);
      return json({ ok: true, town: t.town });
    }
    if (post && p[0] === "sinkship") { // «💣 دمّر السفينة»: a ship or a war ship gone, with the owner's message to the town
      const r = this.war.adminSink(int(body.plot), String(body.kind || ""), String(body.id ?? ""), clean(body.text, 160));
      if (r.ok) this.war.world?.ping?.(int(body.plot));
      return json(r);
    }
    if (post && p[0] === "fixtown") { // «🛠️ أصلح المدينة»: wear, war damage, rubble (the owner, 9 Dec 2026)
      const r = this.war.adminFix(int(body.plot), { wear: !!body.wear, war: !!body.war, rubble: !!body.rubble, force: !!body.force }, clean(body.text, 120));
      if (r.ok) this.live({ t: "town", plot: int(body.plot) });
      return json(r);
    }
    if (!post && p[0] === "jouf") return json(this.war.adminView());
    if (!post && p[0] === "allychat") return json({ ...this.war.adminAllyChat(), cup: this.cupChats() }); // the owner only: every alliance's chat, to watch for cheating // the states, the alliances, the council, the dinars
    if (post && p[0] === "hide") { // «👻 أخفِ»: a town gone from everything others see, until shown again (nothing is lost)
      const plot = int(body.plot), hid = this.hiddenPlots();
      if (!one("SELECT 1 FROM plots WHERE plot = ?", plot)) return json({ error: "ما لقيت المدينة" });
      if (body.on) { hid.add(plot); this.endWarsOf(plot); } else hid.delete(plot);
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('hidden_plots', ?)", JSON.stringify([...hid]));
      this.live({ t: "news" });
      return json({ ok: true, hidden: [...hid] });
    }
    if (post && p[0] === "bountycancel") return json(this.war.adminBountyCancel(int(body.plot))); // «صيد الرؤوس»: the owner takes a bounty off, stakes back
    if (post && p[0] === "handoffcode") { // «📱 رمز دخول» (the owner, 6 Dec 2026): the 6-digit code «كنت ألعب من سفاري (عندي رمز)» takes, for 24 hours, once
      const name = clean(body.name, 40), now = vnow();
      if (!this.sql.exec("SELECT 1 FROM players WHERE name = ?", name).toArray().length) return json({ error: "ما لقيت اللاعب" }, 404);
      this.sql.exec("DELETE FROM handoff WHERE name = ? AND length(code) = 6", name);
      let code; do { code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)); } while (this.sql.exec("SELECT 1 FROM handoff WHERE code = ?", code).toArray().length);
      this.sql.exec("INSERT INTO handoff (code, name, at) VALUES (?, ?, ?)", code, name, now);
      return json({ ok: true, name, code });
    }
    if (post && p[0] === "newcode") { // «🔑 رقم استرجاع جديد» (the owner, 6 Dec 2026): a player lost their number; the old one stops
      const name = clean(body.name, 40);
      if (!this.sql.exec("SELECT 1 FROM players WHERE name = ?", name).toArray().length) return json({ error: "ما لقيت اللاعب" }, 404);
      const recovery = makeCode() + makeCode();
      this.sql.exec("UPDATE players SET recovery = ? WHERE name = ?", await hash(recovery), name);
      return json({ ok: true, name, recovery });
    }
    if (post && p[0] === "dinar") { // «🪙 دينار الجوف»: give (or take, with a minus) dinars, logged on the town
      const plot = int(body.plot), n = Math.max(-100, Math.min(100, int(body.n)));
      if (!n) return json({ error: "اكتب العدد" });
      return json(this.war.adminDinar(plot, n, clean(body.text, 80)));
    }
    if (post && p[0] === "acoin") { // «عملة التحالف» on the player's card (the owner, 19 Dec 2026: «مثل دينار الجوف»)
      const plot = int(body.plot), n = Math.max(-100000, Math.min(100000, int(body.n)));
      if (!n) return json({ error: "اكتب العدد" });
      return json(this.war.adminAllyCoin(plot, n, clean(body.text, 80)));
    }
    if (post && p[0] === "rename") {
      const plot = int(body.plot), town = clean(body.town, 20), t = one("SELECT town FROM plots WHERE plot = ?", plot);
      if (!t || town.length < 2 || badText(town) || this.moderation.blockedName(town)) return json({ error: "الاسم ما يصلح" });
      if (this.nameTaken(town, plot)) return json({ error: "الاسم مأخوذ" });
      this.sql.exec("UPDATE plots SET town = ? WHERE plot = ?", town, plot);
      this.live({ t: "town", plot });
      return json({ ok: true });
    }
    if (p.length === 1 && p[0] === "name-rules") {
      if (!owner) return json({ error: "هذي القائمة للإدارة فقط" }, 403);
      if (post) {
        if (typeof body.lines !== "string" || body.lines.length > 4000) return json({ error: "القائمة طويلة أو غير صحيحة" }, 400);
        const entries = new Map();
        for (const line of body.lines.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)) {
          const key = nameRuleKey(line);
          if (key.length < 3 || line.length > 40) return json({ error: "كل سطر لازم فيه ٣ حروف على الأقل وبحد أقصى ٤٠ خانة" }, 422);
          if (!entries.has(key)) entries.set(key, line);
        }
        if (entries.size > 100) return json({ error: "الحد ١٠٠ اسم أو عبارة" }, 422);
        const config = { ...this.moderationConfig, nameOnly: [...entries.values()] };
        this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('private_moderation', ?)", JSON.stringify(config));
        this.moderationConfig = config;
        this.moderation = createModeration(config);
        this.live({ t: "news" });
      } else if (request.method !== "GET") return json({ error: "not found" }, 404);
      const matches = [];
      const players = this.sql.exec("SELECT p.name, t.town FROM players p LEFT JOIN plots t ON t.plot = p.plot AND t.owner = p.name WHERE p.banned = 0 ORDER BY p.created DESC").toArray();
      for (const player of players) {
        const name = this.moderation.blockedName(player.name), town = !!player.town && this.moderation.blockedName(player.town);
        if (name || town) matches.push({ ...player, what: name && town ? "both" : name ? "name" : "town" });
        if (matches.length === 30) break;
      }
      return json({ rules: this.moderationConfig.nameOnly || [], matches });
    }
    if (p[0] === "namefix") { // ask a player to change their name and/or town's name, with the reasons; cancel; the list
      if (post && body.cancel) { this.sql.exec("DELETE FROM namefix WHERE name = ?", clean(body.cancel, 16)); return json({ ok: true }); }
      if (post) {
        const nm = clean(body.name, 16), pl = one("SELECT name, plot FROM players WHERE name = ?", nm);
        if (!pl) return json({ error: "ما لقيت اللاعب" });
        const what = ["name", "town", "both"].includes(body.what) ? body.what : "both";
        const reasons = (Array.isArray(body.reasons) ? body.reasons : []).filter((r) => NAMEFIX_REASONS[r]).slice(0, 4);
        const note = clean(body.note, 160);
        if (!reasons.length && !note) return json({ error: "اختر سبب أو اكتب واحد" });
        const hours = this.env?.WAR_TEST === "1" && body.testSeconds ? Number(body.testSeconds) / 3600 : 24;
        this.sql.exec("INSERT OR REPLACE INTO namefix (name, what, reasons, note, at, due, removed) VALUES (?, ?, ?, ?, ?, ?, 0)", nm, what, JSON.stringify(reasons), note, now, now + hours * 3600000);
        if (pl.plot != null) { this.live({ t: "namefix" }, pl.plot); this.push(pl.plot, "✏️ مطلوب تغيير اسم", "الإدارة طلبت منك تغيير الاسم خلال ٢٤ ساعة، ادخل اللعبة وشوف السبب.", "namefix", true); this.ctx.waitUntil(this.flush()); }
        await this.armWar();
        return json({ ok: true });
      }
      return json({ list: this.sql.exec("SELECT f.name, f.what, f.reasons, f.note, f.at, f.due, f.removed, t.town FROM namefix f LEFT JOIN players p ON p.name = f.name LEFT JOIN plots t ON t.plot = p.plot ORDER BY f.at DESC").toArray() });
    }
    if (!post && p[0] === "arms") { // the owner (the game's developer): a town's whole military, what it bought and what it has now
      const plot = int(new URL(request.url).searchParams.get("plot"));
      const t = one("SELECT plot, town, owner, era, money, updated FROM plots WHERE plot = ?", plot);
      if (!t) return json({ error: "ما لقيت المدينة" });
      const a = this.war.acct(plot), info = this.war.townInfo(plot), prof = info ? this.war.profileOf(info) : null;
      const bought = this.sql.exec("SELECT data FROM war WHERE tbl = 'charge' AND k1 = ? ORDER BY at DESC LIMIT 5000", String(plot)).toArray().map((r) => JSON.parse(r.data))
        .filter((c) => /شراء|اعتراضي|منظومة الحصن|درع/.test(c.why || "")).slice(0, 300).map((c) => ({ at: c.at, why: c.why, amount: c.amount }));
      const lvl = (list) => (list || []).map((b) => ({ lvl: b.lvl, wd: b.wd }));
      return json({ town: t.town, owner: t.owner, era: t.era, money: t.money, arsenal: a.arsenal, settings: a.settings, stats: a.stats || {},
        buildings: prof ? { hq: prof.hq, bases: lvl(prof.bases), pads: lvl(prof.pads), radars: lvl(prof.radars), airdefs: lvl(prof.airdefs), forts: lvl(prof.forts), armory: prof.armory } : null, bought,
        port: (() => { try { return this.war.adminPort(plot); } catch (e) { return { error: String(e?.message || e).slice(0, 200) }; } })() }); // «⚓ الميناء والسفن» (the owner, 9 Dec 2026)
    }
    if (!post && p[0] === "statement") { // one town's money: its phone's moves, the server's charges and gifts, the away corrections
      const plot = int(new URL(request.url).searchParams.get("plot"));
      const t = one("SELECT plot, town, owner, pop, era, money, updated, ledger FROM plots WHERE plot = ?", plot);
      if (!t) return json({ error: "ما لقيت المدينة" });
      let ledger = null; try { ledger = JSON.parse(t.ledger || "null"); } catch { /* none */ }
      const charges = this.sql.exec("SELECT data FROM war WHERE tbl = 'charge' AND k1 = ? ORDER BY at DESC LIMIT 200", String(plot)).toArray().map((r) => JSON.parse(r.data));
      const away = this.sql.exec("SELECT before, after, cap, taken, at FROM awayfix WHERE plot = ? ORDER BY id DESC LIMIT 50", plot).toArray();
      return json({ town: t.town, owner: t.owner, pop: t.pop, era: t.era, money: t.money, updated: t.updated, ledger, charges, away });
    }
    if (post && p[0] === "say") { // the owner writes in the world's chat, as «المطور»
      const text = clean(body.text, 200);
      if (!text) return json({ error: "اكتب شي" });
      this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, ?, ?, ?, ?)", DEV_NAME, null, "", text, now);
      this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
      const message = one("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 1");
      this.live({ t: "chat", message });
      return json({ ok: true });
    }
    if (post && p[0] === "announce") {
      const text = clean(body.text, 200);
      if (!text) return json({ error: "اكتب الإعلان" });
      this.announceNow(text);
      return json({ ok: true });
    }
    if (!owner && (post || !HELPER_READ.has(p[0]))) return json({ error: "للمالك بس" }, 403); // the helper reads, never changes
    // «👤 ملف اللاعب»: everything about one player in one place
    if (!post && p[0] === "profile") {
      const nm = clean(new URL(request.url).searchParams.get("name"), 16);
      const pl = one("SELECT p.name, p.plot, p.created, p.banned, p.ban_reason, p.purged, p.played, p.device, p.google IS NOT NULL AS google, p.chat_muted_until AS muted, p.locked_until AS locked, p.lock_msg, t.town, t.pop, t.money, t.era, t.updated FROM players p LEFT JOIN plots t ON t.plot = p.plot WHERE p.name = ?", nm);
      if (!pl) return json({ error: "ما لقيت اللاعب" });
      const dev = pl.device; delete pl.device;
      pl.hidden = pl.plot != null && this.hiddenPlots().has(pl.plot);
      pl.phones = pl.plot == null ? 0 : one("SELECT COUNT(*) AS n FROM pushsubs WHERE plot = ?", pl.plot).n;
      const days = this.sql.exec("SELECT day, secs FROM playday WHERE name = ? ORDER BY day DESC LIMIT 14", nm).toArray();
      const reports = pl.plot == null ? [] : this.sql.exec("SELECT id, by, reason, at FROM reports WHERE plot = ? ORDER BY at DESC LIMIT 20", pl.plot).toArray();
      const chat = this.sql.exec("SELECT id, text, at FROM chat WHERE name = ? ORDER BY id DESC LIMIT 20", nm).toArray();
      const feedback = this.sql.exec("SELECT id, text, at FROM feedback WHERE name = ? ORDER BY id DESC LIMIT 10", nm).toArray();
      const crashes = this.sql.exec("SELECT id, kind, at FROM clientlog WHERE name = ? ORDER BY id DESC LIMIT 10", nm).toArray();
      const same = dev ? this.sql.exec("SELECT p.name, t.town FROM players p LEFT JOIN plots t ON t.plot = p.plot WHERE p.device = ? AND p.name != ? LIMIT 10", dev, nm).toArray() : [];
      const fix = one("SELECT what, due, removed FROM namefix WHERE name = ?", nm) || null;
      let wars = [];
      try { wars = pl.plot == null ? [] : this.war.db.list("rel", { either: String(pl.plot) }).filter((r) => r.state && r.state !== "peace").map((r) => { const other = r.a === pl.plot ? r.b : r.a; return { other, town: one("SELECT town FROM plots WHERE plot = ?", other)?.town || `#${other}`, state: r.state }; }); } catch { /* none */ }
      const actions = this.sql.exec("SELECT at, act, detail FROM adminlog WHERE target = ? OR target = ? ORDER BY id DESC LIMIT 10", nm, pl.town || "\u0000").toArray();
      return json({ player: pl, days, reports, chat, feedback, crashes, same, fix, wars, actions });
    }
    // what is waiting for the owner, as red counts on the panel
    if (!post && p[0] === "pending") {
      const seen = (k) => Number(one("SELECT value FROM meta WHERE key = ?", `seen_${k}`)?.value) || 0;
      let suspect = 0; try { suspect = this.war.suspectWars(vnow(), 3).filter((w) => w.flags.length && (w.warStart || 0) > seen("suspectwars")).length; } catch { /* none */ }
      return json({
        reports: one("SELECT COUNT(*) AS n FROM reports").n,
        feedback: one("SELECT COUNT(*) AS n FROM feedback WHERE at > ?", seen("feedback")).n,
        clientlog: one("SELECT COUNT(*) AS n FROM clientlog WHERE at > ? AND kind = 'crash'", seen("clientlog")).n,
        names: one("SELECT COUNT(*) AS n FROM namefix WHERE removed = 0").n,
        suspectwars: suspect
      });
    }
    if (post && p[0] === "seen") {
      const what = String(body.what || "");
      if (!["feedback", "clientlog", "suspectwars"].includes(what)) return json({ error: "؟" });
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", `seen_${what}`, String(vnow()));
      return json({ ok: true });
    }
    // the last 30 days: who played, how long, who joined (days by Riyadh's date)
    if (!post && p[0] === "trend") {
      const from = riyadhDay(Date.now() - 29 * 86400000);
      const play = this.sql.exec("SELECT day, COUNT(*) AS players, SUM(secs) AS secs FROM playday WHERE day >= ? GROUP BY day ORDER BY day", from).toArray();
      const joined = {};
      for (const r of this.sql.exec("SELECT created FROM players WHERE created > ?", vnow() - 31 * 86400000).toArray()) { const d = riyadhDay(r.created); joined[d] = (joined[d] || 0) + 1; }
      const days = [];
      for (let i = 29; i >= 0; i--) { const d = riyadhDay(Date.now() - i * 86400000), row = play.find((x) => x.day === d); days.push({ day: d, players: row?.players || 0, secs: row?.secs || 0, joined: joined[d] || 0 }); }
      return json({ days });
    }
    // «⚔️ الحروب» (the owner, 11 Dec 2026): every war of a town (or the last 3 days' wars) with both sides' harm,
    // what each fired, what landed, what was stopped, and its course hour by hour; the same numbers the bulletin shows
    if (!post && p[0] === "wars") {
      const q = clean(new URL(request.url).searchParams.get("q"), 30), now = vnow();
      let rels;
      if (q) {
        const plots = this.sql.exec("SELECT t.plot FROM plots t LEFT JOIN players p ON p.plot = t.plot WHERE t.town LIKE ? OR p.name LIKE ? OR t.owner LIKE ? LIMIT 5", `%${q}%`, `%${q}%`, `%${q}%`).toArray().map((r) => r.plot);
        const seen = new Set();
        rels = plots.flatMap((pl) => this.war.db.list("rel", { either: String(pl) })).filter((r) => r.warStart && !seen.has(`${r.a}:${r.b}`) && seen.add(`${r.a}:${r.b}`));
      } else rels = this.war.db.list("rel", { since: now - 5 * 86400000, limit: 3000 }).filter((r) => r.warStart && r.warStart >= now - 3 * 86400000 && r.warStart <= now);
      rels.sort((x, y) => (y.warStart || 0) - (x.warStart || 0));
      const owner = (pl) => one("SELECT owner FROM plots WHERE plot = ?", pl)?.owner || "";
      const list = [];
      for (const r of rels.slice(0, 25)) {
        try { const w = this.war.warScore(r.a, r.b, now); if (!w.error) list.push({ ...w, ownerA: owner(r.a), ownerB: owner(r.b) }); } catch { /* one bad war never hides the rest */ }
      }
      return json({ list, now });
    }
    // «🌑 الشبح» (the owner, 17 Dec 2026: «حط لي بلوحه التحكم عن الشبح اللي قصف واللي جابها»): every B-52 sortie of the
    // last 30 days, who sent it and on whom, and what it did; the owner only sees the sender, players never do
    if (post && p[0] === "cup") return this.cupAdmin(body);
    if (!post && p[0] === "ghosts") {
      const since = vnow() - 30 * 86400000, owner = (pl) => one("SELECT owner FROM plots WHERE plot = ?", pl)?.owner || "";
      const ops = this.sql.exec(`SELECT data FROM war WHERE tbl = 'op' AND at > ? AND data LIKE '%"anon":true%' ORDER BY at DESC LIMIT 400`, since).toArray().map((r) => { try { return JSON.parse(r.data); } catch { return null; } }).filter(Boolean);
      const by = new Map();
      for (const o of ops) {
        const k = o.salvo || o.id, g = by.get(k) || { id: k, at: o.launchAt, arrive: o.arriveAt, from: o.from, fromTown: o.realTown || "", to: o.to, toTown: o.toTown, status: o.status, bombs: 0, hit: 0, flat: 0, stopped: 0, blocked: "" };
        g.bombs += (o.result?.hits || []).length || Object.values(o.load || {}).reduce((x, y) => x + y, 0);
        g.hit += (o.result?.area || []).length; g.flat += Number(o.result?.flat) || 0;
        g.stopped += (o.result?.hits || []).filter((h) => h.intercepted).length;
        if (o.result?.blocked) g.blocked = o.result.blocked; if (o.status !== "done") g.status = o.status;
        by.set(k, g);
      }
      const list = [...by.values()].sort((a, b) => (b.at || 0) - (a.at || 0)).map((g) => ({ ...g, fromOwner: owner(g.from), toOwner: owner(g.to) }));
      // who owns one (the owner: «ابي اشوف من عنده الشبح»), and when each can fly again
      const owners = this.sql.exec(`SELECT id, data FROM war WHERE tbl = 'acct' AND data LIKE '%"b52":%'`).toArray().map((r) => { try { const a = JSON.parse(r.data); return a.air?.planes?.b52 > 0 ? { plot: Number(r.id), n: a.air.planes.b52, ready: Number(a.air.ready?.b52) || 0 } : null; } catch { return null; } }).filter(Boolean)
        .map((o) => { const t = one("SELECT town, owner FROM plots WHERE plot = ?", o.plot) || {}; return { ...o, town: t.town || "", owner: t.owner || "", last: list.find((g) => g.from === o.plot)?.at || 0 }; });
      return json({ list, owners, now: vnow() });
    }
    // «🔬 تفاصيل الحرب»: every operation of a town's wars, read only (warAudit)
    if (!post && p[0] === "waraudit") {
      const q = clean(new URL(request.url).searchParams.get("q"), 30);
      if (!q) return json({ error: "اكتب اسم مدينة" });
      const plots = this.sql.exec("SELECT t.plot FROM plots t LEFT JOIN players p ON p.plot = t.plot WHERE t.town LIKE ? OR p.name LIKE ? LIMIT 3", `%${q}%`, `%${q}%`).toArray().map((r) => r.plot);
      const seen = new Set(), list = [];
      const rels = plots.flatMap((pl) => this.war.db.list("rel", { either: String(pl) })).filter((r) => r.warStart && !seen.has(`${r.a}:${r.b}`) && seen.add(`${r.a}:${r.b}`)).sort((x, y) => y.warStart - x.warStart).slice(0, 5);
      for (const r of rels) { try { const w = this.war.warAudit(r.a, r.b, vnow()); if (!w.error) list.push(w); } catch (e) { list.push({ error: String(e.message || e) }); } }
      return json({ list });
    }
    if (!post && p[0] === "adminlog") return json({ list: this.sql.exec("SELECT id, at, act, target, detail FROM adminlog ORDER BY id DESC LIMIT 200").toArray(), banned: this.sql.exec("SELECT name FROM players WHERE banned = 1").toArray().map((r) => r.name) });
    // «⚙️ التحكم»: the general truce, maintenance, scheduled notices, Cloudflare's numbers
    if (!post && p[0] === "control") {
      const sched = this.sql.exec("SELECT id, at, text, done FROM sched ORDER BY done, at DESC LIMIT 30").toArray();
      return json({ calmUntil: this.calmAt || 0, now: vnow(), maint: !!this.maint, sched, alertsTo: DEV_PLOT, alertPhones: one("SELECT COUNT(*) AS n FROM pushsubs WHERE plot = ?", DEV_PLOT).n });
    }
    if (post && p[0] === "calm") { // a truce for everyone: no new war and no strike until then (0 ends it)
      const hours = Math.max(0, Math.min(24 * 14, Number(body.hours) || 0));
      this.calmAt = hours ? vnow() + hours * 3600000 : 0;
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('calm_admin', ?)", String(this.calmAt));
      const text = hours ? `🕊️ هدنة عامة من الإدارة لمدة ${hours} ساعة: ما فيه إعلان حرب ولا ضربات لين تخلص.` : "⚔️ انتهت الهدنة العامة.";
      this.announceNow(text); this.live({ t: "war" });
      return json({ ok: true, calmUntil: this.calmAt });
    }
    if (post && p[0] === "maint") { // the game's page shows «تحت الصيانة»; open games reload into it
      this.maint = body.on === true;
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('maint_on', ?)", this.maint ? "1" : "0");
      if (this.maint) this.live({ t: "maint" });
      return json({ ok: true, maint: this.maint });
    }
    if (post && p[0] === "sched") {
      if (body.cancel) { this.sql.exec("DELETE FROM sched WHERE id = ? AND done = 0", int(body.cancel)); return json({ ok: true }); }
      const text = clean(body.text, 200), at = Number(body.at) || 0;
      if (!text) return json({ error: "اكتب الإعلان" });
      if (!(at > Date.now() - 60000) || at > Date.now() + 60 * 86400000) return json({ error: "اختر وقت بالمستقبل (خلال شهرين)" });
      this.sql.exec("INSERT INTO sched (at, text) VALUES (?, ?)", at, text);
      return json({ ok: true });
    }
    if (!post && p[0] === "health") { try { return json(await this.cfHealth()); } catch (e) { return json({ error: String(e.message || e) }); } }
    return json({ error: "not found" }, 404);
  }
  /** The owner's lock on a player (by name) or a phone (by its hashed id): { until (0 = until opened), msg } or null. */
  lockOf(name, device) {
    const now = Date.now();
    const row = (name && this.sql.exec("SELECT locked_until AS until, lock_msg AS msg FROM players WHERE name = ? AND locked_until != 0", name).toArray()[0])
      || (device && this.sql.exec("SELECT until, msg FROM locked_devices WHERE device = ?", device).toArray()[0]);
    if (!row) return null;
    const until = Number(row.until) || 0;
    if (until > 0 && until <= now) return null; // ran out by itself
    return { until: until < 0 ? 0 : until, msg: row.msg || "" };
  }
  /** Is this the player's key (the first one, or one given to another app by a move code)? */
  async playerWithKey(name, secret) {
    const h = await hash(String(secret || ""));
    return this.sql.exec(`SELECT p.name, p.plot, p.banned FROM players p WHERE p.name = ?
      AND (p.secret = ? OR EXISTS (SELECT 1 FROM keys k WHERE k.name = p.name AND k.secret = ?))`, name, h, h).toArray()[0];
  }
  /** One line in the world's bulletin. With n, a town gets that line once (an era or a population mark). */
  news(kind, text, plot = null, n = null, notify = true) {
    if (this.moderation.blockedExplicitName(text)) return;
    if (n != null && this.sql.exec("SELECT 1 FROM wnews WHERE kind = ? AND plot = ? AND n = ?", kind, plot, n).toArray().length) return;
    this.sql.exec("INSERT INTO wnews (kind, plot, n, text, at) VALUES (?, ?, ?, ?, ?)", kind, plot, n, text, vnow());
    // the bulletin shows a whole day (the owner, 29 Nov 2026): the news of wars, peace, states… kept two days; the single
    // strikes (hundreds an hour in a busy war) only their last 1,000
    this.sql.exec("DELETE FROM wnews WHERE kind IN ('hit', 'intercept') AND id NOT IN (SELECT id FROM wnews WHERE kind IN ('hit', 'intercept') ORDER BY id DESC LIMIT 1000)");
    this.sql.exec("DELETE FROM wnews WHERE kind NOT IN ('hit', 'intercept') AND at < ? AND id NOT IN (SELECT id FROM wnews WHERE kind NOT IN ('hit', 'intercept') ORDER BY id DESC LIMIT 300)", vnow() - 48 * 3600000);
    if (notify) this.live({ t: "news" });
  }

  // ---------- the world of al-Jouf ----------
  async world(request, p) {
    if ((!WORLD_OPEN || FREEZE) && this.env?.WAR_TEST !== "1") return json({ error: "maintenance" }, 503); // local tests may open it
    const post = request.method === "POST", body = post ? await request.json() : {};
    const device = typeof body?.device === "string" && body.device.length >= 16 ? await hash("d:" + body.device.slice(0, 64)) : null;
    if (device && this.sql.exec("SELECT 1 FROM banned_devices WHERE device = ?", device).toArray().length) return json({ error: "banned" }, 403); // a phone the owner banned
    const lock = this.lockOf(post ? clean(body?.name, 16) : "", device);
    if (lock) return json({ error: "locked", lock }, 403); // «🔒 قفل اللعبة» from the owner's panel
    if (post && p[0] === "lockcheck") return json({ ok: true }); // the game asks when it opens
    if (!post && p[0] === "clock") {
      // the day went from 20 to 30 minutes: hours before slowAt were 50 s, after it 75 s (set once, the first time this code runs)
      // and back to 20 minutes at fastAt (set once too): 75 s hours only between the two
      const meta = (k) => Number(this.sql.exec("SELECT value FROM meta WHERE key = ?", k).toArray()[0]?.value || 0);
      const setMeta = (k, v) => this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", k, String(v));
      let slowAt = meta("slow_at"), fastAt = meta("fast_at");
      if (!slowAt) { slowAt = vnow(); setMeta("slow_at", slowAt); }
      if (!fastAt) { fastAt = vnow(); setMeta("fast_at", fastAt); }
      const clock = { epoch: WORLD_EPOCH, slowAt, fastAt }, now = vnow();
      this.startCitizenSupport(clock, now);
      this.startCitizenSupport2(clock, now);
      this.startCitizenSupport3(now);
      this.startCitizenSupport3(now, "c4", CITIZEN4_AMOUNT, CITIZEN4_NOTE, CITIZEN4_LIMIT); // the fourth round: everyone
      this.startCitizenSupport3(now, "c5", CITIZEN5_AMOUNT, CITIZEN5_NOTE, CITIZEN5_LIMIT); // the fifth: under 3,000
      this.startCitizenSupport3(now, "c6", CITIZEN6_AMOUNT, CITIZEN6_NOTE, CITIZEN6_LIMIT);
      this.publishCityMilestone(this.txn(() => this.celebrateCityCount(now)));
      if (this.sql.exec("SELECT 1 FROM citizen_support WHERE paid_at IS NULL AND due <= ? LIMIT 1", now).toArray().length) {
        await this.armWar();
        this.payCitizenSupport(vnow());
      }
      const citizenSupport = this.sql.exec("SELECT day, due, paid_at, recipients FROM citizen_support ORDER BY day")
        .toArray().map(({ day, due, paid_at, recipients }) => ({ day, due, paidAt: paid_at, credited: recipients > 0 }));
      if (TRUCE_ALL && !truceOn()) this.chatOnce("truce_end_v1", "⚔️ انتهت الهدنة العامة! الحرب مفتوحة الحين بالقوانين الجديدة: حربين بالكثير، و«الصامد» للي تهجم عليه مدينتين، وجائزة النصر ٣ دنانير.");
      return json({ ...clock, now, pauses: FROZEN.pauses, gen: WORLD_GEN, citizenSupport, worldVersion: VERSION, warOpenAt: this.warOpenAt(), truceEnd: truceEndV() });
    }
    if (!post && p[0] === "chat") {
      const after = int(new URL(request.url).searchParams.get("after"));
      const messages = after > 0
        ? this.sql.exec("SELECT id, name, plot, town, text, at FROM chat WHERE id > ? ORDER BY id ASC LIMIT 100", after).toArray()
        : this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 50", ).toArray().reverse();
      { const hid = this.hiddenPlots(); if (hid.size) return json({ messages: messages.filter((m) => !hid.has(m.plot)), now: vnow() }); }
      return json({ messages, now: vnow() });
    }
    if (!post && p[0] === "news") {
      const after = int(new URL(request.url).searchParams.get("after"));
      // a whole day stays in the bulletin (the owner, 29 Nov 2026: 60 lines went by in minutes in a busy war): every
      // news of the last 24 hours, and of the single strikes the last 200 (the bulletin gathers them by war); at least 60
      const day = vnow() - 24 * 3600000;
      const main = this.sql.exec("SELECT id, kind, plot, text, at FROM wnews WHERE id > ? AND at >= ? AND kind NOT IN ('hit', 'intercept') ORDER BY id DESC LIMIT 600", after, day).toArray();
      const hits = this.sql.exec("SELECT id, kind, plot, text, at FROM wnews WHERE id > ? AND at >= ? AND kind IN ('hit', 'intercept') ORDER BY id DESC LIMIT 200", after, day).toArray();
      let items = [...main, ...hits].sort((a, b) => b.id - a.id);
      if (items.length < 60) items = this.sql.exec("SELECT id, kind, plot, text, at FROM wnews WHERE id > ? ORDER BY id DESC LIMIT 60", after).toArray();
      const hid = this.hiddenPlots(), hidTowns = this.hiddenNames(hid).map((t) => `«${t.town}»`);
      return json({ items: items.filter((item) => !this.moderation.blockedExplicitName(item.text) && !hid.has(item.plot) && !hidTowns.some((x) => item.text.includes(x))), now: vnow() });
    }
    if (!post && p[0] === "manifest") { // the app's manifest, opening at /?link=TOKEN: the home-screen app takes the account over by itself
      const q = new URL(request.url).searchParams, t = String(q.get("t") || "").replace(/[^a-f0-9]/g, "").slice(0, 32), mv = String(q.get("m") || "").replace(/[^a-f0-9]/g, "").slice(0, 32);
      const start = "/" + (t || mv ? "?" + [mv && `move=${mv}`, t && `link=${t}`].filter(Boolean).join("&") : "");
      const m = { name: "الرافعية", short_name: "الرافعية", lang: "ar", dir: "rtl", start_url: start, scope: "/", display: "standalone", orientation: "portrait", background_color: "#2a1d12", theme_color: "#2a1d12",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }] };
      return new Response(JSON.stringify(m), { headers: { "content-type": "application/manifest+json", "cache-control": "no-store" } });
    }
    if (!post && p[0] === "push" && p[1] === "key") return json({ key: (await this.vapid()).pub });
    if (!post && p[0] === "push" && p[1] === "inbox") { // the phone's service worker: what to show (by its endpoint's hash)
      const k = String(new URL(request.url).searchParams.get("k") || "").slice(0, 64);
      const items = this.sql.exec("SELECT title, body, tag FROM pushq WHERE k = ? ORDER BY id", k).toArray();
      this.sql.exec("DELETE FROM pushq WHERE k = ?", k);
      return json({ items });
    }
    if (post && p[0] === "push" && p[1] === "unsub") {
      this.sql.exec("DELETE FROM pushsubs WHERE k = ?", await hash(String(body.endpoint || "")));
      return json({ ok: true });
    }
    if (!post && p[0] === "awayfix") { // who had money taken back for gaining too much while away, and how much (newest first)
      const list = this.sql.exec("SELECT owner, town, before, after, cap, taken, at FROM awayfix ORDER BY id DESC LIMIT 200").toArray();
      if (new URL(request.url).searchParams.get("view") !== "page") return json({ list });
      // the same as a page in Arabic, for the owner to read on the phone
      const n = (v) => Number(v).toLocaleString("ar-SA"), esc = (t) => String(t ?? "").replace(/[<>&]/g, "");
      const rows = list.map((r) => {
        const refund = r.taken < 0, wrong = !refund && r.before < 0;
        return `<tr class="${refund ? "back" : wrong ? "bad" : ""}"><td><b>${esc(r.town)}</b><br><small>${esc(r.owner)}</small></td>
          <td>${refund ? `رجّعنا له <b>${n(-r.taken)}</b>` : `انخصم <b>${n(r.taken)}</b>`}</td>
          <td><small>قبل: ${n(r.before)}<br>رجع بـ: ${n(r.after)}<br>الحد: ${n(r.cap)}</small></td>
          <td>${refund ? "✅ رجعت فلوسه" : wrong ? "❌ خصم بالغلط (كان مديون)" : "✔️ خصم صحيح"}</td>
          <td><small>${new Date(r.at).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh" })}</small></td></tr>`;
      }).join("");
      const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>خصم الغياب</title>
<style>body{font-family:system-ui,sans-serif;background:#fbf3e4;color:#2a1d12;margin:0;padding:16px}h1{font-size:20px}table{width:100%;border-collapse:collapse;font-size:14px}td{padding:8px;border-bottom:1px solid #e5d6bb;vertical-align:top}tr.bad{background:#fde8e4}tr.back{background:#e6f4ec}small{color:#6b5a45}</style></head>
<body><h1>🧾 خصم الكسب وهم برا</h1><p>كل سطر: مدينة انخصم منها لأنها كسبت وصاحبها برا أكثر من الحد، أو رجعت لها فلوس. الأحمر خصم بالغلط، والأخضر الفلوس اللي رجعت.</p>
${list.length ? `<table>${rows}</table>` : "<p>ما فيه أحد للحين.</p>"}</body></html>`;
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
    if (!post && p[0] === "online") { // how many towns are being played right now (a number only: never who)
      return json({ n: this.onlineCount(vnow()) });
    }
    if (!post && p[0] === "map") {
      const plots = this.sql.exec("SELECT plot, owner, town, terrain, pop, happy, money, era, updated, renamed, moved >= ? AS moved FROM plots ORDER BY plot LIMIT 3000", MOVE_ROUND_AT).toArray();
      let fronts = [], flights = [], tags = {}, allies = [], medals = null, wanted = [], ghosts = []; try { ghosts = this.war.ghosts(); } catch { /* none */ } try { fronts = this.war.fronts(); flights = this.war.flights(); tags = this.war.mapTags(); allies = this.war.allyBoard(this.hiddenPlots()); medals = this.war.medalBoard(this.hiddenPlots()); wanted = this.war.wantedBoard(this.hiddenPlots()); } catch { /* the map never fails for the war */ }
      const hid = this.hiddenPlots();
      if (hid.size) return json({ plots: plots.filter((t) => !hid.has(t.plot)), fronts: fronts.filter((f) => !hid.has(f.a) && !hid.has(f.b)), flights: flights.filter((f) => !hid.has(f.from) && !hid.has(f.to)), tags: Object.fromEntries(Object.entries(tags).filter(([k]) => !hid.has(Number(k)))) , allies, medals, wanted, ghosts });
      return json({ plots, fronts, flights, tags, allies, medals, wanted, ghosts });
    }
    if (!post && p[0] === "warscore" && p[1] && p[2]) { // «📊 نتيجة الحرب» from the bulletin: two towns by name (or plot)
      const hid = this.hiddenPlots(), plotOf = (v) => { try { v = decodeURIComponent(v).trim(); } catch { return null; } if (/^\d+$/.test(v)) return int(v); return this.sql.exec("SELECT plot FROM plots WHERE town = ?", v).toArray()[0]?.plot ?? null; };
      const a = plotOf(p[1]), b = plotOf(p[2]);
      if (a == null || b == null || hid.has(a) || hid.has(b)) return json({ error: "ما لقيت المدينة" });
      return json(this.war.warScore(a, b));
    }
    if (!post && p[0] === "town" && p[1]) {
      const plot = int(p[1]);
      const town = this.sql.exec("SELECT plot, owner, town, terrain, pop, happy, money, era, updated, snapshot, restarted, save_version AS saveVersion FROM plots WHERE plot = ?", plot).toArray()[0];
      if (!town || (this.hiddenPlots().has(plot) && town.owner !== name)) return json({ error: "no such town" }, 404);
      const comments = this.sql.exec("SELECT author, text, at FROM comments WHERE code = ? ORDER BY id DESC LIMIT 30", `w${plot}`).toArray();
      // a visitor never reads the town's money (the owner, 11 Dec 2026: only «🛸 مسيّرة تجسس» tells it); the owner reads it whole
      // with his key (below). A new object: the row Cloudflare's SQL gives back is not written to (11 Dec 2026: the money still showed)
      const shown = { ...town, money: 0, snapshot: visitorSnapshot(town.snapshot) };
      return json({ town: shown, comments, damage: this.war.publicDamage(plot) });
    }
    if (post && p[0] === "join") {
      const name = clean(body.name, 16);
      if (!NAME_RE.test(name)) return json({ error: "bad name" }, 400);
      if (badText(name) || this.moderation.blockedName(name)) return json({ error: "اختر لقب مناسب للعبة" }, 422);
      if (this.sql.exec("SELECT 1 FROM players WHERE name = ?", name).toArray().length) return json({ error: "taken" }, 409);
      const secret = makeSecret(), recovery = makeCode() + makeCode();
      this.sql.exec("INSERT INTO players (name, secret, recovery, created, plot, device) VALUES (?, ?, ?, ?, NULL, ?)", name, await hash(secret), await hash(recovery), vnow(), device);
      return json({ name, secret, recovery });
    }
    if (post && p[0] === "recover") {
      const name = clean(body.name, 16), secret = makeSecret();
      const [recovery, key] = await Promise.all([hash(String(body.recovery || "").toUpperCase().trim()), hash(secret)]);
      const row = this.sql.exec("SELECT recovery, plot, banned FROM players WHERE name = ?", name).toArray()[0];
      if (!row || row.recovery !== recovery) return json({ error: "wrong" }, 403);
      if (row.banned) return json({ error: "banned" }, 403);
      this.sql.exec("UPDATE players SET secret = ? WHERE name = ?", key, name);
      return json({ name, secret, plot: row.plot });
    }
    if (post && p[0] === "google" && p[1] === "login") { // «الدخول بحساب قوقل»: a linked Google account → its player, with a key of its own
      const sub = await googleSub(body.credential);
      if (!sub) return json({ error: "ما قدرنا نتأكد من حساب قوقل، جرّب مرة ثانية" }, 403);
      const secret = makeSecret();
      const [google, key] = await Promise.all([hash("g:" + sub), hash(secret)]);
      const pl = this.sql.exec("SELECT name, plot, banned FROM players WHERE google = ?", google).toArray()[0];
      if (!pl) return json({ error: "none" }, 404); // no player linked to this Google account yet
      if (pl.banned) return json({ error: "banned" }, 403);
      this.sql.exec("INSERT INTO keys (name, secret, at) VALUES (?, ?, ?)", pl.name, key, vnow());
      return json({ name: pl.name, secret, plot: pl.plot });
    }
    if (post && p[0] === "handoff" && p[1] === "claim") { // the new app: a move code → this player, with a key of its own
      const now = vnow();
      this.handoffFails = this.handoffFails.filter((t) => now - t < 60000);
      if (this.handoffFails.length > 30) return json({ error: "محاولات كثير، جرّب بعد دقيقة" });
      const raw = String(body.code || ""), long = raw.length > 6;
      const code = long ? raw.replace(/[^a-f0-9]/g, "").slice(0, 32) : raw.replace(/\D/g, "").slice(0, 6);
      const secret = makeSecret(), key = await hash(secret);
      const row = this.sql.exec("SELECT name, at FROM handoff WHERE code = ?", code).toArray()[0];
      if (!row || now - row.at > (long ? 7 * 86400000 : 86400000)) { this.handoffFails.push(now); return json({ error: "الرمز غلط أو انتهى (صالح ٢٤ ساعة)" }); }
      this.sql.exec("DELETE FROM handoff WHERE code = ?", code);
      const pl = this.sql.exec("SELECT name, plot, banned FROM players WHERE name = ?", row.name).toArray()[0];
      if (!pl) return json({ error: "ما لقيت الحساب" });
      if (pl.banned) return json({ error: "banned" }, 403);
      this.sql.exec("INSERT INTO keys (name, secret, at) VALUES (?, ?, ?)", pl.name, key, now);
      return json({ name: pl.name, secret, plot: pl.plot });
    }
    // everything below needs the player's own secret
    const name = clean(body.name, 16), me = await this.playerWithKey(name, body.secret);
    if (!me) return json({ error: "who are you" }, 403);
    if (me.banned) return json({ error: "banned" }, 403);
    if (device) this.sql.exec("UPDATE players SET device = ? WHERE name = ? AND (device IS NULL OR device != ?)", device, name, device);
    if (post && p[0] === "cup") return this.cupWorld(name, me, body);
    if (post && p[0] === "google" && p[1] === "link") { // link this player to a Google account (one account, one player)
      const sub = await googleSub(body.credential);
      if (!sub) return json({ error: "ما قدرنا نتأكد من حساب قوقل، جرّب مرة ثانية" }, 403);
      const g = await hash("g:" + sub), player = await this.playerWithKey(name, body.secret);
      if (!player || player.banned) return json({ error: "banned" }, 403);
      const other = this.sql.exec("SELECT name FROM players WHERE google = ?", g).toArray()[0];
      if (other && other.name !== name) return json({ error: `حساب قوقل هذا مربوط بلاعب ثاني («${other.name}»)` }, 409);
      this.sql.exec("UPDATE players SET google = ? WHERE name = ?", g, name);
      return json({ ok: true });
    }
    if (post && p[0] === "google" && p[1] === "unlink") { this.sql.exec("UPDATE players SET google = NULL WHERE name = ?", name); return json({ ok: true }); }
    if (p[0] === "me") { // the player's own start and time played (only theirs: the owner wants nobody else's shown)
      const row = this.sql.exec("SELECT created, played, google, renamed FROM players WHERE name = ?", name).toArray()[0] || {};
      return json({ name, started: row.created || 0, played: row.played || 0, google: !!row.google, renamed: !!row.renamed });
    }
    if (post && p[0] === "feedback") {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      const img = typeof body.img === "string" && body.img ? body.img : "";
      if (img && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img) || img.length > FEED_IMG_MAX)) return json({ error: "الصورة كبيرة أو مو مدعومة، جرّب صورة ثانية" });
      if (!text && !img) return json({ error: "اكتب ملاحظتك أو أرفق صورة" });
      if (text.length > 600) return json({ error: "اختصر الملاحظة إلى ٦٠٠ حرف" });
      const now = vnow();
      const last = this.sql.exec("SELECT at FROM feedback WHERE name = ? ORDER BY at DESC LIMIT 1", name).toArray()[0];
      if (last && now - last.at < 20000) return json({ error: "انتظر شوي قبل ترسل ملاحظة ثانية" });
      const town = me.plot == null ? "" : this.sql.exec("SELECT town FROM plots WHERE plot = ?", me.plot).toArray()[0]?.town || "";
      this.sql.exec("INSERT INTO feedback (name, town, text, at) VALUES (?, ?, ?, ?)", name, town, text || "📷 (صورة بدون كتابة)", now);
      if (img) {
        const fid = this.sql.exec("SELECT last_insert_rowid() AS id").toArray()[0].id;
        this.sql.exec("INSERT OR REPLACE INTO feedimg (fid, data) VALUES (?, ?)", fid, img);
        // the newest 300 pictures are kept, and none whose note is gone
        this.sql.exec("DELETE FROM feedimg WHERE fid NOT IN (SELECT id FROM feedback) OR fid NOT IN (SELECT fid FROM feedimg ORDER BY fid DESC LIMIT 300)");
      }
      return json({ ok: true });
    }
    if (post && p[0] === "clientlog") { // the phone's note of a page cut off (js/crumbs.js): kept for the owner's panel only
      const list = (Array.isArray(body.list) ? body.list : []).slice(0, 5);
      const now = vnow();
      const recent = this.sql.exec("SELECT COUNT(*) AS n FROM clientlog WHERE name = ? AND at > ?", name, now - 3600000).toArray()[0].n;
      if (recent >= 20) return json({ ok: true }); // enough from one phone in an hour: the rest is the same story
      const town = me.plot == null ? "" : this.sql.exec("SELECT town FROM plots WHERE plot = ?", me.plot).toArray()[0]?.town || "";
      for (const it of list.slice(0, 20 - recent)) {
        const kind = ["crash", "glreload"].includes(it?.kind) ? it.kind : "other";
        let data = ""; try { data = JSON.stringify({ ...(it?.data && typeof it.data === "object" ? it.data : {}), sentAt: int(it?.at) }).slice(0, 3000); } catch { data = "{}"; }
        this.sql.exec("INSERT INTO clientlog (name, town, kind, data, at) VALUES (?, ?, ?, ?, ?)", name, town, kind, data, now);
        // the same script error on three players' phones within 6 hours: the owner hears of it (once a day each)
        try {
          const err = String(it?.data?.errs?.[0] || "").split(" @")[0].slice(0, 100);
          if (err.length > 8) {
            const n = this.sql.exec("SELECT COUNT(DISTINCT name) AS n FROM clientlog WHERE at > ? AND instr(data, ?) > 0", now - 6 * 3600000, err).toArray()[0].n;
            if (n >= 3) this.ownerAlert(`err_${[...err].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)}`, "🧯 عطل يتكرر", `${n} لاعبين: ${err}`, 24 * 3600000);
          }
        } catch { /* fine */ }
      }
      this.sql.exec("DELETE FROM clientlog WHERE id NOT IN (SELECT id FROM clientlog ORDER BY id DESC LIMIT 1000)");
      return json({ ok: true });
    }
    if (post && p[0] === "newname") { // the player changes their own name, once only
      if (this.sql.exec("SELECT 1 FROM namefix WHERE name = ?", name).toArray().length) return json({ error: "الإدارة طالبة منك تغيير اسمك، غيّره من التنبيه اللي جاك" });
      if (this.sql.exec("SELECT renamed FROM players WHERE name = ?", name).toArray()[0]?.renamed) return json({ error: "غيّرت اسمك قبل، ما يتغير مرة ثانية" });
      const newName = clean(body.newName, 16);
      if (!NAME_RE.test(newName) || badText(newName) || this.moderation.blockedName(newName)) return json({ error: "الاسم ما يصلح. اختر لقب مناسب للعبة (٣ حروف وأكثر)" });
      if (newName === name) return json({ error: "اكتب اسم غير اسمك الحالي" });
      if (this.sql.exec("SELECT 1 FROM players WHERE name = ?", newName).toArray().length) return json({ error: "هالاسم مأخوذ، اختر غيره" });
      this.txn(() => {
        this.renamePlayer(name, newName);
        this.sql.exec("UPDATE players SET renamed = 1 WHERE name = ?", newName);
      });
      for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.name === name) ws.serializeAttachment({ ...a, name: newName }); }
      if (me.plot != null) this.live({ t: "town", plot: me.plot });
      return json({ ok: true, name: newName });
    }
    const fix = this.sql.exec("SELECT what, reasons, note, due, removed FROM namefix WHERE name = ?", name).toArray()[0];
    if (p[0] === "namefix") { // the player changes the names the owner asked for (name and/or town)
      if (!fix) return json({ error: "ما فيه طلب تغيير" });
      const t = me.plot != null ? this.sql.exec("SELECT town FROM plots WHERE plot = ?", me.plot).toArray()[0] : null;
      const wantName = fix.what !== "town", wantTown = fix.what !== "name" && !!t;
      const newName = wantName ? clean(body.newName, 16) : name, newTown = wantTown ? clean(body.newTown, 20) : t?.town;
      if (wantName) {
        if (!NAME_RE.test(newName) || badText(newName) || this.moderation.blockedName(newName)) return json({ error: "اسمك الجديد ما يصلح. اختر لقب مناسب للعبة." });
        if (newName === name) return json({ error: "اكتب اسم غير اسمك القديم" });
        if (this.sql.exec("SELECT 1 FROM players WHERE name = ?", newName).toArray().length) return json({ error: "هالاسم مأخوذ، اختر غيره" });
      }
      if (wantTown) {
        if (newTown.length < 2 || badText(newTown) || this.moderation.blockedName(newTown)) return json({ error: "اختر اسم مناسب لمدينتك" });
        if (townNameKey(newTown) === townNameKey(t.town)) return json({ error: "اكتب اسم مدينة غير القديم" });
        if (this.nameTaken(newTown, me.plot)) return json({ error: "فيه مدينة بالجوف بهالاسم، اختر غيره" });
      }
      if (wantName) {
        this.renamePlayer(name, newName);
      }
      if (wantTown) {
        this.sql.exec("UPDATE plots SET town = ? WHERE plot = ?", newTown, me.plot);
        this.news("rename", `✏️ «${t.town}» صار اسمها «${newTown}»`, me.plot, 0);
      }
      this.sql.exec("DELETE FROM namefix WHERE name = ?", name);
      if (me.plot != null) this.live({ t: "town", plot: me.plot });
      return json({ ok: true, name: newName, town: newTown || null });
    }
    if (p[0] === "claim" && fix) return json({ error: "غيّر اسمك أول: الإدارة طالبة منك تغييره" });
    if (p[0] === "claim") {
      const plot = int(body.plot), town = clean(body.town, 20) || "هجرة";
      if (me.plot != null) return json({ error: "you have a town", plot: me.plot }, 409);
      if (plot < 0 || plot >= 5000 || badText(town) || this.moderation.blockedName(town)) return json({ error: "bad" }, 400);
      if (this.sql.exec("SELECT 1 FROM plots WHERE plot = ?", plot).toArray().length) return json({ error: "taken" }, 409);
      if (this.nameTaken(town)) return json({ error: "name taken" }, 422); // every town in al-Jouf has its own name
      const now = vnow();
      const celebration = this.txn(() => {
        this.war.updateMedalPlot(plot); // any legacy medal on this vacant plot belonged to its previous town
        this.sql.exec("INSERT INTO plots (plot, owner, town, terrain, pop, happy, money, era, updated, snapshot) VALUES (?, ?, ?, ?, 9, 55, 0, 0, ?, '')", plot, name, town, clean(body.terrain, 12), now);
        this.sql.exec("UPDATE players SET plot = ? WHERE name = ?", plot, name);
        this.news("town", `🏕️ تأسست «${town}» بأرض الجوف. حيّاهم الله`, plot, 0, false);
        return this.celebrateCityCount(now);
      });
      if (celebration) this.publishCityMilestone(celebration);
      else this.live({ t: "news" });
      this.welcomeGift(name, plot); // a new town: the welcome gift (once per player)
      return json({ ok: true, plot });
    }
    if (post && p[0] === "move") { // «انقل مدينتك»: the whole town goes to other land, with everything in it
      if (me.plot == null) return json({ error: "ما عندك مدينة تنقلها" });
      const from = me.plot, to = int(body.plot), now = vnow();
      if (to < 0 || to >= WORLD.cols * WORLD.rows || to === from) return json({ error: "اختر أرض ثانية فاضية" });
      if (this.sql.exec("SELECT 1 FROM plots WHERE plot = ?", to).toArray().length) return json({ error: "الأرض انأخذت، اختر غيرها" });
      const t = this.sql.exec("SELECT town, moved FROM plots WHERE plot = ?", from).toArray()[0];
      if (!t) return json({ error: "ما عندك مدينة تنقلها" });
      if (t.moved >= MOVE_ROUND_AT) return json({ error: "نقلت مدينتك قبل، النقل مرة وحدة بس" });
      if (this.war.inFlight(from)) return json({ error: "فيه عملية حربية بالجو تخص مدينتك، انتظر لين توصل" });
      this.txn(() => {
        this.sql.exec("UPDATE plots SET plot = ?, moved = ? WHERE plot = ?", to, now, from);
        const snap = this.sql.exec("SELECT snapshot FROM plots WHERE plot = ?", to).toArray()[0]?.snapshot;
        if (snap) try { const o = JSON.parse(snap); if (o.world) { o.world.plot = to; this.sql.exec("UPDATE plots SET snapshot = ? WHERE plot = ?", JSON.stringify(o), to); } } catch { /* an unreadable save stays as it is */ }
        for (const tbl of ["players", "reports", "chat", "citizen_support_push", "pushsubs", "awayfix", "wnews"]) this.sql.exec(`UPDATE ${tbl} SET plot = ? WHERE plot = ?`, to, from);
        this.sql.exec("UPDATE comments SET code = ? WHERE code = ?", `w${to}`, `w${from}`);
        this.war.moveTown(from, to);
      });
      for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.plot === from) ws.serializeAttachment({ ...a, plot: to }); }
      const was = worldPlace(from), now2 = worldPlace(to);
      this.news("move", `🚚 «${name}» هاجر بمدينته «${t.town}» من ${was} إلى ${was === now2 ? `أرض ثانية في ${now2}` : now2}`, to);
      this.live({ t: "town", plot: from }); this.live({ t: "town", plot: to });
      return json({ ok: true, plot: to, from });
    }
    if (p[0] === "sync") {
      if (me.plot == null) return json({ error: "no town" }, 400);
      const sent = String(body.snapshot || "");
      if (sent.length > MAX_SNAPSHOT) return json({ error: "snapshot too big" }, 413);
      const snapshot = Board.grownSnapshot(sent).snapshot; // a phone still on the old, smaller map: laid out in the middle like the rest
      const was = this.sql.exec("SELECT town, owner, pop, era, money, updated, restarted, length(snapshot) > 0 AS hasSave, save_version AS saveVersion FROM plots WHERE plot = ?", me.plot).toArray()[0];
      if (!was) return json({ error: "no town" }, 400);
      // a copy of the town from before its fresh start (another phone): refused; that phone takes the new town
      if (was.restarted && int(body.restartAt) < was.restarted) return json({
        ok: false, restarted: was.restarted, town: was.town, hasSave: !!was.hasSave, saveVersion: was.saveVersion
      });
      const write = body.saveWrite;
      const tracked = typeof write === "string" && /^[a-f0-9-]{36}$/.test(write);
      const conflict = () => json({ ok: false, conflict: true, error: "فيه حفظ أحدث لمدينتك على السيرفر." });
      if (tracked) {
        if (!snapshot) return json({ error: "missing snapshot" }, 400);
        // A close or lost response may leave the phone with a write it sent but could not confirm.
        if (was.saveVersion === write) return json({ ok: true, town: was.town, saveVersion: write });
        if (body.saveVersion !== was.saveVersion && !pendingSaveMatches(was.saveVersion, body.pendingWrites)) return conflict();
      } else if (was.saveVersion && !was.saveVersion.startsWith("legacy-")) {
        return conflict(); // an installed app with old code must update before it can write again
      }
      const saveVersion = tracked ? write : "legacy-" + crypto.randomUUID();
      // back after a while away: a town gains at most AWAY_CAP for its stage while its mayor is out (old
      // games on phones without the cap too). Only what is above the cap is taken back; the money it had
      // when it left (the last sync before) is never touched. A little room is left for the minutes played since.
      const awayMs = this.env?.WAR_TEST === "1" ? 10000 : 10 * 60000; // local tests: 10 s
      // (a town that left in debt is measured from zero: the away shield clears debts, and that is not income)
      const base = Math.max(0, was?.money || 0);
      const inGap = !!(this.gap && vnow() < this.gap.until && was?.updated >= this.gap.from); // playing when the server stopped: not away
      if (was && was.updated && !inGap && vnow() - was.updated > awayMs && int(body.money) > base && !this.inFrontSince(me.plot, was.updated)) {
        const cap = AWAY_CAP[Math.min(AWAY_CAP.length - 1, Math.max(was.era || 0, int(body.era)))] ?? AWAY_CAP[0];
        const taken = int(body.money) - base - Math.round(cap * 1.1);
        if (taken > 0) {
          this.war.fine(me.plot, taken, "away cap", `🧾 تصحيح: مدينتك كسبت وانت برا أكثر من الحد (${cap.toLocaleString("en-US")} ريال لـ${ERAS[was.era || 0]?.name || "مدينتك"}). رجّعنا الزيادة بس (${taken.toLocaleString("en-US")} ريال)، وفلوسك اللي كانت قبل ما انلمست.`);
          this.sql.exec("INSERT INTO awayfix (plot, owner, town, before, after, cap, taken, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", me.plot, was.owner, was.town, was.money || 0, int(body.money), cap, taken, vnow());
          body.money = int(body.money) - taken;
          this.live({ t: "war" }, me.plot);
        }
      }
      // the phone's clock pushed ahead: the town claims hours the world has not reached yet (the old way to get
      // the away money again and again). Whatever it gained since its last sync is taken back, until the world
      // catches up with it; the money it had before is never touched.
      if (was && body.ledger && Number.isFinite(Number(body.ledger.day))) {
        const meta = (k) => Number(this.sql.exec("SELECT value FROM meta WHERE key = ?", k).toArray()[0]?.value || 0);
        const now = vnow(), slowAt = meta("slow_at") || now, fastAt = meta("fast_at") || now;
        const worldHour = joufHours(now, { epoch: WORLD_EPOCH, slowAt, fastAt }), ahead = Number(body.ledger.day) - worldHour;
        const taken = int(body.money) - base;
        if (ahead > 6 && taken > 0 && !inGap) {
          this.war.fine(me.plot, taken, "clock ahead", `🧾 تصحيح: ساعة جوالك كانت مقدّمة، فاللعبة حسبت وقت ما مرّ. رجّعنا الفلوس اللي جت منه (${taken.toLocaleString("en-US")} ريال)، وفلوسك اللي كانت قبل ما انلمست. خلّ ساعة الجوال على الوقت الصحيح.`);
          this.sql.exec("INSERT INTO awayfix (plot, owner, town, before, after, cap, taken, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", me.plot, was.owner, was.town, was.money || 0, int(body.money), -1, taken, now);
          body.money = int(body.money) - taken;
          this.live({ t: "war" }, me.plot);
        }
      }
      if (was) {
        const era = int(body.era), pop = int(body.pop);
        // a stage reached for the first time only: one lost to a war and won back is never news (the owner, 5 Dec 2026: no word on al-Jouf of a drop)
        if (era > (was.era || 0) && ERAS[era]) {
          let peak = was.era || 0;
          try { const a = this.war.acct(me.plot); peak = Math.max(peak, a.peakEra || 0); if (era > (a.peakEra || 0)) { a.peakEra = era; this.war.saveAcct(me.plot, a); } } catch { /* the news only */ }
          if (era > peak) this.news("era", `🏙️ «${was.town}» صارت ${ERAS[era].name}!`, me.plot, era);
        }
        const mark = POP_MARKS.filter((m) => pop >= m && (was.pop || 0) < m).pop();
        if (mark) this.news("pop", `👨‍👩‍👧 «${was.town}» وصل عدد سكانها ${mark.toLocaleString("en-US")}`, me.plot, mark);
      }
      // A sync from a phone that hasn't read the credit yet must keep it in the town's server balance.
      let seen = body.warSeq;
      if (!Number.isSafeInteger(seen)) {
        try { seen = int(JSON.parse(snapshot || "{}").war?.seq); } catch { seen = 0; }
      }
      const pendingCredits = this.sql.exec(`SELECT COALESCE(-SUM(json_extract(data, '$.amount')), 0) total FROM war
        WHERE tbl = 'charge' AND k1 = ? AND json_extract(data, '$.why') IN ('citizenSupport', 'cityMilestone') AND json_extract(data, '$.seq') > ?`,
        String(me.plot), Math.max(0, seen)).toArray()[0].total;
      if (was.hasSave) this.war.settleMarketFood(me.plot);
      this.sql.exec("UPDATE plots SET pop = ?, happy = ?, money = ?, era = ?, updated = ?, snapshot = CASE WHEN ? = '' THEN snapshot ELSE ? END, save_version = ? WHERE plot = ?",
        int(body.pop), int(body.happy), int(body.money) + pendingCredits, int(body.era), vnow(), snapshot, snapshot, saveVersion, me.plot);
      if (body.pending && typeof body.pending === "object") { const pj = JSON.stringify({ n: int(body.pending.n), who: clean(body.pending.who, 30), text: clean(body.pending.text, 140), decision: clean(body.pending.decision, 60) }); this.sql.exec("UPDATE plots SET pending = ? WHERE plot = ?", pj, me.plot); }
      if (body.ledger && typeof body.ledger === "object") { const lj = JSON.stringify(body.ledger); if (lj.length < 40000) this.sql.exec("UPDATE plots SET ledger = ? WHERE plot = ?", lj, me.plot); }
      if (snapshot) this.live({ t: "town", plot: me.plot }); // its look changed: open maps and visitors refresh
      return json({ ok: true, town: was.town, saveVersion });
    }
    if (p[0] === "restart") { // the mayor starts the town again from nothing, on the same land with the same name (once a day)
      if (me.plot == null) return json({ error: "ما عندك مدينة" });
      const t = this.sql.exec("SELECT town, restarted, save_version AS saveVersion FROM plots WHERE plot = ?", me.plot).toArray()[0];
      if (!t) return json({ error: "ما عندك مدينة" });
      const wait = (t?.restarted || 0) + 86400000 - vnow();
      if (wait > 0) return json({ error: `بدأت من جديد قريب: تقدر مرة ثانية بعد ${Math.ceil(wait / 3600000)} ساعة` });
      try { this.war.restartKO(me.plot); } catch { /* the restart goes on */ } // at war: a knockout, its enemy wins now (the owner, 9 Dec 2026)
      this.war.resetTown(me.plot);
      const saveVersion = t.saveVersion && !t.saveVersion.startsWith("legacy-") ? crypto.randomUUID() : "";
      const at = vnow();
      this.sql.exec("UPDATE plots SET pop = 9, happy = 55, money = 0, era = 0, snapshot = '', save_version = ?, pending = NULL, reminded = 0, restarted = ?, updated = ? WHERE plot = ?", saveVersion, at, at, me.plot);
      this.news("restart", `🔄 «${t.town}» بدأت من جديد. الله يوفقهم`, me.plot);
      this.live({ t: "town", plot: me.plot });
      return json({ ok: true, restarted: at, saveVersion });
    }
    if (p[0] === "handoff") { // a move for this account: a long token for the home-screen link (7 days) and a 6-digit code to type (24 hours); each works once
      const now = vnow();
      this.sql.exec("DELETE FROM handoff WHERE name = ? OR (length(code) = 6 AND at < ?) OR at < ?", name, now - 86400000, now - 7 * 86400000);
      let code; do { code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)); } while (this.sql.exec("SELECT 1 FROM handoff WHERE code = ?", code).toArray().length);
      const token = makeSecret();
      this.sql.exec("INSERT INTO handoff (code, name, at) VALUES (?, ?, ?)", code, name, now);
      this.sql.exec("INSERT INTO handoff (code, name, at) VALUES (?, ?, ?)", token, name, now);
      return json({ code, token });
    }
    if (p[0] === "push" && p[1] === "test") {
      if (me.plot == null) return json({ error: "no town" }, 400);
      const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
      const subs = endpoint
        ? this.sql.exec("SELECT k, endpoint, p256dh, auth FROM pushsubs WHERE plot = ? AND k = ?", me.plot, await hash(endpoint)).toArray()
        : this.sql.exec("SELECT k, endpoint, p256dh, auth FROM pushsubs WHERE plot = ?", me.plot).toArray();
      if (!subs.length) return json({ error: "ما فيه اشتراك مسجّل لهالجهاز. فعّل التنبيهات أول." });
      const receipt = typeof body.receipt === "string" && /^[a-f0-9-]{36}$/.test(body.receipt) ? body.receipt : undefined;
      const message = { title: "🔔 تجربة التنبيهات", body: "وصلتك تجربة التنبيه من عالم الجوف.", tag: receipt ? `test-${receipt}` : "test", receipt };
      const statuses = await Promise.all(subs.map((sub) => this.sendPush(sub, message, "60")));
      const phones = statuses.filter((status) => status >= 200 && status < 300).length;
      if (phones) return json({ ok: true, phones });
      const expired = !!endpoint && statuses.some((status) => status === 404 || status === 410);
      const code = statuses.find((st) => st && (st < 200 || st >= 300)) ?? 0;
      return json({ expired, error: expired ? "اشتراك هالجهاز انتهى." : `مزوّد الإشعارات ما قبل التجربة (الرد: ${code || "ما وصل"}). جرّب بعد شوي، ولو تكرر أرسل الرقم للمطور.` });
    }
    if (p[0] === "push" && p[1] === "sub") { // this phone wants notifications for the player's town
      const endpoint = String(body.endpoint || "");
      const okUrl = /^https:\/\//.test(endpoint) || (this.env?.WAR_TEST === "1" && /^http:\/\/localhost/.test(endpoint)); // local tests: a fake push service
      if (!okUrl || endpoint.length > 1000 || me.plot == null) return json({ error: "bad" }, 400);
      if (body.keys != null && !pushKeys(body.keys)) return json({ error: "subscription keys" }, 400);
      const key = await hash(endpoint);
      if (!this.sql.exec("SELECT 1 FROM players WHERE name = ? AND plot = ? AND banned = 0", name, me.plot).toArray().length) return json({ error: "no town" }, 403);
      this.sql.exec(`INSERT INTO pushsubs (k, plot, endpoint, created, p256dh, auth) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(k) DO UPDATE SET plot = excluded.plot,
        p256dh = COALESCE(excluded.p256dh, pushsubs.p256dh), auth = COALESCE(excluded.auth, pushsubs.auth)`,
      key, me.plot, endpoint, vnow(), body.keys?.p256dh ?? null, body.keys?.auth ?? null);
      return json({ ok: true });
    }
    if (p[0] === "rename") {
      // the mayor may rename the town once
      if (me.plot == null) return json({ error: "no town" }, 400);
      const row = this.sql.exec("SELECT town, renamed FROM plots WHERE plot = ?", me.plot).toArray()[0];
      const town = clean(body.town, 20);
      if (!row) return json({ error: "no town" }, 400);
      if (row.renamed) return json({ error: "غيّرت الاسم قبل، ما يتغير مرة ثانية" }, 200);
      if (town.length < 2 || badText(town) || this.moderation.blockedName(town)) return json({ error: "اختر اسم مناسب لمدينتك" }, 200);
      if (townNameKey(town) === townNameKey(row.town)) return json({ error: "هذا نفس الاسم" }, 200);
      if (this.nameTaken(town, me.plot)) return json({ error: "الاسم مأخوذ لمدينة ثانية بالجوف، اختر غيره" }, 200);
      this.sql.exec("UPDATE plots SET town = ?, renamed = 1 WHERE plot = ?", town, me.plot);
      this.news("rename", `✏️ «${row.town}» صار اسمها «${town}»`, me.plot, 0);
      this.live({ t: "town", plot: me.plot });
      return json({ ok: true, town });
    }
    if (post && p[0] === "town" && p[1] && !p[2]) { // the owner's own town, whole (its money too): read with his key
      const plot = int(p[1]);
      const town = this.sql.exec("SELECT plot, owner, town, terrain, pop, happy, money, era, updated, snapshot, restarted, save_version AS saveVersion FROM plots WHERE plot = ?", plot).toArray()[0];
      if (!town || town.owner !== name) return json({ error: "no such town" }, 404);
      // only which save the server holds (the game's check on entry, 18 Dec 2026): a few bytes, not the whole town
      if (body.only === "version") return json({ town: { plot: town.plot, owner: town.owner, town: town.town, restarted: town.restarted, saveVersion: town.saveVersion } });
      return json({ town, comments: [], damage: this.war.publicDamage(plot) });
    }
    if (p[0] === "town" && p[2] === "comment") {
      const plot = int(p[1]), text = clean(body.text, 200);
      if (!text || badText(text)) return json({ error: "bad" }, 400);
      if (!this.sql.exec("SELECT 1 FROM plots WHERE plot = ?", plot).toArray().length) return json({ error: "no such town" }, 404);
      this.sql.exec("INSERT INTO comments (code, author, text, at) VALUES (?, ?, ?, ?)", `w${plot}`, name, text, vnow());
      this.sql.exec("DELETE FROM comments WHERE code = ? AND id NOT IN (SELECT id FROM comments WHERE code = ? ORDER BY id DESC LIMIT 100)", `w${plot}`, `w${plot}`);
      return json({ ok: true });
    }
    if (p[0] === "war" && p[1]) {
      const who = this.sql.exec("SELECT name, plot, created FROM players WHERE name = ?", name).toArray()[0];
      const hid = this.hiddenPlots();
      if (hid.size) { // a hidden town: nobody reaches it, and it reaches nobody
        const target = [body.other, body.to, body.plot, body.enemy, body.from, body.target, body.cand].map((v) => (v == null ? null : Math.round(Number(v)))).find((v) => v != null && hid.has(v));
        if (target != null && p[1] !== "state") return json({ error: "ما لقيت المدينة" });
        if (who && hid.has(who.plot) && (["rel", "launch", "salvo", "air", "ally", "council", "navy"].includes(p[1]) || (p[1] === "port" && ["raid", "right"].includes(body.kind)))) return json({ error: "مدينتك موقوفة مؤقتًا من الحروب" });
      }
      if (p[1] === "trade") {
        if (who?.plot == null) return json({ error: "أسس مدينتك عشان تدخل السوق" });
        const trade = () => this.war.tradeMarket(body, who, hid);
        const res = this.txn(trade);
        if (res.ok && body.act === "buy") this.live({ t: "war" }, Number(body.from));
        return json(res);
      }
      const res = this.war.handle(p[1], body, who);
      if (hid.size && p[1] === "feed" && Array.isArray(res.items)) res.items = res.items.filter((it) => ![it.from, it.to, it.by, it.other].some((x) => hid.has(x)));
      await this.armWar(); // the next strike lands on time, even if nobody asks
      if (p[1] === "state") { // what the owner asks of this player, and whether the town is still on the map
        if (fix) res.namefix = { what: fix.what, reasons: JSON.parse(fix.reasons || "[]").map((r) => NAMEFIX_REASONS[r]).filter(Boolean), note: fix.note || "", due: fix.due, removed: !!fix.removed };
        if (me.plot == null) res.noTown = true;
      }
      return json(res, res.error === "not found" ? 404 : 200); // a refusal comes back as { error: "why, in Arabic" }
    }
    if (p[0] === "chat") {
      const text = clean(body.text, 200);
      if (!text) return json({ error: "اكتب شي" }, 200);
      const now = vnow();
      const { chat_warned, chat_muted_until } = this.sql.exec("SELECT chat_warned, chat_muted_until FROM players WHERE name = ?", name).toArray()[0];
      if (chat_muted_until > now) {
        const minutes = Math.ceil((chat_muted_until - now) / 60000).toLocaleString("ar-SA");
        return json({ error: `الشات موقوف عندك مؤقتًا. باقي ${minutes} د.` });
      }
      if (this.moderation.blockedChat(text) || badText(text)) {
        if (chat_warned) {
          this.sql.exec("UPDATE players SET chat_warned = 0, chat_muted_until = ? WHERE name = ?", now + CHAT_MUTE_MS, name);
          return json({ error: "تكرر الكلام الممنوع. تم كتمك في الشات لمدة ١٠ دقائق." });
        }
        this.sql.exec("UPDATE players SET chat_warned = 1, chat_muted_until = 0 WHERE name = ?", name);
        return json({ error: "تنبيه: رسالتك فيها اسم أو كلام ممنوع. التكرار يوقف إرسال الشات ١٠ دقائق." });
      }
      const last = this.sql.exec("SELECT at FROM chat WHERE name = ? ORDER BY id DESC LIMIT 1", name).toArray()[0];
      if (last && now - last.at < 6000) return json({ error: "على هونك: رسالة كل ٦ ثواني" }, 200);
      const town = me.plot != null ? this.sql.exec("SELECT town FROM plots WHERE plot = ?", me.plot).toArray()[0]?.town || "" : "";
      this.sql.exec("INSERT INTO chat (name, plot, town, text, at) VALUES (?, ?, ?, ?, ?)", name, me.plot, town, text, now);
      this.sql.exec("DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 500)");
      const message = this.sql.exec("SELECT id, name, plot, town, text, at FROM chat ORDER BY id DESC LIMIT 1").toArray()[0];
      this.live({ t: "chat", message });
      // someone named you or your town: a notification on your phone
      const low = text.toLowerCase();
      for (const t of this.sql.exec("SELECT plot, owner, town FROM plots").toArray()) {
        if (t.plot === me.plot) continue;
        if ((t.town && t.town.length >= 3 && low.includes(t.town.toLowerCase())) || (t.owner && t.owner.length >= 3 && low.includes(t.owner.toLowerCase()))) this.push(t.plot, "💬 شات الجوف", `${name}: ${text}`, "chat");
      }
      return json({ ok: true, message });
    }
    if (p[0] === "report") {
      this.sql.exec("INSERT INTO reports (plot, by, reason, at) VALUES (?, ?, ?, ?)", int(body.plot), name, clean(body.reason, 200), vnow());
      try { const town = this.sql.exec("SELECT town FROM plots WHERE plot = ?", int(body.plot)).toArray()[0]?.town || "مدينة"; this.ownerAlert("report", "🚩 بلاغ جديد", `على «${town}»: ${clean(body.reason, 80)}`); } catch { /* fine */ }
      return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  }
}

/**
 * «الدخول بحساب قوقل» on the iPhone: Google posts the sign-in here (ux_mode "redirect"). It is checked (the double
 * cookie Google sets, and the token itself), then handed to the game in this tab only (sessionStorage), and the game
 * opens and finishes it (js/ui-account.js googleResume). Nothing is stored on the server here.
 */
async function googleBack(request) {
  const page = (js) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>الرافعية</title><body style="background:#1d1915"><script>${js};location.replace("/")</script>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  if (request.method !== "POST") return page("");
  let form;
  try { form = await request.formData(); } catch { return page(""); }
  const credential = String(form.get("credential") || ""), token = String(form.get("g_csrf_token") || "");
  const cookie = (request.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith("g_csrf_token="))?.slice(13) || "";
  // the double cookie when the browser sends it (Safari may hold it back on Google's cross-site post); the signed token is the real check
  if (!credential || (cookie && token !== cookie) || !(await googleSub(credential))) return page(`try{sessionStorage.removeItem("rafaya-gcred")}catch(e){}`);
  return page(`try{sessionStorage.setItem("rafaya-gcred",${JSON.stringify(credential).replace(/</g, "\\u003c")})}catch(e){}`);
}

// what the owner's helper may read (GET only, never a change): everything the panel shows
const HELPER_READ = new Set(["jouf", "arms", "wars", "ghosts", "waraudit", "profile", "pending", "trend", "adminlog", "control", "health", "suspectwars", "samedevice", "playtime", "allychat", "name-rules", "feedbackimg", "citizen", "away"]);
let MAINT = { at: 0, on: false }; // the owner's «صيانة» switch, asked at most every 15 s

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/version") return new Response(JSON.stringify({ version: REQUIRED ?? VERSION, latest: VERSION }), { headers: { "content-type": "application/json", "cache-control": "no-store" } }); // the game checks it: an old copy must update
    if (request.method === "GET" && url.pathname === "/api/truce-trailer") {
      return Response.json({ variant: trailerVariant(Date.now()) }, { headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/google-back") return googleBack(request); // the iPhone's Google sign-in comes back here
    if (url.pathname.startsWith("/api/")) {
      const board = env.BOARD.get(env.BOARD.idFromName("rafaya"));
      return board.fetch(request);
    }
    const opening = request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html");
    if (opening) { // «🛠️ صيانة» from the owner's panel: the game's page is the maintenance page until he opens it again
      try {
        if (Date.now() - MAINT.at > 15000) MAINT = { at: Date.now(), on: !!(await env.BOARD.get(env.BOARD.idFromName("rafaya")).fetch(new Request(new URL("/api/maint", url))).then((r) => r.json()))?.on };
        if (MAINT.on) { const page = await env.ASSETS.fetch(new Request(new URL("/maintenance", url))); if (page.ok) return new Response(page.body, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "600" } }); }
      } catch { /* the game opens */ }
    }
    if (opening) {
      const requestHeaders = new Headers(request.headers);
      requestHeaders.delete("If-None-Match");
      requestHeaders.delete("If-Modified-Since");
      const page = await env.ASSETS.fetch(new Request(request, { headers: requestHeaders }));
      if (!page.ok || !page.headers.get("Content-Type")?.includes("text/html")) return page;
      const now = Date.now(), variant = trailerVariant(now);
      const response = new HTMLRewriter().on("body", { element(body) {
        body.setAttribute("data-truce-trailer", variant || "off");
        if (variant === "countdown") body.setAttribute("data-truce-left", String(TRUCE_END - now));
      } }).transform(page);
      const headers = new Headers(response.headers);
      headers.delete("ETag");
      headers.delete("Last-Modified");
      headers.set("Cache-Control", "no-store");
      return new Response(response.body, { status: response.status, headers });
    }
    const response = await env.ASSETS.fetch(request);
    // the game's own code and style: always asked again (a quick «not changed» when it is the same), so an installed
    // app never keeps old files after a release (29 Nov 2026: some apps kept the old game after updating)
    if (/^\/(js|css)\//.test(url.pathname) || url.pathname === "/admin" || url.pathname.endsWith(".html")) {
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", "no-cache");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
    if (url.pathname === "/" || ["/index.html", "/sw.js", "/manifest.webmanifest"].includes(url.pathname)) {
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", "no-cache, must-revalidate");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
    return response;
  }
};
