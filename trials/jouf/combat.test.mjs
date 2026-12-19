import test from 'node:test';
import assert from 'node:assert/strict';
import { flightMs, WAR, weaponFee, weaponPrice } from '../../js/war.js';
import { portFixPrice, NAVY_SHOT } from '../../js/port.js';
import { startCombat, tickCombat, resumeCombat, combatAction, combatView, prepareCity, gameRead, gameFire, GAME_OFF } from './combat.mjs';

const MIN=60_000, AT=Date.UTC(2026,11,18,16);
const crew=['a1','a2','b1','b2'];
const copy=s=>JSON.parse(JSON.stringify(s));
const player=(s,id)=>s.players.find(p=>p.id===id);
const match=s=>s.matches[0];
function fixture(setup=()=>{}) {
  const s={now:AT,teams:[{id:'a',members:crew.slice(0,2)},{id:'b',members:crew.slice(2)}],
    players:crew.map((id,i)=>{
      const p=prepareCity({id,plot:80+i,city:'مدينة '+id,name:'عضو '+id,era:5,pop:100000,money:22e6,pearl:60},1);
      p.arsenal.intc=0; // deterministic hits without changing any attack rule
      setup(p);
      return p;
    }),matches:[{id:'m',a:'a',b:'b',startAt:AT,endAt:AT+120*MIN,status:'live'}]};
  startCombat(s,match(s),s.now);
  act(s,'auto','a1',{auto:false});
  return s;
}
function act(s,action,from,body={},ctx={admin:true,player:from}) {
  return combatAction(s,action,{match:'m',from,...body},s.now,ctx);
}
const attack=(s,from,to,weapon='missile2',targets=[{x:0,y:0,count:2}])=>act(s,'attack',from,{to,weapon,targets});
function advance(s,at) { s.now=at; tickCombat(s,match(s),at); }
const view=(s,who=null)=>combatView(s,s.now,{player:who,match:'m'}).battle;
const city=(s,who,viewer=who)=>view(s,viewer).cities.find(c=>c.id===who);
const building=(c,id)=>c.buildings.find(b=>b.id===id);
const disconnect=(s,...ids)=>ids.forEach(id=>act(s,'presence',id,{online:false}));
const port=[{x:-1,y:-1}];

test('Only the owner can act, on the two opponents and within the official clock',()=>{
  const s=fixture(), m=match(s);
  const funds=s.players.map(p=>p.money);
  assert.throws(()=>attack(s,'a1','a2'));
  assert.throws(()=>attack(s,'a1','outsider'));
  assert.throws(()=>attack(s,'outsider','b1'));
  for(const player of ['a2','b1',null]) assert.throws(()=>act(s,'attack','a1',{to:'b1',weapon:'missile',targets:port},{player}));
  assert.throws(()=>act(s,'presence','a1',{online:false},{player:'a1',admin:false}));
  assert.throws(()=>act(s,'auto','a1',{auto:true},{player:null}));
  assert.throws(()=>attack(s,'a1','b1','missile',[{x:1,y:6}]),/المساجد/);
  assert.throws(()=>attack(s,'a1','b1','toString',port));
  assert.throws(()=>attack(s,'a1','b1','b52b',port));
  assert.throws(()=>attack(s,'a1','b1','missile',[{x:5,y:5,count:-1}]));
  assert.throws(()=>attack(s,'a1','b1','missile',[{x:5,y:5},{x:5,y:5}]));
  assert.throws(()=>act(s,'repair','a1',{x:2,y:4}), /ليس من أضرار/);
  m.status='paused';
  assert.throws(()=>attack(s,'a1','b1'));
  m.status='live';
  s.now=AT-1; assert.throws(()=>attack(s,'a1','b1'));
  s.now=m.endAt; assert.throws(()=>attack(s,'a1','b1'));
  assert.deepEqual(s.players.map(p=>p.money),funds);
});

