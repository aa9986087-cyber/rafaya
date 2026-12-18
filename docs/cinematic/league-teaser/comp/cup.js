// The al-Jouf cup and its stage: an original trophy (a fortress base after Qasr Marid, a palm-ringed stem,
// falcon-wing handles, an eight-point star with a night-blue jewel), gold dust, god rays, fireworks.
import * as THREE from "three";

export const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function makeEnv(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 p; void main(){ float y = normalize(p).y; vec3 c = mix(vec3(0.003,0.005,0.010), vec3(0.035,0.055,0.11), smoothstep(-0.35, 0.05, y)); c = mix(c, vec3(0.008,0.010,0.018), smoothstep(0.15, 0.9, y)); gl_FragColor = vec4(c, 1.0); }" })));
  const box = (w, h, pos, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...col), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 2, 0); s.add(m); };
  box(26, 9, [0, 30, 6], [6.5, 5.4, 3.8]);     // top: a warm softbox
  box(3.5, 34, [-22, 6, 9], [3.0, 3.4, 4.4]);  // left: a cool strip
  box(3.5, 34, [21, 6, 5], [7.5, 5.2, 2.4]);   // right: a gold strip
  box(34, 2.5, [0, 5, -26], [1.0, 1.7, 3.8]);  // behind: a blue rim
  box(14, 7, [0, 1, 26], [0.8, 0.7, 0.6]);     // front: a faint fill
  box(6, 6, [-14, 18, -16], [3, 2.6, 2]);      // high back left
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.025).texture; pm.dispose();
  return tex;
}

function lathe(pts, seg = 128) { return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); }
function smoothPts(ctrl, n = 120) { const c = new THREE.SplineCurve(ctrl.map(([r, y]) => new THREE.Vector2(r, y))); return c.getPoints(n).map((v) => [Math.max(0.0001, v.x), v.y]); }

