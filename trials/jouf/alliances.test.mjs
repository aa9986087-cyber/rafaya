import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alliancesAction, alliancesView, lockAlliances, seedAlliances, renewAlliances,
  ratePlayer, strength, WEIGHTS
} from './alliances.mjs';
import { ERAS } from '../../js/data.js';
import { JOUF } from '../../js/jouf.js';
import { capacity, milProfile, OPEN_STOCK, WEAPONS } from '../../js/war.js';

const NOW = Date.UTC(2026, 11, 18);
const DAY = 86_400_000;
const club = {name:'فرسان الوادي',description:'نحمي الوادي معًا',color:'#2f7d5a',crest:3,
  flag:{pat:'halves',em:'horse',c1:'#0f6b3a',c2:'#ffffff'}};
const action = (s,player,a,body={},admin=false) => alliancesAction(s,a,body,s.now,{player,admin});
const view = (s,player,admin=false) => alliancesView(s,s.now,{player,admin});
function start(n=2) {
  const s = {now:NOW,phase:'registration',settings:{alliancesOpen:true,minEra:4}};
  seedAlliances(s,n);
  s.paid = {p5:{at:NOW}}; // the founder in these tests has paid (the rule itself: its own test)
  return s;
}
function register(s) {
  action(s,'p5','teamCreate',club);
  action(s,'p5','teamInvite',{player:'p6'});
  action(s,'p6','teamJoin',{team:'t3'});
  action(s,'p5','teamRegister');
}

test('fixtures use real building limits and maintain original game settings',()=>{
  for (const n of [2,9,13,16,17,21,25,30,32,35]) {
    const s=start(n);
    assert.equal(s.teams.length,n);
    assert.equal(new Set(s.teams.flatMap(t=>t.members)).size, 2*n);
    assert.equal(new Set(s.players.map(p=>p.plot)).size, s.players.length);
    for (const p of s.players) {
      assert.ok(p.era>=4 && p.pop>=ERAS[p.era].pop);
      assert.ok(p.rating>=0 && p.rating<=100);
      const caps=capacity(milProfile(p.buildings));
      assert.ok(p.arsenal.intc <= caps.intc);
      for (const kind of ['drone','missile']) {
        const total = Object.entries(p.arsenal).reduce((a,[id,k])=>a+(WEAPONS[id]?.kind===kind?k:0),0);
        assert.ok(total<=OPEN_STOCK);
      }
    }
    const ids=lockAlliances(s);
    const order=ids.map(id=>s.teams.find(t=>t.id===id).rating);
    assert.deepEqual(order,order.slice().sort((a,b)=>b-a));
    assert.deepEqual(ids.slice(0,Math.min(4,n)),['t1','t2','t3','t4'].slice(0,n));
  }
  assert.equal(JOUF.allyOff,true);
});

test('only the two participants can fill a seat, register or respond',()=>{
  const s=start();
  assert.throws(()=>action(s,null,'teamCreate',club,true));
  assert.throws(()=>action(s,'p1','teamCreate',club));
  action(s,'p5','teamCreate',club);
  const t=s.teams[2];
  assert.equal(t.name,club.name);
  assert.deepEqual(t.flag,club.flag);
  assert.throws(()=>action(s,'p5','teamRegister'));
  assert.throws(()=>action(s,'p6','teamJoin',{team:t.id}));
  assert.throws(()=>action(s,'p5','teamInvite',{player:'p1'}));
  action(s,'p5','teamInvite',{player:'p6'});
  assert.deepEqual(view(s,'p6').myOffers,['t3']);
  assert.deepEqual(view(s,'p7').myOffers,[]);
  action(s,'p6','teamDecline',{team:t.id});
  assert.deepEqual(view(s,'p5').allianceInvites,[]);
  action(s,'p7','teamRequest',{team:t.id});
  assert.deepEqual(view(s,'p5').allianceRequests,['p7']);
  assert.deepEqual(view(s,'p6').allianceRequests,[]);
  action(s,'p5','teamReject',{player:'p7'});
  assert.throws(()=>action(s,'p5','teamAccept',{player:'p7'}));
  action(s,'p6','teamRequest',{team:t.id});
  action(s,'p5','teamAccept',{player:'p6'});
  assert.throws(()=>action(s,'p6','teamRegister'));
  action(s,'p5','teamRegister');
  assert.equal(t.registered,true);
  action(s,'p6','teamLeave');
  assert.equal(t.registered,false);
  assert.deepEqual(t.members,['p5']);
});

