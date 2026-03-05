# Movie Assistant (Backend Migration)

该目录是从 `../movie_personal_assistant` 复制迁移过来的后端副本。

## 本次迁移范围
- 包含：影视助手后端能力（影视检索、待看列表、偏好排序）
- 不包含：金融助手能力（金融 API、金融服务、金融调度）
- 不包含：本地登录能力（统一由根目录 Hub 鉴权）

## 已移除的金融相关文件
- `api/finance.py`
- `api/finance_api.py`
- `services/finance.py`
- `services/scheduler.py`
- `tests/test_finance.py`
- `tests/test_api.py`（原文件主要是金融 API 测试）

## 已移除的本地鉴权文件
- `api/auth_api.py`
- `services/auth.py`

## 鉴权方式（当前）
- 子服务不再提供 `/api/auth/*`。
- 需要上游 Hub 透传请求头：
  - `X-PA-User-Id`（必填）
  - `X-PA-Username`（选填）

## 已复制的数据
- 已在本地完成迁移并保留在 `data/` 目录
- `data/` 为运行态数据目录，不纳入 Git 版本控制

## 说明
- 本目录全部为复制副本，不会影响源目录 `../movie_personal_assistant`。
- 目录已扁平化，当前不再包含 `backend/` 子目录。
- 本地启动前请确保存在 `config.yaml`：
  - 可由模板生成：`cp config.yaml.example config.yaml`
