// The overlay: Arabic titles and the tournament's graphics, all as HTML/SVG, placed for any time t.
const $ov = document.getElementById("ov");
export const el = (html) => { const d = document.createElement("div"); d.innerHTML = html.trim(); const e = d.firstElementChild; $ov.append(e); return e; };
// words in spans, so they can come in one by one (Arabic letters stay joined inside a word)
export const words = (text) => text.split(" ").map((w) => `<span class="w">${w}</span>`).join(" ");

const SHIELD = "M125 10 L234 42 L234 140 C234 212 182 256 125 284 C68 256 16 212 16 140 L16 42 Z";
const EMB = {
  falcon: '<path d="M125 92 C150 96 176 112 190 142 C172 134 156 133 143 138 C156 154 158 176 150 200 C142 180 133 166 125 163 C117 166 108 180 100 200 C92 176 94 154 107 138 C94 133 78 134 60 142 C74 112 100 96 125 92 Z"/><circle cx="125" cy="112" r="7" fill="#0b1630"/>',
  crown: '<path d="M66 178 L66 112 L96 140 L125 96 L154 140 L184 112 L184 178 Z"/><rect x="62" y="186" width="126" height="16" rx="4"/><circle cx="66" cy="104" r="9"/><circle cx="125" cy="88" r="10"/><circle cx="184" cy="104" r="9"/>',
  tower: '<path d="M84 204 L84 116 L96 116 L96 98 L110 98 L110 116 L119 116 L119 98 L131 98 L131 116 L140 116 L140 98 L154 98 L154 116 L166 116 L166 204 Z"/><path d="M114 204 L114 172 Q125 158 136 172 L136 204 Z" fill="#0b1630"/>',
  star: '<path d="M125 78 L143 116 L184 104 L164 141 L184 178 L143 166 L125 204 L107 166 L66 178 L86 141 L66 104 L107 116 Z"/><circle cx="125" cy="141" r="16" fill="#0b1630"/>',
  swords: '<g stroke-width="11" stroke-linecap="round"><line x1="80" y1="90" x2="170" y2="196"/><line x1="170" y1="90" x2="80" y2="196"/></g><g stroke-width="16" stroke-linecap="round"><line x1="150" y1="186" x2="186" y2="160"/><line x1="100" y1="186" x2="64" y2="160"/></g>',
  palm: '<path d="M119 206 Q123 160 121 124 L131 124 Q131 160 133 206 Z"/><path d="M126 122 Q96 96 60 112 Q96 104 126 128 Z"/><path d="M126 122 Q156 96 192 112 Q156 104 126 128 Z"/><path d="M126 120 Q108 84 76 80 Q110 92 124 126 Z"/><path d="M126 120 Q144 84 176 80 Q142 92 128 126 Z"/><path d="M126 120 Q126 86 126 70 Q132 90 128 124 Z"/>',
  crescent: '<path d="M150 82 A64 64 0 1 0 150 200 A52 52 0 1 1 150 82 Z"/><path d="M168 126 L174 140 L189 141 L177 150 L181 165 L168 157 L155 165 L159 150 L147 141 L162 140 Z"/>',
  spear: '<path d="M125 74 L146 124 L132 124 L132 206 L118 206 L118 124 L104 124 Z"/><rect x="100" y="128" width="50" height="10" rx="4"/>'
};
export const ALLI = [["falcon", "صقور الجوف"], ["crown", "ملوك الشمال"], ["tower", "حرّاس القلعة"], ["star", "نجوم الجوف"], ["swords", "سيوف الشمال"], ["palm", "نخيل الجوف"], ["crescent", "هلال الشمال"], ["spear", "رماح الصحراء"]];
let gid = 0;
export const shield = (emb, w = 250) => { const id = "g" + gid++;
  return `<svg viewBox="0 0 250 290" width="${w}" height="${w * 1.16}"><defs><linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2f5e"/><stop offset="1" stop-color="#070d1f"/></linearGradient>
  <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1c4"/><stop offset=".45" stop-color="#e9b552"/><stop offset=".7" stop-color="#a86f1c"/><stop offset="1" stop-color="#f6d487"/></linearGradient></defs>
  <path d="${SHIELD}" fill="url(#${id}f)" stroke="url(#${id}s)" stroke-width="9"/><path d="${SHIELD}" fill="none" stroke="#f1cf7e" stroke-opacity=".35" stroke-width="2" transform="translate(125 147) scale(.88) translate(-125 -147)"/>
  <g fill="url(#${id}s)" stroke="url(#${id}s)">${EMB[emb]}</g></svg>`; };

// a laurel branch, leaves along an arc
export const laurel = (flip) => { let s = ""; for (let i = 0; i < 9; i++) { const a = (200 + i * 15) * Math.PI / 180, r = 150, x = 160 + Math.cos(a) * r, y = 170 + Math.sin(a) * r * 1.1; const rot = (a * 180 / Math.PI) + 90 + (i % 2 ? 28 : -28);
  s += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="13" ry="30" transform="rotate(${rot.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`; }
  return `<svg viewBox="0 0 200 340" width="150" height="255" style="transform:scaleX(${flip ? -1 : 1})"><defs><linearGradient id="lg${flip ? 1 : 0}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0c0"/><stop offset=".5" stop-color="#e4ad48"/><stop offset="1" stop-color="#9b6518"/></linearGradient></defs><g fill="url(#lg${flip ? 1 : 0})">${s}</g><path d="M38 300 Q20 170 70 40" stroke="url(#lg${flip ? 1 : 0})" stroke-width="6" fill="none"/></svg>`; };

export const trophyIcon = (w = 120) => `<svg viewBox="0 0 120 140" width="${w}" height="${w * 1.17}"><defs><linearGradient id="ti" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c8"/><stop offset=".5" stop-color="#eab450"/><stop offset="1" stop-color="#a06a1a"/></linearGradient></defs>
  <g fill="url(#ti)"><path d="M28 14 L92 14 L90 46 C88 70 74 82 60 84 C46 82 32 70 30 46 Z"/><path d="M28 22 C8 22 8 50 34 58 L36 52 C20 46 20 30 30 30 Z"/><path d="M92 22 C112 22 112 50 86 58 L84 52 C100 46 100 30 90 30 Z"/><rect x="54" y="84" width="12" height="20"/><path d="M38 104 L82 104 L88 122 L32 122 Z"/><rect x="28" y="122" width="64" height="10" rx="2"/></g></svg>`;

export const AR = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
