// The rules of the state update (docs/STATE_PLAN.md, the owner's plan of 29 Nov 2026), shared by the server
// (js/jouf-server.js inside js/warserver.js) and the game: «🪙 دينار الجوف», the medal cycle of three days,
// the alliance of two towns, the stage «دولة» with its flag, the dinar mine, the sovereign buildings, the research
// of the state, the land of the state, and «🏛️ مجلس دول الجوف». Only numbers and names here: nothing is decided
// in the player's browser (the server keeps every dinar, alliance, vote and permit).
// (only the emblems are imported: js/data.js builds the sovereign buildings from this file)
import { EMBLEMS } from "./jouf-emblems.js";

export const DINAR = { icon: "🪙", name: "دينار الجوف" };
const JH = 3600000;
export const JOUF = {
  cycleMs: 72 * JH,        // a medal cycle: three real days
  medalDinar: 3,          // each medal's champion
  winDinar: 3,            // the winner of a war with real strikes (2 until the owner, 7 Dec 2026)
  winAgainMs: 72 * JH,     // …not again from the same town within three days
  winMinHurt: 0.15,        // …and only when the beaten town's harm is above 15% (the owner, 11 Dec 2026; wars declared from then on)
  fazaaDinar: 1,          // the ally who came to help in a war that was won
  tgDinar: 2, tgWait: 15 * 60000, // the Telegram channel: 2 dinars, a quarter of an hour after the link
  allyOff: true,          // «التحالف موقوف» (the owner, 6 Dec 2026): it upset the balance of power; no alliance until he turns it back on
  allyMax: 3,             // towns in one alliance (the owner, 29 Nov 2026: was two)
  allyCool: 24 * JH,       // after an alliance ends: no new one and no war on the former ally
  allyIntcDay: 15,        // interceptors sent to the ally a day (+5 a level of وزارة الخارجية)
  radarBonus: 0.05,       // a working radar at the ally: +5% interception
  rebuildCut: 0.25,       // «ساعده بالإعمار»: once a day, a quarter off the ally's repairs and rubble clearing
  tradeBonus: 0.10,       // the shared trade line: +10% trade and visitors (+2.5% a level of وزارة الخارجية)
  fazaaHalf: 0.5,         // «حق الفزعة»: a state striking a smaller town that attacked its ally: half the damage
  statePrice: { money: 4000000, dinar: 10 },
  voteMs: 24 * JH, effectMs: 72 * JH, proposeFee: 2, runFee: 1,
  termMs: 7 * 24 * JH, runMs: 24 * JH, electMs: 24 * JH,
  hourMs: JH, dayMs: 24 * JH // the mine's hour and the alliance's day (the trial makes them short)
};
/** What founding an alliance costs this side, by its stage (a state: 500,000 and one dinar). Paid on acceptance only. */
export const ALLY_FEE = [10000, 10000, 25000, 60000, 150000, 350000];
export const allyFee = (era, state) => (state ? { money: 500000, dinar: 1 } : { money: ALLY_FEE[Math.max(0, Math.min(ALLY_FEE.length - 1, era || 0))], dinar: 0 });
export const ALLY_MIN_ERA = 1; // بلدة
export const ALLY_COLORS = ["#2f7d5a", "#b0413e", "#2f5f9e", "#c9952e", "#6b4aa0", "#1f8a8a", "#a85a2a", "#3d3d3d"];
export const ALLY_BADGES = ["🤝", "🦅", "🌴", "⚔️", "🛡️", "⭐", "🔥", "🐎"];

