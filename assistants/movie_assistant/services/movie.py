"""
影视数据服务
使用 TMDB API 搜索和获取影视信息
"""

import httpx
from typing import List, Dict, Any, Optional
from datetime import datetime
import sys
from pathlib import Path

# 添加父目录到路径以导入配置
sys.path.insert(0, str(Path(__file__).parent.parent))
try:
    from config import load_config
    config = load_config()
except ImportError:
    config = {
        "tmdb": {
            "base_url": "https://api.themoviedb.org/3",
            "image_base_url": "https://image.tmdb.org/t/p",
            "token": "your_tmdb_token"
        }
    }


class MovieService:
    """影视数据服务类"""

    def __init__(self):
        """初始化影视服务"""
        # 从配置文件读取TMDB配置
        tmdb_config = config.get("tmdb", {})
        self.base_url = tmdb_config.get("base_url", "https://api.themoviedb.org/3")
        self.image_base_url = tmdb_config.get("image_base_url", "https://image.tmdb.org/t/p")
        self.token = tmdb_config.get("token", "")

        # 创建HTTP客户端
        self.client = httpx.AsyncClient(timeout=30.0, follow_redirects=True)
        print(f"[MovieService] 初始化完成: {self.base_url}")

    def _build_url(self, path: str, params: dict = None) -> str:
        """
        构建完整URL（包含token参数）

        Args:
            path: API路径，如 /search/movie
            params: 查询参数

        Returns:
            完整URL
        """
        # 所有请求都需要添加token参数
        if params is None:
            params = {}
        params["token"] = self.token

        # 构建查询字符串
        query_parts = []
        for key, value in params.items():
            if value is not None:
                query_parts.append(f"{key}={value}")

        query_string = "&".join(query_parts)
        return f"{self.base_url}{path}?{query_string}"

    def _get_image_url(self, path: str, size: str = "w500") -> Optional[str]:
        """
        构建图片URL

        Args:
            path: 图片路径，如 /abc123.jpg
            size: 图片尺寸，如 w500, w780, original

        Returns:
            完整图片URL
        """
        if not path:
            return None
        return f"{self.image_base_url}/{size}{path}?token={self.token}"

    async def search(self, query: str, media_type: str = "all", language: str = "zh-CN") -> List[Dict[str, Any]]:
        """
        搜索影视内容

        Args:
            query: 搜索关键词
            media_type: 媒体类型 (all, movie, tv, multi)
            language: 语言代码

        Returns:
            搜索结果列表
        """
        try:
            if media_type == "tv":
                results = await self._search_tv(query, language)
            elif media_type == "movie":
                results = await self._search_movie(query, language)
            else:
                movie_results = await self._search_movie(query, language)
                tv_results = await self._search_tv(query, language)
                results = movie_results + tv_results

            formatted_results = []
            for item in results:
                formatted_results.append(self._format_search_result(item))

            return formatted_results
        except Exception as e:
            print(f"[搜索失败] {e}")
            import traceback
            traceback.print_exc()
            return []

    async def _search_movie(self, query: str, language: str) -> List[Dict]:
        """搜索电影"""
        try:
            url = self._build_url("/search/movie", {
                "query": query,
                "language": language,
                "page": 1
            })
            print(f"[搜索电影] {url}")

            response = await self.client.get(url)
            print(f"[搜索电影] 状态码: {response.status_code}")

            if response.status_code == 200:
                data = response.json()
                results = data.get("results", [])
                print(f"[搜索电影] 找到 {len(results)} 个结果")
                return results
            else:
                print(f"[搜索电影] 错误: {response.text[:200]}")
                return []
        except Exception as e:
            print(f"[搜索电影失败] {type(e).__name__}: {e}")
            raise

    async def _search_tv(self, query: str, language: str) -> List[Dict]:
        """搜索电视剧"""
        try:
            url = self._build_url("/search/tv", {
                "query": query,
                "language": language,
                "page": 1
            })
            print(f"[搜索电视剧] {url}")

            response = await self.client.get(url)
            print(f"[搜索电视剧] 状态码: {response.status_code}")

            if response.status_code == 200:
                data = response.json()
                results = data.get("results", [])
                print(f"[搜索电视剧] 找到 {len(results)} 个结果")
                return results
            else:
                print(f"[搜索电视剧] 错误: {response.text[:200]}")
                return []
        except Exception as e:
            print(f"[搜索电视剧失败] {type(e).__name__}: {e}")
            raise

    async def get_movie_details(self, movie_id: int, language: str = "zh-CN") -> Optional[Dict[str, Any]]:
        """
        获取电影详细信息

        Args:
            movie_id: TMDB 电影ID
            language: 语言代码

        Returns:
            电影详细信息
        """
        try:
            url = self._build_url(f"/movie/{movie_id}", {
                "language": language,
                "append_to_response": "credits,videos"
            })
            print(f"[获取电影详情] {url}")

            response = await self.client.get(url)
            print(f"[获取电影详情] 状态码: {response.status_code}")

            if response.status_code == 200:
                data = response.json()
                return self._format_movie_details(data)
            else:
                print(f"[获取电影详情] 错误: {response.text[:200]}")
                return None
        except Exception as e:
            print(f"[获取电影详情失败] {e}")
            return None

    async def get_tv_details(self, tv_id: int, language: str = "zh-CN") -> Optional[Dict[str, Any]]:
        """
        获取电视剧详细信息

        Args:
            tv_id: TMDB 电视剧ID
            language: 语言代码

        Returns:
            电视剧详细信息
        """
        try:
            url = self._build_url(f"/tv/{tv_id}", {
                "language": language,
                "append_to_response": "credits,videos"
            })
            print(f"[获取电视剧详情] {url}")

            response = await self.client.get(url)
            print(f"[获取电视剧详情] 状态码: {response.status_code}")

            if response.status_code == 200:
                data = response.json()
                return self._format_tv_details(data)
            else:
                print(f"[获取电视剧详情] 错误: {response.text[:200]}")
                return None
        except Exception as e:
            print(f"[获取电视剧详情失败] {e}")
            return None

    def _format_search_result(self, item: Dict) -> Dict[str, Any]:
        """格式化搜索结果"""
        media_type = "movie" if "release_date" in item else "tv"

        # 获取标题
        if media_type == "movie":
            title = item.get("title", "")
            original_title = item.get("original_title", "")
            date = item.get("release_date", "")
        else:
            title = item.get("name", "")
            original_title = item.get("original_name", "")
            date = item.get("first_air_date", "")

        # 获取年份
        year = ""
        if date:
            try:
                year = date[:4]
            except:
                pass

        # 获取海报
        poster_path = item.get("poster_path")
        poster_url = self._get_image_url(poster_path, "w500") if poster_path else None

        # 获取评分
        vote_average = item.get("vote_average", 0)
        vote_count = item.get("vote_count", 0)

        # 获取简介
        overview = item.get("overview", "")

        return {
            "id": item.get("id"),
            "media_type": media_type,
            "title": title,
            "original_title": original_title,
            "year": year,
            "poster_url": poster_url,
            "vote_average": round(vote_average, 1) if vote_average else 0,
            "vote_count": vote_count,
            "overview": overview[:200] + "..." if overview and len(overview) > 200 else overview
        }

    def _format_movie_details(self, data: Dict) -> Dict[str, Any]:
        """格式化电影详细信息"""
        # 基本信息
        title = data.get("title", "")
        original_title = data.get("original_title", "")
        release_date = data.get("release_date", "")
        year = release_date[:4] if release_date else ""

        # 海报和背景图
        poster_path = data.get("poster_path")
        backdrop_path = data.get("backdrop_path")
        poster_url = self._get_image_url(poster_path, "w500") if poster_path else None
        backdrop_url = self._get_image_url(backdrop_path, "w780") if backdrop_path else None

        # 评分
        vote_average = data.get("vote_average", 0)
        vote_count = data.get("vote_count", 0)

        # 时长
        runtime = data.get("runtime", 0)

        # 类型
        genres = [g.get("name", "") for g in data.get("genres", [])]

        # 简介
        overview = data.get("overview", "")

        # 演员和导演
        credits = data.get("credits", {})
        cast = credits.get("cast", [])[:10]  # 前10个演员
        crew = credits.get("crew", [])
        directors = [c for c in crew if c.get("job") == "Director"]
        director_names = [d.get("name", "") for d in directors]

        return {
            "id": data.get("id"),
            "media_type": "movie",
            "title": title,
            "original_title": original_title,
            "year": year,
            "release_date": release_date,
            "runtime": runtime,
            "genres": genres,
            "poster_url": poster_url,
            "backdrop_url": backdrop_url,
            "vote_average": round(vote_average, 1) if vote_average else 0,
            "vote_count": vote_count,
            "overview": overview,
            "cast": [{"name": c.get("name"), "character": c.get("character"), "photo": self._get_image_url(c.get("profile_path"), "w185")} for c in cast],
            "directors": director_names
        }

    def _format_tv_details(self, data: Dict) -> Dict[str, Any]:
        """格式化电视剧详细信息"""
        # 基本信息
        name = data.get("name", "")
        original_name = data.get("original_name", "")
        first_air_date = data.get("first_air_date", "")
        year = first_air_date[:4] if first_air_date else ""

        # 海报和背景图
        poster_path = data.get("poster_path")
        backdrop_path = data.get("backdrop_path")
        poster_url = self._get_image_url(poster_path, "w500") if poster_path else None
        backdrop_url = self._get_image_url(backdrop_path, "w780") if backdrop_path else None

        # 评分
        vote_average = data.get("vote_average", 0)
        vote_count = data.get("vote_count", 0)

        # 类型
        genres = [g.get("name", "") for g in data.get("genres", [])]

        # 简介
        overview = data.get("overview", "")

        # 集数信息
        number_of_seasons = data.get("number_of_seasons", 0)
        number_of_episodes = data.get("number_of_episodes", 0)

        # 状态
        status = data.get("status", "")

        # 演员和创作者
        credits = data.get("credits", {})
        cast = credits.get("cast", [])[:10]
        crew = credits.get("crew", [])
        creators = [c.get("name", "") for c in data.get("created_by", [])]

        return {
            "id": data.get("id"),
            "media_type": "tv",
            "title": name,
            "original_title": original_name,
            "year": year,
            "first_air_date": first_air_date,
            "number_of_seasons": number_of_seasons,
            "number_of_episodes": number_of_episodes,
            "status": status,
            "genres": genres,
            "poster_url": poster_url,
            "backdrop_url": backdrop_url,
            "vote_average": round(vote_average, 1) if vote_average else 0,
            "vote_count": vote_count,
            "overview": overview,
            "cast": [{"name": c.get("name"), "character": c.get("character"), "photo": self._get_image_url(c.get("profile_path"), "w185")} for c in cast],
            "creators": creators
        }

    async def get_trending(self, media_type: str = "all", time_window: str = "day", language: str = "zh-CN") -> List[Dict[str, Any]]:
        """
        获取热门影视内容

        Args:
            media_type: 媒体类型 (all, movie, tv)
            time_window: 时间窗口 (day, week)
            language: 语言代码

        Returns:
            热门内容列表
        """
        try:
            if media_type == "tv":
                path = "/trending/tv/" + time_window
            elif media_type == "movie":
                path = "/trending/movie/" + time_window
            else:
                path = "/trending/all/" + time_window

            url = self._build_url(path, {"language": language})
            print(f"[获取热门] {url}")

            response = await self.client.get(url)
            print(f"[获取热门] 状态码: {response.status_code}")

            if response.status_code == 200:
                data = response.json()
                results = data.get("results", [])

                formatted_results = []
                for item in results:
                    formatted_results.append(self._format_search_result(item))

                return formatted_results
            else:
                print(f"[获取热门] 错误: {response.text[:200]}")
                return []
        except Exception as e:
            print(f"[获取热门失败] {e}")
            return []

    async def close(self):
        """关闭HTTP客户端"""
        await self.client.aclose()


# 创建全局实例
movie_service = MovieService()
