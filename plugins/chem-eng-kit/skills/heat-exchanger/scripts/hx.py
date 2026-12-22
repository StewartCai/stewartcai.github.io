#!/usr/bin/env python3
"""Size a heat exchanger, or find what an existing one does.

Size it (you know U and want the area):
  hx.py --th 150 90 --tc 20 60 --hot 2 2.1 --U 350 --type counter
Rate it (you know the area and want the outlet temperatures):
  hx.py --th 150 --tc 20 --hot 2 2.1 --cold 1.2 4.18 --U 300 --area 20 --type shell

--th and --tc take the inlet and, if you know it, the outlet temperature in C.
--hot and --cold take the mass flow in kg/s and the heat capacity in kJ/(kg K).
A stream that condenses or boils keeps its temperature: give the same inlet and outlet, and --duty.
The script fills in what is missing from the energy balance and warns when both sides disagree.

Types: counter, parallel, shell (one shell pass with 2, 4 or more tube passes; --shells puts more in series).
"""
import argparse
import json
import math
import sys


class Stop(ValueError):
    pass


def lmtd(d1, d2):
    if d1 <= 0 or d2 <= 0:
        raise Stop(f"the hot side must stay hotter than the cold side at both ends. The differences here are {d1:.4g} K and {d2:.4g} K")
    return d1 if abs(d1 - d2) < 1e-9 * d1 else (d1 - d2) / math.log(d1 / d2)


def f_shell(th1, th2, tc1, tc2, shells=1):
    """Correction factor for shells in series, each with an even number of tube passes. None when it cannot work."""
    if abs(th1 - th2) < 1e-9 or abs(tc2 - tc1) < 1e-9:
        return 1.0                                            # one side keeps its temperature
    r, p = (th1 - th2) / (tc2 - tc1), (tc2 - tc1) / (th1 - tc1)
    if p >= 1 or p * r >= 1:
        return None
    if abs(r - 1) < 1e-9:
        p1 = p / (shells - p * (shells - 1))
        a = p1 * math.sqrt(2) / (1 - p1)
        top, bottom = 2 - p1 * (2 - math.sqrt(2)), 2 - p1 * (2 + math.sqrt(2))
    else:
        w = ((1 - p * r) / (1 - p)) ** (1 / shells)
        p1, s = (1 - w) / (r - w), math.sqrt(r * r + 1)
        a = s / (r - 1) * math.log((1 - p1) / (1 - p1 * r))
        top, bottom = 2 - p1 * (r + 1 - s), 2 - p1 * (r + 1 + s)
    return a / math.log(top / bottom) if bottom > 0 else None


def effectiveness(kind, ntu, cr, shells=1):
    if cr < 1e-12:
        return 1 - math.exp(-ntu)
    if kind == "parallel":
        return (1 - math.exp(-ntu * (1 + cr))) / (1 + cr)
    if kind == "counter":
        if abs(1 - cr) < 1e-9:
            return ntu / (1 + ntu)
        x = math.exp(-ntu * (1 - cr))
        return (1 - x) / (1 - cr * x)
    s, n = math.sqrt(1 + cr * cr), ntu / shells
    x = math.exp(-n * s)
    e1 = 2 / (1 + cr + s * (1 + x) / (1 - x))
    if shells == 1:
        return e1
    if abs(1 - cr) < 1e-9:
        return shells * e1 / (1 + e1 * (shells - 1))
    z = ((1 - e1 * cr) / (1 - e1)) ** shells
    return (z - 1) / (z - cr)


