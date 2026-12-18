import { ALLY_COLORS, FLAG_COLORS, FLAG_PATTERNS, FLAG_EMBLEMS, flagSvg } from './js/jouf.js';
import { act, go, esc, icon, crest, team, player, fmt, time, date, toast } from './ui.js';

const era = n => n===5 ? 'الحاضرة الكبرى' : 'حاضرة';
const minEra = s => s.settings?.minEra || 4;
const open = s => s.settings?.alliancesOpen !== false;
const myTeam = s => s.teams.find(t=>t.members.includes(s.me));
const freePlayers = s => s.players.filter(p => p.era >= minEra(s) && !s.teams.some(t=>t.members.includes(p.id)));
const link = (path,label,cls='') => `<button type="button" class="btn ${cls}" data-go="${esc(path)}">${label}</button>`;
const button = (cmd,label,data='',cls='') => `<button type="button" class="btn ${cls}" data-ta="${cmd}" data-value="${esc(data)}">${label}</button>`;
const title = (ic,label) => `<h3 class="row">${icon(ic,19)} ${label}</h3>`;
const empty = text => `<div class="ta-note">${text}</div>`;
const champion = t => t.trophies ? `<span class="ta-gold row" title="بطولات الجوف">${icon('trophy',16)} ${t.trophies}</span>` : '';
const memberNames = (s,t) => t.members.map(id=>esc(player(s,id)?.name)).join('  ·  ');
const roster = t => t.frozen || t.members;
const status = t => t.excluded ? 'مستبعد' : t.locked ? 'معتمد' : t.frozen ? 'انتهت المشاركة' :
  t.registered ? 'مسجّل' : t.members.length===2 ? 'مكتمل' : t.members.length===1 ? 'مقعد متاح' : 'سابق';

function index(s) {
  const rows = [...s.teams].sort((a,b)=>(a.rank||999)-(b.rank||999));
  return `<section class="ta stack">
    <div class="between ta-line"><h2 class="page-head">التحالفات</h2>${link('mine',icon('users',17)+' تحالفي')}</div>
    <div class="panel ta-directory">
      <div class="ta-tools">
        ${title('shield', `ترتيب القوة <span class="tag">${rows.filter(t=>t.registered).length} مسجّل</span>`)}
        <label class="ta-search">${icon('search',18)}<input type="search" aria-label="بحث في التحالفات" placeholder="تحالف، لاعب أو مدينة" id="ta-search"></label>
      </div>
      <div class="ta-teamrow ta-hd"><span>#</span><span>التحالف</span><span class="ta-status">الحالة</span><span>فوز</span><span>خسارة</span><span>القوة</span><span></span></div>
      ${rows.map(t=>`<button type="button" data-team-search="${esc([t.name,...t.members.flatMap(id=>[player(s,id)?.name,player(s,id)?.city])].join(' '))}"
        class="ta-teamrow" data-go="team/${t.id}">
        <b class="${t.rank&&t.rank<=3?'ta-gold':''}">${t.rank||'–'}</b>
        <span class="ta-id">${crest(t,46)}<span><strong>${esc(t.name)} ${champion(t)}</strong>
          <small class="muted">${memberNames(s,t) || status(t)}</small></span></span>
        <span class="ta-status"><span class="ta-state ${t.locked || t.registered ?'ta-ok':''}">${status(t)}</span></span>
        <span>${t.wins}</span><span>${t.losses}</span>
        <strong class="ta-gold">${t.rating||'–'}</strong>${icon('chevron-left',17)}
      </button>`).join('')}
      <div hidden id="ta-none">ما فيه تحالف يطابق البحث</div>
    </div>
    <details class="ta-help panel"><summary>كيف تُحسب القوة؟</summary>
      نأخذ أعلى قوة لكل عضو خلال الأيام السبعة الأخيرة ثم نحسب متوسط العضوين عند إغلاق التسجيل.
      الهجوم ${s.weights.attack}٪، الدفاع ${s.weights.defense}٪، الاقتصاد ${s.weights.economy}٪، السكان والتطوير ${s.weights.civil}٪، المخزون ${s.weights.stock}٪ والانتصارات ${s.weights.wins}٪.
    </details>
  </section>`;
}

