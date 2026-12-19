// Match room for the isolated Jouf trial. All displayed scores, prices, results
// and city changes are authoritative server values. The client submits intentions.
import {act,toast,redraw,esc,icon,crest,team,fmt,time,date,clock,sound} from "./ui.js";
import {mountMap,filmCity,tint} from "./battle-map.js";
import {teamChat,mountChat} from "./teams.js";
import {chat,prediction} from "./extras.js";
import {dayWord,spanWord} from "./console.js";
import {attachRealMap,detachRealMap,realMapFailed} from "./real-map.js";

let view, cleanupMap, introTick;
// Inside the town (/game's cup, the owner 18 Dec 2026): the same centre, but the attack is the game's own: the player
// goes into the enemy's town, aims there and fires as in every Rafaya war.
export const inGame = /embed/.test(location.search+location.hash) && parent !== window;
const same = (a,b) => a && b && a.x===b.x && a.y===b.y;
const selected = test => test ? " selected" : "";
const active = test => test ? " is-on" : "";
const percentage = n => Number(Number(n||0).toFixed(2))+"٪";
const heading = (glyph,title) => `<h3>${icon(glyph,18)} ${esc(title)}</h3>`;
const pin = b => b.x<0 ? "" : `<bdi dir="ltr">(${b.x}, ${b.y})</bdi>`;
const action = (id,label,style="",glyph="",extra="") =>
  `<button class="btn small ${style}" data-bt="${id}" ${extra}>${glyph?icon(glyph,16):""}${label}</button>`;
const countdown = (end,s) => `<bdi dir="ltr" data-until="${end}">${clock(Math.max(0,end-s.now))}</bdi>`;
const live = m => m.status==="live";
const done = m => m.status==="finished";
const scheduled = m => m.status==="scheduled";
const stage = (s,m) => s.rounds.find(r=>r.id===m.round);
const isFinal = (s,m) => !stage(s,m)?.preliminary && stage(s,m)?.teams.length===2;
const city = (m,id) => m.battle.cities.find(c=>c.id===id);
const myCity = (s,m) => city(m,s.me);
const bank = n => fmt(Math.round(n||0))+" ر.س";
const typeIcon = {navy:"anchor",plane:"plane",drone:"wind",missile:"rocket",defense:"shield"};
const ammo = (c,id,w) => {
  if (w.kind==="plane") return c.planes?.[id]||0;
  if (w.kind==="navy") return c.navy?.[id==="toma"?"bs":"sub"] ? 1 : 0;
  return c.arsenal?.[id]||0;
};
const tabs = (list,selected,key) =>
  `<div class="bt-tabs">${list.map(([value,label])=>action(key+"-"+value,label,active(selected===value))).join("")}</div>`;
const paused = m => m.status==="paused";
const availableTargets = c => [...c.buildings,{name:"الميناء الحربي",x:-1,y:-1,id:"port",flat:c.portDown}];
const safe = b => b && !b.flat && !b.id.includes("mosque");
const tileAt = (c,t) => availableTargets(c).find(b=>same(t,b));

function prepare(s,m) {
  const me = myCity(s,m);
  const latest = m.battle.events.at(-1);
  if (!view || view.epoch!==s.epoch || view.id!==m.id || view.a!==m.a || view.b!==m.b || (view.done && !done(m))) {
    view={epoch:s.epoch,id:m.id,a:m.a,b:m.b,focus:[],targets:[],zoom:1,follow:false,
      tab:done(m)?"stats":scheduled(m)?"poll":"log",op:"attack",weapon:"missile",
      buyId:"intc",buyCount:1,intro:null,lastEvent:latest?.id || 0};
  }
  if (view.me!==me?.id || (done(m) && !view.done)) {
    view.me=me?.id;view.targets=[];view.focus=[];view.op="attack";view.zoom=1;
    view.surrender=false;
    if(done(m)) view.tab="stats";
  }
  view.done=done(m);
  if (me && m.battle.weapons) {
    let target=city(m,view.target);
    if (!target || target.team===me.team) {
      target=m.battle.cities.find(c=>c.team!==me.team);
      view.target=target.id;view.targets=[];
    }
    if (!m.battle.weapons[view.weapon]) view.weapon=Object.keys(m.battle.weapons)[0];
    if(view.targets.length===0 && !view.empty) {
      const b=target.buildings.find(b=>safe(b)&&b.id==="missilepad") || target.buildings.find(safe);
      if(b) view.targets=[{x:b.x,y:b.y,count:1}];
    }
  }
  if (view.status && view.status!==m.status) {
    if (live(m) && view.status==="scheduled") {view.tab="log";sound("intro")}
    if (done(m)) sound("win");
  }
  view.status=m.status;
  if (latest && latest.id>view.lastEvent && !done(m)) {
    const events=m.battle.events.filter(e=>e.id>view.lastEvent);
    const important=events.filter(e=>e.to).at(-1);
    if(view.follow && important) focusEvent(m,important);
    if(events.some(e=>e.type==="hit" || e.type==="intercept")) sound("hit");
    else if(events.some(e=>e.type==="launch")) sound("launch");
  }
  view.lastEvent=latest?.id||0;
}

function scoreTeam(s,m,id,i) {
  const t=team(s,id),percent=m.loss?.[i]||0;
  return `<button class="bt-score-team" style="--side:${i===0?"#f6c36a":"#71c6ff"}" data-go="team/${id}">
    ${crest(t,58)}
    <span class="bt-score-details">
      <b>${esc(t.name)}</b>
      <span class="bt-score-meta"><span>${done(m)&&id===m.winner?"الفائز":"الخسارة المشتركة"}</span><strong>${percentage(percent)}</strong></span>
      <span class="bt-meter"><i style="width:${Math.min(100,percent)}%"></i></span>
    </span>
  </button>`;
}

function scoreboard(s,m) {
  const clockText=live(m)?countdown(m.endAt,s):scheduled(m)?(m.startAt==null?"--:--":countdown(m.startAt,s)):paused(m)?
    clock(Math.max(0,m.endAt-m.pausedAt)):clock(Math.max(0,m.endedAt-m.startAt-(m.pausedMs||0)));
  const status=live(m)?m.overtime?"وقت إضافي":"الوقت المتبقي":scheduled(m)?(m.startAt==null?"الموعد قريب":"تبدأ خلال"):done(m)?"مدة المواجهة":"متوقفة";
  return `<section class="bt-score panel">
    ${scoreTeam(s,m,m.a,0)}
    <div class="bt-clock"><small>${status}</small><strong dir="ltr">${clockText}</strong></div>
    ${scoreTeam(s,m,m.b,1)}
  </section>`;
}

