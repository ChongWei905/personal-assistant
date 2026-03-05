# Personal Assistant Hub

统一入口项目（当前目录），用于将多个子助手系统整合成一个网站。

## 当前接入模块
- `movie_personal_assistant`（影视 + 金融）
- `account_personal_assistant`（AI 记账，开发中）

## 鉴权与代理
- Hub 统一处理登录态。
- `movie_assistant` 通过 Hub 代理访问：`/api/proxy/movie/*`。
- Hub 会自动透传 `X-PA-User-Id` / `X-PA-Username` 给 `movie_assistant`。

## 目录
- `backend/` Hub 后端（FastAPI）
- `frontend/` Hub 前端（React + TypeScript，Vite）
- `docs/` 重构设计与迁移 TODO

## 前端 UI 基线
- 固定 prompt 记录在：`docs/frontend-ui-prompt.md`
- 后续前端迭代默认遵循该文档（除非需求明确覆盖）

## 统一端口配置
- 模板文件：`config/service-ports.example.json`
- 本地文件：`config/service-ports.json`（已加入 `.gitignore`，不提交）
- Hub 后端和前端 Vite 会读取本地文件作为默认端口来源（环境变量优先级更高）。
- 当前默认：
  - Hub backend: `127.0.0.1:9100`
  - Hub frontend dev: `0.0.0.0:5173`
  - movie assistant: `127.0.0.1:9001`

## 快速启动

```bash
cd /Users/weichong/Documents/personal_area/peronal_assistant
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
cp backend/.env.example backend/.env
cp config/service-ports.example.json config/service-ports.json
uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 9100 --reload
```

访问：`http://127.0.0.1:9100`

前端本地开发（可选）：

```bash
cd /Users/weichong/Documents/personal_area/peronal_assistant/frontend
npm install
npm run dev
```

如果希望 `http://127.0.0.1:9100/` 直接展示 React 前端，请先构建：

```bash
cd /Users/weichong/Documents/personal_area/peronal_assistant/frontend
npm run build
```

## 默认账号
通过 `PA_BOOTSTRAP_USERS` 注入，默认是：
- `nemo / change-me-1`
- `partner / change-me-2`

首次使用请先修改密码配置。