test('Real game salvo, interceptor depletion, bankruptcy, prices and flight distances',()=>{
  const s=fixture(p=>{
    if(p.id==='b1') p.arsenal.intc=1;
    if(p.id==='a2') p.money=0;
  });
  const p=player(s,'a1'), before=copy(p);
  const targets=[{x:4,y:4,count:2},{x:0,y:0,count:2}];
  attack(s,'a1','b1','missile',targets);
  const flights=view(s,'a1').events.filter(e=>e.type==='launch');
  assert.equal(flights.length,2);
  assert.ok(flights.every(o=>o.arriveAt===AT+flightMs(p.plot,player(s,'b1').plot,'missile')));
  assert.equal(p.money,before.money-4*weaponFee('missile',p.era));
  assert.equal(p.arsenal.missile,before.arsenal.missile-4);
  assert.throws(()=>attack(s,'a2','b1'),/يكفي المال/);
  assert.throws(()=>act(s,'buy','a2',{weapon:'intc',count:2}));
  disconnect(s,'b1');
  advance(s,flights[0].arriveAt);
  assert.equal(player(s,'b1').arsenal.intc,0);
  assert.equal(match(s).stats.b1.incoming,4);
  assert.ok(match(s).stats.b1.intercepts<=1);
  assert.ok(match(s).loss[1]>0);
  act(s,'buy','a1',{weapon:'missile',count:1});
  assert.equal(p.money,before.money-4*weaponFee('missile',p.era)-weaponPrice('missile',p.era));
  assert.equal(p.arsenal.missile,before.arsenal.missile-3);
});

test('Team-only inventories, delayed spectator map, log, population, statistics and live score',()=>{
  const s=fixture();
  attack(s,'a1','b1','missile2',[{x:5,y:7,count:2}]);
  const launch=view(s,'a1').events.at(-1);
  const spectator=view(s);
  assert.equal(spectator.delay,20000);
  assert.ok(!/"(money|arsenal|planes|navyReady|spent|ready)"\s*:/.test(JSON.stringify(spectator.cities)));
  assert.ok(city(s,'a1','a2').arsenal);
  assert.ok(!city(s,'a1','b1').arsenal);
  assert.equal(spectator.stats.a1.shots,0);
  assert.ok(spectator.events.every(e=>e.type!=='launch'));
  advance(s,launch.arriveAt);
  assert.ok(match(s).loss[1]>0);
  assert.equal(city(s,'b1',null).damage,0);
  assert.equal(city(s,'b1',null).pop,100000);
  assert.ok(city(s,'b1').pop<100000);
  assert.equal(view(s).stats.b1.incoming,0);
  advance(s,launch.arriveAt+19999);
  assert.ok(!view(s).events.some(e=>e.type==='hit'));
  advance(s,launch.arriveAt+20000);
  assert.ok(view(s).events.some(e=>e.type==='hit'));
  assert.equal(view(s).stats.b1.incoming,2);
  assert.equal(city(s,'b1',null).damage,city(s,'b1').damage);
  assert.equal(city(s,'b1',null).pop,city(s,'b1').pop);
});

test('Two attackers may focus one city but its contribution cannot exceed 50%',()=>{
  const s=fixture();
  attack(s,'a1','b1'); attack(s,'a2','b1');
  advance(s,AT+MIN);
  assert.equal(city(s,'b2').damage,0);
  assert.ok(city(s,'b1').damage>0);
  assert.ok(match(s).loss[1]<=50);
  assert.ok(Math.abs(city(s,'b1').damage/2-match(s).loss[1])<.01);
  advance(s,AT+10*MIN);
  attack(s,'a1','b1','drone',[{x:5,y:5}]); attack(s,'a2','b2');
  advance(s,AT+12*MIN);
  assert.ok(city(s,'b2').damage>0);
  assert.ok(Math.abs((city(s,'b1').damage+city(s,'b2').damage)/2-match(s).loss[1])<.01);
});

test('Paid repair and re-hit to same peak: no duplicate points; no refund on exit',()=>{
  const s=fixture();
  const b=player(s,'b1'), start=b.money;
  attack(s,'a1','b1');
  advance(s,AT+MIN);
  const first=match(s).loss[1];
  assert.equal(building(city(s,'b1'),'airbase').wd,60);
  const bill=building(city(s,'b1'),'airbase').repairCost;
  act(s,'repair','b1',{x:0,y:0});
  assert.equal(b.money,start-bill);
  advance(s,AT+MIN+60*WAR.repairPerPoint);
  assert.equal(building(city(s,'b1'),'airbase').wd,0);
  attack(s,'a2','b1'); advance(s,s.now+MIN);
  assert.equal(match(s).loss[1],first);
  assert.equal(match(s).stats.a2.damage,0);
  assert.equal(match(s).stats.a2.hits,0);
  advance(s,match(s).endAt);
  assert.equal(b.money,start-bill);
  assert.equal(building(city(s,'b1'),'airbase').wd,0);
});

