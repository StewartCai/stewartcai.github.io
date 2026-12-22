---
name: heat-exchanger
description: Size or rate heat exchangers with LMTD, F factor and effectiveness-NTU. Use for exchanger area, outlet temperatures, heat duty, counter-flow or shell-and-tube questions.
---

# Heat exchanger

There are two kinds of question. "How large must it be?" is sizing. "What will this one do?" is rating. The script does both and checks the energy balance on the way.

```
python3 ${CLAUDE_SKILL_DIR}/scripts/hx.py --th 150 90 --tc 20 60 --hot 2 2.1 --U 350 --type counter
python3 ${CLAUDE_SKILL_DIR}/scripts/hx.py --th 150 --tc 20 --hot 2 2.1 --cold 1.2 4.18 --U 300 --area 20 --type shell
```

The script is `scripts/hx.py` in the folder of this skill. It needs only Python 3.

## What to give it

- `--th` and `--tc`: inlet temperature, then outlet temperature if it is known, in °C.
- `--hot` and `--cold`: mass flow in kg/s, then heat capacity in kJ/(kg K). One stream is enough when all four temperatures are known.
- `--U` in W/(m² K). For sizing, use a typical value from the table below and say that it is an estimate.
- `--type`: `counter`, `parallel`, or `shell` for one shell pass with an even number of tube passes. `--shells 2` puts two in series.
- For a stream that condenses or boils, give the same temperature twice and add `--duty` in kW.
- `--fouling` adds a total fouling resistance in m² K/W.
- `--svg profile.svg` draws both temperatures along the exchanger, for counter and parallel flow.

## Steps

1. Write down which temperatures and flows are given and which are unknown. This tells you if it is sizing or rating.
2. Run the script. If it says that the energy balance does not close, stop and find the wrong number with the user before you go on.
3. Read the notes at the end. If F is below 0.8, suggest more shells in series. If the streams come within 5 K of each other, say that the last kelvin are expensive.
4. Answer with the duty, the mean temperature difference, F and the area. Show the formulas if the user has to hand in the work: q = m cp ΔT, LMTD, then A = q / (U F LMTD).

## Typical U values

Textbook ranges in W/(m² K). Fouling and speed move them a lot.

| Pair | U |
| --- | --- |
| water to water | 850 to 1700 |
| water to oil | 100 to 350 |
| steam condenser, water in the tubes | 1000 to 6000 |
| gas to gas | 10 to 40 |

## Limits

- U and the heat capacities are constant along the exchanger, and nothing is lost to the air.
- Crossflow is not included.
