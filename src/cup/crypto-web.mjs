// copied from trials/jouf/crypto-web.mjs by trials/jouf/site.mjs (branch «دوري-أبطال-الجوف»): change it there
// node:crypto for the phone-only copy (static.mjs): only what the trial uses.
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const b64url=u=>btoa(String.fromCharCode(...u)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const hex=u=>[...u].map(b=>b.toString(16).padStart(2,'0')).join('');
export function randomInt(a,b){
  const [lo,hi]=b===undefined?[0,a]:[a,b];
  return lo+Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/2**32*(hi-lo));
}
export const randomUUID=()=>crypto.randomUUID();
export function randomBytes(n){
  const u=bytes(n);
  return {toString:f=>f==='hex'?hex(u):b64url(u)};
}
// A fingerprint, not a secret: two 32-bit FNV-style lanes are enough to notice a change.
export function createHash(){
  let text='';
  const h={update:t=>{text+=t;return h},digest:f=>{
    let a=0x811c9dc5,b=0x01000193^text.length;
    for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519)^(b>>>13)}
    const u=new Uint8Array(new Uint32Array([a>>>0,b>>>0]).buffer);
    return f==='hex'?hex(u):b64url(u);
  }};
  return h;
}
