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
