// copied from trials/jouf/alliances.mjs by trials/jouf/site.mjs (branch «دوري-أبطال-الجوف»): change it there
// Trial only. This has no connection to the live ally, allym or acct tables.
// Keep the old alliance's leader-first member order, colours, flags and private
// 60-message chat, but enforce two seats on this server independently of JOUF.allyOff.
import { ALLY_COLORS, FLAG_COLORS, FLAG_PATTERNS, FLAG_EMBLEMS, cleanFlag } from '../../js/jouf.js';
import { ERAS, WORLD, worldPlot, townNameKey } from '../../js/data.js';
import { milProfile, milStat, capacity, interceptChance, WEAPONS, WAR } from '../../js/war.js';
import { createModeration } from '../../src/moderation.js';
import { prepareCity } from './combat.mjs';

const DAY = 86_400_000;
let moderation = null; // made on first use, or the game server's own (setModeration): its word list is slow to build
export function setModeration(m) { moderation = m; }
const mod = () => (moderation ||= createModeration());
// src/worker.js's baseline filter, before the configurable rules in moderation.js.
const restricted = ['كلب','حمار','زق','خرا','سكس','شرموط','قحب','fuck','shit','sex'];
function check(ok, message) { if (!ok) throw new Error(message); }
export function cleanText(text, max = 200, name = false) {
  check(typeof text === 'string' && text.length <= max * 3, 'تحقق من طول النص');
  const value = text.normalize('NFKC').replace(/[\p{Cf}\p{Cc}<>]/gu, '').replace(/\s+/g, ' ').trim();
  check(value && value.length <= max, 'اكتب نصًا لا يتجاوز ' + max + ' حرفًا');
  check(!restricted.some(w => value.toLowerCase().includes(w)) &&
    !(name ? mod().blockedName : mod().blockedChat)(value),
    'هذا النص مخالف لقواعد اللعبة، جرّب صياغة أخرى');
  return value;
}

export const WEIGHTS = {attack:25, defense:20, economy:20, civil:15, stock:10, wins:10};
const clamp = x => Math.min(1, Math.max(0, x || 0));
const sum = (items, fn) => items.reduce((a,b) => a + fn(b), 0);
const round = x => Math.round(x * 10) / 10;

// Fixed reference points avoid a new, weaker entrant changing every other score.
// All component ceilings are trial proposals. Weapon / building data, interception
// chances and storage limits come from the same pure functions as the live game.
export function strength(p) {
  const buildings = p.buildings.filter(b => !b.flat);
  const profile = milProfile(buildings, new Map(buildings.map(b => [b.x+':'+b.y, b.wd||0])));
  profile.era = p.era;
  profile.fortUp = p.fortUp;
  const caps = capacity(profile);
  const working = b => b && b.wd < 85;
  const launch = (list,id) => sum(list.filter(working), b => {
    const stats = milStat(id,b.lvl);
    return (stats.salvo || 1) / stats.reload * (1 - b.wd / 100);
  });
  const aerial = working(profile.airbase)
    ? .3 * clamp(p.planes.spit) + .45 * clamp(p.planes.f15) + .25 * clamp(p.planes.b52) : 0;
  const fleet = sum(['bs','sub'], id => p.navy[id]?.state === 'done' ? .4 + .1 * clamp(p.navy[id].up) : 0);
  const attack = .4 * clamp(launch(profile.pads,'missilepad') / 2) +
    .2 * clamp(launch(profile.bases,'dronebase') / 8) + .25 * aerial + .15 * fleet;
  const defense = .4 * clamp(interceptChance(profile,'missile') / .58) +
    .25 * clamp(interceptChance(profile,'drone') / .85) +
    .25 * clamp(interceptChance(profile,'storm') / .85) + .1 * clamp(caps.intc / 90);
  // Synthetic net daily earnings are intentionally separate from cash on hand.
  const loadout = 20 * (WEAPONS.missile2.price + WEAPONS.missile2.fee) + 40 * WAR.interceptor.price;
  const economy = .6 * clamp(p.income / (loadout * 2)) + .4 * clamp(Math.sqrt(p.money / (loadout * 100)));
  const civil = .5 * clamp(Math.sqrt(p.pop / 110000)) + .3 * clamp(p.era / ERAS.at(-1).id) +
    .2 * clamp(sum(buildings, b => (b.lvl || 0) + 1) / 180);
  const ammo = kind => sum(Object.entries(p.arsenal), ([w,n]) => WEAPONS[w]?.kind === kind ? n : 0);
  const stock = .4 * clamp(ammo('missile') / 100) + .25 * clamp(ammo('drone') / 80) +
    .35 * clamp(p.arsenal.intc / 75);
  // A short record gets less weight than a sustained one.
  const wins = (p.victories + 1) / (p.victories + p.defeats + 4);
  return Object.fromEntries(Object.entries({attack, defense, economy, civil, stock, wins})
    .map(([k,v]) => [k, round(100 * clamp(v))]));
}

