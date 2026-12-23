/* Home page: the name stands in a stream of water, and the project diagram steps through one cycle. */
(function () {
  "use strict";

  /* ---- the name in the stream ----
   * The h1 is ordinary text. Its letters are copied onto a coarse grid and become walls for the
   * lattice-Boltzmann solver in flow.js. The lattice flows along +x, the page draws that as "down". */
  function tunnel(host) {
    var h1 = host.querySelector("h1"), btn = document.getElementById("flow-pause"), cv, fl, dye, inlet, NX, NY, cell, img, px, small = document.createElement("canvas"), sctx = small.getContext("2d");
    var steps = 7, cost = 0, trail = [], width = 0, pace = Lab.pace(), loop, job = 0;

    function letters(W, H) {
      var c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }), box = host.getBoundingClientRect(), cs = getComputedStyle(h1);
      c.width = NY; c.height = NX; g.setTransform(NY / W, 0, 0, NX / H, 0, 0);
      g.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily; g.textBaseline = "alphabetic";
      var walk = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT), node, r = document.createRange();
      while ((node = walk.nextNode())) for (var i = 0; i < node.length; i++) {
        r.setStart(node, i); r.setEnd(node, i + 1);
        var b = r.getBoundingClientRect(), m = g.measureText(node.data[i]), up = m.fontBoundingBoxAscent, dn = m.fontBoundingBoxDescent;
        if (b.width) g.fillText(node.data[i], b.left - box.left, b.top - box.top + (b.height - up - dn) / 2 + up);
      }
      var a = g.getImageData(0, 0, NY, NX).data;
      return function (x, y) { return a[(x * NY + y) * 4 + 3] > 120; };
    }

    function build(W, H) {
      if (Math.abs(W - width) < 2 && fl) return;       // phones change the height while scrolling; ignore that
      width = W; cell = W < 640 ? 4 : W < 1100 ? 5.5 : 6.5;
      NY = Math.round(W / cell); NX = Math.round(H / cell);
      fl = new Flow(NX, NY, { u0: 0.05, nu: 0.008, smagorinsky: 0.12 });
      fl.setSolid(letters(W, H));
      // on a phone the name fills most of the width: a slower stream keeps the jets between the letters below the speed the method can handle
      fl.u0 = Math.min(0.05, 0.14 * fl.open()); fl.nu = 0.008 * Math.max(0.6, fl.u0 / 0.05); fl.reset();
      dye = new Dye(fl, W < 640 ? 2 : 2.4, 3, 0.05);
      inlet = Lab.lanes(dye.my, W / (W < 640 ? 24 : 40)); dye.fill(inlet);
      small.width = dye.my; small.height = dye.mx; img = sctx.createImageData(dye.my, dye.mx); px = new Uint32Array(img.data.buffer);
      draw(); settle();
    }

    // with animations turned off the water does not run by itself: show the flow as one finished picture, not as straight stripes
    function settle() {
      if (!loop || !loop.paused) return;
      var me = ++job, left = Math.round(1.5 * NX / fl.u0);
      Lab.still(loop, function () {
        if (me !== job) return false;
        fl.step(9); dye.advect(9, inlet); left -= 9;
        return left > 0;
      }, function () { if (me !== job) return; if (!fl.ok()) { fl.reset(); dye.fill(inlet); } draw(); }, host);
    }

    function draw() {
      if (!dye) return;
      Lab.paintDye(dye, px, true); sctx.putImageData(img, 0, 0);
      var g = cv.ctx; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(small, 0, 0, cv.w, cv.h);
    }

    function stir() {
      if (fl.forced) { fl.fx.fill(0); fl.fy.fill(0); fl.forced = false; }
      for (var i = 1; i < trail.length; i++) {
        var a = trail[i - 1], b = trail[i], R = 6, vx = Lab.clamp((b[1] - a[1]) * 0.02, -0.1, 0.1), vy = Lab.clamp((b[0] - a[0]) * 0.02, -0.1, 0.1), x, y;
        for (y = Math.max(0, Math.floor(b[0] - R)); y < Math.min(NY, b[0] + R); y++) for (x = Math.max(1, Math.floor(b[1] - R)); x < Math.min(NX - 1, b[1] + R); x++) {
          var g = Math.exp(-((x - b[1]) * (x - b[1]) + (y - b[0]) * (y - b[0])) / 12), k = fl.idx(x, y);
          fl.fx[k] += (vx - fl.ux[k] * 0.3) * g * 0.1; fl.fy[k] += (vy - fl.uy[k] * 0.3) * g * 0.1;
        }
        fl.forced = true;
      }
      trail = trail.slice(-1);
    }

    function frame(dt) {
      var n = fl ? pace(dt, steps) : 0; if (!n) return;
      var t = performance.now(); stir(); fl.step(n); dye.advect(n, inlet);
      if (!fl.ok()) { fl.reset(); dye.fill(inlet); }
      draw();
      cost += (performance.now() - t - cost) * 0.1;
      if (cost > 14 && steps > 3) { steps--; cost *= 0.85; } else if (cost < 8 && steps < 9) { steps++; cost *= 1.1; }
    }

    cv = Lab.canvas(host, "Coloured streams of water falling past the letters of the name and rolling up into eddies", build);
    host.prepend(cv.el); cv.start();
    loop = Lab.run(host, frame); Lab.onTheme(draw); settle();
    function name() { btn.textContent = loop.paused ? "Start the water" : "Stop the water"; }
    btn.hidden = false; name(); btn.addEventListener("click", function () { loop.toggle(); name(); });
    host.addEventListener("pointermove", function (e) {
      var r = host.getBoundingClientRect(); trail.push([(e.clientX - r.left) / r.width * NY, (e.clientY - r.top) / r.height * NX]); if (trail.length > 12) trail.shift();
    });
    host.addEventListener("pointerleave", function () { trail = []; });
  }

  /* ---- one cycle of the water filter, step by step ---- */
  function cycle(fig) {
    var svg = fig.querySelector("svg"), items = fig.querySelectorAll("li button"), screen = svg.querySelectorAll(".screen text"), i = 0, timer = 0, auto = !Lab.reduced(), seen = false;
    var says = [["Filtering", ""], ["Checking", "clarity, pH"], ["Cloudy", "filter again"], ["Clear", "filling"], ["Heating", "hold 70 °C"], ["Ready", "42 °C"]];
    function show(n) {
      i = n; svg.dataset.step = n + 1; screen[0].textContent = says[n][0]; screen[1].textContent = says[n][1];
      items.forEach(function (b, k) { if (k === n) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
    }
    function plan() { clearInterval(timer); if (auto && seen) timer = setInterval(function () { show((i + 1) % items.length); }, 3400); }
    items.forEach(function (b, k) { b.addEventListener("click", function () { auto = false; plan(); show(k); }); });
    new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; plan(); }, { threshold: 0.3 }).observe(fig);
    show(0);
  }

  var fonts = document.fonts && document.fonts.load ? Promise.race([document.fonts.load("900 100px Commissioner"), new Promise(function (r) { setTimeout(r, 1800); })]) : Promise.resolve();
  function go() { tunnel(document.querySelector(".tunnel")); Lab.start(); }
  fonts.then(go, go);
  cycle(document.querySelector(".cycle"));
  document.getElementById("year").textContent = new Date().getFullYear();
})();