def balance(th, tc, ch, cc, q):
    """Fill in the heat duty, the outlet temperatures and the capacity rates as far as possible. Units: C, kW/K, kW."""
    th, tc, notes = list(th) + [None] * (2 - len(th)), list(tc) + [None] * (2 - len(tc)), []
    for _ in range(3):
        qs = [v for v in (q, ch * (th[0] - th[1]) if ch and th[1] is not None and th[0] != th[1] else None,
                          cc * (tc[1] - tc[0]) if cc and tc[1] is not None and tc[0] != tc[1] else None) if v is not None]
        if len(qs) > 1 and max(qs) - min(qs) > 0.01 * abs(max(qs)) and not notes:
            notes.append("The energy balance does not close: " + " and ".join(f"{v:.4g} kW" for v in qs) + ". Check the flows, the heat capacities and the temperatures. The results use the first number.")
        q = qs[0] if qs else None
        if q is not None:
            if ch and th[1] is None:
                th[1] = th[0] - q / ch
            if cc and tc[1] is None:
                tc[1] = tc[0] + q / cc
            if not ch and th[1] is not None and th[0] != th[1]:
                ch = q / (th[0] - th[1])
            if not cc and tc[1] is not None and tc[0] != tc[1]:
                cc = q / (tc[1] - tc[0])
    return th, tc, ch, cc, q, notes


def solve(th, tc, ch=None, cc=None, q=None, U=None, area=None, kind="counter", shells=1, fouling=0.0):
    if th[0] <= tc[0]:
        raise Stop("the hot stream must come in hotter than the cold stream")
    if U and fouling:
        U = 1 / (1 / U + fouling)
    th, tc, ch, cc, q, notes = balance(th, tc, ch, cc, q)
    rated = False
    if th[1] is None or tc[1] is None:
        if not (ch and cc and U and area):
            raise Stop("there is not enough information. Give both outlet temperatures or a duty to size it, or both streams with --U and --area to rate it")
        small, big = min(ch, cc), max(ch, cc)
        q = effectiveness(kind, U * area / 1000 / small, small / big, shells) * small * (th[0] - tc[0])
        th[1], tc[1], rated = th[0] - q / ch, tc[0] + q / cc, True
    if th[1] > th[0] + 1e-9 or tc[1] < tc[0] - 1e-9:
        raise Stop("the hot stream must cool down and the cold stream must warm up. Check the order: inlet first, then outlet")
    # differences at the end where the hot stream comes in, then at the other end
    d = (th[0] - tc[1], th[1] - tc[0]) if kind != "parallel" else (th[0] - tc[0], th[1] - tc[1])
    if kind == "shell" and min(d) <= 0:
        raise Stop("the streams would have to cross. No exchanger can do this")
    dt, f = lmtd(*d), 1.0
    if kind == "shell":
        f = f_shell(th[0], th[1], tc[0], tc[1], shells)
        if f is None:
            need = next((n for n in range(shells + 1, 21) if f_shell(th[0], th[1], tc[0], tc[1], n)), None)
            raise Stop(f"{shells} shell pass cannot reach these temperatures" + (f". Use at least {need} shells in series" if need else ""))
        if f < 0.8:
            better = next((n for n in range(shells + 1, 21) if (f_shell(th[0], th[1], tc[0], tc[1], n) or 0) >= 0.8), None)
            notes.append("F is below 0.8, so much of the area works badly" + (f". With {better} shells in series F is {f_shell(th[0], th[1], tc[0], tc[1], better):.2f}." if better else "."))
    if q is not None and U and not area:
        area = q * 1000 / (U * f * dt)
    if min(d) < 5:
        notes.append(f"The streams come within {min(d):.1f} K of each other. The last few kelvin cost a lot of area.")
    if kind == "counter" and tc[1] > th[1]:
        notes.append("The cold stream leaves hotter than the hot stream leaves. Parallel flow or a single shell pass cannot do that.")
    out = {"type": kind, "shells": shells if kind == "shell" else None, "th": th, "tc": tc, "ch": ch, "cc": cc, "q_kw": q, "U": U, "area": area, "lmtd": dt, "F": f,
           "ends": d, "rated": rated, "notes": notes, "ntu": None, "eff": None}
    caps = [c for c in (ch, cc) if c]
    if q is not None and caps:
        small = min(caps)
        out["eff"] = q / (small * (th[0] - tc[0]))
        out["ntu"] = U * area / 1000 / small if U and area else None
    return out


