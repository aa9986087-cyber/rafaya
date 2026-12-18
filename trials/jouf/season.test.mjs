import test from 'node:test';
import assert from 'node:assert/strict';
import { conflictAllowed, initSeason, planRound, seasonAction, seasonView, tickSeason } from './season.mjs';
import { combatAction } from './combat.mjs';
import { alliancesAction } from './alliances.mjs';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const NOW = Date.UTC(2026,11,18,12,0);
const host = {admin:true}, guest = {admin:false};
const current = s => s.rounds.at(-1);
const team = (s,id) => s.teams.find(t=>t.id===id);
const rows = s => s.matches.filter(m => m.round === current(s).id);
function state(count=17, scenario='registration') {
  const s = {};
  initSeason(s,NOW,{count,scenario});
  return s;
}
function act(s,action,body={},ctx=host) {
  return seasonAction(s,action,body,s.now,ctx);
}
function draw(s) {
  act(s,'draw',{round:current(s).id,count:current(s).picks.length});
}
function skip(s,ms) {
  s.now+=ms;
  return tickSeason(s,s.now);
}
const restore = s => JSON.parse(JSON.stringify(s));

test('Bye counts and draw sizes span every field from 2 to 35', () => {
  for (let count=2; count<=35; count++) {
    const roster = Array.from({length:count},(_,i)=>'t'+i);
    const p = planRound(roster);
    assert.deepEqual([...p.byes,...p.teams],roster);
    assert.equal(p.teams.length % 2,0);
    if (p.preliminary) {
      assert.equal(p.byes.length + p.teams.length/2, 2**Math.floor(Math.log2(count)));
    } else assert.equal(p.byes.length,0);
  }
  assert.throws(()=>planRound([]));
  assert.throws(()=>planRound(['one','one']));
});

test('17 teams lock two members each, protect everyone and play only seeds 16 and 17', () => {
  const s = state();
  s.players[0].activeWar = true;
  assert.throws(()=>act(s,'registerClose'));
  assert.ok(s.teams.every(t=>!t.locked));
  s.players[0].activeWar = false;
  act(s,'registerClose');
  assert.equal(s.phase,'waiting');
  assert.deepEqual(current(s).byes,s.ranking.slice(0,15));
  assert.deepEqual(current(s).teams,s.ranking.slice(-2));
  assert.ok(s.teams.every(t=>t.locked && t.frozen.length===2));
  assert.throws(()=>alliancesAction(s,'teamLeave',{},s.now,{player:s.teams[0].members[0]}));
  assert.throws(()=>act(s,'settings',{seeded:false}));
  act(s,'startDraw');
  draw(s);
  draw(s);
  const m=rows(s)[0];
  assert.deepEqual([m.a,m.b],s.ranking.slice(-2));
  assert.equal(m.duration,2*HOUR);
  const [a,mate]=team(s,m.a).frozen, [b]=team(s,m.b).frozen, idle=s.players[0].id, outsider=s.players.at(-1).id;
  assert.equal(conflictAllowed(s,a,b,s.now),false);
  act(s,'startMatch',{match:m.id});
  assert.equal(conflictAllowed(s,a,b,s.now),true);
  for (const other of [mate,idle,outsider]) {
    assert.equal(conflictAllowed(s,a,other,s.now),false);
    assert.equal(conflictAllowed(s,other,a,s.now),false);
  }
  for (const id of [a,mate]) {
    combatAction(s,'surrender',{match:m.id,from:id},s.now,{player:id});
    tickSeason(s,s.now);
  }
  assert.equal(m.winner,m.b);
  assert.equal(team(s,m.a).locked,false);
  assert.equal(team(s,m.b).locked,true);
  assert.equal(team(s,m.a).protectedUntil,m.endedAt+6*HOUR);
  assert.equal(conflictAllowed(s,a,outsider,m.endedAt+6*HOUR-1),false);
  assert.equal(conflictAllowed(s,a,outsider,m.endedAt+6*HOUR),true);
  assert.equal(conflictAllowed(s,b,outsider,m.endedAt+6*HOUR),false);
  assert.equal(current(s).teams.length,16);
  assert.ok(current(s).teams.includes(m.b));
  assert.equal(current(s).earliestStart,m.endedAt+DAY);
  act(s,'autoDraw');
  for (const pair of rows(s)) {
    assert.ok(current(s).teams.slice(0,8).includes(pair.a));
    assert.ok(current(s).teams.slice(8).includes(pair.b));
    assert.ok(pair.startAt>=m.endedAt+DAY);
  }
  const next=rows(s).at(-1);
  assert.throws(()=>act(s,'scheduleMatch',{match:next.id,startAt:m.endedAt+DAY-1}));
  act(s,'startMatch',{match:next.id});
  assert.equal(next.status,'live');
  assert.equal(s.now,m.endedAt+DAY);
});

