/* Water and steam from the IAPWS-IF97 equations (regions 1, 2 and 4). The same equations, in Python, are the steam-tables skill. */
(function (root) {
  "use strict";
  var R = 0.461526, T3 = 623.15, P3 = 16.529164252605, PC = 22.064, PT = 611.213e-6;
  // I, J, n for region 1; J, n for the ideal part of region 2; I, J, n for the rest of region 2; n for region 4
  var A = [[0,-2,0.14632971213167],[0,-1,-0.84548187169114],[0,0,-3.756360367204],[0,1,3.3855169168385],[0,2,-0.95791963387872],[0,3,0.15772038513228],[0,4,-0.016616417199501],[0,5,0.00081214629983568],[1,-9,0.00028319080123804],[1,-7,-0.00060706301565874],[1,-1,-0.018990068218419],[1,0,-0.032529748770505],[1,1,-0.021841717175414],[1,3,-5.283835796993e-05],[2,-3,-0.00047184321073267],[2,0,-0.00030001780793026],[2,1,4.7661393906987e-05],[2,3,-4.4141845330846e-06],[2,17,-7.2694996297594e-16],[3,-4,-3.1679644845054e-05],[3,0,-2.8270797985312e-06],[3,6,-8.5205128120103e-10],[4,-5,-2.2425281908e-06],[4,-2,-6.5171222895601e-07],[4,10,-1.4341729937924e-13],[5,-8,-4.0516996860117e-07],[8,-11,-1.2734301741641e-09],[8,-6,-1.7424871230634e-10],[21,-29,-6.8762131295531e-19],[23,-31,1.4478307828521e-20],[29,-38,2.6335781662795e-23],[30,-39,-1.1947622640071e-23],[31,-40,1.8228094581404e-24],[32,-41,-9.3537087292458e-26]];
  var B0 = [[0,-9.6927686500217],[1,10.086655968018],[-5,-0.005608791128302],[-4,0.071452738081455],[-3,-0.40710498223928],[-2,1.4240819171444],[-1,-4.383951131945],[2,-0.28408632460772],[3,0.021268463753307]];
  var B = [[1,0,-0.0017731742473213],[1,1,-0.017834862292358],[1,2,-0.045996013696365],[1,3,-0.057581259083432],[1,6,-0.05032527872793],[2,1,-3.3032641670203e-05],[2,2,-0.00018948987516315],[2,4,-0.0039392777243355],[2,7,-0.043797295650573],[2,36,-2.6674547914087e-05],[3,0,2.0481737692309e-08],[3,1,4.3870667284435e-07],[3,3,-3.227767723857e-05],[3,6,-0.0015033924542148],[3,35,-0.040668253562649],[4,1,-7.8847309559367e-10],[4,2,1.2790717852285e-08],[4,3,4.8225372718507e-07],[5,7,2.2922076337661e-06],[6,3,-1.6714766451061e-11],[6,16,-0.0021171472321355],[6,35,-23.895741934104],[7,0,-5.905956432427e-18],[7,11,-1.2621808899101e-06],[7,25,-0.038946842435739],[8,8,1.1256211360459e-11],[8,36,-8.2311340897998],[9,13,1.9809712802088e-08],[10,4,1.0406965210174e-19],[10,10,-1.0234747095929e-13],[10,14,-1.0018179379511e-09],[16,29,-8.0882908646985e-11],[16,50,0.10693031879409],[18,57,-0.33662250574171],[20,20,8.9185845355421e-25],[20,35,3.0629316876232e-13],[20,48,-4.2002467698208e-06],[21,21,-5.9056029685639e-26],[22,53,3.7826947613457e-06],[23,39,-1.2768608934681e-15],[24,26,7.3087610595061e-29],[24,40,5.5414715350778e-17],[24,58,-9.436970724121e-07]];
  var N = [1167.0521452767,-724213.16703206,-17.073846940092,12020.82470247,-3232555.0322333,14.91510861353,-4823.2657361591,405113.40542057,-0.23855557567849,650.17534844798];

  // pressures in MPa, temperatures in K, energies in kJ/kg
  function pack(p, T, pgp, g, tau, gt, gtt) {
    return { p: p, T: T, v: R * T * pgp / p / 1000, h: R * T * tau * gt, u: R * T * (tau * gt - pgp), s: R * (tau * gt - g), cp: -R * tau * tau * gtt };
  }
  function liquid(p, T) {
    var a = 7.1 - p / 16.53, t = 1386 / T, b = t - 1.222, g = 0, gp = 0, gt = 0, gtt = 0;
    A.forEach(function (c) {
      var x = Math.pow(a, c[0]), y = Math.pow(b, c[1]), n = c[2];
      g += n * x * y; if (c[0]) gp -= n * c[0] * Math.pow(a, c[0] - 1) * y;
      gt += n * x * c[1] * Math.pow(b, c[1] - 1); gtt += n * x * c[1] * (c[1] - 1) * Math.pow(b, c[1] - 2);
    });
    return pack(p, T, p / 16.53 * gp, g, t, gt, gtt);
  }
  function steam(p, T) {
    var t = 540 / T, b = t - 0.5, g = Math.log(p), gp = 1 / p, gt = 0, gtt = 0;
    B0.forEach(function (c) { g += c[1] * Math.pow(t, c[0]); gt += c[1] * c[0] * Math.pow(t, c[0] - 1); gtt += c[1] * c[0] * (c[0] - 1) * Math.pow(t, c[0] - 2); });
    B.forEach(function (c) {
      var x = Math.pow(p, c[0]), J = c[1], y = Math.pow(b, J), n = c[2];
      g += n * x * y; gp += n * c[0] * Math.pow(p, c[0] - 1) * y;
      if (J) gt += n * x * J * Math.pow(b, J - 1);
      if (J > 1) gtt += n * x * J * (J - 1) * Math.pow(b, J - 2);
    });
    return pack(p, T, p * gp, g, t, gt, gtt);
  }
  function psat(T) {
    var t = T + N[8] / (T - N[9]), a = t * t + N[0] * t + N[1], b = N[2] * t * t + N[3] * t + N[4], c = N[5] * t * t + N[6] * t + N[7];
    return Math.pow(2 * c / (-b + Math.sqrt(b * b - 4 * a * c)), 4);
  }
  function tsat(p) {
    var b = Math.pow(p, 0.25), e = b * b + N[2] * b + N[5], f = N[0] * b * b + N[3] * b + N[6], g = N[1] * b * b + N[4] * b + N[7], d = 2 * g / (-f - Math.sqrt(f * f - 4 * e * g));
    return (N[9] + d - Math.sqrt((N[9] + d) * (N[9] + d) - 4 * (N[8] + N[9] * d))) / 2;
  }
  function p23(T) { return 348.05185628969 - 1.1671859879975 * T + 1.0192970039326e-3 * T * T; }
  function t23(p) { return 572.54459862746 + Math.sqrt((p - 13.918839778870) / 1.0192970039326e-3); }
  var NEAR = "This state is close to the critical point, which this calculator does not cover.";
  function stop(m) { throw new Error(m); }
  function pressure(p) { if (!(p > 0 && p <= 100)) stop("The pressure must be above 0 and no more than 100 MPa."); }

  function mix(p, x) {
    if (!(x >= 0 && x <= 1)) stop("The quality must be between 0 (all liquid) and 1 (all steam).");
    if (!(p >= PT && p <= PC)) stop("Water boils only between 0.6112 kPa and 22.064 MPa.");
    var T = tsat(p); if (T > T3 + 1e-6) stop(NEAR);
    var f = liquid(p, T), g = steam(p, T), o = { p: p, T: T, x: x, name: x === 0 ? "Boiling water" : x === 1 ? "Saturated steam" : "Wet steam" };
    ["v", "u", "h", "s"].forEach(function (k) { o[k] = f[k] + x * (g[k] - f[k]); });
    return o;
  }
  function name(p, isLiquid) { return isLiquid ? "Liquid water" : p < PC ? "Superheated steam" : "Supercritical fluid"; }
  function pT(p, T) {
    pressure(p); if (!(T >= 273.15 && T <= 1073.15)) stop("The temperature must be between 0 and 800 °C.");
    var s, l = false;
    if (T <= T3) { l = p > psat(T); s = l ? liquid(p, T) : steam(p, T); }
    else { if (p > p23(T) && T < 863.15) stop(NEAR); s = steam(p, T); }
    s.name = name(p, l); return s;
  }
  // from pressure and enthalpy ("h") or entropy ("s")
  function pAnd(p, k, value) {
    pressure(p); var side, lo, hi, f, g, i, T;
    if (p >= PT && p <= P3) {
      T = tsat(p); f = liquid(p, T)[k]; g = steam(p, T)[k];
      if (value >= f && value <= g) return mix(p, (value - f) / (g - f));
      side = value < f ? liquid : steam; lo = value < f ? 273.15 : T; hi = value < f ? T : 1073.15;
    } else if (p < PT) { side = steam; lo = 273.15; hi = 1073.15; }
    else if (value <= liquid(p, T3)[k]) { side = liquid; lo = 273.15; hi = T3; }
    else { side = steam; lo = Math.min(t23(p), 863.15); hi = 1073.15; if (value < side(p, lo)[k]) stop(NEAR); }
    f = side(p, lo)[k]; g = side(p, hi)[k];
    if (!(value >= f - 1e-9 && value <= g + 1e-9)) stop("Nothing between 0 and 800 °C fits. At this pressure the value must be between " + f.toPrecision(4) + " and " + g.toPrecision(4) + ".");
    for (i = 0; i < 70; i++) { T = (lo + hi) / 2; if (side(p, T)[k] < value) lo = T; else hi = T; }
    var s = side(p, (lo + hi) / 2); s.name = name(p, side === liquid); return s;
  }

  /* ---- the T-s diagram ---- */
  // the dome: temperature in °C, entropy of boiling water, entropy of saturated steam
  var dome = null, TIP = [[355,3.8439,5.138],[360,3.9167,5.0536],[364,3.9831,4.9727],[367,4.0406,4.8986],[370,4.1112,4.8012],[372,4.1785,4.7059],[373.5,4.2703,4.5785]];      // above 350 °C the points come from the IAPWS-95 equation
  function edge() {
    if (!dome) {
      dome = [];
      for (var t = 0; t <= 350; t += 5) { var T = Math.max(t, 0.01) + 273.15, p = psat(T); dome.push([t, liquid(p, T).s, steam(p, T).s]); }
      dome = dome.concat(TIP); dome.push([373.946, 4.4120, 4.4120]);
    }
    return dome;
  }
  // points [s, t] along a line of constant pressure, up to `top` °C
  function isobar(p, top) {
    var o = [], a = tsat(p), t, T;
    for (t = 0; t < 1; t += 0.05) { T = 273.16 + (a - 273.16) * t; o.push([liquid(p, T).s, T - 273.15]); }
    o.push([liquid(p, a).s, a - 273.15], [steam(p, a).s, a - 273.15]);
    for (t = 0.04; t <= 1.0001; t += 0.04) { T = a + (top + 273.15 - a) * t; o.push([steam(p, T).s, T - 273.15]); }
    return o;
  }

  /* Returns the diagram as SVG text. o: states [{s, T, label, dx, dy, end}], path and lines [[s, t], ...],
   * notes [{s, t, text, end}], top (°C), isobars (MPa). */
  function diagram(o) {
    var W = o.w || 620, H = o.h || 420, L = 58, U = 14, w = W - L - 16, h = H - U - 46, top = o.top || 600, S = 9.5, i, t, out;
    var X = function (s) { return L + s / S * w; }, Y = function (v) { return U + (1 - v / top) * h; };
    var line = function (pts) { return "M" + pts.map(function (p) { return X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1); }).join("L"); };
    var d = edge(), shape = d.map(function (r) { return [r[1], r[0]]; }).concat(d.map(function (r) { return [r[2], r[0]]; }).reverse());
    out = '<svg class="ts" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + (o.title || "Temperature-entropy diagram of water") + '">';
    for (t = 0; t <= top; t += 100) out += '<path class="g" d="M' + L + " " + Y(t).toFixed(1) + "H" + (L + w) + '"/><text x="' + (L - 8) + '" y="' + (Y(t) + 5).toFixed(1) + '" text-anchor="end">' + t + "</text>";
    for (i = 0; i <= 9; i++) out += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 26) + '" text-anchor="middle">' + i + "</text>";
    out += '<path class="wet" d="' + line(shape) + 'Z"/>';
    (o.isobars || [0.01, 0.1, 1, 10]).forEach(function (p) {
      var pts = isobar(p, top).filter(function (q) { return q[0] <= S - 0.05; }), z = pts[pts.length - 1], n = p < 0.1 ? p * 1000 + " kPa" : p * 10 + " bar", up = z[1] > top - 25;
      out += '<path class="iso" d="' + line(pts) + '"/><text class="tag" x="' + (up ? X(z[0]) - 7 : L + w).toFixed(1) + '" y="' + (up ? Y(z[1]) + 14 : Y(z[1]) - 8).toFixed(1) + '" text-anchor="end">' + n + "</text>";
    });
    out += '<path class="dome" d="' + line(shape) + '"/>';
    (o.lines || []).forEach(function (q) { out += '<path class="ideal" d="' + line(q) + '"/>'; });
    if (o.path) out += '<path class="way" d="' + line(o.path) + '"/>';
    (o.states || []).forEach(function (q) {
      out += '<circle class="pt" cx="' + X(q.s).toFixed(1) + '" cy="' + Y(q.T - 273.15).toFixed(1) + '" r="7"/>';
      if (q.label) out += '<text class="lab" x="' + (X(q.s) + (q.dx === undefined ? 13 : q.dx)).toFixed(1) + '" y="' + (Y(q.T - 273.15) + (q.dy === undefined ? 5 : q.dy)).toFixed(1) + '"' + (q.end ? ' text-anchor="end"' : "") + ">" + q.label + "</text>";
    });
    (o.notes || []).forEach(function (q) { out += '<text class="lab" x="' + X(q.s).toFixed(1) + '" y="' + (Y(q.t) + 5).toFixed(1) + '"' + (q.end ? ' text-anchor="end"' : "") + ">" + q.text + "</text>"; });
    return out + '<text x="' + (L + w) + '" y="' + (H - 4) + '" text-anchor="end">Entropy, kJ/(kg K)</text><text transform="translate(14 ' + (U + h / 2) + ') rotate(-90)" text-anchor="middle">Temperature, °C</text></svg>';
  }

  var api = { liquid: liquid, steam: steam, psat: psat, tsat: tsat, pT: pT, px: mix, pAnd: pAnd, dome: edge, isobar: isobar, diagram: diagram };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Steam = api;
})(typeof window !== "undefined" ? window : globalThis);
