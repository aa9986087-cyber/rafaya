  // ---------- the stage: sea, sky, the naval base, the two warships and their targets ----------
  const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), SEA = 0.1;
  const box3 = $("#stage"), R = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  R.setPixelRatio(Math.min(parent === window ? 2 : 1.5, devicePixelRatio)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; box3.append(R.domElement);
  const scene = new THREE.Scene();
  const atmosphere = launchAtmosphere(THREE, scene, true);
  scene.fog = new THREE.Fog("#d0e3ea", 38, 95);
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 300);
  scene.add(new THREE.HemisphereLight("#dff1ff", "#c7a774", 1.25));
  const sun = new THREE.DirectionalLight("#fff2dc", 2.4); sun.position.set(14, 22, 8); sun.castShadow = true; sun.shadow.mapSize.setScalar(innerWidth < 800 ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 }); sun.shadow.bias = -0.0006; scene.add(sun, sun.target); sun.target.position.set(-2, 0, -8);
  // The displacement and its derivatives live on the GPU. Coordinates are in
  // the port's world space, so the shoals stay against the quay as we pan.
  const seaG = new THREE.PlaneGeometry(220, 220, 110, 110).rotateX(-Math.PI/2);
  const ocean = new THREE.MeshPhongMaterial({color:"#ffffff",specular:"#16343b",shininess:89,transparent:true,opacity:.92});
  const bsFoam = {value: V(0,0,0)}, subFoam = {value: V(0,0,0)};
  ocean.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,{filmTime:atmosphere.time, field:atmosphere.field, bsFoam, subFoam});
    shader.vertexShader = 'uniform float filmTime; varying vec3 seaWorld;\n'+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
        float waveX=position.x*.58+position.z*.20+filmTime*1.23;
        float waveZ=position.z*.71-position.x*.29-filmTime*.97;
        float steepX=.032*cos(waveX), steepZ=.026*cos(waveZ);
        vec3 objectNormal=normalize(vec3(-steepX*.58+steepZ*.29,1.,-steepX*.20-steepZ*.71));`)
      .replace('#include <begin_vertex>',`
        vec3 transformed=position+vec3(0.,.032*sin(waveX)+.026*sin(waveZ),0.);
        seaWorld=(modelMatrix*vec4(transformed,1.)).xyz;`);
    shader.fragmentShader = `
      uniform float filmTime; varying vec3 seaWorld; uniform sampler2D field;
      uniform vec3 bsFoam, subFoam;
      float hull(vec3 p) {
        vec2 d=seaWorld.xz-p.xz;
        return (1.-smoothstep(.46,1.0,length(d*vec2(1.,.25))))*smoothstep(-.4,.0,p.y);
      }
    `+shader.fragmentShader
      .replace('#include <color_fragment>',`
        vec2 q=seaWorld.xz;
        vec3 f1=texture2D(field,q*vec2(.089,.19)+vec2(.017,.043)*filmTime).rgb;
        vec3 f2=texture2D(field,q.yx*vec2(.25,.11)-vec2(.046,.021)*filmTime).rgb;
        float shoal=1.-smoothstep(-4.,31.,-q.y+6.*(f1.r-.5));
        float grain=f1.g+f2.g-1.;
        float shelter=max(hull(bsFoam),hull(subFoam));
        float foam=(1.-smoothstep(.04,.58,abs(q.y+.05)))*.86+shelter*.4;
        diffuseColor.rgb=mix(vec3(.003,.076,.14),vec3(.059,.548,.55),shoal)*(.95+.21*grain-.32*shelter);
        diffuseColor.rgb+=vec3(.47,.56,.62)*smoothstep(.5,.84,foam+grain*.52);
      `)
      .replace('#include <normal_fragment_maps>',`
        vec2 slope=f1.gb+f2.bg-1.;
        normal=normalize(normal+mat3(viewMatrix)*vec3(slope.x*.29,0.,slope.y*.42));
      `)
      .replace('#include <opaque_fragment>',`
        vec3 eye=normalize(vViewPosition);
        float glaze=pow(1.-clamp(dot(normal,eye),0.,1.),3.);
        vec3 ray=reflect(-eye,normal);
        vec3 toSun=mat3(viewMatrix)*normalize(vec3(14.,22.,8.));
        float light=max(0.,dot(ray,toSun));
        outgoingLight=mix(outgoingLight,vec3(.35,.62,.74),.52*glaze);
        outgoingLight+=vec3(1.,.93,.77)*(pow(light,98.)*.48+pow(light,460.)*2.15);
        #include <opaque_fragment>
      `);
  };
  const sea = new THREE.Mesh(seaG,ocean);
  sea.position.set(0, SEA, -60); sea.receiveShadow = true; scene.add(sea);
  const sand = new THREE.Mesh(new THREE.BoxGeometry(220, 1, 60), new THREE.MeshStandardMaterial({ color: "#dcc394", roughness: 1 })); sand.position.set(0, -0.2, 30.1); sand.receiveShadow = true; scene.add(sand);
  for (let i = 0; i < 14; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: i % 2 ? "#d7b985" : "#e2c99a", roughness: 1 })); d.scale.set(3 + (i * 7 % 5), 0.6 + (i % 3) * 0.3, 2 + (i % 4)); d.position.set(-40 + i * 6.5, 0.28, 9 + (i * 5 % 9)); d.receiveShadow = true; scene.add(d); }
  const base = makeNavalBase(); base.position.set(0, 0, 0); scene.add(base);
  const heading = (dx, dz) => Math.atan2(dz, -dx);
  const bs = makeBattleship(); bs.position.set(1.7, 0.02, -6.2); bs.rotation.y = heading(0, -1); scene.add(bs);
  const sub = makeSubmarine(); sub.position.set(-0.75, 0.06, -5.6); sub.rotation.y = heading(0, -1); scene.add(sub);