// ---------- the flag of a state ----------
export const FLAG_COLORS = ["#0f6b3a", "#ffffff", "#b3132b", "#111111", "#1c3f94", "#d4a017", "#5a2d82", "#0b8a8a", "#7a4a1d", "#e07a1f"];
export const FLAG_PATTERNS = [["plain", "سادة"], ["stripes", "ثلاثي"], ["hoist", "شريط جانبي"], ["triangle", "مثلث"], ["halves", "نصفين"], ["diagonal", "قُطري"], ["frame", "إطار"], ["disk", "قرص"]];
/** The emblems (js/jouf-emblems.js: game-icons.net, CC BY 3.0): [id, name]. */
export const FLAG_EMBLEMS = EMBLEMS.map(([k, n]) => [k, n]);
const EMBLEM_OLD = { olive: "laurel", dallah: "falcon", star: "sun" }; // flags made before the new emblems (29 Nov 2026)
export const RULER_TITLES = ["أمير", "ملك", "سلطان", "حاكم", "زعيم", "رئيس"];
export const cleanFlag = (f = {}) => ({
  c1: FLAG_COLORS.includes(f.c1) ? f.c1 : FLAG_COLORS[0],
  c2: FLAG_COLORS.includes(f.c2) ? f.c2 : FLAG_COLORS[1],
  pat: FLAG_PATTERNS.some(([k]) => k === f.pat) ? f.pat : "plain",
  em: EMBLEMS.some(([k]) => k === f.em) ? f.em : EMBLEM_OLD[f.em] || "falcon"
});
const emblemPath = (k) => (EMBLEMS.find(([x]) => x === k) || EMBLEMS[0])[2];
/** One emblem, size × size, centred at (cx, cy) in the flag's 36 × 24 box. */
const emblemAt = (k, cx, cy, size, ink) => `<g transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${size / 512})" fill="${ink}"><path d="${emblemPath(k)}"/></g>`;
/** An emblem alone, as a small picture (the flag designer's buttons). */
export const emblemSvg = (k, px = 18, ink = "currentColor") => `<svg viewBox="0 0 512 512" width="${px}" height="${px}" aria-hidden="true"><path fill="${ink}" d="${emblemPath(k)}"/></svg>`;
/** A flag as an SVG string (w × h pixels, 3:2): its layout in the two colours, and the emblem. */
export function flagSvg(f0, w = 30) {
  const f = cleanFlag(f0 || {}), h = Math.round(w * 2 / 3), { c1, c2 } = f;
  const R = (x, y, ww, hh, c) => `<rect x="${x}" y="${y}" width="${ww}" height="${hh}" fill="${c}"/>`;
  let body = R(0, 0, 36, 24, c1), em = emblemAt(f.em, 18, 12, 15, c2);
  if (f.pat === "stripes") { body += R(0, 6, 36, 12, c2); em = emblemAt(f.em, 18, 12, 10.5, c1); }
  else if (f.pat === "hoist") { body += R(0, 0, 10, 24, c2); em = emblemAt(f.em, 23, 12, 14, c2); }
  else if (f.pat === "triangle") { body += `<path d="M0 0L15 12L0 24Z" fill="${c2}"/>`; em = emblemAt(f.em, 24, 12, 13, c2); }
  else if (f.pat === "halves") { body += R(0, 12, 36, 12, c2) + `<circle cx="18" cy="12" r="8.2" fill="${c1}" stroke="${c2}" stroke-width="1"/>`; em = emblemAt(f.em, 18, 12, 11, c2); }
  else if (f.pat === "diagonal") { body += `<path d="M36 0L36 24L0 24Z" fill="${c2}"/><circle cx="18" cy="12" r="8.2" fill="${c1}" stroke="${c2}" stroke-width="1"/>`; em = emblemAt(f.em, 18, 12, 11, c2); }
  else if (f.pat === "frame") { body = R(0, 0, 36, 24, c2) + R(2.5, 2.5, 31, 19, c1); em = emblemAt(f.em, 18, 12, 13, c2); }
  else if (f.pat === "disk") { body += `<circle cx="18" cy="12" r="8.6" fill="${c2}"/>`; em = emblemAt(f.em, 18, 12, 11.5, c1); }
  return `<svg class="flag" viewBox="0 0 36 24" width="${w}" height="${h}" aria-hidden="true">${body}${em}<rect width="36" height="24" fill="none" stroke="rgba(0,0,0,.25)"/></svg>`;
}

