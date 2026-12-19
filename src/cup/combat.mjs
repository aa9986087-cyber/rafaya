// copied from trials/jouf/combat.mjs by trials/jouf/site.mjs (branch «دوري-أبطال-الجوف»): change it there
// Trial only. No request, notification, save or operation is forwarded to the live world.
// The launchers, intercepts, damage, charges, repairs and travel times run in the game's
// WarServer. Each match has a private, serializable set of war tables.
import { randomInt } from './crypto-web.mjs';
import { B } from '../../js/data.js';
import { WAR, WEAPONS, PLANES, MOSQUES, capacity, milProfile, worthOf,
  repairCostOf, weaponFee, weaponPrice } from '../../js/war.js';
import { NAVY_SHOT, PORT_BUILD, portFixPrice } from '../../js/port.js';
import { WarServer, memWarDb } from '../../js/warserver.js';

const MIN = 60000, DELAY = 20000, ABSENCE = 10 * MIN, OVERTIME = 15 * MIN;
const location = b => b.x + ':' + b.y;
const is = (condition, text) => { if (!condition) throw new Error(text); };
const sum = items => items.reduce((a,b) => a+b, 0);
const percentage = n => n >= 100 - 1e-8 ? 100 : Math.floor(n * 100) / 100;
const player = (s,id) => s.players.find(p => p.id === id);
const sides = m => [m.a,m.b];
const side = (m,c) => c.team === m.a ? 0 : 1;
const select = items => items[randomInt(items.length)];

// Compact districts for the synthetic participants. No buildings, money, weapons or
// ammunition are issued at kickoff. Stocks and cooldowns carry over between rounds.
export function prepareCity(p, q) {
  const lvl = q > .70 ? 2 : 1, military = q > .56 ? 2 : 1;
  const buildings = p.buildings = [];
  const add = (x,y,id,lvl=0,extra={}) => buildings.push({x,y,id,lvl,...extra});
  add(0,0,'airbase'); // occupies 3 × 3
  add(4,0,'missilepad',2);
  add(5,0,'dronebase',military);
  add(6,0,'radar',lvl);
  add(8,0,'airdef',military);
  add(9,0,'milhq',2);
  add(5,1,'armory');
  add(8,1,'fortdef',lvl);
  add(9,1,'missilepad',lvl);
  if (q > .61) add(1,8,'airdef',lvl);
  if (q > .84) add(8,8,'missilepad',2);
  for (let k=0;k<10;k++) {
    add(k,3,'powerroad');
    if (k!==3) add(3,k,'powerroad');
  }
  add(0,4,'powerplant'); add(0,5,'desal'); add(0,6,'well');
  add(1,4,'school'); add(1,5,'park'); add(1,6,'mosque');
  add(2,6,'hospital'); add(5,5,'tower'); add(6,5,'marid');
  add(4,5,'skyline'); add(4,6,'hotel'); add(5,6,'bank'); add(6,6,'mall');
  if (p.era >= 5) add(8,5,'civic_tower');
  // Existing damage is deliberately present in the fixtures.
  add(2,4,'streetpalm',0,{wd:15});
  const houses = [[4,4],[5,4],[6,4],[2,5],[4,7],[5,7],[6,7],[1,7],[2,7],[4,8],[5,8],
    [6,8],[7,4],[7,5],[7,6],[7,7],[7,8],[5,9],[6,9],[7,9],[8,9],[9,9]];
  houses.slice(0,Math.floor(q*houses.length)).forEach(([x,y],i) => {
    const level = 3 + Math.floor((i+p.plot)%(p.era >= 5 ? 5 : 3));
    add(x,y,'house',level,{res:B.house.levels[level].cap});
  });
  const room = capacity(milProfile(buildings));
  p.arsenal = {
    missile: Math.floor(q*55), missile2: Math.floor(q*55), drone: Math.floor(q*58),
    drone2: Math.floor(q*64), quake: Math.floor(q*7), storm: Math.floor(q*5),
    cruise: Math.floor(q*4), thunder: Math.floor(q*6), hyper: Math.floor(q*5),
    ghost: Math.floor(q*8), flood: q > .78 ? 1 : 0, meteor: q > .92 ? 1 : 0,
    intc: Math.floor(room.intc * .85)
  };
  p.planes = {spit:1,f15:1,b52:q > .74 ? 1 : 0};
  p.fortUp = q > .86 ? 2 : q > .60 ? 1 : 0;
  const vessel = () => ({state:'done',up:Math.floor(q*3),ready:0});
  p.navy = p.era >= 5 ? {base:vessel(),bs:vessel(),sub:vessel()} : {};
  return p;
}

function roster(s,m) {
  const members = id => {
    const t = s.teams.find(t => t.id===id);
    return t.frozen || t.members;
  };
  return sides(m).flatMap(team => members(team).map(id => {
    const p = player(s,id);
    return {id,team,plot:p.plot,name:p.name,city:p.city,era:p.era,online:true,damage:0,
      pop:p.pop,lost:0,base:structuredClone(p.buildings),peak:{},surrender:false};
  }));
}
function blankStats() {
  return {missiles:0,shots:0,intercepts:0,incoming:0,hits:0,damage:0,
    air:0,navy:0,airDamage:0,navyDamage:0,spent:0};
}
function note(m,at,text,detail={}) {
  const w = m._war;
  w.events.push({id:++w.seq,type:'note',at,text,...detail});
  if (w.events.length > 120) w.events.shift();
  if (w.reveal.at(-1)!==at+DELAY) w.reveal.push(at+DELAY);
}

