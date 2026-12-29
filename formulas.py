"""One-edge ideal probe formulas used in the budget lesson."""
from math import fsum, isclose, isfinite


def _probability(x):
    if not isfinite(x) or not 0 <= x <= 1:
        raise ValueError("Expected a probability in [0, 1].")


def gains(a, b, c, d=0.0):
    """Joint masses correspond to (low, high) outcomes 11, 01, 00 and 10."""
    for x in (a, b, c, d):
        _probability(x)
    if not isclose(fsum((a, b, c, d)), 1.0, abs_tol=1e-12, rel_tol=0):
        raise ValueError("Joint probability masses must sum to one.")
    # Summing complementary states avoids cancellation near probability one.
    u, v = a + d, b + c
    p, q = a + b, c + d
    high = p * q
    low = (a * c - b * d) ** 2 / (u * v) if u * v > 0 else 0.0
    return {
        "low_gain": low,
        "high_gain": high,
        "rho_squared": low / high if u * v * high > 0 else None,
        "high_given_low": a / u if u else None,
        "high_given_no_low": b / v if v else None,
    }


def existence_gain(exists, high_if_present):
    """Reduction in Brier loss from a perfect dependency existence check."""
    _probability(exists)
    _probability(high_if_present)
    return exists * (1 - exists) * high_if_present ** 2


def budget_game():
    """A low-load check leaves two units, insufficient for the high-load check."""
    return {**gains(0.2, 0.2, 0.6), "low_cost": 1, "high_cost": 3, "budget": 3}
