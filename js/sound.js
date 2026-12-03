// Small sounds made in the browser (no files): taps, building, coins, a fanfare for a new stage.
import { rainLoop, thunder } from "./rain-sound.js";
/** If a recording cannot load, the rain made in code (js/rain-sound.js RAIN_KINDS) stands in. */
const RAIN_KIND = "soft";
// The owner's own recordings (vendor/sound/): rain looping, a near clap for a strike, far rumbles. Loaded when first needed.
const soundUrl = (name) => globalThis.RAFAYA_ASSETS?.[name] || `./vendor/${name}`;
const recs = {};
function recording(name) {
  return (recs[name] ||= (async () => {
    const a = ac(), url = soundUrl(name);
    const buf = url.startsWith("data:") ? Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0)).buffer : await (await fetch(url)).arrayBuffer();
    return await new Promise((res, rej) => a.decodeAudioData(buf, res, rej));
  })().catch(() => null));
}
let ctx = null;
let on = true;
try { on = localStorage.getItem("rafaya-sound") !== "0"; } catch { /* default on */ }

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state !== "running") ctx.resume().catch(() => {});
  return ctx;
}
addEventListener("pointerdown", () => { if (ctx && ctx.state !== "running") ctx.resume().catch(() => {}); }, { passive: true });

function tone(f, dur, { type = "sine", vol = 0.1, at = 0, slide = 0 } = {}) {
  if (!on) return;
  if (warTheme.src) vol *= 0.4; // the war theme playing: the game's small sounds stay under it (war sounds keep their own: wtone)
  try {
    const a = ac(), t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
  } catch { /* no audio */ }
}

// ---------- ambience: wind by day, crickets at night, rain ----------
let amb = null;
function noiseBuffer(a) {
  const b = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
  return b;
}
function startAmbience() {
  const a = ac();
  const make = (type, freq, q) => {
    const src = a.createBufferSource(); src.buffer = noiseBuffer(a); src.loop = true;
    const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = a.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(a.destination); src.start();
    return g;
  };
  // the rain: the owner's recording, looped (the rain made in code while it loads, or if it cannot)
  const rg = a.createGain(); rg.gain.value = 0; rg.connect(a.destination);
  const play = (buf) => { const rs = a.createBufferSource(); rs.buffer = buf; rs.loop = true; rs.connect(rg); rs.start(); return rs; };
  const made = rainLoop(a.sampleRate, RAIN_KIND), mb = a.createBuffer(2, made.left.length, a.sampleRate);
  mb.getChannelData(0).set(made.left); mb.getChannelData(1).set(made.right);
  const first = play(mb);
  recording("sound/rain.mp3").then((buf) => { if (buf) { first.stop(); play(buf); } });
  amb = { wind: make("bandpass", 420, 0.6), rain: rg, nextChirp: 0 };
}
export const ambience = {
  /** Call a few times a second with what is going on. */
  update({ playing, night, raining, season, dusty }) {
    if (!on || !playing) { if (amb) { const t = ctx.currentTime; amb.wind.gain.setTargetAtTime(0, t, 0.3); amb.rain.gain.setTargetAtTime(0, t, 0.3); } return; }
    try {
      if (!amb) startAmbience();
      const t = ctx.currentTime;
      // wind: strong in a dust storm, cold and loud on winter nights
      const duck = warTheme.src ? 0.3 : 1; // the war theme playing: the rain and the wind stay under it (the owner)
      amb.wind.gain.setTargetAtTime((dusty ? 0.08 : season === "winter" ? (night ? 0.03 : 0.04) : night ? 0.012 : 0.03) * duck, t, 1.5);
      amb.rain.gain.setTargetAtTime((raining ? 0.2 : 0) * (warTheme.src ? 0.15 : 1), t, 1); // the rain softer, and well under the war theme (the owner)
      if (night && !raining && season !== "winter" && t > amb.nextChirp) { // no crickets in the winter cold // crickets: three quick high chirps
        for (let i = 0; i < 3; i++) tone(4300 + Math.random() * 300, 0.035, { type: "sine", vol: 0.012, at: i * 0.06 });
        amb.nextChirp = t + 0.6 + Math.random() * 1.6;
      }
    } catch { /* no audio */ }
  }
};

