// Shared: open the local trial, enter the ready town, take the loop over, hide the UI.
const { chromium } = require("playwright");
exports.open = async function open({ w = 1080, h = 1920, dpr = 1 } = {}) {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("rafaya-visual-preview-v7:rafaya-quality", "high"); localStorage.setItem("rafaya-quality", "high"); } catch {} });
  await ctx.route("**/media/**", (r) => r.abort());
  await ctx.route("https://fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto("http://localhost:8765/dist/trial-local.html", { waitUntil: "load", timeout: 180000 });
  await p.waitForTimeout(5000);
  await p.evaluate(() => document.getElementById("mContinue")?.click());
  await p.waitForTimeout(16000);
  for (let k = 0; k < 8; k++) { await p.evaluate(() => { for (const id of ["ntOk", "mnOk", "sheetClose"]) document.getElementById(id)?.click(); document.getElementById("zeroFull")?.remove(); document.querySelectorAll("video").forEach((v) => v.dispatchEvent(new Event("ended"))); }); await p.waitForTimeout(600); }
  await p.evaluate(() => { window.requestAnimationFrame = () => 0; });
  await p.waitForTimeout(400);
  await p.evaluate(() => { const st = document.createElement("style"); st.textContent = "body > *:not(#game):not(canvas){visibility:hidden!important} #game > *:not(canvas){visibility:hidden!important} .hud,.side,.dock,.goal,#pvScenarios,#zeroChip,#toasts,.toast,#event,#tip,.tip,.sheet,#sheet{visibility:hidden!important}"; document.head.append(st); });
  const info = await p.evaluate(() => { const S = window.__S, N = Math.round(Math.sqrt(S.tiles.length)); const find = (id) => { const i = S.tiles.findIndex((t) => t.b && t.b.id === id && !t.b.build); return i < 0 ? null : [i % N, Math.floor(i / N)]; };
    const tall = (t) => t && t.b && !t.b.build && (t.b.id === "skyline" || (t.b.id === "house" && t.b.lvl >= 4) || ["mall", "hospital", "university", "stadium", "civic_tower"].includes(t.b.id));
    let best = [0, 0, 0]; for (let y = 6; y < N - 6; y += 2) for (let x = 6; x < N - 6; x += 2) { let n = 0; for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) if (tall(S.tiles[(y + dy) * N + x + dx])) n++; if (n > best[2]) best = [x, y, n]; }
    return { N, dense: best, pad: find("missilepad"), ad: find("airdef"), radar: find("radar"), hq: find("milhq"), drone: find("dronebase"), quality: window.__world.quality, view: { ...window.__world.view } }; });
  return { b, p, errs, info };
};
// draw one frame at a view (absolute x/z, or tile tx/ty) and light
exports.frameAt = async (p, v, light) => p.evaluate(([v, l]) => { const w = window.__world; globalThis.RAFAYA_PREVIEW_LIGHT = () => l; w.previewTod = l;
  if (v.tx != null) { w.focus(v.tx, v.ty); } Object.assign(w.view, v.x != null ? { x: v.x, z: v.z } : {}, { zoom: v.zoom ?? w.view.zoom, yaw: v.yaw ?? w.view.yaw, yawTarget: v.yaw ?? w.view.yaw, pitch: v.pitch ?? w.view.pitch, y: v.y ?? 0 });
  if (v.dx || v.dz) { w.view.x += v.dx || 0; w.view.z += v.dz || 0; } w.updateCamera(); w.frame(1 / 30, l); return { ...w.view }; }, [v, light]);
