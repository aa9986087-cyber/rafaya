// «رسمة المواجهة» on a real match (the owner, 19 Dec 2026): every town of both alliances drawn as it really is (its plan
// from the game's server, /api/plan, baked once with the game's own meshes), and the match's strikes flying in.
// Each strike flies out of the middle of its town, so nobody learns where its launchers stand («الاماكن الاطلاق تكون دايم من
// النص»), and comes down where it really hit. At full view the map never slides («تصغر وتكبر ماتلف»); zoomed in, a finger
// moves it around («خل اقدر الف يمين يسار ياقربت»).
// Drawn from the game's own war (m.shots, m.towns, the plans' damage): nothing here decides anything.
import {background,drawPlate,mark,fly,puff,burst} from "./battle-map.js";

const GOLD="#f6c36a", BLUE="#71c6ff", N=100, REFRESH=10*60000;
const D="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const weak=(navigator.deviceMemory||8)<=4||(navigator.hardwareConcurrency||8)<=4;
const reduce=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
let stage, gx, ox, baker, bakerLoad, failed=false, disposeTimer, anim, w=0, h=0;
let view={s:1,x:0,y:0}, boxes=new Map(), layoutKey="", match=null, onFail=null;
const towns=new Map();       // plot → {plot, plan, img, key, dmg, accent, at, busy, wantAt}
const seen=new Set(), flights=[], booms=[];

export const realMapFailed=()=>failed;

function decode(r) {
  const list=[], roads=new Set(r.roads||[]);
  for(let i=0;i<N*N;i++){
    const c=r.tiles.substr(i*3,3);
    if(!c||c[0]===".") continue;
    const id=r.ids[D.indexOf(c[0])*64+D.indexOf(c[1])-1];
    if(!id) continue;
    list.push({x:i%N,y:i/N|0,id,lvl:c[2]==="_"?0:+c[2],span:r.spans?.[id]||1,road:roads.has(id)});
  }
  return {list,terr:r.terr||""};
}
function dmgMap(r){ return new Map((r.dmg||[]).map(([x,y,wd,flat])=>[x+":"+y,[wd,flat]])); }

async function engine() {
  if(baker||failed) return baker;
  bakerLoad??=import("./battle-models.js").then(({makeTownBaker})=>{baker=makeTownBaker();return baker})
    .catch(()=>{failed=true;onFail?.();return null});
  return bakerLoad;
}
// a town's plan and damage, at most every few seconds; baked again when its damage changed
async function load(t, force) {
  const now=Date.now();
  if(t.busy || (!force && t.plan && now-t.at<REFRESH) || now-(t.asked||0)<4000) return;
  t.busy=true; t.asked=now;
  try{
    const r=await (await fetch("/api/plan?plot="+t.plot)).json();
    if(!r||!r.tiles) return;
    const key=r.tiles.length+":"+JSON.stringify(r.dmg);
    if(!t.plan || t.planKey!==r.tiles.length+r.ids.join()) { t.plan=decode(r); t.planKey=r.tiles.length+r.ids.join(); t.key=""; }
    t.dmg=dmgMap(r); t.at=now;
    if(key!==t.key){
      const b=await engine(); if(!b) return;
      try{ t.img=b.bake(t.plan,t.accent,t.dmg); t.key=key; }
      catch{ failed=true; baker?.dispose(); baker=null; onFail?.(); return; }
      paint();
    }
  }catch{ /* the next look tries again */ }
  finally{ t.busy=false; }
}