function roleSwitcher(s) {
  if (!s.admin) return '';
  const free = freePlayers(s);
  const option = p => `<option value="${p.id}" ${s.me===p.id?'selected':''}>${esc(p.name)} · ${esc(p.city)}</option>`;
  return `<div class="ta-switch panel">
    <label class="row" for="ta-role">${icon('user-round',18)} جرّب كلاعب</label>
    <select id="ta-role">
      <option value="" ${s.me?'':'selected'}>مشاهد</option>
      ${free.length ? `<optgroup label="بلا تحالف">${free.map(option).join('')}</optgroup>`:''}
      ${s.teams.filter(t=>t.members.length).map(t=>`<optgroup label="${esc(t.name)}">${t.members.map(id=>option(player(s,id))).join('')}</optgroup>`).join('')}
    </select>
    ${s.me && myTeam(s) && free.length && open(s) ? button('role','إنشاء تحالف جديد',free[0].id,'small') : ''}
  </div>`;
}

function badge(s,t) {
  const total = roster(t).reduce((n,id)=>n+(player(s,id)?.rating || 0),0);
  return `<section class="panel ta-cover" style="--tc:${t.color}">
    <div class="ta-banner">
      ${crest(t,104)}
      <div class="ta-copy">
        <div class="row ta-name">${flagSvg(t.flag,31)} <h2>${esc(t.name)}</h2>${champion(t)}</div>
        <p>${esc(t.description || 'تحالف من عالم الجوف')}</p>
        <div class="ta-aux"><span class="ta-state">${status(t)}</span> تأسّس ${date(t.since)} · ${new Date(t.since+10800000).getUTCFullYear()}</div>
      </div>
      <div class="ta-rank"><b>${t.rank ? '#'+t.rank : '–'}</b><small>الترتيب</small></div>
    </div>
    <div class="ta-numbers">
      ${[[t.rating||'–','التصنيف'],[total,'إجمالي القوة'],[t.wins,'انتصار'],[t.losses,'خسارة'],[t.trophies,'بطولة']]
        .map(([n,k])=>`<div><strong>${n}</strong><small>${k}</small></div>`).join('')}
    </div>
  </section>`;
}

function members(s,t,mine) {
  const frozenChanged = t.frozen && t.frozen.join()!==t.members.join();
  return `<section class="panel stack">
    ${title('users','أعضاء التحالف')}
    ${t.members.map((id,i)=>{
      const p=player(s,id);
      return `<div class="ta-roster">
        <div class="ta-avatar ${i===0?'ta-gold':''}">${icon(i?'user-round':'crown',22)}</div>
        <div><div class="row ta-line"><strong>${esc(p.name)}</strong>${champion(p)}
          <small class="ta-kicker">${i?'عضو':'القائد'} ${id===s.me?'· أنت':''}</small></div>
          <small class="muted">${esc(p.city)} · ${era(p.era)}</small>
        </div>
        <b class="ta-gold">${p.rating}</b>
      </div>`;
    }).join('') || empty('لا يوجد أعضاء حاليًا')}
    ${frozenChanged ? empty('تشكيلة الموسم عند الاعتماد · '+t.frozen.map(id=>esc(player(s,id)?.name)).join('، ')) : ''}
    ${mine && t.locked ? `<div class="ta-lock">${icon('shield-check',20)}ثُبّتت العضوية والحماية الخارجية حتى نهاية المشاركة.</div>` : ''}
    ${mine && t.protectedUntil>s.now ? `<div class="ta-lock">${icon('shield-check',20)}باقي الحماية الإضافية <b dir="ltr" data-until="${t.protectedUntil}"></b></div>` : ''}
  </section>`;
}

