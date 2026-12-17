// Sample districts for the private game. Decoration only, all placed using the existing catalogue.
function cinemaLots(s){
 const put=(x,y,id,lvl=0)=>{
   if(!B[id])throw Error(id);
   const t=s.tiles[idx(x,y)]; t.t="sand";
   t.b={id,lvl,res:id==='house'?[3,6,10,16,42,92,170,255][lvl]:0,cond:100};
 };
 // Old centre, arcades and a new residential quarter facing the palms.
 for(let x=27;x<=44;x++){
   put(x,30,"asphalt");
   if(x>=33 && x<40){
     put(x,29,["house","hotel","mall","house","bank","hotel","house"][x-33],[5,1,1,5,1,2,4][x-33]);
     put(x,31,"house",[2,3,4,3,4,3,2][x-33]);
     put(x,32,["palms","park","flowers","bigfountain","park","flowers","olivetree"][x-33]);
     put(x,33,["cafe","house","streetpalm","park","streetpalm","house","cafe"][x-33],x===34?3:x===38?2:0);
   }
 }
 for(let x=26;x<=31;x++){put(x,35,"road");put(x,33,"road");put(x,34,"house",[1,0,1,1,2,1][x-26]);}
 for(let y=30;y<=35;y++)put(26,y,"road");
 for(let x=27;x<=31;x++){put(x,32,["house","house","streetpalm","well","house"][x-27],x===27?1:0);put(x,31,["house","house","souq","house","house"][x-27],x===29?0:2);}
 for(const x of [30,40]){put(x,18,x===40?"roundabout":"signal");put(x,15,"signal");put(x,21,"signal");}
 put(32,30,"signal");put(40,30,"roundabout");
 s.tiles[idx(40,18)].b.monument="bigfountain";
 for(let x=30;x<=40;x++) put(x,12,'asphalt');
 for(const x of [30,40]) for(let y=13;y<15;y++)put(x,y,'asphalt');
 for(let x=31;x<40;x++){
   put(x,13,"house",[4,5,6,6,7,5,4,5,6][x-31]);
   put(x,14,["hotel","park","house","streetpalm","park","bigmosque","house","streetpalm","mall"][x-31],[1,0,5,0,0,0,6,0,2][x-31]);
 }
 for(const [x,y,id,l] of [[32,17,"park"],[34,17,"streetpalm"],[36,17,"park"],[37,17,"hotel",2],[36,19,"park"],[38,19,"streetpalm"],[39,19,"cafe",1],[34,19,"park"],[32,19,"streetpalm"],[37,20,"house",4],[38,20,"house",5],[39,20,"house",3],[35,20,"house",4],[36,20,"house",3],[31,18,"avenue",1],[40,33,"avenue",0]])put(x,y,id,l);
 // A low waterfront promenade, the quay, then higher buildings inland.
 for(let x=28;x<=63;x++){
   put(x,0,x%6===0?"flowers":x%4===0?"olivetree":x%2===0?"streetpalm":"lantern");
   put(x,1,"asphalt");
   const id=["cafe","house","park","hotel","house","streetpalm","grocery","house","mosque","house","flowers","house"][x%12];
   put(x,2,id,id==="house"?2+x%3:id==="hotel"?1:0);
   if(x%3!==0)put(x,3,x%2?"house":"park",x%2?3+(x%4):0);
   if(x%5===0)put(x,4,"palms");
 }
 for(const x of [30,40])for(let y=1;y<13;y++)put(x,y,y===1||y===12?"signal":"asphalt");
 for(let x=30;x<=40;x++)put(x,7,"asphalt");
 for(let x=31;x<=39;x++){
   put(x,6,x%2?"olive":"palms");put(x,8,x%2?"palms":"olive");
   put(x,11,x===35?"park":"house",x===35?0:3+(x%3));
 }
 // The defences by upgrade, beside the base: each row one kind, its three levels side by side (the owner, 17 Dec
 // 2026: «اشكال المباني الدفاعيه ... خله على حسب التطويرات»).
 ["airdef","radar","fortdef","missilepad"].forEach((id,r)=>[0,1,2].forEach(l=>put(56+l,45+r*2,id,l)));
 // Gentle transition from villas to the denser high street.
 for(const x of [34,35,37,39])put(x,31,"house",x===35?2:3);
 s.pop=s.tiles.reduce((n,t)=>n+(t.b?.res||0),0);
}

