"""
待看列表服务
使用 LanceDB 存储电影/电视剧详情数据
"""

import lancedb
import pyarrow as pa
from typing import Optional, Dict, Any, List
from datetime import datetime
import sys
from pathlib import Path

# 添加父目录到路径
sys.path.insert(0, str(Path(__file__).parent.parent))

try:
    from config import load_config
    config = load_config()
except ImportError:
    config = {}

from movie import movie_service


class WatchlistService:
    """待看列表服务类 - LanceDB 存储层"""

    # 定义表结构
    SCHEMA = pa.schema([
        pa.field("tmdb_id", pa.int32()),
        pa.field("media_type", pa.string()),
        pa.field("title", pa.string()),
        pa.field("original_title", pa.string()),
        pa.field("year", pa.string()),
        pa.field("poster_url", pa.string()),
        pa.field("backdrop_url", pa.string()),
        pa.field("vote_average", pa.float32()),
        pa.field("overview", pa.string()),
        pa.field("genres", pa.string()),      # JSON 字符串
        pa.field("cast", pa.string()),         # JSON 字符串
        pa.field("directors", pa.string()),    # JSON 字符串
        pa.field("creators", pa.string()),     # JSON 字符串 (TV)
        pa.field("runtime", pa.int32()),       # 电影时长
        pa.field("seasons", pa.int32()),       # 电视剧季数
        pa.field("created_at", pa.int64()),
    ])

    def __init__(self):
        """初始化 LanceDB 连接"""
        db_path = config.get("lancedb", {}).get("path", "./data/lancedb")
        self.db = lancedb.connect(db_path)
        self.table_name = "movies"
        self._init_table()
        print(f"[WatchlistService] 初始化完成: {db_path}")

    def _init_table(self):
        """初始化或打开表"""
        try:
            # 尝试打开现有表
            self.table = self.db.open_table(self.table_name)
            print(f"[WatchlistService] 打开现有表: {self.table_name}")
        except Exception:
            # 表不存在，创建新表
            self.table = self.db.create_table(self.table_name, schema=self.SCHEMA)
            print(f"[WatchlistService] 创建新表: {self.table_name}")

    async def get_or_store_movie(self, tmdb_id: int, media_type: str) -> Optional[Dict[str, Any]]:
        """
        获取电影数据，如果不存在则从 TMDB 获取并存储

        Args:
            tmdb_id: TMDB ID
            media_type: media_type (movie 或 tv)

        Returns:
            电影详情数据
        """
        # 先尝试从 LanceDB 获取
        movie_data = self._get_from_lancedb(tmdb_id, media_type)
        if movie_data:
            print(f"[WatchlistService] 从缓存获取: {tmdb_id} ({media_type})")
            return movie_data

        # 从 TMDB API 获取
        print(f"[WatchlistService] 从 TMDB 获取: {tmdb_id} ({media_type})")
        if media_type == "tv":
            movie_data = await movie_service.get_tv_details(tmdb_id)
        else:
            movie_data = await movie_service.get_movie_details(tmdb_id)

        if movie_data:
            # 存储到 LanceDB
            self._store_to_lancedb(movie_data)

        return movie_data

    def _get_from_lancedb(self, tmdb_id: int, media_type: str) -> Optional[Dict[str, Any]]:
        """从 LanceDB 获取电影数据"""
        try:
            results = self.table.search().where(f"tmdb_id = {tmdb_id} AND media_type = '{media_type}'").to_list()
            if results:
                row = results[0]
                return self._row_to_dict(row)
        except Exception as e:
            print(f"[WatchlistService] 从 LanceDB 获取失败: {e}")
        return None

    def _store_to_lancedb(self, movie_data: Dict[str, Any]) -> bool:
        """存储电影数据到 LanceDB"""
        try:
            import json

            row = {
                "tmdb_id": movie_data.get("id"),
                "media_type": movie_data.get("media_type", "movie"),
                "title": movie_data.get("title", ""),
                "original_title": movie_data.get("original_title", ""),
                "year": movie_data.get("year", ""),
                "poster_url": movie_data.get("poster_url") or "",
                "backdrop_url": movie_data.get("backdrop_url") or "",
                "vote_average": float(movie_data.get("vote_average", 0)),
                "overview": movie_data.get("overview", ""),
                "genres": json.dumps(movie_data.get("genres", []), ensure_ascii=False),
                "cast": json.dumps(movie_data.get("cast", []), ensure_ascii=False),
                "directors": json.dumps(movie_data.get("directors", []), ensure_ascii=False),
                "creators": json.dumps(movie_data.get("creators", []), ensure_ascii=False),
                "runtime": movie_data.get("runtime", 0),
                "seasons": movie_data.get("number_of_seasons", 0),
                "created_at": int(datetime.now().timestamp()),
            }

            self.table.add([row])
            print(f"[WatchlistService] 已存储到 LanceDB: {movie_data.get('title')}")
            return True
        except Exception as e:
            print(f"[WatchlistService] 存储到 LanceDB 失败: {e}")
            import traceback
            traceback.print_exc()
            return False

    def get_movies_by_ids(self, tmdb_ids: List[int], media_types: List[str]) -> List[Dict[str, Any]]:
        """
        根据 ID 列表批量获取电影数据

        Args:
            tmdb_ids: TMDB ID 列表
            media_types: 对应的 media_type 列表

        Returns:
            电影数据列表
        """
        results = []
        for tmdb_id, media_type in zip(tmdb_ids, media_types):
            movie_data = self._get_from_lancedb(tmdb_id, media_type)
            if movie_data:
                results.append(movie_data)
        return results

    def _row_to_dict(self, row: Dict[str, Any]) -> Dict[str, Any]:
        """将 LanceDB 行转换为字典"""
        import json

        return {
            "id": row.get("tmdb_id"),
            "media_type": row.get("media_type"),
            "title": row.get("title"),
            "original_title": row.get("original_title"),
            "year": row.get("year"),
            "poster_url": row.get("poster_url"),
            "backdrop_url": row.get("backdrop_url"),
            "vote_average": row.get("vote_average"),
            "overview": row.get("overview"),
            "genres": json.loads(row.get("genres", "[]")),
            "cast": json.loads(row.get("cast", "[]")),
            "directors": json.loads(row.get("directors", "[]")),
            "creators": json.loads(row.get("creators", "[]")),
            "runtime": row.get("runtime"),
            "number_of_seasons": row.get("seasons"),
        }


# 创建全局实例
watchlist_service = WatchlistService()
