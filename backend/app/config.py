from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

_backend_root = Path(__file__).resolve().parent.parent
load_dotenv(_backend_root / ".env")
load_dotenv()


def _resolve_path(raw: str) -> Path:
    p = Path(raw)
    if p.is_absolute():
        return p
    return (_backend_root / raw).resolve()


def _load_ports_config(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}
    if not isinstance(payload, dict):
        return {}
    return payload


def _from_ports(cfg: dict[str, Any], keys: tuple[str, ...], default: Any) -> Any:
    node: Any = cfg
    for key in keys:
        if not isinstance(node, dict) or key not in node:
            return default
        node = node[key]
    return node


ports_config_path = _resolve_path(os.getenv("PA_PORTS_CONFIG_PATH", "../config/service-ports.json"))
ports_config = _load_ports_config(ports_config_path)

default_hub_host = str(_from_ports(ports_config, ("hub", "backend", "host"), "0.0.0.0"))
default_hub_port = int(_from_ports(ports_config, ("hub", "backend", "port"), 9100))
default_movie_host = str(_from_ports(ports_config, ("assistants", "movie", "host"), "127.0.0.1"))
default_movie_port = int(_from_ports(ports_config, ("assistants", "movie", "port"), 9001))
default_movie_api_prefix = str(_from_ports(ports_config, ("assistants", "movie", "api_prefix"), "/api"))
if not default_movie_api_prefix.startswith("/"):
    default_movie_api_prefix = f"/{default_movie_api_prefix}"
default_movie_assistant_base_url = f"http://{default_movie_host}:{default_movie_port}{default_movie_api_prefix}"


@dataclass(frozen=True)
class Settings:
    app_name: str = os.getenv("PA_APP_NAME", "Personal Assistant Hub")
    app_version: str = os.getenv("PA_APP_VERSION", "0.1.0")
    host: str = os.getenv("PA_HOST", default_hub_host)
    port: int = int(os.getenv("PA_PORT", str(default_hub_port)))
    db_path: Path = _resolve_path(os.getenv("PA_DB_PATH", "../backend/data/hub.db"))
    frontend_dir: Path = _resolve_path(os.getenv("PA_FRONTEND_DIR", "../frontend"))
    session_ttl_days: int = int(os.getenv("PA_SESSION_TTL_DAYS", "30"))
    session_cookie_name: str = os.getenv("PA_SESSION_COOKIE_NAME", "pa_session")
    movie_assistant_base_url: str = os.getenv(
        "MOVIE_ASSISTANT_BASE_URL",
        default_movie_assistant_base_url,
    )
    account_assistant_path: Path = _resolve_path(
        os.getenv("ACCOUNT_ASSISTANT_PATH", "../../account_personal_assistant")
    )

    bootstrap_users_json: str = os.getenv(
        "PA_BOOTSTRAP_USERS",
        '[{"username":"nemo","password":"change-me-1","display_name":"Nemo"},'
        '{"username":"partner","password":"change-me-2","display_name":"Partner"}]',
    )

    def bootstrap_users(self) -> list[dict[str, str]]:
        try:
            payload = json.loads(self.bootstrap_users_json)
        except json.JSONDecodeError:
            return []
        if not isinstance(payload, list):
            return []
        users: list[dict[str, str]] = []
        for row in payload:
            if not isinstance(row, dict):
                continue
            username = str(row.get("username", "")).strip()
            password = str(row.get("password", "")).strip()
            if not username or not password:
                continue
            users.append(
                {
                    "username": username,
                    "password": password,
                    "display_name": str(row.get("display_name", username)).strip() or username,
                }
            )
        return users


settings = Settings()
