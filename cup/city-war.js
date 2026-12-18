// The four practice towns stay in their own world. Only the four pairings and
// match damage are temporary. All orders, costs and reloads use the same server.
export function installCup({world,server,worthOf,mosques,save}){
  const db=server.db;
  const live=()=>world.cup?.status==='live'?world.cup:null;
  const relationKey=(a,b)=>Math.min(a,b)+':'+Math.max(a,b);
  const side=(m,p)=>m.plots.indexOf(p)>>1;
  function fronts(m){
    for(const [a,b] of m.pairs){
      server.saveRel(a,b,{a,b,state:'war',rules:2,since:m.start,warStart:m.start,
        warEnd:m.end+1,hist:[{at:m.start,kind:'war',by:a,text:'نهائي دوري أبطال الجوف'}],lastThreat:{}});
    }
  }
  function begin(plots){
    if(live())return;
    if(plots.length!==4||new Set(plots).size!==4||plots.some(p=>!server.townInfo(p)?.snap.list.length))
      throw Error('انتظر مزامنة المدن الأربع');
    server.settle();
    if(plots.some(p=>server.inFlight(p)||server.warsOf(p,server.now())))
      throw Error('انتظر انتهاء العمليات الحربية الحالية');
    const start=server.now();
    const m={plots,start,end:start+3*3600000,status:'live',pairs:[],loss:[0,0],stops:[0,0],cities:[],turn:0,next:start+45000};
    for(const a of plots.slice(0,2))for(const b of plots.slice(2)){
      const [lo,hi]=[a,b].sort((x,y)=>x-y);
      m.pairs.push([lo,hi,db.get('rel',relationKey(a,b))]);
    }
    for(const plot of plots){
      const base={},damage=server.damage(plot);
      let total=0;
      for(const b of server.townInfo(plot).snap.list){
        if(mosques.has(b.id)||b.build>0)continue;
        const key=b.x+':'+b.y, row=damage.get(key);
        const before=row?.flat?100:row?.wd||0, value=worthOf(b.id,b.lvl);
        total+=value*(100-before);
        base[key]={id:b.id,value,before,peak:before};
      }
      const previous=db.list('dmg',{k1:String(plot),limit:10000});
      m.cities.push({plot,base,total,previous,damage:0});
    }
    world.cup=m;
    fronts(m);
    save();
  }
  function finish(m){
    const [a,b]=m.loss;
    if(a===b&&!m.extra&&a<100){
      m.end+=900000;
      m.extra=true;
      fronts(m);
      save();
      return;
    }
    m.winner=a!==b?Number(a>b):m.stops[0]!==m.stops[1]?Number(m.stops[1]>m.stops[0]):Math.floor(server.rand()*2);
    m.status='finished';
    for(const [a,b,old] of m.pairs){
      server.saveRel(a,b,old||{a,b,state:'peace',hist:[],since:m.end});
      if(!old)db.del('rel',relationKey(a,b));
    }
    for(const c of m.cities){
      db.delK1('dmg',String(c.plot));
      for(const r of c.previous)db.put('dmg',c.plot+':'+r.x+':'+r.y,r,{k1:String(c.plot),at:r.at});
      delete c.base;
      delete c.previous;
    }
    for(const f of db.list('fly')){
      const op=db.get('op',f.id);
      if(op&&m.plots.includes(op.from)){
        db.del('fly',f.id);
        db.del('op',f.id);
      }
    }
    delete m.pairs;
    save();
  }

  // A single team result replaces bilateral knockouts and their spoils.
  for(const key of ['koScan','knockout']){
    const normal=server[key].bind(server);
    server[key]=(...args)=>live()?false:normal(...args);
  }
  const resolve=server.resolve.bind(server);
  server.resolve=(op,at)=>{
    const result=resolve(op,at), m=live();
    if(!m)return result;
    const c=m.cities.find(c=>c.plot===op.to);
    if(!c)return result;
    const hit=db.get('op',op.id)?.result;
    m.stops[side(m,op.to)]+=hit?.intcUsed||0;
    for(const area of hit?.area||[]){
      const b=c.base[area.x+':'+area.y];
      if(!b||b.id!==area.id)continue;
      b.peak=Math.max(b.peak,area.flat?100:area.after||0);
    }
    const lost=Object.values(c.base).reduce((n,b)=>n+(b.peak-b.before)*b.value,0);
    c.damage=c.total?Math.min(100,lost*100/c.total):0;
    m.loss=[0,1].map(i=>Math.floor((m.cities[2*i].damage+m.cities[2*i+1].damage)*50)/100);
    save();
    return result;
  };
  const settle=server.settle.bind(server);
  server.settle=()=>{
    // On a late wake-up settle arrivals through the exact cut-off, before
    // the ordinary two-city timer would judge any of the four pairings.
    while(live()&&server.now()>=live().end){
      const now=server.now,m=live();
      server.now=()=>m.end;
      try{settle()}finally{server.now=now}
      finish(m);
    }
    settle();
    if(live()?.loss.some(v=>v>=100))finish(live());
  };
  const handle=server.handle.bind(server);
  server.handle=(action,body,me)=>{
    const match=live();
    if(match){
      server.settle();
      if(!live()&&action!=='state')return {error:'انتهت المواجهة'};
      const strike=['aim','launch','salvo','navy'].includes(action)||action==='air'&&body.kind==='sortie';
      if(strike&&(!match.plots.includes(+body.to)||!match.plots.includes(me.plot)||side(match,+body.to)===side(match,me.plot)))
        return {error:'اختر إحدى مدينتي الخصم'};
      if(['rel','shield','clear','portsea'].includes(action)||body.sea!=null)
        return {error:'هذا الخيار متوقف أثناء نهائي التدريب'};
    }
    return handle(action,body,me);
  };
  function tick(){
    if(!live())return;
    server.settle();
    const m=live(),now=server.now();
    if(!m||now<m.next)return;
    // Use only the training towns' existing stocks. Never play for the owner.
    const [from,to]=[[2,0],[1,3],[3,1],[2,1],[1,2],[3,0]][m.turn++%6];
    m.next=now+75000;
    const plot=m.plots[from],target=m.plots[to],a=server.acct(plot);
    const kind=['missile','drone'].find(k=>a.arsenal[k]>0);
    const site=server.townInfo(target).snap.list.find(b=>['generator','powerplant','factory','mall'].includes(b.id));
    if(kind&&site)server.handle('launch',{op:'league'+now,to:target,x:site.x,y:site.y,load:{[kind]:1}},{plot});
    save();
  }
  return {begin,tick,live};
}
