#!/usr/bin/env python3
"""Fit a simple process model to a step test and turn it into controller settings.

From a recording (CSV with time, valve or heater output, measured value):
  tune.py --data step.csv --svg tuning.svg
From a model you already have:
  tune.py --K 2 --tau 50 --theta 10
A tank level, which keeps rising instead of settling:
  tune.py --data level.csv --integrating      or      tune.py --K 0.02 --theta 8 --integrating

The model is first order plus dead time: gain K, time constant tau, dead time theta. With --integrating the
measured value moves at a rate of K per second and per unit of output.
Settings are for the standard form  u = Kc * (e + integral(e)/Ti - Td * d(measured)/dt).
Every rule is simulated: the target steps by 1, and halfway a disturbance of 1 hits the process input.
"""
import argparse
import csv
import json
import math
import sys


class Stop(ValueError):
    pass


# ---------------------------------------------------------------- the step test

def read_csv(path):
    rows = []
    with open(path, encoding="utf-8-sig") as f:
        for row in csv.reader(line for line in f if line.strip() and not line.lstrip().startswith("#")):
            try:
                rows.append(tuple(float(v) for v in row[:3]))
            except ValueError:
                if rows:
                    raise Stop(f"cannot read the line {','.join(row)}")            # one header line is fine
    if len(rows) < 8 or any(len(r) < 3 for r in rows):
        raise Stop("the file needs at least 8 rows with time, output and measured value")
    if any(b[0] <= a[0] for a, b in zip(rows, rows[1:])):
        raise Stop("the times must increase from row to row")
    if max(r[1] for r in rows) == min(r[1] for r in rows):
        raise Stop("the output never changes, so there is nothing to learn from this test")
    return [list(c) for c in zip(*rows)]


def response(t, u, tau, theta, integrating):
    """What the model with K = 1 does with the recorded output, which holds its value between two rows."""
    u0, y, out, j = u[0], 0.0, [0.0], 0
    changes = [(t[i] + theta, u[i] - u0) for i in range(1, len(t)) if u[i] != u[i - 1]]
    level = 0.0
    for a, b in zip(t, t[1:]):
        now = a
        while now < b:
            end = min(b, changes[j][0]) if j < len(changes) else b
            if end > now:
                y = y + level * (end - now) if integrating else level + (y - level) * math.exp(-(end - now) / tau)
                now = end
            if j < len(changes) and changes[j][0] <= now:
                level, j = changes[j][1], j + 1
        out.append(y)
    return out


def linear(x, y):
    """Best y = a + b x. Returns a, b and the sum of squared errors."""
    n, mx, my = len(x), sum(x) / len(x), sum(y) / len(y)
    sxx = sum((v - mx) ** 2 for v in x)
    b = sum((v - mx) * (w - my) for v, w in zip(x, y)) / sxx if sxx > 0 else 0.0
    a = my - b * mx
    return a, b, sum((w - a - b * v) ** 2 for v, w in zip(x, y))


def fit(t, u, y, integrating=False):
    span = t[-1] - t[0]
    first = next(t[i] for i in range(1, len(t)) if u[i] != u[i - 1])
    room = t[-1] - first
    cost = lambda p: linear(response(t, u, max(p[0], 1e-9), max(p[1], 0.0), integrating), y)[2] + (1e30 if p[1] < 0 or p[1] > room or p[0] <= 0 else 0)
    grid = [(tau, th) for tau in ([1.0] if integrating else [room * f for f in (0.03, 0.06, 0.12, 0.25, 0.5, 1.0, 2.0)]) for th in (room * f for f in (0, 0.02, 0.05, 0.1, 0.2, 0.35, 0.5))]
    best = min(grid, key=cost)
    step = [0.0 if integrating else best[0] * 0.4, room * 0.05]
    c = cost(best)
    while max(step[0] / max(best[0], 1e-12), step[1] / span) > 1e-7:                 # pattern search: try both ways on both values, then halve the step
        moved = False
        for k in (0, 1):
            for sign in (1, -1):
                q = list(best)
                q[k] += sign * step[k]
                if q[0] > 0 and q[1] >= 0 and step[k] > 0:
                    cq = cost(q)
                    if cq < c:
                        best, c, moved = tuple(q), cq, True
                        break
        if not moved:
            step = [s / 2 for s in step]
    tau, theta = best
    x = response(t, u, tau, theta, integrating)
    y0, K, sse = linear(x, y)
    my = sum(y) / len(y)
    sst = sum((v - my) ** 2 for v in y)
    if abs(K) < 1e-12 or sst == 0:
        raise Stop("the measured value does not react to the output")
    r2 = 1 - sse / sst
    notes = []
    if r2 < 0.9:
        notes.append(f"The model explains only {100 * r2:.0f} % of the movement. Look at the drawing before you trust these settings.")
    if not integrating and room < theta + 3 * tau:
        notes.append("The test stopped before the process settled, so K and tau are guesses. Record for at least three time constants, or use --integrating.")
    if theta < 1.5 * max(b - a for a, b in zip(t, t[1:])):
        notes.append("The dead time is about one sample long or shorter. Record faster to measure it, because the settings depend on it.")
    return {"K": K, "tau": None if integrating else tau, "theta": theta, "y0": y0, "r2": r2, "fitted": [y0 + K * v for v in x], "notes": notes}


