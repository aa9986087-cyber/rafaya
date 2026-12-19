import {esc,icon,team,player,crest,date,time,clock,fmt,go,act,redraw,sound} from './ui.js';
const stage=(s,m)=>s.rounds.find(r=>r.id===m?.round);
const live=s=>s.matches.filter(m=>m.status==='live');
const next=s=>s.matches.filter(m=>m.status==='scheduled').sort((a,b)=>(a.startAt??Infinity)-(b.startAt??Infinity));
const current=s=>s.rounds.at(-1);
const pct=value=>fmt(Math.round((value||0)*10)/10)+'%';
const badge=()=>'<span class="broadcast"><i></i> مباشر</span>';
const until=(s,at)=>`<bdi dir="ltr" data-until="${at}">${clock(at-s.now)}</bdi>`;
const heading=(label,ic,path='',link='عرض الكل')=>`<div class="section-heading between"><h2 class="row">${icon(ic,23)}${label}</h2>${path?`<button data-go="${path}" class="link row">${link}${icon('chevron-left',15)}</button>`:''}</div>`;
const action=(label,path,glyph,cls='')=>`<button data-go="${path}" class="btn ${cls}">${icon(glyph,19)}${label}</button>`;
const shortcut=(key,label,glyph='play',cls='')=>`<button data-console="${key}" class="btn ${cls}">${icon(glyph,18)}${label}</button>`;
const pair=(t,size=40)=>`<span class="row mini-team">${crest(t,size)}<b>${esc(t?.name||'لم يتحدد')}</b></span>`;
const heroes=(s,t)=>t?(t.frozen||t.members).map(id=>player(s,id)):[];
function hero(s){
  const reg=['registration','alliances'].includes(s.phase), draw=['waiting','draw'].includes(s.phase),champ=s.phase==='ceremony';
  const teams=s.teams.filter(t=>t.registered);
  const primary=champ?['مشهد التتويج','ceremony','trophy']:reg?['تسجيل تحالفي','mine','shield']:draw?['دخول القرعة','draw','shuffle']:live(s).length?['شاهد المباشر','live','radio']:['المواجهات','matches','swords'];
  return `<section class="hero">
    <div class="embers" aria-hidden="true">${Array.from({length:10},(_,i)=>`<i style="--i:${i}"></i>`).join('')}</div>
    <div class="hero-text">
      <div class="season">${esc(s.name)}</div>
      <h1>دوري أبطال <em>الجوف</em></h1>
      <div class="facts row">
        <button data-go="teams">${icon('shield',18)} ${teams.length} تحالف</button>
        <button data-go="teams">${icon('users',18)} ${teams.length*2} لاعب</button>
        <button data-go="bracket">${icon('swords',18)} ${champ?'التتويج':current(s)?.name||'التسجيل'}</button>
      </div>
      <div class="hero-buttons row">${action(...primary,'gold')}${action('شجرة البطولة','bracket','network','glass')}</div>
    </div>
  </section>`;
}
function battleCard(s,m){
  const running=m.status==='live', done=m.status==='finished',paused=m.status==='paused';
  const a=team(s,m.a),b=team(s,m.b),r=stage(s,m);
  const option=(t,index)=>`<button data-go="team/${t.id}" class="fighter">
    ${crest(t,72)}<strong>${esc(t.name)}</strong>
    <small>${m.winner===t.id?icon('trophy',14)+' الفائز':icon('shield',13)+' '+t.rating}</small></button>`;
  return `<article class="matchcard">
    <div class="between card-top">
      <div class="row">${running?badge():`<span class="tag">${done?'انتهت':paused?'متوقفة':'قادمة'}</span>`} ${r.name}</div>
      <span class="row">${running?`${icon('eye',16)} <span data-audience="${m.id}">${m.viewers}</span>`:date(m.startAt)}</span>
    </div>
    <div class="rivals">${option(a,0)}
      <div class="middle"><div class="versus">VS</div>
      <div class="card-time">${running?until(s,m.endAt):paused?clock(m.endAt-m.pausedAt):done?'النتيجة':m.startAt==null?'الموعد قريب':time(m.startAt)}</div></div>
      ${option(b,1)}</div>
    ${running||done||paused?`<div class="losses">
      <div class="loss-label between"><bdi>${pct(m.loss[0])}</bdi>مؤشر الخسارة<bdi>${pct(m.loss[1])}</bdi></div>
      <div class="meter-duo">${m.loss.map(n=>`<span><i style="width:${Math.min(100,n)}%"></i></span>`).join('')}</div>
    </div>`:''}
    <button class="watch" data-go="battle/${m.id}">${icon(running?'circle-play':done?'file-text':'eye',18)}${running?'مشاهدة المواجهة':done?'تقرير المواجهة':'تفاصيل المواجهة'}</button>
  </article>`;
}
function fixture(s,m){
  const a=team(s,m.a),b=team(s,m.b);
  return `<button data-go="battle/${m.id}" class="fixture">${pair(a,35)}<span>${m.startAt==null?'الموعد<small>يعلنه المطور</small>':`${time(m.startAt)}<small>${date(m.startAt)}</small>`}</span>${pair(b,35)}</button>`;
}
function leaderboard(s){
  const list=s.teams.filter(t=>t.rank).sort((a,b)=>a.rank-b.rank).slice(0,4);
  return `<section>${heading('أقوى التحالفات','crown','teams')}<div class="board">${list.map(t=>`<button class="between rating" data-go="team/${t.id}"><span class="row"><span class="rank">${t.rank}</span>${pair(t,34)}</span><span class="row">${icon('shield',15)} ${t.rating}</span></button>`).join('')||'<p>لم يُعتمد التصنيف بعد</p>'}</div></section>`;
}
function empty(s){
  const locked=['draw','waiting'].includes(s.phase);
  const desc=locked?'قرعة '+current(s).name:s.champion?'تُوّج '+esc(team(s,s.champion)?.name)+' باللقب':s.phase==='matches'?'لا يوجد بث مباشر الآن':'تكوين التحالفات';
  return `<section class="panel between empty"><div class="row">${icon(locked?'shuffle':'trophy',26)}<h3>${desc}</h3></div>
    ${locked?action('دخول القرعة','draw','radio','gold'):s.champion?action('التتويج','ceremony','crown','gold'):s.phase==='matches'?action('كل المواجهات','matches','calendar-days'):action('تحالفي','mine','shield')}</section>`;
}
// «تطلع على طول دايركت عندهم بالبطولة، يعني بالنشرة» (the owner, 19 Dec 2026): the season's latest notices, match times first
function bulletin(s){
  const items=(s.notifications||[]).slice(0,6);
  if(!items.length)return '';
  return `<section>${heading('نشرة البطولة','megaphone')}<div class="board cup-news">${items.map(n=>`<div class="cup-note${/📅/.test(n.text)?' cup-date':''}"><span>${esc(n.text)}</span><small>${date(n.at)} · ${time(n.at)}</small></div>`).join('')}</div></section>`;
}
function home(s){
  const running=live(s), upcoming=next(s);
  return `${hero(s)}
  ${bulletin(s)}
  <section>${heading('المواجهات المباشرة','radio','matches','كل المواجهات')}
    ${running.length?`<div class="grid2">${running.map(m=>battleCard(s,m)).join('')}</div>`:empty(s)}</section>
  <div class="lower">
    <section>${heading('المواجهات القادمة','calendar-days','matches')}<div class="board">${upcoming.slice(0,4).map(m=>fixture(s,m)).join('')||'<p>تُعلن المواعيد بعد القرعة</p>'}</div></section>
    ${leaderboard(s)}
  </div>`;
}
function matches(s,page,id){
  const filter=page==='live'?'live':id||'all';
  const items=[...s.matches].sort((a,b)=>a.startAt-b.startAt);
  const groups=[['all','الكل'],['live','مباشر'],['scheduled','القادمة'],['finished','النتائج'],['paused','المتوقفة']];
  const selected=items.filter(m=>filter==='all'||filter===m.status);
  return `<div class="stack"><div class="between"><h2 class="page-head">${page==='live'?'البث المباشر':'المواجهات'}</h2>${action('الشجرة','bracket','network','small')}</div>
    <div class="switches">${groups.map(([key,label])=>`<button data-go="matches/${key}" class="${filter===key?'on':''}">${label}</button>`).join('')}</div>
    ${selected.length?s.rounds.slice().reverse().map(r=>{
      const list=selected.filter(m=>m.round===r.id);
      return list.length?`<h3>${r.name}</h3><div class="grid2">${list.map(m=>battleCard(s,m)).join('')}</div>`:'';
    }).join(''):empty(s)}
    ${page==='live'?action('كل المواجهات','matches','calendar-days'):''}
  </div>`;
}
function bracket(s,view){
  if(!current(s))return empty(s);
  const rounds=[...s.rounds];
  const last=rounds.at(-1);
  for(let n=last.teams.length/2+last.byes.length;n>1;n/=2){
    rounds.push({teams:Array(n),picks:[],name:({2:'النهائي',4:'نصف النهائي',8:'ربع النهائي'})[n]||'دور الـ'+n});
  }
  const box=(r,i)=>{
    const m=s.matches.filter(m=>m.round===r.id)[i];
    const ids=[0,1].map(j=>r.picks[2*i+j]?.team);
    const label=!m?'بانتظار القرعة':m.status==='live'?badge()+' '+until(s,m.endAt):m.status==='finished'?'تقرير المواجهة':m.status==='paused'?'متوقفة':date(m.startAt)+' · '+time(m.startAt);
    return `<div class="knot"><button class="tie" data-go="${m?'battle/'+m.id:'draw'}">${ids.map((tid,j)=>{
      const t=team(s,tid);
      return `<span class="between ${m?.winner&&m.winner===tid?'qualified':''}">${pair(t,30)} <small>${m?.winner&&m.winner===tid?icon('trophy',14):''} ${m&&m.status!=='scheduled'?pct(m.loss[j]):t?.rating||''}</small></span>`;
    }).join('')}<span class="br-link">${label} ${icon('chevron-left',13)}</span></button></div>`;
  };
  // the whole tree on one screen (the owner, 18 Dec 2026: «الشجره ابيها تظهر كامله»): every round side by side, crests and
  // names; the preliminary sits in its own box above; «التفاصيل» shows the wide tree with scores and times
  const full=view!=='details', main=rounds.filter(r=>!r.preliminary);
  const mini=(r,i)=>{
    const m=s.matches.filter(m=>m.round===r.id)[i];
    const ids=[0,1].map(j=>r.picks[2*i+j]?.team);
    return `<div class="mslot"><button class="mtie ${m?.status==='live'?'live':''}" data-go="${m?'battle/'+m.id:'draw'}">${ids.map(tid=>{
      const t=team(s,tid), won=m?.winner&&m.winner===tid, lost=m?.winner&&tid&&m.winner!==tid;
      return `<span class="mt ${won?'won':''} ${lost?'lost':''}">${crest(t,20)}<small>${esc(t?.name||"—")}</small></span>`;
    }).join('')}</button></div>`;
  };
  const col=r=>{
    const n=r.teams.length/2, slots=Array.from({length:n},(_,i)=>mini(r,i));
    const body=n===1?slots[0]:Array.from({length:n/2},(_,k)=>`<div class="mpair">${slots[2*k]}${slots[2*k+1]||''}</div>`).join('');
    return `<div class="mcol"><h4>${esc(r.name.replace('دور الـ','دور '))}</h4><div class="mties">${body}</div></div>`;
  };
  const whole=`<div class="mini-tree">${main.map(col).join('')}
    <div class="mcol mcup"><h4>البطل</h4><div class="mties"><button class="mslot" data-go="${s.champion?'ceremony':'awards'}"><img src="./cup.webp" alt="كأس الجوف">${s.champion?`<span class="mt won">${crest(team(s,s.champion),26)}<small>${esc(team(s,s.champion)?.name)}</small></span>`:''}</button></div></div></div>`;
  const prelim=rounds[0].preliminary?rounds[0]:null;
  return `<div class="stack"><div class="between"><h2 class="page-head">شجرة البطولة</h2><div class="row">${action(full?'التفاصيل':'الشجرة كاملة',full?'bracket/details':'bracket',full?'list':'network','small')}${action('القرعة','draw','shuffle','small')}</div></div>
    <div class="muted">تُحدَّد المواجهات بقرعة جديدة في كل دور. اختر مواجهة لمتابعتها أو لقراءة تقريرها.</div>
    ${prelim?`<details class="panel"><summary>التمهيدي · ${prelim.byes.length} تأهلوا مباشرة</summary>${full?`<div class="pre-ties">${Array.from({length:prelim.teams.length/2},(_,i)=>mini(prelim,i)).join('')}</div>`:''}<div class="pre-chips">${prelim.byes.map(t=>pair(team(s,t),28)).join('')}</div></details>`:''}
    ${full?whole+'</div>':`<div class="tree">${rounds.map(r=>`<div class="branch ${r.preliminary?'prelim':''}"><h3>${r.name}</h3><div>${Array.from({length:r.teams.length/2},(_,i)=>box(r,i)).join('')}</div></div>`).join('')}
    <button class="tree-cup" data-go="${s.champion?'ceremony':'awards'}"><img loading="lazy" src="./cup.webp" width="115" alt="كأس الجوف">${s.champion?pair(team(s,s.champion)):'بطل الجوف'}</button></div></div>`}`;
}
// «فوق كل التحالفات … وتحت … الجدول … اضغط الزر ويختار فريق عشوائي والفريق يروح بانميشن حلو من فوق الى تحت مكانه»
// (the owner, 18 Dec 2026): the alliances of this round on top (by level when seeded), the round's table under them,
// and each press of «اسحب» (the developer's, on this screen) flies the server's pick down into its seat.
function drawRoom(s){
  const r=current(s);
  if(!r)return empty(s);
  if(!s.admin&&s.phase==='waiting'&&(r.openAt==null||s.now<r.openAt))
    return `<section class="panel draw-stage"><h2>قرعة ${r.name}</h2><div class="draw-cap">${r.openAt==null?'تنفتح الشاشة لما يعلن المطور موعد القرعة':'تنفتح شاشة القرعة خلال'}</div>${r.openAt==null?'':`<div class="draw-result">${until(s,r.openAt)}</div>`}</section>`;
  const total=r.teams.length,n=r.picks.length,over=n===total,waiting=s.phase==='waiting';
  const drawn=new Set(r.picks.map(p=>p.team));
  const level=id=>Math.floor(2*r.teams.indexOf(id)/total);
  const chip=id=>{const t=team(s,id);return `<span class="dr-chip ${drawn.has(id)?'gone':''}" data-team="${id}"><i class="dr-seed">${r.teams.indexOf(id)+1}</i>${crest(t,30)}<b>${esc(t.name)}</b><small class="dr-rate">${t.rating||0}</small></span>`};
  const pots=r.seeded?[0,1].map(k=>`<div class="dr-pot"><h4>${k?'المستوى الثاني':'المستوى الأول'}</h4><div class="dr-chips">${r.teams.filter(id=>level(id)===k).map(chip).join('')}</div></div>`).join('')
    :`<div class="dr-pot"><div class="dr-chips">${r.teams.map(chip).join('')}</div></div>`;
  const byes=r.preliminary&&r.byes.length?`<p class="dr-byes">${icon('crown',15)} متأهلون مباشرة: ${r.byes.map(id=>esc(team(s,id).name)).join('، ')}</p>`:'';
  const ms=s.matches.filter(m=>m.round===r.id);
  const seat=k=>{const t=team(s,r.picks[k]?.team);return `<span class="dr-seat ${t?'':'empty'}" data-seat="${k}">${t?crest(t,28)+`<b>${esc(t.name)}</b>`:'<i>؟</i>'}</span>`};
  const table=Array.from({length:total/2},(_,i)=>{const m=ms[i];return `<div class="dr-match"><small>${r.preliminary?'تمهيدي':'مواجهة'} ${i+1}${m?' · '+date(m.startAt)+' '+time(m.startAt):''}</small>${seat(2*i)}<em>VS</em>${seat(2*i+1)}</div>`}).join('');
  const cap=waiting?(s.admin?'القرعة جاهزة. اضغط «ابدأ القرعة» لما تبي':'يبدأ السحب قريب'):over?'اكتملت القرعة':r.paused?'توقفت القرعة مؤقتًا':n%2?'نسحب منافس '+esc(team(s,r.picks[n-1].team).name):'المواجهة '+(n/2+1);
  const controls=!s.admin?'':waiting?(r.openAt==null?shortcut('showDraw','افتح الشاشة للاعبين','eye'):'')+shortcut('startDraw','ابدأ القرعة','play','gold')
    :over?'':r.paused?shortcut('resumeDraw','كمّل القرعة','play','gold'):shortcut('draw',n%2?'اسحب المنافس':'اسحب','shuffle','gold');
  return `<div class="stack"><div class="between"><h2 class="page-head">قرعة ${r.name}</h2>${s.phase==='draw'&&!r.paused?badge():''}</div>
    <section class="draw-stage panel dr-stage">
      <div class="between"><span class="row">${icon('users',17)} ${n} / ${total} تحالف</span><span class="row">${icon('eye',17)}<b data-audience>${s.viewers}</b> مشاهد</span></div>
      <div class="draw-cap">${cap}</div>
      <div class="dr-pool">${pots}</div>${byes}
      <div class="draw-buttons row">${controls}${over?action('جدول المواجهات','matches','swords','gold'):''}${s.admin?action('غرفة التحكم','admin/draw','sliders-horizontal','small'):''}</div>
    </section>
    <section class="panel dr-table"><h3>${icon('network',18)} جدول ${esc(r.name)}</h3><div class="dr-matches">${table}</div></section>
    ${weightsBox(s,r)}
  </div>`;
}
// «اوزان التصنيف تكون موجوده بالقرعه عشان يشوفون على اي اساس اخترنا تصنيفهم» (the owner, 19 Dec 2026)
export const PARTS=[
  ['attack','الهجوم','منصات الصواريخ والمسيّرات والطيران والأسطول الشغالة','rocket'],
  ['defense','الدفاع','فرص اعتراض الصواريخ والمسيّرات والطوفان وسعة الاعتراضات','shield'],
  ['economy','الاقتصاد','الدخل اليومي والفلوس','coins'],
  ['civil','السكان والتطوير','السكان والمرحلة وتطوير المباني','users'],
  ['stock','المخزون','الصواريخ والمسيّرات المخزّنة','package'],
  ['wins','الانتصارات','الفوز والخسارة في حروب الجوف','trophy'],
];
function weightsBox(s,r){
  const w=s.weights||{};
  const mine=s.teams.find(t=>t.members?.includes(s.me)&&r.teams.includes(t.id));
  const bar=(v,cls='')=>`<span class="dw-bar ${cls}"><i style="width:${Math.max(0,Math.min(100,+v||0))}%"></i></span>`;
  const rows=PARTS.map(([k,name,what,ic])=>`<div class="dw-row">${icon(ic,17)}<span><b>${name}</b><small>${what}</small></span>${bar(w[k]*2.5)}<strong>${w[k]||0}٪</strong></div>`).join('');
  const own=mine?.parts?`<div class="dw-mine"><h4>${crest(mine,26)} درجات ${esc(mine.name)} <span class="muted">(تشوفها أنت بس)</span></h4>
    ${PARTS.map(([k,name])=>`<div class="dw-row"><span><b>${name}</b></span>${bar(mine.parts[k],'own')}<strong>${mine.parts[k]}</strong></div>`).join('')}
    <p class="muted">التقييم = كل درجة × وزنها ÷ 100 = <b class="ta-gold">${mine.rating||0}</b> · ترتيبكم ${r.teams.indexOf(mine.id)+1} من ${r.teams.length}</p></div>`:'';
  return `<section class="panel dr-weights"><h3>${icon('scale',18)} على أي أساس انصنّفتوا؟</h3>
    <p class="muted">كل مدينة تاخذ درجة من 100 في كل جزء تحت. نضرب كل درجة بوزنها ونجمعها، ونأخذ أعلى قيمة للمدينة في آخر ٧ أيام، وتقييم التحالف متوسط مدنه.
    ${r.seeded?'الرقم جنب كل تحالف ترتيبه، والنص الأعلى هو المستوى الأول، وكل تحالف من المستوى الأول يواجه واحد من الثاني.':'هذا الدور بدون مستويات: السحب عشوائي بين الكل.'}</p>
    <div class="dw-rows">${rows}</div>${own}</section>`;
}
function ceremony(s){
  if(!s.champion)return empty(s);
  const t=team(s,s.champion),m=s.matches.at(-1);
  return `<div class="stack"><div class="ceremony">
    <div class="confetti">${Array.from({length:45},(_,i)=>`<i style="--i:${i}"></i>`).join('')}</div>
    <div class="pedestal"><img src="./cup.webp" alt="كأس البطولة"></div><div class="season">بطل الجوف · ${esc(s.name)}</div>
    <h1>${crest(t,62)} ${esc(t.name)}</h1>
    <div>${heroes(s,t).map(p=>esc(p.name+' · '+p.city)).join('　|　')}</div>
    <p>${esc(team(s,m.a).name)} ${pct(m.loss[0])}　–　${pct(m.loss[1])} ${esc(team(s,m.b).name)}</p>
    <div class="row">${action('تقرير النهائي','battle/'+m.id,'swords','glass')}${action('جوائز الموسم','awards','medal','gold')}</div>
    </div>${heading('نجوم البطولة','star','stats','الإحصائيات')}<div class="grid2">${s.awards.map(a=>`<div class="panel between"><b>${esc(a.label)}</b>${esc(a.winner)}</div>`).join('')}</div></div>`;
}
const rules=[
  ['التسجيل والتحالفات','يضم التحالف قائدًا وعضوًا واحدًا من مرحلة الحاضرة فما فوق. يُثبّت العضوان عند الاعتماد ولا يحق للاعب تمثيل فريقين في موسم واحد. تبقى التجارة والتجهيز متاحة في اللعبة الأصلية.'],
  ['التصنيف والقرعة','نأخذ أعلى تقييم لكل لاعب في سجل الأيام السبعة، ثم متوسط العضوين. عند مشاركة 17 تحالفًا يتأهل أول 15 مباشرة ويلعب الأخيران تمهيديًا. في دور الـ16 يواجه أحد الثمانية الأعلى فريقًا من المستوى الثاني. يختار الخادم الفريق عشوائيًا عند كل ضغطة ويثبّت النتيجة قبل عرضها.'],
  ['المواجهة والحماية','الهجوم بين خصمي المواجهة فقط خلال الوقت الرسمي. يبدأ الدرع عند اعتماد المشاركة ويستمر حتى الخروج ثم ست ساعات إضافية. المواجهة ساعتان والنهائي ثلاث، وبين الأدوار 24 ساعة على الأقل. جميع المواعيد بتوقيت السعودية.'],
  ['مؤشر الخسارة','يُحسب الضرر الجديد بحسب قيمة المنشآت قبل الحرب، وكل مدينة تساهم حتى 50 نقطة. لا تضيف إصابة الركام أو إصلاح الهدف وإصابته بالمقدار نفسه نقاطًا جديدة. يخسر الفريق عند بلوغ 100%، أو يفوز الأقل تضررًا عند نهاية الوقت.'],
  ['التعادل والغياب','التعادل يضيف 15 دقيقة ثم يُحسم بعدد الاعتراضات الناجحة ثم بالقرعة. غياب فريق بالكامل عشر دقائق يحسم المواجهة لخصمه الحاضر. غياب الفريقين يوقف المواجهة للمراجعة. يتطلب الاستسلام موافقة العضوين. هذه آلية تجريبية تنتظر اعتماد المطوّر.'],
  ['الذخيرة والاستعادة','تُخصم تكاليف الإطلاق والذخيرة والإصلاح من أرصدة المدن الافتراضية. تُحتسب الضربات الواصلة حتى لحظة الحسم وتُلغى المتأخرة. تُصلح أضرار البطولة تلقائيًا للطرفين، ويُعاد السكان المتضررون. تبقى المصروفات والذخيرة المستهلكة محسوبة.'],
  ['الجمهور والتوقعات','المؤشر مباشر للجميع. تتأخر تفاصيل الحرب 20 ثانية للجمهور وتبقى المخزونات ومحادثات التحالف خاصة. يغلق التوقع قبل بدء المواجهة ولا توجد مراهنات مالية.'],
];
export function render(s,page,id){
  switch(page){
    case 'matches':case 'live':return matches(s,page,id);
    case 'bracket':return bracket(s,id);
    case 'draw':return drawRoom(s);
    case 'ceremony':return ceremony(s);
    case 'rules':return `<div class="stack rules"><h2 class="page-head">قوانين البطولة</h2>${rules.map(([name,text],i)=>`<details class="panel" ${!i?'open':''}><summary>${name}</summary><p>${text}</p></details>`).join('')}</div>`;
    default:return home(s);
  }
}
let last,cycle,cheered,releaseCup;
// the pick: a quick light runs over the alliances still in the pool, stops on the server's choice, and that alliance
// flies down into its seat in the table
function fly(r,n){
  const id=r.picks[n-1].team, from=document.querySelector(`.dr-chip[data-team="${id}"]`), to=document.querySelector(`.dr-seat[data-seat="${n-1}"]`);
  if(!from||!to)return;
  const buttons=document.querySelectorAll('.draw-buttons button');
  buttons.forEach(b=>b.disabled=true);
  from.classList.remove('gone');to.classList.add('waiting');
  const pool=[...document.querySelectorAll('.dr-chip:not(.gone)')];
  const lit=el=>{pool.forEach(c=>c.classList.toggle('lit',c===el))};
  const land=()=>{
    lit(null);
    const a=from.getBoundingClientRect(),b=to.getBoundingClientRect();
    const ghost=from.cloneNode(true);ghost.classList.add('dr-ghost');
    Object.assign(ghost.style,{left:a.left+'px',top:a.top+'px',width:a.width+'px',height:a.height+'px'});
    document.body.append(ghost);from.classList.add('gone');
    sound('click');
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      ghost.style.transform=`translate(${b.left+b.width/2-a.left-a.width/2}px,${b.top+b.height/2-a.top-a.height/2}px) scale(1.08)`;
    }));
    cycle=setTimeout(()=>{ghost.remove();to.classList.remove('waiting');to.classList.add('landed');sound(n%2?'draw':'win');buttons.forEach(b=>b.disabled=false)},1050);
  };
  let i=0;const steps=Math.min(18,6+pool.length);
  const spin=()=>{
    if(i>=steps){lit(from);sound('click');cycle=setTimeout(land,550);return}
    lit(i===steps-1?from:pool[Math.floor(Math.random()*pool.length)]);if(i%2===0)sound('click');
    cycle=setTimeout(spin,50+2.2*i*i);i++;
  };
  to.scrollIntoView?.({block:'nearest',behavior:'smooth'});
  spin();
}
export function cleanup(){clearTimeout(cycle);document.querySelectorAll('.dr-ghost').forEach(g=>g.remove());releaseCup?.();releaseCup=null}
export function mount(s,page){
  const stage=document.querySelector('.pedestal');
  if(stage)import('./cup.js').then(({present})=>{
    if(stage.isConnected)releaseCup=present(stage);
  }).catch(()=>stage.classList.remove('ready'));
  if(page==='ceremony'&&s.champion&&cheered!==s.epoch){cheered=s.epoch;sound('win')}
  if(page!=='draw'||!current(s))return;
  const r=current(s),key=s.epoch+r.id,n=r.picks.length;
  const spin=last?.key===key&&last.n===n-1&&n>0;
  last={key,n};
  if(spin&&!matchMedia('(prefers-reduced-motion:reduce)').matches)fly(r,n);
  document.querySelector('.draw-buttons')?.addEventListener('click',async e=>{
    const cmd=e.target.closest('[data-console]')?.dataset.console;
    if(!cmd)return;
    if(cmd==='fresh'){
      if(confirm('تبدأ قرعة تجريبية جديدة بمشاركة 17 تحالفًا. سيُستبدل تقدّم التجربة الحالية، ويبقى سجل المواسم المكتملة.')){
        await act('reset',{scenario:'draw',count:17});
      }
    }else await act(cmd,{round:r.id,count:n});
  });
}
