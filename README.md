# stewartcai.github.io

My website: <https://stewartcai.github.io>

- **Simulations** (`lab.html`): flow past an obstacle, heat conduction, a distillation column and tank level control. They run in the browser, and each page says how it was checked.
- **Calculators** (`tools.html`): 18 of them, from steam tables and heat and mass transfer to ODE solvers.
- **Skills** (`skills.html`): six skills for Claude. The files are in `plugins/chem-eng-kit`.

## Install the skills

In Claude Code:

```
claude plugin marketplace add StewartCai/stewartcai.github.io
claude plugin install chem-eng-kit@stewartcai
```

In the Claude app, download one skill as a ZIP from [the skills page](https://stewartcai.github.io/skills.html) and upload it under Plugins.

| Skill | What it does |
| --- | --- |
| `steam-tables` | Properties of water and steam from the IAPWS-IF97 equations |
| `pipe-sizing` | Compares pipe sizes by pressure loss, pump power and yearly energy |
| `heat-exchanger` | Sizes or rates an exchanger with LMTD, F and effectiveness–NTU |
| `mccabe-thiele` | Designs a distillation column and draws the diagram |
| `pid-tuning` | Turns a step test into controller settings and simulates them |
| `worked-solution` | Writes a calculation step by step, with checked units, in English and Chinese |

The scripts need Python 3 and nothing else. To run the tests:

```
cd plugins/chem-eng-kit
python3 -m unittest discover -s tests
```

## Files

The site is plain HTML, CSS and JavaScript. There is no build step and no library. Open `index.html` through a small web server, for example `python3 -m http.server`, to work on it.

- `assets/flow.js` solves the water with the lattice Boltzmann method
- `assets/sim-*.js` are the four simulations, and `assets/lab.js` holds what they share
- `assets/tools.js` holds the calculators, and `assets/steam.js` the steam equations

## Licences

The skills are under the MIT licence (`plugins/chem-eng-kit/LICENSE`). The fonts Commissioner and STIX Two Text are under the SIL Open Font License (`assets/fonts`).
