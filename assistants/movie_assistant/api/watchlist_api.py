"""
待看列表 API 路由（全局共享）
"""

from fastapi import APIRouter, HTTPException, Request
from typing import Optional
from pydantic import BaseModel
import sys
from pathlib import Path
import asyncio

# 添加 services 目录到路径
services_dir = Path(__file__).parent.parent / "services"
sys.path.insert(0, str(services_dir))

from database import db_service
from watchlist import watchlist_service
from preferences import preferences_service
from upstream_auth import require_upstream_user


router = APIRouter(prefix="/watchlist", tags=["待看列表"])


# ========== Pydantic 模型 ==========

class AddWatchlistRequest(BaseModel):
    tmdb_id: int
    media_type: str  # movie 或 tv
    status: str = "watchlist"  # watchlist, watched


class UpdateWatchlistRequest(BaseModel):
    status: Optional[str] = None
    rating: Optional[float] = None
    notes: Optional[str] = None


# ========== API 端点 ==========

@router.post("/add")
async def add_to_watchlist(
    request: Request,
    data: AddWatchlistRequest
):
    """
    添加到全局待看列表

    Args:
        data: 包含 tmdb_id, media_type, status

    Returns:
        添加结果
    """
    user = require_upstream_user(request)

    # 验证 media_type
    if data.media_type not in ["movie", "tv"]:
        raise HTTPException(status_code=400, detail="media_type 必须是 movie 或 tv")

    # 验证 status
    if data.status not in ["watchlist", "watched"]:
        raise HTTPException(status_code=400, detail="status 必须是 watchlist 或 watched")

    # 从 LanceDB 或 TMDB 获取电影数据
    movie_data = await watchlist_service.get_or_store_movie(data.tmdb_id, data.media_type)

    if not movie_data:
        raise HTTPException(status_code=404, detail="未找到该影视作品")

    # 添加到全局待看列表（SQLite），记录添加者
    watchlist_id = db_service.add_to_movie_watchlist(
        user["id"],
        data.tmdb_id,
        data.media_type,
        data.status
    )

    if watchlist_id is None:
        raise HTTPException(status_code=500, detail="添加失败")

    # 异步添加到偏好对比表（不阻塞响应）
    async def add_to_preferences():
        try:
            preferences_service.get_or_create_preference(
                data.tmdb_id,
                data.media_type,
                movie_data.get("title", "")
            )
            print(f"[偏好对比] 已将 {movie_data.get('title', data.tmdb_id)} 添加到对比列表")
        except Exception as e:
            print(f"[偏好对比] 添加失败: {e}")

    asyncio.create_task(add_to_preferences())

    return {
        "success": True,
        "message": "已添加到待看列表",
        "data": {
            "id": watchlist_id,
            "tmdb_id": data.tmdb_id,
            "media_type": data.media_type,
            "status": data.status,
            "movie_data": movie_data
        }
    }


@router.get("")
async def get_watchlist(
    request: Request,
    status: Optional[str] = None
):
    """
    获取全局待看列表

    Args:
        status: 状态筛选 (None=全部, watchlist, watched)

    Returns:
        待看列表数据
    """
    require_upstream_user(request)

    # 从 SQLite 获取待看列表数据
    watchlist_items = db_service.get_movie_watchlist(status)

    # 获取添加者用户信息
    user_ids = list(set([item["added_by"] for item in watchlist_items if item["added_by"]]))
    users_map = {}
    for user_id in user_ids:
        user_info = db_service.get_user_by_id(user_id)
        if user_info:
            users_map[user_id] = user_info["username"]

    # 获取电影详情 - 如果 LanceDB 中没有，则从 TMDB 获取并存储
    movie_dict = {}
    for item in watchlist_items:
        key = (item["tmdb_id"], item["media_type"])
        if key not in movie_dict:
            # 从 LanceDB 或 TMDB 获取电影数据
            movie_data = await watchlist_service.get_or_store_movie(item["tmdb_id"], item["media_type"])
            if movie_data:
                movie_dict[key] = movie_data

    result = []
    for item in watchlist_items:
        key = (item["tmdb_id"], item["media_type"])
        movie_data = movie_dict.get(key, {})

        result.append({
            "id": item["id"],
            "tmdb_id": item["tmdb_id"],
            "media_type": item["media_type"],
            "status": item["status"],
            "rating": float(item["rating"]) if item["rating"] else None,
            "notes": item["notes"],
            "added_by": item["added_by"],
            "added_by_username": users_map.get(item["added_by"], "未知用户"),
            "added_at": item["added_at"].isoformat() if item["added_at"] else None,
            "updated_at": item["updated_at"].isoformat() if item["updated_at"] else None,
            "watched_at": item["watched_at"].isoformat() if item["watched_at"] else None,
            "movie_data": movie_data
        })

    return {
        "success": True,
        "data": result
    }


