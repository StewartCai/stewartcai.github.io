/* Same heat, two materials: transient conduction in two plates side by side. Needs lab.js. */
(function () {
  "use strict";
  var clamp = Lab.clamp;

  // k in W/m K, rho in kg/m3, cp in J/kg K. Room-temperature values, rounded.
  var MATERIALS = {
    copper: { name: "Copper", k: 401, rho: 8933, cp: 385 },
    aluminium: { name: "Aluminium", k: 237, rho: 2702, cp: 903 },
    steel: { name: "Carbon steel", k: 60.5, rho: 7854, cp: 434 },
    stainless: { name: "Stainless 304", k: 14.9, rho: 7900, cp: 477 },
    glass: { name: "Glass", k: 1.4, rho: 2500, cp: 750 },
    brick: { name: "Brick", k: 0.72, rho: 1920, cp: 835 }
  };
  Object.keys(MATERIALS).forEach(function (m) { var o = MATERIALS[m]; o.a = o.k / (o.rho * o.cp); });

  /* One plate: explicit finite differences on a square grid.
   * T_new = T + Fo (sum of the four neighbours - 4T), stable for Fo = a dt/dx2 up to 1/4. */
  function Plate(nx, ny, dx) {
    this.nx = nx; this.ny = ny; this.dx = dx; this.T = new Float32Array(nx * ny); this.N = new Float32Array(nx * ny); this.owed = 0;
    this.left = NaN;               // temperature held on the left edge, NaN = insulated
  }
  Plate.prototype.fill = function (t) { this.T.fill(t); this.owed = 0; };
  Plate.prototype.step = function (Fo) {
    var nx = this.nx, ny = this.ny, T = this.T, N = this.N, x, y, k, hold = this.left === this.left, L = this.left;
    for (y = 0; y < ny; y++) {
      var up = y ? -nx : 0, dn = y < ny - 1 ? nx : 0, row = y * nx;
      // a held edge sits half a cell away from the first node, hence the 2
      k = row; N[k] = T[k] + Fo * ((hold ? 2 * (L - T[k]) : 0) + T[k + 1] - T[k] + T[k + up] + T[k + dn] - 2 * T[k]);
      for (x = 1; x < nx - 1; x++) { k = row + x; N[k] = T[k] + Fo * (T[k - 1] + T[k + 1] + T[k + up] + T[k + dn] - 4 * T[k]); }
      k = row + nx - 1; N[k] = T[k] + Fo * (T[k - 1] + T[k + up] + T[k + dn] - 3 * T[k]);
    }
    this.T = N; this.N = T;
  };
  // move on by `seconds` of time in the plate, in steps of Fo = 0.2; the remainder waits for the next call
  Plate.prototype.advance = function (a, seconds) {
    var dt = 0.2 * this.dx * this.dx / a, n; this.owed += seconds; n = Math.floor(this.owed / dt);
    for (var i = 0; i < n; i++) this.step(0.2);
    this.owed -= n * dt;
  };
  Plate.prototype.at = function (xm, ym) {
    var x = clamp(xm / this.dx - 0.5, 0, this.nx - 1.001), y = clamp(ym / this.dx - 0.5, 0, this.ny - 1.001), i = x | 0, j = y | 0, k = j * this.nx + i, T = this.T;
    x -= i; y -= j;
    return (T[k] * (1 - x) + T[k + 1] * x) * (1 - y) + (T[k + this.nx] * (1 - x) + T[k + this.nx + 1] * x) * y;
  };

  function erfc(x) { // Abramowitz and Stegun 7.1.26, error below 1.5e-7
    var t = 1 / (1 + 0.3275911 * Math.abs(x)), y = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return x < 0 ? 2 - y : y;
  }

  var T0 = 20, HOT = 100, COLD = 0;

  Lab.sims.heat = function (host, panel, mini) {
    var cv, plates = [], mats = ["copper", "steel"], NX, NY, dx, Lx, clock = 0, speed = mini ? 6 : 4, probe = 0.35, touched = false, scene = "wall";
    var img, off = document.createElement("canvas"), octx = off.getContext("2d"), lut = null, say, loop, hold = null, tool = "hot", sel = [], limit = 260, speedCtl, sceneCtl;
    host.classList.add("stage-heat");
    cv = Lab.canvas(host, "Two plates of different materials being heated from the left edge", build);
    cv.start();

    function build(w, h) {
      Lx = 0.2; NX = mini ? 90 : (w < 600 ? 110 : 160); dx = Lx / NX; NY = Math.max(10, Math.round(NX * (h / 2) / w));
      plates = [new Plate(NX, NY, dx), new Plate(NX, NY, dx)]; restart();
      if (mini) warm(9); else rest();      // the preview starts with some heat already in
      draw(); if (say) report();
    }
    // move on to this time without drawing anything
    function warm(until) { while (clock < until) { var few = budget(); plates.forEach(function (p, i) { p.advance(MATERIALS[mats[i]].a, few); }); clock += few; } }
    // with animations turned off nothing moves until you press Play: show plates that are partly warm, not two blank ones
    function rest() { if (scene === "wall" && Lab.reduced() && (!loop || loop.paused)) warm(Lx * Lx / 25 / Math.max(MATERIALS[mats[0]].a, MATERIALS[mats[1]].a)); }
    function restart() {
      clock = 0; touched = false;
      plates.forEach(function (p) { p.fill(T0); p.left = scene === "wall" ? HOT : NaN; });
    }
    function colours() {
      // cold = copper sulfate blue, room temperature = paper, hot = dichromate orange, then glowing
      var P = Lab.palette(), i, t, c; lut = new Uint32Array(2048);          // second half: the same colours, darkened for the 10-degree lines
      for (i = 0; i < 1024; i++) {
        t = COLD + (HOT - COLD) * i / 1023;
        c = t < T0 ? Lab.mix(P.cop, P.paper, t / T0) : t < 62 ? Lab.mix(P.paper, P.dic, (t - T0) / 42) : Lab.mix(P.dic, P.hot, (t - 62) / 38);
        lut[i] = 0xff000000 | (c[2] << 16) | (c[1] << 8) | c[0]; c = Lab.mix(c, P.ink, 0.55);
        lut[i + 1024] = 0xff000000 | (c[2] << 16) | (c[1] << 8) | c[0];
      }
    }

    function frame(dt) {
      // both plates share one clock, so the faster material sets how far one frame may go
      var want = Math.min(dt * speed, budget());
      if (hold && !mini) press();
      plates.forEach(function (p, i) { p.advance(MATERIALS[mats[i]].a, want); });
      clock += want;
      if (mini && clock > 34) restart();
      draw(); if (say) report();
    }
    function budget() { return limit * 0.2 * dx * dx / Math.max(MATERIALS[mats[0]].a, MATERIALS[mats[1]].a); }
    function topSpeed() { return Math.max(1, budget() / 0.017); }

    function press() {
      var R = 0.006, t = tool === "hot" ? HOT : COLD, i = Math.floor(hold[0] / dx), j = Math.floor(hold[1] / dx), r = Math.ceil(R / dx), x, y;
      plates.forEach(function (q) {
        for (y = Math.max(0, j - r); y <= Math.min(NY - 1, j + r); y++) for (x = Math.max(0, i - r); x <= Math.min(NX - 1, i + r); x++) if ((x - i) * (x - i) + (y - j) * (y - j) <= r * r) q.T[y * NX + x] = t;
      });
      touched = true;
    }

    function draw() {
      if (!plates.length) return;
      if (!lut) colours();
      var g = cv.ctx, P = Lab.palette(), w = cv.w, h = cv.h, gap = mini ? 4 : 8, H = Math.floor((h - gap) / 2), s = mini ? 1 : 1.5, pw = Math.round(w / s), ph = Math.round(H / s), i, x, y;
      if (off.width !== pw || off.height !== ph || !img) { off.width = pw; off.height = ph; img = octx.createImageData(pw, ph); }
      var px = new Uint32Array(img.data.buffer);
      g.fillStyle = Lab.css(P.paper); g.fillRect(0, 0, w, h);
      for (i = 0; i < 2; i++) {
        var T = plates[i].T, xs = NX / pw, ys = NY / ph, above = new Uint8Array(pw), band, prev;
        for (y = 0; y < ph; y++) {
          var Y = clamp((y + 0.5) * ys - 0.5, 0, NY - 1.001), yi = Y | 0, fy = Y - yi, row = yi * NX, o = y * pw;
          for (x = 0; x < pw; x++) {
            var X = (x + 0.5) * xs - 0.5; if (X < 0) X = 0; else if (X > NX - 1.001) X = NX - 1.001;
            var xi = X | 0, fx = X - xi, k = row + xi;
            var t = (T[k] * (1 - fx) + T[k + 1] * fx) * (1 - fy) + (T[k + NX] * (1 - fx) + T[k + NX + 1] * fx) * fy;
            band = (t + 0.02) / 10 | 0; if (!x) prev = band; if (!y) above[x] = band;
            px[o + x] = lut[(clamp(t * 10.23, 0, 1023) | 0) + (band !== prev || band !== above[x] ? 1024 : 0)];
            prev = band; above[x] = band;
          }
        }
        octx.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(off, 0, i * (H + gap), w, H);
        if (!mini) {      // at 20 °C a plate has the colour of the page, so it gets an outline, and the hot wall is drawn as a strip
          g.strokeStyle = Lab.css(P.soft, 0.5); g.lineWidth = 1; g.strokeRect(0.5, i * (H + gap) + 0.5, w - 1, H - 1);
          if (scene === "wall") { g.fillStyle = Lab.css(P.hot); g.fillRect(0, i * (H + gap), 6, H); }
        }
      }
      // labels
      g.textBaseline = "top"; g.font = Lab.font(mini ? 15 : 20, 700);
      for (i = 0; i < 2; i++) {
        var top = i * (H + gap), name = MATERIALS[mats[i]].name;
        g.textAlign = "right"; g.fillStyle = Lab.css(P.ink); g.fillText(name, w - 14, top + 12);
      }
      if (!mini && scene === "wall") {
        var X0 = probe * w; g.strokeStyle = Lab.css(P.ink); g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(X0, 0); g.lineTo(X0, h); g.stroke(); g.setLineDash([]);
        for (i = 0; i < 2; i++) {
          var cy = i * (H + gap) + H / 2, T1 = plates[i].at(probe * Lx, NY * dx / 2), txt = T1.toFixed(1) + " °C", bw;
          g.font = Lab.font(16, 700); bw = g.measureText(txt).width + 18;
          g.fillStyle = Lab.css(P.ink); g.beginPath(); g.arc(X0, cy, 6, 0, 7); g.fill();
          var bx = X0 + bw + 20 > w ? X0 - bw - 12 : X0 + 12; g.fillRect(bx, cy - 15, bw, 30);
          g.fillStyle = Lab.css(P.paper); g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(txt, bx + 9, cy + 1); g.textBaseline = "top";
        }
      }
    }

    function time(s) { return s < 100 ? s.toFixed(1) + " s" : s < 7200 ? (s / 60).toFixed(1) + " min" : (s / 3600).toFixed(1) + " h"; }
    function report() {
      say("t", time(clock));
      mats.forEach(function (m, i) {
        var a = MATERIALS[m].a, x = probe * Lx, th = T0 + (HOT - T0) * erfc(x / (2 * Math.sqrt(a * Math.max(clock, 1e-9))));
        var far = Math.sqrt(a * clock) > Lx / 3.6;  // once heat reaches the far edge the formula no longer applies
        say("d" + i, (1000 * Math.sqrt(a * clock)).toFixed(1) + " mm");
        say("p" + i, scene !== "wall" || touched ? "only for the hot wall" : far ? "plate too short now" : plates[i].at(x, NY * dx / 2).toFixed(1) + " and " + th.toFixed(1) + " °C");
      });
    }

    loop = Lab.run(host, frame);
    Lab.onTheme(function () { colours(); draw(); });
    host.plates = function () { return { plates: plates, clock: clock }; };
    if (mini) return;

    var names = Object.keys(MATERIALS).map(function (m) { return [m, MATERIALS[m].name]; });
    ["Top plate", "Bottom plate"].forEach(function (label, i) {
      var box = Lab.tag("div", "ctl"), l = Lab.tag("label", "", label), e = document.createElement("select"); e.id = "mat" + i; l.htmlFor = e.id;
      names.forEach(function (n) { var o = Lab.tag("option", "", n[1]); o.value = n[0]; o.selected = n[0] === mats[i]; e.appendChild(o); });
      e.addEventListener("change", function () { mats[i] = e.value; restart(); rest(); cap(); draw(); report(); }); box.append(l, e); panel.appendChild(box); sel.push(e);
    });
    sceneCtl = Lab.choice(panel, { label: "Heat from", value: scene, options: [["wall", "Hot left wall"], ["rod", "Your pointer"]], on: function (v) { scene = v; restart(); rest(); draw(); report(); } });
    speedCtl = Lab.slider(panel, { label: "Clock speed", min: 1, max: 1000, value: speed, log: true, show: function (v) { return (v < 10 ? v.toFixed(1) : Math.round(v)) + " × real time"; }, on: function (v) { speed = Math.min(v, topSpeed()); if (v > speed) speedCtl.set(speed, true); } });
    function cap() { if (speed > topSpeed()) { speed = topSpeed(); speedCtl.set(speed, true); } }
    Lab.choice(panel, { label: "Pointer is", value: tool, options: [["hot", "100 °C"], ["cold", "0 °C"]], on: function (v) { tool = v; } });
    say = Lab.readout(panel, [["t", "Time on the clock"], ["d0", "√(αt), top"], ["d1", "√(αt), bottom"], ["p0", "Probe, top: simulated and exact"], ["p1", "Probe, bottom: simulated and exact"]]);
    var row = Lab.tag("div", "acts"); panel.appendChild(row);
    Lab.button(row, loop.paused ? "Play" : "Pause", function (b) { b.textContent = loop.toggle() ? "Play" : "Pause"; });
    Lab.button(row, "Start again", function () { restart(); draw(); report(); });

    /* pointer: near the dashed line it moves the probe, elsewhere it heats or cools */
    var moving = false;
    function pos(e) { var r = cv.el.getBoundingClientRect(), y = e.clientY - r.top, H = (cv.h - 8) / 2, i = y > H + 4 ? 1 : 0; return [(e.clientX - r.left) / r.width * Lx, clamp((y - i * (H + 8)) / H, 0, 0.999) * NY * dx, i]; }
    cv.el.addEventListener("pointerdown", function (e) { try { cv.el.setPointerCapture(e.pointerId); } catch (x) {} var p = pos(e); if (scene === "wall" && Math.abs(p[0] / Lx - probe) * cv.w < 22) moving = true; else { hold = p; if (loop.paused) { press(); draw(); } } });
    cv.el.addEventListener("pointermove", function (e) {
      var p = pos(e); if (moving) { probe = clamp(p[0] / Lx, 0.02, 0.98); draw(); report(); } else if (hold) { hold = p; }
      else cv.el.style.cursor = scene === "wall" && Math.abs(p[0] / Lx - probe) * cv.w < 22 ? "ew-resize" : "crosshair";
    });
    ["pointerup", "pointercancel"].forEach(function (t) { cv.el.addEventListener(t, function () { moving = false; hold = null; }); });
    report();
    host.preset = function (o) {
      if (o.mats) { mats = o.mats.slice(); sel.forEach(function (e, i) { e.value = mats[i]; }); }
      if (o.scene) { scene = o.scene; sceneCtl.set(scene, true); }
      if (o.speed) { speed = Math.min(o.speed, topSpeed()); speedCtl.set(speed, true); }
      restart(); loop.play(); row.firstChild.textContent = "Pause";
    };
  };
  Lab.sims.heat.parts = { Plate: Plate, MATERIALS: MATERIALS, erfc: erfc };
})();
