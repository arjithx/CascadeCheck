"""Regression checks for grouped scoring, reproducibility and model storage."""
from itertools import product
import json
from random import Random

import numpy as np
import pytest
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

import model


def settings():
    for key in product(range(1, 61), range(1, 9), range(4), (False, True)):
        yield dict(zip(model.FEATURES, key))


def rows():
    examples = Random(14).sample(list(settings()), 100)
    return [
        {**item, "broke": (item["rate"] / item["workers"] > 5 or
                            (item["retries"] > 1 and not item["fallback"])), "seed": seed}
        for item in examples for seed in (111, 222)
    ]


def test_identical_settings_stay_together_across_reordering_and_retraining():
    original = rows()
    training, test = model.split(original)
    train_keys = {model.settings_key(r) for r in training}
    test_keys = {model.settings_key(r) for r in test}
    assert train_keys and test_keys and train_keys.isdisjoint(test_keys)
    assert len(train_keys) + len(test_keys) == 100
    extra = [{**row, "seed": 999, "broke": not row["broke"]} for row in original[::2]]
    more_train, more_test = model.split(original[::-1] + extra)
    assert train_keys == {model.settings_key(r) for r in more_train}
    assert test_keys == {model.settings_key(r) for r in more_test}


def test_test_labels_cannot_change_fit_or_suggestion():
    data = rows()
    a, fit = model.train(data)
    for row in data:
        if model.is_holdout(model.settings_key(row)):
            row["broke"] = not row["broke"]
    b, changed = model.train(data)
    assert fit == changed
    assert a["suggestion"] == b["suggestion"]
    assert a["metrics"] != b["metrics"]


def test_reloaded_artifact_matches_sklearn_and_heldout_metrics():
    data = rows()
    summary, fit = model.train(data)
    saved = json.loads(json.dumps(fit, allow_nan=False))
    json.dumps(summary, allow_nan=False)
    training, test = model.split(data)
    assert summary["rows"] == len(training) + len(test)
    assert summary["train_groups"] + summary["test_groups"] == summary["groups"] == 100
    x = np.array([model.settings_key(r) for r in training], dtype=float)
    y = np.array([int(r["broke"]) for r in training])
    x_test = np.array([model.settings_key(r) for r in test], dtype=float)
    scale = StandardScaler().fit(x)
    logit = LogisticRegression(max_iter=400).fit(scale.transform(x), y)
    tree = DecisionTreeClassifier(max_depth=4, min_samples_leaf=3, random_state=42).fit(x, y)
    expected = dict(
        logistic=logit.predict_proba(scale.transform(x_test))[:, 1],
        tree=tree.predict_proba(x_test)[:, 1],
        baseline=np.full(len(test), int(y.sum() > len(y) / 2)),
    )
    for name, probabilities in expected.items():
        actual = [model.predict(saved, r)[name] for r in test]
        assert actual == pytest.approx(probabilities)
        score = summary["metrics"][name]
        assert score["count"] == summary["test_rows"] == len(test)
        assert sum(map(sum, score["confusion"])) == len(test)
        labels = [int(row["broke"]) for row in test]
        assert score["accuracy"] == pytest.approx(np.mean((probabilities >= 0.5) == labels))
        assert score["brier"] == pytest.approx(np.mean((probabilities - labels) ** 2))


def test_uncertainty_sampling_returns_closest_unseen_training_setting():
    data = rows()
    summary, fit = model.train(data)
    suggestion = summary["suggestion"]
    seen = {model.settings_key(r) for r in data}
    assert model.settings_key(suggestion) not in seen
    assert not model.is_holdout(model.settings_key(suggestion))
    best_gap = min(
        abs(0.5 - model.predict(fit, item)["logistic"])
        for item in settings() if model.settings_key(item) not in seen
        and not model.is_holdout(model.settings_key(item))
    )
    assert abs(suggestion["probability"] - 0.5) == pytest.approx(best_gap)
    assert model.suggest(fit, list(settings())) is None


def test_minimum_data_and_single_class_guards():
    data = rows()
    with pytest.raises(ValueError, match="40"):
        model.train(data[:20])
    with pytest.raises(ValueError, match="both outcomes"):
        model.train([{**r, "broke": False} for r in data])
    with pytest.raises(ValueError, match="16 distinct"):
        model.train([{**data[0], "seed": i, "broke": i % 2} for i in range(60)])
    with pytest.raises(ValueError, match="training split"):
        model.train([{**r, "broke": model.is_holdout(model.settings_key(r))} for r in data])


def test_confusion_matrix_order_and_brier_score():
    scores = model.metrics([0, 0, 1, 1, 1], [0.1, 0.5, 0.1, 0.8, 0.9])
    assert scores["confusion"] == [[1, 1], [1, 2]]
    assert scores["accuracy"] == 3 / 5
    assert scores["brier"] == pytest.approx((0.01 + 0.25 + 0.81 + 0.04 + 0.01) / 5)
