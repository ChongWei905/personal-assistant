from __future__ import annotations

from fastapi import APIRouter, Depends

from app.database import get_conn
from app.deps import require_user

router = APIRouter(prefix="/api/modules", tags=["modules"])


@router.get("")
def list_modules(user: dict = Depends(require_user)) -> dict:
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT m.module_key, m.display_name, m.description, m.kind, m.service_base_url, m.frontend_url
        FROM module_grants g
        JOIN modules m ON m.module_key = g.module_key
        WHERE g.user_id = ? AND m.is_enabled = 1
        ORDER BY m.module_key ASC
        """,
        (user["id"],),
    ).fetchall()
    conn.close()

    data = [
        {
            "module_key": str(r["module_key"]),
            "display_name": str(r["display_name"]),
            "description": str(r["description"]) if r["description"] else None,
            "kind": str(r["kind"]),
            "service_base_url": str(r["service_base_url"]) if r["service_base_url"] else None,
            "frontend_url": str(r["frontend_url"]) if r["frontend_url"] else None,
        }
        for r in rows
    ]
    return {"data": data}