function referee(s,m) {
  const me=myCity(s,m);
  if(!s.admin||done(m)) return "";
  const speedSelect=`<select data-bsel="speed" aria-label="سرعة الوقت">
    ${[0,1,10,60,300,1800].map(v=>`<option value="${v}"${selected(s.speed===v)}>${v?"الوقت ×"+v:"تجميد الوقت"}</option>`).join("")}
  </select>`;
  const roles=`<label>${icon(me?"sword":"eye",17)}<select aria-label="دورك في التجربة" data-bsel="role">
    <option value="">مشاهد</option>
    ${[m.a,m.b].map(id=>`<optgroup label="${esc(team(s,id).name)}">${m.battle.cities.filter(c=>c.team===id)
      .map(c=>`<option value="${c.id}"${selected(c.id===s.me)}>${esc(c.name)} · ${esc(c.city)}</option>`).join("")}</optgroup>`).join("")}
  </select></label>`;
  const controls=scheduled(m)?
    action("introMatch","التقديم","", "monitor-play")+action("startMatch","ابدأ المواجهة","gold","play"):
    (live(m)?action("pauseMatch","إيقاف","","pause"):action("resumeMatch","استئناف","gold","play"))+
    (live(m)?action("auto",m.battle.auto?"إيقاف الهجوم الآلي":"تشغيل الهجوم الآلي","","radar"):"");
  return `<div class="bt-ref">
    <div class="bt-flow"><span class="bt-owner">التجربة</span>${roles}${speedSelect}</div>
    <div class="bt-flow">${controls}
      ${live(m)?action("finishMatch","تسريع للنهاية"):""}
    </div>
  </div>`;
}

function mapPanel(s,m) {
  const {cities,delay}=m.battle;
  const focus=city(m,view.focus[0]);
  const label=focus&&view.focus.length===1?"مدينة "+focus.city:view.focus.length===2?"مسار الهجوم":"خريطة المواجهة";
  const delayNote=done(m)?"بعد الاستعادة":delay?"تأخير "+delay/1000+" ث":scheduled(m)?"قبل البداية":"بث فوري";
  const stageButtons=cities.map(c=>action("city-"+c.id,esc(c.city),active(view.focus.includes(c.id)),"",
    `style="--side:${tint(m,c)}"`)).join("");
  return `<section class="bt-map panel">
    <div class="bt-map-top">
      ${heading("map",label)}
      <div class="bt-flow"><span class="bt-delay">${icon("clock",14)} ${delayNote}</span>
        ${!done(m)&&!scheduled(m)?action("follow","تتبّع",active(view.follow),"focus",`aria-pressed="${view.follow}" title="انتقل تلقائيًا إلى الهجمة التالية"`):""}
      </div>
    </div>
    <div class="bt-sheet">
      <canvas aria-hidden="true"></canvas><canvas aria-label="خريطة المدن" role="img"></canvas>
      ${cities.map(c=>`<button hidden data-bt="city-${c.id}" data-district="${c.id}" style="--side:${tint(m,c)}">
        ${crest(team(s,c.team),27)}
        <span><b>${esc(c.city)}</b><small>${esc(c.name)} · <em>${percentage(c.damage)}</em></small></span>
      </button>`).join("")}
      <div class="bt-lens">
        ${action("zoomin","","","plus",'aria-label="تقريب"')}
        ${action("zoomout","","","minus",'aria-label="إبعاد"')}
        ${action("all","","","focus",'aria-label="جميع المدن"')}
      </div>
    </div>
    <div class="bt-city-nav">${action("all","الكل",active(!view.focus.length))}${stageButtons}</div>
    ${inGame&&live(m)?watchRow(s,m):""}
    ${view.focus.length===1&&focus?inspectDistrict(s,m,focus):""}
  </section>`;
}

// the cup inside the town (the owner, 18 Dec 2026: «تتبع الضربات وتشوفها بالمدينه … يشوف الضربات وهي جايه عليه بديرته»):
// pick a city of the match and the game shows each strike on it in the town as it lands, who fired it and with what
function watchRow(s,m) {
  const me=myCity(s,m), order=c=>c===me?0:me&&c.team===me.team?1:2;
  const cities=[...m.battle.cities].sort((a,b)=>order(a)-order(b));
  return `<div class="bt-watch"><b>${icon("eye",15)} تابع الضربات بالمدينة</b><div>${cities.map(c=>
    action("watch-"+c.id,c===me?"ديرتي «"+esc(c.city)+"»":esc(c.city),c===me?"gold":"","",`style="--side:${tint(m,c)}"`)).join("")}</div>
    <small class="muted">ترجع للعبة وتشوف كل ضربة تنزل على المدينة لحظتها: مين ضربها وبأي سلاح</small></div>`;
}

function inspectDistrict(s,m,c) {
  const me=myCity(s,m),tile=tileAt(c,view.inspect),isEnemy=me&&c.team!==me.team;
  const hint=tile?
    `<b>${esc(tile.name)} ${pin(tile)}</b> <span>${tile.flat?"ركام":tile.id==="port"?"يعمل":"المستوى "+(tile.lvl+1)+" · ضرر "+percentage(tile.wd)}</span>`:
    "المس مبنى لمعاينة حالته";
  return `<div class="bt-inspect">
    <div>${hint}</div>
    ${tile&&safe(tile)&&isEnemy&&live(m)?(inGame?action("raid-"+c.id,"ادخل ديرته وهاجم","gold","swords"):action("choose-tile","حدّد الهدف","gold","target")):""}
    ${inGame&&live(m)?action("watch-"+c.id,"تابع الضربات عليها","","eye"):""}
    ${tile&&safe(tile)&&isEnemy&&live(m)&&tile.x>=0?action("ping","اقترح لزميلك","","messages-square"):""}
    ${tile&&me===c&&tile.wd&&live(m)?action("repairs","الإصلاح","","wrench"):""}
  </div>`;
}

function log(s,m) {
  const events=m.battle.events, symbols={launch:"rocket",hit:"target",intercept:"shield",repair:"wrench",note:"radio"};
  const empty=`<div class="bt-nothing">${icon("radio",30)}<b>بانتظار بداية المواجهة</b>
    <span>${date(m.startAt)} · ${time(m.startAt)} بتوقيت السعودية</span></div>`;
  return `<div class="bt-log" role="log">
    ${[...events].reverse().map(e=>`<button class="bt-entry bt-${e.type}" ${e.to?`data-bt="event-${e.id}"`:"disabled"}>
      <span class="bt-symbol">${icon(typeIcon[m.battle.weapons?.[e.weapon]?.kind]&&e.type==="launch"?typeIcon[m.battle.weapons[e.weapon].kind]:symbols[e.type]||"activity",16)}</span>
      <span>${esc(e.text)}<small>${time(e.at)} ${e.count>1?" · ×"+e.count:""}</small></span>
      ${e.to?icon("chevron-left",14):""}
    </button>`).join("") || empty}
  </div>`;
}

