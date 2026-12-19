// copied from trials/jouf/core.mjs by trials/jouf/site.mjs (branch «دوري-أبطال-الجوف»): change it there
// The trial's season logic with no network or disk: the Node server (server.mjs) and the
// phone-only copy (static.mjs) both serve their requests through it.
import {randomBytes,createHash} from './crypto-web.mjs';
import {initSeason, tickSeason, seasonView, seasonAction, conflictAllowed} from './season.mjs';
import {alliancesView, alliancesAction, renewAlliances, ratePlayer, PAY_BOT} from './alliances.mjs';
import {combatAction, combatView, gameRead, gameFire} from './combat.mjs';
import {extrasAction, extrasView, titleTag} from './extras.mjs';

export const key=()=>randomBytes(24).toString('base64url');
function check(ok,text){if(!ok) throw new Error(text)}
const actions=[alliancesAction,seasonAction,combatAction,extrasAction];
const speeds=[0,1,10,60,300,1800];
const active=(s)=>s.matches.find(m=>m.status==='live');
function seed({count=17,scenario='live',name='الموسم الأول',newcomer=null,real=false},prev,renew=false){
  if(real&&!renew)return realSeed(name,prev); // the real game (the owner, 18 Dec 2026: «ابي اشوف شلون اللعبه فعلا»)
  check(Number.isInteger(count)&&count>=2&&count<=35,'اختر من تحالفين حتى 35 تحالفًا');
  check(['registration','draw','live','final','ceremony'].includes(scenario),'تجربة غير معروفة');
  const now=renew?prev.now:Date.now();
  const s={now,speed:1,version:prev?.version||0,wall:Date.now(),audit:prev?.audit||[],history:prev?.history||[],epoch:key(),requests:[]};
  initSeason(s,now,{count,scenario,name});
  if(renew){
    for(const k of ['teams','players','history','weights','protections']) s[k]=prev[k];
    renewAlliances(s);
  }
  s.defaultPlayer=scenario==='registration'?s.players.find(p=>!s.teams.some(t=>t.members.includes(p.id)))?.id
    :s.teams.find(t=>t.id===active(s)?.a)?.members[0]||s.teams[0]?.members[0];
  // the developer inside the real game tries it as a newcomer (the owner, 18 Dec 2026: «بجرب اني شخص جديد»): a free player
  // with his own name and town, no alliance and no payment yet
  const fresh=newcomer&&s.players.find(p=>!s.teams.some(t=>t.members.includes(p.id)));
  if(fresh){
    if(typeof newcomer.name==='string'&&newcomer.name.trim())fresh.name=newcomer.name.trim().slice(0,24);
    if(typeof newcomer.city==='string'&&newcomer.city.trim())fresh.city=newcomer.city.trim().slice(0,24);
    s.defaultPlayer=fresh.id;
    s.newcomer={name:fresh.name,city:fresh.city};s.newcomerId=fresh.id; // kept, so «ابدأ من جديد» in the control panel brings him back
  }
  return s;
}
// The real season on the game's server: no made-up towns or alliances; players come in from their real towns (upsertPlayer).
function realSeed(name,prev){
  const now=Date.now();
  const s={now,speed:1,version:prev?.version||0,wall:now,audit:prev?.audit||[],history:prev?.history||[],epoch:key(),requests:[]};
  initSeason(s,now,{count:2,scenario:'registration',name});
  Object.assign(s,{players:[],teams:[],teamSeq:0,paid:{},real:true,defaultPlayer:null,notifications:[]});
  return s;
}
// What a real player may do himself (the rest is the developer's, from the control panel).
const PLAYER_ACTIONS=new Set(['teamCreate','teamEdit','teamInvite','teamJoin','teamAccept','teamDecline','teamRequest','teamReject',
  'teamCancel','teamLeave','teamKick','teamChat','teamRegister','teamWithdraw','predict','chat','report']);
