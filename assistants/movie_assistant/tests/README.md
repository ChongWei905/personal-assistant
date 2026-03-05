# 测试说明

当前迁移版本仅保留影视助手能力（movie/watchlist/preferences）。
本地 `/api/auth/*` 已移除，鉴权由上游 Hub 统一处理并透传用户头。

## 现有测试文件

- `test_preferences.py`：偏好排名逻辑测试

## 运行方式

```bash
cd /Users/weichong/Documents/personal_area/peronal_assistant/assistants/movie_assistant
python -m pytest tests/test_preferences.py -v
```
