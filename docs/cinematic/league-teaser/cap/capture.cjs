// node capture.cjs <shots,comma> : the game's own frames for the teaser, 30 a second, the clock is ours
const { open } = require("./lib.cjs"); const fs = require("fs");
const OUT = "/tmp/claude-0/s/414168006950/scratchpad/teaser/game/";
const want = (process.argv[2] || "all").split(",");
const L = (a, b, k) => a + (b - a) * k, E = (k) => k * k * (3 - 2 * k);
(async () => {
  const { b, p, errs, info } = await open({ w: +(process.env.W || 1080), h: +(process.env.H || 1920) });
  console.log(JSON.stringify(info));
  const [dx, dy] = info.dense;
  const center = await p.evaluate(([x, y]) => { const w = window.__world; w.focus(x, y); return [w.view.x, w.view.z]; }, [dx, dy]);
  const save = (name, i) => p.screenshot({ path: `${OUT}${name}/f${String(i).padStart(4, "0")}.jpg`, quality: 92 });
  const setLight = (l) => p.evaluate((l) => { globalThis.RAFAYA_PREVIEW_LIGHT = () => l; window.__world.previewTod = l; }, l);
  // a camera move: v(k) gives zoom/yaw/pitch and an offset from the base point
  const shot = async (name, n, light, base, f) => { if (!want.includes(name) && !want.includes("all")) return; fs.mkdirSync(OUT + name, { recursive: true }); await setLight(light);
    const t0 = Date.now();
    for (let i = -4; i < n; i++) { const v = f(Math.max(0, i) / (n - 1));
      await p.evaluate(([v, b, l]) => { const w = window.__world; Object.assign(w.view, { zoom: v.zoom, yaw: v.yaw, yawTarget: v.yaw, pitch: v.pitch, y: v.y || 0, x: b[0] + (v.dx || 0), z: b[1] + (v.dz || 0) }); w.updateCamera(); w.frame(1 / 30, l); }, [v, base, light]);
      if (i >= 0) await save(name, i); }
    console.log("shot", name, n, ((Date.now() - t0) / n / 1000).toFixed(2) + "s/f"); };
  // a war scene of the game, drawn frame by frame; drift(i) may turn the camera a little once the scene has placed it
  const scene = async (name, max, light, start, drift) => { if (!want.includes(name) && !want.includes("all")) return; fs.mkdirSync(OUT + name, { recursive: true }); await setLight(light);
    await p.evaluate(start + "; 0"); const t0 = Date.now(); let end = -1, i = 0;
    for (; i < max; i++) { const done = await p.evaluate(([l, i, d]) => { const w = window.__world; if (d && i > 34) { const v = w.view; v.yaw += d.yaw || 0; v.yawTarget = v.yaw; v.zoom *= 1 + (d.zoom || 0); w.updateCamera(); } w.frame(1 / 30, l); return window.__sceneDone; }, [light, i, drift || null]);
      await save(name, i); if (done && end < 0) end = i; if (end >= 0 && i > end + 24) break; }
    console.log("scene", name, i, "frames, done at", end, ((Date.now() - t0) / i / 1000).toFixed(2) + "s/f"); };
  // 1. night: the lit city, closing in slowly
  await shot("city_push", 170, 0.9, center, (k) => { k = E(k); return { zoom: L(0.78, 1.3, k), yaw: L(0.25, 0.85, k), pitch: L(0.56, 0.36, k) }; });
  // 2. the "other" city: the same towers from the far side, between them
  await shot("city_b", 130, 0.885, center, (k) => { k = E(k); return { zoom: L(2.25, 1.85, k), yaw: L(3.55, 3.05, k), pitch: L(0.22, 0.3, k), dx: L(1.2, -0.6, k) }; });
  // 3. sunset over the skyline
  await shot("sunset", 130, 0.745, center, (k) => { k = E(k); return { zoom: L(1.45, 1.05, k), yaw: L(3.2, 3.85, k), pitch: L(0.28, 0.42, k) }; });
  // day versions (the owner: not all night): the same moves under the sun
  const DAY = +(process.env.DAY || 0.4);
  await shot("city_push_day", 170, DAY, center, (k) => { k = E(k); return { zoom: L(0.78, 1.3, k), yaw: L(0.25, 0.85, k), pitch: L(0.56, 0.36, k) }; });
  await shot("city_b_day", 130, DAY, center, (k) => { k = E(k); return { zoom: L(2.25, 1.85, k), yaw: L(3.55, 3.05, k), pitch: L(0.22, 0.3, k), dx: L(1.2, -0.6, k) }; });
  if (info.pad) await scene("launch_day", 420, DAY, `window.__sceneDone = false; window.__world.fx.playLaunch({ x: ${info.pad[0]}, y: ${info.pad[1]}, kind: "missile", wid: "missile2", n: 2, dir: { x: 1, z: -0.4 } }).then(() => { window.__sceneDone = true; })`);
  // 4. the whole town at night, turning slowly (end card)
  await shot("wide_night", 130, 0.9, center, (k) => ({ zoom: L(0.55, 0.62, k), yaw: L(0.55, 1.0, k), pitch: L(0.6, 0.55, k), dz: 6 }));
  // 5. a missile launch from the pad
  if (info.pad) await scene("launch", 420, 0.87, `window.__sceneDone = false; window.__world.fx.playLaunch({ x: ${info.pad[0]}, y: ${info.pad[1]}, kind: "missile", wid: "missile2", n: 2, dir: { x: 1, z: -0.4 } }).then(() => { window.__sceneDone = true; })`);
  // 6. a salvo falling on the towers, the air defence firing from among them
  const W = (w, kind, ic, dmg) => ({ w, kind, tried: true, intercepted: ic, dmg });
  await p.evaluate(([x, y]) => window.__world.focus(x, y), [dx, dy]);
  await p.evaluate(() => { const v = window.__world.view; v.yaw = 0.7; v.yawTarget = 0.7; v.pitch = 0.45; v.zoom = 1; window.__world.updateCamera(); });
  await scene("incoming", 420, 0.875, `window.__sceneDone = false; window.__world.fx.playIncoming({ dir: { x: -1, z: 0.35 }, detected: true, banner() {}, airdefs: [{ x: ${dx + 4}, y: ${dy + 5} }, { x: ${dx - 5}, y: ${dy + 3} }], radars: [],
    strikes: ${JSON.stringify([
      { x: dx, y: dy, r: 1.6, area: [], weapons: [W("missile2", "missile", false, 70), W("missile", "missile", true, 0), W("missile", "missile", false, 40)] },
      { x: dx + 3, y: dy - 2, r: 1.2, area: [], weapons: [W("drone2", "drone", true, 0), W("missile", "missile", false, 55)] },
      { x: dx - 3, y: dy + 1, r: 1.2, area: [], weapons: [W("missile2", "missile", true, 0), W("drone", "drone", false, 30)] }])}.map((s) => ({ ...s, onHit() {} })) }).then(() => { window.__sceneDone = true; })`, { yaw: 0.0016, zoom: 0.0006 });
  // 7. another salvo, another district, from the other side (the live card)
  await p.evaluate(() => { const v = window.__world.view; v.yaw = 2.6; v.yawTarget = 2.6; v.pitch = 0.4; window.__world.updateCamera(); });
  const [ex, ey] = [dx - 6, dy + 10];
  await scene("incoming2", 400, 0.86, `window.__sceneDone = false; window.__world.fx.playIncoming({ dir: { x: 0.6, z: -1 }, detected: true, banner() {}, airdefs: [{ x: ${ex + 3}, y: ${ey - 4} }], radars: [],
    strikes: ${JSON.stringify([
      { x: ex, y: ey, r: 1.4, area: [], weapons: [W("missile2", "missile", false, 70), W("drone2", "drone", true, 0), W("missile", "missile", true, 0)] },
      { x: ex + 2, y: ey + 2, r: 1.2, area: [], weapons: [W("missile", "missile", false, 50), W("drone", "drone", false, 35)] }])}.map((s) => ({ ...s, onHit() {} })) }).then(() => { window.__sceneDone = true; })`, { yaw: -0.0014, zoom: 0.0005 });
  console.log("errors", errs.slice(0, 5)); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
