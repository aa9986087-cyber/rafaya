// Only /game uses this copy. Append within the practice module so the cup uses
// the existing sheet, saved world, military command and targeting controls.
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
export function practiceMenu(){
  const html=read('../../dist/rafaya-trial.html');
  const end=html.lastIndexOf('</script>');
  if(end<0||!html.includes('globalThis.RAFAYA_PREVIEW = pvApi;'))throw Error('ملف التجربة غير صالح');
  const page=html.slice(0,end)
    .replace(/<link rel="stylesheet" href="https:\/\/fonts[^>]+>/,'<style>@font-face{font-family:Almarai;src:url(/alexandria-arabic-wght-normal.woff2);font-weight:100 900}</style>')
    .replace('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js','/vendor/three.module.min.js')
    .replace('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/','/vendor/jsm/')
    .replace('</style>',()=>'</style><style>'+read('city.css')+'</style>');
  return page+'\nimport {installCup} from "/city-war.js";\n;{\n'+read('city.js')+'\n}\n'+html.slice(end);
}
