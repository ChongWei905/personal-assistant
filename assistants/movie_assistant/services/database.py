"""
SQLite 数据库服务
处理自选股票、缓存、用户认证、待看列表等数据库操作
"""

import os
import re
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import sys

# 添加父目录到路径
sys.path.insert(0, str(Path(__file__).parent.parent))

try:
    from config import load_config
    config = load_config()
except ImportError:
    config = {"database": {}}


def _normalize_sql(sql: str) -> str:
    """将旧 SQL 方言兼容转换为 SQLite 可执行语法。"""
    normalized = sql
    normalized = normalized.replace("%s", "?")
    normalized = re.sub(r"\bNOW\(\)", "CURRENT_TIMESTAMP", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\bRAND\(\)", "RANDOM()", normalized, flags=re.IGNORECASE)
    return normalized


class SQLiteCursorWrapper:
    """兼容旧代码风格调用的 sqlite cursor 包装器。"""

    def __init__(self, cursor: sqlite3.Cursor):
        self._cursor = cursor

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        self._cursor.close()

    def execute(self, sql: str, params=None):
        if params is None:
            params = ()
        self._cursor.execute(_normalize_sql(sql), params)
        return self

    def executemany(self, sql: str, seq_of_params):
        self._cursor.executemany(_normalize_sql(sql), seq_of_params)
        return self

    def fetchone(self):
        row = self._cursor.fetchone()
        return dict(row) if row is not None else None

    def fetchall(self):
        return [dict(row) for row in self._cursor.fetchall()]

    @property
    def rowcount(self) -> int:
        return self._cursor.rowcount

    @property
    def lastrowid(self) -> int:
        return self._cursor.lastrowid


class SQLiteConnectionWrapper:
    """连接包装器，保持 `with conn.cursor()` 的调用方式。"""

    def __init__(self, conn: sqlite3.Connection):
        self._conn = conn

    def cursor(self) -> SQLiteCursorWrapper:
        return SQLiteCursorWrapper(self._conn.cursor())

    def commit(self):
        self._conn.commit()

    def rollback(self):
        self._conn.rollback()

    def close(self):
        self._conn.close()


class DatabaseService:
    """数据库服务类（SQLite 版本）。"""

    def __init__(self):
        if isinstance(config, dict):
            self.db_config = config.get("database", {})
        else:
            self.db_config = config["database"]

        backend_dir = Path(__file__).resolve().parent.parent
        default_path = backend_dir / "data" / "nemo_assistant.db"

        env_db_path = os.getenv("SQLITE_DB_PATH")
        config_db_path = self.db_config.get("sqlite_path") or self.db_config.get("path")
        raw_path = env_db_path or config_db_path
        if raw_path:
            candidate = Path(raw_path)
            if not candidate.is_absolute():
                candidate = backend_dir / candidate
            self.sqlite_path = candidate
        else:
            self.sqlite_path = default_path
        self.sqlite_path.parent.mkdir(parents=True, exist_ok=True)

    @contextmanager
    def get_connection(self):
        """获取 SQLite 连接。"""
        conn = sqlite3.connect(
            self.sqlite_path,
            timeout=30,
            detect_types=sqlite3.PARSE_DECLTYPES | sqlite3.PARSE_COLNAMES,
            check_same_thread=False,
        )
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA journal_mode = WAL")

        wrapped = SQLiteConnectionWrapper(conn)
        try:
            yield wrapped
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    @staticmethod
    def _safe_float(value: Any, default: float = 0.0) -> float:
        if value is None:
            return default
        if isinstance(value, (int, float)):
            return float(value)
        text = str(value).replace("+", "").replace("%", "").replace(",", "").strip()
        if text in {"", "--"}:
            return default
        try:
            return float(text)
        except Exception:
            return default

    @staticmethod
    def _to_date_str(value: Any) -> Optional[str]:
        if value is None:
            return None
        if isinstance(value, datetime):
            return value.date().isoformat()
        if isinstance(value, date):
            return value.isoformat()
        raw = str(value)
        if "T" in raw:
            raw = raw.split("T", 1)[0]
        if " " in raw:
            raw = raw.split(" ", 1)[0]
        return raw

    @staticmethod
    def _to_datetime_str(value: Any) -> Optional[str]:
        if value is None:
            return None
        if isinstance(value, datetime):
            return value.strftime("%Y-%m-%d %H:%M:%S")
        if isinstance(value, date):
            return datetime.combine(value, datetime.min.time()).strftime("%Y-%m-%d %H:%M:%S")
        return str(value)

    @staticmethod
    def _ensure_datetime(value: Any) -> Optional[datetime]:
        if value is None or isinstance(value, datetime):
            return value
        if isinstance(value, date):
            return datetime.combine(value, datetime.min.time())
        text = str(value).strip()
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d"):
            try:
                return datetime.strptime(text, fmt)
            except ValueError:
                continue
        return None

    # ========== 通用自选列表（支持股票/贵金属/汇率）==========

    def init_database(self):
        """初始化数据库表结构。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        CREATE TABLE IF NOT EXISTS watchlist (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            symbol TEXT NOT NULL UNIQUE,
                            symbol_name TEXT,
                            item_type TEXT DEFAULT 'stock',
                            display_name TEXT,
                            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                        )
                        """
                    )
                    cursor.execute("CREATE INDEX IF NOT EXISTS idx_watchlist_item_type ON watchlist(item_type)")

                    # 兼容旧表结构：补字段
                    cursor.execute("PRAGMA table_info(watchlist)")
                    columns = {row["name"] for row in cursor.fetchall()}
                    if "item_type" not in columns:
                        cursor.execute("ALTER TABLE watchlist ADD COLUMN item_type TEXT DEFAULT 'stock'")
                    if "display_name" not in columns:
                        cursor.execute("ALTER TABLE watchlist ADD COLUMN display_name TEXT")
                    cursor.execute(
                        """
                        UPDATE watchlist
                        SET item_type = COALESCE(item_type, 'stock'),
                            display_name = COALESCE(display_name, symbol_name, symbol)
                        """
                    )

                    cursor.execute(
                        """
                        CREATE TABLE IF NOT EXISTS stock_history_cache (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            symbol TEXT NOT NULL,
                            period TEXT NOT NULL,
                            trade_date DATE NOT NULL,
                            open_price REAL,
                            high_price REAL,
                            low_price REAL,
                            close_price REAL,
                            volume INTEGER,
                            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            UNIQUE(symbol, period, trade_date)
                        )
                        """
                    )
                    cursor.execute("CREATE INDEX IF NOT EXISTS idx_stock_history_symbol_period ON stock_history_cache(symbol, period)")

                    cursor.execute(
                        """
                        CREATE TABLE IF NOT EXISTS metal_history_cache (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            symbol TEXT NOT NULL,
                            period TEXT NOT NULL,
                            trade_date DATE NOT NULL,
                            price REAL,
                            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            UNIQUE(symbol, period, trade_date)
                        )
                        """
                    )
                    cursor.execute("CREATE INDEX IF NOT EXISTS idx_metal_history_symbol_period ON metal_history_cache(symbol, period)")

                    cursor.execute(
                        """
                        CREATE TABLE IF NOT EXISTS exchange_history_cache (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            symbol TEXT NOT NULL,
                            period TEXT NOT NULL,
                            trade_date DATE NOT NULL,
                            price REAL,
                            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            UNIQUE(symbol, period, trade_date)
                        )
                        """
                    )
                    cursor.execute("CREATE INDEX IF NOT EXISTS idx_exchange_history_symbol_period ON exchange_history_cache(symbol, period)")

                    cursor.execute(
                        """
                        CREATE TABLE IF NOT EXISTS exchange_rate_cache (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            symbol TEXT NOT NULL UNIQUE,
                            name TEXT,
                            price REAL,
                            change_amount REAL,
                            change_percent REAL,
                            update_time TEXT,
                            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                        )
                        """
                    )
                    cursor.execute("CREATE INDEX IF NOT EXISTS idx_exchange_rate_symbol ON exchange_rate_cache(symbol)")

                    cursor.execute(
                        """
                        CREATE TABLE IF NOT EXISTS users (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            username TEXT NOT NULL UNIQUE,
                            password_hash TEXT NOT NULL,
                            email TEXT,
                            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                        )
                        """
                    )
                    cursor.execute("CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)")

                    cursor.execute(
                        """
                        CREATE TABLE IF NOT EXISTS sessions (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            user_id INTEGER NOT NULL,
                            token TEXT NOT NULL UNIQUE,
                            expires_at TIMESTAMP NOT NULL,
                            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                        )
                        """
                    )
                    cursor.execute("CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token)")
                    cursor.execute("CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)")
                    cursor.execute(
                        """
                        CREATE TABLE IF NOT EXISTS external_user_map (
                            external_user_id TEXT PRIMARY KEY,
                            local_user_id INTEGER NOT NULL,
                            upstream TEXT DEFAULT 'hub',
                            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            FOREIGN KEY (local_user_id) REFERENCES users(id) ON DELETE CASCADE
                        )
                        """
                    )
                    cursor.execute(
                        "CREATE INDEX IF NOT EXISTS idx_external_user_map_local ON external_user_map(local_user_id)"
                    )

                    cursor.execute(
                        """
                        CREATE TABLE IF NOT EXISTS movie_watchlist (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            tmdb_id INTEGER NOT NULL,
                            media_type TEXT NOT NULL,
                            status TEXT DEFAULT 'watchlist',
                            rating REAL,
                            notes TEXT,
                            added_by INTEGER,
                            added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            watched_at TIMESTAMP NULL,
                            UNIQUE(tmdb_id, media_type),
                            FOREIGN KEY (added_by) REFERENCES users(id) ON DELETE SET NULL
                        )
                        """
                    )
                    cursor.execute("CREATE INDEX IF NOT EXISTS idx_movie_watchlist_status ON movie_watchlist(status)")
                    cursor.execute("CREATE INDEX IF NOT EXISTS idx_movie_watchlist_added_by ON movie_watchlist(added_by)")

                    conn.commit()
                    print(f"[数据库] SQLite 表结构检查完成: {self.sqlite_path}")
        except Exception as e:
            print(f"初始化数据库失败: {e}")
            import traceback
            traceback.print_exc()

    def get_watchlist(self) -> List[Dict[str, Any]]:
        """获取所有自选项目（股票/贵金属/汇率）。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT symbol, symbol_name, item_type, display_name
                    FROM watchlist
                    ORDER BY created_at DESC
                    """
                )
                return cursor.fetchall()

    def add_to_watchlist(self, symbol: str, symbol_name: str = None, item_type: str = 'stock', display_name: str = None) -> bool:
        """添加项目到自选。"""
        try:
            if not display_name:
                display_name = symbol_name or symbol

            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        INSERT INTO watchlist (symbol, symbol_name, item_type, display_name)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(symbol) DO UPDATE SET
                            symbol_name = excluded.symbol_name,
                            item_type = excluded.item_type,
                            display_name = excluded.display_name,
                            updated_at = CURRENT_TIMESTAMP
                        """,
                        (symbol, symbol_name, item_type, display_name),
                    )
            return True
        except Exception as e:
            print(f"添加自选失败: {e}")
            return False

    def remove_from_watchlist(self, symbol: str) -> bool:
        """从自选中删除项目。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("DELETE FROM watchlist WHERE symbol = ?", (symbol,))
            return True
        except Exception as e:
            print(f"删除自选失败: {e}")
            return False

    def clear_watchlist(self) -> bool:
        """清空自选列表。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("DELETE FROM watchlist")
            return True
        except Exception as e:
            print(f"清空自选失败: {e}")
            return False

    # ========== 自选股票相关（向后兼容）==========

    def get_watchlist_stocks(self) -> List[Dict[str, Any]]:
        """获取所有自选股票（仅股票类型）。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT symbol, symbol_name
                    FROM watchlist
                    WHERE item_type = 'stock'
                    ORDER BY created_at DESC
                    """
                )
                return cursor.fetchall()

    # ========== 历史数据缓存相关 ==========

    def get_cached_history(self, symbol: str, period: str) -> List[Dict[str, Any]]:
        """从缓存获取股票历史数据。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT trade_date, open_price, high_price, low_price, close_price, volume
                    FROM stock_history_cache
                    WHERE symbol = ? AND period = ?
                    ORDER BY trade_date ASC
                    """,
                    (symbol, period),
                )
                rows = cursor.fetchall()

                result = []
                for row in rows:
                    result.append({
                        "date": self._to_date_str(row.get("trade_date")),
                        "open": float(row["open_price"]) if row["open_price"] is not None else 0,
                        "high": float(row["high_price"]) if row["high_price"] is not None else 0,
                        "low": float(row["low_price"]) if row["low_price"] is not None else 0,
                        "close": float(row["close_price"]) if row["close_price"] is not None else 0,
                        "volume": int(row["volume"]) if row["volume"] is not None else 0,
                    })
                return result

    def cache_history(self, symbol: str, period: str, data: List[Dict[str, Any]]) -> bool:
        """缓存股票历史数据（分钟级不入库）。"""
        try:
            if data and ":" in str(data[0].get("date", "")):
                print(f"[跳过缓存] {symbol} ({period}): 分钟级数据不缓存到数据库")
                return True

            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        DELETE FROM stock_history_cache
                        WHERE symbol = ? AND period = ?
                        """,
                        (symbol, period),
                    )

                    if data:
                        values = []
                        for item in data:
                            values.append(
                                (
                                    symbol,
                                    period,
                                    self._to_date_str(item.get("date")),
                                    item.get("open"),
                                    item.get("high"),
                                    item.get("low"),
                                    item.get("close"),
                                    item.get("volume"),
                                )
                            )

                        cursor.executemany(
                            """
                            INSERT INTO stock_history_cache
                            (symbol, period, trade_date, open_price, high_price, low_price, close_price, volume)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            values,
                        )
            return True
        except Exception as e:
            print(f"缓存历史数据失败: {e}")
            import traceback
            traceback.print_exc()
            return False

    def get_cache_info(self, symbol: str = None) -> List[Dict[str, Any]]:
        """获取缓存信息。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                if symbol:
                    cursor.execute(
                        """
                        SELECT symbol, period,
                               MIN(trade_date) AS earliest_date,
                               MAX(trade_date) AS latest_date,
                               COUNT(*) AS record_count
                        FROM stock_history_cache
                        WHERE symbol = ?
                        GROUP BY symbol, period
                        ORDER BY symbol, period
                        """,
                        (symbol,),
                    )
                else:
                    cursor.execute(
                        """
                        SELECT symbol, period,
                               MIN(trade_date) AS earliest_date,
                               MAX(trade_date) AS latest_date,
                               COUNT(*) AS record_count
                        FROM stock_history_cache
                        GROUP BY symbol, period
                        ORDER BY symbol, period
                        """
                    )
                return cursor.fetchall()

    def clear_cache(self, symbol: str = None, period: str = None) -> bool:
        """清除股票缓存。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    sql = "DELETE FROM stock_history_cache WHERE 1=1"
                    params = []

                    if symbol:
                        sql += " AND symbol = ?"
                        params.append(symbol)

                    if period:
                        sql += " AND period = ?"
                        params.append(period)

                    cursor.execute(sql, params)
            return True
        except Exception as e:
            print(f"清除缓存失败: {e}")
            return False

    # ========== 贵金属历史数据缓存 ==========

    def get_metal_history(self, symbol: str, period: str) -> List[Dict[str, Any]]:
        """从缓存获取贵金属历史数据。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT trade_date, price
                    FROM metal_history_cache
                    WHERE symbol = ? AND period = ?
                    ORDER BY trade_date ASC
                    """,
                    (symbol, period),
                )
                rows = cursor.fetchall()

                return [
                    {
                        "date": self._to_date_str(row.get("trade_date")),
                        "close": float(row["price"]) if row["price"] is not None else 0,
                    }
                    for row in rows
                ]

    def cache_metal_history(self, symbol: str, period: str, data: List[Dict[str, Any]]) -> bool:
        """缓存贵金属历史数据。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        DELETE FROM metal_history_cache
                        WHERE symbol = ? AND period = ?
                        """,
                        (symbol, period),
                    )

                    if data:
                        values = []
                        for item in data:
                            values.append((symbol, period, self._to_date_str(item.get("date")), item.get("close")))

                        cursor.executemany(
                            """
                            INSERT INTO metal_history_cache (symbol, period, trade_date, price)
                            VALUES (?, ?, ?, ?)
                            """,
                            values,
                        )
            return True
        except Exception as e:
            print(f"缓存贵金属历史数据失败: {e}")
            import traceback
            traceback.print_exc()
            return False

    # ========== 汇率历史数据缓存 ==========

    def get_exchange_history(self, symbol: str, period: str) -> List[Dict[str, Any]]:
        """从缓存获取汇率历史数据。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT trade_date, price
                    FROM exchange_history_cache
                    WHERE symbol = ? AND period = ?
                    ORDER BY trade_date ASC
                    """,
                    (symbol, period),
                )
                rows = cursor.fetchall()

                return [
                    {
                        "date": self._to_date_str(row.get("trade_date")),
                        "close": float(row["price"]) if row["price"] is not None else 0,
                    }
                    for row in rows
                ]

    def cache_exchange_history(self, symbol: str, period: str, data: List[Dict[str, Any]]) -> bool:
        """缓存汇率历史数据。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        DELETE FROM exchange_history_cache
                        WHERE symbol = ? AND period = ?
                        """,
                        (symbol, period),
                    )

                    if data:
                        values = []
                        for item in data:
                            values.append((symbol, period, self._to_date_str(item.get("date")), item.get("close")))

                        cursor.executemany(
                            """
                            INSERT INTO exchange_history_cache (symbol, period, trade_date, price)
                            VALUES (?, ?, ?, ?)
                            """,
                            values,
                        )
            return True
        except Exception as e:
            print(f"缓存汇率历史数据失败: {e}")
            import traceback
            traceback.print_exc()
            return False

    # ========== 实时汇率缓存（后台任务更新）==========

    def get_cached_exchange_rates(self) -> List[Dict[str, Any]]:
        """获取缓存的实时汇率数据。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT symbol, name, price, change_amount, change_percent, update_time
                    FROM exchange_rate_cache
                    ORDER BY symbol
                    """
                )
                rows = cursor.fetchall()

                result = []
                for row in rows:
                    result.append(
                        {
                            "symbol": row["symbol"],
                            "name": row["name"],
                            "price": f"{float(row['price']):.4f}" if row["price"] is not None else "0.0000",
                            "change": f"{float(row['change_amount']):+.4f}" if row["change_amount"] is not None else "+0.0000",
                            "changePercent": f"{float(row['change_percent']):+.2f}%" if row["change_percent"] is not None else "+0.00%",
                            "time": row["update_time"] or "--:--:--",
                        }
                    )
                return result

    def save_exchange_rate_cache(self, data: List[Dict[str, Any]]) -> bool:
        """保存实时汇率数据到缓存。"""
        try:
            if not data:
                return True

            values = []
            for item in data:
                values.append(
                    (
                        item.get("symbol"),
                        item.get("name"),
                        self._safe_float(item.get("price"), 0.0),
                        self._safe_float(item.get("change"), 0.0),
                        self._safe_float(item.get("changePercent"), 0.0),
                        item.get("time", "--:--:--"),
                    )
                )

            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.executemany(
                        """
                        INSERT INTO exchange_rate_cache (symbol, name, price, change_amount, change_percent, update_time)
                        VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT(symbol) DO UPDATE SET
                            name = excluded.name,
                            price = excluded.price,
                            change_amount = excluded.change_amount,
                            change_percent = excluded.change_percent,
                            update_time = excluded.update_time,
                            updated_at = CURRENT_TIMESTAMP
                        """,
                        values,
                    )
            print(f"[汇率缓存] 已更新 {len(values)} 条汇率数据")
            return True
        except Exception as e:
            print(f"保存汇率缓存失败: {e}")
            import traceback
            traceback.print_exc()
            return False

    def get_exchange_cache_age(self) -> Optional[int]:
        """获取汇率缓存年龄（秒）。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT (strftime('%s', 'now') - strftime('%s', updated_at)) AS age_seconds
                        FROM exchange_rate_cache
                        ORDER BY updated_at DESC
                        LIMIT 1
                        """
                    )
                    row = cursor.fetchone()
                    return int(row["age_seconds"]) if row and row.get("age_seconds") is not None else None
        except Exception as e:
            print(f"获取缓存年龄失败: {e}")
            return None

    # ========== 用户认证相关 ==========

    def create_user(self, username: str, password_hash: str, email: str = None) -> Optional[int]:
        """创建新用户，返回用户ID。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        INSERT INTO users (username, password_hash, email)
                        VALUES (?, ?, ?)
                        """,
                        (username, password_hash, email),
                    )
                    return cursor.lastrowid
        except Exception as e:
            print(f"创建用户失败: {e}")
            return None

    def get_user_by_username(self, username: str) -> Optional[Dict[str, Any]]:
        """根据用户名获取用户信息。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT id, username, password_hash, email, created_at, updated_at
                    FROM users
                    WHERE username = ?
                    """,
                    (username,),
                )
                return cursor.fetchone()

    def get_user_by_id(self, user_id: int) -> Optional[Dict[str, Any]]:
        """根据用户ID获取用户信息。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT id, username, email, created_at, updated_at
                    FROM users
                    WHERE id = ?
                    """,
                    (user_id,),
                )
                return cursor.fetchone()

    def ensure_external_user(self, external_user_id: int, username: str) -> Optional[int]:
        """
        确保上游用户可映射为本地 users.id。

        说明：
        - 不直接复用 external_user_id 作为本地主键，避免与历史本地用户冲突。
        - 使用 external_user_map 维护稳定映射关系。
        """
        try:
            ext_id = str(external_user_id)
            safe_name = (username or "").strip() or f"upstream_user_{ext_id}"
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT local_user_id
                        FROM external_user_map
                        WHERE external_user_id = ?
                        """,
                        (ext_id,),
                    )
                    mapping = cursor.fetchone()
                    if mapping:
                        local_user_id = int(mapping["local_user_id"])
                        cursor.execute("SELECT id FROM users WHERE id = ?", (local_user_id,))
                        if cursor.fetchone():
                            return local_user_id
                        cursor.execute("DELETE FROM external_user_map WHERE external_user_id = ?", (ext_id,))

                    cursor.execute("SELECT id FROM users WHERE username = ?", (safe_name,))
                    existing_user = cursor.fetchone()
                    if existing_user:
                        local_user_id = int(existing_user["id"])
                    else:
                        candidate = safe_name
                        suffix = 1
                        while True:
                            cursor.execute("SELECT 1 FROM users WHERE username = ?", (candidate,))
                            if not cursor.fetchone():
                                break
                            suffix += 1
                            candidate = f"{safe_name}_{suffix}"

                        cursor.execute(
                            """
                            INSERT INTO users (username, password_hash, email)
                            VALUES (?, ?, NULL)
                            """,
                            (candidate, "__external_auth__"),
                        )
                        local_user_id = int(cursor.lastrowid)

                    cursor.execute(
                        """
                        INSERT INTO external_user_map (external_user_id, local_user_id, upstream, updated_at)
                        VALUES (?, ?, 'hub', CURRENT_TIMESTAMP)
                        ON CONFLICT(external_user_id) DO UPDATE SET
                          local_user_id = excluded.local_user_id,
                          updated_at = CURRENT_TIMESTAMP
                        """,
                        (ext_id, local_user_id),
                    )
                    return local_user_id
        except Exception as e:
            print(f"同步上游用户失败: {e}")
            return None

    def create_session(self, user_id: int, token: str, expires_at: datetime) -> bool:
        """创建会话。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        INSERT INTO sessions (user_id, token, expires_at)
                        VALUES (?, ?, ?)
                        """,
                        (user_id, token, self._to_datetime_str(expires_at)),
                    )
            return True
        except Exception as e:
            print(f"创建会话失败: {e}")
            return False

    def get_session_by_token(self, token: str) -> Optional[Dict[str, Any]]:
        """根据 token 获取会话信息。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT s.id, s.user_id, s.token, s.expires_at, s.created_at,
                           u.username, u.email
                    FROM sessions s
                    JOIN users u ON s.user_id = u.id
                    WHERE s.token = ? AND datetime(s.expires_at) > datetime('now')
                    """,
                    (token,),
                )
                return cursor.fetchone()

    def delete_session(self, token: str) -> bool:
        """删除会话。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("DELETE FROM sessions WHERE token = ?", (token,))
            return True
        except Exception as e:
            print(f"删除会话失败: {e}")
            return False

    def cleanup_expired_sessions(self) -> int:
        """清理过期会话，返回清理数量。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')")
                    return cursor.rowcount
        except Exception as e:
            print(f"清理过期会话失败: {e}")
            return 0

    # ========== 待看列表相关（全局共享 - 影视作品）==========

    def add_to_movie_watchlist(self, user_id: int, tmdb_id: int, media_type: str, status: str = 'watchlist') -> Optional[int]:
        """添加到全局待看列表。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        INSERT INTO movie_watchlist (tmdb_id, media_type, status, added_by)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(tmdb_id, media_type) DO UPDATE SET
                            status = excluded.status,
                            updated_at = CURRENT_TIMESTAMP
                        """,
                        (tmdb_id, media_type, status, user_id),
                    )
                    cursor.execute(
                        """
                        SELECT id FROM movie_watchlist
                        WHERE tmdb_id = ? AND media_type = ?
                        """,
                        (tmdb_id, media_type),
                    )
                    row = cursor.fetchone()
                    return row["id"] if row else None
        except Exception as e:
            print(f"添加到待看列表失败: {e}")
            return None

    def get_movie_watchlist(self, status: str = None) -> List[Dict[str, Any]]:
        """获取全局待看列表。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                if status:
                    cursor.execute(
                        """
                        SELECT id, tmdb_id, media_type, status, rating, notes, added_by, added_at, updated_at, watched_at
                        FROM movie_watchlist
                        WHERE status = ?
                        ORDER BY added_at DESC
                        """,
                        (status,),
                    )
                else:
                    cursor.execute(
                        """
                        SELECT id, tmdb_id, media_type, status, rating, notes, added_by, added_at, updated_at, watched_at
                        FROM movie_watchlist
                        ORDER BY added_at DESC
                        """
                    )
                rows = cursor.fetchall()
                for row in rows:
                    row["added_at"] = self._ensure_datetime(row.get("added_at"))
                    row["updated_at"] = self._ensure_datetime(row.get("updated_at"))
                    row["watched_at"] = self._ensure_datetime(row.get("watched_at"))
                return rows

    def get_watchlist_item_by_id(self, watchlist_id: int) -> Optional[Dict[str, Any]]:
        """根据 ID 获取待看列表项。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT id, tmdb_id, media_type, status, rating, notes, added_by
                    FROM movie_watchlist
                    WHERE id = ?
                    """,
                    (watchlist_id,),
                )
                return cursor.fetchone()

    def update_movie_watchlist_item(self, watchlist_id: int, **updates) -> bool:
        """更新待看列表项。"""
        try:
            valid_fields = {"status", "rating", "notes", "watched_at"}
            update_fields = {k: v for k, v in updates.items() if k in valid_fields and v is not None}
            if not update_fields:
                return False

            if "watched_at" in update_fields:
                update_fields["watched_at"] = self._to_datetime_str(update_fields["watched_at"])

            set_clause = ", ".join([f"{field} = ?" for field in update_fields.keys()])
            set_clause = f"{set_clause}, updated_at = CURRENT_TIMESTAMP"
            values = list(update_fields.values()) + [watchlist_id]

            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        f"""
                        UPDATE movie_watchlist
                        SET {set_clause}
                        WHERE id = ?
                        """,
                        values,
                    )
                    return cursor.rowcount > 0
        except Exception as e:
            print(f"更新待看列表项失败: {e}")
            return False

    def delete_movie_watchlist_item(self, watchlist_id: int) -> bool:
        """删除待看列表项。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("DELETE FROM movie_watchlist WHERE id = ?", (watchlist_id,))
                    return cursor.rowcount > 0
        except Exception as e:
            print(f"删除待看列表项失败: {e}")
            return False

    def is_in_movie_watchlist(self, tmdb_id: int, media_type: str) -> Optional[Dict[str, Any]]:
        """检查作品是否已在待看列表中。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT id, tmdb_id, media_type, status
                    FROM movie_watchlist
                    WHERE tmdb_id = ? AND media_type = ?
                    """,
                    (tmdb_id, media_type),
                )
                return cursor.fetchone()

    def get_movie_watchlist_count(self) -> Dict[str, int]:
        """获取全局待看列表数量统计。"""
        with self.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT status, COUNT(*) AS count
                    FROM movie_watchlist
                    GROUP BY status
                    """
                )
                rows = cursor.fetchall()

                result = {"total": 0, "watchlist": 0, "watched": 0}
                for row in rows:
                    status = row["status"]
                    count = int(row["count"])
                    result[status] = count
                    result["total"] += count
                return result

    def test_connection(self) -> bool:
        """测试数据库连接。"""
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("SELECT 1")
                    return True
        except Exception as e:
            print(f"数据库连接失败: {e}")
            return False


# 创建全局实例
db_service = DatabaseService()