export function startCombat(s,m,now) {
  if (m._war || m.winner) return;
  const cities = roster(s,m);
  is(cities.length===4 && new Set(cities.map(c=>c.id)).size===4 &&
    new Set(cities.map(c=>c.plot)).size===4, 'تتطلب المواجهة أربع مدن مختلفة');
  m.loss=[0,0]; m.maxLead=[0,0]; m.stats={};
  const w = m._war = {cities,db:{},auto:true,next:now+6000,turn:0,seq:0,events:[],reveal:[],changes:[]};
  const db = memWarDb(w.db);
  for (const c of cities) {
    const p = player(s,c.id);
    m.stats[p.id] = blankStats();
    // Block overlap by limiting the four relations to this private database. The
    // end is judged below after settling *all* arrivals at the same timestamp.
    if (c.team===m.a) for (const enemy of cities.filter(x=>x.team===m.b)) {
      const [a,b] = [p.plot,enemy.plot].sort((x,y)=>x-y);
      db.put('rel', a+':'+b, {a,b,state:'war',since:now,warStart:now,warEnd:Number.MAX_SAFE_INTEGER},
        {k1:String(a),k2:String(b),at:now});
    }
    const stored = p.cooldowns || {};
    db.put('acct',String(p.plot),{plot:p.plot,arsenal:p.arsenal,fortUp:p.fortUp,pearl:p.pearl,
      dinar:p.dinar,reload:stored.reload,fired:stored.fired,heavyLog:stored.heavyLog,
      settings:{refill:false,repair:false},air:{permit:true,planes:p.planes,ready:stored.air||{}},
      port:{built:true,wh:{},ships:{},navy:p.navy,down:p.portDamage}}, {k1:String(p.plot),at:now});
    c.port = p.portDamage || null;
    c.worth = c.port ? 0 : PORT_BUILD.money;
    for (const b of c.base) {
      const wd = b.flat ? 100 : b.wd||0;
      if (wd) db.put('dmg',p.plot+':'+location(b),{x:b.x,y:b.y,bid:b.id,wd,flat:!!b.flat},
        {k1:String(p.plot),at:now});
      if (!MOSQUES.has(b.id) && !b.build) c.worth += worthOf(b.id,b.lvl)*(100-wd)/100;
    }
  }
  note(m,now,'بدأت المواجهة');
}

// Keep only the adapter specific to this trial here. There is no solo-war
// judgment, confiscation, demotion, news, ally call or offline deputy purchase.
function engine(s,m,at) {
  const w=m._war, db=memWarDb(w.db);
  const server=new WarServer(db,{}, {now:()=>at,rand:()=>randomInt(0x100000000)/0x100000000});
  server.townInfo=plot=>{
    const c=w.cities.find(c=>c.plot===plot);
    if(!c) return null;
    const p=player(s,c.id);
    return {plot,town:p.city,owner:p.name,era:p.era,pop:p.pop,updated:at,
      created:at-2*WAR.newPlayer,snap:{list:p.buildings,era:p.era,money:p.money,seq:0}};
  };
  server.world.town=server.townInfo;
  server.note=server.news=server.stat=server.feedChanged=server.remindReady=()=>{};
  return server;
}

// Transactions in the trial happen synchronously. Each charge is removed only
// after it has been applied to the player's current balance, not their snapshot.
function post(s,m,server,c) {
  const p=player(s,c.id), account=server.acct(c.plot);
  for (const line of server.db.list('charge',{k1:String(c.plot)})) {
    p.money-=line.amount;
    m.stats[p.id].spent+=line.amount;
    server.db.del('charge',c.plot+':'+line.seq);
  }
  p.arsenal=account.arsenal;
  p.pearl=account.pearl;
  p.navy=account.port.navy;
  p.cooldowns={reload:account.reload,fired:account.fired,heavyLog:account.heavyLog,air:account.air.ready};
}