function record(s,t) {
  const history = (s.history||[]).filter(h=>h.teams.some(team=>team.id===t.id));
  const games = s.matches.filter(m=>m.a===t.id || m.b===t.id);
  return `<section class="panel stack">
    ${title('swords','مواجهات الموسم')}
    ${games.map(m=>{
      const rival = team(s,m.a===t.id ? m.b : m.a);
      const result = m.winner ? (m.winner===t.id?'فوز':'خسارة') : m.status==='live'?'مباشر':m.status==='paused'?'متوقفة':date(m.startAt)+' · '+time(m.startAt);
      return `<button class="between ta-record" data-go="battle/${m.id}"><span class="row">${crest(rival,32)}${esc(rival.name)}</span><small>${result}</small>${icon('chevron-left',16)}</button>`;
    }).join('') || empty('تظهر المواجهات عند سحب الخصم.')}
    ${title('trophy','سجل المشاركات')}
    ${history.map(h=>{
      const entry = h.teams.find(x=>x.id===t.id);
      return `<button class="between ta-record" data-go="history/${h.id}"><span>${esc(h.name)}<small class="muted">${entry.members.map(p=>esc(p.name)).join(' · ')}</small></span><span class="ta-gold">${h.champion===t.id?'بطل الجوف':h.runnerUp===t.id?'الوصيف':'مشارك'}</span></button>`;
    }).join('') || empty('بعد التتويج تُحفظ أسماء اللاعبين وإنجازاتهم في سجل الأبطال.')}
  </section>`;
}

export function teamChat(s) {
  if (!myTeam(s)) return '';
  return `<section class="panel ta-chat stack">
    ${title('lock-keyhole','محادثة خاصة')}
    <div id="ta-messages" aria-live="polite">
      ${s.allianceChat.map((m,i)=>`<article class="${m.by===s.me?'ta-own':''}">
        <small class="between"><b>${esc(player(s,m.by)?.name)}</b><time>${time(m.at)}</time></small>
        <span>${esc(m.text)}</span>
        ${m.target?`<button type="button" data-ping="${i}" class="row ta-ping">${icon('map-pin',15)} ${esc(player(s,m.target)?.city)} ${m.x!=null?`<bdi>(${m.x}, ${m.y})</bdi>`:''}</button>`:''}
      </article>`).join('') || empty('هنا تتفق مع زميلك على الخطة والأهداف.')}
    </div>
    <form id="ta-message" class="row">
      <input id="ta-chat-${s.me}" name="text" required maxlength="200" autocomplete="off" placeholder="اكتب رسالة لزميلك" aria-label="رسالة خاصة">
      <button class="btn gold" aria-label="إرسال">${icon('send',18)}</button>
    </form>
  </section>`;
}

export function mountChat(s,onPing) {
  const form = document.getElementById('ta-message');
  if(!form) return;
  const box = document.getElementById('ta-messages');
  box.scrollTop=box.scrollHeight;
  box.querySelectorAll('[data-ping]').forEach(b=>{
    if(onPing) b.onclick=()=>onPing(s.allianceChat[Number(b.dataset.ping)]);
    else b.disabled=true;
  });
  form.onsubmit=async e=>{
    e.preventDefault();
    const input=form.elements.text;
    const text=input.value.trim();
    if(!text) return;
    input.value='';
    const state = await act('teamChat',{text});
    const next = document.getElementById(input.id);
    if(next && !state && !next.value) next.value=text;
    next?.focus({preventScroll:true});
  };
}

