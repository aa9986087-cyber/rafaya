import test from 'node:test';
import assert from 'node:assert/strict';
import {createCore} from './core.mjs';

test('the developer in the real game starts as a newcomer: his name and town, no alliance, not paid',()=>{
  const core=createCore({initial:{scenario:'live',newcomer:{name:'المطور',city:'الايطريه'}}});
  core.open(true,'viewer','tok');
  const [status,reply]=core.handle({method:'GET',path:'/api/state',query:new URLSearchParams(),token:'tok',type:'',text:''});
  assert.equal(status,200);
  const s=reply.state, me=s.players.find(p=>p.id===s.me);
  assert.equal(me.city,'الايطريه'); assert.equal(me.name,'المطور');
  assert.ok(!s.teams.some(t=>t.members.includes(me.id)));
  assert.equal(s.allyPaid,false);
  assert.equal(s.payBot,'https://t.me/GamesVamosbot');
});

test('the real season: real towns only, each player is himself, the panel confirms the payment',()=>{
  const core=createCore({initial:{real:true,name:'الموسم الأول'}});
  const town=(id,name,city)=>({id,name,city,plot:+id.slice(1),era:4,pop:60000,money:1e6,income:0,
    buildings:[{x:0,y:0,id:'missilepad',lvl:1}],arsenal:{intc:5},planes:{},navy:{},fortUp:0,victories:0,defeats:0});
  core.upsertPlayer(town('u714','المطور','الايطريه'));
  core.upsertPlayer(town('u90','خالد','خوعا'));
  const get=(who)=>core.handleAs(who,{method:'GET',path:'/api/state',query:new URLSearchParams(),type:'',text:''})[1].state;
  const act=(who,action,body)=>{const s=get(who);return core.handleAs(who,{method:'POST',path:'/api/action',query:new URLSearchParams(),type:'application/json',
    text:JSON.stringify({action,body,epoch:s.epoch,requestId:crypto.randomUUID()})})};
  const dev={player:'u714',play:true}, other={player:'u90',play:true}, panel={admin:true,room:true};
  let s=get(dev);
  assert.equal(s.players.length,2); assert.equal(s.teams.length,0); assert.equal(s.me,'u714'); assert.equal(s.admin,false);
  assert.equal(act(dev,'teamPaid',{player:'u714',paid:true})[0],403); // a player can't confirm his own payment
  assert.equal(act(dev,'teamCreate',{name:'عقبان النفود',color:'#2f7d5a',crest:3,flag:{pat:'halves',em:'horse',c1:'#0f6b3a',c2:'#ffffff'}})[0],400); // not paid yet
  assert.equal(act(panel,'teamPaid',{player:'u714',paid:true})[0],200);
  const made=act(dev,'teamCreate',{name:'عقبان النفود',color:'#2f7d5a',crest:3,flag:{pat:'halves',em:'horse',c1:'#0f6b3a',c2:'#ffffff'}});
  assert.equal(made[0],200,JSON.stringify(made[1]));
  const t=get(dev).teams[0];
  assert.equal(act(dev,'teamInvite',{player:'u90'})[0],200);
  s=get(other); assert.equal(s.me,'u90');
  const r=act(other,'teamJoin',{team:t.id});
  assert.equal(r[0],200,JSON.stringify(r[1]));
  assert.deepEqual(get(dev).teams[0].members,['u714','u90']);
});