function fire(s,m,server,c,to,weapon,targets) {
  const w=m._war, at=server.now();
  const plane=Object.hasOwn(PLANES,weapon) && PLANES[weapon];
  const navy=Object.hasOwn(NAVY_SHOT,weapon) && NAVY_SHOT[weapon];
  const munition=plane ? plane.bomb : weapon;
  is(Object.hasOwn(WEAPONS,munition) && (plane || !WEAPONS[munition].plane), 'اختر سلاحًا متاحًا');
  const max=plane ? plane.targets : navy ? 1 : 6;
  is(Array.isArray(targets) && targets.length>0 && targets.length<=max,'تحقق من عدد الأهداف');
  const spots=targets.map(t=>{
    const {x,y,count=1}=t||{};
    is(Number.isInteger(count) && count>0 && count<=8,'تحقق من عدد المقذوفات');
    const port=x===-1 && y===-1;
    is((port && !plane && targets.length===1) || to.base.some(b=>b.x===x && b.y===y),
      'حدّد موقعًا داخل مدينة الخصم');
    return {x,y,load:{[munition]:count},...(port ? {sea:'port'} : {})};
  });
  const me={plot:c.plot}, data={op:'l'+(w.seq+1),to:to.plot};
  const result = plane ? server.airSortie({...data,plane:weapon,targets:spots},me)
    : navy ? server.navyFire({...data,w:weapon,...spots[0]},me)
    : spots[0].sea ? server.launch({...data,...spots[0]},me)
    : server.salvo({...data,targets:spots},me);
  is(!result.error,result.error);
  post(s,m,server,c);
  const stat=m.stats[c.id];
  const counters={shots:stat.shots,missiles:stat.missiles,air:stat.air,navy:stat.navy};
  if(plane) stat.air++;
  if(navy) stat.navy++;
  for (const op of result.ops||[result.op]) {
    const count=op.load[munition];
    stat.shots+=count;
    if (WEAPONS[munition].kind==='missile') stat.missiles+=count;
    const name=(plane||WEAPONS[munition]).name;
    note(m,at,(plane?.anon ? 'طائرة مجهولة' : c.city) + ' أطلقت ' + name + ' نحو ' + to.city,
      {type:'launch',from:c.id,to:to.id,x:op.x,y:op.y,weapon,count,arriveAt:op.arriveAt,
        detected:op.detected,anon:!!plane?.anon,op:op.id});
  }
  w.changes.push({at,id:c.id,counters});
  return result;
}

function scores(m) {
  const cities=m._war.cities;
  m.loss=sides(m).map(team=>percentage(sum(cities.filter(c=>c.team===team).map(c=>c.damage))/2));
  m.maxLead=m.loss.map((loss,i)=>Math.max(m.maxLead[i],m.loss[1-i]-loss));
}

// Peak loss at each original building, denominated in pre-match worth. A hit
// after a repair can exceed the former peak, never count the same damage twice.
function impact(s,m,server,flight) {
  const w=m._war, at=server.now();
  const op=server.db.get('op',flight.id);
  server.db.del('fly',flight.id);
  if(!op || op.status!=='flying') return;
  const portBefore=op.sea && server.acct(op.to).port.down;
  server.resolve(op,at);
  const from=w.cities.find(c=>c.plot===op.from), to=w.cities.find(c=>c.plot===op.to);
  const stat=m.stats[from.id], defense=m.stats[to.id], p=player(s,to.id);
  w.changes.push({at,id:from.id,counters:{...stat}},{at,id:to.id,counters:{...defense}});
  const r=op.result, weapon=op.plane || Object.keys(op.load)[0];
  const blocked=r.hits.filter(h=>h.intercepted).length;
  defense.incoming+=r.hits.length;
  defense.intercepts+=blocked;
  let credit=0;
  if(op.sea && r.dmg>0 && !to.port && !to.peak.port) {
    to.peak.port=100;
    credit+=PORT_BUILD.money;
  }
  for (const a of r.area||[]) {
    const b=to.base.find(b=>b.x===a.x && b.y===a.y && b.id===a.id);
    if (!b || b.flat || b.build || MOSQUES.has(b.id)) continue;
    const key=location(a), peak=to.peak[key] ?? b.wd ?? 0;
    if (a.after<=peak) continue;
    credit+=worthOf(b.id,b.lvl)*(a.after-peak)/100;
    to.peak[key]=a.after;
  }
  const damage=credit/Math.max(1,to.worth)*100;
  to.damage=Math.min(100,to.damage+damage);
  if(damage>0) {
    stat.damage+=damage/2;
    stat.hits+=r.hits.filter(h=>!h.intercepted && (h.reach || op.sea)).length;
    if(op.plane) stat.airDamage+=damage/2;
    if(op.navy) stat.navyDamage+=damage/2;
  }
  const lost=Math.min(p.pop,r.dead||0);
  p.pop-=lost; to.lost+=lost;
  post(s,m,server,to);
  const detail={from:from.id,to:to.id,weapon,x:op.x,y:op.y,op:op.id,anon:!!op.anon,count:r.hits.length};
  if(blocked) note(m,at,'اعترضت دفاعات '+to.city+' '+blocked+' من '+r.hits.length,
    {...detail,type:'intercept',count:blocked});
  if(blocked<r.hits.length) note(m,at,(damage ? 'إصابة '+op.bname+' في '+to.city+' • '+(damage/2<.01?'أقل من 0.01':percentage(damage/2))+'٪' :
    'ضربة بلا ضرر إضافي في '+to.city),{...detail,type:'hit',damage:percentage(damage/2),flat:r.flat||0});
  // Only changes from the last 20 seconds are needed to rewind the spectator map.
  w.changes.push({at,to:to.id,lost,damage,port:!!op.sea,portBefore,
    before:(r.area||[]).map(a=>({key:location(a),wd:a.before}))});
  // the game's own strike scene (the cup inside the town, 18 Dec 2026) reads the landed op once
  (w.done ||= []).push(structuredClone({...op,status:'done',doneAt:op.doneAt||at}));
  if (w.done.length > 40) w.done.shift();
  // Keep launch/target/airspace limits; landed op results are already in the
  // match score, statistics and log. Avoid retaining a city-sized payload per op.
  if (Object.keys(op.load).some(id=>WEAPONS[id].heavy)) {
    server.db.put('op',op.id,{from:op.from,to:op.to,load:op.load,status:'done',launchAt:op.launchAt},
      {k1:String(op.from),k2:String(op.to),at:op.launchAt});
  } else server.db.del('op',op.id);
}

