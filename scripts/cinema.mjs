// Private visual tour. Built on the offline practice server, never part of the Worker assets.
import {readFile,writeFile,cp,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
process.chdir(new URL('../',import.meta.url).pathname);
const path='dist/visual/';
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
replace('state.world = { plot, owner: name, start: state.day };', 'cinemaLots(state); state.world = { plot, owner: name, start: state.day };');
replace('fr.srcdoc = html;', 'fr.srcdoc = html.replaceAll("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js",new URL("./vendor/three.module.min.js",location.href).href).replace(/<link[^>]*fonts[.]googleapis[.]com[^>]*>/g,"");');
replace('if (!marketPreview) setTimeout(() => playTruceTrailer(zeroEnter), 1200);','');
// Go straight to the town. Don't assemble a second copy for the menu's flyover.
replace('showMenu();\nmenuBackdrop();','showMenu();');
app=app.replaceAll('rafaya-visual-preview-v7','rafaya-visual-studio-v1');
app+='\n;'+await read('trials/cinema/showcase.js');
page='<!doctype html><html lang="ar" dir="rtl"><head>'+page.slice(0,at)
 .replace(/<link rel="stylesheet" href="https:\/\/fonts[^>]+>/,'<link rel="stylesheet" href="studio.css">')
 .replace('<title>تجربة الرافعية</title>','<title>الرافعية • جولة في الجوف</title>')
 .replace('https://cdn.jsdelivr.net/npm/three@0.160.0/build/','./vendor/')
 .replace('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/','./vendor/')
 .replace('</style>','</style></head><body class="at-menu touring">')
 .replace('نجهّز الوادي…','نجهّز المدينة…')
 +'\n<script>globalThis.RAFAYA_CINEMA=true;globalThis.__QUIET=true;</script><script type="module" src="app.js"></script></body></html>';
await Promise.all([writeFile(path+'index.html',page),writeFile(path+'app.js',app),cp('trials/cinema/studio.css',path+'studio.css'),cp('trials/cinema/fonts',path+'fonts',{recursive:true}),...['three.module.min.js','jsm','THREE-LICENSE.txt','ASSETS-LICENSE.txt'].map(f=>cp('vendor/'+f,path+'vendor/'+f,{recursive:true}))]);
execFileSync(process.execPath,['--check',path+'app.js'],{stdio:'inherit'});
