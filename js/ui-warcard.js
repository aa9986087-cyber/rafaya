// «بطاقة الحرب» (the owner, 4 Dec 2026): when a war ends, its numbers for both sides on one card that the mayor can
// share with people as a picture. The numbers come from the server (warserver.js warCard), kept on the war's end note.
import { $, ar, money, sheet } from "./main.js";
import { me } from "./ui-online.js";
import { toast } from "./ui-build.js";
import { sfx } from "./sound.js";
import { WEAPONS, WEAPON_IDS } from "./war.js";
import { iconImage } from "./icons.js";

/** An icon ready to draw on the picture (no emoji in it: the owner, 4 Dec 2026). */
const loadIcon = (e, color) => new Promise((res) => { const img = iconImage(e, color); if (img.complete && img.naturalWidth) { res(img); return; } img.onload = () => res(img); img.onerror = () => res(null); setTimeout(() => res(img.naturalWidth ? img : null), 1500); });

/** The card from my side: { mine, them, my, their, result: "win" | "loss" | "draw", prize, hours }. */
function cardView(card) {
  const myPlot = me()?.plot, flip = card.b.plot === myPlot;
  const mine = flip ? card.b : card.a, them = flip ? card.a : card.b;
  const zero = { fired: 0, landed: 0, stopped: 0, bhit: 0, flat: 0, dead: 0, hurt: 0, weapons: {}, hurtPct: 0 };
  const result = card.winner == null ? "draw" : card.winner === mine.plot ? "win" : "loss";
  return { mine, them, my: card.side?.[mine.plot] || zero, their: card.side?.[them.plot] || zero, result, prize: card.prize || 0, hours: Math.max(1, Math.round((card.end - card.start) / 3600000)) };
}
const RESULT = { win: ["🏆", "نصر", "انتصرت مدينتك"], loss: ["🏳️", "خسارة", "خسرت مدينتك"], draw: ["🤝", "تعادل", "انتهت بالتعادل"] };
/** The rows of the card: [label, mine, theirs] (each side's own numbers). */
function cardRows(v) {
  const pct = (n) => `${ar(Math.round(n * 10) / 10)}٪`;
  return [
    ["🚀 أطلقت", ar(v.my.fired), ar(v.their.fired)],
    ["💥 أصابت", ar(v.my.landed), ar(v.their.landed)],
    ["🛡️ صدّها الخصم", ar(v.my.stopped), ar(v.their.stopped)],
    ["🏚️ مباني ضربتها", ar(v.my.bhit), ar(v.their.bhit)],
    ["🧱 صارت ركام", ar(v.my.flat), ar(v.their.flat)],
    ["⚰️ وفيات سببتها", ar(v.my.dead), ar(v.their.dead)],
    ["🤕 إصابات سببتها", ar(v.my.hurt), ar(v.their.hurt)],
    ["📉 نسبة ضررها", pct(v.my.hurtPct), pct(v.their.hurtPct)]
  ];
}
const usedText = (w) => WEAPON_IDS.filter((k) => w?.[k]).map((k) => `${WEAPONS[k].icon} ${ar(w[k])}`).join("  ") || "—";

/** The card on the screen, with a button to share it. */
export function warCardSheet(card) {
  if (!card?.a) return;
  const v = cardView(card), [icon, word, line] = RESULT[v.result];
  sheet(`<div class="wcard r-${v.result}"><div class="wc-head"><span class="wc-ic">${icon}</span><small>بطاقة الحرب · ${word}</small>
      <h2>«${v.mine.town}» ضد «${v.them.town}»</h2><p>${line} · الحرب استمرت ${ar(v.hours)} ساعة${v.prize ? ` · 💰 الجائزة ${money(v.prize)} ريال` : ""}</p></div>
    <div class="wc-table"><div class="wc-row wc-top"><span></span><b>مدينتك</b><b>الخصم</b></div>
      ${cardRows(v).map(([l, a, b]) => `<div class="wc-row"><span>${l}</span><b>${a}</b><b>${b}</b></div>`).join("")}</div>
    <div class="wc-used"><small>أسلحتك: ${usedText(v.my.weapons)}</small><small>أسلحة الخصم: ${usedText(v.their.weapons)}</small></div>
    <div class="sheet-actions keep"><button class="btn go block" type="button" id="wcShare">📤 شارك البطاقة</button></div></div>`, "war-card");
  $("wcShare")?.addEventListener("click", () => { sfx.tap(); shareWarCard(card); });
}

