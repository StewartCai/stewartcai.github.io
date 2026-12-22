---
name: pipe-sizing
description: Size pipes and pumps. Compares steel pipe sizes by speed, pressure drop, pump head and yearly energy. Use for pipe diameter, pressure loss, friction factor, fittings or pump power.
---

# Pipe sizing

A smaller pipe is cheaper to buy and costs more to run. This skill compares the sizes side by side, so that the choice is easy to defend.

```
python3 ${CLAUDE_SKILL_DIR}/scripts/pipe.py --flow "20 m3/h" --length 150 --rise 8 --fittings "elbow=6,gate=2,check=1"
```

The script is `scripts/pipe.py` in the folder of this skill. It needs only Python 3.

## What to collect

- The flow and the length of pipe. These two are required.
- The fluid. Water and air are built in, with `--temp`. For anything else give `--rho` in kg/m³ and `--mu` in Pa s.
- The rise from start to end in metres. A fall is negative.
- The fittings. `--list-fittings` shows the names and the loss coefficients. Use `K=7.4` when the user has a total.
- Extra pressure, for example a heat exchanger or a pressurised vessel: `--extra "50 kPa"`.

If the user leaves out the rise or the fittings, run it anyway and say that they are not included.

## Steps

1. Run it for all sizes. The arrow marks the smallest size that stays below the speed limit, 3 m/s for a liquid and 20 m/s for a gas. These are common rules of thumb. Change them with `--max-velocity` or `--max-loss`.
2. Compare the pick with the next size up. When the pump runs all year, the larger pipe often pays for itself. Say what the user would save.
3. Answer with the size, the speed, the pressure loss and the pump power. Then give the reason in one sentence.
4. If the user has to show the calculation, write out the chosen size step by step: speed, Reynolds number, friction factor, pressure loss, head, power.

## Example output

```
size   inside mm  speed m/s  Reynolds  friction f  friction loss kPa  machine adds kPa  head m  shaft kW  MWh a year
DN50        52.5       2.57    134309      0.0211                224               302    30.9      2.58        20.7  <- pick
DN65        62.7       1.80    112453      0.0209               93.6               172    17.6      1.47        11.8
```

## Limits

- Pipes are schedule 40 steel from DN15 to DN300. For another pipe use a size with about the same inner diameter and set `--roughness`.
- Friction is Darcy–Weisbach with Colebrook. Between Reynolds 2300 and 4000 the result is uncertain, and the script says so.
- A gas that loses more than 10 % of its pressure needs a compressible-flow method.
- It does not check cavitation. Compare the suction side with the NPSH that the pump maker asks for.
