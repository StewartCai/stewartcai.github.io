#!/usr/bin/env python3
"""Check the arithmetic and the units of a calculation.

  units.py "998 kg/m^3 * 9.81 m/s^2 * 12 m" --to kPa
  units.py "rho*V*D/mu" --let rho="998 kg/m^3" --let V="1.5 m/s" --let D="50 mm" --let mu="1.002 mPa*s"
  units.py --check "117.5 kPa = 998 kg/m^3 * 9.81 m/s^2 * 12 m"

A number and the unit after it belong together, so 10 kJ / 2 kg means (10 kJ)/(2 kg).
Write * between a number and a symbol: 2*pi*r.
25 degC is a temperature and becomes 298.15 K. For a temperature difference write 25 K.
Functions: sqrt cbrt exp ln log10 abs sin cos tan. Constants: pi, g0 (9.80665 m/s^2), Ru (8.314462618 J/(mol K)).

--check exits with 1 when the units do not match or the two sides differ by more than --tol percent.
"""
import argparse
import math
import re
import sys
from fractions import Fraction

BASE = ("kg", "m", "s", "K", "mol", "A")
NONE = (Fraction(0),) * 6


def dim(**k):
    return tuple(Fraction(k.get(b, 0)) for b in BASE)


_F = dim(kg=1, m=1, s=-2)
_P = dim(kg=1, m=-1, s=-2)
_E = dim(kg=1, m=2, s=-2)
_W = dim(kg=1, m=2, s=-3)
PREFIXED = {  # units that take SI prefixes
    "m": (1, dim(m=1)), "g": (1e-3, dim(kg=1)), "s": (1, dim(s=1)), "K": (1, dim(K=1)), "mol": (1, dim(mol=1)), "A": (1, dim(A=1)),
    "N": (1, _F), "Pa": (1, _P), "J": (1, _E), "W": (1, _W), "L": (1e-3, dim(m=3)), "l": (1e-3, dim(m=3)), "Hz": (1, dim(s=-1)),
    "bar": (1e5, _P), "V": (1, dim(kg=1, m=2, s=-3, A=-1)), "Wh": (3600, _E), "cal": (4.184, _E), "t": (1000, dim(kg=1)),
}
PLAIN = {
    "min": (60, dim(s=1)), "h": (3600, dim(s=1)), "hr": (3600, dim(s=1)), "day": (86400, dim(s=1)), "d": (86400, dim(s=1)),
    "tonne": (1000, dim(kg=1)), "lb": (0.45359237, dim(kg=1)), "lbf": (4.4482216152605, _F), "oz": (0.028349523125, dim(kg=1)),
    "in": (0.0254, dim(m=1)), "ft": (0.3048, dim(m=1)), "yd": (0.9144, dim(m=1)), "mi": (1609.344, dim(m=1)),
    "gal": (3.785411784e-3, dim(m=3)), "atm": (101325, _P), "psi": (6894.757293168, _P), "mmHg": (133.322387415, _P), "torr": (101325 / 760, _P),
    "P": (0.1, dim(kg=1, m=-1, s=-1)), "cP": (1e-3, dim(kg=1, m=-1, s=-1)), "St": (1e-4, dim(m=2, s=-1)), "cSt": (1e-6, dim(m=2, s=-1)),
    "BTU": (1055.05585262, _E), "Btu": (1055.05585262, _E), "hp": (745.69987158227, _W), "rpm": (2 * math.pi / 60, dim(s=-1)),
    "degC": (1, dim(K=1)), "degF": (1 / 1.8, dim(K=1)), "R": (1 / 1.8, dim(K=1)), "%": (0.01, NONE), "rad": (1, NONE), "deg": (math.pi / 180, NONE),
}
PREFIX = {"T": 1e12, "G": 1e9, "M": 1e6, "k": 1e3, "h": 1e2, "d": 1e-1, "c": 1e-2, "m": 1e-3, "u": 1e-6, "µ": 1e-6, "μ": 1e-6, "n": 1e-9}


