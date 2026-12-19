// copied from trials/jouf/extras.mjs by trials/jouf/site.mjs (branch «دوري-أبطال-الجوف»): change it there
// Private trial. Public projections are explicit allowlists, including historical
// snapshots. No battle timeline, saved city, player balance or voter key leaves here.
import { createHash, randomUUID } from './crypto-web.mjs';
import { cleanText } from './alliances.mjs';

const DEFAULTS = [
  { title: 'بطل الجوف', badge: 'بطل الجوف', money: 100000, dinar: 3, pearl: 0 },
  { title: 'وصيف الجوف', badge: 'وصيف الجوف', money: 50000, dinar: 2, pearl: 0 },
  { title: 'نصف النهائي', badge: 'نخبة الجوف', money: 25000, dinar: 1, pearl: 0 }
];
const MUTE = 600_000;
const check = (ok, reason) => { if (!ok) throw new Error(reason); };
const find = (entries, id) => entries.find(e => e.id === id);
const roster = t => t.frozen || t.members;
const dec = n => Math.round((n || 0) * 10) / 10;
const pc = n => dec(n) + '٪';
const blank = () => ({
  messages: [], reports: [], muted: {}, warnings: {}, paused: {}, votes: {},
  rewards: structuredClone(DEFAULTS), payouts: [], archiveId: null
});

function identity(s, ctx) {
  const p = find(s.players, ctx.player);
  if (p) return { key: 'p-' + p.id, name: p.name };
  if (!ctx.viewer) return null;
  const key = 'v-' + createHash('sha256').update(String(ctx.viewer)).digest('hex');
  return { key, name: 'مشجع ' + key.slice(2, 7) };
}

const canPredict = (m, now) => m.status === 'scheduled' && !m.startedAt && now < m.startAt;
function predictions(s, x, now, actor) {
  const forecasts = {}, ranking = new Map();
  for (const m of s.matches) {
    const picks = x.votes[m.id] || {};
    const poll = forecasts[m.id] = {
      open: canPredict(m, now), a: 0, b: 0, mine: picks[actor?.key]?.team || null
    };
    for (const [key, pick] of Object.entries(picks)) {
      poll[pick.team === m.a ? 'a' : 'b']++;
      if (m.status !== 'finished' || !m.winner) continue;
      const r = ranking.get(key) || { name: pick.name, correct: 0, total: 0, points: 0 };
      r.total++;
      if (pick.team === m.winner) { r.correct++; r.points += 10; }
      ranking.set(key, r);
    }
  }
  const ordered = [...ranking.values()].sort((a, b) =>
    b.correct - a.correct || a.total - b.total || a.name.localeCompare(b.name, 'ar'));
  return { forecasts, predictors: ordered.slice(0, 20), myForecasts: ranking.get(actor?.key) || null };
}

const counters = ['missiles', 'shots', 'intercepts', 'incoming', 'hits', 'damage',
  'air', 'navy', 'airDamage', 'navyDamage', 'spent'];
function emptyStats() {
  return { wins: 0, losses: 0, duration: 0, fastest: null, comeback: 0,
    ...Object.fromEntries(counters.map(key => [key, 0])) };
}

// Only closed matches contribute. Projecting even a count for an ongoing game
// would let spectators infer launches before their delayed public stream.
function statistics(s) {
  const teams = new Map(), players = new Map(), totals = { ...emptyStats(), matches: 0 };
  const finish = row => ({ ...row, damage: dec(row.damage), comeback: dec(row.comeback),
    defense: row.incoming ? dec(100 * row.intercepts / row.incoming) : null,
    accuracy: row.shots ? dec(100 * row.hits / row.shots) : null });
  for (const t of s.teams) {
    if (!t.registered && !t.frozen) continue;
    teams.set(t.id, { ...emptyStats(), id: t.id, name: t.name });
    roster(t).forEach((id, i) => players.set(id, { ...emptyStats(), id, team: t.id,
      name: find(s.players, id).name, captain: i === 0 }));
  }
  for (const m of s.matches) {
    if (m.status !== 'finished' || !m.winner) continue;
    const ms = Math.max(0, m.endedAt - (m.startedAt || m.startAt) - (m.pausedMs || 0));
    totals.matches++;
    totals.wins++;
    totals.losses++;
    totals.fastest = Math.min(totals.fastest ?? Infinity, ms);
    totals.comeback = Math.max(totals.comeback, m.maxLead?.[m.winner === m.a ? 1 : 0] || 0);
    totals.duration += ms;
    for (const [side, tid] of [m.a, m.b].entries()) {
      const t = teams.get(tid);
      if (!t) continue;
      const win = m.winner === tid;
      const addResult = row => {
        row[win ? 'wins' : 'losses']++;
        row.duration += ms;
        if (!win) return;
        row.fastest = Math.min(row.fastest ?? Infinity, ms);
        row.comeback = Math.max(row.comeback, m.maxLead?.[1 - side] || 0);
      };
      addResult(t);
      for (const id of roster(find(s.teams, tid))) {
        const p = players.get(id);
        addResult(p);
        for (const key of counters) {
          const n = m.stats?.[id]?.[key] || 0;
          p[key] += n;
          t[key] += n;
          totals[key] += n;
        }
      }
    }
  }
  const sorted = rows => [...rows.values()].map(finish)
    .sort((a,b) => b.wins - a.wins || b.damage - a.damage || a.losses - b.losses);
  return { teams: sorted(teams), players: sorted(players), totals: finish(totals) };
}

