"""A bounded, paired queue experiment on Checkout and Payment.

This simulation advances virtual time in integer microseconds. No request
leaves this program. Each experiment begins with an empty Checkout queue.
"""
from dataclasses import dataclass
from heapq import heapreplace, heappop, heappush
from itertools import product
from random import Random
from secrets import randbelow

SECONDS = 10
SEED_MAX = 2**31 - 1
WAITING_CAPACITY = 8
DEADLINE_US = 500_000
PAYMENT_TIMEOUT_US = 50_000
RETRY_BACKOFF_US = 8_000
FALLBACK_US = 12_000
INPUT_BOUNDS = {"rate": (1, 60), "workers": (1, 8), "retries": (0, 3)}
SETTING_KEYS = (*INPUT_BOUNDS, "fallback")


def validate_settings(data, *, allow_seed=False):
    """Require actual JSON integers and booleans, including for 0, 1 and false."""
    allowed = set(SETTING_KEYS)
    if allow_seed:
        allowed.add("seed")
    if not isinstance(data, dict) or set(data) - allowed:
        raise ValueError("Choose only the listed test settings.")
    result = {}
    for key, (low, high) in INPUT_BOUNDS.items():
        v = data.get(key)
        if type(v) is not int or not low <= v <= high:
            raise ValueError(f"Enter an integer from {low} to {high} for {key}.")
        result[key] = v
    if type(data.get("fallback")) is not bool:
        raise ValueError("Set fallback to true or false.")
    result["fallback"] = data["fallback"]
    if allow_seed:
        seed = data["seed"] if "seed" in data else randbelow(SEED_MAX + 1)
        if type(seed) is not int or not 0 <= seed <= SEED_MAX:
            raise ValueError(f"Enter a seed from 0 to {SEED_MAX}.")
        result["seed"] = seed
    return result


def broke(healthy_errors, fault_errors, requests):
    """A five percentage point increase, with an exact integer comparison."""
    if requests <= 0 or not (0 <= healthy_errors <= requests and 0 <= fault_errors <= requests):
        raise ValueError("Error counts must fit the positive request count.")
    return 20 * (fault_errors - healthy_errors) >= requests


@dataclass(frozen=True)
class Request:
    arrival: int
    own_work: int
    payment_work: int


def workload(rate, seed):
    """Uniform arrival times conditional on an exact count over 10 seconds."""
    rng = Random(seed)
    times = sorted(rng.randrange(SECONDS * 1_000_000) for _ in range(rate * SECONDS))
    return tuple(Request(t, rng.randint(10_000, 25_000), rng.randint(10_000, 30_000))
                 for t in times)


def queue_run(schedule, workers, retries, fallback, *, failed):
    """Reserve the earliest available worker in arrival order.

    Checkout holds its worker through each timeout, backoff and fallback.
    Work already admitted drains even if the client deadline is exceeded.
    """
    available = [0] * workers
    outstanding = []
    rejected = errors = peak = retried = elapsed = 0
    for request in schedule:
        now = request.arrival
        while outstanding and outstanding[0] <= now:
            heappop(outstanding)
        if len(outstanding) >= workers + WAITING_CAPACITY:
            errors += 1
            rejected += 1
            continue
        peak = max(peak, len(outstanding) + 1 - workers)
        starts = max(now, available[0])
        duration = request.own_work
        if failed:
            duration += (retries + 1) * PAYMENT_TIMEOUT_US + retries * RETRY_BACKOFF_US
            retried += retries
            if fallback:
                duration += FALLBACK_US
        else:
            duration += request.payment_work
        finish = starts + duration
        heapreplace(available, finish)
        heappush(outstanding, finish)
        elapsed += finish - now
        errors += int((failed and not fallback) or finish - now > DEADLINE_US)
    return {
        "errors": errors,
        "error": errors / len(schedule),
        "queue_peak": peak,
        "rejected": rejected,
        "retries": retried,
        "mean_ms": round(elapsed / (1000 * len(schedule)), 3),
    }


def simulate(payload):
    cfg = validate_settings(payload, allow_seed=True)
    schedule = workload(cfg["rate"], cfg["seed"])
    result = {**cfg, "requests": len(schedule)}
    for arm, failed in (("healthy", False), ("fault", True)):
        metrics = queue_run(schedule, cfg["workers"], cfg["retries"], cfg["fallback"],
                            failed=failed)
        result.update({f"{arm}_{k}": v for k, v in metrics.items()})
    result["broke"] = broke(result["healthy_errors"], result["fault_errors"], len(schedule))
    return result


def varied_tests():
    """Sample 25 different settings in each traffic-band and fallback cell."""
    rng = Random(randbelow(2**63))
    configs = []
    for rates, fallback in product((range(1, 31), range(31, 61)), (False, True)):
        candidates = list(product(rates, range(1, 9), range(4)))
        for rate, workers, retries in rng.sample(candidates, 25):
            configs.append(dict(rate=rate, workers=workers, retries=retries,
                                fallback=fallback, seed=rng.randint(0, SEED_MAX)))
    rng.shuffle(configs)
    return [simulate(cfg) for cfg in configs]