test('the real season: a paid founder takes part at once alone; the draw waits for the developer and he draws',()=>{
  const core=createCore({initial:{real:true,name:'الموسم الأول'}});
  const town=(id,name,city,era=2)=>({id,name,city,plot:+id.slice(1),era,pop:9000,money:1e5,income:0,
    buildings:[],arsenal:{},planes:{},navy:{},fortUp:0,victories:0,defeats:0});
  const ids=['u1','u2','u3'];
  ids.forEach((id,i)=>core.upsertPlayer(town(id,'لاعب'+(i+1),'ديرة'+'ابت'[i])));
  const get=who=>core.handleAs(who,{method:'GET',path:'/api/state',query:new URLSearchParams(),type:'',text:''})[1].state;
  const act=(who,action,body={})=>{const s=get(who);return core.handleAs(who,{method:'POST',path:'/api/action',query:new URLSearchParams(),type:'application/json',
    text:JSON.stringify({action,body,epoch:s.epoch,requestId:crypto.randomUUID()})})};
  const panel={admin:true,room:true}, names=['صقور الجوف','نمور الشمال','ذئاب البادية'];
  ids.forEach((id,i)=>{
    assert.equal(act(panel,'teamPaid',{player:id,paid:true})[0],200);
    const r=act({player:id,play:true},'teamCreate',{name:names[i],color:'#2f7d5a',crest:i,flag:{pat:'halves',em:'horse',c1:'#0f6b3a',c2:'#ffffff'}});
    assert.equal(r[0],200,JSON.stringify(r[1]));
  });
  let s=get(panel);
  assert.ok(s.teams.every(t=>t.registered && t.members.length===1)); // one member, a small town: in
  assert.ok(s.teams.every(t=>t.rating>0));
  assert.equal(act(panel,'registerClose')[0],200);
  s=get(panel);
  assert.equal(s.phase,'waiting'); assert.equal(s.rounds[0].preliminary,true); // 3 alliances: a preliminary
  assert.equal(s.rounds[0].teams.length,2); assert.equal(s.rounds[0].byes.length,1);
  assert.equal(s.rounds[0].drawAt,null);
  const viewer=get({player:'u2',play:true}); assert.equal(viewer.rounds[0].openAt,null); // closed to players
  assert.equal(act(panel,'showDraw')[0],200);
  assert.equal(act(panel,'startDraw')[0],200);
  s=get(panel); assert.equal(s.phase,'draw');
  assert.equal(act({player:'u1',play:true},'draw',{round:s.rounds[0].id,count:0})[0],403); // the developer's button only
  for(let n=0;n<2;n++)assert.equal(act(panel,'draw',{round:s.rounds[0].id,count:n})[0],200);
  s=get(panel);
  assert.equal(s.phase,'matches'); assert.equal(s.matches.length,1);
});

test('the real season console: made-up alliances, the developer back to a newcomer, a match set by day, hour and length',()=>{
  const core=createCore({initial:{real:true,name:'الموسم الأول',dev:'u714'}});
  const town=(id,name,city)=>({id,name,city,plot:+id.slice(1),era:3,pop:20000,money:1e5,income:0,
    buildings:[],arsenal:{},planes:{},navy:{},fortUp:0,victories:0,defeats:0});
  core.upsertPlayer(town('u714','المطور','الايطريه'));
  const get=who=>core.handleAs(who,{method:'GET',path:'/api/state',query:new URLSearchParams(),type:'',text:''})[1].state;
  const act=(who,action,body={})=>{const s=get(who);return core.handleAs(who,{method:'POST',path:'/api/action',query:new URLSearchParams(),type:'application/json',
    text:JSON.stringify({action,body,epoch:s.epoch,requestId:crypto.randomUUID()})})};
  const panel={admin:true,room:true}, dev={player:'u714',play:true};
  assert.equal(get(panel).devId,'u714');
  assert.equal(act(panel,'teamPaid',{player:'u714',paid:true})[0],200);
  assert.equal(act(dev,'teamCreate',{name:'عقبان النفود',color:'#2f7d5a',crest:3,flag:{pat:'halves',em:'horse',c1:'#0f6b3a',c2:'#ffffff'}})[0],200);
  // back to a newcomer: no alliance, not paid
  assert.equal(act(panel,'devFresh')[0],200);
  let s=get(dev); assert.equal(s.teams.length,0); assert.equal(s.allyPaid,false);
  assert.equal(act(panel,'teamPaid',{player:'u714',paid:true})[0],200);
  assert.equal(act(dev,'teamCreate',{name:'عقبان النفود',color:'#2f7d5a',crest:3,flag:{pat:'halves',em:'horse',c1:'#0f6b3a',c2:'#ffffff'}})[0],200);
  // made-up alliances
  assert.equal(act(dev,'fakeTeams',{count:3})[0],403);
  assert.equal(act(panel,'fakeTeams',{count:3})[0],200);
  s=get(panel);
  assert.equal(s.teams.length,4); assert.equal(s.teams.filter(t=>t.fake).length,3);
  assert.ok(s.teams.every(t=>t.registered&&t.rank>0));
  assert.equal(act(panel,'clearFake')[0],200); assert.equal(get(panel).teams.length,1);
  assert.equal(act(panel,'fakeTeams',{count:3})[0],200);
  assert.equal(act(panel,'registerClose')[0],200);
  assert.equal(act(panel,'devFresh')[0],400); // in the draw now
  assert.equal(act(panel,'startDraw')[0],200);
  s=get(panel);
  for(let n=0;n<4;n++)assert.equal(act(panel,'draw',{round:s.rounds[0].id,count:n})[0],200);
  s=get(panel);
  assert.equal(s.phase,'matches'); assert.equal(s.matches.length,2);
  assert.ok(s.matches.every(m=>m.startAt===null&&m.status==='scheduled')); // waits for the developer's time
  const at=Date.now()+26*3600_000, m=s.matches[0];
  assert.equal(act(panel,'scheduleMatch',{match:m.id,startAt:at,duration:90})[0],200);
  s=get(panel);
  const set=s.matches.find(x=>x.id===m.id);
  assert.equal(set.startAt,at); assert.equal(set.duration,90*60_000); assert.equal(set.endAt,at+90*60_000);
  assert.match(s.notifications[0].text,/📅 موعد .* · (بكرة|بعد بكرة|اليوم) .* · مدتها ساعة و30 دقيقة/);
  // both start now: no cap on matches at once
  for(const x of s.matches)assert.equal(act(panel,'startMatch',{match:x.id,duration:60})[0],200);
  s=get(panel); assert.ok(s.matches.every(x=>x.status==='live'));
});

