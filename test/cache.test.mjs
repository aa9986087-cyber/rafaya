// Phones keep the game's files (scripts/copy-site.mjs writes dist/site/_headers, the owner, 11 Dec 2026). That is only
// safe while every game module is asked with its release key (?v=…): a module asked without it would stay old on
// phones after a release and mix two versions of the game. This test fails before such a release can go out.
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const JS = new URL("../js/", import.meta.url);
// the same rewrite scripts/copy-site.mjs makes at deploy
const stamp = (src) => src.replace(/((?:from |import\()"\.\/[\w-]+\.js)(?=")/g, "$1?v=TAG");

test("every game module is asked with its release key after the deploy rewrite (or phones keep an old one)", async () => {
  const bad = [];
  for (const name of await readdir(JS)) {
    if (!name.endsWith(".js")) continue;
    const src = stamp(await readFile(new URL(name, JS), "utf8"));
    const specs = [
      ...src.matchAll(/(?:^|[\s;}])(?:import|export)\s[^"'`;]*?from\s*(["'`])([^"'`]+)\1/g),
      ...src.matchAll(/(?:^|[\s;(=])import\s*\(\s*(["'`])([^"'`]+)\1\s*\)/g),
      ...src.matchAll(/(?:^|[\s;])import\s*(["'`])([^"'`]+)\1/g),
    ].map((m) => m[2]);
    for (const s of specs) {
      if (s === "three" || s.startsWith("three/addons/")) continue; // the 3D library: its own file names (a new version = a new name)
      if (/^\.\/[\w-]+\.js\?v=TAG$/.test(s)) continue;
      if (!/[./]/.test(s)) continue; // text in a string that only looks like an import
      bad.push(`${name}: "${s}"`);
    }
    // a module asked by a name built at run time cannot be stamped
    for (const m of src.matchAll(/import\(\s*(?!["'`])([^)]*)\)/g)) if (!/^\s*$/.test(m[1])) bad.push(`${name}: import(${m[1].slice(0, 40)})`);
    for (const m of src.matchAll(/import\(\s*`([^`]*\$\{[^`]*)`/g)) bad.push(`${name}: import(\`${m[1].slice(0, 40)}\`)`);
  }
  assert.deepEqual(bad, [], "write these imports as from \"./name.js\" or import(\"./name.js\")");
});

test("the deploy writes how long phones keep the files: the game's a minute (then checked in the back)", async () => {
  const src = await readFile(new URL("../scripts/copy-site.mjs", import.meta.url), "utf8");
  assert.match(src, /"_headers"/);
  assert.match(src, /"\/js\/\*", "  Cache-Control: public, max-age=60, stale-while-revalidate=/);
  assert.match(src, /"\/css\/\*", "  Cache-Control: public, max-age=60, stale-while-revalidate=/);
  assert.doesNotMatch(src, /immutable/); // never pin a file for good: a copy caught mid-deploy must heal itself
});
