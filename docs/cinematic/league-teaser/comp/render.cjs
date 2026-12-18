// node render.cjs still 1.5,17.4,...   |   node render.cjs frames <from> <to>   (frame numbers at 30 a second)
const { chromium } = require("playwright"); const fs = require("fs");
const DIR = "/tmp/claude-0/s/414168006950/scratchpad/teaser/";
(async () => {
  const [mode, a, b] = process.argv.slice(2);
  const br = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const ctx = await br.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push("PAGE " + e.message)); p.on("console", (m) => { if (m.type() === "error") errs.push("CON " + m.text().slice(0, 200)); });
  await p.goto("http://localhost:8765/scratch/teaser/comp/index.html", { waitUntil: "load" });
  await p.waitForFunction(() => window.READY === true, null, { timeout: 120000 });
  const shot = async (t, path) => { await p.evaluate((t) => window.renderAt(t), t); await p.screenshot({ path, quality: 93, type: "jpeg" }); };
  if (mode === "still") { fs.mkdirSync(DIR + "stills", { recursive: true }); for (const s of a.split(",")) { const t0 = Date.now(); await shot(+s, `${DIR}stills/t${(+s).toFixed(2)}.jpg`); console.log(s, (Date.now() - t0) / 1000); } }
  else { fs.mkdirSync(DIR + "frames", { recursive: true }); const t0 = Date.now();
    for (let f = +a; f < +b; f++) { const out = `${DIR}frames/f${String(f).padStart(5, "0")}.jpg`; if (process.env.SKIP && fs.existsSync(out)) continue; await shot(f / 30, out); if (f % 30 === 0) console.log("frame", f, ((Date.now() - t0) / 1000).toFixed(0) + "s"); } }
  console.log(errs.slice(0, 10).join("\n")); await br.close();
})().catch((e) => { console.error(e); process.exit(1); });
