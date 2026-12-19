// The cup inside the real game, for the developer only (the owner, 18 Dec 2026: «ارفع باللعبه … لا يطلع شي للناس»):
// node trials/jouf/site.mjs → cup/ at the repository root (copied to the site by scripts/copy-site.mjs).
// The centre and its season server run in the developer's browser, as the phone-only trial; js/cup.js opens it.
// Needs esbuild (ESBUILD=path, or npx fetches it). Commit cup/ after building.
import {execFileSync} from 'node:child_process';
import {readdirSync, rmSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
const here=dirname(fileURLToPath(import.meta.url)), root=join(here,'../..'), tmp=join(root,'dist/cup-site-tmp'), out=join(root,'cup');
execFileSync('node',[join(here,'static.mjs'),tmp],{stdio:'inherit',env:process.env});
rmSync(out,{recursive:true,force:true});
const copy=(from,to)=>{
  for(const f of readdirSync(from)){
    if(from===tmp&&f==='index.html')continue; // the trial's own game page: the real game is the game here
    const a=join(from,f), b=join(to,f);
    if(statSync(a).isDirectory()){mkdirSync(b,{recursive:true});copy(a,b)}
    else{mkdirSync(to,{recursive:true});copyFileSync(a,b)}
  }
};
copy(tmp,out);
rmSync(join(out,'server.js'),{force:true}); // the season runs on the game's server now (src/cup), not in the phone
// the in-town styles, with paths made relative to cup/
writeFileSync(join(out,'city.css'),readFileSync(join(here,'city.css'),'utf8').replace(/url\(\/hero\.webp\)/g,'url(hero.webp)'));
rmSync(tmp,{recursive:true,force:true});
// the season server for the game's Worker (src/worker.js): the same modules, node:crypto swapped for the Web one
const srv=join(root,'src/cup');
rmSync(srv,{recursive:true,force:true});mkdirSync(srv,{recursive:true});
for(const f of ['core.mjs','season.mjs','alliances.mjs','combat.mjs','extras.mjs','crypto-web.mjs'])
  writeFileSync(join(srv,f),'// copied from trials/jouf/'+f+' by trials/jouf/site.mjs (branch «دوري-أبطال-الجوف»): change it there\n'+
    readFileSync(join(here,f),'utf8').replace("from './public/badge.js'","from './badge.js'").replace(/from ['"]node:crypto['"]/g,"from './crypto-web.mjs'"));
// the crest's data and check (public/badge.js), shared with the centre
writeFileSync(join(srv,'badge.js'),'// copied from trials/jouf/public/badge.js by trials/jouf/site.mjs: change it there\n'+readFileSync(join(here,'public/badge.js'),'utf8'));
console.log('season server → '+srv);
console.log('cup → '+out);