# ---------------------------------------------------------------- the rules

def rules(K, tau, theta, integrating, tc=None):
    """name -> (Kc, Ti, Td). Published rules for a first order process with dead time."""
    if theta <= 0:
        raise Stop("the rules need a dead time above 0. If you cannot see one, use the time between two controller updates")
    tc = theta if tc is None else tc
    out = {}
    if integrating:
        out["SIMC PI"] = (1 / (K * (tc + theta)), 4 * (tc + theta), 0.0)
        out["Ziegler-Nichols PI"] = (0.9 / (K * theta), 3.33 * theta, 0.0)
        out["Ziegler-Nichols PID"] = (1.2 / (K * theta), 2 * theta, 0.5 * theta)
        return out
    r = theta / tau
    out["SIMC PI"] = (tau / (K * (tc + theta)), min(tau, 4 * (tc + theta)), 0.0)
    out["IMC PID"] = ((tau + theta / 2) / (K * (tc + theta / 2)), tau + theta / 2, tau * theta / (2 * tau + theta))
    out["Cohen-Coon PI"] = ((0.9 + r / 12) / (K * r), theta * (30 + 3 * r) / (9 + 20 * r), 0.0)
    out["Cohen-Coon PID"] = ((4 / 3 + r / 4) / (K * r), theta * (32 + 6 * r) / (13 + 8 * r), 4 * theta / (11 + 2 * r))
    out["Ziegler-Nichols PI"] = (0.9 / (K * r), 3.33 * theta, 0.0)
    out["Ziegler-Nichols PID"] = (1.2 / (K * r), 2 * theta, 0.5 * theta)
    return out


def simulate(K, tau, theta, integrating, kc, ti, td, end=None, n=6000):
    """Closed loop. Returns times, measured value and controller output, and numbers that describe the run."""
    slow = theta if integrating else max(theta, tau)
    end = end or 2 * max(12 * theta, 6 * slow, 5 * ti)
    dt = min(end / n, theta / 20, (td / 10) / 4 if td else 1e9)
    n = min(int(end / dt), 400000)
    lag = max(1, round(theta / dt))
    dt = theta / lag                                                                  # the dead time is a whole number of steps
    pipe, y, i, d, out_t, out_y, out_u = [0.0] * lag, 0.0, 0.0, 0.0, [], [], []
    decay = None if integrating else math.exp(-dt / tau)
    df = math.exp(-dt / (td / 10)) if td else 0.0                                     # derivative of the measured value, filtered with Td/10
    yf, half = 0.0, n // 2
    for k in range(n):
        e = 1.0 - y
        if td:
            new = yf + (1 - df) * (y - yf)
            d, yf = (new - yf) / dt, new
        u = kc * (e + i / ti - td * d)
        i += e * dt
        out_t.append(k * dt)
        out_y.append(y)
        out_u.append(u)
        slot = k % lag
        delayed, pipe[slot] = pipe[slot], u + (1.0 if k >= half else 0.0)
        y = y + K * delayed * dt if integrating else K * delayed + (y - K * delayed) * decay
        if abs(y) > 1e6:
            break
    stable = len(out_y) == n and abs(out_y[-1] - 1) < 0.2
    first = out_y[:half]
    late = next((k for k in range(len(first) - 1, -1, -1) if abs(first[k] - 1) > 0.02), -1)
    after = out_y[half:]
    return out_t, out_y, out_u, {"stable": stable, "overshoot": max(0.0, max(first) - 1) * 100, "settle": (late + 1) * dt if stable and late + 1 < len(first) else None,
                                 "dip": max(abs(v - 1) for v in after) if after else None, "iae": sum(abs(1 - v) for v in out_y) * dt}


