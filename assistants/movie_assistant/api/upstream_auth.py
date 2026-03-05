"""
Upstream-auth helper.

子服务不再维护本地登录态，统一信任上游 Hub 透传的用户信息头：
- X-PA-User-Id（必填）
- X-PA-Username（选填）
"""

from __future__ import annotations

from fastapi import HTTPException, Request

from database import db_service


def require_upstream_user(request: Request) -> dict:
    raw_user_id = request.headers.get("X-PA-User-Id") or request.headers.get("X-User-Id")
    if not raw_user_id:
        raise HTTPException(status_code=401, detail="missing upstream user context")

    try:
        user_id = int(raw_user_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=401, detail="invalid upstream user id") from None

    if user_id <= 0:
        raise HTTPException(status_code=401, detail="invalid upstream user id")

    username = (
        request.headers.get("X-PA-Username")
        or request.headers.get("X-User-Name")
        or f"upstream_user_{user_id}"
    ).strip()
    if not username:
        username = f"upstream_user_{user_id}"

    # movie_watchlist.added_by 有外键约束，确保上游用户映射到本地 users.id。
    local_user_id = db_service.ensure_external_user(external_user_id=user_id, username=username)
    if not local_user_id:
        raise HTTPException(status_code=500, detail="failed to sync upstream user")

    return {"id": int(local_user_id), "username": username, "external_user_id": user_id}