class Bad(ValueError):
    pass


def unit(name):
    if name in PLAIN:
        return PLAIN[name]
    if name in PREFIXED:
        return PREFIXED[name]
    if len(name) > 1 and name[0] in PREFIX and name[1:] in PREFIXED:
        f, d = PREFIXED[name[1:]]
        return PREFIX[name[0]] * f, d
    return None


def near(name):
    """A unit with the same letters in another case, to help with KJ or kpa."""
    names = list(PLAIN) + list(PREFIXED) + [p + u for p in "GMkcmu" for u in PREFIXED]
    return next((u for u in names if u.lower() == name.lower()), None)


def show_dim(d):
    if d == NONE:
        return "no unit"
    up = [b + (f"^{e}" if e != 1 else "") for b, e in zip(BASE, d) if e > 0]
    dn = [b + (f"^{-e}" if e != -1 else "") for b, e in zip(BASE, d) if e < 0]
    top = "*".join(up) or "1"
    return top if not dn else top + "/" + (dn[0] if len(dn) == 1 else "(" + "*".join(dn) + ")")


class Q:
    """A value in SI base units with its dimensions."""

    def __init__(self, v, d=NONE):
        self.v, self.d = float(v), d

    def add(self, o, sign):
        if self.d != o.d:
            raise Bad(f"cannot {'add' if sign > 0 else 'subtract'} {show_dim(o.d)} {'to' if sign > 0 else 'from'} {show_dim(self.d)}")
        return Q(self.v + sign * o.v, self.d)

    def mul(self, o, sign):
        if sign < 0 and o.v == 0:
            raise Bad("division by zero")
        return Q(self.v * o.v if sign > 0 else self.v / o.v, tuple(a + sign * b for a, b in zip(self.d, o.d)))

    def pow(self, o):
        if o.d != NONE:
            raise Bad(f"an exponent cannot have a unit, this one has {show_dim(o.d)}")
        n = Fraction(o.v).limit_denominator(60)
        if self.d != NONE and abs(float(n) - o.v) > 1e-9:
            raise Bad(f"cannot raise {show_dim(self.d)} to the power {o.v:g}")
        if self.v < 0 and o.v != int(o.v):
            raise Bad("a negative number cannot be raised to a fractional power")
        return Q(self.v ** o.v, tuple(a * n for a in self.d) if self.d != NONE else NONE)


def _root(n):
    return lambda q: q.pow(Q(1 / n))


def _plain(f, word):
    def g(q):
        if q.d != NONE:
            raise Bad(f"{word}() needs a number without a unit, this one has {show_dim(q.d)}")
        try:
            return Q(f(q.v))
        except ValueError:
            raise Bad(f"{word}({q.v:g}) does not exist")
    return g


FUNCS = {"sqrt": _root(2), "cbrt": _root(3), "abs": lambda q: Q(abs(q.v), q.d)}
FUNCS.update({w: _plain(f, w) for w, f in (("exp", math.exp), ("ln", math.log), ("log10", math.log10), ("sin", math.sin), ("cos", math.cos), ("tan", math.tan))})
CONSTANTS = {"pi": Q(math.pi), "g0": Q(9.80665, dim(m=1, s=-2)), "Ru": Q(8.314462618, dim(kg=1, m=2, s=-2, mol=-1, K=-1))}

TOKEN = re.compile(r"\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|(%|[^\W\d]\w*)|(\*\*|[-+*/^(),]))")


def tokens(text):
    for a, b in (("·", "*"), ("×", "*"), ("÷", "/"), ("−", "-"), ("⁻", "^-"), ("^-¹", "^-1"), ("^-²", "^-2"), ("^-³", "^-3"), ("²", "^2"), ("³", "^3"), ("°C", "degC"), ("°F", "degF"), ("°", " deg"), ("Ω", "ohm")):
        text = text.replace(a, b)
    out, i = [], 0
    text = text.rstrip()
    while i < len(text):
        m = TOKEN.match(text, i)
        if not m:
            raise Bad(f"cannot read '{text[i:].strip()[:12]}'")
        out.append(("n", float(m[1])) if m[1] else ("w", m[2]) if m[2] else ("o", "^" if m[3] == "**" else m[3]))
        i = m.end()
    return out