def margins(K, tau, theta, integrating, kc, ti, td):
    """Gain margin and phase margin in degrees, from the frequency response of controller times process."""
    def loop(w):
        s = 1j * w
        c = kc * (1 + 1 / (ti * s) + (td * s / (1 + td * s / 10) if td else 0))
        return c * K / (s if integrating else tau * s + 1)
    def phase(w):                                                                     # without the dead time it stays between -270 and 90 degrees
        z = loop(w) / (abs(kc * K) / (kc * K))
        p = math.atan2(z.imag, z.real)
        return (p - 2 * math.pi if p > math.pi / 2 + 1e-9 else p) - w * theta
    ws = [10 ** (-4 + 7 * k / 4000) / theta for k in range(4001)]
    def root(f):
        for a, b in zip(ws, ws[1:]):
            if f(a) > 0 >= f(b):
                for _ in range(60):
                    m = math.sqrt(a * b)
                    a, b = (m, b) if f(m) > 0 else (a, m)
                return a
        return None
    w180, wc = root(lambda w: phase(w) + math.pi), root(lambda w: abs(loop(w)) - 1)
    return (1 / abs(loop(w180)) if w180 else None), (math.degrees(phase(wc)) + 180 if wc else None)


# ---------------------------------------------------------------- output

def sig(x, n=3):
    if x is None:
        return "-"
    if x == 0:
        return "0"
    d = n - 1 - math.floor(math.log10(abs(x)))
    return f"{round(x, d):.{max(0, d)}f}"


def ticks(a, b, most=6):
    if b - a <= 0:
        return [a]
    step = next(s * 10 ** e for e in range(-9, 12) for s in (1, 2, 5) if (b - a) / (s * 10 ** e) <= most)
    v, out = math.ceil(a / step - 1e-9) * step, []
    while v <= b + 1e-9 * step:
        out.append(0.0 if abs(v) < 1e-12 * step else float(f"{v:.10g}"))
        v += step
    return out


