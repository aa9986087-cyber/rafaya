// Tournament host tools for the isolated trial. The server enforces permissions,
// draw order, ownership, time and scores. No command targets the live game.
import {go, act, toast, esc, icon, crest, team, player, fmt, time, date, clock} from './ui.js';
import {moderation, rewards} from './extras.js';
import {devConsole, mountConsole} from './console.js';

const roomOnly = /room=1/.test(location.search); // inside the game's control panel: the payments first
const tabs = {
  ...(roomOnly ? {pay:'الدفع والشعارات', room:'اللاعب والتجربة'} : {room:'التجربة', pay:'الدفع والشعارات'}), season:'الموسم', teams:'الفرق', draw:'القرعة',
  matches:'المواجهات', awards:'الجوائز', audience:'الجمهور', audit:'السجل'
};
const tabIcons = {room:'flask-conical',pay:'hand-coins',season:'calendar-days',teams:'users',draw:'shuffle',matches:'swords',awards:'trophy',audience:'megaphone',audit:'history'};
const phases = {
  alliances:'تكوين التحالفات', registration:'التسجيل', waiting:'انتظار القرعة',
  draw:'القرعة', matches:'المواجهات', ceremony:'التتويج'
};
const statuses = {scheduled:'مجدولة', live:'مباشر', paused:'متوقفة', finished:'انتهت'};
const criteria = {
  attack:'الهجوم', defense:'الدفاع', economy:'الاقتصاد',
  civil:'الحضارة والسكان', stock:'المخزون', wins:'الانتصارات'
};
const scenarios = {
  registration:['التسجيل','تكوين التحالفات واعتماد المشاركين','users'],
  draw:['القرعة','اسحب الفرق بنفسك بعد التمهيدي','shuffle'],
  live:['البث المباشر','شغّل مواجهتين وراقب المدن','radio'],
  final:['النهائي','ابدأ المواجهة الأخيرة','swords'],
  ceremony:['التتويج','ارفع الكأس وراجع المستحقين','trophy']
};
const unlocked = s => ['alliances','registration'].includes(s.phase);
const current = s => s.rounds.at(-1);
const stageMatches = s => s.matches.filter(m => m.round === current(s)?.id);
const ongoing = m => m.status === 'live' || m.status === 'paused';
const marked = (value, expected) => value === expected ? ' selected' : '';
const stamp = at => at ? date(at) + ' · ' + time(at) : 'لم يحدّد';
const state = (text, color = 'gold') => '<span class="ja-state ja-' + color + '">' + esc(text) + '</span>';
const note = text => '<p class="ja-note">' + text + '</p>';
const meter = value => '<div class="ja-meter"><i style="width:' + Math.max(0,Math.min(100,value)) + '%"></i></div>';
const link = (label, path, style = '') =>
  '<button type="button" class="btn ' + style + '" data-go="' + esc(path) + '">' + esc(label) + '</button>';
const command = (label, key, style = '', attrs = '') =>
  '<button type="button" class="btn ' + style + '" data-ja="' + key + '" ' + attrs + '>' + esc(label) + '</button>';
const submit = label => '<button type="submit" class="btn gold">' + esc(label) + '</button>';
const panel = (symbol, title, body, extra = '') =>
  '<section class="panel ja-panel ' + extra + '"><h3>' + icon(symbol,19) + esc(title) + '</h3>' + body + '</section>';
const metrics = items => '<div class="ja-metrics">' + items.map(([k,v]) =>
  '<div class="ja-box"><span class="ja-note">' + esc(k) + '</span><strong' +
    (k === 'المتابعون' ? ' data-audience' : '') + '>' + esc(v) + '</strong></div>'
).join('') + '</div>';
const field = (name, control, extra = '') =>
  '<label class="ja-field ' + extra + '">' + esc(name) + control + '</label>';
const number = (label,key,v,min,max) => field(label,
  '<input id="ja-' + key + '" type="number" inputmode="numeric" name="' + key + '" min="' + min +
  '" max="' + max + '" required value="' + v + '">');
// datetime-local reads and writes wall clock numbers. Never use the phone's zone.
function dateField(label, name, at, id = name, required = true) {
  const value = at ? new Date(at + 10_800_000).toISOString().slice(0,16) : '';
  return field(label, '<input id="ja-' + esc(id) + '" name="' + name + '" type="datetime-local" value="' +
    value + '"' + (required ? ' required' : '') + '>');
}
const ksa = value => value ? Date.parse(value + '+03:00') : null;
function nextMonth(now) {
  const local = new Date(now + 10_800_000);
  const day = local.getUTCDate();
  local.setUTCMonth(local.getUTCMonth() + 2,0);
  local.setUTCDate(Math.min(day,local.getUTCDate()));
  return local.toISOString().slice(0,16);
}
const labelTeam = t => t ? '<span class="ja-name">' + crest(t,32) + '<b>' + esc(t.name) +
  '</b></span>' : 'بانتظار القرعة';


