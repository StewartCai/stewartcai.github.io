#!/usr/bin/env python3
"""Design a distillation column for two liquids with the McCabe-Thiele method.

  mccabe.py --alpha 2.5 --z 0.45 --xd 0.95 --xb 0.05 --reflux 1.4x --svg column.svg
  mccabe.py --vle ../assets/methanol-water.csv --z 0.3 --xd 0.95 --xb 0.02 --q 1 --reflux 1.5x --efficiency 0.65

Compositions are mole fractions of the lighter liquid, the one that boils more easily.
--q is the liquid part of the feed: 1 is boiling liquid, 0 is vapour ready to condense, above 1 is colder than boiling.
--reflux takes a ratio (1.8) or a multiple of the minimum (1.4x).
The method assumes equal molar flows on every tray, a total condenser and a reboiler that works as one ideal stage.
"""
import argparse
import csv
import json
import math
import sys


class Stop(ValueError):
    pass


def bisect(f, a, b, n=80):
    """Root of f between a and b, where f changes sign."""
    up = f(a) < 0
    for _ in range(n):
        m = (a + b) / 2
        if (f(m) < 0) == up:
            a = m
        else:
            b = m
    return (a + b) / 2


class Alpha:
    """Equilibrium with a constant relative volatility."""

    def __init__(self, a):
        if a <= 1:
            raise Stop("the relative volatility must be above 1. Use the liquid that boils more easily as the light one")
        self.a = a

    def y(self, x):
        return self.a * x / (1 + (self.a - 1) * x)

    def x(self, y):
        return y / (self.a - (self.a - 1) * y)


class Table:
    """Equilibrium from measured points, joined with a curve that never overshoots (Fritsch-Carlson)."""

    def __init__(self, path):
        pts = []
        with open(path, encoding="utf-8-sig") as f:
            for row in csv.reader(line for line in f if line.strip() and not line.lstrip().startswith("#")):
                try:
                    pts.append((float(row[0]), float(row[1])))
                except (ValueError, IndexError):
                    if pts:
                        raise Stop(f"cannot read the line {','.join(row)} in {path}")          # a header line before the numbers is fine
        pts = sorted(set(pts) | {(0.0, 0.0), (1.0, 1.0)})
        self.X, self.Y = [p[0] for p in pts], [p[1] for p in pts]
        if len(pts) < 5 or any(b <= a for a, b in zip(self.X, self.X[1:])) or any(b <= a for a, b in zip(self.Y, self.Y[1:])) or self.X[0] < 0 or self.X[-1] > 1:
            raise Stop("the table needs at least three points between 0 and 1, and y must rise with x")
        h = [b - a for a, b in zip(self.X, self.X[1:])]
        s = [(b - a) / d for a, b, d in zip(self.Y, self.Y[1:], h)]
        end = lambda h0, h1, s0, s1: min(max(((2 * h0 + h1) * s0 - h0 * s1) / (h0 + h1), 0.0), 3 * s0)
        m = [3 * (u + v) / ((u + 2 * v) / a + (2 * u + v) / b) for u, v, a, b in zip(h, h[1:], s, s[1:])]
        m = [end(h[0], h[1], s[0], s[1])] + m + [end(h[-1], h[-2], s[-1], s[-2])]
        self.h, self.m = h, m

    def y(self, x):
        x = min(max(x, 0.0), 1.0)
        i = max(0, min(len(self.h) - 1, sum(1 for v in self.X if v <= x) - 1))
        t, h = (x - self.X[i]) / self.h[i], self.h[i]
        return ((1 + 2 * t) * self.Y[i] + t * h * self.m[i]) * (1 - t) ** 2 + ((3 - 2 * t) * self.Y[i + 1] + (t - 1) * h * self.m[i + 1]) * t * t

    def x(self, y):
        return bisect(lambda v: self.y(v) - y, 0.0, 1.0)


def feed_meets_curve(eq, z, q):
    if abs(q - 1) < 1e-9:
        return z, eq.y(z)
    g = lambda x: (q - 1) * eq.y(x) - q * x + z
    x = bisect(g, 0.0, z) if q < 1 else bisect(g, z, 1.0)
    return x, eq.y(x)


def crossing(z, xd, q, r):
    """Where the upper operating line meets the feed line."""
    x = ((q - 1) * xd / (r + 1) + z) / (q - (q - 1) * r / (r + 1))
    return x, r / (r + 1) * x + xd / (r + 1)


