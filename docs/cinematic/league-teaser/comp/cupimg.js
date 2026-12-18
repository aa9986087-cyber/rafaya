// The cup from the owner's picture, as a 2.5D card that always faces the camera.
// The shader undoes the final ACES tone mapping, so the picture keeps its own colours on screen;
// on top of it: a gold shine that sweeps across, a soft sheen that drifts with the "turn",
// a blue/orange rim on the outline, and a soft reflection on the floor.
import * as THREE from "three";

export const CUP_H = 3.6;                       // the card's height in scene units (the old 3D cup was ~3.15)
export const CUP_ASPECT = 2124 / 2870;          // the picture's width / height
const BOTTOM_PAD = 15 / 2870;                   // transparent rows under the base in the picture

const vert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const frag = (refl) => `
  uniform sampler2D map; uniform mat3 invIn, invOut; uniform float knee, room, expo, lit, rimK, shineU, shineK, sheenU, sheenK, reflK, aK;
  uniform vec2 px; uniform vec3 rimA, rimB; varying vec2 vUv;
  vec3 rrtInv(vec3 z){ z = clamp(z, 0.0, 0.975);
    vec3 A = 1.0 - 0.983729 * z, B = 0.0245786 - 0.4329510 * z, C = -(0.000090537 + 0.238081 * z);
    return (-B + sqrt(B * B - 4.0 * A * C)) / (2.0 * A); }
  vec3 acesInv(vec3 y){ vec3 z = invOut * clamp(y, 0.0, 0.975); vec3 v = rrtInv(max(z, 0.0)); vec3 x = max(invIn * v, 0.0) * 0.6 / expo;
    // soften the very top so the picture's own highlights don't flood the bloom (they stay near-white on screen)
    vec3 o = max(x - knee, 0.0); return min(x, vec3(knee)) + o / (1.0 + o / room); }
  void main(){
    ${refl ? `vec2 uv = vec2(vUv.x, 1.0 - vUv.y); vec4 s = texture2D(map, uv, 2.6);` : `vec2 uv = vUv; vec4 s = texture2D(map, uv);`}
    float a = s.a; if (a < 0.015) discard;
    vec3 y = s.rgb;                                        // linear (the texture is sRGB, decoded by the sampler)
    float lum = dot(y, vec3(0.2126, 0.7152, 0.0722));
    float gold = smoothstep(0.06, 0.4, lum) * smoothstep(0.0, 0.1, y.r - y.b);
    vec3 c = acesInv(y) * lit;
    ${refl ? "" : `
    // the shine: a narrow bright band and a wide soft one, slanted, sweeping left to right
    float d = (uv.x - 0.5) * 0.9 + (uv.y - 0.5) * 0.42 - (shineU - 0.5) * 1.9;
    float band = exp(-d * d / 0.0012) + 0.12 * exp(-d * d / 0.012);
    c += band * shineK * gold * vec3(1.5, 1.12, 0.6) * (0.2 + lum * 1.3) * lit;
    // a soft sheen that drifts with the cup's turn
    float e = (uv.x - sheenU) / 0.2; c += exp(-e * e) * sheenK * gold * vec3(0.5, 0.38, 0.2) * lit;
    // the rim on the outline: alpha minus its blurred self = a thin inner edge
    float m = 0.0; for (int i = 0; i < 8; i++) { float an = float(i) * 0.7853982; m += texture2D(map, uv + vec2(cos(an), sin(an)) * px * 6.0, 1.0).a; }
    float edge = clamp((a - m / 8.0) * 2.2, 0.0, 1.0);
    c += edge * rimK * mix(rimA, rimB, smoothstep(0.32, 0.68, uv.x)) * (0.55 + 0.45 * uv.y);`}
    ${refl ? `float f = pow(clamp(vUv.y, 0.0, 1.0), 9.0); gl_FragColor = vec4(c * 0.55, a * f * reflK * aK);` : `gl_FragColor = vec4(c, a * aK);`}
  }`;

export async function buildCupImage(url, renderer) {
  const tex = await new THREE.TextureLoader().loadAsync(url);
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); tex.needsUpdate = true;
  const mIn = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777).invert();
  const mOut = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();
  const U = { map: { value: tex }, invIn: { value: mIn }, invOut: { value: mOut }, expo: { value: 0.88 }, knee: { value: 1.0 }, room: { value: 0.72 }, lit: { value: 1 }, rimK: { value: 0.3 },
    shineU: { value: -1 }, shineK: { value: 0 }, sheenU: { value: 0.5 }, sheenK: { value: 0 }, reflK: { value: 0 }, aK: { value: 1 },
    px: { value: new THREE.Vector2(1 / 2124, 1 / 2870) }, rimA: { value: new THREE.Color(0.35, 0.6, 1.6) }, rimB: { value: new THREE.Color(1.7, 0.95, 0.38) } };
  // drawn with the opaque things (so it writes depth and dust behind it hides) but blended at its soft edges
  const blend = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: vert, fragmentShader: frag(false), transparent: false, depthWrite: true, ...blend });
  const rmat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: vert, fragmentShader: frag(true), transparent: true, depthWrite: false });
  const w = CUP_H * CUP_ASPECT, o = BOTTOM_PAD * CUP_H;
  const g = new THREE.Group();
  const pivot = new THREE.Group(); g.add(pivot);         // turns to face the camera
  const card = new THREE.Mesh(new THREE.PlaneGeometry(w, CUP_H), mat); card.position.y = CUP_H / 2 - o; pivot.add(card);
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(w, CUP_H), rmat); mirror.position.y = o - CUP_H / 2; mirror.renderOrder = 1; pivot.add(mirror);
  const world = new THREE.Vector3();
  // face the camera around the vertical axis only (the cup stays upright)
  g.userData = { U, card, mirror, face(cam) { g.updateMatrixWorld(); g.getWorldPosition(world);
    const yaw = Math.atan2(cam.position.x - world.x, cam.position.z - world.z); pivot.rotation.y = yaw - g.rotation.y; } };
  return g;
}

// a shine sweep from a list of [time, width, strength]: the band crosses the cup while the pulse lasts
export function shineAt(t, list) { let best = { u: -1, k: 0 };
  for (const [at, w, s] of list) { const k = s * Math.exp(-Math.pow((t - at) / w, 2)); if (k > best.k) best = { u: 0.5 + (t - at) / (3.2 * w), k }; }
  return best; }
