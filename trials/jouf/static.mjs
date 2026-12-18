// A phone-only copy of the cup trial: the game with the cup, and the season server inside the page.
// node trials/jouf/static.mjs [outDir]  → dist/cup-static/ (index.html = the game, center.html = the centre).
// Needs esbuild (ESBUILD=path, or npx fetches it). Each phone keeps its own season in its browser.
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join, extname} from 'node:path';

const here=dirname(fileURLToPath(import.meta.url)), root=join(here,'../..');
const out=process.argv[2]||join(root,'dist/cup-static');
const THREE='https://cdn.jsdelivr.net/npm/three@0.160.0/';
const read=p=>readFileSync(join(here,p),'utf8');
if(!existsSync(join(root,'dist/rafaya-trial.html')))execFileSync('node',['scripts/bundle.mjs','--preview'],{cwd:root,stdio:'inherit'});
rmSync(out,{recursive:true,force:true}); mkdirSync(join(out,'js'),{recursive:true});

// the season server, bundled for the browser
const esb=process.env.ESBUILD?[process.env.ESBUILD]:['npx','-y','esbuild@0.24.0'];
const server=execFileSync(esb[0],[...esb.slice(1),'static-server.mjs','--bundle','--format=iife','--platform=browser',
  '--alias:node:crypto=./crypto-web.mjs','--log-level=warning'],{cwd:here,maxBuffer:64<<20}).toString().replace(/<\/script/gi,'<\\/script');
writeFileSync(join(out,'server.js'),server); // the real game's copy (site.mjs) loads it on its own
// any /api/ call in this page or the centre's frame is answered by it
const shim=`{const real=globalThis.fetch.bind(globalThis);globalThis.fetch=(i,o)=>/\\/api\\//.test(new URL(typeof i==='string'?i:i.url,location.href).pathname)?SERVE(i,o):real(i,o)}`;

// the game (the trial bundle + city.js, as game.mjs builds /game, with the CDN three and font it already names)
const html=readFileSync(join(root,'dist/rafaya-trial.html'),'utf8');
const end=html.lastIndexOf('</script>');
if(end<0||!html.includes('globalThis.RAFAYA_PREVIEW = pvApi;'))throw Error('ملف التجربة غير صالح');
const city=read('city.js').replace('"/mark.svg"','"mark.svg"').replace("'__CUP_TOKEN__'","'static'");
const head='<script>'+server+'\n;globalThis.CUP_CENTER="center.html?embed=1#embed";'+shim.replace('SERVE','cupServe')+'</script>';
// the trial page has no <head>: the server and its title go first, after the charset
const top='<!DOCTYPE html>\n<meta charset="utf-8">\n<title>دوري أبطال الجوف داخل اللعبة</title>\n'+
  '<meta name="claude:search" content="A practice copy of an Arabic city-building game with a tournament centre on top. The player builds a town, opens the cup to follow the season, and attacks the rival town with missiles and drones from inside the game.">\n';
// no page zoom (the owner's phone, 18 Dec 2026: the game came back zoomed in after the cup): pinch is the map's own
const VIEW='<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">';
writeFileSync(join(out,'index.html'),top+head+'\n'+html.slice(0,end).replace(/^<meta charset="utf-8">\n/,'').replace(/<title>[^<]*<\/title>\n/,'')
  .replace('<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',()=>VIEW)
  .replace('</style>',()=>'</style><style>'+read('city.css')+'</style>')
  +'\n;{\n'+city+'\n}\n'+html.slice(end));

// the centre: public/ with paths made relative and three from the CDN
const rel=t=>t.replace(/(["'(])\/(?=js\/|mark\.svg|cup\.webp|crests\.webp|hero\.webp|alexandria-)/g,'$1./');
let center=rel(read('public/index.html'))
  .replace('__SESSION__','static')
  .replace(/<meta name="viewport"[^>]*>/,()=>VIEW)
  .replace(/<link rel="manifest"[^>]*>\n?/,'')
  .replace(/"(\/)(styles\.css|app\.js|mark\.svg)"/g,'"$2"')
  .replace(/\{"imports":\{[^<]*\}\}/,JSON.stringify({imports:{three:THREE+'build/three.module.min.js','three/addons/':THREE+'examples/jsm/'}}))
  .replace('<script type="importmap">',()=>'<script>'+shim.replace('SERVE','parent.cupServe')+'</script><script type="importmap">');
writeFileSync(join(out,'center.html'),center);
for(const f of readdirSync(join(here,'public'))){
  const x=extname(f);
  if(f==='index.html'||!['.js','.css','.webp','.svg','.woff2','.txt'].includes(x))continue;
  if(['.js','.css'].includes(x))writeFileSync(join(out,f),rel(read('public/'+f)));
  else copyFileSync(join(here,'public',f),join(out,f));
}
// the game modules the centre imports (models for the battle map, flags), with what they import
const seen=new Set(), todo=['models.js','jouf.js'];
while(todo.length){
  const f=todo.pop(); if(seen.has(f))continue; seen.add(f);
  const t=readFileSync(join(root,'js',f),'utf8');
  writeFileSync(join(out,'js',f),t);
  for(const m of t.matchAll(/(?:from|import\()\s*["']\.\/([\w-]+\.js)["']/g))todo.push(m[1]);
}
console.log('cup static copy →',out,'('+seen.size+' game modules)');
