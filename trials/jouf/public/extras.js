import {act,esc,icon,crest,team,player,fmt,time,date,clock} from './ui.js';

// Admin and battle import these widgets without going through the extras route.
if (!document.getElementById('css-extras')) {
  const style = document.createElement('link');
  style.id = 'css-extras';
  style.rel = 'stylesheet';
  style.href = 'extras.css';
  document.head.append(style);
}
const appealStatus = {waiting:'اعتراضك قيد المراجعة',accept:'قُبل الاعتراض للمراجعة الفنية',reject:'رُفض الاعتراض'};
const number = n => fmt(Math.round(n || 0));
const percent = n => n == null ? '—' : n + '٪';
const ranks = ['البطل','الوصيف','نصف النهائي'];
const heading = (symbol,title) => `<h3 class="ex-title">${icon(symbol,19)}${esc(title)}</h3>`;
const note = text => `<div class="ex-note">${text}</div>`;
const stamp = at => date(at) + ' · ' + time(at);
const matchName = (s,m) => [m.a,m.b].map(id => esc(team(s,id)?.name)).join(' × ');
const clockText = ms => ms == null ? '—' : `<bdi>${clock(ms)}</bdi>`;
const panel = (symbol,title,body) => `<section class="panel ex-panel">${heading(symbol,title)}${body}</section>`;
const cards = entries => `<div class="ex-metrics">${entries.map(([name,value]) =>
  `<div><span>${name}</span><b>${value}</b></div>`).join('')}</div>`;
const route = (url,label,style='') =>
  `<button type="button" class="btn small ${style}" data-go="${esc(url)}">${label}</button>`;
const action = (name,label,payload,style='') =>
  `<button type="button" class="btn small ${style}" data-ex="${name}" data-body="${esc(JSON.stringify(payload))}">${label}</button>`;
const page = (title,body) => `<div class="stack ex-page"><h1 class="page-head">${title}</h1>${body}</div>`;
const roundName = (s,m) => esc(s.rounds.find(r => r.id === m.round)?.name || '');

// Embedded in the match screen as well as the predictions page.
export function prediction(s,m) {
  const poll = s.forecasts[m.id];
  if (!poll) return '';
  const votes = poll.a + poll.b, a = votes ? Math.round(100 * poll.a / votes) : 0;
  const side = (id,n) => {
    const t = team(s,id), active = poll.mine === id;
    return `<button class="ex-option ${active ? 'picked':''}" data-ex="predict"
      data-body="${esc(JSON.stringify({match:m.id,team:id}))}" type="button"
      aria-pressed="${active}" ${poll.open ? '' : 'disabled'}>
      ${crest(t,51)}<b>${esc(t.name)}</b>
      <strong>${votes ? n+'٪':'—'}</strong>
      ${active ? '<span>'+icon('check',15)+' توقعك</span>':''}</button>`;
  };
  const after = m.winner && poll.mine ? (poll.mine === m.winner ? 'توقع صحيح · 10 نقاط' : 'توقع غير صحيح')
    : poll.open ? 'تقدر تغيّر اختيارك حتى البداية' : 'أُغلق التصويت';
  return `<section class="panel ex-panel ex-poll">
    <div class="between"><b>${roundName(s,m)}</b><span class="ex-note">${stamp(m.startAt)}</span></div>
    <div class="ex-duo">${side(m.a,a)}${side(m.b,100-a)}</div>
    <div class="ex-track">${votes ? '<i style="width:'+a+'%"></i>':''}</div>
    <div class="between"><span>${number(votes)} توقع</span><span class="ex-note">${after}</span></div>
    </section>`;
}

