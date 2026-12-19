// «📤 انشر اللعبة» (the owner, 19 Dec 2026, with the 200 players' gift): a card with the game's QR, drawn on the phone,
// shared to any app the phone offers (the share sheet) or kept on the phone as a picture.
import { toast } from "./ui-build.js";

const GAME_URL = "https://rafaya.vamosx.workers.dev/";
const QR = "media/game-qr-v1.png"; // the QR of GAME_URL (made once; a new QR gets a new file name)
const SHARE_TEXT = "🏰 تعال العب معنا «الرافعية» وابنِ مدينتك في عالم الجوف ⚔️ حروب وتحالفات ودول، وأكثر من ٢٠٠ لاعب ينتظرونك. امسح الباركود أو ادخل من هنا:";

const loadImage = (src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });

/** The card, 1080 × 1350 (a portrait post), as a canvas. */
async function drawCard() {
  try { await Promise.race([Promise.all(["800 60px Almarai", "700 60px 'El Messiri'"].map((f) => document.fonts.load(f, "الجوف"))), new Promise((r) => setTimeout(r, 2500))]); } catch { /* the system font then */ }
  const qr = await loadImage(QR);
  const W = 1080, H = 1350, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const bg = g.createRadialGradient(W / 2, 420, 60, W / 2, 600, 900);
  bg.addColorStop(0, "#3a2c17"); bg.addColorStop(0.55, "#1c150c"); bg.addColorStop(1, "#0b0805");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // a thin gold frame
  g.strokeStyle = "rgba(233,196,106,.55)"; g.lineWidth = 4; g.strokeRect(36, 36, W - 72, H - 72);
  g.strokeStyle = "rgba(233,196,106,.22)"; g.lineWidth = 2; g.strokeRect(52, 52, W - 104, H - 104);
  g.direction = "rtl"; g.textAlign = "center"; g.textBaseline = "alphabetic";
  const gold = g.createLinearGradient(0, 120, 0, 300);
  gold.addColorStop(0, "#fff1c4"); gold.addColorStop(0.5, "#e9c46a"); gold.addColorStop(1, "#b8862f");
  g.fillStyle = "#e9c46a"; g.font = "700 44px 'El Messiri', Almarai, sans-serif";
  g.fillText("⚔️ عالم الجوف ⚔️", W / 2, 150);
  g.fillStyle = gold; g.font = "800 150px 'El Messiri', Almarai, sans-serif";
  g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 18; g.fillText("الرافعية", W / 2, 310); g.shadowBlur = 0;
  g.fillStyle = "#f4e7c8"; g.font = "700 46px Almarai, sans-serif";
  g.fillText("ابنِ مدينتك • حارب • تحالف • كوّن دولتك", W / 2, 400);
  g.fillStyle = "rgba(244,231,200,.8)"; g.font = "700 38px Almarai, sans-serif";
  g.fillText("أكثر من ٢٠٠ لاعب ينتظرونك 🔥", W / 2, 462);
  // the QR on a white card
  const S = 520, x = (W - S) / 2, y = 520;
  g.fillStyle = "#fff"; g.beginPath(); g.roundRect ? g.roundRect(x - 28, y - 28, S + 56, S + 56, 34) : g.rect(x - 28, y - 28, S + 56, S + 56); g.fill();
  g.imageSmoothingEnabled = false; g.drawImage(qr, x, y, S, S); g.imageSmoothingEnabled = true;
  g.fillStyle = "#e9c46a"; g.font = "800 50px Almarai, sans-serif";
  g.fillText("📱 امسح الباركود وادخل اللعبة", W / 2, 1150);
  g.direction = "ltr"; g.fillStyle = "#f4e7c8"; g.font = "700 40px Almarai, sans-serif";
  g.fillText(GAME_URL.replace(/^https:\/\/|\/$/g, ""), W / 2, 1222);
  return c;
}

const toBlob = (c) => new Promise((ok) => c.toBlob(ok, "image/png"));

function keep(blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "rafaya-jouf.png";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast("💾 انحفظت صورة البطاقة");
}

export async function shareGameCard() {
  if (document.getElementById("shareCard")) return;
  const el = document.createElement("dialog");
  el.id = "shareCard"; el.className = "share-card";
  el.innerHTML = `<div class="sc-box"><h2>📤 انشر اللعبة</h2><div class="sc-pic"><i class="iv-wait" aria-hidden="true"></i></div>
    <p class="sc-hint">انشر البطاقة بأي منصة (واتساب، سناب، تويتر، تيك توك…) أو احفظها عندك وانشرها بعدين</p>
    <div class="sc-acts"><button type="button" class="btn go sc-share" disabled>📤 انشر</button><button type="button" class="btn sc-keep" disabled>💾 احفظ الصورة</button></div>
    <button type="button" class="btn sc-close">إغلاق</button></div>`;
  document.body.append(el);
  if (el.showModal) el.showModal(); else el.setAttribute("open", "");
  const close = () => { el.close?.(); el.remove(); };
  el.querySelector(".sc-close").onclick = close;
  let blob;
  try { blob = await toBlob(await drawCard()); } catch { toast("ما قدرنا نجهّز البطاقة", "bad"); close(); return; }
  const img = document.createElement("img"); img.alt = "بطاقة نشر اللعبة"; img.src = URL.createObjectURL(blob);
  el.querySelector(".sc-pic").replaceChildren(img);
  const file = new File([blob], "rafaya-jouf.png", { type: "image/png" });
  const share = el.querySelector(".sc-share"), keepBtn = el.querySelector(".sc-keep");
  share.disabled = keepBtn.disabled = false;
  share.onclick = async () => {
    const withFile = { files: [file], title: "الرافعية — عالم الجوف", text: `${SHARE_TEXT}\n${GAME_URL}` };
    try {
      if (navigator.canShare?.(withFile)) await navigator.share(withFile);
      else if (navigator.share) await navigator.share({ title: withFile.title, text: withFile.text, url: GAME_URL });
      else { keep(blob); try { await navigator.clipboard?.writeText(`${SHARE_TEXT}\n${GAME_URL}`); toast("📋 نسخنا الرابط والكلام، الصقه مع الصورة"); } catch { /* fine */ } }
    } catch (e) { if (e?.name !== "AbortError") keep(blob); }
  };
  keepBtn.onclick = () => keep(blob);
}
