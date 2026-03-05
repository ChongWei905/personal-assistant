from __future__ import annotations

from typing import Iterable

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.config import settings
from app.database import user_has_module
from app.deps import require_user

router = APIRouter(prefix="/api/proxy/movie", tags=["movie-proxy"])

_HOP_BY_HOP_HEADERS = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "host",
    "content-length",
}


def _filter_headers(headers: Iterable[tuple[str, str]]) -> dict[str, str]:
    out: dict[str, str] = {}
    for key, value in headers:
        if key.lower() in _HOP_BY_HOP_HEADERS:
            continue
        out[key] = value
    return out


@router.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def proxy_movie(path: str, request: Request, user: dict = Depends(require_user)) -> Response:
    if not user_has_module(user_id=user["id"], module_key="movie"):
        raise HTTPException(status_code=403, detail="no access to movie module")

    target_base = settings.movie_assistant_base_url.rstrip("/")
    target_url = f"{target_base}/{path.lstrip('/')}"
    inbound_headers = _filter_headers(request.headers.items())
    inbound_headers["X-PA-User-Id"] = str(user["id"])
    inbound_headers["X-PA-Username"] = user["username"]

    body = await request.body()
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            upstream = await client.request(
                request.method,
                target_url,
                params=request.query_params,
                headers=inbound_headers,
                content=body if body else None,
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"movie assistant unavailable: {exc}") from exc

    response_headers = _filter_headers(upstream.headers.items())
    return Response(
        content=upstream.content,
        status_code=upstream.status_code,
        headers=response_headers,
        media_type=upstream.headers.get("content-type"),
    )