function build() {
  stage=document.createElement("div");
  stage.className="rt-stage";
  stage.innerHTML='<canvas></canvas><canvas></canvas><div class="rt-labs"></div><p class="rt-wait">نرسم المدن…</p>'+
    '<div class="rt-zoom"><button type="button" data-z="in" aria-label="تكبير">＋</button><button type="button" data-z="out" aria-label="تصغير">－</button><button type="button" data-z="home" aria-label="كل المدن">⤢</button></div>';
  const [a,b]=stage.querySelectorAll("canvas"); gx=a.getContext("2d"); ox=b.getContext("2d");
  // zoom only: pinch, wheel, the buttons; a tap on a town comes close to it, another tap goes back
  const ptrs=new Map(); let moved=0, pinch=0;
  b.addEventListener("pointerdown",e=>{b.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,[e.clientX,e.clientY]);moved=0});
  b.addEventListener("pointermove",e=>{
    if(!ptrs.has(e.pointerId)) return;
    const o=ptrs.get(e.pointerId); ptrs.set(e.pointerId,[e.clientX,e.clientY]);
    if(ptrs.size===1){ // close in, a finger moves around the map («خل اقدر الف يمين يسار ياقربت»); at full view it stays put
      moved+=Math.abs(e.clientX-o[0])+Math.abs(e.clientY-o[1]);
      if(view.s>1.01){view.x+=e.clientX-o[0];view.y+=e.clientY-o[1];clampView();paint()}
      return}
    const [p,q]=[...ptrs.values()], d=Math.hypot(p[0]-q[0],p[1]-q[1]), r=stage.getBoundingClientRect();
    if(pinch) zoomAt(d/pinch,(p[0]+q[0])/2-r.left,(p[1]+q[1])/2-r.top);
    pinch=d; moved=99;
  });
  const up=e=>{
    ptrs.delete(e.pointerId); if(ptrs.size<2) pinch=0;
    if(e.type!=="pointerup"||moved>=6) return;
    if(view.s>1.15){home();return}
    const r=stage.getBoundingClientRect(), x=(e.clientX-r.left-view.x)/view.s, y=(e.clientY-r.top-view.y)/view.s;
    for(const box of boxes.values()) if(Math.abs(x-box.x)<box.w/2 && Math.abs(y-box.y)<box.h/2){focus(box);return}
  };
  b.addEventListener("pointerup",up); b.addEventListener("pointercancel",up);
  b.addEventListener("wheel",e=>{e.preventDefault();const r=stage.getBoundingClientRect();zoomAt(e.deltaY<0?1.15:1/1.15,e.clientX-r.left,e.clientY-r.top)},{passive:false});
  stage.querySelector(".rt-zoom").onclick=e=>{const z=e.target.closest("[data-z]")?.dataset.z; if(z==="in")zoomAt(1.4,w/2,h/2); else if(z==="out")zoomAt(1/1.4,w/2,h/2); else if(z) home();};
  new ResizeObserver(()=>layout(true)).observe(stage);
}
const clampView=()=>{view.x=Math.min(0,Math.max(w-w*view.s,view.x));view.y=Math.min(0,Math.max(h-h*view.s,view.y))};
function zoomAt(f,px,py){const s=Math.max(1,Math.min(7,view.s*f));f=s/view.s;view.x=px-(px-view.x)*f;view.y=py-(py-view.y)*f;view.s=s;clampView();paint()}
function focus(b){const s=Math.min(6,w/(b.w*.95),h/(b.h*.95));view.s=s;view.x=w/2-b.x*s;view.y=h/2-b.y*s;clampView();paint()}
function home(){view={s:1,x:0,y:0};paint()}
// close in the map holds the finger (it moves around); at full view the page scrolls as usual
const touchMode=()=>{if(stage)stage.style.touchAction=view.s>1.01?"none":"pan-y"};

