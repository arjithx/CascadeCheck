"""SQLite persistence for a small public, anonymous simulation lab."""
from contextlib import contextmanager
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
from time import time

MAX_RUNS = 50_000
MAX_VERSIONS = 1_000

SCHEMA = """
CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL,
    rate INTEGER NOT NULL CHECK (rate BETWEEN 1 AND 60),
    workers INTEGER NOT NULL CHECK (workers BETWEEN 1 AND 8),
    retries INTEGER NOT NULL CHECK (retries BETWEEN 0 AND 3),
    fallback INTEGER NOT NULL CHECK (fallback IN (0,1)),
    seed INTEGER NOT NULL CHECK (seed BETWEEN 0 AND 2147483647),
    requests INTEGER NOT NULL CHECK (requests = rate * 10),
    healthy_errors INTEGER NOT NULL CHECK (healthy_errors BETWEEN 0 AND requests),
    fault_errors INTEGER NOT NULL CHECK (fault_errors BETWEEN 0 AND requests),
    healthy_error REAL NOT NULL CHECK (healthy_error BETWEEN 0 AND 1),
    fault_error REAL NOT NULL CHECK (fault_error BETWEEN 0 AND 1),
    healthy_queue_peak INTEGER NOT NULL CHECK (healthy_queue_peak BETWEEN 0 AND 8),
    fault_queue_peak INTEGER NOT NULL CHECK (fault_queue_peak BETWEEN 0 AND 8),
    healthy_rejected INTEGER NOT NULL,
    fault_rejected INTEGER NOT NULL,
    healthy_retries INTEGER NOT NULL,
    fault_retries INTEGER NOT NULL,
    healthy_mean_ms REAL NOT NULL,
    fault_mean_ms REAL NOT NULL,
    broke INTEGER NOT NULL CHECK (broke = (20 * (fault_errors - healthy_errors) >= requests))
);
CREATE INDEX IF NOT EXISTS settings ON runs (rate, workers, retries, fallback);
CREATE TABLE IF NOT EXISTS versions (
    id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL,
    rows INTEGER NOT NULL,
    metadata TEXT NOT NULL,
    artifact TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS quotas (
    category TEXT PRIMARY KEY,
    minute INTEGER NOT NULL,
    hits INTEGER NOT NULL
);
"""
INSERT_RUN = """
INSERT INTO runs (
    created_at,rate,workers,retries,fallback,seed,requests,healthy_errors,fault_errors,
    healthy_error,fault_error,healthy_queue_peak,fault_queue_peak,healthy_rejected,
    fault_rejected,healthy_retries,fault_retries,healthy_mean_ms,fault_mean_ms,broke
) VALUES (
    :created_at,:rate,:workers,:retries,:fallback,:seed,:requests,:healthy_errors,:fault_errors,
    :healthy_error,:fault_error,:healthy_queue_peak,:fault_queue_peak,:healthy_rejected,
    :fault_rejected,:healthy_retries,:fault_retries,:healthy_mean_ms,:fault_mean_ms,:broke
)
"""


class CapacityError(Exception):
    """The owner must archive data or raise the configured storage limit."""


def _timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _run(row):
    return dict(row) | {"broke": bool(row["broke"]), "fallback": bool(row["fallback"])}


def _metadata(row):
    return json.loads(row["metadata"]) | {"id": row["id"], "created_at": row["created_at"]}


class Store:
    def __init__(self, path):
        self.path = Path(path).expanduser().resolve()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.executescript(SCHEMA)

    @contextmanager
    def connection(self, *, write=False):
        conn = sqlite3.connect(self.path, timeout=5)
        conn.row_factory = sqlite3.Row
        try:
            with conn:
                if write:
                    conn.execute("BEGIN IMMEDIATE")
                yield conn
        finally:
            conn.close()

    def allow(self, category, limit):
        """One fixed-window counter per action, shared by all web workers.

        Counters carry no visitor identifiers. Blocked calls do not enlarge the table.
        """
        minute = int(time()) // 60
        with self.connection(write=True) as conn:
            updated = conn.execute("""
                INSERT INTO quotas (category,minute,hits) VALUES (?,?,1)
                ON CONFLICT(category) DO UPDATE SET
                  hits=CASE WHEN minute=excluded.minute THEN hits+1 ELSE 1 END,
                  minute=excluded.minute
                WHERE minute!=excluded.minute OR hits < ?
            """, (category, minute, limit))
            return updated.rowcount == 1

    def save_runs(self, runs):
        """Commit the entire batch atomically and return the first inserted ID."""
        now = _timestamp()
        with self.connection(write=True) as conn:
            existing = conn.execute("SELECT COUNT(*) FROM runs").fetchone()[0]
            if existing + len(runs) > MAX_RUNS:
                raise CapacityError("This dataset is full. Please contact the site owner.")
            conn.executemany(INSERT_RUN, (r | {"created_at": now} for r in runs))
            first = conn.execute("SELECT last_insert_rowid()").fetchone()[0] - len(runs) + 1
        return first, now

    def training_data(self):
        with self.connection() as conn:
            return [dict(r) for r in conn.execute(
                "SELECT rate,workers,retries,fallback,broke FROM runs ORDER BY id"
            )]

    def save_model(self, metadata, artifact):
        now = _timestamp()
        with self.connection(write=True) as conn:
            if conn.execute("SELECT COUNT(*) FROM versions").fetchone()[0] >= MAX_VERSIONS:
                raise CapacityError("The model archive is full. Please contact the site owner.")
            cursor = conn.execute("""
                INSERT INTO versions (created_at,rows,metadata,artifact) VALUES (?,?,?,?)
            """, (now, metadata["rows"], json.dumps(metadata, allow_nan=False),
                  json.dumps(artifact, allow_nan=False)))
            return metadata | {"id": cursor.lastrowid, "created_at": now}

    def model(self, version=None):
        with self.connection() as conn:
            if version is None:
                item = conn.execute("SELECT * FROM versions ORDER BY id DESC LIMIT 1").fetchone()
            else:
                item = conn.execute("SELECT * FROM versions WHERE id=?", (version,)).fetchone()
            return (_metadata(item), json.loads(item["artifact"])) if item else None

    def summary(self):
        with self.connection() as conn:
            conn.execute("BEGIN")
            total, broken = conn.execute("SELECT COUNT(*),coalesce(sum(broke),0) FROM runs").fetchone()
            unique = conn.execute("""
                SELECT COUNT(*) FROM (SELECT DISTINCT rate,workers,retries,fallback FROM runs)
            """).fetchone()[0]
            recent = [_run(r) for r in conn.execute("SELECT * FROM runs ORDER BY id DESC LIMIT 8")]
            latest = conn.execute("SELECT * FROM versions ORDER BY id DESC LIMIT 1").fetchone()
            versions = [dict(r) for r in conn.execute(
                "SELECT id,created_at,rows FROM versions ORDER BY id DESC"
            )]
        return dict(total=total, broken=broken, unique=unique, recent=recent, versions=versions,
                    latest=_metadata(latest) if latest else None)
