// One self-contained page (styles and code inline) for sharing a trial copy without a server.
// --gallery embeds Three.js for offline use; other builds get it from jsDelivr.
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { posix } from "node:path";

const read = (f) => readFile(new URL("../" + f, import.meta.url), "utf8");
const html = await read("index.html");
let css = await read("css/style.css");
const icon = Buffer.from(await read("icon.svg")).toString("base64");
// the open assets (vendor/ASSETS-LICENSE.txt) go inline, so the page needs nothing but the CDN
const bin = (f) => readFile(new URL("../vendor/" + f, import.meta.url));
const assets = {
  "hdri/sky.exr": `data:application/octet-stream;base64,${(await bin("hdri/sky.exr")).toString("base64")}`,
  "tex/concrete-normal.webp": `data:image/webp;base64,${(await bin("tex/concrete-normal.webp")).toString("base64")}`,
  "tex/grain-normal.webp": `data:image/webp;base64,${(await bin("tex/grain-normal.webp")).toString("base64")}`,
  ...Object.fromEntries(await Promise.all(["rain", "thunder-near", "thunder-far", "thunder-far2", "war-thump", "war-launch", "war-roar", "war-blast-air", "war-siren", "war-radar", ...["drone", "drone2", "missile", "missile2", "quake", "storm", "thunder", "hyper", "ghost", "cruise", "flood", "meteor"].flatMap((w) => [`war-l-${w}`, `war-b-${w}`])].map(async (n) => [`sound/${n}.mp3`, `data:audio/mpeg;base64,${(await bin(`sound/${n}.mp3`)).toString("base64")}`])))
};
// --preview: the TRIAL copy with a practice world of al-Jouf inside the page (js/preview.js), written to dist/rafaya-trial.html
const gallery = process.argv.includes("--gallery");
const preview = gallery || process.argv.includes("--preview");
// Carry the renderer with the visual trial, including each add-on's relative dependencies.
// A named import map shares one copy of Three even when opened directly from a file.
const imports = { three: "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/" };
if (gallery) {
  const scriptUrl = (source) => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
  imports.three = scriptUrl(await bin("three.module.min.js"));
  delete imports["three/addons/"];
  for (const file of await readdir(new URL("../vendor/jsm/", import.meta.url), { recursive: true })) {
    if (!file.endsWith(".js")) continue;
    const src = await read("vendor/jsm/" + file);
    imports["three/addons/" + file] = scriptUrl(src.replace(/(from\s+['"])(\.\.?\/[^'"]+\.js)(?=['"])/g,
      (_, prefix, spec) => prefix + "three/addons/" + posix.join(posix.dirname(file), spec)));
  }
}
const mods = ["version", "crumbs", "jouf-emblems", "jouf", "jouf-market", "port", "data", "sim", "plans", "devtown", "people", "building-surfaces", "world-lighting", "traffic-path", "world-weather", "models", "world3d", "icons", "warfx", "war", "rain-sound", "sound", "news", "advisor", "save-version", "layouts", "whats-new", "ui-build", "ui-help", "ui-arrange", "ui-plans", "ui-tools", "ui-news", "ui-online", "ui-account", "ui-war", "ui-warcard", "ui-warguide", "ui-zero", "ui-chat", "ui-region", "ui-whatsnew", "ui-people", "ui-settings", "ui-idle", "ui-warroom", "ui-find", "ui-jouf", "ui-arms", "ui-jouf-market", "ui-bounty", "ui-wheel", "ui-lux", "ui-air", "ui-spy", "air-launch-scene", ...(preview ? ["jouf-server", "jouf-market-server", "airforce-server", "port-server", "port-raid-server", "port-navy-server", "spy-server", "warserver", "preview-jouf", "preview"] : []), "main", ...(preview ? ["port-launch-scene", "port-trial"] : [])];
// One module: drop the local imports and exports; three.js is imported once.
const code = (await Promise.all(mods.map((m) => read(`js/${m}.js`))))
  .map((src) => src
    .replace(/^import (?![^;]*three\/addons)[^;]+;\s*$/gm, "") // three.js add-ons stay in the import map
    .replace(/^export \{[^}]*\};?\s*$/gm, "")
    .replace(/^export (const|function|let|class|async function) /gm, "$1 "))
  .join("\n");
// Every module now shares one scope, so the same top-level name twice would break the page.
// (N, the map size, is declared once by sim.js; the other modules import it as MAP_SIZE as N.)
const names = new Map();
for (const m of mods) for (const [, n] of (await read(`js/${m}.js`)).matchAll(/^(?:export )?(?:const|let|function|class|async function) ([A-Za-z_$][\w$]*)/gm)) {
  if (names.has(n) && !(n === "N")) throw new Error(`"${n}" is declared in both ${names.get(n)} and ${m}`);
  names.set(n, m);
}
const bodyStart = html.indexOf(">", html.indexOf("<body")) + 1;
const body = html.slice(bodyStart, html.indexOf("</body>")).replace(/<script[^>]*><\/script>/, "");
const fontDir = new URL("../vendor/jouf-fonts/", import.meta.url);
const notices = [await read("vendor/THREE-LICENSE.txt")];
for (const f of await readdir(fontDir)) {
  if (f.endsWith(".ttf")) css = css.replace("../vendor/jouf-fonts/" + f, "data:font/ttf;base64," + (await bin("jouf-fonts/" + f)).toString("base64"));
  if (f.endsWith("-OFL.txt")) notices.push(await read("vendor/jouf-fonts/" + f));
}
const page = `<!doctype html>
<meta charset="utf-8">
<title>${preview ? "تجربة الرافعية" : "الرافعية"}</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="icon" href="data:image/svg+xml;base64,${icon}">
<!--
${notices.join("\n")}
-->
<script>document.documentElement.lang = "ar"; document.documentElement.dir = "rtl"; document.body && document.body.classList.add("at-menu");</script>
<style>${css}</style>
${body}
<script>document.body.classList.add("at-menu");</script>
<script>
  // If anything fails, say so on the loading screen instead of waiting forever.
  const fail = (m) => { const l = document.getElementById("loading"); if (l) l.querySelector("span").textContent = "صار خطأ: " + m; };
  addEventListener("error", (e) => fail(e.message || "تعذّر التحميل"));
  addEventListener("unhandledrejection", (e) => fail(String(e.reason)));
</script>
<script type="importmap">${JSON.stringify({ imports })}</script>
<script>globalThis.RAFAYA_GALLERY = ${gallery};</script>
<script>globalThis.RAFAYA_ASSETS = ${JSON.stringify(assets)};</script>
<script type="module">
import * as THREE from "three";
${code}
</script>
`;
await mkdir(new URL("../dist/", import.meta.url), { recursive: true });
const out = gallery ? "dist/rafaya-graphics.html" : preview ? "dist/rafaya-trial.html" : "dist/rafaya.html";
await writeFile(new URL("../" + out, import.meta.url), page);
console.log(out, Math.round(page.length / 1024), "KB");