class Parser:
    def __init__(self, text, names=None):
        self.t, self.i, self.names = tokens(text), 0, dict(CONSTANTS, **(names or {}))

    def op(self, *which):
        if self.i < len(self.t) and self.t[self.i][0] == "o" and self.t[self.i][1] in which:
            self.i += 1
            return self.t[self.i - 1][1]
        return None

    def all(self):
        if not self.t:
            raise Bad("there is nothing to calculate")
        q = self.sum()
        if self.i < len(self.t):
            kind, val = self.t[self.i]
            if kind == "w" and val not in self.names and val not in FUNCS and not unit(val):
                self.unknown(val)
            raise Bad(f"did not expect '{val}'. Is a * missing before it?")
        return q

    def unknown(self, name):
        hint = near(name)
        raise Bad(f"'{name}' is not a unit or a symbol I know" + (f". Did you mean {hint}?" if hint else f'. Give its value with --let {name}="..."'))

    def sum(self):
        q = self.product()
        while (o := self.op("+", "-")):
            q = q.add(self.product(), 1 if o == "+" else -1)
        return q

    def product(self):
        q = self.signed()
        while (o := self.op("*", "/")):
            q = q.mul(self.signed(), 1 if o == "*" else -1)
        return q

    def signed(self):
        if (o := self.op("+", "-")):
            q = self.signed()
            return Q(-q.v, q.d) if o == "-" else q
        return self.power()

    def power(self):
        q = self.atom()
        return q.pow(self.signed()) if self.op("^") else q

    def atom(self):
        if self.i >= len(self.t):
            raise Bad("the calculation stops too early")
        kind, val = self.t[self.i]
        self.i += 1
        if kind == "n":
            return self.with_unit(val)
        if kind == "w":
            if val in FUNCS and self.op("("):
                q = self.sum()
                self.close()
                return FUNCS[val](q)
            if val in self.names:
                return self.names[val]
            u = unit(val)
            if u:
                return Q(*u)
            self.unknown(val)
        if val == "(":
            q = self.sum()
            self.close()
            return q
        raise Bad(f"did not expect '{val}'")

    def close(self):
        if not self.op(")"):
            raise Bad("a ) is missing")

    def with_unit(self, number):
        start, u = self.i, self.unit_product()
        if u is None:
            return Q(number)
        if self.i == start + 1 and self.t[start][1] in ("degC", "degF"):          # a temperature on its own, not J/(kg*degC)
            return Q(number + 273.15 if self.t[start][1] == "degC" else (number - 32) / 1.8 + 273.15, dim(K=1))
        return Q(number).mul(u, 1)

    def unit_product(self):
        q, start, divided = self.unit_factor(), self.i - 1, False
        while q is not None:
            mark = self.i
            o = self.op("*", "/") or "*"                                          # "kg m/s" also works
            f = self.unit_factor()
            if f is None:
                self.i = mark
                break
            if o == "*" and divided:                                              # kJ/kg K: is the K above or below the line?
                a, b = ("".join(str(int(v) if k == "n" else v) for k, v in self.t[x:y]) for x, y in ((start, mark), (self.i - 1, self.i)))
                raise Bad(f"the unit {a} {b} can be read in two ways. Use brackets, like kJ/(kg*K)")
            divided = divided or o == "/"
            q = q.mul(f, 1 if o == "*" else -1)
        return q

    def unit_factor(self):
        mark = self.i
        if self.i < len(self.t) and self.t[self.i][0] == "w" and self.t[self.i][1] not in self.names and self.t[self.i][1] not in FUNCS and unit(self.t[self.i][1]):
            q = Q(*unit(self.t[self.i][1]))
            self.i += 1
        elif self.op("("):
            q = self.unit_product()
            if q is None or not self.op(")"):
                self.i = mark
                return None
        else:
            return None
        if self.op("^"):
            neg = self.op("-")
            if self.i < len(self.t) and self.t[self.i][0] == "n":
                q = q.pow(Q(-self.t[self.i][1] if neg else self.t[self.i][1]))
                self.i += 1
            else:
                raise Bad("a number must follow ^")
        return q


