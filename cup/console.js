// «أبيك تضبطها وتهندسها أن لوحة تحكم مطور، يعني سهل الوصول لكل شيء بسرعة» (the owner, 19 Dec 2026): the real season's
// control room on one page, in the order things happen: his own town, the players and their payments, the draw, the
// matches' days, hours and lengths, a word to the players, and a fresh season. Every button is one of admin.js's commands.
import {esc, icon, crest, team, player, fmt, time, date, clock} from './ui.js';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const btn = (label, key, style = '', attrs = '') =>
  '<button type="button" class="btn ' + style + '" data-ja="' + key + '" ' + attrs + '>' + label + '</button>';
const goto = (label, path, style = '') => '<button type="button" class="btn ' + style + '" data-go="' + esc(path) + '">' + label + '</button>';
const tag = (text, color = 'gold') => '<span class="ja-state ja-' + color + '">' + esc(text) + '</span>';
const card = (sym, title, body, cls = '') => '<section class="panel ja-panel jc-card ' + cls + '"><h3>' + icon(sym,19) + esc(title) + '</h3>' + body + '</section>';
const hint = text => '<p class="ja-note">' + text + '</p>';
const ksaDate = at => new Date(at + 3 * HOUR).toISOString().slice(0,10);
const ksaTime = at => new Date(at + 3 * HOUR).toISOString().slice(11,16);
const ksaDay = at => Math.floor((at + 3 * HOUR) / DAY);
const dayName = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {timeZone:'Asia/Riyadh', weekday:'long', day:'numeric', month:'long'});
export function dayWord(at, now) {
  const d = ksaDay(at) - ksaDay(now);
  return d === 0 ? 'اليوم' : d === 1 ? 'بكرة' : d === 2 ? 'بعد بكرة' : dayName.format(at);
}
export function spanWord(ms) {
  const m = Math.round(ms / MIN), h = Math.floor(m / 60), r = m % 60;
  return [h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : h ? h + ' ساعات' : '', r ? r + ' دقيقة' : ''].filter(Boolean).join(' و') || '0';
}
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720];
const real = id => /^u\d+$/.test(id);

function step(s) {
  const reg = s.teams.filter(t => t.registered).length, r = s.rounds.at(-1);
  const unset = s.matches.filter(m => m.status === 'scheduled' && m.startAt == null).length;
  if (['alliances','registration'].includes(s.phase))
    return reg >= 2 ? ['المشاركين ' + reg + ' تحالف. لا صاروا كفاية اقفل التسجيل وجهّز القرعة.', 'jc-draw']
      : ['يلزم تحالفين على الأقل. أكّد دفع اللاعبين أو أضف تحالفات وهمية للتجربة.', 'jc-teams-wrap'];
  if (s.phase === 'waiting') return [(r.openAt != null && r.openAt <= s.now ? 'شاشة القرعة مفتوحة للاعبين. ' : '') + 'ابدأ القرعة واسحب الفرق من شاشتها.', 'jc-draw'];
  if (s.phase === 'draw') return ['القرعة شغالة: افتح شاشتها واضغط «اسحب» لين تكتمل.', 'jc-draw'];
  if (s.phase === 'matches') return unset ? ['فيه ' + unset + ' مواجهة بدون موعد: حدد يومها وساعتها ومدتها.', 'jc-matches']
    : ['المواعيد كلها محددة. تابع المواجهات من هنا.', 'jc-matches'];
  return ['انتهى الموسم. تقدر تبدأ موسم جديد من الصفر تحت.', 'jc-reset'];
}

function mine(s) {
  const id = s.devId, me = player(s,id), t = s.teams.find(x => x.members.includes(id) || x.frozen?.includes(id));
  const paid = (s.paidList || []).includes(id);
  const where = !me ? 'ما دخلت البطولة من ديرتك للحين' : t ? (t.frozen ? 'تحالفك «' + t.name + '» داخل القرعة' : 'تحالفك «' + t.name + '» مشارك') : paid ? 'دفعت: ارجع لديرتك وسوّ تحالفك' : 'لاعب جديد: ما دفع ولا عنده تحالف';
  return card('user-round','ديرتك' + (me ? ': ' + me.city : ''), `
    <div class="ja-row ja-apart">${tag(where, t ? 'green' : paid ? '' : 'red')}</div>
    <ol class="ja-how">
      <li>ادخل ديرتك واضغط زر البطولة ثم «أنشئ تحالفك»</li>
      <li>ارجع هنا واضغط «أكّد دفعي»</li>
      <li>افتح البطولة من ديرتك: سمّ تحالفك واختر شعاره</li>
      <li>لا فتحت القرعة تطلع لك علطول</li>
    </ol>
    <div class="ja-actions">
      ${me && !paid && !t ? btn(icon('check',15) + ' أكّد دفعي','teamPaid','gold','data-player="' + esc(id) + '" data-paid="true"') : ''}
      ${me && (paid || t) && !t?.frozen ? btn(icon('rotate-ccw',15) + ' رجّع ديرتي جديدة','devFresh','danger') : ''}
    </div>
    ${t?.frozen ? hint('ديرتك داخل القرعة. عشان تبدأ كلاعب جديد اضغط «موسم جديد من الصفر» تحت.') : ''}`, 'ja-lux');
}