// One peak per Saudi calendar day, plus an inclusive rolling 7 × 24 h cut-off.
// Keep the components, not just a total: all dates use the same approved weights.
export function ratePlayer(p, now, weights = WEIGHTS) {
  const day = Math.floor((now + 3 * 3600_000) / DAY);
  const weighted = scores => round(sum(Object.keys(WEIGHTS), k => weights[k] * scores[k]) / 100);
  const scores = strength(p);
  p.scores = scores;
  p.current = weighted(scores);
  p.samples = (p.samples || []).filter(x => x.at <= now && x.at > now - 7 * DAY);
  const same = p.samples.find(x => x.day === day);
  if (!same) p.samples.push({day,at:now,scores});
  else if (weighted(same.scores) <= p.current) Object.assign(same, {at:now,scores});
  p.historic = Math.max(...p.samples.map(x => weighted(x.scores)));
  p.rating = Math.round(Math.max(p.current, p.historic));
  return p.rating;
}

const NAMES = [
  'صقور الجوف','ملوك الشمال','ذئاب الصحراء','فرسان دومة','أفاعي الوادي','فهود الليل','نمور العرين','صقور سكاكا',
  'تنانين النار','غزلان النفود','حرس القلعة','عقارب الصحراء','قروش الخليج','عنقاء الشرق','سيوف العز','دببة الشمال',
  'نسور القريات','درع طبرجل','فرسان النخيل','صواعق نجد','أبناء الوادي','أسود الحزم','طلائع المجد','حراس الحدود',
  'أبطال الحماد','قلعة الجوف','رماة الشمال','فخر العروبة','أشبال صوير','أهل العز','مغاوير الليل','حلف البيداء',
  'أبناء الواحة','فرسان السحاب','كتيبة الصقور'
];
const COLORS = ['#efbc60','#419eed','#ccd9ea','#f35455','#58cf8e','#a273ec','#f69a42','#51d8d1',
  '#e34948','#eeb554','#c2cedc','#42c994','#428aee','#ed62ac','#f6cf67','#46c6c0'];
const EMBLEMS = ['eagle','lion','wolf','horse','palm','moon','lion','falcon','castle','sun','crown','palm','moon','laurel','swords','camel'];
const OWNERS = ['أبو يعقوب','أبو مشعل','إبراهيم','أبو تركي','فيصل','طلال','أبو متعب','عمر','سلمان','حسام','أبو حمد','نايف',
  'سعد','خالد','سند','أبو فهد','عبدالله','بدر','وليد','يزيد','بندر','سعود','رائد','مهند','نواف','جميل','فراس','خليل',
  'أبو منصور','مشاري','فهد','تركي','حمد','عبدالرحمن','غازي','ماجد','أنس','براء','يحيى','ناصر','فارس','حاتم'];
