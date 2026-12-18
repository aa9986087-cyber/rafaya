// The teaser's compositor: renderAt(t) draws the frame at time t (seconds), deterministic, for a frame-by-frame capture.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { makeEnv, buildCup, buildFloor, buildRays, stepRays, buildDust, buildFireworks, stepFireworks, rnd } from "./cup.js";
import { el, words, shield, ALLI, laurel, trophyIcon, AR } from "./ov.js";
import { buildCupImage, shineAt } from "./cupimg.js";

const W = 1080, H = 1920, FPS = 30;
const BEAT = 60 / 152, BAR = BEAT * 4;
const SH = 4 * BAR;                 // the war montage is four bars longer than in the first cut (jets, a warship, a submarine)
const SH2 = 2 * BAR;                // the end card is two bars shorter: «قريبًا» right after «جهّز تحالفك» (the owner, after v3)
const T = { P1: 4.5, GAP: 15.5 + SH, HIT: 17.13 + SH };
T.TITLE = T.HIT + 4 * BAR; T.F1 = T.HIT + 8 * BAR; T.F2 = T.F1 + 2 * BAR; T.F3 = T.F2 + 2 * BAR; T.F4 = T.F3 + 2 * BAR;
T.CL = T.F4 + 2 * BAR; T.FIN = T.CL + 2 * BAR; T.CH = T.FIN + 2 * BAR; T.END = T.CH + 4 * BAR; T.LAST = T.END + 2 * BAR; T.TOTAL = 2389 / 30; T.QR0 = 63.7 + SH - SH2; T.QR1 = 65.0 + SH - SH2; T.QR2 = 75.0 + SH - SH2;
window.T = T;
// the war montage, cut on the bars: [from V, shot, first frame, speed, look, cut flash]
const MB = (b) => T.P1 + b * BAR;
const MONT = (window.MONT = [
  [MB(0), "runway", 0, 1, "day", 0], [MB(0.75), "climb", 0, 1, "day", 0],
  [MB(2), "f15", 14, 1, "day", 0.35],
  [MB(4), "toma-launch", 6, 1, "sea", 0.35], [MB(5), "toma", 83, 1, "day", 0.25],
  [MB(6), "kasir-launch", 62, 1, "sea", 0.35], [MB(7.25), "kasir", 104, 1, "night", 0.3],
  [MB(8), "salvo_a", 110, 1, "night", 0.4]]);
const LOOK = { day: { night: 0.0, sat: 1.0, con: 1.1, warm: 0.55, hot: 0.25 }, sea: { night: 0.0, sat: 0.96, con: 1.08, warm: 0.45, hot: 0.12 },
  night: { night: 0.5, sat: 1.0, con: 1.14, warm: 0.85, hot: 0.55 } };
const DAYSHOT = new Set(["runway", "climb", "f15", "b2", "toma", "toma-launch", "kasir-launch", "city_push_day", "city_b_day", "launch_day", "salvo_b_day"]);
const QCAM = (window.QCAM = { dist: 31.5, lookY: -3.05 });          // the camera on the QR card: the cup small at the top
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const E = { out: (k) => 1 - Math.pow(1 - k, 3), in: (k) => k * k * k, io: (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2), back: (k) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); }, expo: (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k)), sine: (k) => 0.5 - 0.5 * Math.cos(Math.PI * k) };
const L = (a, b, k) => a + (b - a) * k;
const win = (t, a, b, fi = 0.3, fo = 0.3) => Math.min(seg(t, a, a + fi), 1 - seg(t, b - fo, b));
const pulse = (t, at, w) => Math.exp(-Math.pow((t - at) / w, 2));
const decay = (t, at, d) => (t < at ? 0 : Math.exp(-(t - at) / d));

// ---------- footage ----------
let COUNT = { city_push: 170, city_b: 130, sunset: 130, wide_night: 130, launch: 330, salvo_a: 300, salvo_b: 300 };
try { COUNT = { ...COUNT, ...(await (await fetch("/scratch/teaser/game/manifest.json", { cache: "no-store" })).json()) }; } catch {}
const CLIP = (window.CLIP = { salvoA: 80, salvoB: 100, ...(window.CLIP_OVERRIDE || {}) });
try { Object.assign(CLIP, await (await fetch("/scratch/teaser/comp/clips.json", { cache: "no-store" })).json()); } catch {}
const texCache = new Map();
async function foot(shot, i) {
  i = Math.max(0, Math.min((COUNT[shot] || 1) - 1, Math.floor(i)));
  const key = shot + ":" + i; if (texCache.has(key)) return texCache.get(key);
  const img = new Image(); img.src = `/scratch/teaser/game/${shot}/f${String(i).padStart(4, "0")}.jpg`;
  try { await img.decode(); } catch { return null; }
  const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  texCache.set(key, tex);
  while (texCache.size > 10) { const k0 = texCache.keys().next().value; texCache.get(k0).dispose(); texCache.delete(k0); }
  return tex;
}
const furl = (shot, i) => `/scratch/teaser/game/${shot}/f${String(Math.max(0, Math.min((COUNT[shot] || 1) - 1, Math.floor(i)))).padStart(4, "0")}.jpg`;

