#!/usr/bin/env python3
"""Compare steel pipe sizes for a flow and pick one.

  pipe.py --flow "20 m3/h" --length 150 --rise 8 --fittings "elbow=6,gate=2,check=1"
  pipe.py --flow "5 L/s" --length 40 --fluid air --temp 20 --pressure 1bar
  pipe.py --flow "20 m3/h" --length 150 --rho 870 --mu 0.012 --size 65

For every size it gives the speed, the Reynolds number, the friction factor, the pressure lost,
the head the pump or fan must add, and the power. Friction is Darcy-Weisbach with the Colebrook equation.
Pipes are schedule 40 steel (ASME B36.10M). Fittings use one loss coefficient K each; --list-fittings shows them.
"""
import argparse
import json
import math
import re
import sys

G = 9.80665
# nominal size: (outer diameter, wall) in mm, schedule 40
SCH40 = {15: (21.3, 2.77), 20: (26.7, 2.87), 25: (33.4, 3.38), 32: (42.2, 3.56), 40: (48.3, 3.68), 50: (60.3, 3.91), 65: (73.0, 5.16),
         80: (88.9, 5.49), 100: (114.3, 6.02), 125: (141.3, 6.55), 150: (168.3, 7.11), 200: (219.1, 8.18), 250: (273.0, 9.27), 300: (323.8, 10.31)}
# typical loss coefficients for turbulent flow, on the speed in the pipe
FITTINGS = {"elbow": (0.9, "90 degree elbow, threaded"), "elbow-flanged": (0.3, "90 degree elbow, flanged"), "elbow45": (0.4, "45 degree elbow, threaded"),
            "tee": (0.9, "tee, flow goes straight on, threaded"), "tee-branch": (2.0, "tee, flow turns into the branch, threaded"), "union": (0.08, "threaded union"),
            "gate": (0.2, "gate valve, fully open"), "ball": (0.05, "ball valve, fully open"), "globe": (10.0, "globe valve, fully open"), "angle": (5.0, "angle valve, fully open"),
            "check": (2.0, "swing check valve"), "entrance": (0.5, "sharp-edged entrance from a tank"), "exit": (1.0, "exit into a tank")}
FLOW = {"m3/s": 1.0, "m3/h": 1 / 3600, "m3/min": 1 / 60, "l/s": 1e-3, "l/min": 1e-3 / 60, "l/h": 1e-3 / 3600, "gpm": 6.30901964e-5}
PRESSURE = {"pa": 1.0, "kpa": 1e3, "mpa": 1e6, "bar": 1e5, "atm": 101325.0, "psi": 6894.757293}


def water(t):
    """Density (Kell 1975) and viscosity (Vogel form, within about 2.5 %) of liquid water at t in C."""
    rho = (999.83952 + 16.945176 * t - 7.9870401e-3 * t ** 2 - 46.170461e-6 * t ** 3 + 105.56302e-9 * t ** 4 - 280.54253e-12 * t ** 5) / (1 + 16.879850e-3 * t)
    return rho, 2.414e-5 * 10 ** (247.8 / (t + 273.15 - 140))


def air(t, p):
    """Density (ideal gas) and viscosity (Sutherland) of dry air at t in C and p in Pa absolute."""
    T = t + 273.15
    return p / (287.05 * T), 1.716e-5 * (T / 273.15) ** 1.5 * (273.15 + 110.4) / (T + 110.4)


def friction(re_, rough):
    """Darcy friction factor. rough is roughness divided by diameter."""
    if re_ < 2300:
        return 64 / re_
    x = -1.8 * math.log10((rough / 3.7) ** 1.11 + 6.9 / re_)            # Haaland, a good first guess for 1/sqrt(f)
    for _ in range(60):
        new = -2 * math.log10(rough / 3.7 + 2.51 * x / re_)             # Colebrook
        if abs(new - x) < 1e-12:
            break
        x = new
    return x ** -2


def size(dn, q, rho, mu, length, rough_mm, k, rise, extra, eff, hours):
    od, wall = SCH40[dn]
    d = (od - 2 * wall) / 1000
    v = q / (math.pi * d * d / 4)
    re_ = rho * v * d / mu
    f = friction(re_, rough_mm / 1000 / d)
    dyn = rho * v * v / 2
    pipe, fit = f * length / d * dyn, k * dyn
    total = pipe + fit + rho * G * rise + extra
    power = max(total, 0) * q / eff
    return {"dn": dn, "id_mm": d * 1000, "v": v, "re": re_, "f": f, "pipe_kpa": pipe / 1000, "fittings_kpa": fit / 1000, "loss_kpa": (pipe + fit) / 1000,
            "pump_kpa": total / 1000, "head_m": total / rho / G, "power_kw": power / 1000, "mwh_year": power * hours / 1e6}