function awards(s, stats, predictors) {
  const players = stats.players;
  const prize = (icon, label, criterion, options, score, unit = pc) => {
    const ranked = options.map(p => ({p, n: score(p)})).filter(o => o.n > 0).sort((a,b) => b.n - a.n);
    // Shared recognition when the announced criterion is tied.
    const win = ranked.filter(o => o.n === ranked[0].n);
    return { icon, label, criterion, winner: win.map(o => o.p.name).join(' • '),
      value: win.length ? unit(win[0].n) : '' };
  };
  const games = s.matches.filter(m => m.status === 'finished').map(m => ({
    name: [m.a,m.b].map(id => find(s.teams,id).name).join(' × '), damage: m.loss[0] + m.loss[1]
  }));
  return [
    prize('medal', 'أفضل لاعب', 'الضرر المحتسب + 10 لكل فوز + نصف نقطة لكل اعتراض حتى 20 نقطة',
      players, p => p.damage + 10 * p.wins + Math.min(p.intercepts / 2, 20), n => dec(n) + ' نقطة'),
    prize('shield', 'أفضل دفاع جوي', 'أعلى نسبة اعتراض بعد استقبال 5 هجمات على الأقل',
      players, p => p.incoming >= 5 ? p.defense : 0),
    prize('swords', 'أفضل قوة هجومية', 'أعلى ضرر محتسب على مدن الخصوم',
      players, p => p.damage, n => dec(n) + ' نقطة'),
    prize('plane', 'أفضل سلاح جو', 'أعلى ضرر محتسب من الطلعات الجوية',
      players, p => p.airDamage, n => dec(n) + ' نقطة'),
    prize('anchor', 'أفضل قوة بحرية', 'أعلى ضرر محتسب من الغواصات والبوارج',
      players, p => p.navyDamage, n => dec(n) + ' نقطة'),
    prize('target', 'أفضل دقة هجومية', 'أعلى نسبة ضربات مؤثرة بعد 5 إطلاقات على الأقل',
      players, p => p.shots >= 5 ? p.accuracy : 0),
    prize('crown', 'أفضل قائد تحالف', 'قائد التحالف الفائز بالنهائي من تشكيلة التسجيل',
      players, p => p.captain && p.team === s.champion ? 1 : 0, () => 'البطل'),
    prize('flame', 'أقوى مواجهة', 'أعلى مجموع لمؤشري خسارة التحالفين عند النهاية',
      games, m => m.damage, n => dec(n) + ' نقطة'),
    prize('chart-no-axes-combined', 'أفضل متوقّع', '10 نقاط لكل توقع صحيح، ثم الأفضل دقة عند التعادل',
      predictors.filter(p => p.total === predictors[0].total), p => p.points, n => n + ' نقطة')
  ];
}

function placements(s) {
  const last = s.rounds.at(-1), semi = s.rounds.at(-2);
  const eliminated = semi && !semi.preliminary && semi.teams.length === 4 ?
    s.matches.filter(m => m.round === semi.id).map(m => m.winner === m.a ? m.b : m.a) : [];
  return last && s.champion ? [s.champion, s.runnerUp, ...eliminated].map((team, i) => ({
    team, rank: Math.min(2, i), players: [...roster(find(s.teams, team))]
  })) : [];
}

