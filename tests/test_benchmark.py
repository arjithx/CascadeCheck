from itertools import product
from random import Random

import pytest

from benchmark import BUDGET, N, POLICIES, Planner, sample


def test_adaptive_matches_exhaustive_and_can_redirect():
    rows = [(0,0,0)]*4 + [(1,0,0)]*3 + [(1,1,1)]*3
    m = Planner(rows, n=2)
    # Independent enumeration over complete possible worlds for two edges.
    def oracle(worlds, actions, left):
        ps = [sum(w[i][2] for w in worlds)/len(worlds) for i in (0,1)]
        best = sum(p*(1-p) for p in ps)/2
        for i,j in actions:
            cost = (1,3)[j]
            if cost <= left:
                branches = [[w for w in worlds if w[i][j]==b] for b in (0,1)]
                best = min(best, sum(len(g)*oracle(g, actions-{(i,j)}, left-cost)
                                     for g in branches if g)/len(worlds))
        return best
    assert m.value(m.initial,4,'adaptive') == pytest.approx(
        oracle(list(product(rows, repeat=2)), set(product(range(2),repeat=2)),4))
    assert m.choose(m.initial,4,'adaptive') == (0,0)
    for bit in (0,1):
        state = m.observe(m.initial,(0,0),bit)
        assert m.choose(state,3,'adaptive') == (1-bit,1)


def test_caps_and_no_repeats():
    m = Planner(list(product((0,1),repeat=3)))
    for policy in POLICIES:
        for seed in range(10):
            probs, spent, trace = m.run([(0,1)]*N,policy,Random(seed))
            keys = [a.split('=')[0] for a in trace.split()]
            assert len(keys)==len(set(keys))
            assert sum(1 if x.endswith('L') else 3 for x in keys)==spent<=BUDGET
            assert probs == [.5]*N


def test_separate_rates_and_replay():
    for held in (False,True):
        row = sample(Random(888),18,held)
        assert row == sample(Random(888),18,held)
        assert all(rate%2 == held for rate in row[1][:2])
