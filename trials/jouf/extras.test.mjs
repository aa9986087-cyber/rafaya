import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrasAction as act, extrasView as view, archive, titleTag } from './extras.mjs';

const now = Date.UTC(2026,11,18);
const admin = { admin:true, viewer:'host', player:'p1', match:'m1' };
const fan = { admin:false, viewer:'guest-1', match:'m1' };
const fan2 = { admin:false, viewer:'guest-2', match:'m1' };
function fixture() {
  const players = Array.from({length:8}, (_,i) => ({
    id:'p'+(i+1), name:'لاعب '+(i+1), city:'مدينة '+(i+1), money:123456, dinar:2
  }));
  const teams = Array.from({length:4},(_,i) => {
    const members = players.slice(i*2,i*2+2).map(p => p.id);
    return { id:'t'+(i+1), name:'فريق '+(i+1), registered:true, members, frozen:[...members] };
  });
  const rounds = [
    {id:'r1',teams:teams.map(t=>t.id),byes:[],picks:teams.map(t=>({team:t.id,at:now}))},
    {id:'r2',teams:['t1','t3'],byes:[],picks:[{team:'t1',at:now},{team:'t3',at:now}]}
  ];
  const matches = [['t1','t2'],['t3','t4'],['t1','t3']].map(([a,b],i) => ({
    id:'m'+(i+1), a,b, round:i===2?'r2':'r1', startAt:now+5000, status:'scheduled', loss:[0,0]
  }));
  return {phase:'matches',name:'الموسم الأول',players,teams,rounds,matches,notifications:[]};
}
function close(s) {
  for (const m of s.matches) Object.assign(m, {status:'finished',winner:m.a,loss:[30,50],endedAt:now+30000,maxLead:[25,7]});
  Object.assign(s,{phase:'ceremony',champion:'t1',runnerUp:'t3'});
  archive(s,now+30000);
}

test('one editable forecast per identity, no doubles or late votes, points survive restore',()=>{
  const s = fixture();
  const predict = (ctx,team,at=now) => act(s,'predict',{match:'m1',player:'p1',team},at,ctx);
  assert.throws(()=>predict(fan,'t3'));
  predict(fan,'t2');
  predict(fan,'t1');
  predict(fan2,'t2');
  assert.deepEqual(view(s,now,fan).forecasts.m1,{open:true,a:1,b:1,mine:'t1'});
  assert.deepEqual(view(s,now,fan2).forecasts.m1,{open:true,a:1,b:1,mine:'t2'});
  assert.throws(()=>predict(fan,'t2',now+5000));
  for (const status of ['live','paused','finished']) {
    s.matches[0].status=status;
    assert.throws(()=>predict(fan,'t2'));
  }
  close(s);
  const after = view(JSON.parse(JSON.stringify(s)),now+50000,fan);
  assert.equal(after.myForecasts.points,10);
  assert.equal(after.predictors.length,2);
  assert.equal(after.predictors[0].name,after.myForecasts.name);
  assert.equal(after.awards.at(-1).winner,after.myForecasts.name);
  assert.equal(JSON.stringify(after).includes(fan.viewer),false);
});

test('separate match chats, spam limits, abuse escalation, deduplicated reports and moderator control',()=>{
  const s=fixture();
  const chat=(ctx,text,ms=0)=>act(s,'chat',{match:'m1',text},now+ms,ctx);
  chat(fan,'بالتوفيق للجميع');
  const line=view(s,now,fan).chatState.lines[0];
  assert.equal(line.mine,true);
  assert.equal(view(s,now,fan2).chatState.lines[0].mine,false);
  assert.equal(view(s,now,{...fan,match:'m2'}).chatState.lines.length,0);
  assert.throws(()=>chat(fan,'أحسنتم',5999));
  assert.throws(()=>chat(fan,'بالتوفيق للجميع',6000));
  const report={match:'m1',id:line.id};
  assert.throws(()=>act(s,'report',report,now,fan));
  for(let i=0;i<2;i++) act(s,'report',report,now,fan2);
  assert.equal(view(s,now,admin).moderation.reports.length,1);
  assert.equal(view(s,now,fan2).moderation,undefined);
  const mute={decision:'mute',id:line.id};
  assert.throws(()=>act(s,'moderate',mute,now,fan2));
  act(s,'moderate',mute,now,admin);
  assert.throws(()=>chat(fan,'أحسنتم',599999));
  chat(fan,'أحسنتم',600000);
  assert.equal(view(s,now,admin).moderation.reports.length,0);
  assert.match(chat(fan2,'كلب'),/مخالفة/);
  assert.match(chat(fan2,'كلب'),/كتم/);
  assert.throws(()=>chat(fan2,'بالتوفيق',599999));
  act(s,'moderate',{match:'m1',decision:'toggle'},now,admin);
  assert.throws(()=>chat(fan2,'بالتوفيق',600000));
  assert.equal(view(s,now,fan).chatState.lines.length,1);
});

