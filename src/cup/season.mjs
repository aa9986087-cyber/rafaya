// copied from trials/jouf/season.mjs by trials/jouf/site.mjs (branch «دوري-أبطال-الجوف»): change it there
// Isolated championship clock. All competition timestamps are milliseconds since the
// Unix epoch, independent of the city's simulation day. Store only plain JSON data.
import { randomInt } from './crypto-web.mjs';
import { seedAlliances, lockAlliances, cleanText, rank } from './alliances.mjs';
import { startCombat, tickCombat, resumeCombat } from './combat.mjs';
import { archive } from './extras.mjs';

const MIN = 60_000, HOUR = 60 * MIN, REST = 24 * HOUR, GRACE = 6 * HOUR;
const roundNames = { 2: 'النهائي', 4: 'نصف النهائي', 8: 'ربع النهائي' };
function check(condition, message) {
  if (!condition) throw new Error(message);
}

// Keep the best n - 2*(n - floorPowerOfTwo(n)) in the main draw. E.g. 17 teams
// gives ranks 1...15 byes and a single playoff between the other two.
export function planRound(ranked) {
  const n = ranked.length;
  check(n >= 2 && new Set(ranked).size === n, 'يجب اعتماد تحالفين مختلفين على الأقل');
  const main = 2 ** Math.floor(Math.log2(n));
  const preliminary = n !== main;
  const direct = preliminary ? 2 * main - n : 0;
  return {
    name: preliminary ? 'الدور التمهيدي' : roundNames[n] || 'دور الـ' + n,
    preliminary,
    byes: ranked.slice(0, direct),
    teams: ranked.slice(direct)
  };
}

const current = s => s.rounds.at(-1);
const team = (s,id) => s.teams.find(t => t.id === id);
const roundMatches = s => s.matches.filter(m => m.round === current(s)?.id);
const openStages = new Set(['alliances','registration']);
const concurrent = 2;
const ksa = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
  timeZone: 'Asia/Riyadh', day:'numeric', month:'short', hour:'numeric', minute:'2-digit'
});
function notify(s,at,id,text) {
  if (Object.hasOwn(s.sent, id)) return false;
  s.sent[id] = true;
  s.notifications.unshift({id, at, text});
  if (s.notifications.length > 80) s.notifications.length = 80;
  return true;
}
function updateNotice(s,now,text) {
  notify(s,now,'n'+(++s.serial),text);
}
function reminder(s,now,id,time,thresholds,title) {
  if (!(time > now)) return false;
  // At a jump in virtual time send only the nearest relevant reminder.
  const minutes = thresholds.find(n => time - now <= n * MIN);
  if (!minutes) return false;
  return notify(s,now,[id,time,minutes].join('-'), title + ' خلال ' +
    (minutes === 60 ? 'ساعة' : minutes === 5 ? '5 دقائق' : minutes + ' دقيقة'));
}
function within(n,low,high) {
  check(Number.isSafeInteger(n) && n >= low && n <= high, 'القيمة خارج النطاق المسموح');
  return n;
}
function date(ms,now) {
  return within(ms, now, now + 366 * REST);
}

