  const filmMarks=[];
  let filmName="",navy=null,townShot=null,directorTime=0,primary=null,impactClock=-1,impactSpot=null,aftermath=false;
  const q = (a,b,s)=>a+(b-a)*s;
  const norm = (v)=>v.lengthSq()>1e-6?v.normalize():V(1,0,0);
  for(const k of Object.keys(sfx))sfx[k]=()=>null;
  function filmEvent(k,where){
    const last=filmMarks.findLast(e=>e[0]===k);
    if(last&&clock-last[1]<.12)return;
    filmMarks.push([k,clock]);
    if(k==="impact"&&impactClock<0){impactClock=clock;impactSpot=where?.clone();}
  }
  function palette(night,port=false){
    const he=scene.children.find(o=>o.isHemisphereLight);
    const theme=night?["#13283f","#4c6377","#8c7c69"]:["#537283","#a6aeb1","#dfb38a"];
    [sky.material.uniforms.top,sky.material.uniforms.mid,sky.material.uniforms.bot].forEach((u,i)=>u.value.set(theme[i]));
    he.color.set(night?"#9cb8df":"#d8e5ed");he.groundColor.set(night?"#2f3035":"#a18467");he.intensity=night?.78:1.02;
    sun.color.set(night?"#adc7f0":"#ffcfa1");sun.intensity=night?1.03:2.55;
    SUN.set(night?-.47:-.64,night?.47:.46,-.61).normalize();
    scene.fog.color.set(night?"#3b4c5e":"#b7aa9e");scene.fog.near=5;scene.fog.far=night?29:32;
    renderer.toneMappingExposure=night?1.04:1.00;
    ground.material.color.set(night?"#91897e":"#ddd0bd");
    if(!port){
      const rim=new THREE.DirectionalLight(night?"#adbdd6":"#fff3df",night?.65:.42);
      rim.position.set(5.5,6.0,-7.1);scene.add(rim);
    }
  }
  function groundLens(target,time,variant){
    const t0=impactClock<0?0:Math.max(0,time-impactClock);
    const options=aftermath?[-1.45,1.42,1.98,50]:townShot.ground||[.92,1.49,1.96,46];
    const [dx,y,z,f]=options;
    const shot={dx,y,z,f};
    // The same location stays in view as the fireball clears and the original wrecks become visible.
    const u=Math.min(1,t0/3.2);
    let eye=target.clone().add(V(shot.dx+u*.36,shot.y+u*.16,shot.z-u*.16));
    const focus=target.clone().add(V(.02,filmName==='kasir'?.66:.52,0));
    if(t0>0&&t0<.47){
      const shake=Math.exp(-t0*8)*.032;
      eye.add(V(Math.sin(t0*39)*shake,Math.sin(t0*59+.5)*shake,0));
    }
    return [eye,focus,shot.f];
  }
  function filmView(time){
    if(!townShot)return null;
    const point=(realSpots[0]||T).clone();
    if(filmName==="runway"||filmName==="climb"){
      const root=run?.P.root;if(!root)return null;
      const a=root.position.clone(),axis=norm(root.getWorldDirection(V()).setY(0)),r=V(-axis.z,0,axis.x);
      if(filmName==="runway"){
        const lift=Math.max(0,a.y-.13);
        return [V(1.19,.54,-.12),a.clone().addScaledVector(axis,.105).add(V(0,.075,0)),56];
      }
      const din=clamp(directorTime/2.4,0,1);
      return [a.clone().addScaledVector(axis,-.86).addScaledVector(r,q(1.34,1.49,din)).add(V(0,.42,0)),a.clone().addScaledVector(axis,.09).add(V(0,-.12,0)),49];
    }
    if(navy){
      const {p,vel,alive}=navy;
      if(alive&&vel.lengthSq()>.001&&!(navy.dive&&p.distanceTo(point)<(filmName==="kasir"?4.1:2.35))){
        const f=norm(vel.clone()),r=norm(V(-f.z,0,f.x));
        const rail=filmName==="kasir"?1.62:1.19;
        const eye=p.clone().addScaledVector(f,-rail).addScaledVector(r,.64).add(V(0,.45,0));
        return [eye,p.clone().addScaledVector(f,.095).add(V(0,-.17,0)),45];
      }
      return groundLens(point,time,"navy");
    }
    if(run){
      const a=run.P.root.position.clone(),f=norm(run.P.root.getWorldDirection(V())),h=norm(f.clone().setY(0)),r=V(-h.z,0,h.x);
      primary??=ordnance.find(o=>o.alive);
      if(primary&&directorTime>.7&&primary.t>.22&&primary.alive){
        const o=primary, d=norm(o.vel.clone()),side=norm(V(-d.z,0,d.x));
        if(!o.to||o.to.distanceTo(o.p)>1.05){
          const under=filmName==="f15"?.23:.44;
          return [o.p.clone().addScaledVector(d,-.93).addScaledVector(side,.56).add(V(0,under,0)),o.p.clone().addScaledVector(d,.10),46];
        }
      }
      if(primary&&(!primary.alive||!primary.to||primary.to.distanceTo(primary.p)<=1.05)){
        return groundLens(primary.to||impactSpot||point,time,"air");
      }
      const camSide=filmName==="f15"?1.26:filmName==="b2"?-1.55:-1.27;
      const travel=clamp(directorTime/2,0,1);
      return [a.clone().addScaledVector(h,-q(.87,.35,travel)).addScaledVector(r,camSide).add(V(0,q(.25,.47,travel),0)),a.clone().addScaledVector(f,.025).add(V(0,-.10,0)),45];
    }
    return groundLens(point,time,"navy");
  }
  const settings={
    runway:{plot:714,c:[93,89],p:[[93,89]],r:16,outpost:true,k:"f15"},
    climb:{plot:714,c:[93,89],p:[[93,89]],r:19,outpost:true,k:"f15"},
    f15:{plot:714,c:[54,62],p:[[54,62],[53,62],[52,62]],r:24,k:"f15",ground:[1.14,1.81,2.12,45]},
    prop:{plot:714,c:[35,74],p:[[35,74],[36,74]],r:21,k:"prop",ground:[-1.3,1.56,.98,46]},
    b2:{plot:714,c:[73,86],p:[[73,86],[74,86]],r:21,k:"b2",night:true,ground:[-1.38,1.62,1.79,47]},
    toma:{plot:714,c:[53,62],p:[[53,62]],r:17,ground:[1.75,1.60,1.83,47]},
    kasir:{plot:714,c:[65,78],p:[[65,78]],r:17,night:true,ground:[-2.2,2.18,3.12,48]},
  };
  globalThis.__filmClearance=()=>{
   if(!townShot?.outpost||!run||run.segs[run.i]?.phase!=="air")return;
   const jet=run.P.root,x=jet.position.x;
   jet.position.y+= Math.min(.63,Math.max(0,x-1.83)*.23);
  };
  globalThis.__film={
    async start(which){
      aftermath=which==="aftermath";filmName=aftermath?"kasir":which;townShot=settings[filmName];const o=townShot;
      palette(o.night,Boolean(o.outpost));if(aftermath){renderer.toneMappingExposure=1.23;sun.intensity=1.39;}
      const packet=await (await import("./layout.js")).packet(o);
      if(o.outpost)T.set(0,0,0);
      else {base.visible=false;for(const P of Object.values(planes))P.root.visible=false;}
      buildSnap(packet);if(o.outpost)town.rotation.y=Math.PI;for(const item of town.children)if(item.userData.spot)item.visible=false;
      if(o.k){
        const k=o.k;manualOn=false;launch(k);if(!o.outpost)scene.add(run.P.root);run.P.root.visible=true;
        const phase=which==="runway"?"roll":"air";
        run.i=run.segs.findIndex(x=>x.phase===phase);enterSeg();
        const seg=run.segs[run.i];
        if(which==="runway")run.s=seg.len*.63;
        else if(which==="climb")run.s=.29;
        else {
          const n=k==="f15"?3:k==="prop"?3:4;
          const fireAt=seg.events[n].f;
          run.s=Math.max(0,seg.len*fireAt-(k==="f15"?3.35:k==="prop"?2.14:2.45));
          seg.events.forEach((e,i)=>{if(e.f<run.s/seg.len&&i>=2)e.done=true;});
          gear(k,true);
          if(k==="f15")lockOn();
          if(k==="b2")bay(true);
        }
        run.P.root.position.copy(seg.curve.getPointAt(run.s/seg.len)).add(V(0,seg.ground?run.P.h:0,0));
      }else navyStrike(filmName,"");
    },
    async step(d,n,draw){
     for(let i=0;i<n;i++){directorTime+=d;filmFrame(d,draw&&i===n-1);await Promise.resolve();await Promise.resolve();}
     return draw?renderer.domElement.toDataURL("image/jpeg",.93).split(",")[1]:null;
    },
    events:()=>filmMarks,
    info:()=>({clock,run:run?.k,segment:run?.segs[run.i]?.phase,p:run?.P?.root?.position.toArray(),ord:ordnance.map(o=>[o.kind,o.alive,Math.round(o.t*100)/100]),navy:navy?.p?.toArray(),impactClock,draws:renderer.info.render.calls}),
  };
