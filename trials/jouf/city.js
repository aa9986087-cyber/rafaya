// This runs in the lexical scope of the practice game. No player data leaves it.
// Keep unrelated B-52, raid and random war scenarios out of the tournament trial.
pvState.newSeen=PV_NEW.key;
globalThis.__QUIET=1;
store.set("rafaya-tg-seen","1");
NAME_KEEP.add("joufCup");
const final=installCup({world:pvState,server:pvWar,worthOf,mosques:MOSQUES,save:pvSave});
globalThis.RAFAYA_PREVIEW=async(path,body)=>{
  if(final.live()&&['/world/restart','/world/move'].includes(path))return {error:'تقدر تنقل مدينتك أو تعيدها بعد النهائي'};
  return pvApi(path,body);
};
const cup=document.createElement('button');
cup.id='joufCup';
cup.type='button';
cup.setAttribute('aria-label','دوري أبطال الجوف');
cup.innerHTML='<img src="/mark.svg" alt="">البطولة';
$('game').append(cup);

function cupRoster(){
  return [pvMe(),pvBot('calm'),pvBot('enemy'),pvBot('loud')].map(p=>pvState.plots[p.plot]);
}
function cupOpen(tab='المواجهة'){
  if(!worldMode||visiting||!playing)return;
  pvMakeBots();
  pvWar.settle();
  const towns=cupRoster(),m=pvState.cup;
  const at=t=>new Date(t).toLocaleTimeString('ar-SA',{timeZone:'Asia/Riyadh',hour:'2-digit',minute:'2-digit'});
  const info=m?`<strong>النهائي · توقيت السعودية</strong><p>من ${at(m.start)} إلى ${at(m.end)} ${m.extra?' · وقت إضافي':''}</p>
    ${towns.map((t,i)=>`<div class="cupStat"><span>${esc(t.town)}</span><small>الخسارة <bdi data-city-loss="${i}">${m.cities[i].damage.toFixed(2)}%</bdi></small></div>`).join('')}
    <p>الاعتراضات الناجحة</p><div class="cupPair">${['تحالفك','المنافس'].map((label,i)=>`<div class="cupTeam">${label} <strong data-stop="${i}">${m.stops[i]}</strong></div>`).join('')}</div>`:
    '<p>تظهر هنا مواعيد النهائي ونسبة الخسارة لكل مدينة وعدد الاعتراضات مع بداية المواجهة.</p>';
  const teamNames=['تحالفك','المنافس'];
  const status=m?.status==='finished'?'<strong>فاز '+teamNames[m.winner]+' بالكأس</strong>':
    final.live()?'<strong>المتبقي <bdi id="cupTime"></bdi></strong>':'<small>المدة ٣ ساعات · يبدأ الوقت مع أول ضغطة على زر الحرب</small>';
  const battle=final.live()?`<small>اختر مدينة الخصم للاستهداف</small>
    <div class="cupPair">${towns.slice(2).map(t=>`<button data-aim="${t.plot}">${esc(t.town)}</button>`).join('')}</div>
    <button class="cupMain" data-room="attack">غرفة العمليات</button>`:
    `<button class="cupMain" data-start>${m?'إعادة النهائي التدريبي':'ابدأ حرب البطولة'}</button>`;
  const pair=(i,title)=>`<div class="cupTeam"><strong>${title}</strong>${m?`<small>الخسارة <bdi data-loss="${i/2}">${m.loss[i/2]}%</bdi></small>`:''}${towns.slice(i,i+2).map(t=>`<div>${esc(t.town)}</div>${tab==='التحالفات'?`<small>${esc(t.owner)}</small>`:''}`).join('')}</div>`;
  const sides=`<div class="cupPair">${pair(0,'تحالفك')}${pair(2,'المنافس')}</div>`;
  const armed=Object.entries(pvWar.acct(pvMe().plot).arsenal).some(([key,n])=>n>0&&['missile','drone'].includes(WEAPONS[key]?.kind));
  const views={
    'المواجهة':status+sides+(!armed?'<small>للهجوم بالصواريخ أو المسيّرات، اشترِ سلاحك من الترسانة.</small>':'')+battle,
    'التحالفات':sides+'<p>كل تحالف يضم مدينتين. تقاتل أنت وحليفك مع بعض، وكل مدينة لها نصف نتيجة التحالف.</p>',
    'الأرقام':info,
    'القوانين':'<p>النهائي ثلاث ساعات. يفوز التحالف الأقل خسارة عند نهاية الوقت. عند التعادل يمتد القتال ١٥ دقيقة.</p><p>تستخدم رصيد مدينتك وأسلحتها ودفاعاتها. يرجع المبنى لحالته السابقة بعد الحسم، وتبقى تكلفة السلاح عليك.</p>',
    'الجوائز':'<strong>كأس دوري أبطال الجوف</strong><p>الذهب للبطل والفضة للوصيف. المقترح لكل لاعب في التحالف الفائز ١٠٠ ألف و٣ دنانير، وللوصيف ٥٠ ألف وديناران.</p><small>الجوائز تحت المراجعة ولا تُصرف في التدريب.</small>'
  };
  sheet(`<section id="joufHub"><div class="cupTitle"><strong>النهائي · تدريب</strong><h2>دوري أبطال <em>الجوف</em></h2><small>تحالفان · أربع مدن</small></div>
    <nav>${Object.keys(views).map(name=>`<button aria-pressed="${name===tab}" data-cup="${name}">${name}</button>`).join('')}</nav>
    ${views[tab]}<div class="cupPair"><button data-stock>الترسانة</button><button data-room="def">الدفاع</button><button data-home>العودة للمدينة</button></div></section>`,'joufCup');
  cupClock();
}
function cupClock(){
  const m=final.live();
  cup.classList.toggle('live',!!m);
  if(!m||sheetFor!=='joufCup')return;
  for(const el of document.querySelectorAll('[data-city-loss]'))el.textContent=m.cities[+el.dataset.cityLoss].damage.toFixed(2)+'%';
  for(const el of document.querySelectorAll('[data-stop]'))el.textContent=m.stops[+el.dataset.stop];
  if($('cupTime'))$('cupTime').textContent=new Date(Math.max(0,m.end-Date.now())).toISOString().slice(11,19);
  for(const el of document.querySelectorAll('[data-loss]'))el.textContent=m.loss[+el.dataset.loss]+'%';
}
let lastStatus=pvState.cup?.status;
setInterval(()=>{
  if(!final.live()&&lastStatus!=='live')return;
  final.tick();
  cupClock();
  if(lastStatus==='live'&&!final.live()){
    if(sheetFor==='joufCup')cupOpen();
    if(worldMode)warPoll(true);
  }
  lastStatus=pvState.cup?.status;
},1000);
async function cupAction(button){
  button.disabled=true;
  try{
    await warSyncNow();
    if(sheetFor!=='joufCup'||!button.isConnected)return;
    if('start' in button.dataset){
      final.begin(cupRoster().map(t=>t.plot));
      lastStatus='live';
      cupOpen();
      await warPoll(true);
      return;
    }
    const plot=Number(button.dataset.aim);
    await warPoll(true);
    if(sheetFor!=='joufCup'||!button.isConnected||!final.live()?.plots.slice(2).includes(plot))return;
    closeSheet();
    await startTargeting(plot);
  }catch(e){toast(e.message,'bad')}
  finally{button.disabled=false}
}
cup.onclick=()=>{sfx.tap();cupOpen()};
$('sheetBody').addEventListener('click',e=>{
  const button=e.target.closest('#joufHub button');
  if(!button)return;
  sfx.tap();
  if('start' in button.dataset||button.dataset.aim)return cupAction(button);
  if(button.dataset.cup)cupOpen(button.dataset.cup);
  if("stock" in button.dataset){ROOM.defView="arsenal";warRoom("def")}
  if(button.dataset.room){
    if(button.dataset.room==="def")ROOM.defView="mine";
    warRoom(button.dataset.room);
  }
  if('home' in button.dataset)closeSheet();
});
