"""
电影偏好排名测试
使用测试数据库进行完整测试
"""

import sys
from pathlib import Path

# 添加 backend 目录到路径
backend_dir = Path(__file__).parent.parent
sys.path.insert(0, str(backend_dir))
sys.path.insert(0, str(backend_dir / "services"))

from preferences import preferences_service
from database import db_service


# Mock 电影数据用于测试
MOCK_MOVIES = [
    {"tmdb_id": 155, "media_type": "movie", "title": "The Dark Knight"},  # 蝙蝠侠：黑暗骑士
    {"tmdb_id": 278, "media_type": "movie", "title": "The Shawshank Redemption"},  # 肖申克的救赎
    {"tmdb_id": 238, "media_type": "movie", "title": "The Godfather"},  # 教父
    {"tmdb_id": 497, "media_type": "movie", "title": "The Green Mile"},  # 绿里奇迹
    {"tmdb_id": 680, "media_type": "movie", "title": "Pulp Fiction"},  # 低俗小说
    {"tmdb_id": 550, "media_type": "movie", "title": "Fight Club"},  # 搏击俱乐部
    {"tmdb_id": 13, "media_type": "movie", "title": "Forrest Gump"},  # 阿甘正传
    {"tmdb_id": 603, "media_type": "movie", "title": "The Matrix"},  # 黑客帝国
    {"tmdb_id": 122, "media_type": "movie", "title": "The Lord of the Rings"},  # 指环王
    {"tmdb_id": 157336, "media_type": "movie", "title": "Interstellar"},  # 星际穿越
]


def test_elo_calculation():
    """测试 Elo 分数计算"""
    print("\n=== 测试 Elo 分数计算 ===")

    # 场景1: 初始分数 1500 vs 1500，A 赢
    score_a = 1500
    score_b = 1500
    new_a, new_b = preferences_service.calculate_new_scores(score_a, score_b, 'A')
    print(f"场景1: {score_a} vs {score_b}, A 赢")
    print(f"  A: {score_a} -> {new_a:.2f} (变化 {new_a - score_a:+.2f})")
    print(f"  B: {score_b} -> {new_b:.2f} (变化 {new_b - score_b:+.2f})")
    assert new_a > score_a, "赢家分数应该增加"
    assert new_b < score_b, "输家分数应该减少"
    assert abs((new_a - score_a) + (new_b - score_b)) < 0.01, "总分变化应为0"

    # 场景2: 高分 vs 低分，高分赢（预期）
    score_a = 1700
    score_b = 1300
    new_a, new_b = preferences_service.calculate_new_scores(score_a, score_b, 'A')
    print(f"\n场景2: {score_a} vs {score_b}, A 赢（预期）")
    print(f"  A: {score_a} -> {new_a:.2f} (变化 {new_a - score_a:+.2f})")
    print(f"  B: {score_b} -> {new_b:.2f} (变化 {new_b - score_b:+.2f})")
    assert new_a > score_a, "赢家分数应该增加"
    assert new_b < score_b, "输家分数应该减少"
    # 高分赢低分，变化应该较小
    assert abs(new_a - score_a) < 16, "预期获胜变化应该较小"

    # 场景3: 高分 vs 低分，低分赢（爆冷）
    score_a = 1700
    score_b = 1300
    new_a, new_b = preferences_service.calculate_new_scores(score_a, score_b, 'B')
    print(f"\n场景3: {score_a} vs {score_b}, B 赢（爆冷）")
    print(f"  A: {score_a} -> {new_a:.2f} (变化 {new_a - score_a:+.2f})")
    print(f"  B: {score_b} -> {new_b:.2f} (变化 {new_b - score_b:+.2f})")
    assert new_a < score_a, "输家分数应该减少"
    assert new_b > score_b, "赢家分数应该增加"
    # 爆冷获胜，变化应该较大
    assert abs(new_b - score_b) > 16, "爆冷获胜变化应该较大"

    print("\n✓ Elo 分数计算测试通过")