function matchStats(s,m) {
  return `<div class="bt-stats">
    ${m.battle.cities.map(c=>{
      const stats=m.battle.stats?.[c.id]||(!m.battle.delay&&m.stats?.[c.id]);
      return `<article style="--side:${tint(m,c)}">
        <div><b>${esc(c.city)}</b><strong>${percentage(c.damage)}</strong></div>
        <span>${esc(c.name)} · ${fmt(c.pop)} نسمة</span>
        ${stats?`<div class="bt-series">
          <small>ضربات <b>${stats.hits}</b></small>
          <small>اعتراضات <b>${stats.intercepts}</b></small>
          <small>صواريخ <b>${stats.missiles}</b></small>
          <small>طلعات <b>${stats.air}</b></small>
          <small>هجمات بحرية <b>${stats.navy}</b></small>
        </div>`:""}
      </article>`;
    }).join("")}
    <button data-go="stats" class="btn small">إحصائيات الموسم ${icon("chevron-left",15)}</button>
  </div>`;
}

function channel(s,m) {
  const body = view.tab==="chat"?chat(s,m):view.tab==="poll"?prediction(s,m):view.tab==="stats"?matchStats(s,m):log(s,m);
  return `<aside class="bt-channel panel">
    ${tabs([["log","الأحداث"],["chat","الجمهور"],["poll","التوقعات"],["stats","الأرقام"]],view.tab,"tab")}
    <div class="bt-feed">${body}</div>
  </aside>`;
}

function focusEvent(m,e) {
  view.focus=[e.from,e.to].filter((id,i,list)=>city(m,id) && i===list.indexOf(id));
  if(view.focus.length===2 && city(m,view.focus[0]).team===city(m,view.focus[1]).team) view.focus=[e.to];
  view.inspect=e; view.zoom=1;
}

function operations(s,m,me) {
  if(!me || !live(m)) return "";
  const ally=m.battle.cities.find(c=>c.id!==me.id && c.team===me.team);
  const allies=[me,ally];
  const incoming=m.battle.events.filter(e=>e.type==="launch" && e.arriveAt>s.now && allies.some(c=>c.id===e.to));
  const outgoing=m.battle.events.filter(e=>e.type==="launch" && e.arriveAt>s.now && allies.some(c=>c.id===e.from));
  const inFlight=(e,to)=>`<button data-bt="event-${e.id}" class="bt-alert ${to?"":"out"}">
    ${icon(to?"shield":"rocket",16)}
    ${to?"هجوم على":"إطلاق نحو"} ${esc(city(m,e.to)?.city)} · ${countdown(e.arriveAt,s)}
  </button>`;
  return `<section class="panel bt-ops">
    <div class="between">
      ${heading("radar","غرفة العمليات")}
      <span class="bt-owner">${esc(me.name)} · ${esc(me.city)}</span>
    </div>
    <div class="bt-duo">
      ${allies.map(c=>{
        const defenses=c.buildings.filter(b=>b.id==="airdef"||b.id==="fortdef");
        const missiles=Object.entries(c.arsenal||{}).filter(([key])=>m.battle.weapons[key]?.kind==="missile").reduce((n,[,v])=>n+v,0);
        return `<article>
          <div class="between"><b>${esc(c.city)}</b><span class="${c.online?"bt-yes":"bt-no"}">${c.online?"متصل":"غائب"}</span></div>
          <div class="bt-series"><small>ضرر <b>${percentage(c.damage)}</b></small>
          <small>دفاعات <b>${defenses.filter(b=>b.wd<85&&!b.flat).length}/${defenses.length}</b></small>
          <small>اعتراضي <b>${c.arsenal?.intc??0}</b></small>
          <small>صواريخ <b>${missiles}</b></small></div>
          ${c.surrender?'<span class="bt-no">وافق على الاستسلام</span>':""}
        </article>`;
      }).join("")}
    </div>
    ${incoming.length||outgoing.length?`<div class="bt-flow">${incoming.map(e=>inFlight(e,true)).join("")}${outgoing.map(e=>inFlight(e,false)).join("")}</div>`:""}
    ${tabs([["attack","الهجوم"],["repair","الإصلاح"],["buy","التسليح"],["radio","التنسيق"]],view.op,"op")}
    ${!me.online?'<p class="bt-no">الاتصال منقطع، تستمر دفاعاتك تلقائيًا.</p>':""}
    ${view.op==="radio" ? signals(s,m,me,ally) : view.op==="buy" ? replenish(s,m,me) :
      view.op==="repair" ? repairs(s,m,me) : strike(s,m,me)}
  </section>`;
}

function signals(s,m,me,ally) {
  return `<div class="bt-pair">
    ${teamChat(s)}
    <section class="bt-signal">
      ${heading("messages-square","التنسيق مع "+ally.name)}
      <p class="muted">أرسل طلب مساندة لزميلك أو اختر مبنى على خريطة الخصم لمشاركة إحداثياته.</p>
      ${action("support","أطلب مساندة","","radio")}
      <div class="bt-surrender">
        ${me.surrender?"بانتظار قرار زميلك":view.surrender?
          `<p>${ally.surrender?"وافق زميلك، سينتهي اللقاء فورًا إذا وافقت.":"سيحتاج طلبك لموافقة زميلك. لا يمكن إلغاء التصويت."}</p>
          <div class="bt-flow">${action("confirm","أوافق على الاستسلام","danger")}${action("cancel","رجوع")}</div>`:
          action("surrender","طلب الاستسلام","danger","flag")}
      </div>
    </section>
  </div>`;
}

// «التسليح يطلع لي الاسلحه اللي املكها واقدر اشري واضيف» (the owner, 19 Dec 2026): every weapon he can buy, how many he
// has, and quick buttons to add
function replenish(s,m,me) {
  const cats={missile:"الصواريخ",drone:"المسيّرات",defense:"الدفاع"};
  const list=Object.entries(m.battle.weapons).filter(([,v])=>v.price>0);
  const owned=Object.entries(me.arsenal||{}).filter(([id,n])=>n>0&&m.battle.weapons[id]);
  const row=([id,v])=>{const n=me.arsenal?.[id]||0;
    return `<article class="bt-arm${n?" has":""}"><div><b>${esc(v.name)}</b><small>عندك <b>${fmt(n)}</b> · الحبة ${bank(v.price)}</small></div>
      <span class="bt-arm-add">${[1,5,10].map(k=>action("buy-"+id+"-"+k,`<bdi dir="ltr">+${k}</bdi>`,k===1?"gold":"","",me.money<v.price*k||!me.online?"disabled":"")).join("")}</span></article>`};
  return `<div class="bt-arms">
    <section><h4>${icon("package",16)} اللي تملكه</h4>${owned.length?`<div class="bt-owned">${owned.map(([id,n])=>`<span>${esc(m.battle.weapons[id].name)} <b>${fmt(n)}</b></span>`).join("")}</div>`:'<p class="muted">ما عندك أسلحة للحين، اشترِ من تحت.</p>'}</section>
    ${Object.entries(cats).map(([k,label])=>{const items=list.filter(([,v])=>v.kind===k);return items.length?`<section><h4>${label}</h4>${items.map(row).join("")}</section>`:""}).join("")}
    <span class="muted">رصيدك ${bank(me.money)} · اللي تشتريه يبقى معك في الأدوار الجاية.</span>
  </div>`;
}

