  // ---------- the camera: drag to turn, pinch or wheel to zoom; a tap picks the target; it follows the missile ----------
  const view = { t: V(0.4, 0.6, -6.5), yaw: 0.62, pitch: 0.48, dist: 17 }, want = { ...view, t: view.t.clone() };
  let userT = 0, onTap = null;
  function placeCam() {
    const s = fx.shakeT > 0 ? fx.shakeA * (fx.shakeT / fx.shakeD) : 0, j = V((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    cam.position.set(view.t.x + Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist, view.t.y + Math.sin(view.pitch) * view.dist, view.t.z + Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist).add(j); cam.lookAt(view.t.clone().add(j));
  }
  const shot = (t, dist, yaw, pitch) => { want.t.copy(t); if (dist) want.dist = dist; if (yaw != null) want.yaw = yaw; if (pitch != null) want.pitch = pitch; };
  const snap = () => { view.t.copy(want.t); Object.assign(view, { yaw: want.yaw, pitch: want.pitch, dist: want.dist }); };
  const follow = (p, k = 0.12) => want.t.lerp(p, k);
  { let p0 = null, d0 = 0, down = null; const pts = new Map(), el = R.domElement;
    el.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); p0 = [e.clientX, e.clientY]; down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; if (pts.size === 2) { down = null; const [a, b] = [...pts.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    el.addEventListener("pointermove", (e) => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.moved = true; if (down && !down.moved) return; userT = 2.5;
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); want.dist = Math.min(40, Math.max(5, want.dist * d0 / d)); d0 = d; return; }
      want.yaw -= (e.clientX - p0[0]) * 0.006; want.pitch = Math.min(1.3, Math.max(0.12, want.pitch + (e.clientY - p0[1]) * 0.004)); p0 = [e.clientX, e.clientY]; });
    const up = (e) => { pts.delete(e.pointerId); if (down && !down.moved && performance.now() - down.t < 450 && onTap) { const r = el.getBoundingClientRect(); onTap(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1)); } down = null; };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", (e) => { pts.delete(e.pointerId); down = null; });
    el.addEventListener("wheel", (e) => { e.preventDefault(); want.dist = Math.min(40, Math.max(5, want.dist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false }); }
  // a cut between your sea and theirs: a quick fade, like the game's flight between towns
  const veil = $("#veil");
  let ending = false;
  function seaHandoff() {
    if (ending) return;
    ending = true; say("");
    veil.classList.add("on");
    setTimeout(() => post({ t: "end" }), 300);
  }
  const cut = (fn) => new Promise((res) => { veil.classList.add("on"); setTimeout(() => { fn(); snap(); veil.classList.remove("on"); res(); }, 380); });

  // ---------- the timeline ----------
  let speed = 1; const anims = [];
  const anim = (dur, fn, end) => { const a = { t: 0, dur, fn, end }; anims.push(a); return a; };
  const wait = (s) => new Promise((r) => anim(s, () => {}, r));
  const say = (t) => { const c = $("#cap"); c.textContent = t; c.hidden = !t; };
  const aim = (m, dir) => { if (dir.lengthSq() > 1e-8) m.quaternion.setFromUnitVectors(UP, dir.clone().normalize()); };
  const FROM = V(-0.62, 0, -1).normalize(); // the way out of your harbour (their town is far off that way)

  /** توماهوك: launched in your sea, then a cut to their town where it comes in low, pops up and dives on the spot you picked. */
  function tomaLaunch(tgt) { return new Promise((done) => {
    const ship = tgt instanceof THREE.Vector3 ? null : tgt, T = ship ? ship.position.clone().setY(0.45) : tgt; // a place in the town, or one of his ships
    const lid = bs.userData.vls[0].children[9], C = lid.getWorldPosition(V(0, 0, 0)); lid.visible = false;
    let dir = FROM.clone(), rec = null, boom = false, jumped = false, jt = -1, ic = null, downed = false; const caught = globalThis.__catch ?? Math.random() < RATE.bs[DEF];
    const m = makeCruise(); scene.add(m); m.position.copy(C).setY(C.y - 0.3);
    const P1 = C.clone().setY(C.y + 4.2), P3 = C.clone().add(dir.clone().multiplyScalar(9)).setY(C.y + 3.6), P2 = C.clone().add(dir.clone().multiplyScalar(2.5)).setY(C.y + 6.4);
    const bez = (a, b, c, t) => a.clone().multiplyScalar((1 - t) * (1 - t)).add(b.clone().multiplyScalar(2 * t * (1 - t))).add(c.clone().multiplyScalar(t * t));
    shot(C.clone().setY(1.4), cam.aspect < .75 ? 9 : 7.8, 1.2, 0.16); if (!AUTO) snap(); say("١. ينفتح غطا الخلية، ودفعة غاز ترمي الصاروخ برا"); sfx.pop();
    let last = m.position.clone(), t = 0, sm = 0, lit = false, sep = null, st = 1;
    for (let i = 0; i < 12; i++) puff(C.clone().add(V((Math.random() - 0.5) * 0.3, 0.05, (Math.random() - 0.5) * 0.3)), { size: 0.45, life: 1.6, alpha: 0.9, grow: 2, v: V((Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.4, (Math.random() - 0.5) * 1.2) });
    rec = anim(60, (k, dt) => {
      t += dt;
      if (t < 0.32) { const e = 1 - Math.pow(1 - t / 0.32, 2); m.position.copy(C).setY(C.y - 0.3 + e * 0.95); aim(m, UP); }
      else if (t < 1.5) {
        if (!lit) { lit = true; fx.emit("flash", m.position.clone(), { size: 2.2, life: 0.3 }); fx.flashLight(m.position, 25); fx.shake(0.08, 0.5); sfx.ignite(); say("٢. يشتعل المحرك الأول بعد ما يطلع، ويصعد عمودي في سحابة بيضا");
          for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; puff(C.clone().setY(C.y + 0.15), { size: 0.55, life: 3.4, alpha: 0.95, grow: 2.6, drag: 0.35, v: V(Math.cos(a) * 2.4, 0.25, Math.sin(a) * 2.4) }); } }
        const e = (t - 0.32) / 1.18, H = P1.y - C.y - 0.65; m.position.copy(C).setY(C.y + 0.65 + H * (e * e * 0.6 + e * 0.4)); aim(m, UP); want.t.copy(m.position).setY(.75*m.position.y+.41); want.pitch=.16-.19*e;
      } else if (t < 3.0) { if (st === 1) { st = 2; say("٣. ينعطف باتجاه مدينة الخصم"); } const e = (t - 1.5) / 1.5; m.position.copy(bez(P1, P2, P3, e)); aim(m, m.position.clone().sub(last)); want.t.copy(m.position).addScaledVector(dir,.8+e); want.yaw=1.2-.85*e; want.pitch=-.03+.21*e; }
      else {
        if (!sep) { sep = m.userData.booster; const wp = sep.getWorldPosition(V(0, 0, 0)); m.remove(sep); scene.add(sep); sep.position.copy(wp); sep.quaternion.copy(m.quaternion); sep.userData.v = dir.clone().multiplyScalar(1.2).setY(0.6); fx.emit("flash", wp, { size: 0.5, life: 0.15 }); say("٤. يطيح المحرك الأول بالبحر، وتنفتح الأجنحة والزعانف"); sfx.whoosh(); shot(m.position, 12, null, 0.36); }
        const w = Math.min(1, (t - 3.0) / 0.35); m.userData.wings.scale.x = 0.02 + 0.98 * w; m.userData.fins.scale.setScalar(0.02 + 0.98 * w);
        if (t > 4.55 && AUTO) seaHandoff();
        if (t > 4.9 && !jumped && AUTO) { rec.t = rec.dur; return; } // in the game: it leaves this sea, the next film flies it into his real town
        if (t > 4.9 && !jumped) { jumped = true; say("٥. يطير واطي جدًا ويتعرّج فوق البحر، عشان دفاعهم ما يمسكه");
          cut(() => { jt = t; dir = T.clone().sub(E.clone().add(V(-16, 0, -22))).setY(0).normalize(); m.position.copy(T).addScaledVector(dir, -21).setY(0.72); last.copy(m.position).addScaledVector(dir, -0.1); shot(m.position.clone().addScaledVector(dir, 4).setY(0.8), 11, Math.atan2(-dir.x, -dir.z) + 0.9, 0.3); }); }
        const to = T.clone().setY(T.y + 0.3).sub(m.position), hd = Math.hypot(to.x, to.z), sp = Math.min(9, 5 + (t - 3) * 3);
        let v; if (!jumped) { v = dir.clone().multiplyScalar(sp); v.y = (1.3 - m.position.y) * 2; }
        else if (hd > 2.2) { const alt = hd > 5.5 ? 0.72 : 0.72 + (5.5 - hd) / 3.3 * 1.7, fw = to.clone().setY(0).normalize(); v = fw.clone().multiplyScalar(sp); if (hd > 5.5) v.addScaledVector(V(-fw.z, 0, fw.x), Math.cos((t - jt) * 6.5) * sp * 0.6); v.y = (alt - m.position.y) * 2.5; if (hd < 5.5 && st === 2) { st = 4; say("٦. قرب الهدف يرتفع ثم ينقض عليه"); } }
        else v = to.clone().normalize().multiplyScalar(sp * 1.15);
        m.position.addScaledVector(v, dt); aim(m, m.position.clone().sub(last)); if (!boom) { if (ic?.o.parent) { follow(m.position.clone().lerp(ic.o.position, 0.5), 0.12); want.dist += (15 - want.dist) * 0.05; want.pitch += (0.4 - want.pitch) * 0.05; } else if (jumped) follow(m.position.clone().lerp(T, .35), .08);
          else { want.t.copy(m.position).addScaledVector(dir, sp*.32); want.pitch=.12; want.dist=6.8; } }
        if (jumped && jt >= 0 && !boom && (to.length() < 0.35 || (hd < 1 && m.position.y < T.y + 0.3))) { boom = true; m.visible = false; fx.explode(T.clone().setY(T.y + (ship ? 0.1 : 0.4)), 2.7, !!ship); fx.flashLight(T, 120); fx.shake(0.3, 1.1); shot(T.clone().setY(0.8), 13, null, 0.6); sfx.boom(1.4); sfx.thump(1);
          if (ship) { burnShip(ship); say(`💥 توماهوك ضرب «${ship.userData.name}»: ضرر شديد، احترق نص صيدها`); } else { crumble(T, BLAST); scorch(T, BLAST * 0.75); say(`💥 توماهوك مسح اللي داخل الدائرة في مدينة «${FOE}»`); } rec.t = rec.dur - 0.01; }
      }
      // their air defence fires once, aims where the missile is heading, and misses it (it weaves and flies low)
      if (jt >= 0 && !ic && t - jt > 0.3 && !boom) { const fw = T.clone().sub(m.position).setY(0).normalize(), P = m.position.clone().addScaledVector(fw, 6.6).addScaledVector(V(-fw.z, 0, fw.x), -Math.sin((t - jt + 0.75) * 6.5) * 1.6).setY(1.9);
        ic = { o: makeInterceptor(), a: AD.clone().setY(0.9), b: P, c: AD.clone().lerp(P, 0.5).setY(4.2), t: 0, last: AD.clone() }; scene.add(ic.o); fx.emit("flash", ic.a, { size: 1, life: 0.2 }); sfx.pop(); say("🛡 دفاعهم الجوي أطلق صاروخ اعتراض…"); for (let i = 0; i < 8; i++) puff(ic.a, { size: 0.35, life: 1.6, grow: 2, v: V((Math.random() - 0.5) * 1.2, 0.3, (Math.random() - 0.5) * 1.2) }); }
      if (ic && ic.o.parent) { ic.t += dt; const e = Math.min(1, ic.t / 0.75), p = ic.a.clone().multiplyScalar((1 - e) * (1 - e)).add(ic.c.clone().multiplyScalar(2 * e * (1 - e))).add(ic.b.clone().multiplyScalar(e * e));
        if (caught && !boom) ic.b.lerp(m.position, 0.3); ic.o.position.copy(p); aim(ic.o, p.clone().sub(ic.last)); fx.emit("flame", p, { size: 0.22, life: 0.1 }); puff(p, { size: 0.16, life: 1.4, color: "#f2f2f2", alpha: 0.6, grow: 1.6 }); ic.last.copy(p);
        if (e >= 1) { scene.remove(ic.o); if (caught) { downed = boom = true; m.visible = false; fx.explode(m.position.clone(), 1); sfx.boom(0.8); shot(m.position, 12, null, 0.35); say("🛡 اعترضوه! صاروخ دفاعهم صاد التوماهوك قبل يوصل"); rec.t = rec.dur - 0.01; } else { fx.explode(p, 0.45); sfx.boom(0.4); say("✗ صاروخ الاعتراض فاته! توماهوك يتعرّج وواطي، صعب يمسكونه"); } } }
      if (sep && sep.parent) { const v = sep.userData.v; v.y -= 9 * dt; sep.position.addScaledVector(v, dt); sep.rotation.x += dt * 6; sep.rotation.z += dt * 4; if (sep.position.y < SEA + 0.05) { splashAt(sep.position, 10, 1.4); sfx.splash(); scene.remove(sep); } }
      if ((sm -= dt) <= 0 && t > 0.32 && !boom) {
        const tail = m.position.clone().add(m.position.clone().sub(last).normalize().multiplyScalar(-0.45));
        if (!sep) { sm = 0.018; fx.emit("flame", tail, { size: 0.55 }); fx.emit("fire", tail, { size: 0.3, life: 0.25 }); puff(tail, { size: 0.42, life: 3, alpha: 0.85, grow: 2.4, v: V((Math.random() - 0.5) * 0.3, 0.05, (Math.random() - 0.5) * 0.3) }); }
        else { sm = 0.05; fx.emit("flame", tail, { size: 0.18, life: 0.08 }); puff(tail, { size: 0.12, life: 0.9, color: "#e2e2e2", alpha: 0.35, grow: 1.3 }); }
      }
      last.copy(m.position);
    }, () => { scene.remove(m); if (sep?.parent) scene.remove(sep); if (ic?.o.parent) scene.remove(ic.o); lid.visible = true; done(!downed); });
  }); }

  /** the ballistic missile: a white body with black bands, a pointed nose and four small fins (no wings) */
  function makeBallistic() {
    const g = new THREE.Group(), white = new THREE.MeshStandardMaterial({ color: "#eceee9", roughness: 0.45, metalness: 0.2 });
    cyl(0.09, 0.09, 1, white, 0, 0, 0, g, 18); cyl(0.092, 0.092, 0.07, NM.dark, 0, 0.28, 0, g, 18); cyl(0.092, 0.092, 0.07, NM.dark, 0, -0.18, 0, g, 18);
    mesh(new THREE.ConeGeometry(0.09, 0.32, 18), white, 0, 0.66, 0, g); cyl(0.07, 0.095, 0.08, NM.dark, 0, -0.54, 0, g, 18);
    for (let i = 0; i < 4; i++) { const q = new THREE.Group(); q.rotation.y = i * Math.PI / 2; box(0.008, 0.17, 0.12, NM.dark, 0, -0.42, 0.13, q); g.add(q); }
    return g;
  }

  /** الكاسر (ballistic, the owner 6 Dec): the submarine fires from a vertical tube under water; the missile breaks the
   *  surface standing up, lights above the sea, climbs out of sight; a cut, and its warhead falls almost straight down on the target. */
  function kasirLaunch(ship) { return new Promise((done) => {
    const isShip = !(ship instanceof THREE.Vector3), nm = isShip ? `«${ship.userData.name}»` : "الهدف";
    const y0 = sub.position.y, H = sub.position.clone().addScaledVector(FROM, 0.3).setY(SEA), lean = FROM.clone();
    shot(H.clone().setY(.78), cam.aspect < .75 ? 10 : 8.4, -2.1, .29); if (!AUTO) snap(); say("١. الغواصة تغوص تحت الماء");
    let split = false, kic = null; const caught = globalThis.__catch ?? Math.random() < RATE.sub[DEF]; let t = 0, bub = 0, m = null, st = 0, sm = 0, jumped = false, hitDone = false, rv = null, t2 = 0, S2 = null, T = null, sp = 0, ang = 0, e0 = 0;
    const last = V(0, 0, 0);
    /** the missile opens over the target and lets go of its bomblets: they spread over the whole circle and go off one after another */
    function scatter(P, dn) {
      say(`٧. ينفتح الصاروخ فوق ${nm}، ويرمي قنابله الصغيرة على كل المنطقة`); sfx.pop(); fx.emit("flash", P, { size: 2.6, life: 0.3 }); fx.flashLight(P, 40);
      for (let i = 0; i < 14; i++) puff(P.clone().add(V((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6)), { size: 0.4, life: 2.4, color: "#e8e2d8", alpha: 0.85, grow: 2.2, drag: 0.4, v: V((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 2) });
      shot(T.clone().setY(1.2), isShip ? 20 : (innerWidth < 560 ? 27 : 23), null, 0.68);
      // the two halves of the shell fall away, tumbling
      for (const sgn of [1, -1]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.9, 14, 1, true, sgn > 0 ? 0 : Math.PI, Math.PI), new THREE.MeshStandardMaterial({ color: "#eceee9", roughness: 0.5, side: THREE.DoubleSide })); h.position.copy(P); scene.add(h);
        const v = V(sgn * 1.6, 0.4, (Math.random() - 0.5) * 0.8); anim(2.2, (k, dt) => { v.y -= 6 * dt; h.position.addScaledVector(v, dt); h.rotation.x += dt * 5 * sgn; h.rotation.z += dt * 3; }, () => scene.remove(h)); }
      const R = isShip ? 2.6 : KBLAST, N = isShip ? 12 : 22, bmat = new THREE.MeshStandardMaterial({ color: "#4a4d45", roughness: 0.6, metalness: 0.4 });
      let left = N;
      for (let i = 0; i < N; i++) {
        const r = R * Math.sqrt((i + 0.5) / N) * (0.85 + Math.random() * 0.15), a = i * 2.4 + Math.random() * 0.4, q = T.clone().add(V(Math.cos(a) * r, 0, Math.sin(a) * r)).setY(isShip ? SEA + 0.1 : 0.32);
        const b = new THREE.Group(); cyl(0.035, 0.035, 0.16, bmat, 0, 0, 0, b, 8); mesh(new THREE.ConeGeometry(0.035, 0.07, 8), bmat, 0, -0.11, 0, b); box(0.1, 0.008, 0.008, NM.dark, 0, 0.08, 0, b); box(0.008, 0.008, 0.1, NM.dark, 0, 0.08, 0, b);
        b.position.copy(P); scene.add(b); const dur = 0.9 + r / R * 0.5 + Math.random() * 0.25, bl = P.clone(); let sm2 = 0;
        anim(dur, (k, dt) => { const e = 1 - Math.pow(1 - k, 1.6), p = P.clone().lerp(q, e); p.y = P.y + (q.y - P.y) * k * k + Math.sin(k * Math.PI) * 0.6; b.position.copy(p);
          const d = p.clone().sub(bl); if (d.lengthSq() > 1e-8) aim(b, d.negate()); bl.copy(p);
          if ((sm2 -= dt) <= 0) { sm2 = 0.06; puff(p, { size: 0.12, life: 1.1, color: "#ece6dc", alpha: 0.55, grow: 1.5 }); } },
        () => { scene.remove(b); smallBlast(q, isShip); if (i % 3 === 0) sfx.boom(0.5);
          if (!isShip) crumble(q, 1.15, Math.hypot(q.x - T.x, q.z - T.z) <= KCORE ? 1.15 : 0);
          if (--left === 0) landed(); });
      }
    }
    /** one bomblet goes off: a flash, a small fireball, sparks, a puff of dark smoke (or a spout of water) */
    function smallBlast(q, water) {
      fx.emit("flash", q.clone().setY(q.y + 0.2), { size: 2.1, life: 0.25 }); fx.ring(q.clone().setY(Math.max(SEA + 0.04, q.y)), 1.6, 0.7, water ? "#ffffff" : "#ffe2b0");
      for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28, sp = 0.5 + Math.random(); fx.emit("fire", q.clone().setY(q.y + 0.15), { size: 0.55 + Math.random() * 0.3, life: 0.45 + Math.random() * 0.3, v: V(Math.cos(a) * sp, 0.8 + Math.random() * 1.4, Math.sin(a) * sp), drag: 0.3 }); }
      for (let i = 0; i < 5; i++) fx.emit("spark", q.clone().setY(q.y + 0.1), { size: 0.06, life: 0.6, v: V((Math.random() - 0.5) * 4, 1.5 + Math.random() * 3, (Math.random() - 0.5) * 4) });
      for (let i = 0; i < 4; i++) puff(q.clone().setY(q.y + 0.4 + i * 0.15), { color: "#6d5c4e", to: "#2a2420", size: 0.55, life: 3.5 + Math.random(), alpha: 0.85, grow: 2.2, drag: 0.5, v: V((Math.random() - 0.5) * 0.3, 0.5, (Math.random() - 0.5) * 0.3) });
      if (water) for (let i = 0; i < 8; i++) fx.emit("dust", q.clone(), { size: 0.3, life: 1.4, alpha: 0.95, gravity: -6, v: V((Math.random() - 0.5) * 1, 3 + Math.random() * 3, (Math.random() - 0.5) * 1) });
      fx.shake(0.12, 0.35); fx.flashLight(q, 30);
    }
    /** every bomblet is down: the dust over the whole area, the rumble, and the count */
    function landed() {
      hitDone = true; fx.shake(0.3, 1.4); sfx.rumble();
      for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, r = Math.random() * (isShip ? 2.6 : KBLAST); fx.emit("smoke", T.clone().add(V(Math.cos(a) * r, 0.3, Math.sin(a) * r)), { color: isShip ? "#eef4f7" : "#9c8a75", to: isShip ? "#c4d2da" : "#5e5044", size: 0.9, life: 4 + Math.random() * 2, alpha: 0.6, grow: 2, drag: 0.4, v: V(Math.cos(a) * 0.4, 0.35, Math.sin(a) * 0.4) }); }
      if (isShip) { say(`💥 قنابل الكاسر نزلت على ${nm} وحولها: ضرر شديد، احترق نص صيدها`); burnShip(ship); }
      else { crumble(T, KBLAST, KCORE); burnArea(T); const [a, b] = kHit; say(`💥 قنابل الكاسر غطّت المنطقة في مدينة «${FOE}»: هدم ${a} ${a === 1 ? "مبنى" : "مباني"}، وتضرّر ${b}`); }
    }
    const rec = anim(60, (k, dt) => {
      t += dt;
      if (t < 1.4) { const e = t / 1.4; sub.position.y = y0 - e * 0.62; sub.rotation.z = -Math.sin(e * Math.PI) * 0.05;
        if ((bub -= dt) <= 0) { bub = 0.025; fx.emit("dust", sub.position.clone().add(V((Math.random() - 0.5) * 3.4, 0, (Math.random() - 0.5) * 0.5)).setY(SEA + 0.08), { size: 0.3 + Math.random() * 0.2, life: 1.3, alpha: 0.85, v: V(0, 0.15, 0) }); } }
      else if (t < 2.3) { if (st === 0) { st = 1; say("٢. تفتح الأنبوب العمودي، ودفعة غاز ترمي الصاروخ لفوق وهي تحت الماء"); sfx.pop(); }
        if ((bub -= dt) <= 0) { bub = 0.015; for (let i = 0; i < 2; i++) fx.emit("dust", H.clone().add(V((Math.random() - 0.5) * 0.7, 0.05, (Math.random() - 0.5) * 0.7)), { size: 0.25 + Math.random() * 0.25, life: 1, alpha: 0.9, v: V(0, 0.3 + (t - 1.4) * 0.8, 0) }); } }
      else if (!m) { st = 2; say("٣. يطلع الصاروخ من الماي واقف"); m = makeBallistic(); scene.add(m); m.position.copy(H).setY(SEA - 0.7); aim(m, UP); last.copy(m.position); e0 = t;
        for (let i = 0; i < 50; i++) fx.emit("dust", H.clone().setY(SEA + 0.1), { size: 0.35 + Math.random() * 0.35, life: 1.8, alpha: 0.95, gravity: -6, v: V((Math.random() - 0.5) * 1.8, 3 + Math.random() * 4, (Math.random() - 0.5) * 1.8) }); fx.ring(H.clone().setY(SEA + 0.03), 2.2, 1.2); sfx.splash(); }
      else if (!jumped) { const e = t - e0;
        if (e < 0.5) { m.position.y = SEA - 0.7 + 2.1 * (1 - Math.pow(1 - e / 0.5, 2)); aim(m, UP); } // thrown up, slowing
        else { if (st === 2) { st = 3; sp = 0.6; const b = m.position.clone().setY(m.position.y - 0.6); fx.emit("flash", b, { size: 2.8, life: 0.35 }); fx.flashLight(b, 45); fx.shake(0.18, 0.9); sfx.ignite(); sfx.thump(0.8); say("٤. يشتعل المحرك فوق الماي، ويصعد للسما بسرعة");
            for (let i = 0; i < 30; i++) { const a = i / 30 * 6.28; puff(H.clone().setY(SEA + 0.25), { size: 0.6, life: 4, alpha: 0.95, grow: 2.8, drag: 0.35, v: V(Math.cos(a) * 2.6, 0.3, Math.sin(a) * 2.6) }); } }
          sp += dt * 9; ang = Math.min(0.42, (e - 0.5) * 0.13); const d = UP.clone().multiplyScalar(Math.cos(ang)).addScaledVector(lean, Math.sin(ang));
          m.position.addScaledVector(d, sp * dt); aim(m, d);
          // Lead the ascending missile as it accelerates, keeping the launch cloud below in frame.
          const h = m.position.y - SEA, lead = Math.min(1, h / 18);
          want.t.copy(H).lerp(m.position, .75 + .19 * lead).addScaledVector(d, Math.min(3.8, sp*.18));
          want.dist = 8.2 + h*.33; want.pitch = .2 - .47*lead; want.yaw = -2.1 + .65*lead;
          if ((sm -= dt) <= 0) { sm = 0.016; const tail = m.position.clone().addScaledVector(d, -0.62);
            fx.emit("flame", tail, { size: 0.75 }); fx.emit("fire", tail, { size: 0.4, life: 0.25 }); puff(tail, { size: 0.55, life: 5.5, alpha: 0.9, grow: 3, drag: 0.5, v: V((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4) }); }
          if (e > 3.85 && AUTO) seaHandoff();
          if (e > 4.2 && AUTO) { rec.t = rec.dur; return; } // in the game: out of sight, the next film brings it down on his real town
          if (e > 4.2) { jumped = true; say("٥. يطلع فوق الغيوم، وبعدها ينزل على الهدف…");
            T = isShip ? ship.position.clone().setY(0.45) : ship.clone().setY(0.3);
            cut(() => { scene.remove(m); const dIn = T.clone().sub(E.clone().add(V(-14, 0, -24))).setY(0).normalize(); S2 = T.clone().addScaledVector(dIn, -7).setY(34);
              rv = makeBallistic(); scene.add(rv); rv.position.copy(S2); last.copy(S2); shot(T.clone().setY(15), 24, Math.atan2(-dIn.x, -dIn.z) + 1.1, 0.12); snap(); }); }
        } }
      else if (!hitDone && rv && !split) { // their town: the whole missile comes down nose first, glowing, to the point where it opens
        t2 += dt; const P = T.clone().setY(T.y + 8), s = Math.min(1, Math.pow(t2 / 1.9, 1.5)), p = S2.clone().lerp(P, s);
        if (st === 3 && t2 > 0.05) { st = 4; say(`٦. الصاروخ راجع من السما بسرعة عالية، ويولّع من حرارة الجو`); sfx.whoosh(); }
        const d = p.clone().sub(last); rv.position.copy(p); if (d.lengthSq() > 1e-8) aim(rv, d);
        want.t.copy(T.clone().lerp(p, 0.5)); want.t.y = Math.max(1, want.t.y); want.dist = 20;
        if ((sm -= dt) <= 0) { sm = 0.02; const n = d.clone().normalize(); fx.emit("flame", p.clone().addScaledVector(n, 0.75), { size: 0.7, life: 0.14, color: "#ffe0a0", to: "#ff5a1a" }); fx.emit("fire", p.clone().addScaledVector(n, 0.6), { size: 0.4, life: 0.3 }); puff(p.clone().addScaledVector(n, -0.5), { size: 0.35, life: 2.6, color: "#f0ece6", alpha: 0.7, grow: 2 }); }
        last.copy(p);
        // their air defence fires at it on the way down (the same chance over the town and over its fishing ships)
        if (!kic && t2 > 0.45) { kic = { o: makeInterceptor(), a: AD.clone().setY(0.9), t: 0, last: AD.clone().setY(0.9) }; scene.add(kic.o); fx.emit("flash", kic.a, { size: 1, life: 0.2 }); sfx.pop(); say("🛡 دفاعهم الجوي أطلق صاروخ اعتراض على الكاسر…"); }
        if (kic?.o.parent) { kic.t += dt; const e = Math.min(1, kic.t / 0.8), B = caught ? p.clone() : p.clone().add(V(1.5, 1.3, -0.9)), C = kic.a.clone().lerp(B, 0.5).setY(B.y * 0.7 + 2), q = kic.a.clone().multiplyScalar((1 - e) * (1 - e)).add(C.multiplyScalar(2 * e * (1 - e))).add(B.clone().multiplyScalar(e * e));
          kic.o.position.copy(q); aim(kic.o, q.clone().sub(kic.last)); kic.last.copy(q); fx.emit("flame", q, { size: 0.22, life: 0.1 }); puff(q, { size: 0.16, life: 1.4, color: "#f2f2f2", alpha: 0.6, grow: 1.6 });
          if (e >= 1) { scene.remove(kic.o);
            if (caught) { split = hitDone = true; scene.remove(rv); fx.explode(p, 1.3); sfx.boom(0.9); fx.shake(0.2, 0.8); shot(p.clone().setY(p.y - 1.5), 24, null, 0.12); say("🛡 اعترضوا الكاسر بالجو قبل ما ينفتح! ما وصل شي");
              for (let i = 0; i < 8; i++) { const g = box(0.06, 0.06, 0.14, NM.dark, 0, 0, 0, null); g.position.copy(p); scene.add(g); const v = V((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3); anim(2.5, (k, dt) => { v.y -= 6 * dt; g.position.addScaledVector(v, dt); g.rotation.x += dt * 6; if ((sm -= dt) <= 0) { sm = 0.05; puff(g.position, { size: 0.15, life: 1.2, color: "#3a332d", alpha: 0.7 }); } }, () => scene.remove(g)); }
              return; }
            fx.explode(B, 0.45); sfx.boom(0.4); say("✗ صاروخ الاعتراض فاته! الكاسر كمّل نزوله"); } }
        if (s >= 1) { split = true; scene.remove(rv); if (kic?.o.parent) scene.remove(kic.o); scatter(P, d.clone().normalize()); }
      }
      if (t > 3.6) sub.position.y = Math.min(y0, sub.position.y + dt * 0.35);
      if (hitDone && sub.position.y >= y0 - 0.001 && t > 9) rec.t = rec.dur;
    }, () => { if (m?.parent) scene.remove(m); if (rv?.parent) scene.remove(rv); if (kic?.o.parent) scene.remove(kic.o); sub.position.y = y0; sub.rotation.z = 0; done(!caught); });
  }); }
  function burnShip(g) {
    const i = foeShips.indexOf(g); if (shipTags[i]) shipTags[i].textContent = `${g.userData.name}: ضرر شديد · تتصلّح ٤ ساعات`; let sm = 0;
    anim(6, (k, dt) => { g.rotation.z = 0.16 * Math.min(1, k * 4); g.position.y = 0.02 - 0.08 * k;
      if ((sm -= dt) <= 0) { sm = 0.09; puff(g.position.clone().setY(0.7), { color: "#3a332d", to: "#1d1a17", size: 0.8, life: 3.4, alpha: 0.85, grow: 1.9, v: V(0.15, 0.8, 0.05) }); if (Math.random() < 0.6) fx.emit("fire", g.position.clone().add(V((Math.random() - 0.5) * 1.2, 0.5, (Math.random() - 0.5) * 0.4)), { size: 0.55, life: 0.7, v: V(0, 0.8, 0) }); } });
  }
  /** fires and thin smoke over the broken houses around the blast */
  function burnArea(p) { foeHouses.filter((b) => b.userData.hurt || b.userData.down).slice(0, 9).forEach((b, i) => { const w = b.getWorldPosition(V(0, 0, 0)); if (w.distanceTo(p) < 0.8) return; let sm = Math.random() * 0.3; anim(7, (k, dt) => { if ((sm -= dt) > 0) return; sm = 0.14; fx.emit("fire", w.clone().add(V((Math.random() - 0.5) * 0.6, 0.55 + Math.random() * 0.3, (Math.random() - 0.5) * 0.6)), { size: 0.45, life: 0.6, v: V(0, 0.7, 0) }); if (Math.random() < 0.5) puff(w.clone().setY(1), { color: "#4a413a", to: "#25201c", size: 0.5, life: 3, alpha: 0.7, grow: 2, v: V(0.1, 0.6, 0) }); }); }); }
  function burnAt(p) { let sm = 0; anim(6, (k, dt) => { if ((sm -= dt) <= 0) { sm = 0.08; puff(p.clone().setY(0.9), { color: "#3a332d", to: "#1d1a17", size: 0.9, life: 3.8, alpha: 0.85, grow: 2, v: V(0.15, 0.9, 0.05) }); if (Math.random() < 0.6) fx.emit("fire", p.clone().add(V((Math.random() - 0.5) * 2, 0.5, (Math.random() - 0.5) * 2)), { size: 0.6, life: 0.8, v: V(0, 0.9, 0) }); } }); }

  // ---------- choosing the target in their town (the owner: «أنا أحدد بالمدينة») ----------
  const ray = new THREE.Raycaster(), mark = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ff4a3a", transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  mark.add(new THREE.Mesh(new THREE.CircleGeometry(0.75, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ff4a3a", transparent: true, opacity: 0.18, depthWrite: false })));
  mark.visible = false; mark.renderOrder = 5; scene.add(mark);
  let pick = null; // { w: "bs"|"sub", at: Vector3 | ship }
  // the owner (6 Dec): توماهوك hits hard on a small spot and is hard to stop; الكاسر covers a very wide area, medium to strong
  // the chance their air defence stops it (the owner, 6 Dec): the same over the town and over its fishing ships
  const RATE = { bs: [0.1, 0.15, 0.2], sub: [0.2, 0.3, 0.4] }, DEFN = ["ضعيف", "متوسط", "قوي"]; let DEF = 1;
  const BLAST = 1.7, KBLAST = 4.6, KCORE = 2.7; let kHit = [0, 0];
  const markCore = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffd27a", transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })); markCore.position.y = 0.01; mark.add(markCore);
  /** the enemy's air-defence launcher (it shoots at the Tomahawk and misses) */
  const AD = E.clone().add(V(10.3, 0, 5.4));
  function demoBattery() { const g = new THREE.Group(); g.position.copy(AD).setY(0.3); scene.add(g); box(1.1, 0.25, 0.7, NM.conc, 0, 0.12, 0, g); const arm = new THREE.Group(); arm.position.y = 0.3; arm.rotation.z = 0.7; g.add(arm);
    for (let i = 0; i < 4; i++) cyl(0.07, 0.07, 0.8, new THREE.MeshStandardMaterial({ color: "#6f7752", roughness: 0.7 }), -0.1 + (i % 2) * 0.16, 0.35, -0.1 + (i > 1) * 0.2, arm, 10); }
  function makeInterceptor() { const g = new THREE.Group(); cyl(0.035, 0.035, 0.42, new THREE.MeshStandardMaterial({ color: "#eef0ea", roughness: 0.5 }), 0, 0, 0, g, 10); mesh(new THREE.ConeGeometry(0.035, 0.1, 10), NM.dark, 0, 0.26, 0, g); return g; }
  /** the Kasir's blast: a great flash, a shock dome, a wall of sand (or spray) rolling out to the edge, a column of fire under a dark cap, and blasts across the area */
  function megaBlast(p, R, water) {
    const c = p.clone().setY(water ? SEA + 0.15 : 0.4);
    fx.explode(c.clone().setY(c.y + 0.2), 2.2, water); fx.flashLight(c, 170); fx.emit("flash", c, { size: 8, life: 0.45 }); fx.emit("flash", c.clone().setY(c.y + 0.8), { size: 4.5, life: 0.9, color: "#ffc070" });
    fx.shake(0.42, 2); sfx.boom(1.5); sfx.rumble();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: water ? "#e9f6ff" : "#ffd9a0", transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    dome.position.copy(c).setY(c.y - 0.25); scene.add(dome);
    anim(0.8, (k) => { dome.scale.setScalar(0.3 + R * 1.2 * (1 - Math.pow(1 - k, 3))); dome.scale.y *= 0.7; dome.material.opacity = 0.5 * (1 - k); }, () => scene.remove(dome));
    fx.ring(c.clone().setY(Math.max(SEA + 0.04, c.y - 0.3)), R * 2.4, 1.4, water ? "#ffffff" : "#ffe2b0");
    for (let i = 0; i < 64; i++) { const a = i / 64 * 6.28 + Math.random() * 0.1, sp = R * (1.5 + Math.random() * 0.6);
      fx.emit("smoke", c.clone().add(V(Math.cos(a) * 0.4, 0.1, Math.sin(a) * 0.4)), { color: water ? "#f4f9fb" : "#8f7d69", to: water ? "#c9d9e2" : "#b7a58c", size: 0.8 + Math.random() * 0.4, life: 2.4 + Math.random(), alpha: 0.95, grow: 2.6, drag: 0.2, v: V(Math.cos(a) * sp, 0.15 + Math.random() * 0.3, Math.sin(a) * sp) }); }
    if (water) for (let i = 0; i < 80; i++) fx.emit("dust", c.clone(), { size: 0.45 + Math.random() * 0.45, life: 2.4, alpha: 0.95, gravity: -5, v: V((Math.random() - 0.5) * 2.4, 7 + Math.random() * 5, (Math.random() - 0.5) * 2.4) });
    // the column: a rising fireball on a stem of smoke, opening into a wide dark cap
    let t = 0, sm = 0;
    anim(3.2, (k, dt) => { t += dt; if ((sm -= dt) > 0) return; sm = 0.03; const h = 0.5 + 4.6 * (1 - Math.pow(1 - Math.min(1, t / 1.8), 2)), rnd = (r) => V((Math.random() - 0.5) * r, 0, (Math.random() - 0.5) * r);
      if (t < 1.6 && !water) { fx.emit("fire", c.clone().add(rnd(0.9)).setY(c.y + h * 0.85), { size: 1.7 - t * 0.5, life: 0.6, v: V(0, 2.2, 0) }); fx.emit("flame", c.clone().add(rnd(0.5)).setY(c.y + h * 0.8), { size: 1.1, life: 0.25 }); }
      fx.emit("smoke", c.clone().add(rnd(0.6)).setY(c.y + Math.random() * h * 0.8), { color: water ? "#eef4f7" : "#5a4d43", to: water ? "#c4d2da" : "#2a2420", size: 0.55 + Math.random() * 0.3, life: 4 + Math.random() * 2, alpha: 0.85, grow: 1.6, drag: 0.5, v: V(0, 0.9, 0) });
      if (t > 0.5) for (let j = 0; j < 3; j++) { const a = Math.random() * 6.28, sp = 1 + Math.random() * 1.3;
        fx.emit("smoke", c.clone().add(V(Math.cos(a) * 0.5, h + Math.random() * 0.5, Math.sin(a) * 0.5)), { color: water ? "#f2f6f8" : "#6a5a4e", to: water ? "#b8c7cf" : "#241f1b", size: 0.8 + Math.random() * 0.5, life: 5 + Math.random() * 2.5, alpha: 0.88, grow: 2.2, drag: 0.45, v: V(Math.cos(a) * sp, 0.25 + Math.random() * 0.2, Math.sin(a) * sp) }); } });
    if (!water) for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28, r = R * (0.4 + Math.random() * 0.5), q = c.clone().add(V(Math.cos(a) * r, 0, Math.sin(a) * r)); anim(0.3 + i * 0.22, () => {}, () => { fx.explode(q, 0.6); sfx.boom(0.45); }); }
  }
  function choose(w) {
    if (busy) return; sfx.init(); makeFoe(); pick = { w, at: null }; mark.visible = false; document.body.classList.add("pick"); $("#fire").disabled = true;
    $("#fire").textContent = w === "bs" ? "🚀 أطلق توماهوك هنا" : "🌊 أطلق الكاسر";
    markCore.visible = w === "sub"; say(w === "bs" ? `اضغط مكان في مدينة «${FOE}» أو سفينة من سفنه بالبحر: دائرة صغيرة، واللي داخلها ينمسح` : `اضغط سفينة من سفن «${FOE}» بالبحر، أو أي مكان في مدينته: الدائرة كبيرة، الوسط ينهدم والأطراف تتضرر`);
    cut(() => shot(E.clone().add(w === "bs" ? V(0, 0.5, 5) : V(0, 0.3, 0.5)), innerWidth < 560 ? (w === "bs" ? 26 : 30) : 24, 0.35, 0.8));
    onTap = (ndc) => {
      ray.setFromCamera(ndc, cam);
      const sh = ray.intersectObjects(foeShips, true)[0];
      if (sh) { let g = sh.object; while (!foeShips.includes(g)) g = g.parent;
        pick.at = g; markCore.visible = false; mark.scale.setScalar(w === "sub" ? 2.8 : 1.3); mark.position.copy(g.position).setY(SEA + 0.05); say(`اخترت «${g.userData.name}» (فيها ${g.userData.load} سمكة) · اعتراضه ${Math.round(RATE[w][DEF] * 100)}٪`); }
      else { const RB = w === "sub" ? KBLAST : BLAST; const hit = ray.intersectObjects([foe, foeGround], true)[0]; if (!hit || hit.point.z < 1.2 || Math.abs(hit.point.x - E.x) > 11) return say("اضغط سفينة أو مكان داخل المدينة"); let o = hit.object; while (o && o !== foe) { if (o.userData.mosque) return say("المساجد ما تنضرب، اختر مكان ثاني"); o = o.parent; }
        pick.at = hit.point.clone().setY(0.3); mark.scale.setScalar(RB); mark.position.copy(pick.at).setY(0.36); markCore.visible = w === "sub"; markCore.scale.setScalar(KCORE / KBLAST);
        if (w === "sub") { kHit = blastCount(pick.at, KBLAST, KCORE); say(`الهدف جاهز: ينهدم ${kHit[0]}، ويتضرّر ${kHit[1]} (الدائرة الصفرا = الهدم) · اعتراضه ${Math.round(RATE.sub[DEF] * 100)}٪`); } else { const n = blastCount(pick.at, BLAST, BLAST)[0]; say(`الهدف جاهز: يمسح ${n} ${n === 1 ? "مبنى" : "مباني"} داخل الدائرة · اعتراضه ${Math.round(RATE.bs[DEF] * 100)}٪`); } }
      mark.visible = true; $("#fire").disabled = false;
    };
  }
  /** the owner 6 Dec: the warship leaves the quay and goes a little way out to open sea, and only then fires */
  const HOME = new Map([bs, sub].map((o) => [o, { p: o.position.clone(), r: o.rotation.y }]));
  function sortie(ship) { return new Promise((done) => {
    const h = HOME.get(ship), isBs = ship === bs, D = isBs ? 7.5 : 7, side = isBs ? 1 : -1, len = isBs ? 1.9 : 1.6; let w = 0, last = h.p.clone();
    shot(h.p.clone().add(V(0, 0.4, -2.5)), innerWidth < 560 ? 15 : 13, side > 0 ? 1.15 : -1.15, 0.3); snap();
    say(isBs ? "⚓ البارجة تفك من الرصيف وتطلع للبحر المفتوح" : "⚓ الغواصة تطلع من الميناء على سطح الماي"); sfx.horn(); sfx.engine();
    anim(4.4, (k, dt) => {
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, p = V(h.p.x + Math.sin(e * Math.PI) * 0.7 * side, h.p.y + Math.sin(k * 7) * 0.02, h.p.z - e * D);
      const v = p.clone().sub(last); ship.position.copy(p); if (v.lengthSq() > 1e-7) ship.rotation.y = heading(v.x, v.z); ship.rotation.x = Math.sin(k * 9) * 0.01; last.copy(p);
      const fwd = v.lengthSq() > 1e-7 ? v.clone().setY(0).normalize() : V(0, 0, -1), fast = Math.sin(k * Math.PI);
      if ((w -= dt) <= 0 && fast > 0.15) { w = 0.03;
        const st = p.clone().addScaledVector(fwd, -len).setY(SEA + 0.06), bow = p.clone().addScaledVector(fwd, len * 0.95).setY(SEA + 0.08), sx = V(-fwd.z, 0, fwd.x);
        fx.emit("dust", st.clone().addScaledVector(sx, (Math.random() - 0.5) * 0.4), { size: 0.3 + Math.random() * 0.25, life: 2.2, alpha: 0.8 * fast, grow: 1.8, v: fwd.clone().multiplyScalar(-0.4).setY(0.05) });
        for (const sg of [1, -1]) fx.emit("dust", bow.clone().addScaledVector(sx, sg * 0.25), { size: 0.16 + Math.random() * 0.12, life: 0.9, alpha: 0.85 * fast, gravity: -4, v: sx.clone().multiplyScalar(sg * 0.9).setY(0.6 + Math.random() * 0.5) }); }
      want.t.copy(p).addScaledVector(fwd, .64).setY(.54);
      // Line up with the next shot while the ship is still in motion.
      const turn = e*e*(3-2*e);
      want.yaw = side*(1.15 + (isBs ? .05 : .95)*turn);
      want.pitch=.32-(isBs ? .16 : .03)*turn;
      want.dist = (cam.aspect < .77 ? 15 : 13) - e*(cam.aspect < .77 ? 3.5 : 5.4);
    }, () => { ship.rotation.x = 0; say(isBs ? "البارجة وصلت البحر المفتوح، وتجهز للإطلاق" : "الغواصة وصلت المكان، وتجهز للغوص"); wait(0.8).then(done); });
  }); }
  const dock = () => { for (const [o, h] of HOME) { o.position.copy(h.p); o.rotation.set(0, h.r, 0); } };
  async function fire() {
    if (!pick?.at || busy) return; busy = true; onTap = null; document.body.classList.remove("pick"); document.body.classList.add("busy"); const p = pick;
    if (AUTO) mark.visible = false; else await cut(() => { mark.visible = false; });
    await sortie(p.w === "bs" ? bs : sub);
    const city = p.at instanceof THREE.Vector3, before = city && !AUTO ? blastCount(p.at, p.w === "bs" ? BLAST : KBLAST, p.w === "bs" ? BLAST : KCORE) : [0, 0];
    post({ t: "fired", w: p.w });
    if (AUTO) { // in the game the server decides the hit: this film shows the launch, the strike plays in his town after
      const go = p.w === "bs" ? tomaLaunch(p.at) : kasirLaunch(p.at);
      await Promise.race([go, wait(9)]);
      seaHandoff(); return;
    }
    let ok; if (p.w === "bs") { ok = await tomaLaunch(p.at); if (ok && city) burnAt(p.at); } else ok = await kasirLaunch(p.at);
    post({ t: "hit", w: p.w, ok, city, ship: city ? null : p.at.userData.name, fish: city ? 0 : p.at.userData.load, a: before[0], b: before[1] });
    await wait(4.5); say(""); await cut(() => { home(); dock(); }); mark.visible = false; busy = false; pick = null; document.body.classList.remove("busy"); post({ t: "end" });
  }
  function cancel() { onTap = null; pick = null; mark.visible = false; document.body.classList.remove("pick"); say(""); if (EMBED && !FREE) post({ t: "back" }); else cut(home); }
  // ---------- inside the port trial: the port opens this scene for one shot, and hears back what it did ----------
  let FREE = false, AUTO = false; const EMBED = parent !== window, post = (m) => { if (EMBED) parent.postMessage({ portLaunch: 1, ...m }, "*"); };
  if (EMBED) { document.body.classList.add("embed");
    addEventListener("message", (e) => { const d = e.data; if (e.source !== parent || !d?.portLaunch || d.t !== "go" || AUTO || busy) return;
      document.body.classList.remove("waiting");
      if (d.foe) FOE = String(d.foe).slice(0, 40); if (d.def != null) { DEF = Math.max(0, Math.min(2, d.def | 0)); $("#def").textContent = `🛡 دفاعهم: ${DEFN[DEF]}`; }
      busy = false; pick = null; dock(); home(); snap(); FREE = !d.w; AUTO = !!d.auto;
      if (AUTO) { // aimed already in the game: the ship sails out and fires at once
        document.body.classList.add("auto");
        // Aimed by the game. Do not enter the interactive demo picker:
        // choose() would also queue a delayed camera cut to the sample city.
        sfx.init(); DEF = 0; onTap = null;
        const w = d.w === "sub" ? "sub" : "bs", ship = w === "bs" ? bs : sub;
        pick = { w, at: ship.position.clone().addScaledVector(FROM, 260) };
        fire();
        requestAnimationFrame(() => requestAnimationFrame(() => post({ t: "shown" })));
        return;
      }
      demoBattery();
      if (FREE) makeFoe();
      if (!FREE) choose(d.w === "sub" ? "sub" : "bs"); });
    $("#close").addEventListener("click", () => { if (!busy) post({ t: "back" }); });
    post({ t: "ready" }); }

  // ---------- the buttons ----------
  let busy = false; const home = () => shot(V(0.4, 0.6, -6.5), innerWidth < 560 ? 19 : 17, 0.62, 0.48);
  for (const b of document.querySelectorAll("[data-go]")) b.addEventListener("click", () => choose(b.dataset.go));
  $("#fire").addEventListener("click", fire);
  $("#def").addEventListener("click", (e) => { DEF = (DEF + 1) % 3; e.currentTarget.textContent = `🛡 دفاعهم: ${DEFN[DEF]}`; if (pick) say(`دفاعهم ${DEFN[DEF]}: نسبة اعتراض ${pick.w === "bs" ? "التوماهوك" : "الكاسر"} ${Math.round(RATE[pick.w][DEF] * 100)}٪`); }); $("#back").addEventListener("click", cancel);
  $("#slow").addEventListener("click", (e) => { speed = speed === 1 ? 0.4 : 1; e.currentTarget.setAttribute("aria-pressed", speed < 1); });
  $("#mute").addEventListener("click", (e) => { sfx.on = !sfx.on; e.currentTarget.setAttribute("aria-pressed", !sfx.on); e.currentTarget.textContent = sfx.on ? "🔊" : "🔇"; });

  // ---------- the loop ----------
  function size() { const w = box3.clientWidth, h = box3.clientHeight; R.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 52 : 38; cam.updateProjectionMatrix(); }
  new ResizeObserver(size).observe(box3); size(); if (!EMBED) { demoBattery(); makeFoe(); } home(); snap();
  const tagAt = (el, o, lift) => { if (!o || !el.dataset.on) { el.style.display = "none"; return; } const v = o.getWorldPosition(V(0, 0, 0)); if (v.distanceTo(cam.position) > 70) { el.style.display = "none"; return; } v.y += lift; v.project(cam); const on = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05; el.style.display = on ? "" : "none"; if (on) el.style.transform = `translate(${(v.x + 1) / 2 * box3.clientWidth}px,${(1 - v.y) / 2 * box3.clientHeight}px) translate(-50%,-100%)`; };
  tags.bs.dataset.on = 1; tags.sub.dataset.on = 1;
  let prev = performance.now(), TT = 0;
  R.setAnimationLoop((now) => {
    const real = Math.min(0.05, (now - prev) / 1000), dt = real * speed; prev = now; TT += dt;
    for (let i = anims.length - 1; i >= 0; i--) { const a = anims[i]; a.t += dt; const k = Math.min(1, a.t / a.dur); a.fn(k, dt); if (k >= 1) { anims.splice(i, 1); a.end?.(); } }
    fx.step(dt);
    atmosphere.time.value = TT;
    bsFoam.value.copy(bs.position); subFoam.value.copy(sub.position);
    if (!busy) { bs.position.y = 0.02 + Math.sin(TT * 1.1) * 0.025; bs.rotation.x = Math.sin(TT * 0.9) * 0.012; sub.position.y = 0.06 + Math.sin(TT * 1.3 + 1) * 0.02; for (const [i, g] of foeShips.entries()) g.position.y = 0.02 + Math.sin(TT * 1.6 + i) * 0.03; }
    bs.userData.radar.rotation.y = TT * 2; bs.userData.flag.rotation.y = Math.sin(TT * 2.6) * 0.3; base.userData.radar.rotation.y = TT * 1.2; sub.userData.prop.rotation.x += dt * 0.6;
    if (mark.visible) mark.material.opacity = 0.65 + Math.sin(TT * 6) * 0.25;
    if ((userT -= real) <= 0 || busy) { const k = 1 - Math.pow(0.02, real); view.t.lerp(want.t, k); view.yaw += (want.yaw - view.yaw) * k; view.pitch += (want.pitch - view.pitch) * k; view.dist += (want.dist - view.dist) * k; }
    else Object.assign(view, { yaw: want.yaw, pitch: want.pitch, dist: want.dist });
    placeCam(); sun.target.position.copy(view.t); sun.position.copy(view.t).add(V(14, 22, 8)); fx.light.visible = true;
    tagAt(tags.city, foeAnchor, 3.2); tagAt(tags.bs, bs, 1.8); tagAt(tags.sub, sub, 0.9); foeShips.forEach((g, i) => tagAt(shipTags[i], g, 2.4 * g.scale.x));
    R.render(scene, cam);
  });
  globalThis.__L = { scr: (x, y, z) => { const v = V(x, y, z).project(cam); return [(v.x + 1) / 2 * box3.clientWidth, (1 - v.y) / 2 * box3.clientHeight]; }, E, ships: () => foeShips.map((g) => [g.position.x, g.position.y + 0.4, g.position.z]) };