function finish(s,m,at,winner,reason) {
  if(m.restoredAt!=null) return;
  const w=m._war;
  m.status='finished'; m.endedAt=at; m.winner=winner; m.reason=reason;
  m.restored=[];
  for(const c of w.cities) {
    const p=player(s,c.id);
    // Remove just the overlay. The reference is used for scoring, never to
    // replace the save. New levels, balances and stocks remain on the player.
    p.pop+=c.lost;
    m.restored.push({id:c.id,city:c.city,pop:c.lost,port:!!c.peak.port,
      buildings:Object.keys(c.peak).filter(k=>k!=='port').length});
    c.pop=p.pop;
    c.base=structuredClone(p.buildings);
  }
  if(Object.keys(w.db.fly||{}).length) note(m,at,'أُلغيت المقذوفات التي لم تصل عند الحسم');
  delete w.db;
  w.changes=[];
  m.restoredAt=at;
  note(m,at,'انتهت المواجهة واستُعيدت المدن الأربع');
}
function tie(s,m,at) {
  const stops=sides(m).map(team=>sum(m._war.cities.filter(c=>c.team===team).map(c=>m.stats[c.id].intercepts)));
  const equal=stops[0]===stops[1];
  finish(s,m,at,sides(m)[equal ? randomInt(2) : stops[0]>stops[1]?0:1],
    equal?'تعادل • قرعة فاصلة':'تعادل • أكثر اعتراضات ناجحة');
}
function bots(s,m,server) {
  const w=m._war;
  // Stagger operations so both fronts get some action while leaving time for
  // the developer to take manual control or pause. No privileged bot weapons.
  const c=w.cities[[2,0,3,1][w.turn++%4]];
  w.next+=w.turn<5 ? 14_500 : w.turn<32 ? 78_000 : 156_000;
  if(!c.online) return;
  const enemies=w.cities.filter(t=>t.team!==c.team);
  const target=w.turn<=4 ? enemies[w.turn<=2 ? 0 : 1] : select(enemies);
  const available=b=>!MOSQUES.has(b.id) && worthOf(b.id,b.lvl)>0 &&
    (target.peak[location(b)]||0)<100 && (w.turn<=4 || w.turn>=32 || b.y>=4);
  const spots=target.base.filter(available);
  if(!spots.length) return;
  // In the opening wave choose valuable sites. Keep the initial command
  // sections functional so a reviewer can immediately try a manual salvo.
  const priority=spots.filter(b=>b.y>=4 && worthOf(b.id,b.lvl)>50_000);
  const spot=w.turn<=4 ? spots.find(b=>b.id==='airbase') || spots[0]
    : priority.length && w.turn%3!==0 ? select(priority) : select(spots);
  const p=player(s,c.id);
  const options=['missile2','drone2','missile','storm','f15','thunder','toma','drone'];
  const first=w.turn<5 ? 'missile' : w.turn%5===1 ? 'drone2' : select(options);
  for (const weapon of [first,'missile2','drone2','spit']) {
    if(!p.arsenal[weapon] && !p.planes[weapon] && !NAVY_SHOT[weapon]) continue;
    try {
      fire(s,m,server,c,target,weapon,[{x:spot.x,y:spot.y,count:weapon==='missile'?2:1}]);
      break;
    } catch (e) {
      // The normal launcher's validation may reject a bot order (airbase down,
      // reloading, etc.). Do not swallow unexpected implementation errors.
      if (e.name!=='Error' || !/[\u0600-\u06ff]/.test(e.message)) throw e;
    }
  }
}
function absence(w,team) {
  const cities=w.cities.filter(c=>c.team===team);
  return cities.some(c=>c.online) ? Infinity : Math.max(...cities.map(c=>c.awayAt))+ABSENCE;
}