function teamsCard(s) {
  const list = s.teams.filter(t => !t.excluded).sort((a,b) => (a.rank || 99) - (b.rank || 99));
  const fakes = list.filter(t => t.fake).length, open = ['alliances','registration'].includes(s.phase);
  return card('users','المشاركين (' + list.length + ')', `
    <div class="ja-row ja-apart">${tag(list.length - fakes + ' حقيقي','green')}${fakes ? tag(fakes + ' وهمي') : ''}</div>
    <div class="jc-teams">${list.map(t => `<div class="jc-team${t.fake ? ' jc-fake' : ''}">${crest(t,34)}<span><b>${esc(t.name)}</b>
      <small>${t.rank ? '#' + t.rank + ' · ' : ''}قوة ${t.rating} · ${(t.frozen || t.members).length} ${(t.frozen || t.members).length === 1 ? 'ديرة' : 'ديرتين'}${t.fake ? ' · وهمي' : ''}</small></span></div>`).join('') || hint('ما فيه تحالفات للحين.')}</div>
    ${open ? `<div class="ja-row jc-fake-add">
      <label class="ja-field">تحالفات وهمية للتجربة<input id="jc-fake-n" type="number" inputmode="numeric" min="1" max="32" value="7"></label>
      ${btn(icon('plus',15) + ' أضف','fakeTeams','gold')}
      ${fakes ? btn(icon('x',15) + ' امسح الوهميين','clearFake','danger') : ''}
    </div>
    ${hint('الوهميين يدخلون القرعة والجدول عشان تشوف الشكل. ما ينضربون ولا ياخذون دنانير، ومواجهتهم تخلص بوقتها.')}` : ''}`);
}

function drawCard(s) {
  const r = s.rounds.at(-1), reg = s.teams.filter(t => t.registered).length;
  let body;
  if (['alliances','registration'].includes(s.phase)) body = `
    ${hint('لا قفلت التسجيل يثبت التصنيف وتنقسم الفرق: الأقوى يتأهلون مباشرة والباقي يلعبون التمهيدي لو العدد ما يركب.')}
    <div class="ja-actions">${btn(icon('lock',15) + ' اقفل التسجيل وجهّز القرعة','registerClose','gold', reg < 2 ? 'disabled' : '')}</div>`;
  else if (s.phase === 'waiting') body = `
    <div class="ja-row ja-apart">${tag(r.name)}${r.byes?.length ? tag(r.byes.length + ' متأهل مباشر','green') : ''}</div>
    ${hint(r.teams.length + ' تحالف بالسحب.' + (r.openAt != null && r.openAt <= s.now ? ' الشاشة مفتوحة للاعبين.' : ' الشاشة مقفلة على اللاعبين.'))}
    <div class="ja-actions">
      ${r.openAt == null || r.openAt > s.now ? btn(icon('eye',15) + ' افتح الشاشة للاعبين','showDraw') : ''}
      ${btn(icon('play',15) + ' ابدأ القرعة','startDraw','gold')}
    </div>`;
  else if (s.phase === 'draw') body = `
    <div class="ja-row ja-apart">${tag(r.name + ' · ' + r.picks.length + ' من ' + r.teams.length, 'green')}</div>
    <div class="ja-actions">
      ${goto(icon('shuffle',15) + ' افتح شاشة القرعة واسحب','draw','gold')}
      ${r.paused ? btn('كمّل القرعة','resumeDraw') : btn('اسحب الباقي مرة وحدة','autoDraw')}
    </div>
    ${hint('كل ضغطة «اسحب» تطيّر فريق لمكانه، وكل اللاعبين يشوفونه.')}`;
  else body = `${hint(s.phase === 'ceremony' ? 'خلص الموسم.' : 'خلصت قرعة ' + esc(r.name) + '. حدد المواعيد تحت.')}
    <div class="ja-actions">${goto('شاشة القرعة','draw')}${goto('شجرة البطولة','bracket')}</div>`;
  return card('shuffle','القرعة', body);
}

