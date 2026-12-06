  // ---------- the stage: sea, sky, the naval base, the two warships and their targets ----------
  const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), SEA = 0.1;
  const box3 = $("#stage"), R = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  R.setPixelRatio(Math.min(2, devicePixelRatio)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; box3.append(R.domElement);
  const scene = new THREE.Scene();
  const sky = document.createElement("canvas"); sky.width = 4; sky.height = 256; { const c = sky.getContext("2d"), g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, "#3d86c6"); g.addColorStop(0.55, "#9fd0ea"); g.addColorStop(1, "#f3e2c0"); c.fillStyle = g; c.fillRect(0, 0, 4, 256); }
  const skyT = new THREE.CanvasTexture(sky); skyT.colorSpace = THREE.SRGBColorSpace; scene.background = skyT; scene.fog = new THREE.Fog("#cfe3ee", 38, 95);
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 300);
  scene.add(new THREE.HemisphereLight("#dff1ff", "#c7a774", 1.25));
  const sun = new THREE.DirectionalLight("#fff2dc", 2.4); sun.position.set(14, 22, 8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 }); sun.shadow.bias = -0.0006; scene.add(sun, sun.target); sun.target.position.set(-2, 0, -8);
  // the sea: a gentle swell, deep blue out, turquoise along the quay
  const seaG = new THREE.PlaneGeometry(220, 220, 110, 110).rotateX(-Math.PI / 2), seaP = seaG.attributes.position, seaC = new Float32Array(seaP.count * 3);
  for (let i = 0; i < seaP.count; i++) { const z = seaP.getZ(i), k = Math.min(1, Math.max(0, (-z - 2) / 30)); const c = new THREE.Color("#3fc1c9").lerp(new THREE.Color("#145f8c"), k); seaC.set([c.r, c.g, c.b], i * 3); }
  seaG.setAttribute("color", new THREE.BufferAttribute(seaC, 3));
  const sea = new THREE.Mesh(seaG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.12, transparent: true, opacity: 0.93 }));
  sea.position.set(0, SEA, -60); sea.receiveShadow = true; scene.add(sea);
  const sand = new THREE.Mesh(new THREE.BoxGeometry(220, 1, 60), new THREE.MeshStandardMaterial({ color: "#dcc394", roughness: 1 })); sand.position.set(0, -0.2, 30.1); sand.receiveShadow = true; scene.add(sand);
  for (let i = 0; i < 14; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: i % 2 ? "#d7b985" : "#e2c99a", roughness: 1 })); d.scale.set(3 + (i * 7 % 5), 0.6 + (i % 3) * 0.3, 2 + (i % 4)); d.position.set(-40 + i * 6.5, 0.28, 9 + (i * 5 % 9)); d.receiveShadow = true; scene.add(d); }
  const base = makeNavalBase(); base.position.set(0, 0, 0); scene.add(base);
  const heading = (dx, dz) => Math.atan2(dz, -dx);
  const bs = makeBattleship(); bs.position.set(1.7, 0.02, -6.2); bs.rotation.y = heading(0, -1); scene.add(bs);
  const sub = makeSubmarine(); sub.position.set(-0.75, 0.06, -5.6); sub.rotation.y = heading(0, -1); scene.add(sub);