const TOWNS = [3,2,4,0,1,5,6,7,8,9,10,11,12,13,14,15,16].map(i => WORLD.places[i]);
const DISTRICTS = ['','شرق ','غرب ','شمال ','جنوب ','حصن ','واحة ','دار ','وادي ','بوابة '];
const SHIFTS = [[0,0],[1,0],[-1,0],[0,-1],[0,1],[1,1],[-1,1],[1,-1],[-1,-1],[2,0]];
function seedPlayer(i, quality, now, usedPlots) {
  const place = TOWNS[i % TOWNS.length], zone = Math.floor(i / TOWNS.length);
  const [dx,dy] = SHIFTS[zone] || [2,-1];
  let plot = worldPlot(place.x+dx, place.y+dy);
  while (usedPlots.has(plot)) plot = (plot + 1) % (WORLD.cols * WORLD.rows);
  usedPlots.add(plot);
  const pop = Math.round(ERAS[4].pop + 101_000 * ((quality - .4) / .6));
  const p = {
    id:'p'+(i+1), index:i+1, plot,
    name:OWNERS[i % OWNERS.length] + (i >= OWNERS.length ? ' '+(1+Math.floor(i/OWNERS.length)) : ''),
    city:(DISTRICTS[zone] ?? zone + ' ') + place.name, era:pop >= ERAS[5].pop ? 5 : 4, pop,
    money:Math.floor(25e6 * quality ** 2), dinar:Math.round(25*quality), pearl:Math.round(80*quality),
    income:Math.round(520000 * quality ** 2),
    victories:Math.floor(30*quality), defeats:Math.round(25*(1-quality)), trophies:0
  };
  prepareCity(p,quality);
  // A simulated pre-registration record gives the anti-tanking rule a baseline.
  ratePlayer(p,now-DAY);
  ratePlayer(p,now);
  return p;
}
const player = (s,id) => s.players.find(p => p.id === id);
const team = (s,id) => s.teams.find(t => t.id === id);
const memberOf = (s,id) => s.teams.find(t => t.members.includes(id));
const beforeLock = s => ['alliances','registration'].includes(s.phase);
const minEra = s => Math.max(4, s.settings?.minEra || 4);
function freshTeam(id, identity, members, since) {
  return {id,...identity,members,since,registered:false,locked:false,rank:0,rating:0,
    wins:0,losses:0,trophies:0,chat:[],requests:[],invites:[]};
}

export function seedAlliances(s,count = 17) {
  check(Number.isInteger(count) && count >= 2 && count <= 128, 'عدد التحالفات من 2 إلى 128');
  s.teams = [];
  s.players = [];
  s.weights = {...WEIGHTS};
  const plots = new Set(), now = s.now;
  for (let i=0;i<count;i++) {
    const q = 1 - .58 * i / (count - 1);
    const members = [seedPlayer(i*2,q,now,plots), seedPlayer(i*2+1,q-.015,now,plots)];
    s.players.push(...members);
    const teamData = freshTeam('t'+(i+1),{
      name:NAMES[i] || 'كتيبة الجوف '+(i+1),
      crest:i,color:COLORS[i%COLORS.length],
      description:['نحمي مدن الجوف من السماء.','من حصون الشمال إلى قمة الدوري.','نقرأ أثر الخصم بين الكثبان.','من قلب دومة الجندل، يدًا بيد.'][i] ||
        'من '+members[0].city+' و'+members[1].city+' ننافس على كأس الجوف.',
      flag:cleanFlag({c1:FLAG_COLORS[[5,4,3,2,0,6,9,7][i%8]],c2:i%3===2 ? FLAG_COLORS[5] : FLAG_COLORS[1],
        pat:FLAG_PATTERNS[i%FLAG_PATTERNS.length][0],em:EMBLEMS[i%EMBLEMS.length]})
    },members.map(p=>p.id),now - (270 - i)*DAY);
    teamData.wins = Math.floor(q * 18);
    teamData.losses = Math.round((1 - q) * 12) + 1;
    teamData.registered = true;
    s.teams.push(teamData);
  }
  s.teamSeq = count;
  // Three free accounts make creation, invitations and applications independently testable.
  [.88,.83,.60].forEach((q,i) => s.players.push(seedPlayer(2*count+i,q,now,plots)));
  rank(s,now);
}

