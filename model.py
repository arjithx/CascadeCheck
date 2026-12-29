"""Grouped evaluation, portable estimators and standard uncertainty sampling."""
from hashlib import sha256
from itertools import product
from math import exp, fsum

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

from simulator import INPUT_BOUNDS, SETTING_KEYS

FEATURES = SETTING_KEYS
MIN_ROWS = 40
MIN_GROUPS = 16
MIN_TRAIN_GROUPS = 10
MIN_TEST_GROUPS = 3


def settings_key(row):
    """All repetitions of an input share a partition, including different seeds."""
    return tuple(int(row[key]) for key in FEATURES)


def is_holdout(key):
    """Stable 1-in-5 assignment independent of sample order and outcomes."""
    token = ",".join(map(str, key)).encode("ascii")
    return int.from_bytes(sha256(token).digest()[:8], "big") % 5 == 0


def split(rows):
    """Return disjoint lists of training and test observations."""
    train_rows, test_rows = [], []
    for row in rows:
        (test_rows if is_holdout(settings_key(row)) else train_rows).append(row)
    return train_rows, test_rows


def metrics(labels, probabilities):
    """Matrix rows are actual 0,1. Columns are predicted 0,1. A tie predicts 1."""
    if not labels:
        raise ValueError("At least one held-out observation is required.")
    matrix = [[0, 0], [0, 0]]
    losses = []
    for label, probability in zip(labels, probabilities, strict=True):
        if label not in (0, 1) or not 0 <= probability <= 1:
            raise ValueError("Expected binary labels and probabilities in [0, 1].")
        matrix[int(label)][int(probability >= 0.5)] += 1
        losses.append((probability - label) ** 2)
    return {
        "count": len(labels),
        "accuracy": (matrix[0][0] + matrix[1][1]) / len(labels),
        "brier": fsum(losses) / len(labels),
        "confusion": matrix,
    }


def _fit(rows):
    x = np.array([settings_key(row) for row in rows], dtype=float)
    y = np.array([int(row["broke"]) for row in rows], dtype=int)
    scaler = StandardScaler()
    logistic = LogisticRegression(max_iter=400).fit(scaler.fit_transform(x), y)
    tree = DecisionTreeClassifier(max_depth=4, min_samples_leaf=3, random_state=42)
    tree.fit(x, y)
    nodes = tree.tree_
    # scikit-learn releases differ in whether values are fractions or counts.
    # Normalising each node converts either representation to P(broke).
    counts = nodes.value[:, 0, :]
    positives = counts[:, 1] / counts.sum(axis=1)
    return {
        "format": 1,
        "features": list(FEATURES),
        "logistic": {
            "mean": scaler.mean_.tolist(),
            "scale": scaler.scale_.tolist(),
            "coefficients": logistic.coef_[0].tolist(),
            "intercept": float(logistic.intercept_[0]),
        },
        "tree": {
            "feature": nodes.feature.tolist(),
            "threshold": nodes.threshold.tolist(),
            "left": nodes.children_left.tolist(),
            "right": nodes.children_right.tolist(),
            "probability": positives.tolist(),
        },
        "baseline": int(y.sum() * 2 > len(y)),
    }


def _logit(params, key):
    score = params["intercept"] + fsum(
        weight * ((value - mean) / scale)
        for value, weight, mean, scale in zip(
            key, params["coefficients"], params["mean"], params["scale"], strict=True
        )
    )
    if score < 0:
        odds = exp(score)
        return odds / (1 + odds)
    return 1 / (1 + exp(-score))


def predict(artifact, settings):
    """Predict using the exact numeric parameters saved for this model version."""
    if artifact.get("format") != 1 or artifact["features"] != list(FEATURES):
        raise ValueError("Unsupported model version. Please retrain.")
    key = settings_key(settings)
    tree = artifact["tree"]
    node = 0
    while tree["left"][node] != -1:
        value = key[tree["feature"][node]]
        child = "left" if value <= tree["threshold"][node] else "right"
        node = tree[child][node]
    return {
        "logistic": _logit(artifact["logistic"], key),
        "tree": tree["probability"][node],
        "baseline": artifact["baseline"],
    }


def suggest(artifact, rows):
    """Query the untried training setting closest to P(broke)=0.5."""
    seen = {settings_key(row) for row in rows}
    ranges = [range(low, high + 1) for low, high in INPUT_BOUNDS.values()]
    candidates = product(*ranges, (0, 1))
    best = None
    gap = float("inf")
    for key in candidates:
        if key in seen or is_holdout(key):
            continue
        probability = _logit(artifact["logistic"], key)
        distance = abs(probability - 0.5)
        if distance < gap:
            gap = distance
            best = dict(zip(FEATURES, key), fallback=bool(key[3]), probability=probability)
    return best


def train(rows):
    """Fit only on training settings. Test rows enter scoring after the fit."""
    if len(rows) < MIN_ROWS:
        raise ValueError("Training needs at least 40 simulated runs. Run 100 varied tests first.")
    if len({row["broke"] for row in rows}) < 2:
        raise ValueError("Training needs both outcomes. Vary the workload and fallback setting.")
    training, test = split(rows)
    train_groups = len({settings_key(row) for row in training})
    test_groups = len({settings_key(row) for row in test})
    if train_groups + test_groups < MIN_GROUPS:
        raise ValueError("Training needs at least 16 distinct settings. Run 100 varied tests.")
    if train_groups < MIN_TRAIN_GROUPS or test_groups < MIN_TEST_GROUPS:
        raise ValueError("At least 10 training and 3 test settings are needed. Run more varied tests.")
    if len({row["broke"] for row in training}) < 2:
        raise ValueError("The training split needs both outcomes. Run more varied tests.")

    artifact = _fit(training)
    labels = [int(row["broke"]) for row in test]
    predictions = [predict(artifact, row) for row in test]
    scores = {
        name: metrics(labels, [prediction[name] for prediction in predictions])
        for name in ("logistic", "tree", "baseline")
    }
    metadata = {
        "rows": len(rows),
        "train_rows": len(training),
        "test_rows": len(test),
        "groups": train_groups + test_groups,
        "train_groups": train_groups,
        "test_groups": test_groups,
        "metrics": scores,
        "method": "Logistic regression",
        "suggestion": suggest(artifact, rows),
    }
    return metadata, artifact