test('A paused draw survives a JSON restart. Stale draw clicks cannot consume two slots', () => {
  let s=state(17,'draw');
  const req={round:current(s).id,count:0};
  assert.throws(()=>act(s,'draw',req,guest));
  act(s,'draw',req);
  const original=current(s).picks[0];
  assert.throws(()=>act(s,'draw',req));
  act(s,'pauseDraw');
  s=restore(s);
  assert.throws(()=>draw(s));
  skip(s,HOUR);
  assert.deepEqual(seasonView(s,s.now,guest).rounds.at(-1).picks,[original]);
  act(s,'resumeDraw');
  while (s.phase==='draw') draw(s);
  assert.equal(new Set(current(s).picks.map(p=>p.team)).size,16);
  assert.throws(()=>draw(s));
  assert.equal(rows(s).length,8);
  act(s,'finishRound');
  assert.equal(current(s).seeded,false);
  assert.equal(current(s).picks.length,0);
  assert.throws(()=>act(s,'draw',req));
});

test('Automatic phases, Saudi clock events and reminders survive jumps without repeating', () => {
  const s=state(4);
  act(s,'settings',{registrationAt:s.now+HOUR,deadline:s.now+2*HOUR});
  assert.equal(s.phase,'alliances');
  skip(s,HOUR);
  assert.equal(s.phase,'registration');
  skip(s,HOUR);
  assert.equal(s.phase,'waiting');
  act(s,'scheduleDraw',{openAt:s.now+5*MIN,drawAt:s.now+15*MIN});
  skip(s,5*MIN);
  skip(s,10*MIN);
  assert.equal(s.phase,'draw');
  act(s,'autoDraw');
  for (const delta of [0,45,10,5]) {
    skip(s,delta*MIN);
    const n=s.notifications.length;
    for(let i=0;i<10;i++) skip(s,0);
    assert.equal(s.notifications.length,n);
  }
  assert.ok(rows(s).every(m=>m.status==='live'));
  assert.equal(new Set(s.notifications.map(n=>n.id)).size,s.notifications.length);
  assert.ok(s.notifications.some(n=>n.text.includes('ساعة')));
  assert.ok(s.notifications.some(n=>n.text.includes('15 دقيقة')));
  assert.ok(s.notifications.some(n=>n.text.includes('5 دقائق')));
});

test('The two live fixtures, a technical pause and an auto resume retain time across restarts', () => {
  let s=state(17,'live');
  const live=rows(s).filter(m=>m.status==='live');
  assert.equal(live.length,2);
  assert.deepEqual(live.map(m=>(s.now-m.startAt)/MIN),[35,22]);
  assert.ok(live.every(m=>m.endAt-s.now>HOUR));
  assert.throws(()=>act(s,'startMatch',{match:rows(s)[2].id}));
  const match=live[0].id, end=live[0].endAt;
  act(s,'pauseMatch',{match});
  act(s,'scheduleMatch',{match,startAt:s.now+20*MIN});
  s=restore(s);
  const m=s.matches.find(m=>m.id===match);
  skip(s,20*MIN-1);
  assert.equal(m.status,'paused');
  skip(s,1);
  assert.equal(m.status,'live');
  assert.equal(m.endAt,end+20*MIN);
  assert.equal(m.pausedMs,20*MIN);
  const publicView=seasonView(s,s.now,guest);
  assert.ok(publicView.matches.every(row=>!row._war && !row.presence));
  assert.ok(publicView.matches.filter(row=>row.status==='live').every(row=>!row.stats));
  assert.ok(!JSON.stringify(publicView).includes('"spent"'));
  assert.ok(!JSON.stringify(publicView).includes('"arsenal"'));
});

test('Server downtime across a crowded schedule cannot exceed two simultaneous matches', () => {
  let s=state(16,'draw');
  act(s,'autoDraw');
  for (const m of s.matches) act(s,'scheduleMatch',{match:m.id,startAt:s.now+MIN});
  s=restore(s);
  skip(s,2*DAY);
  assert.equal(s.phase,'draw');
  for (const m of s.matches) {
    assert.equal(m.status,'finished');
    const simultaneous=s.matches.filter(a=>a.startAt<=m.startAt && a.endedAt>m.startAt);
    assert.ok(simultaneous.length<=2);
  }
});