def report(r, fouling):
    kind = {"counter": "Counter-flow", "parallel": "Parallel-flow", "shell": f"Shell and tube, {r['shells']} shell pass{'es' if (r['shells'] or 1) > 1 else ''}"}[r["type"]]
    line = lambda a, b, c="": f"  {a:<34}{b:>10}  {c}".rstrip()
    out = [kind + (", rated from its area" if r["rated"] else ""), line("hot stream", f"{r['th'][0]:.1f}", f"to {r['th'][1]:.1f} °C"), line("cold stream", f"{r['tc'][0]:.1f}", f"to {r['tc'][1]:.1f} °C")]
    if r["q_kw"] is not None:
        out.append(line("heat duty q", f"{r['q_kw']:.4g}", "kW"))
    for k, n in (("ch", "hot capacity rate"), ("cc", "cold capacity rate")):
        if r[k]:
            out.append(line(n, f"{r[k]:.4g}", "kW/K"))
    out.append(line("temperature differences at the ends", f"{r['ends'][0]:.4g}", f"and {r['ends'][1]:.4g} K"))
    out.append(line("log mean temperature difference", f"{r['lmtd']:.4g}", "K"))
    if r["type"] == "shell":
        out.append(line("correction factor F", f"{r['F']:.3f}"))
    if r["U"]:
        out.append(line("U" + (" with fouling" if fouling else ""), f"{r['U']:.4g}", "W/(m² K)"))
    if r["area"]:
        out.append(line("area A", f"{r['area']:.4g}", "m²"))
    if r["eff"] is not None:
        out.append(line("effectiveness", f"{r['eff']:.3f}", f"NTU {r['ntu']:.3g}" if r["ntu"] else ""))
    return "\n".join(out + ["Note: " + n for n in r["notes"]])


def profile(r, n=60):
    """Temperatures along the exchanger from the end where the hot stream comes in: (fraction of area, hot, cold)."""
    th, tc, kind = r["th"], r["tc"], r["type"]
    d1, d2 = r["ends"]
    pts = []
    for i in range(n + 1):
        x = i / n
        d = d1 * (d2 / d1) ** x                               # the difference decays exponentially with area
        part = x if abs(d1 - d2) < 1e-9 * d1 else (d1 - d) / (d1 - d2)        # share of the heat already given up
        pts.append((x, th[0] - part * (th[0] - th[1]), tc[1] - part * (tc[1] - tc[0]) if kind != "parallel" else tc[0] + part * (tc[1] - tc[0])))
    return pts


def ticks(a, b):
    step = next(s * 10 ** e for e in range(-3, 6) for s in (1, 2, 5) if (b - a) / (s * 10 ** e) <= 6)
    v, out = math.ceil(a / step - 1e-9) * step, []
    while v <= b + 1e-9 * step:
        out.append(round(v, 6))
        v += step
    return out


