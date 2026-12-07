  // ---------- the enemy's city: far from yours, on its own coast (the owner: «ليه المدينة طلعت بجنبي؟») ----------
  let FOE = "بو سلطان"; const E = V(400, 0, 0), tags = { city: $("#tagCity"), bs: $("#tagBs"), sub: $("#tagSub") };
  let foeGround = null;
  { const s2 = new THREE.Mesh(seaG, sea.material); s2.position.set(E.x, SEA, -60); s2.receiveShadow = true; scene.add(s2);
    foeGround = sand.clone(); foeGround.position.x = E.x; scene.add(foeGround); }
  let foe = null, foeShips = [], foeHouses = [];
  const shipTags = [];
  function makeFoe() {
    if (foe) scene.remove(foe); foe = new THREE.Group(); foe.position.copy(E); scene.add(foe); foeHouses = []; foeShips = [];
    const tone = ["#efe4cf", "#e6d6b8", "#f4ede0", "#dcc7a4"], rand = ((s) => () => (s = s * 16807 % 2147483647) / 2147483647)(7);
    box(22, 0.42, 1.6, NM.conc, 0, 0.12, 0.6, foe);                                                    // the sea wall
    box(1.2, 0.36, 4.2, NM.conc, -3, 0.12, -1.6, foe); box(1.2, 0.36, 3.4, NM.conc, 4, 0.12, -1.2, foe);   // two jetties
    for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) {
      if (r === 1 && (c === 3 || c === 4)) continue; // the square
      const w = 0.9 + rand() * 0.6, h = 0.45 + rand() * (r ? 1.2 : 0.7), d = 0.9 + rand() * 0.5, x = -8.4 + c * 2.4 + (rand() - 0.5) * 0.4, z = 2.6 + r * 2.3;
      const mat = new THREE.MeshStandardMaterial({ color: tone[(r + c) % 4], roughness: 0.9 });
      const b = new THREE.Group(); b.position.set(x, 0.3, z); foe.add(b); box(w, h, d, mat, 0, h / 2, 0, b); box(w + 0.08, 0.06, d + 0.08, NM.conc2, 0, h + 0.03, 0, b);
      for (let k = 0; k < Math.floor(h / 0.35); k++) box(w * 0.7, 0.07, 0.01, NM.glass, 0, 0.22 + k * 0.33, -d / 2 - 0.005, b);
      b.userData = { mat }; foeHouses.push(b);
    }
    const mq = new THREE.Group(); mq.position.set(0.1, 0.3, 4.9); foe.add(mq); const white = new THREE.MeshStandardMaterial({ color: "#f7f3ea", roughness: 0.8 });
    box(2, 0.7, 2, white, 0, 0.35, 0, mq); mesh(new THREE.SphereGeometry(0.62, 22, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#3b8d6e", roughness: 0.5, metalness: 0.2 }), 0, 0.7, 0, mq);
    cyl(0.12, 0.15, 2.2, white, 1.2, 1.1, 0.9, mq, 10); mesh(new THREE.ConeGeometry(0.15, 0.35, 10), white, 1.2, 2.37, 0.9, mq); mq.userData.mosque = true; // never hit (the game spares mosques)
    for (let i = 0; i < 7; i++) { const p = new THREE.Group(); p.position.set(-10 + i * 3.4, 0.3, 1.7 + (i % 2) * 0.3); foe.add(p); const tr = cyl(0.06, 0.09, 1.3, new THREE.MeshStandardMaterial({ color: "#8a6a45" }), 0, 0.65, 0, p, 6); tr.rotation.z = 0.08;
      for (let k = 0; k < 6; k++) { const l = box(0.7, 0.03, 0.16, new THREE.MeshStandardMaterial({ color: "#3f8a3a" }), 0.3, 1.3, 0, null); const q = new THREE.Group(); q.position.y = 0; q.rotation.y = k * 1.05; l.rotation.z = -0.35; q.add(l); p.add(q); } }
    const fl = new THREE.Group(); fl.position.set(8.8, 0.3, 1); foe.add(fl); cyl(0.03, 0.03, 2, NM.dark, 0, 1, 0, fl, 6); box(0.6, 0.38, 0.02, new THREE.MeshStandardMaterial({ color: "#b23a2e", side: THREE.DoubleSide }), 0.31, 1.78, 0, fl);
    const names = ["سفينة شراعية", "لنش صيد", "سنبوك"];
    [[-6.5, -6.2, 1], [0.8, -9, 1.15], [6, -5.8, 0.85]].forEach(([x, z, sc], i) => {
      const g = makeDhow(); g.scale.setScalar(sc); g.position.set(E.x + x, 0.02, z); g.rotation.y = heading(i % 2 ? -1 : 1, 0.25); scene.add(g); g.userData.name = names[i]; g.userData.load = 120 + i * 85; foeShips.push(g);
      const t = shipTags[i] || (shipTags[i] = Object.assign(document.createElement("span"), { className: "tag enemy" })); document.body.append(t); t.textContent = `${names[i]} · ${g.userData.load} سمكة`; t.dataset.on = 1;
    });
    tags.city.textContent = `مدينة «${FOE}»`; tags.city.dataset.on = 1;
  }
  const foeAnchor = new THREE.Object3D(); foeAnchor.position.set(E.x, 0, 7); scene.add(foeAnchor);
  /** the blast: inside `core` it flattens, out to `r` it breaks and blackens (the mosque stays) */
  function crumble(p, r, core = r) {
    for (const b of foeHouses) { const w = b.getWorldPosition(V(0, 0, 0)), d = Math.hypot(w.x - p.x, w.z - p.z); if (d > r || b.userData.down) continue;
      const full = d <= core; if (!full && b.userData.hurt) continue; const s0 = b.scale.y, s1 = full ? 0.22 : 0.62, tilt = (w.x - p.x) * (full ? 0.04 : 0.02), m = b.userData.mat; let k0 = 0;
      if (full) b.userData.down = true; else b.userData.hurt = true;
      anim(full ? 0.9 : 0.7, (k) => { b.scale.y = s0 + (s1 - s0) * k * k; b.rotation.z = tilt * k; if (k > 0.3 && k0 <= 0.3) m.color.lerp(new THREE.Color("#4a3f35"), full ? 0.7 : 0.4); k0 = k; }); }
  }
  /** how many go down and how many break */
  const blastCount = (p, r, core) => { let a = 0, b = 0; for (const h of foeHouses) { const w = h.getWorldPosition(V(0, 0, 0)), d = Math.hypot(w.x - p.x, w.z - p.z); if (d <= core) a++; else if (d <= r) b++; } return [a, b]; };
  /** the burnt ground the blast leaves */
  function scorch(p, r) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#241e1a", transparent: true, opacity: 0, depthWrite: false })); m.position.set(p.x - E.x, 0.305, p.z - E.z); m.renderOrder = 1; foe.add(m); anim(0.6, (k) => { m.material.opacity = 0.7 * k; }); }
