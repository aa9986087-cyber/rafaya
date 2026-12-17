// Private visual tour. Built on the offline practice server, never part of the Worker assets.
// --game: the same trial copy of the game WITHOUT the tour (its own town, the war scenarios button «🧪 سيناريوهات
// الحرب»), made to open as a page on its own (three.js and the fonts beside it, not from a CDN): dist/trial/.
import {readFile,writeFile,cp,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
process.chdir(new URL('../',import.meta.url).pathname);
const game=process.argv.includes('--game');
const path=game?'dist/trial/':'dist/visual/';
await mkdir(path,{recursive:true});
execFileSync(process.execPath,['scripts/bundle.mjs','--preview'],{stdio:'inherit'});
const read=f=>readFile(f,'utf8');
let page=await read('dist/rafaya-trial.html');
const moduleTag='<script type="module">';
const at=page.lastIndexOf(moduleTag);
if(at<0)throw Error('Missing game script');
let app=page.slice(at+moduleTag.length,page.lastIndexOf('</script>'));
const replace=(a,b)=>{
 if(!app.includes(a))throw Error('Trial build changed: '+a.slice(0,36));
 app=app.replace(a,()=>b);
};
// The shared demo needs no historical snapshot of the live world.
replace((await read('js/preview-jouf.js')).replace('export const','const').trim(),'const PV_JOUF = { plots: [], fronts: [] };');
replace('if (pvState.newSeen === PV_NEW.key)', 'if (globalThis.RAFAYA_CINEMA || pvState.newSeen === PV_NEW.key)');
if(!game)replace('state.world = { plot, owner: name, start: state.day };', 'cinemaLots(state); state.world = { plot, owner: name, start: state.day };');
replace('fr.srcdoc = html;', 'fr.srcdoc = html.replaceAll("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js",new URL("./vendor/three.module.min.js",location.href).href).replace(/<link[^>]*fonts[.]googleapis[.]com[^>]*>/g,"");');
replace('if (!marketPreview) setTimeout(() => playTruceTrailer(zeroEnter), 1200);','');
// Go straight to the town. Don't assemble a second copy for the menu's flyover.
replace('showMenu();\nmenuBackdrop();','showMenu();');
app=app.replaceAll('rafaya-visual-preview-v7',game?'rafaya-game-trial-v1':'rafaya-visual-studio-v1');
if(!game)app+='\n;'+await read('trials/cinema/showcase.js');
const fonts=(await read('trials/cinema/studio.css')).split('\n').filter(l=>l.startsWith('@font-face')).join('\n')+'\n';
page='<!doctype html><html lang="ar" dir="rtl"><head>'+page.slice(0,at)
 .replace(/<link rel="stylesheet" href="https:\/\/fonts[^>]+>/,game?'<link rel="stylesheet" href="fonts.css">':'<link rel="stylesheet" href="studio.css">')
 .replace('<title>تجربة الرافعية</title>',(game?'<title>الرافعية • تجربة اللعبة</title>':'<title>الرافعية • جولة في الجوف</title>')
  // what the page is, for search in claude.ai (no person or place the page does not show)
  +'<meta name="claude:search" content="'+(game
   ?'نسخة تجربة من لعبة الرافعية: مدينة ثلاثية الأبعاد بالصحراء تبنيها وتحارب فيها. زر «سيناريوهات الحرب» يحطك بحالة جاهزة: ضربات صواريخ وانهيار مباني وركام ودفاعات، تجربها وحدة بعد الثانية.'
   :'جولة مصورة في لعبة الرافعية: مدن الجوف ثلاثية الأبعاد، إطلاق الصواريخ، انهيار المباني والركام، والدفاعات بمستوياتها.')+'">')
 .replace('https://cdn.jsdelivr.net/npm/three@0.160.0/build/','./vendor/')
 .replace('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/','./vendor/')
 .replace('</style>',game?'</style></head><body class="at-menu">':'</style></head><body class="at-menu touring">')
 .replace('نجهّز الوادي…',game?'نجهّز الوادي…':'نجهّز المدينة…')
 +(game?'\n':'\n<script>globalThis.RAFAYA_CINEMA=true;globalThis.__QUIET=true;</script>')+'<script type="module" src="app.js"></script></body></html>';
await Promise.all([writeFile(path+'index.html',page),writeFile(path+'app.js',app),game?writeFile(path+'fonts.css',fonts):cp('trials/cinema/studio.css',path+'studio.css'),cp('trials/cinema/fonts',path+'fonts',{recursive:true}),...['three.module.min.js','jsm','THREE-LICENSE.txt','ASSETS-LICENSE.txt'].map(f=>cp('vendor/'+f,path+'vendor/'+f,{recursive:true}))]);
execFileSync(process.execPath,['--check',path+'app.js'],{stdio:'inherit'});
