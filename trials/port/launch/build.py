s=open('shell2.html').read()
for k,f in [('MODELS','models.js'),('CRUISE','cruise.js'),('STAGE','stage_head.js'),('DHOW','dhow.js'),('FXS','fx_sound.js'),('ENEMY','enemy.js'),('FLOW','flow.js')]:
  s=s.replace('/*%s*/'%k,open(f).read())
open('launch.html','w').write(s)