function predictions(s) {
  const ordered = [...s.matches].sort((a,b) =>
    Number(s.forecasts[b.id].open) - Number(s.forecasts[a.id].open) ||
    (s.forecasts[a.id].open ? a.startAt-b.startAt : b.startAt-a.startAt));
  const board = s.predictors.map((p,i) => `<div class="ex-line">
    <span class="ex-rank">${i+1}</span><div class="ex-elastic"><b>${esc(p.name)}</b>
    ${note(p.correct+' من '+p.total)}</div><strong>${p.points} نقطة</strong>
    ${p.correct ? icon(p.correct >= 5 ? 'trophy' : p.correct >= 3 ? 'medal' : 'star',17) : ''}</div>`).join('');
  return page('توقعات الجمهور',`<div class="ex-split"><div class="stack">
    ${panel('target','من تتوقع يتأهل؟',note('توقّع الفائز في كل مواجهة. كل إجابة صحيحة تكسبك 10 نقاط، وتترتّب الأسماء المتعادلة بحسب الدقة. لا توجد مراهنات.')+
      cards([['نقاطك',s.myForecasts?.points || 0],['إجابات صحيحة',s.myForecasts?.correct || 0],['تصويت مفتوح',ordered.filter(m=>s.forecasts[m.id].open).length]]))}
    ${ordered.length ? ordered.map(m => prediction(s,m)).join('') :
      panel('clock','بانتظار المواجهات',note('يفتح التصويت بعد تحديد الخصوم والمواعيد.')+route('draw','تابع القرعة'))}
    </div>${panel('medal','أفضل المتوقّعين',board || note('سيظهر الترتيب بعد انتهاء أول مواجهة عليها توقعات.'))}</div>`);
}

export function chat(s,m) {
  const c = s.chatState;
  const closed = c.paused || c.mutedUntil > s.now;
  const announce = m.winner ? 'انتهت المواجهة بفوز '+ esc(team(s,m.winner).name)
    : m.status === 'scheduled' ? 'قبل المواجهة · '+stamp(m.startAt)
    : m.status === 'paused' ? 'توقّفت المواجهة مؤقتًا'
    : 'بدأت المواجهة · ' + m.loss.map(percent).join(' / ');
  return panel('messages-square','شات الجمهور',
    `<div class="ex-notice">${announce}</div>
    ${closed ? note(c.paused ? 'أوقفت الإدارة المحادثة مؤقتًا' : 'يمكنك الكتابة مجددًا عند '+stamp(c.mutedUntil)) :
      `<form class="ex-input" data-ex-chat="${esc(m.id)}">
        <input type="text" name="text" autocomplete="off" id="ex-text-${esc(m.id)}" maxlength="200" required
          aria-label="رسالة للجمهور" placeholder="شجّع فريقك…">
        <button class="btn gold" aria-label="إرسال">${icon('send',17)}</button>
      </form>`}
    ${m.status === 'scheduled' ? '' : c.appeal ? note(appealStatus[c.appeal]) :
      `<details class="ex-detail"><summary>${icon('flag',15)} اعتراض على المواجهة</summary>
        ${note('تصل رسالتك لإدارة البطولة فقط. يُسمح باعتراض واحد لكل مواجهة.')}
        <form class="ex-input" data-ex-appeal="${esc(m.id)}">
          <input id="ex-appeal-${esc(m.id)}" name="text" maxlength="200" required placeholder="اشرح المشكلة" aria-label="سبب الاعتراض">
          <button class="btn">إرسال</button>
        </form></details>`}
    <div class="ex-chat">${c.lines.map(line => `<div class="ex-entry">
      <div class="between"><strong>${esc(line.name)}</strong><span class="row">${time(line.at)}
      ${line.mine ? 'أنت' : action('report',icon('flag',14)+' بلاغ',{id:line.id,match:m.id})}</span></div>
      <div dir="auto">${esc(line.text)}</div></div>`).join('') || note('كن أول من يشجّع في هذه المواجهة.')}</div>`);
}

