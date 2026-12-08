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
// the launch films (js/ui-war.js filmScene) play through this same audio: it may already play, and the sound setting holds
// Each film gets its own channel on it: its output goes to the film's gain, and every sound it starts is noted, so when the
// film ends (or is skipped) all its sounds stop at once and nothing of it keeps playing or holding memory (a looping motor
// left running after a skipped film, film after film in a war, filled the phone's memory and the page started again).
let filmBus = null;
globalThis.RAFAYA_AUDIO = () => {
  const a = ac();
  if (!filmBus) {
    const out = a.createGain(), nodes = [];
    out.connect(a.destination);
    const ctx = new Proxy(a, {
      get(t, k) {
        if (k === "destination") return out;
        const v = t[k];
        if (typeof v !== "function") return v;
        if (k === "createBufferSource" || k === "createOscillator" || k === "createConstantSource") return (...x) => { const n = v.apply(t, x); nodes.push(n); return n; };
        return v.bind(t);
      }
    });
    filmBus = { out, nodes, ctx };
  }
  return { ac: filmBus.ctx, on };
};
/** The film is over: every sound it started stops, and its channel is cut. */
export function filmAudioEnd() {
  const b = filmBus; filmBus = null; if (!b) return;
  for (const n of b.nodes) { try { n.stop(); } catch { /* already stopped */ } try { n.disconnect(); } catch { /* fine */ } }
  try { b.out.disconnect(); } catch { /* fine */ }
}
let filmOn = false;
/** While a launch film plays: the war theme (it loops) and the town's wind and rain go quiet, then come back. */
export function filmSound(onFilm) {
  filmOn = !!onFilm;
  try {
    const t = ac().currentTime;
    if (warTheme.gain) { const g = warTheme.gain.gain; g.cancelScheduledValues(t); g.setTargetAtTime(filmOn ? 0.0001 : Math.max(0.001, warVol * 0.9), t, 0.25); }
    if (amb && filmOn) { amb.wind.gain.setTargetAtTime(0, t, 0.3); amb.rain.gain.setTargetAtTime(0, t, 0.3); }
  } catch { /* no audio */ }
}
/** The sea along a moving hull and in its wake (the port's ships): soft, only while a ship sails near the camera. level 0 … 1. */
let sea = null, seaLast = 0;
export const seaWash = {
  update(level) {
    if (!on || filmOn) level = 0;
    if (!sea && level <= 0) return;
    if (sea && Math.abs(level - seaLast) < 0.03) return; // called every frame: the gain is only re-aimed when the level really moves
    seaLast = level;
    try {
      const a = ac();
      if (!sea) { // the water made here: soft noise in the middle of the hearing, coming and going like small waves on the hull
        const src = a.createBufferSource(); src.buffer = noiseBuffer(a); src.loop = true;
        const f = a.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 520; f.Q.value = 0.8;
        const hi = a.createBiquadFilter(); hi.type = "highpass"; hi.frequency.value = 160;
        const g = a.createGain(); g.gain.value = 0; const wave = a.createGain(); wave.gain.value = 1;
        const lfo = a.createOscillator(), lg = a.createGain(); lfo.frequency.value = 0.38; lg.gain.value = 0.35; lfo.connect(lg).connect(wave.gain); lfo.start();
        src.connect(hi).connect(f).connect(wave).connect(g).connect(a.destination); src.start();
        sea = { g };
      }
      sea.g.gain.setTargetAtTime(0.05 * Math.max(0, Math.min(1, level)), a.currentTime, 0.6);
    } catch { /* no audio */ }
  }
};
export const ambience = {
  /** Call a few times a second with what is going on. */
  update({ playing, night, raining, season, dusty }) {
    if (!on || !playing || filmOn) { if (amb) { const t = ctx.currentTime; amb.wind.gain.setTargetAtTime(0, t, 0.3); amb.rain.gain.setTargetAtTime(0, t, 0.3); } return; }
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
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(filmOn ? 0.0001 : Math.max(0.001, warVol * 0.9), t + 2.5);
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
/** A curve over [t, t + dur]: evenly spaced values in straight lines. */
function curve(param, vals, t, dur) {
  const v = Array.isArray(vals) ? vals : [vals];
  param.cancelScheduledValues(t); param.setValueAtTime(v[0], t);
  for (let i = 1; i < v.length; i++) param.linearRampToValueAtTime(v[i], t + (dur * i) / (v.length - 1));
}
const warLive = () => on && warOn;
/**
 * One real recording (vendor/sound/war-*.mp3, CC0: see vendor/ASSETS-LICENSE.txt) through the war mixer:
 * at (s from now), rate (slower = deeper and bigger; a list = a pitch that moves, like a missile passing),
 * gain, lp/hp (Hz), pan (a list = moving across), dur (cut and faded there), echo (how much goes to the desert echo).
 */
function sample(name, { at = 0, rate = 1, gain = 1, lp = 0, hp = 0, pan = 0, dur = 0, fadeIn = 0, echo = 0.35, loop = false } = {}) {
  if (!warLive()) return;
  const want = ac().currentTime + at;
  recording(`sound/${name}.mp3`).then((buf) => {
    if (!buf || !warLive()) return;
    try {
      const { a, dry, verb } = bus(), t = Math.max(a.currentTime, want), src = a.createBufferSource();
      src.buffer = buf; src.loop = loop;
      const len = dur || (buf.duration / (Array.isArray(rate) ? Math.min(...rate) : rate));
      curve(src.playbackRate, rate, t, len);
      let x = src;
      if (lp) { const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp; x.connect(f); x = f; }
      if (hp) { const f = a.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp; x.connect(f); x = f; }
      const g = a.createGain();
      g.gain.setValueAtTime(fadeIn ? 0 : gain, t); if (fadeIn) g.gain.linearRampToValueAtTime(gain, t + fadeIn);
      if (dur) { g.gain.setValueAtTime(gain, t + Math.max(fadeIn, dur * 0.6)); g.gain.linearRampToValueAtTime(0, t + dur); }
      x.connect(g); x = g;
      if (a.createStereoPanner) { const p = a.createStereoPanner(); curve(p.pan, pan, t, len); x.connect(p); x = p; }
      x.connect(dry); if (echo) { const e = a.createGain(); e.gain.value = echo; x.connect(e).connect(verb); }
      src.start(t); src.stop(t + len + 0.05);
    } catch { /* no audio */ }
  });
}
/** The punch you feel in a blast (a low tone under the recording, never heard alone). */
function punch(at = 0, size = 1) {
  if (!warLive()) return;
  try {
    const { a, dry } = bus(), t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
    o.frequency.setValueAtTime(85, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.5 + size * 0.4);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6 * Math.min(1.4, size), t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6 + size * 0.5);
    o.connect(g).connect(dry); o.start(t); o.stop(t + 1.3 + size * 0.5);
  } catch { /* no audio */ }
}
/** The owner's thunder, as the far rumble after a blast: slowed (deeper) and darkened. */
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
// Every weapon has its own launch and its own blast (vendor/sound/war-l-<id>.mp3 and war-b-<id>.mp3): each one is
// mixed from CC0 recordings (see vendor/ASSETS-LICENSE.txt), so a cheap drone buzzes away and pops, and «النيزك» shakes the ground.
const WAR_IDS = ["drone", "drone2", "missile", "missile2", "quake", "storm", "thunder", "hyper", "ghost", "cruise", "flood", "meteor"];
const JET_SND = { spitb: "missile2", f15m: "missile", b52b: "thunder" }; // the planes' bombs sound like the nearest weapon
const wid = (w) => (WAR_IDS.includes(w) ? w : JET_SND[w] || "missile");
// how big each one feels: the punch you feel under the blast, the far thunder after it, and how loud it is
const WAR_SIZE = { drone: 0.4, drone2: 0.6, missile: 0.9, missile2: 1.2, quake: 2, storm: 1.9, thunder: 1.7, hyper: 1.1, ghost: 1, cruise: 1, flood: 2.2, meteor: 2.5 };
const WAR_GAIN = { drone: 0.75, drone2: 0.8, ghost: 0.55 };
const wtone = (...args) => { if (warOn) tone(...args); };
export const warSfx = {
  get on() { return warOn; },
  set(v) { warOn = v; try { localStorage.setItem("rafaya-war-sound", v ? "1" : "0"); } catch { /* fine */ } },
  /** The launcher getting ready: its motor hums while the erector rises, it locks, three beeps count down. */
  prep() {
    sample("war-roar", { rate: 2.4, gain: 0.18, lp: 900, dur: 2.1, fadeIn: 0.3, loop: true, echo: 0.15 });
    sample("war-thump", { at: 2.05, rate: 2.6, gain: 0.3, lp: 2500, echo: 0.2 }); // the lock
    [2.2, 2.5, 2.8].forEach((t, i) => wtone(i === 2 ? 1760 : 1320, 0.09, { type: "sine", vol: 0.05, at: t }));
  },
  /** The siren. */
  alarm() { sample("war-siren", { gain: 0.85, echo: 0.5 }); },
  /** The radar sees it: a ping. */
  radar() { sample("war-radar", { gain: 0.5, echo: 0.3 }); },
  /** Its own launch; the heavy ones you also feel. */
  launch(w) {
    const k = wid(w), size = WAR_SIZE[k];
    sample(`war-l-${k}`, { gain: WAR_GAIN[k] || 1, echo: 0.5, pan: [0, 0.35] });
    if (size >= 1.6) punch(0, size * 0.6);
  },
  /** A drone's motor as it lifts off (each drone its own). */
  drone(w) { const k = w === "drone2" ? "drone2" : "drone"; sample(`war-l-${k}`, { gain: WAR_GAIN[k], echo: 0.4, pan: [0, 0.4] }); },
  /** It goes over: higher as it comes and lower as it passes, from one side to the other. A drone buzzes over. */
  whoosh(w) {
    const k = wid(w);
    if (k === "drone" || k === "drone2") { sample(`war-l-${k}`, { rate: [1.08, 1.04, 0.9], gain: 0.35, dur: 2.2, fadeIn: 1, pan: [-0.7, 0.7], echo: 0.4 }); return; }
    const r = { ghost: 1.1, hyper: 1.5, cruise: 1.2, meteor: 0.7, flood: 0.8, thunder: 0.85, storm: 0.85, quake: 0.85 }[k] || 1;
    const g = k === "ghost" ? 0.15 : k === "meteor" || k === "flood" ? 0.8 : 0.55, d = k === "hyper" ? 0.8 : 2.2;
    sample("war-roar", { rate: [r * 1.2, r * 1.15, r * 0.8], gain: g, dur: d, fadeIn: d * 0.55, pan: [-0.7, 0.7], loop: true, echo: 0.45 });
    if (k === "meteor") sample("war-launch", { rate: 0.6, gain: 0.5, lp: 2000, echo: 0.5 }); // a burning stone falling
  },
  /** The air defence fires. */
  intercept() { sample("war-launch", { rate: 1.3, gain: 0.55, pan: [-0.3, -0.6], echo: 0.5 }); sample("war-thump", { rate: 1.4, gain: 0.35, echo: 0.4 }); },
  /** The two meet in the air: a hard crack high up and a far rumble. */
  airBurst() { sample("war-blast-air", { gain: 0.85, echo: 0.8 }); rumble("sound/thunder-far.mp3", { at: 0.1, rate: 0.95, gain: 0.35, lp: 1200 }); },
  /** Its own blast: the recording, the punch you feel and, for the big ones, the thunder rolling away. */
  boom(w) {
    const k = wid(w), size = WAR_SIZE[k];
    sample(`war-b-${k}`, { gain: WAR_GAIN[k] || 1, echo: 0.6 });
    punch(0, size);
    if (size >= 1.5) rumble("sound/thunder-near.mp3", { at: 0.2, rate: 0.8 - Math.min(0.2, size * 0.06), gain: 0.2 + size * 0.1, lp: 700 });
  },
  ok() { [784, 1047].forEach((f, i) => wtone(f, 0.14, { type: "triangle", vol: 0.05, at: i * 0.1 })); }
};

// the war recordings are made ready at the first touch, so the first launch is not silent while they load
export const WAR_RECS = ["war-thump", "war-launch", "war-roar", "war-blast-air", "war-siren", "war-radar", ...WAR_IDS.flatMap((w) => [`war-l-${w}`, `war-b-${w}`])];
addEventListener("pointerdown", () => { if (warOn && on) for (const n of WAR_RECS) recording(`sound/${n}.mp3`); }, { passive: true, once: true });
// the theme starts with the first touch (phones only let sound start after one) and keeps playing
addEventListener("pointerdown", () => { if (!warTheme.src && !warTheme.starting) { warTheme.starting = true; warMusic.play().finally(() => { warTheme.starting = false; }); } }, { passive: true });
