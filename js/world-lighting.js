import * as THREE from "three";

const LIGHT_PIXELS_PER_TILE = 10;

export function makeNightLighting(extent) {
  const size = extent * LIGHT_PIXELS_PER_TILE;
  const map = new THREE.DataTexture(new Uint8Array(size * size * 4), size, size);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { nightLightMap: { value: map }, nightLightMix: { value: 0 }, nightLightExtent: { value: extent }, joufSunset: { value: 0 } };
}

/** Bake fixed lights into one map. Red is falloff, green is colour temperature, and BA is direction. */
export function bakeNightLighting(lighting, sources) {
  const map = lighting.nightLightMap.value, extent = lighting.nightLightExtent.value;
  const { data, width: size } = map.image;
  const values = new Float32Array(data.length);
  const scale = size / extent, half = extent / 2;
  for (const { x, z, yaw = 0, width, length = width, strength, warmth } of sources) {
    const ux = Math.cos(yaw), uz = Math.sin(yaw), range = Math.max(width, length);
    const loX = Math.max(0, Math.floor((x - range + half) * scale));
    const hiX = Math.min(size - 1, Math.ceil((x + range + half) * scale));
    const loZ = Math.max(0, Math.floor((z - range + half) * scale));
    const hiZ = Math.min(size - 1, Math.ceil((z + range + half) * scale));
    for (let iy = loZ; iy <= hiZ; iy++) for (let ix = loX; ix <= hiX; ix++) {
      const dx = (ix + .5) / scale - half - x, dz = (iy + .5) / scale - half - z;
      const along = (dx * ux + dz * uz) / length, across = (-dx * uz + dz * ux) / width;
      const r2 = along * along + across * across;
      if (r2 >= 1) continue;
      const energy = ((1 - r2) ** 2 / (1 + r2 * 1.8)) * strength;
      const d = Math.max(.22, Math.hypot(dx, dz));
      const i = (iy * size + ix) * 4;
      values[i] += energy;
      values[i + 1] += energy * warmth;
      values[i + 2] -= energy * dx / d;
      values[i + 3] -= energy * dz / d;
    }
  }
  for (let i = 0; i < data.length; i += 4) {
    const total = values[i];
    if (total <= 0) { data[i] = data[i + 1] = 0; data[i + 2] = data[i + 3] = 128; continue; }
    data[i] = Math.round(Math.min(1, total) * 255);
    data[i + 1] = Math.round(Math.min(1, values[i + 1] / total) * 255);
    data[i + 2] = Math.round((.5 + .5 * values[i + 2] / total) * 255);
    data[i + 3] = Math.round((.5 + .5 * values[i + 3] / total) * 255);
  }
  map.needsUpdate = true;
}

export const NIGHT_LIGHT_SHADER = `
uniform sampler2D nightLightMap;
uniform float nightLightMix, nightLightExtent;
vec4 sampleNightLight(vec2 pos) {
  return texture2D(nightLightMap, pos / nightLightExtent + .5);
}
vec3 nightLightTint(float warmth) {
  return mix(vec3(.83, .92, 1.), vec3(1., .66, .30), warmth);
}`;

/** Illuminate the surface itself; a shared sample by position can reach road paint, walls and glass. */
// Tower glazing catches the horizon on the upper floors. World coordinates keep the
// reflected skyline and recessed mullions fixed as whole groups switch detail level.
const JOUF_GLASS = `
    vec3 facadeN = inverseTransformDirection(normal, viewMatrix);
    vec3 gaze = vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z);
    float facingSky = 1. - smoothstep(.32, .72, abs(facadeN.y));
    float axis = abs(facadeN.x) > abs(facadeN.z) ? nightWorld.z : nightWorld.x;
    float h = max(nightWorld.y, 0.);
    vec2 pane = vec2(axis * 10., h * 6.8);
    vec2 footprint = max(fwidth(pane), vec2(.0001));
    float detail = 1. - smoothstep(.22, .65, max(footprint.x, footprint.y));
    float reflection = axis * 1.8 + dot(gaze.xz, vec2(1.2, 1.6));
    float skyline = .44 + .52 * fract(sin(floor(reflection * 2.)) * 73.13);
    float horizon = smoothstep(skyline - .2, skyline + .9, h);
    float shine = pow(max(0., cos(reflection + .88 * h)), 8.);
    float seam = abs(fract(pane.x) - .5);
    float mullion = smoothstep(.44 - footprint.x * .5, .49 + footprint.x * .5, seam);
    float room = fract(sin(dot(floor(pane), vec2(1.764, 4.747))) * 37.719);
    float face = .55 + .45 * abs(facadeN.x);
    vec3 skyGlass = mix(vec3(.035,.105,.14), vec3(.19,.48,.57), horizon);
    vec3 streak = mix(vec3(.68,.9,1.), vec3(1.,.61,.28), joufSunset);
    float gain = facingSky * (.14 + .86 * (1. - nightLightMix));
    totalEmissiveRadiance += gain * face * (skyGlass * (.32 + room * .13 * detail) +
      streak * shine * (.075 + .15 * horizon)) * (.28 + diffuseColor.g * 1.55);
    diffuseColor.rgb *= 1. - facingSky * detail * (mullion * .46 + .18 * room);
    totalEmissiveRadiance += vec3(.084,.22,.29) * (facingSky * nightLightMix * .17 * horizon);
`;