// Advance the queue chronologically even on restart or a large clock jump.
// Settle a timestamp as a single batch so simultaneous knockouts are fair.
export function tickCombat(s,m,now) {
  if(m.status!=='live' || !m._war || m.winner) return false;
  let dirty=false;
  const w=m._war;
  while(m.status==='live') {
    const absent=sides(m).map(team=>absence(w,team));
    const flights=Object.values(w.db.fly||{});
    const at=Math.min(m.endAt,w.auto?w.next:Infinity,...absent,...flights.map(f=>f.at));
    if (at>now) break;
    dirty=true;
    const server=engine(s,m,at);
    const arriving=flights.filter(f=>f.at===at);
    for(const f of arriving) impact(s,m,server,f.row);
    if(arriving.length) scores(m);
    const [a,b]=m.loss;
    if(a>=100 && b>=100) tie(s,m,at);
    else if(a>=100 || b>=100) finish(s,m,at,a>=100?m.b:m.a,'اكتمال مؤشر الخسارة');
    else if(absent.includes(at)) {
      if(absent.every(x=>x<Infinity)) {
        m.status='paused'; m.pausedAt=at; m.reason='غياب التحالفين';
        note(m,at,'توقفت المواجهة لغياب التحالفين');
      } else finish(s,m,at,absent[0]===at?m.b:m.a,'خسارة اعتبارية لغياب التحالف');
    } else if(at===m.endAt) {
      if(a!==b) finish(s,m,at,a<b?m.a:m.b,m.overtime?'نهاية الوقت الإضافي':'نهاية الوقت');
      else if(m.overtime) tie(s,m,at);
      else {
        m.overtime=true;
        m.endAt+=OVERTIME;
        note(m,at,'تعادل • بدأ وقت إضافي مدته 15 دقيقة');
      }
    } else if(w.auto && w.next===at) bots(s,m,server);
  }
  if(w.reveal.some(at=>at<=now)) {
    w.reveal=w.reveal.filter(at=>at>now);
    dirty=true;
  }
  if(dirty) w.changes=w.changes.filter(e=>e.at>now-DELAY);
  return dirty;
}

// Keep active timers, including landings, reloads, absence, and repairs,
// unchanged relative to match time when a technical pause ends.
export function resumeCombat(s,m,now,pausedMs) {
  const w=m._war;
  if(!w?.db) return;
  w.next+=pausedMs;
  const db=memWarDb(w.db);
  for(const {row} of Object.values(w.db.fly||{})) {
    const op=db.get('op',row.id);
    row.at+=pausedMs; op.arriveAt+=pausedMs;
    db.put('fly',row.id,row,{at:row.at});
    db.put('op',row.id,op,{k1:String(op.from),k2:String(op.to),at:op.launchAt});
    const event=w.events.find(e=>e.type==='launch' && e.op===row.id);
    if(event) event.arriveAt=op.arriveAt;
  }
  for(const {row} of Object.values(w.db.dmg||{})) if(row.rep) {
    row.rep.start+=pausedMs;
    row.rep.end+=pausedMs;
  }
  for(const c of w.cities) {
    if(!c.online) c.awayAt=now;
    const a=db.get('acct',String(c.plot));
    for(const row of [a.reload,a.air.ready]) if(row) {
      for(const key in row) if(row[key]>now-pausedMs) row[key]+=pausedMs;
    }
    for(const v of Object.values(a.port.navy)) if(v.ready>now-pausedMs) v.ready+=pausedMs;
    if(a.port.down?.until>now-pausedMs) a.port.down.until+=pausedMs;
    db.put('acct',String(c.plot),a,{k1:String(c.plot),at:now});
    post(s,m,engine(s,m,now),c);
  }
  note(m,now,'استؤنفت المواجهة');
}