def panel(o, box, xs, series, title, xlabel):
    """One chart. series: (points y, colour, width, label, dash)."""
    L, T, w, h = box
    lo, hi = min(min(s[0]) for s in series), max(max(s[0]) for s in series)
    pad = 0.08 * (hi - lo or 1)
    lo, hi, x0, x1 = lo - pad, hi + pad, xs[0], xs[-1]
    X, Y = (lambda x: L + (x - x0) / (x1 - x0) * w), (lambda y: T + (hi - y) / (hi - lo) * h)
    o.append(f'<text x="{L}" y="{T - 12}" font-weight="700">{title}</text>')
    for v in ticks(lo, hi, 5):
        o.append(f'<path d="M{L} {Y(v):.1f}H{L + w}" stroke="#e6dbe6"/><text x="{L - 8}" y="{Y(v) + 5:.1f}" text-anchor="end">{v:g}</text>')
    for v in ticks(x0, x1, 6):
        o.append(f'<text x="{X(v):.1f}" y="{T + h + 20}" text-anchor="middle">{v:g}</text>')
    o.append(f'<text x="{L + w}" y="{T + h + 40}" text-anchor="end">{xlabel}</text>')
    x, row = L, 40
    for ys, colour, width, label, dash in series:
        jump = max(1, len(ys) // 500)
        pts = list(zip(xs, ys))[::jump]
        o.append('<path d="M' + "L".join(f"{X(a):.1f} {Y(b):.1f}" for a, b in pts) + f'" fill="none" stroke="{colour}" stroke-width="{width}" stroke-linejoin="round"' + (f' stroke-dasharray="{dash}"' if dash else "") + "/>")
        if label:
            wide = 28 + 8.2 * len(label) + 18
            if x > L and x + wide > L + w - 40:                                        # a narrow drawing gets a second line of labels
                x, row = L, row + 20
            o.append(f'<path d="M{x} {T + h + row - 5}h22" stroke="{colour}" stroke-width="{width}"' + (f' stroke-dasharray="{dash}"' if dash else "") + f'/><text x="{x + 28}" y="{T + h + row}">{label}</text>')
            x += wide


def svg(test, model, runs, W=660):
    ink, perm, cop, dic = "#24112b", "#8e1460", "#0c86d0", "#f26a1b"
    w, h = W - 84, round(min(232, 0.6 * W))
    tall = h + (98 if W > 480 else 118)
    H = tall * (2 if test else 1)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" font-family="Commissioner,Segoe UI,Arial,sans-serif" font-size="14" fill="{ink}" role="img" aria-label="{"Step test with the fitted model, and " if test else ""}simulated closed loop"><rect width="{W}" height="{H}" fill="#fff"/>']
    if test:
        t, _, y = test
        panel(o, (62, 36, w, h), t, [(y, cop, 1.6, "measured", ""), (model["fitted"], dic, 3, "model", "")], "Step test", "time")
    xs = runs[0][1][0]
    panel(o, (62, H - tall + 36, w, h), xs, [([1.0] * len(xs), ink, 1.2, "target", "5 4")] + [(r[1][1], c, 3 if k == 0 else 2, r[0], "") for k, (r, c) in enumerate(zip(runs, (perm, cop)))],
          "Target step, then a disturbance halfway", "time")
    return "\n".join(o + ["</svg>"])


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--data", metavar="FILE", help="CSV with time, output and measured value")
    a.add_argument("--K", type=float, help="process gain, measured units per unit of output (with --integrating also per second)")
    a.add_argument("--tau", type=float, help="time constant")
    a.add_argument("--theta", type=float, help="dead time")
    a.add_argument("--integrating", action="store_true", help="the measured value keeps moving after a step, like a tank level")
    a.add_argument("--tc", type=float, help="how fast the loop should react, as a time constant. Larger is calmer (default: the dead time)")
    a.add_argument("--svg", metavar="FILE", help="draw the fit and the simulated loop")
    a.add_argument("--width", type=int, default=660, help="width of the drawing (default 660, use 380 for a phone)")
    a.add_argument("--json", action="store_true")
    o = a.parse_args()
    test, model, notes = None, None, []
    try:
        if o.data:
            test = read_csv(o.data)
            model = fit(*test, o.integrating)
            K, tau, theta, notes = model["K"], model["tau"], o.theta or model["theta"], model["notes"]
        else:
            if o.K is None or o.theta is None or (o.tau is None and not o.integrating):
                a.error("give --data, or --K --tau --theta, or --K --theta --integrating")
            K, tau, theta = o.K, o.tau, o.theta
        if K == 0 or (tau is not None and tau <= 0) or (o.tc is not None and o.tc < 0):
            raise Stop("K cannot be 0 and the times must be above 0")
        table, runs = [], []
        for name, (kc, ti, td) in rules(K, tau, theta, o.integrating, o.tc).items():
            run = simulate(K, tau, theta, o.integrating, kc, ti, td)
            gm, pm = margins(K, tau, theta, o.integrating, kc, ti, td)
            table.append({"rule": name, "Kc": kc, "Ti": ti, "Td": td, "gain_margin": gm, "phase_margin": pm, **run[3]})
    except Stop as e:
        sys.exit(f"Cannot do this: {e}.")
    except OSError as e:
        sys.exit(f"Cannot open {o.data}: {e.strerror}")
    if o.svg:
        end = 2 * max(12 * theta, 6 * (theta if o.integrating else max(theta, tau)), 5 * table[0]["Ti"])
        pair = [table[0], next(r for r in table if r["rule"] == "Ziegler-Nichols PI")]
        runs = [(r["rule"], simulate(K, tau, theta, o.integrating, r["Kc"], r["Ti"], r["Td"], end)) for r in pair]
        with open(o.svg, "w", encoding="utf-8") as f:
            f.write(svg(test, model, runs, max(o.width, 300)))
    if o.json:
        print(json.dumps({"model": {"K": K, "tau": tau, "theta": theta, "r2": model and model["r2"], "integrating": o.integrating}, "settings": table, "notes": notes}, indent=1))
        return
    print("Model: " + f"K = {sig(K, 4)}, " + ("integrating, " if o.integrating else f"tau = {sig(tau, 4)}, ") + f"theta = {sig(theta, 4)}" + (f"   (explains {100 * model['r2']:.1f} % of the movement)" if model else ""))
    print()
    head = ["rule", "Kc", "Ti", "Td", "overshoot %", "settles in", "disturbance", "gain margin", "phase margin"]
    rows = [[r["rule"], sig(r["Kc"]), sig(r["Ti"]), sig(r["Td"])] + ([f"{r['overshoot']:.0f}", sig(r["settle"]), sig(r["dip"])] if r["stable"] else ["unstable", "-", "-"]) + [sig(r["gain_margin"]), sig(r["phase_margin"], 2)] for r in table]
    wide = [max(len(x[c]) for x in [head] + rows) for c in range(len(head))]
    for x in [head] + rows:
        print("  ".join(v.ljust(w) if c == 0 else v.rjust(w) for c, (v, w) in enumerate(zip(x, wide))))
    print()
    print("Start with SIMC PI and try it with a small step. The other rules react harder and forgive less.")
    print("A gain margin of 3 means that the process may react three times as strongly before the loop swings without end.")
    print("Settles in: time until the value stays within 2 % of the target. Disturbance: the largest error after a disturbance of 1 at the process input.")
    for n in notes:
        print("Note: " + n)
    if o.svg:
        print(f"Drawing saved in {o.svg}")


if __name__ == "__main__":
    main()