// ---------- renderer ----------
const canvas = document.getElementById("gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, alpha: false });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
renderer.outputColorSpace = THREE.SRGBColorSpace;

// background: footage (graded, split, blurred) or the studio's navy
const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
const bgU = { mapA: { value: black }, mapB: { value: black }, split: { value: 1 }, mixB: { value: 0 }, blurA: { value: 0 }, blurB: { value: 0 }, zoomA: { value: 1 }, zoomB: { value: 1 }, offA: { value: new THREE.Vector2() }, offB: { value: new THREE.Vector2() },
  expo: { value: 1 }, sat: { value: 1 }, con: { value: 1 }, warm: { value: 0.5 }, night: { value: 0.5 }, studio: { value: 0 }, glowC: { value: new THREE.Vector2(0.5, 0.62) }, glowK: { value: 1 }, lineK: { value: 0 }, hot: { value: 0 } };
const bgMat = new THREE.ShaderMaterial({ uniforms: bgU, depthTest: false, depthWrite: false,
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `
  uniform sampler2D mapA, mapB; uniform float split, mixB, blurA, blurB, zoomA, zoomB, expo, sat, con, warm, night, studio, glowK, lineK, hot; uniform vec2 offA, offB, glowC;
  varying vec2 vUv;
  vec3 toS(vec3 c){ return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
  vec3 toL(vec3 c){ return pow(max(c, 0.0), vec3(2.2)); }
  vec3 sA(vec2 uv){ uv = (uv - 0.5) / zoomA + 0.5 + offA; return toS(texture2D(mapA, uv, blurA).rgb); }
  vec3 sB(vec2 uv){ uv = (uv - 0.5) / zoomB + 0.5 + offB; return toS(texture2D(mapB, uv, blurB).rgb); }
  vec3 grade(vec3 c){
    c *= expo; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec3 deep = vec3(0.05, 0.09, 0.2) * (0.6 + l);
    c = mix(c, deep + c * vec3(0.55, 0.7, 1.0) * 0.6, night * (1.0 - smoothstep(0.12, 0.62, l)));
    l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, sat);
    c = mix(c, c * vec3(1.14, 0.97, 0.76), warm * smoothstep(0.38, 0.95, l));
    c = (c - 0.42) * con + 0.42;
    c += max(c - 0.78, 0.0) * hot * vec3(1.4, 1.1, 0.7);
    return max(c, 0.0);
  }
  void main(){
    vec2 uv = vUv; vec3 c;
    if (split < 0.999) { c = uv.y > split ? sA(vec2(uv.x, 0.5 + (uv.y - (1.0 + split) * 0.5))) : sB(vec2(uv.x, 0.5 + (uv.y - split * 0.5))); }
    else { c = sA(uv); if (mixB > 0.0) c = mix(c, sB(uv), mixB); }
    c = grade(c);
    vec2 d = (uv - glowC) * vec2(1.0, 1.778);
    vec3 navy = mix(vec3(0.004, 0.007, 0.02), vec3(0.045, 0.08, 0.17), glowK * exp(-dot(d, d) * 1.6));
    navy += vec3(0.05, 0.035, 0.012) * glowK * exp(-dot(d, d) * 7.0);
    c = mix(c, navy, studio);
    if (split < 0.999) { float e = exp(-pow((uv.y - split) * 1920.0 / 2.6, 2.0)); float h = exp(-pow((uv.y - split) * 1920.0 / 22.0, 2.0)); c = mix(c, vec3(1.0, 0.86, 0.5) * 1.6, e * lineK); c += vec3(0.9, 0.6, 0.2) * h * 0.35 * lineK; }
    gl_FragColor = vec4(toL(c), 1.0);
  }` });
const bgScene = new THREE.Scene(), bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat); quad.frustumCulled = false; bgScene.add(quad);

// the 3D stage
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(28, W / H, 0.1, 200);
scene.environment = makeEnv(renderer);
const cup = await buildCupImage("/scratch/teaser/cupimg/cup_hi.png", renderer); scene.add(cup);
const CU = cup.userData.U;
const floor = buildFloor(); floor.renderOrder = -1; floor.scale.set(0.82, 0.82, 1); scene.add(floor);
const rays = buildRays(11); rays.position.set(0, 9.5, -6); scene.add(rays);
const dust = buildDust(900, [10, 9, 9]); scene.add(dust);
const fw = buildFireworks(); scene.add(fw);
const key = new THREE.SpotLight(0xffe0b0, 160, 0, 0.42, 0.7, 2); key.position.set(-3.2, 7.5, 6.5); key.target.position.set(0, 1.8, 0); scene.add(key, key.target);
const rimL = new THREE.PointLight(0x6fa2ff, 40, 0, 2); rimL.position.set(-3.6, 3.4, -3.2); scene.add(rimL);
const rimR = new THREE.PointLight(0xffb85a, 40, 0, 2); rimR.position.set(3.7, 3.6, -2.6); scene.add(rimR);
const sweep = new THREE.PointLight(0xfff2d8, 0, 0, 2); scene.add(sweep);
const camOrbit = (az, elv, dist, lookY, fov = 28, lookX = 0) => { cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(lookX + Math.sin(az) * Math.cos(elv) * dist, lookY + Math.sin(elv) * dist, Math.cos(az) * Math.cos(elv) * dist); cam.lookAt(lookX, lookY, 0); };

// passes
const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(1); composer.setSize(W, H);
const bgPass = new RenderPass(bgScene, bgCam);
const stagePass = new RenderPass(scene, cam); stagePass.clear = false;
const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.6, 0.55, 0.85);
const film = new ShaderPass({ uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.045 }, vign: { value: 0.55 }, chroma: { value: 0 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, grain, vign, chroma; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){ vec2 d = vUv - 0.5; vec3 c;
      if (chroma > 0.0) { vec2 o = d * chroma; c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b); } else c = texture2D(tDiffuse, vUv).rgb;
      float v = smoothstep(0.95, 0.25, length(d * vec2(1.0, 0.78))); c *= mix(1.0, v, vign);
      c += (h(vUv * vec2(1080.0, 1920.0) + fract(time * 13.37) * 91.0) - 0.5) * grain;
      gl_FragColor = vec4(c, 1.0); }` });
composer.addPass(bgPass); composer.addPass(stagePass); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(film);

// ---------- overlay ----------
const ov = {};
ov.cap1 = el(`<div class="cap glow" style="top:1420px"><div>${words("في الجوف…").replace(/class="w"/g, 'class="w gold"')}</div><div>${words("كانت الحربُ بين مدينتين").replace(/class="w"/g, 'class="w gold"')}</div></div>`);
ov.cap2 = el(`<div class="cap glow" style="top:1470px"><div>${words("واليوم… تبدأ حربُ التحالفات").replace(/class="w"/g, 'class="w gold"')}</div></div>`);
ov.cap3 = el(`<div class="cap glow" style="top:790px"><div class="kicker" style="font-size:44px;margin-bottom:6px"><span class="kick-line"></span>لأوّل مرّة<span class="kick-line"></span></div><div style="font-size:92px">${words("في تاريخ الرافعية").replace(/class="w"/g, 'class="w gold"')}</div></div>`);
ov.logo = el(`<div id="logo"><span class="t0">الرافعية تقدّم</span><span class="t1 glow" style="position:relative"><span class="gold">دوري أبطال الجوف</span><span class="shn" style="position:absolute;inset:0;background:linear-gradient(105deg,transparent 42%,rgba(255,255,255,.95) 50%,transparent 58%);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent">دوري أبطال الجوف</span></span><span class="rule"></span><span class="t2">الموسم الأول</span></div>`);
ov.ready = el(`<div class="title glow" style="top:1600px"><div class="mid gold" style="font-size:76px">جهّز تحالفك</div></div>`);
const QRSVG = await (await fetch("/scratch/teaser/comp/qr.svg", { cache: "no-store" })).text();
ov.Q = el(`<div class="card">
  <div class="title" style="top:565px"><div class="kicker"><span class="kick-line"></span>ادخل اللعبة الآن<span class="kick-line"></span></div></div>
  <div class="title glow" style="top:606px"><div class="big gold" style="font-size:108px">امسح الكود</div></div>
  <div class="qrf"><div class="qsh"></div><div class="qin">${QRSVG}</div></div>
  <div class="title" style="top:1430px"><div class="qurl">rafaya.vamosx.workers.dev</div></div>
  <div class="title glow qft" style="top:1498px"><div class="mid gold" style="font-size:48px">دوري أبطال الجوف · قريبًا</div></div>
  <div class="title qdev" style="top:1590px"><div class="qd"><span class="qdk">المطوّر</span><span class="qdn gold">إبراهيم</span><span class="qdv gold">Vamos</span></div></div>
