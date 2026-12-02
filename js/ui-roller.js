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
  let frame = 0, idle = 0;
  box.addEventListener("scroll", () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; mark(); });
    clearTimeout(idle); idle = setTimeout(settle, 180);
  }, { passive: true });
  if ("onscrollend" in box) box.addEventListener("scrollend", () => { clearTimeout(idle); settle(); });
  // a tap: on the middle one it opens (a copy taps its real button); on another it comes to the middle
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !box.contains(b)) return;
    if (b !== middle()) { e.preventDefault(); e.stopImmediatePropagation(); to(b); return; }
    if (b._real) { e.preventDefault(); e.stopImmediatePropagation(); b._real.click(); }
  }, true);
  if (!vertical) box.addEventListener("wheel", (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); box.scrollBy({ left: e.deltaY, behavior: "auto" }); } }, { passive: false });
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
