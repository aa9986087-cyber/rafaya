from dataclasses import dataclass
from pathlib import Path
import json, subprocess as sp, time
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

FPS=60
CUTS=Path('final-cuts')
SHOTS=Path('shots')
SOUNDS=Path('vendor/sound')
DELIVERY=Path('rafaya-approved-rebuild.mp4')

@dataclass(frozen=True)
class Cut:
    shot: str
    offset: int
    frames: int
    art: str = ''
    night: bool = False

PLAN=[
    Cut('runway',0,42),
    Cut('climb',2,118,'climb'),
    Cut('f15',0,289,'f15'),
    Cut('prop',1,186,'prop'),
    Cut('b2',1,276,'b2',True),
    Cut('toma-launch',0,266,'toma-launch'),
    Cut('toma',0,380),
    Cut('kasir-launch',0,325,'kasir-launch',True),
    Cut('kasir',0,342,night=True),
    Cut('aftermath',0,132,night=True),
    Cut('ending',0,420,'ending',True),
]
TOTAL=sum(c.frames for c in PLAN)
DURATION=TOTAL/FPS

def ff(*args,capture=False):
    command=['ffmpeg','-hide_banner','-nostdin','-loglevel','error','-y','-filter_threads','1','-filter_complex_threads','1',*map(str,args)]
    return sp.check_output(command) if capture else sp.run(command,check=True)

def get(path):
    limit=time.monotonic()+1500
    while not path.is_file():
        if time.monotonic()>limit: raise RuntimeError(f'Timed out waiting for {path}')
        time.sleep(1.5)
    return path

def stage(i,cut,start):
    bg_code=cut.shot
    seconds=cut.frames/FPS
    still=bg_code=='ending'
    if still:
        get(SHOTS/'aftermath.json');sample=get(SHOTS/'samples'/'aftermath-0090.jpg')
        source=['-loop',1,'-framerate',FPS,'-i',sample]
        markers=[]
        source_fps=FPS
    else:
        meta=json.loads(get(SHOTS/(bg_code+'.json')).read_text())
        source_fps=meta.get('fps',FPS)
        assert meta['frames']*FPS/source_fps>=cut.offset+cut.frames,cut
        source=['-i',SHOTS/(bg_code+'.mp4')]
        markers=meta['events']

    contrast=1.11 if cut.night else 1.07
    brightness=.011 if cut.night else -.013
    saturation=.83 if cut.night else .78
    if bg_code.endswith('launch'):
        contrast,brightness,saturation=1.13,-.021,.73
    elif bg_code=='runway':
        contrast,saturation=1.075,.84
    if still: brightness=-.01
    impact=next(iter(t-cut.offset/FPS for k,t in markers if k=='impact' and t>=cut.offset/FPS),None)
    prefix='tpad=stop_mode=clone:stop_duration=0.05,framerate=fps=60:scene=8.2,' if source_fps<FPS else ''
    vf=f'{prefix}trim=start_frame={cut.offset},setpts=N/(60*TB),setsar=1,scale=900:1600:flags=spline'
    if bg_code not in ('runway','climb','toma-launch','kasir-launch'):
        slide=f'{7 if i%2==0 else 24}+{2.6 if i%2==0 else -2.9}*min(t,3)'
        bounce='0'
        if impact is not None:
            bounce=f'if(gte(t,{impact}),13*exp(-10*(t-{impact}))*sin(27*(t-{impact})),0)'
        vf+=f",crop=868:1544:x='{slide}':y='25+{bounce}',scale=900:1600:flags=spline"
    elif bg_code=='climb':
        vf+=',crop=892:1586:4:7,scale=900:1600:flags=spline'
    vf+=f',format=yuv420p,eq=contrast={contrast}:brightness={brightness}:saturation={saturation},vignette=angle=PI/10'
    if bg_code=='runway': vf+=',fade=in:st=0:d=0.23'
    if still: vf+=',gblur=sigma=3.2'
    dst=CUTS/f'{i:02d}.mp4'
    if cut.art:
        source+=['-loop',1,'-framerate',FPS,'-i',Path('titles')/(cut.art+'.png')]
        fv=.34 if still else .27
        end_fade=f',fade=out:st={min(seconds-.20,2.35):.4f}:d=0.19:alpha=1' if not still else ''
        overlay=f'format=rgba,fade=in:st={.04 if still else .18}:d={fv}:alpha=1{end_fade}'
        graph=f'[0:v]{vf}[v];[1:v]{overlay}[text];[v][text]overlay=shortest=1,trim=end_frame={cut.frames},setpts=N/(60*TB)[out]'
    else:
        graph=f'[0:v]{vf},trim=end_frame={cut.frames},setpts=N/(60*TB)[out]'
    if not dst.is_file() or dst.stat().st_size<20000:
        temp=dst.with_suffix('.working.mp4')
        ff(*source,'-filter_complex',graph,'-map','[out]','-an','-c:v','libx264','-preset','ultrafast','-crf','15','-threads','1','-bf','0','-pix_fmt','yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',temp)
        temp.replace(dst)
    num=sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=nb_frames','-of','csv=p=0',str(dst)],text=True)
    assert int(num.strip().split(',')[0])==cut.frames,(cut,num)
    events=[(k,start+t-cut.offset/FPS) for k,t in markers if 0<=t-cut.offset/FPS<seconds]
    if bg_code=='runway':events.append(("takeoff",start+.16))
    if bg_code=='climb':events.append(("flyby",start+.21))
    print(f'{bg_code:13s} {start:6.2f}s {cut.frames:3d} frames',events,flush=True)
    return events

