  function makeCruise(wingsOut = false) {
    const m = new THREE.Group(), white = NM.white, dark = NM.dark;
    const body = cyl(0.034, 0.034, 0.56, white, 0, 0, 0, m, 14);
    mesh(new THREE.SphereGeometry(0.034, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2.2, 1), white, 0, 0.28, 0, m);
    box(0.004, 0.03, 0.12, NM.panel, 0, 0.05, 0, m);
    const booster = new THREE.Group(); booster.position.y = -0.36; m.add(booster);
    cyl(0.036, 0.04, 0.16, dark, 0, 0, 0, booster, 14); cyl(0.028, 0.034, 0.03, NM.gun, 0, -0.095, 0, booster, 12);
    const wings = new THREE.Group(); wings.position.y = 0.04; m.add(wings); box(0.42, 0.05, 0.008, white, 0, 0, 0, wings);
    const fins = new THREE.Group(); fins.position.y = -0.24; m.add(fins); for (let k = 0; k < 4; k++) { const f = box(0.1, 0.05, 0.006, white, 0.05, 0, 0, null); const p = new THREE.Group(); p.rotation.y = k * Math.PI / 2; p.add(f); fins.add(p); }
    wings.scale.x = wingsOut ? 1 : 0.02; fins.scale.setScalar(wingsOut ? 1 : 0.02);
    m.userData = { booster, wings, fins, body }; return m;
  }
  function makeTarget() {
    const g = new THREE.Group(), sand = new THREE.MeshStandardMaterial({ color: "#d9c08f", roughness: 1 }), wall = new THREE.MeshStandardMaterial({ color: "#e9dcc3", roughness: 0.9 });
    cyl(2.3, 2.6, 0.4, sand, 0, 0, 0, g, 28); box(3, 0.1, 0.5, NM.conc, 0, 0.2, 2.2, g);
    for (const [x, z, w, h] of [[-0.9, -0.5, 0.7, 0.55], [0.2, -0.9, 0.6, 0.8], [0.9, 0.1, 0.7, 0.45], [-0.3, 0.6, 0.8, 0.4], [-1.3, 0.5, 0.45, 0.35], [0.6, 0.9, 0.5, 0.6]]) { box(w, h, w * 0.8, wall, x, 0.2 + h / 2, z, g); box(w + 0.06, 0.04, w * 0.8 + 0.06, NM.conc2, x, 0.2 + h + 0.02, z, g); }
    cyl(0.12, 0.16, 1.3, wall, -0.2, 0.85, 0.05, g, 10); mesh(new THREE.SphereGeometry(0.2, 14, 10), wall, -0.2, 1.55, 0.05, g);
    cyl(0.012, 0.012, 0.7, NM.dark, 1.4, 0.55, -0.4, g, 6); box(0.26, 0.16, 0.01, new THREE.MeshStandardMaterial({ color: "#b23a2e" }), 1.53, 0.82, -0.4, g);
    g.userData.h = 1.9; return g;
  }
