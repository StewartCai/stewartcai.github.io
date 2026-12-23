/* Flow past anything: a small water tunnel. Needs flow.js and lab.js. */
(function () {
  "use strict";
  var clamp = Lab.clamp;

  /* Paint the dye field into 32-bit pixels.
   * On a light page the inks absorb light (multiply); on a dark page they glow (blend towards the ink). */
  Lab.paintDye = function (dye, out, across) {
    var P = Lab.palette(), k = [P.nic, P.cop, P.dic], b = P.paper, mx = dye.mx, my = dye.my;
    var c0 = dye.c[0], c1 = dye.c[1], c2 = dye.c[2], q = [], i, ch;
    for (i = 0; i < 3; i++) for (ch = 0; ch < 3; ch++) q.push(P.dark ? k[i][ch] - b[ch] : 1 - k[i][ch] / 255);
    var q0 = q[0], q1 = q[1], q2 = q[2], q3 = q[3], q4 = q[4], q5 = q[5], q6 = q[6], q7 = q[7], q8 = q[8];
    var b0 = b[0], b1 = b[1], b2 = b[2], n = mx * my, dark = P.dark;
    for (i = 0; i < n; i++) {
      var A = c0[i], B = c1[i], C = c2[i], r, g, l;
      if (A < 0.004 && B < 0.004 && C < 0.004) { r = b0; g = b1; l = b2; }
      else if (dark) {
        r = b0 + q0 * A + q3 * B + q6 * C; g = b1 + q1 * A + q4 * B + q7 * C; l = b2 + q2 * A + q5 * B + q8 * C;
        if (r > 255) r = 255; if (g > 255) g = 255; if (l > 255) l = 255;
      } else {
        r = b0 * (1 - q0 * A) * (1 - q3 * B) * (1 - q6 * C); g = b1 * (1 - q1 * A) * (1 - q4 * B) * (1 - q7 * C); l = b2 * (1 - q2 * A) * (1 - q5 * B) * (1 - q8 * C);
      }
      // `across` turns the picture on its side, for water that falls down the screen
      out[across ? (i % mx) * my + ((i / mx) | 0) : i] = 0xff000000 | (l << 16) | (g << 8) | r;
    }
  };

  // lanes of ink with clear water in between
  Lab.lanes = function (rows, wanted) {
    var seq = [0, -1, 1, -1, 2, -1], n = Math.max(1, Math.round(wanted / 6)) * 6, w = rows / n;
    return function (j, ink) { return seq[Math.floor((j + 0.5) / w) % 6] === ink ? 1 : 0; };
  };

  var SHAPES = {
    cylinder: function (g, W, H) { g.beginPath(); g.arc(W * 0.24, H / 2, H / 16, 0, 7); g.fill(); },
    square: function (g, W, H) { g.fillRect(W * 0.24 - H / 16, H / 2 - H / 16, H / 8, H / 8); },
    wing: function (g, W, H) {
      // NACA 0015 at 18 degrees, chord 0.42 of the tunnel height
      var c = H * 0.42, i, x, t, up = [], dn = [];
      for (i = 0; i <= 40; i++) { x = Math.pow(i / 40, 1.6); t = 0.75 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1015 * x * x * x * x); up.push([x, -t]); dn.unshift([x, t]); }
      g.save(); g.translate(W * 0.18, H * 0.42); g.rotate(18 * Math.PI / 180); g.beginPath();
      up.concat(dn).forEach(function (p, k) { g[k ? "lineTo" : "moveTo"](p[0] * c, p[1] * c); }); g.closePath(); g.fill(); g.restore();
    },
    bank: function (g, W, H) {
      var d = H / 9, r, c; // staggered rows, pitch 2 diameters both ways (4.5 tubes high, so the pattern wraps)
      for (c = 0; c < 4; c++) for (r = -1; r < 5; r++) { g.beginPath(); g.arc(W * 0.16 + c * 2 * d, H * (r + (c % 2 ? 0.5 : 0) + 0.25) / 4, d / 2, 0, 7); g.fill(); }
    },
    empty: function () {}
  };

  /* Finds the shedding beat in the sideways force. A beat counts when the force has swung clearly to one
   * side and then clearly to the other, so small ripples are ignored. */
  function Beat() { this.amp = 0; this.low = false; this.at = []; this.L = 0; }
  Beat.prototype.add = function (force, t) {
    var L = this.L += (force - this.L) / 80;     // smooth over a few cells' worth of sound
    this.amp = Math.max(this.amp * 0.9997, Math.abs(L));
    if (L < -0.3 * this.amp) this.low = true;
    if (this.low && L > 0.3 * this.amp) { this.low = false; this.at.push(t); if (this.at.length > 6) this.at.shift(); }
  };
  Beat.prototype.period = function (now) { // 0 while there is no steady beat
    var a = this.at, n = a.length - 1, m, i; if (n < 4 || this.amp < 0.03) return 0;
    m = (a[n] - a[0]) / n; if (now - a[n] > 2 * m) return 0;
    for (i = 1; i <= n; i++) if (Math.abs(a[i] - a[i - 1] - m) > 0.15 * m) return 0;
    return m;
  };

  Lab.sims.flow = function (host, panel, mini) {
    var cv, fl, dye, NX, NY, small, sctx, spix, simg, wall, wctx, mask, mctx, inlet;
    var shape = "cylinder", view = mini ? "dye" : "dye", tool = "stir", Re = mini ? 160 : 100, D = 1, K = 4;
    var pts = [], steps = 5, cost = 0, say, reCtl, shapeCtl, viewCtl, loop;
    var beat = new Beat(), cd = 0, since = 0, pace = Lab.pace(), job = 0;

    host.classList.add("stage-flow");
    cv = Lab.canvas(host, "Water flowing past an obstacle, coloured with streaks of dye", build);
    cv.start();

    function build(w, h) {
      NY = mini ? 84 : (w < 600 ? 96 : 120); NX = Math.round(NY * w / h);
      if (NX > 380) { NX = 380; NY = Math.round(380 * h / w); } else if (NX < 90) { NX = 90; NY = Math.round(90 * h / w); }      // cells stay square, so a cylinder stays round
      fl = new Flow(NX, NY, { u0: 0.08, nu: 0.01, smagorinsky: 0.1 });
      dye = new Dye(fl, 2, 3, 0.05); inlet = Lab.lanes(dye.my, mini ? 18 : 24); dye.fill(inlet);
      small = document.createElement("canvas"); sctx = small.getContext("2d");
      wall = document.createElement("canvas"); wall.width = NX * K; wall.height = NY * K; wctx = wall.getContext("2d");
      mask = document.createElement("canvas"); mask.width = NX; mask.height = NY; mctx = mask.getContext("2d", { willReadFrequently: true });
      place(shape);
      draw(); settle();
    }

    // with animations turned off, show a finished wake instead of straight stripes
    function settle() {
      if (!loop || !loop.paused) return;
      var me = ++job, left = Math.round(NX / fl.u0);
      Lab.still(loop, function () {
        if (me !== job) return false;
        for (var i = 0; i < 8; i++) { fl.step(); if (!mini) stats(); }
        dye.advect(8, inlet); left -= 8;
        return left > 0;
      }, function () { if (me !== job) return; if (!fl.ok()) { fl.reset(); dye.fill(inlet); restat(); } draw(); if (say) report(); }, mini ? null : host);
    }

    function place(name) {
      job++; shape = name; wctx.clearRect(0, 0, wall.width, wall.height); wctx.fillStyle = "#000";
      SHAPES[name](wctx, wall.width, wall.height); solidify(); restat();
      if (name !== "empty") fl.nudge(NX * 0.24 + NY * 0.2, NY / 2, NY / 9);
    }
    function solidify() {
      mctx.clearRect(0, 0, NX, NY); mctx.imageSmoothingQuality = "high"; mctx.drawImage(wall, 0, 0, NX, NY);
      var a = mctx.getImageData(0, 0, NX, NY).data;
      fl.setSolid(function (x, y) { return a[(y * NX + x) * 4 + 3] > 127; });
      measure();
    }
    // the size used in the Reynolds number: how much of the stream the obstacle blocks
    function measure() {
      var y, x, hit = 0;
      if (shape === "bank") D = NY / 9;
      else { for (y = 0; y < NY; y++) for (x = 0; x < NX; x++) if (fl.solid[fl.idx(x, y)]) { hit++; break; } D = hit || NY / 8; }
      fl.nu = fl.u0 * D / Re;
    }
    function restat() { beat = new Beat(); cd = 0; since = 0; }

    // drag comes from the force on the walls; the first 2500 steps after a change do not count
    function stats() {
      var F = fl.u0 * fl.u0 * D / 2; since++;
      if (since > 2500) cd += (fl.dragX / F - cd) / Math.min(since - 2500, 5000);
      if (since > 1000) beat.add(fl.liftY / F, fl.time);
    }

    function frame(dt) {
      var n = pace(dt, steps), t0 = performance.now(), i;
      if (!n) return;
      stir();
      for (i = 0; i < n; i++) { fl.step(); if (!mini) stats(); }
      if (view === "dye" || mini) dye.advect(n, inlet);
      if (!fl.ok()) { fl.reset(); dye.fill(inlet); restat(); }
      draw();
      cost += (performance.now() - t0 - cost) * 0.1;           // keep each frame short on slow machines
      if (cost > 15 && steps > 2) { steps--; cost *= 0.8; } else if (cost < 8 && steps < (mini ? 5 : 8)) { steps++; cost *= 1.15; }
      if (say && fl.time % 5 < n) report();
    }

    function draw() {
      if (!fl) return;
      var P = Lab.palette(), w, h, x, y, k, o;
      if (view === "dye") { w = dye.mx; h = dye.my; } else { w = NX; h = NY; }
      if (small.width !== w || small.height !== h || !simg) { small.width = w; small.height = h; simg = sctx.createImageData(w, h); spix = new Uint32Array(simg.data.buffer); }
      if (view === "dye") Lab.paintDye(dye, spix, false);
      else {
        var W = fl.W, U = fl.ux, V = fl.uy, b = P.paper, warm = P.dic, hot = P.hot, blue = P.cop;
        for (y = 0; y < NY; y++) for (x = 0; x < NX; x++) {
          k = fl.idx(x, y); var c, s;
          if (view === "spin") {
            s = x && x < NX - 1 ? (V[k + 1] - V[k - 1] - U[k + W] + U[k - W]) * D / fl.u0 / 5 : 0;
            c = Lab.mix(b, s > 0 ? warm : blue, 1 - Math.exp(-Math.abs(s) * 1.3));
          } else {
            s = Math.sqrt(U[k] * U[k] + V[k] * V[k]) / fl.u0;
            c = s < 1 ? Lab.mix(blue, b, s) : s < 1.7 ? Lab.mix(b, warm, (s - 1) / 0.7) : Lab.mix(warm, hot, clamp((s - 1.7) / 0.8, 0, 1));
          }
          spix[y * NX + x] = 0xff000000 | (c[2] << 16) | (c[1] << 8) | c[0];
        }
      }
      sctx.putImageData(simg, 0, 0);
      o = cv.ctx; o.imageSmoothingEnabled = true; o.imageSmoothingQuality = "high";
      o.drawImage(small, 0, 0, cv.w, cv.h);
      // walls: the drawing itself, tinted with the ink colour, so edges stay sharp
      o.save(); o.shadowColor = "transparent"; o.filter = "none";
      wctx.globalCompositeOperation = "source-in"; wctx.fillStyle = Lab.css(P.ink); wctx.fillRect(0, 0, wall.width, wall.height); wctx.globalCompositeOperation = "source-over";
      o.drawImage(wall, 0, 0, cv.w, cv.h); o.restore();
    }

    /* ---- stirring and drawing ---- */
    function at(e) { var r = cv.el.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * NX, (e.clientY - r.top) / r.height * NY]; }
    function stir() {
      var FX = fl.fx, FY = fl.fy, i, x, y, R = NY / 14;
      if (fl.forced) { FX.fill(0); FY.fill(0); fl.forced = false; }
      for (i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i], vx = clamp((b[0] - a[0]) * 0.03, -0.15, 0.15), vy = clamp((b[1] - a[1]) * 0.03, -0.15, 0.15);
        for (y = Math.max(0, Math.floor(b[1] - R)); y < Math.min(NY, b[1] + R); y++) for (x = Math.max(1, Math.floor(b[0] - R)); x < Math.min(NX - 1, b[0] + R); x++) {
          var g = Math.exp(-((x - b[0]) * (x - b[0]) + (y - b[1]) * (y - b[1])) / (R * R / 2)), k = fl.idx(x, y);
          FX[k] += (vx - fl.ux[k] * 0.3) * g * 0.12; FY[k] += (vy - fl.uy[k] * 0.3) * g * 0.12;
        }
        fl.forced = true;
      }
      pts = pts.slice(-1);
      if (!down) pts = [];
    }
    var down = false, last = null;
    if (!mini) {
      cv.el.addEventListener("pointerdown", function (e) { down = true; try { cv.el.setPointerCapture(e.pointerId); } catch (x) {} last = at(e); pts = [last]; if (tool !== "stir") brush(last, last); });
      cv.el.addEventListener("pointermove", function (e) { if (!down) return; var p = at(e); if (tool === "stir") pts.push(p); else brush(last, p); last = p; });
      ["pointerup", "pointercancel"].forEach(function (t) { cv.el.addEventListener(t, function () { down = false; if (tool !== "stir") restat(); }); });
    }
    function brush(a, b) {
      wctx.save(); wctx.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over";
      wctx.lineCap = "round"; wctx.lineWidth = NY * K * (tool === "erase" ? 0.09 : 0.045); wctx.strokeStyle = "#000";
      wctx.beginPath(); wctx.moveTo(a[0] * K, a[1] * K); wctx.lineTo(b[0] * K + 0.01, b[1] * K); wctx.stroke(); wctx.restore();
      if (shape !== "own") shape = "own";
      solidify(); if (loop && loop.paused) draw();
    }

    function regime() {
      if (shape === "bank") return "rows of tubes, as in a heat exchanger";
      if (shape !== "cylinder") return "";
      return Re < 5 ? "creeping flow" : Re < 47 ? "two steady eddies" : Re < 190 ? "regular vortex street" : "irregular wake";
    }
    function report() {
      var T = shape === "empty" ? 0 : beat.period(fl.time), St = T ? D / (T * fl.u0) : 0;
      say("re", Math.round(Re) + (regime() ? ", " + regime() : ""));
      say("cd", since < 4000 || shape === "empty" || shape === "bank" ? "settling" : cd.toFixed(2));
      say("st", St ? St.toFixed(3) : "no steady beat yet");
    }

    loop = Lab.run(host, frame);
    Lab.onTheme(draw); settle();
    if (mini) return;

    /* ---- panel ---- */
    shapeCtl = Lab.choice(panel, { label: "Obstacle", value: shape, options: [["cylinder", "Cylinder"], ["square", "Square"], ["wing", "Wing"], ["bank", "Tube bank"], ["empty", "Nothing"]], on: function (v) { place(v); if (loop.paused) { draw(); if (Lab.reduced()) settle(); } } });
    reCtl = Lab.slider(panel, { label: "Reynolds number", min: 10, max: 1000, value: Re, log: true, show: function (v) { return String(Math.round(v)); }, on: function (v) { Re = v; measure(); restat(); } });
    viewCtl = Lab.choice(panel, { label: "Show", value: view, options: [["dye", "Dye"], ["spin", "Spin"], ["speed", "Speed"]], on: function (v) { view = v; if (v === "dye") dye.fill(inlet); if (loop.paused) draw(); } });
    Lab.choice(panel, { label: "Your pointer", value: tool, options: [["stir", "Stirs"], ["wall", "Draws walls"], ["erase", "Erases"]], on: function (v) { tool = v; cv.el.style.cursor = v === "stir" ? "grab" : "crosshair"; } });
    say = Lab.readout(panel, [["re", "Reynolds number"], ["cd", "Drag coefficient"], ["st", "Strouhal number"]]);
    var row = Lab.tag("div", "acts"); panel.appendChild(row);
    Lab.button(row, loop.paused ? "Play" : "Pause", function (b) { b.textContent = loop.toggle() ? "Play" : "Pause"; });
    Lab.button(row, "Start again", function () { fl.reset(); dye.fill(inlet); place(shape === "own" ? "cylinder" : shape); shapeCtl.set(shape, true); draw(); });
    report();
    host.preset = function (o) {
      if (o.shape) { shapeCtl.set(o.shape, true); place(o.shape); }
      if (o.re) { reCtl.set(o.re); }
      if (o.view) { viewCtl.set(o.view); }
      loop.play(); row.firstChild.textContent = "Pause";
    };
  };
  Lab.sims.flow.parts = { Beat: Beat };
})();
