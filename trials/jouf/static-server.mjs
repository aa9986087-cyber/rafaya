// The season server inside the page (static.mjs): the same core as server.mjs, kept in this browser.
// Each phone has its own season; nothing leaves it.
import {createCore} from './core.mjs';
const KEY=globalThis.CUP_KEY||'jouf-cup-trial';
const core=createCore({initial:globalThis.CUP_INITIAL||{scenario:'live'},
  load:()=>{try{return JSON.parse(localStorage.getItem(KEY))}catch{return null}},
  persist:json=>{try{localStorage.setItem(KEY,json)}catch{}}});
core.open(true,'static-viewer','static',{room:globalThis.CUP_ROOM!==false});
globalThis.cupCore=core; // (a trial page may play the game's server: real.html feeds a real match's strikes)
// the game and the control panel on one phone share the season: what one saves, the other takes
addEventListener('storage',e=>{if(e.key===KEY&&e.newValue)core.reload(e.newValue)});
setInterval(core.sweep,1000);
globalThis.cupServe=async(input,init={})=>{
  const url=new URL(typeof input==='string'?input:input.url,location.href);
  const head=new Headers(init.headers||{});
  // a town's plan (/api/plan on the game's server): a trial page that plays the game's server hands its own (real.html)
  if(url.pathname.endsWith('/api/plan')){
    const r=globalThis.cupPlan?.(+url.searchParams.get('plot'));
    return new Response(JSON.stringify(r||{error:'ما فيه رسمة'}),{status:r?200:404,headers:{'content-type':'application/json'}});
  }
  const [status,reply]=core.handle({method:(init.method||'GET').toUpperCase(),path:url.pathname.slice(url.pathname.indexOf('/api/')),
    query:url.searchParams,token:head.get('x-jouf-session'),type:head.get('content-type'),text:init.body||''});
  return new Response(JSON.stringify(reply),{status,headers:{'content-type':'application/json'}});
};
