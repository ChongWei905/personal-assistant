from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from pathlib import Path
import sys

# 添加 backend 目录到路径
backend_dir = Path(__file__).parent
sys.path.insert(0, str(backend_dir))

# 添加 api 目录到路径
api_dir = Path(__file__).parent / "api"
sys.path.insert(0, str(api_dir))

# 添加 services 目录到路径
services_dir = Path(__file__).parent / "services"
sys.path.insert(0, str(services_dir))

from config import config
from movie_api import router as movie_router
from watchlist_api import router as watchlist_router
from preferences_api import router as preferences_router

app = FastAPI(
    title=config["app"]["title"],
    version=config["app"]["version"],
    debug=config["app"]["debug"]
)


@app.on_event("startup")
async def startup_event():
    """应用启动时的初始化"""
    # 初始化数据库
    try:
        from services.database import db_service
        db_service.init_database()
        print("[启动] 数据库初始化完成")
    except Exception as e:
        print(f"[启动] 数据库初始化失败: {e}")


@app.on_event("shutdown")
async def shutdown_event():
    """应用关闭时的清理。"""
    return None


# 挂载前端静态文件
static_path = config["frontend"]["static_path"] or "frontend"
frontend_dir = Path(__file__).parent.parent / static_path

# 确保路径存在
if not frontend_dir.exists():
    frontend_dir = Path(__file__).parent.parent / "frontend"

static_dir = frontend_dir / "static"
js_dir = frontend_dir / "js"
if static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")
if js_dir.exists():
    app.mount("/js", StaticFiles(directory=str(js_dir)), name="js")

# 注册 API 路由
app.include_router(movie_router, prefix="/api")
app.include_router(watchlist_router, prefix="/api")
app.include_router(preferences_router, prefix="/api")


@app.get("/")
async def read_root():
    """返回前端主页"""
    target = frontend_dir / "index.html"
    if target.exists():
        return FileResponse(str(target))
    return JSONResponse({"message": "movie assistant backend ready"})


@app.get("/movie.html")
async def movie_page():
    """返回影视工具页面"""
    target = frontend_dir / "movie.html"
    if target.exists():
        return FileResponse(str(target))
    return JSONResponse({"message": "frontend/movie.html not found"}, status_code=404)


@app.get("/movie-search.html")
async def movie_search_page():
    """返回影视搜索结果页面"""
    target = frontend_dir / "movie-search.html"
    if target.exists():
        return FileResponse(str(target))
    return JSONResponse({"message": "frontend/movie-search.html not found"}, status_code=404)


@app.get("/movie-detail.html")
async def movie_detail_page():
    """返回影视详情页面"""
    target = frontend_dir / "movie-detail.html"
    if target.exists():
        return FileResponse(str(target))
    return JSONResponse({"message": "frontend/movie-detail.html not found"}, status_code=404)


@app.get("/preferences.html")
async def preferences_page():
    """返回偏好排名页面"""
    target = frontend_dir / "preferences.html"
    if target.exists():
        return FileResponse(str(target))
    return JSONResponse({"message": "frontend/preferences.html not found"}, status_code=404)


@app.get("/api/health")
async def health_check():
    """健康检查接口"""
    return {"status": "ok", "message": "Nemo Personal Assistant is running"}


@app.get("/api/hello")
async def hello():
    """测试接口"""
    return {"message": "Hello from Nemo!"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        app,
        host=config["server"]["host"],
        port=config["server"]["port"],
        log_level=config["logging"]["level"].lower()
    )