def impact_bass(speed,length=1.15):
    n=int(speed*length)
    eje=np.arange(n)/speed
    f=np.minimum(1,eje/.07)*np.minimum(1,(length-eje)/.38)
    return (np.sin(eje*50*2*np.pi)*(1-.55*eje/length)+.38*np.sin(eje*72*2*np.pi))*f*np.exp(-4.6*eje)

def score(cues):
    rate,music=wavfile.read('music.wav')
    length=round(DURATION*rate)
    mix=music[:length].astype('float64')/32768*.80
    mix[:round(.10*rate)]*=np.linspace(0,1,round(.10*rate))[:,None]
    ramp=round(2.75*rate)
    mix[-ramp:]*=np.cos(np.linspace(0,np.pi/2,ramp))[:,None]**1.22
    library={
        'takeoff':('war-roar.mp3',.085,1.8),
        'flyby':('war-roar.mp3',.073,1.3),
        'launch':('war-l-cruise.mp3',.198,1.3),
        'release':('war-thump.mp3',.077,.7),
        'impact':('war-b-thunder.mp3',.221,1.65),
    }
    sounds={}
    last={}
    for i,(kind,t) in enumerate(sorted(cues,key=lambda a:a[1])):
        if kind not in library or t-last.get(kind,-10)<(.23 if kind=='impact' else .31): continue
        last[kind]=t
        filename,gain,until=library[kind]
        if kind not in sounds:
            x=np.frombuffer(ff('-i',SOUNDS/filename,'-t',until,'-ar',rate,'-ac',1,'-f','f32le','-',capture=True),dtype='<f4').astype(float)
            x=x/max(.015,np.max(abs(x)))
            x=sosfilt(butter(2,80 if kind in ('takeoff','flyby') else 42,fs=rate,btype='highpass',output='sos'),x)
            x*=np.minimum(1,np.arange(len(x))/(rate*.025))*np.minimum(1,np.arange(len(x),0,-1)/(rate*.29))
            sounds[kind]=x
        data=sounds[kind]*gain
        if kind=='impact':
            bass=.097*impact_bass(rate)
            data[:len(bass)]+=bass
        begin=round(t*rate)
        data=data[:length-begin]
        pan=(-1)**i*.17 if kind=='impact' else (-1)**i*.14
        mix[begin:begin+len(data),0]+=data*(1-pan)
        mix[begin:begin+len(data),1]+=data*(1+pan)
    wavfile.write('cinema-score.wav',rate,(np.tanh(mix/.94)*.94*32767).astype(np.int16))

def export():
    raw=CUTS/'video.h264'
    with raw.open('wb') as f:
        for i in range(len(PLAN)):
            f.write(ff('-ignore_editlist',1,'-i',CUTS/f'{i:02d}.mp4','-map','0:v','-c:v','copy','-bsf:v','h264_mp4toannexb','-f','h264','-',capture=True))
    prep=['-f','h264','-framerate',FPS,'-i',raw,'-i','cinema-score.wav','-map','0:v','-map','1:a']
    args=['-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-profile:v','high','-level:v','5.1','-crf','19','-maxrate','4000k','-bufsize','4300k','-g','120','-threads','3','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','192k','-movflags','+faststart']
    tmp=DELIVERY.with_suffix('.working.mp4')
    ff(*prep,'-vf','scale=1440:2560:flags=lanczos:out_range=tv,setsar=1,setpts=N/(60*TB)','-r',60,'-fps_mode','cfr',*args,tmp)
    tmp.chmod(0o644)
    tmp.replace(DELIVERY)
    print(DELIVERY,DELIVERY.stat().st_size,'bytes',TOTAL,'frames',flush=True)

if __name__=='__main__':
    CUTS.mkdir(exist_ok=True)
    events=[]
    frames=0
    for i,cut in enumerate(PLAN):
        events.extend(stage(i,cut,frames/FPS))
        frames+=cut.frames
    score(events)
    export()