function repairs(s,m,me) {
  const damaged=me.buildings.filter(b=>b.wd>0).sort((a,b)=>b.wd-a.wd);
  if(me.portDown) damaged.unshift({x:-1,y:-1,wd:100,name:"الميناء الحربي",repairAt:me.portRepairAt,repairCost:me.portRepairCost,preExisting:!me.portRepairCost});
  const fixable=damaged.filter(b=>!b.flat&&!b.repairAt&&b.repairCost>0), all=fixable.reduce((n,b)=>n+b.repairCost,0);
  return `<div class="bt-repairs">
    <span class="muted">الرصيد ${bank(me.money)} · الإصلاح ما ينزّل مؤشر الخسارة المشترك.</span>
    ${fixable.length?`<div class="bt-fixall">${action("fixall","أصلح الكل ("+fmt(fixable.length)+") · "+bank(all),"gold","wrench",!me.online?"disabled":"")}
      ${me.money<all?'<small class="muted">رصيدك ما يكفي الكل: نصلح الأكثر ضررًا أول لين يخلص الرصيد.</small>':""}</div>`:""}
    ${damaged.map(b=>`<article>
      <div>${esc(b.name)} ${pin(b)}<small>الضرر ${percentage(b.wd)}</small></div>
      ${b.flat?"ركام":b.repairAt?countdown(b.repairAt,s):b.preExisting&&!b.repairCost?"ضرر سابق":action("fix-"+b.x+","+b.y,bank(b.repairCost),"","wrench")}
    </article>`).join("") || '<p>ما فيه أضرار تحتاج إصلاح.</p>'}
  </div>`;
}

function strike(s,m,me) {
  if(inGame) return raids(s,m,me);
  const weapons=m.battle.weapons,id=view.weapon,w=weapons[id],c=city(m,view.target),targets=view.targets;
  const cats={missile:"الصواريخ",drone:"المسيّرات",plane:"الطيران",navy:"البحرية"};
  const options=Object.entries(cats).map(([key,label])=>`<optgroup label="${label}">${
    Object.entries(weapons).filter(([,v])=>v.kind===key).map(([wid,v])=>
      `<option value="${wid}" ${selected(id===wid)}>${esc(v.name)} · ${ammo(me,wid,v)}</option>`).join("")}</optgroup>`).join("");
  const multi=(w.kind==="missile"||w.kind==="drone") && w.targets>1;
  const blocked=targets.some(t=>!safe(tileAt(c,t)));
  const enableExtra=targets.length<w.targets && targets.every(t=>t.x>=0);
  const valid=availableTargets(c).filter(b=>safe(b) && !targets.some(t=>same(t,b)) && (b.x>=0 || (!targets.length && w.kind!=="plane")));
  const units=targets.reduce((v,t)=>v+t.count,0);
  const cooldown=me.ready?.[id];
  const chosen=targets.map((t,i)=>{
    const b=tileAt(c,t);
    return `<div class="bt-target">
      <span class="${safe(b)?"":"bt-no"}">${esc(b?.name)} ${pin(t)}</span>
      ${multi?`<select data-bsel="quantity-${i}" aria-label="عدد المقذوفات على الهدف ${i+1}">${Array.from({length:8},(_,n)=>`<option value="${n+1}"${selected(t.count===n+1)}>× ${n+1}</option>`).join("")}</select>`:""}
      ${action("remove-"+i,"","","x",'aria-label="إزالة الهدف"')}
    </div>`;
  }).join("");
  return `<div class="bt-pair">
    <section class="bt-form">
      <label>المدينة المستهدفة<select data-bsel="target">${m.battle.cities.filter(t=>t.team!==me.team)
        .map(t=>`<option value="${t.id}"${selected(t.id===view.target)}>${esc(t.city)} · ${esc(t.name)}</option>`).join("")}</select></label>
      <label>السلاح والمخزون<select data-bsel="weapon">${options}</select></label>
      <div class="bt-flow">${icon(typeIcon[w.kind],18)} ${cats[w.kind]} · ${cooldown>s.now?"جاهز بعد "+countdown(cooldown,s):"المخزون "+ammo(me,id,w)}
        ${!ammo(me,id,w)?'<span class="bt-no">غير متاح</span>':""}
      </div>
    </section>
    <section class="bt-form">
      <div class="between"><span>الأهداف · ${targets.length} من ${w.targets}</span>${action("pick","تحديد بالخريطة","","crosshair")}</div>
      ${chosen}
      ${enableExtra&&valid.length?`<select data-bsel="tile" aria-label="إضافة هدف">
        <option value="">إضافة هدف…</option>
        ${valid.map(t=>`<option value="${t.x},${t.y}">${esc(t.name)} ${t.x<0?"":"("+t.x+", "+t.y+")"} · ${percentage(t.wd)}</option>`).join("")}
      </select>`:""}
      ${blocked?'<span class="bt-no">الهدف مدمّر، أزله واختر موقعًا آخر.</span>':""}
      ${action("attack","إطلاق · "+bank(units*w.fee)+(w.pearl?" + "+w.pearl+" لؤلؤة":""),"gold","rocket",
        !units||blocked||!ammo(me,id,w)||!me.online?"disabled":"")}
      <small class="muted">الرصيد ${bank(me.money)} · ${fmt(me.pearl)} لؤلؤة</small>
    </section>
  </div>`;
}

/** In the game: one button an enemy town; the aim, the weapon and the launch are the game's. */
function raids(s,m,me) {
  return `<section class="bt-form bt-raids">
    <p>الهجوم مثل حروب الرافعية: تدخل ديرة خصمك، تحدد المباني بإصبعك، وتطلق من أسلحتك.</p>
    ${m.battle.cities.filter(t=>t.team!==me.team).map(t=>`<div class="between"><span><b>${esc(t.city)}</b> · ${esc(t.name)} · الخسارة ${percentage(t.damage)}</span>
      ${action("raid-"+t.id,"ادخل ديرته وهاجم","gold","swords",!me.online?"disabled":"")}</div>`).join("")}
    <small class="muted">الرصيد ${bank(me.money)} · التسليح من تبويب «التسليح» أو من الترسانة داخل اللعبة</small>
  </section>`;
}

