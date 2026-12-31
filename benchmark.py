"""Budgeted probes of four independent Checkout → Payment configurations."""
import csv
from collections import Counter
from functools import cache
from pathlib import Path
from random import Random

import numpy as np

from simulator import simulate

SEED = 20261222
BUDGET = 4
COST = (1, 3)
N = 4
BANDS = {"light": 6, "moderate": 18, "elevated": 30}
POLICIES = ("adaptive", "random", "greedy", "high-first", "high-only", "low-only", "none")


def sample(rng, start, held_out):
    # Even and odd rates separate calibration and evaluation, including probes.
    low = start + 2 * rng.randrange(3) + int(held_out)
    high = 46 + 2 * rng.randrange(5) + int(held_out)
    config = dict(workers=rng.randint(2, 8), retries=rng.randint(0, 3),
                  fallback=rng.random() < .8)
    seeds = [rng.randrange(2**31) for _ in range(3)]
    bits = tuple(int(simulate(dict(config, rate=rate, seed=seed))["broke"])
                 for rate, seed in zip((low, high, high), seeds))
    return bits, (low, high, *config.values(), *seeds)


class Planner:
    """Fit the joint distribution of L, H and an independent future incident."""

    def __init__(self, rows, n=N):
        counts = Counter(rows)
        self.initial = ((-1, -1),) * n
        self.stats = {}
        for l in (-1, 0, 1):
            for h in (-1, 0, 1):
                match = [(row, w) for row, w in counts.items()
                         if l in (-1, row[0]) and h in (-1, row[1])]
                total = sum(w for row, w in match)
                if total:
                    self.stats[l, h] = tuple(sum(row[j]*w for row, w in match)/total
                                             for j in range(3))
                else:
                    self.stats[l, h] = self.stats[-1, -1]
        self.value = cache(self._value)

    def predict(self, state):
        return [self.stats[s][2] for s in state]

    def risk(self, state):
        return sum(p*(1-p) for p in self.predict(state))/len(state)

    @staticmethod
    def observe(state, action, bit):
        i, j = action
        updated = list(state[i])
        updated[j] = bit
        return state[:i] + (tuple(updated),) + state[i+1:]

    def options(self, state, budget):
        return [(i, j) for i, s in enumerate(state) for j in range(2)
                if s[j] == -1 and COST[j] <= budget]

    def expected(self, state, action, budget, policy=None):
        i, j = action
        p = self.stats[state[i]][j]
        def loss(bit):
            child = self.observe(state, action, bit)
            if policy is None:
                return self.risk(child)
            return self.value(child, budget-COST[j], policy)
        return (1-p)*loss(0) + p*loss(1)

    def gain(self, state, action):
        return self.risk(state) - self.expected(state, action, 0)

    def choose(self, state, budget, policy, rng=None):
        opts = self.options(state, budget)
        if policy in ("low-only", "high-only"):
            opts = [a for a in opts if a[1] == int(policy == "high-only")]
        if not opts or policy == "none":
            return None
        if policy == "random":
            return rng.choice(opts)
        if policy == "high-first" and any(j for i, j in opts):
            opts = [a for a in opts if a[1]]
        if policy == "adaptive":
            return min(opts, key=lambda a: round(self.expected(state, a, budget, policy), 13))
        if policy not in ("ratio", "absolute", "high-first", "high-only", "low-only"):
            raise ValueError(policy)
        return max(opts, key=lambda a: round(self.gain(state, a) /
                                            (COST[a[1]] if policy == "ratio" else 1), 13))

    def _value(self, state, budget, policy):
        action = self.choose(state, budget, policy)
        if action is None:
            return self.risk(state)
        return self.expected(state, action, budget, policy)

    def greedy(self, budget=BUDGET):
        return min(("ratio", "absolute"),
                   key=lambda p: self.value(self.initial, budget, p))

    def run(self, probes, policy, rng, limit=BUDGET):
        state, budget, trace = self.initial, limit, []
        if policy == "greedy":
            policy = self.greedy(limit)
        while (action := self.choose(state, budget, policy, rng)) is not None:
            i, j = action
            bit = probes[i][j]
            trace.append(f"{i+1}{'LH'[j]}={bit}")
            state = self.observe(state, action, bit)
            budget -= COST[j]
        return self.predict(state), limit-budget, " ".join(trace)


def interval(d, seed):
    rng = np.random.default_rng(seed)
    means = rng.choice(d, (5000, len(d))).mean(axis=1)
    return tuple(np.quantile(means, [.025, .975]))


def experiment(out, calibration=1600, panels=500):
    out.mkdir(exist_ok=True, parents=True)
    with (out/'workloads.csv').open('w', newline='') as wf, (out/'scores.csv').open('w', newline='') as sf:
        w, s = csv.writer(wf), csv.writer(sf)
        w.writerow('band split panel edge low high workers retries fallback seedL seedH seedFuture L H future'.split())
        s.writerow('band panel policy spent probes p1 p2 p3 p4 brier'.split())
        for k, (band, start) in enumerate(BANDS.items()):
            train, test, random = [Random(SEED+10*k+i) for i in range(3)]
            def draw(rng, held, panel, edge):
                bits, cfg = sample(rng, start, held)
                w.writerow([band, 'test' if held else 'fit', panel, edge, *cfg, *bits])
                return bits
            planner = Planner([draw(train, False, i+1, 1) for i in range(calibration)])
            losses = {p: [] for p in POLICIES}
            print(band, planner.greedy(), 'first', planner.choose(planner.initial, BUDGET, 'adaptive'))
            for i in range(1, panels+1):
                data = [draw(test, True, i, e+1) for e in range(N)]
                for policy in POLICIES:
                    pred, spent, trace = planner.run([r[:2] for r in data], policy, random)
                    score = sum((p-row[2])**2 for p, row in zip(pred, data))/N
                    losses[policy].append(score)
                    s.writerow([band, i, policy, spent, trace, *pred, score])
            for p in POLICIES:
                print(p, round(float(np.mean(losses[p])), 6))
            for base, candidate in [('none','low-only'), ('high-only','adaptive'), ('greedy','adaptive')]:
                diff = np.subtract(losses[base], losses[candidate])
                print(base, 'minus', candidate, *(round(float(x),6) for x in
                      (np.mean(diff), *interval(diff, SEED+k))))
            planner.value.cache_clear()


if __name__ == '__main__':
    experiment(Path('benchmark_results'))
