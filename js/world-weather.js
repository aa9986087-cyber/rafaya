import * as THREE from "three";
import { NIGHT_LIGHT_SHADER } from "./world-lighting.js";

export function wetSurface(material, weather, strength) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceWet = weather.wet;
    shader.uniforms.wetStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
      uniform float surfaceWet, wetStrength;`).replace("#include <color_fragment>", `#include <color_fragment>
      diffuseColor.rgb *= 1.0 - wetStrength * surfaceWet;`).replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.36, surfaceWet * wetStrength);`);
  };
  return material;
}

/**
 * The water's waves as phases kept within one turn (0..2π), worked out on the phone's processor each frame
 * (waterPhases): the graphics card never sees the game's clock itself. A clock of hours made the phone's
 * graphics card lose the waves' precision, and players saw the water change after a long time (8 Dec 2026).
 * One set per current (the wadi, the lake, the pools), shared by every material with that current.
 */
function waterPhaseOf(weather, current) {
  weather.phases ||= new Map();
  if (!weather.phases.has(current)) weather.phases.set(current, { value: new THREE.Vector4() });
  weather.age ||= { value: 0 };
  return weather.phases.get(current);
}
/** Each frame, after the clock moves: the waves of every current, from the clock (exact, in the processor's numbers). */
export function waterPhases(weather, t) {
  const turn = (a) => { const r = a % (Math.PI * 2); return r < 0 ? r + Math.PI * 2 : r; };
  for (const [f, u] of weather.phases || []) u.value.set(turn(t * (9.5 * f + 2.45)), turn(t * (1.83 - 3.7 * f)), turn(t * (2.1 - 23 * f)), turn(t * 1.4 * f));
  if (weather.age) weather.age.value = (t * 1.04) % 1;
}

