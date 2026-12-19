// Draws an alliance's own crest (public/badge.js) as SVG: shape, field pattern, rim, symbol, stars and up to three letters.
import { cleanBadge } from './badge.js';
import { SYMBOL_ART } from './badge-symbols.js';
export { SYMBOL_ART };

const SHAPE = {
  shield: 'M10 7H90V45C90 72 70 86 50 95C30 86 10 72 10 45Z',
  arch: 'M10 17Q50 1 90 17V47C90 73 70 87 50 95C30 87 10 73 10 47Z',
  kite: 'M14 6H86V37C86 62 67 82 50 97C33 82 14 62 14 37Z',
  round: 'M50 5A45 45 0 1 1 49.99 5Z',
  hex: 'M50 4L90 27V73L50 96L10 73V27Z',
  octa: octa(),
  diamond: 'M50 3L96 50L50 97L4 50Z',
  banner: 'M13 5H87V95L50 79L13 95Z',
};
function octa() {
  const p = [];
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? 36 : 47, a = Math.PI * i / 8 - Math.PI / 2;
    p.push((50 + r * Math.cos(a)).toFixed(1) + ' ' + (50 + r * Math.sin(a)).toFixed(1));
  }
  return 'M' + p.join('L') + 'Z';
}
const PATTERN = {
  plain: () => '',
  halves: c => `<rect x="50" y="0" width="50" height="100" fill="${c}"/>`,
  fess: c => `<rect x="0" y="52" width="100" height="48" fill="${c}"/>`,
  diag: c => `<path d="M100 0V100H0Z" fill="${c}"/>`,
  chevron: c => `<path d="M0 66L50 34L100 66V86L50 54L0 86Z" fill="${c}"/>`,
  quarters: c => `<path d="M50 0H100V50H50ZM0 50H50V100H0Z" fill="${c}"/>`,
  stripes: c => `<path d="M22 0H38V100H22ZM62 0H78V100H62Z" fill="${c}"/>`,
  cross: c => `<path d="M42 0H58V100H42ZM0 40H100V56H0Z" fill="${c}"/>`,
  ring: c => `<circle cx="50" cy="49" r="31" fill="none" stroke="${c}" stroke-width="7"/>`,
  rays: c => `<path d="${Array.from({ length: 12 }, (_, i) => {
    const a = Math.PI * i / 6, b = a + Math.PI / 12, R = 90;
    return `M50 49L${(50 + R * Math.cos(a)).toFixed(1)} ${(49 + R * Math.sin(a)).toFixed(1)}L${(50 + R * Math.cos(b)).toFixed(1)} ${(49 + R * Math.sin(b)).toFixed(1)}Z`;
  }).join('')}" fill="${c}"/>`,
};
const STAR = 'M0 -5L1.2 -1.6L4.8 -1.5L1.9 0.6L2.9 4L0 2L-2.9 4L-1.9 0.6L-4.8 -1.5L-1.2 -1.6Z';
const escText = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
let seq = 0;

export function badgeSvg(b0, size = 48, cls = "badge") {
  const b = cleanBadge(b0), id = 'bg' + (++seq), d = SHAPE[b.shape];
  const rim = { none: 0, thin: 3.5, thick: 8, double: 9 }[b.rim];
  const top = b.stars ? 22 : 15, s = b.txt ? (b.stars ? 44 : 50) : (b.stars ? 48 : 56);
  const x = 50 - s / 2, y = b.txt ? top : top + (b.stars ? 0 : 2);
  const art = SYMBOL_ART[b.sym]?.[1] || '';
  const stars = Array.from({ length: b.stars }, (_, i) =>
    `<path d="${STAR}" transform="translate(${50 + (i - (b.stars - 1) / 2) * 15} 15) scale(1.55)" fill="${b.c4}" stroke="#0007" stroke-width=".6"/>`).join('');
  // the letters sit on a ribbon in the rim's colour, written in the field's colour
  const txt = b.txt ? `<path d="M20 70H80L76 78L80 86H20L24 78Z" fill="${b.c3}" stroke="#0008" stroke-width="1"/>
    <text x="50" y="83" text-anchor="middle" font-size="${b.txt.length > 2 ? 12 : 14}" font-weight="900"
    font-family="Alexandria,system-ui,sans-serif" fill="${b.c1}">${escText(b.txt)}</text>` : '';
  return `<svg class="${cls}" viewBox="0 0 100 100" width="${+size}" height="${+size}" aria-hidden="true">
    <defs><clipPath id="${id}"><path d="${d}"/></clipPath></defs>
    <g clip-path="url(#${id})"><rect width="100" height="100" fill="${b.c1}"/>${PATTERN[b.pat](b.c2)}
      ${rim ? `<path d="${d}" fill="none" stroke="${b.c3}" stroke-width="${rim * 2}"/>` : ''}
      ${b.rim === 'double' ? `<path d="${d}" fill="none" stroke="${b.c1}" stroke-width="${rim * .9}"/><path d="${d}" fill="none" stroke="${b.c3}" stroke-width="${rim * .45}"/>` : ''}
      <path d="${d}" fill="#fff" opacity=".07" transform="translate(50 0) scale(.5 1) translate(-50 0)"/>
    </g>
    <path d="${d}" fill="none" stroke="#0009" stroke-width="1.4"/>
    ${stars}
    <path d="${art}" transform="translate(${x} ${y}) scale(${s / 512})" fill="${b.c4}" stroke="#0008" stroke-width="22" paint-order="stroke" stroke-linejoin="round"/>
    ${txt}</svg>`;
}