const upload = {img:'', clear:false}; // a picture picked on this phone, kept across redraws until it is sent
// the phone makes the picture small (128 px, cut to a square) before it is sent: a few kilobytes, like the ready crests' cell
function shrink(file) {
  return new Promise((done,fail)=>{
    const url=URL.createObjectURL(file), img=new Image();
    img.onload=()=>{
      const c=document.createElement('canvas'), n=128; c.width=c.height=n;
      const side=Math.min(img.width,img.height), g=c.getContext('2d');
      g.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,n,n);
      URL.revokeObjectURL(url);
      for (const [type,q] of [['image/webp',.82],['image/webp',.6],['image/jpeg',.8],['image/jpeg',.6],['image/jpeg',.4]]) {
        const out=c.toDataURL(type,q);
        if (out.startsWith('data:'+type) && out.length<=15500) return done(out);
      }
      fail(Error('الصورة كبيرة، جرّب صورة ثانية'));
    };
    img.onerror=()=>{URL.revokeObjectURL(url);fail(Error('ما قدرت أفتح الصورة'))};
    img.src=url;
  });
}
const colorNames = ['أخضر','أحمر','أزرق','ذهبي','بنفسجي','فيروزي','نحاسي','فحمي'];
const crestNames = ['صقر','أسد','ذئب','حصان','أفعى','فهد','نمر','صقر فيروزي','تنين','غزال','فارس','عقرب','قرش','عنقاء','سيوف','دب'];
const flagColors = ['أخضر','أبيض','أحمر','أسود','أزرق','ذهبي','بنفسجي','فيروزي','بني','برتقالي'];
const options = (list,selected) => list.map(([k,v])=>`<option value="${k}" ${k===selected?'selected':''}>${esc(v)}</option>`).join('');
function editor(p,t) {
  const f = t?.flag || {c1:FLAG_COLORS[4],c2:FLAG_COLORS[5],pat:'frame',em:'eagle'};
  const colors = FLAG_COLORS.map((v,i)=>[v,flagColors[i]]);
  const activeColor = t?.color || ALLY_COLORS[3];
  const palette = [...new Set([...ALLY_COLORS,activeColor])];
  const key = (t?.id||'new')+'-'+p.id;
  return `<form class="ta-design stack" id="ta-identity" data-edit="${t?'true':'false'}">
    <label>اسم التحالف<input id="ta-name-${key}" required name="name" minlength="2" maxlength="24" value="${esc(t?.name)}" placeholder="اكتب اسمًا مميزًا"></label>
    <label>الوصف <span class="muted">اختياري</span><input id="ta-desc-${key}" name="description" maxlength="100" value="${esc(t?.description)}" placeholder="عبارة قصيرة عن الفريق"></label>
    <fieldset><legend>الشعار</legend><div class="ta-logos">
      ${crestNames.map((label,i)=>`<label title="${label}">
        <input type="radio" name="crest" value="${i}" aria-label="${label}" id="ta-crest-${key}-${i}" ${i===(t?.crest||0)%16?'checked':''}>
        ${crest({crest:i},42)}
      </label>`).join('')}
    </div></fieldset>
    <fieldset><legend>أو ارفع شعارك من جوالك</legend>
      <div class="row ta-upload">
        <span class="ta-up-prev" id="ta-up-prev">${upload.img ? crest({img:upload.img},56) : t?.img ? crest(t,56) : icon('shield',56)}</span>
        <label class="btn small">${icon('plus',15)} اختر صورة<input type="file" accept="image/*" id="ta-file" hidden></label>
        ${upload.img || t?.img ? `<button type="button" class="btn small" id="ta-up-clear">إزالة الصورة</button>` : ''}
      </div>
      <small class="muted">${t?.imgState==='pending' && !upload.img ? 'شعارك المرفوع بانتظار موافقة المطور، وبعدها يشوفه الكل.'
        : t?.imgState==='no' && !upload.img ? 'المطور ما اعتمد الصورة، ويظهر شعارك الجاهز.'
        : 'المطور يراجع الصورة قبل ما تظهر للناس، وتنعرض بنفس حجم الشعارات الجاهزة. لين يعتمدها يظهر الشعار اللي اخترته فوق.'}</small>
    </fieldset>
    <fieldset><legend>لون التحالف على الخريطة</legend><div class="ta-palette">
      ${palette.map((color,i)=>`<label title="${colorNames[i]||'اللون الحالي'}">
        <input type="radio" name="color" id="ta-color-${key}-${i}" aria-label="${colorNames[i]||'اللون الحالي'}" value="${color}" ${color===activeColor?'checked':''}>
        <span style="background:${color}"></span>
      </label>`).join('')}
    </div></fieldset>
    <div class="row ta-flag">
      <div id="ta-flag">${flagSvg(f,87)}</div>
      <div class="ta-selects">
        ${[['pat','شكل العلم',FLAG_PATTERNS],['em','رمز العلم',FLAG_EMBLEMS],['c1','اللون الأول',colors],['c2','اللون الثاني',colors]].map(([name,label,list])=>`
          <label>${label}<select id="ta-${name}-${key}" name="${name}">${options(list,f[name])}</select></label>`).join('')}
      </div>
    </div>
    <small class="muted ta-license">رسوم الأعلام من game-icons.net بقلم Lorc وDelapouite بترخيص
      <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">CC BY 3.0</a>
    </small>
    <button class="btn gold">${t?'حفظ الهوية':'إنشاء التحالف'}</button>
  </form>`;
}

