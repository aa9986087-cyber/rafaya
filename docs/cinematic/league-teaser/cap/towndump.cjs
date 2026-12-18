// the trial town as the film kit wants it (packed like a save), plus a coarse map to pick the film's spots
const { open } = require("./lib.cjs"); const fs = require("fs");
(async () => {
  const { b, p, info } = await open({ w: 540, h: 960 });
  const out = await p.evaluate(async () => {
    const sim = await import("/js/sim.js"); const S = window.__S, N = Math.round(Math.sqrt(S.tiles.length));
    const rows = []; for (let y = 0; y < N; y += 2) { let r = ""; for (let x = 0; x < N; x += 2) { const t = S.tiles[y * N + x]; const id = t.b?.id || "";
      r += !id ? (t.t === "water" ? "~" : ".") : id === "skyline" ? "#" : id.includes("road") || id === "avenue" ? "+" : ["missilepad", "airdef", "radar", "milhq", "dronebase", "airport", "fort"].includes(id) ? "M" : id === "house" ? (t.b.lvl >= 3 ? "H" : "h") : "b"; } rows.push(r); }
    const ids = {}; S.tiles.forEach((t) => { if (t.b) ids[t.b.id] = (ids[t.b.id] || 0) + 1; });
    return { packed: sim.pack(S), N, rows, ids };
  });
  fs.writeFileSync("/tmp/claude-0/s/414168006950/scratchpad/kit/town-714.json", out.packed);
  console.log("N", out.N, "info", JSON.stringify(info)); console.log(out.rows.join("\n"));
  console.log(JSON.stringify(Object.entries(out.ids).sort((a, b) => b[1] - a[1]).slice(0, 40)));
  await b.close();
})();
