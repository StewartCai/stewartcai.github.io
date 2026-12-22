---
name: worked-solution
description: Write engineering calculations as clear worked solutions, with every unit checked and short notes in English and Chinese. Use for homework, tutorials, exam practice and lab reports.
---

# Worked solution

The reader should be able to do the problem alone afterwards. So every step shows the formula, the numbers, the result and the reason.

## Format

Start with what is given and what you assume. Then write each step like this:

1. A short title that says what the step finds.
2. The formula, on its own line.
3. The same formula with numbers and units, on its own line.
4. The result with its unit, on its own line. Put final answers in a box with `\boxed{}`.
5. A note in English and then the same note in Chinese: why this step is needed and what it means physically.

Use display math for the lines with formulas. Do not squeeze a whole calculation into one line of text, because nobody can follow it later.

When a number appears that was not in the step before, say where it comes from: given in the question, looked up (name the source), or found in step 2.

If the user writes in another language than English or Chinese, use that language for the second note.

## Check the units

Run every line through the script before you write it down. It catches wrong units, wrong powers of ten and slips in the arithmetic.

```
python3 ${CLAUDE_SKILL_DIR}/scripts/units.py --check "117.5 kPa = 998 kg/m^3 * 9.81 m/s^2 * 12 m"
python3 ${CLAUDE_SKILL_DIR}/scripts/units.py "rho*V*D/mu" --let rho="998 kg/m^3" --let V="1.5 m/s" --let D="50 mm" --let mu="1.002 mPa*s"
```

The script is `scripts/units.py` in the folder of this skill. It needs only Python 3. `--to kPa` sets the unit of the answer. Write `kJ/(kg*K)` with brackets.

A formula that only works in certain units, such as an empirical correlation, cannot be checked this way. Put the numbers in without units and say which units the formula wants.

## End with a check

Close with one or two sentences that test the answer: is the size believable, is the sign right, what happens in an extreme case? If something looks wrong, go back before you answer.

## Example of one step

**Step 1. Reynolds number**

$$Re = \frac{\rho V D}{\mu}$$

$$Re = \frac{(998\ \text{kg/m}^3)(1.5\ \text{m/s})(0.050\ \text{m})}{1.002\times10^{-3}\ \text{Pa·s}}$$

$$\boxed{Re = 7.47\times10^{4}}$$

The speed and the diameter are given. The density and the viscosity are for water at 20 °C, from the property table. Re compares inertia with friction. It is far above 4000, so the flow is turbulent and we need a friction factor for turbulent flow.

流速和管径是题目给的，密度和黏度是 20 °C 水的数据，来自物性表。雷诺数比较惯性力和黏性力。它远大于 4000，所以是湍流，下一步要用湍流的摩擦系数。