function invitation(s,t) {
  if (!open(s) || t.members.length!==1 || t.locked || myTeam(s) || !s.me) return '';
  if (s.myOffers.includes(t.id)) return `<div class="row ta-line">${button('teamJoin','قبول الدعوة',t.id,'gold small')}${button('teamDecline','رفض',t.id,'small')}</div>`;
  if (s.myApplications.includes(t.id)) return button('teamCancel','سحب الطلب',t.id,'small');
  return button('teamRequest','طلب انضمام',t.id,'small');
}

// «خانه البطوله يادخل عليها تقول له انشأ تحالفك ثم افتح البطولة» (the owner, 18 Dec 2026): before the payment is confirmed
function locked(s,p) {
  const offers = s.teams.filter(t=>s.myOffers.includes(t.id) && t.members.length===1 && !t.locked);
  // an invitation first: the invited one joins free
  return `${offers.length ? `<section class="panel stack">${title('users','دعوات وصلتك')}
      ${offers.map(t=>`<div class="ta-join">
        <button class="row" data-go="team/${t.id}">${crest(t,42)}<span><strong>${esc(t.name)}</strong><small>${memberNames(s,t)}</small></span></button>
        <div class="row ta-line">${button('teamJoin','انضم',t.id,'gold small')}${button('teamDecline','رفض',t.id,'small')}</div>
      </div>`).join('')}</section>` : ''}
    <section class="panel stack ta-lock">
      <img src="./cup.webp" alt="" class="ta-lock-cup">
      <h3>أنشئ تحالفك ثم افتح البطولة</h3>
      <ol class="ta-steps">
        <li>اضغط «أنشئ تحالفك» وادخل بوت التلقرام</li>
        <li>اكتب اسم ديرتك هناك: <b>«${esc(p.city)}»</b></li>
        <li>ادفع رسوم إنشاء التحالف</li>
        <li>بعد ما يتأكد الدفع تنفتح لك صفحة تحالفك: اسمه وشعاره ودعوة عضوك</li>
      </ol>
      <a class="btn gold ta-pay" href="${esc(s.payBot)}" target="_blank" rel="noopener noreferrer">${icon('send',18)} أنشئ تحالفك</a>
      <small class="muted">عندك دعوة من تحالف؟ تنضم له بدون دفع.</small>
      ${s.admin ? `<button type="button" class="btn small" data-go="admin/pay">${icon('hand-coins',15)} أنت المطور: أكّد الدفع من غرفة التحكم</button>` : s.dev ? `<small class="ta-dev">${icon('hand-coins',15)} أنت المطور: أكّد دفعك من لوحة التحكم ← 🏆 البطولة</small>` : ''}
    </section>`;
}
function freeAgent(s,p) {
  if (!p) return `<section class="panel stack">${title('user-round','وضع المشاهدة')}
    ${empty(s.admin?'اختر لاعبًا من القائمة لتكوين تحالف أو فتح محادثته الخاصة.':'صفحة التحالفات تعرض لك الترتيب والفرق والمواجهات.')}
    ${link('teams','استعراض التحالفات')}
  </section>`;
  if (!s.allyPaid) return locked(s,p);
  if (!open(s) || p.era<minEra(s)) return `<section class="panel stack">${empty(!open(s)?'تكوين التحالفات متوقف مؤقتًا.':'المشاركة تبدأ من مرحلة '+era(minEra(s))+'.')}${link('teams','التحالفات')}</section>`;
  const vacancy = s.teams.filter(t=>t.members.length===1 && !t.locked && s.myOffers.includes(t.id))
    .sort((a,b)=>Number(s.myOffers.includes(b.id))-Number(s.myOffers.includes(a.id)));
  return `<div class="ta-columns">
    <div class="stack">
      <section class="panel stack">
        ${title('users','الدعوات والمقاعد المتاحة')}
        ${vacancy.map(t=>`<div class="ta-join">
          <button class="row" data-go="team/${t.id}">${crest(t,42)}<span><strong>${esc(t.name)}</strong><small>${memberNames(s,t)}</small></span></button>
          ${invitation(s,t)}
        </div>`).join('') || empty('✓ دفعت. سمّ تحالفك واختر شعاره، وبعدها ادعُ عضوك.')}
        ${link('teams','استعراض التحالفات')}
      </section>
      <section class="panel stack">
        ${title('shield-check','شروط المشاركة')}
        ${s.real ? empty('تدفع وتسوي تحالفك، ويدخل البطولة على طول. تقدر تدعو صاحبك ينضم لك، وإذا ما دعيت أحد تشارك بروحك. قبل القرعة يقفل التسجيل ويثبت الأعضاء.') :
          empty(`قائد وعضو آخر من مرحلة ${era(minEra(s))} فما فوق. عند إغلاق التسجيل يثبّت الخادم الأعضاء والتصنيف حتى انتهاء المشاركة.`) +
        empty(s.phase==='registration'?'التسجيل مفتوح الآن. سجّل تحالفك بعد اكتمال العضوين.':s.phase==='alliances'?'يمكنك تجهيز فريقك قبل فتح التسجيل.':'أُغلق تسجيل هذا الموسم. يمكنك تكوين تحالف استعدادًا للموسم المقبل.')}
      </section>
    </div>
    <section class="panel stack">${title('shield','تأسيس تحالف')}${editor(p)}</section>
  </div>`;
}