function statistics(s,id) {
  const isPlayers = id === 'players', totals = s.stats.totals;
  const entries = isPlayers ? s.stats.players : s.stats.teams;
  const summary = cards([['مواجهات مكتملة', totals.matches], ['صواريخ',number(totals.missiles)],
    ['اعتراضات',number(totals.intercepts)], ['نسبة الدفاع',percent(totals.defense)],
    ['طلعات جوية',number(totals.air)], ['هجمات بحرية',number(totals.navy)]]);
  const rows = entries.map((p,i) => {
    const t = team(s,p.team || p.id);
    return `<details class="ex-detail">
      <summary>
        <span class="ex-rank">${i+1}</span>${crest(t,39)}
        <div class="ex-elastic"><b>${esc(p.name)}</b>${note(isPlayers ? esc(t.name) : p.wins+p.losses+' مواجهة')}</div>
        <div><b>${p.wins} / ${p.losses}</b>${note('فوز / خسارة')}</div>
        <div><b>${p.damage}</b>${note('نقاط الضرر')}</div>${icon('chevron-down',16)}
      </summary>
      ${cards([['الإطلاقات',number(p.shots)],['الصواريخ',number(p.missiles)],['الضربات المؤثرة',number(p.hits)],
        ['دقة الهجوم',percent(p.accuracy)],['الاعتراضات',number(p.intercepts)],['نسبة الدفاع',percent(p.defense)],
        ['الطلعات الجوية',number(p.air)],['الهجمات البحرية',number(p.navy)],...(p.spent == null ? [] : [['الإنفاق العسكري',number(p.spent)+' ر.س']]),
        ['وقت المواجهات',clockText(p.duration)],['أسرع فوز',clockText(p.fastest)],['أكبر عودة',p.comeback+' نقطة']])}
      ${route('team/'+t.id,'عرض التحالف')}</details>`;
  }).join('');
  return page('إحصائيات الموسم',`<section class="panel ex-panel">${summary}</section>
    <section class="panel ex-panel">
      <div class="row">${route('stats','التحالفات',isPlayers?'':'gold')}${route('stats/players','اللاعبون',isPlayers?'gold':'')}</div>
      ${note('يُحدّث الترتيب بعد نهاية كل مواجهة بحسب الانتصارات ثم الضرر المحتسب. اختر اسمًا للتفاصيل.')}
      <div>${rows || note('لم تُسجّل أي مشاركة بعد.')}</div>
    </section>`);
}

function awardList(awards) {
  return `<div class="ex-awards">${awards.map(a => `<div class="ex-award">
    <span>${icon(a.icon,24)}</span><div><b>${esc(a.label)}</b>
    <strong>${a.winner ? esc(a.winner) + ' · ' + esc(a.value) : 'بانتظار استيفاء المعيار'}</strong>
    ${note(esc(a.criterion))}</div></div>`).join('')}</div>`;
}

function podium(s) {
  return `<div class="ex-podium">${s.rewards.map((r,i) => {
    const winners = s.places.filter(p => p.rank === i).map(g => {
      const t = team(s,g.team);
      const members = s.players ? g.players.map(id => player(s,id)) : t.members;
      return `<div class="ex-winner">${crest(t,38)}
        <div><b>${esc(t.name)}</b>
          <div>${members.map(p => '<span>'+icon('medal',13)+esc(p.name)+'</span>').join('')}</div>
        </div></div>`;
    });
    return `<article>${icon(i ? 'medal':'trophy',34)}<h3>${esc(r.title)}</h3>
      <div class="ex-tagline">${s.real ? 'اللقب جنب اسمه بالشات والخريطة:' : 'اللقب:'} <span class="cup-title t${i}">${i ? '🏅' : '🏆'} ${esc(r.badge)}${s.no ? ' ' + Number(s.no).toLocaleString('ar-EG') : ''}</span></div>
      <strong>${number(r.money)} ريال</strong><b>${number(r.dinar)} دينار الجوف</b>
      ${winners.join('')}
    </article>`;
  }).join('')}</div>`;
}