const commands=new Set(['attack','repair','buy','presence','surrender','auto']);
export function combatAction(s,action,body,now,ctx) {
  if(!commands.has(action)) return false;
  const m=s.matches.find(m=>m.id===(body.match||ctx.match));
  is(m && m.status==='live' && !m.winner && m._war && now>=m.startAt && now<m.endAt,
    'يُسمح بالأوامر أثناء المواجهة الرسمية فقط');
  const w=m._war, c=w.cities.find(c=>c.id===body.from);
  if(action==='auto') {
    is(ctx.admin && typeof body.auto==='boolean','للمطور فقط');
    w.auto=body.auto;
    if(w.auto) w.next=now+6000;
    return;
  }
  is(c,'هذه المدينة خارج المواجهة');
  if(action==='presence') {
    is(ctx.admin && typeof body.online==='boolean','للمطور فقط');
    if(body.online!==c.online) {
      c.online=body.online; c.awayAt=c.online?null:now;
      note(m,now,c.name+(c.online?' عاد إلى المواجهة':' انقطع اتصاله'));
    }
    return;
  }
  is(ctx.player && ctx.player===c.id,'لا يمكنك التحكم بمدينة لاعب آخر');
  is(c.online,'العضو غير متصل');
  if(action==='surrender') {
    is(!c.surrender,'وافقت مسبقًا على الاستسلام');
    c.surrender=true;
    const accepted=w.cities.filter(t=>t.team===c.team).every(t=>t.surrender);
    if(accepted) finish(s,m,now,side(m,c)===0?m.b:m.a,'استسلام العضوين');
    return accepted ? 'استسلم التحالف' : 'سُجل طلبك بانتظار موافقة زميلك';
  }
  const server=engine(s,m,now), me={plot:c.plot};
  if(action==='attack') {
    const to=w.cities.find(t=>t.id===body.to);
    is(to && to.team!==c.team,'الهجوم مسموح على مدن الخصم المحدد فقط');
    is(typeof body.weapon==='string','اختر السلاح');
    return fire(s,m,server,c,to,body.weapon,body.targets);
  }
  if(action==='repair' && body.all===true) { // «أصلح الكل»: the most damaged first, until the money runs out
    const row=k=>w.db.dmg?.[c.plot+':'+k]?.row;
    const list=Object.keys(c.peak).filter(k=>/^\d+:\d+$/.test(k)).map(k=>{const [x,y]=k.split(':').map(Number);return {x,y,wd:row(k)?.wd||0,r:row(k)}})
      .filter(b=>b.wd>0&&!b.r?.flat&&!b.r?.rep).sort((a,b)=>b.wd-a.wd);
    let n=0, last='';
    for(const b of list) {
      const r=server.repair({x:b.x,y:b.y},me);
      if(r.error){last=r.error;continue}
      n++; if(r.ms) w.reveal.push(now+r.ms,now+r.ms+DELAY);
    }
    is(n,last||'ما فيه أضرار تحتاج إصلاح');
    note(m,now,'بدأ إصلاح '+n+' مبنى في '+c.city,{type:'repair',from:c.id,to:c.id});
    post(s,m,server,c);
    return 'بدأ إصلاح '+n+' مبنى'+(n<list.length?' (الرصيد ما كفى الباقي)':'');
  }
  if(action==='repair') {
    const {x,y}=body;
    is(Number.isInteger(x) && Number.isInteger(y),'حدّد المبنى');
    if(x===-1 && y===-1) {
      is(c.peak.port,'ليس من أضرار هذه المواجهة');
      const a=server.acct(c.plot), port=a.port;
      server.portSettle(port,now);
      const r=server.portFix({},me,{a,port,info:server.townInfo(c.plot),era:c.era,now,kind:'fixPort'});
      is(!r.error,r.error);
      server.saveAcct(c.plot,a);
      w.reveal.push(port.down.until,port.down.until+DELAY);
      note(m,now,'بدأ إصلاح ميناء '+c.city,{type:'repair',from:c.id,to:c.id,x,y});
      return post(s,m,server,c);
    }
    is(c.peak[x+':'+y],'ليس من أضرار هذه المواجهة');
    const r=server.repair({x,y},me);
    is(!r.error,r.error);
    note(m,now,'بدأ إصلاح مبنى في '+c.city,{type:'repair',from:c.id,to:c.id,x,y});
    if(r.ms) w.reveal.push(now+r.ms,now+r.ms+DELAY);
  } else {
    const {weapon,count}=body;
    is(typeof weapon==='string' && (weapon==='intc' || (Object.hasOwn(WEAPONS,weapon) &&
      !WEAPONS[weapon].state)) && Number.isInteger(count) && count>=1 && count<=12,
      'تحقق من السلاح والكمية المطلوبة');
    const r=server.buy({kind:weapon,n:count},me);
    is(!r.error,r.error);
  }
  post(s,m,server,c);
}

function catalog(era) {
  const list={};
  for(const [id,w] of Object.entries(WEAPONS)) {
    if(w.plane) continue;
    const v=NAVY_SHOT[id];
    list[id]={name:w.name,kind:v?'navy':w.kind,fee:v?v.money:weaponFee(id,era),pearl:v?.pearl||0,
      price:(w.state||v)?0:weaponPrice(id,era),targets:v||w.heavy?1:6,ship:v?.ship};
  }
  for(const [id,p] of Object.entries(PLANES)) {
    list[id]={name:p.name,kind:'plane',fee:weaponFee(p.bomb,era)*p.per,pearl:0,price:0,targets:p.targets};
  }
  list.intc={name:WAR.interceptor.name,kind:'defense',price:WAR.interceptor.price,targets:0,fee:0,pearl:0};
  return list;
}

function privateDetails(s,c) {
  const p=player(s,c.id), stock=p.arsenal||{}, saved=p.cooldowns||{};
  const ready={...saved.air};
  for (const [id,w] of Object.entries(WEAPONS)) {
    if(w.plane) continue;
    if(w.navy) {
      ready[id]=p.navy[w.navy]?.ready||0;
    } else {
      const launchers=c.base.filter(b=>b.id===w.needs[0] && b.lvl>=w.needs[1]);
      ready[id]=launchers.length?Math.min(...launchers.map(b=>saved.reload?.[(w.kind==='drone'?'b':'p')+location(b)]||0)):0;
    }
  }
  return {money:p.money,pearl:p.pearl,arsenal:stock,planes:p.planes,navy:p.navy,
    ready,surrender:c.surrender};
}

