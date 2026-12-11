// The game opens as the live site serves it: every js/ file loaded on its own (ES modules), not the one-file trial
// (scripts/bundle.mjs), where the order of the files hides a module that touches another before it is ready.
// 11 Dec 2026: js/ui-spy.js read WARX (js/ui-war.js) while the modules were loading; the trial ran, the live game
// stopped on «نجهّز الوادي…» for everyone. This opens index.html in a real browser and waits for the end of main.js
// (#loading gets "done"), with no error on the page.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { /* no browser on this machine */ }
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };

async function openGame(file) {
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // the site's files from this checkout, at a made-up address (no server is started); the API answers «maintenance»
    await page.route("http://rafaya.test/**", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "maintenance" }) });
      const path = normalize(join(ROOT, decodeURIComponent(url.pathname)));
      if (!path.startsWith(ROOT) || !existsSync(path)) return route.fulfill({ status: 404, body: "" });
      const ext = path.slice(path.lastIndexOf("."));
      return route.fulfill({ status: 200, contentType: TYPES[ext] || "application/octet-stream", body: readFileSync(path) });
    });
    await page.route(/cdn\.jsdelivr\.net\/npm\/three@0\.160\.0\/(.*)/, (route) => {
      const u = route.request().url().split("three@0.160.0/")[1];
      route.fulfill({ path: u.startsWith("build/") ? join(ROOT, "vendor/three.module.min.js") : join(ROOT, "vendor/jsm", u.replace(/^examples\/jsm\//, "")), contentType: "application/javascript" });
    });
    await page.route(/fonts\.(googleapis|gstatic)|telegram|google/, (route) => route.abort());
    await page.goto(`http://rafaya.test/${file}`);
    const done = await page.waitForFunction(() => !document.getElementById("loading") || document.getElementById("loading").classList.contains("done"), null, { timeout: 60000 }).then(() => true, () => false);
    return { done, errors };
  } finally { await browser.close(); }
}

test("the game opens with its files loaded one by one, as the live site serves them", { skip: !chromium && "no browser here", timeout: 120000 }, async () => {
  const { done, errors } = await openGame("index.html");
  assert.deepEqual(errors, [], "no error while the game opens");
  assert.ok(done, "the loading screen ends (main.js ran to its end)");
});
