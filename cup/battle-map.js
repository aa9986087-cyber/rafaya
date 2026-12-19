// One cartographic base, four cached, low-detail 3D districts, and a light
// transparent layer which animates only when the broadcast has live events.
const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const weak = (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4;
const TAU = Math.PI*2, GOLD="#f6c36a", BLUE="#71c6ff";
export const tint = (m,c) => c.team===m.a ? GOLD : BLUE;
const clamp = x => Math.max(0, Math.min(x,1));
const chips = new Map();
let lazyGeometry, engine, releaseTimer, renderFailed;

function release() {
  chips.clear();
  engine?.dispose();
  engine = null;
}

function tilePoint({x,y,id}) {
  if(x===-1 && y===-1) return [.136,.66];
  const offset = id==="airbase" ? 2 : 0;
  return [.5 + (x-y)*Math.SQRT1_2/16.2,.53 + (x+y+offset-9)*.413/10.8];
}

function project(box, b) {
  const [u,v] = tilePoint(b);
  return [box.x+(u-.5)*box.w, box.y+(v-.5)*box.h];
}

function ring(ctx, x,y,r, color) {
  ctx.beginPath(); ctx.arc(x,y,r,0,TAU); ctx.strokeStyle=color; ctx.stroke();
}

// A fully offline relief chart with contour lines. Baked at most once per size.
let terrain;
function background(ctx,w,h) {
  const sw=Math.ceil(w), sh=Math.ceil(h);
  if(terrain?.width!==sw || terrain?.height!==sh) {
    terrain = document.createElement("canvas");
    terrain.width=sw; terrain.height=sh;
    const c=terrain.getContext("2d");
    const pixels=c.createImageData(sw,sh);
    const {sin,cos,hypot}=Math;
    for(let j=0; j<sh; j++) for(let i=0; i<sw; i++) {
      const x=i/sh, y=j/sh, k=(i+j*sw)*4;
      const z=sin(x*6+y*4)+.6*cos(y*15+x*6)+.26*sin(x*22+y*16+sin(y*9)*3)+.07*cos(x*64+y*30+sin(x*29)*2);
      const contours = Math.abs((z*4+20)%1-.5)<.065;
      const center = Math.max(0,1-hypot(x-.5*sw/sh,y-.5));
      const light=14 + z*1.6 + (contours?5:0) + 8*center + ((i*j)%7)*.5;
      pixels.data[k]=light*.45; pixels.data[k+1]=light*1.12; pixels.data[k+2]=light*1.77; pixels.data[k+3]=255;
    }
    c.putImageData(pixels,0,0);
    const cell=w<500?32:44;
    c.strokeStyle="rgba(133,195,240,.063)";
    c.fillStyle="rgba(156,202,242,.22)";
    c.beginPath();
    for(let x=w/2%cell; x<w; x+=cell) {
      c.moveTo(x,0); c.lineTo(x,h);
      for(let y=h/2%cell; y<h; y+=cell) c.fillRect(x-1,y-1,2,2);
    }
    for(let y=h/2%cell; y<h; y+=cell){c.moveTo(0,y); c.lineTo(w,y)}
    c.stroke();
    c.lineWidth=.9;
    for(const r of [.115,.285,.396,.54]) ring(c,w/2,h/2,h*r,"#699ccc24");
    c.beginPath();
    for(let i=0;i<120;i++) {
      const x=Math.sin(TAU*i/120),y=Math.cos(TAU*i/120);
      c.moveTo(w/2+x*h*.285,h/2+y*h*.285);
      c.lineTo(w/2+x*(h*.285+(i%5===0?9:4)),h/2+y*(h*.285+(i%5===0?9:4)));
    }
    c.strokeStyle="#699ccc35"; c.stroke();
  }
  ctx.drawImage(terrain,0,0,w,h);
}

// Vector isometric fallback while game meshes load or WebGL is unavailable.
function line(ctx,points,color,fill) {
  ctx.beginPath();
  points.forEach(([x,y],i)=>i===0?ctx.moveTo(x,y):ctx.lineTo(x,y));
  if(fill){ctx.closePath();ctx.fillStyle=color;ctx.fill()}
  else {ctx.strokeStyle=color; ctx.stroke()}
}
function fallback(ctx,box,c,accent) {
  const {x,y,w,h}=box;
  const diamond = (x,y,r,color) => line(ctx,[[x-r,y],[x,y-r*.58],[x+r,y],[x,y+r*.58]],color,true);
  diamond(x,y+h*.05,w*.44,"#26364a");
  for(const b of [...c.buildings].sort((a,b)=>(a.x+a.y)-(b.x+b.y))) {
    const [bx,by]=project(box,b), r=w*(b.id==="airbase"?.119:.04);
    const height=b.flat?2:b.id==="powerroad"?1:(2+(b.lvl||0)*.53)*w*.009;
    line(ctx,[[bx-r,by-height],[bx,by-height+.58*r],[bx,by+.58*r],[bx-r,by]],"#546477",true);
    line(ctx,[[bx+r,by-height],[bx,by-height+.58*r],[bx,by+.58*r],[bx+r,by]],"#36445c",true);
    diamond(bx,by-height,r,b.flat?"#444753":b.id==="powerroad"?"#1d2a3c":/radar|def|missile/.test(b.id)?accent:"#acb6bb");
  }
}
function drawPlate(ctx, box, accent) {
  const {x,y,w,h}=box;
  const grad=ctx.createRadialGradient(x,y,0,x,y,w*.55);
  grad.addColorStop(0,accent+"50"); grad.addColorStop(1,accent+"00");
  ctx.fillStyle=grad; ctx.fillRect(x-w*.55,y-h*.6,w*1.1,h*1.2);
  ctx.save();
  ctx.translate(x,y+h*.026); ctx.scale(1,.58);
  ctx.lineWidth=1.5;
  ring(ctx,0,0,w*.51,accent+"78");
  ctx.setLineDash([2,5]); ring(ctx,0,0,w*.54,accent+"6f");
  ctx.restore();
}
function mark(ctx,x,y,color,r=10) {
  ctx.save();
  ctx.lineWidth=1.6;
  ring(ctx,x,y,r,color);
  ctx.fillStyle=color+"40";ctx.fill();
  for(let i=0;i<4;i++) {
    const a=TAU*i/4, dx=Math.sin(a), dy=Math.cos(a);
    line(ctx,[[x+(r-4)*dx,y+(r-4)*dy],[x+(r+4)*dx,y+(r+4)*dy]],color);
  }
  ctx.restore();
}
function fly(ctx,source,destination,t,accent,kind) {
  const [x,y]=source, [u,v]=destination;
  const lift=Math.min(84,Math.hypot(x-u,y-v)*.34);
  const point=p=>[x+(u-x)*p,y+(v-y)*p-lift*4*p*(1-p)];
  const [cx,cy]=point(t);
  ctx.save();
  ctx.beginPath(); ctx.moveTo(x,y);
  ctx.quadraticCurveTo((x+u)/2,(y+v)/2-2*lift,u,v);
  ctx.setLineDash([4,4]);ctx.strokeStyle=accent+"aa";ctx.lineWidth=1.3;ctx.stroke();
  ctx.setLineDash([]);
  for(let i=1;i<=7;i++){
    ctx.lineWidth=(8-i)*.45;
    ctx.globalAlpha=(8-i)*.12;
    line(ctx,[point(Math.max(0,t-i*.018)),point(Math.max(0,t-(i-1)*.018))],accent);
  }
  ctx.globalAlpha=1;
  ctx.translate(cx,cy);
  ctx.rotate(Math.atan2(v-y-lift*4*(1-2*t),u-x));
  ctx.shadowColor=accent;
  ctx.shadowBlur=7;
  const shape=kind==="plane"||kind==="drone"?
    [[12,0],[3,2],[-3,10],[-6,10],[-4,2],[-7,2],[-10,5],[-11,0],[-10,-5],[-7,-2],[-4,-2],[-6,-10],[-3,-10],[3,-2]]:
    [[7,0],[2,2],[-4,2],[-7,4],[-6,0],[-7,-4],[-4,-2],[2,-2]];
  line(ctx,shape,"#fff7e5",true);
  ctx.restore();
}

function puff(ctx,x,y,time,scale) {
  ctx.save(); ctx.translate(x,y);ctx.scale(scale,scale);
  for(let i=0;i<4;i++){
    const p=(time*.00055+i*.25)%1;
    ctx.beginPath();ctx.arc(-9*p, -p*26-4,3+p*7,0,TAU);ctx.fillStyle='rgba(28,31,39,'+(.7-p*.65)+')';ctx.fill();
  }
  ctx.beginPath();ctx.arc(0,0,4+Math.cos(time*.018),0,TAU);ctx.fillStyle="#ff8530";ctx.fill();
  ctx.restore();
}

function burst(ctx,x,y,p,defended) {
  const color=defended?"#9ef2fe":"#ffc34f";
  ctx.save();
  ctx.globalAlpha=1-p;ctx.lineWidth=2.3;ring(ctx,x,y,6+p*32,color);
  ctx.shadowBlur=14;ctx.shadowColor=defended?color:"#ff722b";ctx.fillStyle=color;
  for(let j=0;j<18;j++){
    const a=j*TAU/18,l=(j%4+2)*9*p;
    ctx.fillRect(x+Math.sin(a)*l,y+Math.cos(a)*l,3,3);
  }
  ctx.beginPath();ctx.arc(x,y,Math.min(p*70,13),0,TAU);ctx.fill();
  ctx.restore();
}

export function mountMap(container, s, m, view, select) {
  clearTimeout(releaseTimer);
  const b=m.battle;
  const stamp=performance.now(), nowAt=b.now ?? s.now;
  const speed=m.status==="live"?s.speed:0;
  const cards = [...container.querySelectorAll("[data-district]")];
  const layers = [...container.querySelectorAll("canvas")];
  const [grid,overlay]=layers.map(c=>c.getContext("2d"));
  let w,h,boxes,visible=true,closed=false,animation,loadTimer,previous=0;
  const cities=b.cities.filter(c=>!view.focus.length || view.focus.includes(c.id));
  const byTeam=id=>cities.filter(c=>c.team===id);
  const active=() => !closed && !document.hidden && visible;
  function locate(c) {
    const single=cities.length===1, across=cities.length===2 && w>490;
    const right=c.team===m.a;
    const multi=cities.length>2;
    const index=multi?byTeam(c.team).indexOf(c):cities.indexOf(c);
    const col=multi||across ? .235+(right?.53:0) : .5;
    const row=single ? .425 : across?.44:.205+.486*index;
    const width=(single?Math.min(w*.92,h*1.28):across?Math.min(w*.44,h*.95):Math.min(w*(multi?.468:.8),h*.552))*view.zoom;
    return {x:w*col,y:h*row,w:width,h:width*2/3};
  }
  function paintGrid() {
    background(grid,w,h);
    for(const c of cities){
      const box=boxes.get(c.id);
      const {x,y,w:width,h:height}=box;
      const image=chips.get(c.id);
      drawPlate(grid,box,tint(m,c));
      if (image && image.city===c.city) grid.drawImage(image.canvas,x-width/2,y-height/2,width,height);
      else fallback(grid,box,c,tint(m,c));
      const label=cards.find(label=>label.dataset.district===c.id);
      if(label) {
        label.hidden=false; label.style.left=x+"px";
        label.style.top=Math.min(h-label.offsetHeight-5,y+height*.405)+"px";
      }
    }
    if(view.target) {
      const box=boxes.get(view.target);
      if(box) for(const t of view.targets) {
        mark(grid,...project(box,t),"#ff705e",cities.length===1?11:6);
      }
    }
    if(cities.length===1) {
      const c=cities[0],box=boxes.get(c.id);
      if(!c.portDown) mark(grid,...project(box,{x:-1,y:-1}),"#8bdcff",8);
    }
  }
  function updateModel() {
    if(!active() || !engine || !boxes) return;
    for(const c of cities) {
      const key=c.city+c.portDown+c.team+c.buildings.map(v=>v.id+v.x+','+v.y+','+v.lvl+(v.flat?'f':Math.floor(v.wd/25))).join(':');
      if(chips.get(c.id)?.key===key) continue;
      try {
        const canvas=engine.render(c,tint(m,c));
        if(chips.size>=4 && !chips.has(c.id)) chips.delete(chips.keys().next().value);
        chips.set(c.id,{key,canvas,city:c.city});
      } catch {
        release(); renderFailed=true; return;
      }
      paintGrid();
      loadTimer=setTimeout(updateModel,weak?120:50);
      return;
    }
  }
  function loadModels() {
    if(!active() || renderFailed) return;
    if(engine) return updateModel();
    lazyGeometry??=import("./battle-models.js");
    lazyGeometry.then(({makeDistrictRenderer})=>{
      if(!active()) return;
      engine??=makeDistrictRenderer();
      updateModel();
    }).catch(()=>{renderFailed=true});
  }
  function animate(time) {
    animation=null;
    if(!active() || !boxes) return;
    if(time-previous<1000/(weak ? 15 : 25)){
      animation=requestAnimationFrame(animate); return;
    }
    const now=nowAt+(time-stamp)*speed;
    previous=time;
    overlay.clearRect(0,0,w,h);
    let animated=false;
    for(const c of cities){
      const box=boxes.get(c.id);
      const damaged=c.buildings.filter(d=>d.wd>=60 || d.flat).slice(0,weak?3:8);
      for(const d of damaged){
        puff(overlay,...project(box,d),time,Math.min(1.3,box.w/350));
        animated=true;
      }
    }
    for(const e of b.events) {
      const from=boxes.get(e.from), to=boxes.get(e.to);
      if(!from && !to) continue;
      const pos=to && Number.isFinite(e.x)?project(to,e):[to?.x??w/2,to?.y??h/2];
      const showFlight = e.type==="launch" && e.at<=now && now<=e.arriveAt;
      if(showFlight) {
        const start=from?[from.x,from.y]:[pos[0]>w/2?-8:w+8,-4];
        const end=to?pos:[start[0]>w/2?-8:w+8,24];
        const source=b.cities.find(c=>c.id===e.from);
        const t=clamp((now-e.at)/Math.max(1,e.arriveAt-e.at));
        fly(overlay,start,end,t,source?tint(m,source):GOLD,b.weapons[e.weapon]?.kind);
        if(to) mark(overlay,...pos,"#ff705e",7+3*t);
        animated=true;
      }
      if(to && ["hit","intercept"].includes(e.type) && now-e.at>=0 && now-e.at<2400*Math.max(1,speed)){
        const delay=Math.max(2400,2400*Math.max(1,speed));
        const p=clamp((now-e.at)/delay);
        burst(overlay,pos[0],pos[1]-(e.type==="intercept"?32:0),p,e.type==="intercept");
        animated=true;
      }
    }
    if(animated && speed>0 && !reduce()) animation=requestAnimationFrame(animate);
  }
  function wake() {
    if(!active()) return;
    clearTimeout(loadTimer);
    loadTimer=setTimeout(loadModels,32);
    if(!animation) animation=requestAnimationFrame(animate);
  }
  function fit() {
    const rect=container.getBoundingClientRect();
    if(!rect.width || !rect.height) return;
    w=rect.width;h=rect.height;
    const scale=Math.min(weak?1.3:2,devicePixelRatio || 1);
    for(const canvas of layers){
      canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
      canvas.getContext("2d").setTransform(scale,0,0,scale,0,0);
    }
    boxes=new Map(cities.map(c=>[c.id,locate(c)]));
    paintGrid();wake();
  }
  function tap(event) {
    if(!boxes) return;
    const rect=container.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
    for(const c of cities){
      const box=boxes.get(c.id);
      if(Math.abs(x-box.x)>box.w*.56 || Math.abs(y-box.y)>box.h*.52) continue;
      if(cities.length>1){select(c);return}
      let nearest, best=Math.max(16,box.w*.055);
      for(const tile of [...c.buildings,{id:"port",x:-1,y:-1,name:"الميناء الحربي",flat:c.portDown}]){
        const [bx,by]=project(box,tile);
        const d=Math.hypot(bx-x,by-y);
        if(d<best) {best=d;nearest=tile}
      }
      if(nearest) select(c,nearest);
      return;
    }
  }
  fit();
  const size=new ResizeObserver(fit);
  size.observe(container);
  const shown=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible) wake()});
  shown.observe(container);
  document.addEventListener("visibilitychange",wake);
  layers[1].addEventListener("click",tap);
  return ()=>{
    closed=true;
    clearTimeout(loadTimer);
    cancelAnimationFrame(animation);
    size.disconnect();shown.disconnect();
    document.removeEventListener("visibilitychange",wake);
    layers[1].removeEventListener("click",tap);
    // A state refresh replaces the DOM. Reuse the cached geometry on immediate
    // remount but free the GPU context when actually leaving the match.
    releaseTimer=setTimeout(()=>{release();terrain=null},900);
  };
}

// Intro reuses the map's existing snapshots, with no second WebGL context.
export function filmCity(canvas,id) {
  const image=chips.get(id)?.canvas;
  if(!image) return false;
  canvas.width=image.width;
  canvas.height=image.height;
  canvas.getContext("2d").drawImage(image,0,0);
  return true;
}

// the real match's map (real-map.js) draws with the same pieces
export {background,drawPlate,mark,fly,puff,burst};
