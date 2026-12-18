// Run only on a private development computer. All users with access to the
// preview are trusted reviewers. /watch issues a separate, spectator-only session.
import http from 'node:http';
import {practiceMenu} from './game.mjs';
import {randomBytes} from 'node:crypto';
import {existsSync, readFileSync, mkdirSync, renameSync, writeFileSync, createReadStream} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join, extname} from 'node:path';
import {gzipSync} from 'node:zlib';
import {createCore} from './core.mjs';

const here=dirname(fileURLToPath(import.meta.url)), root=join(here,'../..');
const types={'.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.txt':'text/plain'};
const key=()=>randomBytes(24).toString('base64url');
const privateRoutes=['/','/index.html'];
export function trial({dir=join(here,'.data'),initial={},ownerKey=process.env.JOUF_HOST_KEY}={}){
  const file=join(dir,'trial.json');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const core=createCore({initial,
    load:()=>existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null,
    persist:json=>{
      writeFileSync(file+'.tmp',json,{mode:0o600,flush:true});
      renameSync(file+'.tmp',file);
    }});
  const timer=setInterval(core.sweep,1000).unref();
  const html=()=>readFileSync(join(here,'public/index.html'),'utf8');
  const server=http.createServer(async(req,res)=>{
    let url;
    try{url=new URL(req.url,'http://trial')}catch{return res.writeHead(400).end()}
    const path=url.pathname;
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cache-Control','private, no-store');
    const send=(obj,status=200)=>{
      const data=JSON.stringify(obj);
      res.statusCode=status;
      res.setHeader('Content-Type','application/json; charset=utf-8');
      if(data.length>1600&&/\bgzip\b/.test(req.headers['accept-encoding']||'')){
        res.setHeader('Content-Encoding','gzip'); res.end(gzipSync(data,{level:2}));
      }else res.end(data);
    };
    try{
      if(req.method==='GET'&&path==='/game'){
        res.setHeader('Content-Type','text/html; charset=utf-8');
        res.setHeader('Content-Security-Policy',"default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:");
        // the game asks the cup whether the player's alliance is complete («أنشئ تحالفك»): its own session, as the centre's
        const viewer=/(?:^|; *)joufviewer=([a-zA-Z0-9_-]{32})(?:;|$)/.exec(req.headers.cookie||'')?.[1]||key();
        res.setHeader('Set-Cookie', 'joufviewer='+viewer+'; SameSite=Lax; HttpOnly; Path=/; Max-Age=2592000');
        return res.end(practiceMenu().replace("'__CUP_TOKEN__'",JSON.stringify(core.open(!ownerKey||url.searchParams.get('key')===ownerKey,viewer))));
      }
      if(req.method==='GET'&&(privateRoutes.includes(path)||path==='/watch')){
        const admin=path!=='/watch'&&(!ownerKey||url.searchParams.get('key')===ownerKey);
        const viewer=/(?:^|; *)joufviewer=([a-zA-Z0-9_-]{32})(?:;|$)/.exec(req.headers.cookie||'')?.[1]||key();
        res.setHeader('Set-Cookie', 'joufviewer='+viewer+'; SameSite=Lax; HttpOnly; Path=/; Max-Age=2592000');
        const token=core.open(admin,viewer);
        res.setHeader('content-type','text/html; charset=utf-8');
        return res.end(html().replace('__SESSION__',token));
      }
      if(req.method==='GET'&&!path.startsWith('/api/')){
        const type=types[extname(path)];
        if(!type||!/^\/[a-zA-Z0-9._/-]+$/.test(path)||path.includes('..'))return send({},404);
        const allowed=/^\/(js\/[\w-]+\.js|vendor\/(three\.module\.min\.js|jsm\/[\w/.-]+\.js))$/.test(path);
        const src=join(allowed?root:join(here,'public'),path);
        if(!existsSync(src))return send({},404);
        res.setHeader('content-type',type);
        res.setHeader('Cache-Control',/woff2|webp/.test(type)?'private, max-age=86400':'private, no-cache');
        return createReadStream(src).on('error',()=>res.destroy()).pipe(res);
      }
      let text='';
      if(req.method==='POST'&&req.headers['content-type']==='application/json'){
        req.setEncoding('utf8');
        for await(const part of req){text+=part;if(text.length>=24000)return send({error:'طلب كبير'},400)}
      }
      const [status,reply]=core.handle({method:req.method,path,query:url.searchParams,
        token:req.headers['x-jouf-session'],type:req.headers['content-type'],text});
      send(reply,status);
    }catch(e){
      console.error(e);
      send({error:'تعذّر إتمام العملية'},500);
    }
  });
  server.once('close',()=>clearInterval(timer));
  return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(!existsSync(join(root,'dist/rafaya-trial.html'))){
    process.argv.push('--preview');
    await import('../../scripts/bundle.mjs');
  }
  trial().listen(3000,'0.0.0.0',()=>console.log('Jouf development trial listening on 3000'));
}
