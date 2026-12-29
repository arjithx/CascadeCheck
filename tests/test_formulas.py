"""Checks for the ideal binary-probe example and dependency existence."""
import itertools

import pytest

from formulas import budget_game, existence_gain, gains


def test_budget_game():
    case = budget_game()
    assert case["low_gain"] == pytest.approx(0.09)
    assert case["high_gain"] == pytest.approx(0.24)
    assert case["rho_squared"] == pytest.approx(0.375)
    assert case["high_given_low"] == 1
    assert case["high_given_no_low"] == pytest.approx(0.25)
    assert case["low_gain"] / case["low_cost"] > case["high_gain"] / case["high_cost"]
    assert case["high_gain"] > case["low_gain"]
    assert case["budget"] - case["low_cost"] < case["high_cost"] <= case["budget"]


def test_gain_matches_direct_brier_risk_for_every_quarter_grid_distribution():
    for counts in itertools.product(range(5), repeat=4):
        if sum(counts) != 4:
            continue
        a, b, c, d = [n / 4 for n in counts]
        result = gains(a, b, c, d)
        p = a + b
        before = p * (1 - p) ** 2 + (1 - p) * p**2
        after = 0
        for hit, miss in ((a, d), (b, c)):
            if hit + miss:
                forecast = hit / (hit + miss)
                after += hit * (1 - forecast) ** 2 + miss * forecast**2
        assert result["low_gain"] == pytest.approx(before - after)
        assert result["high_gain"] == pytest.approx(before)
        if 0 < a + d < 1 and 0 < p < 1:
            assert result["rho_squared"] * before == pytest.approx(result["low_gain"])
        else:
            assert result["rho_squared"] is None


def test_existence_gain_matches_posterior_movement():
    for r in (0, 0.3, 0.5, 1):
        for p in (0, 0.4, 1):
            direct = r * (p - r * p) ** 2 + (1 - r) * (0 - r * p) ** 2
            assert existence_gain(r, p) == pytest.approx(direct)


@pytest.mark.parametrize("cells", [(0.3, 0.1, 0.2), (-0.1, 0.3, 0.8), (float("nan"), 0, 1)])
def test_invalid_probabilities(cells):
    with pytest.raises(ValueError):
        gains(*cells)
    with pytest.raises(ValueError):
        existence_gain(1.1, 0.5)