function awardsPage(s) {
  return page('جوائز البطولة',podium(s) +
    note(s.paid ? 'تم الصرف في حسابات التجربة فقط.' :
      'هذه أرقام مقترحة لكل لاعب، ويشترك الخاسران في نصف النهائي بالمكافأة نفسها. تنتظر القيم اعتماد المطوّر.') +
    panel('star',s.champion ? 'جوائز الموسم' : 'المرشّحون لجوائز الموسم',
      note('تُحتسب المواجهات المكتملة فقط. لا تتكرر النقاط عند إصلاح نفس الضرر ثم قصفه مجددًا.') + awardList(s.awards)));
}

function history(s,id) {
  const h = s.history.find(e => e.id === id);
  if (!h) {
    const seasons = s.history.map(item => {
      const t = team(item,item.champion), runner = team(item,item.runnerUp);
      return `<button type="button" class="panel ex-season" data-go="history/${esc(item.id)}">
        ${crest(t,58)}<div class="ex-elastic"><b>${esc(item.name)} · ${esc(t.name)}</b>
        ${note('الوصيف '+esc(runner.name)+' · '+item.teams.length+' تحالف')}</div>
        <span class="ex-note">${date(item.at)}</span>${icon('trophy',23)}</button>`;
    }).join('');
    return page('سجل الأبطال',seasons || panel('history','في انتظار أول بطل',
      note('ستظهر هنا أسماء الأبطال وتشكيلة كل تحالف ونتائج جميع الأدوار بعد التتويج.')+route('bracket','شجرة البطولة')));
  }
  const t = team(h,h.champion);
  const rounds = h.rounds.map(r => {
    const names = ids => ids.map(id => esc(team(h,id).name)).join('، ');
    return `<details class="ex-detail"><summary><b class="ex-elastic">${esc(r.name)}</b>${icon('chevron-down',16)}</summary>
      ${r.byes.length ? note('تأهل مباشر · '+names(r.byes)) : ''}
      ${note('ترتيب السحب · '+names(r.picks.map(p=>p.team)))}
      ${h.matches.filter(m=>m.round===r.id).map(m=>`<div class="ex-entry">
        <strong>${matchName(h,m)}</strong>${note(stamp(m.startAt)+' · مؤشرا الخسارة '+m.loss.map(percent).join(' / '))}
        <b>فاز ${esc(team(h,m.winner).name)}</b> · ${esc(m.reason)}</div>`).join('')}</details>`;
  }).join('');
  const moments = (h.highlights || []).map(e => {
    const m = h.matches.find(m => m.id === e.match);
    const label = e.type === 'hit' ? 'ضربة مؤثرة · '+percent(e.value) : 'دفعة اعتراض · '+e.value+' مقذوفات';
    return `<div class="ex-entry"><b>${label}</b>${note(matchName(h,m)+' · '+stamp(e.at))}</div>`;
  }).join('');
  const best = [...h.matches].sort((a,b) => b.comeback-a.comeback)[0];
  const teams = h.teams.map(t => `<div class="ex-line">${crest(t,38)}
    <div class="ex-elastic"><b>${esc(t.name)}</b>${note(t.members.map(p=>esc(p.name)).join(' • '))}</div>
    <strong>${t.rating}</strong></div>`).join('');
  return page(esc(h.name),`<div>${route('history','كل المواسم')}</div>
    <section class="panel ex-panel">
      <div class="row">${crest(t,58)}<div><h2>${esc(t.name)}</h2>
        ${note(t.members.map(p=>esc(p.name)+' · '+esc(p.city)).join(' / '))}</div></div>
      ${cards([['الوصيف',esc(team(h,h.runnerUp).name)],['مواجهات',h.matches.length],['فرق',h.teams.length],
        ['اعتراضات',number(h.totals.intercepts)],['طلعات جوية',h.totals.air],['هجمات بحرية',h.totals.navy]])}
      ${best?.comeback > 0 ? note('أكبر عودة · '+matchName(h,best)+' بعد تأخر '+best.comeback+' نقطة') : ''}
    </section>
    ${moments ? panel('flame','من أبرز اللحظات المسجّلة',moments) : ''}
    ${h.paidAt ? podium(h)+note('صُرفت المكافآت التجريبية · '+stamp(h.paidAt)) : ''}
    <div class="grid2">${panel('swords','القرعة والنتائج',rounds)}${panel('users','التشكيلات',teams)}</div>
    ${panel('star','جوائز الموسم',awardList(h.awards))}`);
}

