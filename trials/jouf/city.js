// This runs in the lexical scope of the practice game. No player data leaves it.
// Keep unrelated B-52, raid and random war scenarios out of the tournament trial.
pvState.newSeen=PV_NEW.key;
globalThis.__QUIET=1;
store.set("rafaya-tg-seen","1");
NAME_KEEP.add("joufCup");
NAME_KEEP.add("joufCenter");
const cup=document.createElement('button');
cup.id='joufCup';
cup.type='button';
cup.setAttribute('aria-label','دوري أبطال الجوف');
cup.innerHTML='<img src="/mark.svg" alt="">البطولة';
$('game').append(cup);

// The cup opens the tournament centre itself (the owner, 18 Dec 2026: «نفس اللي سواها بالواجهه الرئيسيه … بالضبط»):
// the same page as /, over the town. Only the attack differs: «ادخل ديرتها وهاجم» comes back here, and the game
// goes into the enemy's town with its own targeting, weapons, scenes and war room («الهجوم … زي الرافعية»).
const center=document.createElement('div');
center.id='joufCenter';
center.hidden=true;
center.innerHTML='<iframe title="دوري أبطال الجوف" src="about:blank"></iframe>';
document.body.append(center);
const frame=center.querySelector('iframe');
function openCenter(){
  if(!worldMode||visiting||!playing)return;
  if(!frame.src.includes('embed'))frame.src=globalThis.CUP_CENTER||'/?embed=1'; // the phone-only copy (static.mjs) names its own page
  center.hidden=false;
  document.body.classList.add('cup-open');
}
// a page left zoomed in (a pinch or a field's focus) comes back to its size
function unzoom(){
  const v=document.querySelector('meta[name=viewport]');
  if(!v||!globalThis.visualViewport||visualViewport.scale<1.01)return;
  const c=v.content;v.content=c+', minimum-scale=1';requestAnimationFrame(()=>{v.content=c});
}
function closeCenter(){center.hidden=true;document.body.classList.remove('cup-open');unzoom();readGate()}
cup.onclick=()=>{sfx.tap();openCenter()};

// ---------- «أنشئ تحالفك» (the owner, 18 Dec 2026): under the cup until the alliance is complete ----------
// The leader pays in the Telegram bot and writes his town's name there; the developer confirms it in the control room.
const CUP_TOKEN=globalThis.CUP_TOKEN||'__CUP_TOKEN__';
const make=document.createElement('button');
make.id='joufMake'; make.type='button'; make.hidden=true; make.textContent='أنشئ تحالفك';
$('game').append(make);
let gate=null; // {city, paid, team, bot}
const cupEsc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function readGate(){
  try{
    const r=await fetch('/api/state',{headers:{'x-jouf-session':CUP_TOKEN}}), s=(await r.json()).state;
    const me=s?.players.find(p=>p.id===s.me), t=me&&s.teams.find(t=>t.members.includes(me.id));
    gate=me&&!(t&&t.members.length>=2)?{city:me.city,paid:!!s.allyPaid,team:t?.name||'',bot:s.payBot}:null;
  }catch{gate=null}
  make.hidden=!gate;
  make.textContent=gate?.paid?'كمّل تحالفك':'أنشئ تحالفك';
}
make.onclick=()=>{
  sfx.tap();
  if(!gate)return;
  if(gate.paid){openCenter();return} // paid: the centre opens on his alliance's page
  sheet(`<div id="joufPay"><h2>أنشئ تحالفك</h2>
    <p>البطولة تنفتح لك بعد ما تنشئ تحالفك:</p>
    <ol><li>اضغط الزر تحت وادخل بوت التلقرام</li><li>اكتب اسم ديرتك هناك: <b>«${cupEsc(gate.city)}»</b></li><li>ادفع رسوم إنشاء التحالف</li>
      <li>بعد ما يتأكد الدفع افتح البطولة: تسمّي تحالفك وتختار شعاره وتدعو عضوك</li></ol>
    <a class="payGo" href="${cupEsc(gate.bot)}" target="_blank" rel="noopener noreferrer">أنشئ تحالفك عبر التلقرام</a>
    <small>عندك دعوة من تحالف؟ افتح البطولة وانضم بدون دفع.</small></div>`,'cupPay');
};
readGate(); setInterval(()=>{if(worldMode&&playing&&center.hidden)readGate()},15000);

