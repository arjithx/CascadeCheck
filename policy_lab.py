"""Compare policies on fresh simulations or frozen benchmarks. No access to lab records."""
from csv import DictReader
from functools import lru_cache
from pathlib import Path
from random import Random
from secrets import token_hex

from benchmark import BANDS, N, POLICIES, SEED, Planner, sample

LIVE_CASES = 25


@lru_cache(maxsize=3)
def workloads(band):
    train, panels = [], {}
    with Path(__file__).with_name("benchmark_results").joinpath("workloads.csv").open() as f:
        for row in DictReader(f):
            if row['band'] != band:
                continue
            bits = tuple(int(row[k]) for k in ('L', 'H', 'future'))
            if row['split'] == 'fit':
                train.append(bits)
            else:
                panels.setdefault(int(row['panel']), []).append(
                    (bits, int(row['low']), int(row['high'])))
    return train, panels


def compare_cases(data):
    mode = data.get('mode', 'benchmark')
    if (set(data) - {'mode'} != {'band', 'budget'} or mode not in ('benchmark', 'live') or type(data['band']) is not str
            or data['band'] not in BANDS or type(data['budget']) is not int
            or not 1 <= data['budget'] <= 6):
        raise ValueError('Select a workload and a budget of 1 to 6 units.')
    if mode == 'live':
        return simulate_live(data['band'], data['budget'], token_hex(8))
    return evaluate(data['band'], data['budget'])


def simulate_live(band, budget, seed):
    # Generate once, before any policy chooses an action. Only calibration is reused.
    train, _ = workloads(band)
    traffic = Random(seed + ':traffic')
    panels = {}
    for number in range(1, LIVE_CASES + 1):
        rows = []
        for _ in range(N):
            bits, config = sample(traffic, BANDS[band], True)
            rows.append((bits, config[0], config[1]))
        panels[number] = rows
    return score(band, budget, train, panels, Random(seed + ':actions'), seed)


@lru_cache(maxsize=18)
def evaluate(band, budget):
    train, panels = workloads(band)
    rng = Random(SEED + 10 * list(BANDS).index(band) + 2)
    return score(band, budget, train, panels, rng)


def score(band, budget, train, panels, rng, seed=None):
    planner = Planner(train)
    methods = POLICIES[:4]
    sums = dict.fromkeys(methods, 0.)
    cases = []
    for number, rows in panels.items():
        probes = [bits[:2] for bits, _, _ in rows]
        future = [bits[2] for bits, _, _ in rows]
        results = {}
        for method in methods:
            probs, spent, trace = planner.run(probes, method, rng, budget)
            loss = sum((p-y)**2 for p,y in zip(probs, future, strict=True))/N
            sums[method] += loss
            results[method] = dict(loss=loss, spent=spent, trace=trace, probabilities=probs)
        cases.append(dict(number=number, future=future, rates=[r[1:] for r in rows],
                          results=results))
    planner.value.cache_clear()
    return dict(mode="live" if seed else "benchmark", seed=seed, band=band, budget=budget, greedy=planner.greedy(budget), cases=cases,
                means={m: s/len(cases) for m,s in sums.items()})