function openRound(s, ids, now, restUntil) {
  const plan = planRound(ids);
  const seeded = s.settings.seeded && !s.rounds.some(r => !r.preliminary);
  const r = {
    id:'r'+(s.rounds.length+1), ...plan, picks:[], seeded, paused:false,
    openAt:now, drawAt:now+15*MIN, earliestStart:restUntil
  };
  // «بعدين انا اختار وقته» (the owner, 18 Dec 2026): in the real season the draw waits for the developer,
  // and its screen stays closed to players until he opens it or starts it.
  if (s.real) Object.assign(r,{openAt:null,drawAt:null});
  s.rounds.push(r);
  s.phase = 'waiting';
  updateNotice(s,now,s.real ? 'اكتمل '+r.name+' · موعد القرعة يعلنه المطور' : 'موعد قرعة '+r.name+' · '+ksa.format(r.drawAt));
}
function closeRegistration(s,now) {
  check(s.phase === 'registration','التسجيل مغلق');
  const ids = lockAlliances(s);
  check(ids.length >= 2,'يلزم تسجيل تحالفين على الأقل');
  s.ranking = ids;
  for (const id of ids) {
    const t = team(s,id);
    t.locked = true;
    t.protectedUntil = null;
    for (const pid of t.frozen) s.protections[pid] = 'active';
  }
  updateNotice(s,now,'اعتماد '+ids.length+' تحالفًا وتثبيت التصنيف والأعضاء وبدء الحماية');
  openRound(s,ids,now,now);
}
function beginDraw(s,now) {
  check(s.phase === 'waiting','لا توجد قرعة بانتظار البدء');
  const r = current(s);
  r.openAt = Math.min(r.openAt ?? now,now);
  r.drawAt = now;
  s.phase = 'draw';
  updateNotice(s,now,'بدأ بث قرعة '+r.name);
}
function selectTeam(s,now,{round,count}) {
  const r = current(s);
  check(s.phase === 'draw' && !r.paused, 'القرعة غير متاحة الآن');
  // Both values are mandatory. A retried POST cannot consume a second pick or
  // spill into the next round, even if the network fails during the animation.
  check(round === r.id && count === r.picks.length, 'تم تحديث القرعة. راجع آخر سحبة');
  const half = r.teams.length/2;
  const pool = r.seeded ? r.teams.slice(count%2*half, (count%2+1)*half) : r.teams;
  const candidates = pool.filter(id => !r.picks.some(p => p.team === id));
  const selected = candidates[randomInt(candidates.length)];
  r.picks.push({team:selected,at:now});
  if (!(count % 2)) return;
  const duration = (r.teams.length === 2 && !r.preliminary ? s.settings.final : s.settings.normal) * MIN;
  const wave = Math.floor(count / (2 * concurrent));
  // the real season: a pair waits for the developer to set its day, hour and length («أقدر أحدد متى وقتها», the owner, 19 Dec 2026)
  const startAt = s.real ? null : Math.max(now + HOUR,r.earliestStart) + wave * (duration + 15 * MIN);
  s.matches.push({
    id:'m'+(s.matches.length+1), round:r.id, a:r.picks[count-1].team, b:selected,
    startAt,duration,endAt:startAt == null ? null : startAt+duration,status:'scheduled',winner:null,
    endedAt:null,reason:'',loss:[0,0],pausedAt:null,pausedMs:0,resumeAt:null
  });
  if (r.picks.length !== r.teams.length) return;
  r.publishedAt = now;
  s.phase = 'matches';
  if (s.real) {
    updateNotice(s,now,'اكتملت قرعة '+r.name+' · مواعيد المواجهات تنزل هنا أول ما يحددها المطور');
    return;
  }
  // The earlier pairs may have waited while the developer disconnected.
  roundMatches(s).forEach((m,i) => {
    setStart(m,Math.max(now+HOUR,r.earliestStart)+Math.floor(i/concurrent)*(duration+15*MIN));
    updateNotice(s,now,fixture(s,m)+' · '+ksa.format(m.startAt));
  });
}
function autoDraw(s,now) {
  if (s.phase === 'waiting') beginDraw(s,now);
  check(s.phase === 'draw','لا توجد قرعة مفتوحة');
  const r = current(s);
  while (s.phase === 'draw') selectTeam(s,now,{round:r.id,count:r.picks.length});
}
const clockText = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {timeZone:'Asia/Riyadh', hour:'numeric', minute:'2-digit'});
const dateText = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {timeZone:'Asia/Riyadh', weekday:'long', day:'numeric', month:'long'});
const ksaDay = at => Math.floor((at + 3 * HOUR) / REST);
// «اليوم» / «بكرة» / «بعد بكرة» or the date, in Saudi time
export function day(at,now) {
  const d = ksaDay(at) - ksaDay(now);
  return d === 0 ? 'اليوم' : d === 1 ? 'بكرة' : d === 2 ? 'بعد بكرة' : dateText.format(at);
}
export function span(ms) {
  const m = Math.round(ms / MIN), h = Math.floor(m / 60), r = m % 60;
  const hours = h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : h ? h + ' ساعات' : '';
  return [hours, r ? r + ' دقيقة' : ''].filter(Boolean).join(' و') || '0 دقيقة';
}
function fixture(s,m) {
  return team(s,m.a).name+' × '+team(s,m.b).name;
}
function setStart(m,startAt) {
  m.startAt = startAt;
  m.endAt = startAt + m.duration;
}

function release(s,id,now) {
  const t = team(s,id);
  t.locked = false;
  t.protectedUntil = now + GRACE;
  for (const pid of t.frozen) s.protections[pid] = t.protectedUntil;
}