// Cache only fingerprints of already-projected data, never another viewer's view.
// A stale base version, navigation, or change of role triggers a full refresh.
function difference(ctx,state,version){
  const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)??'').digest('base64url');
  const prev=ctx.baseline;
  const full=!prev||version!==String(prev.version)||prev.epoch!==state.epoch||
    prev.match!==ctx.match||prev.player!==ctx.player;
  const hashes=new Map();
  const changed=(key,value)=>{
    const hash=fingerprint(value);
    hashes.set(key,hash);
    return full||hash!==prev.hashes.get(key);
  };
  const delta={version:state.version,now:state.now};
  for(const [key,v] of Object.entries(state)){
    if(key==='battle'||key==='version'||key==='now')continue;
    if(changed(key,v))delta[key]=v;
  }
  if(state.battle){
    const d=delta.battle={};
    for(const [key,v] of Object.entries(state.battle)){
      if(key==='cities')continue;
      if(changed('battle.'+key,v))d[key]=v;
    }
    d.cities=state.battle.cities.map(({buildings,...rest},i)=>{
      const row=changed('city'+i,rest)?rest:{};
      const tiles=[];
      for(let j=0;j<buildings.length;j++){
        const b=buildings[j],key=i+':'+j,value=JSON.stringify(b);
        hashes.set(key,value);
        if(!full&&value!==prev.hashes.get(key))tiles.push([j,b]);
      }
      if(tiles.length)row.tiles=tiles;
      return row;
    });
  }
  ctx.baseline={version:state.version,epoch:state.epoch,match:ctx.match,player:ctx.player,hashes};
  return full?{state}:{delta};
}
const UP_STEP=2, UP_MAX=5; // «عملة التحالف»: +2% a level, five levels (10%)