// ---------- «موسيقى الحرب»: the owner's theme, always playing in the background (over and over); its own volume in the settings ----------
// Played through the Web Audio gain (an <audio> element's volume cannot be set on an iPhone), faded in and out.
let warVol = 0.5; try { const v = Number(localStorage.getItem("rafaya-war-vol-v2")); if (Number.isFinite(v) && localStorage.getItem("rafaya-war-vol-v2") !== null) warVol = Math.max(0, Math.min(1, v)); } catch { /* default */ }
/** The theme is switched off for now (the owner, 27 Nov 2026): nothing plays and the settings show no slider. */
export const WAR_MUSIC_ON = false;
const warTheme = { src: null, gain: null, until: 0, listeners: new Set() };
const warTell = () => { for (const f of warTheme.listeners) try { f(warMusic.playing); } catch { /* a screen gone */ } };
export const warMusic = {
  get volume() { return warVol; },
  get playing() { return !!warTheme.src; },
  onChange(f) { warTheme.listeners.add(f); return () => warTheme.listeners.delete(f); },
  setVolume(v) {
    warVol = Math.max(0, Math.min(1, Number(v) || 0));
    try { localStorage.setItem("rafaya-war-vol-v2", String(warVol)); } catch { /* fine */ }
    if (warVol <= 0) { warMusic.stop(); return; }
    if (!warTheme.src) { warMusic.play(); return; }
    if (warTheme.gain) { const a = ac(), g = warTheme.gain.gain; g.cancelScheduledValues(a.currentTime); g.setTargetAtTime(warVol * 0.9, a.currentTime, 0.08); }
  },
  async play() {
    if (!WAR_MUSIC_ON || !on || warVol <= 0 || warMusic.playing) return;
    const buf = await recording("sound/war-theme.mp3"); if (!buf) return;
    try {
      const a = ac(), src = a.createBufferSource(), g = a.createGain(), t = a.currentTime;
      src.buffer = buf; src.loop = true; // it plays over and over while the war lasts (the owner)
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.001, warVol * 0.9), t + 2.5);
      src.connect(g).connect(a.destination); src.start(t);
      warTheme.src = src; warTheme.gain = g; warTheme.until = Infinity;
      src.onended = () => { if (warTheme.src === src) { warTheme.src = null; warTheme.gain = null; warTheme.until = 0; warTell(); } };
      warTell();
    } catch { /* no audio */ }
  },
  stop() {
    const s = warTheme.src, g = warTheme.gain; if (!s) return;
    try { const a = ac(); g.gain.cancelScheduledValues(a.currentTime); g.gain.setTargetAtTime(0.0001, a.currentTime, 0.35); s.stop(a.currentTime + 1.6); } catch { /* gone */ }
    warTheme.src = null; warTheme.gain = null; warTheme.until = 0; warTell();
  }
};