function matchRow(s,m) {
  const a = team(s,m.a), b = team(s,m.b), id = esc(m.id);
  const pair = `<div class="jc-pair">${crest(a,30)}<b>${esc(a?.name)}</b><i>×</i><b>${esc(b?.name)}</b>${crest(b,30)}</div>`;
  if (m.status === 'live' || m.status === 'paused') {
    const [x,y] = m.loss || [0,0];
    return `<div class="jc-match jc-live">${pair}
      <div class="jc-score"><span>${fmt(x)}%</span><div class="ja-meter"><i style="width:${Math.min(100,x)}%"></i></div><small>الخسارة</small><div class="ja-meter"><i style="width:${Math.min(100,y)}%"></i></div><span>${fmt(y)}%</span></div>
      <div class="ja-row ja-apart">${tag(m.status === 'live' ? 'شغالة' : 'متوقفة', m.status === 'live' ? 'green' : 'red')}
        ${m.status === 'live' ? `<span class="ja-note">باقي <b dir="ltr" data-until="${m.endAt}">${clock(Math.max(0,m.endAt - s.now))}</b></span>` : ''}</div>
      <div class="ja-actions">${goto('شوف المواجهة','battle/' + id)}${m.status === 'live' ? btn('أنهِ الحين','finishMatch','danger','data-match="' + id + '"') : btn('كمّل','resumeMatch','','data-match="' + id + '"')}</div>
    </div>`;
  }
  if (m.status === 'finished') {
    const w = team(s,m.winner);
    return `<div class="jc-match jc-done">${pair}<div class="ja-row ja-apart">${tag('فاز ' + (w?.name || ''),'green')}<span class="ja-note">${esc(m.reason || '')}</span></div>
      ${m.restoredAt ? hint('رجعت المدن مثل ما كانت' + (m.prize?.towns?.length ? ' · ' + m.prize.towns.length + ' ديرة أخذت ' + m.prize.dinars + ' دنانير' : '')) : m.real ? hint('ننتظر السيرفر يرجّع المدن…') : ''}
      ${goto('التقرير','battle/' + id,'small')}</div>`;
  }
  const at = m.startAt ?? (Math.ceil((s.now + HOUR) / HOUR) * HOUR);
  const len = Math.round((m.duration || 2 * HOUR) / MIN);
  return `<form class="jc-match jc-plan" data-ja-form="scheduleMatch" data-match="${id}">${pair}
    ${m.startAt != null ? `<div class="ja-row ja-apart">${tag(dayWord(m.startAt,s.now) + ' · ' + time(m.startAt))}<span class="ja-note">مدتها ${spanWord(m.duration)} · تبدأ بعد <b dir="ltr" data-until="${m.startAt}">${clock(Math.max(0,m.startAt - s.now))}</b></span></div>` : tag('بدون موعد','red')}
    <div class="jc-days">${['اليوم','بكرة','بعد بكرة'].map((w,i) => `<button type="button" class="ja-chip" data-jday="${i}" aria-pressed="${ksaDay(at) - ksaDay(s.now) === i}">${w}</button>`).join('')}</div>
    <div class="jc-when">
      <label class="ja-field">اليوم<input name="day" type="date" required value="${ksaDate(at)}"></label>
      <label class="ja-field">الساعة<input name="at" type="time" required value="${ksaTime(at)}"></label>
      <label class="ja-field">المدة<select name="duration">${LENGTHS.map(n => `<option value="${n}"${n === len ? ' selected' : ''}>${spanWord(n * MIN)}</option>`).join('')}${LENGTHS.includes(len) ? '' : `<option value="${len}" selected>${spanWord(len * MIN)}</option>`}</select></label>
    </div>
    <div class="ja-actions"><button type="submit" class="btn gold">${icon('calendar-clock',15)} ${m.startAt == null ? 'حدد الموعد' : 'غيّر الموعد'}</button>${btn(icon('play',15) + ' ابدأ الحين','startMatch','','data-match="' + id + '"')}</div>
  </form>`;
}
function matchesCard(s) {
  if (!s.matches.length) return card('calendar-days','المواعيد', hint('المواجهات تطلع هنا بعد القرعة: تحدد لكل وحدة يومها وساعتها ومدتها، وينزل موعدها للاعبين في تنبيهات البطولة علطول.'));
  const groups = [['شغالة الحين',[]],['بدون موعد',[]],['اليوم',[]],['بكرة',[]],['بعد بكرة',[]],['بعدين',[]],['خلصت',[]]];
  const put = (k,m) => groups.find(g => g[0] === k)[1].push(m);
  for (const m of [...s.matches].sort((x,y) => (x.startAt ?? Infinity) - (y.startAt ?? Infinity))) {
    if (m.status === 'live' || m.status === 'paused') put('شغالة الحين',m);
    else if (m.status === 'finished') put('خلصت',m);
    else if (m.startAt == null) put('بدون موعد',m);
    else { const d = ksaDay(m.startAt) - ksaDay(s.now); put(d <= 0 ? 'اليوم' : d === 1 ? 'بكرة' : d === 2 ? 'بعد بكرة' : 'بعدين', m); }
  }
  return card('calendar-days','المواعيد',
    hint('الوقت بتوقيت السعودية. أول ما تحفظ الموعد ينزل للاعبين في تنبيهات البطولة وصفحة المواجهات.') +
    groups.filter(g => g[1].length).map(([k,list]) => `<div class="jc-group"><h4>${k} <small>${list.length}</small></h4>${list.map(m => matchRow(s,m)).join('')}</div>`).join(''), 'jc-matches');
}

