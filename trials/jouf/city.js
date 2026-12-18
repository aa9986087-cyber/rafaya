// This runs in the lexical scope of the practice game. No player data leaves it.
// Keep unrelated B-52, raid and random war scenarios out of the tournament trial.
pvState.newSeen=PV_NEW.key;
globalThis.__QUIET=1;
store.set("rafaya-tg-seen","1");
NAME_KEEP.add("joufCup");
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
  const towns=cupRoster();
  const pair=(i,title)=>`<div class="cupTeam"><strong>${title}</strong>${towns.slice(i,i+2).map(t=>`<div>${esc(t.town)}</div>${tab==='التحالفات'?`<small>${esc(t.owner)}</small>`:''}`).join('')}</div>`;
  const sides=`<div class="cupPair">${pair(0,'تحالفك')}${pair(2,'المنافس')}</div>`;
  const views={
    'المواجهة':sides+`<button class="cupMain" data-room="attack">القيادة العسكرية</button>`,
    'التحالفات':sides+'<p>كل تحالف يضم مدينتين. تقاتل أنت وحليفك مع بعض، وكل مدينة لها نصف نتيجة التحالف.</p>',
    'القوانين':'<p>النهائي ثلاث ساعات. يفوز التحالف الأقل خسارة عند نهاية الوقت. عند التعادل يمتد القتال ١٥ دقيقة.</p><p>تستخدم رصيد مدينتك وأسلحتها ودفاعاتها. يرجع المبنى لحالته السابقة بعد الحسم، وتبقى تكلفة السلاح عليك.</p>',
    'الجوائز':'<strong>كأس دوري أبطال الجوف</strong><p>الذهب للبطل والفضة للوصيف. المقترح لكل لاعب في التحالف الفائز ١٠٠ ألف و٣ دنانير، وللوصيف ٥٠ ألف وديناران.</p><small>الجوائز تحت المراجعة ولا تُصرف في التدريب.</small>'
  };
  sheet(`<section id="joufHub"><div class="cupTitle"><strong>النهائي · تدريب</strong><h2>دوري أبطال <em>الجوف</em></h2><small>تحالفان · أربع مدن</small></div>
    <nav>${Object.keys(views).map(name=>`<button aria-pressed="${name===tab}" data-cup="${name}">${name}</button>`).join('')}</nav>
    ${views[tab]}<div class="cupPair"><button data-room="def">الدفاع والتسليح</button><button data-home>العودة للمدينة</button></div></section>`,'joufCup');
}
cup.onclick=()=>{sfx.tap();cupOpen()};
$('sheetBody').addEventListener('click',e=>{
  const button=e.target.closest('#joufHub button');
  if(!button)return;
  sfx.tap();
  if(button.dataset.cup)cupOpen(button.dataset.cup);
  if(button.dataset.room)warRoom(button.dataset.room);
  if('home' in button.dataset)closeSheet();
});
