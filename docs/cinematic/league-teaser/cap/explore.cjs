// node explore.cjs views.json outdir : one still per view, small and fast
const { open, frameAt } = require("./lib.cjs"); const fs = require("fs");
(async () => {
  const views = JSON.parse(fs.readFileSync(process.argv[2], "utf8")); const out = process.argv[3]; fs.mkdirSync(out, { recursive: true });
  const W = +(process.env.W || 540), H = +(process.env.H || 960);
  const t0 = Date.now(); const { b, p, errs, info } = await open({ w: W, h: H });
  console.log("open", (Date.now() - t0) / 1000, JSON.stringify(info));
  for (const v of views) { const t = Date.now();
    // warm: a few frames so the cull and lights settle
    for (let k = 0; k < (v.warm ?? 3); k++) await frameAt(p, v, v.light ?? 0.42);
    await p.screenshot({ path: `${out}/${v.name}.jpg`, quality: 85 }); console.log(v.name, (Date.now() - t) / 1000); }
  console.log("errors", errs.slice(0, 5)); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
