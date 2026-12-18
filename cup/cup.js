// Trophy geometry and reflection rig are local. Only the podium opens WebGL.
import * as T from 'three';

export function present(stage){
  const canvas=document.createElement('canvas');
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setSize(460,500,false);
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(31,460/500,.1,25);
  camera.position.set(0,2.75,7.6); camera.lookAt(0,1.9,0);
  const cup=new T.Group();
  scene.add(cup);
  const sky=document.createElement('canvas');
  sky.width=512; sky.height=256;
  const c=sky.getContext('2d');
  const fade=c.createLinearGradient(0,0,0,256);
  for(const [y,color] of [[0,'#f5f6ff'],[.25,'#abb2c5'],[.4,'#323647'],[.58,'#101422'],[.65,'#9f8b76'],[.9,'#2a2731'],[1,'#eee3ba']])fade.addColorStop(y,color);
  c.fillStyle=fade;c.fillRect(0,0,512,256);
  for(const [x,y,w,h] of [[16,10,8,203],[50,60,51,105],[122,12,5,154],[180,0,48,142],[258,20,8,203],[373,0,32,205],[440,67,62,75]]){
    c.fillStyle='#fffbe8';c.fillRect(x,y,w,h);
  }
  const studio=new T.CanvasTexture(sky);
  studio.mapping=T.EquirectangularReflectionMapping;
  studio.colorSpace=T.SRGBColorSpace;
  scene.environment=studio;
  const gold=new T.MeshStandardMaterial({metalness:.96,roughness:.17,color:0xffbd55,envMapIntensity:2.7});
  const base=new T.MeshStandardMaterial({color:0x101327,metalness:.55,roughness:.28});
  function mesh(g,mat=gold){
    const m=new T.Mesh(g,mat);cup.add(m);return m;
  }
  function lathe(list,mat=gold,fluted=false){
    const g=new T.LatheGeometry(list.map(p=>new T.Vector2(...p)),fluted?160:64);
    if(fluted){
      const p=g.attributes.position;
      for(let i=0;i<p.count;i++){
        const y=p.getY(i), a=Math.atan2(p.getX(i),p.getZ(i));
        if(y<1.36||y>=3.51)continue;
        const r=1+Math.sin(20*a+.9*y)*.035;
        p.setXYZ(i,p.getX(i)*r,y,p.getZ(i)*r);
      }
      g.computeVertexNormals();
    }
    mesh(g,mat);
  }
  lathe([[0,0],[.92,0],[.96,.06],[.96,.12],[.88,.17],[.88,.2],[0,.2]]);
  lathe([[.89,.14],[.78,.55],[0,.55]],base);
  lathe([[.8,.51],[.84,.54],[.84,.59],[.75,.65],[.55,.69],[.5,.74],[.5,.79],[.38,.85],[.28,1],[.23,1.13],[.29,1.2],[.34,1.23],[.34,1.29],[.28,1.34],[.28,1.45]]);
  lathe([[.21,1.28],[.23,1.43],[.32,1.66],[.56,1.97],[.77,2.26],[.94,2.64],[1.02,3.11],[1.06,3.56],[.99,3.55],[.94,3.2],[.76,2.52],[.56,2.15],[0,1.9]],gold,true);
  lathe([[1,3.43],[1.1,3.46],[1.11,3.51],[1.09,3.54],[1.09,3.63],[1.13,3.65],[1.13,3.71],[1.02,3.72],[.98,3.64],[.98,3.53]]);
  for(const sign of [-1,1]){
    for(let n=0;n<4;n++){
      const path=[[.46,2.04],[1.09,2.34],[1.53-n*.093,2.95],[1.58-n*.108,3.43],[1.39-n*.09,3.77],[1.11,3.79],[1,3.61]];
      const curve=new T.CatmullRomCurve3(path.map(([x,y])=>new T.Vector3(x*sign,y-n*.045,n*.039)));
      mesh(new T.TubeGeometry(curve,46,n===0?.092:.05,8));
    }
  }
  const texture=new T.TextureLoader().load('./crests.webp',()=>render());
  texture.colorSpace=T.SRGBColorSpace;
  texture.repeat.set(.24,.24);texture.offset.set(.01,.75);
  const shield=mesh(new T.PlaneGeometry(.99,1.04),new T.MeshBasicMaterial({map:texture,transparent:true,alphaTest:.15}));
  shield.position.set(0,2.85,1.038);shield.rotation.x=.19;
  const key=new T.DirectionalLight('#ffebc4',3.7);
  key.position.set(3,5,4);scene.add(key);
  const rim=new T.DirectionalLight('#fff3da',4.8);
  rim.position.set(-3,2,-2);scene.add(rim);
  scene.add(new T.HemisphereLight(0xffead6,0x282643,1.1));
  let shown=true,closed=false,frame,start=performance.now(),last=0,angle=0,drag=null;
  function render(){
    if(closed||!shown||document.hidden)return;
    cup.rotation.y=angle;
    renderer.render(scene,camera);
  }
  const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
  function animate(t){
    if(closed||!shown||document.hidden)return;
    const dt=Math.min(1,(t-start)/3800);
    if(dt===1||t-last>=50){
      last=t;angle=-Math.PI*2*(1-dt)**3;render();
    }
    if(dt<1)frame=requestAnimationFrame(animate);
  }
  function refresh(){
    cancelAnimationFrame(frame);
    if(!reduce&&drag===null&&performance.now()-start<3800)frame=requestAnimationFrame(animate);
    else render();
  }
  const visible=new IntersectionObserver(([item])=>{shown=item.isIntersecting;refresh()});
  stage.append(canvas);
  canvas.setAttribute('aria-label','حرّك الكأس بإصبعك لتدويره');
  stage.classList.add('ready');
  visible.observe(stage);
  document.addEventListener('visibilitychange',refresh);
  canvas.onpointerdown=e=>{drag=e.clientX;start=-10000;cancelAnimationFrame(frame);canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(drag!==null){angle+=(e.clientX-drag)*.015;drag=e.clientX;render()}};
  canvas.onlostpointercapture=()=>{drag=null};
  render();refresh();
  return ()=>{
    closed=true;visible.disconnect();cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',refresh);
    cup.children.forEach(m=>m.geometry.dispose());
    for(const x of [texture,shield.material,gold,base,studio,renderer])x.dispose();
    renderer.forceContextLoss();
  };
}