/** The card as a picture (1080 × 1350), drawn here on the phone. */
async function drawWarCard(card) {
  const v = cardView(card), [icon, word, line] = RESULT[v.result];
  try { await Promise.all(['700 64px "El Messiri"', '800 40px "Almarai"', '700 36px "Almarai"'].map((f) => document.fonts.load(f))); } catch { /* the system font then */ }
  const W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), gold = "#f3cf7a", ink = "#fff3d6", dim = "rgba(246,231,200,.72)";
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#3a2814"); bg.addColorStop(1, "#140d07"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, 120, 10, W / 2, 120, 700); glow.addColorStop(0, v.result === "loss" ? "rgba(190,80,60,.35)" : "rgba(243,207,122,.38)"); glow.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(212,169,74,.7)"; g.lineWidth = 6; g.strokeRect(28, 28, W - 56, H - 56); g.lineWidth = 2; g.strokeRect(44, 44, W - 88, H - 88);
  g.direction = "rtl"; g.textAlign = "center"; g.textBaseline = "middle";
  const RL = (t) => `\u200F${t}\u200F`; // the quotes and numbers stay in Arabic order
  const text = (t, x, y, font, color) => { g.font = font; g.fillStyle = color; g.fillText(RL(t), x, y); };
  const fit = (t, x, y, size, max, color, fam = '"El Messiri", serif', weight = 700) => { let s = size; do { g.font = `${weight} ${s}px ${fam}`; s -= 2; } while (g.measureText(t).width > max && s > 20); g.fillStyle = color; g.fillText(RL(t), x, y); };
  const want = new Set([icon, "⚔️", ...cardRows(v).map(([l]) => l.split(" ")[0]), ...WEAPON_IDS.map((k) => WEAPONS[k].icon)]), pics = {};
  await Promise.all([...want].map(async (e) => { pics[e] = await loadIcon(e, e === icon || e === "⚔️" ? gold : "#f3cf7a"); }));
  const pic = (e, x, y, s) => { if (pics[e]) g.drawImage(pics[e], x - s / 2, y - s / 2, s, s); };
  pic(icon, W / 2, 150, 120);
  text(`بطاقة الحرب · ${word}`, W / 2, 262, '700 38px "Almarai", sans-serif', gold);
  { // the two towns with crossed swords between them (mine on the right)
    let s = 64; const sw = 56; do { g.font = `700 ${s}px "El Messiri", serif`; s -= 2; } while (g.measureText(v.mine.town).width + g.measureText(v.them.town).width + sw + 60 > W - 160 && s > 26);
    const a = g.measureText(v.mine.town).width, b = g.measureText(v.them.town).width, x0 = W / 2 + (a + b + sw + 60) / 2;
    g.fillStyle = ink; g.textAlign = "right"; g.fillText(RL(v.mine.town), x0, 345); pic("⚔️", x0 - a - 30 - sw / 2, 345, sw); g.fillText(RL(v.them.town), x0 - a - sw - 60, 345); g.textAlign = "center";
  }
  fit(`${line} · مدة الحرب ${ar(v.hours)} ساعة${v.prize ? ` · الجائزة ${money(v.prize)} ريال` : ""}`, W / 2, 420, 34, W - 160, dim, '"Almarai", sans-serif');
  // the table: the label on the right, then my number, then theirs
  const top = 490, rh = 72, colMine = 360, colThem = 170;
  g.fillStyle = "rgba(255,255,255,.06)"; g.fillRect(80, top - 46, W - 160, 70);
  text("مدينتك", colMine, top - 10, '800 34px "Almarai", sans-serif', gold); text("الخصم", colThem, top - 10, '800 34px "Almarai", sans-serif', gold);
  cardRows(v).forEach(([l, a, b], i) => {
    const y = top + 70 + i * rh, [e, ...words] = l.split(" ");
    if (i % 2 === 0) { g.fillStyle = "rgba(255,255,255,.035)"; g.fillRect(80, y - rh / 2, W - 160, rh); }
    pic(e, W - 130, y, 40);
    g.textAlign = "right"; text(words.join(" "), W - 170, y, '700 36px "Almarai", sans-serif', ink);
    g.textAlign = "center"; text(a, colMine, y, '800 44px "Almarai", sans-serif', "#ffd77a"); text(b, colThem, y, '800 44px "Almarai", sans-serif', ink);
  });
  // the weapons each side used: an icon and how many, in one line
  const used = (label, w, y) => {
    const list = WEAPON_IDS.filter((k) => w?.[k]), s = 34, font = '700 32px "Almarai", sans-serif'; g.font = font;
    const parts = [[`${label}:`, null], ...(list.length ? list.map((k) => [ar(w[k]), WEAPONS[k].icon]) : [["—", null]])];
    const width = parts.reduce((n, [t, e]) => n + g.measureText(t).width + (e ? s + 8 : 0) + 22, -22);
    let x = W / 2 + width / 2; g.textAlign = "right";
    for (const [t, e] of parts) {
      if (e) { pic(e, x - s / 2, y, s); x -= s + 8; }
      text(t, x, y, font, dim); x -= g.measureText(t).width + 22;
    }
    g.textAlign = "center";
  };
  const yU = top + 70 + 7 * rh + rh / 2 + 40;
  used("أسلحتك", v.my.weapons, yU);
  used("أسلحة الخصم", v.their.weapons, yU + 50);
  text("عالم الجوف · الرافعية", W / 2, H - 100, '700 40px "El Messiri", serif', gold);
  text(location.host || "rafaya", W / 2, H - 62, '400 24px "Almarai", sans-serif', dim);
  return new Promise((res) => c.toBlob(res, "image/png"));
}

/** Share the picture (the phone's share menu), or save it where sharing a file is not offered. */
export async function shareWarCard(card) {
  try {
    const blob = await drawWarCard(card);
    if (!blob) throw new Error("no picture");
    const v = cardView(card), file = new File([blob], "war-card.png", { type: "image/png" });
    const say = `${RESULT[v.result][0]} حرب «${v.mine.town}» ضد «${v.them.town}» بعالم الجوف`;
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: "بطاقة الحرب", text: say }); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "war-card.png"; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast("📥 انحفظت صورة البطاقة: شاركها من الصور", "goal");
  } catch (e) {
    if (e?.name === "AbortError") return; // the mayor closed the share menu
    toast("ما قدرت أجهز صورة البطاقة", "bad");
  }
}