export function rank(s,now) {
  for (const p of s.players) ratePlayer(p,now,s.weights);
  for (const t of s.teams) {
    t.rating = Math.round(sum(t.members, id=>player(s,id).rating) / (s.real ? Math.max(1,t.members.length) : 2));
    t.rank = 0;
  }
  const ordered = s.teams.filter(t=>t.registered).sort((a,b) => b.rating - a.rating || a.since - b.since);
  ordered.forEach((t,i)=>t.rank=i+1);
  return ordered;
}
// «يشارك اي شخص سوا تحالف … ومايهم كم عضو» (the owner, 18 Dec 2026): in the real season a paid founder's
// alliance takes part from the moment it exists, one member or two, whatever the town's stage.
function eligible(s,t) {
  check(s.real ? t.members.length >= 1 : t.members.length === 2, 'أكمل التحالف بعضوين قبل التسجيل');
  for (const id of t.members) {
    const p = player(s,id);
    check(p && (s.real || p.era >= minEra(s)), 'يبدأ التسجيل من مرحلة '+ERAS[minEra(s)].name);
    check(!p.activeWar && !p.incoming && !p.outgoing, 'يلزم انتهاء الحرب والهجمات القائمة قبل الاعتماد');
    check(!s.teams.some(x => x.id !== t.id && (x.members.includes(id) || x.frozen?.includes(id))),
      'لا يمكن المشاركة مع تحالفين في الموسم نفسه');
  }
}

export function lockAlliances(s) {
  const registered = s.teams.filter(t=>t.registered);
  check(registered.length >= 2, 'سجّل تحالفين على الأقل قبل إغلاق التسجيل');
  const seen = new Set();
  for (const t of registered) {
    check(!t.locked && !t.frozen, 'تم اعتماد المشاركين مسبقًا');
    eligible(s,t);
    for (const id of t.members) {
      check(!seen.has(id), 'لا يمكن تسجيل اللاعب مرتين');
      seen.add(id);
    }
  }
  const ordered = rank(s,s.now);
  for (const t of ordered) {
    t.locked = true;
    t.frozen = [...t.members];
  }
  return ordered.map(t=>t.id);
}

export function renewAlliances(s) {
  for (const t of s.teams) {
    t.registered = false;
    t.locked = false;
    t.invites = [];
    t.requests = [];
    delete t.frozen;
    delete t.excluded;
    delete t.protectedUntil;
  }
  s.teamSeq = Math.max(0,...s.teams.map(t=>Number(t.id.slice(1))));
  rank(s,s.now);
}

function identity(s,body,current) {
  const name = cleanText(body.name,24,true);
  check(/^[\p{L}\p{M}\p{Nd} _-]+$/u.test(name) && name.match(/\p{L}/gu)?.length >= 2, 'اختر اسمًا بحرفين على الأقل');
  check(!s.teams.some(t => t!==current && townNameKey(t.name) === townNameKey(name)), 'اسم التحالف مستخدم');
  const description = body.description ? cleanText(body.description,100,true) : '';
  check(Number.isInteger(body.crest) && body.crest >= 0 && body.crest <= 15, 'اختر شعار التحالف');
  check([...ALLY_COLORS,...FLAG_COLORS,...COLORS].includes(body.color), 'اختر لونًا من القائمة');
  const flag = cleanFlag({c1:body.flag?.c1,c2:body.flag?.c2,pat:body.flag?.pat,
    em:FLAG_EMBLEMS.find(([key])=>key===body.flag?.em)?.[0]});
  check(flag.c1!==flag.c2,'اختر لونين مختلفين للعلم');
  return {name,description,crest:body.crest,color:body.color,flag};
}
// «يرفع من جواله … تجيني بلوحه التحكم … اشوفه واقيمه» (the owner, 18 Dec 2026): a picture the phone made small (128 px),
// shown to others only once the developer approves it; until then the ready crest stands in.
export const UPLOAD_MAX = 16000;
const PICTURE = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
function takeUpload(t,body,now) {
  if (body.upload === null) { delete t.upload; return; }
  if (body.upload === undefined) return;
  check(typeof body.upload==='string' && body.upload.length<=UPLOAD_MAX && PICTURE.test(body.upload),'الصورة كبيرة أو غير مدعومة');
  t.upload = {img:body.upload,status:'pending',at:now};
}
// «تاكيد انه دفع … بالتحكم انا اضغط» (the owner): the leader pays in the Telegram bot, writing his town's name there;
// the developer finds the town and marks it paid. Only a paid player can found an alliance; the invited one joins free.
export const PAY_BOT = 'https://t.me/GamesVamosbot';
const paid = (s,id) => !!s.paid?.[id];