@router.put("/{watchlist_id}")
async def update_watchlist_item(
    watchlist_id: int,
    request: Request,
    data: UpdateWatchlistRequest
):
    """
    更新待看列表项

    Args:
        watchlist_id: 待看列表ID
        data: 包含要更新的字段

    Returns:
        更新结果
    """
    user = require_upstream_user(request)

    # 获取当前待看列表项（用于获取 tmdb_id 和 media_type）
    current_item = db_service.get_watchlist_item_by_id(watchlist_id)
    if not current_item:
        raise HTTPException(status_code=404, detail="待看列表项不存在")

    # 构建更新数据
    updates = {}
    old_status = current_item.get("status")
    new_status = data.status

    if data.status is not None:
        if data.status not in ["watchlist", "watched"]:
            raise HTTPException(status_code=400, detail="status 必须是 watchlist 或 watched")
        updates["status"] = data.status

        # 如果状态改为已看，设置 watched_at
        if data.status == "watched":
            from datetime import datetime
            updates["watched_at"] = datetime.now()

    if data.rating is not None:
        if not 0 <= data.rating <= 10:
            raise HTTPException(status_code=400, detail="评分必须在 0-10 之间")
        updates["rating"] = data.rating

    if data.notes is not None:
        updates["notes"] = data.notes

    # 更新数据库
    success = db_service.update_movie_watchlist_item(watchlist_id, **updates)

    if not success:
        raise HTTPException(status_code=404, detail="待看列表项不存在")

    # 如果状态从非"watched"变为"watched"，应用偏好分数惩罚
    if new_status == "watched" and old_status != "watched":
        penalty_result = preferences_service.apply_watched_penalty(
            user["id"],
            current_item["tmdb_id"],
            current_item["media_type"]
        )
        print(f"[偏好惩罚] 用户 {user['id']} 将 {current_item['tmdb_id']} 标记为已看，分数降低 {penalty_result['penalty']:.0f} 分")

    return {
        "success": True,
        "message": "更新成功"
    }


@router.delete("/{watchlist_id}")
async def delete_watchlist_item(watchlist_id: int, request: Request):
    """
    删除待看列表项

    Args:
        watchlist_id: 待看列表ID

    Returns:
        删除结果
    """
    require_upstream_user(request)

    success = db_service.delete_movie_watchlist_item(watchlist_id)

    if not success:
        raise HTTPException(status_code=404, detail="待看列表项不存在")

    return {
        "success": True,
        "message": "删除成功"
    }


@router.get("/check/{tmdb_id}/{media_type}")
async def check_in_watchlist(tmdb_id: int, media_type: str, request: Request):
    """
    检查是否已添加到待看列表

    Args:
        tmdb_id: TMDB ID
        media_type: media_type (movie 或 tv)

    Returns:
        检查结果
    """
    require_upstream_user(request)

    if media_type not in ["movie", "tv"]:
        raise HTTPException(status_code=400, detail="media_type 必须是 movie 或 tv")

    item = db_service.is_in_movie_watchlist(tmdb_id, media_type)

    if item:
        return {
            "success": True,
            "data": {
                "in_watchlist": True,
                "id": item["id"],
                "status": item["status"]
            }
        }
    else:
        return {
            "success": True,
            "data": {
                "in_watchlist": False,
                "id": None,
                "status": None
            }
        }


@router.get("/count")
async def get_watchlist_count(request: Request):
    """
    获取待看列表数量统计

    Returns:
        数量统计
    """
    require_upstream_user(request)

    counts = db_service.get_movie_watchlist_count()

    return {
        "success": True,
        "data": counts
    }