// The regular map and its interaction, populated with fictitious neighbours.
// All visits have a real packed practice save, never a production player id.
function cinemaMap(){
 const neighbours=[
   [21,9,"عين النخل",1],[26,9,"الضباب",3],[29,11,"المنارة",5],
   [21,12,"المزارع",2],[27,13,"الفيحاء",4],[22,15,"هضبة الغيم",5],
   [29,16,"السدرة",3],[24,17,"الجزيرة",1],[20,18,"الذهبية",4],
   [23,20,"الريحان",0],[30,20,"الدرة",2],[25,7,"الواحة",5],
   [18,14,"الغربية",1],[28,7,"السهل",2],[31,14,"المرسى",3],
   [22,7,"العقيق",2],[25,22,"عين الوادي",1]
 ];
 const plots=neighbours.map(([x,y,town,era],i)=>{
   const plot=worldPlot(x,y),owner="عمدة "+town;
   if(!pvState.plots[plot]){
     const state=pvTown(town,plot,owner,era,()=>{});
     state.pop=[78,670,2535,7420,12961,28537][era]+i;
     pvState.players[owner]={name:owner,plot,created:Date.now()-86400000,bot:"local"};
     pvState.plots[plot]={plot,owner,town,terrain:"plain",pop:state.pop,happy:74,money:state.money,era,updated:Date.now(),snapshot:pack(state)};
   }
   return plot;
 });
 const route=globalThis.RAFAYA_PREVIEW;
 globalThis.RAFAYA_PREVIEW=async (path,body)=>{
   const r=await route(path,body);
   if(path==="/world/map"&&!body){
     r.tags={...r.tags};
     const marks=[[0,3,"truce"],[1,4,"warning"],[2,6,"war"],[3,5,"war"],[7,8,"war"]];
     r.fronts=[...r.fronts,...marks.map(([a,b,state])=>({a:plots[a],b:plots[b],state,hitsA:3,hitsB:2,until:Date.now()+3600000}))];
     const label=(i,t)=>r.tags[plots[i]]={...r.tags[plots[i]],...t};
     label(2,{flag:{c1:"#205953",c2:"#f3d079",mark:0}});label(5,{wanted:750});
     for(const [i,j] of [[4,6],[6,4]]) label(i,{ally:{with:plots[j],name:"الواحة",color:"#138960",badge:"◆"}});
   }
   return r;
 };
}
(async()=>{
 const svg={
  city:'M2 21h20M4 21V9h5v12m0-14 4-4 4 4v14m0-11h4v11M13 3V1m0 8v2m0 4v2m-7-4v1m0 3v1',
  sea:'M2 20q2 2 5 0t5 0 5 0 5 0M6 17l-3-5 9-3 9 3-3 5m-6-8v7M6 11V6h12v5M10 6V3h4v3',
  war:'M12 1v5M12 18v5M1 12h5m12 0h5M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  map:'m2 5 6-3 8 3 6-3v17l-6 3-8-3-6 3zM8 2v17m8-14v17',
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  night:'M21 14A9.5 9.5 0 0 1 10 3 9.5 9.5 0 1 0 21 14Z M18 2v5m-2.5-2.5h5',
  rain:'M5 16a4 4 0 0 1-1-8 7 7 0 0 1 13.5 0A4 4 0 0 1 19 16M8 14l-2 5m7-4-2 6m6-7-2 5',
  dusk:'M2 17h20m-15 3h10M6 14a6 6 0 0 1 12 0M12 2v2M5 6 3 4m16 2 2-2M2 12h1m18 0h1',
  play:'M6 3.5 20 12 6 20.5Z', back:'m20 13-8-8-8 8m8-8v14',
  tour:'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 8l-2 6-6 2 2-6z',
  reset:'M3 12a9 9 0 1 0 3-6L3 9M3 4v5h5'
 };
 const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+svg[k]+'"/></svg>';
 const groups={
  city:[["towers","الأبراج"],["center","الوسط"],["house","الفلل"],["past","التراث"],["lake","البحيرة"]],
  sea:[["port","الميناء"],["fleet","الأسطول"],["manage","إدارة الميناء"]],
  war:[["launch","إطلاق"],["ruin","انهيار"],["defs","دفاعات"],["jet","مقاتلة"],["ship","بارجة"],["sub","غواصة"]]
 };
 const views={
   towers:[36.2,17.9,1.33,.58,.61,.79],
   center:[36,34.9,1.6,.62,-.46,.38],
   house:[36,30.95,2.05,.56,-.48,.36],
   past:[29,33.85,2.1,.54,.61,.28],
   lake:[40.6,40.8,1.23,.72,.38,.34],
   launch:[51,45.65,1.52,.57,.52,.2],
   defs:[57,48.2,1.2,.62,.25,.16]
 };
 const hours=[["sun","نهار",.605,0],["dusk","غروب",.716,0],["night","ليل",.9,0],["rain","مطر",.665,1]];
 let h=location.hash==="#night"?2:0,group="city",active="towers",locked=false,token=0;
 window.RAFAYA_PREVIEW_LIGHT=()=>hours[h][2];
 window.RAFAYA_PREVIEW_WEATHER=()=>({rain:hours[h][3],wet:hours[h][3]});
 await enterWorldTown();
 if(!worldMode) return;
 cinemaMap();
 // the «انهيار» scene's damage, told back by the trial server's war state until another scene puts the towers back
 // (the town takes its damage from that state: without it the rubble went back up in scaffolding a few seconds later)
 let ruinKeep=null,ruinRows=[];
 const route=globalThis.RAFAYA_PREVIEW;
 globalThis.RAFAYA_PREVIEW=async(path,body)=>{
   const r=await route(path,body);
   if(path==="/world/war/state"&&ruinRows.length&&r&&!r.error) r.damage=[...(r.damage||[]).filter(d=>!ruinRows.some(q=>q.x===d.x&&q.y===d.y)),...ruinRows.map(q=>({...q,at:Date.now()}))];
   return r;
 };
 const root=document.createElement("div");root.id="visualTour";
 const btn=(key,caption,symbol)=>'<button type="button" data-v="'+key+'">'+(symbol?icon(symbol):"")+caption+'</button>';
 root.innerHTML='<div class="vt-top"><div class="vt-name">'+icon("compass")+'<div><b>الرافعية</b><span>جولة تجريبية</span></div></div><div class="vt-tools">'+btn("time","","sun")+btn("play","العب","play")+'</div></div><div class="vt-dock"><nav class="vt-sub" aria-label="المشاهد"></nav><nav class="vt-main" aria-label="الجولة">'+[["city","المدينة"],["sea","البحر"],["war","المعارك"],["map","الخريطة"]].map(([id,title])=>btn(id,title,id)).join("")+'</nav></div><div class="vt-return">'+btn("back","الجولة","tour")+'</div>';
 document.body.append(root);
 const get=k=>root.querySelector('[data-v="'+k+'"]');
 const display=()=>{
   const t=hours[h];
   get("time").innerHTML=icon(t[0])+t[1];get("time").setAttribute('aria-label','غيّر الإضاءة والطقس، الآن '+t[1]);
   root.querySelector(".vt-sub").innerHTML=groups[group].map(([id,name])=>btn(id,name)).join("");
   root.querySelectorAll("[data-v]").forEach(b=>b.setAttribute("aria-pressed",String([group,active].includes(b.dataset.v))));
 };
 const focus=(key,instant=false)=>{
   const [x,z,zoom,pitch,yaw,y]=views[key], v=world.view;
   world.stopGlide();
   const start={...v,y:v.y||0}, end={x:x+.5-N/2,z:z+.5-N/2,yaw,y,pitch,zoom:zoom*Math.min(1,world.aspect*1.61+.14)};
   const id=++token, at=performance.now();
   const tween=now=>{
     if(id!==token||WARX.scene)return;
     const k=instant||matchMedia("(prefers-reduced-motion: reduce)").matches?1:Math.min(1,Math.max(0,(now-at)/740)),a=k*k*(3-2*k);
     for(const field of Object.keys(end))v[field]=start[field]+(end[field]-start[field])*a;
     v.yawTarget=v.yaw;
     if(k<1){v.zoom*=1-Math.sin(k*Math.PI)*.25;requestAnimationFrame(tween)}
     world.updateCamera();
     if(k===1){world.cull(true);world.shadowDirty=true;}
   };
   tween(at);
 };
 const port=key=>{
   ++token;world.stopGlide();
   const v=world.view; v.y=.25; v.pitch=.57;
   if(key==="fleet")PORT_TRIAL.goNavy();else PORT_TRIAL.goPort();
   if(key==="fleet"){v.z-=1.6;v.pitch=.64;}
   v.zoom=key==="fleet"?Math.min(1.12,world.aspect*1.38):Math.min(.94,world.aspect*1.04);
   world.updateCamera();world.cull(true);world.shadowDirty=true;
 };
 async function battle(key){
   if(locked||WARX.scene)return;
   locked=true;++token;
   const old={...world.view};
   world.stopGlide();
   const shot=key==="launch"||key==="ruin";
   try{
     closeSheet();setTool(null);
     if(key==="launch"){
       const i=S.tiles.findIndex(t=>t.b?.id==="missilepad"&&!t.b.flat);
       if(i<0){toast("ابنِ منصة إطلاق أولًا","bad");return;}
       const x=i%N,y=Math.floor(i/N);
       WARX.scene={replay:true};WARX.skipFlight=false;sceneUi(true);
       const sfx=fxSfx();
       banner("إطلاق من منصة الصواريخ");
       // a mixed salvo: three missiles, each its own (the owner, 17 Dec 2026: «تطلق اكثر من صاروخ ... اشكال مختلفه»)
       await world.fx.playLaunch({x,y,kind:"missile",wid:"missile2",n:3,wids:["missile2","thunder","hyper"],dir:{x:.8,z:.6},sfx});
       if(WARX.skipFlight)return;
       world.fx.clear();
       const def=defenceOf(S),tx=48,ty=44;
       banner("الدفاع الجوي يرصد هجومًا");
       await world.fx.playIncoming({...def,detected:true,dir:{x:-.8,z:-.6},sfx,banner,
         strikes:[{x:tx,y:ty,r:1.24,weapons:[{w:"hyper",kind:"missile",tried:true,intercepted:def.airdefs.length>0,dmg:0},{w:"missile2",kind:"missile",tried:true,intercepted:def.airdefs.length>1,dmg:0},{w:"thunder",kind:"missile",tried:true,intercepted:false,dmg:68}],area:[]}]});
     }else if(key==="ruin"){
       // «صاروخ الزلزال» on the towers: what it flattens comes down in its dust, the rest is torn. The town is put
       // back as it was when the mayor picks another scene (the rubble stays to be looked at until then).
       const tx=38,ty=14,area=[[37,14,100,1],[38,13,100,1],[39,13,100,1],[39,14,100,1],[37,13,62,0],[36,13,45,0]]
         .filter(([x,y])=>S.tiles[idx(x,y)].b).map(([x,y,after,flat])=>({x,y,after,dmg:after,flat:!!flat}));
       restoreRuin();
       ruinKeep=new Map(area.map(a=>{const b=S.tiles[idx(a.x,a.y)].b;return [idx(a.x,a.y),[b,b.wd,b.flat]];}));
       WARX.scene={replay:true};WARX.skipFlight=false;sceneUi(true);
       const sfx=fxSfx();
       banner("صاروخ الزلزال يتجه للأبراج");
       Object.assign(world.view,{yaw:2.2,yawTarget:2.2});world.updateCamera(); // from the south-west: the towers it hits stand in front
       // seen from higher than the scene's own angle (pitch): the towers in front would hide the fall
       await world.fx.playIncoming({airdefs:[],radars:defenceOf(S).radars,detected:true,dir:{x:-.75,z:.66},pitch:.74,sfx,banner,
         strikes:[{x:tx,y:ty,r:1.6,weapons:[{w:"quake",kind:"missile",tried:false,intercepted:false,dmg:100}],area,
           onHit:()=>{ruinRows=[];for(const a of area){const b=S.tiles[idx(a.x,a.y)].b;if(!b)continue;b.wd=Math.max(b.wd||0,a.after);if(a.flat)b.flat=true;ruinRows.push({x:a.x,y:a.y,bid:b.id,wd:b.wd,flat:!!a.flat});}world.sync(S,{buildings:true});}}]});
       if(!WARX.skipFlight){
         banner("الركام بعد الضربة");
         const v=world.view;await world.fx.camTo({yaw:v.yaw+.75,zoom:v.zoom*1.35,pitch:.52},4.2);
       }
     }else{
       const ops=[{x:35,y:16}],layout=filmTownNow(ops);
       WARX.scene={replay:true,film:true};
       const foe="مدينة التدريب";
       if(key!=="jet"){
         const why=await filmScene(await filmHtml("port"),"portLaunch",{w:key==="sub"?"sub":"bs",foe,auto:1});
         if(why==="skip")return;
       }
       const go={foe,town:layout,real:1,eta:0,short:false,res:[{x:35,y:16,stop:0,sent:1,area:[[35,16,100,1],[36,16,56,0],[35,17,48,0]]}]};
       await filmScene(await filmHtml("air"),"airLaunch",{...go,...(key==="jet"?{plane:"f15"}:{missile:key==="ship"?"toma":"kasir"})});
     }
   }catch(err){console.error("cinema",err);toast("تعذّر تشغيل المشهد","bad");}
   finally{
     if(shot){world.fx.clear();sceneUi(false);WARX.skipFlight=false;}
     WARX.scene=null;if(!ruinKeep)Object.assign(world.view,old);world.updateCamera();world.cull(true);world.shadowDirty=true;locked=false; // after «انهيار» the camera stays on the rubble
   }
 }
 // the towers the «انهيار» scene flattened, put back as they stood (looks only: the trial town is never saved)
 function restoreRuin(){
   if(!ruinKeep)return;
   for(const [i,[b,wd,flat]] of ruinKeep){if(S.tiles[i].b!==b)continue;if(wd)b.wd=wd;else delete b.wd;if(flat)b.flat=flat;else delete b.flat;}
   ruinKeep=null;ruinRows=[];world.prevKeys=null;world.sync(S,{buildings:true});
 }
 function tour(on){
   if(on&&(arrange||WARX.targeting||visiting)){toast("ارجع لمدينتك أولًا");return;}
   ++token;closeSheet();setTool(null);PORT_TRIAL.closePort();world.stopGlide();restoreRuin();
   document.body.classList.toggle("touring",on);
   if(on){group="city";active="towers";focus("towers");display();}
   else {world.view.y=0;world.view.pitch=.6;world.updateCamera();refresh();}
   scheduleLayout();
   window.dispatchEvent(new Event("resize"));
 }
 async function act(key,initial=false){
   if(locked||WARX.scene)return;
   if(key==="time"){h=(h+1)%hours.length;display();return;}
   if(key!=="ruin")restoreRuin();
   if(key==="play"||key==="back"){tour(key==="back");return;}
   if(key==="map"){await worldMapSheet();return;}
   if(key==="manage"){PORT_TRIAL.openPort();return;}
   if(groups[key]){
     group=key;active=groups[group][0][0];display();
     if(group==="sea")port("port");else focus(active,initial);
     return;
   }
   const g=Object.keys(groups).find(g=>groups[g].some(([id])=>id===key));
   if(!g)return;
   group=g;active=key;display();
   if(g==="war"&&key==="defs"){focus(key,initial);banner("كل صف نوع دفاع، ومن اليسار: المستوى الأول ثم الثاني ثم الثالث");}
   else if(g==="war")await battle(key);
   else if(g==="sea")port(key);else focus(key,initial);
 }
 root.addEventListener("click",e=>{
   const key=e.target.closest("button")?.dataset.v;
   if(!key)return;
   sfx.tap();act(key);
 });
 canvas.addEventListener("pointerdown",()=>++token,{passive:true});
 canvas.addEventListener("wheel",()=>++token,{passive:true});
 // Leave photo mode when the user enters an interactive game flow via a map or inspection sheet.
 const gameMode=()=>{
   if(document.body.classList.contains("touring") && (arrange || visiting || WARX.targeting || !$("toolChip").hidden)){
     document.body.classList.remove("touring");scheduleLayout();
   }
 };
 new MutationObserver(gameMode).observe(document.body,{attributes:true,attributeFilter:["class"]});
 for(const id of ["toolChip","visitBar","targetBar","arrange"])new MutationObserver(gameMode).observe($(id),{attributes:true,attributeFilter:["hidden"]});
 display();focus("towers",true);
 const start=location.hash.slice(1);
 if(["city","house","center","lake","past","sea","fleet","war","map"].includes(start)) await act(start,true);
})();
