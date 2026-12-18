import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installCup} from './public/city-war.js';
import {WarServer,memWarDb} from '../../js/warserver.js';
import {MOSQUES,worthOf,weaponPrice} from '../../js/war.js';

const plots=[80,81,82,83],me={plot:80};
function setup(){
  let now=Date.now();
  const world={},db=memWarDb(),server=new WarServer(db,{}, {now:()=>now,rand:()=>.9});
  const list=['milhq','dronebase','missilepad','generator','house','armory'].map((id,x)=>({x,y:1,id,lvl:1}));
  server.townInfo=plot=>({plot,town:'مدينة'+plot,owner:'اللاعب'+plot,era:5,created:0,updated:now,
    snap:{list,era:5,money:10000000,seq:0}});
  server.world.town=server.townInfo;
  server.news=server.note=server.stat=server.feedChanged=server.remindReady=()=>{};
  const cup=installCup({world,server,worthOf,mosques:MOSQUES,save(){}});
  const advance=ms=>{now+=ms;server.settle()};
  return {server,cup,world,advance,db};
}
test('in-city final opens only the four opposing fronts and bills the native arsenal',()=>{
  const {server,cup,world,advance,db}=setup();
  assert.throws(()=>cup.begin([80,81,82,80]));
  cup.begin(plots);
  assert.equal(db.list('rel').length,4);
  assert.equal(server.warsOf(80,server.now()),2);
  assert.equal(server.acct(80).arsenal.missile,0);
  const buy=server.handle('buy',{req:'purchase',kind:'missile',n:1},me);
  assert.equal(buy.charge?.amount,weaponPrice('missile',5),buy.error);
  let order=0;
  const attack=to=>server.handle('salvo',{op:'missile'+(++order),to,targets:[{x:3,y:1,load:{missile:1}}]},me);
  assert.ok(attack(81).error);
  assert.ok(attack(88).error);
  assert.equal(server.acct(80).arsenal.missile,1);
  const strike=attack(82);
  assert.ok(strike.ops,strike.error);
  advance(3600000);
  assert.ok(world.cup.loss[1]>0);
  advance(7200000);
  assert.equal(world.cup.winner,0);
  assert.equal(db.list('rel').length,0);
  assert.equal(server.damage(82).size,0);
  assert.equal(server.acct(80).arsenal.missile,0);
  assert.ok(attack(82).error);
});
test('draw adds one extra period then closes without normal spoils or erasing earlier damage',()=>{
  const {cup,world,advance,db,server}=setup();
  db.put('dmg','82:3:1',{x:3,y:1,bid:'generator',wd:40},{k1:'82'});
  cup.begin(plots);
  advance(3*3600000);
  assert.ok(cup.live().extra);
  advance(15*60000);
  assert.equal(cup.live(),null);
  assert.equal(world.cup.status,'finished');
  assert.equal(db.list('charge').length,0);
  assert.equal(server.damage(82).get('3:1').wd,40);
});