// Protection follows the frozen player, including the six hours after exit.
// For integration: consult for every hostile operation in both directions.
export function conflictAllowed(s,from,to,now) {
  const protectedPlayer = p => s.protections[p] === 'active' || s.protections[p] > now;
  if (!protectedPlayer(from) && !protectedPlayer(to)) return true;
  if (s.phase !== 'matches') return false;
  return roundMatches(s).some(m => {
    if (m.status !== 'live' || now < m.startAt || now >= m.endAt) return false;
    const a = team(s,m.a).frozen, b = team(s,m.b).frozen;
    return (a.includes(from) && b.includes(to)) || (b.includes(from) && a.includes(to));
  });
}
function settleResult(s,m) {
  if (m.status !== 'finished' || m.credited) return false;
  check(m.winner === m.a || m.winner === m.b,'نتيجة غير مكتملة');
  const winner = team(s,m.winner), loser = team(s,m.winner === m.a ? m.b : m.a);
  winner.wins = (winner.wins || 0) + 1;
  loser.losses = (loser.losses || 0) + 1;
  for (const p of s.players) {
    if (winner.frozen.includes(p.id)) p.victories = (p.victories || 0) + 1;
    if (loser.frozen.includes(p.id)) p.defeats = (p.defeats || 0) + 1;
  }
  release(s,loser.id,m.endedAt);
  m.credited = true;
  const r = current(s);
  const title = !r.preliminary && r.teams.length === 2 ? 'فاز ' : 'تأهل ';
  updateNotice(s,m.endedAt,title+winner.name+' · خروج '+loser.name+' مع حماية 6 ساعات');
  return true;
}
function advanceRound(s,matches) {
  const r = current(s);
  r.endedAt = Math.max(...matches.map(m => m.endedAt));
  const surviving = new Set([...r.byes,...matches.map(m => m.winner)]);
  const ranked = s.ranking.filter(id => surviving.has(id));
  if (ranked.length > 1) {
    openRound(s,ranked,r.endedAt,r.endedAt + REST);
    return;
  }
  s.champion = ranked[0];
  s.runnerUp = r.teams.find(id => id !== s.champion);
  s.phase = 'ceremony';
  release(s,s.champion,r.endedAt);
  updateNotice(s,r.endedAt,'بطل الجوف · '+team(s,s.champion).name+' يفوز بلقب '+s.name);
  archive(s,r.endedAt);
}

function pause(s,m,now) {
  check(m.status === 'live','المواجهة ليست جارية');
  m.pausedAt = now;
  m.status = 'paused';
  updateNotice(s,now,'توقفت المواجهة مؤقتًا · '+fixture(s,m));
}
function resume(s,m,now) {
  check(m.status === 'paused','المواجهة غير متوقفة');
  const elapsed = now - m.pausedAt;
  m.endAt += elapsed;
  m.pausedMs += elapsed;
  m.pausedAt = m.resumeAt = null;
  m.status = 'live';
  m.reason = '';
  if (!m.real) resumeCombat(s,m,now,elapsed);
  updateNotice(s,now,'استؤنفت المواجهة · '+fixture(s,m));
}
function start(s,m) {
  m.status = 'live';
  m.startedAt = m.startAt;
  // the real season: the towns fight in the game's own war (the game's server keeps the score in m.loss; see realTick)
  if (s.real) Object.assign(m,{real:true,loss:[0,0],stops:[0,0]});
  else startCombat(s,m,m.startAt);
  updateNotice(s,m.startAt,'انطلقت مواجهة '+current(s).name+' · '+fixture(s,m));
}