export function render(s,page,id) {
  return ({stats:statistics,awards:awardsPage,predictions,history})[page](s,id);
}

export function moderation(s) {
  if (!s.admin) return '';
  const x = s.moderation;
  const which = id => matchName(s,s.matches.find(m=>m.id===id));
  const line = (row,report) => {
    const decide = (decision,reason) => action('moderate',reason,{id:row.id,reason,decision});
    return `<div class="ex-entry">
      <b>${esc(row.name)}</b> · ${time(row.at)}${note(which(row.match))}
      <div dir="auto">${esc(row.text)}</div>
      <div class="row">${report ? decide('keep','حفظ البلاغ') : ''}
      ${decide('hide','إخفاء الرسالة') + (row.muted ? decide('unmute','إلغاء الكتم') : decide('mute','إخفاء وكتم 10 د'))}</div>
    </div>`;
  };
  const controls = [...s.matches].reverse().map(m => {
    const reason = x.paused[m.id] ? 'فتح المحادثة' : 'إيقاف المحادثة';
    return `<div class="ex-line"><div class="ex-elastic">${matchName(s,m)}${note(roundName(s,m))}</div>
      ${action('moderate',reason,{match:m.id,decision:'toggle',reason})}</div>`;
  }).join('');
  return `<div class="stack">
    ${panel('flag','اعتراضات المواجهات',x.appeals.map(a => `<div class="ex-entry">
      <b>${esc(a.name)}</b> · ${time(a.at)}${note(which(a.match))}
      <div dir="auto">${esc(a.text)}</div>
      ${a.decision ? note(appealStatus[a.decision]) : '<div class="row">'+
        action('moderate','قبول للمراجعة الفنية',{id:a.id,decision:'accept',reason:'مراجعة فنية للاعتراض'})+
        action('moderate','رفض',{id:a.id,decision:'reject',reason:'رفض اعتراض المواجهة'})+'</div>'}
      </div>`).join('') || note('لا توجد اعتراضات.'))}
    ${panel('flag','البلاغات المفتوحة',x.reports.map(row => line(row,true)).join('') || note('لا توجد بلاغات معلّقة.'))}
    ${panel('messages-square','آخر رسائل الجمهور',x.latest.map(row => line(row,false)).join('') || note('لا توجد رسائل حتى الآن.'))}
    ${panel('lock','التحكم بالمحادثات','<div class="ex-mod">'+(controls || note('ستظهر المحادثات عند تحديد المواجهات.'))+'</div>')}
  </div>`;
}

