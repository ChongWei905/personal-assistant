from __future__ import annotations

import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from app.auth import hash_password
from app.config import settings


def get_conn(db_path: Path | None = None) -> sqlite3.Connection:
    path = db_path or settings.db_path
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    conn = get_conn()
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          display_name TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS modules (
          module_key TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          description TEXT,
          kind TEXT NOT NULL,
          service_base_url TEXT,
          frontend_url TEXT,
          is_enabled INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS module_grants (
          user_id INTEGER NOT NULL,
          module_key TEXT NOT NULL,
          PRIMARY KEY(user_id, module_key),
          FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY(module_key) REFERENCES modules(module_key) ON DELETE CASCADE
        );
        """
    )
    _seed_modules(conn)
    _bootstrap_users(conn)
    conn.commit()
    conn.close()


def _seed_modules(conn: sqlite3.Connection) -> None:
    now = datetime.now(UTC).isoformat()
    modules = [
        (
            "finance",
            "金融工具",
            "来自 movie_personal_assistant 的金融看盘与自选功能",
            "remote",
            "http://127.0.0.1:9000/api/finance",
            "http://127.0.0.1:9000/finance.html",
            1,
            now,
        ),
        (
            "movie",
            "影视助手",
            "通过 Hub 代理访问 movie_assistant 的影视检索、片单和偏好排序",
            "proxy",
            "/api/proxy/movie",
            None,
            1,
            now,
        ),
        (
            "account",
            "AI记账助手（开发中）",
            "桥接 account_personal_assistant 的 CLI 能力，后续替换为独立 API",
            "bridge",
            "/api/account",
            None,
            1,
            now,
        ),
    ]
    conn.executemany(
        """
        INSERT INTO modules(module_key, display_name, description, kind, service_base_url, frontend_url, is_enabled, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(module_key) DO UPDATE SET
          display_name=excluded.display_name,
          description=excluded.description,
          kind=excluded.kind,
          service_base_url=excluded.service_base_url,
          frontend_url=excluded.frontend_url,
          is_enabled=excluded.is_enabled,
          updated_at=excluded.updated_at
        """,
        modules,
    )


def _bootstrap_users(conn: sqlite3.Connection) -> None:
    now = datetime.now(UTC).isoformat()
    for row in settings.bootstrap_users():
        exists = conn.execute("SELECT 1 FROM users WHERE username = ?", (row["username"],)).fetchone()
        if exists:
            continue
        conn.execute(
            "INSERT INTO users(username, password_hash, display_name, created_at) VALUES (?, ?, ?, ?)",
            (
                row["username"],
                hash_password(row["password"]),
                row["display_name"],
                now,
            ),
        )

    user_rows = conn.execute("SELECT id FROM users").fetchall()
    module_rows = conn.execute("SELECT module_key FROM modules WHERE is_enabled = 1").fetchall()
    grants = [(int(u["id"]), str(m["module_key"])) for u in user_rows for m in module_rows]
    conn.executemany(
        "INSERT OR IGNORE INTO module_grants(user_id, module_key) VALUES (?, ?)",
        grants,
    )


def user_has_module(user_id: int, module_key: str) -> bool:
    conn = get_conn()
    row = conn.execute(
        """
        SELECT 1
        FROM module_grants g
        JOIN modules m ON m.module_key = g.module_key
        WHERE g.user_id = ? AND g.module_key = ? AND m.is_enabled = 1
        LIMIT 1
        """,
        (user_id, module_key),
    ).fetchone()
    conn.close()
    return row is not None
