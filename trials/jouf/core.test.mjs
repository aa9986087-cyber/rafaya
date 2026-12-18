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