def minimum_reflux(eq, z, xd, xb, q, n=4000):
    for i in range(1, n):
        x = xb + (xd - xb) * i / n
        if eq.y(x) <= x:
            raise Stop(f"the liquid and the vapour have the same composition near x = {x:.3f} (an azeotrope). An ordinary column cannot get past it, so keep both products on one side")
    if eq.y(xd) <= xd:
        raise Stop("the distillate is purer than the azeotrope allows")
    xi, yi = feed_meets_curve(eq, z, q)
    ratio = lambda x, y: (xd - y) / (y - x)                            # reflux ratio of the line from the distillate through (x, y)
    limits = [(0.0, "none"), ((1 - q) * (xd - xb) / (z - xb) - 1, "vapour")]       # with less, no vapour is left to rise from the reboiler
    if xi > xb:
        limits.append((ratio(xi, yi), "feed"))
        # the lines must stay under the curve everywhere, not only at the feed: ethanol and water touch it higher up
        slope, xt = min(((eq.y(x) - xb) / (x - xb), x) for x in (xb + (xi - xb) * i / n for i in range(1, n + 1)))
        if xt < xi:
            xp = z if abs(q - 1) < 1e-9 else (z / (q - 1) + xb - slope * xb) / (q / (q - 1) - slope)
            limits.append((ratio(xp, xb + slope * (xp - xb)), "tangent"))
    x0 = max(xi, xb)
    limits.append((max(ratio(x, eq.y(x)) for x in (x0 + (xd - x0) * i / n for i in range(1, n))) if x0 < xd else 0.0, "tangent"))
    r, why = max(limits)
    return r, "feed" if xi > xb and r - ratio(xi, yi) < 1e-3 * max(r, 0.01) else why


def total_reflux(eq, xd, xb):
    y, n, x0 = xd, 0, xd
    while n < 500:
        x = eq.x(y)
        if x <= xb:
            return n + (math.log(x0 / xb) / math.log(x0 / x) if x > 0 else 1) if isinstance(eq, Table) else math.log(xd * (1 - xb) / ((1 - xd) * xb)) / math.log(eq.a)
        n, x0, y = n + 1, x, x
    raise Stop("this separation needs more than 500 stages")


def step(eq, z, xd, xb, q, r, eff=1.0, limit=500):
    """Walk down from the top. Returns the corners of the staircase, the stages, the part of the last one, and the feed stage."""
    xc, yc = crossing(z, xd, q, r)
    upper = lambda x: r / (r + 1) * x + xd / (r + 1)
    lower = lambda x: xb + (yc - xb) / (xc - xb) * (x - xb)
    line = lambda x: upper(x) if x >= xc else lower(x)
    pts, y, x0, feed = [(xd, xd)], xd, xd, None
    for n in range(1, limit + 1):
        x = eq.x(y)
        if x <= xb:                                                    # the reboiler, an ideal stage, finishes the job
            pts += [(x, y), (x, x)]
            return pts, n, n - 1 + (x0 - xb) / (x0 - x), feed or n
        if eff < 1:                                                    # Murphree: the tray covers only part of the way to the curve
            x = bisect(lambda v: line(v) + eff * (eq.y(v) - line(v)) - y, x, x0)
        if feed is None and x < xc:
            feed = n
        pts.append((x, y))
        y, x0 = line(x), x
        pts.append((x, y))
    raise Stop(f"this needs more than {limit} stages. Raise the reflux ratio")


def design(eq, z, xd, xb, q=1.0, reflux=1.4, times=True, feed=100.0, eff=1.0, latent=None):
    if not 0 < xb < z < xd < 1:
        raise Stop("the compositions must follow 0 < xb < z < xd < 1")
    rmin, where = minimum_reflux(eq, z, xd, xb, q)
    r = reflux * rmin if times else reflux
    if times and rmin < 1e-6:
        raise Stop("the minimum reflux is zero here, so give a ratio such as --reflux 0.5")
    if r <= rmin * (1 + 1e-9):
        raise Stop(f"the reflux ratio {r:.4g} is not above the minimum {rmin:.4g}. No number of stages is enough")
    d = feed * (z - xb) / (xd - xb)
    b, l, v = feed - d, r * d, (r + 1) * d
    l2, v2 = l + q * feed, v - (1 - q) * feed
    if v2 <= 0:
        raise Stop("no vapour is left in the lower part of the column. The feed brings too much vapour for this reflux ratio")
    pts, n, exact, at = step(eq, z, xd, xb, q, r)
    out = {"rmin": rmin, "pinch": where, "R": r, "Nmin": total_reflux(eq, xd, xb), "stages": n, "stages_exact": exact, "feed_stage": at,
           "D": d, "B": b, "L": l, "V": v, "L_low": l2, "V_low": v2, "points": pts, "trays": None, "feed_tray": None}
    if eff < 1:
        real, m, _, at2 = step(eq, z, xd, xb, q, r, eff)
        out.update(trays=m - 1, feed_tray=at2, real_points=real)
    if latent:
        out.update(condenser_kw=v * latent / 3600, reboiler_kw=v2 * latent / 3600)
    return out