test('Preserve non-match changes while removing rubble, casualties, and damaged utilities offline once',()=>{
  let s=fixture();
  const p=player(s,'a1'), original=copy(p), b=player(s,'b1');
  attack(s,'a1','b1','b52',[{x:2,y:5}]);
  act(s,'buy','a1',{weapon:'intc',count:3});
  assert.equal(p.money,original.money-2*weaponFee('b52b',5)-3*WAR.interceptor.price);
  advance(s,AT+4*MIN);
  const hurt=city(s,'b1');
  assert.ok(hurt.pop<100000);
  for (const id of ['desal','powerplant','well','school','hospital']) assert.ok(building(hurt,id).flat);
  assert.ok(hurt.buildings.some(b=>b.id==='powerroad' && b.wd>0));
  assert.equal(building(hurt,'mosque').wd,0);
  b.pop+=50; b.money+=4500;
  b.buildings.find(b=>b.id==='tower').lvl++;
  b.buildings.push({x:9,y:7,id:'bank',lvl:0});
  disconnect(s,'b1');
  s=copy(s);
  advance(s,match(s).endAt);
  assert.equal(match(s).winner,'a');
  assert.equal(match(s).restoredAt,match(s).endedAt);
  assert.ok(match(s).restored.find(c=>c.id==='b1').pop>0);
  const town=city(s,'b1');
  assert.deepEqual([town.pop,building(town,'streetpalm').wd,building(town,'tower').lvl],[100050,15,1]);
  assert.ok(town.buildings.some(t=>t.id==='bank' && t.x===9));
  assert.ok(!town.buildings.some(t=>t.flat));
  assert.equal(player(s,'b1').money,b.money);
  assert.equal(player(s,'a1').arsenal.intc,3);
  assert.equal(player(s,'a1').money,p.money);
  const restored=JSON.stringify(s.players);
  advance(s,s.now+60*MIN);
  assert.equal(JSON.stringify(s.players),restored);
});

test('Port, submarine, battleship and plane salvos use production prices, limits and cooldowns',()=>{
  const s=fixture(), a=player(s,'a1'), b=player(s,'b1');
  const initial=copy(a);
  attack(s,'a1','b1','toma',port);
  assert.equal(a.money,initial.money-NAVY_SHOT.toma.money);
  assert.equal(a.pearl,initial.pearl-NAVY_SHOT.toma.pearl);
  assert.throws(()=>attack(s,'a1','b1','toma',port));
  attack(s,'a2','b2','kasir',[{x:4,y:4}]);
  attack(s,'a1','b2','f15',[{x:4,y:5},{x:5,y:5},{x:6,y:5}]);
  advance(s,AT+2*MIN);
  assert.equal(match(s).stats.a1.air,1);
  assert.equal(match(s).stats.a2.navy,1);
  assert.ok(city(s,'b1').portDown);
  const money=b.money;
  act(s,'repair','b1',{x:-1,y:-1});
  assert.equal(b.money,money-portFixPrice('port',b.era));
  advance(s,match(s).endAt);
  assert.ok(match(s).restored.find(c=>c.id==='b1').port);
  assert.equal(city(s,'b1').portDown,false);
  assert.equal(b.money,money-portFixPrice('port',b.era));
});

test('One vote cannot forfeit, two votes settle once, attacks after settlement denied',()=>{
  const s=fixture();
  act(s,'surrender','a1');
  assert.equal(match(s).status,'live');
  assert.throws(()=>act(s,'surrender','a1'));
  assert.throws(()=>act(s,'surrender','a2',{}, {player:'a1'}));
  act(s,'surrender','a2');
  assert.equal(match(s).winner,'b');
  assert.throws(()=>attack(s,'b1','a1'));
});

test('An absent partner does not stop the clock. Entire absent team forfeits at ten minutes',()=>{
  const s=fixture();
  disconnect(s,'a1'); advance(s,AT+20*MIN);
  assert.equal(match(s).status,'live');
  disconnect(s,'a2'); advance(s,AT+30*MIN-1);
  assert.equal(match(s).status,'live');
  advance(s,AT+30*MIN);
  assert.equal(match(s).winner,'b');
  assert.equal(match(s).endedAt,AT+30*MIN);
});

