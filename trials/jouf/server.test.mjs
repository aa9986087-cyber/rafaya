import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {trial} from './server.mjs';

async function setup(t,scenario='live'){
  const dir=await mkdtemp(join(tmpdir(),'jouf-test-'));
  let server,url;
  async function restart(){
    if(server)await new Promise(resolve=>server.close(resolve));
    server=trial({dir,initial:{scenario},ownerKey:'local-test-only'}).listen(0,'127.0.0.1');
    await once(server,'listening');
    url='http://127.0.0.1:'+server.address().port;
  }
  await restart();
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    await rm(dir,{recursive:true,force:true});
  });
  async function client(admin=false){
    const html=await (await fetch(url+(admin?'/?key=local-test-only':'/watch'))).text();
    const headers={'x-jouf-session':html.match(/name="session" content="([^"]+)"/)[1],'content-type':'application/json'};
    const get=async(query='')=>(await fetch(url+'/api/state?delta=1&'+query,{headers})).json();
    const act=async(epoch,action,body={},requestId=crypto.randomUUID())=>(await fetch(url+'/api/action?match='+(body.match||''),{
      method:'POST',headers,body:JSON.stringify({epoch,action,body,requestId})
    })).json();
    return {get,act};
  }
  return {restart,client};
}

test('HTTP draw, deduplication, durable restart and spectator boundaries',async t=>{
  const {restart,client}=await setup(t,'draw');
  const a=await client(true),b=await client();
  const {state:s}=await a.get(),{state:visitor}=await b.get();
  assert.ok(!visitor.admin&&!visitor.me&&!visitor.audit);
  assert.ok((await b.act(s.epoch,'role',{player:'p1'})).error);
  const body={round:s.rounds.at(-1).id,count:0};
  const id=crypto.randomUUID(),call=()=>a.act(s.epoch,'draw',body,id);
  const [one,two]=await Promise.all([call(),call()]);
  assert.deepEqual(one.state.rounds.at(-1).picks,two.state.rounds.at(-1).picks);
  assert.ok((await a.act(s.epoch,'draw',body)).error);
  await restart();
  const c=await client(true);
  const pick=(await c.act(s.epoch,'draw',body,id)).state.rounds.at(-1).picks;
  assert.equal(pick.length,1);
  assert.deepEqual(one.state.rounds.at(-1).picks,pick);
  const reset=await c.act(s.epoch,'reset',{scenario:'registration'});
  assert.notEqual(reset.state.epoch,s.epoch);
  assert.ok((await c.act(s.epoch,'registerClose')).error);
});

test('Spectator snapshots use deltas, lost baselines recover, matches survive restart',async t=>{
  const {restart,client}=await setup(t);
  const a=await client(true),b=await client();
  const {state:s}=await b.get('match=m2');
  assert.equal(s.battle.delay,20000);
  assert.ok(s.battle.cities.every(c=>!c.arsenal&&!c.money));
  assert.ok((await b.act(s.epoch,'attack',{match:'m2'})).error);
  const paused=(await a.act(s.epoch,'pauseMatch',{match:'m2'})).state;
  const {delta}=await b.get('match=m2&v='+s.version);
  assert.ok(delta.battle.cities.every(c=>!c.buildings));
  assert.equal(delta.matches[1].status,'paused');
  assert.ok((await b.get('match=m2&v='+s.version)).state);
  await restart();
  const c=await client(true);
  const recovered=(await c.get('match=m2')).state;
  assert.equal(recovered.matches[1].pausedAt,paused.matches[1].pausedAt);
  assert.deepEqual(recovered.matches[1].loss,paused.matches[1].loss);
  assert.equal((await c.act(s.epoch,'resumeMatch',{match:'m2'})).state.matches[1].status,'live');
});

test('Local trial viewer load, changing sides between two simultaneous matches',{skip:!process.env.JOUF_LOAD},async t=>{
  const {client}=await setup(t);
  const host=await client(true),{state}=await host.get();
  await host.act(state.epoch,'speed',{speed:0});
  const heap=process.memoryUsage().rss;
  const users=await Promise.all(Array.from({length:100},()=>client()));
  let version='';
  async function round(label,swap,full=false){
    const start=performance.now();
    const results=await Promise.all(users.map((u,i)=>u.get('match=m'+(2+(i+swap)%2)+(full?'':'&v='+version))));
    const elapsed=performance.now()-start;
    const bytes=results.reduce((total,r)=>total+Buffer.byteLength(JSON.stringify(r)),0);
    for(const r of results){
      if(full)assert.equal(r.state.battle.cities.length,4);
      else if(label==='delta')assert.ok(r.delta);
      else assert.equal(r.version,version);
    }
    const first=results[0];
    version=(first.state||first.delta||first).version;
    t.diagnostic(label+' '+elapsed.toFixed(0)+'ms, '+Math.round(bytes/users.length)+' bytes per viewer before compression');
  }
  await round('open',0,true);
  await round('unchanged',0);
  await host.act(state.epoch,'pauseMatch',{match:'m2'});
  await round('delta',0);
  await host.act(state.epoch,'resumeMatch',{match:'m2'});
  for(let i=1;i<=3;i++)await round('switch',i,true);
  t.diagnostic('RSS delta including the test clients '+((process.memoryUsage().rss-heap)/1048576).toFixed(1)+' MiB');
});