// ---------- the sovereign buildings (one each, three levels; the mine four) ----------
const TIER = {
  1: [[1200000, 3], [1800000, 5], [2600000, 8]],
  2: [[1800000, 5], [2600000, 8], [3800000, 12]],
  3: [[2500000, 8], [3600000, 12], [5000000, 18]]
};
export const MINE = [
  { name: "منجم دينار الجوف", money: 1600000, dinar: 0, hours: 24, store: 2 },
  { name: "منجم مطوّر", money: 2000000, dinar: 5, hours: 20, store: 3 },
  { name: "مجمّع تعدين", money: 2800000, dinar: 10, hours: 16, store: 4 },
  { name: "المنجم الملكي", money: 3800000, dinar: 15, hours: 12, store: 5 }
];
export const SOV = {
  palace: { tier: 3, icon: "🏛️", span: 3, name: "قصر الحكم", levels: ["قصر الحكم", "قصر الحكم الكبير", "القصر الملكي"], text: "مقر الدولة ورمزها، يرفرف فوقه العلم. يرفع الاستقرار والرضا العام.", happy: [4, 6, 8], radius: 12 },
  cbank: { tier: 2, icon: "🏦", span: 2, name: "البنك المركزي", levels: ["البنك المركزي", "البنك المركزي الموسّع", "بنك الجوف المركزي"], text: "يزيد سعة الخزنة: المستوى الأول +٢ مليون، الثاني +٤ مليون، الثالث +٧ مليون، ويخفف الرسوم والمصاريف.", vault: [2000000, 4000000, 7000000], fees: [0.05, 0.08, 0.12] },
  defmin: { tier: 2, icon: "🛰️", span: 2, name: "وزارة الدفاع", levels: ["وزارة الدفاع", "وزارة الدفاع المتقدمة", "رئاسة الأركان"], text: "ترفع حد المباني العسكرية فوق ١٥، وسعة مخزون السلاح فوق ١٥٠، وتسرّع تجهيز المنصات والقواعد.", slots: [3, 5, 8], arms: [30, 60, 100], reload: [0.1, 0.15, 0.2] },
  foreignmin: { tier: 1, icon: "🤝", span: 2, name: "وزارة الخارجية", levels: ["وزارة الخارجية", "وزارة الخارجية الموسّعة", "مجمّع السفارات"], text: "ترفع الحد اليومي لدعم حليفك بالاعتراضيات وتزيد فائدة خط التجارة المشترك." },
  flagsq: { tier: 1, icon: "🚩", span: 2, name: "ساحة العلم", levels: ["ساحة العلم", "ساحة العلم الكبرى", "ساحة الدولة"], text: "معلم سيادي يرفرف فيه علم الدولة. مع التطوير تفتح مظاهر وإطارات فخرية.", happy: [6, 8, 10], radius: 8 },
  court: { tier: 1, icon: "⚖️", span: 2, name: "المحكمة العليا", levels: ["المحكمة العليا", "المحكمة العليا الموسّعة", "مجمع القضاء"], text: "ترفع الأمان والرضا، تقضي على السرقات، وتخفف مصاريف الشرطة.", happy: [3, 4, 5], radius: 14, police: [0.15, 0.25, 0.35] },
  express: { tier: 2, icon: "🚆", span: 2, name: "محطة قطار الجوف السريع", levels: ["محطة القطار السريع", "محطة القطار السريع الكبرى", "مركز الجوف للقطارات"], text: "تخفف الزحمة على مستوى الدولة وتزيد دخل المتاجر والزوار.", jam: [0.25, 0.4, 0.55], shop: [0.06, 0.09, 0.12], income: 1800 },
  intlairport: { tier: 3, icon: "✈️", span: 3, name: "المطار الدولي", levels: ["المطار الدولي", "المطار الدولي الموسّع", "مطار الجوف الدولي الكبير"], text: "يجلب استثمارات وزوار بدخل عالي بالساعة.", income: 4200 },
  intel: { tier: 2, icon: "📡", span: 2, name: "مركز الاستخبارات والاتصالات", levels: ["مركز الاستخبارات", "مركز الاستخبارات المتقدم", "قيادة الاستخبارات والاتصالات"], text: "يوسّع كشف تحركات الجوف ويعطي إنذارًا أبكر وأوضح وقت الهجوم.", detect: [0.04, 0.06, 0.08], warn: [0.15, 0.25, 0.35] },
  grandmosque: { tier: 3, icon: "🕌", span: 3, name: "الجامع الكبير للدولة", levels: ["الجامع الكبير", "الجامع الكبير بساحاته", "جامع الدولة الكبير"], text: "مدى ديني ضخم يغطي أحياء واسعة ويرفع الرضا بقوة. محمي تمامًا من الضربات مثل باقي المساجد.", happy: [18, 22, 26], radius: 16 },
  research: { tier: 2, icon: "🔬", span: 2, name: "مركز أبحاث الدولة", levels: ["مركز أبحاث الدولة", "مركز الأبحاث المتقدم", "مدينة الأبحاث"], text: "يفتح ٥ أبحاث شاملة ترفع كفاءة المباني العادية دفعة وحدة." },
  missilefac: { tier: 2, icon: "🏭", span: 2, name: "مصنع صواريخ الدولة", levels: ["مصنع الصواريخ", "مصنع الصواريخ المتقدم", "مجمّع الصناعات الصاروخية"], text: "يفتح لك صواريخ الدول بالتسليح: كروز «الحرّة» و«الرعد»، ومع التطوير «الشبح» و«البرق» و«الطوفان» و«النيزك». تشتريها بسعرها وتجيك على طول، وتبيعها لكل الجوف بالسعر اللي تحدده." },
  dinarmine: { tier: 0, icon: "⛏️", span: 2, name: "منجم دينار الجوف", levels: MINE.map((m) => m.name), text: "ينتج دينار الجوف على وقت السيرفر. يوقف لما يمتلي مخزنه لين تجمعه، ويوقف إذا تضرر بالحرب." }
};
export const SOV_IDS = Object.keys(SOV);
/**
 * «مصنع صواريخ الدولة» (the owner, 3 Dec 2026): the four state missiles are made only here. The factory makes one
 * missile at a time of the kind the ruler picks, every so many hours (server time), paying its making cost when it is
 * done; its store holds so many. The state fires them itself or sells them to anyone in al-Jouf (other states too)
 * at a price it sets between a floor and a ceiling (× the base price).
 */