test('Both absent pauses; technical downtime is excluded from travel and match times',()=>{
  let s=fixture();
  disconnect(s,...crew); advance(s,AT+10*MIN);
  assert.equal(match(s).status,'paused');
  s=copy(s);
  const resume=ms=>{
    const m=match(s);
    s.now+=ms;
    m.status='live'; m.pausedAt=null; m.endAt+=ms;
    resumeCombat(s,m,s.now,ms);
  };
  resume(5*MIN);
  for (const id of crew) act(s,'presence',id,{online:true});
  attack(s,'a1','b1');
  const eta=view(s,'a1').events.at(-1).arriveAt;
  match(s).status='paused'; match(s).pausedAt=s.now;
  resume(20*MIN);
  assert.equal(view(s,'a1').events.find(e=>e.type==='launch').arriveAt,eta+20*MIN);
  advance(s,eta+20*MIN-1); assert.equal(match(s).loss[1],0);
  advance(s,eta+20*MIN); assert.ok(match(s).loss[1]>0);
});

test('Arrivals at the deadline are counted. Later flights are cancelled, never refunded',()=>{
  const s=fixture(), m=match(s), first=player(s,'b1').money;
  const deadline=m.endAt;
  advance(s,deadline-flightMs(80,82,'missile2'));
  attack(s,'a1','b1');
  advance(s,deadline-1);
  attack(s,'b1','a1');
  advance(s,deadline);
  assert.equal(m.winner,'a');
  assert.equal(m.loss[0],0); assert.ok(m.loss[1]>0);
  assert.equal(player(s,'b1').money,first-2*weaponFee('missile2',5));
  assert.ok(!m._war.db);
});

test('A tied match adds exactly 15 minutes, then resolves on server',()=>{
  const s=fixture(), m=match(s), deadline=m.endAt;
  advance(s,deadline);
  assert.ok(m.overtime); assert.equal(m.endAt,deadline+15*MIN);
  advance(s,m.endAt);
  assert.ok(['a','b'].includes(m.winner)); assert.equal(m.endedAt,m.endAt);
  assert.match(m.reason,/قرعة/);
});

test('All four simultaneous strikes settle before the double knockout tiebreak',()=>{
  // A tiny test district fits entirely inside the game's B-52 central damage.
  // A previously damaged port has no remaining eligible worth.
  const s=fixture(p=>{
    p.portDamage={tier:3,until:0};
    p.buildings=[{id:'airbase',x:0,y:0,lvl:0},{id:'milhq',x:3,y:1,lvl:2}];
  });
  for (const [from,to] of [['a1','b1'],['a2','b2'],['b1','a1'],['b2','a2']]) {
    attack(s,from,to,'b52',[{x:3,y:1}]);
  }
  const etas=view(s).now;
  assert.equal(etas,AT-20000);
  advance(s,AT+4*MIN);
  assert.deepEqual(match(s).loss,[100,100]);
  assert.ok(crew.every(id=>match(s).stats[id].airDamage===50));
  assert.ok(match(s).winner);
});