function clearOffers(s,id) {
  for (const t of s.teams) {
    t.requests = t.requests.filter(x=>x!==id);
    t.invites = t.invites.filter(x=>x!==id);
  }
}
function available(s,p) {
  check(p && !memberOf(s,p.id), 'اللاعب عضو في تحالف بالفعل');
  check(s.real || p.era >= minEra(s), 'المشاركة متاحة من مرحلة '+ERAS[minEra(s)].name);
}
function openSeat(s,t) {
  check(s.settings?.alliancesOpen !== false, 'أوقف المطور تكوين التحالفات مؤقتًا');
  check(t && !t.locked && t.members.length===1, 'لا يوجد مقعد متاح في هذا التحالف');
}
function join(s,t,p,now) {
  openSeat(s,t);
  available(s,p);
  t.members.push(p.id);
  t.invites = [];
  t.requests = [];
  clearOffers(s,p.id);
  if (beforeLock(s)) rank(s,now);
  return 'اكتمل تحالف '+t.name;
}
function privateMessage(s,t,p,body,now) {
  const text = cleanText(body.text);
  const msg = {at:now,by:p.id,text};
  if (body.target) {
    check(player(s,body.target), 'اختر مدينة موجودة');
    msg.target = body.target;
    if (body.x !== undefined || body.y !== undefined) {
      check([body.x,body.y].every(v=>Number.isInteger(v)&&v>=0&&v<100),'حدّد موقعًا داخل المدينة');
      msg.x = body.x;
      msg.y = body.y;
    }
  }
  const latest = t.chat.findLast(m=>m.by===p.id);
  check(!latest || latest.text!==text || latest.target!==msg.target || latest.x!==msg.x || latest.y!==msg.y ||
    now-latest.at>5000, 'أرسلت الرسالة للتو');
  t.chat.push(msg);
  t.chat = t.chat.slice(-60);
}

const ACTIONS = new Set(['fakeTeams','clearFake','devFresh','teamPaid','crestReview','teamEligibility','teamCreate','teamEdit','teamInvite','teamJoin','teamAccept','teamDecline',
  'teamRequest','teamReject','teamCancel','teamLeave','teamKick','teamChat','teamRegister','teamWithdraw','teamWeights']);
