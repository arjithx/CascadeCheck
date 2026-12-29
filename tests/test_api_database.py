"""All integration tests use isolated, temporary SQLite files."""
from concurrent.futures import ThreadPoolExecutor
import json
import sqlite3

import pytest

import database
import simulator

EXAMPLE = dict(rate=12, workers=3, retries=1, fallback=True)


@pytest.fixture
def factory(tmp_path, monkeypatch):
    # Also isolate the WSGI app constructed the first time app.py is imported.
    path = tmp_path / "data" / "test.sqlite3"
    monkeypatch.setenv("CASCADE_DB", str(path))
    from app import create_app

    def make(**config):
        return create_app(dict(TESTING=True, DATABASE=path, **config))

    return make


def test_restart_preserves_seeded_inputs_and_conditions(factory):
    client = factory().test_client()
    assert client.get("/health").json["status"] == "ok"
    assert client.get("/api/summary").json["total"] == 0
    expected = client.post("/api/run", json=EXAMPLE).json["run"]
    assert expected["id"] == 1
    assert 0 <= expected["seed"] < 2**31
    other = factory().test_client()
    summary = other.get("/api/summary").json
    assert summary["total"] == summary["unique"] == 1
    assert summary["recent"] == [expected]
    replay = other.post("/api/run", json=EXAMPLE | {"seed": expected["seed"]}).json["run"]
    assert replay["id"] == 2
    for key in ("healthy_error", "fault_error", "broke", "seed"):
        assert replay[key] == expected[key]
    assert other.get("/api/summary").json["unique"] == 1


def test_batch_and_versioned_predictions_survive_restart(factory, monkeypatch):
    client = factory().test_client()
    assert client.post("/api/predict", json=EXAMPLE).status_code == 404
    assert client.post("/api/train", json={}).status_code == 400
    monkeypatch.setattr(simulator, "randbelow", lambda _: 42)
    batch = client.post("/api/batch", json={}).json
    assert batch["added"] == 100 and 0 < batch["broken"] < 100
    v1 = client.post("/api/train", json={}).json
    assert v1["rows"] == v1["train_rows"] + v1["test_rows"] == 100
    assert v1["id"] == 1 and v1["suggestion"] is not None
    old = client.post("/api/predict", json=EXAMPLE).json
    assert old["version"] == 1
    assert all(0 <= old[k] <= 1 for k in ("tree", "logistic", "baseline"))
    client.post("/api/run", json=EXAMPLE)
    v2 = client.post("/api/train", json={}).json
    other = factory().test_client()
    assert other.get("/api/models/1").json == v1
    assert other.get("/api/models/2").json == v2
    assert other.post("/api/predict", json=EXAMPLE | {"version": 1}).json == old
    assert other.post("/api/predict", json=EXAMPLE).json["version"] == 2
    summary = other.get("/api/summary").json
    assert summary["latest"] == v2
    assert [v["rows"] for v in summary["versions"]] == [101, 100]
    with database.Store(factory().config["DATABASE"]).connection() as conn:
        artifact = conn.execute("SELECT artifact FROM versions WHERE id=1").fetchone()[0]
    assert "tree" in json.loads(artifact)


def test_database_batch_rolls_back_and_limits_growth(tmp_path, monkeypatch):
    store = database.Store(tmp_path / "capacity.sqlite3")
    good = simulator.simulate(EXAMPLE | {"seed": 11})
    bad = good | {"broke": not good["broke"]}
    with pytest.raises(sqlite3.IntegrityError):
        store.save_runs([good, bad])
    assert store.summary()["total"] == 0
    monkeypatch.setattr(database, "MAX_RUNS", 1)
    store.save_runs([good])
    with pytest.raises(database.CapacityError):
        store.save_runs([good])
    assert store.summary()["total"] == 1


def test_concurrent_writes_and_global_quota(tmp_path, monkeypatch):
    store = database.Store(tmp_path / "shared.sqlite3")
    monkeypatch.setattr(database, "time", lambda: 60)
    def add(seed):
        if store.allow("run", 12):
            return store.save_runs([simulator.simulate(EXAMPLE | {"seed": seed})])[0]

    with ThreadPoolExecutor(max_workers=4) as workers:
        ids = list(workers.map(add, range(20)))
    assert sorted(i for i in ids if i is not None) == list(range(1, 13))
    assert store.summary()["total"] == 12
    monkeypatch.setattr(database, "time", lambda: 120)
    assert store.allow("run", 12)


def test_no_delete_cross_origin_unbounded_jobs_or_invalid_body(factory):
    client = factory().test_client()
    assert client.post("/api/batch", json={"n": 1_000_000}).status_code == 400
    assert client.post("/api/run", data="{}", content_type="text/plain").status_code == 400
    assert client.post("/api/run", json=EXAMPLE, headers={"Origin": "https://elsewhere.invalid"}).status_code == 403
    assert client.post("/api/run", json={"field": "x" * 2500}).status_code == 413
    assert client.post("/api/run", json=EXAMPLE | {"broke": True}).status_code == 400
    assert client.post("/api/predict", json=EXAMPLE | {"version": True}).status_code == 400
    assert client.delete("/api/run").status_code == 405
    assert client.delete("/api/reset").status_code == 404
    assert client.get("/api/summary").json["total"] == 0
    assert client.get("/api/game").json["low_gain"] == pytest.approx(0.09)


def test_shared_quota_works_across_app_instances(factory, monkeypatch):
    monkeypatch.setattr(database, "time", lambda: 60)
    from app import LIMITS
    limits = LIMITS | {"run": 1}
    one = factory(LIMITS=limits).test_client()
    two = factory(LIMITS=limits).test_client()
    assert one.post("/api/run", json=EXAMPLE).status_code == 200
    result = two.post("/api/run", json=EXAMPLE)
    assert result.status_code == 429 and result.headers.get("Retry-After")
    assert two.get("/api/summary").json["total"] == 1