function result(s,m) {
  const winner=team(s,m.winner), final=isFinal(s,m);
  const restoration=m.restored?.map(c=>`<article><b>${esc(c.city)}</b><span>${fmt(c.buildings)} مبانٍ · ${fmt(c.pop)} نسمة${c.port?" · الميناء":""}</span></article>`).join("");
  return `<section class="panel bt-victory">
    <div class="between"><div class="row">${crest(winner,60)}
      <div><h2>${esc(winner?.name)}</h2><span>${final?"بطل الجوف":"تأهّل للدور التالي"} · ${esc(m.reason)}</span></div>
    </div>
    <button class="btn gold small" data-go="${final?"ceremony":"bracket"}">${final?"التتويج":"شجرة التأهل"} ${icon("chevron-left",16)}</button></div>
    ${m.restoredAt?`<div class="bt-restore"><b>${icon("circle-check",16)} أُصلحت أضرار المواجهة · ${time(m.restoredAt)}</b>
      <div>${restoration||""}</div>
      <span>تُحفظ النتيجة النهائية والمشتريات وتبقى تكاليف الحرب والذخيرة المستهلكة مخصومة. تستمر حماية ${final?"الفريقين":"الفريق الخاسر"} ٦ ساعات.</span></div>`:""}
  </section>`;
}

function filmMarkup(s,m) {
  const teams=[m.a,m.b].map(id=>team(s,id));
  const sides=teams.map(t=>`<div>${crest(t,95)}<h2>${esc(t.name)}</h2><strong>${t.rating}</strong>
    <span>${fmt(t.wins)} انتصار · ${fmt(t.losses)} خسارة</span></div>`).join('<b>VS</b>');
  const cities=m.battle.cities.map(c=>`<section class="bt-shot">
    <canvas data-film="${c.id}" width="720" height="480" aria-label="${esc(c.city)}"></canvas>
    <p class="row">${crest(team(s,c.team),42)} ${esc(team(s,c.team).name)}</p>
    <h2>${esc(c.city)}</h2><b>${esc(c.name)} · ${fmt(c.pop)} نسمة</b>
  </section>`).join("");
  return `<div class="bt-film" hidden>
    <h3>دوري أبطال الجوف · ${esc(stage(s,m)?.name)}</h3>
    <div class="bt-slides">
      <section class="bt-shot"><img src="./cup.webp" alt="كأس البطولة"><h2>${esc(stage(s,m)?.name)}</h2></section>
      ${cities}
      <section class="bt-shot bt-face">${sides}</section>
    </div>
    <div class="bt-remaining">تبدأ المواجهة خلال<bdi dir="ltr"></bdi></div>
    ${action("skip","تخطي التقديم","","chevron-left")}
  </div>`;
}

function runFilm(el,s,m) {
  if(!el || view.skipped===m.startAt) return;
  const start=performance.now(), serverNow=s.now;
  const shots=el.querySelectorAll(".bt-shot");
  const tick=()=>{
    if(document.hidden) return;
    const left=m.startAt-serverNow-(performance.now()-start)*s.speed;
    if(left>60000 || left<=0) {el.hidden=true;return}
    if(view.intro!==m.startAt) {view.intro=m.startAt;sound("intro")}
    el.hidden=false;
    const index=[51000,42000,33000,24000,15000,0].findIndex(t=>left>t);
    shots.forEach((shot,i)=>shot.classList.toggle("is-on",i===index));
    el.querySelector(".bt-remaining bdi").textContent=clock(left).slice(3);
    for(const canvas of el.querySelectorAll("[data-film]")) {
      if (filmCity(canvas,canvas.dataset.film)) canvas.removeAttribute("data-film");
    }
  };
  tick();
  introTick=setInterval(tick,200);
}

function otherMatches(s,m) {
  const others=s.matches.filter(other=>live(other)&&other.id!==m.id);
  if(!others.length) return "";
  return `<section class="panel bt-others">${heading("radio","على الجبهة الأخرى")}
    ${others.map(other=>`<button data-go="battle/${other.id}">
      <span>${crest(team(s,other.a),28)} ${esc(team(s,other.a).name)} <b>${percentage(other.loss[0])}</b></span>
      <span>${crest(team(s,other.b),28)} ${esc(team(s,other.b).name)} <b>${percentage(other.loss[1])}</b></span>
      <span>${icon("monitor-play",16)} شاهد الآن</span>
    </button>`).join("")}</section>`;
}

function broadcast(s,id) {
  const match=s.matches.find(m=>m.id===id);
  return match && {...match,battle:match.battle||s.battle};
}

