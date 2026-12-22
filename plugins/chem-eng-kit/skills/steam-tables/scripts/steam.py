#!/usr/bin/env python3
"""Properties of water and steam, from the IAPWS-IF97 equations.

Give two things and it finds the rest:

  steam.py --p 10bar --t 250C       pressure and temperature
  steam.py --p 100kPa --x 0.9       wet steam
  steam.py --p 10kPa --s 6.5        pressure and entropy, for example after a turbine
  steam.py --p 1MPa --h 2800        pressure and enthalpy, for example after a throttle
  steam.py --t 150C                 one value alone gives both saturated states

Pressure units: Pa kPa MPa bar mbar atm psi mmHg. Add g for a gauge reading: 5barg, 60psig.
Temperature units: C K F. Enthalpy is in kJ/kg and entropy in kJ/(kg K).

It covers 0 to 800 C and up to 100 MPa. It does not cover the small area around the critical
point (region 3 of the standard) and says so when you ask for it.
Source: IAPWS R7-97(2012), Industrial Formulation 1997, regions 1, 2 and 4.
"""
import argparse
import json
import math
import re
import sys

R = 0.461526          # kJ/(kg K)
T3 = 623.15           # K, top of region 1
P3 = 16.529164252605  # MPa, saturation pressure at 623.15 K
PC, TC = 22.064, 647.096
ATM = 0.101325        # MPa

R1 = (  # I, J, n
    (0, -2, 0.14632971213167), (0, -1, -0.84548187169114), (0, 0, -3.756360367204), (0, 1, 3.3855169168385),
    (0, 2, -0.95791963387872), (0, 3, 0.15772038513228), (0, 4, -0.016616417199501), (0, 5, 0.00081214629983568),
    (1, -9, 0.00028319080123804), (1, -7, -0.00060706301565874), (1, -1, -0.018990068218419),
    (1, 0, -0.032529748770505), (1, 1, -0.021841717175414), (1, 3, -5.283835796993e-05),
    (2, -3, -0.00047184321073267), (2, 0, -0.00030001780793026), (2, 1, 4.7661393906987e-05),
    (2, 3, -4.4141845330846e-06), (2, 17, -7.2694996297594e-16), (3, -4, -3.1679644845054e-05),
    (3, 0, -2.8270797985312e-06), (3, 6, -8.5205128120103e-10), (4, -5, -2.2425281908e-06),
    (4, -2, -6.5171222895601e-07), (4, 10, -1.4341729937924e-13), (5, -8, -4.0516996860117e-07),
    (8, -11, -1.2734301741641e-09), (8, -6, -1.7424871230634e-10), (21, -29, -6.8762131295531e-19),
    (23, -31, 1.4478307828521e-20), (29, -38, 2.6335781662795e-23), (30, -39, -1.1947622640071e-23),
    (31, -40, 1.8228094581404e-24), (32, -41, -9.3537087292458e-26),
)
R2_IDEAL = (  # J, n
    (0, -9.6927686500217), (1, 10.086655968018), (-5, -0.005608791128302), (-4, 0.071452738081455),
    (-3, -0.40710498223928), (-2, 1.4240819171444), (-1, -4.383951131945), (2, -0.28408632460772),
    (3, 0.021268463753307),
)
R2 = (  # I, J, n
    (1, 0, -0.0017731742473213), (1, 1, -0.017834862292358), (1, 2, -0.045996013696365), (1, 3, -0.057581259083432),
    (1, 6, -0.05032527872793), (2, 1, -3.3032641670203e-05), (2, 2, -0.00018948987516315),
    (2, 4, -0.0039392777243355), (2, 7, -0.043797295650573), (2, 36, -2.6674547914087e-05),
    (3, 0, 2.0481737692309e-08), (3, 1, 4.3870667284435e-07), (3, 3, -3.227767723857e-05),
    (3, 6, -0.0015033924542148), (3, 35, -0.040668253562649), (4, 1, -7.8847309559367e-10),
    (4, 2, 1.2790717852285e-08), (4, 3, 4.8225372718507e-07), (5, 7, 2.2922076337661e-06),
    (6, 3, -1.6714766451061e-11), (6, 16, -0.0021171472321355), (6, 35, -23.895741934104),
    (7, 0, -5.905956432427e-18), (7, 11, -1.2621808899101e-06), (7, 25, -0.038946842435739),
    (8, 8, 1.1256211360459e-11), (8, 36, -8.2311340897998), (9, 13, 1.9809712802088e-08),
    (10, 4, 1.0406965210174e-19), (10, 10, -1.0234747095929e-13), (10, 14, -1.0018179379511e-09),
    (16, 29, -8.0882908646985e-11), (16, 50, 0.10693031879409), (18, 57, -0.33662250574171),
    (20, 20, 8.9185845355421e-25), (20, 35, 3.0629316876232e-13), (20, 48, -4.2002467698208e-06),
    (21, 21, -5.9056029685639e-26), (22, 53, 3.7826947613457e-06), (23, 39, -1.2768608934681e-15),
    (24, 26, 7.3087610595061e-29), (24, 40, 5.5414715350778e-17), (24, 58, -9.436970724121e-07),
)
R4 = (0.11670521452767e4, -0.72421316703206e6, -0.17073846940092e2, 0.12020824702470e5, -0.32325550322333e7,
      0.14915108613530e2, -0.48232657361591e4, 0.40511340542057e6, -0.23855557567849, 0.65017534844798e3)