// «تخرب مدنهم فعلا … بعد نهايه الحرب النظام يصلحها» (the owner, 18 Dec 2026): a real match is fought with the game's
// own war; the game's server writes each side's loss (0–100, the average of its towns' harm) and its successful
// interceptions into the match (setLoss in core.mjs). 100 ends it at once; at the end of time the less hurt side
// wins; a tie gets 15 more minutes, then the interceptions, then the server's draw.
const OVERTIME = 15 * MIN;
export function realEnd(s,m,at,winner,reason) {
  m.status = 'finished'; m.endedAt = at; m.winner = winner; m.reason = reason;
}
function realTick(s,m,now) {
  if (m.status !== 'live' || m.winner) return false;
  const [a,b] = m.loss || [0,0];
  const at = Math.min(now, m.endAt);
  if (a >= 100 && b >= 100) realTie(s,m,at);
  else if (a >= 100 || b >= 100) realEnd(s,m,at,a >= 100 ? m.b : m.a,'اكتمال مؤشر الخسارة');
  else if (now < m.endAt) return false;
  else if (a !== b) realEnd(s,m,m.endAt,a < b ? m.a : m.b,m.overtime ? 'نهاية الوقت الإضافي' : 'نهاية الوقت');
  else if (m.overtime) realTie(s,m,m.endAt);
  else { m.overtime = true; m.endAt += OVERTIME; updateNotice(s,now,'تعادل · وقت إضافي 15 دقيقة · '+fixture(s,m)); }
  return true;
}
function realTie(s,m,at) {
  const [x,y] = m.stops || [0,0];
  realEnd(s,m,at,x === y ? [m.a,m.b][randomInt(2)] : x > y ? m.a : m.b, x === y ? 'تعادل · قرعة فاصلة' : 'تعادل · أكثر اعتراضات ناجحة');
}

// Process shared event boundaries in time order. The same procedure is used on
// a one-second tick, after a server restart, and when skipping hours in the trial.
// A pause reserves its lane so resuming can never create a third concurrent war.
function tickMatches(s,now) {
  const matches = roundMatches(s);
  let changed = false;
  for (;;) {
    const active = matches.filter(m => m.status === 'live');
    const paused = matches.filter(m => m.status === 'paused');
    const due = matches.filter(m => m.status === 'scheduled' && m.startAt != null && m.startAt <= now)
      .sort((a,b) => a.startAt - b.startAt);
    const next = Math.min(now,...due.map(m=>m.startAt),...active.map(m=>m.endAt),
      ...paused.map(m=>m.resumeAt || Infinity));
    for (const m of active) {
      if (m.real ? realTick(s,m,next) : tickCombat(s,m,next)) changed = true;
      if (m.status === 'paused') {
        updateNotice(s,m.pausedAt,'توقفت المواجهة · '+m.reason+' · '+fixture(s,m));
        changed = true;
      }
      check(m.status !== 'live' || m.endAt > next,'تعذّر حسم المواجهة في موعدها');
    }
    for (const m of matches) if (settleResult(s,m)) changed = true;
    if (matches.every(m => m.credited)) {
      advanceRound(s,matches);
      return true;
    }
    for (const m of paused) if (m.resumeAt && m.resumeAt <= next) {
      resume(s,m,m.resumeAt);
      changed = true;
    }
    let slots = s.real ? Infinity : concurrent - matches.filter(m => ['live','paused'].includes(m.status)).length;
    for (const m of due) if (m.startAt <= next) {
      if (slots > 0) {
        start(s,m);
        slots--;
      } else {
        const soonest = Math.min(...matches.filter(x => x.status === 'live').map(x => x.endAt));
        setStart(m,Number.isFinite(soonest) ? soonest : now+MIN);
        updateNotice(s,next,'تأجلت المواجهة لانشغال الساحتين · '+fixture(s,m)+' · '+ksa.format(m.startAt));
      }
      changed = true;
    }
    if (next >= now) break;
  }
  for (const m of matches) {
    if (m.status === 'scheduled' && reminder(s,now,'start'+m.id,m.startAt,[5,15,60],fixture(s,m))) changed = true;
    if (m.status === 'live' && reminder(s,now,'end'+m.id,m.endAt,[5],'نهاية '+fixture(s,m))) changed = true;
  }
  return changed;
}

function openRegistration(s,now) {
  check(s.phase === 'alliances','التسجيل غير متاح في هذه المرحلة');
  s.phase = 'registration';
  s.settings.registrationAt = now;
  updateNotice(s,now,'بدأ تسجيل التحالفات في '+s.name);
}