export const FACTORY = {
  // the owner (4 Dec 2026): the factory opens the state missiles in the arms shop at their price (money and dinars,
  // ready at once); its level opens stronger ones; the ruler sells from its sale store at a price of its own, in limits
  makes: [["cruise", "thunder"], ["cruise", "thunder", "ghost"], ["cruise", "thunder", "ghost", "hyper", "flood", "meteor"]], // by level
  store: [8, 14, 22], // the sale store holds …
  pickMax: 20, // a private sale: at most this many towns picked
  price: { min: 0.7, max: 2.5 }, // the selling price a ruler may set: × the missile's price
  dinar: { min: 1, max: 2 } // the dinars a buyer pays the state: one at least, twice the missile's own at most
};
/**
 * «صيد الرؤوس» (the owner, 4 Dec 2026): anyone puts dinars on a town's head, in secret (the name never shows to
 * anyone). Others can add to it. Whoever WINS A WAR against it takes it all, on top of the war's prize (the owner,
 * 4 Dec 2026), except the ones who put it, the town itself and its allies. Unclaimed after `ms` (and no war of it
 * still running): if the town held a war (struck, not beaten) the pot is its own (the owner, 4 Dec 2026), else
 * every dinar goes back. The wanted town can buy itself free, out of war only: `ransom` × the pot
 * (the stakes go back to their owners, the rest is gone).
 */
export const BOUNTY = { min: 1, max: 500, ms: 3 * 24 * 3600 * 1000, ransom: 2, board: 10 };
export const factoryMakes = (lvl) => FACTORY.makes[Math.max(0, Math.min(FACTORY.makes.length - 1, lvl))];
export const sovMax = (id) => (id === "dinarmine" ? MINE.length : 3);
/** What building (lvl 0) or reaching level lvl of a sovereign building costs: { money, dinar }. */
export function sovCost(id, lvl) {
  if (id === "dinarmine") { const m = MINE[lvl]; return m ? { money: m.money, dinar: m.dinar } : null; }
  const t = TIER[SOV[id]?.tier]?.[lvl];
  return t ? { money: t[0], dinar: t[1] } : null;
}
/** A level of the foreign ministry (0: none) and what it gives the alliance. */
export const allyIntcDay = (fm) => JOUF.allyIntcDay + 5 * (fm || 0);
export const tradeBonusOf = (fm) => JOUF.tradeBonus + 0.025 * (fm || 0);