class OutOfRange(ValueError):
    pass


def region1(p, T):
    """Liquid water. p in MPa, T in K."""
    a, b, tau = 7.1 - p / 16.53, 1386 / T - 1.222, 1386 / T
    g = gp = gt = gtt = 0.0
    for i, j, n in R1:
        ai, bj = a ** i, b ** j
        g += n * ai * bj
        gp -= n * i * a ** (i - 1) * bj if i else 0
        gt += n * ai * j * b ** (j - 1)
        gtt += n * ai * j * (j - 1) * b ** (j - 2)
    return _state(p, T, p / 16.53 * gp, g, tau, gt, gtt)


def region2(p, T):
    """Steam. p in MPa, T in K."""
    tau, b = 540 / T, 540 / T - 0.5
    g, gp, gt, gtt = math.log(p), 1 / p, 0.0, 0.0
    for j, n in R2_IDEAL:
        g += n * tau ** j
        gt += n * j * tau ** (j - 1)
        gtt += n * j * (j - 1) * tau ** (j - 2)
    for i, j, n in R2:
        pi, bj = p ** i, b ** j
        g += n * pi * bj
        gp += n * i * p ** (i - 1) * bj
        gt += n * pi * j * b ** (j - 1) if j else 0
        gtt += n * pi * j * (j - 1) * b ** (j - 2) if j > 1 else 0
    return _state(p, T, p * gp, g, tau, gt, gtt)


def _state(p, T, pgp, g, tau, gt, gtt):
    return {"p": p, "T": T, "v": R * T * pgp / p / 1000, "h": R * T * tau * gt, "u": R * T * (tau * gt - pgp),
            "s": R * (tau * gt - g), "cp": -R * tau * tau * gtt}


def p_sat(T):
    if not 273.15 <= T <= TC:
        raise OutOfRange("Water only boils between 0 and 373.946 °C, the critical temperature.")
    n = R4
    t = T + n[8] / (T - n[9])
    a, b, c = t * t + n[0] * t + n[1], n[2] * t * t + n[3] * t + n[4], n[5] * t * t + n[6] * t + n[7]
    return (2 * c / (-b + math.sqrt(b * b - 4 * a * c))) ** 4


def t_sat(p):
    if not 611.213e-6 <= p <= PC:
        raise OutOfRange("There is a boiling point only between 0.6112 kPa and 22.064 MPa, the critical pressure.")
    n, b = R4, p ** 0.25
    e, f, g = b * b + n[2] * b + n[5], n[0] * b * b + n[3] * b + n[6], n[1] * b * b + n[4] * b + n[7]
    d = 2 * g / (-f - math.sqrt(f * f - 4 * e * g))
    return (n[9] + d - math.sqrt((n[9] + d) ** 2 - 4 * (n[8] + n[9] * d))) / 2