function nextActions(s) {
  const r = current(s);
  if (s.phase === 'alliances') return command('فتح التسجيل','registerOpen','gold') + link('الشروط والمواعيد','admin/season');
  if (s.phase === 'registration') return command('إغلاق التسجيل واعتماد الفرق','registerClose','gold') + link('مراجعة التصنيف','admin/teams');
  if (s.phase === 'ceremony') return link('عرض التتويج','ceremony','gold') + link('مراجعة المكافآت','admin/awards');
  if (s.phase === 'waiting') return command('بدء البث الآن','startDraw','gold') + link('جدولة القرعة','admin/draw');
  if (s.phase === 'draw') return link('دخول القرعة','draw','gold') +
    (r.paused ? command('استكمال القرعة','resumeDraw') : command('إكمال السحب تلقائيًا','autoDraw'));
  const matches = stageMatches(s);
  const active = matches.find(ongoing);
  const next = matches.find(m => m.status === 'scheduled');
  return (active ? link('متابعة المواجهة','battle/' + active.id,'gold') :
    next ? command('بدء المواجهة','startMatch','gold',`data-match="${esc(next.id)}"`) : '') +
    link('إدارة المواجهات','admin/matches') + command('محاكاة نهاية الدور','finishRound');
}
function clockControls(s) {
  const delay = s.speed ? 'كل ثانية تمر تعادل ' + clock(s.speed * 1000) + ' من وقت التجربة.' :
    'الوقت متوقف. اختر سرعة للتشغيل.';
  return panel('timer','سرعة الوقت',`
    <div class="ja-segment" aria-label="سرعة الوقت">
      ${[0,1,10,60,300,1800].map(n => `<button class="btn" type="button" data-ja="speed"
        data-speed="${n}" aria-pressed="${s.speed === n}">${n ? n + '×' : 'إيقاف'}</button>`).join('')}
    </div>
    ${note(delay + ' يتغيّر الوقت لكل المواجهات والمشاهدين معًا.')}
  `);
}
function shortcuts(s) {
  return panel('flask-conical','بدء تجربة جديدة',`
    ${note('اختر نقطة البداية. تُستبدل بيانات التجربة الحالية بعد تأكيدك.')}
    <div class="ja-fields">
      ${field('اسم الموسم', '<input id="ja-new-name" name="name" maxlength="30" required value="' + esc(s.name) + '">')}
      ${number('عدد التحالفات','count',17,2,35)}
    </div>
    <div class="ja-list">
      ${Object.entries(scenarios).map(([key,[label,detail,symbol]]) => `
        <button class="ja-scenario ja-item" type="button" data-ja="reset" data-scenario="${key}">
          <span class="ja-mark">${icon(symbol,20)}</span>
          <span><strong>${label}</strong><span class="ja-note">${detail}</span></span>
          ${icon('chevron-left',17)}
        </button>`).join('')}
    </div>
  `);
}
function newSeason(s) {
  if (s.phase !== 'ceremony') return '';
  return panel('calendar-days','الموسم التالي',`
    <form class="ja-stack" data-ja-form="newSeason">
      ${field('اسم الموسم الجديد','<input id="ja-next-name" name="name" required maxlength="48" placeholder="مثلاً الموسم الثاني">')}
      ${note('تبقى التحالفات واللاعبون وأرصدتهم ومخزونهم وسجلاتهم من هذا الموسم.')}
      <div class="ja-actions">${submit('فتح الموسم التالي')}</div>
    </form>
  `);
}
// play as anyone (the owner, 18 Dec 2026: «الاشياء اللي تخص المطور ابيها تكون بلوحه التحكم … يشوف نفس اللي يشوفون الاعبين»):
// the centre and the game then show the season exactly as that player sees it
function persona(s) {
  const me = player(s,s.me), mine = s.teams.find(t => t.members.includes(s.me));
  const option = p => `<option value="${esc(p.id)}"${marked(s.me,p.id)}>${esc(p.name)} · ${esc(p.city)}</option>`;
  const free = s.players.filter(p => !s.teams.some(t => t.members.includes(p.id)));
  return panel('user-round','العب كأي لاعب',`
    <div class="ja-persona">
      ${mine ? crest(mine,46) : icon('eye',34)}
      <div><b>${esc(me?.name || 'مشاهد من الجمهور')}</b><span class="ja-note">${esc(mine?.name || me?.city || 'تشوف البطولة مثل الجمهور')}</span></div>
    </div>
    <label class="ja-field">الدور<select data-ja-role aria-label="اختر اللاعب">
      <option value=""${s.me ? '' : ' selected'}>مشاهد من الجمهور</option>
      ${s.teams.filter(t => t.members.length).map(t => `<optgroup label="${esc(t.name)}">${t.members.map(id => option(player(s,id))).join('')}</optgroup>`).join('')}
      ${free.length ? `<optgroup label="بلا تحالف">${free.map(option).join('')}</optgroup>` : ''}
    </select></label>
    ${note('مركز البطولة والهجوم من داخل اللعبة يصيرون بعين هذا اللاعب: نفس اللي يشوفه بالضبط.')}
  `,'ja-lux');
}
function room(s) {
  const r = current(s);
  const draw = s.phase === 'draw' || s.phase === 'waiting';
  const canSkip = r && s.phase !== 'ceremony' && (r.preliminary || r.teams.length > 2);
  return `<div class="ja-grid">
    <div class="ja-stack">
      ${panel('activity',s.name,`
        <div class="ja-row ja-apart">
          <strong>${r ? esc(r.name) : phases[s.phase]}</strong>
          <span class="ja-note">${stamp(s.now)} · الرياض</span>
        </div>
        ${metrics([
          ['المسجّلون',s.teams.filter(t=>t.registered).length],
          draw ? ['السحب',r.picks.length + ' / ' + r.teams.length] : ['على الهواء',s.matches.filter(m=>m.status==='live').length],
          ['المتابعون',s.viewers]
        ])}
        <div class="ja-actions">${nextActions(s)}</div>
        ${canSkip ? `<div class="ja-actions ja-rule">
          ${command('محاكاة الأدوار حتى النهائي','toFinal','small')}
          ${note('تستمر النتائج والإنفاق في هذا الموسم.')}
        </div>` : ''}
      `)}
      ${s.real ? '' : persona(s)}
      ${newSeason(s)}
      ${s.real ? '' : clockControls(s)}
      ${note(s.real ? 'هذا الموسم على اللعبة الحقيقية: المدن واللاعبين الحقيقيين.' : 'هذه غرفة خاصة ببيانات افتراضية. كل التغييرات والإعلانات والجوائز تظل داخل التجربة.')}
    </div>
    ${s.real ? panel('rotate-ccw','ابدأ الموسم من جديد',note('يمسح كل التحالفات والدفع والشعارات في البطولة، ويرجع كل لاعب بدون تحالف.')+
      '<div class="ja-actions">'+command('ابدأ الموسم من جديد','reset','danger','data-real="1"')+'</div>') : shortcuts(s)}
  </div>`;
}
function season(s) {
  const c = s.settings;
  const open = unlocked(s);
  return `<div class="ja-grid">
    <div class="ja-stack">
      ${newSeason(s)}
      ${panel('calendar-days','إعدادات الموسم',open ? `
        <form data-ja-form="settings" class="ja-stack">
          <div class="ja-fields">
            ${field('اسم الموسم', '<input id="ja-name" name="name" maxlength="30" required value="' + esc(s.name) + '">', 'ja-full')}
            ${field('المرحلة المطلوبة', `<select id="ja-era" name="minEra">
              <option value="4"${marked(c.minEra,4)}>حاضرة فما فوق</option>
              <option value="5"${marked(c.minEra,5)}>الحاضرة الكبرى</option></select>`)}
            ${field('أعضاء التحالف','<input value="2 · القائد وعضو" readonly>')}
            ${number('مدة المواجهة بالدقائق','normal',c.normal,1,360)}
            ${number('مدة النهائي بالدقائق','final',c.final,1,360)}
            ${field('نظام القرعة', `<select id="ja-seeded" name="seeded">
              <option value="1"${marked(c.seeded,true)}>مستويان في التمهيدي وأول دور كامل</option>
              <option value="0"${marked(c.seeded,false)}>قرعة مفتوحة</option></select>`, 'ja-full')}
            ${dateField('فتح التسجيل', 'registrationAt', c.registrationAt > s.now ? c.registrationAt : null, 'reg-start', false)}
            ${dateField('إغلاق التسجيل', 'deadline', c.deadline, 'reg-end', false)}
          </div>
          ${note('بتوقيت الرياض. اترك التاريخ فارغًا للتحكم اليدوي. موعد فتح مستقبلي يوقف التسجيل حتى يحين وقته.')}
          <div class="ja-actions">
            ${submit('حفظ الإعدادات')}
            ${command('اقتراح فتح بعد شهر','nextMonth','small')}
          </div>
        </form>` : `
        ${metrics([['أعضاء الفريق',2],['المواجهة',c.normal + ' د'],['النهائي',c.final + ' د']])}
        <div class="ja-stack">
          <b>${esc(s.name)}</b>
          ${note([c.minEra === 5 ? 'الحاضرة الكبرى' : 'حاضرة فما فوق',c.seeded ? 'قرعة بمستويين' : 'قرعة مفتوحة'].join(' · '))}
          ${note('ثُبّتت الشروط بإغلاق التسجيل. لتهيئة موسم آخر، ابدأ من التسجيل في تبويب التجربة.')}
        </div>
        <div class="ja-actions">${link('تجربة جديدة','admin/room')}</div>
      `)}
    </div>
    <div class="ja-stack">
      ${panel('users','المشاركة',`
        <div class="ja-row ja-apart">
          <strong>تكوين التحالفات</strong>
          ${state(c.alliancesOpen ? 'مفتوح' : 'مغلق', c.alliancesOpen ? 'green' : 'gold')}
        </div>
        <div class="ja-actions">
          ${c.alliancesOpen ? command('إغلاق التحالفات','allianceClose') : command('فتح التحالفات','allianceOpen')}
          ${link('استعراض الفرق','admin/teams')}
        </div>
        <div class="ja-row ja-apart ja-rule">
          <strong>تسجيل البطولة</strong>
          ${state(s.phase === 'registration' ? 'مفتوح' : 'مغلق', s.phase === 'registration' ? 'green' : 'gold')}
        </div>
        ${note('عدد التحالفات المسجّلة ' + s.teams.filter(t => t.registered).length + ' من ' + s.teams.length)}
        <div class="ja-actions">${open ? nextActions(s) : link('القرعة وسجل السحب','admin/draw')}</div>
      `)}
      ${clockControls(s)}
    </div>
  </div>`;
}

