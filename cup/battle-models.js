// The same far-detail meshes as the world map, baked once per district instead of
// keeping four WebGL worlds (and their animation loops) alive for a broadcast.
import * as THREE from "three";
import { modelKey, modelFar, PLACE_STYLE, setLandStyle } from "./js/models.js";

export function makeDistrictRenderer() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setSize(720, 480, false);
  const camera = new THREE.OrthographicCamera(-8.1, 8.1, 5.4, -5.4, .1, 100);
  camera.position.set(16, 16.4, 16);
  camera.lookAt(0, .4, 0);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const lights = new THREE.MeshBasicMaterial({ vertexColors: true });
  const box = new THREE.BoxGeometry();
  const paint = new Map();
  const base = color => {
    if(!paint.has(color)) paint.set(color, new THREE.MeshLambertMaterial({color}));
    return paint.get(color);
  };

  function render(c, accent) {
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight("#ffe3ac", 2.2);
    sun.position.set(-5, 5, 8);
    const rim = new THREE.DirectionalLight("#91bcff", 2.4);
    rim.position.set(6, 2, -8);
    scene.add(new THREE.HemisphereLight("#bed6ff", "#998067", 1.25), sun, rim);
    function block(x,z,y,w,d,h,color) {
      const mesh = new THREE.Mesh(box, base(color));
      mesh.position.set(x,y,z);
      mesh.scale.set(w,h,d);
      scene.add(mesh);
    }
    block(0,0,-.28,10.1,10.1,.32,"#183150");
    block(0,0,-.13,10.12,10.12,.07,accent);
    block(0,0,-.06,10,10,.12,"#584e47");

    // Quay and moored warship. A damaged port is shown as submerged.
    block(-2.6,5.43,-.22,4.8,.94,.1,"#1e5874");
    for (let j = -4.5; j < -1; j++) block(j,5.29,-.1,.27,.69,.16,"#817459");
    if (!c.portDown) {
      block(-2.5,5.71,.04,2.2,.34,.3,"#6b8096");
      block(-2.5,5.71,.31,.8,.3,.24,"#b7cad5");
      block(-2.6,5.71,.55,.09,.08,.55,"#97a6bb");
      block(-2.6,5.71,.82,.44,.1,.08,accent);
    }
    setLandStyle(PLACE_STYLE[c.city]);
    for (const b of c.buildings) {
      const span = b.id === "airbase" ? 3 : 1;
      const x=b.x-5+span/2, z=b.y-5+span/2;
      const road=b.id==="powerroad";
      block(x,z,.003,span-.06,span-.06,.01,road ? "#1f2937" : "#756356");
      if (b.flat) {
        for(let j=0; j<8; j++) {
          const height = .05 + ((b.x+b.y+j*3)%5)*.038;
          block(x+.34*Math.sin(4*j),z+.31*Math.cos(4*j),height/2,.23,.28,height,"#373638");
        }
        continue;
      }
      const key = road ? "pole" : modelKey(b.id,b.lvl);
      const parts = modelFar(key) || modelFar(b.id) || modelFar("construction");
      for(const [set, geo] of Object.entries(parts)) {
        if(!geo) continue;
        const mesh = new THREE.Mesh(geo, set==="glow" || set==="lights" ? lights : material);
        mesh.position.set(x,.01,z);
        mesh.scale.set(span,span * (b.wd>=25 ? Math.max(.5,1-(b.wd-20)*.0063) : 1),span);
        if (b.wd>=60) mesh.rotation.z = .04;
        scene.add(mesh);
      }
    }
    renderer.render(scene, camera);
    const canvas = document.createElement("canvas");
    canvas.width=720;
    canvas.height=480;
    canvas.getContext("2d").drawImage(renderer.domElement,0,0);
    return canvas;
  }

  return {
    render,
    dispose() {
      box.dispose(); material.dispose(); lights.dispose();
      for(const mat of paint.values()) mat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}

// «رسمة المواجهة» on a real match (the owner, 19 Dec 2026: «مو زي فخامه اللي سويته بالتجربه» → «حطها بالتجربة»): a whole
// real town (its plan from /api/plan) baked once with the same far meshes, instanced, so 6,000 buildings cost one picture.
const GROUND = { s: [216, 173, 126], f: [198, 163, 115], w: [162, 124, 83], l: [60, 120, 140], r: [170, 128, 98] };
export const TOWN_W = 1500, TOWN_H = 1000;
export function makeTownBaker() {
  const N = 100;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power", preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(TOWN_W, TOWN_H, false);
  const hw = 76, hh = hw * TOWN_H / TOWN_W;
  const camera = new THREE.OrthographicCamera(-hw, hw, hh, -hh, 1, 1000);
  camera.position.set(160, 164, 160); camera.lookAt(0, 2, 0); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const lights = new THREE.MeshBasicMaterial({ vertexColors: true });
  const box = new THREE.BoxGeometry(), paint = new Map();
  const base = (c) => { if (!paint.has(c)) paint.set(c, new THREE.MeshLambertMaterial({ color: c })); return paint.get(c); };
  const spot = (x, y, h = 0) => { const v = new THREE.Vector3(x - N / 2 + .5, h, y - N / 2 + .5).project(camera); return [(v.x + 1) / 2, (1 - v.y) / 2]; };
  function ground(p) {
    const S = 8, cv = document.createElement("canvas"); cv.width = cv.height = N * S;
    const g = cv.getContext("2d");
    for (let i = 0; i < N * N; i++) {
      const c = GROUND[p.terr[i]] || GROUND.s, k = .96 + ((i * 7919) % 9) / 100;
      g.fillStyle = `rgb(${c[0] * k | 0},${c[1] * k | 0},${c[2] * k | 0})`; g.fillRect((i % N) * S, Math.floor(i / N) * S, S, S);
    }
    for (const b of p.list) if (b.road) {
      g.fillStyle = b.id === "roundabout" ? "#4c5260" : "#3a3f4a"; g.fillRect(b.x * S, b.y * S, S, S);
      if (b.id === "avenue" || b.id === "powerave") { g.fillStyle = "#6f7d55"; g.fillRect(b.x * S + 3, b.y * S + 3, 2, 2); }
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
  }
  // p: { list: [{x, y, id, lvl, span}], terr }, dmg: Map "x:y" → [wd, flat]
  function bake(p, accent, dmg) {
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight("#ffe3ac", 2.2); sun.position.set(-5, 5, 8);
    const rim = new THREE.DirectionalLight("#91bcff", 2.4); rim.position.set(6, 2, -8);
    scene.add(new THREE.HemisphereLight("#bed6ff", "#998067", 1.25), sun, rim);
    const block = (x, z, y, w, d, h, c) => { const m = new THREE.Mesh(box, base(c)); m.position.set(x, y, z); m.scale.set(w, h, d); scene.add(m); };
    block(0, 0, -2.4, 101.5, 101.5, 3, "#183150");
    block(0, 0, -1.0, 101.7, 101.7, .5, accent);
    p.tex ||= ground(p);
    const land = new THREE.Mesh(new THREE.PlaneGeometry(N, N), new THREE.MeshLambertMaterial({ map: p.tex }));
    land.rotation.x = -Math.PI / 2; scene.add(land);
    const groups = new Map(), rubble = [];
    for (const b of p.list) {
      if (b.road) continue;
      const [wd, flat] = dmg.get(b.x + ":" + b.y) || [0, 0];
      if (flat) { rubble.push(b); continue; }
      const key = modelKey(b.id, b.lvl);
      const parts = modelFar(key) || modelFar(b.id) || modelFar("construction");
      if (!parts) continue;
      for (const [set, geo] of Object.entries(parts)) {
        if (!geo) continue;
        const k = key + "|" + set;
        if (!groups.has(k)) groups.set(k, { geo, mat: set === "glow" || set === "lights" ? lights : material, list: [] });
        groups.get(k).list.push([b, wd]);
      }
    }
    const o = new THREE.Object3D(), red = new THREE.Color("#ff5a3c"), white = new THREE.Color("#ffffff");
    for (const g of groups.values()) {
      const mesh = new THREE.InstancedMesh(g.geo, g.mat, g.list.length), hurt = g.list.some(([, wd]) => wd > 0);
      g.list.forEach(([b, wd], j) => {
        o.position.set(b.x - N / 2 + b.span / 2, .01, b.y - N / 2 + b.span / 2);
        o.scale.set(b.span, b.span * (wd >= 25 ? Math.max(.5, 1 - (wd - 20) * .0063) : 1), b.span);
        o.rotation.set(0, 0, wd >= 60 ? .05 : 0); o.updateMatrix(); mesh.setMatrixAt(j, o.matrix);
        if (hurt) mesh.setColorAt(j, wd > 0 ? white.clone().lerp(red, Math.min(.75, wd / 100)) : white);
      });
      scene.add(mesh);
    }
    if (rubble.length) {
      const mesh = new THREE.InstancedMesh(box, base("#3b3733"), rubble.length * 6);
      let j = 0;
      for (const b of rubble) for (let q = 0; q < 6; q++) {
        const h = .05 + ((b.x + b.y + q * 3) % 5) * .04;
        o.position.set(b.x - N / 2 + b.span / 2 + .32 * Math.sin(4 * q) * b.span, h / 2, b.y - N / 2 + b.span / 2 + .3 * Math.cos(4 * q) * b.span);
        o.scale.set(.26 * b.span, h, .3 * b.span); o.rotation.set(0, q, 0); o.updateMatrix(); mesh.setMatrixAt(j++, o.matrix);
      }
      scene.add(mesh);
    }
    renderer.render(scene, camera);
    const cv = document.createElement("canvas"); cv.width = TOWN_W; cv.height = TOWN_H;
    cv.getContext("2d").drawImage(renderer.domElement, 0, 0);
    scene.traverse((m) => { if (m.isInstancedMesh) m.dispose(); });
    land.geometry.dispose(); land.material.dispose();
    return cv;
  }
  return { bake, spot, dispose: () => { renderer.dispose(); renderer.forceContextLoss?.(); } };
}