def p_23(T):
    """Edge between steam and the dense area near the critical point."""
    return 348.05185628969 - 1.1671859879975 * T + 1.0192970039326e-3 * T * T


def t_23(p):
    return 572.54459862746 + math.sqrt((p - 13.918839778870) / 1.0192970039326e-3)


BOILING = "This is the boiling point, so water and steam can both be there. Give --p and --x to choose one state."
NEAR_CRITICAL = "This state is close to the critical point (region 3 of IAPWS-IF97), which this script does not cover."


def at_pt(p, T):
    if not 273.15 <= T <= 1073.15:
        raise OutOfRange("The temperature must be between 0 and 800 °C.")
    if not 0 < p <= 100:
        raise OutOfRange("The pressure must be above 0 and no more than 100 MPa.")
    if T <= T3:
        ps = p_sat(T)
        s = region1(p, T) if p > ps else region2(p, T)
        s["phase"] = "compressed liquid" if p > ps else "superheated steam"
    else:
        if p > p_23(T) and T < 863.15:
            raise OutOfRange(NEAR_CRITICAL)
        s = region2(p, T)
        s["phase"] = "superheated steam" if p < PC else "supercritical fluid"
    return s


def edges(p):
    """Saturated liquid and saturated steam at pressure p."""
    T = t_sat(p)
    if T > T3 + 1e-6:
        raise OutOfRange(NEAR_CRITICAL)
    return region1(p, T), region2(p, T)


def at_px(p, x):
    if not 0 <= x <= 1:
        raise OutOfRange("The quality x must be between 0 (all liquid) and 1 (all steam).")
    f, g = edges(p)
    s = {k: f[k] + x * (g[k] - f[k]) for k in "vhus"}
    s.update(p=p, T=f["T"], x=x, cp=None, phase="saturated liquid" if x == 0 else "saturated steam" if x == 1 else "wet steam")
    return s


def at_p_and(p, key, value):
    """Find the state from pressure and enthalpy ("h") or entropy ("s")."""
    if not 0 < p <= 100:
        raise OutOfRange("The pressure must be above 0 and no more than 100 MPa.")
    if p <= P3 and p >= 611.213e-6:
        f, g = edges(p)
        if f[key] <= value <= g[key]:
            return at_px(p, (value - f[key]) / (g[key] - f[key]))
        side, lo, hi = (region1, 273.15, f["T"]) if value < f[key] else (region2, f["T"], 1073.15)
    elif p < 611.213e-6:
        side, lo, hi = region2, 273.15, 1073.15
    elif value <= region1(p, T3)[key]:
        side, lo, hi = region1, 273.15, T3
    else:
        side, lo, hi = region2, min(t_23(p), 863.15), 1073.15
        if value < side(p, lo)[key]:
            raise OutOfRange(NEAR_CRITICAL)
    a, b = side(p, lo)[key], side(p, hi)[key]
    if not a - 1e-9 <= value <= b + 1e-9:
        unit = "kJ/kg" if key == "h" else "kJ/(kg K)"
        raise OutOfRange(f"No state between 0 and 800 °C at this pressure has {key} = {value:g} {unit}. The range is {a:.4g} to {b:.4g}.")
    for _ in range(80):
        T = (lo + hi) / 2
        if side(p, T)[key] < value:
            lo = T
        else:
            hi = T
    s = side(p, (lo + hi) / 2)
    s["phase"] = "compressed liquid" if side is region1 else "superheated steam" if p < PC else "supercritical fluid"
    return s


PRESSURE = {"pa": 1e-6, "kpa": 1e-3, "mpa": 1.0, "bar": 0.1, "mbar": 1e-4, "atm": ATM, "psi": 6.894757293e-3, "mmhg": 133.322387e-6}


def read_pressure(text):
    m = re.fullmatch(r"\s*([\d.]+(?:[eE][-+]?\d+)?)\s*([A-Za-z]+)\s*(\(?g\)?)?\s*", text)
    unit = m and m[2].lower()
    gauge = bool(m and m[3])
    if m and unit not in PRESSURE and unit.endswith("g") and unit[:-1] in PRESSURE:
        unit, gauge = unit[:-1], True
    if not m or unit not in PRESSURE:
        raise argparse.ArgumentTypeError(f"cannot read the pressure '{text}'. Write it like 10bar, 500kPa or 60psig")
    return float(m[1]) * PRESSURE[unit] + (ATM if gauge else 0)


