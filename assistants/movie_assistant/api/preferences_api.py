"""
电影/电视剧偏好排名 API 路由（全局共享版）
"""

from fastapi import APIRouter, HTTPException
from typing import List, Optional
from pydantic import BaseModel
import sys
from pathlib import Path

# 添加 services 目录到路径
services_dir = Path(__file__).parent.parent / "services"
sys.path.insert(0, str(services_dir))

from preferences import preferences_service


router = APIRouter(prefix="/preferences", tags=["偏好排名"])


# ========== Pydantic 模型 ==========

class CompareRequest(BaseModel):
    tmdb_id_a: int
    media_type_a: str
    tmdb_id_b: int
    media_type_b: str
    winner: str  # 'A' 或 'B'


# ========== API 端点 ==========

@router.get("/rankings")
async def get_rankings(
    media_type: Optional[str] = None,
    limit: int = 100
):
    """
    获取全局偏好排名列表

    Args:
        media_type: 可选，筛选类型 (movie 或 tv)
        limit: 返回数量限制

    Returns:
        排名列表
    """
    if media_type and media_type not in ["movie", "tv"]:
        raise HTTPException(status_code=400, detail="media_type 必须是 movie 或 tv")

    rankings = preferences_service.get_rankings(media_type, limit)

    return {
        "success": True,
        "data": rankings
    }


@router.get("/stats")
async def get_stats():
    """
    获取全局统计信息

    Returns:
        统计信息
    """
    stats = preferences_service.get_global_stats()

    return {
        "success": True,
        "data": stats
    }


@router.post("/compare")
async def compare(data: CompareRequest):
    """
    提交比较结果

    Args:
        data: 包含两部作品的 TMDB ID、media_type 和胜者

    Returns:
        更新后的分数信息
    """
    # 验证 winner
    if data.winner not in ["A", "B"]:
        raise HTTPException(status_code=400, detail="winner 必须是 'A' 或 'B'")

    # 验证 media_type
    if data.media_type_a not in ["movie", "tv"]:
        raise HTTPException(status_code=400, detail="media_type_a 必须是 movie 或 tv")

    if data.media_type_b not in ["movie", "tv"]:
        raise HTTPException(status_code=400, detail="media_type_b 必须是 movie 或 tv")

    # 记录比较结果
    result = preferences_service.record_comparison(
        data.tmdb_id_a,
        data.media_type_a,
        data.tmdb_id_b,
        data.media_type_b,
        data.winner
    )

    return {
        "success": True,
        "message": "比较结果已记录",
        "data": result
    }


@router.get("/next-pair")
async def get_next_pair(
    media_type: Optional[str] = None,
    exclude: Optional[str] = None
):
    """
    获取下一对待比较的作品

    Args:
        media_type: 可选，筛选类型 (movie 或 tv)
        exclude: 可选，要排除的 TMDB ID 列表（逗号分隔）

    Returns:
        下一对作品信息
    """
    if media_type and media_type not in ["movie", "tv"]:
        raise HTTPException(status_code=400, detail="media_type 必须是 movie 或 tv")

    # 解析排除列表
    exclude_ids = []
    if exclude:
        try:
            exclude_ids = [int(x.strip()) for x in exclude.split(',') if x.strip()]
        except ValueError:
            pass

    pair = preferences_service.get_next_comparison_pair(media_type, exclude_ids)

    if not pair:
        return {
            "success": True,
            "data": None,
            "message": "没有可比较的作品"
        }

    return {
        "success": True,
        "data": pair
    }


@router.post("/initialize")
async def initialize_from_watchlist():
    """
    从待看列表初始化作品到偏好系统

    Returns:
        初始化数量
    """
    count = preferences_service.initialize_from_watchlist()

    return {
        "success": True,
        "message": f"已初始化 {count} 部作品",
        "data": {"count": count}
    }


@router.post("/refresh-details")
async def refresh_movie_details():
    """
    刷新所有作品的电影详情（从 TMDB 获取并缓存）
    适用于更新现有记录的 poster_url 和 year 字段

    Returns:
        更新数量
    """
    count = preferences_service.refresh_all_movie_details()

    return {
        "success": True,
        "message": f"已更新 {count} 部作品的详情",
        "data": {"count": count}
    }


@router.post("/sync-from-watchlist")
async def sync_from_watchlist():
    """
    将待看列表中的所有作品同步到偏好对比表
    不会覆盖已存在的作品分数

    Returns:
        同步结果（新增数量、已存在数量、失败数量）
    """
    from database import db_service

    # 获取待看列表中的所有作品
    watchlist_items = db_service.get_movie_watchlist(status=None)

    added_count = 0
    existed_count = 0
    failed_count = 0

    for item in watchlist_items:
        tmdb_id = item["tmdb_id"]
        media_type = item["media_type"]

        try:
            # 从 LanceDB 获取电影详情用于获取标题
            from watchlist import watchlist_service
            movie_details = watchlist_service._get_from_lancedb(tmdb_id, media_type)
            title = movie_details.get("title", "") if movie_details else ""

            # 检查是否已存在
            with db_service.get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("""
                        SELECT id FROM global_movie_preferences
                        WHERE tmdb_id = %s AND media_type = %s
                    """, (tmdb_id, media_type))
                    existing = cursor.fetchone()

                    if existing:
                        existed_count += 1
                    else:
                        # 调用 get_or_create_preference 创建新记录
                        preferences_service.get_or_create_preference(tmdb_id, media_type, title)
                        added_count += 1
        except Exception as e:
            print(f"[同步待看列表] 失败 {tmdb_id} ({media_type}): {e}")
            failed_count += 1

    return {
        "success": True,
        "message": f"同步完成: 新增 {added_count} 部，已存在 {existed_count} 部，失败 {failed_count} 部",
        "data": {
            "added": added_count,
            "existed": existed_count,
            "failed": failed_count,
            "total": len(watchlist_items)
        }
    }
