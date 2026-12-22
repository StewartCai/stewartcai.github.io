/* Distillation: a McCabe-Thiele diagram you can drag, next to the column it describes. Needs lab.js. */
(function () {
  "use strict";
  var clamp = Lab.clamp;

  /* p: a (relative volatility), z, xD, xB, q (liquid fraction of the feed), m (reflux as a multiple of the minimum) */
  function solve(p) {
    var a = p.a, z = p.z, xD = p.xD, xB = p.xB, q = p.q, r = {};
    var eq = r.eq = function (x) { return a * x / (1 + (a - 1) * x); };
    var inv = r.inv = function (y) { return y / (a - (a - 1) * y); };
    // pinch: where the feed line meets the equilibrium curve
    if (Math.abs(q - 1) < 1e-6) r.xp = z;
    else {
      var A = q * (a - 1), B = q - z * (a - 1) - a * (q - 1), C = -z;
      r.xp = Math.abs(A) < 1e-9 ? -C / B : (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A);
    }
    r.yp = eq(r.xp);
    // the second limit matters for a vapour feed: below it no vapour is left to rise from the reboiler
    r.Rmin = Math.max(0, (xD - r.yp) / (r.yp - r.xp), (1 - q) * (xD - xB) / (z - xB) - 1);
    r.R = r.Rmin * p.m;
    // operating lines cross on the feed line
    r.xi = ((r.R + 1) * z + (q - 1) * xD) / (r.R + q); r.yi = (r.R * z + q * xD) / (r.R + q);
    var s = r.R / (r.R + 1), t = (r.yi - xB) / (r.xi - xB);
    r.op = function (x) { return x >= r.xi ? s * x + xD / (r.R + 1) : xB + t * (x - xB); };
    // step down from the top; the last stage is the reboiler
    var x = xD, y = xD, pts = [[xD, xD]], n = 0, feed = 0, last;
    while (n < 400) {
      last = x; x = inv(y); n++; pts.push([x, y]);
      if (!feed && x <= r.xi) feed = n;
      if (x <= xB) break;
      y = r.op(x); pts.push([x, y]);
    }
    r.pts = pts; r.n = n; r.feed = feed || n; r.frac = n - 1 + (last - xB) / (last - x);
    r.Nmin = Math.log(xD / (1 - xD) * (1 - xB) / xB) / Math.log(a);
    r.D = 100 * (z - xB) / (xD - xB); r.B = 100 - r.D;
    r.L = r.R * r.D; r.V = r.L + r.D; r.V2 = r.V - (1 - q) * 100; r.L2 = r.L + q * 100;
    return r;
  }

  Lab.sims.column = function (host, panel, mini) {
    var p = { a: 2.5, z: 0.45, xD: 0.95, xB: 0.05, q: 1, m: 1.4 }, r = solve(p), cv, clock = 0, g, geo = {}, grab = null, ctl = {}, say, loop, curve = [];
    host.classList.add("stage-column");
    cv = Lab.canvas(host, "McCabe–Thiele diagram and distillation column", function () { draw(); });
    cv.start();

    function update() { r = solve(p); curve = mini ? [] : reflux(); draw(); if (say) report(); }
    function reflux() { // stages against reflux, for the small chart
      var out = [], m; for (m = 1.03; m < 3.02; m *= 1.03) { var s = solve({ a: p.a, z: p.z, xD: p.xD, xB: p.xB, q: p.q, m: m }); out.push([m, s.frac]); } return out;
    }

    function layout() {
      var w = cv.w, h = cv.h;
      if (mini) { var S = Math.min(w, h) - 34; geo = { x: (w - S) / 2, y: (h - S) / 2, s: S }; return; }
      var wide = w > 760, s2 = Math.min(h - 70, wide ? w * 0.42 : w - 70);
      if (wide) geo = { x: w * 0.5 - s2 / 2 + 10, y: 24, s: s2, col: { x: w * 0.5 - s2 / 2 - 170, y: 40, w: 74, h: h - 100 }, cur: { x: w * 0.5 + s2 / 2 + 90, y: h * 0.28, w: Math.min(260, w * 0.5 - s2 / 2 - 120), h: h * 0.42 } };
      else geo = { x: 52, y: 18, s: Math.min(s2, h - 70) };
    }
    function X(v) { return geo.x + v * geo.s; } function Y(v) { return geo.y + (1 - v) * geo.s; }
    function line(pts, c, w, dash) { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); pts.forEach(function (q, i) { g[i ? "lineTo" : "moveTo"](X(q[0]), Y(q[1])); }); g.stroke(); g.setLineDash([]); }

    function draw() {
      if (!cv) return;
      g = cv.ctx; layout();
      var P = Lab.palette(), ink = Lab.css(P.ink), soft = Lab.css(P.soft), ln = Lab.css(P.line), perm = Lab.css(P.perm), cop = Lab.css(P.cop), dic = Lab.css(P.dic), i, e = [];
      g.clearRect(0, 0, cv.w, cv.h); g.lineJoin = "round"; g.lineCap = "round";
      // area under the steps, so the staircase reads as one shape
      g.fillStyle = Lab.css(P.dic, P.dark ? 0.24 : 0.16); g.beginPath();
      r.pts.forEach(function (q, k) { g[k ? "lineTo" : "moveTo"](X(q[0]), Y(q[1])); });
      var end = r.pts[r.pts.length - 1]; g.lineTo(X(end[0]), Y(Math.max(end[0], 0))); g.closePath(); g.fill();
      if (!mini) {
        g.fillStyle = soft; g.font = Lab.font(13); g.textAlign = "center"; g.textBaseline = "top";
        for (i = 0; i <= 5; i++) { line([[i / 5, 0], [i / 5, 1]], ln, 1); line([[0, i / 5], [1, i / 5]], ln, 1); g.fillText((i / 5).toFixed(1), X(i / 5), Y(0) + 7); }
        g.textAlign = "right"; g.textBaseline = "middle"; for (i = 1; i <= 5; i++) g.fillText((i / 5).toFixed(1), X(0) - 8, Y(i / 5));
        g.textAlign = "center"; g.fillStyle = ink; g.font = Lab.font(14, 600); g.fillText("Light component in the liquid, x", X(0.5), Y(0) + 36);
        g.save(); g.translate(X(0) - 42, Y(0.5)); g.rotate(-Math.PI / 2); g.fillText("in the vapour, y", 0, 0); g.restore();
      }
      line([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], ink, 1.5); line([[0, 0], [1, 1]], soft, 1.2);
      for (i = 0; i <= 80; i++) e.push([i / 80, r.eq(i / 80)]);
      line(e, ink, mini ? 2.5 : 3);
      line([[p.z, p.z], [r.xp, r.yp]], soft, 1.5, [4, 4]);
      line([[p.xD, p.xD], [r.xi, r.yi]], perm, 3); line([[r.xi, r.yi], [p.xB, p.xB]], cop, 3);
      line(r.pts, dic, mini ? 2.2 : 2.4);
      if (mini) return;
      [["xB", p.xB, cop], ["z", p.z, ink], ["xD", p.xD, perm]].forEach(function (h) {
        g.fillStyle = Lab.css(P.paper); g.strokeStyle = h[2]; g.lineWidth = 4; g.beginPath(); g.arc(X(h[1]), Y(h[1]), grab === h[0] ? 11 : 9, 0, 7); g.fill(); g.stroke();
      });
      g.font = Lab.font(14, 700); g.textAlign = "left"; g.textBaseline = "middle";
      [["bottoms", p.xB, cop], ["feed", p.z, ink], ["distillate", p.xD, perm]].forEach(function (h) { g.fillStyle = h[2]; var tight = h[1] > 0.84; g.textAlign = tight ? "right" : "left"; g.fillText(h[0], tight ? X(1) - 8 : X(h[1]) + 14, Math.min(Y(h[1]) + (tight ? 58 : 12), Y(0) - 11)); });
      if (geo.col) { column(P); chart(P); }
    }

    // the column itself: one tray per ideal stage, coloured by what is boiling on it
    function column(P) {
      var c = geo.col, n = Math.max(1, r.n - 1), i, x = c.x, y = c.y + 34, w = c.w, h = c.h - 68, ink = Lab.css(P.ink), th = h / n, shown = Math.min(n, 60);
      function shade(v) { return Lab.css(Lab.mix(P.cop, P.perm, clamp(v, 0, 1)), 0.9); }
      var xs = r.pts.filter(function (q, k) { return k % 2 === 1; }).map(function (q) { return q[0]; });
      g.save(); g.beginPath(); round(x, y - 14, w, h + 28, 26); g.clip();
      g.fillStyle = Lab.css(P.tint); g.fillRect(x, y - 14, w, h + 28);
      for (i = 0; i < shown; i++) { var yy = y + (i + 1) * h / shown, v = xs[Math.min(xs.length - 1, Math.floor(i * n / shown))]; g.fillStyle = shade(v); g.fillRect(x, yy - Math.min(h / shown * 0.55, 13), w, Math.min(h / shown * 0.55, 13)); }
      // vapour going up, liquid coming down
      for (i = 0; i < 26; i++) {
        var f = (i * 0.381 + clock * 0.13) % 1, bx = x + 12 + (i * 37 % (w - 24)); g.fillStyle = Lab.css(P.paper, 0.85); g.beginPath(); g.arc(bx, y + h - f * h, 2.2, 0, 7); g.fill();
      }
      g.restore();
      g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); round(x, y - 14, w, h + 28, 26); g.stroke();
      // condenser, reboiler, streams
      var fy = y + h * clamp((r.feed - 0.5) / n, 0.04, 0.96), cx = x + w + 34, ty = c.y + 2, by = y + h + 40;
      g.lineWidth = 2.5; pipe([[x + w / 2, y - 14], [x + w / 2, ty], [cx - 13, ty]]); pipe([[cx, ty + 13], [cx, ty + 44], [x + w, ty + 44]]);
      pipe([[x + w / 2, y + h + 14], [x + w / 2, by], [cx - 13, by]]); pipe([[cx, by - 13], [cx, by - 46], [x + w, by - 46]]);
      pipe([[x - 46, fy], [x, fy]]); arrow(x, fy, 1);
      disc(cx, ty, P.cop, P); disc(cx, by, P.dic, P);
      g.font = Lab.font(14, 700); g.fillStyle = ink; g.textBaseline = "middle"; g.textAlign = "right"; g.fillText("Feed", x - 8, fy - 14);
      g.textAlign = "left"; g.fillText("D", cx + 20, ty); g.fillText("B", cx + 20, by);
      function round(X0, Y0, W, H, R) { g.moveTo(X0 + R, Y0); g.arcTo(X0 + W, Y0, X0 + W, Y0 + H, R); g.arcTo(X0 + W, Y0 + H, X0, Y0 + H, R); g.arcTo(X0, Y0 + H, X0, Y0, R); g.arcTo(X0, Y0, X0 + W, Y0, R); g.closePath(); }
      function pipe(q) { g.strokeStyle = ink; g.beginPath(); q.forEach(function (a, k) { g[k ? "lineTo" : "moveTo"](a[0], a[1]); }); g.stroke(); }
      function arrow(ax, ay, d) { g.fillStyle = ink; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax - 10 * d, ay - 5); g.lineTo(ax - 10 * d, ay + 5); g.fill(); }
      function disc(ax, ay, c1, P1) { g.fillStyle = Lab.css(c1); g.strokeStyle = Lab.css(P1.ink); g.lineWidth = 2.5; g.beginPath(); g.arc(ax, ay, 13, 0, 7); g.fill(); g.stroke(); }
    }

    // how many stages each reflux would need
    function chart(P) {
      var c = geo.cur; if (c.w < 130 || !curve.length) return;
      var top = Math.min(80, Math.ceil(curve[0][1] / 5) * 5), fx = function (m) { return c.x + (m - 1) / 2 * c.w; }, fy = function (n) { return c.y + c.h - clamp(n / top, 0, 1) * c.h; }, ink = Lab.css(P.ink);
      g.font = Lab.font(14, 700); g.fillStyle = ink; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillText("Stages needed", c.x, c.y - 14);
      g.strokeStyle = Lab.css(P.line); g.lineWidth = 1; g.strokeRect(c.x, c.y, c.w, c.h);
      g.strokeStyle = Lab.css(P.soft); g.setLineDash([4, 4]); g.beginPath(); g.moveTo(c.x, fy(r.Nmin)); g.lineTo(c.x + c.w, fy(r.Nmin)); g.stroke(); g.setLineDash([]);
      g.strokeStyle = Lab.css(P.dic); g.lineWidth = 3; g.beginPath(); curve.forEach(function (q, i) { g[i ? "lineTo" : "moveTo"](fx(q[0]), fy(q[1])); }); g.stroke();
      g.fillStyle = ink; g.beginPath(); g.arc(fx(clamp(p.m, 1, 3)), fy(r.frac), 6, 0, 7); g.fill();
      g.font = Lab.font(13); g.fillStyle = Lab.css(P.soft); g.textBaseline = "top"; g.textAlign = "left"; g.fillText("1", c.x, c.y + c.h + 6); g.textAlign = "center"; g.fillText("2", fx(2), c.y + c.h + 6); g.textAlign = "right"; g.fillText("3", c.x + c.w, c.y + c.h + 6); g.fillText("reflux, times the minimum", c.x + c.w, c.y + c.h + 24);
      g.textAlign = "right"; var low = c.y + c.h - fy(r.Nmin) > 21; g.textBaseline = low ? "top" : "bottom"; g.fillText("fewest possible: " + r.Nmin.toFixed(1), c.x + c.w - 4, fy(r.Nmin) + (low ? 5 : -3));      // under the line, away from the curve
    }

    function report() {
      say("n", r.n >= 400 ? "more than 400" : r.n + " (" + r.frac.toFixed(1) + ")"); say("f", "stage " + r.feed + " from the top");
      say("r", r.R.toFixed(2) + ", minimum " + r.Rmin.toFixed(2)); say("d", r.D.toFixed(1) + " and " + r.B.toFixed(1) + " kmol/h"); say("v", r.V2.toFixed(0) + " kmol/h");
    }

    if (mini) {
      loop = Lab.run(host, function (dt) { clock += dt; p.m = 1.75 + 0.62 * Math.sin(clock * 0.45); p.xD = 0.94 + 0.03 * Math.sin(clock * 0.31); update(); });
      Lab.onTheme(draw); update(); return;
    }
    loop = Lab.run(host, function (dt) { clock += dt; draw(); });
    Lab.onTheme(draw);

    ctl.a = Lab.slider(panel, { label: "Relative volatility α", min: 1.1, max: 6, value: p.a, log: true, show: function (v) { return v.toFixed(2); }, on: function (v) { p.a = v; update(); } });
    ctl.m = Lab.slider(panel, { label: "Reflux, times the minimum", min: 1.02, max: 3, value: p.m, show: function (v) { return v.toFixed(2) + " ×"; }, on: function (v) { p.m = v; update(); } });
    ctl.q = Lab.slider(panel, { label: "Liquid part of the feed q", min: -0.3, max: 1.3, value: p.q, step: 0.05, show: function (v) { return v.toFixed(2) + (v > 1.01 ? ", cold liquid" : v > 0.99 ? ", boiling liquid" : v > 0.01 ? ", part vapour" : v > -0.01 ? ", saturated vapour" : ", hot vapour"); }, on: function (v) { p.q = v; update(); } });
    ctl.xD = Lab.slider(panel, { label: "Distillate purity", min: 0.55, max: 0.995, value: p.xD, step: 0.005, show: function (v) { return (100 * v).toFixed(1) + " %"; }, on: function (v) { set("xD", v); } });
    ctl.z = Lab.slider(panel, { label: "Feed", min: 0.05, max: 0.95, value: p.z, step: 0.005, show: function (v) { return (100 * v).toFixed(1) + " %"; }, on: function (v) { set("z", v); } });
    ctl.xB = Lab.slider(panel, { label: "Left in the bottoms", min: 0.005, max: 0.45, value: p.xB, step: 0.005, show: function (v) { return (100 * v).toFixed(1) + " %"; }, on: function (v) { set("xB", v); } });
    say = Lab.readout(panel, [["n", "Ideal stages, reboiler included"], ["f", "Feed enters at"], ["r", "Reflux ratio"], ["d", "Distillate and bottoms, per 100 kmol/h"], ["v", "Boil-up"]]);
    // keep bottoms < feed < distillate
    function set(k, v) {
      if (k === "xD") p.xD = clamp(v, Math.max(0.55, p.z + 0.03), 0.995); else if (k === "xB") p.xB = clamp(v, 0.005, Math.min(0.45, p.z - 0.03)); else p.z = clamp(v, p.xB + 0.03, p.xD - 0.03);
      ctl[k].set(p[k], true); update();
    }

    function val(e) { var b = cv.el.getBoundingClientRect(); return [((e.clientX - b.left) - geo.x) / geo.s, 1 - ((e.clientY - b.top) - geo.y) / geo.s]; }
    function near(e) { var v = val(e), best = null, d0 = 0.05; ["xB", "z", "xD"].forEach(function (k) { var d = Math.hypot(v[0] - p[k], v[1] - p[k]); if (d < d0) { d0 = d; best = k; } }); return best; }
    cv.el.addEventListener("pointerdown", function (e) { grab = near(e); if (grab) { try { cv.el.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); draw(); } });
    cv.el.addEventListener("pointermove", function (e) { if (grab) { var v = val(e); set(grab, Math.round((v[0] + v[1]) / 2 * 200) / 200); } else cv.el.style.cursor = near(e) ? "grab" : ""; });
    ["pointerup", "pointercancel"].forEach(function (t) { cv.el.addEventListener(t, function () { grab = null; draw(); }); });
    cv.el.addEventListener("touchstart", function (e) { if (near(e.touches[0])) e.preventDefault(); }, { passive: false });
    update();
    host.preset = function (o) { Object.keys(o).forEach(function (k) { p[k] = o[k]; }); ["a", "m", "q", "xD", "z", "xB"].forEach(function (k) { ctl[k].set(p[k], true); }); update(); };
  };
  Lab.sims.column.parts = { solve: solve };
})();
