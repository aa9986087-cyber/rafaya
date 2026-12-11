from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
import json,base64,sys,time,subprocess as sp,os

FPS=30
SIM=60
shots={
'runway':('air','runway',.03,1.22,1.0,None),
'climb':('air','climb',.04,2.04,1.0,None),
'f15':('air','f15',.05,4.91,1.03,None),
'prop':('air','prop',.04,3.25,1.0,None),
'b2':('air','b2',.08,4.82,1.0,None),
'toma-launch':('sea','bs',.0,4.64,.94,.34),
'toma':('air','toma',2.77,6.42,.94,None),
'kasir-launch':('sea','sub',.32,5.78,.94,.11),
'kasir':('air','kasir',1.53,6.51,.95,None),
'aftermath':('air','aftermath',23.15,2.32,.98,None),
}
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
Thread(target=server.serve_forever,daemon=True).start()

quick='--sample' in sys.argv
which=[x for x in sys.argv[1:] if x!='--sample'] or list(shots)
root=Path('shots')
def get(page,d,n,draw):
 value=page.evaluate('(a)=>__film.step(...a)',[d,n,draw])
 return base64.b64decode(value) if value else b''
def fire(page,kind):return page.evaluate('a=>__film.fire(a)',kind)

with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-timer-throttling'])
 for name in which:
  stage,action,pre,dur,speed,ignite=shots[name]
  w=int(os.getenv('WIDTH','448' if quick else '756'));h=w*16//9
  if not quick and (root/(name+'.json')).exists():continue
  page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1)
  page.on('pageerror',lambda e:print('PAGE',name,e,flush=True))
  page.on('console',lambda e:print('CONSOLE',name,e.text[:300],flush=True)if e.type=='error' else None)
  page.route('**/favicon.ico',lambda r:r.fulfill(status=204,body=''))
  page.goto(f'http://127.0.0.1:{server.server_port}/{stage}.html')
  page.wait_for_function('globalThis.__film',timeout=15000)
  page.evaluate('x=>__film.start(x)',action)
  dt=speed/SIM
  warm=round(pre/dt)
  if warm:get(page,dt,warm,False)
  begin=time.monotonic()
  n=round(dur*FPS)
  ignite_i=round(ignite*FPS) if ignite is not None else -1
  if quick:
   points=list(range(0,n,45))
   for i,j in enumerate(points):
    skip=j-points[i-1]-1 if i else j
    if ignite is not None and (j-skip)<=ignite_i<=j:
     before=ignite_i-(j-skip)
     if before>0:get(page,dt,before,False)
     fire(page,action);skip-=before
    if skip:get(page,dt,skip,False)
    (root/'samples'/f'{name}-{j:04d}.jpg').write_bytes(get(page,dt,1,True))
    print(name,round(j/FPS,2),json.dumps(page.evaluate('__film.info()')),flush=True)
   print(name,'events',page.evaluate('__film.events()'),flush=True)
  else:
   target=root/f'{name}.cinema.tmp.mp4'
   p=sp.Popen(['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',str(FPS),'-c:v','mjpeg','-i','-','-an','-vf','scale=in_range=pc:out_range=tv,format=yuv420p','-filter_threads','1','-c:v','libx264','-preset','ultrafast','-crf','16','-threads','1','-bf','0','-color_range','tv',str(target)],stdin=sp.PIPE)
   for j in range(n):
    if j==ignite_i:fire(page,action)
    b=get(page,dt,2,True)
    p.stdin.write(b)
    if j%30==0:
     (root/'samples'/f'{name}-{j*2:04d}.jpg').write_bytes(b)
     print(name,j,round(time.monotonic()-begin,1),json.dumps(page.evaluate('__film.info()')),flush=True)
   p.stdin.close()
   if p.wait():raise RuntimeError(f'encoding {name} failed')
   target.replace(root/(name+'.mp4'))
   events=page.evaluate('__film.events()')
   (root/(name+'.json')).write_text(json.dumps({'frames':n,'fps':FPS,'resolution':[w,h],'events':[(kind,(when-warm*dt)/speed) for kind,when in events]}))
   print(name,n,'frames complete',round(time.monotonic()-begin,1),'s',events,flush=True)
  page.close()
 browser.close()
