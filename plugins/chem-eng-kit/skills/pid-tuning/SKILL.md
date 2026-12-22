---
name: pid-tuning
description: Turn a step test into PI or PID settings, compare SIMC, IMC, Cohen-Coon and Ziegler-Nichols, and simulate the loop. Use for controller tuning, process control or tank level loops.
---

# PID tuning

The script fits a simple model to a step test, applies the published tuning rules and simulates each one. So the user sees what a rule does before it reaches the plant.

```
python3 ${CLAUDE_SKILL_DIR}/scripts/tune.py --data step.csv --svg tuning.svg
python3 ${CLAUDE_SKILL_DIR}/scripts/tune.py --K 2 --tau 50 --theta 10
```

The script is `scripts/tune.py` in the folder of this skill. It needs only Python 3. `assets/example-step-test.csv` is a made-up recording to try it with.

## What to give it

- A CSV file with three columns: time, controller output, measured value. The output must change at least once while the controller is in manual.
- Or a model: gain `--K`, time constant `--tau` and dead time `--theta`.
- `--integrating` for something that keeps moving after a step, such as a tank level.
- `--tc` for a calmer or a faster loop. The default is the dead time. Twice the dead time is calmer.

## Steps

1. Look at the drawing before you trust the numbers. The model line must follow the measurement. If it does not, say so and ask for a better test.
2. Recommend the SIMC PI row first. Explain the choice with the gain margin: near 3 is safe, below 2 is nervous.
3. Use a PID row only when the measurement is quiet. The derivative part makes noise larger.
4. Check the form of the user's controller. These settings are for the standard form u = Kc (e + ∫e dt / Ti − Td dy/dt). For the parallel form use Ki = Kc / Ti and Kd = Kc Td. Many controllers take Ti in minutes.
5. Tell the user to try the settings with a small step first and to keep the old settings written down.

## Example output

```
rule                   Kc    Ti    Td  overshoot %  settles in  disturbance  gain margin  phase margin
SIMC PI              3.31  95.4     0            4         110        0.225         3.14            61
Ziegler-Nichols PI   5.97  59.8     0           57         213        0.188         1.64            30
```

## Limits

- The model has one time constant and one dead time. A process that swings by itself, or first moves the wrong way, needs another method.
- The simulation has no limits on the valve and no noise.
- Do not use it for safety loops. Those need the plant's own procedure.
