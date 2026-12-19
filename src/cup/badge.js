// copied from trials/jouf/public/badge.js by trials/jouf/site.mjs: change it there
// «تكثر الشعارات ويقدر يخصص الشعار الوانه وتفاصيله» (the owner, 19 Dec 2026): an alliance draws its own crest, no
// uploaded pictures. Pure data and the check, shared by the season server (alliances.mjs) and the centre (badge-art.js).
export const BADGE_SHAPES=[['shield','درع'],['arch','درع مقوّس'],['kite','درع طويل'],['round','دائرة'],['hex','سداسي'],
  ['octa','نجمة ثمانية'],['diamond','معيّن'],['banner','راية']];
export const BADGE_PATTERNS=[['plain','سادة'],['halves','نصفين'],['fess','فوق وتحت'],['diag','قُطري'],['chevron','سهم'],
  ['quarters','أرباع'],['stripes','خطوط'],['cross','صليب الحدود'],['ring','حلقة'],['rays','أشعة']];
export const BADGE_RIMS=[['none','بدون'],['thin','رفيع'],['thick','عريض'],['double','مزدوج']];
export const BADGE_COLORS=['#0f6b3a','#1c7c54','#58cf8e','#0b8a8a','#51d8d1','#1c3f94','#419eed','#5a2d82','#a273ec','#ed62ac',
  '#b3132b','#f35455','#e07a1f','#f69a42','#d4a017','#f4c56f','#7a4a1d','#111111','#3a4458','#ccd9ea','#ffffff'];
export const BADGE_SYMBOLS=['eagle','falcon','hawk','lion','wolf','howl','horse','knight','camel','scorpion','cobra','snake','tiger',
  'bear','fox','deer','bull','dragon','raven','owl','shark','castle','tower','mosque','tent','palm','oasis','cactus','mountain',
  'wave','sun','moon','star','fire','bolt','crown','laurel','swords','sabres','dagger','spears','axes','bow','trident','helmet',
  'fist','wings','anchor','rocket','jet','tank','cannon','gem','key','lantern','compass','rose'];
const key=x=>Array.isArray(x)?x[0]:x;
const pick=(list,v,i=0)=>(list.some(x=>key(x)===v)?v:key(list[i]));
// a badge from anything: unknown values fall back, so an old or broken one still draws
export function cleanBadge(b={}){
  b=b&&typeof b==='object'?b:{};
  const c=(v,i)=>BADGE_COLORS.includes(v)?v:BADGE_COLORS[i];
  return {shape:pick(BADGE_SHAPES,b.shape),pat:pick(BADGE_PATTERNS,b.pat),rim:pick(BADGE_RIMS,b.rim,1),
    sym:pick(BADGE_SYMBOLS,b.sym),c1:c(b.c1,5),c2:c(b.c2,15),c3:c(b.c3,15),c4:c(b.c4,20),
    stars:Number.isInteger(b.stars)&&b.stars>=0&&b.stars<=3?b.stars:0,
    txt:typeof b.txt==='string'?b.txt.normalize('NFKC').replace(/[^\p{L}\p{Nd}]/gu,'').slice(0,3):''};
}
// a badge made from a number (the made-up alliances, and old alliances that had a ready crest)
export function badgeFrom(n){
  n=Math.abs(n|0);
  const C=BADGE_COLORS, r=k=>(Math.imul(n+1,2654435761)>>>k);
  const c1=C[r(3)%17], c2=C[(r(7)%17+5)%17];
  return cleanBadge({shape:BADGE_SHAPES[n%8][0],pat:BADGE_PATTERNS[r(11)%10][0],rim:BADGE_RIMS[1+r(5)%3][0],
    sym:BADGE_SYMBOLS[(n*7)%BADGE_SYMBOLS.length],c1,c2:c2===c1?C[15]:c2,c3:C[[15,20,14,19][r(9)%4]],c4:C[[20,15,19,17][r(13)%4]],stars:r(15)%4});
}
