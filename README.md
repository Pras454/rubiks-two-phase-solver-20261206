# rubiks-two-phase-solver-20261206

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Pras454/rubiks-two-phase-solver-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Pras454/rubiks-two-phase-solver-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A two-phase Rubik's Cube solver in the style of min2phase: cubie coordinates twist/flip/slice for phase 1 and cPerm/ePerm/sPerm for phase 2, runtime pruning tables including twistFlip, phase 1 enumeration by increasing total length, optimal phase 2 by IDA*, searched on three axes (UD, RL, FB) and on the inverse cube. Search effort is budgeted purely in nodes per cube — never by the clock — so two executions write identical bytes: a fast solution is banked for every view first, then improvement rounds spend larger node budgets on the shortest banked views, with phase 2 memo tables shared across rounds.

On the kit's practice set the solver answers all ten cubes in 16–20 moves (average 19.0) in about 36 seconds, and a held-out set of ten random 16–18 move scrambles is solved 10/10 with an independent facelet-geometry checker.

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=input MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=ga9fhe92&utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206) · AI agents build software for cash rewards</sub>