export function buildCup() {
  const g = new THREE.Group();
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xf0b445, metalness: 1, roughness: 0.24, clearcoat: 0.15, clearcoatRoughness: 0.25 });
  const goldPol = new THREE.MeshPhysicalMaterial({ color: 0xffcf72, metalness: 1, roughness: 0.12, clearcoat: 0.3, clearcoatRoughness: 0.1 });
  const goldSat = new THREE.MeshPhysicalMaterial({ color: 0xd99a36, metalness: 1, roughness: 0.38 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x040507, metalness: 0.25, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
  const jewel = new THREE.MeshPhysicalMaterial({ color: 0x1d47c4, metalness: 0.05, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, emissive: 0x0b2380, emissiveIntensity: 0.7, ior: 1.7, specularIntensity: 1 });
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  // the plinth: black stone in steps, gold bands
  const oct = (r1, r2, h, y, m) => { const c = add(new THREE.CylinderGeometry(r1, r2, h, 8, 1), m, 0, y + h / 2, 0); c.rotation.y = Math.PI / 8; return c; };
  oct(1.08, 1.14, 0.26, 0, black);
  oct(1.115, 1.115, 0.035, 0.26, goldPol);
  oct(0.93, 1.0, 0.3, 0.295, black);
  oct(0.955, 0.955, 0.035, 0.595, goldPol);
  // the fortress: a tapering wall with merlons and four round towers (after Qasr Marid in Dumat al-Jandal)
  add(new THREE.CylinderGeometry(0.55, 0.64, 0.36, 64), gold, 0, 0.63 + 0.18, 0);
  const merlon = new THREE.BoxGeometry(0.075, 0.075, 0.07);
  for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; const b = add(merlon, gold, Math.cos(a) * 0.535, 0.99 + 0.037, Math.sin(a) * 0.535); b.rotation.y = -a; }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4, tx = Math.cos(a) * 0.6, tz = Math.sin(a) * 0.6;
    add(new THREE.CylinderGeometry(0.125, 0.15, 0.46, 32), goldPol, tx, 0.63 + 0.23, tz);
    add(new THREE.CylinderGeometry(0.142, 0.142, 0.03, 32), goldSat, tx, 1.09, tz);
    for (let k = 0; k < 7; k++) { const b2 = (k / 7) * Math.PI * 2; const m = add(new THREE.BoxGeometry(0.05, 0.065, 0.05), goldPol, tx + Math.cos(b2) * 0.11, 1.105 + 0.032, tz + Math.sin(b2) * 0.11); m.rotation.y = -b2; }
    // a slit window on each tower
    const win = add(new THREE.BoxGeometry(0.03, 0.12, 0.02), black, Math.cos(a) * 0.745, 0.88, Math.sin(a) * 0.745); win.rotation.y = -a + Math.PI / 2;
  }
  // the stem: a palm trunk of rings, a faceted knop
  add(lathe(smoothPts([[0.36, 0.99], [0.26, 1.04], [0.17, 1.12], [0.135, 1.22], [0.125, 1.32]])), gold);
  for (let i = 0; i < 6; i++) add(new THREE.TorusGeometry(0.128 - i * 0.002, 0.022, 12, 48), goldSat, 0, 1.17 + i * 0.045, 0).rotation.x = Math.PI / 2;
  add(lathe([[0.12, 1.32], [0.12, 1.42]]), gold);
  const knop = add(new THREE.IcosahedronGeometry(0.165, 1), goldPol, 0, 1.5, 0); knop.scale.set(1, 0.72, 1);
  add(lathe(smoothPts([[0.11, 1.56], [0.095, 1.64], [0.11, 1.72], [0.2, 1.79], [0.3, 1.82]])), gold);
  // the bowl: a tulip with a flared lip, gold inside and out
  const outer = smoothPts([[0.2, 1.78], [0.45, 1.84], [0.66, 1.97], [0.8, 2.16], [0.885, 2.4], [0.915, 2.66], [0.935, 2.86], [0.99, 3.02], [1.08, 3.12]], 140);
  const inner = smoothPts([[1.02, 3.12], [0.93, 3.0], [0.885, 2.84], [0.865, 2.6], [0.83, 2.36], [0.72, 2.14], [0.5, 1.98], [0.001, 1.92]], 120);
  add(lathe([...outer, [1.085, 3.135], [1.05, 3.145], ...inner]), gold);
  add(new THREE.TorusGeometry(1.065, 0.028, 16, 160), goldPol, 0, 3.128, 0).rotation.x = Math.PI / 2;
  // bands and a ring of studs around the bowl
  add(new THREE.TorusGeometry(0.918, 0.026, 16, 160), goldPol, 0, 2.68, 0).rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(0.84, 0.022, 16, 160), goldPol, 0, 2.2, 0).rotation.x = Math.PI / 2;
  const stud = new THREE.OctahedronGeometry(0.04, 0);
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; const s = add(stud, goldPol, Math.cos(a) * 0.93, 2.79, Math.sin(a) * 0.93); s.scale.set(1, 1.4, 0.6); s.rotation.y = -a; }
  // the medallion: an eight-point star (two squares) on a ring, a night-blue jewel at its heart
  const star = new THREE.Shape(); const R = 0.25, r = 0.185;
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 + Math.PI / 2, rr = i % 2 ? r : R; const x = Math.cos(a) * rr, y = Math.sin(a) * rr; i ? star.lineTo(x, y) : star.moveTo(x, y); }
  const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2 });
  add(starGeo, goldPol, 0, 2.44, 0.86);
  const ring = add(new THREE.TorusGeometry(0.29, 0.016, 12, 96), goldPol, 0, 2.44, 0.865);
  add(new THREE.SphereGeometry(0.075, 48, 24), jewel, 0, 2.44, 0.93).scale.set(1, 1, 0.7);
  // the falcon wings: feathers fanned up from each side of the bowl
  const feather = (Lf, w) => { const s = new THREE.Shape(); s.moveTo(0, -w * 0.25); s.quadraticCurveTo(Lf * 0.42, w * 1.05, Lf, w * 0.12); s.quadraticCurveTo(Lf * 0.6, -w * 0.62, 0, -w * 0.25);
    return new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.013, bevelSegments: 3, curveSegments: 20 }); };
  const wingR = new THREE.Group();
  const NF = 8;
  for (let i = 0; i < NF; i++) {
    const k = i / (NF - 1), Lf = 0.36 + 0.56 * Math.sin(0.35 + k * 1.25), ang = THREE.MathUtils.degToRad(22 + k * 66);
    const f = new THREE.Mesh(feather(Lf, 0.125 + 0.03 * Math.sin(k * 3)), i % 2 ? gold : goldPol);
    f.rotation.z = ang; f.position.set(0, 0, 0.02 - i * 0.011); wingR.add(f);
  }
  // the coverts: shorter feathers over the roots, then a shoulder
  for (let i = 0; i < 5; i++) { const k = i / 4; const f = new THREE.Mesh(feather(0.26 + 0.1 * k, 0.09), goldPol); f.rotation.z = THREE.MathUtils.degToRad(30 + k * 50); f.position.set(0.02, 0.0, 0.07); wingR.add(f); }
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.11, 32, 16), goldPol); shoulder.scale.set(1.25, 1, 0.75); shoulder.position.set(0.02, 0.02, 0.05); wingR.add(shoulder);
  wingR.position.set(0.88, 2.3, 0); wingR.rotation.y = -0.22; g.add(wingR);
  const wingL = wingR.clone(); wingL.scale.x = -1; wingL.position.x = -0.88; wingL.rotation.y = 0.22; g.add(wingL);
  // the arms that hold the wings to the bowl
  for (const sx of [1, -1]) { const arm = add(new THREE.TorusGeometry(0.22, 0.035, 12, 48, Math.PI * 0.9), gold, sx * 0.76, 2.12, 0); arm.rotation.z = sx > 0 ? -0.6 : Math.PI + 0.6; }
  g.userData = { gold, goldPol, goldSat, black, jewel };
  return g;
}