def read_temperature(text):
    m = re.fullmatch(r"\s*(-?[\d.]+)\s*°?\s*([CcKkFf])\s*", text)
    if not m:
        raise argparse.ArgumentTypeError(f"cannot read the temperature '{text}'. Write it like 250C, 523K or 482F")
    v, u = float(m[1]), m[2].upper()
    return v if u == "K" else v + 273.15 if u == "C" else (v - 32) / 1.8 + 273.15


def solve(p=None, T=None, x=None, h=None, s=None):
    given = [k for k, v in (("p", p), ("T", T), ("x", x), ("h", h), ("s", s)) if v is not None]
    if given == ["p"]:
        return [at_px(p, 0), at_px(p, 1)]
    if given == ["T"]:
        return [at_px(p_sat(T), 0), at_px(p_sat(T), 1)]
    if given == ["p", "T"]:
        if 611.213e-6 <= p <= P3 and abs(T - t_sat(p)) < 0.1:      # 100 °C and 1 atm, for example
            return [dict(at_px(p, q), note=BOILING) for q in (0, 1)]
        return [at_pt(p, T)]
    if given == ["p", "x"]:
        return [at_px(p, x)]
    if given == ["T", "x"]:
        return [at_px(p_sat(T), x)]
    if given == ["p", "h"]:
        return [at_p_and(p, "h", h)]
    if given == ["p", "s"]:
        return [at_p_and(p, "s", s)]
    raise OutOfRange("Give --p or --t alone, or --p with one of --t --x --h --s, or --t with --x.")


def num(v, digits=5):
    """Fixed notation with a set number of significant digits."""
    if v == 0:
        return "0"
    d = digits - 1 - math.floor(math.log10(abs(v)))
    return f"{v:.{max(0, d)}f}"


def report(s):
    p, T = s["p"], s["T"]
    out = [s["phase"][0].upper() + s["phase"][1:]]
    if "x" in s:
        out.append(f"  x   {num(s['x'], 4):>9}")
    out.append(f"  p   {num(p):>9} MPa          {num(p * 10)} bar")
    out.append(f"  T   {T - 273.15:>9.2f} °C           {T:.2f} K")
    out.append(f"  v   {num(s['v']):>9} m³/kg        density {num(1 / s['v'])} kg/m³")
    out.append(f"  u   {s['u']:>9.1f} kJ/kg")
    out.append(f"  h   {s['h']:>9.1f} kJ/kg")
    out.append(f"  s   {s['s']:>9.4f} kJ/(kg K)")
    if s.get("cp"):
        out.append(f"  cp  {s['cp']:>9.4f} kJ/(kg K)")
    if "x" not in s and 611.213e-6 <= p <= PC:
        d = T - t_sat(p)
        out.append(f"  boils at {t_sat(p) - 273.15:.2f} °C at this pressure, so it is {abs(d):.1f} K {'above' if d > 0 else 'below'} boiling")
    return "\n".join(out)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--p", type=read_pressure, metavar="PRESSURE", help="for example 10bar, 500kPa, 60psig")
    a.add_argument("--t", type=read_temperature, metavar="TEMPERATURE", help="for example 250C or 523K")
    a.add_argument("--x", type=float, help="quality, the mass fraction that is steam, 0 to 1")
    a.add_argument("--h", type=float, help="enthalpy in kJ/kg")
    a.add_argument("--s", type=float, help="entropy in kJ/(kg K)")
    a.add_argument("--json", action="store_true", help="print JSON: p in MPa, T in K, v in m3/kg, u and h in kJ/kg, s and cp in kJ/(kg K)")
    o = a.parse_args()
    try:
        states = solve(o.p, o.t, o.x, o.h, o.s)
    except OutOfRange as e:
        sys.exit(f"Cannot do this: {e}")
    if o.json:
        print(json.dumps(states, indent=1))
    else:
        print("\n\n".join(([states[0]["note"]] if "note" in states[0] else []) + [report(s) for s in states]))


if __name__ == "__main__":
    main()
