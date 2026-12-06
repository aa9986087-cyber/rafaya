  function makeDhow() { // the enemy's fishing ship
    const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: "#8a5a32", roughness: 0.8 }), wood2 = new THREE.MeshStandardMaterial({ color: "#6b4223", roughness: 0.85 }), cloth = new THREE.MeshStandardMaterial({ color: "#f1e6cf", roughness: 0.9, side: THREE.DoubleSide });
    extrudeUp(hullShape(2.2, 0.7, 0.4, 0.2), 0.42, wood, -0.12, g, 0.05); box(1.9, 0.04, 0.5, wood2, 0.05, 0.31, 0, g);
    cyl(0.03, 0.035, 1.9, wood2, -0.1, 1.2, 0, g, 8); const s = new THREE.Shape(); s.moveTo(-0.7, 0); s.lineTo(0.55, 0); s.lineTo(0.2, 1.4); s.closePath();
    const sail = mesh(new THREE.ShapeGeometry(s), cloth, -0.1, 0.45, 0.04, g); void sail; box(0.4, 0.22, 0.4, wood2, 0.6, 0.43, 0, g);
    g.userData.h = 2.3; return g;
  }