export function archive(s, now) {
  const x = s.extras ||= blank();
  if (x.archiveId) return;
  check(s.phase === 'ceremony' && s.champion && s.runnerUp, 'لم تنتهِ البطولة بعد');
  const stats = statistics(s), {predictors} = predictions(s,x,now);
  delete stats.totals.spent;
  const teams = s.teams.filter(t => t.frozen || t.registered).map(t => ({
    id: t.id, name: t.name, crest: t.crest, badge: t.badge, color: t.color, rating: t.rating,
    members: roster(t).map(id => { const p = find(s.players,id); return { id, name:p.name, city:p.city }; })
  }));
  const matches = s.matches.map(m => ({
    id:m.id, round:m.round, a:m.a, b:m.b, loss:[...m.loss], winner:m.winner, reason:m.reason,
    startAt:m.startAt, endedAt:m.endedAt, comeback:dec(m.maxLead?.[m.winner===m.a ? 1 : 0])
  }));
  const rounds = s.rounds.map(r => ({
    name:r.name, id:r.id, byes:[...r.byes], picks:r.picks.map(p => ({team:p.team, at:p.at}))
  }));
  // Keep only the public result of the strongest logged strike and interception.
  // The attacker's identity, coordinates and weapon are excluded even for old seasons.
  const highlights = ['hit','intercept'].flatMap(type => {
    const field = type === 'hit' ? 'damage' : 'count';
    let best;
    for (const m of s.matches) {
      for (const e of m._war?.events || []) {
        if (e.type !== type || !(e[field] > (best?.value || 0))) continue;
        best = {match:m.id,at:e.at,type,value:e[field]};
      }
    }
    return best ? [best] : [];
  });
  x.archiveId = randomUUID();
  (s.history ||= []).unshift({ id:x.archiveId, name:s.name, at:now, champion:s.champion,
    runnerUp:s.runnerUp, teams, rounds, matches, highlights, awards:awards(s,stats,predictors), totals:stats.totals });
  const t = find(s.teams,s.champion);
  for (const recipient of [t,...roster(t).map(id => find(s.players,id))])
    recipient.trophies = (recipient.trophies || 0) + 1;
  x.places = placements(s);
}

// The title shown by the winner's name in the game's chat and map («بطل الجوف S1»: the season's number is added by itself).
// The old default words («الشارة الذهبية» …) were never shown anywhere: they become the new defaults.
const OLD_BADGES = ['الشارة الذهبية','الشارة الفضية','شارة النخبة'];
function titleOf(badge, i) {
  let t = '';
  try { t = cleanText(String(badge ?? ''), 24); } catch { /* empty or not allowed: the default */ }
  return !t || OLD_BADGES.includes(t) ? DEFAULTS[i]?.badge || '' : t;
}
// the season as «S1», «S2» … (the owner, 19 Dec 2026: «خل فيه حرف S عشان يرمز للموسم 1»)
export const titleTag = (badge, rank, no) => (titleOf(badge, rank) + (no ? ' S' + Math.round(Number(no)) : '')).trim();

function settings(body) {
  check(Array.isArray(body.rewards) && body.rewards.length === 3, 'راجع المراكز الثلاثة');
  return body.rewards.map((r,i) => {
    const pearl = r?.pearl ?? 0;
    check(Number.isSafeInteger(r?.money) && r.money >= 0 && r.money <= 100_000_000 &&
      Number.isSafeInteger(r.dinar) && r.dinar >= 0 && r.dinar <= 10000 &&
      Number.isSafeInteger(pearl) && pearl >= 0 && pearl <= 100000, 'راجع قيمة المكافأة');
    return { title:cleanText(r.title,30), badge:titleOf(r.badge,i), money:r.money, dinar:r.dinar, pearl };
  });
}

