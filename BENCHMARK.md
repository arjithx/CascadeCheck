# When does a low-load probe help?

This branch adds a standalone simulation benchmark. It leaves the website and shared SQLite dataset unchanged. Run from the repository root in the README's Python environment.

```sh
python -m pytest -q
python benchmark.py
python audit_benchmark.py
```

The benchmark regenerates both CSVs in benchmark_results. [Workloads](benchmark_results/workloads.csv) includes every input, random seed and outcome. [Scores](benchmark_results/scores.csv) includes all forecasts and actions. For example, 1L=0 means the first configuration held at low load. The audit checks rate separation, action costs, observations and every recorded Brier score.

## Held-out results

Mean squared probability error (Brier loss), lower is better. Each row covers 500 panels of four independent configurations. Each policy had the same four-unit ceiling. All four main policies spent four units per panel.

| Low probe requests/s | Adaptive | Random | Greedy | High-load-first | High only | Low only | No tests |
|---|---:|---:|---:|---:|---:|---:|---:|
| 7, 9, 11 | .09067 | .11241 | .09927 | .09927 | .10190 | .12988 | .14147 |
| 19, 21, 23 | .09143 | .10808 | .10006 | .10006 | .10504 | .11712 | .14012 |
| 31, 33, 35 | .07642 | .09088 | .07642 | .08942 | .10433 | .08367 | .14044 |

Positive differences below favor the second policy. Brackets give 95% paired percentile bootstrap intervals from 5,000 resamples of whole evaluation panels within each band, conditional on this calibration fit.

| Band | No tests minus low only | High only minus adaptive | Greedy minus adaptive |
|---|---|---|---|
| Light | .01159 [.00959, .01359] | .01123 [.00789, .01484] | .00860 [.00556, .01188] |
| Moderate | .02300 [.01927, .02665] | .01361 [.00950, .01781] | .00863 [.00511, .01215] |
| Elevated | .05677 [.04869, .06488] | .02792 [.02187, .03427] | .00000 [.00000, .00000] |

**A cheap failure was a strong warning. A cheap pass was not a clearance.** Across these panels all 2,801 configurations that broke at low load also broke in the future high-load incident. Among those that passed, 1,090/1,431 (76.2%), 766/1,103 (69.4%) and 327/665 (49.2%) still broke, respectively. The elevated probe separated risks best in this design.

In the light and moderate bands the adaptive planner tested configuration 1 cheaply. After a pass, it spent three units testing that same configuration at high load (360 and 279 panels). After a failure it redirected the expensive test to configuration 2 (140 and 221 panels). The elevated band gave a different strategy. After a failure the planner tested the other three cheaply (326 panels). After a pass it tested the same one at high load (174 panels). Greedy made the same choices in that band. The value of cheap evidence and the advantage of planning are separate questions.

## Protocol and limitations

- Seed 20261222. For each band, fit joint frequencies of low, high and future binary outcomes on 1,600 separate configurations. Use independent random streams for fitting, evaluation and random actions. Calibration uses even low rates starting at 6, 18 or 30 with offsets 0, 2 or 4 and high rates 46 to 54 by twos. Evaluation shifts all rates up by one, so no request rate crosses the split. High rates are 47, 49, 51, 53 or 55. This tests interpolation and small shifts within the simulator.
- Each configuration uses the existing Checkout–Payment simulator. Draw workers uniformly from 2–8, retries uniformly from 0–3, and enable fallback with probability .8. Keep these hidden settings fixed across three incidents. Each uses fresh seeded traffic with paired healthy and failed Payment runs. A rise of at least five percentage points in Checkout errors counts as breaking. The third incident is always at the high rate and is reserved for scoring.
- Four independent configurations per panel share only a band, with no shared queue or graph. Policies know the band and probe outcomes, not the exact settings or future labels. They all use the same conditional future probabilities from calibration, backing off to the band mean for unseen combinations. Average the four squared forecast errors per panel. Each edge/load pair may be tested once. The low probe costs one and high costs three.
- Adaptive minimizes expected terminal Brier loss by exhaustive lookahead over affordable actions and both outcomes. Greedy chooses the stronger of immediate gain or gain per cost by fitted expected terminal loss before evaluation (ratio selected in all bands). High-load-first prioritizes high, then uses remaining budget by immediate gain. Random samples uniformly among affordable actions, one trajectory per panel. Ties follow configuration order then low before high. High-only buys one expensive probe and cannot spend the fourth unit. Low-only buys four cheap probes. No tests predicts the band mean. High-only versus adaptive measures the value of allowing cheap tests including the ability to spend the residual unit.
- These are exploratory synthetic findings. The fallback mix, hidden capacity and correlated outcomes within each configuration affect how informative probes appear. The experiment does not isolate a causal effect of retries or fallback. The intervals omit calibration uncertainty. There are no production traces, unseen graph topologies or real service deployments. This measures realized forecast loss, a different endpoint from the earlier 1,000-case ideal expected-gain criterion. It does not establish general policy superiority.