def report(r, a, times):
    kind = "boiling liquid" if a.q == 1 else "vapour ready to condense" if a.q == 0 else "colder than boiling" if a.q > 1 else "hotter than its dew point" if a.q < 0 else "part vapour"
    o = ["Products, kmol/h",
         f"  feed        {a.feed:8.1f}   {100 * a.z:.1f} % light, q = {a.q:g} ({kind})", f"  distillate  {r['D']:8.1f}   {100 * a.xd:.1f} % light", f"  bottoms     {r['B']:8.1f}   {100 * a.xb:.1f} % light",
         "Reflux ratio", f"  minimum     {r['rmin']:8.3f}   " + {"feed": "endless stages", "tangent": "endless stages, the line touches the curve away from the feed", "vapour": "with less, the reboiler makes no vapour", "none": "no reflux is needed"}[r["pinch"]],
         f"  used        {r['R']:8.3f}" + (f"   {r['R'] / r['rmin']:.2f} times the minimum" if r["rmin"] > 1e-6 else ""),
         "Stages", f"  fewest      {r['Nmin']:8.1f}   at total reflux", f"  ideal       {r['stages']:8d}   {r['stages_exact']:.1f} before rounding up, and the last one is the reboiler",
         f"  feed stage  {r['feed_stage']:8d}   from the top"]
    if r["trays"]:
        o += [f"  real trays  {r['trays']:8d}   at {100 * a.efficiency:g} % efficiency, plus the reboiler. The feed goes on tray {r['feed_tray']}"]
    o += ["Flows in the column, kmol/h", f"  above the feed   vapour {r['V']:.1f}, liquid {r['L']:.1f}", f"  below the feed   vapour {r['V_low']:.1f}, liquid {r['L_low']:.1f}"]
    if "reboiler_kw" in r:
        o += [f"Heat: reboiler {r['reboiler_kw']:.0f} kW, condenser {r['condenser_kw']:.0f} kW"]
    return "\n".join(o)


