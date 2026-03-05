from __future__ import annotations

import json
import sqlite3
import subprocess
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.config import settings
from app.deps import require_user

router = APIRouter(prefix="/api/account", tags=["account-bridge"])


ALLOWED_COMMANDS = {
    "collect_incremental": ["collect-emails-incremental"],
    "decrypt": ["decrypt-attachments"],
    "parse": ["parse-transactions"],
    "build_canonical": ["build-canonical"],
}


class RunCommandRequest(BaseModel):
    limit: int | None = None
    window_minutes: int | None = None


def _build_command(command_key: str, payload: RunCommandRequest) -> list[str]:
    cmd = ["python", "app/main.py", *ALLOWED_COMMANDS[command_key]]
    if payload.limit is not None and command_key in {"decrypt", "parse", "collect_incremental"}:
        cmd.extend(["--limit" if command_key != "collect_incremental" else "--max-messages", str(payload.limit)])
    if payload.window_minutes is not None and command_key == "build_canonical":
        cmd.extend(["--window-minutes", str(payload.window_minutes)])
    return cmd


@router.get("/health")
def health(user: dict = Depends(require_user)) -> dict:
    _ = user
    db_path = settings.account_assistant_path / "data" / "app.db"
    if not db_path.exists():
        return {"ok": False, "message": f"未找到记账数据库: {db_path}"}

    conn = sqlite3.connect(db_path)
    counts = {}
    for table in ["emails", "attachments", "transactions", "canonical_transactions", "unified_transactions"]:
        try:
            row = conn.execute(f"SELECT COUNT(1) AS c FROM {table}").fetchone()
            counts[table] = int(row[0]) if row else 0
        except Exception:
            counts[table] = -1
    conn.close()
    return {"ok": True, "db_path": str(db_path), "counts": counts}


@router.post("/run/{command_key}")
def run_pipeline(command_key: str, payload: RunCommandRequest, user: dict = Depends(require_user)) -> dict:
    _ = user
    if command_key not in ALLOWED_COMMANDS:
        raise HTTPException(status_code=400, detail=f"不支持的命令: {command_key}")

    project_dir = settings.account_assistant_path
    if not project_dir.exists():
        raise HTTPException(status_code=500, detail=f"记账助手目录不存在: {project_dir}")

    cmd = _build_command(command_key, payload)
    proc = subprocess.run(
        cmd,
        cwd=project_dir,
        text=True,
        capture_output=True,
        check=False,
    )

    output = proc.stdout.strip()
    parsed: dict | list | str | None = None
    if output:
        try:
            parsed = json.loads(output)
        except json.JSONDecodeError:
            parsed = output

    return {
        "success": proc.returncode == 0,
        "command": cmd,
        "return_code": proc.returncode,
        "stdout": parsed,
        "stderr": proc.stderr.strip(),
    }