export const sfx = {
  get on() { return on; },
  set(v) { on = v; try { localStorage.setItem("rafaya-sound", v ? "1" : "0"); } catch { /* fine */ } if (!v) warMusic.stop(); else warMusic.play(); },
  tap() { tone(620, 0.05, { type: "triangle", vol: 0.05 }); },
  build() { tone(180, 0.12, { type: "square", vol: 0.05, slide: -60 }); tone(330, 0.1, { type: "triangle", vol: 0.06, at: 0.06 }); },
  road() { tone(260, 0.04, { type: "triangle", vol: 0.03 }); },
  remove() { tone(220, 0.18, { type: "sawtooth", vol: 0.04, slide: -120 }); },
  deny() { tone(160, 0.16, { type: "square", vol: 0.04 }); },
  coin() { tone(988, 0.08, { type: "triangle", vol: 0.06 }); tone(1319, 0.14, { type: "triangle", vol: 0.06, at: 0.07 }); },
  goal() { [659, 784, 988].forEach((f, i) => tone(f, 0.16, { type: "triangle", vol: 0.07, at: i * 0.09 })); },
  era() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.28, { type: "triangle", vol: 0.08, at: i * 0.12 })); },
  /** Rushing water: filtered noise that swells and fades over a few seconds. */
  flood() {
    if (!on) return;
    try {
      const a = ac(), t = a.currentTime, src = a.createBufferSource();
      src.buffer = noiseBuffer(a);
      src.loop = true;
      const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(1100, t + 1.5); f.frequency.linearRampToValueAtTime(400, t + 6);
      const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 6.5);
      src.connect(f).connect(g).connect(a.destination); src.start(t); src.stop(t + 7);
    } catch { /* no audio */ }
    tone(90, 0.8, { type: "sawtooth", vol: 0.04, slide: -40 });
  },
  /** Thunder: near 0..1 (a near strike cracks first), after `delay` seconds (light comes before sound). */
  thunder(near = 0.5, delay = 0) {
    if (!on) return;
    const name = near > 0.6 ? "sound/thunder-near.mp3" : Math.random() < 0.5 ? "sound/thunder-far.mp3" : "sound/thunder-far2.mp3";
    recording(name).then((rec) => {
      try {
        const a = ac(); let buf = rec;
        if (!buf) { const th = thunder(a.sampleRate, near, Math.floor(Math.random() * 1e6)); buf = a.createBuffer(2, th.left.length, a.sampleRate); buf.getChannelData(0).set(th.left); buf.getChannelData(1).set(th.right); }
        const src = a.createBufferSource(), g = a.createGain(); src.buffer = buf; g.gain.value = (near > 0.6 ? 0.8 : 0.35 + near) * (warTheme.src ? 0.25 : 1);
        src.connect(g).connect(a.destination); src.start(a.currentTime + delay);
      } catch { /* no audio */ }
    });
  },
  prayer() { [294, 392, 349].forEach((f, i) => tone(f, 0.7, { type: "sine", vol: 0.035, at: i * 0.45 })); },
  levelUp() { [784, 988, 1175].forEach((f, i) => tone(f, 0.12, { type: "sine", vol: 0.04, at: i * 0.06 })); },
  event() { tone(440, 0.2, { type: "sine", vol: 0.06 }); tone(554, 0.25, { type: "sine", vol: 0.05, at: 0.12 }); }
};

