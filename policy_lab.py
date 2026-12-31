"""Replan on the benchmark's frozen workload draws. No access to lab records."""
from csv import DictReader
from functools import lru_cache
from pathlib import Path
from random import Random

from benchmark import BANDS, N, POLICIES, SEED, Planner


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
    if (set(data) != {'band', 'budget'} or type(data['band']) is not str
            or data['band'] not in BANDS or type(data['budget']) is not int
            or not 1 <= data['budget'] <= 6):
        raise ValueError('Select a workload and a budget of 1 to 6 units.')
    return evaluate(data['band'], data['budget'])


@lru_cache(maxsize=18)
def evaluate(band, budget):
    train, panels = workloads(band)
    planner = Planner(train)
    rng = Random(SEED + 10 * list(BANDS).index(band) + 2)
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
    return dict(band=band, budget=budget, greedy=planner.greedy(budget), cases=cases,
                means={m: s/len(cases) for m,s in sums.items()})
