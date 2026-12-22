/* Lattice-Boltzmann flow solver (D2Q9), written from scratch for this site.
 *
 * - The main stream always runs along +x of the lattice. Pages that want the
 *   water to fall down the screen simply draw the lattice transposed.
 * - Collision: regularised BGK (Latt & Chopard, 2006) with a Smagorinsky eddy
 *   viscosity, so it stays stable when the grid is too coarse for the Reynolds number.
 * - Walls: half-way bounce-back. Sides: periodic. Inlet: fixed velocity. Outlet: fixed density.
 */
(function (root) {
  "use strict";

  // direction:      0  1  2   3   4  5   6   7   8
  var CX = [0, 1, 0, -1, 0, 1, -1, -1, 1];
  var CY = [0, 0, 1, 0, -1, 1, 1, -1, -1];
  var OPP = [0, 3, 4, 1, 2, 7, 8, 5, 6];

  function Flow(nx, ny, opt) {
    opt = opt || {};
    this.nx = nx; this.ny = ny;
    this.W = nx;                       // row length
    this.n = nx * (ny + 2);            // one ghost row on each side for the periodic wrap
    this.u0 = opt.u0 || 0.08;
    this.nu = opt.nu || 0.01;
    this.cs2 = (opt.smagorinsky === undefined ? 0.12 : opt.smagorinsky);
    this.cs2 *= this.cs2;
    var i, n = this.n;
    this.f = []; this.g = [];
    for (i = 0; i < 9; i++) { this.f.push(new Float32Array(n)); this.g.push(new Float32Array(n)); }
    this.rho = new Float32Array(n).fill(1);
    this.ux = new Float32Array(n);
    this.uy = new Float32Array(n);
    this.fx = new Float32Array(n);     // body force, used for stirring
    this.fy = new Float32Array(n);
    this.forced = false;
    this.solid = new Uint8Array(n);
    this.links = null;                 // fluid->wall links [fluid cell, wall cell, direction]
    this.dragX = 0; this.liftY = 0;
    this.time = 0;
    this.reset();
  }

  // put a slow swirl behind an obstacle, so the wake starts to swing at once instead of after a minute.
  // A swirl has no divergence, so it does not make sound waves.
  Flow.prototype.nudge = function (x0, y0, size) {
    for (var y = 0; y < this.ny; y++) for (var x = 1; x < this.nx - 1; x++) {
      var k = this.idx(x, y), a = (x - x0) / size, b = (y - y0) / size, g = 0.9 * this.u0 * Math.exp(-a * a - b * b); if (this.solid[k]) continue;
      this._eq(this.f, k, this.rho[k], this.ux[k] - g * b, this.uy[k] + g * a);
    }
    this._ghost(this.f);
  };

  Flow.prototype.idx = function (x, y) { return x + (y + 1) * this.W; };

  Flow.prototype.reset = function (ux0) {
    var u = ux0 === undefined ? this.u0 : ux0, k, x, y;
    for (y = 0; y < this.ny; y++) for (x = 0; x < this.nx; x++) {
      k = this.idx(x, y); var v = this.solid[k] ? 0 : u;
      this._eq(this.f, k, 1, v, 0);
      this.rho[k] = 1; this.ux[k] = v; this.uy[k] = 0;
    }
    this.time = 0;
    this._ghost(this.f);
  };

  Flow.prototype._eq = function (f, k, r, u, v) {
    var jx = r * u, jy = r * v, A = jx * u, B = jy * v, C = jx * v;
    f[0][k] = 4 / 9 * (r - 1.5 * (A + B));
    f[1][k] = 1 / 9 * (r + 3 * jx + 3 * A - 1.5 * B);
    f[3][k] = 1 / 9 * (r - 3 * jx + 3 * A - 1.5 * B);
    f[2][k] = 1 / 9 * (r + 3 * jy + 3 * B - 1.5 * A);
    f[4][k] = 1 / 9 * (r - 3 * jy + 3 * B - 1.5 * A);
    f[5][k] = 1 / 36 * (r + 3 * (jx + jy) + 3 * (A + B) + 9 * C);
    f[7][k] = 1 / 36 * (r - 3 * (jx + jy) + 3 * (A + B) + 9 * C);
    f[6][k] = 1 / 36 * (r + 3 * (jy - jx) + 3 * (A + B) - 9 * C);
    f[8][k] = 1 / 36 * (r - 3 * (jy - jx) + 3 * (A + B) - 9 * C);
  };

  // copy the first and last real rows into the ghost rows (periodic sides)
  Flow.prototype._ghost = function (f) {
    var W = this.W, top = (this.ny + 1) * W, last = this.ny * W, i;
    for (i = 0; i < 9; i++) {
      f[i].copyWithin(0, last, last + W);
      f[i].copyWithin(top, W, 2 * W);
    }
  };

  // mask(x, y) -> true where there is wall. Cells keep their fluid state if they stay fluid.
  Flow.prototype.setSolid = function (mask) {
    var x, y, k, s, was;
    for (y = 0; y < this.ny; y++) for (x = 0; x < this.nx; x++) {
      k = this.idx(x, y); was = this.solid[k];
      s = (x > 1 && x < this.nx - 2 && mask(x, y)) ? 1 : 0;
      this.solid[k] = s;
      if (s) { this.ux[k] = 0; this.uy[k] = 0; this.rho[k] = 1; }
      else if (was) this._eq(this.f, k, 1, 0, 0);
    }
    this._links();
  };

  Flow.prototype._links = function () {
    var W = this.W, top = (this.ny + 1) * W, last = this.ny * W, S = this.solid, out = [], x, y, i, k, s;
    S.copyWithin(0, last, last + W); S.copyWithin(top, W, 2 * W);
    for (y = 0; y < this.ny; y++) for (x = 1; x < this.nx - 1; x++) {
      k = this.idx(x, y); if (S[k]) continue;
      for (i = 1; i < 9; i++) { s = k + CX[i] + CY[i] * W; if (S[s]) out.push(k, s, i); }
    }
    this.links = new Int32Array(out);
  };

  Flow.prototype.step = function (times) { for (var t = 0; t < (times || 1); t++) this._step(); };

  Flow.prototype._step = function () {
    var W = this.W, nx = this.nx, ny = this.ny, S = this.solid;
    var f = this.f, g = this.g, L = this.links, m, i;
    var f0 = f[0], f1 = f[1], f2 = f[2], f3 = f[3], f4 = f[4], f5 = f[5], f6 = f[6], f7 = f[7], f8 = f[8];
    var g0 = g[0], g1 = g[1], g2 = g[2], g3 = g[3], g4 = g[4], g5 = g[5], g6 = g[6], g7 = g[7], g8 = g[8];
    var R = this.rho, U = this.ux, V = this.uy, FX = this.fx, FY = this.fy, forced = this.forced;
    var tau0 = 3 * this.nu + 0.5, sm = 4.5 * Math.SQRT2 * this.cs2 / tau0;   // first-order Smagorinsky
    var drag = 0, lift = 0, calm = nx - 8;      // the last few columns are damped so waves leave quietly

    // bounce-back: a wall cell hands back what its fluid neighbour sent into it
    if (L) for (m = 0; m < L.length; m += 3) {
      i = L[m + 2];
      var q = f[i][L[m]];
      f[OPP[i]][L[m + 1]] = q;
      drag += 2 * q * CX[i]; lift += 2 * q * CY[i];
    }
    this.dragX = drag; this.liftY = lift;

    for (var y = 1; y <= ny; y++) {
      var row = y * W;
      for (var x = 1; x < nx - 1; x++) {
        var k = row + x;
        if (S[k]) continue;
        // stream (pull)
        var a0 = f0[k], a1 = f1[k - 1], a2 = f2[k - W], a3 = f3[k + 1], a4 = f4[k + W],
            a5 = f5[k - 1 - W], a6 = f6[k + 1 - W], a7 = f7[k + 1 + W], a8 = f8[k - 1 + W];
        var e = a1 + a5 + a8, w = a3 + a6 + a7, no = a2 + a5 + a6, so = a4 + a7 + a8;
        var r = a0 + a2 + a4 + e + w;
        var jx = e - w, jy = no - so;
        if (forced) { jx += FX[k]; jy += FY[k]; }
        var ir = 2 - r, u = jx * ir, v = jy * ir;      // 1/r, near enough because r stays close to 1
        var A = jx * u, B = jy * v, C = jx * v;
        // non-equilibrium stress. Only its shear part is kept: dropping the pressure part gives
        // sound waves a high (bulk) viscosity, so they die out instead of ringing in the tunnel
        var Qd = 0.5 * (e + w - no - so - A + B), Qc = a5 - a6 + a7 - a8 - C;
        var c = 1 - 1 / (tau0 + sm * Math.sqrt(2 * (Qd * Qd + Qc * Qc)));
        // the lattice only behaves below about 0.3 cells per step: fast cells get extra damping, and nothing goes faster than 0.3
        var q = u * u + v * v;
        if (q > 0.06 || x > calm) {
          c = 0;
          if (q > 0.09) { q = 0.3 / Math.sqrt(q); u *= q; v *= q; jx = r * u; jy = r * v; A = jx * u; B = jy * v; C = jx * v; }
        }
        A += c * Qd; B -= c * Qd; C = 9 * (C + c * Qc);
        var j3 = 3 * jx, k3 = 3 * jy, AB = r + 3 * (A + B), p = r + 3 * A - 1.5 * B, o = r + 3 * B - 1.5 * A;
        g0[k] = 0.4444444444444444 * (r - 1.5 * (A + B));
        g1[k] = 0.1111111111111111 * (p + j3);
        g3[k] = 0.1111111111111111 * (p - j3);
        g2[k] = 0.1111111111111111 * (o + k3);
        g4[k] = 0.1111111111111111 * (o - k3);
        g5[k] = 0.027777777777777776 * (AB + C + j3 + k3);
        g7[k] = 0.027777777777777776 * (AB + C - j3 - k3);
        g6[k] = 0.027777777777777776 * (AB - C - j3 + k3);
        g8[k] = 0.027777777777777776 * (AB - C + j3 - k3);
        R[k] = r; U[k] = u; V[k] = v;
      }
      // inlet: fixed velocity, density taken from inside. outlet: fixed density, velocity from inside.
      // when the tunnel is (almost) blocked the pressure rises, and the pump gives way instead of pushing without end
      var ri = R[row + 1], push = ri < 1.15 ? 1 : ri > 1.3 ? 0 : (1.3 - ri) / 0.15;
      this._eq(g, row, ri, this.u0 * push, 0); U[row] = this.u0 * push; V[row] = 0; R[row] = ri;
      var z = row + nx - 1;
      this._eq(g, z, 1, U[z - 1], V[z - 1]); U[z] = U[z - 1]; V[z] = V[z - 1]; R[z] = 1;
    }
    this.f = g; this.g = f;
    this._ghost(g);
    U.copyWithin(0, ny * W, (ny + 1) * W); U.copyWithin((ny + 1) * W, W, 2 * W);
    V.copyWithin(0, ny * W, (ny + 1) * W); V.copyWithin((ny + 1) * W, W, 2 * W);
    this.time++;
  };

  // false as soon as a patch of cells holds something that is not a sensible speed. Checked once per picture.
  Flow.prototype.ok = function () {
    for (var k = this.W, n = this.n - this.W; k < n; k += 5) if (!(Math.abs(this.ux[k]) < 1 && Math.abs(this.uy[k]) < 1)) return false;
    return true;
  };

  // the smallest open part of the tunnel, 0 to 1
  Flow.prototype.open = function () {
    var least = 1, x, y, free;
    for (x = 2; x < this.nx - 2; x++) { free = 0; for (y = 0; y < this.ny; y++) if (!this.solid[this.idx(x, y)]) free++; least = Math.min(least, free / this.ny); }
    return least;
  };

  /* Dye carried by the flow. Semi-Lagrangian: each dye pixel looks upstream and copies
   * what was there. `inks` separate fields share one look-up, so three inks cost little more than one.
   * `keep` works against numerical blur, so the inks stay as crisp bands like marbled paper. */
  function Dye(flow, scale, inks, keep) {
    this.flow = flow; this.s = scale; this.keep = keep === undefined ? 0.06 : keep;
    this.mx = Math.round(flow.nx * scale); this.my = Math.round(flow.ny * scale);
    this.c = []; this.d = [];
    for (var i = 0; i < inks; i++) { this.c.push(new Float32Array(this.mx * this.my)); this.d.push(new Float32Array(this.mx * this.my)); }
  }

  // inlet(j, i) -> concentration of ink i at dye row j
  Dye.prototype.fill = function (inlet) {
    var x, y, i;
    for (i = 0; i < this.c.length; i++) for (y = 0; y < this.my; y++) {
      var q = inlet(y, i); this.c[i].fill(q, y * this.mx, (y + 1) * this.mx);
    }
  };

  Dye.prototype.advect = function (dt, inlet) {
    var fl = this.flow, W = fl.W, U = fl.ux, V = fl.uy, s = this.s, inv = 1 / s;
    var mx = this.mx, my = this.my, n = this.c.length, nx1 = fl.nx - 1.001, keep = this.keep;
    var a = this.c, b = this.d, a0 = a[0], a1 = a[1], a2 = a[2], b0 = b[0], b1 = b[1], b2 = b[2];
    var ds = dt * s, i, j;
    for (j = 0; j < my; j++) {
      var Y = (j + 0.5) * inv + 0.5, yi = Y | 0, fy = Y - yi, row = yi * W, out = j * mx;
      for (i = 0; i < mx; i++) {
        var X = (i + 0.5) * inv - 0.5; if (X < 0) X = 0; else if (X > nx1) X = nx1;
        var xi = X | 0, fx = X - xi, k = row + xi;
        var w11 = fx * fy, w10 = fx - w11, w01 = fy - w11, w00 = 1 - fx - w01;
        var px = i - ds * (U[k] * w00 + U[k + 1] * w10 + U[k + W] * w01 + U[k + W + 1] * w11);
        var py = j - ds * (V[k] * w00 + V[k + 1] * w10 + V[k + W] * w01 + V[k + W + 1] * w11);
        if (px < 0) px = 0; else if (px > mx - 1.001) px = mx - 1.001;
        if (py < 0) py += my;
        if (py >= my) py -= my;                        // also catches -1e-17 + my, which rounds to my
        var pi = px | 0, pj = py | 0, gx = px - pi, gy = py - pj;
        var q0 = pj * mx + pi, q1 = (pj + 1 === my ? 0 : pj + 1) * mx + pi;
        w11 = gx * gy; w10 = gx - w11; w01 = gy - w11; w00 = 1 - gx - w01;
        var c = a0[q0] * w00 + a0[q0 + 1] * w10 + a0[q1] * w01 + a0[q1 + 1] * w11;
        b0[out + i] = c + keep * c * (1 - c) * (2 * c - 1);
        if (n > 1) { c = a1[q0] * w00 + a1[q0 + 1] * w10 + a1[q1] * w01 + a1[q1 + 1] * w11; b1[out + i] = c + keep * c * (1 - c) * (2 * c - 1); }
        if (n > 2) { c = a2[q0] * w00 + a2[q0 + 1] * w10 + a2[q1] * w01 + a2[q1 + 1] * w11; b2[out + i] = c + keep * c * (1 - c) * (2 * c - 1); }
      }
      b0[out] = b0[out + 1] = inlet(j, 0);
      if (n > 1) b1[out] = b1[out + 1] = inlet(j, 1);
      if (n > 2) b2[out] = b2[out + 1] = inlet(j, 2);
    }
    this.c = b; this.d = a;
  };

  root.Flow = Flow; root.Dye = Dye;
  if (typeof module !== "undefined") module.exports = { Flow: Flow, Dye: Dye };
})(typeof window !== "undefined" ? window : globalThis);