export function alliancesAction(s,action,body,now,ctx) {
  if (!ACTIONS.has(action)) return false;
  // «أقدر أحط ناس وهميين … أبي أشوف القرعة شلون شكله» (the owner, 19 Dec 2026): made-up alliances of two made-up towns,
  // registered at once, to try the draw; they never touch a real town (the game's war knows only real towns, «u…»)
  if (action==='fakeTeams') {
    check(ctx.admin, 'للمطور فقط');
    check(beforeLock(s), 'الوهميين ينضافون قبل قفل التسجيل');
    const n = body.count;
    check(Number.isInteger(n) && n>=1 && n<=32, 'اختر من 1 إلى 32 تحالف');
    check(s.teams.length + n <= 64, 'كثير: الحد 64 تحالف');
    const used = new Set(s.players.map(p=>p.plot));
    for (let i=0;i<n;i++) {
      const k = s.fakeSeq = (s.fakeSeq||0) + 1, q = .97 - .55 * Math.random();
      const members = [seedPlayer(2*k,q,now,used), seedPlayer(2*k+1,q-.015,now,used)];
      members.forEach((p,j)=>{ p.id = 'f'+(2*k+j); p.fake = true; });
      s.players.push(...members);
      let name = NAMES[(k-1) % NAMES.length], extra = 1;
      while (s.teams.some(t => townNameKey(t.name) === townNameKey(name))) name = NAMES[(k-1) % NAMES.length]+' '+(++extra);
      const t = freshTeam('t'+(++s.teamSeq),{name,crest:k%16,color:COLORS[k%COLORS.length],description:'تحالف وهمي للتجربة',
        flag:cleanFlag({c1:FLAG_COLORS[[5,4,3,2,0,6,9,7][k%8]],c2:k%3===2 ? FLAG_COLORS[5] : FLAG_COLORS[1],
          pat:FLAG_PATTERNS[k%FLAG_PATTERNS.length][0],em:EMBLEMS[k%EMBLEMS.length]})},members.map(p=>p.id),now);
      t.registered = true; t.fake = true;
      s.teams.push(t);
    }
    rank(s,now);
    return 'انضاف '+n+' تحالف وهمي';
  }
  if (action==='clearFake') {
    check(ctx.admin, 'للمطور فقط');
    check(beforeLock(s), 'القرعة مقفلة: ابدأ موسم جديد من الصفر عشان تمسحهم');
    const gone = new Set(s.players.filter(p=>p.fake).map(p=>p.id));
    const n = s.teams.filter(t=>t.fake).length;
    s.teams = s.teams.filter(t=>!t.fake);
    s.players = s.players.filter(p=>!p.fake);
    for (const t of s.teams) { t.invites = t.invites.filter(x=>!gone.has(x)); t.requests = t.requests.filter(x=>!gone.has(x)); }
    rank(s,now);
    return 'انمسح '+n+' تحالف وهمي';
  }
  // «أبي ديرة المطور تكون جديدة … كأنه شخص عادي يدخل اللعبة» (the owner, 19 Dec 2026): the developer's town goes back to a newcomer:
  // no alliance, no payment, no invitations
  if (action==='devFresh') {
    check(ctx.admin, 'للمطور فقط');
    const id = ctx.devId;
    check(id, 'ما لقيت ديرتك');
    const t = s.teams.find(x => x.members.includes(id) || x.frozen?.includes(id));
    check(!t || (beforeLock(s) && !t.frozen), 'ديرتك داخل القرعة: اضغط «موسم جديد من الصفر» أول');
    if (t) {
      if (t.members[0]===id) s.teams = s.teams.filter(x=>x!==t);
      else { t.members = t.members.filter(x=>x!==id); t.chat = []; }
    }
    clearOffers(s,id);
    if (s.paid) delete s.paid[id];
    rank(s,now);
    return 'رجعت ديرتك جديدة: ما دفعت وما عندك تحالف';
  }
  if (action==='teamPaid') {
    check(ctx.admin, 'للمطور فقط');
    const p = player(s,body.player);
    check(p && typeof body.paid==='boolean', 'اختر المدينة');
    s.paid ||= {};
    if (body.paid) s.paid[p.id] = {at:now};
    else {
      check(!s.teams.some(t=>t.members[0]===p.id), 'أسّس تحالفه، ما يمديك تلغي الدفع');
      delete s.paid[p.id];
    }
    return body.paid ? 'انفتحت البطولة لـ«'+p.city+'»' : 'أُلغي دفع «'+p.city+'»';
  }
  if (action==='crestReview') {
    check(ctx.admin, 'للمطور فقط');
    const t = team(s,body.team);
    check(t?.upload?.status==='pending' && typeof body.ok==='boolean', 'ما فيه شعار بانتظار المراجعة');
    t.upload.status = body.ok ? 'ok' : 'no';
    return body.ok ? 'اعتمدت شعار '+t.name : 'رفضت شعار '+t.name+' ورجع للشعار الجاهز';
  }
  if (action==='teamEligibility') {
    check(ctx.admin, 'للمطور فقط');
    check(beforeLock(s), 'اعتمدت المشاركة لهذا الموسم');
    const t = team(s,body.team);
    check(t && typeof body.registered === 'boolean','اختر التحالف وحالة التسجيل');
    if (body.registered) eligible(s,t);
    t.excluded = !body.registered;
    t.registered = body.registered;
    rank(s,now);
    return t.registered ? 'أُعيد التحالف إلى القائمة' : 'استُبعد التحالف من التسجيل';
  }
  if (action==='teamWeights') {
    check(ctx.admin,'للمطور فقط');
    check(beforeLock(s),'التصنيف ثابت منذ اعتماد المشاركين');
    const keys = Object.keys(WEIGHTS);
    check(keys.every(k=>Number.isInteger(body.weights?.[k]) && body.weights[k]>=0) &&
      sum(keys,k=>body.weights[k])===100, 'مجموع الأوزان يجب أن يساوي 100');
    s.weights = Object.fromEntries(keys.map(k=>[k,body.weights[k]]));
    rank(s,now);
    return 'تم تحديث أوزان التصنيف';
  }
  const me = player(s,ctx.player);
  check(me, 'اختر لاعبًا لتجربة خصائص التحالف');
  const mine = memberOf(s,me.id), target = team(s,body.team);
  if (action==='teamCreate') {
    check(s.settings?.alliancesOpen!==false,'تكوين التحالفات متوقف مؤقتًا');
    available(s,me);
    check(paid(s,me.id), 'أنشئ تحالفك من بوت التلقرام أول، وبعد ما يتأكد الدفع تنفتح لك');
    const info = identity(s,body);
    clearOffers(s,me.id);
    const fresh = freshTeam('t'+(++s.teamSeq),info,[me.id],now);
    if (s.real && beforeLock(s)) fresh.registered = true;
    takeUpload(fresh,body,now);
    s.teams.push(fresh);
    if (beforeLock(s)) rank(s,now);
    return 'أنشأت تحالف '+info.name;
  }
  if (['teamRequest','teamJoin','teamDecline','teamCancel'].includes(action)) {
    available(s,me);
    openSeat(s,target);
    if (action==='teamJoin' || action==='teamDecline') {
      check(target.invites.includes(me.id),'انتهت الدعوة');
      if (action==='teamJoin') return join(s,target,me,now);
      target.invites = target.invites.filter(id=>id!==me.id);
      return 'رُفضت الدعوة';
    }
    if (action==='teamCancel') {
      target.requests = target.requests.filter(id=>id!==me.id);
      return 'ألغيت طلبك';
    }
    check(!target.requests.includes(me.id), 'طلبك قيد المراجعة');
    target.requests.push(me.id);
    return 'أُرسل طلبك لقائد التحالف';
  }
  check(mine, 'لست عضوًا في تحالف');
  if (action==='teamChat') {
    privateMessage(s,mine,me,body,now);
    return;
  }
  if (action!=='teamLeave') check(mine.members[0]===me.id,'لقائد التحالف فقط');
  check(!mine.locked,'تثبّت الأعضاء حتى نهاية مشاركة التحالف');
  if (action==='teamRegister' || action==='teamWithdraw') {
    check(s.phase==='registration' && !mine.frozen, 'التسجيل مغلق');
    if (action==='teamRegister') {
      check(!mine.excluded, 'راجع المطور لاستعادة أهلية التسجيل');
      eligible(s,mine);
      check(!mine.registered, 'التحالف مسجّل مسبقًا');
    }
    mine.registered = action==='teamRegister';
    rank(s,now);
    return mine.registered ? 'تم تسجيل التحالف' : 'تم سحب التسجيل';
  }
  if (action==='teamEdit') {
    check(!mine.frozen, 'يمكن تحديث هوية التحالف في الموسم المقبل');
    Object.assign(mine,identity(s,body,mine));
    takeUpload(mine,body,now);
    return body.upload ? 'تم حفظ الهوية، والشعار بانتظار موافقة المطور' : 'تم تحديث هوية التحالف';
  }
  if (action==='teamLeave' || action==='teamKick') {
    const id = action==='teamLeave' ? me.id : mine.members[1];
    check(id, 'لا يوجد عضو آخر');
    mine.members = mine.members.filter(x=>x!==id);
    // A later recruit cannot read the previous partnership's conversation.
    mine.chat = [];
    mine.invites = [];
    mine.requests = [];
    if (beforeLock(s)) {
      if (!s.real) mine.registered = false;
      // A founder who leaves alone ends the alliance; he can found another one (he paid once).
      if (!mine.members.length) s.teams = s.teams.filter(t=>t!==mine);
      rank(s,now);
    }
    return action==='teamLeave' ? 'غادرت التحالف' : 'تم استبعاد العضو';
  }
  const other = player(s,body.player);
  openSeat(s,mine);
  available(s,other);
  if (action==='teamInvite') {
    mine.invites = [other.id]; // The previous alliance rule: one outgoing offer.
    return 'دُعي '+other.name+' للانضمام';
  }
  check(mine.requests.includes(other.id),'لا يوجد طلب من هذا اللاعب');
  if (action==='teamAccept') return join(s,mine,other,now);
  mine.requests = mine.requests.filter(id=>id!==other.id);
  return 'رُفض طلب الانضمام';
}