test('Run each requested size through the full knockout, rest, restoration and a single archive', () => {
  for (const count of [9,13,17,21,25,30,35]) {
    let s=state(count);
    act(s,'settings',{normal:1});
    act(s,'registerClose');
    act(s,'toFinal');
    const m=rows(s)[0];
    assert.equal(m.duration,3*HOUR);
    act(s,'introMatch',{match:m.id});
    assert.equal(m.startAt,s.now+MIN);
    skip(s,MIN);
    assert.equal(m.status,'live');
    act(s,'finishMatch',{match:m.id});
    assert.equal(s.phase,'ceremony');
    assert.equal(s.matches.length,count-1);
    assert.ok(s.matches.every(m=>m.credited && m.restoredAt===m.endedAt));
    assert.ok(s.teams.every(t=>!t.locked));
    assert.equal(team(s,s.champion).protectedUntil,m.endedAt+6*HOUR);
    for(let i=1;i<s.rounds.length;i++) {
      const before=s.rounds[i-1], r=s.rounds[i];
      const started=Math.min(...s.matches.filter(m=>m.round===r.id).map(m=>m.startAt));
      assert.ok(started>=before.endedAt+DAY);
      assert.deepEqual(r.picks.map(p=>p.team).sort(),[...r.teams].sort());
    }
    const wins=team(s,s.champion).wins;
    s=restore(s);
    skip(s,DAY);
    assert.equal(s.history.length,1);
    assert.equal(team(s,s.champion).wins,wins);
    assert.equal(team(s,s.champion).trophies,1);
    assert.equal(s.history[0].champion,s.champion);
    assert.equal(s.history[0].runnerUp,s.runnerUp);
  }
});

test('Strict eligibility removes stale ranks; scheduling rejects bad inputs and guest mutations', () => {
  const s=state();
  assert.throws(()=>act(s,'settings',{normal:0}));
  assert.throws(()=>act(s,'settings',{final:360.5}));
  assert.throws(()=>act(s,'settings',{registrationAt:s.now+HOUR,deadline:s.now+1}));
  assert.throws(()=>act(s,'settings',{minEra:3}));
  act(s,'settings',{minEra:5});
  const registered=s.teams.filter(t=>t.registered);
  assert.ok(registered.length>=2 && registered.length<s.teams.length);
  assert.ok(registered.every(t=>t.members.every(id=>s.players.find(p=>p.id===id).era===5)));
  assert.deepEqual(registered.map(t=>t.rank).sort((a,b)=>a-b),registered.map((_,i)=>i+1));
  assert.ok(s.teams.filter(t=>!t.registered).every(t=>t.rank===0));
  for (const action of ['registerClose','allianceClose','announce','settings','startDraw','autoDraw','toFinal','finishRound']) {
    assert.throws(()=>act(s,action,{},guest),/للمطور/);
  }
  act(s,'registerClose');
  assert.throws(()=>act(s,'scheduleDraw',{openAt:s.now+HOUR,drawAt:s.now+1}));
  assert.throws(()=>act(s,'scheduleDraw',{openAt:s.now,drawAt:s.now-1}));
  assert.throws(()=>act(s,'scheduleDraw',{drawAt:Infinity}));
  act(s,'autoDraw');
  const match=rows(s)[0].id;
  for (const action of ['scheduleMatch','startMatch','pauseMatch','resumeMatch','finishMatch']) {
    assert.throws(()=>act(s,action,{match},guest),/للمطور/);
  }
});

test('Ineligible teams at the deadline keep registration open and never partially lock', () => {
  const s=state(4);
  act(s,'settings',{deadline:s.now+HOUR});
  s.players.at(7).incoming = true;
  skip(s,2*HOUR);
  assert.equal(s.phase,'registration');
  assert.equal(s.settings.deadline,null);
  assert.ok(s.teams.every(t=>!t.locked));
  assert.deepEqual(s.protections,{});
  assert.ok(s.notifications[0].text.includes('تعذّر'));
  const n=s.notifications.length;
  skip(s,HOUR);
  assert.equal(s.notifications.length,n);
  s.players.at(7).incoming=false;
  act(s,'registerClose');
  assert.equal(s.phase,'waiting');
});

test('Overtime, deferred resumption, no speculative draws or archive while both teams are absent', () => {
  let s=state(2,'draw');
  act(s,'autoDraw');
  const match=s.matches[0].id;
  act(s,'startMatch',{match});
  combatAction(s,'auto',{match,auto:false},s.now,host);
  const members=s.matches[0]._war.cities.map(c=>c.id);
  for(const from of members) combatAction(s,'presence',{match,from,online:false},s.now,host);
  skip(s,10*MIN);
  assert.equal(s.matches[0].status,'paused');
  assert.equal(s.matches[0].winner,null);
  assert.throws(()=>act(s,'finishMatch',{match}));
  skip(s,HOUR);
  act(s,'resumeMatch',{match});
  for (const from of members) combatAction(s,'presence',{match,from,online:true},s.now,host);
  const end=s.matches[0].endAt;
  skip(s,end-s.now);
  assert.equal(s.matches[0].status,'live');
  assert.equal(s.matches[0].overtime,true);
  assert.equal(s.matches[0].endAt,end+15*MIN);
  s=restore(s);
  skip(s,15*MIN);
  assert.equal(s.phase,'ceremony');
  assert.equal(s.history.length,1);
  assert.equal(s.matches[0].endedAt,s.now);
});