def svg(r, eq, a, W=518):
    L, T = 58, 18
    S = W - L - 20
    X, Y = (lambda x: L + x * S), (lambda y: T + (1 - y) * S)
    ink, top, low, steps, grid = "#24112b", "#8e1460", "#0c86d0", "#f26a1b", "#e6dbe6"
    path = lambda pts: "M" + "L".join(f"{X(x):.1f} {Y(y):.1f}" for x, y in pts)
    xc, yc = crossing(a.z, a.xd, a.q, r["R"])
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S + L + 20} {S + T + 52}" font-family="Commissioner,Segoe UI,Arial,sans-serif" font-size="14" fill="{ink}" role="img" aria-label="McCabe-Thiele diagram with {r["stages"]} ideal stages">',
         f'<rect width="{S + L + 20}" height="{S + T + 52}" fill="#fff"/>']
    for i in range(1, 5):
        v = i / 5
        o.append(f'<path d="M{X(v):.1f} {T}V{T + S}M{L} {Y(v):.1f}H{L + S}" stroke="{grid}"/>')
    for i in range(6):
        v = i / 5
        o.append(f'<text x="{X(v):.1f}" y="{T + S + 19}" text-anchor="middle">{v:.1f}</text>' + (f'<text x="{L - 8}" y="{Y(v) + 5:.1f}" text-anchor="end">{v:.1f}</text>' if i else ""))
    o += [f'<path d="{path([(0, 0), (1, 1)])}" stroke="{ink}" stroke-width="1" opacity=".6"/>', f'<rect x="{L}" y="{T}" width="{S}" height="{S}" fill="none" stroke="{ink}" stroke-width="1.5"/>',
          f'<path d="{path([(i / 200, eq.y(i / 200)) for i in range(201)])}" fill="none" stroke="{ink}" stroke-width="3"/>',
          f'<path d="{path([(a.z, a.z), (xc, yc)])}" stroke="{ink}" stroke-width="1.5" stroke-dasharray="5 4"/>',
          f'<path d="{path([(a.xd, a.xd), (xc, yc)])}" stroke="{top}" stroke-width="3"/>', f'<path d="{path([(a.xb, a.xb), (xc, yc)])}" stroke="{low}" stroke-width="3"/>',
          f'<path d="{path(r.get("real_points") or r["points"])}" fill="none" stroke="{steps}" stroke-width="2.4" stroke-linejoin="round"/>']
    for v, c in ((a.xd, top), (a.z, ink), (a.xb, low)):
        o.append(f'<circle cx="{X(v):.1f}" cy="{Y(v):.1f}" r="6" fill="#fff" stroke="{c}" stroke-width="3.5"/>')
    right = min(X(a.xd) + 10, X(1) - 6)                                 # labels go under the diagonal, where nothing else is drawn
    o += [f'<text x="{right:.1f}" y="{T + S - (right - 66 - L) + 14:.1f}" text-anchor="end" fill="{top}" font-weight="700">distillate</text>', f'<text x="{X(a.z) + 14:.1f}" y="{Y(a.z) + 14:.1f}" font-weight="700">feed</text>',
          f'<text x="{X(a.xb) + 14:.1f}" y="{min(Y(a.xb) + 5, T + S - 6):.1f}" fill="{low}" font-weight="700">bottoms</text>',
          f'<text x="{L + S / 2}" y="{T + S + 42}" text-anchor="middle">Light component in the liquid, x</text>', f'<text transform="translate(16 {T + S / 2}) rotate(-90)" text-anchor="middle">Light component in the vapour, y</text></svg>']
    return "\n".join(o)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--alpha", type=float, help="relative volatility, when it is about constant")
    g.add_argument("--vle", metavar="FILE", help="CSV file with x,y points of the equilibrium curve")
    p.add_argument("--z", type=float, required=True, help="light part of the feed, 0 to 1")
    p.add_argument("--xd", type=float, required=True, help="light part of the distillate")
    p.add_argument("--xb", type=float, required=True, help="light part of the bottoms")
    p.add_argument("--q", type=float, default=1.0, help="liquid part of the feed (default 1)")
    p.add_argument("--reflux", default="1.4x", help="reflux ratio, for example 1.8, or a multiple of the minimum, for example 1.4x (default)")
    p.add_argument("--feed", type=float, default=100.0, help="feed in kmol/h (default 100)")
    p.add_argument("--efficiency", type=float, default=1.0, help="Murphree tray efficiency for the vapour, 0 to 1")
    p.add_argument("--latent", type=float, help="heat of vaporisation in kJ/kmol, to get the reboiler and condenser duty")
    p.add_argument("--svg", metavar="FILE", help="draw the diagram")
    p.add_argument("--width", type=int, default=518, help="width of the drawing (default 518, use 380 for a phone)")
    p.add_argument("--json", action="store_true")
    a = p.parse_args()
    times = a.reflux.lower().endswith("x")
    try:
        reflux = float(a.reflux.lower().rstrip("x"))
    except ValueError:
        p.error("write --reflux as 1.8 or 1.4x")
    if not 0.05 <= a.efficiency <= 1 or a.feed <= 0:
        p.error("the efficiency must be between 0.05 and 1 and the feed above 0")
    try:
        eq = Alpha(a.alpha) if a.alpha else Table(a.vle)
        r = design(eq, a.z, a.xd, a.xb, a.q, reflux, times, a.feed, a.efficiency, a.latent)
    except Stop as e:
        sys.exit(f"Cannot do this: {e}.")
    except OSError as e:
        sys.exit(f"Cannot open {a.vle}: {e.strerror}")
    if a.svg:
        with open(a.svg, "w", encoding="utf-8") as f:
            f.write(svg(r, eq, a, max(a.width, 300)))
    print(json.dumps(r, indent=1) if a.json else report(r, a, times) + (f"\nDrawing saved in {a.svg}" if a.svg else ""))


if __name__ == "__main__":
    main()