function scores(p) {
  if (!p) return '';
  return `<div class="ja-stack ja-box">
    <div class="ja-row ja-apart"><strong>${esc(p.name)} · ${esc(p.city)}</strong>${state(p.rating + ' / 100')}</div>
    ${note((p.era === 5 ? 'الحاضرة الكبرى' : 'حاضرة') + ' · ' + fmt(p.pop) + ' نسمة')}
    <div class="ja-metrics">
      ${Object.entries(criteria).map(([key,label]) => `<div>
        <div class="ja-row ja-apart ja-note"><span>${label}</span><b>${p.scores?.[key] ?? '—'}</b></div>
        ${meter(p.scores?.[key] ?? 0)}
      </div>`).join('')}
    </div>
    ${note('الدرجة الآن ' + p.current + ' · أعلى درجة خلال أسبوع ' + p.historic)}
  </div>`;
}
const expanded = new Set();
function teams(s) {
  const editable = unlocked(s);
  return `<div class="ja-stack">
    ${panel('sliders-horizontal','أوزان التصنيف',`
      <form class="ja-stack" data-ja-form="teamWeights">
        <div class="ja-metrics">
          ${Object.entries(criteria).map(([key,label]) => editable ?
            number(label + ' %',key,s.weights[key],0,100) :
            `<div><span class="ja-note">${label}</span><h4>${s.weights[key]}%</h4></div>`).join('')}
        </div>
        ${note('نعتمد أعلى درجة للاعب خلال سبعة أيام ثم نحسب متوسط العضوين. تفاصيل القوة ظاهرة للمطوّر فقط.')}
        ${editable ? `<div class="ja-row">
          ${submit('تحديث التصنيف')}
          <output class="ja-note" id="ja-weight-total">المجموع 100%</output>
        </div>` : state('التصنيف مثبت')}
      </form>
    `)}
    ${panel('users','التحالفات واللاعبون',`
      <div class="ja-list">
        ${[...s.teams].sort((a,b) => (a.rank || 999) - (b.rank || 999)).map(t => `
          <details class="ja-item" data-ja-expand="${esc(t.id)}" ${expanded.has(t.id) ? 'open' : ''}>
            <summary class="ja-row">
              ${labelTeam(t)}
              ${state(t.locked ? 'مثبّت' : t.registered ? 'مسجّل' : t.excluded ? 'مستبعد' : 'غير مسجّل', t.registered ? 'green' : 'gold')}
              <b class="ja-rank ja-gold">${t.rating} / 100</b>
            </summary>
            <div class="ja-stack">
              <div class="ja-grid">${(t.frozen || t.members).map(id => scores(player(s,id))).join('')}</div>
              <div class="ja-actions">
                ${t.rank ? state('الترتيب ' + t.rank) : ''}
                ${link('صفحة التحالف','team/' + t.id,'small')}
                ${editable ? command(t.registered ? 'استبعاد من الموسم' : 'تسجيل في الموسم',
                  'teamEligibility','small',`data-team="${esc(t.id)}"`) : ''}
              </div>
            </div>
          </details>`).join('')}
      </div>
    `)}
  </div>`;
}


