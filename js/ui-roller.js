// «أزرار السحب» (the owner, 2 Dec 2026, from his own sketch): the side buttons and the build bar turn like a wheel.
// Three show at a time; the one in the middle is the chosen one and opens with a tap; a tap on another brings it to the
// middle; a swipe turns the wheel round and round (the buttons are moved from one end to the other, never copied, so
// their own ids and handlers stay as they are).
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function makeRoller(box, { vertical, keep = "" } = {}) {
  if (!box || box.dataset.roller) return null;
  box.dataset.roller = "1";
  box.classList.add("roller", vertical ? "roller-v" : "roller-h");
  const items = () => [...box.children].filter((b) => b.matches("button") && getComputedStyle(b).display !== "none");
  const pos = () => (vertical ? box.scrollTop : box.scrollLeft);
  const stride = () => { const r = items()[0]?.getBoundingClientRect(); return r ? (vertical ? r.height : r.width) : 1; };
  const size = () => (vertical ? box.clientHeight : box.clientWidth);
  // the button nearest the middle of the window
  const middle = () => {
    const list = items(), rb = box.getBoundingClientRect(), mid = vertical ? rb.top + rb.height / 2 : rb.left + rb.width / 2;
    let best = null, d = Infinity;
    for (const b of list) { const r = b.getBoundingClientRect(), c = vertical ? r.top + r.height / 2 : r.left + r.width / 2; if (Math.abs(c - mid) < d) { d = Math.abs(c - mid); best = b; } }
    return best;
  };
  const to = (b, smooth = true) => {
    if (!b) return;
    const off = vertical ? b.offsetTop - (size() - b.offsetHeight) / 2 : b.offsetLeft - (size() - b.offsetWidth) / 2;
    box.scrollTo({ [vertical ? "top" : "left"]: off, behavior: smooth && !reduced() ? "smooth" : "auto" });
  };
  let active = null, frame = 0;
  // smooth like a real wheel: each button shrinks and fades by its distance from the middle, every frame it moves
  const paint = () => {
    frame = 0;
    const list = items(), rb = box.getBoundingClientRect(), mid = vertical ? rb.top + rb.height / 2 : rb.left + rb.width / 2, s = stride() || 1;
    let best = null, bd = Infinity;
    for (const b of list) {
      const r = b.getBoundingClientRect(), c = vertical ? r.top + r.height / 2 : r.left + r.width / 2, d = Math.min(1.6, Math.abs(c - mid) / s);
      if (d < bd) { bd = d; best = b; }
      b.style.transform = `scale(${(1 - d * 0.12).toFixed(3)})`; b.style.opacity = (1 - d * 0.4).toFixed(3);
    }
    if (best !== active) { for (const x of list) x.classList.toggle("r-on", x === best); active = best; }
  };
  const mark = () => { if (!frame) frame = requestAnimationFrame(paint); };
  // the wheel turns on without end: near an end, a button moves from the far end to this one, and the scroll moves by
  // exactly one button with it, so nothing on screen jumps
  const shift = (n) => { if (vertical) box.scrollTop += n; else box.scrollLeft += n; };
  const recenter = () => {
    const list = items(), b = middle();
    if (!b || list.length < 5) return;
    let i = list.indexOf(b);
    const s = stride() + (parseFloat(getComputedStyle(box)[vertical ? "rowGap" : "columnGap"]) || 0);
    while (i < 2) { box.prepend(items().at(-1)); shift(s); i++; }
    while (i > list.length - 3) { box.append(items()[0]); shift(-s); i--; }
    mark();
  };
  let settle = 0;
  box.addEventListener("scroll", () => { mark(); clearTimeout(settle); settle = setTimeout(recenter, 90); const i = items().indexOf(middle()); if (i <= 0 || i >= items().length - 1) recenter(); }, { passive: true });
  if ("onscrollend" in box) box.addEventListener("scrollend", recenter);
  // a tap on a button not in the middle brings it there (it does not open it)
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !box.contains(b) || b === middle()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    to(b);
  }, true);
  if (!vertical) box.addEventListener("wheel", (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); box.scrollBy({ left: Math.sign(e.deltaY) * stride(), behavior: "smooth" }); } }, { passive: false });
  // «↕ اسحب» / «↔ اسحب» by the wheel
  const hint = document.createElement("small");
  hint.className = "roller-hint"; hint.textContent = vertical ? "↑↓ اسحب" : "→← اسحب";
  document.body.append(hint);
  const place = () => {
    const r = box.getBoundingClientRect(), shown = r.width > 0 && getComputedStyle(box).display !== "none" && getComputedStyle(box).visibility !== "hidden";
    hint.hidden = !shown;
    if (!shown) return;
    if (vertical) { hint.style.left = `${Math.round(r.left + r.width / 2 - hint.offsetWidth / 2)}px`; hint.style.top = `${Math.round(r.bottom + 4)}px`; }
    else { hint.style.left = `${Math.round(r.left + r.width / 2 - hint.offsetWidth / 2)}px`; hint.style.top = `${Math.round(r.top - hint.offsetHeight - 2)}px`; }
  };
  addEventListener("resize", place); new ResizeObserver(place).observe(box); setInterval(place, 1000);
  const api = {
    /** Back to the button with this key (data-cat) after the list was drawn again, else the middle. */
    refresh() {
      const list = items(); if (!list.length) return;
      const k = keep && active?.dataset?.[keep], again = k ? list.find((x) => x.dataset[keep] === k) : null;
      active = null;
      requestAnimationFrame(() => { to(again || list[Math.floor(list.length / 2)], false); recenter(); });
    }
  };
  api.refresh();
  return api;
}
