// Shared by both launch films. One small seamless octave field drives the sky,
// wave detail and the hand-shaped smoke sprites. No asset fetch or post-pass.
function launchAtmosphere(THREE, scene, naval) {
  const n = 128, pixels = new Uint8Array(n*n*4), octaves = [];
  let seed = 1749;
  for (let s = 4; s <= n; s *= 2) {
    const table = Float32Array.from({ length:s*s }, () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296));
    octaves.push((x, y) => {
      x *= s; y *= s;
      const i = Math.floor(x), j = Math.floor(y), at = (i,j) => table[(i & (s-1)) + (j & (s-1))*s];
      const u = x-i, v = y-j, a = u*u*(3-2*u), b = v*v*(3-2*v);
      return (at(i,j)*(1-a) + at(i+1,j)*a)*(1-b) + (at(i,j+1)*(1-a) + at(i+1,j+1)*a)*b;
    });
  }
  const clamp = x => Math.max(0,Math.min(1,x));
  const vapour = new Uint8Array(pixels.length);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = (x+y*n)*4, u = (x+.5)/n, v = (y+.5)/n;
    let f = 0, fine = 0;
    for (let i=0; i<octaves.length; i++) {
      const a = octaves[i](u,v);
      f += a * [.4,.27,.16,.095,.05,.025][i];
      if (i>=2) fine += a * [.4,.3,.2,.1][i-2];
    }
    pixels[k] = f*255; pixels[k+1]=fine*255; pixels[k+2] = octaves[3](v,u)*255; pixels[k+3]=255;
    const r = 2*Math.hypot(u-.5,v-.5), t = clamp((1-r)*2.4+(f-.5)*1.7);
    const density = t*t*(3-2*t) * clamp((1-r)*8) * (.55+.45*f);
    vapour[k] = vapour[k+1] = vapour[k+2] = 255*clamp(.69 + .35*v + (f-.5)*.67);
    vapour[k+3] = density*255;
  }
  function makeTex(data, repeat) {
    const tex = new THREE.DataTexture(data,n,n);
    if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true; return tex;
  }
  const field = { value:makeTex(pixels,true) }, plume = { value:makeTex(vapour,false) }, time = { value:0 };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1,32,18),new THREE.ShaderMaterial({
    depthWrite:false,side:THREE.BackSide, uniforms:{
      field,time,
      sunDir:{value:(naval ? new THREE.Vector3(14,22,8) : new THREE.Vector3(-.5,.78,-.38)).normalize()},
      haze:{value:new THREE.Color(naval ? "#d0e3ea" : "#efdbbd")}
    },
    vertexShader:`
      varying vec3 dir;
      void main() {
        dir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
    fragmentShader:`
      varying vec3 dir;
      uniform vec3 sunDir,haze;
      uniform float time;
      uniform sampler2D field;
      void main(){
        vec3 v=normalize(dir);
        float h=max(0.,v.y), sun=max(dot(v,sunDir),0.);
        vec3 c=mix(haze,vec3(.206,.504,.80),smoothstep(.015,.29,h));
        c=mix(c,vec3(.024,.121,.331),smoothstep(.2,.91,h));
        vec2 q=v.xz/(.13+h)*vec2(.43,.57)+vec2(time*.002,0.);
        float f=texture2D(field,q*.41).r*.73+texture2D(field,q*.94+vec2(.4,.7)).r*.27;
        float cloud=smoothstep(.46,.66,f)*smoothstep(.018,.24,h);
        vec3 cloudCol=mix(vec3(.53,.63,.69),vec3(1.24,1.18,1.07),smoothstep(.46,.60,f+.11*v.y));
        c=mix(c,cloudCol,cloud*.84);
        c+=vec3(1.,.81,.52)*(.10*pow(sun,6.)+.6*pow(sun,125.)+2.8*pow(sun,900.)+6.*smoothstep(.99969,.99979,sun));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.frustumCulled=false; sky.renderOrder=50; scene.add(sky);
  return {field,plume,time};
}
