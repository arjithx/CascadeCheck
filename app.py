"""CascadeCheck HTTP interface. The only simulation target is an in-memory queue."""
import logging
import os
from pathlib import Path
import sqlite3
from threading import Lock
from time import time
from urllib.parse import urlsplit

from flask import Flask, jsonify, request
from werkzeug.exceptions import HTTPException

from database import CapacityError, Store
from formulas import budget_game
from simulator import simulate, validate_settings, varied_tests

LIMITS = {"read": 360, "run": 120, "predict": 120, "train": 6, "batch": 5, "compare": 20}


def json_object(*, empty=False):
    if request.mimetype != "application/json":
        raise ValueError("Send a JSON object.")
    try:
        payload = request.get_json()
    except RecursionError as exc:
        raise ValueError("The request is too deeply nested.") from exc
    if not isinstance(payload, dict) or (empty and payload):
        raise ValueError("Check the experiment settings.")
    return payload


def create_app(config=None):
    app = Flask(__name__)
    app.config.from_mapping(
        DATABASE=os.environ.get("CASCADE_DB", str(Path(app.instance_path) / "cascade.sqlite3")),
        MAX_CONTENT_LENGTH=2048,
        LIMITS=LIMITS.copy(),
    )
    app.config.update(config or {})
    store = Store(app.config["DATABASE"])
    training_lock = Lock()

    @app.before_request
    def protect_api():
        if not request.path.startswith("/api/") or request.endpoint == "health":
            return
        category = request.endpoint if request.endpoint in LIMITS else "read"
        if not store.allow(category, app.config["LIMITS"][category]):
            return (jsonify(error="The shared lab is busy. Please try again in a minute."),
                    429, {"Retry-After": str(60 - int(time()) % 60)})
        if request.method == "POST":
            origin = request.headers.get("Origin")
            if (request.headers.get("Sec-Fetch-Site") in {"cross-site", "same-site"}
                    or (origin and urlsplit(origin).netloc.lower() != request.host.lower())):
                return jsonify(error="Open this lab directly to run a test."), 403

    @app.after_request
    def headers(response):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; "
            "form-action 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'"
        )
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(HTTPException)
    def http_failure(error):
        message = {400: "Invalid JSON.", 404: "Page or record unavailable.",
                   405: "Method unavailable.", 413: "The request is too large."}
        return jsonify(error=message.get(error.code, "Request failed.")), error.code

    @app.errorhandler(ValueError)
    def invalid(error):
        return jsonify(error=str(error)), 400

    @app.errorhandler(sqlite3.Error)
    def database_busy(_error):
        return jsonify(error="The shared database is unavailable. Please try again."), 503

    @app.errorhandler(CapacityError)
    def at_capacity(error):
        return jsonify(error=str(error)), 507

    @app.get("/")
    def home():
        return app.send_static_file("index.html")

    @app.get("/health")
    @app.get("/api/health")
    def health():
        with store.connection() as conn:
            conn.execute("SELECT id FROM runs LIMIT 1")
        return jsonify(status="ok")

    @app.post("/api/compare")
    def compare():
        from policy_lab import compare_cases
        return jsonify(compare_cases(json_object()))

    @app.get("/api/game")
    def game():
        return jsonify(budget_game())

    @app.get("/api/summary")
    def summary():
        return jsonify(store.summary())

    @app.post("/api/run")
    def run():
        result = simulate(json_object())
        row_id, created_at = store.save_runs([result])
        return jsonify(run=result | {"id": row_id, "created_at": created_at})

    @app.post("/api/batch")
    def batch():
        json_object(empty=True)
        rows = varied_tests()
        store.save_runs(rows)
        return jsonify(added=len(rows), broken=sum(row["broke"] for row in rows))

    @app.post("/api/train")
    def train():
        json_object(empty=True)
        if not training_lock.acquire(blocking=False):
            return jsonify(error="A model is training. Please retry shortly."), 409
        try:
            import model
            metadata, artifact = model.train(store.training_data())
            return jsonify(store.save_model(metadata, artifact))
        finally:
            training_lock.release()

    @app.get("/api/models/<int:version>")
    def get_model(version):
        item = store.model(version) if 0 < version <= 2**31 - 1 else None
        if item is None:
            return jsonify(error="This model version is unavailable."), 404
        return jsonify(item[0])

    @app.post("/api/predict")
    def predict():
        payload = json_object()
        version = payload.pop("version", None)
        if version is not None and (type(version) is not int or not 1 <= version <= 2**31 - 1):
            raise ValueError("Choose a valid model version.")
        settings = validate_settings(payload)
        item = store.model(version)
        if item is None:
            return jsonify(error="Train a model or select an existing version first."), 404
        import model
        metadata, artifact = item
        return jsonify(version=metadata["id"], **model.predict(artifact, settings))

    return app


app = create_app()

if __name__ == "__main__":
    logging.getLogger("werkzeug").setLevel(logging.ERROR)
    port = int(os.getenv("PORT", "5000"))
    print(f"Open http://127.0.0.1:{port}/", flush=True)
    app.run(host="127.0.0.1", port=port, debug=False)
