// «أزرار السحب» (the owner, 2 Dec 2026, from his own sketch): the side buttons and the build bar turn like a wheel.
// Three show at a time; the one in the middle is the chosen one and opens with a tap; a tap on another brings it to the
// middle. The turning is the phone's own scrolling (the most precise and quickest to answer a finger), snapping to the
// buttons. The real buttons sit in the middle set with a copy of the set before and after (copies carry no ids: a tap
// on a copy taps its real button), so a swipe runs on; once still, the wheel moves by one whole set, which shows nothing,
// back to the real buttons. The measures are taken once, so a scroll frame reads no layout.
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function makeRoller(box, { vertical, keep = "" } = {}) {
  if (!box || box.dataset.roller) return null;
  box.dataset.roller = "1";
  box.classList.add("roller", vertical ? "roller-v" : "roller-h");
  let real = [], copies = [];
  const shown = (b) => getComputedStyle(b).display !== "none";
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
  // a real button changed (a count, a dot): its copies follow
  const watch = new MutationObserver((muts) => {
    const changed = new Set();
    for (const m of muts) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement, b = el?.closest?.("button");
      if (b && real.includes(b) && !(m.type === "attributes" && m.attributeName === "class" && el === b)) changed.add(b);
    }
    for (const b of changed) for (const c of copies.filter((x) => x._real === b)) { const n = copyOf(b); c.replaceWith(n); copies[copies.indexOf(c)] = n; }
    if (changed.size) { M.all = [...box.children].filter((b) => b.matches("button") && shown(b)); active = null; mark(); }
  });
  const size = () => (vertical ? box.clientHeight : box.clientWidth);
  const center = (b) => (vertical ? b.offsetTop + b.offsetHeight / 2 : b.offsetLeft + b.offsetWidth / 2);
  const pos = () => (vertical ? box.scrollTop : box.scrollLeft);
  const setPos = (v) => { if (vertical) box.scrollTop = v; else box.scrollLeft = v; };
  // the measures: the step between buttons, the place of the first real one, the length of a set
  const M = { n: 0, s: 50, c: 0, L: 0, list: [], all: [] };
  const measure = () => {
    const list = real.filter(shown); M.list = list; M.n = list.length;
    M.all = [...box.children].filter((b) => b.matches("button") && shown(b));
    if (M.n < 2) return;
    M.s = Math.abs(center(list.at(-1)) - center(list[0])) / (M.n - 1);
    M.c = center(list[0]) - size() / 2; M.L = M.s * M.n;
  };
  // which button is in the middle, by arithmetic: index k from the first real one (negative: the copies before)
  const kAt = () => Math.round((pos() - M.c) / M.s);
  let active = null;
  const mark = () => {
    if (M.n < 2) return;
    const b = M.all[kAt() + M.n] || null;
    if (b === active) return;
    active?.classList.remove("r-on"); b?.classList.add("r-on"); active = b;
  };
  // still: back from a copy to its real button, one whole set away (the same picture)
  let moving = false;
  const settle = () => {
    moving = false; measure(); // buttons may have shown or hidden since (the world's own ones)
    if (M.n < 2) return;
    const k = kAt();
    if (k < 0) setPos(pos() + M.L); else if (k >= M.n) setPos(pos() - M.L);
    mark();
  };
  let frame = 0, idle = 0;
  box.addEventListener("scroll", () => {
    if (!moving) { moving = true; measure(); }
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; mark(); });
    clearTimeout(idle); idle = setTimeout(settle, 120);
  }, { passive: true });
  if ("onscrollend" in box) box.addEventListener("scrollend", () => { clearTimeout(idle); settle(); });
  const to = (b, smooth = true) => { if (b) box.scrollTo({ [vertical ? "top" : "left"]: center(b) - size() / 2, behavior: smooth && !reduced() ? "smooth" : "auto" }); };
  // a tap: on the middle one it opens (a copy taps its real button); on another it comes to the middle
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !box.contains(b)) return;
    measure(); active = null; mark();
    if (b !== active) { e.preventDefault(); e.stopImmediatePropagation(); to(b); return; }
    if (b._real) { e.preventDefault(); e.stopImmediatePropagation(); b._real.click(); }
  }, true);
  if (!vertical) box.addEventListener("wheel", (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); box.scrollBy({ left: Math.sign(e.deltaY) * M.s, behavior: "smooth" }); } }, { passive: false });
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
  // first shown (the build bar waits hidden under the main menu), or resized: measured again, the chosen one in the middle
  const remeasure = () => { place(); const b = active?._real || active || M.list[Math.floor(M.n / 2)]; measure(); active = null; if (b && size()) { to(b, false); mark(); } };
  addEventListener("resize", remeasure); new ResizeObserver(remeasure).observe(box); setInterval(place, 1000);
  const api = {
    /** The list was drawn again (the build bar): copies anew, back to the button with this key (data-cat). */
    refresh() {
      const k = keep && (active?._real || active)?.dataset?.[keep];
      watch.disconnect(); build(); active = null;
      watch.observe(box, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "style", "disabled"] });
      requestAnimationFrame(() => requestAnimationFrame(() => {
        measure();
        const again = k ? M.list.find((x) => x.dataset[keep] === k) : null, b = again || M.list[Math.floor(M.n / 2)];
        to(b, false); mark(); place();
      }));
    }
  };
  api.refresh();
  return api;
}
