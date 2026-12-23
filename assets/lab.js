/* Shared helpers for the simulations: colours, canvas, animation loop, controls. No libraries. */
(function () {
  "use strict";
  var Lab = window.Lab = { sims: {} };
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  Lab.reduced = function () { return reduced.matches; };
  Lab.clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };

  /* ---- colours: read from the stylesheet, so light and dark mode both work ---- */
  var probe;
  Lab.colour = function (name) {
    if (!probe) { probe = document.createElement("span"); probe.hidden = true; document.body.appendChild(probe); }
    probe.style.color = "var(--" + name + ")";
    var m = getComputedStyle(probe).color.match(/[\d.]+/g);
    return m ? [+m[0], +m[1], +m[2]] : [0, 0, 0];
  };
  var pal = null, watchers = [];
  Lab.palette = function () {
    if (!pal) {
      pal = {};
      ["paper", "ink", "soft", "line", "tint", "nic", "cop", "dic", "hot"].forEach(function (n) { pal[n] = Lab.colour(n); });
      pal.dark = pal.paper[0] + pal.paper[1] + pal.paper[2] < 380;
    }
    return pal;
  };
  Lab.css = function (c, a) { return "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (a === undefined ? 1 : a) + ")"; };
  Lab.mix = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  Lab.onTheme = function (fn) { watchers.push(fn); };
  function themeChanged() { pal = null; watchers.forEach(function (f) { f(); }); }
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", themeChanged);
  new MutationObserver(themeChanged).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  /* ---- canvas that follows the size of its box and the pixel density of the screen ---- */
  Lab.canvas = function (host, label, onsize) {
    var el = document.createElement("canvas"), c = { el: el, ctx: el.getContext("2d"), w: 0, h: 0, r: 1 };
    el.setAttribute("role", "img"); el.setAttribute("aria-label", label);
    host.appendChild(el);
    c.fit = function () {
      var w = host.clientWidth, h = host.clientHeight, r = Math.min(window.devicePixelRatio || 1, 2);
      if (!w || !h || (w === c.w && h === c.h && r === c.r)) return;
      c.w = w; c.h = h; c.r = r;
      el.width = Math.round(w * r); el.height = Math.round(h * r);
      c.ctx.setTransform(r, 0, 0, r, 0, 0);
      if (onsize) onsize(w, h);
    };
    c.start = function () { c.fit(); new ResizeObserver(c.fit).observe(host); };   // call once the caller has kept `c`
    return c;
  };
  Lab.font = function (size, weight) { return (weight || 500) + " " + size + "px Commissioner, 'Segoe UI', sans-serif"; };

  /* ---- animation loop: runs only while the box is on screen and the tab is visible ---- */
  Lab.run = function (host, frame) {
    var seen = false, id = 0, last = 0, self = { paused: reduced.matches };
    function tick(t) {
      id = requestAnimationFrame(tick);
      var dt = Lab.clamp((t - last) / 1000, 0, 0.05); last = t;
      frame(dt);
    }
    function update() {
      var want = seen && !self.paused && !document.hidden;
      if (want && !id) { last = performance.now(); id = requestAnimationFrame(tick); }
      if (!want && id) { cancelAnimationFrame(id); id = 0; }
    }
    new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; update(); }, { rootMargin: "60px" }).observe(host);
    document.addEventListener("visibilitychange", update);
    self.toggle = function () { self.paused = !self.paused; update(); return self.paused; };
    self.play = function () { self.paused = false; update(); };
    return self;
  };

  /* ---- how many solver steps to do now. `steps` is meant per 1/60 s, so water moves at the same speed on a 60 Hz and a 240 Hz screen;
   *      a fast screen gets 60 to 100 pictures a second, a slow one never more than a quarter extra per picture ---- */
  Lab.pace = function () {
    var owed = 0;
    return function (dt, steps) {
      owed = Math.min(owed + dt * 60 * steps, steps * 1.25);
      if (owed < steps * 0.55) return 0;
      var n = Math.floor(owed); owed -= n; return n;
    };
  };

  /* ---- people who turned animations off get one finished picture: work() runs in short slices until it returns false, then done() draws once.
   *      If that takes longer than a moment, a line on `host` says what is going on ---- */
  Lab.still = function (loop, work, done, host) {
    var from = performance.now(), note = null;
    function tidy() { if (note) note.remove(); note = null; }
    (function slice() {
      if (!loop.paused) { tidy(); return; }
      var t = performance.now(), more = true;
      while (more && performance.now() - t < 20) more = work();
      if (!more) { tidy(); done(); return; }
      if (host && !note && t - from > 400) { note = tag("p", "wait", "Working out the picture…"); host.appendChild(note); }
      setTimeout(slice, 4);
    })();
  };

  /* ---- controls ---- */
  var uid = 0;
  function tag(name, cls, text) { var e = document.createElement(name); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  Lab.tag = tag;

  // o: label, min, max, value, step, log, show(value), on(value)
  Lab.slider = function (host, o) {
    var id = "s" + (++uid), box = tag("div", "ctl"), lab = tag("label", "", o.label), out = tag("output"), inp = tag("input");
    var N = 1000, toPos = function (v) { return o.log ? N * Math.log(v / o.min) / Math.log(o.max / o.min) : N * (v - o.min) / (o.max - o.min); };
    var toVal = function (p) {
      var v = o.log ? o.min * Math.pow(o.max / o.min, p / N) : o.min + (o.max - o.min) * p / N;
      return o.step ? Math.round(v / o.step) * o.step : v;
    };
    lab.htmlFor = id; out.htmlFor = id;
    inp.type = "range"; inp.id = id; inp.min = 0; inp.max = N; inp.step = 1;
    var api = { value: o.value };
    function paint() { var t = o.show ? o.show(api.value) : String(api.value); out.textContent = t; inp.setAttribute("aria-valuetext", t); inp.style.setProperty("--p", toPos(api.value) / N * 100 + "%"); }
    api.set = function (v, quiet) { api.value = v; inp.value = toPos(v); paint(); if (!quiet && o.on) o.on(v); };
    inp.addEventListener("input", function () { api.value = Lab.clamp(toVal(+inp.value), o.min, o.max); paint(); if (o.on) o.on(api.value); });
    // arrow keys move by a sensible step instead of a thousandth of the range
    inp.addEventListener("keydown", function (e) {
      var d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (!d) return;
      e.preventDefault();
      var v = o.log ? api.value * Math.pow(o.max / o.min, d / 40) : api.value + d * Math.max(o.step || 0, (o.max - o.min) / 50);
      if (o.step) { v = Math.round(v / o.step) * o.step; if (v === api.value) v += d * o.step; }
      api.set(Lab.clamp(v, o.min, o.max));
    });
    box.append(lab, out, inp); host.appendChild(box);
    api.box = box; api.set(o.value, true);
    return api;
  };

  // o: label, options [[value, text]], value, on(value)
  Lab.choice = function (host, o) {
    var name = "c" + (++uid), box = tag("fieldset", "ctl pick"), row = tag("div", "seg"), api = { value: o.value }, map = {};
    box.appendChild(tag("legend", "", o.label));
    o.options.forEach(function (p) {
      var l = tag("label"), i = tag("input"); i.type = "radio"; i.name = name; i.value = p[0]; i.checked = p[0] === o.value;
      i.addEventListener("change", function () { api.value = p[0]; if (o.on) o.on(p[0]); });
      l.append(i, tag("span", "", p[1])); row.appendChild(l); map[p[0]] = i;
    });
    box.appendChild(row); host.appendChild(box);
    api.set = function (v, quiet) { api.value = v; map[v].checked = true; if (!quiet && o.on) o.on(v); };
    api.box = box;
    return api;
  };

  Lab.button = function (host, text, on, cls) { var b = tag("button", cls || "btn", text); b.type = "button"; b.addEventListener("click", function () { on(b); }); host.appendChild(b); return b; };

  // a row of numbers that the simulation keeps up to date
  Lab.readout = function (host, items) {
    var dl = tag("dl", "read"), cells = {};
    items.forEach(function (it) { var d = tag("div"), dd = tag("dd", "", "–"); d.append(tag("dt", "", it[1]), dd); dl.appendChild(d); cells[it[0]] = dd; });
    host.appendChild(dl);
    return function (key, text) { if (cells[key].textContent !== text) cells[key].textContent = text; };
  };

  /* ---- numbers ---- */
  Lab.sig = function (x, n) {
    if (!isFinite(x)) return "–";
    if (x === 0) return "0";
    var a = Math.abs(x), d = Math.max(0, (n || 3) - 1 - Math.floor(Math.log10(a)));
    return x.toFixed(Math.min(d, 8));
  };

  /* ---- start everything that is on the page ---- */
  // <div data-sim="flow"> gets the full version, <div data-mini="flow"> a small one without controls
  Lab.start = function (root) {
    (root || document).querySelectorAll("[data-mini]").forEach(function (h) {
      if (h.dataset.on) return; h.dataset.on = "1"; Lab.sims[h.dataset.mini](h, null, true);
    });
  };
  Lab.open = function (host, panel) {
    if (host.dataset.on) return; host.dataset.on = "1"; Lab.sims[host.dataset.sim](host, panel, false);
  };
})();