</div>`);
ov.soon = el(`<div class="title glow" style="top:1720px"><div class="big gold" style="font-size:104px;font-family:Aref">قريبًا</div></div>`);
// card A: two towns, one alliance
const cityA = furl("city_push_day", 150), cityB = furl("city_b_day", 70);
ov.A = el(`<div class="card"><div class="title" style="top:300px"><div class="kicker"><span class="kick-line"></span>نظام التحالفات<span class="kick-line"></span></div></div>
  <div class="title glow" style="top:370px"><div class="big">${words("تحالفٌ من مدينتين").replace(/class="w"/g, 'class="w gold"')}</div></div>
  <div class="medal mA" style="top:760px;left:95px;background-image:url(${cityA})"></div><div class="medal mB" style="top:760px;left:625px;background-image:url(${cityB})"></div>
  <div class="medal-l lA" style="top:1150px;left:95px">مدينتك</div><div class="medal-l lB" style="top:1150px;left:625px">مدينة حليفك</div>
  <div class="link" style="position:absolute;left:390px;top:766px;width:300px;height:348px">${shield("falcon", 300)}</div>
  <div class="title glow sub" style="top:1260px"><div class="mid" style="color:#f3e6c6">${words("أنت وحليفك… جبهة واحدة")}</div></div></div>`);
// card B: one war meter for the two
ov.B = el(`<div class="card"><div class="title" style="top:300px"><div class="kicker"><span class="kick-line"></span>مؤشر الخسارة المشترك<span class="kick-line"></span></div></div>
  <div class="title glow" style="top:370px"><div class="big">${words("مؤشر حربٍ واحد").replace(/class="w"/g, 'class="w gold"')}</div></div>
  <div class="bar-l" style="top:760px"><span class="gold" style="font-family:Messiri;font-weight:700;font-size:52px">صقور الجوف</span><span class="pA" style="color:#ffe3a0">٠٪</span></div>
  <div class="bar" style="top:840px"><i class="fA" style="background:linear-gradient(270deg,#ffe9a8,#e0a23c 60%,#9a6417)"></i></div>
  <div class="bar-l" style="top:1010px"><span class="gold" style="font-family:Messiri;font-weight:700;font-size:52px">ملوك الشمال</span><span class="pB" style="color:#ffb3a0">٠٪</span></div>
  <div class="bar" style="top:1090px"><i class="fB" style="background:linear-gradient(270deg,#ffd0a0,#e2582f 55%,#8e1d12)"></i></div>
  <div class="title sub" style="top:1260px"><div class="small">ضرر أي مدينة يرفع مؤشر التحالف كله</div><div class="small" style="margin-top:14px;color:#ff9c86">يخرج التحالف إذا وصل ١٠٠٪</div></div></div>`);
// card C: the live draw
const reel = (side) => { const order = side ? [1, 4, 7, 2, 5, 0, 3, 6, 1, 4, 7, 2, 5, 0, 3, 6, 2, 5, 1] : [0, 3, 6, 1, 4, 7, 2, 5, 0, 3, 6, 1, 4, 7, 2, 5, 3, 6, 0];
  return `<div class="reel r${side}" style="top:720px;${side ? "left:80px" : "left:640px"}"><div class="strip">${order.map((i) => `<div class="item">${shield(ALLI[i][0], 250)}<b>${ALLI[i][1]}</b></div>`).join("")}</div></div>`; };
ov.C = el(`<div class="card"><div class="title" style="top:300px"><div class="kicker"><span class="kick-line"></span>قرعة البطولة<span class="kick-line"></span></div></div>
  <div class="title glow" style="top:370px"><div class="big">${words("قرعة على الهواء").replace(/class="w"/g, 'class="w gold"')}</div></div>
  ${reel(0)}${reel(1)}<div class="vs title glow" style="top:930px"><div class="mid gold" style="font-size:80px">ضد</div></div>
  <div class="title sub" style="top:1330px"><div class="small">المطوّر يسحب القرعة مباشرة أمام الجميع</div></div></div>`);
// card D: the whole of al-Jouf watching
ov.D = el(`<div class="card"><div style="position:absolute;left:0;right:0;top:1150px;height:770px;background:linear-gradient(180deg,rgba(3,6,14,0),rgba(3,6,14,.7) 50%,rgba(3,6,14,.82))"></div><div class="score"><span class="gold" style="font-family:Messiri;font-weight:700;font-size:44px">صقور الجوف</span><span class="sA" style="color:#ffe3a0">٤١٪</span><span style="font-family:AlmaraiB;font-size:30px;color:#e6c375">ربع النهائي</span><span class="sB" style="color:#ffb3a0">٦٣٪</span><span class="gold" style="font-family:Messiri;font-weight:700;font-size:44px">ملوك الشمال</span></div>
  <div class="live" style="top:120px;right:60px"><div class="dot"></div><span>مباشر</span></div>
  <div class="live views" style="top:120px;left:60px;font-size:36px;color:#f1e5c8"><svg width="44" height="30" viewBox="0 0 44 30"><path d="M2 15 C10 3 34 3 42 15 C34 27 10 27 2 15 Z" fill="none" stroke="#f1d38a" stroke-width="3"/><circle cx="22" cy="15" r="6" fill="#f1d38a"/></svg><span class="vn">٠</span></div>
  <div class="title glow" style="top:1500px"><div class="big" style="font-size:104px">${words("الجوف كلها تشاهد").replace(/class="w"/g, 'class="w gold"')}</div></div></div>`);
// the bracket: sixteen to one
const bracketSVG = (() => { const ys = [...Array(8)].map((_, i) => 60 + i * 118); let s = "", nodes = "";
  const side = (m) => { const X = (x) => (m ? 1080 - x : x);
    for (let i = 0; i < 8; i++) { s += `<rect class="slot" x="${m ? 1080 - 196 : 36}" y="${ys[i] - 30}" width="160" height="60" rx="30" fill="rgba(10,18,40,.85)" stroke="#d9a640" stroke-opacity=".7" stroke-width="2"/>`;
      s += `<path class="ln r1" pathLength="1" d="M${X(196)} ${ys[i]} H${X(262)} V${(ys[i - (i % 2)] + ys[i - (i % 2) + 1]) / 2}" />`; }
    const m1 = [0, 1, 2, 3].map((j) => (ys[2 * j] + ys[2 * j + 1]) / 2);
    for (let j = 0; j < 4; j++) { s += `<path class="ln r2" pathLength="1" d="M${X(262)} ${m1[j]} H${X(330)} V${(m1[j - (j % 2)] + m1[j - (j % 2) + 1]) / 2}" />`; nodes += `<circle class="nd r2" cx="${X(262)}" cy="${m1[j]}" r="7"/>`; }
    const m2 = [(m1[0] + m1[1]) / 2, (m1[2] + m1[3]) / 2];
    for (let j = 0; j < 2; j++) { s += `<path class="ln r3" pathLength="1" d="M${X(330)} ${m2[j]} H${X(400)} V${(m2[0] + m2[1]) / 2}" />`; nodes += `<circle class="nd r3" cx="${X(330)}" cy="${m2[j]}" r="8"/>`; }
    const c = (m2[0] + m2[1]) / 2; s += `<path class="ln r4" pathLength="1" d="M${X(400)} ${c} H${X(462)}" />`; nodes += `<circle class="nd r4" cx="${X(400)}" cy="${c}" r="9"/>`; };
  side(false); side(true);
  return `<svg viewBox="0 0 1080 1000" width="1080" height="1000"><defs><linearGradient id="bl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f7d688"/><stop offset="1" stop-color="#d79b34"/></linearGradient></defs>
    <style>.ln{fill:none;stroke:url(#bl);stroke-width:5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;filter:drop-shadow(0 0 6px rgba(255,190,80,.8))}.nd{fill:#fff0c0;opacity:0;filter:drop-shadow(0 0 10px #ffc060)}</style>${s}${nodes}</svg>`; })();
ov.K = el(`<div class="card"><div class="title" style="top:250px"><div class="kicker"><span class="kick-line"></span>نظام البطولة<span class="kick-line"></span></div></div>
  <div class="title glow" style="top:320px"><div class="big">${words("خروج المغلوب").replace(/class="w"/g, 'class="w gold"')}</div></div>
  <div class="brk" style="position:absolute;left:0;top:560px">${bracketSVG}</div>
  <div class="cupi" style="position:absolute;left:470px;top:960px">${trophyIcon(140)}</div>
  <div class="rounds title" style="top:1640px;font-family:AlmaraiB;font-size:34px;color:#8f8672">${["التمهيدي", "دور الـ٣٢", "دور الـ١٦", "ربع النهائي", "نصف النهائي", "النهائي"].map((r, i) => `<span class="rd" style="margin:0 12px">${r}</span>`).join('<span style="color:#5d5545">◂</span>')}</div></div>`);
// the final: three hours
ov.F = el(`<div class="card"><div class="title glow" style="top:560px"><div class="big" style="font-size:210px;line-height:1"><span class="gold">النهائي</span></div></div>
  <div class="ring" style="position:absolute;left:390px;top:900px;width:300px;height:300px"><svg viewBox="0 0 300 300" width="300" height="300"><circle cx="150" cy="150" r="130" fill="rgba(6,10,24,.7)" stroke="#3a2e14" stroke-width="10"/><circle class="rg" cx="150" cy="150" r="130" fill="none" stroke="#f0c25e" stroke-width="10" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" transform="rotate(-90 150 150)" style="filter:drop-shadow(0 0 10px #ffb440)"/></svg>
  <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center"><div class="gold" style="font-family:Aref;font-weight:700;font-size:130px;line-height:1">٣</div><div style="font-family:AlmaraiB;font-size:38px;color:#f1e2bd;margin-top:6px">ساعات</div></div></div>
  <div class="title glow" style="top:1270px"><div class="mid" style="color:#f6e8c8">${words("حرب حتى آخر صاروخ")}</div></div></div>`);
// the champion
ov.CH = el(`<div class="card"><div class="lau" style="position:absolute;left:120px;top:1300px">${laurel(false)}</div><div class="lau2" style="position:absolute;left:810px;top:1300px">${laurel(true)}</div>
  <div class="title glow" style="top:1330px"><div class="small" style="color:#e9cf8f;font-size:40px">اللقب الأغلى</div><div class="big" style="font-size:150px"><span class="gold">بطل الجوف</span></div></div>
  <div class="title sub" style="top:1650px"><div class="mid" style="color:#f1e3c3;font-size:52px">${words("اسمك يُكتب في سجل الأبطال")}</div></div></div>`);
for (const c of [ov.A, ov.B, ov.C]) c.style.top = "150px"; ov.K.style.top = "70px";
const $flash = document.getElementById("flash"), $fade = document.getElementById("fade");

// set a block's look: o opacity, y/x offset px, s scale, b blur px
const put = (e, o, { x = 0, y = 0, s = 1, b = 0 } = {}) => { e.style.opacity = o.toFixed(3); e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s.toFixed(4)})`; e.style.filter = b > 0.05 ? `blur(${b.toFixed(2)}px)` : ""; e.style.visibility = o > 0.002 ? "visible" : "hidden"; };
// words come in one by one
const reveal = (e, t, t0, dur = 0.45, st = 0.12, out = 99, od = 0.25) => { e.querySelectorAll(".w").forEach((w, i) => { const k = E.out(seg(t, t0 + i * st, t0 + i * st + dur)) * (1 - seg(t, out, out + od));
  w.style.opacity = k.toFixed(3); w.style.transform = `translateY(${((1 - k) * 26).toFixed(1)}px)`; w.style.filter = k < 0.995 ? `blur(${((1 - k) * 12).toFixed(1)}px)` : ""; }); };

// ---------- the timeline ----------
async function setBg(a, b) { // a,b: { shot, i } or null
  bgU.mapA.value = a ? (await foot(a.shot, a.i)) || black : black;
  bgU.mapB.value = b ? (await foot(b.shot, b.i)) || black : black;
}
const G = (o) => { const d = { split: 1, mixB: 0, blurA: 0, blurB: 0, zoomA: 1, zoomB: 1, expo: 1, sat: 1, con: 1.05, warm: 0.6, night: 0.5, studio: 0, glowK: 1, lineK: 0, hot: 0.2, offA: [0, 0], offB: [0, 0], glowC: [0.5, 0.62] };
  for (const [k, v] of Object.entries({ ...d, ...o })) { if (Array.isArray(v)) bgU[k].value.set(v[0], v[1]); else bgU[k].value = v; } };

window.renderAt = async function renderAt(t) {
  const f = Math.round(t * FPS);
  // defaults: no stage, mild film look
  let stage = false, cupOn = false, raysK = 0, dustK = 0, floorK = 0, envK = 1, keyK = 1, rimK = 1, sweepK = 0, fwOn = false, shines = [];
  let flash = 0, fade = 0, chroma = 0, grain = 0.016, vign = 0.5, expo = 1.0;
  bloom.strength = 0.55; bloom.radius = 0.55; bloom.threshold = 0.85;
  cup.position.set(0, 0, 0); cup.rotation.set(0, 0, 0); fw.userData.bursts = [];
  let A = null, B = null;

  if (t < T.P1) { // the cold open: two towns by day
    A = { shot: "city_push_day", i: t * FPS * 0.85 }; B = { shot: "city_b_day", i: Math.max(0, (t - 2.7) * FPS) };
    const sp = E.out(seg(t, 2.75, 3.35));
    G({ expo: L(0.0, 1.0, E.io(seg(t, 0.25, 2.2))), night: 0.05, sat: 0.95, con: 1.08, warm: 0.55, zoomA: L(1.06, 1.0, seg(t, 0, 4.5)) * L(1, 1.12, E.in(seg(t, 4.05, 4.5))), zoomB: L(1.0, 1.06, seg(t, 2.75, 4.5)),
      split: sp > 0 ? L(1.0, 0.5, sp) : 1, lineK: sp, hot: 0.25 });
    flash = pulse(t, 4.5, 0.06) * 0.9; chroma = 0.006 * pulse(t, 4.45, 0.12); bloom.threshold = 0.98; bloom.strength = 0.32;
  } else if (t < T.GAP) { // the war: a jet takes off and strikes, a warship's Tomahawk, a submarine's missile, then the night salvo
    let n = 0; while (n + 1 < MONT.length && t >= MONT[n + 1][0]) n++;
    const [t0, shot, f0, sp, look] = MONT[n], t1 = n + 1 < MONT.length ? MONT[n + 1][0] : T.GAP, k = seg(t, t0, t1);
    A = { shot, i: f0 + (t - t0) * FPS * sp };
    G({ ...LOOK[look], zoomA: L(1.0, 1.045, k), expo: shot === "salvo_a" ? L(1, 0, E.in(seg(t, T.GAP - 0.25, T.GAP))) : 1 });
    if (look !== "night") { bloom.threshold = 0.98; bloom.strength = 0.32; }   // daylight: only the real fire glows
    flash = pulse(t, T.P1, 0.07) * 0.8; chroma = 0.004 * pulse(t, T.P1, 0.12);
    for (const m of MONT) if (m[5]) { flash += pulse(t, m[0], 0.04) * m[5]; chroma += 0.003 * pulse(t, m[0], 0.08); }
  } else if (t < T.HIT) { // the gap: darkness, the cup's outline, two glimpses
    stage = cupOn = true; G({ studio: 1, glowK: L(0, 0.45, seg(t, T.GAP, T.HIT)) });
    const glimpse = (Math.abs(t - (16.13 + SH)) < 0.05 ? 1 : 0) + (Math.abs(t - (16.53 + SH)) < 0.05 ? 1 : 0);
    envK = 0.04 + glimpse * 1.1; keyK = glimpse; rimK = L(0.15, 1.2, seg(t, T.GAP, T.HIT)); dustK = L(0.0, 0.7, seg(t, T.GAP, T.HIT)); floorK = 0.25 * seg(t, 15.8 + SH, T.HIT);
    camOrbit(L(-0.55, -0.4, seg(t, T.GAP, T.HIT)), 0.06, L(7.3, 6.5, seg(t, T.GAP, T.HIT)), 2.0, 28);
    cup.rotation.y = 0.3;
  } else if (t < T.TITLE) { // the reveal
    stage = cupOn = true; G({ studio: 1, glowK: 1 }); raysK = 1; dustK = 1; floorK = 1;
    const mid = T.HIT + 2 * BAR;
    if (t < mid) { const k = E.io(seg(t, T.HIT, mid)); camOrbit(L(-0.6, -0.25, k), L(0.03, 0.12, k), L(4.6, 7.6, k), L(2.55, 1.95, k), L(32, 30, k)); }
    else { const k = E.out(seg(t, mid, T.TITLE)); camOrbit(L(0.42, -0.06, k), L(0.11, 0.07, k), L(13.2, 11.8, k), 1.62, 28); }
    cup.rotation.y = 0.15 + (t - T.HIT) * 0.05;
    shines = [[T.HIT + 0.35, 0.45, 1], [T.HIT + BAR + 0.3, 0.4, 1], [mid + 0.4, 0.5, 1], [mid + BAR + 0.35, 0.45, 1]];
    flash = decay(t, T.HIT, 0.12) * 0.95 + pulse(t, mid, 0.05) * 0.5; chroma = 0.008 * decay(t, T.HIT, 0.15);
    bloom.strength = 0.55; bloom.threshold = 1.7; expo = 0.85;
  } else if (t < T.F1) { // the name
    stage = cupOn = true; G({ studio: 1, glowK: 1, glowC: [0.5, 0.68] }); raysK = 1; dustK = 1; floorK = 1;
    const k = seg(t, T.TITLE, T.F1); camOrbit(L(-0.12, 0.12, k), 0.12, L(17.5, 16.5, k), 0.15, 28);
    cup.rotation.y = -0.35 + (t - T.TITLE) * 0.11; cup.position.y = 0.55;
    flash = decay(t, T.TITLE, 0.1) * 0.9; chroma = 0.006 * decay(t, T.TITLE, 0.12);
    shines = [[T.TITLE + 0.9, 0.6, 1]];
    bloom.strength = 0.55; bloom.threshold = 1.7; expo = 0.88;
  } else if (t < T.F2) { // card A over the town by day
    A = { shot: "city_push_day", i: 30 + (t - T.F1) * FPS * 0.7 }; G({ blurA: 3.2, expo: 0.42, night: 0.1, sat: 0.9, warm: 0.55, con: 1.05 }); stage = true; dustK = 0.8;
    camOrbit(0, 0.1, 9, 2); flash = pulse(t, T.F1, 0.05) * 0.5;
  } else if (t < T.F3) { // card B over the war
    A = { shot: "salvo_a", i: CLIP.salvoA + 150 + (t - T.F2) * FPS }; G({ blurA: 3.0, expo: 0.45, night: 0.6, sat: 0.9, con: 1.1 }); stage = true; dustK = 0.6; camOrbit(0, 0.1, 9, 2);
    flash = pulse(t, T.F2, 0.05) * 0.4;
  } else if (t < T.F4) { // card C: the draw, in the studio
    G({ studio: 1, glowK: 0.85, glowC: [0.5, 0.5] }); stage = true; dustK = 1; raysK = 0.45; camOrbit(0, 0.1, 9, 2); rays.position.set(0, 9.5, -6);
    flash = pulse(t, T.F3, 0.05) * 0.4 + pulse(t, T.F3 + 4 * BEAT, 0.04) * 0.25 + pulse(t, T.F3 + 6 * BEAT, 0.04) * 0.3;
  } else if (t < T.CL) { // card D: live
    A = { shot: "salvo_b_day", i: CLIP.salvoB + (t - T.F4) * FPS }; bloom.threshold = 0.98; bloom.strength = 0.32; G({ night: 0.05, sat: 1.0, con: 1.1, warm: 0.6, hot: 0.35, expo: 0.9, zoomA: L(1.04, 1.0, seg(t, T.F4, T.CL)) });
    flash = pulse(t, T.F4, 0.05) * 0.5;
  } else if (t < T.FIN) { // the bracket
    G({ studio: 1, glowK: 0.8, glowC: [0.5, 0.48] }); stage = true; dustK = 0.9; camOrbit(0, 0.1, 9, 2);
    flash = decay(t, T.CL, 0.1) * 0.85; chroma = 0.006 * decay(t, T.CL, 0.12);
  } else if (t < T.CH) { // the final: cuts on the beat
    const n = Math.floor((t - T.FIN) / BEAT), cuts = CLIP.strobe || [["launch", 150], ["salvo_a", 150], ["salvo_b", 140], ["salvo_a", 200], ["launch", 200], ["salvo_b", 190], ["salvo_a", 120], ["salvo_b", 230]];
    const c = cuts[Math.min(cuts.length - 1, n)], lt = (t - T.FIN) - n * BEAT;
    A = { shot: c[0], i: c[1] + lt * FPS }; if (DAYSHOT.has(c[0])) { bloom.threshold = 0.98; bloom.strength = 0.35; } G({ expo: 0.55, night: DAYSHOT.has(c[0]) ? 0.12 : 0.6, con: 1.2, sat: 0.9, hot: 0.6, blurA: 1.2, zoomA: 1.04 + lt * 0.12 });
    flash = 0.35 * decay(t, T.FIN + n * BEAT, 0.06) + decay(t, T.FIN, 0.1) * 0.5; chroma = 0.004 * decay(t, T.FIN + n * BEAT, 0.08);
  } else if (t < T.END) { // the champion: the cup rises over the town at night, fireworks
    A = { shot: "wide_night", i: (t - T.CH) * FPS * 0.7 }; G({ blurA: 1.6, expo: 0.62, night: 0.85, sat: 0.8, con: 1.1, warm: 0.7, hot: 0.3 });
    stage = cupOn = true; raysK = 0.7; dustK = 1; fwOn = true;
    const k = E.out(seg(t, T.CH, T.CH + 1.6)); cup.position.y = L(-6.5, 0, k) + Math.sin((t - T.CH) * 1.3) * 0.04;
    cup.rotation.y = -0.5 + (t - T.CH) * 0.16;
    camOrbit(L(0.25, -0.15, seg(t, T.CH, T.END)), 0.0, 13.5, 0.9, 30, 0);
    const bt = [0, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15];
    fw.userData.bursts = bt.map((b, i) => ({ t0: T.CH + 0.9 + b * BEAT * 1.0, x: (rnd(i + 2) - 0.5) * 9, y: 4.2 + rnd(i + 7) * 3.4, z: -7 - rnd(i + 4) * 7, v: 2.4 + rnd(i) * 1.4, col: i, life: 2.4, s: 1 + rnd(i + 1) * 0.5 }));
    shines = [[T.CH + 1.7, 0.5, 1]];
    flash = decay(t, T.CH, 0.12) * 0.9; chroma = 0.006 * decay(t, T.CH, 0.14);
    bloom.strength = 0.6; bloom.threshold = 1.5; expo = 0.9;
  } else { // the end card
    stage = cupOn = true; G({ studio: 1, glowK: 1, glowC: [0.5, 0.68] }); raysK = 1; dustK = 1; floorK = 1;
    const k = seg(t, T.END, 65.5 + SH), q = E.io(seg(t, T.QR0, T.QR1 + 0.1));
    camOrbit(L(L(0.18, -0.1, k), -0.1, q), 0.12, L(L(17, 18.2, k), QCAM.dist, q), L(0.15, QCAM.lookY, q), 28);
    if (q > 0) G({ studio: 1, glowK: 1, glowC: [0.5, L(0.68, 0.44, q)] });
    cup.rotation.y = -0.45 + (t - T.END) * 0.085; cup.position.y = 0.55;
    if (t > T.LAST - 0.6) { fwOn = true; fw.userData.bursts = [0, 1, 2, 3, 4, 5].map((i) => ({ t0: T.LAST + i * 0.42, x: (rnd(i + 40) - 0.5) * 10, y: 5.5 + rnd(i + 47) * 3, z: -9 - rnd(i + 44) * 6, v: 2.6 + rnd(i + 3) * 1.2, col: i + 2, life: 2.6, s: 1.2 })); }
    flash = decay(t, T.END, 0.12) * 0.9 + decay(t, T.LAST, 0.1) * 0.8 + 0.3 * decay(t, T.QR2, 0.1); chroma = 0.006 * (decay(t, T.END, 0.12) + decay(t, T.LAST, 0.12));
    shines = [[T.END + 1.0, 0.6, 1], [T.LAST + 0.4, 0.5, 1], [T.QR1, 0.5, 0.8]];
    fade = E.in(seg(t, T.QR2 + 0.1, T.QR2 + 0.9));
    bloom.strength = 0.55; bloom.threshold = 1.7; expo = 0.88;
  }

  await setBg(A, B);
  // the stage
  stagePass.enabled = stage;
  cup.visible = cupOn; floor.visible = cupOn && floorK > 0; floor.position.y = cup.position.y + 0.001; floor.material.uniforms.k.value = floorK;
  rays.visible = raysK > 0; rays.userData.mat.uniforms.k.value = 0.22 * raysK; stepRays(rays, t);
  dust.visible = dustK > 0; dust.material.uniforms.k.value = 1.0 * dustK; dust.material.uniforms.time.value = t;
  fw.visible = fwOn; if (fwOn) stepFireworks(fw, t);
  { const sh = shineAt(t, shines); CU.shineU.value = sh.u; CU.shineK.value = sh.k; }
  CU.expo.value = expo; CU.lit.value = clamp(envK, 0, 1.15); CU.rimK.value = 0.3 * rimK; CU.reflK.value = 0.55 * floorK;
  CU.sheenU.value = 0.5 + Math.sin(cup.rotation.y * 1.7) * 0.42; CU.sheenK.value = 0.25; cup.userData.face(cam);
  key.intensity = 95 * keyK; rimL.intensity = 30 * rimK; rimR.intensity = 30 * rimK;
  sweep.intensity = 26 * sweepK; const sk = (t * 0.7) % 1; sweep.position.set(L(-4.5, 4.5, sk), 2.6 + cup.position.y, 3.4);
  renderer.toneMappingExposure = expo;
  film.uniforms.time.value = f / FPS; film.uniforms.grain.value = grain; film.uniforms.vign.value = vign; film.uniforms.chroma.value = chroma;
  composer.render();
  overlay(t);
  $flash.style.opacity = clamp(flash).toFixed(3); $fade.style.opacity = clamp(fade).toFixed(3);
  return true;
};

function overlay(t) {
  // captions
  put(ov.cap1, win(t, 0.55, 4.42, 0.2, 0.2)); reveal(ov.cap1.children[0], t, 0.6, 0.5, 0.15); reveal(ov.cap1.children[1], t, 2.0, 0.5, 0.16);
  put(ov.cap2, win(t, 5.9, 9.3, 0.2, 0.35)); reveal(ov.cap2, t, 5.95, 0.45, 0.16);
  put(ov.cap3, win(t, T.GAP - 2.95, T.GAP - 0.1, 0.25, 0.3), { s: L(1.0, 1.06, seg(t, T.GAP - 2.95, T.GAP - 0.1)) }); reveal(ov.cap3, t, T.GAP - 2.75, 0.5, 0.2);
  // the name (title, then the end card)
  { let o = 0, s = 1, b = 0, sh = 0;
    if (t >= T.TITLE && t < T.F1) { const k = E.out(seg(t, T.TITLE, T.TITLE + 0.55)); o = k * (1 - seg(t, T.F1 - 0.3, T.F1)); s = L(1.18, 1.0, k) * L(1, 1.04, seg(t, T.TITLE, T.F1)); b = (1 - k) * 16; sh = seg(t, T.TITLE + 0.7, T.TITLE + 1.6); }
    if (t >= T.END) { const k = E.out(seg(t, T.END, T.END + 0.55)); o = k; s = L(1.18, 1.0, k); b = (1 - k) * 16; sh = seg(t, T.END + 0.6, T.END + 1.5) + seg(t, T.LAST + 0.1, T.LAST + 1.0); }
    const qo = 1 - E.in(seg(t, T.QR0, T.QR0 + 0.6)); o *= qo; b += (1 - qo) * 10;
    put(ov.logo, o, { s, b, y: (1 - qo) * -30 }); ov.logo.querySelector(".shn").style.backgroundPosition = `${L(120, -20, sh % 1 || (sh >= 1 ? 1 : 0)).toFixed(1)}% 0`;
    ov.logo.querySelector(".t0").style.opacity = (t >= T.END ? 1 : E.out(seg(t, T.TITLE + 0.5, T.TITLE + 1.0))).toFixed(3);
    ov.logo.querySelector(".t2").style.opacity = (t >= T.END ? E.out(seg(t, T.END + 0.4, T.END + 0.9)) : E.out(seg(t, T.TITLE + 1.0, T.TITLE + 1.5))).toFixed(3);
    ov.logo.querySelector(".rule").style.transform = `scaleX(${E.out(seg(t, t >= T.END ? T.END + 0.2 : T.TITLE + 0.3, (t >= T.END ? T.END : T.TITLE) + 1.1)).toFixed(3)})`; }
  const qo = 1 - E.in(seg(t, T.QR0, T.QR0 + 0.6));
  { const rk = E.out(seg(t, T.END + 1.275, T.END + 1.775)); put(ov.ready, rk * (t >= T.END ? 1 : 0) * qo, { y: (1 - rk) * 30, b: (1 - rk) * 10 }); }
  { const k = E.back(seg(t, T.LAST, T.LAST + 0.5)); put(ov.soon, clamp(seg(t, T.LAST, T.LAST + 0.25)) * qo, { s: L(1.6, 1.0, clamp(k, 0, 1.2)), b: (1 - seg(t, T.LAST, T.LAST + 0.35)) * 14 }); }
  { // the QR card: in at QR0+0.55, then fully still (no blur, no scale) from QR1 to the end so a phone can read it
    const qk = E.out(seg(t, T.QR0 + 0.55, T.QR1 - 0.05)); put(ov.Q, qk, { y: (1 - qk) * 40, s: L(0.96, 1, qk), b: (1 - qk) * 10 });
    ov.Q.querySelector(".qft").style.opacity = E.out(seg(t, T.QR1 - 0.2, T.QR1 + 0.4)).toFixed(3);
    { const dk = E.out(seg(t, T.QR1 + 0.15, T.QR1 + 0.85)); const qd = ov.Q.querySelector(".qdev"); qd.style.opacity = dk.toFixed(3); qd.style.transform = `translateY(${((1 - dk) * 18).toFixed(1)}px)`; }
    const sh = t < T.QR1 ? -1 : ((t - T.QR1) / 2.8) % 1; ov.Q.querySelector(".qsh").style.left = `${L(-60, 125, Math.max(0, sh)).toFixed(1)}%`;
    ov.Q.querySelector(".qsh").style.opacity = sh < 0 ? "0" : (Math.sin(Math.PI * sh) * 0.9).toFixed(3); }
  // card A
  { const a = T.F1, b = T.F2, o = win(t, a, b, 0.15, 0.22); put(ov.A, o, { s: L(1, 1.04, seg(t, b - 0.22, b)) }); if (o > 0) {
    reveal(ov.A, t, a + 0.05, 0.4, 0.12);
    const kin = E.out(seg(t, a + 0.15, a + 0.75)), join = E.io(seg(t, a + 1.05, a + 1.45));
    put(ov.A.querySelector(".mA"), kin, { x: L(-260, 0, kin) + join * 110, s: L(0.8, 1, kin) * L(1, 0.86, join) });
    put(ov.A.querySelector(".mB"), kin, { x: L(260, 0, kin) - join * 110, s: L(0.8, 1, kin) * L(1, 0.86, join) });
    put(ov.A.querySelector(".lA"), kin * (1 - join * 0.0), { x: join * 110 }); put(ov.A.querySelector(".lB"), kin, { x: -join * 110 });
    const sh = E.back(seg(t, a + 1.35, a + 1.75)); put(ov.A.querySelector(".link"), clamp(seg(t, a + 1.35, a + 1.5)), { s: L(0.3, 1.0, sh), y: 0 });
    reveal(ov.A.querySelector(".sub"), t, a + 1.6, 0.4, 0.1); } }
  // card B
  { const a = T.F2, b = T.F3, o = win(t, a, b, 0.15, 0.22); put(ov.B, o, { s: L(1, 1.04, seg(t, b - 0.22, b)) }); if (o > 0) {
    reveal(ov.B, t, a + 0.05, 0.4, 0.12);
    const ka = E.out(seg(t, a + 0.5, a + 1.6)), kb = E.out(seg(t, a + 0.7, a + 2.1));
    const pa = Math.round(38 * ka), pb = Math.round(74 * kb + 4 * seg(t, a + 2.2, a + 2.9));
    ov.B.querySelector(".fA").style.width = pa + "%"; ov.B.querySelector(".fB").style.width = pb + "%";
    ov.B.querySelector(".pA").textContent = AR(pa) + "٪"; ov.B.querySelector(".pB").textContent = AR(pb) + "٪";
    const warn = pb > 70 ? 0.5 + 0.5 * Math.sin(t * 18) : 0; ov.B.querySelector(".fB").style.filter = `brightness(${(1 + warn * 0.5).toFixed(2)})`;
    put(ov.B.querySelector(".sub"), E.out(seg(t, a + 1.2, a + 1.6))); } }
  // card C
  { const a = T.F3, b = T.F4, o = win(t, a, b, 0.15, 0.22); put(ov.C, o, { s: L(1, 1.04, seg(t, b - 0.22, b)) }); if (o > 0) {
    reveal(ov.C, t, a + 0.05, 0.4, 0.12);
    for (const [side, stop] of [[0, a + 4 * BEAT], [1, a + 6 * BEAT]]) { const s = ov.C.querySelector(`.r${side} .strip`), N = s.children.length, k = seg(t, a + 0.1, stop), e = 1 - Math.pow(1 - k, 3.2);
      const y = -e * (N - 1) * 520 - (side ? 0 : 0); s.style.transform = `translateY(${y.toFixed(1)}px)`;
      const v = k < 1 ? 3.2 * Math.pow(1 - k, 2.2) : 0; s.style.filter = v > 0.02 ? `blur(${Math.min(14, v * 9).toFixed(1)}px)` : "";
      const land = decay(t, stop, 0.35); s.parentElement.style.filter = land > 0.01 ? `drop-shadow(0 0 ${(40 * land).toFixed(0)}px rgba(255,200,90,${land.toFixed(2)}))` : ""; }
    put(ov.C.querySelector(".vs"), E.back(seg(t, a + 6 * BEAT, a + 6 * BEAT + 0.35)), { s: L(1.8, 1, clamp(seg(t, a + 6 * BEAT, a + 6 * BEAT + 0.3))) });
    put(ov.C.querySelector(".sub"), E.out(seg(t, a + 0.6, a + 1.0))); } }
  // card D
  { const a = T.F4, b = T.CL, o = win(t, a, b, 0.12, 0.2); put(ov.D, o); if (o > 0) {
    put(ov.D.querySelector(".score"), E.out(seg(t, a + 0.05, a + 0.45)), { y: (1 - E.out(seg(t, a + 0.05, a + 0.45))) * -60 });
    ov.D.querySelector(".sA").textContent = AR(41 + Math.floor(seg(t, a + 0.8, b) * 6)) + "٪"; ov.D.querySelector(".sB").textContent = AR(63 + Math.floor(seg(t, a + 0.4, b) * 9)) + "٪";
    ov.D.querySelector(".dot").style.opacity = (0.55 + 0.45 * Math.cos(t * 6)).toFixed(2);
    const v = Math.floor(L(1200, 3840, E.out(seg(t, a, b)))); ov.D.querySelector(".vn").textContent = AR(v.toLocaleString("en-US").replace(/,/g, "٬")) + " يشاهدون الآن";
    reveal(ov.D, t, a + 0.25, 0.4, 0.14); } }
  // the bracket
  { const a = T.CL, b = T.FIN, o = win(t, a, b, 0.12, 0.2); put(ov.K, o, { s: L(1, 1.03, seg(t, b - 0.2, b)) }); if (o > 0) {
    reveal(ov.K, t, a + 0.05, 0.4, 0.14);
    const rk = [seg(t, a + 0.35, a + 1.05), seg(t, a + 1.05, a + 1.65), seg(t, a + 1.65, a + 2.2), seg(t, a + 2.2, a + 2.6)];
    ov.K.querySelectorAll(".ln").forEach((p) => { const r = +p.getAttribute("class").match(/r(\d)/)[1]; p.style.strokeDashoffset = (1 - E.io(rk[r - 1])).toFixed(3); });
    ov.K.querySelectorAll(".nd").forEach((p) => { const r = +p.getAttribute("class").match(/r(\d)/)[1]; p.style.opacity = rk[r - 2] >= 1 ? 1 : 0; });
    ov.K.querySelectorAll(".slot").forEach((p, i) => { p.style.opacity = E.out(seg(t, a + 0.1 + (i % 8) * 0.03, a + 0.4 + (i % 8) * 0.03)).toFixed(2); });
    const ci = E.back(seg(t, a + 2.5, a + 2.9)); put(ov.K.querySelector(".cupi"), clamp(seg(t, a + 2.5, a + 2.7)), { s: L(0.4, 1, ci) });
    ov.K.querySelector(".cupi").style.filter = `drop-shadow(0 0 ${(20 + 30 * decay(t, a + 2.6, 0.4)).toFixed(0)}px rgba(255,190,80,.9))`;
    const cur = Math.min(5, Math.floor(seg(t, a + 0.3, a + 2.7) * 6)); ov.K.querySelectorAll(".rd").forEach((r, i) => { r.style.color = i === cur ? "#ffe2a0" : i < cur ? "#b8a67a" : "#6e6656"; r.style.textShadow = i === cur ? "0 0 18px rgba(255,190,80,.8)" : "none"; });
    put(ov.K.querySelector(".rounds"), E.out(seg(t, a + 0.3, a + 0.6))); } }
  // the final
  { const a = T.FIN, b = T.CH, o = win(t, a, b, 0.08, 0.2); put(ov.F, o); if (o > 0) {
    const k = E.out(seg(t, a, a + 0.4)); put(ov.F.children[0], k, { s: L(1.5, 1, k) * (1 + 0.02 * decay(t, a + Math.floor((t - a) / BEAT) * BEAT, 0.1)), b: (1 - k) * 18 });
    ov.F.querySelector(".rg").style.strokeDashoffset = (1 - E.io(seg(t, a + 0.4, a + 2.6))).toFixed(3);
    put(ov.F.querySelector(".ring"), E.out(seg(t, a + 0.35, a + 0.7)), { s: L(0.7, 1, E.back(seg(t, a + 0.35, a + 0.75))) });
    reveal(ov.F.children[2], t, a + 0.9, 0.35, 0.12); } }
  // the champion
  { const a = T.CH, b = T.END, o = win(t, a + 1.7, b, 0.3, 0.2); put(ov.CH, o); if (o > 0) {
    const k = E.out(seg(t, a + 1.75, a + 2.35)); put(ov.CH.querySelector(".title"), k, { s: L(1.25, 1, k), b: (1 - k) * 14 });
    put(ov.CH.querySelector(".lau"), E.out(seg(t, a + 2.0, a + 2.6)), { x: (1 - E.out(seg(t, a + 2.0, a + 2.6))) * 80 }); put(ov.CH.querySelector(".lau2"), E.out(seg(t, a + 2.0, a + 2.6)), { x: -(1 - E.out(seg(t, a + 2.0, a + 2.6))) * 80 });
    reveal(ov.CH.querySelector(".sub"), t, a + 3.2, 0.45, 0.13); } }
}

// fonts first, then the page is ready
await Promise.all(["700 100px Aref", "700 100px Reem", "700 100px Messiri", "800 100px Almarai", "700 100px AlmaraiB"].map((f) => document.fonts.load(f, "دوري أبطال الجوف ٣٪")));
await document.fonts.ready;
window.READY = true;