// Whitelist both teams and players. Never spread a whole player, even for a teammate.
// No army information, live population deltas, budgets or private offers in the public feed.
export function alliancesView(s,now,ctx) {
  const mine = memberOf(s,ctx.player);
  const teams = s.teams.map(({id,name,description,flag,crest,color,since,members,registered,locked,
    frozen,rank,rating,wins,losses,trophies,excluded,protectedUntil,upload,fake})=>({id,name,description,flag,crest,color,since,members,
      registered,locked,frozen,rank,rating,wins,losses,trophies,excluded,protectedUntil,fake,
      // an uploaded crest: everyone sees it once approved; its own alliance sees it waiting too
      ...upload && (upload.status==='ok' || (mine?.id===id && upload.status==='pending')) ? {img:upload.img} : {},
      ...upload && mine?.id===id ? {imgState:upload.status} : {}}));
  const players = s.players.map(({id,name,city,plot,era,rating,trophies,scores,historic,current,pop,fake})=>({
    id,name,city,plot,era,rating,trophies,fake,...ctx.admin ? {scores,historic,current,pop} : {}
  }));
  const free = ctx.player && !mine;
  return {
    teams,players,weights:s.weights,allianceChat:mine?.chat || [],
    allianceRequests:mine?.members[0]===ctx.player ? mine?.requests || [] : [],
    allianceInvites:mine?.members[0]===ctx.player ? mine?.invites || [] : [],
    payBot:PAY_BOT, allyPaid:!!(ctx.player && paid(s,ctx.player)),
    ...ctx.admin ? {paidList:Object.keys(s.paid||{}),
      crestQueue:s.teams.filter(t=>t.upload?.status==='pending').map(t=>({team:t.id,name:t.name,img:t.upload.img,at:t.upload.at}))} : {},
    myOffers:free ? s.teams.filter(t=>t.invites.includes(ctx.player)).map(t=>t.id) : [],
    myApplications:free ? s.teams.filter(t=>t.requests.includes(ctx.player)).map(t=>t.id) : []
  };
}