export function tickSeason(s,now) {
  let changed = false;
  const cfg = s.settings;
  if (s.phase === 'alliances' && cfg.registrationAt && cfg.registrationAt <= now) {
    openRegistration(s,cfg.registrationAt);
    changed = true;
  }
  if (s.phase === 'registration' && cfg.deadline) {
    if (cfg.deadline <= now) {
      try {
        closeRegistration(s,cfg.deadline);
      } catch (error) {
        // No lock is applied until lockAlliances has validated every signup.
        cfg.deadline = null;
        updateNotice(s,now,'تعذّر إغلاق التسجيل · '+error.message);
      }
      changed = true;
    } else if (reminder(s,now,'registration',cfg.deadline,[15,60],'إغلاق التسجيل')) changed = true;
  }
  if (s.phase === 'matches' && tickMatches(s,now)) changed = true;
  if (s.phase === 'waiting') {
    const r = current(s);
    if (r.openAt != null && now >= r.openAt && notify(s,r.openAt,r.id+'open'+r.openAt,'فُتحت شاشة قرعة '+r.name)) changed = true;
    if (r.drawAt != null && now >= r.drawAt) {
      beginDraw(s,r.drawAt);
      changed = true;
    } else if (reminder(s,now,'draw'+r.id,r.drawAt,[5,15,60],'قرعة '+r.name)) changed = true;
  }
  for (const t of s.teams) {
    if (t.protectedUntil && now >= t.protectedUntil &&
      notify(s,t.protectedUntil,'grace'+t.id,'انتهت حماية '+t.name)) changed = true;
  }
  if (changed) s.notifications.sort((a,b) => b.at - a.at);
  return changed;
}

// The test controls move the same clock as regular play. They never nominate a
// winner, edit damage, or reduce the protected 24-hour interval between rounds.
function jump(s,to) {
  check(to >= s.now,'لا يمكن إعادة الساعة للخلف');
  s.now = to;
  tickSeason(s,to);
}
function finish(s,target = null) {
  check(s.phase === 'matches','أكمل القرعة أولًا');
  const round = current(s);
  while (current(s) === round && s.phase === 'matches' && !target?.credited) {
    const matches = roundMatches(s);
    const next = Math.min(...matches.map(m => m.status === 'live' ? m.endAt :
      m.status === 'scheduled' ? m.startAt : m.resumeAt || Infinity));
    check(Number.isFinite(next),'استأنف المواجهة الموقوفة أولًا');
    if (target?.status === 'paused' && !target.resumeAt) throw new Error('استأنف المواجهة الموقوفة أولًا');
    if (matches.filter(m => m.status === 'paused' && !m.resumeAt).length >= concurrent)
      throw new Error('استأنف المواجهات الموقوفة أولًا');
    jump(s,Math.max(s.now,next));
  }
}
function finishRound(s) {
  if (s.phase === 'waiting' || s.phase === 'draw') autoDraw(s,s.now);
  finish(s);
  if (s.phase === 'waiting') jump(s,Math.max(s.now,current(s).drawAt ?? s.now));
}
function toFinal(s) {
  check(['waiting','draw','matches'].includes(s.phase),'أغلق التسجيل أولًا');
  while (current(s).preliminary || current(s).teams.length > 2) finishRound(s);
  if (s.phase !== 'matches') autoDraw(s,s.now);
}

function configure(s,body,now) {
  check(openStages.has(s.phase),'ثُبّتت شروط الموسم عند إغلاق التسجيل');
  const cfg = {...s.settings};
  if (body.name != null && body.name !== s.name) s.name = cleanText(body.name,48,true);
  for (const k of ['normal','final']) if (k in body) cfg[k] = within(body[k],1,360);
  if ('seeded' in body) {
    check(typeof body.seeded === 'boolean','اختر نظام التصنيف');
    cfg.seeded = body.seeded;
  }
  if ('minEra' in body) cfg.minEra = within(body.minEra,4,5);
  for (const k of ['registrationAt','deadline']) {
    if (!(k in body) || body[k] === cfg[k]) continue;
    // A datetime-local field round-trips with minute precision.
    if (cfg[k] && body[k] === Math.floor(cfg[k]/MIN)*MIN) continue;
    cfg[k] = body[k] == null ? null : date(body[k],now);
  }
  check(!cfg.deadline || !cfg.registrationAt || cfg.deadline > cfg.registrationAt,
    'إغلاق التسجيل يسبق موعد الفتح');
  s.settings = cfg;
  for (const t of s.teams) {
    if (t.registered && t.members.some(id => s.players.find(p=>p.id===id).era < cfg.minEra)) t.registered = false;
  }
  rank(s,now);
  if (cfg.registrationAt > now) s.phase = 'alliances';
  else if (s.phase === 'alliances' && cfg.registrationAt == null) openRegistration(s,now);
  updateNotice(s,now,'تحديث شروط '+s.name+(cfg.deadline?' · إغلاق التسجيل '+ksa.format(cfg.deadline):''));
}