def svg(r, W=640):
    L, T, w, h = 62, 26, W - 84, round(min(312, 0.72 * W))
    H = T + h + 62
    pts = profile(r)
    lo, hi = min(r["tc"]), max(r["th"])
    pad = 0.06 * (hi - lo)
    lo, hi = lo - pad, hi + pad
    X, Y = (lambda x: L + x * w), (lambda t: T + (hi - t) / (hi - lo) * h)
    ink, hot, cold, grid = "#24112b", "#b3260e", "#0c86d0", "#e6dbe6"
    path = lambda k: "M" + "L".join(f"{X(p[0]):.1f} {Y(p[k]):.1f}" for p in pts)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" font-family="Commissioner,Segoe UI,Arial,sans-serif" font-size="14" fill="{ink}" role="img" aria-label="Temperatures of the two streams along the exchanger">',
         f'<rect width="{W}" height="{H}" fill="#fff"/>',
         f'<path d="{path(1)}L{"L".join(f"{X(p[0]):.1f} {Y(p[2]):.1f}" for p in reversed(pts))}Z" fill="#f26a1b" opacity=".16"/>']
    for t in ticks(lo, hi):
        o.append(f'<path d="M{L} {Y(t):.1f}H{L + w}" stroke="{grid}"/><text x="{L - 9}" y="{Y(t) + 5:.1f}" text-anchor="end">{t:g}</text>')
    for x in (0, 25, 50, 75, 100):
        o.append(f'<text x="{X(x / 100):.1f}" y="{T + h + 20}" text-anchor="{"start" if x == 0 else "end" if x == 100 else "middle"}">{x}</text>')
    o.append(f'<path d="{path(1)}" fill="none" stroke="{hot}" stroke-width="3.5"/><path d="{path(2)}" fill="none" stroke="{cold}" stroke-width="3.5"/>')
    for k, colour, way in ((1, hot, 1), (2, cold, 1 if r["type"] == "parallel" else -1)):               # arrow heads show which way each stream runs
        i = round(0.8 * (len(pts) - 1))
        x0, y0, x1, y1 = X(pts[i - way][0]), Y(pts[i - way][k]), X(pts[i + way][0]), Y(pts[i + way][k])
        o.append(f'<path d="M-7 -8L9 0L-7 8Z" fill="{colour}" transform="translate({X(pts[i][0]):.1f} {Y(pts[i][k]):.1f}) rotate({math.degrees(math.atan2(y1 - y0, x1 - x0)):.1f})"/>')
    m = pts[len(pts) // 2]
    o.append(f'<text x="{X(.5) + 6:.1f}" y="{Y(m[1]) - 12:.1f}" fill="{hot}" font-weight="700">hot</text><text x="{X(.5) + 6:.1f}" y="{Y(m[2]) + 24:.1f}" fill="{cold}" font-weight="700">cold</text>')
    o.append(f'<text x="{L}" y="16">Temperature, °C</text><text x="{L + w}" y="{H - 8}" text-anchor="end">{"Share of the area from the hot inlet, %" if W > 480 else "Share of the area, %"}</text></svg>')
    return "\n".join(o)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--th", type=float, nargs="+", required=True, metavar="T", help="hot stream: inlet and outlet in C")
    a.add_argument("--tc", type=float, nargs="+", required=True, metavar="T", help="cold stream: inlet and outlet in C")
    a.add_argument("--hot", type=float, nargs=2, metavar=("KG_S", "CP"), help="hot stream: kg/s and kJ/(kg K)")
    a.add_argument("--cold", type=float, nargs=2, metavar=("KG_S", "CP"), help="cold stream: kg/s and kJ/(kg K)")
    a.add_argument("--duty", type=float, help="heat duty in kW")
    a.add_argument("--U", type=float, help="overall heat transfer coefficient in W/(m2 K)")
    a.add_argument("--area", type=float, help="area in m2")
    a.add_argument("--fouling", type=float, default=0.0, help="total fouling resistance in m2 K/W, added to 1/U")
    a.add_argument("--type", choices=("counter", "parallel", "shell"), default="counter")
    a.add_argument("--shells", type=int, default=1, help="shell passes in series, for --type shell")
    a.add_argument("--svg", metavar="FILE", help="draw the temperatures along the exchanger (counter and parallel)")
    a.add_argument("--width", type=int, default=640, help="width of the drawing (default 640, use 380 for a phone)")
    a.add_argument("--json", action="store_true")
    o = a.parse_args()
    if len(o.th) > 2 or len(o.tc) > 2:
        a.error("--th and --tc take one or two temperatures")
    if any(v is not None and v <= 0 for v in (*(o.hot or ()), *(o.cold or ()), o.duty, o.U, o.area)) or o.fouling < 0 or o.shells < 1:
        a.error("flows, heat capacities, duty, U and area must be above 0")
    try:
        r = solve(o.th, o.tc, o.hot and o.hot[0] * o.hot[1], o.cold and o.cold[0] * o.cold[1], o.duty, o.U, o.area, o.type, o.shells, o.fouling)
        if o.svg and o.type == "shell":
            raise Stop("the drawing works for counter and parallel flow only")
    except Stop as e:
        sys.exit(f"Cannot do this: {e}.")
    if o.svg:
        with open(o.svg, "w", encoding="utf-8") as f:
            f.write(svg(r, max(o.width, 300)))
    print(json.dumps(r, indent=1) if o.json else report(r, o.fouling) + (f"\nDrawing saved in {o.svg}" if o.svg else ""))


if __name__ == "__main__":
    main()