def value(text, names=None):
    return Parser(text, names).all()


NICE = [("Pa", _P), ("J", _E), ("J/kg", dim(m=2, s=-2)), ("W", _W), ("N", _F), ("m^3/s", dim(m=3, s=-1)), ("kg/m^3", dim(kg=1, m=-3)), ("m/s", dim(m=1, s=-1)),
        ("Pa*s", dim(kg=1, m=-1, s=-1)), ("W/m^2", dim(kg=1, s=-3)), ("W/(m^2*K)", dim(kg=1, s=-3, K=-1)), ("W/(m*K)", dim(kg=1, m=1, s=-3, K=-1)),
        ("J/(kg*K)", dim(m=2, s=-2, K=-1)), ("W/K", dim(kg=1, m=2, s=-3, K=-1))]


def show(q, to=None, digits=6):
    if to:
        if to in ("degC", "°C", "C", "degF", "°F", "F"):
            if q.d != dim(K=1):
                raise Bad(f"the result is {show_dim(q.d)}, not a temperature")
            return f"{q.v - 273.15 if 'C' in to else (q.v - 273.15) * 1.8 + 32:.{digits}g} °{'C' if 'C' in to else 'F'}"
        u = value(to)
        if u.d != q.d:
            raise Bad(f"the result is {show_dim(q.d)}, and {to} is {show_dim(u.d)}")
        return f"{q.v / u.v:.{digits}g} {to}"
    name = next((n for n, d in NICE if d == q.d), None)
    return f"{q.v:.{digits}g}" + ("" if q.d == NONE else f" {name or show_dim(q.d)}")


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("calculation", nargs="?", help='for example "0.5 * 998 kg/m^3 * (1.5 m/s)^2"')
    a.add_argument("--to", help="unit for the answer")
    a.add_argument("--let", action="append", default=[], metavar="NAME=VALUE", help='a symbol, for example --let V="1.5 m/s". A later one can use an earlier one')
    a.add_argument("--check", metavar="LEFT=RIGHT", help="compare the two sides")
    a.add_argument("--tol", type=float, default=1.0, help="allowed difference in percent (default 1)")
    o = a.parse_args([" " + x if re.match(r"-[\d.(]", x) else x for x in sys.argv[1:]])      # so that -3 is a number, not an option
    try:
        names = {}
        for item in o.let:
            k, eq, v = item.partition("=")
            if not eq or not re.fullmatch(r"[^\W\d]\w*", k.strip()):
                raise Bad(f'write --let as NAME=VALUE, for example --let V="1.5 m/s", not {item}')
            names[k.strip()] = value(v, names)
        if o.check:
            left, eq, right = o.check.partition("=")
            if not eq:
                raise Bad("--check needs an = sign")
            x, y = value(left, names), value(right, names)
            if x.d != y.d:
                sys.exit(f"UNITS DO NOT MATCH: left is {show_dim(x.d)}, right is {show_dim(y.d)}")
            off = 0 if x.v == y.v else 100 * abs(x.v - y.v) / max(abs(x.v), abs(y.v))
            line = f"left {show(x, o.to)}, right {show(y, o.to)}, difference {off:.2g} %"
            if off > o.tol:
                sys.exit("NUMBERS DO NOT MATCH: " + line)
            print("OK: " + line)
        elif o.calculation:
            print(show(value(o.calculation, names), o.to))
        else:
            a.error("give a calculation or --check")
    except Bad as e:
        sys.exit(f"Cannot do this: {e}")


if __name__ == "__main__":
    main()
