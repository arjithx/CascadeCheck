from csv import DictReader
from pathlib import Path

import pytest

from benchmark import BANDS, POLICIES
from policy_lab import compare_cases


def test_archived_decisions_and_forecasts():
    path = Path(__file__).resolve().parents[1]/'benchmark_results'/'scores.csv'
    count = 0
    with path.open() as f:
        for row in DictReader(f):
            if row['policy'] not in POLICIES[:4]:
                continue
            lab = compare_cases(dict(band=row['band'], budget=4))
            case = lab['cases'][int(row['panel'])-1]
            result = case['results'][row['policy']]
            assert result['trace'] == row['probes']
            assert result['probabilities'] == [float(row[f'p{i}']) for i in range(1,5)]
            assert result['loss'] == float(row['brier'])
            count += 1
    assert count == 6000


def test_all_interactive_budgets():
    for band in BANDS:
        for budget in range(1,7):
            data = compare_cases(dict(band=band,budget=budget))
            assert len(data['cases']) == 500
            for case in data['cases']:
                for result in case['results'].values():
                    trace = result['trace'].split()
                    assert len({step[:2] for step in trace}) == len(trace)
                    assert sum(1 if 'L' in step else 3 for step in trace) == result['spent'] <= budget


def test_api(tmp_path, monkeypatch):
    monkeypatch.setenv('CASCADE_DB',str(tmp_path/'lab.db'))
    from app import create_app
    client = create_app().test_client()
    for bad in [True, 0, 7, 2.5, '4']:
        assert client.post('/api/compare',json=dict(band='light',budget=bad)).status_code == 400
    assert client.post('/api/compare',json=dict(band=[],budget=4)).status_code == 400
    assert client.post('/api/compare',json=dict(band='light',budget=4)).json['means']['adaptive'] == pytest.approx(.090669,abs=1e-6)
    assert client.get('/api/summary').json['total'] == 0


def test_live_fresh_shared_and_reproducible():
    from policy_lab import simulate_live
    params = dict(mode='live', band='moderate', budget=4)
    a, b = compare_cases(params), compare_cases(params)
    assert a['seed'] != b['seed'] and a['cases'] != b['cases']
    assert simulate_live('moderate', 4, a['seed']) == a
    assert len(a['cases']) == 25
    for case in a['cases']:
        probes = {}
        assert set(case['results']) == set(POLICIES[:4])
        for result in case['results'].values():
            for step in result['trace'].split():
                assert probes.setdefault(step[:2], step[-1]) == step[-1]
            assert result['spent'] == 4
            assert result['loss'] == pytest.approx(sum(
                (p-y)**2 for p,y in zip(result['probabilities'], case['future'])) / 4)
    with pytest.raises(ValueError):
        compare_cases(dict(params, mode='unknown'))