// Do not project a whole city, weapon account or unfiltered operation record.
// Only the player's own side sees stock. Rewind changes (including population)
// since the cutoff; hiding the event log alone would still reveal the target.
export function combatView(s,now,ctx) {
  const m=s.matches.find(m=>m.id===ctx.match);
  if(!m) return {};
  const w=m._war||{cities:roster(s,m),events:[],changes:[],auto:true};
  const viewer=w.cities.find(c=>c.id===ctx.player), active=!!w.db;
  const delay=viewer||!active ? 0 : DELAY;
  const at=Math.min(m.pausedAt??now,now-delay);
  const server=active ? engine(s,m,at):null;
  const cities=w.cities.map(c=>{
    const own=!!viewer && viewer.team===c.team;
    let damage=c.damage, pop=active ? player(s,c.id).pop : c.pop;
    let port=active ? w.db.acct[c.plot]?.row.port?.down : c.port;
    const rewind=new Map();
    if(delay) for(let i=w.changes.length-1;i>=0;i--) {
      const ch=w.changes[i];
      if(ch.to!==c.id || ch.at<=at) continue;
      damage-=ch.damage; pop+=ch.lost;
      if(ch.port) port=ch.portBefore;
      for(const x of ch.before) rewind.set(x.key,x.wd);
    }
    const buildings=c.base.map(b=>{
      const {x,y,id,lvl}=b, key=location(b);
      const r=active && w.db.dmg?.[c.plot+':'+key]?.row;
      const repairing=r?.rep && r.rep.start<=at;
      const wd=rewind.get(key) ?? (r ? repairing ? server.wdNow(r,at) : r.wd : b.wd||0);
      const flat=!!(rewind.has(key)?b.flat:r?r.flat:b.flat);
      const name=B[id].levels?.[lvl]?.name || B[id].name;
      const price=own && active && c.peak[key] && wd && !flat && !repairing ? repairCostOf(id,wd,WAR,c.era,lvl):0;
      return {x,y,id,name,lvl,wd,flat,...own ? {preExisting:!!b.wd,repairCost:price,repairAt:repairing?r.rep.end:0}:{}};
    });
    const portDown=!!port && !(port.until && port.until<=at);
    return {id:c.id,name:c.name,city:c.city,team:c.team,era:c.era,online:c.online,
      damage:percentage(Math.max(0,damage)),buildings,pop,portDown,
      ...own && active && portDown ? {portRepairCost:c.peak.port?portFixPrice('port',c.era):0,portRepairAt:port.until||0}:{},
      ...own && m.status!=='finished' ? privateDetails(s,c):{}};
  });
  const events=w.events.filter(e=>e.at<=at && !(viewer && e.type==='launch' &&
    !e.detected && w.cities.find(c=>c.id===e.to)?.team===viewer.team)).slice(-60).map(e=>{
    const {anon,detected,op,...event}=e;
    if(anon && e.from!==ctx.player) event.from=null;
    return event;
  });
  const stats={};
  for(const [id,row] of Object.entries(m.stats||{})) {
    const projected={...row};
    if(delay) for(let i=w.changes.length-1;i>=0;i--) {
      const change=w.changes[i];
      if(change.id===id && change.at>at) Object.assign(projected,change.counters);
    }
    delete projected.spent;
    stats[id]=projected;
  }
  return {battle:{cities,events,stats,auto:w.auto,weapons:catalog(viewer?.era||4),now:at,delay}};
}

