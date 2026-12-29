"""Synthetic queue and paired observation checks."""
import pytest
import simulator as sim

SETTINGS = dict(rate=30, workers=3, retries=1, fallback=True, seed=2026)


def test_threshold_is_inclusive_without_rounding():
    assert sim.broke(7, 12, 100)
    assert sim.broke(0, 1, 20)
    assert not sim.broke(7, 11, 100)
    assert not sim.broke(0, 1, 21)
    assert not sim.broke(6, 3, 10)
    with pytest.raises(ValueError):
        sim.broke(0, 0, 0)


def test_same_arrivals_and_work_used_in_both_arms(monkeypatch):
    observed = []
    queue_run = sim.queue_run

    def capture(schedule, *args, **kwargs):
        observed.append(schedule)
        return queue_run(schedule, *args, **kwargs)

    monkeypatch.setattr(sim, "queue_run", capture)
    row = sim.simulate(SETTINGS)
    assert observed[0] is observed[1]
    assert len(observed[0]) == 300
    assert row == sim.simulate(SETTINGS)
    assert row["healthy_errors"] == 0 and row["fault_errors"] == 102
    assert row["fault_queue_peak"] == 8
    assert row["fault_retries"] == row["requests"] - row["fault_rejected"]
    assert row["broke"]
    assert not sim.simulate(SETTINGS | {"rate": 12})["broke"]


def test_immediate_admission_and_limited_queue():
    # One admitted worker + eight queue slots. A new arrival at the first
    # completion can use the slot which just opened up.
    arrival = sim.Request(0, 10_000, 10_000)
    jobs = [arrival] * 10 + [sim.Request(20_000, 10_000, 10_000)]
    row = sim.queue_run(jobs, workers=1, retries=0, fallback=True, failed=False)
    assert row["queue_peak"] == 8
    assert row["errors"] == row["rejected"] == 1
    assert row["retries"] == 0


def test_deadline_fallback_and_retry_time():
    req = sim.Request(0, 10_000, 10_000)
    failed = sim.queue_run([req], 1, 1, False, failed=True)
    fallback = sim.queue_run([req], 1, 1, True, failed=True)
    healthy = sim.queue_run([req], 1, 1, False, failed=False)
    assert failed["errors"] == 1 and failed["mean_ms"] == 118
    assert fallback["errors"] == 0 and fallback["mean_ms"] == 130
    assert healthy["errors"] == 0 and healthy["mean_ms"] == 20
    assert sim.queue_run([req] * 4, 1, 1, True, failed=True)["errors"] == 1


@pytest.mark.parametrize("bad", [
    {"rate": True}, {"rate": 61}, {"rate": 0}, {"workers": 1.0},
    {"workers": 9}, {"retries": 4}, {"fallback": 0}, {"fallback": "yes"},
    {"seed": -1}, {"seed": 2**31}, {"url": "unused"}, {"broke": True},
])
def test_bounds_and_unknown_inputs(bad):
    with pytest.raises(ValueError):
        sim.simulate(SETTINGS | bad)


def test_batch_is_varied_and_replayable(monkeypatch):
    monkeypatch.setattr(sim, "randbelow", lambda _: 11)
    samples = sim.varied_tests()
    assert len(samples) == len({tuple(s[k] for k in sim.SETTING_KEYS) for s in samples}) == 100
    assert {s["broke"] for s in samples} == {True, False}
    for row in samples:
        cfg = {k: row[k] for k in (*sim.SETTING_KEYS, "seed")}
        assert sim.simulate(cfg) == row