function pay(s, x, body, now) {
  check(s.phase === 'ceremony' && x.archiveId && x.archiveId === body.archiveId,
    'انتظر اعتماد نتيجة البطولة');
  check(!x.payouts.length, 'صُرفت جوائز هذا الموسم مسبقًا');
  check(JSON.stringify(settings(body)) === JSON.stringify(settings({rewards:x.rewards})), 'تغيّرت المكافآت، راجع القيم المحفوظة');
  const orders = x.places.flatMap(r => r.players.map(id => ({
    id, team:r.team, rank:r.rank, at:now, ...settings({rewards:x.rewards})[r.rank]
  })));
  check(new Set(orders.map(o => o.id)).size === orders.length && orders.every(o => find(s.players,o.id)),
    'تعذّر التحقق من قائمة المستحقين');
  if (s.real) {
    // the real season (the owner, 19 Dec 2026: «جائزه البطل انا احدده»): each real town of the places gets what the developer
    // set for its place, from the game's server (pendingPayouts in core.mjs): riyals, dinars and pearls in the town itself.
    // Made-up alliances get nothing.
    const real = orders.filter(o => /^u\d+$/.test(o.id));
    check(real.length, 'ما فيه ديرة حقيقية بين الفايزين');
    for (const o of real) x.payouts.push({...o, plot:Number(o.id.slice(1)), game:true, sent:false});
    const season = find(s.history,x.archiveId);
    season.paidAt = now; season.rewards = structuredClone(x.rewards); season.places = structuredClone(x.places);
    s.notifications.unshift({ id:'paid-' + x.archiveId, at:now, text:'🏆 انصرفت جوائز ' + s.name + ': البطل والوصيف ونصف النهائي توصلهم في ديرهم' });
    return 'تنصرف الجوائز الحين في ديار ' + real.length + ' لاعب';
  }
  for (const o of orders) {
    const p = find(s.players,o.id);
    p.money += o.money;
    p.dinar = (p.dinar || 0) + o.dinar;
    x.payouts.push(o);
  }
  const season = find(s.history,x.archiveId);
  season.paidAt = now;
  season.rewards = structuredClone(x.rewards);
  season.places = structuredClone(x.places);
  s.notifications.unshift({ id:'paid-' + x.archiveId, at:now, text:'استلم الفائزون جوائز ' + s.name + ' التجريبية' });
  return 'تم الصرف مرة واحدة في حسابات التجربة';
}

function post(x, body, actor, now) {
  const {key,name} = actor;
  check(!x.paused[body.match], 'المحادثة متوقفة حاليًا');
  check(!(x.muted[key] > now), 'الإرسال موقوف عندك مؤقتًا');
  check(typeof body.text === 'string' && body.text.trim() && body.text.length <= 200, 'اكتب رسالة من 1 إلى 200 حرف');
  let text;
  try { text = cleanText(body.text); }
  catch {
    // The trial rolls back thrown errors. Return warnings so the strike survives.
    if (!x.warnings[key]) {
      x.warnings[key] = true;
      return 'الرسالة مخالفة، التكرار يوقف الشات عشر دقائق';
    }
    x.warnings[key] = false;
    x.muted[key] = now + MUTE;
    return 'تكررت المخالفة، تم كتمك لعشر دقائق';
  }
  const last = x.messages.find(m => m.key === key);
  check(!last || now - last.at >= 6000, 'انتظر 6 ثوانٍ بين الرسائل');
  check(!x.messages.some(m => m.key === key && m.text === text && now - m.at < 60_000),
    'أرسلت نفس الرسالة قبل قليل');
  x.messages.unshift({ id:randomUUID(), match:body.match, key, name, text, at:now });
  if (x.messages.length > 500) x.messages.pop();
}

function moderate(x,body,now) {
  const appeal = find(x.appeals || [],body.id);
  if (appeal) {
    check(!appeal.decision && ['accept','reject'].includes(body.decision), 'تمت مراجعة الاعتراض');
    appeal.decision = body.decision;
    appeal.reviewedAt = now;
    return 'حُفظ قرار المراجعة دون تغيير نتيجة المواجهة';
  }
  const r = find(x.reports,body.id), m = find(x.messages,body.id) || r;
  check(m, 'الرسالة غير موجودة');
  check(['mute','hide','keep','unmute'].includes(body.decision), 'اختر إجراءً');
  if (body.decision === 'mute') x.muted[m.key] = now + MUTE;
  if (body.decision === 'unmute') x.muted[m.key] = 0;
  if (body.decision === 'hide' || body.decision === 'mute')
    x.messages = x.messages.filter(row => row.id !== m.id);
  if (r) r.resolved = true;
  return 'تمت مراجعة الرسالة';
}