test('game text rules apply to names, descriptions and private chat',()=>{
  const s=start();
  for (const body of [
    {...club,name:'الفرحان'}, {...club,name:'غَـبِيّ'}, {...club,name:'<b>'},
    {...club,name:'صقور   الجوف'}, {...club,description:'كَلْب'}, {...club,color:'url(bad)'},
    {...club,flag:{...club.flag,c1:'#ffffff'}}
  ]) assert.throws(()=>action(s,'p5','teamCreate',body));
  assert.throws(()=>action(s,'p1','teamChat',{text:'غَـبِـيّ'}));
  assert.throws(()=>action(s,'p1','teamChat',{text:'a'.repeat(201)}));
  assert.throws(()=>action(s,'p5','teamChat',{text:'جرب'}));
  assert.equal(s.teams.length,2);
});

test('private chat, pings and military data stay private, even for a replacement',()=>{
  const s=start();
  const line={text:'نحتاج دعمك',target:'p3',x:5,y:7};
  action(s,'p2','teamChat',line);
  assert.throws(()=>action(s,'p2','teamChat',line));
  assert.throws(()=>action(s,'p2','teamChat',{...line,x:100}));
  assert.deepEqual(view(s,'p1').allianceChat,[{at:NOW,by:'p2',...line}]);
  assert.deepEqual(view(s,'p3',true).allianceChat,[]);
  const audience=view(s,null);
  for (const forbidden of ['نحتاج','money','income','dinar','scores','arsenal','buildings','navy','planes','samples']) {
    assert.ok(!JSON.stringify(audience).includes(forbidden),forbidden);
  }
  assert.deepEqual(view(s,null,true).players[0].scores,s.players[0].scores);
  action(s,'p1','teamKick');
  action(s,'p1','teamInvite',{player:'p5'});
  action(s,'p5','teamJoin',{team:'t1'});
  assert.deepEqual(view(s,'p5').allianceChat,[]);
});

test('at close, a duplicate, a missing member or a pre-existing war blocks the whole lock',()=>{
  for(const problem of ['duplicate','missing','war','era']) {
    const s=start();
    if(problem==='duplicate') s.teams[1].members[1]='p1';
    if(problem==='missing') s.teams[1].members.pop();
    if(problem==='war') s.players[2].activeWar=true;
    if(problem==='era') s.players[3].era=3;
    assert.throws(()=>lockAlliances(s));
    assert.ok(s.teams.every(t=>!t.locked && !t.frozen));
  }
});

test('locks survive restart, a released seat never changes the season roster or awards',()=>{
  let s=start();
  register(s);
  lockAlliances(s);
  s.phase='draw';
  s=JSON.parse(JSON.stringify(s));
  assert.throws(()=>action(s,'p5','teamKick'));
  assert.throws(()=>action(s,'p5','teamEdit',club));
  assert.throws(()=>action(s,'p6','teamLeave'));
  assert.throws(()=>action(s,'p5','teamWithdraw'));
  assert.throws(()=>lockAlliances(s));
  const t=s.teams.at(-1);
  t.locked=false;
  action(s,'p6','teamLeave');
  action(s,'p5','teamInvite',{player:'p7'});
  action(s,'p7','teamJoin',{team:'t3'});
  assert.deepEqual(t.frozen,['p5','p6']);
  assert.deepEqual(t.members,['p5','p7']);
  assert.throws(()=>action(s,'p5','teamRegister'));
  t.trophies=1;
  s.players[5].trophies=1;
  s.phase='registration';
  renewAlliances(s);
  assert.equal(t.frozen,undefined);
  assert.equal(t.trophies,1);
  assert.equal(s.players[5].trophies,1);
  assert.equal(s.players[6].trophies,0);
  assert.ok(s.teams.every(t=>!t.registered && !t.locked));
  action(s,'p5','teamRegister');
});