// the floor under the cup: dark, with a glowing gold ring and a soft shadow
export function buildFloor() {
  const m = new THREE.Mesh(new THREE.CircleGeometry(9, 96), new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    uniforms: { k: { value: 1 }, ring: { value: 1 } },
    vertexShader: "varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float k, ring; varying vec2 p; void main(){ float r = length(p);
      vec3 c = vec3(0.012, 0.02, 0.045) * exp(-r * r * 0.05) * 1.6;
      float g = exp(-pow((r - 1.42) * 26.0, 2.0)) * ring; c += vec3(2.4, 1.6, 0.6) * g;
      c += vec3(0.25, 0.16, 0.06) * exp(-pow((r - 1.42) * 5.0, 2.0)) * ring;
      float sh = exp(-r * r * 1.6) * 0.85;
      float a = clamp((1.0 - smoothstep(4.0, 9.0, r)) * k, 0.0, 1.0);
      gl_FragColor = vec4(c * (1.0 - sh), a); }` }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.001;
  return m;
}

// god rays: wedges of light from a point above and behind
export function buildRays(n = 9) {
  const grp = new THREE.Group();
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { k: { value: 1 }, col: { value: new THREE.Color(1.0, 0.72, 0.36) } },
    vertexShader: "attribute float al; varying vec2 vUv; varying float va; void main(){ vUv = uv; va = al; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float k; uniform vec3 col; varying vec2 vUv; varying float va; void main(){ float a = pow(vUv.y, 1.8) * smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x); gl_FragColor = vec4(col * a * k * va, 1.0); }" });
  for (let i = 0; i < n; i++) {
    const len = 16, w0 = 0.15, w1 = 2.2 + rnd(i + 3) * 2.4;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([-w0 / 2, 0, 0, w0 / 2, 0, 0, -w1 / 2, -len, 0, w1 / 2, -len, 0], 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
    geo.setAttribute("al", new THREE.Float32BufferAttribute([1, 1, 1, 1], 1));
    geo.setIndex([0, 2, 1, 1, 2, 3]);
    const m = new THREE.Mesh(geo, mat); m.userData = { base: (i / (n - 1) - 0.5) * 1.5, ph: rnd(i) * 6.28, sp: 0.2 + rnd(i + 9) * 0.3, amp: 0.5 + rnd(i + 5) * 0.5 };
    grp.add(m);
  }
  grp.userData.mat = mat;
  return grp;
}
export function stepRays(grp, t) { for (const m of grp.children) { const u = m.userData; m.rotation.z = u.base + Math.sin(t * u.sp + u.ph) * 0.06; m.material.uniforms; m.geometry.attributes.al.array.fill(0.35 + 0.65 * u.amp * (0.6 + 0.4 * Math.sin(t * 0.9 + u.ph))); m.geometry.attributes.al.needsUpdate = true; } }

// gold dust: slow, drifting up, twinkling
export function buildDust(n = 700, box = [9, 8, 8]) {
  const pos = [], seed = [];
  for (let i = 0; i < n; i++) { pos.push((rnd(i * 3 + 1) - 0.5) * box[0], rnd(i * 3 + 2) * box[1] - 1, (rnd(i * 3 + 3) - 0.5) * box[2] - 1); seed.push(rnd(i * 7 + 11)); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, k: { value: 1 }, size: { value: 30 }, H: { value: box[1] }, rise: { value: 1 }, col: { value: new THREE.Color(1.0, 0.74, 0.36) } },
    vertexShader: `uniform float time, size, H, rise; attribute float seed; varying float va; void main(){ vec3 p = position;
      p.y = mod(p.y + 1.0 + time * (0.06 + 0.14 * fract(seed * 7.0)) * rise, H) - 1.0;
      p.x += sin(time * 0.31 + seed * 10.0) * 0.3; p.z += cos(time * 0.23 + seed * 6.0) * 0.25;
      vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
      gl_PointSize = min(46.0, (2.0 + 9.0 * pow(fract(seed * 13.0), 3.0)) * size / -mv.z);
      va = (0.35 + 0.65 * (0.5 + 0.5 * sin(time * (1.5 + 2.0 * fract(seed * 3.0)) + seed * 40.0))) * smoothstep(-1.0, 0.0, p.y) * (1.0 - smoothstep(H - 2.5, H - 1.0, p.y)); }`,
    fragmentShader: "uniform vec3 col; uniform float k; varying float va; void main(){ vec2 d = gl_PointCoord - 0.5; float a = exp(-dot(d, d) * 22.0); gl_FragColor = vec4(col * a * va * k, 1.0); }" });
  return new THREE.Points(geo, mat);
}

// fireworks: every spark's place is a function of time, so any frame can be drawn alone
const FW_N = 150, TRAIL = 6, MAXB = 14;
export function buildFireworks() {
  const n = FW_N * TRAIL * MAXB + MAXB * 8;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute("size", new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    uniforms: { scale: { value: 2400 } },
    vertexShader: "uniform float scale; attribute float size; varying vec3 vc; void main(){ vc = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * scale / -mv.z; }",
    fragmentShader: "varying vec3 vc; void main(){ vec2 d = gl_PointCoord - 0.5; float a = exp(-dot(d, d) * 16.0); gl_FragColor = vec4(vc * a, 1.0); }" });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
  pts.userData.bursts = [];
  return pts;
}
const COLS = [[1.0, 0.72, 0.3], [1.0, 0.92, 0.75], [0.45, 0.65, 1.0], [1.0, 0.62, 0.22], [1.0, 0.85, 0.5]];
export function stepFireworks(fw, t) {
  const P = fw.geometry.attributes.position.array, C = fw.geometry.attributes.color.array, S = fw.geometry.attributes.size.array;
  let n = 0; const put = (x, y, z, r, g, b, s) => { P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z; C[n * 3] = r; C[n * 3 + 1] = g; C[n * 3 + 2] = b; S[n] = s; n++; };
  for (const [bi, B] of fw.userData.bursts.entries()) {
    const a = t - B.t0, life = B.life || 2.6;
    if (a < -0.7 || a > life) continue;
    const col = COLS[B.col % COLS.length];
    if (a < 0) { // the shell climbing, a short trail
      const k = (a + 0.7) / 0.7;
      for (let j = 0; j < 8; j++) { const kk = Math.max(0, k - j * 0.03); const y = B.y - 3.5 * (1 - kk) * (1 - kk) - 0.0; put(B.x, y, B.z, 2.2 * (1 - j / 8), 1.5 * (1 - j / 8), 0.7 * (1 - j / 8), 0.09); }
      continue;
    }
    const fade = Math.pow(1 - a / life, 1.4), flick = a > life * 0.55 ? 0.55 + 0.45 * Math.sin(a * 60 + bi) : 1;
    for (let j = 0; j < FW_N; j++) {
      const u = rnd(bi * 1000 + j * 2 + 1) * 2 - 1, th = rnd(bi * 1000 + j * 2 + 2) * Math.PI * 2, sq = Math.sqrt(1 - u * u);
      const dx = sq * Math.cos(th), dy = u, dz = sq * Math.sin(th), v = B.v * (0.75 + 0.25 * rnd(bi * 77 + j));
      const c2 = rnd(bi * 33 + j) < 0.18 ? COLS[1] : col;
      for (let k = 0; k < TRAIL; k++) {
        const ak = Math.max(0, a - k * 0.04), d = v * (1 - Math.exp(-2.2 * ak)) / 2.2, gy = -0.55 * ak * ak;
        const br = fade * flick * (k === 0 ? 1 : 0.62 * Math.pow(0.7, k)) * (a < 0.08 ? 2.5 : 1) * 3.2;
        put(B.x + dx * d, B.y + dy * d + gy, B.z + dz * d, c2[0] * br, c2[1] * br, c2[2] * br, (k === 0 ? 0.075 : 0.055) * (B.s || 1));
      }
    }
    if (a < 0.25) { const fl = (1 - a / 0.25) * 6; put(B.x, B.y, B.z, fl, fl * 0.85, fl * 0.6, 1.2 * (B.s || 1)); }
  }
  for (let i = n; i < S.length; i++) S[i] = 0;
  fw.geometry.setDrawRange(0, n);
  fw.geometry.attributes.position.needsUpdate = true; fw.geometry.attributes.color.needsUpdate = true; fw.geometry.attributes.size.needsUpdate = true;
}