// ---------- the raid: the match's war, answered by the tournament server as the player's own city ----------
let raid=null; // {match, token, plot, delta}
let watch=null; // «تابع» a city of the match: {match, token, city, plot, cities}
const plain=globalThis.RAFAYA_PREVIEW;
const cupCall=async(what,body,on=raid)=>{
  const r=await fetch('/api/game',{method:'POST',headers:{'content-type':'application/json','x-jouf-session':on.token},body:JSON.stringify({what,body:{match:on.match,...body}})});
  const data=await r.json();
  if(data.error)throw new Error(data.error);
  return data;
};
// the tournament's clock runs on its own: its times are moved onto the game's clock
const TIMES=['launchAt','arriveAt','doneAt','at','until','ready','since','warStart','reveal'];
function onClock(o,d){
  if(!o||typeof o!=='object')return o;
  if(Array.isArray(o)){o.forEach(x=>onClock(x,d));return o}
  for(const k of Object.keys(o)){
    const v=o[k];
    if(TIMES.includes(k)&&Number.isFinite(v)&&v>1e12&&v<8e15)o[k]=v+d;
    else if(v&&typeof v==='object')onClock(v,d);
  }
  return o;
}
const timed=r=>{if(Number.isFinite(r.now)){const d=worldNow()-r.now;if(raid)raid.delta=d;onClock(r,d);r.now=worldNow()}return r};
function townOf(c){
  const s=newGame(c.plot,{name:c.town,site:'world',terrain:'plain'});
  s.world={plot:c.plot,owner:c.owner,start:s.day};
  s.era=c.era;s.pop=c.pop;
  // only the cup city's buildings: a new map's own lane, tents, well and palms would be targets the cup has never heard of
  for(const t of s.tiles){t.t='sand';delete t.b}
  for(const b of c.list){
    const t=s.tiles[idx(b.x,b.y)];
    if(!t)continue;
    t.b={id:b.id,lvl:b.lvl||0,res:b.res||0,cond:100,...(b.wd?{wd:b.wd}:{}),...(b.flat?{flat:true}:{})};
    const span=B[b.id]?.span||1;
    if(span>1){t.b.span=span;for(let dy=0;dy<span;dy++)for(let dx=0;dx<span;dx++)if((dx||dy)&&s.tiles[idx(b.x+dx,b.y+dy)])s.tiles[idx(b.x+dx,b.y+dy)].b={id:'decopart',of:idx(b.x,b.y),cond:100}}
  }
  return s;
}
const townReply=c=>{
  const snap=townOf(c);
  return {town:{plot:c.plot,owner:c.owner,town:c.town,terrain:'plain',pop:c.pop,happy:60,money:0,era:c.era,updated:Date.now(),snapshot:pack(snap)},comments:[],
    damage:c.list.filter(b=>b.wd||b.flat).map(b=>({x:b.x,y:b.y,wd:b.flat?100:b.wd,flat:b.flat,bid:b.id}))};
};
globalThis.RAFAYA_PREVIEW=async(path,body)=>{
  if(watch&&!raid){ // following: the strikes on that city and its town come from the match; the rest is the game's own
    if(path==='/world/war/watch'&&body?.plot===watch.plot){
      const r=timed(await cupCall('watch',{city:watch.city},watch));
      // the first answer leaves out the last strike that landed, so the next one plays it at once: something to see right away
      if(watch.first&&!r.error){
        watch.first=false;
        const done=r.ops.filter(o=>o.status==='done'), lastAt=Math.max(0,...done.map(o=>o.doneAt||0)), last=done.find(o=>(o.doneAt||0)===lastAt);
        if(last){r.ops=r.ops.filter(o=>!(o===last||last.salvo&&o.salvo===last.salvo));watch.soon=setTimeout(()=>WARX.follow?.plot===watch?.plot&&feedLive([watch.plot]),1500)}
      }
      return r;
    }
    const town=/^\/world\/town\/(\d+)$/.exec(path), c=town&&watch.cities.find(c=>c.plot===+town[1]);
    if(c)return townReply(await cupCall('town',{city:c.id,watch:true},watch));
  }
  if(raid)try{
    const war=/^\/world\/war\/(\w+)/.exec(path)?.[1];
    if(war==='state')return timed(await cupCall('state',{}));
    if(war==='op')return timed(await cupCall('op',{op:body.op}));
    if(['salvo','air','navy','buy'].includes(war))return timed(await cupCall(war,body));
    if(war==='aim')return {ok:true}; // the cup's cities are not the game's: nobody to tell
    if(war&&war!=='settings')return {error:war==='repair'?'بالبطولة: إصلاح مدينتك من مركز البطولة':'بالبطولة: هذا من مركز البطولة'};
    const town=/^\/world\/town\/(\d+)$/.exec(path), c=town&&raid.cities?.find(c=>c.plot===+town[1]);
    if(c)return townReply(await cupCall('town',{city:c.id,watch:c.id!==raid.city})); // a city of the match (the game's war room asks for them all)
  }catch(e){return {error:e.message}} // the cup's own reason on the game's screen, not «ما قدرت أوصل للسيرفر»
  return plain(path,body);
};
// «تابع الضربات بالمدينة» (the owner, 18 Dec 2026): the game's own follow, on a city of the match
async function startWatch({match,city,token}){
  if(!worldMode||!playing)return;
  closeCenter();
  if(raid)await endRaid();
  if(visiting)leaveVisit();
  const on={match,token,city};
  try{
    const st=await cupCall('state',{},on);
    const c=st.cup.cities.find(c=>c.id===city);
    if(!c)throw new Error('ما لقيت المدينة');
    watch={...on,plot:c.plot,cities:st.cup.cities,first:true};
    if(WARX.follow)stopFollow(true);
    followTown(c.plot,c.city);
  }catch(e){watch=null;toast(e.message,'bad')}
}
setInterval(()=>{ if(watch&&WARX.follow?.plot!==watch.plot)watch=null; },1500); // the pill's ✕ stops it

