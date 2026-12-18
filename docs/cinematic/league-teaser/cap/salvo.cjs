// node salvo.cjs <name> : a salvo filmed wide and high, the camera ours once the scene has placed it
const { open } = require("./lib.cjs"); const fs = require("fs");
const OUT = "/tmp/claude-0/s/414168006950/scratchpad/teaser/game/";
const name = process.argv[2] || "salvo_a";
const L = (a, b, k) => a + (b - a) * k;
(async () => {
  const { b, p, errs, info } = await open({ w: 1080, h: 1920 });
  const [dx, dy] = info.dense;
  // the sprites already in the town (markers, labels) step aside: only the war's own are seen
  console.log(await p.evaluate(() => { let n = 0; const seen = []; window.__world.scene.traverse((o) => { if (o.isSprite && o.visible) { n++; seen.push((o.material.map?.image?.width || 0) + "x" + (o.material.map?.image?.height || 0)); o.visible = false; o.userData.hiddenForFilm = true; } }); return "hid " + n + " sprites " + seen.slice(0, 8).join(","); }));
  const W = (w, kind, ic, dmg) => ({ w, kind, tried: true, intercepted: ic, dmg });
  let cfg = {
    salvo_a: { light: 0.875, yaw0: 0.95, yaw1: 1.2, pitch: 0.62, zoom0: 0.74, zoom1: 0.86, dir: { x: -0.78, z: 0.62 },
      ads: [[dx + 3, dy + 7], [dx - 4, dy + 6], [dx + 7, dy + 2]],
      strikes: [{ x: dx, y: dy, r: 1.5, weapons: [W("missile2", "missile", false, 70), W("missile", "missile", true, 0)] },
        { x: dx + 4, y: dy - 2, r: 1.2, weapons: [W("missile", "missile", false, 55), W("drone2", "drone", true, 0)] },
        { x: dx - 3, y: dy + 2, r: 1.2, weapons: [W("missile2", "missile", true, 0), W("missile", "missile", false, 45)] },
        { x: dx + 1, y: dy + 4, r: 1.0, weapons: [W("drone", "drone", false, 30), W("missile", "missile", true, 0)] }] },
    salvo_b: { light: 0.86, yaw0: 2.45, yaw1: 2.7, pitch: 0.58, zoom0: 0.82, zoom1: 0.94, dir: { x: 0.86, z: 0.5 },
      ads: [[dx - 8, dy + 6], [dx - 2, dy + 12]],
      strikes: [{ x: dx - 6, y: dy + 9, r: 1.4, weapons: [W("missile2", "missile", false, 70), W("drone2", "drone", true, 0), W("missile", "missile", true, 0)] },
        { x: dx - 3, y: dy + 11, r: 1.2, weapons: [W("missile", "missile", false, 50), W("drone", "drone", false, 35)] },
        { x: dx - 9, y: dy + 12, r: 1.1, weapons: [W("missile", "missile", true, 0), W("missile2", "missile", false, 60)] }] }
  };
  cfg.salvo_b_day = { ...cfg.salvo_b, light: +(process.env.DAY || 0.4) };
  cfg.salvo_a_day = { ...cfg.salvo_a, light: +(process.env.DAY || 0.4) };
  cfg = cfg[name];
  const cx = cfg.strikes.reduce((s, q) => s + q.x, 0) / cfg.strikes.length, cy = cfg.strikes.reduce((s, q) => s + q.y, 0) / cfg.strikes.length;
  await p.evaluate(([x, y, c]) => { const w = window.__world; w.focus(Math.round(x), Math.round(y)); Object.assign(w.view, { yaw: c.yaw0, yawTarget: c.yaw0, pitch: c.pitch, zoom: c.zoom0 }); w.updateCamera(); globalThis.RAFAYA_PREVIEW_LIGHT = () => c.light; w.previewTod = c.light; }, [cx, cy, cfg]);
  fs.mkdirSync(OUT + name, { recursive: true });
  await p.evaluate((c) => { window.__world.fx.showStrike = () => {}; window.__sceneDone = false; window.__frame = 0; window.__sfxLog = []; const log = (n) => (a) => window.__sfxLog.push({ n, a: a ?? null, f: window.__frame }); window.__world.fx.playIncoming({ dir: c.dir, detected: true, banner() {}, sfx: { radar: log('radar'), alarm: log('alarm'), whoosh: log('whoosh'), intercept: log('intercept'), airBurst: log('airBurst'), boom: log('boom') }, airdefs: c.ads.map(([x, y]) => ({ x, y })), radars: [], strikes: c.strikes.map((s) => ({ ...s, area: [], onHit() {} })) }).then(() => { window.__sceneDone = true; }); }, cfg);
  const t0 = Date.now(); let end = -1, i = 0; const MAX = 420;
  for (; i < MAX; i++) {
    const done = await p.evaluate(([i, c, MAX]) => { const w = window.__world, v = w.view; window.__frame = i;
      if (i === 32) { window.__base = [v.x, v.z, v.y || 0]; }
      if (i >= 32) { const k = Math.min(1, (i - 32) / (MAX - 32)); const e = k * k * (3 - 2 * k);
        Object.assign(v, { x: window.__base[0], z: window.__base[1], y: window.__base[2], zoom: c.zoom0 + (c.zoom1 - c.zoom0) * e, pitch: c.pitch, yaw: c.yaw0 + (c.yaw1 - c.yaw0) * e }); v.yawTarget = v.yaw; w.updateCamera(); }
      w.frame(1 / 30, c.light); return window.__sceneDone; }, [i, cfg, MAX]);
    await p.screenshot({ path: `${OUT}${name}/f${String(i).padStart(4, "0")}.jpg`, quality: 92 });
    if (i % 30 === 0) console.log(name, i, ((Date.now() - t0) / 1000).toFixed(0) + "s");
    if (done && end < 0) end = i; if (end >= 0 && i > end + 20) break;
  }
  fs.writeFileSync(`${OUT}${name}.sfx.json`, JSON.stringify(await p.evaluate(() => window.__sfxLog)));
  console.log("scene", name, i, "frames, done at", end, "errors", errs.slice(0, 3)); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
