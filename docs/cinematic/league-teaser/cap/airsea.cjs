// Air and sea shots from the game's own launch films (the air-sea film kit), frame by frame at 30 fps (60 sim steps a second).
// node airsea.cjs [--sample] [--w 1080] [--from s] shot ...   -> teaser/game/<shot>/f%04d.jpg (+ <shot>.events.json)
const { chromium } = require("playwright"); const http = require("http"); const fs = require("fs"); const path = require("path");
const KIT = "/tmp/claude-0/s/414168006950/scratchpad/kit", OUT = "/tmp/claude-0/s/414168006950/scratchpad/teaser/game", FPS = 30, SIM = 60;
const SHOTS = { // name: [page, action, warm-up s, length s, speed, ignite s or null]
  runway: ["air", "runway", .03, 1.22, 1.0, null], climb: ["air", "climb", .04, 2.04, 1.0, null],
  f15: ["air", "f15", .05, 4.91, 1.03, null], prop: ["air", "prop", .04, 3.25, 1.0, null],
  b2: ["air", "b2", .08, 4.82, 1.0, null], "toma-launch": ["sea", "bs", .0, 4.64, .94, .34],
  toma: ["air", "toma", 2.77, 6.42, .94, null], "kasir-launch": ["sea", "sub", .32, 5.78, .94, .11],
  kasir: ["air", "kasir", 1.53, 6.51, .95, null],
};
const args = process.argv.slice(2), sample = args.includes("--sample");
const W = args.includes("--w") ? +args[args.indexOf("--w") + 1] : sample ? 540 : 1080, H = Math.round(W * 16 / 9);
const names = args.filter((a) => SHOTS[a]); if (!names.length) names.push(...Object.keys(SHOTS));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".exr": "application/octet-stream", ".webp": "image/webp", ".mp3": "audio/mpeg", ".png": "image/png" };
const srv = http.createServer((q, r) => { const f = path.join(KIT, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(KIT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
srv.listen(0, async () => {
  const port = srv.address().port;
  const br = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-background-timer-throttling"] });
  for (const name of names) {
    const [stage, action, pre, dur, speed, ignite] = SHOTS[name];
    const pg = await br.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    pg.on("pageerror", (e) => console.log("PAGE", name, e.message));
    await pg.route("https://fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
    await pg.goto(`http://127.0.0.1:${port}/${stage}.html`); await pg.waitForFunction("globalThis.__film", null, { timeout: 90000 });
    await pg.evaluate((x) => __film.start(x), action); await pg.waitForTimeout(1500);
    const step = (n, draw) => pg.evaluate((a) => __film.step(...a), [speed / SIM, n, draw]);
    const warm = Math.round(pre * SIM / speed); if (warm) await step(warm, false);
    const n = Math.round(dur * FPS), ig = ignite != null ? Math.round(ignite * FPS) : -1;
    const d = sample ? `${OUT}/_samples` : `${OUT}/${name}`; fs.mkdirSync(d, { recursive: true }); const t0 = Date.now();
    for (let j = 0; j < n; j++) {
      if (j === ig) await pg.evaluate((a) => __film.fire(a), action);
      const keep = !sample || j % 15 === 0; const b64 = await step(2, keep);
      if (keep && b64) fs.writeFileSync(sample ? `${d}/${name}-${String(j).padStart(4, "0")}.jpg` : `${d}/f${String(j).padStart(4, "0")}.jpg`, Buffer.from(b64, "base64"));
      if (j % 30 === 0) console.log(name, j, ((Date.now() - t0) / 1000).toFixed(1));
    }
    const ev = await pg.evaluate(() => __film.events());
    fs.writeFileSync(sample ? `${d}/${name}.events.json` : `${OUT}/${name}.events.json`, JSON.stringify({ frames: n, fps: FPS, warm: warm * speed / SIM, speed, events: ev }));
    console.log(name, "done", n, "frames", ((Date.now() - t0) / 1000).toFixed(1), "s events", JSON.stringify(ev)); await pg.close();
  }
  await br.close(); srv.close();
});
