// «الفخامة» (the owner, 3 Dec 2026): the small touches that make the game feel rich. Money that comes in flies to the
// budget as gold coins and the number counts up; people that come show as a small blue arrow; the main menu gets a
// gold crest and drifting gold dust. Only looks: nothing here changes the town. The sheets, the toasts and the chat
// are restyled in css/style.css («الفخامة» block).

const LUX = { at: 0, money: null, pop: null, town: null };
const luxAr = (n) => Math.round(n).toLocaleString("en-US").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]); // as the cards write it
const luxCalm = () => matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** A small chip over a top card: «▲ ١٢٬٥٠٠». */
function luxChip(card, text, colour) {
  if (!card) return;
  const u = document.createElement("span");
  u.className = "lux-up"; u.textContent = text; if (colour) u.style.background = colour;
  card.append(u); card.classList.remove("lux-bump"); void card.offsetWidth; card.classList.add("lux-bump");
  setTimeout(() => u.remove(), 1700);
}
/** Gold coins from the middle of the screen to the budget card. */
function luxCoins(gain) {
  const card = document.getElementById("statMoney"), r = card?.getBoundingClientRect();
  if (!r || !r.width) return;
  const sx0 = innerWidth / 2, sy0 = innerHeight * 0.42, tx = r.left + r.width / 2 - 12, ty = r.top + r.height / 2 - 12;
  const f = document.createElement("div"); f.className = "lux-float"; f.textContent = `+${luxAr(gain)}`;
  f.style.left = `${sx0}px`; f.style.top = `${sy0 - 30}px`; document.body.append(f); setTimeout(() => f.remove(), 1500);
  const many = gain >= 50000 ? 9 : gain >= 10000 ? 6 : 4;
  for (let i = 0; i < many; i++) {
    const c = document.createElement("i"); c.className = "lux-coin"; c.textContent = "د"; document.body.append(c);
    const sx = sx0 - 12 + (Math.random() - 0.5) * 70, sy = sy0 + (Math.random() - 0.5) * 30;
    const mx = (sx + tx) / 2 + (Math.random() - 0.5) * 140, my = Math.min(sy, ty) + 60 + Math.random() * 60;
    const a = c.animate([
      { transform: `translate(${sx}px,${sy}px) scale(.3)`, opacity: 0 },
      { transform: `translate(${sx}px,${sy - 30}px) scale(1.1)`, opacity: 1, offset: 0.2 },
      { transform: `translate(${mx}px,${my}px) scale(.9)`, offset: 0.6 },
      { transform: `translate(${tx}px,${ty}px) scale(.45)`, opacity: 0.9 },
    ], { duration: 850 + i * 70, delay: i * 45, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" });
    a.onfinish = () => { c.remove(); if (i === many - 1) luxChip(card, `▲ ${luxAr(gain)}`); };
  }
}

/**
 * Called by refresh with the town shown now. Money up by a real sum (a sale, taxes, a reward) → coins; people up →
 * a blue arrow. Never on the first look at a town, on a visit, or when the town shown changes.
 */
export function luxWatch(S, visiting) {
  const same = LUX.town === S && !visiting;
  const dm = same && LUX.money != null ? S.money - LUX.money : 0, dp = same && LUX.pop != null ? S.pop - LUX.pop : 0;
  LUX.town = S; LUX.money = S.money; LUX.pop = S.pop;
  if (!same || luxCalm() || document.body.classList.contains("at-menu")) return;
  const now = performance.now();
  if (dm >= 2000 && now - LUX.at > 2500) { LUX.at = now; luxCoins(dm); }
  if (dp >= 5) luxChip(document.getElementById("statPop"), `▲ ${luxAr(dp)}`, "#2b78b5");
}

/** The main menu: a gold crest over the name and gold dust drifting up over the town. */
export function luxMenu() {
  const menu = document.getElementById("menu"), top = menu?.querySelector(".menu-top");
  if (!menu || !top || menu.querySelector(".lux-dust")) return;
  const crest = document.createElement("i"); crest.className = "lux-crest"; top.prepend(crest);
  const dust = document.createElement("div"); dust.className = "lux-dust";
  for (let i = 0; i < 24; i++) {
    const d = document.createElement("i");
    d.style.left = `${Math.random() * 100}%`; d.style.top = `${40 + Math.random() * 60}%`;
    d.style.animationDuration = `${6 + Math.random() * 8}s`; d.style.animationDelay = `${-Math.random() * 10}s`;
    d.style.setProperty("--k", (0.5 + Math.random()).toFixed(2));
    dust.append(d);
  }
  menu.prepend(dust);
}

/** A colour for each player in the chat, the same every time for the same name. */
const LUX_INKS = ["#2b78b5", "#2a8a5e", "#c0602a", "#7a4fb0", "#1f7a8c", "#b23a5a", "#8a6a14", "#3a6ab0"];
export function luxInk(name) {
  let h = 0; for (const ch of String(name || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return LUX_INKS[h % LUX_INKS.length];
}

/**
 * The glass sheets close by pulling them down (the owner: no ✕ on them, like the trial). A pull from the top of the
 * sheet, when it is not scrolled, follows the finger; far enough or fast enough and it closes through the game's own
 * close (the sheets that can't be closed, the update and the name fix, have no close and stay).
 */
export function luxPull() {
  const sheet = document.getElementById("sheet"), box = sheet?.querySelector(".sheet-box"), close = document.getElementById("sheetClose");
  if (!box || box.dataset.pull) return;
  box.dataset.pull = "1";
  const glass = () => !sheet.matches(".warroom, .castle, .wm-full") && !sheet.querySelector(".zero");
  let y0 = null, t0 = 0, dy = 0;
  box.addEventListener("touchstart", (e) => {
    y0 = null;
    if (!glass() || close.hidden || box.scrollTop > 0 || e.touches.length > 1) return;
    if (e.target.closest("input, textarea, select, .chat-list, [data-nopull]")) return;
    y0 = e.touches[0].clientY; t0 = performance.now(); dy = 0;
  }, { passive: true });
  box.addEventListener("touchmove", (e) => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy < 0 || box.scrollTop > 0) { y0 = null; box.style.transform = ""; return; } // a scroll up: the page's own
    box.style.transition = "none"; box.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  const end = () => {
    if (y0 == null) return;
    y0 = null; const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
    box.style.transition = "transform .25s cubic-bezier(.2,.9,.3,1)";
    if (dy > 110 || (fast && dy > 40)) { box.style.transform = "translateY(110%)"; setTimeout(() => close.click(), 170); setTimeout(() => { box.style.transform = ""; box.style.transition = ""; }, 520); }
    else { box.style.transform = ""; setTimeout(() => (box.style.transition = ""), 260); }
  };
  box.addEventListener("touchend", end); box.addEventListener("touchcancel", end);
}