function controls(s,t) {
  if (t.locked) return '';
  const lead = t.members[0]===s.me;
  const free = freePlayers(s);
  const canInvite = lead && open(s) && t.members.length===1;
  const canRegister = lead && s.phase==='registration' && !t.frozen;
  const invitee = player(s,s.allianceInvites[0]);
  return `<section class="panel stack">
    ${title('users','إدارة التحالف')}
    ${canInvite ? `
      <div class="stack">
        ${s.allianceRequests.map(id=>`<div class="ta-join">
          <strong>طلب من ${esc(player(s,id).name)}</strong>
          <div class="row">${button('teamAccept','قبول',id,'small gold')}${button('teamReject','رفض',id,'small')}</div>
        </div>`).join('')}
        ${free.length ? `<form id="ta-invite" class="row">
          <select id="ta-player-${t.id}" name="player" aria-label="اختر لاعبًا">
            ${options(free.map(p=>[p.id,p.name+' · '+p.city]),invitee?.id)}
          </select>
          <button class="btn">${icon('send',16)} دعوة</button>
        </form>` : empty('كل اللاعبين المؤهلين في تحالفات.')}
        ${invitee ? `<div class="ta-join"><span>بانتظار ردّ ${esc(invitee.name)}</span>${s.dev?button('role','تجربة قبول الدعوة',invitee.id,'small'):''}</div>`:''}
      </div>` : ''}
    ${s.real ? (t.excluded ? empty('استبعد المطور التحالف من البطولة.') : t.registered ? empty('✓ تحالفك مشارك في البطولة. انتظر القرعة.') : '') :
      canRegister && t.excluded ? empty('استبعد المطور التحالف من قائمة الموسم.') : canRegister ?
      (t.members.length<2 ? empty('لا يمكن التسجيل قبل اكتمال التحالف.') :
      t.registered ? button('teamWithdraw','سحب التسجيل') : button('teamRegister','التسجيل في الدوري','','gold')) :
      (!lead && !t.registered && s.phase==='registration' ? empty('التسجيل متاح لقائد التحالف.') : '')}
    ${lead && !t.frozen ? `<details class="ta-help"><summary>تعديل هوية التحالف</summary>${editor(player(s,s.me),t)}</details>`:''}
    <div class="row ta-line">
      ${button('teamLeave','مغادرة التحالف','','small danger')}
      ${lead && t.members.length===2 ? button('teamKick','استبعاد العضو','','small danger'):''}
    </div>
  </section>`;
}

