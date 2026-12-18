import icons from './icons.js';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const icon=(name,size=20)=>`<svg class="ico" xmlns="http://www.w3.org/2000/svg" width="${+size}" height="${+size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${Object.hasOwn(icons,name)?icons[name]:icons.sparkles}</svg>`;
export const team=(s,id)=>s.teams.find(t=>t.id===id);
export const player=(s,id)=>s.players.find(t=>t.id===id);
export const fmt=n=>Number(n||0).toLocaleString('en-US',{maximumFractionDigits:1});
export const clock=ms=>{
  const secs=Math.max(0,Math.ceil(ms/1000));
  return [Math.floor(secs/3600),Math.floor(secs%3600/60),secs%60].map(n=>String(n).padStart(2,'0')).join(':');
};
function ksa(options){
  const f=new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn',{...options,timeZone:'Asia/Riyadh'});
  return ts=>Number.isFinite(ts)?f.format(ts):'—';
}
export const time=ksa({hour:'numeric',minute:'2-digit',hour12:true});
export const date=ksa({weekday:'short',day:'numeric',month:'short'});
export function crest(t,size=48){
  if(!t)return icon('shield',size);
  // an uploaded crest (approved, or waiting for its own alliance): the same size as the ready ones
  if(typeof t.img==='string'&&t.img.startsWith('data:image/'))return `<img alt="" aria-hidden="true" class="crest crest-up" src="${esc(t.img)}" style="width:${+size}px;height:${+size}px">`;
  const index=Math.abs(Number(t.crest)||0),i=index%16;
  // Fixed cells in the transparent atlas. Only one texture for all badges.
  const x=[164,473,781,1089][i%4],y=[161,469,775,1083][Math.floor(i/4)];
  return `<span aria-hidden="true" class="crest" style="width:${+size}px;height:${+size}px;background-position:${(x-151)/952*100}% ${(y-151)/952*100}%;${index>=16?'filter:hue-rotate('+Math.floor(index/16)*110+'deg)':''}"></span>`;
}
const bridge={};
export function connect(fns){Object.assign(bridge,fns)}
export const act=(action,body={})=>bridge.act(action,body);
export const redraw=()=>bridge.redraw();
export function go(page,id){bridge.go(page,id)}
let clear;
export function toast(msg){
  const el=document.querySelector('#toast');
  el.textContent=msg;el.classList.add('visible');clearTimeout(clear);
  clear=setTimeout(()=>el.classList.remove('visible'),3200);
}
let audio;
export function audible(){return localStorage.getItem('sound')!=='off'}
export function toggleSound(){localStorage.setItem('sound',audible()?'off':'on');unlock();sound('click')}
export function unlock(){
  if(!audible())return;
  try{audio??=new (window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume()}catch{}
}
export function sound(fx){
  if(!audible()||!audio||document.hidden)return;
  const tunes={click:[700,840],launch:[76,140,190,220],hit:[87,63,44],intro:[146,220,293,440,293],draw:[293,440,587,880,1174],win:[196,294,392,494,587,784,988,1174,1568]};
  (tunes[fx]||tunes.click).forEach((f,i)=>{
    const t=audio.currentTime+i*(fx==='click'?.045:fx==='hit'?.03:.125);
    const o=audio.createOscillator(),g=audio.createGain();o.type=f<250?'triangle':'sine';
    o.frequency.setValueAtTime(f,t);
    const d=fx==='click'?.09:.73;
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(f<250?.16:.052,t+.019);
    g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g).connect(audio.destination);
    o.start(t);o.stop(t+d+.02);
  });
}
