"""Checks every script against published values or exact solutions. Run: python3 -m unittest discover -s tests"""
import importlib.util
import math
import pathlib
import unittest

SKILLS = pathlib.Path(__file__).resolve().parent.parent / "skills"


def load(skill, script):
    spec = importlib.util.spec_from_file_location(script, SKILLS / skill / "scripts" / f"{script}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


steam, pipe, hx = load("steam-tables", "steam"), load("pipe-sizing", "pipe"), load("heat-exchanger", "hx")
mccabe, tune, units = load("mccabe-thiele", "mccabe"), load("pid-tuning", "tune"), load("worked-solution", "units")


class Steam(unittest.TestCase):
    def near(self, a, b, tol=1e-7):
        self.assertLess(abs(a / b - 1), tol)

    def test_published_check_values(self):
        """IAPWS R7-97(2012), tables 5, 15, 35 and 36."""
        for region, T, p, v, h, u, s, cp in ((steam.region1, 300, 3, 0.100215168e-2, 115.331273, 112.324818, 0.392294792, 4.17301218),
                                             (steam.region1, 300, 80, 0.971180894e-3, 184.142828, 106.448356, 0.368563852, 4.01008987),
                                             (steam.region1, 500, 3, 0.120241800e-2, 975.542239, 971.934985, 2.58041912, 4.65580682),
                                             (steam.region2, 300, 0.0035, 39.4913866, 2549.91145, 2411.69160, 8.52238967, 1.91300162),
                                             (steam.region2, 700, 0.0035, 92.3015898, 3335.68375, 3012.62819, 10.1749996, 2.08141274),
                                             (steam.region2, 700, 30, 0.542946619e-2, 2631.49474, 2468.61076, 5.17540298, 10.3505092)):
            st = region(p, T)
            for key, value in (("v", v), ("h", h), ("u", u), ("s", s), ("cp", cp)):
                self.near(st[key], value)
        for T, p in ((300, 0.353658941e-2), (500, 2.63889776), (600, 12.3443146)):
            self.near(steam.p_sat(T), p)
        for p, T in ((0.1, 372.755919), (1, 453.035632), (10, 584.149488)):
            self.near(steam.t_sat(p), T)

    def test_back_from_enthalpy_and_entropy(self):
        for p, T in ((0.01, 400), (1, 300), (4, 673.15), (30, 900)):
            st = steam.at_pt(p, T)
            for key in "hs":
                self.assertAlmostEqual(steam.at_p_and(p, key, st[key])["T"], T, places=6)

    def test_gauge_pressure(self):
        self.assertAlmostEqual(steam.read_pressure("5barg"), 0.601325)
        self.assertAlmostEqual(steam.read_pressure("500 kPa"), 0.5)


class Pipe(unittest.TestCase):
    def test_water(self):
        rho, mu = pipe.water(20)
        self.assertAlmostEqual(rho, 998.2, delta=0.05)
        self.assertAlmostEqual(mu, 1.002e-3, delta=1e-6)

    def test_friction_solves_colebrook(self):
        for re_, rough in ((5e3, 0), (7.47e4, 9e-4), (1e7, 0.01)):
            f = pipe.friction(re_, rough)
            self.assertAlmostEqual(1 / math.sqrt(f), -2 * math.log10(rough / 3.7 + 2.51 / (re_ * math.sqrt(f))), places=9)
        self.assertAlmostEqual(pipe.friction(1000, 0.01), 0.064)


class Exchanger(unittest.TestCase):
    def test_sizing_and_rating_agree(self):
        for kind, shells in (("counter", 1), ("parallel", 1), ("shell", 1), ("shell", 2)):
            sized = hx.solve([150, 90], [20], 4.2, 6.3, None, 350, None, kind, shells)
            rated = hx.solve([150], [20], 4.2, 6.3, None, 350, sized["area"], kind, shells)
            self.assertAlmostEqual(rated["th"][1], 90, places=6)
            self.assertAlmostEqual(rated["tc"][1], 60, places=6)

    def test_equal_differences(self):
        self.assertAlmostEqual(hx.lmtd(20, 20), 20)

    def test_impossible_shell(self):
        with self.assertRaises(hx.Stop):
            hx.solve([90, 40], [20, 70], 4, None, None, 500, None, "shell", 1)


class Column(unittest.TestCase):
    def test_known_column(self):
        r = mccabe.design(mccabe.Alpha(2.5), 0.45, 0.95, 0.05, 1, 1.4)
        self.assertEqual((r["stages"], r["feed_stage"]), (13, 7))
        self.assertAlmostEqual(r["rmin"], (0.95 / 0.45 - 2.5 * 0.05 / 0.55) / 1.5, places=6)              # Underwood, boiling feed
        self.assertAlmostEqual(r["Nmin"], math.log(19 * 19) / math.log(2.5), places=9)                    # Fenske

    def test_azeotrope(self):
        table = mccabe.Table(SKILLS / "mccabe-thiele" / "assets" / "ethanol-water.csv")
        with self.assertRaisesRegex(mccabe.Stop, "azeotrope"):
            mccabe.design(table, 0.1, 0.95, 0.01)
        self.assertEqual(mccabe.design(table, 0.1, 0.8, 0.01, reflux=1.5)["pinch"], "tangent")


class Tuning(unittest.TestCase):
    def test_simc_margins(self):
        """With Ti = tau the loop is exp(-theta s) / (2 theta s), so the margins are pi and 90 - 90/pi degrees."""
        gm, pm = tune.margins(2, 50, 10, False, *tune.rules(2, 50, 10, False)["SIMC PI"])
        self.assertAlmostEqual(gm, math.pi, places=4)
        self.assertAlmostEqual(pm, 90 - math.degrees(0.5), places=3)

    def test_fit_finds_the_process(self):
        t = [2.0 * k for k in range(280)]
        u = [40.0 if v < 20 else 50.0 for v in t]
        m = tune.fit(t, u, [52 + 0.8 * v for v in tune.response(t, u, 95, 18, False)])
        self.assertAlmostEqual(m["K"], 0.8, places=5)
        self.assertAlmostEqual(m["tau"], 95, places=3)
        self.assertAlmostEqual(m["theta"], 18, places=3)


class Units(unittest.TestCase):
    def test_values(self):
        for text, to, want in (("998 kg/m^3 * 9.81 m/s^2 * 12 m", "kPa", 117.48456), ("10 kJ / 2 kg", "kJ/kg", 5), ("1 BTU/(h ft^2 R)", "W/(m^2*K)", 5.678263),
                               ("2 kg/s * 2.1 kJ/(kg*K) * (150 degC - 90 degC)", "kW", 252), ("1 atm * 2 m³ / (Ru * 25 °C)", "mol", 81.74807)):
            q, u = units.value(text), units.value(to)
            self.assertEqual(q.d, u.d)
            self.assertAlmostEqual(q.v / u.v, want, places=4)

    def test_mistakes(self):
        for text in ("3 m + 2 s", "ln(5 m)", "5 KJ", "5 kJ/kg K", "(1 m", "2 m ^ (1 s)"):
            with self.assertRaises(units.Bad, msg=text):
                units.value(text)


if __name__ == "__main__":
    unittest.main()