// both alliances: one town each → one above the other; more → the first alliance on the right, the other on the left
function layout(resized) {
  if(!stage||!match) return;
  const A=match.sides[0], B=match.sides[1], one=A.length<=1&&B.length<=1, rows=Math.max(1,A.length,B.length);
  const width=stage.clientWidth||360;
  const height=one?Math.min(width*1.45,820):Math.min(1800,rows*(width*.49*.68+44)+16);
  stage.style.height=height+"px";
  const r=stage.getBoundingClientRect(); if(!r.width) return;
  const sized=r.width!==w||r.height!==h;
  w=r.width; h=r.height;
  if(sized){ const dpr=Math.min(weak?1.5:2,devicePixelRatio||1);
    for(const c of stage.querySelectorAll("canvas")){c.width=w*dpr;c.height=h*dpr;c.getContext("2d").setTransform(dpr,0,0,dpr,0,0)} }
  boxes=new Map();
  [A,B].forEach((list,side)=>list.forEach((c,k)=>{
    let box;
    if(one){ const bw=Math.min(w*.98,h*.5*1.5); box={x:w/2,y:h*(side?.735:.265),w:bw,h:bw*2/3}; }
    else { const bw=w*.49, row=(h-16)/rows; box={x:w*(side?.25:.75),y:6+row*(k+.5)-12,w:bw,h:bw*2/3}; }
    boxes.set(c.plot,{...box,plot:c.plot,side});
  }));
  if(resized||sized) clampView();
  paint();
}
const P=(box,u,v)=>[box.x+(u-.5)*box.w,box.y+(v-.5)*box.h];
const spotOf=(x,y,hh=0)=>baker?baker.spot(x,y,hh):[.5+(x-y)*.0065,.53+(x+y-99)*.0043];
function paint() {
  if(!stage||!w) return;
  background(gx,w,h);
  touchMode();
  gx.save(); gx.translate(view.x,view.y); gx.scale(view.s,view.s);
  for(const box of boxes.values()){
    const t=towns.get(box.plot);
    drawPlate(gx,{...box,w:box.w*.92,h:box.h*.92},t.accent);
    if(t.img) gx.drawImage(t.img,box.x-box.w/2,box.y-box.h/2,box.w,box.h);
  }
  gx.restore();
  stage.classList.toggle("ready",[...boxes.keys()].some(p=>towns.get(p)?.img));
  for(const el of stage.querySelectorAll(".rt-lab")){
    const box=boxes.get(+el.dataset.plot); if(!box){el.hidden=true;continue}
    el.hidden=false;
    el.style.left=(view.x+box.x*view.s)+"px";
    el.style.top=(view.y+(box.y+box.h*(box.side||match.sides[0].length>1||match.sides[1].length>1?.43:-.45))*view.s)+"px";
  }
  wake();
}

// a strike: out of the middle of its town, down where it hit; the town is baked again once it lands
function launch(x) {
  const A=boxes.get(x.from), B=boxes.get(x.to); if(!A||!B) return;
  flights.push({x,t0:performance.now(),dur:2600,all:x.n>0&&x.stop>=x.n});
}
function frame(now) {
  anim=null;
  if(!stage?.isConnected||document.hidden) return;
  ox.clearRect(0,0,w,h);
  ox.save(); ox.translate(view.x,view.y); ox.scale(view.s,view.s);
  let busy=false;
  for(const box of boxes.values()){            // smoke over what is badly hit
    const t=towns.get(box.plot); if(!t?.dmg) continue;
    let n=0;
    for(const [k,[wd,flat]] of t.dmg){ if(!(flat||wd>=60)||n++>=(weak?3:8)) continue;
      const [x,y]=k.split(":"); puff(ox,...P(box,...spotOf(+x,+y)),now,Math.min(1.2,box.w/420)*.5); busy=true; }
  }
  for(let i=flights.length-1;i>=0;i--){
    const f=flights[i], A=boxes.get(f.x.from), B=boxes.get(f.x.to);
    if(!A||!B){flights.splice(i,1);continue}
    const p=(now-f.t0)/f.dur, end=f.all?.8:1;
    const a=P(A,...spotOf(49.5,49.5,1)), b=P(B,...(Number.isInteger(f.x.x)?spotOf(f.x.x,f.x.y):spotOf(49.5,49.5)));
    const color=A.side?BLUE:GOLD;
    if(p<end){ fly(ox,a,b,Math.max(0,p),color,"missile"); mark(ox,...b,"#ff705e",5+2*Math.max(0,p)); }
    else if(!f.done){ f.done=true; const q=end, lift=Math.min(84,Math.hypot(a[0]-b[0],a[1]-b[1])*.34);
      f.bx=a[0]+(b[0]-a[0])*q; f.by=a[1]+(b[1]-a[1])*q-lift*4*q*(1-q); f.at=now;
      if(!f.all){ booms.push({plot:f.x.to,x:f.x.x,y:f.x.y,at:now}); const t=towns.get(f.x.to); if(t) load(t,true); } }
    if(f.done&&f.all){ const q=(now-f.at)/1400; if(q<1) burst(ox,f.bx,f.by,Math.max(0,q),true); else flights.splice(i,1); }
    else if(f.done) flights.splice(i,1);
    busy=true;
  }
  for(let i=booms.length-1;i>=0;i--){
    const b=booms[i], q=(now-b.at)/1600, box=boxes.get(b.plot);
    if(q>1||!box){booms.splice(i,1);continue}
    burst(ox,...P(box,...(Number.isInteger(b.x)?spotOf(b.x,b.y):spotOf(49.5,49.5))),Math.max(0,q),false); busy=true;
  }
  ox.restore();
  if(busy&&!reduce()) anim=setTimeout(()=>requestAnimationFrame(frame),weak?60:36);
}
function wake(){ if(!anim&&stage?.isConnected) anim=requestAnimationFrame(frame); }

