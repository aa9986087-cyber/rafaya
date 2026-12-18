// Build the trial copy but with three.js from the local vendor folder, written next to index.html (served by serve.cjs).
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const repo = "/home/user/rafaya";
execSync("node scripts/bundle.mjs --preview", { cwd: repo, stdio: "inherit" });
let page = readFileSync(repo + "/dist/rafaya-trial.html", "utf8");
page = page.replace('"three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js", "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"', '"three": "/vendor/three.module.min.js", "three/addons/": "/vendor/jsm/"');
writeFileSync(repo + "/dist/trial-local.html", page);
console.log("ok", page.length);
