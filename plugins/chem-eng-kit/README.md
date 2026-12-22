# chem-eng-kit

Six skills that teach Claude process calculations. Each one runs a script, so the numbers are calculated and not guessed. See what they do at <https://stewartcai.github.io/skills.html>.

```
claude plugin marketplace add StewartCai/stewartcai.github.io
claude plugin install chem-eng-kit@stewartcai
```

The scripts also work without Claude. They need Python 3 and nothing else:

```
python3 skills/steam-tables/scripts/steam.py --p 40bar --t 400C
python3 skills/pipe-sizing/scripts/pipe.py --flow "20 m3/h" --length 150
python3 skills/heat-exchanger/scripts/hx.py --th 150 90 --tc 20 60 --hot 2 2.1 --U 350
python3 skills/mccabe-thiele/scripts/mccabe.py --alpha 2.5 --z 0.45 --xd 0.95 --xb 0.05
python3 skills/pid-tuning/scripts/tune.py --K 2 --tau 50 --theta 10
python3 skills/worked-solution/scripts/units.py "998 kg/m^3 * 9.81 m/s^2 * 12 m" --to kPa
```

Add `--help` to any of them. `python3 -m unittest discover -s tests` runs the checks.
