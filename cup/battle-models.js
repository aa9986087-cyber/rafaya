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
