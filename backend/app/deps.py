from __future__ import annotations

from datetime import UTC, datetime

from fastapi import HTTPException, Request

from app.config import settings
from app.database import get_conn


def require_user(request: Request) -> dict:
    session_token = request.cookies.get(settings.session_cookie_name)
    if not session_token:
        raise HTTPException(status_code=401, detail="未登录")

    conn = get_conn()
    row = conn.execute(
        """
        SELECT s.token, s.expires_at, u.id AS user_id, u.username, u.display_name
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ?
        """,
        (session_token,),
    ).fetchone()

    if not row:
        conn.close()
        raise HTTPException(status_code=401, detail="会话无效")

    expires_at = datetime.fromisoformat(str(row["expires_at"]))
    if expires_at < datetime.now(UTC):
        conn.execute("DELETE FROM sessions WHERE token = ?", (session_token,))
        conn.commit()
        conn.close()
        raise HTTPException(status_code=401, detail="会话已过期")

    user = {
        "id": int(row["user_id"]),
        "username": str(row["username"]),
        "display_name": str(row["display_name"]),
    }
    conn.close()
    return user
