from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse

from app.auth import new_session_token, verify_password
from app.config import settings
from app.database import get_conn
from app.schemas import LoginRequest, UserProfile

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register")
def register_disabled() -> JSONResponse:
    return JSONResponse(
        status_code=403,
        content={"success": False, "error": "当前已关闭注册，请联系管理员创建账号"},
    )


@router.post("/login")
def login(payload: LoginRequest, response: Response) -> dict:
    conn = get_conn()
    row = conn.execute(
        "SELECT id, username, display_name, password_hash FROM users WHERE username = ?",
        (payload.username.strip(),),
    ).fetchone()

    if not row or not verify_password(payload.password, str(row["password_hash"])):
        conn.close()
        return {"success": False, "error": "用户名或密码错误"}

    token = new_session_token()
    now = datetime.now(UTC)
    expires_at = now + timedelta(days=settings.session_ttl_days)

    conn.execute(
        "INSERT INTO sessions(token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
        (token, int(row["id"]), expires_at.isoformat(), now.isoformat()),
    )
    conn.commit()
    conn.close()

    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=settings.session_ttl_days * 24 * 60 * 60,
        httponly=True,
        secure=False,
        samesite="lax",
    )

    return {
        "success": True,
        "data": UserProfile(
            id=int(row["id"]),
            username=str(row["username"]),
            display_name=str(row["display_name"]),
        ).model_dump(),
    }


@router.post("/logout")
def logout(request: Request, response: Response) -> dict:
    session_token = request.cookies.get(settings.session_cookie_name)
    if session_token:
        conn = get_conn()
        conn.execute("DELETE FROM sessions WHERE token = ?", (session_token,))
        conn.commit()
        conn.close()

    response.delete_cookie(key=settings.session_cookie_name, httponly=True, samesite="lax")
    return {"success": True}


@router.get("/me")
def me(request: Request) -> dict:
    session_token = request.cookies.get(settings.session_cookie_name)
    if not session_token:
        return {"data": None, "error": "未登录"}

    conn = get_conn()
    row = conn.execute(
        """
        SELECT s.expires_at, u.id, u.username, u.display_name
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ?
        """,
        (session_token,),
    ).fetchone()

    if not row:
        conn.close()
        return {"data": None, "error": "未登录"}

    expires_at = datetime.fromisoformat(str(row["expires_at"]))
    if expires_at < datetime.now(UTC):
        conn.execute("DELETE FROM sessions WHERE token = ?", (session_token,))
        conn.commit()
        conn.close()
        return {"data": None, "error": "会话已过期"}

    user = UserProfile(id=int(row["id"]), username=str(row["username"]), display_name=str(row["display_name"]))
    conn.close()
    return {"data": user.model_dump()}