function matchAction(s,m,action,body,now) {
  check(s.phase === 'matches' && m && m.status !== 'finished','اختر مواجهة من الدور الجاري');
  if (action === 'pauseMatch') return pause(s,m,now);
  if (action === 'resumeMatch') return resume(s,m,now);
  if (s.real && action === 'finishMatch') { // the developer ends it now: the less hurt side wins
    check(m.status === 'live','المواجهة ليست جارية');
    const [a,b] = m.loss || [0,0];
    if (a === b) realTie(s,m,now); else realEnd(s,m,now,a < b ? m.a : m.b,'أنهاها المطور');
    tickSeason(s,now);
    return;
  }
  if (action === 'finishMatch') return finish(s,m);
  if (action === 'scheduleMatch' && m.status === 'paused') {
    m.resumeAt = date(body.startAt,now);
    updateNotice(s,now,'استئناف '+fixture(s,m)+' · '+ksa.format(m.resumeAt));
    return;
  }
  check(m.status === 'scheduled','لا يمكن تغيير موعد مواجهة بدأت');
  const minimum = s.real ? now : Math.max(now,current(s).earliestStart); // the real season: the developer's time is the rule
  const matches = roundMatches(s);
  if (action === 'scheduleMatch') {
    const startAt = date(body.startAt,minimum);
    if (s.real && body.duration != null) m.duration = within(body.duration,15,720) * MIN;
    const first = m.startAt == null;
    setStart(m,startAt);
    updateNotice(s,now,(first ? '📅 موعد ' : '📅 تغيّر موعد ')+fixture(s,m)+' · '+day(m.startAt,now)+' '+clockText.format(m.startAt)+' · مدتها '+span(m.duration));
    return;
  }
  // Only an administrator in the sandbox can request an instant demonstration.
  if (!s.real) check(matches.filter(x => ['live','paused'].includes(x.status)).length < concurrent,
    'الحد مواجهتان متزامنتان، أنهِ إحداهما أولًا');
  const at = minimum + (action === 'introMatch' ? MIN : 0);
  if (!s.real) for (const x of matches) { // the real season runs any number of matches at once
    if (x !== m && x.status === 'scheduled' && x.startAt <= at) {
      setStart(x,at+HOUR);
      updateNotice(s,minimum,'تعديل موعد '+fixture(s,x)+' · '+ksa.format(x.startAt));
    }
  }
  if (s.real && body.duration != null) m.duration = within(body.duration,15,720) * MIN;
  setStart(m,at);
  if (at > minimum) updateNotice(s,minimum,'تبدأ خلال دقيقة · '+fixture(s,m));
  if (s.real) tickSeason(s,now); else jump(s,minimum);
}

const matchActions = new Set(['startMatch','introMatch','finishMatch','pauseMatch','resumeMatch','scheduleMatch']);
const seasonActions = new Set(['settings','announce','allianceOpen','allianceClose','registerOpen','registerClose',
  'scheduleDraw','showDraw','startDraw','pauseDraw','resumeDraw','draw','autoDraw','finishRound','toFinal']);
export function seasonAction(s,action,body,now,ctx) {
  if (!seasonActions.has(action) && !matchActions.has(action)) return false;
  check(ctx.admin,'هذه العملية متاحة للمطور فقط');
  const r = current(s);
  if (matchActions.has(action)) {
    const m = roundMatches(s).find(x => x.id === body.match);
    matchAction(s,m,action,body,now);
    return;
  }
  switch(action) {
    case 'settings': return configure(s,body,now);
    case 'announce': return updateNotice(s,now,'إعلان · '+cleanText(body.text,200));
    case 'allianceOpen':
    case 'allianceClose':
      s.settings.alliancesOpen = action === 'allianceOpen';
      updateNotice(s,now,s.settings.alliancesOpen?'فُتح تكوين التحالفات':'أُغلق تكوين التحالفات');
      return;
    case 'registerOpen': return openRegistration(s,now);
    case 'registerClose': return closeRegistration(s,now);
    case 'scheduleDraw': {
      check(s.phase === 'waiting','بدأت القرعة بالفعل');
      const drawAt = date(body.drawAt,now);
      const openAt = date(body.openAt ?? now,now);
      check(openAt <= drawAt,'يفتح البث قبل القرعة أو عند موعدها');
      Object.assign(r,{drawAt,openAt});
      updateNotice(s,now,'تعديل موعد قرعة '+r.name+' · '+ksa.format(drawAt));
      return;
    }
    case 'showDraw':
      check(s.phase === 'waiting','بدأت القرعة بالفعل');
      r.openAt = now;
      updateNotice(s,now,'فُتحت شاشة قرعة '+r.name);
      return;
    case 'startDraw': return beginDraw(s,now);
    case 'pauseDraw':
    case 'resumeDraw':
      check(s.phase === 'draw','لا يوجد بث قرعة الآن');
      r.paused = action === 'pauseDraw';
      return;
    case 'draw': return selectTeam(s,now,body);
    case 'autoDraw': return autoDraw(s,now);
    case 'finishRound': check(!s.real,'في البطولة الحقيقية تنتهي المواجهات بحربها'); return finishRound(s);
    case 'toFinal': check(!s.real,'في البطولة الحقيقية تنتهي المواجهات بحربها'); return toFinal(s);
  }
}