def test_get_or_create_preference():
    """测试获取或创建偏好记录"""
    print("\n=== 测试获取/创建偏好记录 ===")

    # 使用测试用户 ID
    test_user_id = 999

    # 先清理测试数据
    preferences_service.reset_user_preferences(test_user_id)

    # 创建新记录
    pref = preferences_service.get_or_create_preference(test_user_id, 155, "movie")
    print(f"创建新记录: tmdb_id={pref['tmdb_id']}, score={pref['elo_score']}")
    assert pref['elo_score'] == 1500, "初始分数应为1500"
    assert pref['comparisons_count'] == 0, "比较次数应为0"

    # 再次获取应该是同一个记录
    pref2 = preferences_service.get_or_create_preference(test_user_id, 155, "movie")
    assert pref['id'] == pref2['id'], "应该返回同一个记录"

    print("✓ 获取/创建偏好记录测试通过")

    # 清理
    preferences_service.reset_user_preferences(test_user_id)


def test_record_comparison():
    """测试记录比较结果"""
    print("\n=== 测试记录比较结果 ===")

    test_user_id = 999

    # 先清理
    preferences_service.reset_user_preferences(test_user_id)

    # 初始化两部作品
    preferences_service.get_or_create_preference(test_user_id, 155, "movie")
    preferences_service.get_or_create_preference(test_user_id, 278, "movie")

    # A 赢
    result = preferences_service.record_comparison(
        test_user_id, 155, "movie", 278, "movie", "A"
    )
    print(f"A 赢: 155 分数变化 {result['item_a']['change']:+.2f}, 278 分数变化 {result['item_b']['change']:+.2f}")
    assert result['winner'] == 'A'
    assert result['item_a']['new_score'] > result['item_a']['old_score']
    assert result['item_b']['new_score'] < result['item_b']['old_score']

    # 获取更新后的记录
    pref_a = preferences_service.get_or_create_preference(test_user_id, 155, "movie")
    pref_b = preferences_service.get_or_create_preference(test_user_id, 278, "movie")
    print(f"A: comparisons={pref_a['comparisons_count']}, wins={pref_a['wins_count']}")
    print(f"B: comparisons={pref_b['comparisons_count']}, losses={pref_b['losses_count']}")
    assert pref_a['comparisons_count'] == 1
    assert pref_a['wins_count'] == 1
    assert pref_b['comparisons_count'] == 1
    assert pref_b['losses_count'] == 1

    print("✓ 记录比较结果测试通过")

    # 清理
    preferences_service.reset_user_preferences(test_user_id)


def test_get_next_pair():
    """测试获取下一对待比较的作品"""
    print("\n=== 测试获取下一对 ===")

    test_user_id = 999

    # 先清理
    preferences_service.reset_user_preferences(test_user_id)

    # 初始化多部作品
    movies = [{"tmdb_id": m["tmdb_id"], "media_type": m["media_type"]} for m in MOCK_MOVIES[:5]]
    preferences_service.initialize_movies_for_user(test_user_id, movies)
    print(f"初始化了 {len(movies)} 部作品")

    # 获取下一对
    pair = preferences_service.get_next_comparison_pair(test_user_id)
    assert pair is not None, "应该返回一对作品"
    print(f"获取到一对: {pair['item_a']['tmdb_id']} (分数{pair['item_a']['elo_score']:.0f}) vs "
          f"{pair['item_b']['tmdb_id']} (分数{pair['item_b']['elo_score']:.0f})")

    print("✓ 获取下一对测试通过")

    # 清理
    preferences_service.reset_user_preferences(test_user_id)


