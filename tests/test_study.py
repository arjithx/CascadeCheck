"""Recompute the archived 300-run study's charts from its downloadable scores."""
import csv
from itertools import combinations
import json
from math import sqrt
from pathlib import Path
from statistics import NormalDist

import numpy as np
import pytest

STATIC = Path(__file__).resolve().parents[1] / 'static'
STUDY = json.loads((STATIC / 'study.json').read_text())
BANDS = ('light', 'moderate', 'elevated')
METHODS = ('adaptive', 'random', 'greedy', 'high-first')
TOL = 1e-12


def test_downloads_match_chart_data():
    strings = {'seed', 'band', 'first', 'policy', 'A', 'B'}
    for table, count in [('summary', 12), ('paired', 18), ('runs', 300)]:
        with (STATIC / 'study' / f'{table}.csv').open(newline='') as f:
            data = [{key: value if key in strings else json.loads(value)
                     for key, value in row.items()} for row in csv.DictReader(f)]
        assert len(data) == count
        assert data == STUDY[table]
    assert len({row['seed'] for row in STUDY['runs']}) == 300


def wilson(wins, n):
    z = NormalDist().inv_cdf(0.975)
    center = (wins + z**2 / 2) / (n + z**2)
    radius = z * sqrt(wins * (n-wins) / n + z**2 / 4) / (n + z**2)
    return center-radius, center+radius


@pytest.mark.parametrize('band', BANDS)
def test_study_statistics(band):
    runs = [r for r in STUDY['runs'] if r['band'] == band]
    assert [r['run'] for r in runs] == list(range(1, 101))
    summary = {r['policy']: r for r in STUDY['summary'] if r['band'] == band}
    pairs = {(r['A'], r['B']): r for r in STUDY['paired'] if r['band'] == band}
    assert set(pairs) == set(combinations(METHODS, 2))
    winners = []
    for r in runs:
        best = min(r[m] for m in METHODS)
        first = [m for m in METHODS if r[m] - best <= TOL]
        assert r['first'] == ' + '.join(first)
        winners.append(first)

    # Reuse the same resampled run IDs for all methods to preserve pairing.
    rng = np.random.default_rng(20261222 + BANDS.index(band))
    ids = rng.integers(0, len(runs), size=(20000, len(runs)))
    scores = {m: np.array([r[m] for r in runs]) for m in METHODS}
    for m in METHODS:
        s = summary[m]
        sole = winners.count([m])
        firsts = sum(m in group for group in winners)
        assert s['runs'] == len(runs)
        assert (s['first_including_ties'], s['sole'], s['tied']) == (firsts, sole, firsts-sole)
        assert s['first_rate'] == firsts / len(runs)
        for key, count in [('first', firsts), ('sole', sole)]:
            assert (s[key+'_lo'], s[key+'_hi']) == pytest.approx(wilson(count, len(runs)), abs=TOL)
        assert s['mean_brier'] == pytest.approx(scores[m].mean(), abs=TOL)
        bounds = np.percentile(scores[m][ids].mean(axis=1), [2.5, 97.5])
        assert (s['brier_lo'], s['brier_hi']) == pytest.approx(bounds, abs=TOL)

    for (a, b), pair in pairs.items():
        gap = scores[b] - scores[a]
        assert pair['A_better'] == (gap > TOL).sum()
        assert pair['B_better'] == (gap < -TOL).sum()
        assert pair['equal'] == (abs(gap) <= TOL).sum()
        assert pair['mean_B_minus_A'] == pytest.approx(gap.mean(), abs=TOL)
        bounds = np.percentile(gap[ids].mean(axis=1), [2.5, 97.5])
        assert (pair['lo'], pair['hi']) == pytest.approx(bounds, abs=TOL)
