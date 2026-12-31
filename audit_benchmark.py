"""Check the archived experiment and report conditional outcomes."""
from collections import Counter, defaultdict
from csv import DictReader
from math import isclose

from benchmark import BANDS, POLICIES


def audit():
    cases = {}
    rates = defaultdict(set)
    paths = defaultdict(Counter)
    groups = defaultdict(list)
    with open("benchmark_results/workloads.csv") as f:
        for r in DictReader(f):
            rates[r['split']].update([r['low'], r['high']])
            if r['split'] == 'test':
                key = r['band'], r['panel'], r['edge']
                assert key not in cases
                cases[key] = r
    assert rates['fit'].isdisjoint(rates['test'])
    assert len(cases) == 6000
    seen = set()
    with open("benchmark_results/scores.csv") as f:
        for r in DictReader(f):
            b, p, method = r['band'], r['panel'], r['policy']
            assert method in POLICIES and (b,p,method) not in seen
            seen.add((b,p,method))
            steps = r['probes'].split()
            keys = [x[:2] for x in steps]
            assert len(set(keys)) == len(keys)
            assert sum(1 if x[1]=='L' else 3 for x in keys) == int(r['spent']) <= 4
            for edge, load, _, result in steps:
                assert cases[b,p,edge][load] == result
            if method == 'adaptive':
                paths[b][tuple(keys)] += 1
            loss = 0
            for e in '1234':
                case = cases[b,p,e]
                y = int(case['future'])
                loss += (float(r['p'+e])-y)**2 / 4
                if method == 'none':
                    groups[b, case['L']].append(y)
            assert isclose(loss, float(r['brier']), abs_tol=1e-12)
    assert len(seen) == 1500 * len(POLICIES)
    for b in BANDS:
        print(b, paths[b])
        for bit in '01':
            ys = groups[b,bit]
            print('Low broke', bit, 'Future failures', sum(ys), '/', len(ys))


if __name__ == '__main__':
    audit()
