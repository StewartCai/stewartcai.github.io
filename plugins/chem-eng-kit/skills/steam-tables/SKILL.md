---
name: steam-tables
description: Look up water and steam properties (enthalpy, entropy, volume, boiling point) from the IAPWS-IF97 equations. Use for steam tables, turbines, boilers, condensers and steam heating.
---

# Steam tables

Do not take steam properties from memory. A small error in enthalpy or entropy becomes a large error in turbine work or steam flow. Run the script. It needs only Python 3.

```
python3 ${CLAUDE_SKILL_DIR}/scripts/steam.py --p 10bar --t 250C
```

The script is `scripts/steam.py` in the folder of this skill.

## What to give it

| You know | Write | Typical use |
| --- | --- | --- |
| pressure and temperature | `--p 40bar --t 400C` | superheated steam, hot water |
| pressure and quality | `--p 100kPa --x 0.9` | wet steam |
| pressure and entropy | `--p 10kPa --s 6.7712` | the end of an ideal expansion |
| pressure and enthalpy | `--p 1MPa --h 2800` | after a throttle, or after a real turbine |
| only pressure or only temperature | `--t 150C` | both saturated states at once |

Add `--json` when another calculation needs the numbers.

## Steps

1. Find out if each pressure is absolute or gauge. A gauge on a plant shows pressure above the air outside. Write a gauge reading as `5barg` or `60psig`. If the user does not say which one it is, say what you assumed.
2. Run the script once for each state. Use its numbers, with their units, in the solution.
3. Check that the state it names is the one you expect. "Wet steam" at a turbine inlet usually means that a unit is wrong.
4. Say where the numbers come from: IAPWS-IF97.

A real turbine needs two runs at the outlet. First use the inlet entropy to get the ideal outlet enthalpy `h2s`. Then `h2 = h1 - efficiency * (h1 - h2s)`, and run it again with `--h h2` to see how wet the steam is.

## Example

Steam enters a turbine at 40 bar and 400 °C and leaves at 10 kPa. The turbine is 85 % efficient.

- `--p 40bar --t 400C` gives h1 = 3214.4 kJ/kg and s1 = 6.7712 kJ/(kg K)
- `--p 10kPa --s 6.7712` gives h2s = 2144.5 kJ/kg, with a quality of 0.816
- h2 = 3214.4 - 0.85 × (3214.4 - 2144.5) = 2305.0 kJ/kg, so the work is 909.4 kJ/kg
- `--p 10kPa --h 2305.0` gives a quality of 0.883

## Limits

- It covers 0 to 800 °C and up to 100 MPa. It leaves out the area close to the critical point (region 3 of the standard) and says so.
- The last digit can differ from a printed table. Enthalpy and entropy count from liquid water at 0.01 °C, as in most textbooks. If a course uses other tables, use those for the final numbers.
