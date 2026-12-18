// «صراع الجوف» on screen: the moving parts of military buildings (radar dishes, air defence launchers,
// missile erectors, drones on their pads), war damage that stays (scorch, smoke, fire, a darker
// building, the repair sign), and the scenes of an operation: getting ready, the launch, the
// approach, the air defence trying to stop it, the air burst or the hit. Scenes only SHOW a result
// the server already decided; nothing here changes the town.
import * as THREE from "three";
import { MAP_SIZE } from "./data.js";
import { idx } from "./sim.js";
import { model, SETS, MIL_LAYOUT, WIND_TOWERS, LAUNCH_RIG, modelKey, baseKey } from "./models.js";
import { iconImage } from "./icons.js";
import { tileCenter, warSquash, warTilt } from "./world3d.js";

const FX_N = MAP_SIZE;
const fxEase = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const fxEaseIn = (k) => k * k * k;
const fxLerp = (a, b, k) => a + (b - a) * k;

/** Soft round sprite textures, drawn once. */
const FX_TEX = {};
function fxTexture(kind) {
  if (FX_TEX[kind]) return FX_TEX[kind];
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  if (kind === "ring") {
    g.strokeStyle = "#fff"; g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 6; for (const a of [0, 1, 2, 3]) { const r = a * Math.PI / 2; g.beginPath(); g.moveTo(64 + Math.cos(r) * 30, 64 + Math.sin(r) * 30); g.lineTo(64 + Math.cos(r) * 62, 64 + Math.sin(r) * 62); g.stroke(); }
  } else if (kind === "scorch") {
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, "rgba(20,16,12,0.85)"); gr.addColorStop(0.55, "rgba(35,28,20,0.5)"); gr.addColorStop(1, "rgba(40,30,20,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 14; i++) { g.fillStyle = "rgba(15,12,10,0.35)"; g.beginPath(); g.arc(64 + (Math.random() - 0.5) * 80, 64 + (Math.random() - 0.5) * 80, 4 + Math.random() * 9, 0, Math.PI * 2); g.fill(); }
  } else if (kind === "smoke" || kind === "fire") {
    // Bake turbulent detail and a relief map once. The edge breaks up into
    // small curls, with a sunlit rim on the upper side of the cloud.
    const img = g.createImageData(128, 128), d = img.data;
    const field = new Float32Array(128 * 128), grid = new Float32Array(128 * 128);
    let seed = 10019;
    for (let i = 0; i < grid.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      grid[i] = seed / 4294967296;
    }
    const noise = (x, y) => {
      const i = Math.floor(x) + Math.floor(y) * 128;
      let u = x % 1, v = y % 1;
      u *= u * (3 - 2 * u); v *= v * (3 - 2 * v);
      return fxLerp(fxLerp(grid[i], grid[i + 1], u), fxLerp(grid[i + 128], grid[i + 129], u), v);
    };
    for (let y = 1; y < 127; y++) for (let x = 1; x < 127; x++) {
      const u = x/128, v = y/128;
      const dx = noise(u*3, v*3), dy = noise(v*3+2, u*3+7);
      let f = 0;
      for (let o = 0, freq = 5, amp = 0.54; o < 5; o++, freq *= 2, amp *= 0.52) {
        f += noise(u * freq + dx, v * freq + dy) * amp;
      }
      field[y*128 + x] = f;
    }
    for (let y = 1; y < 127; y++) for (let x = 1; x < 127; x++) {
      const i = y*128 + x, j = i*4, f = field[i];
      const rr = ((x-64)**2 + (y-64)**2) / 4096;
      const a = Math.min(1, Math.max(0, (1 - rr) * 2.8 + (f - 0.65) * 3.8)) * Math.max(0, 1 - rr);
      const light = (field[i+128] - field[i-128]) + (field[i+1] - field[i-1]) * 0.5;
      const tint = Math.min(255, Math.max(90, 157 + f*105 + light*190));
      d[j] = kind === "fire" ? 255 : tint;
      d[j+1] = kind === "fire" ? 118 + f * 180 : tint;
      d[j+2] = kind === "fire" ? 30 + f * 200 : tint;
      d[j+3] = a * 255;
    }
    g.putImageData(img, 0, 0);
  } else if (kind === "flare") {
    // the flash of a blast: a bright core and a few long rays
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.15, "rgba(255,255,255,0.9)"); gr.addColorStop(0.45, "rgba(255,255,255,0.25)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = "lighter";
    for (let k = 0; k < 6; k++) { g.save(); g.translate(64, 64); g.rotate(k * Math.PI / 6 + 0.3); const lg = g.createLinearGradient(-64, 0, 64, 0); lg.addColorStop(0, "rgba(255,255,255,0)"); lg.addColorStop(0.5, "rgba(255,255,255,0.55)"); lg.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = lg; g.fillRect(-64, -1.5, 128, 3); g.restore(); }
  } else if (kind === "shock") {
    const gr = g.createRadialGradient(64, 64, 40, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.7, "rgba(255,255,255,0.8)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  } else if (kind === "wrench" || kind === "warn") {
    // a round sign with the icon (Lucide), drawn once its picture has loaded
    g.fillStyle = kind === "wrench" ? "rgba(31,122,70,0.92)" : "rgba(214,120,20,0.95)"; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 5; g.stroke();
    const img = iconImage(kind === "wrench" ? "🔧" : "⚠️");
    img.onload = () => { g.drawImage(img, 22, 22, 84, 84); if (FX_TEX[kind]) FX_TEX[kind].needsUpdate = true; };
  } else {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,0.7)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (FX_TEX[kind] = t);
}

// One draw for the whole plume, sparks and flame, including the marks of
// old damage. Each instance is a billboard or a streak projected along its
// world-space axis. A hot pixel adds light without hiding the smoke behind it.
// Sorting the billboards lets the smoke in FRONT of a spark swallow its light.
let atlas;
function plumeBatch(capacity) {
  if (!atlas) {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const ctx = c.getContext("2d");
    ["smoke", "fire", "soft", "flare"].forEach((key, i) =>
      ctx.drawImage(fxTexture(key).image, (i % 2) * 128, i < 2 ? 128 : 0));
    atlas = new THREE.CanvasTexture(c);
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.generateMipmaps = false; // adjacent atlas cells mustn't bleed at a distance
    atlas.minFilter = THREE.LinearFilter;
  }
  const quad = new THREE.PlaneGeometry();
  const geom = new THREE.InstancedBufferGeometry();
  geom.setIndex(quad.index);
  geom.setAttribute("position", quad.attributes.position);
  geom.setAttribute("uv", quad.attributes.uv);
  const attr = (name) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    a.setUsage(THREE.DynamicDrawUsage); geom.setAttribute(name, a); return a;
  };
  const center = attr("iCenter"), axis = attr("iAxis"), tint = attr("iTint"), opts = attr("iOptions");
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true,
    uniforms: { atlas: { value: atlas } },
    vertexShader: `
      attribute vec4 iCenter, iAxis, iTint, iOptions;
      varying vec2 vUv;
      varying vec4 vTint;
      varying float vSolid;
      void main() {
        vec4 center = modelViewMatrix * vec4(iCenter.xyz,1.);
        vec2 axis = (modelViewMatrix * vec4(iAxis.xyz, 0.)).xy;
        float span = length(axis);
        vec2 x = span > .0001 ? axis / span : vec2(cos(iAxis.w), sin(iAxis.w));
        center.xy += position.x * x * (span + iCenter.w)
                   + position.y * vec2(-x.y, x.x) * iCenter.w;
        gl_Position = projectionMatrix * center;
        vUv = (uv * 0.992 + 0.004 + iOptions.xy) * .5;
        vTint = iTint;
        vSolid = iOptions.z;
      }`,
    fragmentShader: `
      uniform sampler2D atlas;
      varying vec2 vUv;
      varying vec4 vTint;
      varying float vSolid;
      void main() {
        vec4 tex = texture2D(atlas, vUv);
        float a = tex.a * vTint.a;
        gl_FragColor = vec4(tex.rgb * vTint.rgb, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * vSolid);
      }`
  });
  geom.instanceCount = 0;
  const mesh = new THREE.Mesh(geom, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 5;
  function draw(parts, cam) {
    mesh.visible = parts.length > 0;
    geom.instanceCount = parts.length;
    if (!mesh.visible) return;
    const m = cam.matrixWorldInverse.elements;
    for (const q of parts) q.depth = q.p.x*m[2] + q.p.y*m[6] + q.p.z*m[10] + (q.jet ? 0.5 : 0);
    parts.sort((a,b) => a.depth - b.depth);
    let i = 0;
    for (const q of parts) {
      const dir = q.axis || q.v, scale = q.axis ? 1 : q.kind === "spark" ? 0.048 : 0;
      center.setXYZW(i, q.p.x, q.p.y, q.p.z, q.scale);
      axis.setXYZW(i, dir.x * scale, dir.y * scale, dir.z * scale, q.angle);
      tint.setXYZW(i, q.color.r, q.color.g, q.color.b, q.opacity);
      opts.setXYZW(i++, q.cell & 1, q.cell >> 1, q.kind === "fire" ? 0.8 : q.hot ? 0 : 1, 0);
    }
    center.needsUpdate = axis.needsUpdate = tint.needsUpdate = opts.needsUpdate = true;
  }
  return { mesh, draw };
}

const PLUMES = {
  // texture cell, colour, diameter, lifetime, expansion, opacity, intensity
  smoke: [0, "#5a554f", 0.5, 2.6, 1.6, 0.85, 0],
  dust:  [0, "#d8c39a", 0.4, 1.4, 1.2, 0.9, 0],
  trail: [0, "#d9d6cf", 0.22, 1.4, 1.4, 0.6, 0],
  fire:  [1, "#ff8a2a", 0.35, 0.6, 0.6, 1, 1],
  flash: [3, "#fff3c4", 1.6, 0.35, 0.8, 1, 4.3],
  spark: [2, "#ffd27a", 0.068, 0.9, -0.55, 1, 4.5],
  flame: [2, "#ffb347", 0.28, 0.12, -0.5, 1, 4.5]
};

/** The state missiles (js/jouf.js FACTORY): each its own model, flame, flight and blast. */
const STATE_FX = {
  hyper: { mesh: "wHyper", flame: "#8fd8ff", core: "#e8f7ff", trail: "#bfe6ff", nose: null, dur: 0.45 },  // a blue plasma streak, there before you see it
  thunder: { mesh: "wThunder", flame: "#ffb347", core: "#ffe2a8", trail: "#d6cfc2", nose: "#ff2a1a", dur: 1.15 }, // heavy and slow, the ground shakes
  ghost: { mesh: "wGhost", flame: "#6f7a86", core: "#a9b4bf", trail: "#8a9098", nose: null, dur: 1, faint: true }, // no light, a faint shimmer
  cruise: { mesh: "wCruise", flame: "#ffcf7a", core: "#fff0c8", trail: "#e6e1d6", nose: "#38d26b", dur: 1.35, low: true } // low over the ground, pops up at the end
};
STATE_FX.flood = { mesh: "wFlood", flame: "#7fe0ff", core: "#e8fbff", trail: "#cfe9ef", nose: "#5fd0d6", dur: 1.2 }; // a sea-green fire and a white wake
STATE_FX.meteor = { mesh: "wMeteor", flame: "#ff8a2a", core: "#fff1b8", trail: "#ffb46a", nose: "#ff5a1a", dur: 1.1, fall: true }; // comes down from high like a burning stone
const HEAVY_FX = new Set(["quake", "storm", "thunder", "flood", "meteor"]); // the destructive weapons (js/war.js): bigger missile, bigger blast
// One profile per projectile, used both leaving a pad and reaching its target.
// Individual effects affect the illustration only; the server owns the whole result.
const PAD_VISUALS = {
  missile:  { mesh:"wMissile", rig:"hyper", L:.5, R:.034, flame:"#ffad44", core:"#fff4cf", trail:"#eee6d3" },
  missile2: { mesh:"wMissile2", rig:"hyper", L:.62, R:.042, flame:"#ff7237", core:"#fff6cd", trail:"#dad6ca" },
  quake: { mesh:"wThunder", rig:"thunder", L:.7, R:.064, flame:"#ff652a", core:"#ffd59c", trail:"#cfc1ae" },
  storm: { mesh:"wMissile2", rig:"thunder", L:.79, R:.055, flame:"#b9ccff", core:"#f3faff", trail:"#cfdae8" }
};
const padSpec = wid => STATE_FX[wid] || PAD_VISUALS[wid] || PAD_VISUALS.missile;
const padBody = wid => LAUNCH_RIG[wid] || PAD_VISUALS[wid] || PAD_VISUALS.missile;
// The two destructive types used to reuse the same grey projectile. Build their
// variants once from the catalogue's hulls; don't recolour any shared geometry.
const padVariants = new Map();
function padVariantGeometry(geo, wid) {
  if (padVariants.has(geo)) return padVariants.get(geo);
  const copy = geo.clone(), p = copy.attributes.position, colors = copy.attributes.color;
  const quake = wid === "quake", scale = quake ? .7/.66 : .79/.62;
  const color = new THREE.Color();
  for(let i=0;i<p.count;i++) {
    const z=p.getZ(i)*scale, width=quake ? 1.06 : z<-.12 ? 1.29 : 1.13;
    p.setXYZ(i,p.getX(i)*width,p.getY(i)*width,z);
    if(colors) {
      const t=colors.getX(i);
      color.set(quake ? z>.225 ? "#2e211b" : t>.36 ? "#fcad51" : t<.046 ? "#372c26" : "#9f4631"
        : z>.29 || t<.04 ? "#182432" : t>.32 && colors.getY(i)<.18 ? "#f5b442" : z<-.17 ? "#aabcd1" : "#314461");
      colors.setXYZ(i,color.r,color.g,color.b);
    }
  }
  copy.computeBoundingBox();copy.computeBoundingSphere();
  padVariants.set(geo,copy);
  return copy;
}
/** A flattened building's own colours and height, read once from its model: its rubble is made of it (the owner, 17 Dec
 *  2026: «ابي يا صار انفجار وركام يصير فخم»; a white villa leaves white rubble, a sandstone house sandy rubble). */
