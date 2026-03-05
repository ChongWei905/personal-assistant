import os
import json
import yaml
from pathlib import Path


def _load_shared_ports() -> dict:
    raw_path = os.getenv("PA_PORTS_CONFIG_PATH", "")
    if raw_path:
        cfg_path = Path(raw_path)
        if not cfg_path.is_absolute():
            cfg_path = (Path(__file__).resolve().parent / raw_path).resolve()
    else:
        cfg_path = (Path(__file__).resolve().parent.parent.parent / "config/service-ports.json").resolve()

    if not cfg_path.exists():
        return {}
    try:
        payload = json.loads(cfg_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    if not isinstance(payload, dict):
        return {}
    return payload


def load_config():
    """加载配置文件"""
    config_file = Path(__file__).parent / "config.yaml"
    if not config_file.exists():
        config_file = Path(__file__).parent / "config.yaml.example"
    if not config_file.exists():
        raise FileNotFoundError("缺少配置文件：请创建 config.yaml 或提供 config.yaml.example")

    # 读取 YAML 配置
    with open(config_file, "r", encoding="utf-8") as f:
        config = yaml.safe_load(f)

    # 统一端口配置覆盖（环境变量优先级更高）
    ports = _load_shared_ports()
    movie_ports = ports.get("assistants", {}).get("movie", {}) if isinstance(ports, dict) else {}
    if isinstance(movie_ports, dict):
        if "host" in movie_ports and isinstance(movie_ports["host"], str):
            config["server"]["host"] = movie_ports["host"]
        if "port" in movie_ports and isinstance(movie_ports["port"], int):
            config["server"]["port"] = movie_ports["port"]

    # 环境变量覆盖配置
    if os.getenv("BACKEND_PORT"):
        config["server"]["port"] = int(os.getenv("BACKEND_PORT"))

    if os.getenv("FRONTEND_PATH"):
        config["frontend"]["static_path"] = os.getenv("FRONTEND_PATH")

    if os.getenv("DEBUG"):
        config["app"]["debug"] = os.getenv("DEBUG").lower() == "true"

    return config

# 全局配置对象
config = load_config()