function profile(s,t,mine) {
  const active = s.matches.find(m => ['scheduled','paused','live'].includes(m.status) && [m.a,m.b].includes(t.id));
  return `<div class="stack">
    ${mine && t.members.length<2 ? `<div class="ta-wait row">${icon('lock',18)}<span>البطولة تنفتح لك كاملة لما ينضم عضوك. ${t.members[0]===s.me?'ادعُ لاعبًا من «إدارة التحالف» تحت.':''}</span></div>` : ''}
    ${mine && t.imgState==='pending' ? `<div class="ta-note">شعارك المرفوع بانتظار موافقة المطور.</div>` : ''}
    ${badge(s,t)}
    <div class="ta-columns"><div class="stack">
      ${members(s,t,mine)}
      ${!mine ? invitation(s,t) : ''}
      ${mine && active ? link('battle/'+active.id,icon('swords',18)+' '+(active.status==='live'?'دخول غرفة العمليات':'تفاصيل المواجهة'),'gold') : ''}
      ${mine ? controls(s,t) : ''}
      ${mine ? '' : record(s,t)}
    </div><div class="stack">
      ${mine ? teamChat(s)+record(s,t) : `<section class="panel stack">
        ${title('shield','علم التحالف')}
        <div class="ta-fabric">${flagSvg(t.flag,174)}</div>
      </section>`}
    </div></div>
  </div>`;
}

export function render(s,page,id) {
  if(page==='teams') return index(s);
  const mine = myTeam(s);
  const t = page==='team' ? team(s,id) : mine;
  return `<section class="ta stack">
    <div class="between ta-line"><h2 class="page-head">${page==='mine'?'تحالفي':'صفحة التحالف'}</h2>${link('teams','كل التحالفات','small')}</div>
    ${t ? profile(s,t,t===mine) : page==='mine' ? freeAgent(s,player(s,s.me)) : empty('التحالف غير موجود.')}
  </section>`;
}

export function mount(s) {
  const search = document.getElementById('ta-search');
  if(search) {
    const norm = x => x.replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/[ـ\s]/g,'').toLowerCase();
    search.oninput=()=>{
      let shown=0;
      document.querySelectorAll('[data-team-search]').forEach(b=>{
        b.hidden=!norm(b.dataset.teamSearch).includes(norm(search.value));
        if(!b.hidden) shown++;
      });
      document.getElementById('ta-none').hidden=!!shown;
    };
    search.oninput();
  }
  const role = document.getElementById('ta-role');
  if(role) role.onchange = ()=>act('role',{player:role.value||null});
  const form = document.getElementById('ta-identity');
  if(form) {
    const flag=()=>Object.fromEntries(['c1','c2','em','pat'].map(k=>[k,form.elements[k].value]));
    form.onchange=()=>{ document.querySelector('#ta-flag').innerHTML=flagSvg(flag(),87); };
    form.onchange();
    form.onsubmit=async e=>{
      e.preventDefault();
      const vals=Object.fromEntries(new FormData(form));
      const data={name:vals.name,description:vals.description,color:vals.color,crest:Number(vals.crest),flag:flag()};
      if(upload.img) data.upload=upload.img; else if(upload.clear) data.upload=null;
      if(await act(form.dataset.edit==='true'?'teamEdit':'teamCreate',data)) { upload.img=''; upload.clear=false; go('mine'); }
    };
  }
  const file=document.getElementById('ta-file');
  if(file) file.onchange=async()=>{
    const f=file.files?.[0]; if(!f) return;
    try { upload.img=await shrink(f); upload.clear=false; document.getElementById('ta-up-prev').innerHTML=crest({img:upload.img},56); }
    catch(e) { toast(e.message); }
  };
  const clear=document.getElementById('ta-up-clear');
  if(clear) clear.onclick=()=>{ upload.img=''; upload.clear=true; document.getElementById('ta-up-prev').innerHTML=icon('shield',56); clear.remove(); };
  const invite=document.getElementById('ta-invite');
  if(invite) invite.onsubmit=e=>{
    e.preventDefault();
    act('teamInvite',{player:invite.elements.player.value});
  };
  document.querySelectorAll('[data-ta]').forEach(b=>b.onclick=async()=>{
    const {ta,value}=b.dataset;
    if(['teamLeave','teamKick'].includes(ta) && !confirm('سيتغيّر تشكيل الفريق وتُمسح المحادثة الخاصة. هل تريد المتابعة؟')) return;
    if(ta==='teamWithdraw' && !confirm('هل تريد سحب التسجيل من الموسم؟')) return;
    const after = await act(ta,value ? {player:value,team:value} : {});
    if(after && ['teamJoin','teamLeave','role'].includes(ta)) go('mine');
  });
  mountChat(s);
}
