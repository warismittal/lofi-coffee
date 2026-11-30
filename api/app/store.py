"""SQLite persistence: listeners, their brains and their libraries."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
import uuid
from pathlib import Path

from engine.brain import Brain

DB_PATH = Path(os.environ.get("LOFI_DB", Path(__file__).resolve().parents[1] / "data" / "lofi.db"))
_lock = threading.Lock()


def _conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DB_PATH, check_same_thread=False)
    c.row_factory = sqlite3.Row
    return c


def init() -> None:
    with _lock, _conn() as c:
        c.executescript(
            """
            create table if not exists users (
                id text primary key,
                name text not null,
                created real not null,
                brain text,
                library text
            );
            create table if not exists events (
                id integer primary key autoincrement,
                user_id text not null,
                track_id text not null,
                type text not null,
                position real,
                ctx text,
                ts real not null
            );
            create index if not exists events_user on events(user_id, ts);
            """
        )


def create_user(name: str) -> dict:
    uid = uuid.uuid4().hex[:16]
    lib = {"likes": [], "playlists": [], "uploads": []}
    with _lock, _conn() as c:
        c.execute("insert into users(id, name, created, brain, library) values (?,?,?,?,?)",
                  (uid, name, time.time(), json.dumps(Brain().to_dict()), json.dumps(lib)))
    return {"id": uid, "name": name}


def get_user(uid: str) -> dict | None:
    with _lock, _conn() as c:
        row = c.execute("select * from users where id = ?", (uid,)).fetchone()
    return dict(row) if row else None


def load_brain(uid: str) -> Brain:
    u = get_user(uid)
    return Brain.from_dict(json.loads(u["brain"])) if u and u["brain"] else Brain()


def save_brain(uid: str, brain: Brain) -> None:
    with _lock, _conn() as c:
        c.execute("update users set brain = ? where id = ?", (json.dumps(brain.to_dict()), uid))


def load_library(uid: str) -> dict:
    u = get_user(uid)
    lib = json.loads(u["library"]) if u and u["library"] else {}
    lib.setdefault("likes", [])
    lib.setdefault("playlists", [])
    lib.setdefault("uploads", [])
    return lib


def save_library(uid: str, lib: dict) -> None:
    with _lock, _conn() as c:
        c.execute("update users set library = ? where id = ?", (json.dumps(lib), uid))


def log_event(uid: str, track_id: str, typ: str, position: float, ctx: str) -> None:
    with _lock, _conn() as c:
        c.execute("insert into events(user_id, track_id, type, position, ctx, ts) values (?,?,?,?,?,?)",
                  (uid, track_id, typ, position, ctx, time.time()))
