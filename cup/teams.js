import { ALLY_COLORS, FLAG_COLORS, FLAG_PATTERNS, FLAG_EMBLEMS, flagSvg } from './js/jouf.js';
import { act, go, esc, icon, crest, team, player, fmt, time, date, toast } from './ui.js';
import { BADGE_SHAPES, BADGE_PATTERNS, BADGE_RIMS, BADGE_COLORS, BADGE_SYMBOLS, cleanBadge, badgeFrom } from './badge.js';
import { badgeSvg, SYMBOL_ART } from './badge-art.js';

const era = n => n===5 ? 'الحاضرة الكبرى' : 'حاضرة';
const minEra = s => s.settings?.minEra || 4;
const open = s => s.settings?.alliancesOpen !== false;
const myTeam = s => s.teams.find(t=>t.members.includes(s.me));
// the real season: any stage takes part (the owner, 18 Dec 2026: «يشارك اي شخص سوا تحالف يعني دفع وخلص»), as the server's rules say
const freePlayers = s => s.players.filter(p => (s.real || p.era >= minEra(s)) && !s.teams.some(t=>t.members.includes(p.id)));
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

const colorNames = ['أخضر','أحمر','أزرق','ذهبي','بنفسجي','فيروزي','نحاسي','فحمي'];
const flagColors = ['أخضر','أبيض','أحمر','أسود','أزرق','ذهبي','بنفسجي','فيروزي','بني','برتقالي'];
const options = (list,selected) => list.map(([k,v])=>`<option value="${k}" ${k===selected?'selected':''}>${esc(v)}</option>`).join('');
// «تكثر الشعارات ويقدر يخصص الشعار الوانه وتفاصيله» (the owner, 19 Dec 2026): the crest maker, no uploaded pictures
const COLOR_NAMES=['أخضر غامق','أخضر','أخضر فاتح','فيروزي غامق','فيروزي','أزرق غامق','أزرق','بنفسجي غامق','بنفسجي','وردي',
  'أحمر غامق','أحمر','برتقالي غامق','برتقالي','ذهبي غامق','ذهبي','بني','أسود','رمادي','فضي','أبيض'];