// ---------- the research of the state (in مركز أبحاث الدولة) ----------
export const RESEARCH = [
  { id: "utility", name: "كفاءة الماء والكهرباء", text: "+١٥٪ إنتاج الماء والكهرباء", money: 1500000, dinar: 4 },
  { id: "upkeep", name: "صيانة ذكية", text: "−١٥٪ مصاريف الصيانة", money: 1800000, dinar: 5 },
  { id: "trade", name: "نهضة التجارة والمصانع", text: "+١٢٪ دخل التجارة والمصانع", money: 2200000, dinar: 6 },
  { id: "emergency", name: "هندسة الطوارئ", text: "−٢٠٪ وقت وتكلفة إصلاح الحرب", money: 2500000, dinar: 7 },
  { id: "mining", name: "تقنية التعدين", text: "−١٠٪ وقت إنتاج منجم الدينار", money: 3000000, dinar: 8 }
];

// ---------- the land of the state (the two outer rings, 16 plots) ----------
/** The price of the n-th state plot bought (0 … 15): money and dinars, rising step by step. */
export function statePlotPrice(n) {
  const ring = n < 8 ? 0 : 1, k = (n % 8) / 7;
  const [m0, m1, d0, d1] = ring ? [1000000, 1800000, 4, 6] : [400000, 850000, 2, 3];
  return { money: Math.round((m0 + (m1 - m0) * k) / 10000) * 10000, dinar: Math.round(d0 + (d1 - d0) * k) };
}

// ---------- «مجلس دول الجوف» ----------
export const COUNCIL_DECISIONS = [
  { id: "noheavy", icon: "🚫", name: "حظر الأسلحة المدمّرة", text: "منع إطلاق صواريخ الزلزال والإعصار ٣ أيام", ms: 72 * JH },
  { id: "sanction", icon: "⚖️", name: "عقوبات على دولة", text: "ترفع تكلفة إطلاق أسلحتها ٣٠٪ وتخفض دخل تجارتها يومين", ms: 48 * JH, target: true },
  { id: "truce", icon: "🕊️", name: "هدنة الجوف العامة", text: "وقف إعلان الحروب الجديدة ٢٤ ساعة", ms: 24 * JH },
  { id: "boom", icon: "📈", name: "إنعاش الاقتصاد", text: "+١٥٪ دخل التجارة والزوار لكل الجوف ٣ أيام", ms: 72 * JH },
  { id: "rebuild", icon: "🛠️", name: "دعم الإعمار العام", text: "−٣٠٪ وقت وتكلفة إصلاح الحرب للكل ٣ أيام", ms: 72 * JH }
];
export const VOTE_MIN_ERA = 2; // مدينة and up (and every state)
export const canVoteEra = (era, state) => !!state || (era || 0) >= VOTE_MIN_ERA;
export const STATE_ERA = 5; // a state is a الحاضرة الكبرى that declared itself
export const STATE_NAME = "دولة";

/**
 * What the state update changes in a town's own numbers, from what the server sent (s.war.jouf): the shared trade
 * line, the research, the council's decisions. Returns multipliers for the economy (1 = nothing).
 */
export function joufMult(s) {
  const j = s?.war?.jouf, out = { trade: 1, industry: 1, upkeep: 1, utility: 1, repair: 1 };
  if (!s?.world || !j) return out;
  if (j.ally) out.trade += tradeBonusOf(j.fm || 0);
  const r = j.research || {};
  if (r.trade) { out.trade += 0.12; out.industry += 0.12; }
  if (r.upkeep) out.upkeep -= 0.15;
  if (r.utility) out.utility += 0.15;
  if (r.emergency) out.repair -= 0.2;
  const d = j.council || {};
  if (d.boom) out.trade += 0.15;
  if (d.rebuild) out.repair -= 0.3;
  if (d.sanctioned) out.trade *= 0.8;
  return out;
}

