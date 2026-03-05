from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.database import init_db
from app.routers.account_bridge import router as account_router
from app.routers.auth import router as auth_router
from app.routers.movie_proxy import router as movie_proxy_router
from app.routers.modules import router as modules_router


app = FastAPI(title=settings.app_name, version=settings.app_version)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup() -> None:
    init_db()


app.include_router(auth_router)
app.include_router(modules_router)
app.include_router(account_router)
app.include_router(movie_proxy_router)

frontend_dir = settings.frontend_dir
frontend_index: Path | None = None
if frontend_dir.exists():
    legacy_index = frontend_dir / "index.html"
    legacy_static_dir = frontend_dir / "static"
    legacy_js_dir = frontend_dir / "js"
    dist_dir = frontend_dir / "dist"
    dist_assets_dir = dist_dir / "assets"

    # Prefer legacy static frontend files (index.html + /static + /js).
    # Fall back to Vite dist output only when legacy index is absent.
    if legacy_index.exists():
        frontend_index = legacy_index
        if legacy_static_dir.exists():
            app.mount("/static", StaticFiles(directory=str(legacy_static_dir)), name="static")
        if legacy_js_dir.exists():
            app.mount("/js", StaticFiles(directory=str(legacy_js_dir)), name="js")
    elif dist_dir.exists():
        frontend_index = dist_dir / "index.html"
        if dist_assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(dist_assets_dir)), name="assets")


@app.get("/")
def root() -> FileResponse:
    if not frontend_index or not frontend_index.exists():
        return FileResponse(str(Path(__file__).resolve()))
    return FileResponse(str(frontend_index))


@app.get("/{page_name}")
def page(page_name: str) -> FileResponse:
    if not page_name.endswith(".html"):
        raise HTTPException(status_code=404, detail="Not Found")
    if not frontend_dir.exists():
        raise HTTPException(status_code=404, detail="Not Found")

    target = frontend_dir / page_name
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Not Found")
    return FileResponse(str(target))


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "name": settings.app_name,
        "version": settings.app_version,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        reload=True,
    )
