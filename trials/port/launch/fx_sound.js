  // ---------- the effects: smoke, flame, spray, the blast (a small particle system, made here) ----------
  const soft = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.45, "rgba(255,255,255,.65)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const KIND = {
    smoke: { add: false, color: "#efede8", life: 2.4, alpha: 0.8, grow: 2, up: 0 },
    dust: { add: false, color: "#f4fbff", life: 1.2, alpha: 0.85, grow: 1.4, up: 0 },
    flame: { add: true, color: "#ffd890", to: "#ff7a2a", life: 0.13, alpha: 1, grow: 0.4 },
    fire: { add: true, color: "#ffb347", to: "#c2381a", life: 0.6, alpha: 0.95, grow: 1.6 },
    flash: { add: true, color: "#fff4d6", life: 0.25, alpha: 1, grow: 1.2 },
    spark: { add: true, color: "#ffd27a", life: 0.9, alpha: 1, grow: 0, gravity: -9 }
  };
  const fx = {
    pool: [], live: [], light: new THREE.PointLight("#ffb060", 0, 22, 1.6), lightT: 0, shakeA: 0, shakeT: 0, rings: [],
    emit(kind, p, o = {}) {
      const K = KIND[kind], s = this.pool.pop() || new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, transparent: true, depthWrite: false, fog: true }));
      if (this.live.length > 900) return; const m = s.material;
      m.blending = K.add ? THREE.AdditiveBlending : THREE.NormalBlending; m.color.set(o.color || K.color); s.renderOrder = K.add ? 3 : 2;
      s.userData = { t: 0, life: o.life ?? K.life, size: o.size ?? 0.4, alpha: o.alpha ?? K.alpha, grow: o.grow ?? K.grow, v: o.v ? o.v.clone() : V(0, 0, 0), g: o.gravity ?? K.gravity ?? 0, drag: o.drag,
        c0: new THREE.Color(o.color || K.color), c1: o.to || K.to ? new THREE.Color(o.to || K.to) : null, add: K.add, spin: (Math.random() - 0.5) * 1.5 };
      m.rotation = Math.random() * 6.28; s.position.copy(p); scene.add(s); this.live.push(s); return s;
    },
    step(dt) {
      for (let i = this.live.length - 1; i >= 0; i--) {
        const s = this.live[i], u = s.userData; u.t += dt; const k = u.t / u.life;
        if (k >= 1) { scene.remove(s); this.live.splice(i, 1); this.pool.push(s); continue; }
        u.v.y += u.g * dt; if (u.drag != null) u.v.multiplyScalar(Math.pow(u.drag, dt)); s.position.addScaledVector(u.v, dt);
        s.scale.setScalar(u.size * (1 + u.grow * k)); s.material.rotation += u.spin * dt;
        s.material.opacity = u.alpha * (u.add ? 1 - k : Math.min(1, k * 8) * Math.pow(1 - k, 1.3)); if (u.c1) s.material.color.copy(u.c0).lerp(u.c1, Math.min(1, k * 1.6));
      }
      if (this.lightT > 0) { this.lightT -= dt; this.light.intensity = Math.max(0, this.lightT / 0.6) * this.peak; } else this.light.intensity = 0;
      for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt; const k = r.t / r.life; r.m.scale.setScalar(r.r0 + k * r.r1); r.m.material.opacity = 0.85 * (1 - k); if (k >= 1) { scene.remove(r.m); this.rings.splice(i, 1); } }
      if (this.shakeT > 0) this.shakeT -= dt;
    },
    ring(p, r1, life, color = "#ffffff") { const m = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.position.copy(p); scene.add(m); this.rings.push({ m, t: 0, life, r0: 0.2, r1 }); },
    shake(a, d) { this.shakeA = a; this.shakeT = d; this.shakeD = d; },
    flashLight(p, i) { this.light.position.copy(p).setY(p.y + 0.8); this.peak = i; this.lightT = 0.6; },
    /** the blast: a white flash, the fireball, the shock ring, debris, a column of black smoke; spray if it is on the water */
    explode(p, big = 1, water = false) {
      this.flashLight(p, 60 * big); this.emit("flash", p, { size: 3.2 * big, life: 0.28 }); this.emit("flash", p.clone().setY(p.y + 0.3), { size: 1.8 * big, life: 0.5, color: "#ffc070" });
      this.ring(p.clone().setY(Math.max(SEA + 0.04, p.y - 0.2)), 5 * big, 0.9, water ? "#ffffff" : "#ffe2b0"); this.shake(0.16 * big, 0.7);
      for (let i = 0; i < 46 * big; i++) { const a = Math.random() * 6.28, sp = (0.6 + Math.random() * 1.8) * big;
        this.emit("fire", p.clone().add(V(Math.cos(a) * 0.15, Math.random() * 0.3, Math.sin(a) * 0.15)), { size: (0.45 + Math.random() * 0.4) * big, life: 0.5 + Math.random() * 0.6, v: V(Math.cos(a) * sp, (0.8 + Math.random() * 2.2) * big, Math.sin(a) * sp), drag: 0.25 }); }
      for (let i = 0; i < 24 * big; i++) this.emit("spark", p.clone(), { size: 0.08, life: 0.7 + Math.random() * 0.6, v: V((Math.random() - 0.5) * 7, 2 + Math.random() * 5, (Math.random() - 0.5) * 7) });
      for (let i = 0; i < 26 * big; i++) { const d = 0.1 + Math.random() * 0.7; setTimeout(() => this.emit("smoke", p.clone().add(V((Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8)), { color: "#7a6656", to: i % 3 ? "#26211d" : "#4a4038", size: (0.6 + Math.random() * 0.5) * big, life: 4.5 + Math.random() * 2.5, alpha: 0.9, grow: 2.3, drag: 0.5, v: V((Math.random() - 0.5) * 0.6 + 0.15, (0.9 + Math.random()) * big, (Math.random() - 0.5) * 0.6) }), d * 1000 / speed); }
      if (water) for (let i = 0; i < 40 * big; i++) this.emit("dust", p.clone().setY(SEA + 0.1), { size: 0.3 + Math.random() * 0.35, life: 1.6, alpha: 0.95, gravity: -6, v: V((Math.random() - 0.5) * 1.6, 4 + Math.random() * 4 * big, (Math.random() - 0.5) * 1.6) });
    }
  };
  scene.add(fx.light);
  const puff = (p, o) => fx.emit("smoke", p, o);
  const splashAt = (p, n = 14, up = 2.4) => { for (let i = 0; i < n; i++) fx.emit("dust", p.clone().setY(SEA + 0.08), { size: 0.3 + Math.random() * 0.3, life: 1.3, alpha: 0.95, gravity: -5, v: V((Math.random() - 0.5) * 1.3, up + Math.random() * up, (Math.random() - 0.5) * 1.3) }); fx.ring(p.clone().setY(SEA + 0.03), 1.2, 1.1); };

  // ---------- sound: made in the browser (no files) ----------
  let AC = null; const noise = () => { const b = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
  const sfx = {
    on: true, init() { if (!AC) try { AC = new AudioContext(); this.nb = noise(); } catch { this.on = false; } AC?.resume?.(); },
    burst(dur, f0, f1, vol, type = "lowpass") { if (!AC || !this.on) return; const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = this.nb; s.loop = true; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(AC.destination); s.start(t); s.stop(t + dur + 0.1); },
    thump(vol) { if (!AC || !this.on) return; const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.8); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 1.1); },
    pop() { this.burst(0.35, 900, 200, 0.5, "bandpass"); }, ignite() { this.burst(2.6 / speed, 400, 2400, 0.55, "bandpass"); this.thump(0.6); }, whoosh() { this.burst(1.4 / speed, 2500, 500, 0.25, "bandpass"); },
    boom(b = 1) { this.burst(2.2, 1800, 60, 0.9 * Math.min(1, b), "lowpass"); this.thump(0.9); }, rumble() { this.burst(5, 380, 35, 0.85, "lowpass"); this.thump(1); }, splash() { this.burst(0.8, 3000, 700, 0.35, "highpass"); },
    /** a ship's horn: two low notes together, a slow swell and fade */
    horn() { if (!AC || !this.on) return; const t = AC.currentTime, g = AC.createGain(), f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.25); g.gain.setValueAtTime(0.22, t + 1.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1); f.connect(g).connect(AC.destination); for (const hz of [110, 138.6]) { const o = AC.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz; o.connect(f); o.start(t); o.stop(t + 2.2); } },
    engine() { this.burst(4.2 / speed, 160, 90, 0.4, "lowpass"); }
  };

