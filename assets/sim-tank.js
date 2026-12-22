/* Hold the level: control a tank by hand, or let a PID controller do it. Needs lab.js. */
(function () {
  "use strict";
  var clamp = Lab.clamp;
  var AREA = 1, TOP = 2, QMAX = 0.025, HOLE = 0.62 * 0.0032 * Math.sqrt(2 * 9.81);  // m2, m, m3/s, orifice: q = HOLE sqrt(h)
  var LAG = 6, DELAY = 8, DT = 0.5, END = 720;                                      // s
  // what happens during one run: the target moves, and somebody opens a second drain
  function target(t) { return t < 150 ? 1.0 : t < 520 ? 1.4 : 0.8; }
  function drain(t) { return t >= 300 && t < 430 ? 1.7 : 1; }

  function Plant() { this.t = 0; this.h = 0.6; this.u = 0.35; this.pipe = []; for (var i = 0; i < DELAY / DT; i++) this.pipe.push(0.35); }
  // valve: first-order lag, then a dead time in the pipe; tank: A dh/dt = q_in - q_out
  Plant.prototype.step = function (want) {
    this.u += (clamp(want, 0, 1) - this.u) * DT / LAG;
    this.pipe.push(this.u); this.qin = this.pipe.shift() * QMAX; this.qout = HOLE * drain(this.t) * Math.sqrt(Math.max(this.h, 0));
    this.h = clamp(this.h + (this.qin - this.qout) / AREA * DT, 0, TOP); this.t += DT;
  };

  // PID on the measured level: derivative on the level, and the integral stops while the valve is at its limit
  function Pid(k) { this.k = k; this.I = 0.35; this.last = null; }
  Pid.prototype.out = function (sp, h) {
    var k = this.k, e = sp - h, d = this.last === null ? 0 : (h - this.last) / DT; this.last = h;
    var raw = k.Kp * e + this.I - k.Kp * k.Td * d, u = clamp(raw, 0, 1);
    if (raw === u || (raw > 1 && e < 0) || (raw < 0 && e > 0)) this.I += k.Kp / k.Ti * e * DT;
    return u;
  };

  function auto(k) { // the whole run at once
    var P = new Plant(), C = new Pid(k), out = [], sum = 0, n = 0;
    while (P.t < END) { var sp = target(P.t); P.step(C.out(sp, P.h)); sum += Math.abs(sp - P.h); n++; if (n % 2 === 0) out.push([P.t, P.h, P.u]); }
    return { trace: out, score: 100 * sum / n };
  }

  Lab.sims.tank = function (host, panel, mini) {
    var k = { Kp: 3, Ti: 60, Td: 4 }, mode = "pid", run = auto(k), cv, g, t = 0, speed = 12, wave = 0, loop, say, ctl = {}, hand = null, valve = 0.35, push = 0, best = null, msg = "";
    host.classList.add("stage-tank");
    cv = Lab.canvas(host, "Water tank with a level controller and a trend of the level", function () { draw(); });
    cv.start();

    function state() {
      if (mode === "you" && hand) return { h: hand.P.h, u: hand.P.u, t: hand.P.t };
      var i = clamp(Math.floor(t), 0, run.trace.length - 1); return { h: run.trace[i][1], u: run.trace[i][2], t: run.trace[i][0] };
    }
    function frame(dt) {
      wave += dt;
      if (mode === "pid") { t += dt * speed; if (t > END + 40) t = 0; }
      else if (hand && !hand.over) {
        if (push) { valve = clamp(valve + push * dt * 0.55, 0, 1); ctl.valve.set(valve, true); }
        hand.owed += dt * speed;
        while (hand.owed >= DT && hand.P.t < END) { hand.owed -= DT; hand.P.step(valve); hand.sum += Math.abs(target(hand.P.t) - hand.P.h); hand.n++; if (hand.n % 2 === 0) hand.trace.push([hand.P.t, hand.P.h, hand.P.u]); }
        if (hand.P.t >= END) finish();
      }
      draw(); if (say) report();
    }
    function finish() {
      hand.over = true; var s = 100 * hand.sum / hand.n; if (best === null || s < best) best = s;
      msg = s < run.score ? "You beat the controller: " + s.toFixed(1) + " cm against " + run.score.toFixed(1) + " cm." : "You were " + s.toFixed(1) + " cm off on average. The controller: " + run.score.toFixed(1) + " cm.";
    }

    function draw() {
      if (!cv || !cv.w) return;
      g = cv.ctx; var P = Lab.palette(), w = cv.w, h = cv.h, s = state(), ink = Lab.css(P.ink), mid = w > 620 || mini, tw, th, tx, ty;
      g.clearRect(0, 0, w, h); g.lineJoin = "round"; g.lineCap = "round";
      if (mini) { th = h * 0.6; tw = Math.min(w * 0.36, th * 0.9); tx = w * 0.1; ty = h * 0.26; } else if (mid) { th = Math.min(h * 0.6, 330); tw = Math.min(th * 0.86, w * 0.24); tx = Math.max(56, w * 0.07); ty = h * 0.25; } else { th = h * 0.32; tw = th * 0.95; tx = w * 0.18; ty = h * 0.13; }
      var level = s.h / TOP, sp = target(s.t) / TOP, wy = ty + th * (1 - level), i, pw = mini ? 9 : 13;
      // inlet pipe with a control valve
      var vx = tx - (mini ? 0 : 10), iy = ty - (mini ? 26 : 42), drop = tx + tw * 0.24;
      g.strokeStyle = ink; g.lineWidth = pw; g.beginPath(); g.moveTo(mini ? vx - 60 : -20, iy); g.lineTo(drop, iy); g.lineTo(drop, ty + 4); g.stroke();
      g.strokeStyle = Lab.css(P.cop); g.lineWidth = pw - 6; g.beginPath(); g.moveTo(mini ? vx - 60 : -20, iy); g.lineTo(drop, iy); g.lineTo(drop, ty + 4); g.stroke();
      // falling water
      if (s.u > 0.01) { g.lineWidth = 2 + s.u * (mini ? 9 : 14); g.beginPath(); g.moveTo(drop, ty + 4); g.lineTo(drop, wy + 2); g.stroke(); }
      // water
      g.fillStyle = Lab.css(P.tint); g.fillRect(tx, ty, tw, th);
      if (s.u > 0.01) { g.strokeStyle = Lab.css(P.cop); g.lineWidth = 2 + s.u * (mini ? 9 : 14); g.beginPath(); g.moveTo(drop, ty + 2); g.lineTo(drop, wy + 2); g.stroke(); }
      g.fillStyle = Lab.css(P.cop); g.beginPath(); g.moveTo(tx, ty + th); g.lineTo(tx, wy);
      for (i = 0; i <= 24; i++) { var fx = i / 24, near = Math.exp(-Math.pow((fx - 0.24) * 5, 2)); g.lineTo(tx + fx * tw, wy + Math.sin(fx * 9 + wave * 3) * 1.4 + Math.sin(fx * 40 - wave * 9) * near * s.u * 4); }
      g.lineTo(tx + tw, ty + th); g.closePath(); g.fill();
      // target line
      g.strokeStyle = Lab.css(P.dic); g.lineWidth = 3; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(tx - 8, ty + th * (1 - sp)); g.lineTo(tx + tw + 8, ty + th * (1 - sp)); g.stroke(); g.setLineDash([]);
      g.strokeStyle = ink; g.lineWidth = mini ? 3 : 4; g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx, ty + th); g.lineTo(tx + tw, ty + th); g.lineTo(tx + tw, ty); g.stroke();
      // drains
      var open2 = drain(s.t) > 1; [[0.93, true], [0.8, open2]].forEach(function (d, j) {
        if (mini && j) return; var y = ty + th * d[0]; g.strokeStyle = ink; g.lineWidth = pw - 2; g.beginPath(); g.moveTo(tx + tw, y); g.lineTo(tx + tw + 24, y); g.stroke();
        if (d[1]) { g.strokeStyle = Lab.css(P.cop); g.lineWidth = 5; g.beginPath(); g.moveTo(tx + tw + 24, y); g.quadraticCurveTo(tx + tw + 40, y + 2, tx + tw + 44, ty + th + 22); g.stroke(); }
      });
      // valve symbol, transmitter and controller bubbles
      var bx = vx - (mini ? 6 : 14), bs = mini ? 9 : 14; if (bx < bs + 4) bx = bs + 4;
      g.fillStyle = Lab.css(P.paper); g.strokeStyle = ink; g.lineWidth = 2.5; g.beginPath(); g.moveTo(bx - bs, iy - bs * 0.75); g.lineTo(bx + bs, iy + bs * 0.75); g.lineTo(bx + bs, iy - bs * 0.75); g.lineTo(bx - bs, iy + bs * 0.75); g.closePath(); g.fill(); g.stroke();
      if (!mini) {
        var ly = Math.max(24, iy - 40), cx = tx + tw + 46, cy = ly, my = ty + th * 0.42;
        g.setLineDash([5, 5]); g.lineWidth = 2; g.beginPath(); g.moveTo(cx, my - 20); g.lineTo(cx, cy + 20); g.moveTo(cx - 20, cy); g.lineTo(bx, cy); g.lineTo(bx, iy - 4); g.moveTo(cx - 20, my); g.lineTo(tx + tw, my); g.stroke(); g.setLineDash([]);
        bubble(cx, cy, mode === "you" ? "HC" : "LC", P); bubble(cx, my, "LT", P);
        g.font = Lab.font(13, 600); g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText(Math.round(100 * s.u) + " %", bx, iy + bs + 16);
        if (open2) { g.fillStyle = Lab.css(P.perm); g.textAlign = "left"; g.font = Lab.font(14, 700); g.fillText("Second drain open", tx + tw - 40, ty + th + 44); }
      }
      // trend
      var b = mini ? { x: tx + tw + w * 0.1, y: h * 0.26, w: w * 0.92 - (tx + tw + w * 0.1), h: h * 0.6 } : mid ? { x: tx + tw + 140, y: h * 0.16, w: w - (tx + tw + 140) - Math.max(30, w * 0.05), h: h * 0.64 } : { x: 46, y: h * 0.62, w: w - 76, h: h * 0.27 };
      function X(v) { return b.x + v / END * b.w; } function Y(v) { return b.y + b.h - v / TOP * b.h; }
      g.strokeStyle = Lab.css(P.ink, 0.16); g.lineWidth = 1; for (i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(b.x, b.y + b.h * i / 4); g.lineTo(b.x + b.w, b.y + b.h * i / 4); g.stroke(); }
      if (!mini) { g.fillStyle = Lab.css(P.perm, 0.12); g.fillRect(X(300), b.y, X(430) - X(300), b.h); }
      var tr = mode === "you" ? (hand ? hand.trace : []) : run.trace;
      stroke(tr.map(function (q) { return [X(q[0]), b.y + b.h - q[2] * b.h]; }), Lab.css(P.perm, mini ? 0.6 : 0.75), mini ? 1.5 : 2);
      stroke([[0, 1], [150, 1], [150, 1.4], [520, 1.4], [520, 0.8], [END, 0.8]].map(function (q) { return [X(q[0]), Y(q[1])]; }), Lab.css(P.dic), 3, [8, 6]);
      if (mode === "you") stroke(run.trace.map(function (q) { return [X(q[0]), Y(q[1])]; }), Lab.css(P.cop, 0.28), 3);
      stroke(tr.map(function (q) { return [X(q[0]), Y(q[1])]; }), Lab.css(P.cop), mini ? 3 : 3.5);
      var cx2 = X(Math.min(s.t, END)); g.fillStyle = Lab.css(P.cop); g.beginPath(); g.arc(cx2, Y(s.h), mini ? 5 : 7, 0, 7); g.fill();
      if (!mini) {
        g.fillStyle = Lab.css(P.soft); g.font = Lab.font(13); g.textAlign = "right"; g.textBaseline = "middle"; [0, 0.5, 1, 1.5, 2].forEach(function (v) { g.fillText(v.toFixed(1), b.x - 8, Y(v)); });
        g.textAlign = "center"; g.textBaseline = "top"; [0, 180, 360, 540, 720].forEach(function (v) { g.fillText(v / 60, X(v), b.y + b.h + 7); }); g.textAlign = "right"; g.fillText("minutes", b.x + b.w, b.y + b.h + 25);
        g.textAlign = "left"; g.textBaseline = "alphabetic"; g.font = Lab.font(14, 700); var lx = b.x; [["Level, m", P.cop], ["target", P.dic], ["valve", P.perm]].forEach(function (q) { g.fillStyle = Lab.css(q[1]); g.fillText(q[0], lx, b.y - 14); lx += g.measureText(q[0]).width + 18; });
        g.textAlign = "center"; g.font = Lab.font(13, 600); g.fillStyle = Lab.css(P.perm); if (b.w > 420) g.fillText("second drain open", (X(300) + X(430)) / 2, b.y + b.h - 10);
        if (mode === "you" && (!hand || hand.over)) { g.fillStyle = Lab.css(P.paper, 0.9); g.fillRect(b.x + 1, b.y + b.h * 0.34, b.w, b.h * 0.3); g.fillStyle = ink; g.font = Lab.font(clamp(b.w / 26, 14, 20), 700); g.textBaseline = "middle"; wrap(hand ? msg : "Press Start, then keep the blue line on the orange one.", b.x + b.w / 2, b.y + b.h * 0.49, b.w - 24); }
      }
      function stroke(q, c, W, dash) { if (q.length < 2) return; g.strokeStyle = c; g.lineWidth = W; g.setLineDash(dash || []); g.beginPath(); q.forEach(function (a, j) { g[j ? "lineTo" : "moveTo"](a[0], a[1]); }); g.stroke(); g.setLineDash([]); }
    }
    function wrap(text, x, y, W) {
      var words = text.split(" "), lines = [""], i = 0; words.forEach(function (q) { var tr = lines[i] ? lines[i] + " " + q : q; if (g.measureText(tr).width > W) lines[++i] = q; else lines[i] = tr; });
      lines.forEach(function (l, j) { g.fillText(l, x, y + (j - (lines.length - 1) / 2) * 24); });
    }
    function bubble(x, y, s, P) { g.fillStyle = Lab.css(P.paper); g.strokeStyle = Lab.css(P.ink); g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 20, 0, 7); g.fill(); g.stroke(); g.fillStyle = Lab.css(P.ink); g.font = Lab.font(15, 700); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s, x, y + 1); }

    function report() {
      var s = state(); say("h", (100 * s.h).toFixed(0) + " cm, target " + (100 * target(s.t)).toFixed(0) + " cm"); say("p", run.score.toFixed(1) + " cm");
      say("y", hand && hand.n ? (100 * hand.sum / hand.n).toFixed(1) + " cm" + (best !== null ? ", best " + best.toFixed(1) + " cm" : "") : "not played yet");
    }
    loop = Lab.run(host, frame); Lab.onTheme(draw);
    if (mini) { t = 230; draw(); return; }

    function retune() { run = auto(k); draw(); report(); }
    ctl.mode = Lab.choice(panel, { label: "Who holds the valve", value: mode, options: [["pid", "The controller"], ["you", "You"]], on: setMode });
    var tune = Lab.tag("div", "sub"), play = Lab.tag("div", "sub"); panel.append(tune, play); play.hidden = true;
    ctl.Kp = Lab.slider(tune, { label: "Gain Kp", min: 0.2, max: 30, value: k.Kp, log: true, show: function (v) { return v.toFixed(1) + " % of valve per cm"; }, on: function (v) { k.Kp = v; retune(); } });
    ctl.Ti = Lab.slider(tune, { label: "Integral time Ti", min: 10, max: 2000, value: k.Ti, log: true, show: function (v) { return Math.round(v) + " s"; }, on: function (v) { k.Ti = v; retune(); } });
    ctl.Td = Lab.slider(tune, { label: "Derivative time Td", min: 0, max: 30, value: k.Td, step: 0.5, show: function (v) { return v.toFixed(1) + " s"; }, on: function (v) { k.Td = v; retune(); } });
    ctl.valve = Lab.slider(play, { label: "Your valve", min: 0, max: 1, value: valve, step: 0.01, show: function (v) { return Math.round(v * 100) + " % open"; }, on: function (v) { valve = v; } });
    var pr = Lab.tag("div", "acts"); play.appendChild(pr);
    Lab.button(pr, "Start", function (b) { hand = { P: new Plant(), trace: [], sum: 0, n: 0, owed: 0, over: false }; valve = 0.35; ctl.valve.set(valve, true); msg = ""; loop.play(); b.textContent = "Start again"; });
    [["Close", -1], ["Open", 1]].forEach(function (q) {
      var b = Lab.button(pr, q[0], function () {}, "btn hold"); b.addEventListener("pointerdown", function (e) { push = q[1]; e.preventDefault(); });
      ["pointerup", "pointerleave", "pointercancel"].forEach(function (n) { b.addEventListener(n, function () { push = 0; }); });
      b.addEventListener("keydown", function (e) { if (e.key === " " || e.key === "Enter") { push = q[1]; e.preventDefault(); } }); b.addEventListener("keyup", function () { push = 0; });
    });
    say = Lab.readout(panel, [["h", "Level now"], ["p", "Controller: average distance from target"], ["y", "You: average distance from target"]]);
    var row = Lab.tag("div", "acts"); panel.appendChild(row);
    Lab.button(row, loop.paused ? "Play" : "Pause", function (b) { b.textContent = loop.toggle() ? "Play" : "Pause"; });
    function setMode(m) { mode = m; tune.hidden = m !== "pid"; play.hidden = m !== "you"; if (m === "pid") t = 0; draw(); report(); }
    report(); draw();
    host.preset = function (o) { if (o.mode) { ctl.mode.set(o.mode, true); setMode(o.mode); } ["Kp", "Ti", "Td"].forEach(function (n) { if (o[n] !== undefined) { k[n] = o[n]; ctl[n].set(o[n], true); } }); t = 0; retune(); loop.play(); row.firstChild.textContent = "Pause"; };
  };
  Lab.sims.tank.parts = { auto: auto, Plant: Plant, HOLE: HOLE, QMAX: QMAX };
})();