// ---------- the cup inside the town (the owner, 18 Dec 2026: «الهجوم … زي الرافعية») ----------
// The game goes into the enemy's town and aims there, with its own targeting, scenes and war room. Its war
// calls for the match come here: the live match's WarServer answers as the player's own city, so the score,
// the stock and the log stay this server's. The town is laid in the middle of the game's map (OFF tiles).
export const GAME_OFF = 45;
function gameMatch(s,ctx,body) {
  const m=s.matches.find(m=>m.id===body.match);
  is(m && m.status==='live' && m._war && !m.winner,'المواجهة مو شغالة الحين');
  const c=m._war.cities.find(c=>c.id===ctx.player);
  is(c,'اختر دورك: لاعب في هذي المواجهة');
  return {m,c};
}
const shift=(o,d)=>{
  if(Number.isFinite(o.x)) o.x+=d;
  if(Number.isFinite(o.y)) o.y+=d;
  for(const a of o.result?.area||[]) { a.x+=d; a.y+=d; }
  for(const h of o.result?.hits||[]) { if(Number.isFinite(h.x)) h.x+=d; if(Number.isFinite(h.y)) h.y+=d; }
  for(const k of ['pads','bases']) if(Array.isArray(o[k])) o[k]=o[k].map(([x,y])=>[x+d,y+d]);
  return o;
};
export function gameRead(s,what,body,now,ctx) {
  const {m,c}=gameMatch(s,ctx,body), w=m._war, server=engine(s,m,now);
  if(what==='town') {
    const t=w.cities.find(t=>t.id===body.city);
    is(t && (body.watch || t.team!==c.team),'هذي مو مدينة خصمك'); // watch: any city of the match, yours too
    const p=player(s,t.id), dmg=new Map(server.db.list('dmg',{k1:String(t.plot),limit:10000}).map(d=>[d.x+':'+d.y,d]));
    return {plot:t.plot,town:t.city,owner:t.name,era:t.era,pop:p.pop,
      list:p.buildings.map(b=>{const d=dmg.get(location(b));return {...b,x:b.x+GAME_OFF,y:b.y+GAME_OFF,wd:d?.wd||0,flat:!!d?.flat}})};
  }
  // «تابع»: the strikes landing on one city of the match, as the game's watch gives them (the last half hour, and those flying)
  if(what==='watch') {
    const t=w.cities.find(t=>t.id===body.city);
    is(t,'ما لقيت المدينة');
    const pub=o=>shift({id:o.id,salvo:o.salvo||null,from:o.from,to:o.to,fromTown:o.fromTown,toTown:o.toTown,x:o.x,y:o.y,bname:o.bname,load:o.load,
      launchAt:o.launchAt,arriveAt:o.arriveAt,doneAt:o.doneAt||0,status:o.status,detected:o.detected,side:'watch',
      result:o.status==='done'&&o.result?structuredClone({hits:o.result.hits,area:o.result.area,dmg:o.result.dmg,blocked:o.result.blocked,
        displaced:o.result.displaced||0,dead:o.result.dead||0,hurt:o.result.hurt||0,airdef:o.result.airdef||0}):null},GAME_OFF);
    const flying=server.db.list('op',{k2:String(t.plot),limit:60}).filter(o=>o.status==='flying');
    const landed=(w.done||[]).filter(o=>o.to===t.plot&&now-(o.doneAt||o.arriveAt||0)<30*60000);
    const ops=[...flying,...landed].map(o=>pub(server.anonOp(structuredClone(o),c.plot)));
    return {town:t.city,war:true,ops,now,mine:false};
  }
  // one strike's result, for its scene (the game asks until it has landed): flying in the war's db, or among the landed
  if(what==='op') {
    const id=String(body.op||''), o=server.db.get('op',id) || (w.done||[]).find(o=>o.id===id);
    is(o && (o.from===c.plot || o.to===c.plot),'no such operation');
    const done=o.status==='done' && o.result;
    return {op:shift({...server.anonOp(structuredClone(o),c.plot),side:o.from===c.plot?'out':'in',...(done?{result:structuredClone(o.result)}:{})},GAME_OFF),now};
  }
  // the war state of the player's city, for the attack only: its damage and bills stay off the game's town
  // the town's side parts (Jouf, port, spy) are not the cup's: the game keeps its own for them
  for(const k of ['joufState','portState','spyState','airState']){const f=server[k].bind(server);server[k]=(...a)=>{try{return k==='airState'?f(...a):null}catch{return null}}}
  const st=server.state({},{plot:c.plot});
  const mine=new Set(w.cities.filter(t=>t.team===c.team).map(t=>t.plot));
  const done=(w.done||[]).filter(o=>o.from===c.plot).map(o=>({...server.anonOp(o,c.plot),side:'out',result:o.result}));
  st.ops=[...(st.ops||[]).filter(o=>o.side==='out'),...done].map(o=>shift(structuredClone(o),GAME_OFF));
  st.rels=(st.rels||[]).filter(r=>!mine.has(r.other));
  st.damage=[]; st.charges=[]; st.notes=[]; st.cleared=[];
  st.cup={match:m.id,endAt:m.endAt,loss:m.loss,cities:w.cities.map(t=>({id:t.id,plot:t.plot,city:t.city,team:t.team===c.team?'mine':'enemy',damage:t.damage}))};
  return st;
}
export function gameFire(s,kind,body,now,ctx) {
  const {m,c}=gameMatch(s,ctx,body), w=m._war;
  is(c.online,'العضو غير متصل');
  // arming from the game's own arsenal and war room (the owner: «الهجوم … زي الرافعية»): paid from the cup's budget, as «buy» in the centre
  if(kind==='buy') {
    is(now>=m.startAt && now<m.endAt,'يُسمح بالأوامر أثناء المواجهة الرسمية فقط');
    const weapon=body.kind, count=body.n;
    is(typeof weapon==='string' && (weapon==='intc' || (Object.hasOwn(WEAPONS,weapon) && !WEAPONS[weapon].state && !WEAPONS[weapon].plane && !WEAPONS[weapon].navy))
      && Number.isInteger(count) && count>=1 && count<=60,'تحقق من السلاح والكمية المطلوبة');
    const server=engine(s,m,now), r=server.buy({kind:weapon,n:count},{plot:c.plot});
    is(!r.error,r.error);
    post(s,m,server,c);
    return {...r,now};
  }
  // the cup's planes are the city's own: none bought, no permit asked
  if(kind==='air') is(body.kind==null || body.kind==='sortie','بالبطولة: طيارات مدينتك جاهزة، ما فيه شراء ولا تصريح');
  const to=w.cities.find(t=>t.plot===body.to);
  is(to && to.team!==c.team,'الهجوم على مدن خصمك بس');
  const back=v=>v-GAME_OFF;
  let weapon, targets;
  if(kind==='salvo') {
    const list=(body.targets||[]).map(t=>({x:back(t.x),y:back(t.y),load:t.load||{}}));
    const ids=[...new Set(list.flatMap(t=>Object.keys(t.load)))];
    is(ids.length===1,'بالبطولة: سلاح واحد بكل إطلاق');
    weapon=ids[0]; targets=list.map(t=>({x:t.x,y:t.y,count:t.load[weapon]}));
  } else if(kind==='air') { weapon=body.plane; targets=(body.targets||[]).map(t=>({x:back(t.x),y:back(t.y)})); }
  else if(kind==='navy') { weapon=body.w; targets=[{x:back(body.x),y:back(body.y)}]; }
  else is(false,'أمر غير معروف');
  const server=engine(s,m,now), r=fire(s,m,server,c,to,weapon,targets);
  const ops=(r.ops||[r.op]).filter(Boolean).map(o=>shift({...server.anonOp(o,c.plot),side:'out'},GAME_OFF));
  return {ok:true,ops,op:ops[0],now};
}
