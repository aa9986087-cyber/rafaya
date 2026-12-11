// The load check before every release (the owner, 11 Dec 2026: the game once stuck on «نجهّز الوادي» for everyone,
// because a new js file ran before a file it needed had loaded). It opens the game like a phone and fails when the
// page throws an error or the loading screen never goes away.
//   node scripts/smoke-load.cjs            → serves this folder and checks it (before pushing main)
//   node scripts/smoke-load.cjs <url>      → checks a live address (after the deploy)
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium, devices } = require("playwright");
const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p.endsWith("/")) p += "index.html";
      const file = path.join(ROOT, path.normalize(p));
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    }).listen(0, () => resolve(server));
  });
}

(async () => {
  const server = process.argv[2] ? null : await serve();
  const url = process.argv[2] || `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ ...devices["Pixel 7"] })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message + " " + (e.stack || "").split("\n")[1]?.trim()));
  await page.goto(url + (url.includes("?") ? "&" : "?") + "smoke=" + Date.now(), { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(12000);
  const stuck = await page.evaluate(() => /نجهّز الوادي/.test(document.body.innerText));
  await browser.close();
  server?.close();
  if (errors.length || stuck) {
    console.error("✗ the game does not load" + (stuck ? " (stuck on «نجهّز الوادي»)" : ""));
    for (const e of errors) console.error("  " + e);
    process.exit(1);
  }
  console.log("✓ the game loads with no page error: " + url);
})().catch((e) => { console.error(e); process.exit(1); });
