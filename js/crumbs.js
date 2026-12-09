// The crumbLast moment before the page went (the owner, 8 Dec 2026: «حاره ابو النار» on an iPhone 17, as an app from the home
// screen, saw the game start again as his missiles flew, and nobody could tell why).
// The phone keeps a short note of what the game is doing, written as it goes: the scene, the sheet, the drawing quality,
// losses of the 3D drawing, the crumbLast script errors. A page that is closed, sent to the background or started again by the
// game itself marks the note as ended well. If the next start finds it not ended well, the page was cut off in the middle
// (the phone closed it): the note goes to the server once, for the owner's panel (🧯 الأعطال). Nothing personal is in it:
// the player's name comes from the signed request, as for a note to the developer.
import { VERSION } from "./version.js";

const CRUMB_KEY = "rafaya-last", CRUMB_Q = "rafaya-crash-q";
const crumbRead = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const crumbWrite = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked: the game goes on */ } };

const crumbApp = (() => { try { return !!(navigator.standalone || matchMedia("(display-mode: standalone)").matches); } catch { return false; } })();
const crumbIos = (navigator.userAgent.match(/OS (\d+)_(\d+)/) || []).slice(1, 3).join(".");
const CRUMB = {
  v: VERSION, start: Date.now(), t: Date.now(), phase: "start", sheet: "", scene: "", q: "", town: 0, lost: 0, back: 0, errs: [],
  app: crumbApp, ios: crumbIos || null, ua: navigator.userAgent.slice(0, 140), dpr: Math.round((devicePixelRatio || 1) * 100) / 100,
  screen: `${screen.width}x${screen.height}`, mem: navigator.deviceMemory || null, clean: false
};
let crumbLast = null;

/** What the last session left (read once, before this one writes over it). */
export function lastNote() { return crumbLast; }

let crumbGauge = null;
/** What the drawing holds now (geometries, textures, shader programs, draws, rubble pieces), noted with each write. */
export function crumbStats(f) { crumbGauge = f; }
function crumbPut() {
  CRUMB.t = Date.now(); const h = performance.memory?.usedJSHeapSize; if (h) CRUMB.heapMB = Math.round(h / 1048576);
  try { const g = crumbGauge?.(); if (g) CRUMB.gl = g; } catch { /* the drawing is not up yet */ }
  crumbWrite(CRUMB_KEY, CRUMB);
}

/** Note what the game is doing now: crumb({ phase: "launch" }), crumb({ sheet: "war" }) … */
export function crumb(o) { if (o.phase && o.phase !== CRUMB.phase) CRUMB.pt = Date.now(); Object.assign(CRUMB, o); if (!document.hidden) CRUMB.clean = false; crumbPut(); } // in the background a close is the phone's right, not a fault

/** Count something in the note (a lost 3D drawing …). */
export function crumbAdd(k) { CRUMB[k] = (CRUMB[k] || 0) + 1; if (!document.hidden) CRUMB.clean = false; crumbPut(); }

/** The game starts the page again by itself (an update, a setting, a lost drawing): an end, but a known one. */
export function crumbEnd(why) { CRUMB.clean = true; CRUMB.why = why; crumbPut(); }

/** A report waiting to be sent (kept on the phone, the newest five, until a signed-in moment). */
export function crumbQueue() { return crumbRead(CRUMB_Q) || []; }
export function crumbSent(n) { crumbWrite(CRUMB_Q, crumbQueue().slice(n)); }
function crumbPush(kind, data) { crumbWrite(CRUMB_Q, [...crumbQueue(), { kind, at: Date.now(), data }].slice(-5)); }

(() => {
  crumbLast = crumbRead(CRUMB_KEY);
  // cut off in the middle: written within the last three minutes, never marked as ended well
  // only real faults (the owner, 8 Dec 2026): a script error, or a page that fell while played and came straight back;
  // not the phone closing a game that was sent to the background (it had been there: «why»), or one opened again much later
  const gap = Date.now() - (crumbLast?.t || 0), fault = crumbLast?.errs?.length || (gap < 15000 && !crumbLast?.why);
  if (crumbLast && !crumbLast.clean && gap < 180000 && fault) crumbPush("crash", { ...crumbLast, gap });
  else if (crumbLast?.why === "gl") crumbPush("glreload", crumbLast);
  crumbPut();
  setInterval(() => { if (!document.hidden) crumbPut(); }, 4000);
  addEventListener("pagehide", () => crumbEnd("pagehide"));
  document.addEventListener("visibilitychange", () => { if (document.hidden) { CRUMB.back++; crumbEnd("hidden"); } else crumb({}); });
  const crumbErr = (msg) => { msg = String(msg || "").slice(0, 300); if (!msg || CRUMB.errs.includes(msg)) return; CRUMB.errs = [...CRUMB.errs, msg].slice(-5); crumbPut(); };
  addEventListener("error", (e) => crumbErr(`${e.message || "error"} @${String(e.filename || "").split("/").pop()}:${e.lineno || 0}`));
  // where it came from too (the owner, 9 Dec 2026: one town's «readonly property» showed no place): the first frames, file:line only
  const crumbWhere = (err) => String(err?.stack || "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 3)
    .map((l) => { const m = l.match(/^(?:at )?(?:([\w$.<>*]+)(?=[@ ]))?[@( ]*.*?([\w.-]+\.(?:js|html))(?:\?[^:]*)?:(\d+)(?::(\d+))?/); return m ? `${m[1] ? m[1] + "@" : ""}${m[2]}:${m[3]}:${m[4] || 0}` : ""; }).filter(Boolean).join(" < ");
  addEventListener("unhandledrejection", (e) => { const w = crumbWhere(e.reason); crumbErr(`promise: ${e.reason?.message || e.reason}${w ? ` @${w}` : ""}`); });
})();