/** Put the map in its place on the page (each redraw replaces the page; the map, its pictures and flights carry on). */
export function attachRealMap(slot, s, m, sides, fail) {
  if(!slot) return;
  onFail=fail;
  clearTimeout(disposeTimer);
  if(!stage) build();
  slot.replaceWith(stage);
  const key=m.id+"|"+sides.map(l=>l.map(c=>c.plot).join(",")).join("/");
  match={id:m.id,sides};
  const labs=stage.querySelector(".rt-labs");
  if(key!==layoutKey){
    layoutKey=key; view={s:1,x:0,y:0}; flights.length=0; booms.length=0;
    labs.innerHTML=sides.map((l,i)=>l.map(c=>`<div class="rt-lab" data-plot="${c.plot}" style="--c:${i?BLUE:GOLD}"><b></b><i></i></div>`).join("")).join("");
  }
  sides.forEach((l,i)=>l.forEach(c=>{
    if(!towns.has(c.plot)) towns.set(c.plot,{plot:c.plot,accent:i?BLUE:GOLD,at:0});
    const t=towns.get(c.plot); if(t.accent!==(i?BLUE:GOLD)){t.accent=i?BLUE:GOLD;t.key=""}
    const el=labs.querySelector(`[data-plot="${c.plot}"]`);
    if(el){el.querySelector("b").textContent=c.city;el.querySelector("i").textContent=(Math.round((c.hurt||0)*100)/100)+"٪"}
    load(t);
  }));
  // strikes this page has not shown yet fly in; on the first look only the newest two
  const shots=(m.shots||[]).filter(x=>towns.has(x.from)&&towns.has(x.to));
  const first=!seen.has("m:"+m.id); seen.add("m:"+m.id);
  const fresh=shots.filter(x=>!seen.has(x.id)); shots.forEach(x=>seen.add(x.id));
  (first?fresh.slice(-2):fresh.slice(-6)).forEach((x,i)=>setTimeout(()=>launch(x),i*500));
  requestAnimationFrame(()=>layout(false));
}
/** Leaving the page: keep the pictures for a quick come-back, free the 3D context if it does not. */
export function detachRealMap() {
  clearTimeout(disposeTimer);
  disposeTimer=setTimeout(()=>{ if(stage?.isConnected) return; baker?.dispose(); baker=null; bakerLoad=null; },4000);
}
