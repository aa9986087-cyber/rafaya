// «الدولاب»: the side rail and the build bar turn like a wheel (the owner's design, 2 Dec 2026). The game's own buttons
// stay as they are (their ids, listeners, dots and counts); this only moves them. The middle one is the one a tap
// opens; a tap on another brings it to the middle; a flick keeps turning and slows down little by little, then settles
// softly on an icon. A notification on an icon out of sight shows as a red tab at the wheel's end, pointing to it.
// Only transforms move (smooth on phones). Nothing here runs at load: main.js calls wheelUp once the page is built.

const WHEEL_BUZZ = (ms) => { try { navigator.vibrate?.(ms); } catch { /* no buzz on this phone */ } };
const wheelAr = (v) => String(v).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

/**
 * Turn a container's buttons into a wheel. box: the container; vertical: up and down (else left and right, the next
 * one coming in from the right); size: one item's size in px; badgeOf(button) → "" | text | "•" (its notification);
 * hotOf(button) → true when it must beat (an attack coming).
 */
export function makeWheel(box, { vertical, size, badgeOf, hotOf }) {
  box.classList.add("wheel-on", vertical ? "wheel-v" : "wheel-h");
  const tabUp = Object.assign(document.createElement("button"), { type: "button", className: "wheel-tab up" });
  const tabDown = Object.assign(document.createElement("button"), { type: "button", className: "wheel-tab down" });
  const ring = Object.assign(document.createElement("i"), { className: "wheel-ring" });
  box.append(ring);
  // the red tabs live outside the wheel (the wheel clips its icons to its frame), placed against it on every paint
  for (const t of [tabUp, tabDown]) { t.classList.add(vertical ? "wheel-tab-v" : "wheel-tab-h"); document.body.append(t); }
  const isItem = (el) => el !== ring && el !== tabUp && el !== tabDown && el.tagName === "BUTTON" && getComputedStyle(el).display !== "none";
  let tabFrame = 0, items = [], n = 0, s = size, pos = 0, vel = 0, mid = -1, raf = 0, last = 0, mode = "rest", target = 0;
  const view = () => (vertical ? box.clientHeight || 3 * s : box.clientWidth || 3 * s);
  const wrap = (v) => ((v % (n * s)) + n * s) % (n * s);
  const centre = () => (n ? ((Math.round(pos / s) % n) + n) % n : -1);
  /** The buttons showing now (the town's tools change with the world, the war, a state): kept on the same one. */
  function refresh(keep = true) {
    // renderCats replaces the children on every category change. Keep the brass
    // selection frame underneath the new buttons as well as the initial ones.
    if (ring.parentNode !== box) box.append(ring);
    const was = keep && mid >= 0 ? items[mid] : null, next = [...box.children].filter(isItem);
    if (keep && next.length === items.length && next.every((b, i) => b === items[i])) { paint(); return; } // the same buttons: nothing to move
    const key = was?.dataset.cat || was?.id;
    items = next; n = items.length;
    const on = items.findIndex((b) => b.classList.contains("on"));
    const previous = items.findIndex((b) => b === was || key && key === (b.dataset.cat || b.id));
    const i = on >= 0 ? on : Math.max(0, previous);
    pos = i * s; mid = -1; mode = "rest"; vel = 0;
    paint();
  }
  function paint() {
    if (!n) return;
    if (!vertical) {
      const nextSize = view() / 3;
      if (nextSize !== s) {
        const ratio = nextSize / s;
        pos *= ratio; target *= ratio; startPos *= ratio; vel *= ratio;
        s = nextSize;
      }
    }
    const half = n * s / 2, c = view() / 2;
    for (let i = 0; i < n; i++) {
      let o = wrap(i * s - pos); if (o > half) o -= n * s; // its distance from the middle, in px
      const d = o / s, el = items[i];
      if (Math.abs(d) > 2.4 && n > 3) { el.style.visibility = "hidden"; continue; }
      el.style.visibility = "";
      const p = c + o - s / 2, k = 1 - 0.14 * Math.min(1, Math.abs(d));
      el.style.transform = vertical ? `translate3d(0,${p.toFixed(2)}px,0) scale(${k.toFixed(3)})` : `translate3d(${p.toFixed(2)}px,0,0) scale(${k.toFixed(3)})`;
      el.style.opacity = (1 - 0.18 * Math.min(1.6, Math.abs(d))).toFixed(2);
    }
    const now = centre();
    if (now !== mid) { items[mid]?.classList.remove("mid"); items[now].classList.add("mid"); if (mid >= 0) WHEEL_BUZZ(3); mid = now; }
    if (mode === "rest" || ++tabFrame % 8 === 0) tabs();
  }
  /** The red tabs: a notification on an icon out of sight (above or below, or either side), how many, which way. */
  function tabs() {
    const half = n * s / 2, ups = [], downs = [];
    items.forEach((el, i) => {
      const b = badgeOf(el); if (!b) return;
      let o = wrap(i * s - pos); if (o > half) o -= n * s;
      if (Math.abs(o / s) > 1.4) (o < 0 ? ups : downs).push({ i, d: Math.abs(o), b, hot: hotOf(el) });
    });
    const put = (tab, list, arrow) => {
      tab.classList.toggle("on", list.length > 0); if (!list.length) return;
      list.sort((a, b) => a.d - b.d); tab._go = list[0].i; tab.classList.toggle("hot", list.some((x) => x.hot));
      const one = list[0].b === "•" ? "" : list[0].b;
      const text = `${arrow} ${wheelAr(list.length > 1 ? list.length : one)}`.trim();
      if (tab.textContent !== text) tab.textContent = text; // (only when it changes: the watcher below sees every change)
    };
    put(tabUp, ups, vertical ? "▲" : "◀"); put(tabDown, downs, vertical ? "▼" : "▶");
    const r = box.getBoundingClientRect(), shown = r.width > 0 && getComputedStyle(box).visibility !== "hidden" && !box.closest("[hidden]");
    for (const t of [tabUp, tabDown]) {
      if (!shown) { t.style.display = "none"; continue; }
      t.style.display = "";
      if (vertical) { t.style.left = `${r.left + r.width / 2}px`; t.style.top = t === tabUp ? `${r.top - 14}px` : `${r.bottom + 14}px`; }
      else { t.style.top = `${r.top}px`; t.style.left = t === tabUp ? `${r.left}px` : `${r.right}px`; }
    }
  }
  // the motion: a flick coasts and slows (friction), then a soft spring brings it to rest on an icon
  function frame(t) {
    const dt = Math.min(40, t - (last || t)) / 16.67; last = t;
    if (mode === "coast") {
      pos += vel * dt; vel *= Math.pow(0.955, dt);
      if (Math.abs(vel) < 0.6) { mode = "snap"; target = Math.round((pos + vel * 8) / s) * s; }
    }
    if (mode === "snap") {
      const f = target - pos; vel = vel * Math.pow(0.78, dt) + f * 0.09 * dt; pos += vel * dt;
      if (Math.abs(f) < 0.3 && Math.abs(vel) < 0.15) { pos = target; mode = "rest"; }
    }
    paint();
    if (mode === "coast" || mode === "snap") raf = requestAnimationFrame(frame); else { raf = 0; last = 0; }
  }
  const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  const goTo = (i) => { // the shortest way round
    let d = i - centre(); if (d > n / 2) d -= n; if (d < -n / 2) d += n;
    target = (Math.round(pos / s) + d) * s; mode = "snap"; vel = 0; run();
  };
  // the finger: a drag turns it; a tap on the middle one goes to the game (its own click), on another brings it here
  let start = 0, startPos = 0, moved = 0, hist = [], down = false, eat = false;
  const at = (e) => (vertical ? e.clientY : e.clientX);
  box.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".wheel-tab") || !n) return;
    down = true; eat = false; start = at(e); startPos = pos; moved = 0; hist = [[performance.now(), pos]];
    cancelAnimationFrame(raf); raf = 0; mode = "drag"; vel = 0;
  });
  box.addEventListener("pointermove", (e) => {
    if (!down) return;
    const d = at(e) - start; moved = Math.max(moved, Math.abs(d));
    if (moved > 6 && !box.hasPointerCapture?.(e.pointerId)) { try { box.setPointerCapture(e.pointerId); } catch { /* fine */ } eat = true; }
    if (!eat) return;
    pos = startPos - d; const now = performance.now(); hist.push([now, pos]); while (hist.length > 2 && now - hist[0][0] > 90) hist.shift();
    paint();
  });
  const up = (event) => {
    if (!down) return; down = false;
    if (!eat) { mode = "rest"; return; } // a tap: the click below decides
    const [t0, p0] = hist[0], [t1, p1] = hist[hist.length - 1];
    vel = t1 > t0 && event.type !== "pointercancel" && performance.now() - t1 < 100 ? (p1 - p0) / (t1 - t0) * 16.67 : 0;
    const cap = vertical ? 40 : 16; vel = Math.max(-cap, Math.min(cap, vel));
    mode = Math.abs(vel) > 0.6 ? "coast" : "snap"; if (mode === "snap") target = Math.round(pos / s) * s;
    run();
  };
  box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  // before the game's own click: after a drag nothing opens; a tap on a side icon only turns it to the middle
  box.addEventListener("click", (e) => {
    if (e.target.closest(".wheel-tab")) return;
    if (eat) { e.preventDefault(); e.stopImmediatePropagation(); eat = false; return; }
    const el = items.find((b) => b.contains(e.target)), i = items.indexOf(el);
    if (i >= 0 && i !== centre()) { e.preventDefault(); e.stopImmediatePropagation(); goTo(i); }
  }, true);
  for (const tab of [tabUp, tabDown]) tab.addEventListener("click", (e) => { e.stopPropagation(); if (tab._go != null) { goTo(tab._go); WHEEL_BUZZ(8); } });
  box.addEventListener("wheel", (e) => { if (!n) return; e.preventDefault(); vel += (vertical ? e.deltaY : e.deltaX || e.deltaY) * 0.06; mode = "coast"; run(); }, { passive: false });
  // keep up with the game: buttons shown or hidden, a bar drawn again, a dot or a count lit
  new MutationObserver((list) => {
    list = list.filter((m) => !tabUp.contains(m.target) && !tabDown.contains(m.target) && m.target !== ring && !(m.type === "attributes" && m.attributeName === "class" && m.target.parentElement === box)); // our own changes
    if (!list.length) return;
    if (list.some((m) => m.type === "childList" && [...m.addedNodes, ...m.removedNodes].some((x) => x !== ring && x !== tabUp && x !== tabDown && x.nodeType === 1 && x.tagName === "BUTTON"))) refresh();
    else tabs();
  }).observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });
  try { new ResizeObserver(() => paint()).observe(box); } catch { /* old browser */ }
  if (vertical && window.visualViewport) {
    let viewportFrame = 0;
    const updateTabs = () => {
      if (viewportFrame) return;
      viewportFrame = requestAnimationFrame(() => { viewportFrame = 0; tabs(); });
    };
    window.visualViewport.addEventListener("scroll", updateTabs);
    window.visualViewport.addEventListener("resize", updateTabs);
  }
  refresh(false);
  return { refresh, goTo, items: () => items };
}

/** The game's two wheels: the side rail (up and down) and the build bar (left and right). */
export function wheelUp() {
  const side = document.querySelector(".side"), cats = document.getElementById("cats");
  if (!side || !cats || side.classList.contains("wheel-on")) return;
  const lit = (b) => { const d = b.querySelector(".count:not([hidden])"); if (d && d.textContent.trim()) return d.textContent.trim(); return b.querySelector(".dot:not([hidden])") ? "•" : ""; };
  const rail = makeWheel(side, { vertical: true, size: 60, badgeOf: lit, hotOf: (b) => b.id === "warBtn" && (b.classList.contains("wr-hot") || !!b.querySelector(".dot:not([hidden])")) });
  makeWheel(cats, { vertical: false, size: 96, badgeOf: () => "", hotOf: () => false });
  // world-only buttons come and go with the world: the rail counts them again
  new MutationObserver(() => rail.refresh()).observe(document.body, { attributes: true, attributeFilter: ["class"] });
}