export function createCore({load=()=>null,persist=()=>{},initial={}}={}){
  const sessions=new Map();
  let s=load();
  let committed=null, traffic=0, lastViewerSignature='';
  const save=()=>{
    s.version++;
    const json=JSON.stringify(s);
    persist(json);
    committed=json;
  };
  if(s) committed=JSON.stringify(s);
  function tick(){
    if(!s)return;
    const wall=Date.now();
    s.now+=Math.max(0,wall-s.wall)*s.speed;
    s.wall=wall;
    if(tickSeason(s,s.now))save();
  }
  function rollback(){if(committed)s=JSON.parse(committed)}
  function sweep(){
    try{tick()}catch(e){rollback(); console.error('Tick:',e)}
    for(const [k,v] of sessions) {
      if(Date.now()-v.seen>60000)delete v.baseline;
      if(Date.now()-v.seen>12*3600_000)sessions.delete(k);
    }
  }
  const context=(user,match)=>{
    if(user.epoch!==s.epoch){user.epoch=s.epoch;user.player=user.admin?s.defaultPlayer:null}
    if(user.admin&&s.newcomerId)user.player=s.defaultPlayer??null;
    if(user.fixed!==undefined)user.player=s.players.some(p=>p.id===user.fixed)?user.fixed:null; // a real player is himself, always // the game and the control panel are two pages on one phone: «العب كأي لاعب» in one is the player in both
    user.seen=Date.now();
    user.match=s.matches.find(m=>m.id===match)?.id||null;
    return user;
  };
  function audience(){
    const online=Array.from(sessions.values()).filter(u=>Date.now()-u.seen<20000);
    const byMatch={};
    for(const u of online) if(u.match)byMatch[u.match]=(byMatch[u.match]||0)+1;
    const sig=JSON.stringify([online.length,byMatch]);
    if(sig!==lastViewerSignature){lastViewerSignature=sig;traffic++}
    return {viewers:online.length,byMatch,traffic};
  }
  function view(ctx,aud){
    const r={...alliancesView(s,s.now,ctx),...seasonView(s,s.now,ctx),...extrasView(s,s.now,ctx),...combatView(s,s.now,ctx),
      now:s.now,version:s.version,epoch:s.epoch,traffic:aud.traffic,viewers:aud.viewers,speed:s.speed,
      real:!!s.real,admin:ctx.admin&&ctx.room!==false,dev:ctx.admin,me:ctx.player,newcomerId:ctx.admin?s.newcomerId:undefined,devId:ctx.admin?initial.dev:undefined, audit:ctx.admin?s.audit:undefined};
    r.matches=r.matches.map(m=>({...m,viewers:aud.byMatch[m.id]||0}));
    return r;
  }
  function change(action,b,ctx,requestId){
    check(typeof action==='string'&&action.length<=48&&b&&typeof b==='object'&&!Array.isArray(b),'طلب غير صالح');
    check(typeof requestId==='string'&&/^[a-zA-Z0-9-]{8,80}$/.test(requestId),'طلب بلا معرّف');
    if(s.requests.includes(requestId))return;
    const reason=String(b.reason||'').slice(0,160);
    let msg;
    if(['reset','role','speed','newSeason'].includes(action)){
      check(ctx.admin,'هذا الخيار للمطور فقط');
      if(action==='speed'){
        check(speeds.includes(b.speed),'سرعة غير متاحة');
        s.speed=b.speed;
      }else if(action==='role'){
        check(!b.player||s.players.some(p=>p.id===b.player),'اللاعب غير موجود');
        ctx.player=b.player||null;
        if(s.newcomerId)s.defaultPlayer=ctx.player;
      }else{
        const renew=action==='newSeason';
        if(renew) check(s.phase==='ceremony','لم ينته الموسم');
        s=seed(renew?{name:b.name,scenario:'registration',count:Math.min(35,s.teams.length)}:{...b,newcomer:initial.newcomer||s.newcomer,real:!!initial.real},s,renew);
        context(ctx,ctx.match);
      }
    }else{
      let handled=false;
      ctx.devId=initial.dev||null;
      for(const handle of actions){
        const result=handle(s,action,b,s.now,ctx);
        if(result===false)continue;
        handled=true;
        if(typeof result==='string')msg=result;
        break;
      }
      check(handled,'أمر غير معروف');
      tickSeason(s,s.now);
    }
    if(ctx.admin){
      s.audit.unshift({at:s.now,action,reason:reason||String((action==='announce'&&b.text)||b.scenario||b.player||b.match||b.name||b.speed||'تجربة المطوّر').slice(0,160)});
      s.audit.length=Math.min(500,s.audit.length);
    }
    s.requests=[...s.requests.slice(-1999),requestId];
    save();
    return msg;
  }
  const ensure=()=>{if(!s){s=seed(initial);save()}};
  // One API request: {method, path, query (URLSearchParams), token, type, text} → [status, reply].
  // No awaits: the timer, the checkpoint and the commands are serialized.
  function handle({method,path,query=new URLSearchParams(),token,type,text=''}){
    try{
      if(method==='GET'&&path==='/api/live'){
        ensure();
        return [200,{live:!!active(s)||s.phase==='draw'&&!s.rounds.at(-1).paused}];
      }
      const user=sessions.get(token);
      if(!user)return [401,{error:'أعد فتح التجربة لاستعادة الجلسة'}];
      let payload={};
      if(method==='POST'){
        check(type==='application/json','صيغة غير مدعومة');
        check(text.length<24000,'طلب كبير');
      }
      if(method==='POST'&&path==='/api/game'){ // the cup inside the town: its war calls for the live match
        const g=JSON.parse(text), body=g.body&&typeof g.body==='object'?g.body:{};
        ensure();
        tick();
        const ctx=context(user,body.match);
        if(['town','state','watch','op'].includes(g.what))return [200,gameRead(s,g.what,body,s.now,ctx)];
        check(user.admin,'للمشاهدة فقط');
        try{
          const r=gameFire(s,g.what,body,s.now,ctx);
          tickSeason(s,s.now); save();
          return [200,r];
        }catch(e){rollback();throw e}
      }
      if(method==='POST'&&path==='/api/action')payload=JSON.parse(text);
      else if(method!=='GET'||path!=='/api/state')return [404,{}];
      ensure();
      tick();
      const ctx=context(user,query.get('match'));
      let message;
      if(method==='POST'){
        check(payload.epoch===s.epoch,'بدأت تجربة جديدة، تم تحديث الصفحة');
        if(!user.admin&&!(user.play?PLAYER_ACTIONS.has(payload.action):['predict','chat','report'].includes(payload.action)))return [403,{error:'للمشاهدة فقط'}];
        try{ message=change(payload.action,payload.body,ctx,payload.requestId) }
        catch(e){rollback();throw e}
      }
      const aud=audience();
      if(query.get('v')===String(s.version)&&method==='GET'){
        return [200,{now:s.now,version:s.version,viewers:aud.viewers,byMatch:aud.byMatch,traffic:aud.traffic}];
      }
      const state=view(ctx,aud);
      const result=query.get('delta')==='1'?
        difference(ctx,state,method==='GET'?query.get('v'):null):{state};
      return [200,{...result,message}];
    }catch(e){
      const internal=e instanceof TypeError||e instanceof ReferenceError||e.code;
      if(internal)console.error(e);
      return [internal?500:400,{error:internal?'تعذّر إتمام العملية':e.message}];
    }
  }
  // A viewer's session: admin for the developer's page, spectator for /watch.
  // room:false = the developer plays in the game while his control room lives in the control panel (the owner, 18 Dec 2026)
  function open(admin,viewer=key(),token=key(),{room=true}={}){
    sessions.set(token,{admin,room,viewer,seen:Date.now(),match:null,player:null});
    return token;
  }
  // the other page on this phone saved: take its season (the game and the control panel share one season)
  function reload(json){
    try{const next=JSON.parse(json);if(next&&json!==committed){s=next;committed=json}}catch{}
  }
  // The game's server (src/worker.js): one session per real player (play: his own actions only) and one for the control panel.
  function handleAs({player=null,play=false,admin=false,room=true},req){
    const token=(admin?'admin:':'player:')+(player??'');
    let user=sessions.get(token);
    if(!user)sessions.set(token,user={admin,room,viewer:token,seen:Date.now(),match:null,player:null});
    Object.assign(user,{admin,room,play,fixed:admin?undefined:player});
    return handle({...req,token});
  }
  // A real player's town as the season sees it (refreshed when he opens the cup). Returns his id.
  const FIELDS=['name','city','plot','era','pop','money','income','buildings','arsenal','planes','navy','fortUp','victories','defeats'];
  function upsertPlayer(rec){
    ensure();
    check(rec&&typeof rec.id==='string','لاعب غير معروف');
    let p=s.players.find(x=>x.id===rec.id);
    if(!p){p={id:rec.id,index:s.players.length+1,trophies:0,dinar:0,pearl:0};s.players.push(p)}
    for(const k of FIELDS)if(rec[k]!==undefined)p[k]=rec[k];
    ratePlayer(p,s.now,s.weights);
    save();
    return p.id;
  }
  // ---- the real season and the game's war (src/worker.js, js/warserver.js) ----
  const plotOf=id=>Number(String(id).slice(1)), idOf=plot=>'u'+plot;
  const teamOf=id=>s.teams.find(t=>t.id===id);
  const sideOf=m=>[m.a,m.b].map(id=>(teamOf(id)?.frozen||teamOf(id)?.members||[]).filter(p=>/^u\d+$/.test(p)).map(plotOf)); // real towns only (never the made-up ones)
  const safeTick=()=>{try{tick()}catch(e){rollback();console.error('Tick:',e)}};
  // May town `from` strike town `to` now? {match} = they face each other in a live match (the strike is the match's);
  // {block} = one of them is in the cup (protected from everyone else, and keeps out of other wars); null = the cup has no say.
  function cupGate(from,to){
    ensure(); if(!s.real)return null; safeTick();
    const now=s.now, a=idOf(from), b=idOf(to);
    const m=s.matches.find(m=>m.real&&m.status==='live'&&now>=m.startAt&&now<m.endAt&&(()=>{const [x,y]=sideOf(m);return x.includes(from)&&y.includes(to)||y.includes(from)&&x.includes(to)})());
    if(m){const [x,y]=sideOf(m), mineA=x.includes(from), ta=teamOf(mineA?m.a:m.b), tb=teamOf(mineA?m.b:m.a);
      // «عملة التحالف»: the striker's alliance adds its attack, the struck one takes off its defence (percent of each strike's damage)
      return {match:m.id,a:x,b:y,teams:[m.a,m.b],atk:UP_STEP*(ta?.up?.atk|0),def:UP_STEP*(tb?.up?.def|0)}}
    if(conflictAllowed(s,a,b,now))return null;
    const mine=s.protections[a]==='active'||s.protections[a]>now;
    return {block:mine?'أنت في «دوري أبطال الجوف»: ما تحارب ولا تنضرب إلا في مواجهتك':'هالمدينة في «دوري أبطال الجوف»: محمية لين تطلع من البطولة'};
  }
  // The matches the game's server must look after: running ones (to score them) and finished ones not repaired yet.
  function realMatches(){
    ensure(); if(!s.real)return []; safeTick();
    return s.matches.filter(m=>m.real&&(m.status==='live'||m.status==='paused'||m.status==='finished'&&!m.repaired))
      .map(m=>{const [a,b]=sideOf(m);return {id:m.id,a,b,teams:[m.a,m.b],startAt:m.startAt,endAt:m.endAt,status:m.status,winner:m.winner,endedAt:m.endedAt,
        names:[teamOf(m.a)?.name,teamOf(m.b)?.name],loss:m.loss||[0,0],stops:m.stops||[0,0]}});
  }
  // The war's score of a running match: each side's loss (0–100) and successful interceptions.
  // towns: {plot: harm 0–100} for the match's page (each town's own harm)
  // shots: the match's newest strikes for its map, oldest first: {id, at, from, to, n (fired), stop (intercepted), hit (buildings hit)}
  function setLoss(id,loss,stops,towns,shots){
    ensure(); const m=s.matches.find(x=>x.id===id); if(!m||!m.real||m.status!=='live')return false;
    const L=loss.map(v=>Math.max(0,Math.min(100,Math.round(v*10)/10))), S=stops.map(v=>Math.max(0,v|0));
    const T=towns&&typeof towns==='object'?Object.fromEntries(Object.entries(towns).slice(0,40).map(([p,v])=>[String(+p),{hurt:Math.max(0,Math.min(100,Math.round((+v||0)*10)/10))}])):m.towns;
    const n=v=>Math.max(0,Math.min(1e6,Math.round(+v||0)));
    const H=Array.isArray(shots)?shots.slice(-30).map(x=>({id:String(x.id||'').slice(0,40),at:Math.max(0,Math.round(+x.at||0)),from:n(x.from),to:n(x.to),n:n(x.n),stop:n(x.stop),hit:n(x.hit),...(Number.isInteger(x.x)&&Number.isInteger(x.y)&&x.x>=0&&x.y>=0&&x.x<200&&x.y<200?{x:x.x,y:x.y}:{})})):m.shots;
    if(JSON.stringify([L,S,T,H])===JSON.stringify([m.loss,m.stops,m.towns,m.shots]))return false;
    m.loss=L; m.stops=S; if(T)m.towns=T; if(H)m.shots=H;
    try{tickSeason(s,s.now)}catch(e){rollback();throw e}
    save(); return true;
  }
  // The game's server repaired the towns and paid the winners.
  function markRepaired(id,info={}){
    ensure(); const m=s.matches.find(x=>x.id===id); if(!m)return;
    m.repaired=true; m.restoredAt=s.now; m.restored=info.restored||[]; m.prize=info.prize||null;
    save();
  }
  // The prizes the game's server still has to put in the towns (extras' payRewards in the real season), and each one paid.
  const pendingPayouts=()=>{ensure();return (s.extras?.payouts||[]).filter(o=>o.game&&!o.sent).map(o=>({key:(s.extras.archiveId||'')+':'+o.id,plot:o.plot,
    money:o.money||0,dinar:o.dinar||0,pearl:o.pearl||0,title:o.title||'',season:s.name,rank:o.rank,tag:titleTag(o.badge,o.rank,seasonNo())}))};
  // the season's number among the archived ones (the first season is ١): the title by the winner's name says it
  const seasonNo=()=>{const h=s.history||[],i=h.findIndex(x=>x.id===s.extras?.archiveId);return i<0?h.length+1:h.length-i;};
  function markPayout(key){
    ensure(); const o=(s.extras?.payouts||[]).find(x=>x.game&&(s.extras.archiveId||'')+':'+x.id===key); if(!o||o.sent)return;
    o.sent=true; o.sentAt=s.now; save();
  }
  // «عملة التحالف» (the owner, 19 Dec 2026: «تطويرات بالعملة هذي بالتحالف … زيادة نسبة الهجوم … زيادة نسبة الدفاع»): each alliance
  // has two upgrades of five levels (2% each), bought by any of its members with the game's coins (src/worker.js pays for them).
  const allyOf=id=>s.teams.find(t=>t.members.includes(id)||t.frozen?.includes(id));
  function teamUp(plot){ensure(); if(!s.real)return null; const t=allyOf(idOf(plot)); if(!t)return null;
    return {id:t.id,name:t.name,atk:t.up?.atk|0,def:t.up?.def|0,max:UP_MAX,step:UP_STEP}}
  function raiseUp(plot,kind){ensure(); if(!s.real||!['atk','def'].includes(kind))return null; const t=allyOf(idOf(plot)); if(!t)return null;
    t.up={atk:t.up?.atk|0,def:t.up?.def|0}; if(t.up[kind]>=UP_MAX)return null; t.up[kind]++; save(); return teamUp(plot)}
  // The cup alliances' chats for the owner (the owner, 19 Dec 2026: «اقدر اشوف المحادثات بين المتحالفين صح؟» → «خل الرسايل تنحفظ»):
  // the last line a town wrote (src/worker.js keeps each one for good), and every alliance's chat as the season holds it now.
  const chatTeam=t=>({id:t.id,name:t.name,color:t.color||'',members:[...new Set([...(t.members||[]),...(t.frozen||[])])].filter(p=>/^u\d+$/.test(p)).map(plotOf)});
  function lastChat(plot){ensure(); const t=allyOf(idOf(plot)); if(!t)return null; const m=t.chat?.findLast(x=>x.by===idOf(plot)); return m?{team:chatTeam(t),msg:{...m}}:null}
  const teamChats=()=>{ensure();return s.teams.filter(t=>!t.fake).map(t=>({...chatTeam(t),chat:(t.chat||[]).map(m=>({...m}))}))};
  // The game's «أنشئ تحالفك» button without the whole page (the game asked for the season's whole state every 15 s for it):
  // his town's name, has he paid, how many members his alliance has, and the bot
  function gateOf(plot){ensure(); const id=idOf(plot), t=s.teams.find(x=>x.members.includes(id));
    return {city:s.players.find(p=>p.id===id)?.city||'',paid:!!s.paid?.[id],members:t?t.members.length:0,bot:PAY_BOT}}
  const realSeason=()=>{ensure();return !!s.real};
  const hasPlayer=id=>{ensure();return s.players.some(p=>p.id===id)};
  return {handle,open,sweep,reload,handleAs,upsertPlayer,realSeason,hasPlayer,gateOf,teamUp,raiseUp,lastChat,teamChats,cupGate,realMatches,setLoss,markRepaired,pendingPayouts,markPayout};
}
export {setModeration} from './alliances.mjs';