test('seven-day peak protects ranking against temporary liquidation and then expires',()=>{
  const s=start();
  const p=s.players[0];
  const previous=p.rating;
  p.money=0;
  p.arsenal={};
  p.planes={};
  p.buildings=[];
  const scores=strength(p);
  assert.equal(scores.stock,0);
  assert.equal(scores.defense,0);
  assert.ok(scores.attack<p.scores.attack);
  assert.equal(ratePlayer(p,NOW+7*DAY-1), previous);
  assert.ok(ratePlayer(p,NOW+7*DAY)<previous);
});

test('developer controls require authorization; no post-lock reseeding',()=>{
  const s=start(3);
  const body={team:'t2',registered:false};
  assert.throws(()=>action(s,'p1','teamEligibility',body));
  action(s,null,'teamEligibility',body,true);
  assert.throws(()=>action(s,'p3','teamRegister'));
  action(s,null,'teamEligibility',{...body,registered:true},true);
  const weights={...WEIGHTS,attack:50,defense:5,stock:0};
  assert.throws(()=>action(s,'p1','teamWeights',{weights}));
  assert.throws(()=>action(s,null,'teamWeights',{weights:{...weights,stock:1}},true));
  action(s,null,'teamWeights',{weights},true);
  assert.deepEqual(s.weights,weights);
  lockAlliances(s);
  s.phase='waiting';
  assert.throws(()=>action(s,null,'teamWeights',{weights:WEIGHTS},true));
  assert.throws(()=>action(s,null,'teamEligibility',body,true));
  assert.deepEqual(s.weights,weights);
});

test('only a paid player founds an alliance; the invited one joins free; an uploaded crest waits for the developer',()=>{
  const s=start(); delete s.paid;
  assert.throws(()=>action(s,'p5','teamCreate',club),/التلقرام/);
  assert.throws(()=>action(s,'p5','teamPaid',{player:'p5',paid:true}));          // never the player himself
  action(s,null,'teamPaid',{player:'p5',paid:true},true);
  assert.equal(view(s,'p5').allyPaid,true); assert.equal(view(s,'p6').allyPaid,false);
  assert.equal(view(s,'p5').payBot,'https://t.me/GamesVamosbot');
  const img='data:image/webp;base64,'+'A'.repeat(400);
  assert.throws(()=>action(s,'p5','teamCreate',{...club,upload:'javascript:alert(1)'}));
  assert.throws(()=>action(s,'p5','teamCreate',{...club,upload:'data:image/webp;base64,'+'A'.repeat(20000)}));
  action(s,'p5','teamCreate',{...club,upload:img});
  const t=s.teams.find(t=>t.name===club.name);
  assert.equal(view(s,'p5').teams.find(x=>x.id===t.id).img,img);                  // his own: waiting, shown to him
  assert.equal(view(s,'p5').teams.find(x=>x.id===t.id).imgState,'pending');
  assert.equal(view(s,'p1').teams.find(x=>x.id===t.id).img,undefined);            // nobody else until approved
  assert.equal(view(s,null,true).crestQueue.length,1);
  assert.throws(()=>action(s,null,'teamPaid',{player:'p5',paid:false},true));      // he founded: the payment stays
  action(s,'p5','teamInvite',{player:'p6'});
  action(s,'p6','teamJoin',{team:t.id});                                          // free
  assert.equal(t.members.length,2);
  action(s,null,'crestReview',{team:t.id,ok:true},true);
  assert.equal(view(s,'p1').teams.find(x=>x.id===t.id).img,img);
  assert.equal(view(s,null,true).crestQueue.length,0);
  action(s,'p5','teamEdit',{...club,upload:img});
  action(s,null,'crestReview',{team:t.id,ok:false},true);
  assert.equal(view(s,'p1').teams.find(x=>x.id===t.id).img,undefined);            // refused: back to the ready crest
  assert.equal(view(s,'p5').teams.find(x=>x.id===t.id).imgState,'no');
});
