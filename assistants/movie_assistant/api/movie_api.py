"""
影视数据 API 路由
"""

from fastapi import APIRouter, HTTPException, Query
from typing import List, Optional
import sys
from pathlib import Path

# 添加 services 目录到路径
services_dir = Path(__file__).parent.parent / "services"
sys.path.insert(0, str(services_dir))

from movie import movie_service

router = APIRouter(prefix="/movie", tags=["影视数据"])


@router.get("/search")
async def search_movies(
    q: str = Query(..., description="搜索关键词"),
    type: str = Query("all", description="媒体类型: all, movie, tv")
):
    """
    搜索影视内容

    Args:
        q: 搜索关键词
        type: 媒体类型 (all=全部, movie=电影, tv=电视剧)

    Returns:
        搜索结果列表
    """
    try:
        if not q or len(q.strip()) == 0:
            return {"data": []}

        data = await movie_service.search(q, media_type=type)
        return {"data": data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/movie/{movie_id}")
async def get_movie_details(movie_id: int):
    """
    获取电影详细信息

    Args:
        movie_id: TMDB 电影ID

    Returns:
        电影详细信息
    """
    try:
        data = await movie_service.get_movie_details(movie_id)
        if data:
            return {"data": data}
        else:
            raise HTTPException(status_code=404, detail="电影未找到")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/tv/{tv_id}")
async def get_tv_details(tv_id: int):
    """
    获取电视剧详细信息

    Args:
        tv_id: TMDB 电视剧ID

    Returns:
        电视剧详细信息
    """
    try:
        data = await movie_service.get_tv_details(tv_id)
        if data:
            return {"data": data}
        else:
            raise HTTPException(status_code=404, detail="电视剧未找到")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/trending")
async def get_trending(
    media_type: str = Query("all", description="媒体类型: all, movie, tv"),
    time_window: str = Query("day", description="时间窗口: day, week")
):
    """
    获取热门影视内容

    Args:
        media_type: 媒体类型
        time_window: 时间窗口

    Returns:
        热门内容列表
    """
    try:
        data = await movie_service.get_trending(media_type, time_window)
        return {"data": data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