test('published results omit live statistics, balances and military spending',()=>{
  const s = fixture();
  const m = s.matches[0];
  m.status='live';
  m.stats = {
    p1:{shots:8,missiles:5,hits:4,damage:25,incoming:10,intercepts:7,airDamage:5,spent:85432},
    p2:{shots:1,hits:1,damage:7,incoming:1,intercepts:1}
  };
  assert.equal(view(s,now,admin).stats.totals.matches,0);
  assert.equal(view(s,now,fan).stats.totals.shots,0);
  close(s);
  const projection=view(s,now,fan);
  assert.equal(projection.stats.totals.matches,3);
  assert.equal(projection.stats.teams[0].damage,32);
  assert.equal(projection.stats.players.find(p=>p.id==='p1').comeback,7);
  assert.equal(projection.awards.find(a=>a.icon==='shield').winner,'لاعب 1');
  assert.equal(projection.awards.find(a=>a.icon==='target').winner,'لاعب 1');
  assert.equal(projection.history[0].matches[0].comeback,7);
  assert.equal(view(s,now,admin).stats.totals.spent,85432);
  assert.doesNotMatch(JSON.stringify(projection),/85432|123456|"spent"/);
});

test('sealed historical roster survives changes, rewards paid atomically once to the original eight',()=>{
  const s = fixture();
  const rewards = structuredClone(view(s,now,admin).rewards);
  rewards[0].money=90000;
  assert.throws(()=>act(s,'configureRewards',{rewards},now,fan));
  assert.throws(()=>act(s,'configureRewards',{rewards:[{money:-1},{},{}]},now,admin));
  act(s,'configureRewards',{rewards},now,admin);
  assert.throws(()=>act(s,'payRewards',{rewards},now,admin));
  s.teams[0].members=['p2'];
  close(s);
  archive(s,now+90000);
  const after=view(s,now,admin);
  assert.equal(s.history.length,1);
  assert.equal(s.players[0].trophies,1);
  assert.equal(s.teams[0].trophies,1);
  const order={rewards,archiveId:after.rewardLedger.archiveId};
  assert.throws(()=>act(s,'payRewards',order,now,fan));
  assert.throws(()=>act(s,'payRewards',{...order,archiveId:'wrong'},now,admin));
  const edited=structuredClone(order);
  edited.rewards[1].money++;
  assert.throws(()=>act(s,'payRewards',edited,now,admin));
  act(s,'payRewards',order,now,admin);
  assert.equal(s.players[0].money,213456);
  assert.equal(s.players[0].dinar,5);
  assert.equal(s.players[4].money,173456);
  assert.equal(s.players[7].money,148456);
  const restored=JSON.parse(JSON.stringify(s));
  assert.throws(()=>act(restored,'payRewards',order,now,admin));
  assert.equal(view(restored,now,admin).rewardLedger.payouts.length,8);
  assert.equal(view(restored,now,fan).rewardLedger,undefined);
  restored.players[0].name='اسم جديد';
  assert.equal(restored.history[0].teams[0].members[0].name,'لاعب 1');
  assert.equal(restored.notifications.length,1);
});

test('appeals are private, reviewable once and never alter match outcomes',()=>{
  const s = fixture();
  const body = {match:'m1',appeal:true,text:'واجهت مشكلة في اتصال المدينة'};
  assert.throws(()=>act(s,'report',body,now,fan));
  s.matches[0].status='live';
  act(s,'report',body,now,fan);
  assert.throws(()=>act(s,'report',body,now,fan));
  assert.equal(view(s,now,fan).chatState.appeal,'waiting');
  assert.equal(view(s,now,fan2).chatState.appeal,null);
  assert.equal(JSON.stringify(view(s,now,fan2)).includes(body.text),false);
  const notice=view(s,now,admin).moderation.appeals[0];
  const review={id:notice.id,decision:'accept'};
  assert.throws(()=>act(s,'moderate',review,now,fan));
  act(s,'moderate',review,now,admin);
  assert.equal(view(s,now,fan).chatState.appeal,'accept');
  assert.throws(()=>act(s,'moderate',review,now,admin));
  assert.equal(s.matches[0].status,'live');
});

test('the real season: the developer sets the prizes, only real towns are paid, by the game server, once',()=>{
  const s = fixture();
  s.real = true;
  for (const p of s.players) if (p.id !== 'p2') p.id = 'u' + p.id.slice(1); // p2 is a made-up town
  for (const t of s.teams) { t.members = t.members.map(id => id === 'p2' ? id : 'u' + id.slice(1)); t.frozen = [...t.members]; }
  const rewards = structuredClone(view(s,now,admin).rewards);
  rewards[0] = {...rewards[0], money:500000, dinar:10, pearl:40};
  act(s,'configureRewards',{rewards},now,admin);
  close(s);
  const order = {rewards,archiveId:view(s,now,admin).rewardLedger.archiveId};
  act(s,'payRewards',order,now,admin);
  const paid = s.extras.payouts;
  assert.ok(paid.every(o => o.game && !o.sent && /^u\d+$/.test(o.id)));
  assert.ok(!paid.some(o => o.id === 'p2'));
  const champ = paid.filter(o => o.team === 't1');
  assert.deepEqual(champ.map(o => [o.plot, o.money, o.dinar, o.pearl]), [[1,500000,10,40]]);
  assert.equal(s.players[0].money, 123456); // nothing in the trial's own accounts: the town gets it in the game
  assert.throws(()=>act(s,'payRewards',order,now,admin));
  // the title by the name: the prize's words and the season's number («بطل الجوف S1»)
  assert.equal(champ[0].badge, 'بطل الجوف');
  assert.equal(titleTag(champ[0].badge, 0, 1), 'بطل الجوف S1');
  assert.equal(titleTag('الشارة الفضية', 1, 2), 'وصيف الجوف S2'); // an old default word becomes the new default
});