const COLOR_ROLES=[['c1','لون الخلفية'],['c2','لون النقش'],['c3','لون الإطار'],['c4','لون الرمز والنجوم']];
let makerTab='sym';
const STAR_NAMES=['بدون نجوم','نجمة','نجمتين','٣ نجوم'];
function badgeOf(form){
  const v=k=>form.elements['b_'+k]?.value;
  return cleanBadge({shape:v('shape'),pat:v('pat'),rim:v('rim'),sym:v('sym'),c1:v('c1'),c2:v('c2'),c3:v('c3'),c4:v('c4'),
    stars:Number(v('stars')),txt:v('txt')||''});
}
const radio=(name,value,on,inner,title,key)=>`<label class="bm-pick" title="${esc(title)}"><input type="radio" name="b_${name}" value="${value}" id="bm-${name}-${key}-${value}" aria-label="${esc(title)}" ${on?'checked':''}>${inner}</label>`;
function makerParts(b,key){
  return {
    sym:`<div class="bm-grid bm-syms">${BADGE_SYMBOLS.map(k=>radio('sym',k,b.sym===k,`<svg viewBox="0 0 512 512" width="34" height="34"><path d="${SYMBOL_ART[k][1]}" fill="currentColor"/></svg><small>${esc(SYMBOL_ART[k][0])}</small>`,SYMBOL_ART[k][0],key)).join('')}</div>`,
    shape:`<h5>الشكل</h5><div class="bm-grid">${BADGE_SHAPES.map(([k,n])=>radio('shape',k,b.shape===k,badgeSvg({...b,shape:k},46)+`<small>${n}</small>`,n,key)).join('')}</div>
      <h5>النقش</h5><div class="bm-grid">${BADGE_PATTERNS.map(([k,n])=>radio('pat',k,b.pat===k,badgeSvg({...b,pat:k},46)+`<small>${n}</small>`,n,key)).join('')}</div>`,
    color:COLOR_ROLES.map(([r,label])=>`<h5>${label}</h5><div class="bm-colors">${BADGE_COLORS.map((c,i)=>radio(r,c,b[r]===c,`<span style="background:${c}"></span>`,label+': '+COLOR_NAMES[i],key)).join('')}</div>`).join(''),
    more:`<h5>الإطار</h5><div class="bm-grid">${BADGE_RIMS.map(([k,n])=>radio('rim',k,b.rim===k,badgeSvg({...b,rim:k},46)+`<small>${n}</small>`,n,key)).join('')}</div>
      <h5>النجوم</h5><div class="bm-grid">${[0,1,2,3].map(n=>radio('stars',n,b.stars===n,badgeSvg({...b,stars:n},46)+`<small>${STAR_NAMES[n]}</small>`,STAR_NAMES[n],key)).join('')}</div>
      <label>حروف على الشعار <span class="muted">اختياري، ٣ حروف بالكثير</span><input name="b_txt" id="bm-txt-${key}" maxlength="3" value="${esc(b.txt)}" placeholder="مثل: جوف"></label>`
  };
}
function badgeMaker(t,key){
  const b=cleanBadge(t?.badge||badgeFrom(Math.floor(Math.random()*500)));
  const parts=makerParts(b,key);
  const tabs=[['sym','الرمز','shield'],['shape','الشكل والنقش','shapes'],['color','الألوان','palette'],['more','التفاصيل','type']];
  return `<fieldset class="bm" data-key="${key}"><legend>شعار التحالف</legend>
    <div class="bm-head"><div class="bm-prev" id="bm-prev">${badgeSvg(b,112)}</div>
      <div class="stack"><small class="muted">صمّم شعارك: اختر الرمز والشكل والألوان. يظهر بالقرعة والمواجهات وكل مكان.</small>
      <button type="button" class="btn small" id="bm-dice">${icon('shuffle',15)} شعار عشوائي</button></div></div>
    <div class="bm-tabs">${tabs.map(([k,n,ic])=>`<button type="button" class="${k===makerTab?'on':''}" data-bm-tab="${k}">${icon(ic,15)} ${n}</button>`).join('')}</div>
    ${tabs.map(([k])=>`<div class="bm-panel" data-bm-panel="${k}" ${k===makerTab?'':'hidden'}>${parts[k]}</div>`).join('')}
  </fieldset>`;
}
function wireMaker(form){
  const box=form.querySelector('.bm'); if(!box) return;
  const key=box.dataset.key;
  const refresh=(all)=>{
    const b=badgeOf(form);
    document.getElementById('bm-prev').innerHTML=badgeSvg(b,112);
    if(all){ // the shape, pattern, rim and star pickers show the crest as it is now
      const parts=makerParts(b,key);
      for(const k of ['shape','more']){
        const panel=box.querySelector(`[data-bm-panel="${k}"]`), txt=panel.querySelector('[name=b_txt]');
        const keep=txt?{v:txt.value,focus:document.activeElement===txt}:null;
        panel.innerHTML=parts[k];
        if(keep){const n=panel.querySelector('[name=b_txt]');n.value=keep.v;if(keep.focus)n.focus();}
      }
    }
  };
  box.addEventListener('change',e=>{ if(e.target.name?.startsWith('b_')) refresh(true); });
  box.addEventListener('input',e=>{ if(e.target.name==='b_txt') refresh(false); });
  box.querySelectorAll('[data-bm-tab]').forEach(b=>b.onclick=()=>{
    makerTab=b.dataset.bmTab;
    box.querySelectorAll('[data-bm-tab]').forEach(x=>x.classList.toggle('on',x===b));
    box.querySelectorAll('[data-bm-panel]').forEach(p=>p.hidden=p.dataset.bmPanel!==makerTab);
  });
  document.getElementById('bm-dice').onclick=()=>{
    const r=badgeFrom(Math.floor(Math.random()*5000)), txt=form.elements.b_txt?.value||'';
    for(const [k,v] of Object.entries({...r,txt})){
      if(k==='txt'){ if(form.elements.b_txt) form.elements.b_txt.value=v; continue; }
      const el=form.querySelector(`input[name="b_${k}"][value="${v}"]`); if(el) el.checked=true;
    }
    refresh(true);
  };
}
function editor(p,t) {
  const f = t?.flag || {c1:FLAG_COLORS[4],c2:FLAG_COLORS[5],pat:'frame',em:'eagle'};
  const colors = FLAG_COLORS.map((v,i)=>[v,flagColors[i]]);
  const activeColor = t?.color || ALLY_COLORS[3];
  const palette = [...new Set([...ALLY_COLORS,activeColor])];
  const key = (t?.id||'new')+'-'+p.id;
  return `<form class="ta-design stack" id="ta-identity" data-edit="${t?'true':'false'}">
    <label>اسم التحالف<input id="ta-name-${key}" required name="name" minlength="2" maxlength="24" value="${esc(t?.name)}" placeholder="اكتب اسمًا مميزًا"></label>
    <label>الوصف <span class="muted">اختياري</span><input id="ta-desc-${key}" name="description" maxlength="100" value="${esc(t?.description)}" placeholder="عبارة قصيرة عن الفريق"></label>
    ${badgeMaker(t,key)}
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
    <small class="muted ta-license">رسوم الشعارات والأعلام من game-icons.net بقلم Lorc وDelapouite بترخيص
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
  if (!open(s) || (!s.real && p.era<minEra(s))) return `<section class="panel stack">${empty(!open(s)?'تكوين التحالفات متوقف مؤقتًا.':'المشاركة تبدأ من مرحلة '+era(minEra(s))+'.')}${link('teams','التحالفات')}</section>`;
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
        </form>` : empty(s.real?'ما فيه لاعب بدون تحالف الحين. اللي يفتح اللعبة يطلع لك هنا وتقدر تدعوه.':'كل اللاعبين المؤهلين في تحالفات.')}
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
    ${mine && t.members.length<2 ? (s.real ? (t.members[0]===s.me && !t.locked ? `<div class="ta-wait row">${icon('users',18)}<span>تحالفك مشارك ولو كنت بروحك. تبي معك أحد؟ ادعُه من «إدارة التحالف» تحت.</span></div>` : '')
      : `<div class="ta-wait row">${icon('lock',18)}<span>البطولة تنفتح لك كاملة لما ينضم عضوك. ${t.members[0]===s.me?'ادعُ لاعبًا من «إدارة التحالف» تحت.':''}</span></div>`) : ''}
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
    wireMaker(form);
    form.onsubmit=async e=>{
      e.preventDefault();
      const vals=Object.fromEntries(new FormData(form));
      const data={name:vals.name,description:vals.description,color:vals.color,badge:badgeOf(form),flag:flag()};
      if(await act(form.dataset.edit==='true'?'teamEdit':'teamCreate',data)) go('mine');
    };
  }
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