// Synthetic scenarios use the same lock, draw, battle and award code as a manual
// run. Backdate the preparatory rounds, so the opening screen shows today's clock.
export function initSeason(s,now,options={}) {
  const scenario = options.scenario || 'draw';
  check(['registration','draw','live','final','ceremony'].includes(scenario),'اختر تجربة متاحة');
  const count = within(options.count ?? 17,2,35);
  const prelim = (count & (count-1)) !== 0;
  const warmUp = ['final','ceremony'].includes(scenario) ? 12 * REST
    : scenario !== 'registration' && prelim ? 3 * REST : scenario === 'live' ? 2*HOUR : 0;
  const at = now - warmUp;
  Object.assign(s,{
    name:options.name && options.name !== 'الموسم الأول' ? cleanText(options.name,48,true) : 'الموسم الأول',
    now:at, phase:'registration',
    settings:{normal:120,final:180,minEra:4,seeded:true,alliancesOpen:true,registrationAt:null,deadline:null},
    rounds:[],matches:[],ranking:[],protections:{},notifications:[],sent:{},serial:0,
    champion:null,runnerUp:null
  });
  seedAlliances(s,count);
  updateNotice(s,at,'فُتح تكوين التحالفات والتسجيل في '+s.name);
  if (scenario === 'registration') return;
  closeRegistration(s,at);
  if (scenario === 'final' || scenario === 'ceremony') {
    while (current(s).preliminary || current(s).teams.length > 2) {
      autoDraw(s,s.now);
      finish(s);
    }
    const ceremony = scenario === 'ceremony';
    s.now = ceremony ? now - 5*HOUR : now;
    autoDraw(s,s.now);
    if (ceremony) {
      finish(s);
      jump(s,now);
    }
    return;
  }
  if (prelim) {
    autoDraw(s,s.now);
    finish(s);
  }
  if (scenario === 'draw') {
    s.now = now;
    beginDraw(s,s.now);
    tickSeason(s,now);
    return;
  }
  s.now = now - 95*MIN;
  autoDraw(s,s.now);
  const [,second] = roundMatches(s);
  if (second) {
    setStart(second,now-22*MIN);
    updateNotice(s,s.now,'تعديل موعد '+fixture(s,second)+' · '+ksa.format(second.startAt));
  }
  jump(s,now);
}

export function seasonView(s,now,ctx) {
  const {name,phase,settings,rounds,champion,runnerUp,notifications} = s;
  const matches = s.matches.map(m => {
    const {id,round,a,b,startAt,duration,endAt,status,winner,endedAt,reason,loss,pausedAt,
      pausedMs,resumeAt,overtime,restoredAt,maxLead,real,stops,prize,towns,shots} = m;
    const out = {id,round,a,b,startAt,duration,endAt,status,winner,endedAt,reason,loss,pausedAt,
      pausedMs,resumeAt,overtime,restoredAt,maxLead,real,stops,prize,towns,shots};
    if (ctx.admin) {
      out.restored = m.restored;
      if (status === 'finished' || m._war?.cities?.some(c => c.id === ctx.player)) out.stats = m.stats;
      if (status !== 'finished') out.presence = m._war?.cities?.map(c => ({id:c.id,online:c.online}));
      if (status !== 'finished') out.auto = m._war ? !!m._war.auto : true; // the control room's bots switch
    } else if (status === 'finished' && m.stats) {
      out.stats = Object.fromEntries(Object.entries(m.stats).map(([id,{spent,...rest}]) => [id,rest]));
    }
    return out;
  });
  return {name,phase,settings,rounds,matches,champion,runnerUp,notifications};
}
