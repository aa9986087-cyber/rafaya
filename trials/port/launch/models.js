  const NM = (() => {
    const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.3, ...o });
    return {
      hull: std("#7b8691", { roughness: 0.5, metalness: 0.35 }), hull2: std("#68727c"), deck: std("#4d555d", { roughness: 0.85, metalness: 0.1 }),
      red: std("#7e2a22", { roughness: 0.7 }), white: std("#e8ecef", { roughness: 0.45 }), dark: std("#2c3238", { roughness: 0.5 }),
      glass: std("#14202a", { roughness: 0.12, metalness: 0.7, emissive: new THREE.Color("#0c2230"), emissiveIntensity: 0.6 }),
      panel: std("#5b6670", { roughness: 0.4, metalness: 0.45 }), gun: std("#596169", { roughness: 0.45, metalness: 0.5 }),
      sub: std("#2a2f35", { roughness: 0.32, metalness: 0.25 }), subLine: std("#353b42", { roughness: 0.4 }),
      conc: std("#b9b4a8", { roughness: 0.95, metalness: 0 }), conc2: std("#8f8b82", { roughness: 0.95, metalness: 0 }),
      yellow: std("#e3b23c", { roughness: 0.6, metalness: 0 }), build: std("#d8d2c4", { roughness: 0.8, metalness: 0.05 }),
      green: std("#1f7a4a", { roughness: 0.7, metalness: 0, side: THREE.DoubleSide }),
      redL: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.4, 0.3), toneMapped: false }),
      greenL: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 5, 1), toneMapped: false }),
      lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5, 3), toneMapped: false })
    };
  })();
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent?.add(m); return m; };
  const box = (w, h, d, mat, x, y, z, p) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, p);
  const tbox = (w, h, d, mat, x, y, z, p, tx = 0.12, tz = 0.18) => { const g = new THREE.BoxGeometry(w, h, d), a = g.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) > 0) { a.setX(i, a.getX(i) * (1 - tx)); a.setZ(i, a.getZ(i) * (1 - tz)); } g.computeVertexNormals(); return mesh(g, mat, x, y, z, p); };
  const cyl = (r1, r2, h, mat, x, y, z, p, seg = 16) => mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat, x, y, z, p);
  function hullShape(L, W, bow = 0.32, stern = 0.12) {
    const s = new THREE.Shape(), a = -L / 2, b = L / 2, w = W / 2;
    s.moveTo(a, 0); s.quadraticCurveTo(a + L * bow * 0.55, w * 1.02, a + L * bow, w);
    s.lineTo(b - L * stern, w); s.quadraticCurveTo(b, w * 0.95, b, w * 0.55); s.lineTo(b, -w * 0.55);
    s.quadraticCurveTo(b, -w * 0.95, b - L * stern, -w); s.lineTo(a + L * bow, -w); s.quadraticCurveTo(a + L * bow * 0.55, -w * 1.02, a, 0);
    return s;
  }
  const extrudeUp = (shape, h, mat, y0, p, bevel = 0.025) => { // the shape on the ground (x, z), raised h from y0
    const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 18 });
    g.rotateX(Math.PI / 2); g.translate(0, y0 + h, 0); return mesh(g, mat, 0, 0, 0, p);
  };
  function labelPlane(text, w, h, color = "#f2f4f6") {
    const c = document.createElement("canvas"); c.width = 256; c.height = 128; const x = c.getContext("2d");
    x.fillStyle = color; x.font = "bold 92px Tajawal, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, 128, 70);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  }
  function vls(rows, cols, x, y, z, p) { // a deck of missile cells: the lids the Tomahawks leave from
    const g = new THREE.Group(); g.position.set(x, y, z); p.add(g);
    box(rows * 0.075 + 0.04, 0.03, cols * 0.075 + 0.04, NM.dark, 0, 0, 0, g);
    const lid = new THREE.BoxGeometry(0.06, 0.012, 0.06);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) mesh(lid, NM.panel, (i - (rows - 1) / 2) * 0.075, 0.02, (j - (cols - 1) / 2) * 0.075, g);
    return g;
  }
  function turret(x, y, p, back = false) {
    const t = new THREE.Group(); t.position.set(x, y, 0); if (back) t.rotation.y = Math.PI; p.add(t);
    cyl(0.13, 0.15, 0.05, NM.gun, 0, 0.025, 0, t, 24);
    const head = new THREE.Shape(); head.moveTo(-0.16, -0.1); head.lineTo(0.12, -0.12); head.lineTo(0.14, 0); head.lineTo(0.12, 0.12); head.lineTo(-0.16, 0.1); head.lineTo(-0.2, 0);
    const hm = extrudeUp(head, 0.1, NM.gun, 0.05, t, 0.015);
    const barrel = cyl(0.018, 0.024, 0.55, NM.dark, -0.42, 0.11, 0, t, 10); barrel.rotation.z = Math.PI / 2 - 0.06;
    cyl(0.03, 0.03, 0.06, NM.dark, -0.69, 0.125, 0, t, 10).rotation.z = Math.PI / 2;
    t.userData.head = hm; return t;
  }
  function ciws(x, y, z, p) {
    const g = new THREE.Group(); g.position.set(x, y, z); p.add(g);
    cyl(0.05, 0.06, 0.08, NM.white, 0, 0.04, 0, g); mesh(new THREE.SphereGeometry(0.055, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), NM.white, 0, 0.12, 0, g);
    cyl(0.008, 0.008, 0.14, NM.dark, -0.07, 0.09, 0, g, 6).rotation.z = Math.PI / 2; return g;
  }
  /** «البارجة»: a modern guided-missile battleship. */
  function makeBattleship() {
    const g = new THREE.Group(), L = 4.8, W = 0.74, s = hullShape(L, W, 0.36, 0.1);
    extrudeUp(s, 0.16, NM.red, -0.16, g, 0.02);                                  // below the waterline
    extrudeUp(s, 0.26, NM.hull, 0, g, 0.03);
    const bt = extrudeUp(s, 0.025, NM.dark, -0.005, g, 0.032); bt.scale.set(1.003, 1, 1.01);                                   // the grey hull
    const dk = new THREE.Mesh(new THREE.ShapeGeometry(s, 18).rotateX(Math.PI / 2), NM.deck); dk.scale.set(0.985, 1, 0.94); dk.position.y = 0.295; dk.receiveShadow = true; g.add(dk);
    const rail = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(s.getPoints(24).map((p) => new THREE.Vector3(p.x * 0.985, 0.34, p.y * 0.94))), new THREE.LineBasicMaterial({ color: "#dfe4e8" })); g.add(rail);
    // the bow: a raised forecastle and the anchors
    for (const z of [-1, 1]) box(0.07, 0.05, 0.02, NM.dark, -L / 2 + 0.5, 0.2, z * W * 0.42, g);
    // hull number on both bows
    for (const z of [-1, 1]) { const n = labelPlane("٩١", 0.34, 0.17); n.position.set(-L / 2 + 1.0, 0.16, z * (W / 2 + 0.035)); n.rotation.y = z > 0 ? 0 : Math.PI; g.add(n); }
    // the guns and the missile cells
    g.userData.gun = turret(-1.5, 0.33, g);
    g.userData.vls = [vls(4, 6, -0.95, 0.31, 0, g), vls(4, 6, 1.38, 0.31, 0, g)];
    turret(1.85, 0.33, g, true);
    // the superstructure, stepped like a modern destroyer's, with the radar panels
    tbox(1.55, 0.32, 0.64, NM.hull, 0.3, 0.46, 0, g, 0.06, 0.16); tbox(1.05, 0.3, 0.5, NM.hull2, 0.2, 0.77, 0, g, 0.1, 0.18); tbox(0.62, 0.2, 0.5, NM.hull, -0.02, 1.02, 0, g, 0.12, 0.14);
    const gl = box(0.02, 0.06, 0.4, NM.glass, -0.315, 1.05, 0, g); gl.rotation.z = -0.25;
    for (const z of [-1, 1]) { const w = box(0.18, 0.04, 0.16, NM.hull, -0.05, 0.99, z * 0.3, g); mesh(new THREE.SphereGeometry(0.022, 10, 8), z > 0 ? NM.greenL : NM.redL, -0.05, 1.02, z * 0.38, g); void w; }
    const spy = new THREE.CylinderGeometry(0.17, 0.17, 0.02, 8).rotateZ(Math.PI / 2);
    for (const [x, z, ry] of [[-0.31, 0, 0], [0.25, 0.235, Math.PI / 2], [0.25, -0.235, -Math.PI / 2]]) { const m = mesh(spy, NM.panel, x, 0.78, z, g); m.rotation.y = ry; m.rotation.z = ry ? 0 : 0.18; if (ry) m.rotation.x = ry > 0 ? -0.18 : 0.18; }
    // the mast with its radars
    const mast = new THREE.Group(); mast.position.set(0.25, 1.12, 0); g.add(mast);
    cyl(0.04, 0.07, 0.7, NM.white, 0, 0.35, 0, mast, 8); box(0.03, 0.03, 0.5, NM.white, 0, 0.5, 0, mast); box(0.03, 0.03, 0.34, NM.white, 0, 0.66, 0, mast);
    const radar = new THREE.Group(); radar.position.y = 0.76; mast.add(radar); box(0.05, 0.08, 0.38, NM.dark, 0, 0, 0, radar); box(0.02, 0.1, 0.42, NM.panel, 0.03, 0, 0, radar);
    mesh(new THREE.SphereGeometry(0.06, 14, 10), NM.white, 0, 0.88, 0, mast); mesh(new THREE.SphereGeometry(0.025, 8, 6), NM.lamp, 0, 0.95, 0, mast);
    g.userData.radar = radar;
    // the funnel and the aft hangar with its helicopter deck
    const fun = tbox(0.26, 0.3, 0.28, NM.hull2, 0.86, 1.03, 0, g, 0.2, 0.25); fun.rotation.z = -0.1; box(0.2, 0.03, 0.2, NM.dark, 0.9, 1.19, 0, g);
    tbox(0.45, 0.24, 0.56, NM.hull, 1.0, 0.42, 0, g, 0.08, 0.12);
    const pad = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.225, 40).rotateX(-Math.PI / 2), NM.white); pad.position.set(2.1, 0.305, 0); g.add(pad);
    box(0.02, 0.003, 0.18, NM.white, 2.04, 0.305, 0, g); box(0.02, 0.003, 0.18, NM.white, 2.16, 0.305, 0, g); box(0.12, 0.003, 0.02, NM.white, 2.1, 0.305, 0, g);
    ciws(-0.35, 1.12, 0, g); ciws(1.12, 0.54, 0.16, g);
    // the ensign: a plain green pennant at the stern
    cyl(0.008, 0.008, 0.5, NM.white, 2.33, 0.55, 0, g, 6);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.17), NM.green); flag.position.set(2.48, 0.7, 0); g.add(flag); g.userData.flag = flag;
    g.userData.L = L; g.userData.h = 1.6; return g;
  }
  /** «الغواصة»: a long black attack submarine; surfaced, half her hull shows. */
  function makeSubmarine() {
    const g = new THREE.Group(), L = 3.9, R = 0.25;
    const body = mesh(new THREE.CapsuleGeometry(R, L - 2 * R, 10, 28).rotateZ(Math.PI / 2), NM.sub, 0, 0, 0, g); body.scale.set(1, 1, 0.96);
    for (let i = 0; i < 7; i++) { const r = mesh(new THREE.TorusGeometry(R * 1.001, 0.0025, 6, 40).rotateY(Math.PI / 2), NM.subLine, -1.4 + i * 0.45, 0, 0, g); void r; }
    box(L * 0.62, 0.03, 0.2, NM.sub, -0.15, R - 0.005, 0, g);
    // the sail (fin), streamlined, with its planes and masts
    const sail = new THREE.Shape(); sail.moveTo(-0.32, 0); sail.quadraticCurveTo(-0.3, 0.085, 0, 0.08); sail.quadraticCurveTo(0.26, 0.06, 0.34, 0); sail.quadraticCurveTo(0.26, -0.06, 0, -0.08); sail.quadraticCurveTo(-0.3, -0.085, -0.32, 0);
    const sm = extrudeUp(sail, 0.44, NM.sub, R - 0.05, g, 0.02); sm.position.x = -0.75;
    box(0.16, 0.012, 0.62, NM.sub, -0.8, R + 0.24, 0, g);
    for (const [x, h] of [[-0.82, 0.22], [-0.72, 0.3], [-0.62, 0.16]]) cyl(0.012, 0.016, h, NM.subLine, x, R + 0.4 + h / 2, 0, g, 8);
    mesh(new THREE.SphereGeometry(0.018, 8, 6), NM.redL, -0.72, R + 0.72, 0, g);
    // the missile hatches before the sail
    const hatch = new THREE.CylinderGeometry(0.035, 0.035, 0.01, 16);
    for (let i = 0; i < 6; i++) for (const z of [-0.05, 0.05]) mesh(hatch, NM.subLine, -1.25 + i * 0.07, R + 0.012, z, g);
    // the tail: a cross of fins and a shrouded propeller
    const tail = new THREE.Group(); tail.position.x = L / 2 - 0.42; g.add(tail);
    const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(0.28, 0); fin.lineTo(0.3, 0.26); fin.lineTo(0.12, 0.26); fin.lineTo(0, 0);
    for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.ExtrudeGeometry(fin, { depth: 0.018, bevelEnabled: false }), NM.sub); f.geometry.translate(0, 0.1, -0.009); f.rotation.x = k * Math.PI / 2; f.castShadow = true; tail.add(f); }
    const prop = new THREE.Group(); prop.position.x = L / 2 - 0.02; g.add(prop);
    mesh(new THREE.TorusGeometry(0.11, 0.018, 8, 28).rotateY(Math.PI / 2), NM.sub, 0, 0, 0, prop);
    for (let k = 0; k < 7; k++) { const b = box(0.012, 0.09, 0.03, NM.dark, 0, 0.05, 0, null); const piv = new THREE.Group(); piv.rotation.x = k * Math.PI * 2 / 7; b.rotation.y = 0.5; piv.add(b); prop.add(piv); }
    g.userData.prop = prop; g.userData.L = L; g.userData.h = 0.75; g.userData.R = R;
    return g;
  }
  /** The naval base: a concrete quay, a long pier between the two warships, the command building with its radar,
   *  a hangar, the floodlights and the flag. Built at the ships' own scale, beside the fishing port. */
  function makeNavalBase() {
    const g = new THREE.Group(), q = 0.3;
    box(10, 0.5, 1.8, NM.conc, 0, q - 0.25, -0.55, g);                               // the quay
    box(10, 0.04, 0.06, NM.yellow, 0, q + 0.02, -1.42, g);
    const pier = new THREE.Group(); pier.position.set(0.4, 0, -1.4); g.add(pier);
    box(1.3, 0.5, 8.2, NM.conc, 0, q - 0.25, -4.1, pier);
    for (const x of [-0.6, 0.6]) box(0.05, 0.04, 8.2, NM.yellow, x, q + 0.02, -4.1, pier);
    for (let z = -0.6; z > -8; z -= 1.1) { for (const x of [-0.56, 0.56]) cyl(0.04, 0.05, 0.1, NM.dark, x, q + 0.05, z, pier, 10); box(1.32, 0.6, 0.12, NM.conc2, 0, -0.1, z - 0.5, pier); }
    for (const z of [-2.5, -6.5]) { cyl(0.025, 0.03, 0.9, NM.dark, 0, q + 0.45, z, pier, 8); mesh(new THREE.SphereGeometry(0.06, 10, 8), NM.lamp, 0, q + 0.92, z, pier); }
    // the command building and its radar
    const hq = new THREE.Group(); hq.position.set(-2.6, q, 1.1); g.add(hq);
    box(2.6, 0.9, 1.4, NM.build, 0, 0.45, 0, hq); box(2.64, 0.06, 1.44, NM.conc2, 0, 0.92, 0, hq);
    for (const y of [0.3, 0.62]) box(2.3, 0.12, 0.02, NM.glass, 0, y, -0.71, hq);
    box(0.8, 0.7, 0.8, NM.build, 0.6, 1.3, 0, hq); box(0.82, 0.14, 0.82, NM.glass, 0.6, 1.5, 0, hq);
    const dome = mesh(new THREE.SphereGeometry(0.32, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), NM.white, -0.6, 0.95, 0, hq); void dome;
    const rm = new THREE.Group(); rm.position.set(0.6, 1.66, 0); hq.add(rm); cyl(0.03, 0.04, 0.5, NM.white, 0, 0.25, 0, rm, 8);
    const rad = new THREE.Group(); rad.position.y = 0.52; rm.add(rad); box(0.06, 0.1, 0.6, NM.dark, 0, 0, 0, rad); g.userData.radar = rad;
    cyl(0.015, 0.015, 1.3, NM.white, 1.1, 0.65, -0.5, hq, 6);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.28), NM.green); flag.position.set(1.33, 1.15, -0.5); hq.add(flag); g.userData.flag = flag;
    const sign = labelPlane("الميناء الحربي", 1.8, 0.45, "#1d2a35"); sign.position.set(0, 0.78, -0.72); sign.rotation.y = Math.PI; hq.add(sign);
    // the hangar with a round roof
    const hg = new THREE.Group(); hg.position.set(2.8, q, 1.15); g.add(hg);
    box(2.2, 0.5, 1.3, NM.build, 0, 0.25, 0, hg);
    const roof = mesh(new THREE.CylinderGeometry(0.65, 0.65, 2.2, 24, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), NM.hull2, 0, 0.5, 0, hg); 
    box(1.2, 0.42, 0.02, NM.dark, 0, 0.22, -0.66, hg);
    // a coastal battery of missile tubes and the floodlights along the quay
    const bat = new THREE.Group(); bat.position.set(-4.3, q, -0.8); g.add(bat);
    box(0.7, 0.18, 0.4, NM.gun, 0, 0.09, 0, bat); for (const z of [-0.1, 0.1]) { const t = cyl(0.07, 0.07, 0.7, NM.panel, 0, 0.3, z, bat, 12); t.rotation.z = -Math.PI / 2 + 0.5; }
    for (const x of [-4.6, -1, 2, 4.6]) { cyl(0.025, 0.035, 1.3, NM.dark, x, q + 0.65, -1.3, g, 8); box(0.2, 0.08, 0.12, NM.dark, x, q + 1.32, -1.25, g); box(0.16, 0.05, 0.02, NM.lamp, x, q + 1.3, -1.32, g); }
    return g;
  }