// «دوري أبطال الجوف» on the game's server (the owner, 19 Dec 2026: the gaps «اشتغل عليها وخلصها»): a real match is fought in the
// game's own war, so its page shows the real score (each town's harm, the interceptions) and sends the player into his war room.
// «الرسمة» on a real match's page (the owner, 19 Dec 2026: «سو الاثنين وورني تجربة»): every town of both alliances, its
// ring filling red with its harm, and the match's newest strikes flying from town to town (stopped ones break off halfway).
// Drawn from the game's own war (m.shots, m.towns): nothing here decides anything.
const seenShots = new Set();
const ago = (at,now) => { const m = Math.max(0,Math.round((now-at)/60000)); return m < 1 ? "الحين" : m === 1 ? "قبل دقيقة" : m === 2 ? "قبل دقيقتين" : m <= 10 ? "قبل "+m+" دقائق" : m < 60 ? "قبل "+m+" دقيقة" : "قبل "+Math.round(m/60)+" ساعة"; };
function realMap(s,m,towns) {
  const W = 360, H = 236, cols = [["#f6c36a",W-58],["#71c6ff",58]];
  const at = {}, nodes = [];
  [m.a,m.b].forEach((id,i) => {
    const list = towns(id), n = Math.max(1,list.length), [color,x0] = cols[i];
    list.forEach((c,k) => {
      const y = 34 + (k+0.5) * (H-60) / n, x = x0 + (i ? 1 : -1) * Math.sin(Math.PI*(k+0.5)/n) * 22;
      at[c.plot] = {x,y,color};
      nodes.push({...c,x,y,color});
    });
  });
  const shots = (m.shots || []).filter(x => at[x.from] && at[x.to]).slice(-12);
  const fresh = shots.filter(x => !seenShots.has(x.id)).slice(-4).map(x => x.id);
  shots.forEach(x => seenShots.add(x.id));
  if (!fresh.length && shots.length && !seenShots.has("seen:"+m.id)) fresh.push(...shots.slice(-3).map(x => x.id)); // the first look plays the newest ones
  seenShots.add("seen:"+m.id);
  const arcs = shots.map((x,i) => {
    const a = at[x.from], b = at[x.to], age = shots.length - 1 - i, stopped = x.n && x.stop >= x.n;
    const mx = (a.x+b.x)/2, my = Math.min(a.y,b.y) - 34 - (i % 3) * 10, d = `M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    const op = Math.max(.18, 1 - age * .09), isNew = fresh.includes(x.id), key = "rs"+i;
    // a stopped strike ends where the interceptor met it (two thirds of the way)
    const t = .66, sx = (1-t)*(1-t)*a.x + 2*(1-t)*t*mx + t*t*b.x, sy = (1-t)*(1-t)*a.y + 2*(1-t)*t*my + t*t*b.y;
    const cut = `M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${(a.x+t*(mx-a.x)).toFixed(1)} ${(a.y+t*(my-a.y)).toFixed(1)} ${sx.toFixed(1)} ${sy.toFixed(1)}`;
    return `<g class="rm-shot${isNew ? " rm-new" : ""}" style="opacity:${op}">
      <path id="${key}" d="${stopped ? cut : d}" pathLength="100" class="rm-arc${stopped ? " rm-stop" : ""}" stroke="${a.color}"${stopped ? ' stroke-dasharray="4 4"' : ""}/>
      ${stopped ? `<g transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)})"><g class="rm-block"><circle r="7"/><path d="M-3 -3L3 3M3 -3L-3 3"/></g></g>`
        : `<circle cx="${b.x.toFixed(1)}" cy="${b.y.toFixed(1)}" r="${(9 + Math.min(10,x.hit)).toFixed(0)}" class="rm-boom"/>`}
      ${age < 4 ? `<circle r="3.2" class="rm-dot" fill="${a.color}"><animateMotion dur="${(2.2 + age*.4).toFixed(1)}s" repeatCount="indefinite" calcMode="linear"><mpath href="#${key}"/></animateMotion></circle>` : ""}
      ${x.n > 1 ? `<text x="${(.56*a.x+.375*mx+.0625*b.x).toFixed(1)}" y="${(.56*a.y+.375*my+.0625*b.y - 5).toFixed(1)}" class="rm-n">×${x.n}</text>` : ""}
    </g>`;
  }).join("");
  const C = 2*Math.PI*17;
  const dots = nodes.map(c => `<g class="rm-town" transform="translate(${c.x.toFixed(1)} ${c.y.toFixed(1)})">
      <circle r="17" class="rm-base" stroke="${c.color}"/>
      <circle r="17" class="rm-harm" stroke-dasharray="${(C*Math.min(100,c.hurt)/100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90)"/>
      <text y="4" class="rm-pc">${Math.round(c.hurt)}٪</text>
      <text y="31" class="rm-name">${esc(String(c.city).slice(0,12))}</text>
    </g>`).join("");
  const last = shots.slice(-3).reverse().map(x => {
    const f = nodes.find(c => c.plot===x.from), t = nodes.find(c => c.plot===x.to);
    return `<li><b>${esc(f?.city||"")}</b> ${x.n ? "أطلقت "+fmt(x.n) : "ضربت"} على <b>${esc(t?.city||"")}</b>${x.n && x.stop >= x.n ? " · وانصدّت كلها" : x.stop ? ` · انصدّ ${fmt(x.stop)}` : ""}${x.hit ? ` · ${fmt(x.hit)} مبنى انضرب` : ""} <small>${ago(x.at,s.now)}</small></li>`;
  }).join("");
  return `<section class="panel rt-map">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="رسمة المواجهة: المدن والضربات">
      <defs><radialGradient id="rmField" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#1b2b48"/><stop offset="1" stop-color="#0a1221"/></radialGradient></defs>
      <rect width="${W}" height="${H}" rx="14" fill="url(#rmField)"/>
      <path d="M${W/2} 14V${H-14}" class="rm-mid"/>
      <text x="${W-58}" y="18" class="rm-side" fill="${cols[0][0]}">${esc(team(s,m.a)?.name||"")}</text>
      <text x="58" y="18" class="rm-side" fill="${cols[1][0]}">${esc(team(s,m.b)?.name||"")}</text>
      ${arcs}${dots}
    </svg>
    ${last ? `<ul class="rm-feed">${last}</ul>` : `<p class="muted rm-empty">${live(m) ? "ما فيه ضربات للحين: أول ما يطلق أحد تطلع هنا" : "ما صار ضرب في هالمواجهة"}</p>`}
  </section>`;
}
const realTowns=(s,m,id)=>(team(s,id)?.frozen||team(s,id)?.members||[]).map(pid=>{
  const p=s.players.find(x=>x.id===pid), row=m.towns?.[p?.plot]||{};
  return {pid,plot:p?.plot,city:p?.city||"مدينة",owner:p?.name||"",hurt:row.hurt||0,fake:!!p?.fake};
});
// the map with the towns' own look (real-map.js); the simple drawing above stays for a phone with no 3D
function realMapPanel(s,m,towns) {
  if(realMapFailed()) return realMap(s,m,towns);
  const nodes=[...towns(m.a),...towns(m.b)];
  const last=(m.shots||[]).filter(x=>nodes.some(c=>c.plot===x.from)&&nodes.some(c=>c.plot===x.to)).slice(-3).reverse().map(x=>{
    const f=nodes.find(c=>c.plot===x.from), t=nodes.find(c=>c.plot===x.to);
    return `<li><b>${esc(f?.city||"")}</b> ${x.n ? "أطلقت "+fmt(x.n) : "ضربت"} على <b>${esc(t?.city||"")}</b>${x.n && x.stop >= x.n ? " · وانصدّت كلها" : x.stop ? ` · انصدّ ${fmt(x.stop)}` : ""}${x.hit ? ` · ${fmt(x.hit)} مبنى انضرب` : ""} <small>${ago(x.at,s.now)}</small></li>`;
  }).join("");
  return `<section class="panel rt-map rt-map3">
    <div class="rt-map-head">${heading("map","خريطة المواجهة")}<small>${live(m)?"بث فوري":"بعد المواجهة"} · اضغط على ديرة تكبر عليها</small></div>
    <div data-realmap></div>
    ${last ? `<ul class="rm-feed">${last}</ul>` : `<p class="muted rm-empty">${live(m) ? "ما فيه ضربات للحين: أول ما يطلق أحد تطلع هنا" : "ما صار ضرب في هالمواجهة"}</p>`}
  </section>`;
}
function realRoom(s,m) {
  const me=s.me, side=[m.a,m.b].findIndex(id=>(team(s,id)?.frozen||team(s,id)?.members||[]).includes(me));
  const towns=id=>realTowns(s,m,id);
  const marker=live(m)?"مباشر":scheduled(m)?"قادمة":done(m)?"النتيجة النهائية":"متوقفة";
  const column=(id,i)=>{
    const t=team(s,id), enemy=side>=0&&side!==i;
    return `<section class="panel rt-side" style="--side:${i===0?"#f6c36a":"#71c6ff"}">
      <h3>${crest(t,34)} ${esc(t?.name)}</h3>
      <div class="rt-loss"><span>الخسارة</span><b>${percentage(m.loss?.[i])}</b></div><span class="bt-meter"><i style="width:${Math.min(100,m.loss?.[i]||0)}%"></i></span>
      ${m.stops?`<small class="muted">${icon("shield",14)} اعترض ${fmt(m.stops[i]||0)} ضربة</small>`:""}
      ${towns(id).map(c=>`<div class="rt-town"><span><b>${esc(c.city)}</b><small>${esc(c.owner)}${c.fake?" · وهمي":""}</small></span>
        <span class="rt-hurt"><i style="width:${Math.min(100,c.hurt)}%"></i><em>${percentage(c.hurt)}</em></span>
        ${live(m)&&!c.fake&&inGame?enemy?`<button class="btn small gold" data-rt="hit" data-plot="${c.plot}">${icon("crosshair",15)} هاجمها</button>`
          :side<0?`<button class="btn small" data-rt="follow" data-plot="${c.plot}" data-city="${esc(c.city)}">${icon("eye",15)} تابعها</button>`:"":""}
      </div>`).join("")}
    </section>`;
  };
  const when=scheduled(m)?(m.startAt==null?`<section class="panel rt-when">${icon("calendar-days",22)}<b>موعد المواجهة يعلنه المطور قريب</b><small>يوصلك تنبيه أول ما ينحدد</small></section>`
    :`<section class="panel rt-when">${icon("calendar-days",22)}<b>${dayWord(m.startAt,s.now)} الساعة ${time(m.startAt)}</b><small>مدتها ${spanWord(m.duration)} · تبدأ بعد ${countdown(m.startAt,s)}</small></section>`):"";
  const w=team(s,m.winner);
  return `<div class="bt-room rt-room ${isFinal(s,m)?"bt-final":""}">
    <div class="bt-title"><div class="bt-flow">
      <button data-go="matches" aria-label="العودة إلى المواجهات">${icon("chevron-right",21)}</button>
      <h1 class="page-head">${esc(stage(s,m)?.name)}</h1><span class="bt-state ${live(m)?"on":""}">${marker}</span></div></div>
    ${scoreboard(s,m)}${when}
    ${done(m)&&w?`<section class="panel rt-won">${icon("trophy",24)}<b>فاز ${esc(w.name)}</b><small>${esc(m.reason||"")}${m.restoredAt?" · رجعت المدن مثل ما كانت":""}${m.prize?.towns?.length?` · كل ديرة فايزة أخذت ${m.prize.dinars} دنانير`:""}</small></section>`:""}
    ${live(m)&&side>=0?`<section class="panel rt-tip">${icon("swords",20)}<span>اضغط «هاجمها» على ديرة من خصمك: تدخل ديرته من غرفة الحرب وتحدد وتطلق مثل أي حرب. ما يحتاج تعلن حرب.</span></section>`:""}
    ${live(m)||done(m)?realMapPanel(s,m,towns):""}
    <div class="rt-sides">${column(m.a,0)}${column(m.b,1)}</div>
    <section class="panel rt-rules"><h3>${icon("book-open",18)} قوانين المواجهة</h3><ul>
      <li>الضرب حقيقي على المدن، بدون إعلان حرب، والدرع والغياب ما يحمون منه.</li>
      <li>الخسارة = اللي انكسر من قيمة الديرة في المواجهة، ونتيجة التحالف متوسط ديره. اللي يوصل ١٠٠٪ يخسر علطول.</li>
      <li>نفس الحروب العادية: النسبة ما تنزل لو بنيت أو صلّحت اللي انضرب فيها، وشيل الركام ما يرفعها عليك.</li>
      <li>بنهاية الوقت يفوز الأقل خسارة. تعادل: ١٥ دقيقة زيادة، بعدها الاعتراضات، بعدها قرعة.</li>
      <li>بعد المواجهة ترجع المدن مثل ما كانت، إلا الفلوس والصواريخ والاعتراضات اللي انصرفت. كل ديرة فايزة تاخذ ٣ دنانير.</li></ul></section>
    ${otherMatches(s,m)}
  </div>`;
}
export function render(s,page,id) {
  const m=broadcast(s,id);
  if(s.real&&m)return realRoom(s,m);
  if(!m?.battle) return '<div class="panel">لم تتوفر تفاصيل المواجهة. <button class="btn" data-go="matches">المواجهات</button></div>';
  prepare(s,m);
  const me=myCity(s,m);
  const marker=live(m)?"مباشر":scheduled(m)?"قادمة":done(m)?"النتيجة النهائية":"متوقفة";
  return `<div class="bt-room ${isFinal(s,m)?"bt-final":""}">
    <div class="bt-title">
      <div class="bt-flow">
        <button data-go="matches" aria-label="العودة إلى المواجهات">${icon("chevron-right",21)}</button>
        <h1 class="page-head">${esc(stage(s,m)?.name)}</h1>
        <span class="bt-state ${live(m)?"on":""}">${marker}</span>
      </div>
      <span class="bt-flow muted">${icon("eye",16)} <span data-audience="${m.id}">${fmt(m.viewers||1)}</span> مشاهد</span>
    </div>
    ${scoreboard(s,m)}
    ${done(m)?result(s,m):''}
    <div class="bt-layout">
      ${mapPanel(s,m)}
      ${channel(s,m)}
      ${operations(s,m,me)}
    </div>
    ${otherMatches(s,m)}
    ${scheduled(m)?filmMarkup(s,m):""}
  </div>`;
}

function jump(selector) {
  const el=document.querySelector(selector);
  if(el) el.scrollIntoView({block:"nearest",behavior:"instant"});
}

function chooseCity(id) {
  view.focus=id?[id]:[];view.zoom=1;view.follow=false;view.inspect=null;
}
function chooseTarget(m,id) {
  if(view.target!==id) {
    view.target=id;view.targets=[];view.empty=false;
  }
  chooseCity(id);
}
function addTile(m,b) {
  if(!safe(b)) {toast("لا يمكن اختيار المساجد أو الركام");return false}
  const weapon=m.battle.weapons[view.weapon];
  if(b.x<0 && weapon.kind==="plane") {toast("اختر هدفًا بريًا للطائرات");return false}
  if(view.targets.some(t=>same(t,b))) {toast("سبق تحديد هذا الهدف");return false}
  if(view.targets.length>=weapon.targets || b.x<0 || view.targets.some(t=>t.x<0)) view.targets=[];
  view.targets.push({x:b.x,y:b.y,count:1});view.empty=false;
  return true;
}

function change(m,el) {
  const key=el.dataset.bsel,v=el.value;
  if(!key)return;
  if(key==="role") return act("role",{player:v||null});
  if(key==="speed") return act("speed",{speed:Number(v)});
  if(key==="target") chooseTarget(m,v);
  if(key==="weapon") {
    view.weapon=v;
    const w=m.battle.weapons[v];
    view.targets=view.targets.filter(t=>t.x>=0||w.kind!=="plane").slice(0,w.targets);
    if(w.targets===1 || w.kind==="plane") view.targets.forEach(t=>t.count=1);
  }
  if(key==="tile"&&v) {
    const [x,y]=v.split(",").map(Number);
    addTile(m,tileAt(city(m,view.target),{x,y}));
  }
  if(key.startsWith("quantity-")) view.targets[Number(key.split("-")[1])].count=Number(v);
  if(key==="buyId") view.buyId=v;
  if(key==="buyCount") view.buyCount=Number(v);
  redraw();
}

async function click(s,m,button) {
  const key=button.dataset.bt, [cmd,id]=key.split("-");
  const me=myCity(s,m), match=m.id, from=s.me;
  const focused=city(m,view.focus[0]), tile=focused&&tileAt(focused,view.inspect);
  let dest;
  if(cmd==="watch" && inGame) { // the game shows the strikes on that city (city.js)
    parent.postMessage({cupWatch:{match,city:key.slice(6),token:document.querySelector("meta[name=session]").content}},location.origin);
    return;
  }
  if(cmd==="raid" && inGame) { // the game takes it from here (city.js in /game)
    parent.postMessage({cupRaid:{match,city:key.slice(5),token:document.querySelector("meta[name=session]").content}},location.origin);
    return;
  }
  if(["startMatch","pauseMatch","resumeMatch","finishMatch","introMatch"].includes(key)) {
    if(key==="finishMatch" && !confirm("تسريع المحاكاة إلى نهاية المواجهة يقدّم وقت الموسم وبقية المواجهات. متابعة؟")) return;
    if(key==="introMatch") {view.skipped=null;view.intro=null;chooseCity(null)}
    return act(key,{match,reason:button.textContent.trim()+" · "+match});
  }
  if(key==="skip") {view.skipped=m.startAt;redraw();return}
  if(key==="auto") return act("auto",{match,auto:!m.battle.auto});
  if(cmd==="tab") view.tab=id;
  if(cmd==="op") {view.op=id;view.surrender=false}
  if(key==="all") chooseCity(null);
  if(cmd==="city") chooseCity(view.focus.length===1&&view.focus.includes(id)?null:id);
  if(key==="zoomin") view.zoom=Math.min(1.35,view.zoom+.15);
  if(key==="zoomout") view.zoom=Math.max(.65,view.zoom-.15);
  if(key==="follow") {
    view.follow=!view.follow;
    const event=m.battle.events.filter(e=>e.to).at(-1);
    if(view.follow&&event) focusEvent(m,event);
  }
  if(cmd==="event") {
    const e=m.battle.events.find(e=>String(e.id)===id);
    if(e) {view.follow=false;focusEvent(m,e);dest=".bt-map"}
  }
  if(key==="pick") {chooseCity(view.target);dest=".bt-map"}
  if(key==="choose-tile" && tile) {
    chooseTarget(m,focused.id);
    if(addTile(m,tile)){
      view.op="attack";view.inspect=tile;dest=".bt-ops";
    }
  }
  if(key==="ping"&&tile) return act("teamChat",{target:focused.id,x:tile.x,y:tile.y,text:"أقترح استهداف "+tile.name+" في "+focused.city});
  if(key==="support") return act("teamChat",{target:me.id,text:"أحتاج مساندتك في "+me.city});
  if(cmd==="remove") {view.targets.splice(Number(id),1);view.empty=true}
  if(key==="repairs") {view.op="repair";dest=".bt-ops"}
  if(cmd==="fix") return act("repair",{match,from,x:Number(key.slice(4).split(",")[0]),y:Number(key.slice(4).split(",")[1])});
  if(key==="fixall") return act("repair",{match,from,all:true});
  if(cmd==="buy") { const [,wid,n]=key.split("-"); return act("buy",{match,from,weapon:wid,count:Number(n)}); }
  if(key==="attack") {
    const state=await act("attack",{match,from,to:view.target,weapon:view.weapon,targets:view.targets});
    if(state) {
      view.focus=[from,view.target];view.zoom=1;view.tab="log";redraw();jump(".bt-map");
    }
    return;
  }
  if(key==="surrender" || key==="cancel") view.surrender=key==="surrender";
  if(key==="confirm") {view.surrender=false;return act("surrender",{match,from})}
  redraw();
  if(dest) jump(dest);
}

export function mount(s,page,id) {
  if(sessionStorage.getItem("toOps")){ // opened from the dock's «العمليات»: straight to the operations room
    sessionStorage.removeItem("toOps");
    requestAnimationFrame(()=>document.querySelector(".bt-ops,.rt-room")?.scrollIntoView({block:"start"}));
  }
  const real=document.querySelector(".rt-room");
  if(real){
    const rm=broadcast(s,id);
    if(rm) attachRealMap(real.querySelector("[data-realmap]"),s,rm,[realTowns(s,rm,rm.a),realTowns(s,rm,rm.b)],()=>redraw());
    real.onclick=e=>{
      const b=e.target.closest("[data-rt]");
      if(!b)return;
      if(b.dataset.rt==="hit")parent.postMessage({cupHit:{plot:+b.dataset.plot}},location.origin);
      else parent.postMessage({cupFollow:{plot:+b.dataset.plot,city:b.dataset.city}},location.origin);
    };
    return;
  }
  const root=document.querySelector(".bt-room");
  const m=broadcast(s,id);
  if(!root || !m?.battle)return;
  root.onchange=e=>change(m,e.target);
  root.onclick=async e=>{
    const button=e.target.closest("[data-bt]");
    if(button&&!button.disabled) {
      button.disabled=true;
      try{await click(s,m,button)}
      finally{button.disabled=false}
    }
  };
  mountChat(s,ping=>{
    if(!city(m,ping.target)) return toast("الموقع خارج هذه المواجهة");
    chooseCity(ping.target);view.inspect=ping;redraw();jump(".bt-map");
  });
  cleanupMap=mountMap(root.querySelector(".bt-sheet"),s,m,view,(c,tile)=>{
    chooseCity(c.id);view.inspect=tile;redraw();
  });
  runFilm(root.querySelector(".bt-film"),s,m);
}
export function cleanup() {
  cleanupMap?.();cleanupMap=null;
  detachRealMap();
  clearInterval(introTick);
}