// «جائزه البطل انا احدده» (the owner, 19 Dec 2026): what each town of the champion, the runner-up and the semi-finalists gets.
// The values are set and paid on «الجوائز» (extras.js); here they are at a glance, with the button to it.
function prizeCard(s) {
  const r = s.rewards || [], names = ['البطل','الوصيف','نصف النهائي'];
  const line = (x,i) => `<div class="jc-prize"><b>${icon(i ? 'medal' : 'crown',16)} ${names[i]}</b><span>${fmt(x.money || 0)} ريال · ${fmt(x.dinar || 0)} دينار · ${fmt(x.pearl || 0)} لولو</span></div>`;
  const state = s.paid ? tag('انصرفت','green') : s.places?.length ? tag('جاهزة للصرف') : tag('تنصرف بعد النهائي','');
  return '<div class="jc-prizes">' + card('trophy','جوائز نهاية البطولة', `
    <div class="ja-row ja-apart">${state}</div>
    ${r.map(line).join('')}
    ${hint('لكل ديرة في التحالف. تقدر تغيرها لين تصرفها، وتوصل لديارهم مرة وحدة: الريالات والدنانير واللولو.')}
    <div class="ja-actions">${goto(icon('pencil',15) + (s.places?.length && !s.paid ? ' حدد وصرّف الجوائز' : ' حدد الجوائز'),'admin/awards','gold')}</div>`) + '</div>';
}

export function devConsole(s, payPanels) {
  const [next, where] = step(s);
  return `<div class="jc">
    <a class="jc-next" href="#" data-jc-scroll="${where}">${icon('sparkles',18)}<span><small>الخطوة الجاية</small>${esc(next)}</span></a>
    <div class="ja-grid">
      ${mine(s)}
      <div class="jc-draw">${drawCard(s)}</div>
    </div>
    <div class="jc-matches">${matchesCard(s)}</div>
    <div class="ja-grid">
      <div class="jc-teams-wrap">${teamsCard(s)}</div>
      ${payPanels}
    </div>
    ${prizeCard(s)}
    <div class="ja-grid">
      ${card('megaphone','كلمة للاعبين',`<form data-ja-form="announce" class="ja-stack">
        <label class="ja-field">تطلع لكل اللاعبين في تنبيهات البطولة<input id="ja-announcement" name="text" required maxlength="120" placeholder="مثال: القرعة الليلة الساعة ٩"></label>
        <div class="ja-actions"><button type="submit" class="btn gold">أرسل</button></div></form>`)}
      ${card('triangle-alert','موسم جديد من الصفر', hint('ينمسح كل شي في البطولة: التحالفات والدفع والقرعة والمواعيد. المدن نفسها ما تتأثر.') +
        '<div class="ja-actions">' + btn('ابدأ موسم جديد من الصفر','reset','danger','data-real="1"') + '</div>', 'jc-reset')}
    </div>
    <div class="ja-actions jc-more">${goto(icon('sliders-horizontal',15) + ' كل الأدوات المتقدمة','admin/season','small')}</div>
  </div>`;
}
// The day chips fill the date; the «الخطوة الجاية» line takes you to its card.
export function mountConsole(s, root) {
  root.querySelectorAll('[data-jday]').forEach(b => b.addEventListener('click', () => {
    const form = b.closest('form');
    form.querySelector('[name=day]').value = ksaDate(s.now + Number(b.dataset.jday) * DAY);
    form.querySelectorAll('[data-jday]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  }));
  root.querySelector('[data-jc-scroll]')?.addEventListener('click', e => {
    e.preventDefault();
    root.querySelector('.' + e.currentTarget.dataset.jcScroll)?.scrollIntoView({behavior:'smooth', block:'start'});
  });
}
