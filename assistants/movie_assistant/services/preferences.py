"""
电影/电视剧偏好排名服务（全局共享版）
使用 Elo 等级分算法进行成对比较排名
"""

import math
from typing import List, Dict, Any, Optional, Tuple
from datetime import datetime
import sys
from pathlib import Path

# 添加父目录到路径
sys.path.insert(0, str(Path(__file__).parent.parent))

from database import db_service
from watchlist import watchlist_service


class PreferencesService:
    """
    偏好排名服务类（全局共享）
    使用 Elo 算法计算作品的偏好分数，所有用户共享同一个排名
    """

    # Elo 算法参数
    INITIAL_K = 32  # 初始 K 值（分数变化幅度）
    BASE_SCORE = 1500  # 初始分数
    WATCHED_PENALTY = 300  # 已看惩罚分数

    def __init__(self):
        self._init_tables()

    def _init_tables(self):
        """初始化全局偏好分数表和比较历史表"""
        with db_service.get_connection() as conn:
            with conn.cursor() as cursor:
                # 全局偏好分数表（不绑定用户）
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS global_movie_preferences (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        tmdb_id INTEGER NOT NULL,
                        media_type TEXT NOT NULL,
                        title TEXT,
                        poster_url TEXT,
                        year TEXT,
                        elo_score REAL DEFAULT 1500,
                        comparisons_count INTEGER DEFAULT 0,
                        wins_count INTEGER DEFAULT 0,
                        losses_count INTEGER DEFAULT 0,
                        last_compared_at TIMESTAMP NULL,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        UNIQUE (tmdb_id, media_type)
                    )
                """)
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_global_movie_preferences_elo ON global_movie_preferences(elo_score DESC)")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_global_movie_preferences_comparisons ON global_movie_preferences(comparisons_count DESC)")

                # 比较历史表（全局）
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS global_preference_comparisons (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        tmdb_id_a INTEGER NOT NULL,
                        media_type_a TEXT NOT NULL,
                        tmdb_id_b INTEGER NOT NULL,
                        media_type_b TEXT NOT NULL,
                        winner TEXT NOT NULL,
                        elo_score_a_before REAL NOT NULL,
                        elo_score_b_before REAL NOT NULL,
                        elo_score_a_after REAL NOT NULL,
                        elo_score_b_after REAL NOT NULL,
                        score_change_a REAL NOT NULL,
                        score_change_b REAL NOT NULL,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                    )
                """)
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_global_preference_comparisons_created ON global_preference_comparisons(created_at DESC)")

                conn.commit()
        print("[PreferencesService] 全局表初始化完成")

    def get_or_create_preference(self, tmdb_id: int, media_type: str, title: str = "") -> Dict[str, Any]:
        """
        获取或创建全局偏好记录（包含电影详情缓存）
        """
        with db_service.get_connection() as conn:
            with conn.cursor() as cursor:
                # 先尝试获取（包含新字段）
                cursor.execute("""
                    SELECT id, tmdb_id, media_type, title, poster_url, year, elo_score,
                           comparisons_count, wins_count, losses_count, last_compared_at
                    FROM global_movie_preferences
                    WHERE tmdb_id = %s AND media_type = %s
                """, (tmdb_id, media_type))
                result = cursor.fetchone()

                if result:
                    # 检查是否需要补充电影详情（从 LanceDB 获取）
                    if not result.get('poster_url') or not result.get('year') or result.get('title', '').startswith('作品 '):
                        # 从 LanceDB 获取电影详情
                        movie_details = self._get_movie_details_from_lancedb(tmdb_id, media_type)
                        if movie_details:
                            cursor.execute("""
                                UPDATE global_movie_preferences
                                SET title = %s, poster_url = %s, year = %s, updated_at = CURRENT_TIMESTAMP
                                WHERE id = %s
                            """, (
                                movie_details.get('title', result['title'])[:255],
                                movie_details.get('poster_url', '')[:512],
                                movie_details.get('year', '')[:10],
                                result['id']
                            ))
                            conn.commit()
                            result['title'] = movie_details.get('title', result['title'])
                            result['poster_url'] = movie_details.get('poster_url', '')
                            result['year'] = movie_details.get('year', '')

                    return {
                        'id': result['id'],
                        'tmdb_id': result['tmdb_id'],
                        'media_type': result['media_type'],
                        'title': result.get('title', ''),
                        'poster_url': result.get('poster_url', ''),
                        'year': result.get('year', ''),
                        'elo_score': float(result['elo_score']),
                        'comparisons_count': result['comparisons_count'],
                        'wins_count': result['wins_count'],
                        'losses_count': result['losses_count'],
                        'last_compared_at': result['last_compared_at']
                    }

                # 不存在则创建，先从 LanceDB 获取电影详情
                movie_details = self._get_movie_details_from_lancedb(tmdb_id, media_type)

                cursor.execute("""
                    INSERT INTO global_movie_preferences
                    (tmdb_id, media_type, title, poster_url, year, elo_score, comparisons_count, wins_count, losses_count)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    tmdb_id,
                    media_type,
                    (movie_details.get('title', title) or '')[:255],
                    (movie_details.get('poster_url', '') or '')[:512],
                    (movie_details.get('year', '') or '')[:10],
                    self.BASE_SCORE,
                    0,
                    0,
                    0
                ))
                conn.commit()

                return {
                    'id': cursor.lastrowid,
                    'tmdb_id': tmdb_id,
                    'media_type': media_type,
                    'title': movie_details.get('title', title) or '',
                    'poster_url': movie_details.get('poster_url', '') or '',
                    'year': movie_details.get('year', '') or '',
                    'elo_score': self.BASE_SCORE,
                    'comparisons_count': 0,
                    'wins_count': 0,
                    'losses_count': 0,
                    'last_compared_at': None
                }

    def _get_movie_details_from_lancedb(self, tmdb_id: int, media_type: str) -> Optional[Dict[str, Any]]:
        """从 LanceDB 获取电影详情（使用 watchlist_service 的缓存）"""
        try:
            # 使用 watchlist_service 的 LanceDB 缓存
            movie_data = watchlist_service._get_from_lancedb(tmdb_id, media_type)
            if movie_data:
                # _row_to_dict 已经解析了 JSON 字段，直接使用即可
                return {
                    'title': movie_data.get('title', ''),
                    'poster_url': movie_data.get('poster_url', ''),
                    'year': movie_data.get('year', ''),
                    'overview': movie_data.get('overview', ''),
                    'cast': movie_data.get('cast', []),
                    'directors': movie_data.get('directors', [])
                }
        except Exception as e:
            print(f"[PreferencesService] 从 LanceDB 获取电影详情失败 {tmdb_id}: {e}")
        return None

    def calculate_expected_scores(self, score_a: float, score_b: float) -> Tuple[float, float]:
        """计算 Elo 预期分数"""
        expected_a = 1.0 / (1.0 + math.pow(10, (score_b - score_a) / 400))
        expected_b = 1.0 / (1.0 + math.pow(10, (score_a - score_b) / 400))
        return expected_a, expected_b

    def calculate_new_scores(self, score_a: float, score_b: float, winner: str) -> Tuple[float, float]:
        """计算新的 Elo 分数"""
        expected_a, expected_b = self.calculate_expected_scores(score_a, score_b)

        actual_a = 1.0 if winner == 'A' else 0.0
        actual_b = 1.0 if winner == 'B' else 0.0

        new_score_a = score_a + self.INITIAL_K * (actual_a - expected_a)
        new_score_b = score_b + self.INITIAL_K * (actual_b - expected_b)

        return new_score_a, new_score_b

    def record_comparison(self, tmdb_id_a: int, media_type_a: str, tmdb_id_b: int, media_type_b: str, winner: str) -> Dict[str, Any]:
        """
        记录一次比较结果并更新分数
        """
        # 获取或创建两个作品的偏好记录
        pref_a = self.get_or_create_preference(tmdb_id_a, media_type_a)
        pref_b = self.get_or_create_preference(tmdb_id_b, media_type_b)

        # 计算新分数
        old_score_a = pref_a['elo_score']
        old_score_b = pref_b['elo_score']
        new_score_a, new_score_b = self.calculate_new_scores(old_score_a, old_score_b, winner)

        # 更新数据库
        now = datetime.now()
        with db_service.get_connection() as conn:
            with conn.cursor() as cursor:
                # 更新作品 A
                cursor.execute("""
                    UPDATE global_movie_preferences
                    SET elo_score = %s,
                        comparisons_count = comparisons_count + 1,
                        wins_count = wins_count + %s,
                        losses_count = losses_count + %s,
                        last_compared_at = %s,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = %s
                """, (
                    new_score_a,
                    1 if winner == 'A' else 0,
                    1 if winner == 'B' else 0,
                    now,
                    pref_a['id']
                ))

                # 更新作品 B
                cursor.execute("""
                    UPDATE global_movie_preferences
                    SET elo_score = %s,
                        comparisons_count = comparisons_count + 1,
                        wins_count = wins_count + %s,
                        losses_count = losses_count + %s,
                        last_compared_at = %s,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = %s
                """, (
                    new_score_b,
                    1 if winner == 'B' else 0,
                    1 if winner == 'A' else 0,
                    now,
                    pref_b['id']
                ))

                # 保存比较历史记录
                cursor.execute("""
                    INSERT INTO global_preference_comparisons
                    (tmdb_id_a, media_type_a, tmdb_id_b, media_type_b, winner,
                     elo_score_a_before, elo_score_b_before, elo_score_a_after, elo_score_b_after,
                     score_change_a, score_change_b)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    tmdb_id_a, media_type_a, tmdb_id_b, media_type_b, winner,
                    old_score_a, old_score_b, new_score_a, new_score_b,
                    new_score_a - old_score_a, new_score_b - old_score_b
                ))

                conn.commit()

        return {
            'winner': winner,
            'item_a': {
                'tmdb_id': tmdb_id_a,
                'media_type': media_type_a,
                'old_score': old_score_a,
                'new_score': new_score_a,
                'change': new_score_a - old_score_a
            },
            'item_b': {
                'tmdb_id': tmdb_id_b,
                'media_type': media_type_b,
                'old_score': old_score_b,
                'new_score': new_score_b,
                'change': new_score_b - old_score_b
            }
        }

    def get_rankings(self, media_type: Optional[str] = None, limit: int = 100) -> List[Dict[str, Any]]:
        """获取全局排名列表（包含缓存的电影详情）"""
        with db_service.get_connection() as conn:
            with conn.cursor() as cursor:
                if media_type:
                    cursor.execute("""
                        SELECT tmdb_id, media_type, title, poster_url, year, elo_score,
                               comparisons_count, wins_count, losses_count
                        FROM global_movie_preferences
                        WHERE media_type = %s
                        ORDER BY elo_score DESC
                        LIMIT %s
                    """, (media_type, limit))
                else:
                    cursor.execute("""
                        SELECT tmdb_id, media_type, title, poster_url, year, elo_score,
                               comparisons_count, wins_count, losses_count
                        FROM global_movie_preferences
                        ORDER BY elo_score DESC
                        LIMIT %s
                    """, (limit,))

                results = cursor.fetchall()
                rankings = []

                for row in results:
                    rankings.append({
                        'tmdb_id': row['tmdb_id'],
                        'media_type': row['media_type'],
                        'title': row['title'],
                        'poster_url': row['poster_url'],
                        'year': row['year'],
                        'elo_score': float(row['elo_score']),
                        'comparisons_count': row['comparisons_count'],
                        'wins_count': row['wins_count'],
                        'losses_count': row['losses_count']
                    })

                return rankings

    def get_next_comparison_pair(self, media_type: Optional[str] = None, exclude_ids: List[int] = None) -> Optional[Dict[str, Any]]:
        """
        获取下一对待比较的作品（包含缓存的电影详情）
        使用 Elo 机制随机选择：选择分数接近的作品，避免重复比较
        """
        with db_service.get_connection() as conn:
            with conn.cursor() as cursor:
                # 获取作品（包括未比较过的）
                where_clause = "WHERE 1=1"
                params = []

                if media_type:
                    where_clause += " AND media_type = %s"
                    params.append(media_type)

                if exclude_ids and len(exclude_ids) > 0:
                    placeholders = ','.join(['%s'] * len(exclude_ids))
                    where_clause += f" AND tmdb_id NOT IN ({placeholders})"
                    params.extend(exclude_ids)

                cursor.execute(f"""
                    SELECT tmdb_id, media_type, title, poster_url, year, elo_score, comparisons_count
                    FROM global_movie_preferences
                    {where_clause}
                    ORDER BY RANDOM()
                    LIMIT 10
                """, params)

                results = cursor.fetchall()

                if len(results) < 2:
                    return None

                # 选择分数最接近的两部作品
                items = []
                for row in results:
                    # 从 LanceDB 获取详细信息（简介、演员等）
                    movie_details = self._get_movie_details_from_lancedb(row['tmdb_id'], row['media_type'])

                    item = {
                        'tmdb_id': row['tmdb_id'],
                        'media_type': row['media_type'],
                        'title': row['title'],
                        'poster_url': row['poster_url'],
                        'year': row['year'],
                        'elo_score': float(row['elo_score']),
                        'comparisons_count': row['comparisons_count']
                    }

                    # 添加详细信息（如果存在）
                    if movie_details:
                        item['overview'] = movie_details.get('overview', '')
                        # movie_details 中的 cast 和 directors 已经是列表了
                        item['cast'] = movie_details.get('cast', [])
                        item['directors'] = movie_details.get('directors', [])
                        # cast 是对象数组，directors 是字符串数组
                        item['cast_names'] = [actor.get('name', '') for actor in item['cast'][:3]] if item['cast'] else []
                        # directors 可能是字符串数组或对象数组
                        if item['directors'] and isinstance(item['directors'][0], dict):
                            item['director_names'] = [d.get('name', '') for d in item['directors'][:3]]
                        else:
                            item['director_names'] = item['directors'][:3]
                    else:
                        item['overview'] = ''
                        item['cast'] = []
                        item['cast_names'] = []
                        item['director_names'] = []

                    items.append(item)

                # 找到分数差异最小的一对
                min_diff = float('inf')
                pair = None

                for i in range(len(items)):
                    for j in range(i + 1, len(items)):
                        diff = abs(items[i]['elo_score'] - items[j]['elo_score'])
                        if diff < min_diff:
                            min_diff = diff
                            pair = (items[i], items[j])

                if pair:
                    return {
                        'item_a': pair[0],
                        'item_b': pair[1]
                    }

                return None

    def get_global_stats(self) -> Dict[str, Any]:
        """获取全局统计信息"""
        with db_service.get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute("""
                    SELECT
                        COUNT(*) as total_items,
                        SUM(comparisons_count) as total_comparisons,
                        AVG(elo_score) as avg_score,
                        MAX(elo_score) as max_score,
                        MIN(elo_score) as min_score
                    FROM global_movie_preferences
                """)

                result = cursor.fetchone()
                if result and result['total_items'] > 0:
                    return {
                        'total_items': result['total_items'],
                        'total_comparisons': int(result['total_comparisons'] or 0),
                        'avg_score': float(result['avg_score']) if result['avg_score'] else 1500,
                        'max_score': float(result['max_score']) if result['max_score'] else 1500,
                        'min_score': float(result['min_score']) if result['min_score'] else 1500
                    }

                return {
                    'total_items': 0,
                    'total_comparisons': 0,
                    'avg_score': 1500,
                    'max_score': 1500,
                    'min_score': 1500
                }

    def initialize_from_watchlist(self, limit: int = 50) -> int:
        """
        从待看列表初始化作品到偏好系统
        """
        count = 0
        with db_service.get_connection() as conn:
            with conn.cursor() as cursor:
                # 获取待看列表中的作品
                cursor.execute("""
                    SELECT DISTINCT w.tmdb_id, w.media_type
                    FROM movie_watchlist w
                    ORDER BY RANDOM()
                    LIMIT %s
                """, (limit,))

                results = cursor.fetchall()

                for row in results:
                    tmdb_id = row['tmdb_id']
                    media_type = row['media_type']

                    # 从 movie_api 获取标题
                    try:
                        # 简化：先用 TMDB ID 作为标题，后续可以在 API 中完善
                        pref = self.get_or_create_preference(tmdb_id, media_type, f"作品 {tmdb_id}")
                        count += 1
                    except Exception as e:
                        print(f"初始化 {tmdb_id} 失败: {e}")

                conn.commit()

        return count

    def refresh_all_movie_details(self) -> int:
        """
        刷新所有作品的电影详情（从 LanceDB 获取并缓存）
        适用于更新现有记录的 poster_url 和 year 字段
        """
        count = 0
        with db_service.get_connection() as conn:
            with conn.cursor() as cursor:
                # 获取所有没有 poster_url 的作品
                cursor.execute("""
                    SELECT id, tmdb_id, media_type
                    FROM global_movie_preferences
                    WHERE COALESCE(poster_url, '') = ''
                    LIMIT 100
                """)

                results = cursor.fetchall()

                for row in results:
                    tmdb_id = row['tmdb_id']
                    media_type = row['media_type']
                    pref_id = row['id']

                    # 从 LanceDB 获取电影详情
                    movie_details = self._get_movie_details_from_lancedb(tmdb_id, media_type)
                    if movie_details:
                        cursor.execute("""
                            UPDATE global_movie_preferences
                            SET title = %s, poster_url = %s, year = %s, updated_at = CURRENT_TIMESTAMP
                            WHERE id = %s
                        """, (
                            movie_details.get('title', '')[:255],
                            movie_details.get('poster_url', '')[:512],
                            movie_details.get('year', '')[:10],
                            pref_id
                        ))
                        count += 1
                        print(f"已更新: {movie_details.get('title', tmdb_id)}")

                conn.commit()

        return count


# 创建全局实例
preferences_service = PreferencesService()