export function extrasAction(s,action,body,now,ctx) {
  const x = s.extras || blank();
  if (['payRewards','configureRewards','moderate'].includes(action)) {
    check(ctx.admin, 'هذا الإجراء خاص بالمطور');
    s.extras = x;
    if (action === 'payRewards') return pay(s,x,body,now);
    if (action === 'configureRewards') {
      check(!x.payouts.length, 'صُرفت الجوائز');
      x.rewards = settings(body);
      return 'حُفظت جوائز التجربة';
    }
    if (body.decision === 'toggle') {
      check(find(s.matches,body.match), 'المواجهة غير موجودة');
      x.paused[body.match] = !x.paused[body.match];
      return x.paused[body.match] ? 'توقّف الشات' : 'فُتح الشات';
    }
    return moderate(x,body,now);
  }
  if (!['predict','chat','report'].includes(action)) return false;
  s.extras = x;
  const actor = identity(s,ctx), m = find(s.matches,body.match);
  check(actor, 'تعذّر تحديد هوية المشجع');
  check(m, 'المواجهة غير موجودة');
  if (action === 'predict') {
    check(canPredict(m,now), 'أُغلق التصويت لهذه المواجهة');
    check(body.team === m.a || body.team === m.b, 'اختر أحد الفريقين');
    (x.votes[m.id] ||= {})[actor.key] = { team:body.team, name:actor.name };
    return 'تم تسجيل توقعك';
  }
  if (action === 'chat') return post(x,body,actor,now);
  if (body.appeal === true) {
    check(m.status !== 'scheduled', 'تفتح الاعتراضات عند بداية المواجهة');
    const appeals = x.appeals ||= [];
    check(!appeals.some(a => a.match === m.id && a.key === actor.key), 'قدّمت اعتراضًا مسبقًا على هذه المواجهة');
    const text = cleanText(body.text);
    appeals.unshift({...actor, id:randomUUID(), match:m.id, text, at:now});
    return 'وصل اعتراضك للمراجعة';
  }
  const message = x.messages.find(row => row.match === m.id && row.id === body.id);
  check(message && message.key !== actor.key, 'لا يمكن الإبلاغ عن هذه الرسالة');
  const previous = find(x.reports, message.id);
  if (!previous) {
    x.reports.unshift({...message, resolved:false});
    if (x.reports.length > 500) x.reports.pop();
  }
  return 'وصل البلاغ لإدارة البطولة';
}

export function extrasView(s,now,ctx) {
  const x = s.extras || blank(), actor = identity(s,ctx);
  const polls = predictions(s,x,now,actor), stats = statistics(s);
  if (!ctx.admin) {
    delete stats.totals.spent;
    for (const entry of stats.teams) delete entry.spent;
    for (const p of stats.players) if (p.id !== ctx.player) delete p.spent;
  }
  const appeal = x.appeals?.find(a => a.match === ctx.match && a.key === actor?.key);
  const lines = x.messages.filter(m => ctx.match && m.match === ctx.match).slice(0,50);
  const view = {
    ...polls, stats, awards:awards(s,stats,polls.predictors),
    history:(s.history || []).map(h => {
      if (ctx.admin || h.at <= now - 20_000 || !h.highlights?.length) return h;
      return {...h,highlights:h.highlights.filter(e => e.at <= now - 20_000)};
    }), rewards:x.rewards.map((r,i) => ({...r, badge:titleOf(r.badge,i)})), places:x.places || [], paid:!!x.payouts.length,
    no:(() => { const h = s.history || [], i = h.findIndex(e => e.id === x.archiveId); return i < 0 ? h.length + 1 : h.length - i; })(),
    chatState:{
      appeal:appeal ? appeal.decision || 'waiting' : null,
      paused:!!x.paused[ctx.match], mutedUntil:x.muted[actor?.key] || 0,
      lines:lines.map(({id,name,text,at,key}) => ({id,name,text,at,mine:key === actor?.key}))
    }
  };
  if (ctx.admin) {
    const row = ({id,match,name,text,at,key,resolved}) => ({id,match,name,text,at,resolved,muted:x.muted[key] > now});
    view.rewardLedger = { archiveId:x.archiveId, payouts:x.payouts };
    view.moderation = {
      appeals:(x.appeals || []).map(({id,name,text,at,match,decision}) => ({id,name,text,at,match,decision})),
      paused:x.paused, reports:x.reports.filter(r => !r.resolved).map(row), latest:x.messages.slice(0,30).map(row)
    };
  }
  return view;
}