// ---------- «صراع الجوف»: war sounds (they can be turned off alone, in the settings) ----------
let warOn = true;
try { warOn = localStorage.getItem("rafaya-war-sound") !== "0"; } catch { /* default on */ }
// ---------- the war's sound engine: layers of noise and tone through one mixer, a compressor and the echo of open desert ----------
// A rocket is a deep roar with a crackle in it, a blast is a crack, a punch you feel and a long rolling rumble
// (the owner's own thunder recording, slowed and darkened, is that rumble).
let warBus = null;
function bus() {
  if (warBus) return warBus;
  const a = ac(), comp = a.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.4;
  const out = a.createGain(); out.gain.value = 0.95; comp.connect(out).connect(a.destination);
  const dry = a.createGain(); dry.connect(comp);
  const verb = a.createConvolver(); verb.buffer = desertEcho(a);
  const wet = a.createGain(); wet.gain.value = 0.55; verb.connect(wet).connect(comp);
  return (warBus = { a, dry, verb });
}
/** The echo of the desert: a dark 3 s tail and two late returns from the far hills. */
function desertEcho(a) {
  const len = Math.floor(a.sampleRate * 3.2), b = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let y = 0;
    for (let i = 0; i < len; i++) { const t = i / a.sampleRate; y += 0.22 * ((Math.random() * 2 - 1) - y); d[i] = y * Math.exp(-t * 1.5) * Math.min(1, t / 0.012); }
    for (const [at, g] of [[0.34 + ch * 0.05, 0.5], [0.81 + ch * 0.07, 0.28]]) { const s0 = Math.floor(at * a.sampleRate); let z = 0; for (let i = 0; i < a.sampleRate * 0.3 && s0 + i < len; i++) { z += 0.15 * ((Math.random() * 2 - 1) - z); d[s0 + i] += z * g * Math.exp(-i / a.sampleRate * 9); } }
  }
  return b;
}
const wbufs = {};
/** Noises made once: white (a crack), brown (a roar) and crackle (the pops in a rocket's fire, things falling). */
function wbuf(kind) {
  if (wbufs[kind]) return wbufs[kind];
  const a = ac(), len = a.sampleRate * 3, b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0);
  if (kind === "white") for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  else if (kind === "brown") { let l = 0; for (let i = 0; i < len; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } }
  else { let i = 0; while (i < len) { i += Math.floor(a.sampleRate * (0.001 + Math.random() * 0.009)); const amp = Math.pow(Math.random(), 2.2) * (Math.random() < 0.5 ? -1 : 1), L = 12 + Math.random() * 90; for (let j = 0; j < L && i + j < len; j++) d[i + j] += amp * Math.exp(-j / (L / 4)) * (1 - 2 * (j % 2) * 0.6); } }
  return (wbufs[kind] = b);
}
/** A curve over [t, t + dur]: evenly spaced values (frequencies ramp exponentially, the rest in straight lines). */
function curve(param, vals, t, dur, exp) {
  const v = Array.isArray(vals) ? vals : [vals];
  param.cancelScheduledValues(t); param.setValueAtTime(v[0], t);
  for (let i = 1; i < v.length; i++) { const at = t + (dur * i) / (v.length - 1); if (exp) param.exponentialRampToValueAtTime(Math.max(1, v[i]), at); else param.linearRampToValueAtTime(v[i], at); }
}
/** The loudness: [[part of dur, gain], ...]. */
function envelope(param, pts, t, dur) { param.setValueAtTime(0, t); for (const [k, g] of pts) param.linearRampToValueAtTime(g, t + k * dur); }
const warLive = () => on && warOn;
/** One layer of noise through a filter, with its loudness, its place left or right and how much of it echoes. */
function layer({ buf = "brown", at = 0, dur = 1, type = "lowpass", f = 800, q = 0.7, g = [[0.02, 0.3], [1, 0]], pan = 0, echo = 0.35, rate = 1 }) {
  if (!warLive()) return;
  try {
    const { a, dry, verb } = bus(), t = a.currentTime + at, src = a.createBufferSource();
    src.buffer = wbuf(buf); src.loop = true; src.playbackRate.value = rate;
    const fl = a.createBiquadFilter(); fl.type = type; fl.Q.value = q; curve(fl.frequency, f, t, dur, true);
    const gn = a.createGain(); envelope(gn.gain, g, t, dur);
    src.connect(fl).connect(gn);
    let o = gn;
    if (a.createStereoPanner) { const p = a.createStereoPanner(); curve(p.pan, pan, t, dur); gn.connect(p); o = p; }
    o.connect(dry);
    if (echo) { const e = a.createGain(); e.gain.value = echo; o.connect(e).connect(verb); }
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.1);
  } catch { /* no audio */ }
}
/** A tone you feel more than hear (the punch of a blast, the engine's low hum). */
function sub({ at = 0, dur = 1, f = [70, 30], g = [[0.01, 0.5], [1, 0]], type = "sine", echo = 0.1, lp = 0 }) {
  if (!warLive()) return;
  try {
    const { a, dry, verb } = bus(), t = a.currentTime + at, o = a.createOscillator(), gn = a.createGain();
    o.type = type; curve(o.frequency, f, t, dur, true); envelope(gn.gain, g, t, dur);
    let x = o; if (lp) { const fl = a.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = lp; o.connect(fl); x = fl; }
    x.connect(gn).connect(dry); if (echo) { const e = a.createGain(); e.gain.value = echo; gn.connect(e).connect(verb); }
    o.start(t); o.stop(t + dur + 0.05);
  } catch { /* no audio */ }
}
/** The owner's thunder, as the far rumble of a blast: slowed (deeper), darkened, sent into the echo. */
function rumble(name, { at = 0, rate = 0.75, gain = 0.6, lp = 900, echo = 0.4 } = {}) {
  if (!warLive()) return;
  const want = ac().currentTime + at;
  recording(name).then((buf) => {
    if (!buf || !warLive()) return;
    try {
      const { a, dry, verb } = bus(), src = a.createBufferSource(), fl = a.createBiquadFilter(), gn = a.createGain();
      src.buffer = buf; src.playbackRate.value = rate; fl.type = "lowpass"; fl.frequency.value = lp; gn.gain.value = gain;
      src.connect(fl).connect(gn).connect(dry); const e = a.createGain(); e.gain.value = echo; gn.connect(e).connect(verb);
      src.start(Math.max(a.currentTime, want));
    } catch { /* no audio */ }
  });
}
/** A rocket motor: the ignition thump, the roar swelling, the crackle in the fire, and it going away. */
function rocket({ dur = 4, gain = 1, deep = 1, crackle = 1, at = 0, away = 0.4 }) {
  sub({ at, dur: 0.9, f: [80 * deep, 32], g: [[0.01, 0.55 * gain], [1, 0]] });
  layer({ buf: "white", at, dur: 0.45, f: [2600, 180], g: [[0.005, 0.45 * gain], [1, 0]], echo: 0.5 });
  layer({ buf: "brown", at, dur, f: [380 * deep, 950 * deep, 700 * deep, 260], g: [[0.12, 0.75 * gain], [0.55, 0.6 * gain], [1, 0]], pan: [0, away * 0.5, away], echo: 0.45 });
  layer({ buf: "white", at, dur: dur * 0.85, type: "bandpass", q: 0.6, f: [500, 1500, 900, 400], g: [[0.15, 0.14 * gain], [0.5, 0.1 * gain], [1, 0]], pan: [0, away], echo: 0.4 });
  if (crackle) layer({ buf: "crackle", at: at + 0.1, dur: dur * 0.8, type: "highpass", q: 0.5, f: [900, 1400, 700], g: [[0.15, 0.5 * gain * crackle], [0.6, 0.35 * gain * crackle], [1, 0]], pan: [0, away], echo: 0.35, rate: 0.9 });
  sub({ at, dur, f: [38 * deep, 32 * deep], g: [[0.1, 0.22 * gain], [0.6, 0.16 * gain], [1, 0]], type: "triangle", lp: 90 });
}
/** A blast: the crack, the punch, the body of it, things falling, and the rumble rolling away. */
function blastSound({ size = 1, at = 0, bright = 0 }) {
  layer({ buf: "white", at, dur: 0.12, type: "highpass", f: [1800 + bright * 2000, 900], g: [[0.002, 0.7 * Math.min(1.2, size)], [1, 0]], echo: 0.7 });
  sub({ at, dur: 0.7 + size * 0.5, f: [95, 26], g: [[0.005, 0.95], [0.3, 0.5], [1, 0]], echo: 0.15 });
  layer({ buf: "white", at, dur: 1.2 + size * 0.8, f: [3200, 700, 60], g: [[0.004, 0.95], [0.12, 0.45], [1, 0]], echo: 0.75 });
  layer({ buf: "brown", at: at + 0.05, dur: 2.2 + size * 1.6, f: [500, 120, 50], g: [[0.03, 0.85], [0.4, 0.45], [1, 0]], echo: 0.6 });
  layer({ buf: "crackle", at: at + 0.25, dur: 1.2 + size * 0.8, f: [3000, 900], g: [[0.1, 0.22 * size], [1, 0]], echo: 0.4 }); // pieces falling
  rumble("sound/thunder-near.mp3", { at: at + 0.08, rate: 0.78 - Math.min(0.2, size * 0.06), gain: 0.5 + size * 0.15, lp: 700 + bright * 600 });
  if (size > 1.5) { rumble("sound/thunder-far.mp3", { at: at + 0.6, rate: 0.62, gain: 0.55, lp: 500 }); sub({ at: at + 0.15, dur: 3.5, f: [42, 24], g: [[0.05, 0.6], [1, 0]], echo: 0.2 }); }
}
const wtone = (...args) => { if (warOn) tone(...args); };
export const warSfx = {
  get on() { return warOn; },
  set(v) { warOn = v; try { localStorage.setItem("rafaya-war-sound", v ? "1" : "0"); } catch { /* fine */ } },
  /** The siren: rising and falling. */
  alarm() { for (let i = 0; i < 3; i++) { wtone(520, 0.42, { type: "sawtooth", vol: 0.035, at: i * 0.5, slide: 380 }); } },
  /** The launcher getting ready: the hydraulics push the erector up, it locks, three beeps count down. */
  prep() {
    layer({ buf: "brown", dur: 2.1, type: "bandpass", q: 3, f: [260, 520, 600], g: [[0.15, 0.22], [0.85, 0.22], [1, 0]], echo: 0.2 });
    sub({ dur: 2.1, f: [92, 118], g: [[0.15, 0.05], [0.85, 0.05], [1, 0]], type: "sawtooth", lp: 400, echo: 0.1 });
    layer({ buf: "white", at: 2.05, dur: 0.25, f: [1400, 200], g: [[0.01, 0.35], [1, 0]], echo: 0.4 }); // the lock
    sub({ at: 2.05, dur: 0.3, f: [120, 60], g: [[0.01, 0.3], [1, 0]] });
    layer({ buf: "white", at: 2.3, dur: 0.6, type: "highpass", f: [3000, 2000], g: [[0.1, 0.06], [1, 0]], echo: 0.3 }); // vapour hissing out
    [2.2, 2.5, 2.8].forEach((t, i) => wtone(i === 2 ? 1760 : 1320, 0.09, { type: "sine", vol: 0.05, at: t }));
  },
  /** Each missile has its own voice; the heavy ones are longer and deeper, and you feel them. */
  launch(w) {
    if (w === "ghost") { rocket({ dur: 2.6, gain: 0.3, deep: 0.8, crackle: 0, away: 0.2 }); return; } // a hush
    if (w === "hyper") { rocket({ dur: 2, gain: 0.8, deep: 1.4, crackle: 0.6, away: 0.6 }); layer({ buf: "white", at: 0.7, dur: 0.18, type: "highpass", f: [4000, 2500], g: [[0.005, 0.5], [1, 0]], echo: 0.8 }); sub({ at: 0.7, dur: 0.5, f: [70, 35], g: [[0.005, 0.4], [1, 0]] }); sub({ at: 0.2, dur: 1.2, f: [400, 2600], g: [[0.2, 0.025], [1, 0]], type: "sawtooth", lp: 3000 }); return; } // gone with a sonic crack
    if (w === "cruise") { rocket({ dur: 1.6, gain: 0.7, crackle: 0.7, away: 0.3 }); sub({ at: 1, dur: 3, f: [520, 900, 760], g: [[0.2, 0.04], [0.7, 0.035], [1, 0]], type: "sawtooth", lp: 1600, echo: 0.3 }); layer({ buf: "white", at: 1, dur: 3, type: "bandpass", q: 1.2, f: [1800, 2600, 1500], g: [[0.2, 0.1], [1, 0]], pan: [0, 0.5] }); return; } // the booster, then the jet
    if (w === "meteor") { rocket({ dur: 6, gain: 1.25, deep: 0.7, crackle: 1.3, away: 0.3 }); layer({ buf: "white", at: 0.4, dur: 5, type: "highpass", f: [2500, 4000], g: [[0.2, 0.08], [1, 0]], echo: 0.3 }); rumble("sound/thunder-far.mp3", { rate: 0.55, gain: 0.35, lp: 300 }); return; }
    if (w === "flood") { rocket({ dur: 5.5, gain: 1.2, deep: 0.75, crackle: 1.1, away: 0.3 }); layer({ buf: "brown", at: 0.3, dur: 4.5, type: "bandpass", q: 0.4, f: [300, 1200, 400], g: [[0.2, 0.3], [1, 0]], echo: 0.5 }); rumble("sound/thunder-far2.mp3", { rate: 0.58, gain: 0.3, lp: 320 }); return; } // like a sea wave rising
    if (w === "thunder" || w === "storm" || w === "quake") { rocket({ dur: 5, gain: 1.1, deep: 0.8, crackle: 1.1 }); return; }
    if (w === "missile2") { rocket({ dur: 4.4, gain: 0.95, deep: 0.9 }); return; }
    rocket({ dur: 3.6, gain: 0.85 });
  },
  drone() { wtone(180, 1.8, { type: "sawtooth", vol: 0.025, slide: 60 }); wtone(185, 1.8, { type: "sawtooth", vol: 0.02, slide: 70 }); },
  /** It goes over: louder as it comes, a fall in pitch as it passes, from one side to the other. */
  whoosh(w) {
    if (w === "ghost") { layer({ buf: "brown", dur: 1.6, f: [500, 300], g: [[0.6, 0.1], [1, 0]], pan: [-0.5, 0.5], echo: 0.2 }); return; } // nearly silent
    if (w === "hyper") { layer({ buf: "white", dur: 0.4, type: "highpass", f: [7000, 2500], g: [[0.05, 0.35], [1, 0]], pan: [-0.6, 0.6], echo: 0.6 }); return; } // gone before you hear it
    if (w === "meteor") { sub({ dur: 2.2, f: [2600, 280], g: [[0.5, 0.05], [0.95, 0.06], [1, 0]], type: "sine", echo: 0.4 }); layer({ buf: "crackle", dur: 2.2, type: "highpass", f: [1200, 800], g: [[0.7, 0.4], [1, 0]], pan: [-0.4, 0.2], echo: 0.4 }); layer({ buf: "brown", dur: 2.2, f: [300, 1200], g: [[0.8, 0.6], [1, 0]], echo: 0.4 }); return; } // a burning stone falling
    if (w === "cruise") { sub({ dur: 2.4, f: [980, 1060, 620], g: [[0.55, 0.05], [1, 0]], type: "sawtooth", lp: 1800, echo: 0.3 }); layer({ buf: "white", dur: 2.4, type: "bandpass", q: 1, f: [2600, 3200, 900], g: [[0.55, 0.18], [1, 0]], pan: [-0.7, 0.7] }); return; } // a jet passing low
    const big = w === "flood" || w === "thunder" || w === "storm" || w === "quake";
    layer({ buf: "white", dur: 1.8, type: "bandpass", q: 1.1, f: [1500, 3400, 600], g: [[0.6, big ? 0.28 : 0.2], [1, 0]], pan: [-0.7, 0.7], echo: 0.5 });
    layer({ buf: "brown", dur: 1.8, f: [300, 1000, 300], g: [[0.6, big ? 0.6 : 0.35], [1, 0]], pan: [-0.5, 0.5], echo: 0.4 });
  },
  /** The air defence fires: a short sharp rocket. */
  intercept() { rocket({ dur: 1.6, gain: 0.55, deep: 1.3, crackle: 0.8, away: -0.5 }); },
  /** The two meet in the air: a hard crack high up and a rumble with no thud in it. */
  airBurst() { layer({ buf: "white", dur: 0.1, type: "highpass", f: [2500, 1200], g: [[0.002, 0.6], [1, 0]], echo: 0.9 }); layer({ buf: "white", dur: 1.2, f: [2500, 200], g: [[0.004, 0.6], [0.2, 0.25], [1, 0]], echo: 0.8 }); rumble("sound/thunder-far.mp3", { rate: 0.95, gain: 0.45, lp: 1200 }); },
  /** The hit. The destructive ones shake the whole phone. */
  boom(w) {
    if (w === "meteor") { blastSound({ size: 2.4, bright: 0.6 }); layer({ buf: "crackle", at: 0.3, dur: 3, f: [4000, 1200], g: [[0.1, 0.35], [1, 0]], echo: 0.5 }); return; } // and the burning stones falling
    if (w === "flood") { blastSound({ size: 2.1 }); layer({ buf: "white", at: 0.25, dur: 3.2, type: "bandpass", q: 0.5, f: [1600, 600, 300], g: [[0.15, 0.3], [1, 0]], echo: 0.6 }); return; } // and a wash of spray
    if (w === "storm" || w === "quake") { blastSound({ size: 1.9 }); return; }
    if (w === "thunder") { blastSound({ size: 1.6 }); return; }
    if (w === "hyper") { blastSound({ size: 1, bright: 1 }); return; }
    if (w === "ghost" || w === "cruise") { blastSound({ size: 0.9, bright: 0.3 }); return; }
    if (w === "drone" || w === "drone2") { blastSound({ size: 0.55, bright: 0.4 }); return; }
    blastSound({ size: w === "missile2" ? 1.1 : 0.85 });
  },
  ok() { [784, 1047].forEach((f, i) => wtone(f, 0.14, { type: "triangle", vol: 0.05, at: i * 0.1 })); }
};

// the theme starts with the first touch (phones only let sound start after one) and keeps playing
addEventListener("pointerdown", () => { if (!warTheme.src && !warTheme.starting) { warTheme.starting = true; warMusic.play().finally(() => { warTheme.starting = false; }); } }, { passive: true });
