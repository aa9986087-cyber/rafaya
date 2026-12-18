// Adapt only the self-contained practice copy produced by scripts/bundle.mjs.
// The release builder never copies this route or changes the live menu.
import {readFileSync} from 'node:fs';
export function practiceMenu(){
  const html=readFileSync(new URL('../../dist/rafaya-trial.html',import.meta.url),'utf8');
  if(!html.includes('globalThis.RAFAYA_PREVIEW = pvApi;'))throw Error('ملف التجربة غير صالح');
  const tile=`<a class="mbtn" href="/" id="league-link" style="display:flex;align-items:center;justify-content:center;gap:9px;background:linear-gradient(110deg,#0d172a,#242e43);border:1px solid #eabd6a;color:#ffda91;text-decoration:none">
    <img src="/mark.svg" alt="" height="35" width="38">
    <b>دوري الأبطال</b>
    <span id="onair" hidden style="background:#f54f62;box-shadow:0 0 7px #fa5268;width:8px;height:8px;border-radius:50%"></span>
  </a>
  <script>
    async function liveBadge(){
      if(document.hidden)return;
      try{document.getElementById('onair').hidden=!(await (await fetch('/api/live')).json()).live}catch{}
    }
    liveBadge();setInterval(liveBadge,15000);
  </script>`;
  return html.replace('<button id="mWhatsNew"',tile+'<button id="mWhatsNew"')
    .replace(/<link rel="stylesheet" href="https:\/\/fonts[^>]+>/,'<style>@font-face{font-family:Almarai;src:url(/alexandria-arabic-wght-normal.woff2);font-weight:100 900}</style>')
    .replace('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js','/vendor/three.module.min.js')
    .replace('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/','/vendor/jsm/');
}