async function startRaid({match,city,token}){
  if(!worldMode||!playing)return;
  closeCenter();
  if(WARX.follow)stopFollow(true);
  if(visiting)leaveVisit();
  raid={match,city,token,plot:null,delta:0};
  try{
    const st=await cupCall('state',{});
    const enemy=st.cup.cities.find(c=>c.id===city);
    if(!enemy)throw new Error('هذي مو مدينة خصمك');
    raid.plot=enemy.plot; raid.cities=st.cup.cities;
    WARX.st=null;
    raid.entering=true; // the town is still on its way: the check below must not take it for leaving
    await warPoll(true);
    await startTargeting(enemy.plot);
    if(raid)raid.entering=false;
    if(!visiting)throw new Error('ما قدرنا ندخل ديرة الخصم');
    toast(`⚔️ بطولة الجوف: أنت بديرة «${enemy.city}». حدد المباني واطلق`,'');
  }catch(e){endRaid();toast(e.message,'bad')}
}
async function endRaid(){
  if(!raid)return;
  unzoom();
  raid=null;
  WARX.st=null;
  await warPoll(true).catch(()=>{});
}
// back home (the raid is over when the game leaves the enemy's town): the game's own war again.
// A strike's scene (on the match's cities) plays at home and leaves the enemy's town: then go back in.
setInterval(()=>{
  if(!raid||!raid.plot||raid.entering)return;
  if(WARX.scene||document.body.classList.contains('war-scene')){raid.scene=true;return}
  if(visiting||document.body.classList.contains('targeting'))return;
  if(raid.scene){
    raid.scene=false; raid.entering=true;
    const r=raid;
    startTargeting(raid.plot).catch(()=>{}).finally(()=>{r.entering=false});
    return;
  }
  endRaid();
},1500);
globalThis.visualViewport?.addEventListener('resize',()=>{if(!center.hidden||raid||watch)return;unzoom()});
addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==frame.contentWindow)return;
  if(e.data?.cupClose){sfx.tap();closeCenter();return}
  const r=e.data?.cupRaid;
  if(r&&typeof r.match==='string'&&typeof r.city==='string'&&typeof r.token==='string')startRaid(r);
  const w=e.data?.cupWatch;
  if(w&&typeof w.match==='string'&&typeof w.city==='string'&&typeof w.token==='string')startWatch(w);
});