export function rewards(s) {
  if (!s.admin) return '';
  const x = s.rewardLedger;
  const field = (i,k,label,cap) => {
    const key = 'ex-'+i+'-'+k;
    return `<label>${label}
      <input id="${key}" name="${key}" required ${s.paid ? 'disabled' : ''}
        ${cap ? 'type="number" inputmode="numeric" min="0" max="'+cap+'"' : 'maxlength="30"'}
        value="${esc(String(s.rewards[i][k] ?? 0))}">
      </label>`;
  };
  const form = `<form id="ex-rewards" class="stack" data-season="${esc(x.archiveId || '')}">
    ${ranks.map((label,i) => `<div class="ex-fields"><b>${label}</b>
      ${field(i,'title','اسم المركز')+field(i,'badge',s.real ? 'اللقب جنب اسمه (ينضاف رقم الموسم)' : 'اللقب')+field(i,'money',s.real ? 'ريال لكل ديرة' : 'ريال لكل لاعب',100000000)+field(i,'dinar',s.real ? 'دينار لكل ديرة' : 'دينار الجوف',10000)+(s.real ? field(i,'pearl','لولو لكل ديرة',100000) : '')}
      </div>`).join('')}
    ${s.paid ? '' : '<button class="btn" type="submit">حفظ القيم</button>'}
    </form>`;
  const orders = s.places.flatMap(g => g.players.filter(id => !s.real || /^u\d+$/.test(id)).map(id => ({id,team:g.team,...s.rewards[g.rank]})));
  const money = orders.reduce((sum,o) => sum+o.money,0), dinars = orders.reduce((sum,o) => sum+o.dinar,0), pearls = orders.reduce((sum,o) => sum+(o.pearl||0),0);
  const sent = o => x.payouts.find(row=>row.id===o.id);
  const review = orders.length ? `${cards([[s.real ? 'ديار' : 'مستحقون',orders.length],['ريالات',number(money)],['دنانير',number(dinars)],...(s.real ? [['لولو',number(pearls)]] : [])])}
    <div>${orders.map(o=>`<div class="ex-line">${crest(team(s,o.team),31)}
      <div class="ex-elastic"><b>${esc(s.real ? player(s,o.id).city || player(s,o.id).name : player(s,o.id).name)}</b>${note(esc(o.title))}</div>
      <div>${number(o.money)} ريال${note(o.dinar+' دينار'+(s.real ? ' · '+number(o.pearl||0)+' لولو' : ''))}</div>
      ${sent(o) ? (sent(o).game && !sent(o).sent ? '<strong>بالطريق…</strong>' : '<strong>وصلت</strong>') : ''}</div>`).join('')}</div>
    ${s.paid ? note('صُرفت المكافآت مرة واحدة · '+stamp(x.payouts[0].at)) :
      '<button class="btn gold" type="submit" form="ex-rewards" name="pay">'+(s.real ? 'اعتماد وصرف الجوائز في ديارهم' : 'اعتماد وصرف جوائز التجربة')+'</button>'}`
    : note(s.real ? 'تطلع هنا ديار البطل والوصيف ونصف النهائي أول ما يخلص النهائي. التحالفات الوهمية ما تاخذ شي.' : 'تظهر قائمة اللاعبين المستحقين بعد انتهاء النهائي.');
  return `<div class="stack">
    ${panel('trophy',s.real ? 'جوائز نهاية البطولة' : 'جوائز التجربة',note(s.real ? 'حدد كم ياخذ كل ديرة في التحالف: البطل والوصيف ونصف النهائي. تقدر تغيرها لين تضغط «اعتماد وصرف»، وبعدها توصل لديارهم مرة وحدة.' : 'المبالغ المقترحة لكل لاعب من العضوين. يسري التعديل بعد الحفظ داخل التجربة فقط.')+form)}
    ${panel('medal','المستحقون وسجل الصرف',review)}
  </div>`;
}

document.addEventListener('click',e => {
  const el = e.target.closest('[data-ex]');
  if (el) act(el.dataset.ex,JSON.parse(el.dataset.body));
});

document.addEventListener('submit',async e => {
  const form = e.target;
  if (!form.matches('[data-ex-chat],[data-ex-appeal],#ex-rewards')) return;
  e.preventDefault();
  const data = new FormData(form);
  if (form.dataset.exAppeal) {
    await act('report',{match:form.dataset.exAppeal,appeal:true,text:data.get('text')});
    return;
  }
  if (form.dataset.exChat) {
    const text = data.get('text');
    const next = await act('chat',{match:form.dataset.exChat,text});
    const input = document.getElementById('ex-text-'+form.dataset.exChat);
    if (next && input?.value === text) input.value = '';
    return;
  }
  const rewards = ranks.map((_,i) => {
    const field = key => data.get('ex-'+i+'-'+key);
    return {title:field('title'),badge:field('badge'),money:Number(field('money')),dinar:Number(field('dinar')),pearl:Number(field('pearl') ?? 0)};
  });
  const pay = e.submitter?.name === 'pay';
  await act(pay ? 'payRewards' : 'configureRewards',{
    archiveId:form.dataset.season,rewards,
    reason:pay ? 'اعتماد قائمة مستحقي المكافآت' : 'تعديل المكافآت'
  });
});
