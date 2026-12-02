// «أزرار السحب» (the owner, 2 Dec 2026, from his own sketch): the side buttons and the build bar turn like a wheel,
// fast and free like a phone's own scrolling. Three show at a time; the one in the middle is the chosen one and opens
// with a tap; a tap on another brings it to the middle. The real buttons sit in the middle set, with a copy of the set
// before and after (copies carry no ids: a tap on a copy taps its real button), so a fling runs on and on; once the
// wheel is still, it is moved by one whole set, which shows nothing, back to the real buttons.
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function makeRoller(box, { vertical, keep = "" } = {}) {
  if (!box || box.dataset.roller) return null;
  box.dataset.roller = "1";
  box.classList.add("roller", vertical ? "roller-v" : "roller-h");
  let real = [], copies = [];
  const shown = (b) => getComputedStyle(b).display !== "none";
  const all = () => [...box.children].filter((b) => b.matches("button") && shown(b));
  const realShown = () => real.filter(shown);
  const copyOf = (b) => {
    const c = b.cloneNode(true);
    c.removeAttribute("id"); c.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
    c.dataset.copy = "1"; c.tabIndex = -1; c._real = b; c.classList.remove("r-on");
    return c;
  };
  const build = () => {
    copies.forEach((c) => c.remove()); copies = [];
    real = [...box.children].filter((b) => b.matches("button") && !b.dataset.copy);
    const before = real.map(copyOf), after = real.map(copyOf);
    box.prepend(...before); box.append(...after); copies = [...before, ...after];
  };
  // a real button changed (a count, a dot, «on»): its copies follow
  const watch = new MutationObserver((muts) => {
    const changed = new Set();
    for (const m of muts) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement, b = el?.closest?.("button");
      if (b && real.includes(b) && !(m.type === "attributes" && m.attributeName === "class" && el === b)) changed.add(b);
    }
    for (const b of changed) for (const c of copies.filter((x) => x._real === b)) { const n = copyOf(b); c.replaceWith(n); copies[copies.indexOf(c)] = n; }
  });
  const size = () => (vertical ? box.clientHeight : box.clientWidth);
  const center = (b) => (vertical ? b.offsetTop + b.offsetHeight / 2 : b.offsetLeft + b.offsetWidth / 2);
  const pos = () => (vertical ? box.scrollTop : box.scrollLeft);
  const middle = () => {
    const mid = pos() + size() / 2; let best = null, d = Infinity;
    for (const b of all()) { const x = Math.abs(center(b) - mid); if (x < d) { d = x; best = b; } }
    return best;
  };
  const to = (b, smooth = true) => {
    if (!b) return;
    box.scrollTo({ [vertical ? "top" : "left"]: center(b) - size() / 2, behavior: smooth && !reduced() ? "smooth" : "auto" });
  };
  let active = null;
  const mark = () => {
    const b = middle(); if (b === active) return;
    active?.classList.remove("r-on"); b?.classList.add("r-on"); active = b;
  };
  // still again: from a copy back to its real button, one whole set away (the same picture, so nothing moves)
  const settle = () => { const b = middle(); if (b?._real) to(b._real, false); mark(); };
  box.addEventListener("scroll", () => mark(), { passive: true });
  // the wheel's own spin (the owner: «يالفيت يلف لين يوقف من نفسه»): the finger drags it, a flick throws it, and it
  // turns on, slower and slower, until it stops by itself on a button. While it turns it keeps to the middle set by
  // whole sets (the same picture), so it never reaches an end.
  const setLen = () => { const r = realShown(); if (r.length < 2) return 0; return Math.abs(center(r.at(-1)) - center(r[0])) * r.length / (r.length - 1); };
  // the wheel's place is a number that runs on without end; on screen it is shown within the middle set (the same picture)
  let p = 0;
  const show = (v) => {
    p = v;
    const L = setLen(), first = realShown()[0];
    let q = v;
    if (L && first) { const lo = center(first) - size() / 2 - L / 2; q = lo + ((((v - lo) % L) + L) % L); }
    if (vertical) box.scrollTop = q; else box.scrollLeft = q;
  };
  const stepOf = () => { const r = realShown(); return r.length > 1 ? setLen() / r.length : 50; };
  const centerOff = () => { const f = realShown()[0]; return f ? center(f) - size() / 2 : 0; };
  let spin = 0, drag = null, moved = false;
  const stop = () => { cancelAnimationFrame(spin); spin = 0; };
  // a flick: thrown far and fast, slowing at the end, landing exactly on a button (like a phone's own scrolling)
  const fling = (vel) => {
    const s = stepOf(), c = centerOff(), start = p;
    let target = start + vel * 420;
    target = c + Math.round((target - c) / s) * s;
    const dist = target - start, t0 = performance.now(), T = 300 + Math.min(900, Math.abs(dist) * 0.9);
    stop();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / T), e = 1 - Math.pow(1 - k, 3);
      show(start + dist * e); mark();
      if (k < 1) spin = requestAnimationFrame(step); else { spin = 0; settle(); }
    };
    spin = requestAnimationFrame(step);
  };
  const at = (e) => (vertical ? e.clientY : e.clientX);
  box.addEventListener("pointerdown", (e) => {
    stop(); moved = false; p = pos();
    drag = { id: e.pointerId, start: at(e), from: p, pts: [[performance.now(), at(e)]] };
  });
  box.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = at(e) - drag.start;
    if (!moved && Math.abs(d) < 6) return;
    if (!moved) { moved = true; try { box.setPointerCapture(e.pointerId); } catch { /* fine */ } }
    show(drag.from - d); mark();
    drag.pts.push([performance.now(), at(e)]); if (drag.pts.length > 5) drag.pts.shift();
  });
  const release = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const pts = drag.pts, now = performance.now(); drag = null;
    if (!moved) return;
    const a = pts.find((q) => now - q[0] < 90) || pts[0], b = pts.at(-1);
    const vel = b[0] > a[0] ? -(b[1] - a[1]) / (b[0] - a[0]) : 0;
    fling(Math.abs(vel) > 0.05 ? vel * 1.6 : 0);
  };
  box.addEventListener("pointerup", release); box.addEventListener("pointercancel", release); box.addEventListener("lostpointercapture", release);
  // a tap: on the middle one it opens (a copy taps its real button); on another it comes to the middle; a drag is no tap
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (moved) { e.preventDefault(); e.stopImmediatePropagation(); moved = false; return; }
    if (!b || !box.contains(b)) return;
    if (b !== middle()) { e.preventDefault(); e.stopImmediatePropagation(); stop(); to(b); setTimeout(settle, 320); return; }
    if (b._real) { e.preventDefault(); e.stopImmediatePropagation(); b._real.click(); }
  }, true);
  box.addEventListener("wheel", (e) => { e.preventDefault(); stop(); p = pos(); fling((vertical ? e.deltaY : (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX)) / 160); }, { passive: false });
  // «↑↓ اسحب» / «→← اسحب» by the wheel
  const hint = document.createElement("small");
  hint.className = "roller-hint"; hint.textContent = vertical ? "↑↓ اسحب" : "→← اسحب";
  document.body.append(hint);
  const place = () => {
    const r = box.getBoundingClientRect(), on = r.width > 0 && shown(box) && getComputedStyle(box).visibility !== "hidden";
    hint.hidden = !on; if (!on) return;
    hint.style.left = `${Math.round(r.left + r.width / 2 - hint.offsetWidth / 2)}px`;
    hint.style.top = `${Math.round(vertical ? r.bottom + 4 : r.top - hint.offsetHeight - 2)}px`;
  };
  addEventListener("resize", place); new ResizeObserver(place).observe(box); setInterval(place, 1000);
  const api = {
    /** The list was drawn again (the build bar): copies anew, back to the button with this key (data-cat). */
    refresh() {
      const k = keep && (active?._real || active)?.dataset?.[keep];
      watch.disconnect(); build(); active = null;
      watch.observe(box, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "style", "disabled"] });
      const list = realShown(), again = k ? list.find((x) => x.dataset[keep] === k) : null;
      requestAnimationFrame(() => { to(again || list[Math.floor(list.length / 2)], false); mark(); place(); });
    }
  };
  api.refresh();
  return api;
}
