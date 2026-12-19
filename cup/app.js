import {esc,icon,team,player,crest,date,time,clock,connect,toast,unlock,audible,toggleSound,go,sound} from './ui.js';
import * as main from './center.js';

const screen=document.querySelector('#screen'), modal=document.querySelector('#modal'), shade=document.querySelector('#shade');
const token=document.querySelector('meta[name=session]').content;
const inGame=/embed/.test(location.search+location.hash)&&parent!==window; // the cup inside the town (/game)
const roomOnly=inGame&&/room=1/.test(location.search); // the control room alone, inside the game's control panel (admin.html)
const nav=[
  ['home','الرئيسية','house'],['live','مباشر','radio'],['mine','تحالفي','shield'],['draw','القرعة','shuffle'],
  ['bracket','شجرة البطولة','network'],['teams','التحالفات','users'],['matches','المواجهات','swords'],
  ['stats','الإحصائيات','chart-column'],['predictions','التوقعات','target'],['awards','الجوائز','medal'],
  ['history','سجل الأبطال','trophy'],['rules','القوانين','book-open']
];
const moduleFiles={mine:'teams',team:'teams',teams:'teams',stats:'extras',predictions:'extras',awards:'extras',history:'extras',admin:'admin',battle:'battle'};
const loaders={teams:()=>import('./teams.js'),extras:()=>import('./extras.js'),admin:()=>import('./admin.js'),battle:()=>import('./battle.js')};
let page,id,s,active,loadedMatch,received,base,revision=0,loading=false,busy=false,disconnected=false;
const now=()=>base+(Date.now()-received)*s.speed;
const here=()=>page==='battle'?id:'';
const mark=()=>s.epoch+'-'+s.notifications[0]?.id;
// «اذا دخل البطوله تفتح له صفحه … تحالفه … وياخلصه تفتح خانه البطوله كامله» (the owner, 18 Dec 2026): a player with no
// complete alliance sees only «تحالفي» (pay first, then name, crest and invite); the developer's room stays open to him
// the real season: an alliance of one takes part, so having one opens the centre
// «غرفه العمليات … تكون تحت مع مباشر والرئيسيه» (the owner, 19 Dec 2026): the player's own match, live first, then the next one, then the last
function myMatch(){
  const t=s?.me&&s.teams.find(t=>(t.frozen||t.members).includes(s.me));if(!t)return null;
  const ms=s.matches.filter(m=>m.a===t.id||m.b===t.id);
  return ms.find(m=>m.status==='live')||ms.filter(m=>m.status==='scheduled'||m.status==='paused').sort((x,y)=>(x.startAt??Infinity)-(y.startAt??Infinity))[0]||ms.filter(m=>m.status==='finished').at(-1)||null;
}
const gated=()=>!!(s&&s.me&&!s.teams.some(t=>(t.frozen||t.members).includes(s.me)&&(s.real||t.members.length>=2)));
const OPEN_GATED=['mine','team','admin','draw'];
// «بعد ما أخلص … تصميم دولتي … المفروض أنها تطلع لي القرعة» (the owner, 19 Dec 2026): once the draw's screen opens, a player
// whose alliance takes part is taken to it (once a round), from the centre's front page or his alliance's
const drawOpen=()=>s.phase==='draw'||s.phase==='waiting'&&s.rounds.at(-1)?.openAt!=null&&s.rounds.at(-1).openAt<=s.now;
function drawCall(){
  if(roomOnly||!s?.me||!drawOpen()||!['home','mine'].includes(page))return false;
  const t=s.teams.find(t=>(t.frozen||t.members).includes(s.me));
  if(!t?.registered)return false;
  const key='drawSeen-'+s.epoch+'-'+s.rounds.at(-1).id;
  if(localStorage.getItem(key))return false;
  localStorage.setItem(key,'1');
  navigate('draw');
  return true;
}
function sections(){
  if(roomOnly)return '<main id="content" class="room-only"></main>';
  const live=s.matches.filter(x=>x.status==='live').length;
  const mm=myMatch(),current=page==='battle'?(mm&&id===mm.id?'ops':'live'):page==='team'?'teams':page;
  const ops=mm&&`<button class="navitem ops ${current==='ops'?'selected':''}" data-go="battle/${mm.id}">${icon('radar',22)}<span>العمليات</span>${mm.status==='live'?'<i class="notify-dot"></i>':''}</button>`;
  const link=([p,label,i],short=false)=>`<button class="navitem ${current===p?'selected':''}" data-go="${p}">${icon(i,short?22:20)}<span>${short&&p==='bracket'?'الشجرة':label}</span>${p==='live'&&live?'<i class="notify-dot"></i>':''}</button>`;
  const me=player(s,s.me),mine=s.teams.find(t=>t.members.includes(s.me));
  const tools=`<div class="tools row">
    <button class="round-tool" id="alerts" aria-label="التنبيهات">${icon('bell',19)}${s.notifications.length&&localStorage.getItem('read')!==mark()?'<i class="notify-dot"></i>':''}</button>
    <button class="round-tool" id="audio" aria-label="${audible()?'كتم الصوت':'تشغيل الصوت'}">${icon(audible()?'volume-2':'volume-x',19)}</button>
    ${inGame?`<button class="admin-link row" id="cupHome">${icon('house',17)} رجوع للمدينة</button>`:''}
    ${s.admin?`<button class="admin-link row" data-go="admin">${icon('sliders-horizontal',17)} غرفة التحكّم</button>`:''}
  </div>`;
  const brand=`<button data-go="home" class="brand"><img src="./mark.svg" alt=""><span>أبطال الجوف<small>الـرافـعـيـة</small></span></button>`;
  return `<aside class="side">
    ${brand}
    <div class="side-links">${gated()?'':ops||''}${(gated()?nav.filter(n=>n[0]==='mine'||n[0]==='draw'&&drawOpen()):nav).map((item,n)=>(!gated()&&(n===4||n===9)?'<hr>':'')+link(item)).join('')}</div>
    <button id="persona" class="profile row">${mine?crest(mine,38):icon('circle-user-round',33)}<span><b>${esc(me?.name||'مشاهد')}</b><small>${esc(mine?.name||me?.city||'الجمهور')}</small></span></button>
  </aside>
  <div class="viewport">
  <header class="between">
    <div class="top-title row"><div class="row top-brand">${brand}</div>
      <div class="desktop-name row">${icon('trophy',24)}<strong>مركز البطولة</strong></div>
      <span class="preview">تجريبي</span>
    </div>${tools}
  </header>
  <main id="content"></main>
  </div>
  <nav class="dock">${gated()?link(nav[2],true)+(drawOpen()?link(nav[3],true):''):(ops?[nav[0],nav[1]].map(item=>link(item,true)).join('')+ops+link(nav[3],true):[nav[0],nav[1],nav[3],nav[4]].map(item=>link(item,true)).join(''))+`<button class="navitem" id="more">${icon('menu',22)}المزيد</button>`}</nav>`;
}
function clocks(){
  if(!s)return;
  const t=now();
  for(const el of document.querySelectorAll('[data-until]')){
    const value=clock(+el.dataset.until-t);if(value!==el.textContent)el.textContent=value;
  }
}
function draw(remote=false){
  if(!active||!s)return;
  if(gated()&&!OPEN_GATED.includes(page)){navigate('mine');return}
  if(drawCall())return;
  const before=document.activeElement;
  let focus=before?.id,pos=before?.selectionStart;
  const scrolls=[...screen.querySelectorAll('*')].filter(n=>n.scrollLeft||n.scrollTop).map(n=>[n.className,n.scrollLeft,n.scrollTop]);
  const values=remote?[...screen.querySelectorAll('input[id],textarea[id],select[id]')].map(e=>[e.id,e.value,e.checked]):[];
  const details=[...screen.querySelectorAll('details')].map(e=>e.open);
  active.cleanup?.();
  screen.innerHTML=sections();
  const body=document.querySelector('#content');
  body.innerHTML=active.render(s,page,id);
  active.mount?.(s,page,id);
  values.forEach(([i,v,b])=>{const x=document.getElementById(i);if(x){x.value=v;x.checked=b}});
  if(remote&&focus){
    const el=document.getElementById(focus);
    if(el){el.focus({preventScroll:true});if(pos!=null)el.setSelectionRange(pos,pos)}
  }
  if(remote)screen.querySelectorAll('details').forEach((e,i)=>{if(details[i]!==undefined)e.open=details[i]});
  if(scrolls.length){
    const nodes=[...screen.querySelectorAll('*')];
    for(const [cls,l,t] of scrolls){const x=nodes.find(n=>n.className===cls);if(x){x.scrollLeft=l;x.scrollTop=t}}
  }
  clocks();
}
function closePanels(){
  document.body.classList.remove('opened');shade.hidden=true;
  modal.close();
}
function sheet(title,html){
  closePanels();
  modal.innerHTML=`<div class="between modal-head"><h2>${title}</h2><button class="round-tool" id="close" aria-label="إغلاق">${icon('x')}</button></div>${html}`;
  modal.showModal();
}
function notices(){
  localStorage.setItem('read',mark());
  document.querySelector('#alerts .notify-dot')?.remove();
  sheet('تنبيهات البطولة',`<button class="btn small" id="enable-push">${icon('bell-ring',16)} تنبيهات الجهاز أثناء التجربة</button>
    <div class="notices">${s.notifications.map(n=>`<div>${esc(n.text)}<small>${date(n.at)} · ${time(n.at)}</small></div>`).join('')||'لا توجد تنبيهات'}</div>`);
}
function persona(){ // the developer picks a role in the control room (the owner, 18 Dec 2026)
  if(s.admin)go('admin','room');
}
function update(reply,match,remote){
  const old=s;
  if(reply.delta){
    const {battle, ...patch}=reply.delta;
    const next={...s,...patch};
    if(battle){
      next.battle={...s.battle,...battle};
      if(battle.cities)next.battle.cities=battle.cities.map((c,i)=>{
        const {tiles,...fields}=c;
        const previous=s.battle.cities[i];
        if(!tiles)return {...previous,...fields};
        const buildings=[...previous.buildings];
        for(const [index,value] of tiles)buildings[index]=value;
        return {...previous,...fields,buildings};
      });
    }
    reply.state=next;
  }
  if(reply.state){
    s=reply.state;
    loadedMatch=match;
    if(s.battle){
      const m=s.matches.find(m=>m.id===match);
      if(m)m.battle=s.battle;
    }
    if(old&&old.epoch===s.epoch&&old.notifications[0]?.id!==s.notifications[0]?.id&&s.notifications.length){
      const info=s.notifications[0].text;
      if(localStorage.getItem('alerts')==='on'&&window.Notification?.permission==='granted'){
        try{new Notification('أبطال الجوف',{body:info,tag:s.notifications[0].id,icon:'./mark.svg'})}catch{}
      }
      if(remote)toast(info);
    }
  }else{
    s.now=reply.now;s.viewers=reply.viewers;
    s.matches.forEach(m=>m.viewers=reply.byMatch[m.id]||0);
    document.querySelectorAll('[data-audience]').forEach(n=>n.textContent=n.dataset.audience?(reply.byMatch[n.dataset.audience]||0):s.viewers);
  }
  base=s.now; received=Date.now();
  if(old&&old.epoch!==s.epoch){
    modal.close();
    if(page==='battle'&&!s.battle){loadedMatch='';go('home');return}
  }
  if(reply.message)toast(reply.message);
  if(old&&old.phase!=='ceremony'&&s.phase==='ceremony'&&['live','battle','matches','home'].includes(page))go('ceremony');
  else if(reply.state&&active)draw(remote);
  else clocks();
}
async function api(action,body,force=false){
  const match=here(), v=s&&!force&&loadedMatch===match?s.version:'';
  const path=action?'action':'state';
  const options={headers:{'x-jouf-session':token}};
  if(action){
    options.method='POST';options.headers['content-type']='application/json';
    options.body=JSON.stringify({action,body,epoch:s.epoch,requestId:crypto.randomUUID()});
  }
  const resp=await fetch('/api/'+path+'?match='+encodeURIComponent(match)+'&delta=1&v='+v,options);
  if(resp.status===401){location.reload();return}
  const reply=await resp.json();
  if(reply.error)throw Error(reply.error);
  if(match!==here()||s&&reply.delta?.version<s.version||s&&reply.version<s.version||s&&reply.state?.version<s.version)return;
  if(!action&&busy)return;
  update(reply,match,!action);
  if(disconnected){toast('عاد الاتصال');disconnected=false}
  return s;
}
async function act(action,body={}){
  if(busy)return null;
  busy=true;document.body.classList.add('busy');
  try{return await api(action,body,true)}
  catch(e){toast(e.message);return null}
  finally{busy=false;document.body.classList.remove('busy')}
}
function navigate(p,sub){
  const target='#'+p+(sub?'/'+sub:'');
  if(location.hash===target)route();else location.hash=target;
}
async function route(){
  const seq=++revision;
  closePanels();
  active?.cleanup?.();active=null;
  [page,id='']=location.hash.slice(1).split('/');
  if(!nav.some(n=>n[0]===page)&&!['battle','admin','team','ceremony'].includes(page))page='home';
  if(!/^[\w-]{0,50}$/.test(id))id='';
  if(roomOnly&&!['admin','battle','draw'].includes(page)){page='admin';id=id||'console'}
  window.scrollTo(0,0);
  try{
    if(!s||loadedMatch!==here())await api(null,null,true);
    if(seq!==revision||!s)return;
    if(!s.admin&&page==='admin')page='home';
    const file=moduleFiles[page];
    if(file&&!document.getElementById('css-'+file)){
      const style=document.createElement('link');style.rel='stylesheet';style.id='css-'+file;style.href=file+'.css';document.head.append(style);
    }
    const m=file?await loaders[file]():main;
    if(seq!==revision)return;
    active=m;
    draw();
  }catch(e){
    console.error(e);
    screen.innerHTML=`<div class="splash"><img src="./mark.svg" width="72"><p>تعذّر فتح الصفحة</p><button class="btn" data-go="home">الرئيسية</button><button id="retry" class="btn gold">إعادة المحاولة</button></div>`;
  }
}
connect({act,go:navigate,redraw:draw});
document.addEventListener('pointerdown',unlock,{passive:true});
document.addEventListener('click',async e=>{
  const el=e.target.closest('button,[data-go]');
  if(e.target===shade||e.target===modal)return closePanels();
  if(!el)return;
  if(el.hasAttribute('data-go')){e.preventDefault();if(el.classList.contains('ops'))sessionStorage.setItem('toOps','1');return go(el.dataset.go)}
  switch(el.id){
    case 'retry':return location.reload();
    case 'cupHome':return parent.postMessage({cupClose:1},location.origin);
    case 'more':shade.hidden=false;document.body.classList.add('opened');return;
    case 'alerts':return notices();
    case 'audio':toggleSound();el.innerHTML=icon(audible()?'volume-2':'volume-x',19);el.setAttribute('aria-label',audible()?'كتم الصوت':'تشغيل الصوت');return;
    case 'persona':return persona();
    case 'become':await act('role',{player:document.querySelector('#person').value||null});closePanels();return;
    case 'close':return closePanels();
    case 'enable-push':
      if(!window.Notification)return toast('التنبيهات غير متاحة في هذا المتصفح');
      if(localStorage.getItem('alerts')==='on'){localStorage.removeItem('alerts');el.textContent='تم إيقاف التنبيهات';return}
      if(await Notification.requestPermission()==='granted'){localStorage.setItem('alerts','on');el.textContent='تم التفعيل أثناء فتح التجربة'}else el.textContent='لم يُمنح إذن التنبيهات';
  }
});
window.addEventListener('hashchange',route);
setInterval(clocks,250);
// the game closed the cup («رجوع للمدينة»): the page stays loaded behind the town but asks nothing until the game opens it again
// (it asked the game's server every 4 s for the whole session); the game wakes it on opening (js/cup.js openCenter)
const away=()=>{try{return inGame&&!roomOnly&&!parent.document.body.classList.contains('cup-open')}catch{return false}};
async function poll(){
  if(!active||loading||busy||document.hidden||away())return;
  loading=true;
  try{await api()}catch(e){if(!disconnected){disconnected=true;toast('انقطع الاتصال، نحاول استعادته…')}}
  finally{loading=false}
}
document.addEventListener('visibilitychange',poll);
setInterval(poll,inGame&&parent.CUP_POLL||1250); // the game's server is asked less often
route();