const HEAP_LOOK = new Map();
function heapLook(id, lvl) {
  let key = "";
  try { key = baseKey(modelKey(id, lvl || 0)); } catch { key = ""; }
  if (HEAP_LOOK.has(key)) return HEAP_LOOK.get(key);
  const look = { top: 0.3, colors: [] }, tally = new Map(), c = new THREE.Color();
  const geo = key ? model(key) : null;
  if (geo) for (const set of SETS) {
    const g = geo[set];
    if (!g || set === "lights" || set === "glow") continue;
    if (!g.boundingBox) g.computeBoundingBox();
    look.top = Math.max(look.top, g.boundingBox.max.y);
    if (!["plaster", "stone", "paint", "wood"].includes(set) || !g.attributes.color) continue;
    const pos = g.attributes.position, col = g.attributes.color, ix = g.index, n = ix ? ix.count : pos.count;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
    for (let t = 0; t + 2 < n; t += 3) {
      const i0 = ix ? ix.getX(t) : t, i1 = ix ? ix.getX(t + 1) : t + 1, i2 = ix ? ix.getX(t + 2) : t + 2;
      a.fromBufferAttribute(pos, i1).sub(d.fromBufferAttribute(pos, i0));
      b.fromBufferAttribute(pos, i2).sub(d);
      const area = a.cross(b).length();
      c.setRGB(col.getX(i0), col.getY(i0), col.getZ(i0));
      if (c.r + c.g + c.b < 0.36 || (c.g > c.r * 1.12 && c.g > c.b * 1.2)) continue; // not the dark trim, not the plants
      const k = `${Math.round(c.r * 10)}${Math.round(c.g * 10)}${Math.round(c.b * 10)}`, e = tally.get(k) || { area: 0, r: 0, g: 0, b: 0 };
      e.area += area; e.r += c.r * area; e.g += c.g * area; e.b += c.b * area; tally.set(k, e);
    }
  }
  look.colors = [...tally.values()].sort((p, q) => q.area - p.area).slice(0, 3).map((e) => "#" + c.setRGB(e.r / e.area, e.g / e.area, e.b / e.area).getHexString());
  look.top = Math.min(1.6, look.top);
  HEAP_LOOK.set(key, look);
  return look;
}
/** Broken concrete: a box with its corners knocked about (the same corner always moves the same way, so it stays closed). */
let CHUNK_GEO = null;
function chunkGeometry() {
  if (CHUNK_GEO) return CHUNK_GEO;
  const g = new THREE.BoxGeometry(0.075, 0.05, 0.062).toNonIndexed(), p = g.attributes.position;
  const j = (x, y, z, k) => { const h = Math.sin(x * 917.1 + y * 473.3 + z * 131.7 + k * 77.7) * 43758.5453; return h - Math.floor(h) - 0.5; };
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x * (1 + j(x, y, z, 1) * 0.7), y * (1 + j(x, y, z, 2) * 0.8), z * (1 + j(x, y, z, 3) * 0.7)); }
  g.deleteAttribute("uv"); g.computeVertexNormals();
  return (CHUNK_GEO = g);
}
/** What is left standing of a flattened building: a corner of two broken walls with a jagged top and an empty window. */
let RUIN_GEO = null;
function ruinGeometry() {
  if (RUIN_GEO) return RUIN_GEO;
  const wall = (len, hgt, top, win) => {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(len, 0);
    for (const [u, v] of top) s.lineTo(u * len, v * hgt);
    s.lineTo(0, 0);
    if (win) { const [u0, u1, v0, v1] = win, h = new THREE.Path(); h.moveTo(u0 * len, v0 * hgt); h.lineTo(u0 * len, v1 * hgt); h.lineTo(u1 * len, v1 * hgt); h.lineTo(u1 * len, v0 * hgt); h.lineTo(u0 * len, v0 * hgt); s.holes.push(h); }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false, curveSegments: 1 });
    return g.index ? g.toNonIndexed() : g; // three.js builds it non-indexed already (no console warning on each heap)
  };
  // the long wall along x from the corner, the short one along z; both start at the corner (0,0,0)
  const a = wall(0.56, 1, [[1, 0.22], [0.86, 0.4], [0.74, 0.33], [0.62, 0.71], [0.47, 0.62], [0.36, 0.94], [0.2, 0.86], [0.08, 1], [0, 0.97]], [0.14, 0.3, 0.3, 0.6]);
  const b = wall(0.4, 0.82, [[1, 0.3], [0.78, 0.52], [0.6, 0.45], [0.42, 0.88], [0.18, 0.8], [0, 1]], [0.5, 0.72, 0.22, 0.42]);
  b.rotateY(-Math.PI / 2);
  const parts = [a, b], n = parts.reduce((k, g) => k + g.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) { g.computeVertexNormals(); pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; g.dispose(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return (RUIN_GEO = g);
}
export class WarFX {
  constructor(world, now = Date.now) {
    this.w = world;
    this.root = new THREE.Group(); world.scene.add(this.root);       // moving parts of buildings
    this.marks = new THREE.Group(); world.scene.add(this.marks);     // damage decals, target markers, repair signs
    this.flyers = new THREE.Group(); world.scene.add(this.flyers);   // what is in the air during a scene
    this.parts = new Map();   // tile index → { kind, group, pivot?, dish?, turret?, drones?, missiles? }
    this.burning = [];        // [{ p, wd, t }]
    this.parts3 = [];         // live sprite particles
    this.pool = [];
    this.tasks = [];          // running tweens
    this.skipping = false;
    this.droneStock = null;   // how many drones to park on the pads (null: by level)
    this.missileStock = null;
    this.alertT = 0;
    this.reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.maxParts = world.quality === "low" ? 110 : world.quality === "medium" ? 280 : 460;
    this.cap = Math.ceil(this.maxParts * 1.4) + 16;
    this.repairs = new Map(); // "x:y" → { start, end } (from the server)
    this.clearing = new Map(); // "x:y" → { start, end }: rubble being cleared (from the server)
    // one light for blasts and rocket flames (always in the scene, so nothing recompiles when it shines)
    this.light = new THREE.PointLight("#ffa04a", 0, 7, 1.6); this.light.position.set(0, -50, 0); world.scene.add(this.light);
    this.lightT = 0;
    // debris thrown by a hit, and the blast's ring on the ground
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.035, 0.04), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.87 }), 60);
    this.debris.count = 0; this.debris.frustumCulled = false; this.debris.castShadow = world.quality !== "low"; world.scene.add(this.debris);
    this.chunks = [];
    this.rings = [];
    this.now = now;
  }

  /** A small model as meshes (matte, shiny, lights) in a group. */
  mesh(key) {
    const geo = model(key), g = new THREE.Group();
    if (!geo) return g;
    for (const set of SETS) {
      if (!geo[set]) continue;
      const m = new THREE.Mesh(geo[set], set === "lights" ? new THREE.MeshBasicMaterial({ vertexColors: true }) : this.w.mats[set]);
      m.castShadow = set !== "lights" && set !== "glow" && this.w.quality !== "low";
      g.add(m);
    }
    return g;
  }

  /** Take a mark off the town and give the GPU its memory back (everything in marks is made for it; fxTexture maps are shared). */
  dropMark(m) {
    this.marks.remove(m);
    m.traverse((o) => {
      if (!o.isSprite) o.geometry?.dispose(); // a sprite's geometry is three's shared one
      if (o.isInstancedMesh) o.dispose(); // its places and colours too: left to the phone's clean-up they piled up (22 MB a visit to «هجرة شاهر»)
      if (o.userData.ownMap) o.material?.map?.dispose();
      if (!o.userData.sharedMat) o.material?.dispose();
    });
  }

  // ---------- the town: moving parts and damage ----------
  /** Called after the buildings are redrawn. */
  syncTown(s) {
    this.state = s;
    // a launcher in the middle of its launch keeps its moving parts (the stock just changed: a redraw would drop them)
    const held = [...this.parts.entries()].filter(([, p]) => p.held);
    for (const p of this.parts.values()) if (!p.held) this.root.remove(p.group);
    this.parts = new Map(held);
    for (const m of [...this.marks.children]) this.dropMark(m); // decals, rubble, signs, rings: drawn again below
    this.burning = [];
    this.rubble = [];
    this.scorch = [];
    this.signs = [];
    for (let y = 0; y < FX_N; y++) for (let x = 0; x < FX_N; x++) {
      const t = s.tiles[idx(x, y)], b = t.b;
      if (!b || b.build > 0) continue;
      if (b.flat) { this.addFlat(x, y, b); continue; } // flattened: a heap of rubble where it stood
      const c = tileCenter(x, y), kept = this.parts.get(idx(x, y))?.held;
      if (b.id === "windfarm" && !kept) {
        // the turbines' blades turn (slower when damaged, still when wrecked)
        const g = new THREE.Group();
        g.position.copy(c);
        g.rotation.y = this.w.faceAngle(s, x, y) + (b.rot || 0) * Math.PI / 2;
        const part = { kind: "wind", group: g, x, y, wd: b.wd || 0, rotors: [] };
        for (const [wx, wz, sz] of WIND_TOWERS) {
          const r = this.mesh("windRotor");
          r.position.set(wx, 1.5 * sz + 0.03, wz + 0.08 * sz); r.scale.setScalar(sz); r.rotation.z = Math.random() * 6;
          g.add(r); part.rotors.push({ r, speed: 1.4 + Math.random() * 0.5 });
        }
        if (b.wd >= 25) { const [tx, tz] = warTilt(b.wd, x, y); g.scale.y = warSquash(b.wd); g.rotation.x = tx; g.rotation.z = tz; }
        this.root.add(g);
        this.parts.set(idx(x, y), part);
      }
      if (["radar", "airdef", "missilepad", "dronebase"].includes(b.id) && !kept) {
        const g = new THREE.Group();
        g.position.copy(c);
        g.rotation.y = this.w.faceAngle(s, x, y) + (b.rot || 0) * Math.PI / 2;
        const lvl = Math.min(2, b.lvl || 0), sfx = lvl ? String(lvl) : "", part = { kind: b.id, group: g, x, y, wd: b.wd || 0, lvl };
        if (b.id === "radar") {
          const L = MIL_LAYOUT.radar, dish = this.mesh(`radarDish${sfx}`);
          dish.position.set(L.x, L.h[lvl] + 0.02, L.z); dish.rotation.y = Math.random() * 6;
          g.add(dish); part.dish = dish;
        } else if (b.id === "airdef") {
          const turret = this.mesh(`airdefTurret${sfx}`);
          turret.position.set(MIL_LAYOUT.airdef.x, MIL_LAYOUT.airdef.y, MIL_LAYOUT.airdef.z); turret.rotation.y = Math.random() * 0.6 - 0.3;
          g.add(turret); part.turret = turret;
        } else if (b.id === "missilepad") {
          // the erector: sealed canisters (a coloured cap when loaded); the missile waits inside, unseen
          const P = MIL_LAYOUT.pad, n = P.n[lvl], show = this.missileStock == null ? n : Math.min(n, this.missileStock);
          const pivot = new THREE.Group(), arm = this.mesh(`padArm${show ? "L" : ""}${sfx}`);
          pivot.position.set(...P.pivot); arm.position.set(0, 0, P.arm);
          pivot.add(arm); g.add(pivot);
          part.missiles = [];
          for (let i = 0; i < n; i++) {
            const m = this.mesh("wMissile"), [sx, sy] = P.slot(lvl, i);
            m.position.set(sx, sy - 0.04, P.arm - 0.02);
            m.visible = false; m.userData.loaded = i < show;
            pivot.add(m); part.missiles.push(m);
          }
          part.pivot = pivot;
        } else if (b.id === "dronebase") {
          const spots = MIL_LAYOUT.drones.slice(0, Math.min(2, lvl + 1));
          const show = this.droneStock == null ? spots.length : Math.min(spots.length, this.droneStock);
          part.drones = spots.slice(0, show).map(([dx, dz]) => {
            const d = new THREE.Group(), body = this.mesh("wDrone"), rotor = this.mesh("wRotor");
            d.add(body, rotor); d.position.set(dx, 0.1, dz); d.scale.setScalar(0.8); g.add(d);
            return { g: d, rotor, spin: 0 };
          });
        }
        if (b.wd >= 25) { const [tx, tz] = warTilt(b.wd, x, y); g.scale.y = warSquash(b.wd); g.rotation.x = tx; g.rotation.z = tz; } // the moving parts sink and lean with the building
        this.root.add(g);
        this.parts.set(idx(x, y), part);
      }
      if (b.wd > 0) this.addDamage(x, y, b.wd, b);
      const rep = this.repairs.get(`${x}:${y}`);
      if (rep) this.addRepairSign(x, y);
    }
    this.buildRubble();
    this.buildScorch();
    this.buildSigns();
    if (this.targets) this.showTargets(this.targets.list, this.targets.sel);
  }

  /** How tall a building stands (its model's top), for the broken top and the fire. */
  topOf(i) {
    const w = this.w.where?.get(i), geo = w && model(w.k.split(":")[0]);
    if (!geo) return 0.4;
    let top = 0.2;
    for (const set of SETS) if (geo[set]) { if (!geo[set].boundingBox) geo[set].computeBoundingBox(); top = Math.max(top, geo[set].boundingBox.max.y); }
    return Math.min(1.4, top);
  }
  /** Broken concrete round the building and on its broken top, bent steel bars sticking out: one draw for all. */
  buildRubble() {
    const list = this.rubble;
    if (!list.length) return;
    // the geometries are shared by every heap (made once); dropMark disposes a mark's own geometry, so each mesh gets a light clone
    const rocks = new THREE.InstancedMesh(chunkGeometry().clone(), new THREE.MeshStandardMaterial({ roughness: 0.95, color: "#ffffff", flatShading: true }), Math.max(1, list.filter((r) => !r.bar && !r.slab && !r.ruin).length));
    const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.008, 0.16, 0.008), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.4, color: "#5b3a26" }), Math.max(1, list.filter((r) => r.bar).length));
    const slabs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.022, 0.08), new THREE.MeshStandardMaterial({ roughness: 0.92, color: "#ffffff" }), Math.max(1, list.filter((r) => r.slab).length));
    const ruins = new THREE.InstancedMesh(ruinGeometry().clone(), new THREE.MeshStandardMaterial({ roughness: 0.93, color: "#ffffff", side: THREE.DoubleSide }), Math.max(1, list.filter((r) => r.ruin).length));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), v = new THREE.Vector3();
    let ri = 0, bi = 0, si = 0, wi = 0;
    for (const r of list) {
      q.setFromEuler(e.set(r.rx, r.ry, r.rz));
      m4.compose(r.p, q, v.set(r.s, r.s * (r.bar ? 1 : 0.7), r.s));
      if (r.ruin) { m4.compose(r.p, q, v.set(r.s, r.h, r.s)); ruins.setMatrixAt(wi, m4); ruins.setColorAt(wi++, c.set(r.c)); }
      else if (r.slab) { m4.compose(r.p, q, v.set(r.s * (r.w || 1), r.s, r.s * (r.d || 1))); slabs.setMatrixAt(si, m4); slabs.setColorAt(si++, c.set(r.c)); }
      else if (r.bar) bars.setMatrixAt(bi++, m4);
      else { rocks.setMatrixAt(ri, m4); rocks.setColorAt(ri++, c.set(r.c)); }
    }
    bars.count = bi; slabs.count = si; rocks.count = ri; ruins.count = wi;
    for (const m of [rocks, bars, slabs, ruins]) { if (!m.count) { m.geometry.dispose(); m.material.dispose(); m.dispose(); continue; } m.castShadow = this.w.quality !== "low"; m.receiveShadow = true; m.userData.rubble = true; m.frustumCulled = false; this.marks.add(m); }
  }

  addDamage(x, y, wd, b) {
    const c = tileCenter(x, y), i = idx(x, y);
    // a seeded scatter, so the same damage looks the same each time it is drawn
    let seed = (x * 73856093) ^ (y * 19349663) ^ Math.round(wd);
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const top = this.topOf(i) * warSquash(wd);
    const greys = ["#8f877b", "#a49b8c", "#6f685e", "#b8ae9c", "#5a544c"];
    // rubble on the ground: more and further out the worse it is
    const n = Math.round(3 + wd * 0.13); // fewer, a little bigger (8 Dec 2026: a town with 1500 damaged buildings drew 55 000 of them)
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2, d = 0.28 + rnd() * (0.15 + wd * 0.003);
      this.rubble.push({ p: new THREE.Vector3(c.x + Math.cos(a) * d, 0.02 + rnd() * 0.02, c.z + Math.sin(a) * d), rx: rnd() * 3, ry: rnd() * 3, rz: rnd() * 3, s: 0.6 + rnd() * (0.65 + wd * 0.01), c: greys[Math.floor(rnd() * greys.length)] });
    }
    // the broken top: blackened chunks where the roof was, and bent bars from 50%
    if (wd >= 35) for (let k = 0; k < Math.round(wd * 0.05); k++) this.rubble.push({ p: new THREE.Vector3(c.x + (rnd() - 0.5) * 0.4, top + rnd() * 0.03, c.z + (rnd() - 0.5) * 0.4), rx: rnd() * 3, ry: rnd() * 3, rz: rnd() * 3, s: 0.6 + rnd() * 0.6, c: rnd() < 0.5 ? "#2e2a26" : "#4a443d" });
    if (wd >= 50) for (let k = 0; k < Math.round((wd - 40) * 0.08); k++) this.rubble.push({ bar: true, p: new THREE.Vector3(c.x + (rnd() - 0.5) * 0.45, top + 0.05, c.z + (rnd() - 0.5) * 0.45), rx: (rnd() - 0.5) * 1.4, ry: rnd() * 3, rz: (rnd() - 0.5) * 1.4, s: 0.6 + rnd() * 0.7 });
    void b;
    this.scorch.push({ x: c.x, z: c.z, s: 1.15, op: Math.min(0.95, 0.35 + wd / 120) });
    this.burning.push({ p: c, wd, t: Math.random(), top });
  }
  /** A building flattened by a destructive weapon: what stood there, broken. Its floors lie one on another, tilted, a
   *  corner of two walls still stands with an empty window, broken concrete in its own colours spills round it and
   *  out onto the ground, bent steel sticks out, scorched, a thin smoke (the owner, 17 Dec 2026: «ابيك تضبط الركام»).
   *  About as many pieces as before (8 Dec 2026: «هجرة شاهر» had 1727 heaps; his iPhone gave up at 140 pieces a heap). */
  addFlat(x, y, b) {
    const span = b.span || 1, c = tileCenter(x, y);
    if (span > 1) { c.x += (span - 1) / 2; c.z += (span - 1) / 2; }
    let seed = (x * 73856093) ^ (y * 19349663) ^ 991;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const R = 0.44 * span, mud = ["house", "tent"].includes(b.id) && (b.lvl || 0) < 2;
    const look = heapLook(b.id, b.lvl), tall = Math.min(1, look.top / 1.1);
    const concrete = mud ? ["#c4a47a", "#b08f66", "#d2b48c", "#9c7d58", "#dcc39e"] : ["#b9b1a3", "#cbc3b4", "#a39b8d", "#d8d0c0", "#8d857a", "#6d665d"];
    const own = look.colors.length ? look.colors : concrete.slice(0, 3);
    const pick = (k) => (k < 0.58 ? own[Math.floor(rnd() * own.length)] : concrete[Math.floor(rnd() * concrete.length)]);
    const floors = mud ? 1 : Math.max(1, Math.min(4, Math.round(look.top / 0.2)));
    const heap = (0.1 + 0.1 * tall) * span; // a taller building leaves a higher heap
    const burnt = ["#2e2a26", "#3f3933", "#4a443d"];
    // the floors: big slabs pancaked on the heap, each a little smaller and more tilted than the one under it
    for (let f = 0; f < floors + (span > 1 ? 2 : 0); f++) {
      const a = rnd() * Math.PI * 2, d = rnd() * R * 0.35, k = f / Math.max(1, floors);
      this.rubble.push({ slab: true, p: new THREE.Vector3(c.x + Math.cos(a) * d, 0.03 + heap * (0.25 + 0.55 * k) , c.z + Math.sin(a) * d), rx: (rnd() - 0.5) * (0.25 + k * 0.5), ry: rnd() * 3, rz: (rnd() - 0.5) * (0.25 + k * 0.5), s: (2.4 - k * 0.7) * span * (0.85 + rnd() * 0.3), w: 1.25, d: 1.35, c: rnd() < 0.3 ? burnt[Math.floor(rnd() * 3)] : pick(0.7) });
    }
    // the corner left standing: as high as a floor or two of what stood (a tent leaves none)
    if (b.id !== "tent" && !(mud && rnd() < 0.4)) {
      const a = Math.floor(rnd() * 4) * Math.PI / 2 + (rnd() - 0.5) * 0.3, cx = -0.3 * span, cz = -0.3 * span;
      this.rubble.push({ ruin: true, p: new THREE.Vector3(c.x + cx * Math.cos(a) + cz * Math.sin(a), 0.01, c.z - cx * Math.sin(a) + cz * Math.cos(a)), rx: (rnd() - 0.5) * 0.08, ry: a, rz: (rnd() - 0.5) * 0.08, s: span * (0.85 + rnd() * 0.3), h: Math.min(0.5, 0.14 + look.top * 0.32) * (mud ? 0.7 : 1) * (0.8 + rnd() * 0.4) * Math.sqrt(span), c: own[0] });
    }
    for (let k = 0, n = Math.round(18 * span); k < n; k++) { // broken concrete in a mound, higher in the middle
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * R, h = heap * (1 - d / R) * (0.55 + rnd() * 0.45);
      this.rubble.push({ p: new THREE.Vector3(c.x + Math.cos(a) * d, 0.02 + h, c.z + Math.sin(a) * d), rx: rnd() * 3, ry: rnd() * 3, rz: rnd() * 3, s: 0.9 + rnd() * 1.7, c: pick(rnd()) });
    }
    for (let k = 0, n = Math.round(6 * span); k < n; k++) { // and spilled out round it, smaller, onto the street
      const a = rnd() * Math.PI * 2, d = R * (0.95 + rnd() * 0.45);
      this.rubble.push({ p: new THREE.Vector3(c.x + Math.cos(a) * d, 0.018, c.z + Math.sin(a) * d), rx: rnd() * 3, ry: rnd() * 3, rz: rnd() * 3, s: 0.45 + rnd() * 0.5, c: pick(rnd()) });
    }
    for (let k = 0, n = Math.round(3 * span); k < n; k++) { // broken slabs leaning on the heap
      const a = rnd() * Math.PI * 2, d = R * (0.45 + rnd() * 0.4);
      this.rubble.push({ slab: true, p: new THREE.Vector3(c.x + Math.cos(a) * d, 0.04 + heap * 0.35, c.z + Math.sin(a) * d), rx: 0.5 + rnd() * 0.7, ry: -a + (rnd() - 0.5) * 0.8, rz: (rnd() - 0.5) * 0.5, s: 0.9 + rnd() * 0.8, c: pick(rnd()) });
    }
    if (!mud) for (let k = 0, n = Math.round(5 * span); k < n; k++) // bent steel sticking out of the floors
      this.rubble.push({ bar: true, p: new THREE.Vector3(c.x + (rnd() - 0.5) * R * 1.3, heap * (0.5 + rnd() * 0.5) + 0.05, c.z + (rnd() - 0.5) * R * 1.3), rx: (rnd() - 0.5) * 1.8, ry: rnd() * 3, rz: (rnd() - 0.5) * 1.8, s: 0.8 + rnd() * 1 });
    this.scorch.push({ x: c.x, z: c.z, s: 1.45 * span, op: 0.95 });
    if ((x + y) % 2 === 0) this.burning.push({ p: c, wd: 8, t: Math.random(), top: heap }); // a thin smoke from some of the heaps
    if (this.clearing?.get(`${x}:${y}`)) this.addRepairSign(x, y);
  }
  addRepairSign(x, y) { const c = tileCenter(x, y); this.signs.push({ x: c.x, z: c.z, bob: Math.random() * 6 }); }

  /** The scorch under every damaged building as one drawing (each its own strength, in its colour's alpha): «حاره ابو
   *  النار» had 457 of them, each a mesh of its own, and his iPhone gave up as the town came back after a launch (8 Dec 2026). */
  buildScorch() {
    const list = this.scorch;
    if (!list.length) return;
    const n = list.length, pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), col = new Float32Array(n * 16), ix = new Uint32Array(n * 6);
    list.forEach((d, i) => {
      const h = d.s / 2, cs = [[-h, -h, 0, 0], [h, -h, 1, 0], [h, h, 1, 1], [-h, h, 0, 1]]; // the plane laid flat: its top is to the north (-z)
      cs.forEach(([dx, dz, u, v], k) => { pos.set([d.x + dx, 0.03, d.z - dz], i * 12 + k * 3); uv.set([u, v], i * 8 + k * 2); col.set([1, 1, 1, d.op], i * 16 + k * 4); });
      const o = i * 4; ix.set([o, o + 1, o + 2, o, o + 2, o + 3], i * 6);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.BufferAttribute(col, 4)); g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.scorchMat ||= new THREE.MeshBasicMaterial({ map: fxTexture("scorch"), transparent: true, depthWrite: false, vertexColors: true });
    const m = new THREE.Mesh(g, this.scorchMat); m.renderOrder = 2; m.frustumCulled = false; m.userData.sharedMat = true;
    this.marks.add(m);
  }
  /** Every repair sign as one drawing: points that face the camera and keep their size on the screen (438 at once in that town). */
  buildSigns() {
    const list = this.signs;
    if (!list.length) return;
    const g = new THREE.BufferGeometry(), pos = new Float32Array(list.length * 3);
    list.forEach((s, i) => pos.set([s.x, 1.1, s.z], i * 3));
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.signMat ||= new THREE.PointsMaterial({ map: fxTexture("wrench"), size: 38, sizeAttenuation: false, depthTest: false, transparent: true });
    const p = new THREE.Points(g, this.signMat); p.renderOrder = 6; p.frustumCulled = false; p.userData.sharedMat = true; p.userData.signs = list;
    this.marks.add(p);
  }

  /** Target mode: rings on what may be hit, a big sight on the chosen one. list: [{ x, y }]. */
  showTargets(list, sel) {
    this.targets = list ? { list, sel } : null;
    for (const m of [...this.marks.children]) if (m.userData.target && !m.userData.strike) this.dropMark(m);
    if (!list) return;
    for (const t of list) {
      const c = tileCenter(t.x, t.y), on = sel && sel.x === t.x && sel.y === t.y;
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(on ? 1.35 : 1.05, on ? 1.35 : 1.05), new THREE.MeshBasicMaterial({ map: fxTexture("ring"), color: on ? "#ff3b30" : "#ffb347", transparent: true, depthWrite: false, opacity: on ? 0.95 : 0.6 }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(c.x, 0.05, c.z); ring.renderOrder = 3;
      ring.userData = { target: true, spin: on ? 1.2 : 0.4 };
      this.marks.add(ring);
      if (on) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTexture("ring"), color: "#ff3b30", depthTest: false, transparent: true }));
        sp.position.set(c.x, 1.25, c.z); sp.scale.set(0.5, 0.5, 1); sp.renderOrder = 7; sp.userData = { target: true, bob: 0 };
        this.marks.add(sp);
      }
    }
  }

  /**
   * Choosing where to strike: for every spot a ring as wide as the weapon's blast, a crosshair, a beam of
   * light standing over it with its number, and the buildings the blast would reach glowing red.
   * points: [{ x, y, r, on }], hit: [{ x, y, f }] (f: how hard, 0 … 1).
   */
  showStrike(points, hit) {
    for (const m of [...this.marks.children]) if (m.userData.strike) this.dropMark(m); // drawn again often (each hit): give the GPU its memory back each time
    if (!points) return;
    const flat = (w, h, color, opacity, map = null, add = true) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, opacity, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false }));
      m.rotation.x = -Math.PI / 2; m.renderOrder = 4; m.userData = { strike: true, own: true }; return m;
    };
    for (const h of hit || []) {
      const c = tileCenter(h.x, h.y), m = flat(0.9, 0.9, new THREE.Color(1.5, 0.85, 0.12), 0.15 + h.f * 0.2); // amber: red is kept for a spot that cannot be hit
      m.position.set(c.x, 0.04, c.z); m.userData.pulse = 0.15 + h.f * 0.2; this.marks.add(m);
    }
    points.forEach((p, i) => {
      const c = tileCenter(p.x, p.y), R = p.r + 0.5, on = p.on;
      // green: a spot that can be hit (the owner, 7 Dec 2026: green where it may land, red where it may not)
      const col = on ? new THREE.Color(0.35, 2.5, 0.6) : new THREE.Color(0.55, 1.7, 0.7);
      // a thin ring where the blast reaches, a faint disc inside it, four ticks and a dot at the centre
      const ring = new THREE.Mesh(new THREE.RingGeometry(R - (on ? 0.07 : 0.045), R, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: on ? 0.95 : 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(c.x, 0.07, c.z); ring.renderOrder = 4; ring.userData = { strike: true, own: true, pulse: on ? 0.95 : 0 };
      this.marks.add(ring);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: on ? 0.1 : 0.05, depthWrite: false, toneMapped: false }));
      disc.rotation.x = -Math.PI / 2; disc.position.set(c.x, 0.05, c.z); disc.renderOrder = 3; disc.userData = { strike: true, own: true };
      this.marks.add(disc);
      for (let k = 0; k < 4; k++) { const t = flat(0.28, 0.04, col, on ? 0.9 : 0.5); const a = k * Math.PI / 2; t.position.set(c.x + Math.cos(a) * (R - 0.14), 0.075, c.z + Math.sin(a) * (R - 0.14)); t.rotation.z = -a; this.marks.add(t); }
      const dot = flat(0.16, 0.16, col, 0.95, fxTexture("ring")); dot.position.set(c.x, 0.08, c.z); dot.userData.spin = -2; this.marks.add(dot);
      // the chosen one stands out: a beam of light over it, the others a short marker
      const h = on ? 2.4 : 0.9;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02, on ? 0.06 : 0.035, h, 8, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: on ? 0.55 : 0.35, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }));
      beam.position.set(c.x, h / 2, c.z); beam.renderOrder = 6; beam.userData = { strike: true, own: true, pulse: on ? 0.55 : 0 }; this.marks.add(beam);
      const cv = document.createElement("canvas"); cv.width = cv.height = 64;
      const g = cv.getContext("2d"); g.fillStyle = on ? "#1f9d4c" : "#3f7a52"; g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 4; g.stroke(); g.fillStyle = "#fff"; g.font = "bold 34px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(i + 1).replace(/\d/g, (x) => "٠١٢٣٤٥٦٧٨٩"[x]), 32, 34);
      const tex = new THREE.CanvasTexture(cv), sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
      sp.position.set(c.x, h + 0.2, c.z); sp.scale.set(on ? 0.46 : 0.34, on ? 0.46 : 0.34, 1); sp.renderOrder = 8; sp.userData = { strike: true, own: true, ownMap: true, bob: Math.random() * 6, target: true, high: h + 0.2 };
      this.marks.add(sp);
    });
  }

  /** A tap where nothing may be fired (a mosque, empty land far from the town): a red ring with a cross, fading away. */
  badSpot(x, y) {
    const c = tileCenter(x, y), col = new THREE.Color("#ff2a1f"), g = new THREE.Group();
    const mat = () => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, toneMapped: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.92, 48), mat()); g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.82, 40), mat()); disc.material.opacity = 0.14; g.add(disc);
    const turn = (this.w.view?.yaw ?? -3 * Math.PI / 4) + 3 * Math.PI / 4; // an ✕ as the camera sees it
    for (const a of [0, Math.PI / 2]) { const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.1), mat()); bar.rotation.z = a + turn; g.add(bar); }
    g.rotation.x = -Math.PI / 2; g.position.set(c.x, 0.1, c.z); g.traverse((o) => { o.renderOrder = 9; }); this.marks.add(g);
    const t0 = performance.now(), step = () => {
      const k = (performance.now() - t0) / 1400;
      if (k >= 1 || !g.parent) { this.marks.remove(g); g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); return; }
      g.scale.setScalar(1 + 0.12 * Math.sin(Math.min(1, k * 4) * Math.PI));
      g.traverse((o) => { if (o.material) o.material.opacity = (o === disc ? 0.14 : 0.95) * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4); });
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- lamps and radar pulses; everything in flight uses plumeBatch ----------
  sprite(kind, color, blending = THREE.NormalBlending) {
    let sp = this.pool.pop();
    if (!sp) { sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTexture("soft"), transparent: true, depthWrite: false, fog: false })); sp.renderOrder = 5; } // no haze on them: black smoke stays black
    sp.material.map = fxTexture(kind === "flash" ? "flare" : "soft");
    sp.material.toneMapped = blending !== THREE.AdditiveBlending;
    sp.material.color.set(color).multiplyScalar(blending === THREE.AdditiveBlending ? 3.4 : 1);
    sp.material.rotation = Math.random() * Math.PI * 2;
    sp.material.blending = blending; sp.material.opacity = 1; sp.visible = true;
    this.flyers.add(sp);
    return sp;
  }
  emit(kind, p, o = {}) {
    if (this.parts3.length >= (kind === "flash" || o.jet ? this.cap : o.keep ? this.cap - 16 : this.maxParts)) return;
    if (!this.batch) {
      this.batch = plumeBatch(this.cap);
      this.w.scene.add(this.batch.mesh);
    }
    const [cell, tint, size, life, grow, alpha, hot] = PLUMES[kind];
    const color = new THREE.Color(o.color ?? tint).multiplyScalar(hot || 1);
    const rec = {
      kind, cell, color, hot, p: p.clone(), life: -1, max: o.life ?? life,
      size: o.size ?? size, alpha: o.alpha ?? alpha, grow: o.grow ?? grow,
      axis: o.axis, jet: o.jet, angle: Math.random() * 2 * Math.PI,
      v: o.v || new THREE.Vector3((Math.random() - 0.5) * 0.3, kind === "smoke" ? 0.5 : kind === "spark" ? 2 : 0.2, (Math.random() - 0.5) * 0.3),
      gravity: o.gravity ?? (kind === "spark" ? -4 : 0), drag: o.drag,
      spin: (Math.random() - 0.5) * (kind === "smoke" || kind === "trail" ? 0.8 : 2), amb: !!o.amb
    };
    if (o.to) { rec.c0 = color.clone(); rec.c1 = new THREE.Color(o.to); rec.toK = o.toK ?? 0.4; }
    this.parts3.push(rec);
    if (!o.amb) this.activeParts = (this.activeParts || 0) + 1;
  }

  // The flame attaches to the nozzle for one frame. Behind it, connect successive
  // samples in space, not by frame count: even a fast interceptor on a phone
  // draws a continuous wake. Let it expand and drift in the town's breeze.
  exhaust(track, p, aft, sc, spec, launch = false) {
    const faint = !!spec?.faint, heat = faint ? 0.16 : 1;
    const len = sc * (faint ? 0.19 : launch ? 0.72 : 0.48) * (0.95 + Math.random() * 0.1);
    const jet = (distance, length, width, color, brightness) => {
      this.emit("flame", p.clone().addScaledVector(aft, distance * len), {
        jet: true, axis: aft.clone().multiplyScalar(length * len),
        size: width * sc, color, alpha: brightness * heat
      });
    };
    jet(0.53, 1.35, 0.21, spec?.flame || "#ff812a", 0.58);
    jet(0.24, 0.66, 0.085, spec?.core || "#fff2b6", 1);
    if (!faint) jet(0.28, 0.2, 0.8, spec?.flame || "#ffab47", 0.14);
    const low = launch && p.y < 1.4;
    if (!track.prev) track.prev = p.clone();
    const axis = track.prev.clone().sub(p);
    if (axis.lengthSq() < (launch ? 0.015 : 0.008) * sc * sc) return;
    const mid = p.clone().lerp(track.prev, 0.5);
    track.prev.copy(p);
    this.emit("trail", mid, {
      axis: axis.multiplyScalar(1.55), keep: launch, color: low ? "#ffdaac" : spec?.trail || "#efe8dd",
      to: spec?.trail || "#ddd8cf", toK: 0.19, size: (low ? 0.34 : 0.23) * sc,
      life: faint ? 0.85 : launch ? 4.2 : spec?.low ? 1.4 : 2.35,
      grow: launch ? 2.6 : 1.65, alpha: faint ? 0.17 : 0.78,
      v: new THREE.Vector3(0.14 + Math.random()*0.05, 0.08, 0.04)
    });
  }
  explode(p, big = 1, air = false, primary = false) {
    const n = this.w.quality === "low" ? 0.5 : 1;
    // light on everything around, the ring on the ground, the debris
    if (this.light.intensity < 4 * big) {
      this.light.position.copy(p).setY(Math.max(0.5, p.y + 0.3)); this.light.intensity = 4 * big; this.lightT = 0.5;
    }
    if (!air && !primary && this.rings.length < 16) {
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: fxTexture("shock"), color: new THREE.Color(1.6, 1.25, 0.9), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(p.x, 0.06, p.z); ring.renderOrder = 4;
      this.flyers.add(ring); this.rings.push({ m: ring, t: 0, size: 3.2 * big });
    }
    if (!air) {
      for (let i = 0; i < Math.round(22 * big * n) && this.chunks.length < 60; i++) {
        const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 2.2;
        const hot = primary && i % 5 === 0;
        this.chunks.push({
          p: p.clone().setY(Math.max(0.2, p.y)),
          v: new THREE.Vector3(Math.cos(a) * sp, 2 + Math.random() * 3, Math.sin(a) * sp),
          r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), w: (Math.random() - 0.5) * 12,
          s: 0.5 + Math.random() * 1.1, aspect: 0.65 + Math.random() * 1.5,
          char: new THREE.Color(i % 3 === 0 ? "#756457" : i % 3 === 1 ? "#352c26" : "#49433d"),
          ember: hot ? p.clone() : null, life: 0
        });
      }
    }
    if (primary) return; // blast() supplies its own pressure front, dust and fireball
    for (let i = 0; i < Math.round(5 * big * n); i++) this.emit("fire", p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.1 + Math.random() * 0.25, (Math.random() - 0.5) * 0.25)), { size: (0.5 + Math.random() * 0.4) * big, life: 0.9 + Math.random() * 0.5, grow: 1.2, v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.9 + Math.random() * 0.6, (Math.random() - 0.5) * 0.5) });
    this.emit("flash", p, { size: 0.9 * big, life: 0.22, alpha: 0.85 });
    for (let i = 0; i < Math.round(6 * big * n); i++) this.emit("fire", p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, Math.random() * 0.3, (Math.random() - 0.5) * 0.4)), { size: (0.4 + Math.random() * 0.5) * big, life: 0.5 + Math.random() * 0.4, v: new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.6 + Math.random(), (Math.random() - 0.5) * 1.2) });
    for (let i = 0; i < Math.round(18 * big * n); i++) { const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 2.5; this.emit("spark", p, { v: new THREE.Vector3(Math.cos(a) * sp, 1 + Math.random() * 3, Math.sin(a) * sp) }); }
    for (let i = 0; i < Math.round(8 * big * n); i++) this.emit("smoke", p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.1, (Math.random() - 0.5) * 0.6)), { size: 0.35 + Math.random() * 0.3, life: 2.2 + Math.random() * 1.2, color: air ? "#8a8580" : "#3f3a35", v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.4 + Math.random() * 0.5, (Math.random() - 0.5) * 0.5) });
    if (!air) { for (let i = 0; i < Math.round(10 * n); i++) { const a = Math.random() * Math.PI * 2; this.emit("dust", new THREE.Vector3(p.x, 0.05, p.z), { v: new THREE.Vector3(Math.cos(a) * 1.4, 0.15, Math.sin(a) * 1.4), size: 0.35 }); } }
  }
  shake(amount = 0.12, dur = 0.5) { if (!this.reduced) this.shakeT = { amount, dur, t: 0 }; }

  // ---------- tweens: every scene is a chain of these; "skip" finishes them all at once ----------
  tween(dur, fn) {
    return new Promise((res) => {
      if (this.skipping || dur <= 0) { fn(1); res(); return; }
      this.tasks.push({ t: 0, dur: this.reduced ? dur * 0.6 : dur, fn, res });
    });
  }
  wait(sec) { return this.tween(sec, () => {}); }
  skip() { this.skipping = true; for (const t of this.tasks) { t.fn(1); t.res(); } this.tasks = []; }
  camTo(to, dur = 1) {
    const v = this.w.view, from = { x: v.x, z: v.z, zoom: v.zoom, y: v.y || 0, pitch: v.pitch, yaw: v.yaw };
    return this.tween(dur, (k) => {
      const e = fxEase(k);
      v.x = fxLerp(from.x, to.x ?? from.x, e); v.z = fxLerp(from.z, to.z ?? from.z, e);
      v.zoom = fxLerp(from.zoom, to.zoom ?? from.zoom, e); v.y = fxLerp(from.y, to.y ?? 0, e);
      if (to.pitch != null) v.pitch = fxLerp(from.pitch, to.pitch, e); // a lower, film-like angle for a launch
      if (to.yaw != null) { v.yaw = fxLerp(from.yaw, to.yaw, e); v.yawTarget = v.yaw; }
      this.w.updateCamera();
    });
  }
  follow(obj, k = 0.12, zoom) {
    const v = this.w.view, p = new THREE.Vector3(); obj.getWorldPosition(p);
    v.x += (p.x - v.x) * k; v.z += (p.z - v.z) * k; v.y = (v.y || 0) + (p.y * 0.75 - (v.y || 0)) * k;
    if (zoom) v.zoom += (zoom - v.zoom) * k * 0.5;
    this.w.updateCamera();
  }

  // ---------- scenes ----------
  /**
   * Getting ready and the launch, in the attacker's own town.
   * o: { x, y (the pad or base tile), kind: "missile" | "drone", wid, n, wids: optional ordered ids for a salvo, dir: Vector3 on the ground toward the target }
   */
  async playLaunch(o) {
    const part = this.parts.get(idx(o.x, o.y));
    if (part) part.held = true;
    const was = this.inScene; this.inScene = true; // the repair signs step aside for it too
    try { await this.launchScene(o, part); } finally {
      this.inScene = was;
      if (part) { part.held = false; if (this.state && this.parts.get(idx(o.x, o.y)) === part) this.syncTown(this.state); }
    }
  }
  missileModel(wid) {
    const body = this.mesh(padSpec(wid).mesh);
    if (wid === "quake" || wid === "storm")
      for (const m of body.children) m.geometry = padVariantGeometry(m.geometry,wid);
    body.userData.weapon = wid;
    return body;
  }

  // A real set of rails for the number actually fired. Carried models stay
  // attached to the erector until their own ignition, then detach in place.
  async launchRails(o, part, c, v) {
    const ids = o.wids?.length ? o.wids.slice(0, 3) : Array(Math.max(1, Math.min(3, o.n | 0))).fill(o.wid || "missile");
    const count = ids.length, multi = count > 1, q = this.w.quality === "low" ? .5 : 1;
    const before = { x:v.x, z:v.z, zoom:v.zoom, pitch:v.pitch, yaw:v.yaw, y:v.y||0 };
    const pivot = part?.pivot || new THREE.Group(), rest = pivot.rotation.x;
    const original = pivot.children.filter(ch=>ch.visible);
    const rack = new THREE.Group(), lamps = [], flights = [];
    if(!part?.pivot) {
      pivot.position.copy(c).add(new THREE.Vector3(...MIL_LAYOUT.pad.pivot));
      this.flyers.add(pivot);
    }
    const generation = this.launchGeneration || 0;
    const stopped = () => this.skipping || (this.launchGeneration || 0) !== generation;
    try {
      for(const ch of original) ch.visible=false;
      pivot.add(rack);
      for(let i=0;i<count;i++){
        const wid=ids[i], sx=padSpec(wid), {L,R}=padBody(wid);
        const lane=i-(count-1)/2, x=lane*(count===3?.184:.219);
        const rigId=sx.rig || wid, rig=LAUNCH_RIG[rigId], rail=this.mesh("rig_"+rigId);
        const scale = !multi ? 1 : wid==="ghost" ? .6 : R>=.068 ? .69 : R>=.05 ? .76 : .81;
        rail.position.x=x;
        rail.scale.set(scale*R/rig.R,scale*R/rig.R,scale*L/rig.L);
        rack.add(rail);
        const fly=this.missileModel(wid);
        fly.position.set(x,rig.y*rail.scale.y,L*scale*.5);
        fly.scale.setScalar(scale);
        if (wid==="cruise" && multi) fly.scale.x *= .42;
        rack.add(fly);
        const heavy=HEAVY_FX.has(wid), big=heavy?1.4:wid==="missile"?1:1.12;
        const speed=wid==="hyper"?1.46:wid==="cruise"?.87:heavy?.91:1;
        flights.push({fly,wid,sx,lane,scale,heavy,big,speed,lit:false,
          half:L*scale*.5,delay:i*.68,axis:new THREE.Vector3(),turn:new THREE.Quaternion()});
      }
      const heading=(part?.group?.rotation.y||0)+Math.PI;
      const want=heading+(multi?.43:.74), yaw=v.yaw+Math.atan2(Math.sin(want-v.yaw),Math.cos(want-v.yaw));
      // Start high enough to see the truck, then settle into a low shot of the rack.
      const short = Math.max(.7, Math.min(1,(this.w.aspect || 1)*2.4));
      const close=3.15*short, pitch=.34;
      await this.camTo({x:c.x, z:c.z, zoom:2.55*short, y:.35,pitch:.56,yaw},1.35);
      if(stopped()) return;
      o.sfx?.prep();
      for(const sign of [-1,1]) {
        const l=this.sprite("flash","#ff4330",THREE.AdditiveBlending);
        l.position.copy(pivot.localToWorld(new THREE.Vector3(sign*.31,.11,.015)));
        l.scale.set(.18,.18,1); lamps.push(l);
      }
      let nextVent=0;
      await this.tween(2.65,k=>{
        if(stopped()) return;
        const t=k*2.65, e=fxEase(k);
        pivot.rotation.x=fxLerp(rest,-1.27,fxEase(Math.min(1,t/2.25)));
        lamps.forEach((l,i)=>{l.material.opacity=.12+.85*Math.pow(.5+.5*Math.sin(t*9+i*Math.PI),3);});
        v.yaw=yaw-.24*e;v.yawTarget=v.yaw;v.pitch=fxLerp(.56,pitch,e);
        v.zoom=fxLerp(2.55*short,close,e);v.y=.35+.14*e;this.w.updateCamera();
        if(t>=nextVent){
          nextVent=t+.18/q;
          const a=Math.random()*Math.PI*2;
          this.emit("smoke",new THREE.Vector3(c.x+Math.cos(a)*.28,.11,c.z+Math.sin(a)*.28),
            {color:"#f4f1ec",size:.15,life:1.3,alpha:.44,grow:1.9,v:new THREE.Vector3(Math.cos(a)*.31,.2,Math.sin(a)*.31),drag:.4});
        }
      });
      if(stopped()) return;
      for(const l of lamps)l.visible=false;
      pivot.updateWorldMatrix(true,false);
      const axis = new THREE.Vector3(0,0,1).transformDirection(pivot.matrixWorld);
      const side = new THREE.Vector3(1,0,0).transformDirection(pivot.matrixWorld);
      const aim = new THREE.Vector3((o.dir?.x||0)*.18,1,(o.dir?.z||0)*.18).normalize();
      for(const f of flights){
        f.start=f.fly.getWorldPosition(new THREE.Vector3());
        f.attitude=f.fly.getWorldQuaternion(new THREE.Quaternion());
        f.bend=aim.clone().addScaledVector(side,.103*f.lane).normalize().sub(axis);
      }
      const end=4.35+flights[count-1].delay;
      this.light.distance=9;
      let lastT=0;
      await this.tween(end,k=>{
        if(stopped()) return;
        const t=k*end, dt=t-lastT;
        lastT=t;
        let nearest=Infinity, head=null, tail=null;
        for(const f of flights){
          const age=t-f.delay, {fly,sx,big,wid}=f, faint=sx.faint;
          if(age<=0) continue;
          if(!f.lit){
            f.lit=true;
            this.flyers.attach(fly);
            o.sfx?.launch(wid);
            const base=f.start.clone().addScaledVector(axis,-f.half);
            this.emit("flash",base,{size:(multi?.7:1.1)*big,life:.21,color:sx.core});
            const n=Math.round((faint?6:18)*big*q/(multi?1.45:1));
            for(let j=0;j<n;j++){
              const a=j/n*Math.PI*2+Math.random()*.29,sp=(1.1+Math.random()*1.5)*big;
              this.emit("smoke",new THREE.Vector3(base.x+Math.cos(a)*.21,.13,base.z+Math.sin(a)*.21),
                {keep:true,color:"#ffd4a0",to:"#dbd6cc",toK:.24,size:(.21+Math.random()*.2)*big,life:3.4+Math.random()*1.6,
                 alpha:faint?.17:multi?.38:.52,grow:2.5,v:new THREE.Vector3(Math.cos(a)*sp,.1+Math.random()*.19,Math.sin(a)*sp),drag:.29});
            }
            for(let j=0;j<12*q;j++){
              const a=Math.random()*Math.PI*2,sp=1+Math.random()*2;
              this.emit("spark",base,{color:sx.flame,v:new THREE.Vector3(Math.cos(a)*sp,.7+Math.random()*1.3,Math.sin(a)*sp)});
            }
            this.shake((multi?.042:.063)*big,.62);
          }
          // Move straight along the rail first, then bend smoothly into the shot.
          // The derivative of the same curve drives the model and nozzle direction.
          const d=(.11*age**3+.23*age**2+.095*age)*f.speed;
          const free=Math.max(0,d-f.half*2), blend=1-Math.exp(-free*.8);
          const dir=f.axis.copy(axis).addScaledVector(f.bend,blend).normalize();
          fly.position.copy(f.start).addScaledVector(axis,d).addScaledVector(f.bend,free-blend/.8);
          fly.quaternion.copy(f.turn.setFromUnitVectors(axis,dir)).multiply(f.attitude);
          if(wid==="cruise" && multi) fly.scale.x=f.scale*(.42+.58*fxEase(Math.min(1,free/2.2)));
          else if(wid!=="cruise") fly.rotateZ(.34*blend*age);
          if(!head || fly.position.y>head.y)head=fly.position;
          if(!tail || fly.position.y<tail.y)tail=fly.position;
          // A lead round that has already cleared the frame needs no more particles.
          if(fly.position.y>11) continue;
          const back=fly.position.clone().addScaledVector(dir,-f.half-.024*f.scale);
          const plume=big*f.scale*(multi?.55+.34*blend:.86);
          this.exhaust(f,back,dir.clone().negate(),plume,sx,true);
          if(wid==="hyper" && age>.5 && Math.random()<.25)this.emit("flash",back,{size:.74,life:.08,color:"#9fe0ff",alpha:.65});
          if(!faint && age<nearest){
            nearest=age;this.light.position.copy(back);
            this.light.intensity=(2.8+Math.random()*1.8)*plume*Math.max(.25,1-age*.2);this.lightT=.13;
          }
          if(back.y<1.1 && !faint && age>=(f.nextPuff||0)){
            f.nextPuff=age+(multi?.12:.074)/q;
            const a=Math.random()*Math.PI*2,sp=(1+Math.random()*1.4)*big;
            this.emit("smoke",new THREE.Vector3(back.x,.17,back.z),{keep:true,color:"#ffd9a8",to:"#d8d1c4",toK:.3,
              size:.31*plume,life:3.3,alpha:.42,grow:2.4,v:new THREE.Vector3(Math.cos(a)*sp,.12,Math.sin(a)*sp),drag:.3});
          }
        }
        // Track the whole group while the last rail is occupied. Keep the
        // remaining rounds in frame as the faster ones clear the top.
        if(!head)return;
        const top=Math.min(head.y,tail.y+4.8), high=Math.min(3.32,.48*top+.26*tail.y);
        const pull=fxEase(Math.min(1,Math.max(0,(top-.75)/5.65)));
        const aimEase=1-Math.exp(-4*dt), goal=tail;
        v.y=fxLerp(v.y,Math.max(.49,high),aimEase);
        v.x=fxLerp(v.x,THREE.MathUtils.clamp(goal.x,c.x-1,c.x+1),aimEase*pull);
        v.z=fxLerp(v.z,THREE.MathUtils.clamp(goal.z,c.z-1,c.z+1),aimEase*pull);
        v.zoom=fxLerp(close,1.04*short,pull); v.yaw-=.023*dt;v.yawTarget=v.yaw;
        this.w.updateCamera();
      });
      if(stopped()) return;
      await this.wait(.32);
      if(stopped()) return;
      await Promise.all([this.tween(1.12,k=>{pivot.rotation.x=fxLerp(-1.27,rest,fxEase(k));}),this.camTo(before,1.12)]);
    } finally {
      for(const l of lamps){this.flyers.remove(l);l.visible=true;this.pool.push(l);}
      for(const f of flights) f.fly.removeFromParent();
      rack.removeFromParent();
      for(const ch of original) ch.visible=true;
      if(!part?.pivot) pivot.removeFromParent();
      pivot.rotation.x=rest;this.light.distance=7;
      if(this.skipping){Object.assign(v,before,{yawTarget:before.yaw});this.w.updateCamera();}
    }
  }

  async launchScene(o, part) {
    this.skipping = false;
    const c = tileCenter(o.x, o.y), v = this.w.view;
    if (o.kind !== "missile") await this.camTo({ x: c.x, z: c.z, zoom: Math.min(v.zoom, 1.3), y: 0.2 }, 1.1); // the pad, from a height
    if (o.kind === "missile") {
      return this.launchRails(o, part, c, v);
    } else {
      // drones: rotors spin up, they lift off, turn toward the target and go
      o.sfx?.drone(o.wid);
      const ds = (part?.drones || []).slice(0, Math.max(1, o.n || 1));
      const flying = ds.length ? ds.map((d, i) => {
        const fly = this.mesh(o.wid === "drone2" ? "wDrone2" : "wDrone"), rotor = this.mesh(o.wid === "drone2" ? "wRotor2" : "wRotor");
        fly.add(rotor);
        const p = new THREE.Vector3(); d.g.getWorldPosition(p); d.g.visible = false;
        fly.position.copy(p); this.flyers.add(fly);
        return { fly, rotor, start: p, delay: i * 0.4 };
      }) : [(() => { const fly = this.mesh("wDrone"), rotor = this.mesh("wRotor"); fly.add(rotor); fly.position.set(c.x, 0.1, c.z); this.flyers.add(fly); return { fly, rotor, start: fly.position.clone(), delay: 0 }; })()];
      const dir = o.dir ? new THREE.Vector3(o.dir.x, 0, o.dir.z).normalize() : new THREE.Vector3(0, 0, 1);
      this.camTo({ x: c.x + dir.x * 1.2, z: c.z + dir.z * 1.2, zoom: Math.min(this.w.view.zoom, 1.1), y: 0.8 }, 3.4);
      await this.tween(3.4, (k) => {
        const t = k * 3.4;
        for (const f of flying) {
          const tt = Math.max(0, t - f.delay);
          f.rotor.rotation.y += 0.9;
          const up = Math.min(1, tt / 1.2), go = Math.max(0, tt - 1.2);
          f.fly.position.set(f.start.x + dir.x * go * go * 0.9, f.start.y + fxEase(up) * 1.4 + go * 0.4 + Math.sin(tt * 6) * 0.02, f.start.z + dir.z * go * go * 0.9);
          f.fly.rotation.y = Math.atan2(dir.x, dir.z) * Math.min(1, go * 2);
          f.fly.rotation.x = Math.min(0.35, go * 0.4);
          if (tt < 0.6 && Math.random() < 0.5) this.emit("dust", new THREE.Vector3(f.start.x, 0.05, f.start.z), { v: new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.1, (Math.random() - 0.5) * 1.2), size: 0.25 });
        }
      });
      for (const f of flying) this.flyers.remove(f.fly);
    }
  }

  /**
   * The attack arriving at the target town, as the server decided it.
   * o: { x, y, dir (toward where it came from), weapons: [{ w, kind, tried, intercepted, dmg }], detected,
   *      airdefs: [{ x, y }], radars: [{ x, y }], banner(text, cls), onHit(dmg), sfx }
   */
  async playIncoming(o) {
    this.skipping = false;
    const pitch0 = this.w.view.pitch;
    // one strike, or a salvo of them: each falls on its own spot, all of them together
    const strikes = (o.strikes || [{ x: o.x, y: o.y, r: 0.7, weapons: o.weapons, area: [], onHit: o.onHit }]).map((st) => ({ ...st, c: tileCenter(st.x, st.y) }));
    strikes.forEach((st) => { st.top = st.c.clone().setY(0.45); });
    const ads = (o.airdefs || []).map((a) => ({ ...a, p: tileCenter(a.x, a.y), used: 0 }));
    const defends = ads.length > 0 && strikes.some((st) => st.weapons.some((h) => h.tried));
    // the camera goes once to where it falls (all the spots in view), then it is the mayor's: pan and zoom freely
    const live = new Set();
    this.inScene = true;
    strikes.forEach((st) => { st.left = st.weapons.length; });
    {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const st of strikes) { x0 = Math.min(x0, st.c.x - st.r); x1 = Math.max(x1, st.c.x + st.r); z0 = Math.min(z0, st.c.z - st.r); z1 = Math.max(z1, st.c.z + st.r); }
      const span = Math.max(x1 - x0, z1 - z0, 3);
      this.camTo({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, zoom: Math.max(0.55, Math.min(1.1, 11 / span)), y: 0.3, pitch: o.pitch ?? Math.min(this.w.view.pitch, 0.5) }, 1.0); // there, close enough to see the blast, a little lower (o.pitch: a scene's own angle)
    }
    // where it falls, from the start to the hit: a red ring of the blast over every spot (it goes when that spot is hit)
    const rings = () => this.showStrike(strikes.filter((st) => st.left > 0).map((st) => ({ x: st.x, y: st.y, r: st.r, on: true })), []);
    rings();
    await this.wait(1.0);
    if (ads.length && !defends && o.noAmmo) { o.banner?.("🛡️ الدفاع الجوي بلا صواريخ اعتراضية!", "bad"); await this.wait(1.2); }
    if (o.detected) {
      o.banner?.(strikes.length > 1 ? `⚠️ تم رصد ${String(strikes.reduce((n, st) => n + st.weapons.length, 0)).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d])} أهداف جوية` : "⚠️ تم رصد هدف جوي", "warn");
      o.sfx?.radar?.(); o.sfx?.alarm();
      this.alertT = 6;
      for (const r of o.radars || []) {
        const p = tileCenter(r.x, r.y), sp = this.sprite("flash", "#ff3b30", THREE.AdditiveBlending);
        sp.position.set(p.x, 0.9, p.z);
        this.tween(2.4, (k) => { sp.scale.setScalar(0.4 + (k * 6 % 1) * 0.9); sp.material.opacity = 1 - (k * 6 % 1); if (k >= 1) { this.flyers.remove(sp); this.pool.push(sp); } });
      }
      await this.wait(1.0);
    }
    const dir = new THREE.Vector3(o.dir?.x ?? 1, 0, o.dir?.z ?? 0).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const total = strikes.reduce((n, st) => n + st.weapons.length, 0);
    let hits = 0, n = 0;
    const one = async (h, k, st) => {
      const SX = STATE_FX[h.w], missile = h.kind === "missile" || !!SX, dur = (missile ? 1.5 : 2.5) * (h.tried ? 1.25 : 1) * (SX?.dur || 1);
      const sdir = st.dir ? new THREE.Vector3(st.dir.x, 0, st.dir.z).normalize() : dir, sside = new THREE.Vector3(-sdir.z, 0, sdir.x);
      const lateral = ((k % 5) - 2) * 0.9;
      const from = st.c.clone().addScaledVector(sdir, SX?.fall ? 5 : missile ? 11 : 8).addScaledVector(sside, lateral).setY(SX?.low ? 1.1 : SX?.fall ? 14 : missile ? 7 : 3);
      const fly = missile ? this.missileModel(h.w) : this.mesh(h.w === "drone2" ? "wDrone2" : "wDrone");
      const rotor = !missile ? this.mesh(h.w === "drone2" ? "wRotor2" : "wRotor") : null;
      if (rotor) fly.add(rotor);
      fly.position.copy(from); fly.scale.setScalar(1); this.flyers.add(fly);
      live.add(fly);
      const top = st.top;
      // a missile comes in high and dives at the end; a drone flies low and steady, then drops on it
      const at = (kk) => {
        if (SX?.low) { // hugs the ground, pops up over the town, then dives on it
          const p = from.clone().lerp(top, kk);
          p.y = kk < 0.75 ? 1.1 + Math.sin(kk * 26) * 0.04 : kk < 0.88 ? fxLerp(1.1, top.y + 1.8, fxEase((kk - 0.75) / 0.13)) : fxLerp(top.y + 1.8, top.y, (kk - 0.88) / 0.12);
          return p;
        }
        if (missile) { const p = from.clone().lerp(top, kk); p.y = fxLerp(from.y, top.y, Math.pow(kk, 2.2)) + Math.sin(kk * Math.PI) * 1.2 * (1 - kk); return p; }
        const p = from.clone().lerp(top, kk); p.y = fxLerp(from.y, top.y + 0.6, kk) - (kk > 0.85 ? (kk - 0.85) / 0.15 * 0.6 : 0) + Math.sin(kk * 20) * 0.025; return p;
      };
      // the battery: the nearest one to this spot that fired least (so several batteries share the work)
      const ad = h.tried ? ads.slice().sort((p, q) => (p.used - q.used) * 3 + p.p.distanceTo(st.c) - q.p.distanceTo(st.c))[0] : null;
      if (ad) ad.used++;
      const meet = 0.78, fireAt = Math.min(meet - 0.18, 0.28 + (ad ? (ad.used - 1) * 0.05 : 0));
      let inter = null, gone = false;
      o.sfx?.whoosh(h.w);
      await this.tween(dur, (kk) => {
        if (gone) return;
        const phase = h.intercepted ? Math.min(meet, kk) : kk;
        const p = at(phase), next = at(Math.min(1, phase + 0.01));
        fly.position.copy(p);
        fly.scale.setScalar(Math.max(0.85, Math.min(1.5, 1.1 / Math.max(0.5, this.w.view.zoom))) * (HEAVY_FX.has(h.w) ? 1.45 : 1)); // a little bigger when seen from far, never huge (a destructive one: bigger)
        if (missile) fly.lookAt(next); else { fly.lookAt(new THREE.Vector3(next.x, p.y, next.z)); rotor.rotation.y += 0.9; }
        if (missile) {
          const aft = p.clone().sub(next).normalize(), sc = fly.scale.x;
          const half = padBody(h.w).L * 0.5;
          const back = p.clone().addScaledVector(aft, (half+0.02)*sc);
          this.exhaust(fly.userData, back, aft, sc, padSpec(h.w));
          const nose = SX ? SX.nose : "#ff2a1a";
          if (nose && (kk * dur * 3) % 1 < 0.15) this.emit("flash", p.clone().addScaledVector(aft, -0.25 * sc), { size: 0.22 * sc, life: 0.07, color: nose }); // the light at its nose (the ghost has none)
          if (h.w === "meteor") { this.emit("fire", back, { size: 0.7 * sc, life: 0.5, grow: 1.2, v: aft.clone().multiplyScalar(0.6) }); if (Math.random() < 0.6) this.emit("smoke", back.clone(), { size: 0.5 * sc, life: 2.2, color: "#3a2a22", alpha: 0.7 }); } // a burning trail
          if (h.w === "flood" && Math.random() < 0.5) this.emit("trail", back.clone().addScaledVector(aft, 0.2), { size: 0.45 * sc, life: 1.8, color: "#bfe9f2", alpha: 0.55 }); // a wide white wake
          if (SX?.low && Math.random() < 0.35) this.emit("dust", p.clone().setY(0.15), { size: 0.35, life: 0.9, color: "#cdb68c" }); // it kicks up the sand under it
          if (k === 0 && !SX?.faint) { this.light.position.copy(back); this.light.intensity = 3; this.lightT = 0.12; }
        } else {
          if (Math.random() < 0.3) this.emit("trail", p, { size: 0.12, alpha: 0.3 });
          if (Math.random() < 0.2) this.emit("flash", p.clone().add(new THREE.Vector3(0, 0.05, 0)), { size: 0.12, life: 0.08, color: kk * 10 % 2 < 1 ? "#ff4d3a" : "#5ad1ff" }); // its navigation lights
        }
        if (h.tried && ad) {
          const part = this.parts.get(idx(ad.x, ad.y));
          if (part?.turret) { const want = Math.atan2(p.x - ad.p.x, p.z - ad.p.z) - part.group.rotation.y; part.turret.rotation.y += (want - part.turret.rotation.y) * 0.15; part.turret.rotation.x = -Math.min(0.75, kk * 2.5); }
          if (kk >= fireAt && !inter) {
            const src = ad.p.clone().setY(0.45), aim = at(meet);
            const miss = !h.intercepted ? side.clone().multiplyScalar(0.9).add(new THREE.Vector3(0, 0.5, 0)) : new THREE.Vector3();
            inter = { m: this.mesh("wInterceptor"), src, aim: aim.add(miss), done: false, last: src.clone() };
            inter.m.scale.setScalar(1.2);
            inter.m.position.copy(src); this.flyers.add(inter.m); live.add(inter.m);
            this.emit("flash", src, { size: 1.1, life: 0.25 });
            for (let j = 0; j < 10; j++) this.emit("smoke", src.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.2, (Math.random() - 0.5) * 0.3)), { color: "#ece7dc", size: 0.45, v: new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.4, (Math.random() - 0.5) * 1.6) });
            this.light.position.copy(src); this.light.intensity = 3.5; this.lightT = 0.4;
            if (n++ % 2 === 0) o.banner?.(total > 1 ? "🚀 الدفاع الجوي يطلق الاعتراضات" : "🚀 الدفاع الجوي أطلق صاروخ اعتراضي", "warn");
            o.sfx?.intercept();
          }
          if (inter && !inter.done) {
            const q = Math.min(1, (kk - fireAt) / (meet - fireAt));
            const ip = inter.src.clone().lerp(inter.aim, fxEase(q)); ip.y += Math.sin(q * Math.PI) * 1.0;
            inter.m.lookAt(ip.clone().add(ip.clone().sub(inter.last)));
            inter.m.position.copy(ip); inter.m.scale.setScalar(Math.max(1.1, Math.min(1.6, 1.4 / Math.max(0.5, this.w.view.zoom))));
            const aft = inter.last.clone().sub(ip).normalize();
            const back = ip.clone().addScaledVector(aft, 0.18 * inter.m.scale.x);
            this.exhaust(inter, back, aft, 0.76, STATE_FX.hyper);
            inter.last.copy(ip);
            if (q >= 1) {
              inter.done = true; this.flyers.remove(inter.m); live.delete(inter.m);
              if (h.intercepted) {
                gone = true; this.flyers.remove(fly); live.delete(fly); st.left--; if (!st.left) rings();
                this.airBurst(p, missile ? 1.15 : 0.8);
                o.sfx?.airBurst(); o.banner?.("✅ تم اعتراض هدف", "ok");
              } else {
                this.emit("flash", ip, { size: 0.6 }); for (let j = 0; j < 8; j++) this.emit("spark", ip);
                o.banner?.("❌ فشل اعتراض: الهدف مكمّل", "bad");
              }
            }
          }
        }
      });
      if (gone) return;
      // A replay may reference a battery that no longer stands.
      // The recorded intercept still happened, so don't show a false impact.
      if (h.intercepted) {
        this.flyers.remove(fly); live.delete(fly); st.left--; if (!st.left) rings();
        this.airBurst(at(meet), missile ? 1.15 : 0.8);
        o.sfx?.airBurst(); o.banner?.("✅ تم اعتراض هدف", "ok");
        return;
      }
      this.flyers.remove(fly); live.delete(fly); st.left--; if (!st.left) rings();
      this.blast(st, missile, h);
      o.sfx?.boom(h.w);
      hits++;
      st.onHit?.(h.dmg, k);
    };
    let k = 0;
    const runs = [];
    for (const st of strikes) for (const h of st.weapons) { const kk = k++; runs.push(this.wait(kk * (strikes.length > 1 ? 0.9 : 0.6)).then(() => one(h, kk, st))); }
    await Promise.all(runs);
    if (this.fallen?.length) { const fallen = this.fallen; this.fallen = []; await Promise.all(fallen); } // the buildings it flattened finish coming down
    this.inScene = false;
    if (Math.abs(this.w.view.pitch - pitch0) > 0.01) this.camTo({ pitch: pitch0 }, 1.6); // back to the town's own angle while the smoke clears
    this.showStrike(null);
    await this.wait(hits ? 1.8 : 0.8);
    this.skipping = false;
  }

  /**
   * A building the blast flattens comes down where it stood (looks only: the server already decided it). Its model
   * stands in for it the moment the town is redrawn without it, shudders, then drops into its own dust, leaning, its
   * top breaking off in pieces of its own colour; the rubble the redraw left is already under it.
   */
  collapse(x, y, delay = 0) {
    const i = idx(x, y), w = this.w.where?.get(i), inst = w && this.w.instances?.get(w.k), geo = inst && model(inst.key, inst.ground);
    if (!geo || (this.falling || 0) >= (this.w.quality === "low" ? 3 : 10)) return;
    const g = new THREE.Group(), p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3();
    for (const set of SETS) if (geo[set] && set !== "lights" && set !== "glow") { const m = new THREE.Mesh(geo[set], this.w.mats[set]); m.castShadow = this.w.quality !== "low"; m.receiveShadow = true; g.add(m); }
    w.m.decompose(p0, q0, s0);
    g.position.copy(p0); g.quaternion.copy(q0); g.scale.copy(s0);
    this.flyers.add(g); this.falling = (this.falling || 0) + 1;
    const b = this.state?.tiles[i]?.b, look = b ? heapLook(b.id, b.lvl) : { top: 0.4, colors: [] };
    const H = Math.max(0.18, look.top) * s0.y, foot = 0.42 * Math.max(s0.x, s0.z);
    const tones = [...look.colors, "#8f877b", "#6f685e"].map((h) => new THREE.Color(h));
    const dust = (look.colors[0] ? new THREE.Color(look.colors[0]).lerp(new THREE.Color("#cdb894"), 0.55) : new THREE.Color("#cdb894")).getHex();
    const a = Math.random() * Math.PI * 2, axis = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), lean = (0.12 + Math.random() * 0.16) * (H > 0.6 ? 1.3 : 1), tilt = new THREE.Quaternion();
    const q = this.w.quality === "low" ? 0.5 : 1, FALL = 1.25 + Math.min(0.5, H * 0.35), total = delay + 0.24 + FALL;
    let started = false, last = 0, gone = false;
    const end = () => { if (gone) return; gone = true; this.flyers.remove(g); this.falling--; };
    (this.fallen ||= []).push(this.tween(total, (k) => {
      if (gone) return;
      const t = k * total - delay;
      if (k >= 1) { end(); return; }
      if (t < 0) return;
      if (!started) {
        started = true;
        if (this.w.where?.has(i)) { end(); return; } // the town was not redrawn without it (a replay elsewhere): it stays as it is
        // the first crack: a ring of dust bursting out of its foot
        for (let j = 0, n = Math.round(14 * q); j < n; j++) { const an = (j / n) * Math.PI * 2 + Math.random() * 0.3, sp = 0.5 + Math.random() * 0.5; this.emit("dust", p0.clone().add(new THREE.Vector3(Math.cos(an) * foot, 0.08, Math.sin(an) * foot)), { keep: true, color: dust, size: 0.38 + Math.random() * 0.2, life: 1.6, grow: 1.6, drag: 0.35, alpha: 0.8, v: new THREE.Vector3(Math.cos(an) * sp, 0.25, Math.sin(an) * sp) }); }
      }
      if (t < 0.24) { g.position.set(p0.x + Math.sin(t * 95) * 0.012, p0.y, p0.z + Math.cos(t * 83) * 0.012); return; } // it shudders
      const f = Math.min(1, (t - 0.24) / FALL), e = f * f * (1.6 - 0.6 * f); // it gives way slowly, then all at once
      g.position.set(p0.x, p0.y - H * 1.04 * e, p0.z);
      g.quaternion.copy(tilt.setFromAxisAngle(axis, lean * Math.min(1, f * 1.5))).multiply(q0);
      g.scale.set(s0.x * (1 + 0.07 * f), s0.y * (1 - 0.32 * e), s0.z * (1 + 0.07 * f));
      if (t - last < 0.07) return;
      last = t;
      // the dust it pushes out along the ground, the cloud boiling up its sides, pieces of its top falling
      const lip = Math.max(0.12, H * (1 - e) * 0.85);
      for (let j = 0; j < Math.round(3 * q); j++) { const an = Math.random() * Math.PI * 2, sp = 0.7 + Math.random() * 0.9; this.emit("dust", p0.clone().add(new THREE.Vector3(Math.cos(an) * foot, 0.1, Math.sin(an) * foot)), { keep: true, color: dust, size: 0.5 + Math.random() * 0.35 + H * 0.2, life: 3.2 + Math.random() * 1.4, grow: 2.4, drag: 0.3, alpha: 0.88, v: new THREE.Vector3(Math.cos(an) * sp, 0.18 + Math.random() * 0.2, Math.sin(an) * sp) }); }
      if (Math.random() < 0.8 * q) { const an = Math.random() * Math.PI * 2; this.emit("dust", p0.clone().add(new THREE.Vector3(Math.cos(an) * foot * 0.8, Math.min(lip, 0.15 + Math.random() * lip), Math.sin(an) * foot * 0.8)), { keep: true, color: dust, size: 0.42 + H * 0.25, life: 2.8, grow: 2, drag: 0.4, alpha: 0.75, v: new THREE.Vector3(Math.cos(an) * 0.3, 0.45 + Math.random() * 0.3, Math.sin(an) * 0.3) }); }
      for (let j = 0; j < 2 && this.chunks.length < 60 && f < 0.85; j++) {
        const an = Math.random() * Math.PI * 2, sp = 0.4 + Math.random() * 0.9;
        this.chunks.push({ p: p0.clone().add(new THREE.Vector3(Math.cos(an) * foot * 0.7, H * (1 - e) + 0.02, Math.sin(an) * foot * 0.7)), v: new THREE.Vector3(Math.cos(an) * sp, 0.4 + Math.random() * 0.8, Math.sin(an) * sp), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), w: (Math.random() - 0.5) * 10, s: 0.6 + Math.random() * 0.9, aspect: 0.7 + Math.random() * 1.1, char: tones[Math.floor(Math.random() * tones.length)], ember: null, life: 0 });
      }
      if (f > 0.55 && !g.userData.thud) { g.userData.thud = true; this.shake(0.06, 0.45); this.w.puff?.(p0, 10); } // the floors land
    }));
  }
  /** An interceptor meets its target in the air: a white puff, a ring of fragments, the wreck falling. */
  airBurst(p, big = 1) {
    this.explode(p, big, true); this.shake(0.05, 0.4);
    for (let i = 0; i < 24; i++) { const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.5) * Math.PI; this.emit("spark", p, { v: new THREE.Vector3(Math.cos(a) * Math.cos(b) * 3, Math.sin(b) * 3 + 0.5, Math.sin(a) * Math.cos(b) * 3), size: 0.07 }); }
    for (let i = 0; i < 6; i++) this.emit("smoke", p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3)), { color: "#d9d4cc", size: 0.5, life: 3, v: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.1, (Math.random() - 0.5) * 0.4) });
    for (let i = 0; i < 4; i++) this.emit("trail", p.clone(), { color: "#3e3a35", size: 0.1, life: 1.6, v: new THREE.Vector3((Math.random() - 0.5) * 0.8, -1.4, (Math.random() - 0.5) * 0.8) });
  }
  /**
   * A hit: the blast at the spot as wide as the weapon reaches (a ground ring that size), the flash and
   * fireball, and smaller bursts on the buildings around it that the blast reached.
   */
  blast(st, missile, h) {
    const heavy = HEAVY_FX.has(h?.w), r = Math.max(0.7, st.r || 0.7), big = (missile ? 0.9 + r * 0.35 : 0.7 + r * 0.3) * (heavy ? 1.7 : 1);
    // A second hit still needs room for its flash and fireball on small
    // devices. Reclaim the oldest dissipating clouds first during a salvo.
    if (this.parts3.length > this.maxParts * 0.72) {
      let excess = this.parts3.length - Math.floor(this.maxParts * 0.72);
      this.parts3.sort((a, b) => b.life - a.life);
      this.parts3 = this.parts3.filter((p) => {
        if (excess > 0 && !p.amb && !p.hot && p.life > 0.55) { excess--; return false; }
        return true;
      });
    }
    const c = st.c, q = this.w.quality === "low" ? 0.5 : 1, S = heavy ? 1.7 : missile ? 1.15 : 0.8;
    if (!this.reduced) this.onFlash?.(heavy ? 1 : missile ? Math.min(1, 0.45 + r * 0.25) : 0.35);
    // 1. the flash and the light on everything around
    this.emit("flash", c.clone().setY(0.5 * S), { size: (1.5 + r * 0.4) * S, life: 0.26 });
    this.light.position.copy(c).setY(1.1 * S); this.light.distance = 7 + r * 3; this.light.intensity = 6 * S; this.lightT = 1.1;
    // 2. the pressure wave: a dome of hot air swelling out of the ground and gone, and the bright ring under it
    {
      // Only the compressed rim catches light. A solid transparent hemisphere
      // would read like a force field and bleach the blocks behind it.
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.ShaderMaterial({
        uniforms: { gain: { value: 0 } }, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false,
        vertexShader: `
          varying float edge;
          void main(){
            float angle = abs(normalize(normalMatrix * normal).z);
            edge = pow(1. - angle, 3.);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          }`,
        fragmentShader: `
          varying float edge;
          uniform float gain;
          void main(){gl_FragColor = vec4(1.,.88,.66,edge * gain);}`
      }));
      dome.position.set(c.x, 0.02, c.z); this.flyers.add(dome);
      const R = (r * 1.35 + 0.7) * (heavy ? 1.3 : 1);
      this.tween(heavy ? 0.75 : 0.5, (k) => { const e = 1 - Math.pow(1 - k, 3), sc = 0.15 + R * e; dome.scale.set(sc, sc * 0.75, sc); dome.material.uniforms.gain.value = 0.7 * (1 - k) * (1 - k); if (k >= 1) { this.flyers.remove(dome); dome.geometry.dispose(); dome.material.dispose(); } });
      for (const [t0, size, col] of heavy ? [[0, 2.4, [1.8, 1.2, 0.8]], [-0.25, 3.6, [1.4, 1.2, 1]]] : [[0, 1.15, [1.8, 1.1, 0.7]]]) {
        const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: fxTexture("shock"), color: new THREE.Color(...col), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(c.x, 0.07, c.z); ring.renderOrder = 4; this.flyers.add(ring); this.rings.push({ m: ring, t: t0, size: (r * 2 + 1) * size / (heavy ? 1.7 : 1) });
      }
    }
    // 3. the fireball: hot puffs bursting out and up, swelling as they cool
    for (let i = 0; i < Math.round(18 * S * q); i++) {
      const a = Math.random() * Math.PI * 2, out = Math.random() * 1.2 * S;
      this.emit("fire", c.clone().add(new THREE.Vector3(Math.cos(a) * 0.15 * r, 0.2 + Math.random() * 0.3, Math.sin(a) * 0.15 * r)), { size: (0.45 + Math.random() * 0.45) * S, life: 0.8 + Math.random() * 0.7, grow: 2.2, drag: 0.15, v: new THREE.Vector3(Math.cos(a) * out, (1 + Math.random() * 1.6) * S, Math.sin(a) * out) });
    }
    // 4. the smoke born from that fire: orange at first (lit from inside), then black, climbing and spreading
    // (17 Dec 2026: a heavy one's black column hung low and wide for seconds and hid what it did to the town: it climbs
    // faster now and spreads up high, the low puffs thinner, so the buildings coming down are seen under it)
    const H = (heavy ? 2.6 : missile ? 1.5 : 0.9) + r * 0.35;
    for (let i = 0; i < Math.round(20 * S * q); i++) {
      const t = i / (20 * S * q);
      this.wait(0.08 + t * 0.9).then(() => this.emit("smoke", c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.35 + t * H * 0.6, (Math.random() - 0.5) * 0.5)), { keep: true, color: "#d9783a", to: i % 3 ? "#2a231e" : "#453b33", toK: 0.13, size: (0.45 + t * 0.7) * S, life: 4.6 + Math.random() * 2, alpha: 0.62 + t * 0.26, grow: 1.5 + t * 0.8, drag: 0.62, v: new THREE.Vector3((Math.random() - 0.5) * 0.4 + 0.12, (1.25 + t * 0.7) * S * 0.8, (Math.random() - 0.5) * 0.4) }));
    }
    // 5. a heavy one: a stem of fire and smoke and a cap rolling out on top (the mushroom)
    if (heavy || (missile && r > 1.2)) {
      for (let i = 0; i < Math.round(12 * q); i++) this.emit("fire", c.clone().setY(0.3 + i * 0.1), { size: (0.5 + Math.random() * 0.3) * S * 0.8, life: 1 + Math.random() * 0.5, grow: 1.4, v: new THREE.Vector3((Math.random() - 0.5) * 0.3, 1.8 + i * 0.12, (Math.random() - 0.5) * 0.3), drag: 0.35 });
      const n = Math.round(22 * q);
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.wait(0.45 + Math.random() * 0.2).then(() => this.emit("smoke", c.clone().add(new THREE.Vector3(Math.cos(a) * 0.4, H, Math.sin(a) * 0.4)), { keep: true, color: "#d97a3a", to: i % 2 ? "#2a241f" : "#4a4038", toK: 0.15, size: 0.9 * S, life: 6, alpha: 0.82, grow: 2, drag: 0.45, v: new THREE.Vector3(Math.cos(a) * 1.3 * S, 0.35 + Math.random() * 0.3, Math.sin(a) * 1.3 * S) })); }
    }
    // 6. the dust wave rushing out along the ground and hanging there
    const nd = Math.round((heavy ? 44 : 28) * q);
    for (let i = 0; i < nd; i++) { const a = (i / nd) * Math.PI * 2 + Math.random() * 0.2, sp = (2.4 + r * 1.2) * (heavy ? 1.4 : 1) * (0.8 + Math.random() * 0.4); this.emit("dust", c.clone().setY(0.14), { size: (0.45 + Math.random() * 0.3) * S, life: 2.6 + Math.random() * 1.4, alpha: 0.85, grow: 2.6, drag: 0.22, color: i % 2 ? "#c9b48c" : "#b59d74", v: new THREE.Vector3(Math.cos(a) * sp, 0.2, Math.sin(a) * sp) }); }
    // 7. burning pieces thrown high, falling back with smoke behind them
    for (let i = 0; i < Math.round(16 * S * q); i++) { const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 3; this.emit("spark", c.clone().setY(0.4), { color: i % 2 ? "#ffb347" : "#ff6a2a", size: 0.13, life: 1.4, gravity: -6, v: new THREE.Vector3(Math.cos(a) * sp, 3 + Math.random() * 4, Math.sin(a) * sp) }); }
    if (h?.w === "flood") for (let i = 0; i < 48; i++) { const an = (i / 48) * Math.PI * 2; this.emit("dust", st.c.clone().setY(0.15), { size: 1.1, life: 2.6, color: i % 2 ? "#cfe3e6" : "#bfa983", v: new THREE.Vector3(Math.cos(an) * (3.6 + r), 0.5, Math.sin(an) * (3.6 + r)) }); } // «الطوفان»: a wave of dust and spray rolling out
    if (h?.w === "meteor") { this.emit("flash", st.c.clone().setY(1), { size: 4, life: 0.3, color: "#fff1c8" }); for (let i = 0; i < 40; i++) this.emit("spark", st.c.clone().setY(0.5), { color: i % 2 ? "#ffb347" : "#ff5a1a", size: 0.12, v: new THREE.Vector3((Math.random() - 0.5) * 8, 3 + Math.random() * 4, (Math.random() - 0.5) * 8) }); } // «النيزك»: a blinding flash and burning stones
    if (h?.w === "thunder") for (let i = 0; i < 36; i++) { const an = (i / 36) * Math.PI * 2; this.emit("fire", st.c.clone().setY(0.2), { size: 0.7, life: 1.2, grow: 1.4, v: new THREE.Vector3(Math.cos(an) * (2.6 + r), 0.25, Math.sin(an) * (2.6 + r)) }); } // «الرعد»: a ring of fire rolling out
    if (h?.w === "hyper") { this.emit("flash", st.c.clone().setY(0.6), { size: 4, life: 0.25, color: "#cfefff" }); for (let i = 0; i < 20; i++) this.emit("spark", st.c.clone().setY(0.4), { color: "#9fe0ff", v: new THREE.Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 3, (Math.random() - 0.5) * 6) }); } // «البرق»: a blue-white flash and sparks
    this.explode(st.top.clone().setY(0.35), big, false, true);
    // what it flattens stands a moment in the fire, then comes down (once the fireball has climbed off it, so it is seen)
    for (const a of st.area || []) if (a.flat) this.collapse(a.x, a.y, 0.8 + Math.hypot(a.x - st.x, a.y - st.y) * 0.12 + Math.random() * 0.2);
    for (const a of st.area || []) {
      if (a.x === st.x && a.y === st.y) continue;
      const p = tileCenter(a.x, a.y).setY(0.3), delay = 0.08 + Math.hypot(a.x - st.x, a.y - st.y) * 0.09;
      this.wait(delay).then(() => { this.explode(p, 0.35 + Math.min(0.5, (a.dmg || 10) / 80), false); for (let j = 0; j < 4; j++) this.emit("dust", p.clone().setY(0.05), { size: 0.4, v: new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.2, (Math.random() - 0.5) * 1.4) }); });
    }
    this.w.puff?.(st.c, 14 + Math.round(r * 6));
    this.shake(heavy ? 0.19 : missile ? 0.12 + r * 0.04 : 0.08, heavy ? 1.1 : 0.7);
  }

  // ---------- every frame ----------
  step(dt) {
    const now = this.now();
    // tweens
    if (this.tasks.length) {
      const done = [];
      for (const t of this.tasks) { t.t += dt * (this.speed || 1); const k = Math.min(1, t.t / t.dur); t.fn(k); if (k >= 1) done.push(t); }
      if (done.length) { this.tasks = this.tasks.filter((t) => !done.includes(t)); for (const t of done) t.res(); }
    }
    // moving parts
    this.alertT = Math.max(0, this.alertT - dt);
    for (const p of this.parts.values()) {
      const works = p.wd < 85, slow = 1 - Math.min(0.8, p.wd / 100);
      if (p.dish && works) p.dish.rotation.y += dt * (this.alertT > 0 ? 4.5 : 0.9) * slow;
      if (p.turret && works && !this.tasks.length) p.turret.rotation.y += Math.sin(this.w.clock * 0.4 + p.x) * dt * 0.25;
      if (p.drones) for (const d of p.drones) d.rotor.rotation.y += dt * (works ? 1.2 : 0);
      if (p.rotors && works) for (const w of p.rotors) w.r.rotation.z -= dt * w.speed * slow;
    }
    // damage: smoke rising, fire flickering on the worst ones. This smoke is the town's weather, not an event:
    // it never makes the game draw faster (amb), and it is thinned when many buildings burn (heat and battery)
    let amb = 0; for (const q of this.parts3) if (q.amb) amb++;
    const ambMax = this.w.quality === "low" ? 24 : this.w.quality === "high" ? 90 : 60;
    for (const b of this.burning) {
      b.t -= dt;
      if (b.t > 0) continue;
      b.t = Math.max(0.18, 0.7 - b.wd * 0.005) * (this.w.quality === "low" ? 2 : 1) * (this.burning.length > 8 ? this.burning.length / 8 : 1);
      if (amb >= ambMax) continue;
      amb += b.wd >= 45 ? 2 : 1;
      this.emit("smoke", b.p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (b.top ?? 0.45) + 0.05, (Math.random() - 0.5) * 0.4)), { amb: true, size: 0.3 + b.wd * 0.004, life: 2.2 + b.wd * 0.01, color: b.wd >= 60 ? "#2f2b27" : "#6b665f", alpha: 0.35 + b.wd * 0.004, v: new THREE.Vector3(0.12, 0.35 + Math.random() * 0.2, 0.05) });
      if (b.wd >= 45) this.emit("fire", b.p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.35, (b.top ?? 0.35) + Math.random() * 0.08, (Math.random() - 0.5) * 0.35)), { amb: true, size: 0.22 + Math.random() * 0.12, life: 0.45, v: new THREE.Vector3(0, 0.6, 0) });
    }
    // marks: target rings turn, signs bob. A repair sign keeps to about 38 px on the screen however close the camera
    // comes (it used to grow with the zoom: in a launch scene 45 of them covered «حاره ابو النار» and the phone gave up)
    const cam = this.w.camera, upp = (cam.top - cam.bottom) / (cam.zoom || 1) / (this.w.h || 800);
    for (const m of this.marks.children) {
      if (m.userData.spin) m.rotation.z += dt * m.userData.spin;
      if (m.userData.signs) { // repair signs step aside while a scene plays; they bob together
        m.visible = !this.inScene;
        if (m.visible) {
          m.material.size = Math.min(38, 0.45 / upp) * (this.w.renderer?.getPixelRatio?.() || 1);
          const a = m.geometry.attributes.position, t = this.w.clock * 3;
          m.userData.signs.forEach((s, i) => a.setY(i, 1.1 + Math.sin(s.bob + t) * 0.08)); a.needsUpdate = true;
        }
      }
      if (m.isSprite && m.userData.bob !== undefined) { m.userData.bob += dt * 3; m.position.y = (m.userData.high ?? (m.userData.target ? 1.25 : 1.1)) + Math.sin(m.userData.bob) * 0.08; }
      if (m.userData.pulse) m.material.opacity = m.userData.pulse * (0.65 + 0.35 * Math.sin(this.w.clock * 5 + m.position.x));
    }
    // the blast light fades; rings spread; debris falls and bounces
    if (this.lightT > 0) { this.lightT -= dt; if (this.lightT <= 0) this.light.intensity = 0; else this.light.intensity *= Math.pow(0.02, dt); }
    if (this.rings.length) this.rings = this.rings.filter((r) => {
      r.t += dt;
      r.m.visible = r.t >= 0;
      if (!r.m.visible) return true;
      const k = r.t / 0.55;
      if (k >= 1) { this.flyers.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); return false; }
      const sc = 0.3 + r.size * Math.pow(k, 0.6);
      r.m.scale.set(sc, sc, 1); r.m.material.opacity = (1 - k)**2;
      return true;
    });
    if (this.chunks.length) {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
      this.chunks = this.chunks.filter((c) => (c.life += dt) < 3.5);
      this.chunks.forEach((c, i) => {
        c.v.y -= 9 * dt; c.p.addScaledVector(c.v, dt);
        if (c.p.y < 0.03) { c.p.y = 0.03; c.v.y *= -0.3; c.v.x *= 0.6; c.v.z *= 0.6; c.w *= 0.6; }
        c.r.x += c.w * dt; c.r.y += c.w * 0.7 * dt;
        const fade = c.life > 2.8 ? 1 - (c.life - 2.8) / 0.7 : 1;
        const s = c.s * fade;
        this.debris.setMatrixAt(i, m4.compose(c.p, q.setFromEuler(c.r), sc.set(s*c.aspect, s/c.aspect, s)));
        this.debris.setColorAt(i, c.char);
        if (c.ember && c.life < 0.95 && c.p.distanceToSquared(c.ember) > 0.04) {
          const axis = c.p.clone().sub(c.ember);
          this.emit("trail", c.ember.lerp(c.p, 0.5), {
            axis: axis.multiplyScalar(1.35), size: 0.095, color: "#ffa771", to: "#41372e",
            toK: 0.26, life: 0.85, alpha: 0.8, grow: 1.5, v: new THREE.Vector3(0.08, 0.09, 0.02)
          });
          c.ember.copy(c.p);
        }
      });
      this.debris.count = this.chunks.length; this.debris.instanceMatrix.needsUpdate = true;
      if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
    } else if (this.debris.count) this.debris.count = 0;
    // Particle cooling, rolling smoke and drifting exhaust. The initial
    // sample is always visible, even on a device slower than a flash's life.
    if (this.parts3.length) {
      let count = 0, active = 0;
      const damping = Math.pow(0.6, dt);
      for (const q of this.parts3) {
        const fresh = q.life < 0;
        q.life = fresh ? 0 : q.life + dt;
        const k = q.life / q.max;
        if (k >= 1 || (!fresh && q.jet)) continue;
        if (!fresh) {
          q.v.y += q.gravity * dt;
          q.p.addScaledVector(q.v, dt);
          if (q.drag != null) q.v.multiplyScalar(Math.pow(q.drag, dt));
          else if (q.kind === "smoke" || q.kind === "trail") q.v.multiplyScalar(damping);
        }
        if (q.kind === "spark" && q.p.y < 0) continue;
        if (q.c1) q.color.copy(q.c0).lerp(q.c1, Math.min(1, k / q.toK));
        q.scale = Math.max(0.01, q.size * (1 + q.grow * k));
        const rise = q.hot || q.axis ? 1 : Math.min(1, q.life / 0.16);
        q.opacity = q.alpha * rise * (1 - k * k);
        q.angle += q.spin * dt;
        if (q.kind === "flash") q.opacity *= 1 - k;
        if (q.kind === "fire") {
          // A white-yellow filament becomes a copper edge, then a dark ember.
          q.color.setRGB(3.25 * (1-k)**1.4 + 0.2, 1.45*(1-k)**4 + 0.055, 0.42*(1-k)**7);
          q.opacity *= 0.84 - k * 0.42;
        }
        if (!q.amb) active++;
        this.parts3[count++] = q;
      }
      this.parts3.length = count;
      this.activeParts = active;
      this.batch.draw(this.parts3, cam);
    } else this.activeParts = 0;
    // the camera shakes after a blast
    if (this.shakeT) {
      const s = this.shakeT; s.t += dt;
      const a = s.amount * Math.max(0, 1 - s.t / s.dur);
      this.w.shakeOff = { x: Math.sin(s.t * 49) * a * 0.45, z: Math.sin(s.t * 36) * a * 0.5 };
      if (s.t >= s.dur) { this.shakeT = null; this.w.shakeOff = null; }
      this.w.updateCamera();
    }
    // repairs finish on their own (the server holds the times)
    if (this.repairs.size && this.state) for (const [k, r] of this.repairs) if (now >= r.end) { this.repairs.delete(k); this.onRepairDone?.(k); }
  }

  /** Drop the scene's flyers and particles (leaving a scene early). */
  clear() {
    this.speed = 1; this.inScene = false;
    this.launchGeneration = (this.launchGeneration || 0) + 1;
    this.skip(); this.skipping = false;
    this.parts3.length = 0;
    this.activeParts = 0;
    if (this.batch) this.batch.mesh.visible = false;
    this.light.intensity = this.lightT = this.debris.count = 0;
    this.chunks.length = 0; this.fallen = [];
    for (const { m } of this.rings) {
      this.flyers.remove(m); m.geometry.dispose(); m.material.dispose();
    }
    this.rings.length = 0;
    for (const m of [...this.flyers.children]) if (!m.isSprite) this.flyers.remove(m);
    this.w.shakeOff = null; this.shakeT = null;
    this.w.view.y = 0; this.w.updateCamera();
  }
}
