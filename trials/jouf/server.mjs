// Run only on a private development computer. All users with access to the
// preview are trusted reviewers. /watch issues a separate, spectator-only session.
import http from 'node:http';
import {practiceMenu} from './game.mjs';
import {randomBytes,createHash} from 'node:crypto';
import {existsSync, readFileSync, mkdirSync, renameSync, writeFileSync, createReadStream} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join, extname} from 'node:path';
import {gzipSync} from 'node:zlib';
import {initSeason, tickSeason, seasonView, seasonAction} from './season.mjs';
import {alliancesView, alliancesAction, renewAlliances} from './alliances.mjs';
import {combatAction, combatView, gameRead, gameFire} from './combat.mjs';
import {extrasAction, extrasView} from './extras.mjs';

const here=dirname(fileURLToPath(import.meta.url)), root=join(here,'../..');
const types={'.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.txt':'text/plain'};
const key=()=>randomBytes(24).toString('base64url');
function check(ok,text){if(!ok) throw new Error(text)}
const actions=[alliancesAction,seasonAction,combatAction,extrasAction];
const speeds=[0,1,10,60,300,1800];
const privateRoutes=['/','/index.html'];
const active=(s)=>s.matches.find(m=>m.status==='live');
function seed({count=17,scenario='live',name='الموسم الأول'},prev,renew=false){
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
  return s;
}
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
export function trial({dir=join(here,'.data'),initial={},ownerKey=process.env.JOUF_HOST_KEY}={}){
  const file=join(dir,'trial.json'), sessions=new Map();
  mkdirSync(dir,{recursive:true,mode:0o700});
  let s=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null;
  let committed=null, traffic=0, lastViewerSignature='';
  const save=()=>{
    s.version++;
    const json=JSON.stringify(s);
    writeFileSync(file+'.tmp',json,{mode:0o600,flush:true});
    renameSync(file+'.tmp',file);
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
  const timer=setInterval(()=>{
    try{tick()}catch(e){rollback(); console.error('Tick:',e)}
    for(const [k,v] of sessions) {
      if(Date.now()-v.seen>60000)delete v.baseline;
      if(Date.now()-v.seen>12*3600_000)sessions.delete(k);
    }
  },1000).unref();
  const context=(user,match)=>{
    if(user.epoch!==s.epoch){user.epoch=s.epoch;user.player=user.admin?s.defaultPlayer:null}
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
      admin:ctx.admin,me:ctx.player, audit:ctx.admin?s.audit:undefined};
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
      }else{
        const renew=action==='newSeason';
        if(renew) check(s.phase==='ceremony','لم ينته الموسم');
        s=seed(renew?{name:b.name,scenario:'registration',count:Math.min(35,s.teams.length)}:b,s,renew);
        context(ctx,ctx.match);
      }
    }else{
      let handled=false;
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
  const html=()=>readFileSync(join(here,'public/index.html'),'utf8');
  const server=http.createServer(async(req,res)=>{
    let url;
    try{url=new URL(req.url,'http://trial')}catch{return res.writeHead(400).end()}
    const path=url.pathname;
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cache-Control','private, no-store');
    const send=(obj,status=200)=>{
      const data=JSON.stringify(obj);
      res.statusCode=status;
      res.setHeader('Content-Type','application/json; charset=utf-8');
      if(data.length>1600&&/\bgzip\b/.test(req.headers['accept-encoding']||'')){
        res.setHeader('Content-Encoding','gzip'); res.end(gzipSync(data,{level:2}));
      }else res.end(data);
    };
    try{
      if(req.method==='GET'&&path==='/game'){
        res.setHeader('Content-Type','text/html; charset=utf-8');
        res.setHeader('Content-Security-Policy',"default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:");
        return res.end(practiceMenu());
      }
      if(req.method==='GET'&&path==='/api/live'){
        if(!s){s=seed(initial);save()}
        return send({live:!!active(s)||s.phase==='draw'&&!s.rounds.at(-1).paused});
      }
      if(req.method==='GET'&&(privateRoutes.includes(path)||path==='/watch')){
        const admin=path!=='/watch'&&(!ownerKey||url.searchParams.get('key')===ownerKey);
        const token=key();
        const viewer=/(?:^|; *)joufviewer=([a-zA-Z0-9_-]{32})(?:;|$)/.exec(req.headers.cookie||'')?.[1]||key();
        res.setHeader('Set-Cookie', 'joufviewer='+viewer+'; SameSite=Lax; HttpOnly; Path=/; Max-Age=2592000');
        sessions.set(token,{admin,viewer,seen:Date.now(),match:null,player:null});
        res.setHeader('content-type','text/html; charset=utf-8');
        return res.end(html().replace('__SESSION__',token));
      }
      if(req.method==='GET'&&!path.startsWith('/api/')){
        const type=types[extname(path)];
        if(!type||!/^\/[a-zA-Z0-9._/-]+$/.test(path)||path.includes('..'))return send({},404);
        const allowed=/^\/(js\/[\w-]+\.js|vendor\/(three\.module\.min\.js|jsm\/[\w/.-]+\.js))$/.test(path);
        const src=join(allowed?root:join(here,'public'),path);
        if(!existsSync(src))return send({},404);
        res.setHeader('content-type',type);
        res.setHeader('Cache-Control',/woff2|webp/.test(type)?'private, max-age=86400':'private, no-cache');
        return createReadStream(src).on('error',()=>res.destroy()).pipe(res);
      }
      const user=sessions.get(req.headers['x-jouf-session']);
      if(!user)return send({error:'أعد فتح التجربة لاستعادة الجلسة'},401);
      let payload={};
      if(req.method==='POST'&&path==='/api/game'){ // the cup inside the town: its war calls for the live match
        check(req.headers['content-type']==='application/json','صيغة غير مدعومة');
        let data='';
        req.setEncoding('utf8');
        for await(const part of req){data+=part;check(data.length<24000,'طلب كبير')}
        const g=JSON.parse(data), body=g.body&&typeof g.body==='object'?g.body:{};
        if(!s){s=seed(initial);save()}
        tick();
        const ctx=context(user,body.match);
        if(['town','state'].includes(g.what))return send(gameRead(s,g.what,body,s.now,ctx));
        check(user.admin,'للمشاهدة فقط');
        try{
          const r=gameFire(s,g.what,body,s.now,ctx);
          tickSeason(s,s.now); save();
          return send(r);
        }catch(e){rollback();throw e}
      }
      if(req.method==='POST'&&path==='/api/action'){
        check(req.headers['content-type']==='application/json','صيغة غير مدعومة');
        let data='';
        req.setEncoding('utf8');
        for await(const part of req){data+=part;check(data.length<24000,'طلب كبير')}
        payload=JSON.parse(data);
      }else if(req.method!=='GET'||path!=='/api/state')return send({},404);
      // No awaits below. Timer, disk checkpoint and commands are serialized.
      if(!s){s=seed(initial);save()}
      tick();
      const ctx=context(user,url.searchParams.get('match'));
      let message;
      if(req.method==='POST'){
        check(payload.epoch===s.epoch,'بدأت تجربة جديدة، تم تحديث الصفحة');
        if(!user.admin&&payload.action!=='predict'&&payload.action!=='chat'&&payload.action!=='report')return send({error:'للمشاهدة فقط'},403);
        try{ message=change(payload.action,payload.body,ctx,payload.requestId) }
        catch(e){rollback();throw e}
      }
      const aud=audience();
      if(url.searchParams.get('v')===String(s.version)&&req.method==='GET'){
        return send({now:s.now,version:s.version,viewers:aud.viewers,byMatch:aud.byMatch,traffic:aud.traffic});
      }
      const state=view(ctx,aud);
      const result=url.searchParams.get('delta')==='1'?
        difference(ctx,state,req.method==='GET'?url.searchParams.get('v'):null):{state};
      send({...result,message});
    }catch(e){
      const internal=e instanceof TypeError||e instanceof ReferenceError||e.code;
      if(internal)console.error(e);
      send({error:internal?'تعذّر إتمام العملية':e.message},internal?500:400);
    }
  });
  server.once('close',()=>clearInterval(timer));
  return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(!existsSync(join(root,'dist/rafaya-trial.html'))){
    process.argv.push('--preview');
    await import('../../scripts/bundle.mjs');
  }
  trial().listen(3000,'0.0.0.0',()=>console.log('Jouf development trial listening on 3000'));
}
