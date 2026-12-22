---
name: mccabe-thiele
description: Design a binary distillation column with the McCabe-Thiele method. Gives stages, feed stage, minimum reflux and a diagram. Use for distillation, reflux ratio or number of trays.
---

# McCabe–Thiele

Reading stages off a hand-drawn diagram is slow and easy to get wrong near the ends. The script steps off the stages exactly and draws the diagram.

```
python3 ${CLAUDE_SKILL_DIR}/scripts/mccabe.py --alpha 2.5 --z 0.45 --xd 0.95 --xb 0.05 --reflux 1.4x --svg column.svg
```

The script is `scripts/mccabe.py` in the folder of this skill. It needs only Python 3.

## What to give it

- The equilibrium: `--alpha` for a constant relative volatility, or `--vle` with a CSV file of x,y points. `assets/` has ethanol–water and methanol–water at 1 atm.
- `--z`, `--xd`, `--xb`: mole fraction of the lighter liquid in the feed, the distillate and the bottoms.
- `--q`: the liquid part of the feed. 1 is boiling liquid, 0 is vapour ready to condense, above 1 is colder than boiling.
- `--reflux`: a ratio such as `1.8`, or a multiple of the minimum such as `1.4x`. Between 1.2 and 1.5 times the minimum is common.
- `--efficiency`: Murphree efficiency, to get real trays.
- `--latent`: heat of vaporisation in kJ/kmol, to get the reboiler and condenser duty.

## Steps

1. If the compositions are in mass percent, turn them into mole fractions first. This is the most common mistake.
2. Use measured x,y points when the liquids are far from ideal, for example alcohol and water. Use a relative volatility for similar liquids such as benzene and toluene.
3. Run it and show the diagram. Say how many ideal stages it needs, that the last one is the reboiler, and where the feed goes.
4. Say what more or less reflux would change: more reflux means fewer stages and a larger reboiler duty.
5. When it reports an azeotrope, explain that an ordinary column cannot get past it. Do not work around the message.

## Example output

```
Reflux ratio
  minimum        1.256   endless stages
  used           1.758   1.40 times the minimum
Stages
  fewest           6.4   at total reflux
  ideal             13   12.5 before rounding up, and the last one is the reboiler
  feed stage         7   from the top
  real trays        17   at 70 % efficiency, plus the reboiler. The feed goes on tray 9
```

## Limits

- Two components, equal molar flows on every tray, a total condenser, no side streams.
- The bundled data tables are for 1 atm. At another pressure the curve is different.