def sig(x, n=3):
    """n significant digits without an exponent."""
    if x == 0:
        return "0"
    d = n - 1 - math.floor(math.log10(abs(x)))
    return f"{round(x, d):.{max(0, d)}f}"


def read(text, table, what):
    m = re.fullmatch(r"\s*([\d.]+(?:[eE][-+]?\d+)?)\s*(.+?)\s*", text.replace("³", "3").replace("^", ""))
    if not m or m[2].lower() not in table:
        raise argparse.ArgumentTypeError(f"cannot read the {what} '{text}'. Units: {', '.join(table)}")
    return float(m[1]) * table[m[2].lower()]


def read_fittings(text):
    k = 0.0
    for part in filter(None, (p.strip() for p in text.split(","))):
        name, _, n = part.partition("=")
        name = name.strip().lower()
        try:
            n = float(n) if n else 1.0
        except ValueError:
            raise argparse.ArgumentTypeError(f"cannot read the number in '{part}'")
        if name == "k":
            k += n
        elif name in FITTINGS:
            k += n * FITTINGS[name][0]
        else:
            raise argparse.ArgumentTypeError(f"I do not know the fitting '{name}'. Use one of {', '.join(FITTINGS)}, or K=3.5 for your own total")
    return k


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--flow", type=lambda t: read(t, FLOW, "flow"), help='for example "20 m3/h" or "5 L/s"')
    a.add_argument("--length", type=float, help="length of pipe in m")
    a.add_argument("--rise", type=float, default=0, help="how much higher the end is than the start, in m")
    a.add_argument("--fittings", type=read_fittings, default=0.0, help='for example "elbow=6,gate=2,check=1" or "K=7.4"')
    a.add_argument("--extra", type=lambda t: read(t, PRESSURE, "pressure"), default=0.0, help='pressure to add, for example a heat exchanger or a vessel: "50 kPa"')
    a.add_argument("--fluid", choices=("water", "air"), default="water")
    a.add_argument("--temp", type=float, default=20, help="temperature in C (default 20)")
    a.add_argument("--pressure", type=lambda t: read(t, PRESSURE, "pressure"), default=101325.0, help="absolute pressure, for air")
    a.add_argument("--rho", type=float, help="density in kg/m3, for any other fluid")
    a.add_argument("--mu", type=float, help="viscosity in Pa s, for any other fluid")
    a.add_argument("--roughness", type=float, default=0.045, help="roughness in mm (default 0.045, commercial steel)")
    a.add_argument("--max-velocity", type=float, help="fastest speed you accept in m/s (default 3 for a liquid, 20 for a gas)")
    a.add_argument("--max-loss", type=lambda t: read(t, PRESSURE, "pressure"), help='largest friction loss you accept, for example "100 kPa"')
    a.add_argument("--efficiency", type=float, default=0.65, help="pump efficiency, 0 to 1 (default 0.65)")
    a.add_argument("--hours", type=float, default=8000, help="running hours in a year (default 8000)")
    a.add_argument("--size", type=int, choices=sorted(SCH40), help="look at this DN size only")
    a.add_argument("--list-fittings", action="store_true")
    a.add_argument("--json", action="store_true")
    o = a.parse_args()
    if o.list_fittings:
        print("\n".join(f"{n:<14} K = {k:<5} {d}" for n, (k, d) in FITTINGS.items()))
        return
    if o.flow is None or o.length is None:
        a.error("--flow and --length are needed")
    if (o.rho is None) != (o.mu is None):
        a.error("give both --rho and --mu")
    if not 0 < o.efficiency <= 1:
        a.error("--efficiency must be between 0 and 1")
    if o.flow <= 0 or o.length < 0:
        a.error("the flow must be above 0 and the length cannot be negative")
    if o.rho:
        rho, mu, name = o.rho, o.mu, "Your fluid"
    elif o.fluid == "water":
        if not 0 <= o.temp <= 100:
            a.error("the water data covers 0 to 100 C. Give --rho and --mu for anything else")
        (rho, mu), name = water(o.temp), f"Water at {o.temp:g} °C"
    else:
        (rho, mu), name = air(o.temp, o.pressure), f"Air at {o.temp:g} °C and {o.pressure / 1000:g} kPa"
    gas = rho < 50
    vmax = o.max_velocity or (20.0 if gas else 3.0)
    rows = [size(dn, o.flow, rho, mu, o.length, o.roughness, o.fittings, o.rise, o.extra, o.efficiency, o.hours) for dn in ([o.size] if o.size else SCH40)]
    good = [r for r in rows if r["v"] <= vmax and (o.max_loss is None or r["loss_kpa"] * 1000 <= o.max_loss)]
    pick = good[0] if good else None
    notes = []
    if gas:
        p = o.pressure if not o.rho else None
        worst = pick or rows[-1]
        if p and worst["loss_kpa"] * 1000 > 0.1 * p:
            notes.append(f"The gas loses more than 10 % of its pressure in DN{worst['dn']}, so its density changes on the way. Split the pipe into parts or use a compressible-flow method.")
    if pick and 2300 <= pick["re"] <= 4000:
        notes.append("The Reynolds number is between 2300 and 4000. The flow can switch between laminar and turbulent, so the friction factor is uncertain.")
    if pick and pick["v"] < (0.5 if not gas else 5):
        notes.append("The flow is slow. Check that solids cannot settle.")
    if o.json:
        print(json.dumps({"rho": rho, "mu": mu, "flow_m3s": o.flow, "K": o.fittings, "sizes": rows, "pick": pick and pick["dn"], "notes": notes}, indent=1))
        return
    print(f"{name}: density {rho:.1f} kg/m³, viscosity {mu * 1000:.4g} mPa·s")
    print(f"Flow {o.flow * 3600:.4g} m³/h ({o.flow * 1000:.4g} L/s), {o.length:g} m of pipe, rise {o.rise:g} m, fittings K = {o.fittings:.3g}" + (f", extra {o.extra / 1000:g} kPa" if o.extra else ""))
    print()
    if not o.size:                                                             # leave out sizes that are far too small or far too big
        rows = [r for r in rows if r["dn"] >= pick["dn"] - 1e-9 or r["v"] <= 3 * vmax] if pick else rows[-3:]
        rows = [r for r in rows if not pick or r["dn"] <= pick["dn"] or r["v"] >= pick["v"] / 6]
    ref = pick or rows[-1]
    small = ref["power_kw"] < 1
    pu, eu, pf = ("W", "kWh", 1000) if small else ("kW", "MWh", 1)
    head = (["size", "inside mm", "speed m/s", "Reynolds", "friction f", "friction loss kPa", "machine adds kPa", "head m", f"shaft {pu}", f"{eu} a year"])
    table = [[f"DN{r['dn']}", f"{r['id_mm']:.1f}", f"{r['v']:.2f}", f"{r['re']:.0f}", f"{r['f']:.4f}", sig(r["loss_kpa"]), sig(r["pump_kpa"]), sig(r["head_m"]),
              sig(r["power_kw"] * pf), sig(r["mwh_year"] * pf)] for r in rows]
    wide = [max(len(x[c]) for x in [head] + table) for c in range(len(head))]
    for x in [head] + table:
        print("  ".join(v.ljust(w) if c == 0 else v.rjust(w) for c, (v, w) in enumerate(zip(x, wide))) + ("  <- pick" if pick and not o.size and x[0] == f"DN{pick['dn']}" else ""))
    print()
    if o.size:
        r = rows[0]
        print(f"DN{r['dn']} is " + ("inside the limits." if good else f"outside the limits: {r['v']:.2f} m/s against {vmax:g} m/s" + (f", {r['loss_kpa']:.3g} kPa against {o.max_loss / 1000:g} kPa" if o.max_loss else "") + "."))
    elif pick:
        print(f"Pick DN{pick['dn']}: the smallest size that stays below {vmax:g} m/s" + (f" and loses less than {o.max_loss / 1000:g} kPa" if o.max_loss else "") + ".")
        bigger = next((r for r in rows if r["dn"] > pick["dn"]), None)
        if bigger:
            print(f"DN{bigger['dn']} costs more to buy and saves {sig((pick['mwh_year'] - bigger['mwh_year']) * pf)} {eu} a year.")
    else:
        print("No size up to DN300 meets the limits. Split the flow over two pipes or relax a limit.")
    for n in notes:
        print("Note: " + n)


if __name__ == "__main__":
    main()
