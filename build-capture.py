from pathlib import Path
import re
engine=Path(__file__).resolve().parent/'engine'
seed='let seedFilm=702173; Math.random=()=>((seedFilm=(1664525*seedFilm+1013904223)>>>0)/4294967296);'
hide='<script type="importmap">{"imports":{"three":"./three.js","three/addons/":"./vendor/jsm/"}}</script><style>.top,.tag,.bar,.hint,#close,#dock,#hud,#banner,#ctl,#flash,#choice,#skip,#credits,#veil{visibility:hidden!important} #stage{inset:0!important}</style>'
s=(engine/'airbase.html').read_text().replace('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js','./three.js').replace('</head>',hide+'</head>')
s=s.replace('const $ = (id)',seed+'\nconst $ = (id)',1)
s=s.replace('antialias: true','antialias: false, preserveDrawingBuffer: true',1).replace('renderer.shadowMap.enabled = true;','renderer.shadowMap.enabled = false;',1)
s=s.replace('function frame(now) {\n  requestAnimationFrame(frame);\n  const raw = Math.min(0.05, (now - last) / 1000); last = now;', 'function filmFrame(raw, draw) {')
s=s.replace('  renderer.render(scene, camera);\n}\nrequestAnimationFrame(frame);','''  if(draw){
    const view=globalThis.__filmView?.(clock);
    if(view){
      const [eye,look,fov]=view;camera.position.copy(eye);camera.lookAt(look);
      camera.fov=fov;camera.updateProjectionMatrix();
    }
    renderer.render(scene,camera);
  }
}''')
s=s.replace('  if (run) stepRun(dt);','  if (run) stepRun(dt); globalThis.__filmClearance?.();')
s=s.replace('function explode(p, k = 1, opt = {}) {','function explode(p, k = 1, opt = {}) { if(k>.65) globalThis.__filmEvent?.("impact",p);')
s=s.replace('function missileBlast(p, k = 1, R = 2) {','function missileBlast(p, k = 1, R = 2) { globalThis.__filmEvent?.("impact",p);')
s=s.replace('function fireMissiles() {','function fireMissiles() { globalThis.__filmEvent?.("launch");')
s=s.replace('function dropBombs(k) {','function dropBombs(k) { globalThis.__filmEvent?.("release");')
s=s.replace('if (fx < 3.4 && Math.abs(fz) < 6)', 'if (globalThis.__filmTakeoff && Math.abs(fx) < 1.54 && Math.abs(fz) < 1.55)')
s=s.replace('new THREE.MeshStandardMaterial({ ...o, roughness: d.rough ?? 0.9, metalness: Math.min(d.metal || 0, 0.3) })','new THREE.MeshLambertMaterial(o)')
s=s.replace('mesh.frustumCulled = false; mesh.receiveShadow', 'mesh.computeBoundingSphere(); mesh.frustumCulled = true; mesh.receiveShadow')
s=s.replace('const dur = kasir ? 5.2 : 6.4;', 'const dur = kasir ? 5.2 : 6.4; navy=o;')
# Render the same game models and effects with a new, offline movie camera.
inc=Path('director.inc').read_text().replace('if(o.outpost)T.set(0,0,0);','globalThis.__filmTakeoff=!!o.outpost; if(o.outpost)T.set(0,0,0);')
s=s.replace('  const fin0 = finish;',inc+'\n  globalThis.__filmView=filmView;globalThis.__filmEvent=filmEvent;\n  const fin0 = finish;')
s=re.sub(r'const SND = \{mBoom:.*?\};','const SND = {};',s,count=1,flags=re.S)
assert 'function filmFrame' in s and 'requestAnimationFrame(frame)' not in s
assert 'navy=o' in s and 'globalThis.__filmView=filmView' in s
Path('air.html').write_text(s)

# Keep the release version of the naval animation and models; reframe from deck level during ignition, then follow the climb.
s=(engine/'sea-base.html').read_text()
s=s.replace("m.scale.setScalar(.78); ", "").replace("m.scale.setScalar(.75); ","")
s=s.replace("view.dist=filmMode==='bs'? Math.max(7.1,5.5+spread*1.1) : Math.max(6.8,6+spread*1.17);",
"""const follow=Math.min(1,spread/4);
        view.dist=filmMode==='bs'?Math.max(5.1,4.9+spread*.82):Math.max(5.7,4.6+spread*.87);
        aim.y+=.18*follow;""")
s=s.replace("} else {view.dist=filmMode==='bs'?8.9:7.3;aim.y+=.17;}","} else {view.dist=filmMode==='bs'?6.7:6.3;aim.y+=.16;}")
s=s.replace("view.pitch=filmMode==='bs'?.15:.098;","view.pitch=filmMode==='bs'?.16:.12;")
s=s.replace("view.yaw=filmMode==='bs'?.94:-1.88;","view.yaw=filmMode==='bs'?1.07+.04*TT:-2.16-.05*TT;")
s=s.replace('m.color.set(o.color || K.color); s.renderOrder','m.color.set(o.color || K.color); s.renderOrder')
s=s.replace('size: (o.size ?? 0.4) * (filmMode ? (K.add ? .52 : .76) : 1), alpha: (o.alpha ?? K.alpha) * (filmMode ? .78 : 1), grow: (o.grow ?? K.grow) * (filmMode ? .72 : 1)', 'size: o.size ?? 0.4, alpha: o.alpha ?? K.alpha, grow: o.grow ?? K.grow')
Path('sea.html').write_text(s)