export function addNightLighting(material, lighting, finish = "") {
  const prior = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    prior.call(material, shader, renderer);
    Object.assign(shader.uniforms, lighting);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 nightWorld;")
      .replace("#include <project_vertex>", `
        vec4 lightPos = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          lightPos = instanceMatrix * lightPos;
        #endif
        nightWorld = (modelMatrix * lightPos).xyz;
        #include <project_vertex>`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>",
      "#include <common>\nvarying vec3 nightWorld;\n" + NIGHT_LIGHT_SHADER + "\nuniform float joufSunset;")
      .replace("#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        ${finish === "glass" ? JOUF_GLASS : ""}
        ${finish ? `
        // Occlusion at the foot of a building and a cooler bounce under the eaves.
        float aboveStreet = smoothstep(.015, .42, nightWorld.y);
        float vertical = 1. - abs(inverseTransformDirection(normal, viewMatrix).y);
        diffuseColor.rgb *= mix(vec3(.66, .68, .73), vec3(1.), aboveStreet + (1. - aboveStreet) * (1. - vertical) * .7);
        ` : ""}
        if (nightLightMix > .003 && nightWorld.y < .98) {
          vec4 localNight = sampleNightLight(nightWorld.xz);
          vec3 toLamp = normalize(vec3(localNight.b * 2. - 1., .54, localNight.a * 2. - 1.));
          vec3 localNormal = inverseTransformDirection(normal, viewMatrix);
          float facing = .19 + .81 * max(0., dot(localNormal, toLamp));
          float heightFalloff = 1. - smoothstep(.11, .98, nightWorld.y);
          float power = localNight.r * nightLightMix * facing * heightFalloff;
          totalEmissiveRadiance += (diffuseColor.rgb + vec3(.042)) * nightLightTint(localNight.g) * (power * 2.7);
        }`);
  };
  material.customProgramCacheKey = () => key + "|rafaya-night-light|" + finish;
  return material;
}

// A single batch of depth-tested, camera-facing lamp halos, also on phones without bloom.
export function streetHalos(lamps, lighting, offset) {
  const g = new THREE.PlaneGeometry(.54, .54);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { amount: lighting.nightLightMix },
    vertexShader: `
      varying vec2 ray;
      void main() {
        ray = uv * 2. - 1.;
        vec4 p = modelViewMatrix * instanceMatrix * vec4(${offset}, .53, 0., 1.);
        p.xyz += vec3(position.xy, .033);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 ray;
      uniform float amount;
      void main() {
        float r = dot(ray,ray);
        float halo = max(0., 1. - r) / (1. + 21. * r);
        gl_FragColor = vec4(1., .77, .43, amount * halo * .72);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.InstancedMesh(g, mat, lamps.length);
  lamps.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.renderOrder = 4;
  return mesh;
}

/** A pair of tapered low beams on the road, in one batch for all moving cars. */
export function makeHeadlightMaterial(lighting, weather) {
  return new THREE.ShaderMaterial({
    uniforms: { headlightMix: lighting.nightLightMix, wetRoad: weather.wet },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 beamUv;
      void main() {
        beamUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float headlightMix, wetRoad;
      varying vec2 beamUv;
      void main() {
        float d = beamUv.x;
        float outer = .075 + d * .27;
        float offset = abs(abs(beamUv.y - .5) - .145 * (1. - d * .58));
        float beam = (1. - smoothstep(.018, outer, offset)) * smoothstep(0., .11, d)
          * (1. - smoothstep(.20, 1., d));
        gl_FragColor = vec4(.93, .95, 1., beam * headlightMix * (.26 + .19 * wetRoad));
        #include <colorspace_fragment>
      }`
  });
}