/** Shared one-pass water for the lake, wadi and shallow rain pools. */
export function worldWater(weather, { mask = null, puddle = false, current = 0 } = {}) {
  const waterPhase = waterPhaseOf(weather, current);
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    defines: { ...(mask && { WATER_MASK: 1 }), ...(puddle && { WATER_PUDDLE: 1 }) },
    uniforms: {
      waterPhase, waterAge: weather.age, waterRain: weather.rain, waterWet: weather.wet,
      waterDay: weather.day, waterFlow: { value: current }, shapeMap: { value: mask },
      ...weather.lighting,
    },
    vertexShader: `
      varying vec2 surfaceUv;
      varying vec3 waterWorld;
      void main() {
        surfaceUv = uv;
        vec4 p = modelMatrix * vec4(position, 1.);
        waterWorld = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 surfaceUv;
      varying vec3 waterWorld;
      uniform float waterAge, waterRain, waterWet, waterDay, waterFlow;
      uniform vec4 waterPhase;
      uniform sampler2D shapeMap;
      ${weather.lighting ? NIGHT_LIGHT_SHADER : ""}

      vec2 waterHash(vec2 p) {
        p = fract(p * vec2(.3183099,.3678794) + vec2(.17,.51));
        p += dot(p,p.yx+19.19);
        return fract(vec2(p.x*p.y,p.x+p.y) * vec2(17.35, 43.17));
      }

      void main() {
        vec2 p = waterWorld.xz;
        float cover = 1.;
        float depth = .8;
        #ifdef WATER_MASK
          float bank = sin(p.x*7.1 + sin(p.y*3.1)) * sin(p.y*5.3 - p.x*2.8);
          cover = texture2D(shapeMap, surfaceUv).g + .048 * bank;
          depth = smoothstep(.36,.99,cover);
          cover = smoothstep(.36,.54,cover);
        #endif
        #ifdef WATER_PUDDLE
          vec2 q = surfaceUv * 2. - 1.;
          float a = atan(q.y,q.x + .00001);
          float r = length(q) + sin(a*3.+p.x*.29)*.12 + sin(a*7.)*.054;
          cover = (1.-smoothstep(.59+.23*waterWet,.72+.24*waterWet,r)) * smoothstep(.11,.52,waterWet);
          depth = (1.-r) * .31;
        #endif
        if(cover<.012) discard;
        // the same waves as before (the water moving with its current), from phases kept small: see waterPhases()
        float drift = sin(p.y * 2.6 + p.x * 1.3 + waterPhase.w);
        float w1 = p.x*9.5 + p.y*5.1 - waterPhase.x + drift*1.45;
        float w2 = p.x*3.7 - p.y*10.6 + waterPhase.y + sin(p.x*3.2);
        float w3 = p.x*23. - p.y*12. + waterPhase.z + drift;
        vec3 n = normalize(vec3(cos(w1)*.061 + cos(w2)*.044,1.,sin(w2)*.074+sin(w3)*.021));
        vec3 v = normalize(cameraPosition - waterWorld);
        float fresnel = .17 + .65*pow(1.-max(dot(n,v),0.),3.);
        float reflected = smoothstep(.01,.94,.5 + .5*sin(p.y*3.3 + sin(p.x*1.4 - waterPhase.w) + cos(w1)*.13));
        vec3 shallow = vec3(.16,.55,.40);
        vec3 deep = vec3(.007,.156,.192);
        vec3 sky = mix(vec3(.04,.08,.175),vec3(.36,.57,.73),waterDay);
        vec3 color = mix(shallow,deep,depth) * mix(.158,1.,waterDay);
        color *= 1. + .13 * drift + .075 * sin(w2) * cos(w1);
        color = mix(color,sky*(.57+reflected*.34),fresnel + waterRain*.11);
        vec2 cell = floor(p * 3.1);
        vec2 rand = waterHash(cell);
        float age = fract(waterAge + rand.x*2.);
        float dist = length(fract(p*3.1) - (.24+.52*rand));
        float radius = age * (.29 + rand.y*.23);
        float ring = (1.-smoothstep(.012,.037,abs(dist-radius))) * (1.-age) * smoothstep(.04,.19,age);
        ring *= smoothstep(.15,.62,rand.y) * (.5+.5*sin(w2+rand.x*4.));
        // Short, broken flecks instead of long parallel white bands.
        float wave = sin(w1 + sin(w2)*.81) * .36 + sin(w2) * .28 + cos(w3 + 3.*drift) * .12
                   + .24 * sin(p.y*64. + drift*3.1 + cos(w1)*2. + waterPhase.x);
        float crest = smoothstep(.63,.95,wave) * (.09 + reflected*.54);
        color += vec3(.78,.96,1.) * (crest*(.12+waterDay) + ring*.31*waterRain);
        #ifdef WATER_MASK
          float edge = 1. - smoothstep(.02,.26,depth);
          color += vec3(.51,.76,.62) * edge * (.12 + .12 * sin(w2 + drift)) * (.15 + waterDay);
        #endif
        #ifdef WATER_PUDDLE
          color = mix(vec3(.046,.044,.039)*mix(.42,1.,waterDay),color,.62+reflected*.20);
        #endif
        ${weather.lighting ? `
          if (nightLightMix > .003) {
            vec4 lamp = sampleNightLight(p + n.xz * .44);
            float shimmer = .30 + fresnel * (.45 + reflected * .21);
            color += nightLightTint(lamp.g) * lamp.r * nightLightMix * shimmer * .62;
          }` : ""}
        gl_FragColor = vec4(color,cover*.91);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function rainField(weather, count) {
  const vertices = new Float32Array(count * 6), ends = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const shape = [Math.random()-.5, Math.random(), Math.random()-.5];
    vertices.set(shape, i * 6); vertices.set(shape, i * 6 + 3);
    ends[i * 2 + 1] = 1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geometry.setAttribute("trailEnd", new THREE.BufferAttribute(ends, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { rainTime: weather.time, storm: weather.rain, fieldSize: { value: 17 } },
    vertexShader: `
      attribute float trailEnd;
      varying float streakAlpha;
      uniform float rainTime, fieldSize;
      void main() {
        float phase = fract(position.y - rainTime * (1.05 + fract(position.x*17.)*.37));
        float drift = (phase + trailEnd*.065) * 1.64;
        vec3 local = vec3(position.x * fieldSize + drift, phase * 7. + trailEnd * (.25+position.y*.2), position.z * fieldSize);
        streakAlpha = (1.-trailEnd*.72) * smoothstep(0.,.07,phase) * (1.-smoothstep(.9,1.,phase)) * (.56 + position.y*.44);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.);
      }`,
    fragmentShader: `
      uniform float storm;
      varying float streakAlpha;
      void main() {
        gl_FragColor = vec4(.79,.88,.95,storm*streakAlpha*.63);
        #include <colorspace_fragment>
      }`,
  });
  const field = new THREE.LineSegments(geometry, material);
  field.frustumCulled = false;
  return field;
}