def test_get_rankings():
    """测试获取排名列表"""
    print("\n=== 测试获取排名 ===")

    test_user_id = 999

    # 先清理
    preferences_service.reset_user_preferences(test_user_id)

    # 初始化作品
    movies = [{"tmdb_id": m["tmdb_id"], "media_type": m["media_type"]} for m in MOCK_MOVIES[:5]]
    preferences_service.initialize_movies_for_user(test_user_id, movies)

    # 模拟一些比较
    preferences_service.record_comparison(test_user_id, 155, "movie", 278, "movie", "A")
    preferences_service.record_comparison(test_user_id, 155, "movie", 238, "movie", "A")
    preferences_service.record_comparison(test_user_id, 278, "movie", 238, "movie", "B")
    preferences_service.record_comparison(test_user_id, 497, "movie", 680, "movie", "A")

    # 获取排名
    rankings = preferences_service.get_rankings(test_user_id)
    print(f"排名结果 (共{len(rankings)}部):")
    for i, r in enumerate(rankings[:5]):
        movie = next((m for m in MOCK_MOVIES if m["tmdb_id"] == r["tmdb_id"]), None)
        title = movie["title"] if movie else "Unknown"
        print(f"  {i+1}. {title} - 分数: {r['elo_score']:.0f}, 比较: {r['comparisons_count']}")

    # 验证排序
    for i in range(len(rankings) - 1):
        assert rankings[i]["elo_score"] >= rankings[i+1]["elo_score"], "应该按分数降序排列"

    print("✓ 获取排名测试通过")

    # 清理
    preferences_service.reset_user_preferences(test_user_id)


def test_get_user_stats():
    """测试获取用户统计"""
    print("\n=== 测试用户统计 ===")

    test_user_id = 999

    # 先清理
    preferences_service.reset_user_preferences(test_user_id)

    # 无数据时
    stats = preferences_service.get_user_stats(test_user_id)
    print(f"无数据统计: {stats}")
    assert stats["total_items"] == 0
    assert stats["total_comparisons"] == 0

    # 有数据时
    movies = [{"tmdb_id": m["tmdb_id"], "media_type": m["media_type"]} for m in MOCK_MOVIES[:4]]
    preferences_service.initialize_movies_for_user(test_user_id, movies)
    preferences_service.record_comparison(test_user_id, 155, "movie", 278, "movie", "A")
    preferences_service.record_comparison(test_user_id, 238, "movie", 497, "movie", "B")

    stats = preferences_service.get_user_stats(test_user_id)
    print(f"有数据统计: {stats}")
    assert stats["total_items"] == 4
    assert stats["total_comparisons"] == 4  # 每次比较两部作品，每部+1

    print("✓ 用户统计测试通过")

    # 清理
    preferences_service.reset_user_preferences(test_user_id)


def test_reset_preferences():
    """测试重置偏好"""
    print("\n=== 测试重置偏好 ===")

    test_user_id = 999

    # 初始化数据
    movies = [{"tmdb_id": m["tmdb_id"], "media_type": m["media_type"]} for m in MOCK_MOVIES[:3]]
    preferences_service.initialize_movies_for_user(test_user_id, movies)
    print(f"初始化了 3 部作品")

    # 重置
    success = preferences_service.reset_user_preferences(test_user_id)
    assert success, "重置应该成功"
    print("重置成功")

    # 验证数据已清空
    rankings = preferences_service.get_rankings(test_user_id)
    assert len(rankings) == 0, "排名应该为空"
    print("验证数据已清空")

    print("✓ 重置偏好测试通过")


def run_all_tests():
    """运行所有测试"""
    print("=" * 50)
    print("开始电影偏好排名测试")
    print("=" * 50)

    try:
        test_elo_calculation()
        test_get_or_create_preference()
        test_record_comparison()
        test_get_next_pair()
        test_get_rankings()
        test_get_user_stats()
        test_reset_preferences()

        print("\n" + "=" * 50)
        print("✓ 所有测试通过！")
        print("=" * 50)

    except AssertionError as e:
        print(f"\n✗ 测试失败: {e}")
        import traceback
        traceback.print_exc()
        return False
    except Exception as e:
        print(f"\n✗ 测试出错: {e}")
        import traceback
        traceback.print_exc()
        return False

    return True


if __name__ == "__main__":
    success = run_all_tests()
    sys.exit(0 if success else 1)