// «تاكيد انه دفع … بالتحكم انا اضغط انه سوا تحالف» (the owner, 18 Dec 2026): the leader pays in the Telegram bot and writes
// his town's name there; here the developer finds that town and opens the cup for it. Uploaded crests wait here too.
let paySearch = '';
const norm = x => String(x||'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[ـ\s]/g,'').toLowerCase();
// the developer tries his own town as a newcomer (the owner, 18 Dec 2026: «ابي اجرب ديرتي مره ثانيه»)
function tryAgain(s) {
  const me = player(s,s.me), you = player(s,s.newcomerId), mine = s.teams.find(t => t.members.includes(s.newcomerId));
  const paidMe = (s.paidList || []).includes(s.newcomerId);
  const step = mine && mine.members.length >= 2 ? 'تحالفك كامل: البطولة مفتوحة لك كاملة'
    : mine ? 'سوّيت تحالفك وتنتظر عضوك يقبل الدعوة'
    : paidMe ? 'أكّدت دفعك: ارجع لديرتك وسوّ تحالفك' : 'ما دفعت: أكّد دفع ديرتك من «تأكيد الدفع» تحت';
  return panel('user-round','تجربتك: ' + esc(you?.city || ''),`
    <ol class="ja-how">
      <li>ادخل ديرتك واضغط «أنشئ تحالفك» تحت زر البطولة</li>
      <li>هنا تحت في «تأكيد الدفع» اضغط «دفع ✓» جنب «${esc(you?.city || '')}»</li>
      <li>ارجع لديرتك وافتح البطولة: سمّ تحالفك واختر شعاره وادعُ عضو</li>
      <li>اضغط «تجربة قبول الدعوة» في صفحة تحالفك، واقبل الدعوة كأنك هو</li>
      <li>اضغط «رجوع لديرتي» هنا عشان ترجع لنفسك</li>
    </ol>
    <div class="ja-row">${state(step, mine && mine.members.length >= 2 ? 'green' : paidMe || mine ? '' : 'red')}</div>
    ${s.me !== s.newcomerId ? `<div class="ja-row"><span class="ja-note">تلعب الحين بدور «${esc(me?.name || 'مشاهد')}»</span>${command('رجوع لديرتي','role','small gold',`data-player="${esc(s.newcomerId)}"`)}</div>` : ''}
    <div class="ja-actions">${command('ابدأ من جديد كشخص جديد','reset','danger','data-fresh="1"')}</div>
    ${note('التجربة محفوظة في هذا الجوال بس: افتح لوحة التحكم من نفس الجوال اللي تلعب فيه. ما يشوفها أي لاعب.')}
  `,'ja-lux');
}
function pay(s) {
  const paid = new Set(s.paidList || []), lead = new Set(s.teams.map(t=>t.members[0]));
  const rows = s.players.filter(p=>!p.fake).sort((a,b)=>Number(paid.has(b.id))-Number(paid.has(a.id)) || a.city.localeCompare(b.city,'ar'));
  const queue = s.crestQueue || [];
  return `<div class="ja-stack">
    ${roomOnly && s.newcomerId ? tryAgain(s) : ''}
    ${panel('hand-coins','تأكيد الدفع',`
      ${note('اللاعب يدفع في بوت التلقرام ويكتب اسم ديرته. ابحث باسم الديرة واضغط «دفع ✓»: تنفتح له البطولة ويسوي تحالفه، ويصير مشارك علطول.')}
      <a class="btn small" href="${esc(s.payBot)}" target="_blank" rel="noopener noreferrer">${icon('send',15)} بوت الدفع</a>
      <label class="ja-field ja-pay-search">${icon('search',17)}<input id="ja-pay-q" type="search" placeholder="اسم الديرة أو اللاعب" value="${esc(paySearch)}" autocomplete="off"></label>
      <div class="ja-list ja-pay">
        ${rows.map(p => {
          const t = s.teams.find(t=>t.members.includes(p.id));
          const st = paid.has(p.id) ? state('دفع ✓','green') : t ? state('عضو في ' + t.name) : state('ما دفع','red');
          const btn = paid.has(p.id) ? (lead.has(p.id) ? '' : command('إلغاء الدفع','teamPaid','small danger',`data-player="${esc(p.id)}" data-paid="false"`))
            : t ? '' : command('دفع ✓','teamPaid','small gold',`data-player="${esc(p.id)}" data-paid="true"`);
          return `<div class="ja-row ja-pay-row" data-pay="${esc(norm(p.city+' '+p.name))}"><span class="ja-name"><b>${esc(p.city)}</b><small>${esc(p.name)}</small></span>${st}${btn}</div>`;
        }).join('')}
        <p class="ja-note" id="ja-pay-none" hidden>ما فيه ديرة بهذا الاسم</p>
      </div>
    `)}
    ${panel('shield-check','شعارات بانتظار موافقتك' + (queue.length ? ' (' + queue.length + ')' : ''),
      queue.length ? `<div class="ja-list">${queue.map(q => `<div class="ja-row ja-crest-row">
          <span class="ja-name">${crest({img:q.img},64)}${crest({crest:team(s,q.team)?.crest||0},64)}<b>${esc(q.name)}</b></span>
          <span class="ja-actions">${command('اعتمد','crestReview','small gold',`data-team="${esc(q.team)}" data-ok="true"`)}${command('ارفض','crestReview','small danger',`data-team="${esc(q.team)}" data-ok="false"`)}</span>
        </div>`).join('')}</div>` + note('على اليمين الشعار المرفوع، وجنبه الشعار الجاهز اللي يظهر لين تعتمد. الرفض يرجّع التحالف للشعار الجاهز.')
      : note('ما فيه شعارات مرفوعة تنتظر.'))}
  </div>`;
}

function draw(s) {
  const r = current(s);
  if (!r) return panel('shuffle','القرعة',
    note('تُفتح القرعة بعد إغلاق التسجيل واعتماد التحالفات.') + link('إدارة التسجيل','admin/season'));
  const pending = s.phase === 'waiting', live = s.phase === 'draw';
  const log = [...s.rounds].reverse().map(round => `
    <div class="ja-stack">
      <h4>${esc(round.name)} · ${round.picks.length} / ${round.teams.length}</h4>
      ${round.picks.length ? `<ol class="ja-list">
        ${round.picks.map((pick, i) => `<li class="ja-item ja-row">
          <b class="ja-gold">${i+1}</b>
          ${labelTeam(team(s,pick.team))}
          <span class="ja-note ja-rank">${stamp(pick.at)}</span>
        </li>`).join('')}
      </ol>` : note('لم يُسحب أي تحالف بعد.')}
      ${round.byes?.length ? note('تأهل مباشر · ' + round.byes.length + ' تحالفًا') : ''}
    </div>`).join('');
  return `<div class="ja-grid">
    <div class="ja-stack">
      ${panel('shuffle',r.name,`
        <div class="ja-row ja-apart">
          ${state(pending ? 'انتظار البث' : live ? r.paused ? 'متوقفة' : 'مباشر' : 'نُشرت النتائج')}
          ${note(r.seeded ? 'مستويان حسب القوة' : 'قرعة مفتوحة')}
        </div>
        <div class="ja-stack">
          <b>${r.picks.length} من ${r.teams.length} تحالفًا</b>
          ${meter(100*r.picks.length/r.teams.length)}
        </div>
        ${pending ? `
          <form data-ja-form="scheduleDraw" class="ja-stack ja-rule">
            ${dateField('فتح الشاشة · الرياض','openAt',r.openAt>s.now ? r.openAt : null,'open-' + r.id,false)}
            ${dateField('بداية البث · الرياض','drawAt',r.drawAt,'draw-' + r.id)}
            ${note('اترك موعد فتح الشاشة فارغًا للسماح بالمشاهدة الآن.')}
            <div class="ja-actions">${submit('حفظ الموعد')}${command('بدء البث الآن','startDraw')}</div>
          </form>` : ''}
        ${live ? `
          ${r.picks.length ? `<div class="ja-row ja-apart ja-box">
            ${labelTeam(team(s,r.picks.at(-1).team))}
            ${note('آخر سحبة')}
          </div>` : ''}
          <div class="ja-actions">
            ${r.paused ? command('استكمال القرعة','resumeDraw','gold') :
            command(r.picks.length % 2 ? 'اسحب المنافس' : 'اسحب الفريق','draw','gold') + command('إيقاف مؤقت','pauseDraw')}
          </div>
          ${!r.paused ? command('إكمال السحب تلقائيًا','autoDraw') : ''}
        ` : ''}
        <div class="ja-actions ja-rule">
          ${link('شاشة القرعة (اسحب منها)','draw','gold')}
          ${link('شجرة البطولة','bracket')}
        </div>
        ${note('ينشر الخادم الجدول داخل التجربة تلقائيًا بعد السحبة الأخيرة.')}
      `)}
      ${clockControls(s)}
    </div>
    ${panel('history','سجل السحب',log)}
  </div>`;
}

function side(s,m,id,i) {
  const t = team(s,id);
  const amount = Math.round((m.loss[i] || 0)*10) / 10;
  const list = (t.frozen || t.members).map(pid => {
    const present = m.presence?.find(p => p.id === pid);
    const person = player(s,pid);
    return `<div class="ja-stack ja-note">
      <div class="ja-row ja-apart">
        ${esc(person?.city || '—')}
        ${present && ongoing(m) ? state(present.online ? 'متصل' : 'غائب',present.online ? 'green' : 'red') : ''}
      </div>
      ${ongoing(m) && pid !== s.me ? command('العب بدوره','role','small',`data-player="${esc(pid)}"`) : ongoing(m) ? state('دورك الحين','green') : ''}
      ${present && m.status==='live' ? command(present.online ? 'محاكاة الغياب' : 'إعادة الاتصال','presence','small',
        `data-match="${esc(m.id)}" data-from="${esc(pid)}" data-next="${!present.online}"
         aria-label="${esc((present.online ? 'محاكاة غياب ' : 'إعادة اتصال ') + person.name)}"`) : ''}
    </div>`;
  }).join('');
  return `<div class="ja-stack">
    ${labelTeam(t)}
    <div>
      <span class="ja-note">الخسارة ${amount}%</span>
      ${meter(amount)}
    </div>
    ${list}
  </div>`;
}

function controls(s,m) {
  const id = esc(m.id), finished = m.status === 'finished';
  const attrs = `data-match="${id}"`;
  const active = s.phase === 'matches' && !finished;
  const scheduled = m.status === 'scheduled', paused = m.status === 'paused';
  const at = paused ? m.resumeAt : m.startAt;
  const restoration = finished && m.restoredAt ? `<div class="ja-stack ja-rule">
    <div class="ja-row ja-apart">
      ${state('استُعيدت المدن','green')}
      ${note(stamp(m.restoredAt))}
    </div>
    ${(m.restored || []).map(p => `<div class="ja-row ja-apart ja-note">
      <span>${esc(p.city)}</span><span>${fmt(p.buildings)} مبنى · ${fmt(p.pop)} نسمة</span>
    </div>`).join('')}
  </div>` : '';
  return `
    <div class="ja-actions ja-rule">
      ${link(finished ? 'تقرير المواجهة' : 'فتح المواجهة','battle/' + id,finished ? '' : 'gold')}
      ${active && scheduled ? command('تقديم سينمائي','introMatch','',attrs) + command('بدء الآن','startMatch','',attrs) : ''}
      ${active && paused ? command('استئناف','resumeMatch','',attrs) : ''}
      ${active && m.status === 'live' ? command('إيقاف مؤقت','pauseMatch','',attrs) + command('محاكاة النهاية','finishMatch','',attrs) : ''}
    </div>
    ${active && m.status === 'live' ? `<div class="ja-row ja-apart ja-rule">
      <span class="ja-note">${icon('radar',15)} الهجوم الآلي للمدن الثانية ${m.auto ? state('شغّال','green') : state('موقف','red')}</span>
      ${command(m.auto ? 'أوقف الهجوم الآلي' : 'شغّل الهجوم الآلي','auto','small',attrs + ' data-auto="' + !m.auto + '"')}
    </div>` : ''}
    ${active && (scheduled || paused) ? `
      <form class="ja-stack" data-ja-form="scheduleMatch" ${attrs}>
        ${dateField(paused ? 'الاستئناف التلقائي · الرياض' : 'بداية المواجهة · الرياض','startAt',at,'start-' + id + '-' + m.status)}
        <div class="ja-actions">${submit(paused ? 'تأجيل تقني' : 'حفظ الموعد')}</div>
      </form>` : ''}
    ${restoration}
  `;
}

function match(s,m) {
  const round = s.rounds.find(r=>r.id===m.round);
  const winner = m.winner ? team(s,m.winner) : null;
  const status = m.status === 'live' ?
    `<b dir="ltr" data-until="${m.endAt}">${clock(Math.max(0,m.endAt-s.now))}</b>` :
    m.status === 'paused' ? (m.resumeAt ? 'الاستئناف ' + stamp(m.resumeAt) : 'بانتظار الاستئناف') : stamp(m.endedAt || m.startAt);
  return `<section class="panel ja-panel">
    <div class="ja-row ja-apart">
      <strong>${esc(round.name)}</strong>
      <span class="ja-row">
        ${ongoing(m) ? `<span class="ja-row ja-note">${icon('eye',15)}<span data-audience="${esc(m.id)}">${m.viewers || 0}</span></span>` : ''}
        ${state(statuses[m.status],m.status === 'live' ? 'green' : m.status === 'paused' ? 'red' : 'gold')}
      </span>
    </div>
    <div class="ja-row ja-apart ja-note">
      ${status}
      <span>${m.overtime ? 'وقت إضافي' : clock(m.duration)}</span>
    </div>
    <div class="ja-side">${side(s,m,m.a,0)}${side(s,m,m.b,1)}</div>
    ${m.status === 'live' ? note('يخسر التحالف إذا غاب العضوان 10 دقائق وكان المنافس حاضرًا.') : ''}
    ${m.status === 'paused' && m.reason ? note('سبب التوقف · ' + esc(m.reason)) : ''}
    ${winner ? `<div class="ja-row ja-apart">
      <b class="ja-green">فاز ${esc(winner.name)}</b>
      ${note(esc(m.reason))}
    </div>` : ''}
    ${controls(s,m)}
  </section>`;
}
function matches(s) {
  const selected = stageMatches(s);
  const previous = s.matches.filter(m => !selected.includes(m)).reverse();
  const list = [...selected.filter(ongoing), ...selected.filter(m=>m.status==='scheduled'), ...selected.filter(m=>m.status==='finished'), ...previous];
  return `<div class="ja-stack">
    ${panel('swords','متابعة المواجهات',`
      <div class="ja-row ja-apart">
        ${link('البلاغات والاعتراضات','admin/audience','small')}
        ${s.phase === 'matches' ? command('محاكاة نهاية الدور','finishRound') :
          s.phase === 'ceremony' ? link('التتويج','ceremony','gold') : link('الانتقال إلى القرعة','admin/draw','gold')}
      </div>
      ${note('الحد الأقصى مواجهتان في الوقت نفسه. الأوقات بتوقيت الرياض.')}
      ${!list.length ? note('تظهر المواجهات بعد سحب أول تحالفين.') : ''}
    `)}
    <div class="ja-grid">${list.map(m=>match(s,m)).join('')}</div>
  </div>`;
}
function audience(s) {
  return `<div class="ja-stack">
    <div class="ja-grid">
      ${panel('megaphone','إعلان داخل التجربة',`
        <form data-ja-form="announce" class="ja-stack">
          ${field('نص الإعلان','<input id="ja-announcement" name="text" required maxlength="120" placeholder="اكتب تنبيهًا للمتابعين">')}
          <div class="ja-actions">${submit('إرسال التنبيه')}</div>
          ${note('يظهر في تنبيهات التجربة فقط.')}
        </form>
      `)}
      ${panel('eye','حالة البث',`
        ${metrics([['المتابعون',s.viewers],['مواجهات مباشرة',s.matches.filter(m=>m.status==='live').length]])}
        <div class="ja-actions">
          ${link('البث المباشر','live')}
          ${link('الإحصائيات','stats')}
        </div>
      `)}
    </div>
    ${moderation(s)}
  </div>`;
}
const labels = {
  reset:'بدء تجربة جديدة', newSeason:'الموسم التالي', role:'تبديل الدور', speed:'سرعة الوقت',
  settings:'إعدادات الموسم', allianceOpen:'فتح التحالفات', allianceClose:'إغلاق التحالفات',
  registerOpen:'فتح التسجيل', registerClose:'اعتماد الفرق', teamWeights:'تحديث التصنيف',
  teamEligibility:'المشاركة', scheduleDraw:'جدولة القرعة', startDraw:'بدء القرعة', draw:'سحب تحالف',
  pauseDraw:'إيقاف القرعة', resumeDraw:'استكمال القرعة', autoDraw:'إكمال القرعة',
  scheduleMatch:'موعد مواجهة', fakeTeams:'تحالفات وهمية', clearFake:'مسح الوهميين', devFresh:'ديرتي جديدة', showDraw:'فتح شاشة القرعة', auto:'الهجوم الآلي', teamPaid:'تأكيد الدفع', crestReview:'مراجعة الشعار', introMatch:'التقديم السينمائي', startMatch:'بداية المواجهة', pauseMatch:'إيقاف المواجهة',
  resumeMatch:'استئناف المواجهة', finishMatch:'محاكاة المواجهة', finishRound:'محاكاة الدور', toFinal:'محاكاة حتى النهائي',
  announce:'إرسال إعلان', payRewards:'توزيع الجوائز', configureRewards:'تعديل الجوائز',
  moderate:'إدارة الجمهور', predict:'توقع', chat:'تشجيع', report:'بلاغ', teamChat:'رسالة تحالف',
  teamCreate:'إنشاء تحالف', teamEdit:'تعديل تحالف', teamJoin:'الانضمام', teamRequest:'طلب الانضمام',
  teamAccept:'قبول طلب', teamRegister:'تسجيل في الموسم', teamInvite:'دعوة عضو', teamLeave:'مغادرة التحالف',
  teamKick:'إبعاد عضو', teamWithdraw:'سحب التسجيل', teamReject:'رفض طلب', teamCancel:'إلغاء طلب',
  teamDecline:'رفض دعوة', attack:'إطلاق', repair:'إصلاح', buy:'شراء', presence:'الاتصال',
  surrender:'تصويت على الاستسلام', auto:'التحكم التلقائي'
};
function audit(s) {
  return panel('history','سجل الإجراءات',`
    ${note('الإجراءات الإدارية وأسبابها بتوقيت الرياض.')}
    ${s.audit.length ? `<div class="ja-list">
      ${s.audit.map(row => `<div class="ja-item ja-stack">
        <div class="ja-row ja-apart">
          <b>${esc(labels[row.action] || row.action)}</b>
          ${note(stamp(row.at))}
        </div>
        ${note(esc(row.reason || '—'))}
      </div>`).join('')}
    </div>` : note('لا توجد إجراءات مسجّلة حتى الآن.')}
  `);
}
const pages = {room,pay,season,teams,draw,matches,awards:rewards,audience,audit};
export function render(s,page,id) {
  if (!s.admin) return panel('shield-check','إدارة دوري أبطال الجوف', note('هذه الصفحة مخصصة للمطوّر.') + link('العودة','home'));
  const desk = roomOnly && s.real && !Object.hasOwn(tabs,id); // the real season: the one-page console (console.js)
  const active = Object.hasOwn(tabs,id) ? id : roomOnly ? 'pay' : 'room';
  const r = current(s), me = player(s,s.me);
  const live = s.matches.filter(m => m.status === 'live').length;
  return `<section class="ja">
    <div class="ja-hero">
      <img src="./cup.webp" alt="" class="ja-hero-cup">
      <div class="ja-hero-text">
        <span class="ja-hero-kicker">${icon('sliders-horizontal',15)} غرفة التحكّم · المطوّر</span>
        <h2>${esc(s.name)}</h2>
        <div class="ja-hero-chips">
          ${state(phases[s.phase])}
          ${r ? '<span class="ja-chip">' + esc(r.name) + '</span>' : ''}
          ${live ? '<span class="ja-chip ja-chip-live"><i></i>' + live + ' على الهواء</span>' : ''}
          <span class="ja-chip" dir="ltr">${s.speed ? '×' + s.speed : 'الوقت متوقف'}</span>
          <span class="ja-chip">${icon('user-round',13)} ${esc(me?.name || 'مشاهد')}</span>
        </div>
      </div>
    </div>
    ${desk ? devConsole(s,pay(s)) : `${roomOnly && s.real ? '<div class="ja-actions jc-back"><button type="button" class="btn gold small" data-go="admin/console">' + icon('arrow-right',15) + ' رجوع للوحة البطولة</button></div>' : ''}
    <nav class="ja-tabs" aria-label="أقسام الإدارة">
      ${Object.entries(tabs).map(([key,label]) => `<button type="button" class="ja-tab" data-go="admin/${key}"
        aria-pressed="${active === key}">${icon(tabIcons[key],17)}<span>${label}</span></button>`).join('')}
    </nav>
    ${pages[active](s)}`}
  </section>`;
}


// Create the confirmation outside the frequently refreshed match list. Do not
// carry a pending command into a different season or a later stage.
function confirmAction(title, detail, needReason) {
  const dialog = document.createElement('dialog');
  dialog.className = 'ja-dialog';
  dialog.setAttribute('aria-labelledby','ja-confirm-title');
  dialog.innerHTML = `<form method="dialog">
    <h2 id="ja-confirm-title">${esc(title)}</h2>
    ${note(esc(detail))}
    ${needReason ? field('سبب الإجراء','<input name="reason" required maxlength="120" pattern=".*\\S.*" autofocus>') : ''}
    <div class="ja-row">
      <button class="btn gold" type="submit" value="yes">تأكيد</button>
      <button class="btn" type="submit" value="no" formnovalidate>إلغاء</button>
    </div>
  </form>`;
  document.body.appendChild(dialog);
  return new Promise(resolve => {
    const cancel = () => dialog.close('no');
    window.addEventListener('hashchange',cancel);
    dialog.addEventListener('close', () => {
      window.removeEventListener('hashchange',cancel);
      const reason = dialog.querySelector('input')?.value.trim() || '';
      dialog.remove();
      resolve(dialog.returnValue === 'yes' ? reason : null);
    },{once:true});
    dialog.showModal();
  });
}

const cautions = {
  registerClose:'سيُثبّت التصنيف والعضوان في كل تحالف مسجّل، وتبدأ حماية المشاركين فورًا.',
  newSeason:'ستنتقل الفرق ومخزونها وسجلها إلى الموسم التالي. تأكّد من توزيع الجوائز المستحقة قبل الانتقال.',
  autoDraw:'سيختار الخادم بقية التحالفات وينشر المواجهات داخل التجربة.',
  finishMatch:'سيتقدّم وقت التجربة لجميع المشاركين والمواجهات حتى نهاية هذه المواجهة.',
  finishRound:'سيتقدّم وقت التجربة حتى تنتهي كل مواجهات الدور الحالي.',
  toFinal:'سيحاكي الخادم القرعة والمواجهات حتى يتأهل طرفا النهائي.'
};
function payload(form, action) {
  const fields = Object.fromEntries(new FormData(form));
  if (action === 'settings') return {
    ...fields, normal:+fields.normal, final:+fields.final, minEra:+fields.minEra, seeded:fields.seeded==='1',
    registrationAt:ksa(fields.registrationAt), deadline:ksa(fields.deadline)
  };
  if (action === 'teamWeights') return {
    weights:Object.fromEntries(Object.entries(fields).map(([k,v]) => [k,+v]))
  };
  if (action === 'scheduleDraw') return {drawAt:ksa(fields.drawAt),openAt:ksa(fields.openAt)};
  if (action === 'scheduleMatch' && fields.day) return {match:form.dataset.match,startAt:Date.parse(fields.day+'T'+fields.at+':00+03:00'),duration:+fields.duration};
  if (action === 'scheduleMatch') return {match:form.dataset.match,startAt:ksa(fields.startAt)};
  return fields;
}
function navigateScene(s,scenario) {
  expanded.clear();
  if (scenario==='registration') return go('admin','season');
  if (scenario==='final') return go('battle',stageMatches(s)[0].id);
  go(scenario);
}
let busy = false, latest, drawReady = 0, drawTimer;
function guardDraw() {
  clearTimeout(drawTimer);
  const button = document.querySelector('.ja [data-ja="draw"]');
  if (!button) return;
  const delay = drawReady - Date.now();
  button.disabled = delay > 0;
  if (delay > 0) drawTimer = setTimeout(guardDraw, delay);
}
export function cleanup() {
  clearTimeout(drawTimer);
}
async function execute(s,key,el) {
  if (busy) return;
  if (key==='nextMonth') {
    const input = document.getElementById('ja-reg-start');
    input.value = nextMonth(s.now);
    input.focus();
    return;
  }
  if (key==='draw' && drawReady>Date.now()) return;
  let body = el.dataset.jaForm ? payload(el,key) : el.dataset.match ? {match:el.dataset.match} : {};
  let detail = cautions[key], reason = '', required = false;
  let title = labels[key];
  const m = body.match && s.matches.find(row=>row.id===body.match);
  const fixture = m ? [team(s,m.a).name,team(s,m.b).name].join(' × ') : '';
  if (key==='draw') body = {round:current(s).id,count:current(s).picks.length};
  if (key==='fakeTeams') {
    const n = document.getElementById('jc-fake-n');
    if (!n.reportValidity()) return;
    body = {count:+n.value};
    reason = 'إضافة ' + body.count + ' تحالف وهمي';
  }
  if (key==='clearFake') { title = 'امسح التحالفات الوهمية'; detail = 'تنمسح كل التحالفات الوهمية من البطولة.'; }
  if (key==='devFresh') { title = 'رجّع ديرتي جديدة'; detail = 'تطلع ديرتك من تحالفها وينلغى دفعها، وتدخل البطولة كأنك لاعب جديد.'; }
  if (s.real && key==='startMatch') {
    const d = el.closest('form')?.querySelector('[name=duration]');
    if (d) body.duration = +d.value;
    detail = 'المواجهة تبدأ الحين' + (body.duration ? ' لمدة ' + body.duration + ' دقيقة' : '') + '، والمدن تنضرب فعلاً لين تخلص.';
  }
  if (s.real && key==='finishMatch') detail = 'المواجهة تخلص الحين: يفوز الأقل ضرر، وترجع المدن مثل ما كانت.';
  if (s.real && key==='registerClose') detail = 'يثبت التصنيف وأعضاء كل تحالف، وتبدأ حماية المشاركين: ما يحاربون ولا ينضربون إلا في مواجهاتهم.';
  if (key==='presence') {
    body.from = el.dataset.from;
    body.online = el.dataset.next === 'true';
    reason = (body.online ? 'إعادة اتصال ' : 'محاكاة غياب ') + player(s,body.from).name;
  }
  if (key==='role') {
    body = {player:el.dataset.player || el.value || null};
    reason = body.player ? 'اللعب بدور ' + player(s,body.player).name : 'المشاهدة من الجمهور';
  }
  if (key==='teamPaid') {
    body = {player:el.dataset.player, paid:el.dataset.paid === 'true'};
    reason = (body.paid ? 'تأكيد دفع ' : 'إلغاء دفع ') + player(s,body.player).city;
    if (!body.paid) detail = 'تنقفل البطولة عن «' + player(s,body.player).city + '» لين يدفع.';
  }
  if (key==='crestReview') {
    body = {team:el.dataset.team, ok:el.dataset.ok === 'true'};
    reason = (body.ok ? 'اعتماد شعار ' : 'رفض شعار ') + team(s,body.team).name;
  }
  if (key==='auto') {
    body.auto = el.dataset.auto === 'true';
    reason = (body.auto ? 'تشغيل' : 'إيقاف') + ' الهجوم الآلي';
  }
  if (key==='speed') {
    body.speed = +el.dataset.speed;
    reason = body.speed ? 'تشغيل بسرعة ' + body.speed + '×' : 'تجميد وقت التجربة';
  }
  if (key==='reset' && el.dataset.real) {
    body = {count:17, name:s.name, scenario:'registration'};
    title = 'ابدأ الموسم من جديد';
    reason = title;
    detail = 'تنمسح كل التحالفات والدفع والشعارات في البطولة الحقيقية، وما ترجع.';
  } else if (key==='reset' && el.dataset.fresh) {
    body = {count:17, name:s.name, scenario:'live'};
    title = 'ابدأ من جديد كشخص جديد';
    reason = title;
    detail = 'تنمسح تجربتك كلها: الدفع والتحالف والشعار، وترجع لاعب جديد باسمك وديرتك بدون تحالف.';
  } else if (key==='reset') {
    const count = document.getElementById('ja-count');
    const name = document.getElementById('ja-new-name');
    if (!count.reportValidity() || !name.reportValidity()) return;
    if (!name.value.trim()) return toast('اكتب اسم الموسم');
    body = {count:+count.value,name:name.value.trim(),scenario:el.dataset.scenario};
    title = 'تجربة ' + scenarios[body.scenario][0];
    reason = [title,body.name,body.count + ' تحالفًا'].join(' · ');
    detail = 'تُستبدل بيانات التجربة الجارية وتبدأ ' + reason + '.';
  } else if (key==='teamEligibility') {
    const t = team(s,el.dataset.team);
    body = {team:t.id,registered:!t.registered};
    title = (body.registered ? 'تسجيل ' : 'استبعاد ') + t.name;
    required = true;
    detail = 'يظهر سبب القرار في سجل الإدارة.';
  } else if (key==='pauseMatch' || (key==='scheduleMatch' && m.status==='paused')) {
    required = true;
    detail = fixture + ' · يُحفظ الوقت المتبقي حتى الاستئناف.';
  } else if (key==='announce') {
    reason = body.text.trim();
    detail = 'سيصلك الإعلان أنت والمتابعون داخل التجربة. ' + reason;
  } else if (key==='scheduleDraw') {
    reason = 'موعد البث ' + stamp(body.drawAt);
    // Omitting openAt means "open now" rather than sending a stale client second.
    if (!body.openAt) delete body.openAt;
  } else if (key==='settings' || key==='newSeason') {
    reason = body.name;
  } else if (key==='teamWeights') {
    reason = Object.entries(body.weights).map(([k,v])=> criteria[k] + ' ' + v + '%').join(' · ');
  }
  busy = true;
  try {
    if (detail) {
      const entered = await confirmAction(title,detail,required);
      if (entered === null) return;
      if (entered) reason = key==='teamEligibility' ? title + ' · ' + entered : entered;
      if (s.epoch !== latest?.epoch || current(s)?.id !== current(latest)?.id || s.phase !== latest.phase)
        return toast('تغيّرت حالة الموسم. راجع الإجراء مجددًا.');
    }
    if (fixture) reason = [fixture,reason,body.startAt ? stamp(body.startAt) : ''].filter(Boolean).join(' · ');
    body.reason = reason || [title,current(s)?.name].filter(Boolean).join(' · ');
    const next = await act(key,body);
    if (!next) return;
    if (key==='draw') {
      drawReady = Date.now() + 2500;
      guardDraw();
    }
    if (key==='newSeason') return navigateScene(next,'registration');
    if (key==='reset' && el.dataset.real) { toast('بدأ الموسم من جديد ✓'); return go('admin','console'); }
    if (key==='reset' && el.dataset.fresh) { toast('رجعت لاعب جديد ✓ ادخل ديرتك وجرّب'); return go('admin','pay'); }
    if (key==='reset') return navigateScene(next,body.scenario);
    if (roomOnly && next.real && ['startDraw','registerClose','startMatch','finishMatch','autoDraw','draw'].includes(key)) return;
    if (key==='startDraw' || key==='registerClose') return go('admin','draw');
    if (['introMatch','startMatch'].includes(key)) return go('battle',body.match);
    if (key==='toFinal' || key==='autoDraw' || (key==='draw' && next.phase==='matches'))
      return go('admin','matches');
    if (key==='finishRound' || key==='finishMatch') {
      if (next.phase==='ceremony') return go('ceremony');
      if (next.phase!=='matches') return go('admin','draw');
    }
    if (key==='announce') {
      const input = document.getElementById('ja-announcement');
      if (input) input.value = '';
    }
  } finally { busy = false; }
}

export function mount(s) {
  latest = s;
  const root = document.querySelector('.ja');
  if (!root || !s.admin) return;
  guardDraw();
  mountConsole(s,root);
  requestAnimationFrame(()=>root.querySelector('.ja-tab[aria-pressed="true"]')?.scrollIntoView({inline:'center',block:'nearest'})); // the open tab in view
  root.addEventListener('click',evt=>{
    const button = evt.target.closest('[data-ja]');
    if (button) execute(s,button.dataset.ja,button);
  });
  root.addEventListener('change',evt=>{
    const pick = evt.target.closest('[data-ja-role]');
    if (pick) execute(s,'role',pick);
  });
  root.addEventListener('submit',evt=>{
    const form = evt.target;
    if (!form.dataset.jaForm) return;
    evt.preventDefault();
    execute(s,form.dataset.jaForm,form);
  });
  root.querySelectorAll('[data-ja-expand]').forEach(el=>{
    el.addEventListener('toggle',()=>{
      if (el.open) expanded.add(el.dataset.jaExpand);
      else expanded.delete(el.dataset.jaExpand);
    });
  });
  const q = root.querySelector('#ja-pay-q');
  if (q) {
    const filter = () => {
      paySearch = q.value;
      let shown = 0;
      root.querySelectorAll('[data-pay]').forEach(r => { r.hidden = !r.dataset.pay.includes(norm(q.value)); if (!r.hidden) shown++; });
      root.querySelector('#ja-pay-none').hidden = !!shown;
    };
    q.addEventListener('input',filter);
    filter();
  }
  const weights = root.querySelector('[data-ja-form="teamWeights"]');
  const output = root.querySelector('#ja-weight-total');
  if (weights && output) {
    function total() {
      const sum = [...new FormData(weights).values()].reduce((n,v)=>n+Number(v),0);
      output.textContent = 'المجموع ' + sum + '%';
      output.className = sum===100 ? 'ja-green' : 'ja-red';
      weights.querySelector('button[type=submit]').disabled = sum!==100;
    }
    weights.addEventListener('input',total);
    // Remote updates restore the values after mount returns.
    queueMicrotask(total);
  }
}