test('The game inside the town: the enemy town on the game map, the war as my city, and a salvo scored by the match',()=>{
  const s=fixture(), m=match(s), me={admin:true,player:'a1'};
  assert.throws(()=>gameRead(s,'town',{match:'m',city:'a2'},s.now,me)); // never an ally
  const town=gameRead(s,'town',{match:'m',city:'b1'},s.now,me);
  assert.equal(town.plot,player(s,'b1').plot);
  assert.ok(town.list.every(b=>b.x>=GAME_OFF&&b.y>=GAME_OFF));
  const st=gameRead(s,'state',{match:'m'},s.now,me);
  assert.deepEqual(st.damage,[]); assert.deepEqual(st.charges,[]);
  assert.ok(st.rels.some(r=>r.other===player(s,'b1').plot&&r.state==='war'));
  assert.ok(!st.rels.some(r=>r.other===player(s,'a2').plot));
  const pad=town.list.find(b=>b.id==='missilepad');
  const r=gameFire(s,'salvo',{match:'m',to:town.plot,targets:[{x:pad.x,y:pad.y,load:{missile2:2}}]},s.now,me);
  assert.equal(r.ok,true); assert.equal(r.op.x,pad.x);
  assert.ok(m._war.events.some(e=>e.type==='launch'&&e.from==='a1'));
  assert.throws(()=>gameFire(s,'salvo',{match:'m',to:player(s,'a2').plot,targets:[{x:GAME_OFF,y:GAME_OFF,load:{missile2:1}}]},s.now,me));
  advance(s,s.now+30*MIN);
  const after=gameRead(s,'state',{match:'m'},s.now,me);
  assert.ok(after.ops.some(o=>o.side==='out'&&o.result&&o.x>=GAME_OFF)); // its scene plays in the game
  assert.ok(m.loss[1]>0);
  // «تابع الضربات بالمدينة»: the strikes on a city of the match (an ally's town too), shifted onto the game's map
  const seen=gameRead(s,'watch',{match:'m',city:'b1'},s.now,me);
  assert.equal(seen.war,true); assert.equal(seen.mine,false);
  assert.ok(seen.ops.some(o=>o.status==='done'&&o.side==='watch'&&o.result&&o.x>=GAME_OFF&&o.to===town.plot));
  assert.equal(gameRead(s,'town',{match:'m',city:'a2',watch:true},s.now,me).plot,player(s,'a2').plot);
});

test('The game inside the town: arming from the game is paid by the cup budget; planes and ships fire through the game',()=>{
  const s=fixture(), me={admin:true,player:'a1'}, a=player(s,'a1'), plot=player(s,'b2').plot;
  const money=a.money, had=a.arsenal.drone||0;
  const r=gameFire(s,'buy',{match:'m',kind:'drone',n:2},s.now,me);
  assert.ok(r.charge && r.charge.amount>0);
  assert.equal(a.money,money-r.charge.amount);
  assert.equal(a.arsenal.drone,had+2);
  assert.throws(()=>gameFire(s,'buy',{match:'m',kind:'f15',n:1},s.now,me));          // planes are not bought
  assert.throws(()=>gameFire(s,'air',{match:'m',kind:'buy',plane:'f15'},s.now,me));  // nor through the airbase
  const at=(x,y)=>({x:x+GAME_OFF,y:y+GAME_OFF});
  const air=gameFire(s,'air',{match:'m',kind:'sortie',plane:'f15',to:plot,targets:[at(4,5),at(5,5),at(6,5)]},s.now,me);
  assert.ok(air.ops.length>0 && air.ops.every(o=>o.x>=GAME_OFF));
  const sea=gameFire(s,'navy',{match:'m',w:'kasir',to:plot,...at(4,4)},s.now,{admin:true,player:'a2'});
  assert.ok(sea.op);
  advance(s,s.now+30*MIN);
  assert.equal(match(s).stats.a1.air,1);
  assert.equal(match(s).stats.a2.navy,1);
  const seen=gameRead(s,'op',{match:'m',op:air.ops[0].id},s.now,me).op;  // the scene asks for its result
  assert.equal(seen.status,'done'); assert.ok(seen.result && seen.x>=GAME_OFF);
  assert.throws(()=>gameRead(s,'op',{match:'m',op:sea.op.id},s.now,{admin:true,player:'b1'}));
});

test('«أصلح الكل» starts every repair of the match at once; the armament adds what is bought',()=>{
  const s=fixture();
  const b=player(s,'b1'), start=b.money;
  assert.throws(()=>act(s,'repair','b1',{all:true}),/ما فيه أضرار/);
  attack(s,'a1','b1','missile2',[{x:0,y:0,count:2}]); attack(s,'a2','b1','missile2',[{x:3,y:0,count:2}]);
  advance(s,AT+MIN);
  const hurt=city(s,'b1').buildings.filter(x=>x.repairCost>0);
  assert.ok(hurt.length>=1);
  const bill=hurt.reduce((n,x)=>n+x.repairCost,0);
  assert.match(act(s,'repair','b1',{all:true}),/بدأ إصلاح/);
  assert.equal(b.money,start-bill);
  assert.ok(city(s,'b1').buildings.every(x=>!x.repairCost));
  const had=b.arsenal.missile2||0;
  act(s,'buy','b1',{weapon:'missile2',count:1});
  assert.equal(b.arsenal.missile2,had+1);
});
