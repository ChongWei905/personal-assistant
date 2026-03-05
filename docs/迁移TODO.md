# 重构迁移 TODO（Hub + 子服务）

## P0：统一入口（本次已完成）
- [x] 创建 Hub 后端（认证、会话、模块注册、模块授权）
- [x] 创建 Hub 前端（登录 + 模块导航）
- [x] 注册现有模块：`finance`、`movie`、`account`
- [x] 提供 `account` bridge API（触发增量收件/解压/解析/归并）

## P1：子服务 API 化（关键）
- [ ] 在 `account_personal_assistant` 中新增 FastAPI（不再靠 CLI bridge）
- [ ] 暴露账单处理状态 API（邮件数、待解压数、解析失败数）
- [ ] 暴露任务触发 API（collect/decrypt/parse/build）
- [ ] 对接 Hub 模块注册，把 `account` 从 `bridge` 改为 `remote`

## P1：认证打通（轻量）
- [ ] Hub 增加“受信子服务 token”签发
- [ ] `movie_personal_assistant` 接受 Hub token 并映射本地会话
- [ ] 统一登出：Hub 登出时清理子服务会话

## P2：吸收现有 TODO 高优先项（来自 account 设计/TODO）
- [ ] 周报默认改为 canonical / unified 口径
- [ ] 补齐 `coverage gating` 与 `trade_date` 对齐逻辑
- [ ] 完成周报发送任务（每周一 09:00）
- [ ] 完成密码过期清理任务（每周一 09:30）
- [ ] 补齐失败重跑与错误码体系
- [ ] 完成核心未覆盖测试（解压、招商样本、主账本不重复统计）

## P2：吸收现有 TODO 高优先项（来自 movie roadmap）
- [ ] 将 `movie` 中路径注入（`sys.path.insert`）重构为包内导入
- [ ] 梳理认证/鉴权中间件，减少每路由重复校验
- [ ] 补齐插件化接口，为后续新增助手统一接入

## P3：工程化
- [ ] 新建 `docker-compose.yml` 管理 Hub + 子服务
- [ ] 建立统一日志规范（request_id/module_key/user_id）
- [ ] 建立最小 e2e 用例：登录 -> 访问模块 -> 触发 account pipeline