test('«عملة التحالف»: an alliance has two upgrades of five levels, and a live match carries them to each strike',()=>{
  const core=createCore({initial:{real:true,name:'الموسم الأول'}});
  const town=(id,i)=>({id,name:'لاعب'+i,city:'ديرة'+i,plot:+id.slice(1),era:2,pop:9000,money:1e5,income:0,buildings:[],arsenal:{},planes:{},navy:{},fortUp:0,victories:0,defeats:0});
  ['u1','u2'].forEach((id,i)=>core.upsertPlayer(town(id,i)));
  const get=who=>core.handleAs(who,{method:'GET',path:'/api/state',query:new URLSearchParams(),type:'',text:''})[1].state;
  const act=(who,action,body={})=>{const s=get(who);return core.handleAs(who,{method:'POST',path:'/api/action',query:new URLSearchParams(),type:'application/json',
    text:JSON.stringify({action,body,epoch:s.epoch,requestId:crypto.randomUUID()})})};
  const panel={admin:true,room:true};
  assert.equal(core.teamUp(1),null); assert.equal(core.raiseUp(1,'atk'),null); // no alliance yet
  ['u1','u2'].forEach((id,i)=>{act(panel,'teamPaid',{player:id,paid:true});
    assert.equal(act({player:id,play:true},'teamCreate',{name:['صقور الجوف','نمور الشمال'][i],color:'#2f7d5a',crest:i,flag:{pat:'halves',em:'horse',c1:'#0f6b3a',c2:'#ffffff'}})[0],200);});
  assert.deepEqual([core.teamUp(1).atk,core.teamUp(1).def],[0,0]);
  for(let n=0;n<5;n++)assert.equal(core.raiseUp(1,'atk').atk,n+1);
  assert.equal(core.raiseUp(1,'atk'),null); // five levels at most
  assert.equal(core.raiseUp(1,'boom'),null);
  core.raiseUp(2,'def'); core.raiseUp(2,'def');
  assert.equal(act(panel,'registerClose')[0],200); act(panel,'showDraw'); act(panel,'startDraw');
  let s=get(panel); for(let n=0;n<4&&get(panel).phase==='draw';n++)act(panel,'draw',{round:s.rounds[0].id,count:n});
  s=get(panel); assert.equal(s.matches.length,1);
  assert.equal(act(panel,'startMatch',{match:s.matches[0].id,duration:60})[0],200);
  const g=core.cupGate(1,2), h=core.cupGate(2,1);
  assert.ok(g.match); assert.equal(g.atk,10); assert.equal(g.def,4); // u1 strikes: its +10%, u2's defence 4%
  assert.equal(h.atk,0); assert.equal(h.def,0);
});
